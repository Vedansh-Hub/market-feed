// A failing feed keeps its reason, and a site that refuses us is asked less often until it answers again (29 Dec, owner).
// The real Hub on node:sqlite, made-up sites, a clock we move ourselves.
//   node test/check-refused.mjs
import { DatabaseSync } from "node:sqlite";
import { Hub, failWhy, refusedWait } from "../worker/worker.js";
process.removeAllListeners("warning");
let bad = 0;
const ok = (c, m) => { console.log((c ? "OK   " : "FAIL ") + m); if (!c) bad++; };
const doSql = db => ({ exec(sql, ...p) { const st = db.prepare(sql); const rows = st.columns().length ? st.all(...p) : (st.run(...p), []); return { toArray: () => rows, [Symbol.iterator]: () => rows[Symbol.iterator]() }; } });
const EMPTY = "<rss><channel></channel></rss>";
let mode = "ok"; const asked = {};
globalThis.fetch = async u => {
  const h = new URL(String(u)).hostname; asked[h] = (asked[h] || 0) + 1;
  if (h !== "www.business-standard.com" || mode === "ok") return new Response(EMPTY);
  if (mode === "slow") throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
  return new Response("no", { status: mode });
};
const real = Date.now; let clock = real();
Date.now = () => clock;
const db = new DatabaseSync(":memory:");
db.exec("CREATE TABLE items (id TEXT PRIMARY KEY, published TEXT, json TEXT)");
const hub = new Hub({ storage: { sql: doSql(db), getAlarm: async () => null, setAlarm: async () => {} }, blockConcurrencyWhile: f => f(), getWebSockets: () => [] }, {});
const run = async min => { for (const k in asked) delete asked[k]; for (let i = 0; i < min * 12; i++) { clock += 5000; await hub.refresh(); } return asked["www.business-standard.com"] || 0; };
const BS = hub.feeds.filter(f => f.site === "Business Standard");
const health = async () => (await hub.healthAnswer().json()).failingNow.filter(x => x.startsWith("Business Standard"));

const usual = await run(4);
ok(BS.length === 5 && usual >= 15 && usual <= 25 && !(await health()).length, `answering: ${usual} reads in 4 minutes (each of the 5 feeds once a minute), nothing reported`);
mode = 403;
await run(20); const et = asked["economictimes.indiatimes.com"];
const long = await run(60);
ok(long >= 55 && long <= 65, `refused for long: each of the 5 feeds every 5 minutes (${long} reads an hour)`);
const say = await health();
ok(say.length === 5 && say.every(x => /\(\d+ min, refused, HTTP 403\)$/.test(x)), `the reason is reported: ${say[0]}`);
ok(et > 100 && asked["economictimes.indiatimes.com"] > 300, "other sites are read as often as before");
mode = "ok";
await run(5);
ok(!(await health()).length, "answering again: noticed within 5 minutes");
ok(await run(4) >= 15, "and read at the normal pace again");
mode = 403; clock += 60e3; await hub.refresh();
const f = BS[0], st = () => hub.feedState.get(f.url);
ok(st().next - clock === 60e3, "one refusal alone changes nothing");
mode = 500; await run(10);
ok(st().next - clock <= 60e3 && /error, HTTP 500/.test((await health())[0]), "a site with a fault of its own keeps the normal pace");
mode = "slow"; await run(1);
ok(/too slow/.test((await health())[0]), "too slow is called too slow");
ok(refusedWait(1) === 0 && refusedWait(3) === 60e3 && refusedWait(4) === 120e3 && refusedWait(5) === 300e3 && refusedWait(99) === 300e3, "waits: 1, 2, then 5 minutes");
ok(failWhy(new Error("Network connection lost.")) === "error: Network connection lost.", "any other error in its own words");
console.log(bad ? `\n${bad} FAILED` : "\nAll good"); process.exit(bad ? 1 : 0);
