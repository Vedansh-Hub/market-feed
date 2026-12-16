// Checks that wire summaries which only repeat the headline (behind an agency
// code like "GLOBAL-FOREX:") are hidden, and real summaries are kept.
//   node test/check-summaries.mjs
import { readFile } from "node:fs/promises";
const html = await readFile("docs/index.html", "utf8");
const i = html.indexOf("  const WIRE_CODE"), j = html.indexOf("  function enrich(it)");
const { repeatsHeadline } = new Function(html.slice(i, j) + "; return { repeatsHeadline };")();
const cases = [ // [headline, summary, hidden?]
  ["Dollar scales new highs as yen slides", "GLOBAL-FOREX:Dollar scales new highs as yen slides", true],
  ["US stocks close higher as tech rebounds", "USA-STOCKS/ (UPDATE 5, GRAPHIC):US STOCKS-US stocks close higher as tech rebounds", true],
  ["Gold rises on bargain hunting; inflation fears keep Fed hike bets alive", "GLOBAL-PRECIOUS/ (UPDATE 8):PRECIOUS-Gold rises on bargain hunting; inflation fears keep Fed hike bets alive", true],
  ["Principal Financial restores systems after nearly two-week cyberattack", "PRINCIPAL-FINANCIAL-OUTAGE:Principal Financial restores systems after nearly two-week cyberattack", true],
  ["Dollar scales new highs", "GLOBAL-FOREX:The dollar rose to a record against the yen on Thursday as traders bet on further rate hikes", false],
  ["Sensex jumps 500 points", "Sensex jumps 500 points as banks rally; Nifty above 26,000", false],
  ["RBI cuts repo rate", "RBI: The central bank cut the repo rate by 25 bps", false],
];
let bad = 0;
for (const [t, s, want] of cases) if (repeatsHeadline(t, s) !== want) { bad++; console.log(`WRONG | ${want ? "should hide" : "should keep"}: ${s}`); }
console.log(bad ? `${bad} of ${cases.length} summaries handled wrongly` : `All ${cases.length} summaries handled correctly`);
process.exit(bad ? 1 : 0);
