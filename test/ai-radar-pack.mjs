// Radar, cost test (owner, 22 Dec: "even if story runs a little late is fine ... optimize cost for admin at this moment").
// Late is fine = stories can wait and be read together. Several stories in one request share one set of instructions.
// Same 254 items; what did two earlier one-by-one Sonnet runs agree on (radar-free-sample "a"), and how much of it does each
// cheaper way keep? Report only. Workflow "Important AI check", models = "radar-pack".
import fs from "node:fs";
import { apiClient } from "../worker/rate.js";
import { PRICE, useOf } from "../worker/aicost.js";
const COS = "Mahindra & Mahindra|Escorts Kubota|Muthoot Finance|Manappuram Finance|City Union Bank|HDFC Bank|Apollo Tyres|MRF|Maruti Suzuki|Hero MotoCorp|Titan|Hindustan Unilever|Patanjali Foods|IndiGo|Bharat Petroleum|Coal India|Tata Steel|UltraTech Cement|Waaree Energies|Hindustan Aeronautics|Tata Consultancy Services|Sun Pharma|Coromandel International|DLF".split("|");
const SYSTEM = `Readers of MKT FLASH, a news site for Indian stock market investors, keep a radar: a list of companies they follow. You read new stories and decide, for each one on its own, which of these companies should see it.

A company should see a story when it is about the company (or its subsidiary, brand or plant), or when it can really affect its business: its demand, costs, loans, supply or rules. Use everything you know about each company. Think about second steps too: a failed monsoon reaches tractor makers, a gold price crash reaches gold lenders, a jump in rubber reaches tyre makers, a tax cut on cars reaches car makers.

Be strict: a wrong match is worse than a missed one. No match when the link holds for nearly every company, the story is small, routine or local to it, it only says nothing changed, it is a daily price list, or you have to guess. Most stories match nobody. Give every story the same care, the last one as much as the first.

For each match: "s" the story's number, "n" the company's number, "d" 1 if the story is about the company itself, "t" 1 if it is only share-price talk or a broker call (leave d and t out when 0), "w" why it matters to this company, one plain sentence of at most 18 words with the story's own fact. State the link, never that a share, profit or sales will rise or fall.
Answer with only one JSON object: {"m":[{"s":1,"n":1,"w":""}]}

The radar list:
${COS.map((n, i) => `${i + 1}. ${n}`).join("\n")}`;
const items = JSON.parse(fs.readFileSync("test/radar-free-sample.json")), client = apiClient(process.env.ANTHROPIC_API_KEY), S = "claude-sonnet-5-5", H = "claude-haiku-5-5";
const order = items.map((_, i) => i).sort((a, b) => (a * 7919) % 254 - (b * 7919) % 254);   // mixed, so one topic doesn't sit in one request
const agreed = items.reduce((n, i) => n + i.a.length, 0), stories = items.filter(i => i.a.length).length;
console.log(`agreed links ${agreed} in ${stories} stories`);
await Promise.all([["haiku10", H, 10], ["sonnet10", S, 10], ["sonnet25", S, 25]].map(async ([id, model, size]) => {
  const packs = []; for (let i = 0; i < order.length; i += size) packs.push(order.slice(i, i + size));
  const tot = { i: 0, o: 0, cr: 0, cw: 0 }; let usd = 0, bad = 0, at = 0; const got = items.map(() => []);
  await Promise.all(Array.from({ length: 6 }, async () => { while (at < packs.length) { const p = packs[at++]; try {
    const r = await client.messages.create({ model, max_tokens: 8000, output_config: { effort: "low" }, system: SYSTEM, messages: [{ role: "user", content: p.map((k, j) => `Story ${j + 1}\nSource: ${items[k].src}\nTitle: ${items[k].t}\n${items[k].b}`).join("\n\n") }] }, { timeout: 90e3 });
    const u = useOf(r.usage), [pi, po] = PRICE[model]; tot.i += u.i; tot.o += u.o; usd += (u.i * pi + u.o * po) / 1e6;
    const t = r.content.filter(b => b.type === "text").map(b => b.text).join(""), at0 = t.lastIndexOf('{"m"');
    for (const m of JSON.parse(t.slice(at0, t.lastIndexOf("}") + 1)).m || []) if (p[m.s - 1] !== undefined && COS[m.n - 1]) got[p[m.s - 1]].push({ n: COS[m.n - 1], w: m.w, d: m.d, t: m.t });
  } catch (e) { bad++; console.log(id + " " + e.message.slice(0, 90)); } } }));
  let kept = 0, links = 0, hit = 0; items.forEach((it, k) => { links += got[k].length; kept += it.a.filter(n => got[k].some(m => m.n === n)).length; if (it.a.length && got[k].length) hit++; it[id] = got[k]; });
  console.log("PACK " + JSON.stringify({ id, requests: packs.length, bad, usd, halfPricePerStory: usd / 2 / items.length, ...tot, links, kept, agreed, storiesHit: hit, stories, storiesMatched: got.filter(g => g.length).length }));
}));
for (const i of items) if (i.a.length || i.haiku10.length || i.sonnet10.length || i.sonnet25.length) console.log("PK " + JSON.stringify(i));
