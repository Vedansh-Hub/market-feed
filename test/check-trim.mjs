// Checks the rule that trims a long-open tab back to the newest headlines (TODO 2.9):
// newest 1,000 kept, protected ones (unread, "Arrived late", waiting) kept, and a story
// is kept or dropped together with all its copies.
//   node test/check-trim.mjs
import { readFile } from "node:fs/promises";
const html = await readFile("docs/index.html", "utf8");
const i = html.indexOf("  function pickTrim("), j = html.indexOf("  function trimOld(");
const { pickTrim } = new Function(html.slice(i, j) + "; return { pickTrim };")();
let bad = 0;
const check = (ok, what) => { if (!ok) { bad++; console.log("WRONG | " + what); } };
// 1,200 headlines, one a minute; item 0 is the newest.
const mk = n => Array.from({ length: n }, (_, k) => { const it = { id: "h" + k, date: new Date(Date.UTC(2026, 11, 18, 12) - k * 60e3), dups: [] }; it.group = it; return it; });

let all = mk(1200);
let drop = pickTrim(all, 1000, () => false);
check(drop.length === 200, `plain: drops 200 (got ${drop.length})`);
check(drop.every(it => +it.id.slice(1) >= 1000), "plain: only the oldest 200 are dropped");

all = mk(1200);
const keepIds = new Set(["h1100", "h1199"]);
drop = pickTrim(all, 1000, it => keepIds.has(it.id));
check(drop.length === 198 && !drop.some(it => keepIds.has(it.id)), "protected (unread / Arrived late) old headlines are kept");

// A story whose first copy is old (h1005) but a later copy is recent (h10): both kept.
all = mk(1200);
const head = all[1005], copy = all[10];
copy.group = head; head.dups = [copy];
drop = pickTrim(all, 1000, () => false);
check(!drop.includes(head) && !drop.includes(copy), "a kept copy keeps its story's first headline");
// A story entirely old: both copies go.
all = mk(1200);
all[1100].group = all[1050]; all[1050].dups = [all[1100]];
drop = pickTrim(all, 1000, () => false);
check(drop.includes(all[1050]) && drop.includes(all[1100]), "an old story goes with all its copies");
// Protected copy keeps its story.
all = mk(1200);
all[1100].group = all[1150]; all[1150].dups = [all[1100]];
drop = pickTrim(all, 1000, it => it === all[1100]);
check(!drop.includes(all[1150]), "a protected copy keeps its story's first headline");
// Under the limit: nothing dropped.
check(pickTrim(mk(900), 1000, () => false).length === 0, "under 1,000: nothing dropped");

console.log(bad ? `${bad} trim checks wrong` : "All 7 trim checks passed");
process.exit(bad ? 1 : 0);
