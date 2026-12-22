// Radar, second test (owner, 22 Dec: "El Nino hits tractor companies, gold crash hits gold lenders, rubber hits tyre makers,
// a GST cut helps auto sales"). Idea tested: every company gets a card of what moves its business, picked from one fixed list
// of causes; every story is read once and tagged with the causes it really moves; plain code joins the two.
// Real stories from all six sources, 24 companies. Report only: nothing on the site changes.
// Workflow "Important AI check", models = "radar-drivers".
import fs from "node:fs";
import { apiClient } from "../worker/rate.js";
import { PRICE, useOf } from "../worker/aicost.js";
const get = async p => (await fetch("https://api.mktflash.in/" + p, { headers: { Origin: "https://mktflash.in" } })).json();

export const CAUSES = `Monsoon, El Nino & farm output|Rural income & demand|Urban consumer spending|Food prices|GST rates: vehicles|GST rates: consumer goods|GST rates: other|Income tax & household cash|RBI interest rates|Bank liquidity & deposits|Bank lending rules|Gold loan rules|Unsecured & microfinance loan stress|Gold price|Silver price|Crude oil price|Natural gas & LNG price|Petrol, diesel & LPG prices in India|Jet fuel price|Coal price & supply|Natural rubber price|Steel price|Iron ore price|Aluminium price|Copper price|Zinc & lead price|Palm & edible oil price|Sugar, ethanol & cane rules|Cotton & yarn price|Milk price|Wheat, rice & grain price|Tea & coffee price|Cement price & demand|Chemical & petrochemical prices|Fertiliser subsidy & prices|Rupee vs dollar|US tariffs & trade deals|EU & UK trade rules|Chinese imports & dumping|China supply curbs (rare earths, parts)|US tech spending & AI|US visa rules|US drug pricing & FDA|India drug price control|Government road & rail spending|Defence orders & budget|Railway orders & budget|Housing demand & prices|Government housing schemes|Solar rules & tenders|Wind & storage rules & tenders|Power demand|Power tariffs & distribution company dues|Grid & transmission spending|Nuclear power policy|Car sales|Two-wheeler sales|Truck & bus sales|Tractor sales|Electric vehicle policy & sales|Emission & fuel norms|Vehicle safety rules|Freight & shipping rates|Port & cargo volumes|Red Sea, Hormuz & war risk|Air travel demand|Airport & airline rules|Hotel & travel demand|Telecom tariffs & spectrum|Data centre spending|Chip & electronics incentives|Data & digital rules|Payments & UPI rules|Stock market activity|SEBI rules for brokers & exchanges|Mutual fund flows|Insurance rules & tax|Online gaming & gambling rules|Alcohol & tobacco tax|Food & packaging rules|Quick commerce competition|Labour codes & wages|Mining rules & royalties|Mine & plant safety rules|Water & irrigation spending|Healthcare spending & schemes|Wedding & festival demand|Jewellery demand & import duty|Seafood & farm export rules|Textile & garment export demand`.split("|");
const COS = `M&M: Mahindra & Mahindra|ESCORTS: Escorts Kubota|MUTHOOTFIN: Muthoot Finance|MANAPPURAM: Manappuram Finance|CUB: City Union Bank|HDFCBANK: HDFC Bank|APOLLOTYRE: Apollo Tyres|MRF: MRF|MARUTI: Maruti Suzuki India|HEROMOTOCO: Hero MotoCorp|TITAN: Titan Company|HINDUNILVR: Hindustan Unilever|PATANJALI: Patanjali Foods|INDIGO: InterGlobe Aviation (IndiGo)|BPCL: Bharat Petroleum|COALINDIA: Coal India|TATASTEEL: Tata Steel|ULTRACEMCO: UltraTech Cement|WAAREEENER: Waaree Energies|HAL: Hindustan Aeronautics|TCS: Tata Consultancy Services|SUNPHARMA: Sun Pharmaceutical|COROMANDEL: Coromandel International|DLF: DLF`.split("|");

const CARD = `You describe what moves the business of listed Indian companies, for investors. For each company pick the causes from the list below that clearly and materially move its sales, costs, loans or rules: 3 to 8, most important first. Leave out anything true of every company (general economy, stock market mood). Only what you are sure of.
For each: "c" the cause, exactly as in the list; "h" how it reaches the company: "demand", "costs", "rules", "money" (rates, currency, funding, collateral) or "supply"; "p" 3 = a main driver, 2 = matters clearly; "w" the link in plain words, at most 14 words, no numbers, no up or down ("Rubber is the biggest raw material in a tyre").
Causes: ${CAUSES.join("; ")}
Answer with only JSON: {"SYMBOL":[{"c":"","h":"","p":3,"w":""}]}`;

const STORY = `You read one story for MKT FLASH, a news site for Indian stock market investors, and say which business causes it moves. Readers keep a list of companies; each company is linked to causes, so a cause you pick puts this story in front of everyone who follows a company linked to it. A wrong or weak pick is worse than a missed one.

Give "x": 0 to 3 causes from the list below that this story REALLY reports a change in, or a serious new risk or forecast about: a price that moved sharply or hit a record, a rule made, proposed or dropped, demand or supply that changed, a disaster, a forecast by a serious body. For each: "c" the cause exactly as in the list; "f" the fact in at most 14 plain words, with the number if there is one, from the story only; "big" true only if the change is large or unusual enough that a busy investor would want to be told.

Give none when: the story is about one company only (its results, order, share price); it is a daily price list, a small everyday move, a prediction by one trader, an explainer, a list of stocks; the cause is only mentioned as background; the link needs more than one step of guessing.
Never say whether any share will rise or fall.

Causes: ${CAUSES.join("; ")}

Answer with only JSON: {"x":[{"c":"","f":"","big":false}]}`;

const every = (a, n) => a.length <= n ? a : Array.from({ length: n }, (_, i) => a[Math.floor(i * a.length / n)]);
async function items() {
  const news = new Map(); let after = "";
  for (let p = 0; p < 20; p++) { const a = await get("archive" + (after ? "?after=" + encodeURIComponent(JSON.stringify(after)) : "")); for (const i of a.items) news.set(i.id, i); after = a.after; if (!after) break; }
  const own = [...news.values()].filter(i => !i.g), hot = own.filter(i => ["major", "notable"].includes(i.ai?.l));
  console.log(`news ${news.size}, not repeats ${own.length}, Important or Notable ${hot.length}, from ${own.at(-1).published} to ${own[0].published}`);
  const N = new Map(); for (const i of [...every(hot, 70), ...every(own.filter(i => !hot.includes(i)), 40)]) N.set(i.id, i);
  for (const q of ["el nino", "rubber", "gold loan", "gold falls", "monsoon", "tractor", "palm oil", "gst cut"]) for (const i of every((await get("archive?q=" + encodeURIComponent(q))).items.filter(i => !i.g), 6)) N.set(i.id, i);
  const out = [...N.values()].map(i => ({ k: "Headlines", d: i.published, l: i.ai?.l || "", t: i.title, b: (i.ai?.s || i.summary || "").slice(0, 600), src: i.site }));
  const R = [], P = [], L = [], E = [], plain = s => String(s).replace(/\*\*|<[^>]+>/g, "");
  for (const d of ["2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22"]) for (const i of (await get("reads?d=" + d)).items || []) R.push({ k: "Insights", d, t: i.title, b: [i.w, ...(i.b || [])].join(" ").slice(0, 1000), src: i.site });
  for (const d of ["2026-12-17", "2026-12-18", "2026-12-19", "2026-12-21", "2026-12-22"]) for (const i of (await get("pib?d=" + d)).items || []) if (i.ai?.r) P.push({ k: "PIB", d, t: i.title, b: [i.ai.w, i.ai.s].filter(Boolean).join(" "), src: i.ministry });
  for (const p of (await get("paper")).papers) for (const s of p.stories || []) if (!s.f && !s.dup) E.push({ k: "Paper", d: "2026-12-22", t: s.h, b: s.s || s.k || "", src: p.name });
  const D = JSON.parse(fs.readFileSync("docs/policy.json"));
  for (const s of D.sections) if (+s.n >= 1 && +s.n <= 7) for (const b of s.blocks) if (b.t === "table") for (const r of b.rows) L.push({ k: "Policy", d: "", t: plain(r.c[0]), b: r.c.slice(1).map((v, j) => plain(b.head[j + 1]) + ": " + plain(v)).join(" | ").slice(0, 1200), src: s.title });
  console.log(`insights ${R.length}, pib ${P.length}, paper ${E.length}, policy ${L.length}`);
  return [...out, ...every(R, 25), ...every(P, 20), ...every(E, 25), ...every(L, 30)];
}
const client = apiClient(process.env.ANTHROPIC_API_KEY);
const J = r => { const t = r.content.filter(b => b.type === "text").map(b => b.text).join(""); try { return JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); } catch { return null; } };
const usd = (m, r) => { const u = useOf(r.usage), [pi, po, pc] = PRICE[m]; return (u.i * pi + u.o * po + u.cr * pc + u.cw1 * 2 * pi + u.cw5 * 1.25 * pi) / 1e6; };
const S = "claude-sonnet-5-5", H = "claude-haiku-5-5", cost = { [S]: 0, [H]: 0, card: 0 }, bad = { [S]: 0, [H]: 0 };
const halves = [COS.slice(0, 12), COS.slice(12)];
const [all, ...cr] = await Promise.all([items(), ...halves.map(h => client.messages.create({ model: S, max_tokens: 9000, output_config: { effort: "low" }, system: CARD, messages: [{ role: "user", content: h.join("\n") }] }, { timeout: 120e3 }))]);
const cards = Object.assign({}, ...cr.map(J)); cr.forEach(r => cost.card += usd(S, r));
async function ask(m, it) {
  try {
    const r = await client.messages.create({ model: m, max_tokens: 3000, output_config: { effort: "low" }, system: [{ type: "text", text: STORY, cache_control: { type: "ephemeral" } }], messages: [{ role: "user", content: `Source: ${it.src}\nTitle: ${it.t}\n${it.b}` }] }, { timeout: 40e3 });
    cost[m] += usd(m, r); const o = J(r); if (!o) { bad[m]++; return []; } return o.x || [];
  } catch (e) { bad[m]++; return []; }
}
await Promise.all([S, H].map(m => ask(m, all[0])));
let at = 0; await Promise.all(Array.from({ length: 14 }, async () => { while (at < all.length) { const it = all[at++]; [it.S, it.H] = await Promise.all([ask(S, it), ask(H, it)]); } }));
console.log("=====REPORT=====\nCOST " + JSON.stringify({ cost, bad, items: all.length }));
for (const [s, c] of Object.entries(cards)) console.log("CARD " + JSON.stringify({ s, off: c.filter(x => !CAUSES.includes(x.c)).map(x => x.c), c }));
for (const it of all) console.log("ITEM " + JSON.stringify({ ...it, b: it.b.slice(0, 300) }));
console.log("=====END=====");
