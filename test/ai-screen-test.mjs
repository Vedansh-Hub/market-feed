// Haiku screen before Opus (owner, 20 Dec, cost ideas 1 + 3). Report only: nothing on the site changes.
// Takes the headlines Opus already rated (archive items with ai.l), asks Haiku with SCREEN_SYSTEM
// (worker/rate.js) for its screen answer + tags, and reports:
//   - recall: of Opus's Important / Notable (and the owner's own marks), how many Haiku would have passed on
//   - how many Opus calls the screen saves (headlines Haiku would have called "routine")
//   - the tags compared with today's separate Haiku tag call (stored ai.t)
// Workflow "Important AI check", models = "screen-test".   ANTHROPIC_API_KEY=… node test/ai-screen-test.mjs [rated count]
import { apiClient, screenOne, screenWithMarks, SCREEN_MODEL } from "../worker/rate.js";
const WANT = +(process.argv[2] || 3000), MODEL = process.env.SCREEN_MODEL || SCREEN_MODEL;
const PRICE = { "claude-haiku-5-5": [0.10, 0.50], "claude-sonnet-5-5": [2, 10] }[MODEL] || [0.10, 0.50];

const set = [], seen = new Set();
let after = null, pages = 0, scanned = 0;
while (set.length < WANT && pages++ < 150) {
  const d = await (await fetch("https://api.mktflash.in/archive" + (after ? "?after=" + encodeURIComponent(JSON.stringify(after)) : ""), { headers: { Origin: "https://mktflash.in" } })).json();
  for (const it of d.items || []) {
    scanned++;
    const k = it.title.trim().toLowerCase();
    if (seen.has(k) || !it.ai || !it.ai.l) continue;
    seen.add(k);
    set.push({ title: it.title.trim(), site: it.site || "", l: it.ai.l, by: it.ai.by || "", t0: it.ai.t || null, pub: it.published });
    if (set.length >= WANT) break;
  }
  if (!d.after || !(d.items || []).length) break;
  after = d.after;
}
console.log(`scanned ${scanned} archive headlines, ${set.length} rated by Opus (or marked by the owner), ${set.at(-1)?.pub} → ${set[0]?.pub}`);

// The owner's flags (archive items marked by the owner) go into the screen's instructions, like live. MARKS=0 = without.
const marks = process.env.MARKS === "0" ? [] : set.filter(x => x.by === "owner").map(x => ({ title: x.title, level: x.l }));
const SYS = screenWithMarks(marks);
console.log(`owner's Important/Notable flags in the screen's instructions: ${marks.filter(m => m.level !== "normal").length}`);
const client = apiClient(process.env.ANTHROPIC_API_KEY);
let i = 0, fails = 0, inTok = 0, cacheW = 0, cacheR = 0, outTok = 0;
const ms = [];
async function lane() {
  while (i < set.length) {
    const it = set[i++], t = Date.now();
    try {
      const r = await screenOne(client, it.title, it.site, MODEL, SYS);
      if (r) { it.screen = r.screen; it.tags = r.t; const u = r.usage || {}; inTok += u.input_tokens || 0; cacheW += u.cache_creation_input_tokens || 0; cacheR += u.cache_read_input_tokens || 0; outTok += u.output_tokens || 0; }
      else { fails++; if (fails <= 3) { const raw = await client.messages.create({ model: MODEL, max_tokens: 1000, output_config: { effort: "low" }, system: [{ type: "text", text: SYS }], messages: [{ role: "user", content: `Source: ${it.site}\nHeadline: ${it.title}` }] }); console.log("unreadable answer:", it.title, "→", raw.stop_reason, JSON.stringify(raw.content).slice(0, 300)); } }
    } catch (e) { fails++; if (fails < 5) console.log("error", e.status, e.message); }
    ms.push(Date.now() - t);
  }
}
await Promise.all(Array.from({ length: 12 }, lane));
ms.sort((a, b) => a - b);
const done = set.filter(x => x.screen);
const L = ["major", "notable", "normal"], S = ["major", "notable", "unsure", "routine"];
const cnt = (f) => done.filter(f).length;
const pct = (a, b) => b ? (100 * a / b).toFixed(1) + "%" : "-";

let md = `# Haiku screen test (${new Date().toISOString().slice(0, 16)} UTC)\n\n`;
md += `Model ${MODEL}. ${done.length} headlines Opus had rated (${set.at(-1)?.pub?.slice(0, 10)} to ${set[0]?.pub?.slice(0, 10)}), ${fails} failed. Median ${ms[ms.length >> 1]} ms.\n\n`;
md += `## Opus level (rows) vs Haiku screen (columns)\n\n| Opus | n | ${S.join(" | ")} |\n|---|---|${S.map(() => "---").join("|")}|\n`;
for (const l of L) md += `| ${l} | ${cnt(x => x.l === l)} | ${S.map(s => cnt(x => x.l === l && x.screen === s)).join(" | ")} |\n`;
md += `\n## Two possible cut-offs\n\n| Sent to Opus | Important kept | Notable kept | Owner's marks kept | Opus calls saved |\n|---|---|---|---|---|\n`;
for (const [name, pass] of [["all but routine", s => s !== "routine"], ["only major/notable", s => s === "major" || s === "notable"]]) {
  const maj = done.filter(x => x.l === "major"), not = done.filter(x => x.l === "notable"), own = done.filter(x => x.by === "owner" && x.l !== "normal");
  md += `| ${name} | ${cnt(x => x.l === "major" && pass(x.screen))}/${maj.length} (${pct(cnt(x => x.l === "major" && pass(x.screen)), maj.length)}) | ${cnt(x => x.l === "notable" && pass(x.screen))}/${not.length} (${pct(cnt(x => x.l === "notable" && pass(x.screen)), not.length)}) | ${own.filter(x => pass(x.screen)).length}/${own.length} | ${cnt(x => !pass(x.screen))} of ${done.length} (${pct(cnt(x => !pass(x.screen)), done.length)}) |\n`;
}
// tags vs today's Haiku tag call
const withOld = done.filter(x => Array.isArray(x.t0));
const same = withOld.filter(x => JSON.stringify([...x.t0].sort()) === JSON.stringify([...x.tags].sort())).length;
const first = withOld.filter(x => (x.t0[0] || "") === (x.tags[0] || "")).length;
const oldN = withOld.reduce((a, x) => a + x.t0.length, 0), found = withOld.reduce((a, x) => a + x.t0.filter(t => x.tags.includes(t)).length, 0);
const notMarked = done.filter(x => x.by !== "owner" && x.l !== "normal");
md += `\nThe owner's ${marks.filter(m => m.level !== "normal").length} Important/Notable flags were in Haiku's instructions (as live). Fair check, leaving out the flagged headlines themselves: ${notMarked.filter(x => x.screen !== "routine").length}/${notMarked.length} Important/Notable passed on.\n`;
md += `\n## Tags vs today's separate tag call (${withOld.length} headlines)\n\nIdentical tag set: ${pct(same, withOld.length)}. Same first tag: ${pct(first, withOld.length)}. Today's tags found again: ${pct(found, oldN)}. Tags per headline: today ${(oldN / withOld.length).toFixed(2)}, screen ${(withOld.reduce((a, x) => a + x.tags.length, 0) / withOld.length).toFixed(2)}.\n`;
const cost = ((inTok + cacheW * 1.25 + cacheR * 0.1) * PRICE[0] + outTok * PRICE[1]) / 1e6;
md += `\n## Cost of this run\n\nTokens: in ${inTok}, cache write ${cacheW}, cache read ${cacheR}, out ${outTok}. About $${cost.toFixed(2)} for ${done.length} headlines = $${(cost / done.length * 800 * 30).toFixed(2)}/month at 800 a day.\n`;
const miss = done.filter(x => x.l !== "normal" && x.screen === "routine");
md += `\n## Important/Notable that Haiku called routine (${miss.length})\n\n` + miss.map(x => `- **${x.l === "major" ? "Important" : "Notable"}**${x.by === "owner" ? " (owner's mark)" : ""}: ${x.title} _(${x.site})_`).join("\n") + "\n";
const soft = done.filter(x => x.l !== "normal" && x.screen === "unsure");
md += `\n## Important/Notable that Haiku called only "unsure" (${soft.length})\n\n` + soft.map(x => `- ${x.l === "major" ? "Important" : "Notable"}: ${x.title} _(${x.site})_`).join("\n") + "\n";
console.log("=====REPORT=====\n" + md + "=====END=====");
