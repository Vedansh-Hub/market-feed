// Policy tracker (/policy): the owner's monthly master file is read completely, "What changed" matches the
// owner's own change report, and docs/policy.json was rebuilt after the last md change.
//   node test/check-policy.mjs
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { parse, diff } from "../policy/build.mjs";

let fails = 0;
const ok = (cond, what) => { console.log(`${cond ? "ok  " : "FAIL"} ${what}`); if (!cond) fails++; };
const read = m => parse(readFileSync(new URL(`../policy/${m}.md`, import.meta.url), "utf8"));

// 1. December 2026: the owner's dashboard says 38 tables, 411 rows, 10 sections (+ the "how to use" intro).
// Files are named by the month they cover: the 5 Dec 2026 build is 2026-11.md, the 3 Nov build 2026-10.md.
const dec = read("2026-11"), nov = read("2026-10");
ok(dec.tables === 38 && dec.rows === 411, `Dec 2026: 38 tables / 411 rows (got ${dec.tables} / ${dec.rows})`);
ok(dec.sections.map(s => s.n).join(",") === "0,1,2,3,4,5,6,7,8,9,10", "Dec 2026: sections 0-10 in order");
ok(dec.asOf === "5 December 2026", `Dec 2026: date read from the file (${dec.asOf})`);
const cells = dec.sections.flatMap(s => s.blocks.filter(b => b.t === "table").flatMap(b => b.rows.map(r => r.c.length === b.head.length)));
ok(cells.every(Boolean), "every row has as many cells as its table's header");
const pli = dec.sections[1].blocks.find(b => b.t === "table").rows.find(r => r.key.includes("medical devices"));
ok(pli && pli.p === "PLI 1.0 (14 sectors)", "PLI sub-rows know their parent scheme");

// 2. November → December = the owner's change report of 5 Dec 2026: 28 added, 44 revised, 11 removed.
const c = diff(nov, dec);
ok(c.added.length === 28 && c.revised.length === 44 && c.removed.length === 11,
  `Nov → Dec: 28 added / 44 revised / 11 removed (got ${c.added.length} / ${c.revised.length} / ${c.removed.length})`);
ok(c.added.some(a => a.c[0].includes("Construction & Infrastructure Equipment")), "CIE scheme counted as added");
ok(c.removed.some(r => r.c[0].includes("REPM award")), "old watchlist item 'REPM award' counted as removed");
const med = c.revised.find(r => r.name.includes("Medical devices"));
ok(med && med.fields.map(f => f.f).join(",") === "Period,Status,Demand created", "Medical devices: Period, Status, Demand created revised");
// December 2026 (built 30 Dec, more detailed): the owner's change report says 51 / 158 / 6, the dashboard 38 tables / 456 rows.
const d12 = read("2026-12"), c12 = diff(dec, d12);
ok(d12.tables === 38 && d12.rows === 456 && d12.asOf === "30 December 2026", `Dec build: 38 tables / 456 rows, 30 December 2026 (got ${d12.tables} / ${d12.rows}, ${d12.asOf})`);
ok([c12.added.length, c12.revised.length, c12.removed.length].join("/") === "51/158/6", `Nov → Dec 2026: 51/158/6 (got ${[c12.added.length, c12.revised.length, c12.removed.length].join("/")})`);
// Older months. Sep → Nov = the owner's 3 Nov report (there was no October build): 30 / 73 / 11.
// Aug → Sep differs from the owner's 2 Sep report ON PURPOSE: in August the watchlist heading carried a date,
// which made the owner's report count the whole watchlist as new; here rows are matched inside section 10
// whatever its heading says, so only the items that really changed count.
const aug = read("2026-07"), sep = read("2026-08");
const n = c => [c.added.length, c.revised.length, c.removed.length].join("/");
ok(n(diff(sep, nov)) === "30/73/11", `Sep → Nov: 30/73/11 like the owner's report (got ${n(diff(sep, nov))})`);
ok(n(diff(aug, sep)) === "17/24/9", `Aug → Sep: 17/24/9 (got ${n(diff(aug, sep))})`);
ok(diff(aug, sep).revised.some(r => r.name.includes("Storage VGF")), "Aug → Sep: a watchlist item whose wording changed counts as updated, not new");
ok(diff(dec, dec).added.length + diff(dec, dec).revised.length + diff(dec, dec).removed.length === 0, "same file twice = no changes");

// 3. A broken table is reported, not silently shown wrong.
let threw = false;
try { parse("# SECTION 1 — X\n| a | b |\n|---|---|\n| 1 | 2 | 3 |\n"); } catch { threw = true; }
ok(threw, "a row with too many cells stops the build");

// 4. The page's data was rebuilt after the last change to policy/*.md.
try { execFileSync(process.execPath, [new URL("../policy/build.mjs", import.meta.url).pathname, "--check"], { stdio: "pipe" }); ok(true, "docs/policy.json is up to date"); }
catch (e) { ok(false, "docs/policy.json is up to date: " + String(e.stderr || e.message).trim()); }

if (fails) { console.error(`${fails} check(s) failed`); process.exit(1); }
console.log("all policy checks passed");
