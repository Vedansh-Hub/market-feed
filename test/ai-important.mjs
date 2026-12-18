// Asks Claude Haiku to rate every headline of test/important-set.json, one
// headline per request (as the Worker would), and saves the answers + timing.
//   ANTHROPIC_API_KEY=… node test/ai-important.mjs [out.json]
// Then: node test/measure-important.mjs out.json
// Run on GitHub by the "Important AI check" workflow (key = repository secret).
import Anthropic from "@anthropic-ai/sdk";
import { readFile, writeFile } from "node:fs/promises";

export const MODEL = process.env.AI_MODEL || "claude-haiku-5-5";
// The instructions. Kept in one place so the Worker can reuse them later.
export const SYSTEM = `You rate headlines for MKT FLASH, a live news feed for Indian stock market readers.
Rate how much ONE headline matters to the Indian market as a whole, judging only the headline.

major: market-wide news that moves Indian markets broadly, announced as fact:
- RBI / MPC rate or liquidity decisions; US Fed rate decisions
- official Indian data releases (CPI/WPI inflation, GDP, IIP, trade deficit, forex reserves)
- Sensex 500+ points, Nifty 150+ points or a 1%+ move, records, crashes (the move must be in the headline)
- trade deals signed/announced by India, big tariffs on or by India
- tax changes for investors (STT, capital gains, GST rates)

notable: real market or policy news, smaller in scope:
- SEBI or RBI rules, proposals and penalties that matter to many investors or a whole sector
- duties or import/export curbs on one product or sector; government plans for a sector
- other big central banks (ECB, BoJ, BoE) deciding rates; FII/DII daily flows with amounts
- private or secondary data (flash PMI, unemployment surveys); US data releases
- dates fixed for a coming major event (e.g. "deal to be signed on 16 December")

normal: everything else, including
- company news: results, deals, appointments, single-stock moves, IPOs, broker views
- forecasts, polls, "may/likely/could", opinion, explainers, "what it means", Q&A, reactions and analysis after the event
- live blogs, daily gold/fuel rates, routine notices (auctions, appeals, recovery orders, money market operations)
- state-government schemes, politics, sport, lifestyle, foreign news with no clear Indian market effect

If unsure between two levels, choose the lower one: a false alarm is worse than a miss.
Answer with only JSON: {"level":"major|notable|normal","why":"one short line on why it matters to Indian markets, or empty for normal","sectors":["up to 3 affected Indian sectors, or none"]}`;

export async function rate(client, title, site, model = MODEL, system = SYSTEM) {
  const t0 = Date.now();
  const res = await client.messages.create({
    model,
    max_tokens: 1000,
    output_config: { effort: "low" },
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: `Source: ${site}\nHeadline: ${title}` }],
  });
  const ms = Date.now() - t0;
  const text = res.content.filter(b => b.type === "text").map(b => b.text).join("");
  let out = { level: "normal", why: "", sectors: [] };
  try { out = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)); } catch { out.error = text.slice(0, 200); }
  if (!["major", "notable", "normal"].includes(out.level)) out.level = "normal";
  return { ...out, ms, usage: res.usage };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const client = new Anthropic();
  const set = JSON.parse(await readFile("test/important-set.json", "utf8"));
  const answers = {}, detail = [];
  let inTok = 0, outTok = 0, cached = 0;
  for (const it of set) {
    let r;
    for (let a = 0; a < 3 && !r; a++) { try { r = await rate(client, it.title, it.site); } catch (e) { console.log("retry:", e.message); } }
    if (!r) { console.log("FAILED:", it.title); continue; }
    answers[it.title] = r.level;
    detail.push({ title: it.title, label: it.label, ...r });
    inTok += r.usage.input_tokens + (r.usage.cache_read_input_tokens || 0) + (r.usage.cache_creation_input_tokens || 0);
    cached += r.usage.cache_read_input_tokens || 0; outTok += r.usage.output_tokens;
    console.log(`${r.level.padEnd(7)} (${it.label.padEnd(7)}) ${String(r.ms).padStart(5)} ms  ${it.title.slice(0, 90)}${r.why ? "\n          why: " + r.why + " · " + (r.sectors || []).join(", ") : ""}`);
  }
  const ms = detail.map(d => d.ms).sort((a, b) => a - b);
  console.log(`\n${detail.length} headlines · time per headline: median ${ms[ms.length >> 1]} ms, slowest 10% ${ms[Math.floor(ms.length * 0.9)]} ms`);
  console.log(`tokens: ${inTok} in (${cached} from cache), ${outTok} out → about ${Math.round((inTok + outTok) / detail.length)} per headline`);
  await writeFile(process.argv[2] || "ai-answers.json", JSON.stringify(answers, null, 1));
  console.log(`model: ${MODEL}`);
  await writeFile((process.argv[2] || "ai-answers.json").replace(".json", "-detail.json"), JSON.stringify(detail, null, 1));
}
