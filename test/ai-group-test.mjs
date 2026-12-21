// Same-story grouping test (owner, 18 Dec: "start same story grouping"). Report only: nothing on the
// site changes. For the newest ~1,000 real headlines:
//   1. a free word filter picks up to 15 earlier headlines (last 24 h, other sites) that share at least
//      two uncommon words with it; none = no AI call;
//   2. Haiku 5.5 says which of them reports the SAME news event, or none;
//   3. links are joined into groups and compared with today's page rule (regroup in docs/index.html).
// Workflow "Important AI check", models = "group-test".   ANTHROPIC_API_KEY=… node test/ai-group-test.mjs [count]
import { apiClient } from "../worker/rate.js";
import { keyWords, groupIndex, groupCandidates, pickSame, GROUP_MODEL } from "../worker/group.js";
const WANT = +(process.argv[2] || 1000);
const MODEL = process.env.GROUP_MODEL || GROUP_MODEL;
const PRICE = { "claude-haiku-5-5": [0.10, 0.50], "claude-sonnet-5-5": [2, 10], "claude-opus-5-5": [4, 20] }[MODEL];

// ---- headlines (newest first from the archive, then oldest first) ----
const set = [], seen = new Set();
let after = null;
while (set.length < WANT) {
  const d = await (await fetch("https://api.mktflash.in/archive" + (after ? "?after=" + encodeURIComponent(JSON.stringify(after)) : ""), { headers: { Origin: "https://mktflash.in" } })).json();
  for (const it of d.items || []) {
    const k = it.title.trim().toLowerCase();
    if (seen.has(k) || !it.published || it.dateOnly) continue;
    seen.add(k);
    set.push({ title: it.title.trim(), site: it.site || "", t: Date.parse(it.published), l: it.ai?.l || "" });
    if (set.length >= WANT) break;
  }
  if (!d.after || !(d.items || []).length) break;
  after = d.after;
}
set.sort((a, b) => a.t - b.t);
set.forEach((it, i) => it.i = i);

// ---- step 1: free word filter (worker/group.js, the same code the Worker runs) ----
for (const it of set) { it.id = String(it.i); it.published = new Date(it.t).toISOString(); it.words = keyWords(it.title); }
const idx = groupIndex(set);
let calls = 0;
for (const it of set) { it.cands = groupCandidates(it, idx); if (it.cands.length) calls++; }
console.log(`${set.length} headlines, ${calls} need an AI call`);

// ---- step 2: Haiku picks the same event ----
const client = apiClient(process.env.ANTHROPIC_API_KEY);
const use = { in: 0, out: 0, cr: 0, cw: 0 };
const ms = [];
let fails = 0, k = 0;
const todo = set.filter(it => it.cands.length);
async function lane() {
  while (k < todo.length) {
    const it = todo[k++];
    const t0 = Date.now();
    try { const n = await pickSame(client, it, it.cands, MODEL, use); if (n >= 0) it.link = it.cands[n]; }
    catch (e) { fails++; if (fails < 4) console.log("fail", e.message); }
    ms.push(Date.now() - t0);
  }
}
await Promise.all(Array.from({ length: 8 }, lane));
for (const it of set) if (it.link && it.link.link === it) it.link = null; // same-second pair: keep one direction

// ---- groups (links point back in time; root = earliest) ----
const root = it => { for (let n = 0; it.link && n < 50; n++) it = it.link; return it; };
const groups = new Map();
for (const it of set) { const r = root(it); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(it); }
const multi = [...groups.values()].filter(g => g.length > 1).sort((a, b) => b.length - a.length || b[0].t - a[0].t);

// ---- today's page rule (Jaccard ≥0.5, ≥3 shared words, 6 h, other sites; deal rule left out) ----
const firsts = [];
for (const it of set) {
  let best = null, bs = 0;
  for (let i = firsts.length - 1; i >= 0; i--) {
    const f = firsts[i];
    if (it.t - f.t > 6 * 3600e3) break;
    if (f.sites.has(it.site)) continue;
    const fw = new Set(f.words), sh = it.words.filter(w => fw.has(w)).length;
    const sc = sh / (it.words.length + f.words.length - sh);
    if (sh >= 3 && sc >= 0.5 && sc > bs) { best = f; bs = sc; }
  }
  if (best) { it.oldGroup = best; best.sites.add(it.site); best.oldN++; }
  else { it.oldGroup = it; it.sites = new Set([it.site]); it.oldN = 1; firsts.push(it); }
}
const oldMulti = firsts.filter(f => f.oldN > 1).length;
const oldMerged = set.filter(it => it.oldGroup !== it).length;
const newMerged = set.filter(it => it.link).length;

// ---- cost ----
const [pi, po] = PRICE;
const cost = (use.in * pi + use.cr * pi * 0.1 + use.cw * pi * 1.25 + use.out * po) / 1e6;
const hours = (set[set.length - 1].t - set[0].t) / 3600e3;
const perDay = set.length / hours * 24;
const monthly = cost / set.length * perDay * 30;
ms.sort((a, b) => a - b);
const hh = t => new Date(t + 5.5 * 3600e3).toISOString().slice(5, 16).replace("T", " ");
const lvl = l => l === "major" ? " 🔴" : l === "notable" ? " 🟤" : "";

console.log("=====REPORT=====");
console.log(`# Same-story grouping test, ${MODEL}\n`);
console.log(`- ${set.length} newest headlines (${hh(set[0].t)} to ${hh(set[set.length - 1].t)} IST, ~${Math.round(perDay)} a day)`);
console.log(`- Word filter sent ${calls} of them to the AI (${Math.round(calls / set.length * 100)}%); the rest had no possible match and cost nothing`);
console.log(`- **${multi.length} groups**, ${newMerged} headlines folded under an earlier one. Today's rule: ${oldMulti} groups, ${oldMerged} folded`);
console.log(`- Cost of this run: $${cost.toFixed(3)} (in ${use.in}, cached ${use.cr}, out ${use.out} tokens). **Est. per month: $${monthly.toFixed(2)}**`);
console.log(`- Time per AI answer: median ${(ms[ms.length >> 1] / 1000).toFixed(2)} s, slowest ${(ms[ms.length - 1] / 1000).toFixed(1)} s; failures ${fails}\n`);
console.log(`🔴 = Important, 🟤 = Notable. ✓ = today's rule also put it with the first one.\n`);
multi.forEach((g, n) => {
  console.log(`## ${n + 1}. ${g.length} sources`);
  for (const it of g) console.log(`- ${hh(it.t)} · ${it.site}${lvl(it.l)} · ${it.title}${it !== g[0] && it.oldGroup === g[0].oldGroup ? " ✓" : ""}`);
  console.log("");
});
console.log("=====END=====");
