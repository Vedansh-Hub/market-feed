// Live feed: does the guide work better as "extra checks" than as rules to follow? (owner, 27 Dec) Changes nothing on the site.
// Some of the owner's marks are hidden. Two guides are written from the OTHER marks: one with today's instructions, one with
// the new ones. Then Opus rates the hidden headlines with each, twice, the way the live feed does. Also ~40 ordinary
// headlines, to see whether the number of Important / Notable would move. The repo is public: only counts are printed.
// Workflow "Important AI check", models = guide-test; compare = "count" only counts the marks (no AI, $0).
import { readFileSync } from "node:fs";
import { apiClient, withExamples, readAnswer, GUIDE_WRITER, SYSTEM_OWNER, MODEL } from "../worker/rate.js";
import { costOf, useOf } from "../worker/aicost.js";

const rowsOf = f => JSON.parse(readFileSync(f, "utf8"))[0].results;
const marks = rowsOf("/tmp/marks.json"), guide = rowsOf("/tmp/guide.json")[0], parse = f => rowsOf(f).map(r => JSON.parse(r.json));
const recent = parse("/tmp/recent.json"), fresh = parse("/tmp/fresh.json");
const L = ["major", "notable", "normal"], tally = (l, f) => L.map(x => `${x} ${l.filter(r => f(r) === x).length}`).join(", ");
const fixed = marks.filter(m => m.ai && m.ai !== m.level);
console.log(`marks ${marks.length}: ${tally(marks, m => m.level)}; the AI had said something else: ${fixed.length} (${tally(fixed, m => m.level)})`);
console.log(`today's guide: version ${guide?.v}, ${guide?.text.split(/\s+/).length} words, from ${guide?.marks} marks`);
if (process.argv[2] === "count") process.exit(0);

const HIDE = 60, PLAIN = 40, MAX_USD = 1.3;
const NEW_WRITER = `You keep the importance guide for MKT FLASH, a live news feed read by Indian stock market investors.
An AI reads this guide, together with the owner's definition below, before it judges every new headline as "major" (shown to readers as Important, red), "notable" (Notable, bronze) or "normal". That AI has judgement of its own and uses it first. The guide only adds what it could not know by itself: where this owner's taste differs from what a sensible reader would expect. It is never a complete rule book.

Rewrite the WHOLE guide now, from the evidence:
- The owner's definition and the owner's own marks always win. Look for the patterns behind the marks, above all where the AI had decided something else. One mark alone is not a pattern: leave it out unless several point the same way.
- Write each lesson as a general check for a kind of news, with the reason behind it, so that it also helps with news nobody has seen yet. Never repeat what the definition already says or what any good judge would do anyway.
- Sizes and amounts are only rough examples, never fixed limits.
- No names of single companies, no lists of past headlines.
- Keep it short. Before adding a check, see whether an existing one can be sharpened, joined with another or dropped. Drop what the evidence no longer supports.
- Plain text, short bullets under three headings: Rate higher than you might expect, Rate lower than you might expect, Tricky cases. At most 500 words. Write only the guide.`;
const NEW_INTRO = "The MKT FLASH importance guide: extra checks learned from the owner's corrections. They add to your own judgement and never replace it. The guide is not complete and its sizes are only examples: for a headline it doesn't cover, judge by the definition above.";
const OLD_INTRO = "The MKT FLASH importance guide (written from experience with the owner's corrections; follow it):";

const client = apiClient(process.env.ANTHROPIC_API_KEY), spent = {};
const ask = async (what, body, opt) => {
  if (Object.values(spent).reduce((a, b) => a + b, 0) > MAX_USD) throw new Error("spending limit of this test reached");
  const res = await client.messages.create(body, opt);
  spent[what] = (spent[what] || 0) + costOf({ model: MODEL, batch: 0, ...useOf(res.usage) });
  return res.content.filter(b => b.type === "text").map(b => b.text).join("").trim();
};
// Hidden marks: the same share of each level, corrections first in line (they are what a guide is for), then by chance.
const hash = s => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const words = t => new Set(String(t).toLowerCase().match(/[a-z0-9]{4,}/g) || []);
const alike = (a, b) => { const A = words(a), B = words(b); let n = 0; for (const w of A) if (B.has(w)) n++; return n >= 4 && n / Math.min(A.size, B.size) >= .5; };
const hidden = [];
for (const lv of L) {
  const l = marks.filter(m => m.level === lv).sort((a, b) => hash(a.id) - hash(b.id)), n = Math.min(HIDE / 3, Math.floor(l.length / 3));
  const c = l.filter(m => m.ai && m.ai !== m.level).slice(0, Math.ceil(n * .7));
  hidden.push(...c, ...l.filter(m => !c.includes(m)).slice(0, n - c.length));
}
const hid = new Set(hidden.map(m => m.id));
// Another copy of a hidden story among the known marks would give the answer away: those are left out of both sides.
const known = marks.filter(m => !hid.has(m.id) && !hidden.some(h => alike(h.title, m.title)));
const seen = recent.filter(it => !hid.has(it.id) && !hidden.some(h => alike(h.title, it.title)));
const markIds = new Set(marks.map(m => m.id));
const plain = fresh.filter(it => !markIds.has(it.id) && !it.g && it.ai?.by !== "owner").sort((a, b) => hash(a.id) - hash(b.id)).slice(0, PLAIN);
console.log(`hidden ${hidden.length} (${tally(hidden, m => m.level)}; ${hidden.filter(m => m.ai && m.ai !== m.level).length} corrections), known ${known.length}, ordinary ${plain.length}`);

const name = { major: "Important", notable: "Notable", normal: "Not important" };
const evidence = [
  "THE OWNER'S DEFINITION (fixed):\n" + SYSTEM_OWNER.slice(0, SYSTEM_OWNER.indexOf("Answer with only JSON")).trim(),
  "THE CURRENT GUIDE:\n(none yet: write the first version)", // today's guide knows the hidden marks
  `THE OWNER'S MARKS (${known.length}, newest first; "AI said" = what the AI had decided before the owner corrected it):\n` +
    known.slice(0, 400).map(m => `- ${name[m.level]}${m.ai && m.ai !== m.level ? ` (AI said ${name[m.ai] || m.ai})` : ""}: ${m.title} [${m.site || ""}]`).join("\n"),
  `THE AI'S RECENT DECISIONS (last 7 days, Important and Notable only, ${seen.length}; everything else was judged not important):\n` +
    seen.map(it => `- ${name[it.ai.l]}${it.ai.by === "owner" ? " (owner)" : ""}: ${it.title}${it.ai.w ? " | why: " + it.ai.w : ""}`).join("\n"),
].join("\n\n");
const write = system => ask("guides", { model: MODEL, max_tokens: 16000, output_config: { effort: "medium" }, system, messages: [{ role: "user", content: evidence }] }, { timeout: 280e3 });
const [oldGuide, newGuide] = await Promise.all([write(GUIDE_WRITER), write(NEW_WRITER)]);
console.log(`guides written: today's way ${oldGuide.split(/\s+/).length} words, new way ${newGuide.split(/\s+/).length} words; $${spent.guides.toFixed(3)}`);
if (oldGuide.length < 200 || newGuide.length < 200) throw new Error("a guide came back empty");

const ex = known.slice(0, 150), oldSys = withExamples(ex, oldGuide), newSys = withExamples(ex, newGuide).replace(OLD_INTRO, () => NEW_INTRO);
if (newSys.includes(OLD_INTRO) || !newSys.includes(NEW_INTRO)) throw new Error("intro not swapped");
const arms = { "today's way": oldSys, "new way": newSys, "no guide": withExamples(ex) };
const got = {}, bad = {};
const rate = async (arm, it, run) => {
  const text = await ask(arm, { model: MODEL, max_tokens: 2000, output_config: { effort: "low" }, system: [{ type: "text", text: arms[arm], cache_control: { type: "ephemeral", ttl: "1h" } }], messages: [{ role: "user", content: `Source: ${it.site}\nHeadline: ${it.title}` }] });
  const r = readAnswer(text); if (r) got[`${arm}|${run}|${it.id}`] = r.l; else bad[arm] = (bad[arm] || 0) + 1;
};
const jobs = [];
for (const arm of Object.keys(arms)) for (const run of arm === "no guide" ? [1] : [1, 2]) for (const it of [...hidden, ...plain]) jobs.push([arm, it, run]);
for (const arm of Object.keys(arms)) { const i = jobs.findIndex(j => j[0] === arm); await rate(...jobs.splice(i, 1)[0]); } // the first call fills the cache
await Promise.all(Array.from({ length: 5 }, async () => { while (jobs.length) await rate(...jobs.shift()); }));

const n = { major: 2, notable: 1, normal: 0 };
for (const arm of Object.keys(arms)) for (const run of arm === "no guide" ? [1] : [1, 2]) {
  const l = hidden.map(m => ({ m, g: got[`${arm}|${run}|${m.id}`] })).filter(x => x.g), ok = f => { const a = l.filter(f); return `${a.filter(x => x.g === x.m.level).length}/${a.length}`; };
  console.log(`\n${arm}, run ${run}: right ${ok(() => 1)} | corrections ${ok(x => x.m.ai && x.m.ai !== x.m.level)} | ${L.map(v => `${v} ${ok(x => x.m.level === v)}`).join(", ")}`);
  console.log(`   too high ${l.filter(x => n[x.g] > n[x.m.level]).length}, too low ${l.filter(x => n[x.g] < n[x.m.level]).length}, two steps off ${l.filter(x => Math.abs(n[x.g] - n[x.m.level]) === 2).length}`);
  console.log(`   ordinary headlines: ${tally(plain, it => got[`${arm}|${run}|${it.id}`])}`);
}
for (const arm of ["today's way", "new way"]) { const a = [...hidden, ...plain], s = a.filter(it => got[`${arm}|1|${it.id}`] === got[`${arm}|2|${it.id}`]).length; console.log(`\n${arm}: same answer in both runs ${s}/${a.length}; unreadable ${bad[arm] || 0}`); }
console.log(`\ncost $${Object.values(spent).reduce((a, b) => a + b, 0).toFixed(2)}: ${Object.entries(spent).map(([k, v]) => `${k} $${v.toFixed(3)}`).join(", ")}`);
