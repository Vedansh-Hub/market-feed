// AI cost meter (worker/aicost.js): token sums per day/page/model, batch results, dollars, the Console report,
// and apiClient(…, meter) recording real answers. Run: node test/check-aicost.mjs
import { DatabaseSync } from "node:sqlite";
import { meterUse, meterBatch, useOf, costOf, costReport, meterCalls } from "../worker/aicost.js";
import { apiClient } from "../worker/rate.js";

let fails = 0;
const ok = (c, m) => { console.log((c ? "ok  " : "FAIL") + "  " + m); if (!c) fails++; };
const near = (a, b) => Math.abs(a - b) < 1e-9;

// A D1-shaped wrapper around node:sqlite (prepare → bind → run/all/first).
const sq = new DatabaseSync(":memory:");
const db = { prepare: q => { const st = sq.prepare(q); let p = []; const o = {
  bind: (...a) => { p = a; return o; },
  run: async () => { st.run(...p); return {}; },
  all: async () => ({ results: st.all(...p) }),
  first: async () => st.get(...p) ?? null }; return o; } };

// 1. useOf reads the API's usage block.
const u = useOf({ input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 1000, cache_creation_input_tokens: 300,
  cache_creation: { ephemeral_5m_input_tokens: 100, ephemeral_1h_input_tokens: 200 }, server_tool_use: { web_search_requests: 2 } });
ok(u.i === 100 && u.o === 50 && u.cr === 1000 && u.cw5 === 100 && u.cw1 === 200 && u.ws === 2, "usage read: input, output, cache read, 5 m / 1 h writes, searches");
ok(useOf({ input_tokens: 5, cache_creation_input_tokens: 40 }).cw5 === 40, "cache write without the split = 5-minute write");
ok(useOf(undefined).i === 0, "no usage = zeros");

// 2. Dollars.
ok(near(costOf({ model: "claude-opus-5-5", batch: 0, i: 1e6, o: 0, cr: 0, cw5: 0, cw1: 0, ws: 0 }), 4), "Opus: 1M input = $4");
ok(near(costOf({ model: "claude-opus-5-5", batch: 1, i: 1e6, o: 1e6, cr: 0, cw5: 0, cw1: 0, ws: 0 }), 12), "Opus batch: 1M in + 1M out = $12 (half of $24)");
ok(near(costOf({ model: "claude-haiku-5-5", batch: 0, i: 0, o: 0, cr: 1e6, cw5: 1e6, cw1: 1e6, ws: 0 }), 0.01 + 0.125 + 0.2), "Haiku: cache read 10%, writes 1.25x / 2x input");
ok(near(costOf({ model: "claude-sonnet-5-5", batch: 1, i: 0, o: 0, cr: 0, cw5: 0, cw1: 0, ws: 3 }), 0.03), "web searches $10/1,000, not halved in batches");
ok(near(costOf({ model: "claude-sonnet-5-5-20261201", batch: 0, i: 1e6, o: 0, cr: 0, cw5: 0, cw1: 0, ws: 0 }), 2), "model name with a suffix still priced");
ok(near(costOf({ model: "something-new", batch: 0, i: 1e6, o: 0, cr: 0, cw5: 0, cw1: 0, ws: 0 }), 4), "unknown model priced like Opus (never under)");

// 3. Upserts add up per day + page + model + batch.
await meterUse(db, "Live feed", "claude-opus-5-5", { i: 1000, o: 40, cr: 0, cw5: 0, cw1: 0, ws: 0 });
await meterUse(db, "Live feed", "claude-opus-5-5", { i: 500, o: 10, cr: 2000, cw5: 0, cw1: 0, ws: 0 });
await meterUse(db, "Live feed", "claude-haiku-5-5", { i: 300, o: 20, cr: 0, cw5: 0, cw1: 0, ws: 0 });
await meterUse(db, "Live feed", "claude-opus-5-5", { i: 1, o: 1, cr: 0, cw5: 0, cw1: 0, ws: 0 }, false, 1, Date.now() - 2 * 864e5);
const row = sq.prepare("SELECT * FROM ai_use WHERE page = 'Live feed' AND model = 'claude-opus-5-5' ORDER BY day DESC").get();
ok(row.n === 2 && row.i === 1500 && row.o === 50 && row.cr === 2000, "two answers summed into today's row");
ok(sq.prepare("SELECT COUNT(*) AS n FROM ai_use").get().n === 3, "one row per day/page/model");
await meterUse(null, "x", "y", {}); ok(true, "no database = quietly nothing");

// 4. Batch results (JSON lines), errors skipped.
const lines = [
  { custom_id: "a", result: { type: "succeeded", message: { model: "claude-opus-5-5", usage: { input_tokens: 1000, output_tokens: 40, cache_read_input_tokens: 1000 } } } },
  { custom_id: "b", result: { type: "succeeded", message: { model: "claude-opus-5-5", usage: { input_tokens: 1100, output_tokens: 50 } } } },
  { custom_id: "c", result: { type: "succeeded", message: { model: "claude-sonnet-5-5", usage: { input_tokens: 1600, output_tokens: 300 } } } },
  { custom_id: "d", result: { type: "errored", error: { type: "overloaded" } } },
].map(x => JSON.stringify(x)).join("\n") + "\nnot json\n";
await meterBatch(db, "Insights", lines);
const ib = sq.prepare("SELECT * FROM ai_use WHERE page = 'Insights' AND model = 'claude-opus-5-5' AND batch = 1").get();
ok(ib && ib.n === 2 && ib.i === 2100 && ib.cr === 1000 && ib.o === 90, "batch: 2 Opus answers summed, errored one skipped");
ok(sq.prepare("SELECT n FROM ai_use WHERE page = 'Insights' AND model = 'claude-sonnet-5-5'").get()?.n === 1, "batch: Sonnet answer in its own row");

// 5. Report for the Console.
const rep = await costReport(db, 35);
ok(rep.today && rep.rows.length === 5, "report: all 5 rows of the last 35 days");
const opusToday = rep.rows.find(r => r.day === rep.today && r.page === "Live feed" && r.model === "claude-opus-5-5");
ok(near(opusToday.usd, Math.round(((1500 * 4 + 50 * 20 + 2000 * 0.4) / 1e6) * 1e4) / 1e4), "report: dollars per row");
ok(rep.rows[0].day >= rep.rows[rep.rows.length - 1].day, "report: newest day first");
const calls = await meterCalls(db);
ok(calls["Live feed"] === 3 && calls.Insights === 3, "public check: answers per page today, no dollars");

// 6. apiClient(…, meter) records a real answer and batch results (stand-in fetch).
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (String(url).endsWith("/v1/messages")) return new Response(JSON.stringify({ model: "claude-haiku-5-5", content: [{ type: "text", text: "hi" }], usage: { input_tokens: 70, output_tokens: 7 } }), { status: 200 });
  if (String(url).includes("results")) return new Response(lines, { status: 200 });
  return new Response("{}", { status: 200 });
};
const cl = apiClient("k", "https://x", { db, page: "Paper" });
const ans = await cl.messages.create({ model: "claude-haiku-5-5", max_tokens: 10, messages: [] });
ok(ans.content[0].text === "hi", "answer passed through unchanged");
const txt = await cl.batches.results("https://x/results");
ok(txt === lines, "batch results passed through unchanged");
const pr = sq.prepare("SELECT * FROM ai_use WHERE page = 'Paper' AND model = 'claude-haiku-5-5' AND batch = 0").get();
ok(pr && pr.n === 1 && pr.i === 70 && pr.o === 7, "direct answer metered under its page");
ok(sq.prepare("SELECT SUM(n) AS n FROM ai_use WHERE page = 'Paper' AND batch = 1").get().n === 3, "batch answers metered under its page");
const plain = apiClient("k", "https://x");
await plain.messages.create({ model: "claude-haiku-5-5", messages: [] });
ok(sq.prepare("SELECT SUM(n) AS n FROM ai_use WHERE page = 'Paper' AND batch = 0").get().n === 1, "client without a meter records nothing");
globalThis.fetch = realFetch;

console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
