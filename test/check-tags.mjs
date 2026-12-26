// Checks the keyword groups in docs/index.html on real headlines that were
// tagged wrongly before (or easily could be). Since the tag rework (18 Dec) these groups give only
// the instant chips (QUICK, mapped to the 48 tags) and find commodity/currency stories; Opus picks
// the real tags. The second part checks the page's 48-tag list matches worker/tags.js.
//   node test/check-tags.mjs
import { readFile } from "node:fs/promises";
const html = await readFile("docs/index.html", "utf8");
const start = html.indexOf("const TOPICS = [");
const block = html.slice(start, html.indexOf("];", start) + 2);
const TOPICS = eval(block.replace("const TOPICS =", "").replace(/;\s*$/, ""));
const tags = title => TOPICS.filter(([, re]) => re.test(title)).map(([l]) => l);

const cases = [
  // Wrong tags reported or found on real headlines (summary mentions, ambiguous words)
  ["JP Morgan, Jefferies cut S&P 500 targets as AI risks and Fed uncertainty cloud outlook", ["BROKER VIEW", "US FED", "US MARKETS", "TECH & AI"]],
  ["Stocks to Watch for December 16: Maruti Suzuki, Groww, Grasim Industries, Craftsman Automation and more", ["PRE-MARKET", "AUTO"]],
  ["Top 10@10: Stocks dip despite FII buying, SpiceJet loses SAT case, dairy shortage hits butter supply", ["FII / FPI", "COMMODITY - DAIRY", "AVIATION"]],
  ["Ektaa Kapoor Drops Hero Ki Horrorine Surprise As Sunita Ahuja Joins Yashvardhan’s Debut", []],
  ["India-US trade deal: Govt, Oppn in war of words over sensitive sectors", ["TRADE"]],
  // "Powell" alone is not the Fed chair; "Healthcare VP" is a job title (17 Dec review)
  ["Nvidia shifts some of Healthcare VP Powell's duties after CEO Huang affair", ["TECH & AI"]],
  ["Colin Powell memoir review", []],
  ["Jerome Powell testifies before Congress", ["US FED"]],
  ["Powell signals rate cuts are coming", ["US FED"]],
  ["Fed chair Powell signals pause", ["US FED"]],
  ["Healthcare stocks rally as hospitals report strong demand", ["PHARMA & HEALTH"]],
  // FT India (16 Dec): "war" as a figure of speech is not geopolitics; a real war still is
  ["India’s whisky war with the UK", []],
  ["India’s gender wars will soon have economic consequences", []],
  ["Russia-Ukraine war: fresh strikes on energy grid", ["GEOPOLITICS"]],
  ["Over 60% of CPI groups record higher retail inflation in rural areas", ["INFLATION"]],
  ["'Typing error' stalls production, sales at India's biggest power bank maker", []],
  ["Big Setback For India? Cricket, Hockey Miss IOC's First Brisbane 2032 Olympics List", []],
  ["Balakot, Operation Sindoor underscore decisive role of air power in conflicts, says Air Marshal", []],
  ["Lemon Tree Hotels signs 64-room property in Chandrapur, Maharashtra", []],
  ["CCI okays BofA's proposal to acquire 49.9% stake in Jio Credit for ₹18,268 crore", ["M&A"]],
  ["India's road to 2047: Why growth alone won't be enough without jobs", []],
  ["Endurance Technologies banking on braking business as proposed ABS norms create fresh growth opportunity", []],
  ["Cholamandalam Finance expects gold loan stress to ease in Q4 FY27, plans 300-plus branches", ["NBFC & FINTECH"]],
  // The owner's list of wrong tags (26 Dec), each with a real one of the same kind that must stay
  ["Fed up with delays, exporters seek relief", []],
  ["Fed to cut rates twice next year, says Goldman", ["US FED"]],
  ["Neeraj Chopra wins gold in Doha", []],
  ["Deccan Gold wins gold mining block in Karnataka", ["COMMODITY - GOLD", "METALS & MINING"]],
  ["SBI sanctions ₹500 crore loan to solar maker", ["BANKS", "ENERGY & POWER"]],
  ["FSSAI sanctions prosecution of 3 firms", []],
  ["US sanctions 5 Indian firms over Russian oil", ["GEOPOLITICS"]],
  ["Budget carrier Akasa to add 10 planes", ["AVIATION"]],
  ["Budget 2027: FM to meet states on Monday", ["BUDGET & TAX"]],
  ["Pharma firms eye patent expiry of weight-loss drug", ["PHARMA & HEALTH"]],
  ["Weekly expiry: what option writers are doing", ["F&O"]],
  ["Paddy yields hit by rain", []],
  ["10-year yields rise after RBI auction", ["BONDS", "RBI"]],
  ["NCB seizes drugs worth ₹100 crore", []],
  ["Drugs regulator clears new cancer medicine", ["PHARMA & HEALTH"]],
  ["Global cloud band leaves India, set to trigger Australia monsoon next", []],
  ["Google to open cloud region in Vizag", ["TECH & AI"]],
  // Commodities: specific types, and words that only look like one
  ["Crude oil price today: Brent edges up as OPEC projects higher demand outlook", ["COMMODITY - OIL"]],
  ["India's sugar spike tests mills' ethanol economics", ["COMMODITY - SUGAR"]],
  ["PepsiCo portfolio shifts towards lower sugar products, says India head", []],
  ["A bruising year for the rupee may have a silver lining in competitiveness", ["RUPEE"]],
  ["Broker’s call: MCX (Buy)", []],
  ["Crude palm oil surge drives India’s edible oil imports up by 23% in November", ["COMMODITY - EDIBLE OIL", "TRADE"]],
  ["India weighs copper producers' requests for import tariffs: Report", ["COMMODITY - COPPER", "TRADE"]],
  ["India 10-year bond yield at 3-week low on lower oil prices, steady Treasury yields", ["BONDS", "COMMODITY - OIL"]],
  // Should be tagged
  ["Mehta Hitech Industries shares debut at a 12.5% premium to their issue price on the bourses", ["IPO"]],
  ["Ananya Birla-led Svatantra Microfin raises ₹631 cr from anchor investors", ["IPO", "FUNDRAISE", "NBFC & FINTECH"]],
  ["Gold, silver prices rebound on MCX after sharp fall: What is driving the recovery", ["COMMODITY - GOLD", "COMMODITY - SILVER"]],
  ["TCS Q3 results: net profit rises 8%", ["RESULTS", "IT"]],
  ["Oracle shares climb 11% after Q2 earnings beat estimates; cloud revenue jumps 80%", ["RESULTS", "TECH & AI"]],
  ["Kotak Neo sees Nifty 50 at 28,980 by December 2027 on earnings recovery", ["NIFTY"]],
  ["Bank Nifty slips 1% as PSU banks drag", ["BANK NIFTY", "BANKS"]],
  ["Sensex, Nifty end lower on weekly expiry", ["NIFTY", "SENSEX", "MARKET WRAP", "F&O"]],
  ["RBI keeps repo rate unchanged at 5.5%", ["RBI"]],
  ["Rupee hits two-week high as inflows blunt upbeat dollar", ["RUPEE"]],
  // Currency (a currency tag first → the Forex section, see sectionsOf)
  ["Rupee sheds 12 paise to settle at 92.11 against US dollar", ["RUPEE"]],
  ["India's forex reserves rise $2.1 billion to $701 billion", ["FOREX"]],
  ["Sensex falls 300 points as rupee weakens against dollar", ["SENSEX", "RUPEE"]],
  ["Gold slips as dollar index firms; rupee steady", ["COMMODITY - GOLD", "RUPEE", "FOREX"]],
  ["Kalpataru Projects International bags new orders worth ₹2,534 crore, but stock falls", ["ORDER WIN"]],
  ["Patanjali Foods shares gain 5% ahead of December 16 board meet for share buyback", ["BUYBACK"]],
  ["Tech Mahindra shares hit 52-week high as stock extends rally", ["NEW HIGH / LOW", "IT"]],
  ["Dhanlaxmi Bank MD & CEO Ajith Kumar K.K to step down after current term ends in June 2027", ["MGMT CHANGE", "BANKS"]],
  ["Powerica signs 25-year PPA with Gujarat Urja Vikas Nigam for 50 MW wind power project", ["ENERGY & POWER"]],
];
let bad = 0;
for (const [title, want] of cases) {
  const got = tags(title);
  const ok = got.length === want.length && want.every(w => got.includes(w));
  if (!ok) { bad++; console.log(`WRONG | ${title}\n        expected [${want}] got [${got}]`); }
}
// The tags: same names and colour groups in the page and in Opus's instructions (worker/tags.js), and
// every keyword chip is a real tag (owner, 18 Dec: keep all of today's tags, add more).
{
  const { TAGS } = await import("../worker/tags.js");
  const i = html.indexOf("const TAG_LIST = ");
  const LIST = eval(html.slice(i + 17, html.indexOf("];", i) + 1));
  if (JSON.stringify(LIST) !== JSON.stringify(TAGS.map(([n, k]) => [n, k]))) { bad++; console.log("WRONG | the page's TAG_LIST differs from worker/tags.js TAGS"); }
  const names = new Set(LIST.map(([n]) => n));
  for (const [l] of TOPICS) if (!names.has(l)) { bad++; console.log(`WRONG | keyword tag ${l} is not in TAG_LIST`); }
}
// US FED by the AI on other US stories (26 Dec): taken off by fixTags; real Fed and rate stories keep it.
{
  const { fixTags } = await import("../worker/tags.js");
  for (const [title, keep] of [["Unannounced inspections of Indian pharma plants by US FDA hit 87%", 0], ["World@2026: A year of global turbulence as Trump tests the limits of power", 0],
    ["US Congress passes bill to tighten AI chip exports to China", 0], ["Exporters fed up with US tariffs", 0], ["Fed's preferred inflation gauge was 3.8% in November", 1], ["Trump slams Fed over interest rate hikes", 1],
    ["US jobless claims fall more than expected to 181,000", 1], ["Dollar holds ground ahead of key US inflation reading", 1]])
    if (fixTags(["PSU", "US FED"], title).includes("US FED") !== !!keep || fixTags(["PSU", "US FED"], title)[0] !== "PSU") { bad++; console.log("WRONG | US FED tag: " + title); }
}
console.log(bad ? `${bad} check(s) wrong` : `All ${cases.length} headlines tagged correctly; tag list matches the Worker`);
process.exit(bad ? 1 : 0);
