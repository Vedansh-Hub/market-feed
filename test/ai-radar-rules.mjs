// Radar's rules (worker/radar-rules.js) with the real AI (workflow "Important AI check", models = "radar-rules"). Report only, about $0.70, in half-price batches.
//   1. the exam: made-up companies and stories with the right answers, twice with the rules, once without
//   2. ~120 real stories against the first 17 companies, twice with the rules and twice without, so chance isn't taken for their effect
// compare = another model's name: the exam and the real stories once more with that model, beside today's (for a switch). compare = "exam" = part 1 only (~$0.15);
// "find:rupee,RBI dollars" = the exam and the real stories with these words, with the rules only.
import { readParams, readMatches, readShocks } from "../worker/radar.js";
import { EXAM, RULES, SHOCK, RULES_V } from "../worker/radar-rules.js";
import { RADAR_SEED, RADAR_LONG } from "../worker/radar-seed.js";
import { apiClient } from "../worker/rate.js";
const client = apiClient(process.env.ANTHROPIC_API_KEY), arg = (process.argv[2] || "").trim(), other = /^claude-/.test(arg) ? arg : "", find = arg.startsWith("find:") ? arg.slice(5).split(",").map(x => x.trim()).filter(Boolean) : null, examOnly = arg === "exam", OPUS = "claude-opus-5-5";
// The instruction as it was until 27 Dec: without the rules and the shocks, with the sentence on main customers.
const without = p => { const s = p.system[0]; s.text = s.text.replace(RULES + "\n\n" + SHOCK + "\n\n", "").replace("that a quick reader would miss. ", "that a quick reader would miss. News about a main customer named in a company's description counts, also when it is about that customer's contracts, spending, accounts or investigations. ").replace(/For each big shock, in "all".*\n/, "").replace(',"all":[]}', "}"); if (s.text.includes("ATTACH")) throw new Error("rules still in"); return p; };
const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

// ---- what is asked ----
const jobs = [], add = (arm, stories, cos, { rules = 1, model = OPUS, shown = [] } = {}) => { for (const g of chunk(stories, 10)) { const p = readParams(g, cos, "", model, shown); jobs.push({ id: "j" + jobs.length, arm, g, cos, p: rules ? p : without(p) }); } };
const exCos = EXAM.companies.map(([id, name, about], i) => ({ cid: i + 1, id, name, about })), ex = EXAM.stories.map((s, i) => ({ ...s, src: "h", k: "h:e" + i }));
const mix = ex.filter(s => !s.shown).map((s, i) => [i * 7 % 41, s]).sort((a, b) => a[0] - b[0]).map(x => x[1]), after = ex.filter(s => s.shown); // the kinds of stories mixed, as on a normal day
for (const arm of ["exam rules 1", "exam rules 2"]) { add(arm, mix, exCos); add(arm, after, exCos, { shown: EXAM.shown }); }
if (!examOnly && !find) add("exam without", ex, exCos, { rules: 0 });
if (other) { add("exam " + other, mix, exCos, { model: other }); add("exam " + other, after, exCos, { model: other, shown: EXAM.shown }); }
let real = []; const long = new Map(RADAR_LONG), cos = RADAR_SEED.map((c, i) => ({ ...c, about: long.get(c.name) || c.about, cid: i + 1 }));
if (!examOnly) {
  const get = async q => (await (await fetch("https://api.mktflash.in/archive" + q, { headers: { Origin: "https://mktflash.in" } })).json()).items || [], from = new Date(Date.now() - 12 * 864e5).toISOString();
  const fresh = l => l.filter(x => !x.g && !x.ai?.off && x.seen > from && x.site !== "PIB"), pick = new Map();
  const words = find || ["Coal India", "box office", "PVR INOX", "shares jump", "brokerage target", "RBI repo", "inflation November", "Sensex ends", "copper prices", "crude oil", "jet fuel", "transmission project", "Power Grid", "CONCOR", "Nvidia", "data centre", "drone", "CCTV", "tariff India", "customs duty", "rupee record", "milk prices", "cold wave", "natural gas", "scrap", "railway tender", "survey", "Red Sea", "airspace", "quality control order"];
  for (const w of words) for (const x of fresh(await get("?q=" + encodeURIComponent(w))).slice(0, find ? 12 : 3)) if (pick.size < 80) pick.set(x.id, x);
  const named = pick.size; if (!find) for (const x of fresh(await get(""))) if (pick.size < 120) pick.set(x.id, x);
  real = [...pick.values()].map((x, i) => ({ k: "h:r" + i, src: "h", site: x.site, title: x.title, body: (x.ai?.s || x.summary || "").slice(0, 600) }));
  console.log(`rules version ${RULES_V}; real stories ${real.length} (${named} searched for, the rest the newest), companies ${cos.length}`);
  for (const n of [1, 2]) { add("real rules " + n, real, cos); if (!find) add("real without " + n, real, cos, { rules: 0 }); }
  if (other) add("real " + other, real, cos, { model: other });
}
// ---- ask, half price ----
const b = await client.batches.create(jobs.map(j => ({ custom_id: j.id, params: j.p }))); console.log(`${jobs.length} requests, ${b.id}`);
let info; for (let i = 0; i < 150; i++) { await new Promise(r => setTimeout(r, 20e3)); info = await client.batches.get(b.id); if (info.processing_status === "ended") break; }
if (info.processing_status !== "ended") throw new Error("the batch took too long");
const res = new Map((await client.batches.results(info.results_url)).split("\n").filter(Boolean).map(l => { const x = JSON.parse(l); return [x.custom_id, x.result]; }));
const got = {}, usd = {}; let out = 0;
for (const j of jobs) {
  const m = res.get(j.id)?.message, text = (m?.content || []).filter(x => x.type === "text").map(x => x.text).join(""), ks = j.g.map(s => s.k), l = readMatches(text, ks, j.cos.map(c => c.cid)), u = m?.usage || {};
  if (!l) console.log("UNREADABLE", j.arm, j.id, res.get(j.id)?.type);
  usd[j.arm] = (usd[j.arm] || 0) + ((u.input_tokens || 0) * 4 + (u.output_tokens || 0) * 20 + (u.cache_read_input_tokens || 0) * .2 + (u.cache_creation_input_tokens || 0) * 8) / 2e6; out += u.output_tokens || 0;
  const a = got[j.arm] ||= { m: [], all: [] }; a.m.push(...(l || [])); a.all.push(...readShocks(text, ks));
}
console.log(`cost $${Object.values(usd).reduce((a, b) => a + b, 0).toFixed(2)} at Opus prices (${Object.entries(usd).map(([k, v]) => `${k} $${v.toFixed(3)}`).join(", ")}); ${out} tokens written`);
// ---- the exam's marks ----
for (const arm of Object.keys(got).filter(a => a.startsWith("exam"))) {
  const { m, all } = got[arm], bad = []; let right = 0;
  for (const s of ex) {
    const has = m.filter(x => x.k === s.k), ids = has.map(x => exCos[x.cid - 1].id), miss = s.must.filter(x => !ids.includes(x)), extra = ids.filter(x => !s.must.includes(x) && !(s.may || []).includes(x)), shock = all.some(x => x.k === s.k), e = [];
    if (miss.length) e.push("MISSED " + miss); if (extra.length) e.push("EXTRA " + extra.map(x => `${x} (${has.find(y => exCos[y.cid - 1].id === x).w})`).join("; "));
    if (arm !== "exam without" && shock !== !!s.all) e.push(s.all ? "SHOCK MISSED" : "FALSE SHOCK"); e.length ? bad.push(`   rule ${s.rule}: ${s.title} → ${e.join(" | ")}`) : right++;
  }
  console.log(`\n=== ${arm}: ${right} of ${ex.length} right`); bad.forEach(x => console.log(x));
}
console.log("\nHow the shocks are worded:"); for (const x of got["exam rules 1"].all) console.log(`   ${ex.find(s => s.k === x.k).title} → ${x.w}`);
// ---- the real stories ----
if (find) { const by = n => new Map(got["real rules " + n].m.map(x => [x.k + "|" + x.cid, x])), A = by(1), B = by(2); console.log("\n=== real stories, links (out of 2)"); for (const s of real) { const l = [...new Map([...A, ...B])].filter(([, x]) => x.k === s.k); console.log(`${l.length ? "LINK" : "-"} ${s.title.slice(0, 130)}`); for (const [k, x] of l) console.log(`     ${A.has(k) + B.has(k)} ${cos[x.cid - 1].name} [${x.t || x.c}]: ${x.w}`); } }
else if (!examOnly) {
  const arms = ["real without 1", "real without 2", "real rules 1", "real rules 2", ...(other ? ["real " + other] : [])], key = x => x.k + "|" + x.cid, S = arms.map(a => new Set(got[a].m.map(key))), W = new Map(arms.flatMap(a => got[a].m.map(x => [key(x), x])));
  console.log(`\n=== real stories: links ${arms.map((a, i) => `${a.slice(5)} ${S[i].size}`).join(", ")}; shocks ${arms.map(a => got[a].all.length).join("/")}`);
  for (const a of arms) for (const x of got[a].all) console.log(`SHOCK (${a}) ${real.find(s => s.k === x.k).title} → ${x.w}`);
  const rows = [...W].map(([k, x]) => { const o = S[0].has(k) + S[1].has(k), n = S[2].has(k) + S[3].has(k); return { o, n, x, t: `${o}/${n}${other ? "/" + +S[4].has(k) : ""} ${real.find(s => s.k === x.k).title.slice(0, 120)} → ${cos[x.cid - 1].name} [${x.t || x.c}${x.p ? ", price" : ""}]: ${x.w}` }; });
  for (const [name, f] of [["GONE with the rules", r => r.o > r.n], ["NEW with the rules", r => r.n > r.o], ["THE SAME", r => r.n === r.o]]) { console.log(`\n--- ${name} (without/with, out of 2)`); rows.filter(f).forEach(r => console.log(r.t)); }
  console.log("\n--- no link either way"); for (const s of real) if (![...W.values()].some(x => x.k === s.k)) console.log("  " + s.title.slice(0, 130));
}
