// Live feed: does the guide work better as "extra checks" than as rules to follow? (owner, 27 Dec) Changes nothing on the site.
// The owner's marks are cut into three parts. For each part: two guides are written from the OTHER marks, one with today's
// instructions, one with the new ones; then Opus rates the part's headlines with each guide, twice, the way the live feed does.
// So every mark is guessed by an AI that never saw it. Also 40 ordinary headlines, to see whether the number of Important /
// Notable would move. Half-price batches, about $1. The repo is public: only counts are printed.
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

const PARTS = 3, PLAIN = 40;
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
// requests = [{id, what, body}] → Map id → text
async function batch(requests) {
  const b = await client.batches.create(requests.map(r => ({ custom_id: r.id, params: r.body })));
  console.log(`${requests.length} requests, ${b.id}`);
  let info;
  for (let i = 0; i < 80; i++) { await new Promise(r => setTimeout(r, 20e3)); info = await client.batches.get(b.id); if (info.processing_status === "ended") break; }
  if (info.processing_status !== "ended") throw new Error("the batch took too long");
  const what = new Map(requests.map(r => [r.id, r.what])), out = new Map();
  for (const line of (await client.batches.results(info.results_url)).split("\n").filter(Boolean)) {
    const x = JSON.parse(line), m = x.result?.message;
    if (!m) { console.log("no answer:", x.custom_id, x.result?.type); continue; }
    const w = what.get(x.custom_id);
    spent[w] = (spent[w] || 0) + costOf({ model: MODEL, batch: 1, ...useOf(m.usage) });
    out.set(x.custom_id, m.content.filter(c => c.type === "text").map(c => c.text).join("").trim());
  }
  return out;
}
const total = () => Object.values(spent).reduce((a, b) => a + b, 0);
const hash = s => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7), byChance = (a, b) => hash(a.id) - hash(b.id);
const words = t => new Set(String(t).toLowerCase().match(/[a-z0-9]{4,}/g) || []);
const alike = (a, b) => { const A = words(a), B = words(b); let n = 0; for (const w of A) if (B.has(w)) n++; return n >= 4 && n / Math.min(A.size, B.size) >= .5; };
// Each level is dealt out over the parts like cards, so every part has some of each.
const parts = Array.from({ length: PARTS }, () => ({ hidden: [] }));
let k = 0;
for (const lv of L) for (const m of marks.filter(m => m.level === lv).sort(byChance)) parts[k++ % PARTS].hidden.push(m);
const markIds = new Set(marks.map(m => m.id));
const plain = fresh.filter(it => !markIds.has(it.id) && !it.g && it.ai?.by !== "owner").sort(byChance).slice(0, PLAIN);
const name = { major: "Important", notable: "Notable", normal: "Not important" };
for (const p of parts) {
  // Another copy of a hidden story among what the AI sees would give the answer away: left out.
  const free = x => !p.hidden.some(h => h.id === x.id || alike(h.title, x.title));
  p.known = marks.filter(free);
  const seen = recent.filter(free);
  p.evidence = [
    "THE OWNER'S DEFINITION (fixed):\n" + SYSTEM_OWNER.slice(0, SYSTEM_OWNER.indexOf("Answer with only JSON")).trim(),
    "THE CURRENT GUIDE:\n(none yet: write the first version)", // today's guide knows the hidden marks
    `THE OWNER'S MARKS (${p.known.length}, newest first; "AI said" = what the AI had decided before the owner corrected it):\n` +
      p.known.map(m => `- ${name[m.level]}${m.ai && m.ai !== m.level ? ` (AI said ${name[m.ai] || m.ai})` : ""}: ${m.title} [${m.site || ""}]`).join("\n"),
    `THE AI'S RECENT DECISIONS (last 7 days, Important and Notable only, ${seen.length}; everything else was judged not important):\n` +
      seen.map(it => `- ${name[it.ai.l]}${it.ai.by === "owner" ? " (owner)" : ""}: ${it.title}${it.ai.w ? " | why: " + it.ai.w : ""}`).join("\n"),
  ].join("\n\n");
}
console.log(`hidden per part: ${parts.map(p => `${p.hidden.length} (known ${p.known.length})`).join(", ")}; ordinary ${plain.length}`);

const WAY = { old: "today's way", new: "new way", none: "no guide" }, WRITERS = { old: GUIDE_WRITER, new: NEW_WRITER };
const asks = [];
for (const w of ["old", "new"]) parts.forEach((p, i) => asks.push({ id: `g_${w}_${i}`, what: "guides",
  body: { model: MODEL, max_tokens: 16000, output_config: { effort: "medium" }, system: WRITERS[w], messages: [{ role: "user", content: p.evidence }] } }));
const guides = await batch(asks);
const size = w => parts.map((p, i) => (guides.get(`g_${w}_${i}`) || "").split(/\s+/).length);
console.log(`guides written: today's way ${size("old").join(" / ")} words, new way ${size("new").join(" / ")} words; $${total().toFixed(3)}`);
if ([...size("old"), ...size("new")].some(n => n < 60)) throw new Error("a guide came back empty");
if (total() > .8) throw new Error("the guides cost more than expected: stopped");
parts.forEach((p, i) => {
  const now = withExamples(p.known, guides.get(`g_new_${i}`));
  if (!now.includes(OLD_INTRO)) throw new Error("intro not found");
  p.sys = { old: withExamples(p.known, guides.get(`g_old_${i}`)), new: now.replace(OLD_INTRO, () => NEW_INTRO), none: withExamples(p.known) };
});
const jobs = [];
const add = (w, run, i, it, n) => jobs.push({ id: `r_${w}_${run}_${i}_${n}`, what: "ratings, " + WAY[w], w, run, it,
  body: { model: MODEL, max_tokens: 2000, output_config: { effort: "low" }, system: [{ type: "text", text: parts[i].sys[w], cache_control: { type: "ephemeral", ttl: "1h" } }],
    messages: [{ role: "user", content: `Source: ${it.site}\nHeadline: ${it.title}` }] } });
const runs = w => w === "none" ? [1] : [1, 2];
for (const w of ["old", "new", "none"]) parts.forEach((p, i) => { for (const run of runs(w)) p.hidden.forEach((m, n) => add(w, run, i, m, "h" + n)); });
for (const w of ["old", "new"]) plain.forEach((it, n) => add(w, 1, 0, it, "p" + n));
// One direct call per instruction first: it fills the 1-hour cache that the batches then read (10 x cheaper).
await Promise.all(parts.flatMap(p => Object.values(p.sys)).map(async text => {
  const res = await client.messages.create({ model: MODEL, max_tokens: 2000, output_config: { effort: "low" }, system: [{ type: "text", text, cache_control: { type: "ephemeral", ttl: "1h" } }], messages: [{ role: "user", content: "Source: Livemint\nHeadline: Sensex ends flat" }] }, { timeout: 60e3 });
  spent["first calls"] = (spent["first calls"] || 0) + costOf({ model: MODEL, batch: 0, ...useOf(res.usage) });
}));
// In two halves, so a cost that runs away is seen in time.
const answers = await batch(jobs.filter(j => j.run === 1)), got = {};
console.log(`so far $${total().toFixed(2)}`);
if (total() > 1.4) throw new Error("dearer than expected: stopped before the second half");
for (const [id, t] of await batch(jobs.filter(j => j.run === 2))) answers.set(id, t);
let bad = 0;
for (const j of jobs) { const r = readAnswer(answers.get(j.id) || ""); if (r) got[`${j.w}|${j.run}|${j.it.id}`] = r.l; else bad++; }

const step = { major: 2, notable: 1, normal: 0 };
for (const w of ["old", "new", "none"]) for (const run of runs(w)) {
  const l = marks.map(m => ({ m, g: got[`${w}|${run}|${m.id}`] })).filter(x => x.g);
  const ok = f => { const a = l.filter(f); return `${a.filter(x => x.g === x.m.level).length}/${a.length}`; };
  console.log(`\n${WAY[w]}, run ${run}: right ${ok(() => 1)} | where the AI had been corrected ${ok(x => x.m.ai && x.m.ai !== x.m.level)} | ${L.map(v => `${v} ${ok(x => x.m.level === v)}`).join(", ")}`);
  console.log(`   too high ${l.filter(x => step[x.g] > step[x.m.level]).length}, too low ${l.filter(x => step[x.g] < step[x.m.level]).length}, two steps off ${l.filter(x => Math.abs(step[x.g] - step[x.m.level]) === 2).length}`);
  if (w !== "none" && run === 1) console.log(`   ordinary headlines: ${tally(plain, it => got[`${w}|${run}|${it.id}`])} (as rated on the site: ${tally(plain, it => it.ai.l)})`);
}
for (const w of ["old", "new"]) { const a = marks; console.log(`\n${WAY[w]}: same answer in both runs ${a.filter(it => got[`${w}|1|${it.id}`] === got[`${w}|2|${it.id}`]).length}/${a.length}`); }
console.log(`\nunreadable ${bad}; cost $${total().toFixed(2)}: ${Object.entries(spent).map(([x, v]) => `${x} $${v.toFixed(3)}`).join(", ")}`);
