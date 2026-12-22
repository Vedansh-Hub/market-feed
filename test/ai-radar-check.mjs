// Radar, third test (22 Dec): the last look. The cause tags link a story to too many companies ("bus-body rules" reached
// Maruti, which makes no buses), so each story is asked once more with only the companies it was linked to.
// Input = the links made by ai-radar-drivers.mjs (radar-check-sample.json) + two made-up stories. Report only.
// Workflow "Important AI check", models = "radar-check".
import fs from "node:fs";
import { apiClient } from "../worker/rate.js";
import { PRICE, useOf } from "../worker/aicost.js";
const NAMES = { "M&M": "Mahindra & Mahindra", ESCORTS: "Escorts Kubota", MUTHOOTFIN: "Muthoot Finance", MANAPPURAM: "Manappuram Finance", CUB: "City Union Bank", HDFCBANK: "HDFC Bank", APOLLOTYRE: "Apollo Tyres", MARUTI: "Maruti Suzuki", HEROMOTOCO: "Hero MotoCorp", TITAN: "Titan", HINDUNILVR: "Hindustan Unilever", PATANJALI: "Patanjali Foods", INDIGO: "IndiGo", BPCL: "Bharat Petroleum", COALINDIA: "Coal India", TATASTEEL: "Tata Steel", ULTRACEMCO: "UltraTech Cement", WAAREEENER: "Waaree Energies", HAL: "Hindustan Aeronautics", TCS: "Tata Consultancy Services", SUNPHARMA: "Sun Pharma", COROMANDEL: "Coromandel International" };
const SYSTEM = `MKT FLASH shows an investor the stories that matter to the companies they follow. A first, rough pass linked a story to some companies through a cause (a price, a rule, demand). You take the last look.

For each company decide if THIS story reports something that really matters to THIS company's business: its sales, costs, loans, collateral or rules. "yes" only if you can say the link in one plain step and the company really has that business. "no" when: the rule or tariff covers products it doesn't make; the story is too small, routine or local to matter to it; the story only says nothing has changed; the link holds for nearly every company.
For each yes write "w": how it reaches this company, one plain sentence of at most 18 words, with the story's own fact in it. State the link, not a forecast: never say a share, profit or sales will rise or fall.
Answer with only JSON: {"yes":[{"s":"SYMBOL","w":""}],"no":["SYMBOL"]}`;
const items = JSON.parse(fs.readFileSync("test/radar-check-sample.json")).filter(i => !process.env.ONLY || i.k === process.env.ONLY), client = apiClient(process.env.ANTHROPIC_API_KEY), M = "claude-sonnet-5-5";
let usd = 0, bad = 0, at = 0;
await Promise.all(Array.from({ length: 14 }, async () => { while (at < items.length) {
  const it = items[at++];
  try {
    const r = await client.messages.create({ model: M, max_tokens: 3000, output_config: { effort: "low" }, system: [{ type: "text", text: SYSTEM }], messages: [{ role: "user", content: `Source: ${it.src}\nTitle: ${it.t}\n${it.b}\n\nCompanies:\n${it.p.map(p => `${p.s} (${NAMES[p.s] || p.s}): ${p.c}: ${p.w}`).join("\n")}` }] }, { timeout: 40e3 });
    const u = useOf(r.usage), [i, o] = PRICE[M]; usd += (u.i * i + u.o * o) / 1e6;
    const t = r.content.filter(b => b.type === "text").map(b => b.text).join(""); it.a = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
  } catch (e) { bad++; it.a = { yes: [], no: [], bad: e.message }; }
} }));
console.log("COST " + usd.toFixed(4) + " bad " + bad + " links " + items.reduce((n, i) => n + i.p.length, 0) + " kept " + items.reduce((n, i) => n + i.a.yes.length, 0));
for (const i of items) console.log("CHK " + JSON.stringify({ k: i.k, t: i.t, ...i.a }));
