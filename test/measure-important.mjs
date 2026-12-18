// Measures how well "Important" works on a hand-labelled set of real headlines
// (test/important-set.json: major / notable / normal, checked by the owner).
//   node test/measure-important.mjs                 today's rules (docs/index.html)
//   node test/measure-important.mjs <answers.json>  an AI's answers too ({title: "major"|"notable"|"normal"})
// "Important" = major or notable. Prints hits, misses and false alarms.
import { readFile } from "node:fs/promises";
const html = await readFile("docs/index.html", "utf8");
const start = html.indexOf("// ---------- Importance score ----------");
const end = html.indexOf("const IMPORTANT_AT = 3;", start);
const block = html.slice(start, html.indexOf("\n  }\n", end) + 4);
const { importance, IMPORTANT_AT } = new Function(block + "; return { importance, IMPORTANT_AT };")();
const set = JSON.parse(await readFile("test/important-set.json", "utf8"));

function report(name, guess) { // guess(item) → "major" | "notable" | "normal"
  const imp = l => l === "major" || l === "notable";
  let tp = 0, fp = 0, fn = 0, majorHit = 0, majors = 0, exact = 0; const miss = [], wrong = [];
  for (const it of set) {
    const g = guess(it);
    if (g === it.label) exact++;
    if (it.label === "major") { majors++; if (imp(g)) majorHit++; }
    if (imp(it.label) && imp(g)) tp++;
    else if (imp(g)) { fp++; wrong.push(it); }
    else if (imp(it.label)) { fn++; miss.push(it); }
  }
  const pct = (a, b) => b ? Math.round(100 * a / b) + "%" : "–";
  console.log(`\n=== ${name}`);
  console.log(`Important caught: ${tp} of ${tp + fn} (${pct(tp, tp + fn)}) · Major caught: ${majorHit} of ${majors} (${pct(majorHit, majors)})`);
  console.log(`False alarms: ${fp} (${pct(fp, tp + fp)} of what it marked) · exact level right: ${pct(exact, set.length)}`);
  for (const it of miss) console.log(`  MISSED  [${it.label}] ${it.title}`);
  for (const it of wrong) console.log(`  WRONG   [${it.label}] ${it.title}`);
  return { tp, fp, fn };
}

report("Today's rules (red = notable, since the rules have no levels)",
  it => importance(it.title, it.site).score >= IMPORTANT_AT ? "notable" : "normal");
if (process.argv[2]) {
  const ans = JSON.parse(await readFile(process.argv[2], "utf8"));
  report(`AI answers (${process.argv[2]})`, it => ans[it.title] || "normal");
}
