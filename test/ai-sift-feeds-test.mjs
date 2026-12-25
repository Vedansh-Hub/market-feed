// Insights: would a Haiku title sift in front of the regular feeds (opinion/analysis sections, listing pages,
// Swarajya) lose good pieces? (owner, 20 Dec: "we have the data, so we can compare, so run tests"). Report only.
// Takes every piece Opus already scored (GET /reads/status?scored=1), keeps the ones from sources that go straight to
// Opus today, and asks Haiku the way siftPending does (40 numbered titles a call) in three ways:
//   A = today's prompt (SIFT_SYSTEM), title only
//   B = a lenient prompt for analysis sections, title only
//   C = the lenient prompt, title + the feed's own description
// For each: how many starred pieces (★ 6+, ★★ 7+, ★★★ 8+) would have been dropped (lost), and how many Opus calls saved.
// Workflow "Important AI check", models = "sift-feeds-test".   ANTHROPIC_API_KEY=… node test/ai-sift-feeds-test.mjs
import { apiClient } from "../worker/rate.js";
import { SIFT_SYSTEM, readSift, READ_FEEDS, SWEEP_SITES } from "../worker/mustread.js";

const MODEL = "claude-haiku-5-5";
const LENIENT = `You sort pieces from the opinion, analysis and feature sections of Indian business and industry websites (and a few research blogs) for the "Insights" page of MKT FLASH, a site for Indian stock market investors. Insights shows pieces worth reading for what you LEARN: analysis, explainers, opinion and columns, interviews, data stories, features, deep looks at a company, sector, policy, the economy, technology, energy, infrastructure, mining or defence, and trend pieces.

Most pieces from these sections belong on Insights. For each numbered piece decide KEEP or DROP.
DROP only when it is OBVIOUSLY one of these:
- a plain news report of the day with nothing to learn beyond the fact (results figures, an appointment, an order won);
- market tips or updates: "stocks to buy", targets, share price moves, rates today, IPO subscription status;
- personal finance how-tos, tax filing tips, product reviews, shopping;
- lifestyle, entertainment, sport, travel, food, health tips, astrology, celebrity;
- quizzes, puzzles, letters to the editor, event or webinar notices, podcasts with no topic.
KEEP everything else, and KEEP whenever you can't tell (the next step reads the piece).

Answer with only JSON: {"keep": [the numbers of the pieces to keep]}`;

const d = await (await fetch("https://api.mktflash.in/reads/status?scored=1", { headers: { Authorization: `Bearer ${process.env.ADMIN_KEY || ""}` } })).json();
const sifted = new Set([...READ_FEEDS.filter(f => f.sift).map(f => f.site), ...SWEEP_SITES.map(s => s.site)]);
const direct = new Set(READ_FEEDS.filter(f => !f.sift).map(f => f.site)); direct.add("Swarajya");
const rows = (d.scored || []).filter(([site]) => direct.has(site) && !sifted.has(site))
  .map(([site, title, descr, score]) => ({ site, title, descr, score }));
console.log(`scored pieces in the last 14 days: ${(d.scored || []).length}; from sources that skip Haiku today: ${rows.length}`);
const band = s => s >= 8 ? 3 : s >= 7 ? 2 : s >= 6 ? 1 : 0;
const tally = rows.reduce((o, r) => (o[band(r.score)]++, o), [0, 0, 0, 0]);
console.log(`Opus: hidden (<6) ${tally[0]}, ★ ${tally[1]}, ★★ ${tally[2]}, ★★★ ${tally[3]}`);

const client = apiClient(process.env.ANTHROPIC_API_KEY);
let inTok = 0, outTok = 0;
async function sift(system, withDescr) {
  const keep = new Array(rows.length).fill(true);
  const jobs = [];
  for (let i = 0; i < rows.length; i += 40) jobs.push(i);
  let j = 0, fails = 0;
  async function lane() {
    while (j < jobs.length) {
      const start = jobs[j++], part = rows.slice(start, start + 40);
      const content = part.map((r, k) => `${k + 1}. [${r.site}] ${r.title}` + (withDescr && r.descr ? `\n   ${r.descr.replace(/\s+/g, " ").slice(0, 220)}` : "")).join("\n");
      try {
        const res = await client.messages.create({ model: MODEL, max_tokens: 2000, output_config: { effort: "low" },
          system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }], messages: [{ role: "user", content }] });
        inTok += res.usage?.input_tokens || 0; outTok += res.usage?.output_tokens || 0;
        const text = (res.content || []).filter(b => b.type === "text").map(b => b.text).join("");
        const k = readSift(text, part.length);
        if (!k) { fails++; continue; } // unreadable = all kept (as live: stays waiting)
        part.forEach((_, n) => keep[start + n] = k.has(n + 1));
      } catch (e) { fails++; console.log("call failed:", e.message.slice(0, 120)); }
    }
  }
  await Promise.all([lane(), lane(), lane(), lane()]);
  return { keep, fails };
}
const runs = [["A  today's prompt, title only", SIFT_SYSTEM, false], ["B  lenient prompt, title only", LENIENT, false], ["C  lenient prompt, title + description", LENIENT, true]];
const out = [];
for (const [name, sys, wd] of runs) {
  const { keep, fails } = await sift(sys, wd);
  const lost = [0, 0, 0, 0];
  rows.forEach((r, i) => { if (!keep[i]) lost[band(r.score)]++; });
  out.push({ name, keep, fails, lost });
  const starred = tally[1] + tally[2] + tally[3], lostStar = lost[1] + lost[2] + lost[3];
  console.log(`\n################ ${name}${fails ? ` (${fails} calls unreadable/failed = kept)` : ""}`);
  console.log(`dropped ${lost.reduce((a, b) => a + b)} of ${rows.length} (Opus calls saved ${Math.round(100 * lost.reduce((a, b) => a + b) / rows.length)}%)`);
  console.log(`  hidden pieces dropped (good drops): ${lost[0]} of ${tally[0]}`);
  console.log(`  STARRED pieces lost: ${lostStar} of ${starred}  (★ ${lost[1]}/${tally[1]}, ★★ ${lost[2]}/${tally[2]}, ★★★ ${lost[3]}/${tally[3]})`);
  rows.forEach((r, i) => { if (!keep[i] && r.score >= 6) console.log(`   LOST ${r.score.toFixed(1)} [${r.site}] ${r.title}`); });
}
console.log(`\nHaiku tokens for all three runs: in ${inTok}, out ${outTok} ≈ $${(inTok * 0.1e-6 + outTok * 0.5e-6).toFixed(3)}`);
console.log(`per-source (run C): source · pieces · dropped · starred lost`);
const C = out[2];
const by = {};
rows.forEach((r, i) => { const o = by[r.site] ||= [0, 0, 0]; o[0]++; if (!C.keep[i]) { o[1]++; if (r.score >= 6) o[2]++; } });
for (const [s, [n, dr, l]] of Object.entries(by).sort((a, b) => b[1][0] - a[1][0])) console.log(`  ${s} · ${n} · ${dr} · ${l}`);
