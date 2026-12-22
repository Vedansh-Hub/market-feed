// Radar: best of both? (owner, 22 Dec). Sonnet finds the matches, Opus only checks those: keep or drop. Report only.
// "good" = the judgement made earlier with the model names hidden; Opus never sees it. Workflow "Important AI check", models = "radar-both".
import fs from "node:fs";
import { apiClient } from "../worker/rate.js";
import { PRICE, useOf } from "../worker/aicost.js";
const client = apiClient(process.env.ANTHROPIC_API_KEY), items = JSON.parse(fs.readFileSync("test/radar-both-sample.json")), M = "claude-opus-5-5";
const SYSTEM = `Readers of MKT FLASH, a news site for Indian stock market investors, follow companies on a radar. Another AI matched news stories to companies. It finds nearly everything but sometimes reaches too far. You check each match: keep it or drop it.

Keep it when the story is about the company (or its subsidiary, brand or plant), or when it can really affect its demand, costs, loans, supply, rules or competition, also at second hand: a new rival, a duty that shields it, a drought for a tractor maker. A useful but modest link is a keep: do not drop a match only because the effect is small or uncertain.
Drop it when the link is only to a similar name and not the company itself, the story says nothing changed, the move is an ordinary daily one, the link holds for nearly every company of any kind, or the reason has to stretch (people buying gold funds does not reach a gold lender).
Share-price talk and broker calls that name the company: keep, they are shown separately.

Answer with only one JSON object listing the numbers of the matches to drop: {"drop":[2,5]}`;
const packs = []; for (let i = 0; i < items.length; i += 10) packs.push(items.slice(i, i + 10));
for (const run of [1, 2]) {
  let usd = 0, i = 0, o = 0; const all = [];
  await Promise.all(packs.map(async p => {
    let n = 0; const ms = [], body = p.map(x => `Source: ${x.src}\nTitle: ${x.t}\n${x.b}\n` + x.m.map(m => { ms.push({ ...m, t: x.t }); return `Match ${++n}: ${m.n}: ${m.w}`; }).join("\n")).join("\n\n");
    const r = await client.messages.create({ model: M, max_tokens: 4000, output_config: { effort: "low" }, system: SYSTEM, messages: [{ role: "user", content: body }] }, { timeout: 90e3 });
    const u = useOf(r.usage), t = r.content.filter(b => b.type === "text").map(b => b.text).join(""); i += u.i; o += u.o; usd += (u.i * PRICE[M][0] + u.o * PRICE[M][1]) / 1e6;
    const drop = JSON.parse(t.slice(t.lastIndexOf('{"drop"'), t.lastIndexOf("}") + 1)).drop; ms.forEach((m, k) => all.push({ ...m, drop: drop.includes(k + 1) }));
  }));
  const c = f => all.filter(f).length;
  console.log("BOTH " + JSON.stringify({ run, matches: all.length, goodKept: c(m => m.good && !m.drop), goodDropped: c(m => m.good && m.drop), weakDropped: c(m => !m.good && m.drop), weakKept: c(m => !m.good && !m.drop), i, o, usd, halfPricePerMatchedStory: usd / 2 / items.length }));
  for (const m of all) if (m.good === m.drop) console.log(`X${run} ${m.good ? "good but dropped" : "weak but kept"}: ${m.n} | ${m.t.slice(0, 80)} | ${m.w}`);
}
