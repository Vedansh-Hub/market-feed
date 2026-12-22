// Radar (stock watchlist) feasibility test, owner, 22 Dec: can AI say which listed companies a story is about, and
// which industries it really affects? Takes real items from the live site (headlines, Insights picks, Important PIB
// releases, policy entries), asks Haiku 5.5 and Sonnet 5.5 the same question, checks every company against NSE's public
// list, prints both answers and the real token use. Report only: nothing on the site changes.
// Workflow "Important AI check", models = "radar-test".
import fs from "node:fs";
import { apiClient } from "../worker/rate.js";
import { PRICE, useOf } from "../worker/aicost.js";
const API = "https://api.mktflash.in/", H = { headers: { Origin: "https://mktflash.in" } };
const get = async p => (await fetch(API + p, H)).json();

export const INDUSTRIES = `Private banks|PSU banks|NBFCs & housing finance|Microfinance|Insurance|Asset managers & mutual funds|Brokers & exchanges|Fintech & payments|IT services|Software & internet|Telecom|Media & entertainment|Data centres|Semiconductors & electronics manufacturing|Consumer electronics & appliances|Passenger vehicles|Two-wheelers|Commercial vehicles|Tractors & farm equipment|Electric vehicles & batteries|Auto parts|Tyres|Pharma: exports|Pharma: India|Hospitals|Diagnostics & medical devices|Packaged food & consumer goods|Edible oil|Sugar & ethanol|Tea & coffee|Alcohol & tobacco|Quick service restaurants|Retail|E-commerce & quick commerce|Jewellery & gold|Textiles & garments|Footwear & leather|Paints|Fertilisers|Agrochemicals & seeds|Speciality chemicals|Bulk chemicals & petrochemicals|Plastics & packaging|Paper|Oil & gas producers|Oil refiners & fuel retailers|City gas & LNG|Coal|Thermal power|Solar|Wind|Hydro & nuclear|Power transmission & grid equipment|Power distribution & smart meters|Steel|Aluminium|Copper, zinc & other metals|Mining|Cement|Building materials & pipes|Real estate|Construction & roads|Railways|Defence & aerospace|Shipbuilding|Shipping|Ports|Logistics|Airlines|Airports|Hotels & travel|Water & waste|Engineering & capital goods|Education & staffing|Shrimp & seafood|Gems & diamonds`.split("|");

const SYSTEM = `You match stories to listed Indian companies for MKT FLASH, a news site for Indian stock market investors. Each reader keeps a list of companies; a story is shown to them only if you say it concerns one of theirs. A wrong match is worse than a missed one.

For the story give two things.

1. "c": companies listed on NSE or BSE that the story is DIRECTLY about: named in it, or its subsidiary, brand, plant or bank unit is named, or it is an unmistakable party to the event. For each: "n" full company name, "s" its NSE symbol, "w" what it means for this company, one plain line of at most 14 words, facts from the story only.
- Use the exact company: Tata Power is not Tata Motors. A group name alone ("Tata group", "Adani") names no company unless the story makes clear which one.
- An ordinary word that is also a company name is not a match. A company mentioned only as an example, a comparison, an employer of a quoted person, a broker giving a tip or a seller of data is not a match.
- Unlisted and foreign companies: leave out. If only the unlisted unit is named, give its listed parent.
- In a round-up of many stocks give at most 8, the ones with real news.

2. "x": industries the story clearly and materially affects even though no company of theirs is named, 0 to 3, only names from the list below. For each: "i" industry, "w" how it is affected, at most 14 words. The effect must be concrete (a rule, a duty, a price, demand, supply, a tender). News about one company alone affects no industry. General market moves, politics and opinion: none. When in doubt, leave it out.

Never say whether a share will rise or fall and never give advice.

Industries: ${INDUSTRIES.join("; ")}

Answer with only JSON: {"c":[{"n":"","s":"","w":""}],"x":[{"i":"","w":""}]}`;

// ---- the official list
async function listed() {
  const out = new Map(), src = [];
  for (const u of ["https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv", "https://nsearchives.nseindia.com/emerge/corporates/content/SME_EQUITY_L.csv"]) {
    try {
      const r = await fetch(u, { headers: { "User-Agent": "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)" }, signal: AbortSignal.timeout(15e3) });
      const t = await r.text(); let n = 0;
      for (const l of t.split(/\r?\n/).slice(1)) { const [s, name] = l.split(","); if (s && name && s.length < 25) { out.set(s.trim(), name.trim()); n++; } }
      src.push(`${u.split("/").pop()} ${r.status} ${n} companies`);
    } catch (e) { src.push(u.split("/").pop() + " " + (e.cause?.code || e.message)); }
  }
  return { out, src };
}
const norm = s => String(s).toLowerCase().replace(/&/g, " and ").replace(/\b(limited|ltd|the|company|co|corporation|corp|india|of|and)\b/g, " ").replace(/[^a-z0-9]/g, "");

// ---- the items: spread evenly over the period, not picked by hand
const every = (a, n) => a.length <= n ? a : Array.from({ length: n }, (_, i) => a[Math.floor(i * a.length / n)]);
async function items() {
  const news = []; let after = "";
  for (let p = 0; p < 20; p++) { const a = await get("archive" + (after ? "?after=" + encodeURIComponent(JSON.stringify(after)) : "")); news.push(...a.items); after = a.after; if (!after) break; }
  if (new Set(news.map(i => i.id)).size < news.length * 0.95) throw new Error("paging returned the same headlines again: the sample would be wrong");
  const own = news.filter(i => !i.g);
  console.log(`news read: ${news.length}, not repeats: ${own.length}, from ${news.at(-1)?.published} to ${news[0]?.published}`);
  const N = every(own, 150).map(i => ({ k: "news", t: i.title, b: (i.ai?.s || i.summary || "").slice(0, 700), src: i.site, id: i.id }));
  const R = [], P = [];
  for (const d of ["2026-12-20", "2026-12-21", "2026-12-22"]) {
    for (const i of (await get("reads?d=" + d)).items || []) R.push({ k: "insight", t: i.title, b: [i.w, ...(i.b || [])].join(" ").slice(0, 1200), src: i.site });
  }
  for (const d of ["2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-21", "2026-12-22"]) for (const i of (await get("pib?d=" + d)).items || []) if (i.ai?.r) P.push({ k: "pib", t: i.title, b: [i.ai.w, i.ai.s].filter(Boolean).join(" "), src: "PIB, " + i.ministry });
  const D = JSON.parse(fs.readFileSync("docs/policy.json")), L = [];
  const plain = s => String(s).replace(/\*\*|<[^>]+>/g, "");
  for (const s of D.sections) if (+s.n >= 1 && +s.n <= 7) for (const b of s.blocks) if (b.t === "table") for (const r of b.rows) L.push({ k: "policy", t: plain(r.c[0]), b: r.c.slice(1).map((v, j) => plain(b.head[j + 1]) + ": " + plain(v)).join(" | ").slice(0, 1500), src: s.title });
  console.log(`insights ${R.length}, pib important ${P.length}, policy ${L.length}`);
  return [...N, ...every(R, 30), ...every(P, 20), ...every(L, 30)];
}

const client = apiClient(process.env.ANTHROPIC_API_KEY);
const readJson = t => { const a = t.indexOf("{"), b = t.lastIndexOf("}"); try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; } };
async function ask(model, it, sum) {
  const t0 = Date.now();
  try {
    const r = await client.messages.create({ model, max_tokens: 3000, output_config: { effort: "low" },
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral", ttl: "1h" } }],
      messages: [{ role: "user", content: `Source: ${it.src}\nTitle: ${it.t}\n${it.b}` }] }, { timeout: 40e3 });
    const u = useOf(r.usage), [pi, po, pc] = PRICE[model];
    sum.n++; for (const k of ["i", "o", "cr", "cw1", "cw5"]) sum[k] = (sum[k] || 0) + u[k];
    sum.usd = (sum.usd || 0) + (u.i * pi + u.o * po + u.cr * pc + u.cw1 * 2 * pi + u.cw5 * 1.25 * pi) / 1e6; sum.ms = (sum.ms || 0) + Date.now() - t0;
    const o = readJson(r.content.filter(b => b.type === "text").map(b => b.text).join(""));
    if (!o) { sum.bad = (sum.bad || 0) + 1; return { c: [], x: [], bad: r.stop_reason }; }
    return { c: o.c || [], x: o.x || [] };
  } catch (e) { sum.err = (sum.err || 0) + 1; return { c: [], x: [], bad: e.message.slice(0, 80) }; }
}
const { out: LIST, src } = await listed();
const byName = new Map([...LIST].map(([s, n]) => [norm(n), s]));
const check = c => { const s = String(c.s || "").toUpperCase().replace(/^(NSE|BSE):/, "").replace(/\.NS$/, ""); if (byName.has(norm(c.n))) return byName.get(norm(c.n)); if (LIST.has(s)) return s; return null; };
const all = await items(), models = ["claude-haiku-5-5", "claude-sonnet-5-5"], sums = models.map(() => ({ n: 0 }));
await Promise.all(models.map((m, j) => ask(m, all[0], {}).then(() => 0)));   // warms the prompt cache once
let at = 0;
await Promise.all(Array.from({ length: 10 }, async () => { while (at < all.length) { const it = all[at++]; it.r = await Promise.all(models.map((m, j) => ask(m, it, sums[j]))); } }));
console.log("=====REPORT=====");
console.log("LIST " + src.join(" ; "));
models.forEach((m, j) => console.log("USE " + m + " " + JSON.stringify(sums[j])));
for (const it of all) {
  for (const r of it.r) for (const c of r.c) { c.ok = check(c); }
  console.log("ITEM " + JSON.stringify({ k: it.k, src: it.src, t: it.t, b: it.b.slice(0, 260), h: it.r[0], s: it.r[1] }));
}
// ---- company cards: which industries is each company in? 40 companies spread over the whole list, small ones included
const CARD = `For each listed Indian company say which industries it earns meaningful money from, 0 to 3, only names from the list below, biggest first. If you don't really know the company, answer "unsure": true and no industries: never guess from the name.
Industries: ${INDUSTRIES.join("; ")}
Answer with only JSON: {"SYMBOL":{"i":["",""],"d":"what it does, at most 10 words","unsure":false}}`;
const forty = every([...LIST].sort((a, b) => a[0] < b[0] ? -1 : 1), 40);
for (const m of models) {
  const r = await client.messages.create({ model: m, max_tokens: 8000, output_config: { effort: "low" }, system: CARD, messages: [{ role: "user", content: forty.map(([s, n]) => `${s}: ${n}`).join("\n") }] }, { timeout: 90e3 }).catch(e => ({ content: [], usage: { e: e.message } }));
  console.log("CARDS " + m + " " + JSON.stringify(r.usage));
  const o = readJson(r.content.filter(b => b.type === "text").map(b => b.text).join("")) || {};
  for (const [s, n] of forty) console.log(`CARD ${m.split("-")[1]} ${s} | ${n} | ${o[s]?.unsure ? "UNSURE" : (o[s]?.i || []).join(", ")} | ${o[s]?.d || ""}`);
}
console.log("=====END=====");
