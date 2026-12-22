// Radar: Opus or Sonnet? (owner, 22 Dec: "run an experiment on which model performs best opus or sonnet"). Report only.
// 1. Haiku writes the details of each company (as it will when a reader adds one). 2. Sonnet and Opus read the same fresh
// stories, ten per request, with those details; Sonnet twice, to see how much one model differs from itself.
// Workflow "Important AI check", models = "radar-models". The disagreements are judged afterwards with the model names hidden.
import fs from "node:fs";
import { apiClient } from "../worker/rate.js";
import { PRICE, useOf } from "../worker/aicost.js";
const NAMES = "Mahindra & Mahindra|Escorts Kubota|Muthoot Finance|Manappuram Finance|City Union Bank|HDFC Bank|Apollo Tyres|MRF|Maruti Suzuki|Hero MotoCorp|Titan|Hindustan Unilever|Patanjali Foods|IndiGo|Bharat Petroleum|Coal India|Tata Steel|UltraTech Cement|Waaree Energies|Hindustan Aeronautics|Tata Consultancy Services|Sun Pharma|Coromandel International|DLF|SpiceJet|Nvidia|Apple|Boeing".split("|");
const client = apiClient(process.env.ANTHROPIC_API_KEY), items = JSON.parse(fs.readFileSync("test/radar-models-sample.json"));
const text = r => r.content.filter(b => b.type === "text").map(b => b.text).join("");
const cost = (model, u) => (u.i * PRICE[model][0] + u.o * PRICE[model][1]) / 1e6;
const HAIKU = "claude-haiku-5-5"; let noteUsd = 0;
const notes = await Promise.all(NAMES.map(async n => {
  const r = await client.messages.create({ model: HAIKU, max_tokens: 1500, output_config: { effort: "low" }, system: `A reader adds a company to their news radar by typing a name. Say which company it is and describe its business for another AI that will match news to it. Only what you are sure of; no numbers, no share price, no opinion. Answer with only JSON: {"name":"full name","where":"country and exchange","about":"at most 45 words: what it sells and to whom, its brands and listed or important subsidiaries, its main raw materials or costs, what its demand depends on"}`, messages: [{ role: "user", content: n }] }, { timeout: 60e3 });
  noteUsd += cost(HAIKU, useOf(r.usage)); const t = text(r); return JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
}));
console.log("notes usd " + noteUsd); notes.forEach((n, i) => console.log("NOTE " + NAMES[i] + " => " + JSON.stringify(n)));
const SYSTEM = `Readers of MKT FLASH, a news site for Indian stock market investors, keep a radar: a list of companies they follow. You read new stories and decide, for each one on its own, which of these companies should see it.

A company should see a story when it is about the company (or its subsidiary, brand or plant), or when it can really affect its business: its demand, costs, loans, supply or rules. The list says what each company does; use everything else you know about it too. Think about second steps too: a failed monsoon reaches tractor makers, a gold price crash reaches gold lenders, a jump in rubber reaches tyre makers, a tax cut on cars reaches car makers.

Be strict: a wrong match is worse than a missed one. No match when the link holds for nearly every company, the story is small, routine or local to it, it only says nothing changed, it is a daily price list, or you have to guess. Most stories match nobody. Give every story the same care, the last one as much as the first.

For each match: "s" the story's number, "n" the company's number, "d" 1 if the story is about the company itself, "t" 1 if it is only share-price talk or a broker call (leave d and t out when 0), "w" why it matters to this company, one plain sentence of at most 18 words with the story's own fact. State the link, never that a share, profit or sales will rise or fall.
Answer with only one JSON object: {"m":[{"s":1,"n":1,"w":""}]}

The radar list:
${notes.map((n, i) => `${i + 1}. ${NAMES[i]} (${n.where}): ${n.about}`).join("\n")}`;
await Promise.all([["sonnet", "claude-sonnet-5-5"], ["sonnetB", "claude-sonnet-5-5"], ["opus", "claude-opus-5-5"]].map(async ([id, model]) => {
  const packs = []; for (let i = 0; i < items.length; i += 10) packs.push(items.slice(i, i + 10));
  let at = 0, usd = 0, bad = 0, links = 0, i = 0, o = 0; items.forEach(x => x[id] = []);
  await Promise.all(Array.from({ length: 10 }, async () => { while (at < packs.length) { const p = packs[at++]; for (let go = 0; go < 2; go++) try {
    const r = await client.messages.create({ model, max_tokens: 8000, output_config: { effort: "low" }, system: SYSTEM, messages: [{ role: "user", content: p.map((x, j) => `Story ${j + 1}\nSource: ${x.src}\nTitle: ${x.t}\n${x.b}`).join("\n\n") }] }, { timeout: 90e3 });
    const u = useOf(r.usage), t = text(r); i += u.i; o += u.o; usd += cost(model, u);
    for (const m of JSON.parse(t.slice(t.lastIndexOf('{"m"'), t.lastIndexOf("}") + 1)).m || []) if (p[m.s - 1] && NAMES[m.n - 1]) { p[m.s - 1][id].push({ n: NAMES[m.n - 1], w: m.w, d: m.d, t: m.t }); links++; }
    break; } catch (e) { bad++; console.log(id, e.message.slice(0, 90)); } } }));
  console.log("MODEL " + JSON.stringify({ id, model, stories: items.length, bad, i, o, usd, halfPricePerStory: usd / 2 / items.length, links, matched: items.filter(x => x[id].length).length }));
}));
for (const x of items) if (x.sonnet.length || x.opus.length || x.sonnetB.length) console.log("RM " + JSON.stringify(x));
