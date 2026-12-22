// Radar: does Sonnet cap Opus? (owner, 22 Dec: "sometimes you need a smart model to pick stuff which is indirectly related").
// free = Opus reads every story and is asked to think about indirect links. wide = Sonnet only says which stories could touch
// any company, generously, without naming the company; Opus then does the same free matching on those alone.
// What free found in stories that wide threw away = the cap. 300 of the fresh stories. Models = "radar-wide". Report only.
import fs from "node:fs";
import { apiClient } from "../worker/rate.js";
import { PRICE, useOf } from "../worker/aicost.js";
const NAMES = "Mahindra & Mahindra|Escorts Kubota|Muthoot Finance|Manappuram Finance|City Union Bank|HDFC Bank|Apollo Tyres|MRF|Maruti Suzuki|Hero MotoCorp|Titan|Hindustan Unilever|Patanjali Foods|IndiGo|Bharat Petroleum|Coal India|Tata Steel|UltraTech Cement|Waaree Energies|Hindustan Aeronautics|Tata Consultancy Services|Sun Pharma|Coromandel International|DLF|SpiceJet|Nvidia|Apple|Boeing".split("|");
const client = apiClient(process.env.ANTHROPIC_API_KEY), items = JSON.parse(fs.readFileSync("test/radar-models-sample.json")).slice(0, 300);
const LIST = "\n\nThe radar list:\n" + NAMES.map((n, i) => `${i + 1}. ${n}`).join("\n");
const WIDE = `Readers of an Indian stock market news site follow companies on a radar. You are the first filter: say which stories a smarter AI should look at. Pass a story when it is about one of these companies, its subsidiaries, brands, rivals, suppliers or customers, or when it could plausibly reach the business of any of them, also through two or three steps (weather, crops, commodity and fuel prices, wars and shipping, taxes and duties, rules, lending, technology shifts, consumer habits). Missing one is much worse than passing one too many. Hold back only stories that clearly touch none of them.
Answer with only one JSON object, the numbers of the stories to pass: {"pass":[1,4]}` + LIST;
const DEEP = `Readers of MKT FLASH, a news site for Indian stock market investors, follow companies on a radar. For each story, on its own, decide which of these companies should see it.

Match a company when the story is about it (or its subsidiary, brand or plant), or when it can really affect its demand, costs, loans, supply, rules or competition. Think beyond the obvious: work through who sells, buys, competes, lends or depends on what the story changes, also two or three steps away, and catch the link that a quick reader would miss. A failed monsoon reaches tractor makers; a gold crash reaches gold lenders; an ethanol order moves maize and so animal feed.
Each link must still be real and explainable in one sentence: no match when it holds for nearly every company, the story says nothing changed, it is an ordinary daily move, or the reason has to stretch. Most stories match nobody.

For each match: "s" the story's number, "n" the company's number, "w" why it matters to this company, at most 22 words with the story's own fact and the steps in between; never that a share, profit or sales will rise or fall.
Answer with only one JSON object: {"m":[{"s":1,"n":1,"w":""}]}` + LIST;
async function run(id, model, effort, system, list, read) {
  const packs = []; for (let i = 0; i < list.length; i += 10) packs.push(list.slice(i, i + 10)); let at = 0, usd = 0, i = 0, o = 0, bad = 0;
  await Promise.all(Array.from({ length: 6 }, async () => { while (at < packs.length) { const p = packs[at++]; for (let go = 0; go < 3; go++) try {
    const r = await client.messages.create({ model, max_tokens: 12000, output_config: { effort }, system, messages: [{ role: "user", content: p.map((x, j) => `Story ${j + 1}\nSource: ${x.src}\nTitle: ${x.t}\n${x.b}`).join("\n\n") }] }, { timeout: 150e3 });
    const u = useOf(r.usage), t = r.content.filter(b => b.type === "text").map(b => b.text).join(""); i += u.i; o += u.o; usd += (u.i * PRICE[model][0] + u.o * PRICE[model][1]) / 1e6;
    read(p, JSON.parse(t.slice(Math.max(t.lastIndexOf('{"m"'), t.lastIndexOf('{"pass"')), t.lastIndexOf("}") + 1))); break;
  } catch (e) { bad++; console.log(id, e.message.slice(0, 80)); await new Promise(f => setTimeout(f, 2000)); } } }));
  console.log("WIDE " + JSON.stringify({ id, model, effort, stories: list.length, bad, i, o, usd, halfPricePerStory: usd / 2 / list.length }));
}
const take = id => (p, a) => { p.forEach(x => x[id] = []); for (const m of a.m || []) if (p[m.s - 1] && NAMES[m.n - 1]) p[m.s - 1][id].push({ n: NAMES[m.n - 1], w: m.w }); };
// models = "radar-deep": the same free matching by Sonnet (twice), so the instructions and the model are not mixed up.
if (process.env.DEEP_ONLY) {
  await Promise.all([run("free", "claude-sonnet-5-5", "medium", DEEP, items, take("free")), run("wide", "claude-sonnet-5-5", "medium", DEEP, items, take("wide"))]);
  items.forEach(x => x.pass = true);
} else await Promise.all([
  run("free", "claude-opus-5-5", "medium", DEEP, items, take("free")),
  (async () => { await run("filter", "claude-sonnet-5-5", "low", WIDE, items, (p, a) => p.forEach((x, j) => x.pass = (a.pass || []).includes(j + 1)));
    await run("wide", "claude-opus-5-5", "medium", DEEP, items.filter(x => x.pass), take("wide")); })(),
]);
console.log("passed " + items.filter(x => x.pass).length);
for (const x of items) if (x.free?.length || x.wide?.length) console.log("WD " + JSON.stringify({ k: x.k, t: x.t, pass: x.pass, free: x.free, wide: x.wide || [] }));
