// Radar, fourth test (owner, 22 Dec: "it starts immediately analyzing that news to the companies mentioned in radar ... no prior
// mention of anything, AI gets complete freedom"). One question per story: the story + the list of followed companies, no cards,
// no causes. Same 252 real items + 2 made-up ones as before. Runs: Haiku; Sonnet twice (does it answer the same?); Sonnet with
// 300 companies on the list (does a long list hide matches?). Report only. Workflow "Important AI check", models = "radar-free".
import fs from "node:fs";
import { apiClient } from "../worker/rate.js";
import { PRICE, useOf } from "../worker/aicost.js";
const COS = "Mahindra & Mahindra|Escorts Kubota|Muthoot Finance|Manappuram Finance|City Union Bank|HDFC Bank|Apollo Tyres|MRF|Maruti Suzuki|Hero MotoCorp|Titan|Hindustan Unilever|Patanjali Foods|IndiGo|Bharat Petroleum|Coal India|Tata Steel|UltraTech Cement|Waaree Energies|Hindustan Aeronautics|Tata Consultancy Services|Sun Pharma|Coromandel International|DLF".split("|");
const SYSTEM = list => `Readers of MKT FLASH, a news site for Indian stock market investors, keep a radar: a list of companies they follow. You read each new story once and decide which of these companies should see it.

A company should see it when the story is about the company (or its subsidiary, brand or plant), or when it can really affect its business: its demand, costs, loans, supply or rules. Use everything you know about each company. Think about second steps too: a failed monsoon reaches tractor makers, a gold price crash reaches gold lenders, a jump in rubber reaches tyre makers, a tax cut on cars reaches car makers.

Be strict: a wrong match is worse than a missed one. No match when the link holds for nearly every company, the story is small, routine or local to it, it only says nothing changed, it is a daily price list, or you have to guess. Most stories match nobody.

For each match: "n" the company's number, "d" true if the story is about the company itself, "t" true if it is only share-price talk or a broker call, "w" why it matters to this company, one plain sentence of at most 18 words with the story's own fact. State the link, never that a share, profit or sales will rise or fall.
Answer with only JSON: {"m":[{"n":1,"d":false,"t":false,"w":""}]}

The radar list:
${list.map((n, i) => `${i + 1}. ${n}`).join("\n")}`;
const items = JSON.parse(fs.readFileSync("test/radar-free-sample.json")), client = apiClient(process.env.ANTHROPIC_API_KEY), S = "claude-sonnet-5-5", H = "claude-haiku-5-5";
const csv = await (await fetch("https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv", { headers: { "User-Agent": "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)" } })).text();
const names = csv.split(/\r?\n/).slice(1).map(l => l.split(",")[1]).filter(Boolean), key = s => s.toLowerCase().split(/[ .]/)[0], have = new Set(COS.map(key));
const fill = names.filter((n, i) => i % 9 === 0 && !have.has(key(n)) && !/interglobe/i.test(n)).slice(0, 276), long = [...fill]; COS.forEach((c, i) => long.splice(i * 12 + 5, 0, c));
const RUNS = [["haiku", H, COS], ["sonnet", S, COS], ["sonnet2", S, COS], ["long", S, long]];
await Promise.all(RUNS.map(async ([id, model, list]) => {
  const sys = [{ type: "text", text: SYSTEM(list), cache_control: { type: "ephemeral" } }]; let usd = 0, bad = 0, at = 0; const ms = [];
  const one = async it => { const t0 = Date.now(); try {
    const r = await client.messages.create({ model, max_tokens: 3000, output_config: { effort: "low" }, system: sys, messages: [{ role: "user", content: `Source: ${it.src}\nTitle: ${it.t}\n${it.b}` }] }, { timeout: 40e3 });
    ms.push(Date.now() - t0); const u = useOf(r.usage), [i, o, c] = PRICE[model]; usd += (u.i * i + u.o * o + u.cr * c + u.cw5 * 1.25 * i + u.cw1 * 2 * i) / 1e6;
    const t = r.content.filter(b => b.type === "text").map(b => b.text).join(""); it[id] = (JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)).m || []).map(m => ({ ...m, n: list[m.n - 1] || "?" }));
  } catch (e) { bad++; it[id] = []; } };
  await one(items[at++]); await Promise.all(Array.from({ length: 8 }, async () => { while (at < items.length) await one(items[at++]); }));
  ms.sort((a, b) => a - b); console.log("RUN " + JSON.stringify({ id, list: list.length, usd, bad, median: ms[ms.length >> 1], p95: ms[Math.floor(ms.length * .95)] }));
}));
for (const i of items) console.log("FREE " + JSON.stringify(i));
