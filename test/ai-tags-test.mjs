// Tags test (owner, 18 Dec: "build it, show me results"): rates the newest ~1,000 real headlines with the
// rating instructions that now include the tag list (worker/tags.js) and compares Opus's tags with
// today's keyword tags. Report only: nothing on the site changes. Runs in GitHub Actions
// ("Important AI check", models = "tags-test").   ANTHROPIC_API_KEY=… node test/ai-tags-test.mjs [count]
import { readFile } from "node:fs/promises";
import { apiClient, rateOne, SYSTEM_TAGGED, MODEL } from "../worker/rate.js";
import { TAGS } from "../worker/tags.js";
const WANT = +(process.argv[2] || 1000);
const html = await readFile("docs/index.html", "utf8");
const start = html.indexOf("const TOPICS = [");
const TOPICS = eval(html.slice(start, html.indexOf("];", start) + 2).replace("const TOPICS =", "").replace(/;\s*$/, ""));
const oldTags = title => TOPICS.filter(([, re]) => re.test(title)).map(([l]) => l);

const set = [], seen = new Set();
let after = null;
while (set.length < WANT) {
  const d = await (await fetch("https://api.mktflash.in/archive" + (after ? "?after=" + encodeURIComponent(JSON.stringify(after)) : ""), { headers: { Origin: "https://mktflash.in" } })).json();
  for (const it of d.items || []) {
    const k = it.title.trim().toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k); set.push({ title: it.title.trim(), site: it.site || "", old: oldTags(it.title) });
    if (set.length >= WANT) break;
  }
  if (!d.after || !(d.items || []).length) break;
  after = d.after;
}
console.log(`${set.length} headlines`);

const client = apiClient(process.env.ANTHROPIC_API_KEY);
let i = 0, fails = 0;
const ms = [];
async function lane() {
  while (i < set.length) {
    const it = set[i++];
    const t0 = Date.now();
    try { const r = await rateOne(client, SYSTEM_TAGGED, it.title, it.site, MODEL); if (r) { it.lv = r.l; it.neu = r.t; } else fails++; }
    catch (e) { fails++; }
    ms.push(Date.now() - t0);
  }
}
await Promise.all(Array.from({ length: 16 }, lane));
ms.sort((a, b) => a - b);
const done = set.filter(x => x.neu);
console.log(`rated ${done.length}, failed ${fails}, median ${ms[ms.length >> 1]} ms`);

const count = (arr, key) => { const c = {}; for (const x of arr) for (const t of x[key] || []) c[t] = (c[t] || 0) + 1; return c; };
const oc = count(done, "old"), nc = count(done, "neu");
const out = [];
const p = s => out.push(s);
p(`# Tags test: ${done.length} newest headlines\n`);
p(`- Today (keywords): ${done.filter(x => !x.old.length).length} untagged, ${done.filter(x => x.old.length > 4).length} with more than 4 tags, ${Object.keys(oc).length} of ${TOPICS.length} tags used`);
p(`- Opus (70 + specific new tags): ${done.filter(x => !x.neu.length).length} untagged, ${Object.keys(nc).length} of ${TAGS.length} tags used`);
for (const lv of ["major", "notable"]) {
  const g = done.filter(x => x.lv === lv);
  p(`- ${lv === "major" ? "Important" : "Notable"} headlines (${g.length}): untagged today ${g.filter(x => !x.old.length).length}, untagged with Opus ${g.filter(x => !x.neu.length).length}`);
}
p(`\n## How often each tag fired\n\n### Today's 70\n`);
p(TOPICS.map(([l]) => `${l} ${oc[l] || 0}`).join(" · "));
p(`\n### Opus (fixed list; open commodity tags listed after)\n`);
p(TAGS.map(([l]) => `${l} ${nc[l] || 0}`).join(" · "));
p("\nOpen commodity tags: " + (Object.keys(nc).filter(t => !TAGS.some(([n]) => n === t)).map(t => `${t} ${nc[t]}`).join(" · ") || "none"));
// Same random 100 every run (seeded), for hand-checking.
let seed = 42; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = [...done].sort(() => rnd() - 0.5).slice(0, 100);
p(`\n## 100 random headlines: today → Opus\n\n| # | Headline | Today | Opus |\n|---|---|---|---|`);
pick.forEach((x, n) => p(`| ${n + 1} | ${x.title.replace(/\|/g, "/").slice(0, 110)} | ${x.old.join(", ") || "—"} | ${x.neu.join(", ") || "—"} |`));
const red = done.filter(x => x.lv === "major");
p(`\n## All Important (red) headlines: today → Opus\n\n| Headline | Today | Opus |\n|---|---|---|`);
red.forEach(x => p(`| ${x.title.replace(/\|/g, "/").slice(0, 110)} | ${x.old.join(", ") || "—"} | ${x.neu.join(", ") || "—"} |`));
console.log("=====REPORT=====\n" + out.join("\n") + "\n=====END=====");
console.log("=====RAW=====\n" + JSON.stringify(done.map(x => [x.title, x.site, x.lv, x.old, x.neu])) + "\n=====END=====");
