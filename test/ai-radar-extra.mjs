// Radar, owner's idea (22 Dec): let the AI that already reads each headline do the Radar work too. Report only, nothing live.
// Same Haiku screen call as the live feed (screenOne), four ways: as today (twice, to see its normal wobble), with the radar
// list added ("full"), and with only one extra yes/no answer ("flag": can this story matter to particular companies?), after
// which only the "yes" stories would go to Sonnet. Workflow "Important AI check", models = "radar-extra".
import fs from "node:fs";
import { apiClient, SCREEN_SYSTEM, SCREEN_MODEL, readScreen } from "../worker/rate.js";
import { PRICE, useOf } from "../worker/aicost.js";
const COS = "Mahindra & Mahindra|Escorts Kubota|Muthoot Finance|Manappuram Finance|City Union Bank|HDFC Bank|Apollo Tyres|MRF|Maruti Suzuki|Hero MotoCorp|Titan|Hindustan Unilever|Patanjali Foods|IndiGo|Bharat Petroleum|Coal India|Tata Steel|UltraTech Cement|Waaree Energies|Hindustan Aeronautics|Tata Consultancy Services|Sun Pharma|Coromandel International|DLF".split("|");
const cut = SCREEN_SYSTEM.lastIndexOf("Answer with only JSON:"), head = SCREEN_SYSTEM.slice(0, cut);
const FULL = head + `Second job, separate from the first: a radar list of companies. Pick each company that should see this story: it is about the company, or it can really affect its business (demand, costs, loans, supply, rules), second steps too (a failed monsoon reaches tractor makers, a gold crash gold lenders, dear rubber tyre makers). Be strict: a wrong match is worse than a missed one; none when the link holds for nearly every company, the story is small or routine, or you have to guess. Most stories match nobody. Give the company's number and why it matters to it, at most 18 words, never that a share or profit will rise or fall.
The radar list:
${COS.map((n, i) => `${i + 1}. ${n}`).join("\n")}

Answer with only JSON: {"screen":"major|notable|unsure|routine","tags":["0 to 4 names from the tag list"],"radar":[[1,"why"]]}`;
const FLAG = head + `Second job, separate from the first: "biz". 1 if the story is about an Indian listed company, or could affect the demand, costs, loans, supply or rules of an Indian industry or group of companies (second steps too: weak monsoon, gold or rubber prices, a tax or rule change, a war that lifts oil). 0 if it could not. When in doubt, 1.

Answer with only JSON: {"screen":"major|notable|unsure|routine","tags":["0 to 4 names from the tag list"],"biz":0}`;
const items = JSON.parse(fs.readFileSync("test/radar-free-sample.json")).filter(i => i.k === "Headlines" || i.k === "Made up");
const client = apiClient(process.env.ANTHROPIC_API_KEY), [pi, po, pc] = PRICE[SCREEN_MODEL];
const agreed = items.reduce((n, i) => n + i.a.length, 0), stories = items.filter(i => i.a.length).length;
console.log(`headlines ${items.length}, known links ${agreed} in ${stories} stories`);
const pct = (a, p) => [...a].sort((x, y) => x - y)[Math.floor(a.length * p)];
for (const [id, sys] of [["today1", SCREEN_SYSTEM], ["today2", SCREEN_SYSTEM], ["full", FULL], ["flag", FLAG]]) {
  let at = 0, bad = 0, usd = 0; const tot = { i: 0, o: 0, cr: 0, cw: 0 }, ms = [];
  const one = async it => { const t0 = Date.now(); try {
    const r = await client.messages.create({ model: SCREEN_MODEL, max_tokens: 2000, output_config: { effort: "low" }, system: [{ type: "text", text: sys, cache_control: { type: "ephemeral", ttl: "1h" } }], messages: [{ role: "user", content: `Source: ${it.src}\nHeadline: ${it.t}` }] }, { timeout: 60e3 });
    ms.push(Date.now() - t0); const u = useOf(r.usage), cw = (u.cw5 || 0) + (u.cw1 || 0);
    tot.i += u.i; tot.o += u.o; tot.cr += u.cr || 0; tot.cw += cw; usd += (u.i * pi + u.o * po + (u.cr || 0) * pc) / 1e6;   // cache writes left out: once an hour in real life
    const txt = r.content.filter(b => b.type === "text").map(b => b.text).join(""), s = readScreen(txt), o = {}; if (!s) bad++;
    for (const m of txt.match(/\{[^{}]*\}/g) || []) try { Object.assign(o, JSON.parse(m)); } catch {}
    it[id] = { s: s?.screen, t: s?.t || [], r: (o.radar || []).map(x => ({ n: COS[(Array.isArray(x) ? x[0] : x) - 1], w: x[1] })).filter(x => x.n), biz: o.biz };
  } catch (e) { bad++; it[id] = { t: [], r: [] }; console.log(id, e.message.slice(0, 90)); } };
  await one(items[at++]);
  await Promise.all(Array.from({ length: 6 }, async () => { while (at < items.length) await one(items[at++]); }));
  const pass = x => x && x !== "routine";
  console.log("EXTRA " + JSON.stringify({ id, bad, usd, perHeadline: usd / items.length, ...tot, medianMs: pct(ms, .5), p90Ms: pct(ms, .9),
    toOpus: items.filter(i => pass(i[id].s)).length, notPassedButTodayDid: items.filter(i => pass(i.today1.s) && !pass(i[id].s)).length, extraPassed: items.filter(i => !pass(i.today1.s) && pass(i[id].s)).length,
    links: items.reduce((n, i) => n + i[id].r.length, 0), kept: items.reduce((n, i) => n + i.a.filter(a => i[id].r.some(x => x.n === a)).length, 0), storiesHit: items.filter(i => i.a.length && i[id].r.length).length,
    biz: items.filter(i => i[id].biz === 1).length, bizHit: items.filter(i => i.a.length && i[id].biz === 1).length, agreed, stories }));
}
for (const i of items) if (i.a.length || i.full.r.length) console.log("EX " + JSON.stringify({ t: i.t.slice(0, 90), a: i.a, full: i.full.r, biz: i.flag.biz }));
