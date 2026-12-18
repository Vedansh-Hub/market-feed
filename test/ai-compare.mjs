// Rates the newest ~1,000 archive headlines (not in the hand-labelled set) with
// several Claude models and today's rules, then lists where they disagree.
// No answer key: agreement between models + the owner's own judgement.
//   ANTHROPIC_API_KEY=… node test/ai-compare.mjs "claude-haiku-5-5 claude-sonnet-5-5 claude-opus-5-5" [count]
import Anthropic from "@anthropic-ai/sdk";
import { readFile, writeFile } from "node:fs/promises";
import { rate } from "./ai-important.mjs";

// The owner's own definition (18 Dec): important = big enough to make a difference.
export const SYSTEM_OWNER = `You pick the important headlines for MKT FLASH, a live news feed read by Indian stock market investors.
A headline is important when it is big enough to make a difference: news that gives investors a big opportunity, or an important heads-up about a coming risk. These are the headlines that should grab a reader's attention. Judge only the headline.

It can come from anywhere, good or bad, in India or the world, for example:
- geopolitics: wars, sanctions, a country banning exports of a key material (like China banning tungsten exports), big trade deals or tariffs
- government action, regulation and policy changes: RBI or Fed rate decisions, SEBI rules, big tax cuts or tax rises, bans, major official data surprises
- a big event at a company: a large fraud, a collapse or default, a huge deal or takeover, a major plant shutdown or disaster, a ban on a big firm
- commodities: a big mine flooding, supply shocks, OPEC cuts, El Nino or monsoon risk, sharp price spikes or crashes
- disasters and shocks: a big cyclone approaching, a terrorist attack, a plane crash, a pandemic scare
- markets: a big crash or a huge rally (not ordinary daily moves of a few hundred points), a currency at a record
- frauds and scandals that hit many investors

Not important: routine daily market reports and small moves, ordinary company results and appointments, broker tips and target prices, opinion, explainers, live blogs, previews, polls and forecasts, routine notices and filings, small local news, sport, lifestyle, and follow-up stories that only repeat news that already broke.

Levels: "major" = big news most investors should see now; "notable" = important for a sector or a group of investors; "normal" = everything else.
Answer with only JSON: {"level":"major|notable|normal","why":"one short line on the opportunity or risk, or empty for normal","sectors":["up to 3 affected sectors, or none"]}`;

const models = (process.argv[2] || "claude-haiku-5-5").split(/\s+/).filter(Boolean);
const WANT = +(process.argv[3] || 1000);
const short = m => m.replace(/^claude-/, "").replace(/-(\d)-(\d)$/, " $1.$2");

// today's rules, from the page (same as measure-important.mjs)
const html = await readFile("docs/index.html", "utf8");
const start = html.indexOf("// ---------- Importance score ----------");
const end = html.indexOf("const IMPORTANT_AT = 3;", start);
const { importance, IMPORTANT_AT } = new Function(html.slice(start, html.indexOf("\n  }\n", end) + 4) + "; return { importance, IMPORTANT_AT };")();

const labelled = new Set(JSON.parse(await readFile("test/important-set.json", "utf8")).map(i => i.title.toLowerCase()));
const set = [], seen = new Set();
let after = null;
while (set.length < WANT) {
  const u = "https://api.mktflash.in/archive" + (after ? "?after=" + encodeURIComponent(JSON.stringify(after)) : "");
  const d = await (await fetch(u)).json();
  for (const it of d.items || []) {
    const k = it.title.trim().toLowerCase();
    if (seen.has(k) || labelled.has(k)) continue;
    seen.add(k); set.push({ title: it.title.trim(), site: it.site || "", published: it.published });
    if (set.length >= WANT) break;
  }
  if (!d.after || !(d.items || []).length) break;
  after = d.after;
}
console.log(`${set.length} headlines from ${set.at(-1)?.published} to ${set[0]?.published}`);

const client = new Anthropic({ maxRetries: 8 });
const res = {}; // model → title → {level, why}
const stats = {};
await Promise.all(models.map(async m => {
  res[m] = {}; const ms = []; let inTok = 0, cacheTok = 0, outTok = 0, fails = 0, next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < set.length) {
      const it = set[next++];
      try {
        const r = await rate(client, it.title, it.site, m, SYSTEM_OWNER);
        res[m][it.title] = r; ms.push(r.ms);
        inTok += r.usage.input_tokens + (r.usage.cache_creation_input_tokens || 0);
        cacheTok += r.usage.cache_read_input_tokens || 0; outTok += r.usage.output_tokens;
      } catch (e) { fails++; res[m][it.title] = { level: "normal", why: "", error: e.message }; }
    }
  }));
  ms.sort((a, b) => a - b);
  stats[m] = { median: ms[ms.length >> 1], p90: ms[Math.floor(ms.length * 0.9)], inTok, cacheTok, outTok, fails };
  console.log(`${m} done: ${JSON.stringify(stats[m])}`);
}));

const imp = l => l === "major" || l === "notable";
const rules = it => importance(it.title, it.site).score >= IMPORTANT_AT;
const L = [];
L.push(`# Important: ${models.map(short).join(" vs ")} on ${set.length} real headlines`, "");
L.push(`Headlines: newest ${set.length} in the archive (${set.at(-1)?.published?.slice(0, 10)} to ${set[0]?.published?.slice(0, 10)}), not in the labelled test.`, "");
L.push("| | Marked red | Major | Notable | Median time | Slowest 10% | Tokens in / cached / out | Failed |", "|---|---|---|---|---|---|---|---|");
L.push(`| Today's rules | ${set.filter(rules).length} | – | – | instant | – | – | – |`);
for (const m of models) {
  const v = Object.values(res[m]); const s = stats[m];
  L.push(`| ${short(m)} | ${v.filter(r => imp(r.level)).length} | ${v.filter(r => r.level === "major").length} | ${v.filter(r => r.level === "notable").length} | ${s.median} ms | ${s.p90} ms | ${s.inTok} / ${s.cacheTok} / ${s.outTok} | ${s.fails} |`);
}
const lv = (m, t) => res[m][t]?.level || "normal";
const ref = models.find(m => m.includes("opus"));
if (ref) for (const m of models) if (m !== ref) {
  let both = 0, onlyRef = 0, onlyM = 0;
  for (const it of set) { const a = imp(lv(ref, it.title)), b = imp(lv(m, it.title)); if (a && b) both++; else if (a) onlyRef++; else if (b) onlyM++; }
  L.push("", `${short(m)} vs ${short(ref)}: both red ${both} · only ${short(ref)} red ${onlyRef} · only ${short(m)} red ${onlyM}`);
}
{ let both = 0, onlyRef = 0, onlyR = 0; if (ref) for (const it of set) { const a = imp(lv(ref, it.title)), b = rules(it); if (a && b) both++; else if (a) onlyRef++; else if (b) onlyR++; }
  if (ref) L.push("", `Today's rules vs ${short(ref)}: both red ${both} · only ${short(ref)} red ${onlyRef} · only rules red ${onlyR}`); }
const allRed = set.filter(it => models.every(m => imp(lv(m, it.title))));
const split = set.filter(it => { const n = models.filter(m => imp(lv(m, it.title))).length; return n > 0 && n < models.length; });
const rulesOnly = set.filter(it => rules(it) && models.every(m => !imp(lv(m, it.title))));
L.push("", `All ${models.length} models agree red: ${allRed.length} · models disagree: ${split.length} · rules red but no model: ${rulesOnly.length}`, "");
const row = it => `- ${it.title} _(${it.site})_ — ` + models.map(m => `${short(m)}: **${lv(m, it.title)}**`).join(", ") + ` · rules: ${rules(it) ? "red" : "grey"}`;
L.push(`## Models disagree (${split.length}) — your call decides who is right`, "", ...split.map(row), "");
L.push(`## All models red (${allRed.length})`, "", ...allRed.map(it => row(it) + (res[models.at(-1)][it.title].why ? `\n  - why: ${res[models.at(-1)][it.title].why}` : "")), "");
L.push(`## Rules red, every model grey (${rulesOnly.length})`, "", ...rulesOnly.map(row), "");
await writeFile("ai-compare.md", L.join("\n"));
await writeFile("ai-compare.json", JSON.stringify({ set, res, stats }));
console.log("=====REPORT=====\n" + L.join("\n") + "\n=====END=====");
