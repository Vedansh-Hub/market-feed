// Market status on trading holidays: the page's own HOLIDAYS list and marketStatus(), run at chosen moments in Indian time.
import { readFileSync } from "node:fs";
const page = readFileSync(new URL("../docs/index.html", import.meta.url), "utf8");
const cut = (a, b) => { const i = page.indexOf(a), j = page.indexOf(b, i); if (i < 0 || j < 0) throw new Error("not found in the page: " + a); return page.slice(i, j); };
const { HOLIDAYS, marketStatus } = new Function(`const TZ = "Asia/Kolkata";${cut("const HOLIDAYS = [", "// -----")}${cut("const fParts = ", "let lastMkt")}return { HOLIDAYS, marketStatus };`)();
let bad = 0;
const ok = (c, t) => { if (!c) bad++; console.log((c ? "ok   " : "FAIL ") + t); };
const at = (d, h = "11:00") => marketStatus(new Date(`${d}T${h}:00+05:30`));

for (const d of HOLIDAYS) {
  const real = new Date(d + "T00:00:00Z"), wd = real.getUTCDay();
  ok(!isNaN(real) && real.toISOString().startsWith(d) && wd > 0 && wd < 6, `${d} is a real weekday`);
  ok(at(d)[1] === "Markets closed" && at(d)[2].includes("(holiday)"), `${d} 11 AM: Markets closed (holiday)`);
}
ok(new Set(HOLIDAYS).size === HOLIDAYS.length, "no date twice");
ok(HOLIDAYS.filter(d => d.startsWith("2027")).length === 10, "2027 has its ten weekday holidays");
// The days around them stay normal, and "opens next" jumps over holidays and weekends.
for (const d of ["2027-01-25", "2027-01-27", "2027-02-19", "2027-04-01", "2027-04-07", "2027-04-16", "2027-11-01"]) ok(at(d)[1] === "Markets open", `${d} 11 AM: Markets open`);
ok(at("2027-01-25", "18:00")[2].endsWith("open Wed 9:15 AM"), "evening before Republic Day: opens Wed");
ok(at("2027-04-13", "18:00")[2].endsWith("open Fri 9:15 AM"), "13 Apr evening: opens Fri, after two holidays");
ok(at("2027-03-25", "18:00")[2].endsWith("open Mon 9:15 AM"), "evening before Good Friday: opens Mon");
ok(at("2027-10-28", "18:00")[2].endsWith("open Mon 9:15 AM"), "evening before Diwali: opens Mon");
console.log(bad ? `${bad} check(s) failed` : "All holiday checks passed"); process.exit(bad ? 1 : 0);
