// The weekly file with the real AI on made-up marks (nothing private): does it answer in the right form, sharpen the lesson that is
// already there, and add one for what is new? Workflow "Important AI check", models = week-test, ~$0.10. Run it after a change to WRITER.
import { DatabaseSync } from "node:sqlite";
import { d1 } from "../worker/archive.js";
import { algoAnswer, algoTable, writeWeek } from "../worker/feedalgo.js";
import { apiClient, MODEL, rateEnd, rateOne, SYSTEM_OWNER, teachTable } from "../worker/rate.js";
import { costOf, useOf } from "../worker/aicost.js";
const sq = new DatabaseSync(":memory:"), D1 = { prepare(sql) { let a = []; const o = { bind: (...x) => { a = x; return o; }, all: async () => ({ results: sq.prepare(sql).all(...a) }), run: async () => sq.prepare(sql).run(...a), now: () => sq.prepare(sql).run(...a) }; return o; }, batch: async l => l.map(x => x.now()) };
const db = d1(D1); await algoTable(db); await teachTable(D1); sq.exec("CREATE TABLE items (id TEXT, published TEXT, json TEXT)");
const put = (n, t) => sq.prepare("INSERT INTO algo (name, v, at, state, text, info) VALUES (?, 1, 1, 'live', ?, '{\"until\":1}')").run(n, t);
put("feed-base", SYSTEM_OWNER.split("\nAnswer with only JSON")[0]);
put("feed-lessons", "LESSONS FROM THE OWNER'S CORRECTIONS\n\nRate higher than you might expect\n1. An accident at a port is notable: goods get stuck. (once)\n\nRate lower than you might expect\n2. A single company's tax demand is normal, whatever the amount.\n\nNotable, not major\n3. A plan that isn't decided yet is notable.");
[["Fire halts loading at a container port in Gujarat", "notable", "normal"], ["Crane collapse shuts a berth at an east coast port", "notable", "normal"], ["Lithium found in a small Rajasthan district, survey says", "major", "notable"], ["Maker of kitchen tiles gets Rs 900 crore tax notice", "normal", "normal"]].forEach(([t, l, a], i) => sq.prepare("INSERT INTO ai_teach VALUES (?, ?, 'X', ?, ?, ?)").run("m" + i, t, l, a, 10 + i));
const real = apiClient(process.env.ANTHROPIC_API_KEY); let usd = 0;
const client = { messages: { create: async (b, o) => { const r = await real.messages.create(b, o); usd += costOf({ model: MODEL, batch: 0, ...useOf(r.usage) }); return r; } } };
console.log(JSON.stringify(await writeWeek(db, client, MODEL, rateEnd(), (s, t, x) => rateOne(client, s, t, x))));
const d = (await algoAnswer(db)).draft; console.log(JSON.stringify(d.info, null, 1)); console.log(d.text); console.log("cost $" + usd.toFixed(3));
