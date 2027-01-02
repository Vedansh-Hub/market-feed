// A failing feed keeps its reason, and a site that refuses us is asked less often until it answers again (29 Dec, owner).
// And how often every feed is read: 30 s / 1 min by day, 3 / 5 min from 1 to 6 AM in India (owner, same day).
// The real Hub on node:sqlite, made-up sites, a clock we move ourselves.
//   node test/check-refused.mjs
import { DatabaseSync } from "node:sqlite";
import { Hub, FEEDS, failWhy, refusedWait, feedPace } from "../worker/worker.js";
process.removeAllListeners("warning");
let bad = 0;
const ok = (c, m) => { console.log((c ? "OK   " : "FAIL ") + m); if (!c) bad++; };
const doSql = db => ({ exec(sql, ...p) { const st = db.prepare(sql); const rows = st.columns().length ? st.all(...p) : (st.run(...p), []); return { toArray: () => rows, [Symbol.iterator]: () => rows[Symbol.iterator]() }; } });
const EMPTY = "<rss><channel></channel></rss>", PAGE = `<script id="__NEXT_DATA__">{"a":[{"article_url":"/economy/news/x-127010100745_1.html","heading1":"A story","published_date":1}]}</script>`;
const HOST = "www.mercomindia.com", SITE = "Mercom India"; // the made-up refusing site: an ordinary feed, once a minute
const HOSTS = new Set([HOST]);
let mode = "ok"; const asked = {}, per = {};
globalThis.fetch = async u => {
  const h = new URL(String(u)).hostname; asked[h] = (asked[h] || 0) + 1; per[u] = (per[u] || 0) + 1;
  if (!HOSTS.has(h) || mode === "ok") return new Response(h === "www.business-standard.com" ? PAGE : EMPTY);
  if (mode === "slow") throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
  return new Response("no", { status: mode });
};
let clock = Date.UTC(2026, 11, 29, 6); // 11:30 AM in India
Date.now = () => clock;
const db = new DatabaseSync(":memory:");
db.exec("CREATE TABLE items (id TEXT PRIMARY KEY, published TEXT, json TEXT)");
const hub = new Hub({ storage: { sql: doSql(db), getAlarm: async () => null, setAlarm: async () => {} }, blockConcurrencyWhile: f => f(), getWebSockets: () => [] }, {});
const run = async min => { for (const k in asked) delete asked[k]; for (const k in per) delete per[k]; for (let i = 0; i < min * 12; i++) { clock += 5000; await hub.refresh(); } return asked[HOST] || 0; };
const ONE = hub.feeds.filter(f => f.site === SITE);
const health = async () => (await hub.healthAnswer().json()).failingNow.filter(x => x.startsWith(SITE));

const usual = await run(4);
ok(ONE.length === 1 && usual >= 3 && usual <= 5 && !(await health()).length, `answering: ${usual} reads in 4 minutes (once a minute), nothing reported`);
mode = 403;
await run(20); const et = asked["economictimes.indiatimes.com"];
const long = await run(60);
ok(long >= 11 && long <= 13, `refused for long: every 5 minutes (${long} reads an hour)`);
const say = await health();
ok(say.length === 1 && say.every(x => /\(\d+ min, refused, HTTP 403\)$/.test(x)), `the reason is reported: ${say[0]}`);
ok(et > 100 && asked["economictimes.indiatimes.com"] > 300, "other sites are read at their normal pace");
// The hub starts again in the middle of it (new code, or it was asleep): it goes on where it was.
{
  const sock = { readyState: 1, send() {} }; let alarm = 0;
  const start = () => new Hub({ storage: { sql: doSql(db), getAlarm: async () => null, setAlarm: async t => { alarm = t; } }, blockConcurrencyWhile: f => f(), getWebSockets: () => [sock] }, {});
  for (const k in per) delete per[k];
  const again = start(); await again.refresh();
  const n = Object.values(per).reduce((a, b) => a + b, 0), said = (await again.healthAnswer().json()).failingNow;
  ok(n === 0 && JSON.stringify(said) === JSON.stringify((await hub.healthAnswer().json()).failingNow), `after a restart no site is asked before its turn (${n} reads) and the failing time is kept`);
  await again.keepAwake();
  ok(alarm - clock <= 5000, "with someone connected the hub looks at the clock every 5 seconds, so it never falls asleep");
}
mode = "ok";
await run(5);
ok(!(await health()).length, "answering again: noticed within 5 minutes");
ok(await run(4) >= 3, "and read at the normal pace again");
mode = 403; clock += 60e3; await hub.refresh();
const f = ONE[0], st = () => hub.feedState.get(f.url);
ok(st().next - clock === 60e3, "one refusal alone changes nothing");
mode = 500; await run(10);
ok(st().next - clock <= 60e3 && /error, HTTP 500/.test((await health())[0]), "a site with a fault of its own keeps the normal pace");
mode = "slow"; await run(1);
ok(/too slow/.test((await health())[0]), "too slow is called too slow");
ok(refusedWait(1) === 0 && refusedWait(3) === 60e3 && refusedWait(4) === 120e3 && refusedWait(5) === 300e3 && refusedWait(99) === 300e3, "waits: 1, 2, then 5 minutes");
ok(failWhy(new Error("Network connection lost.")) === "error: Network connection lost.", "any other error in its own words");
// How often each feed is read
mode = "ok";
const net = FEEDS.filter(f => !f.pib && !f.every), F = net.filter(f => f.fast), S = net.filter(f => !f.fast);
const all = (l, a, b) => l.every(f => (per[f.url] || 0) >= a && (per[f.url] || 0) <= b), seen = l => [...new Set(l.map(f => per[f.url] || 0))].sort().join("/");
clock = Date.UTC(2026, 11, 30, 6); await run(10);
ok(F.length === 11 && all(F, 19, 21) && all(S, 9, 11), `day, 10 minutes: ${F.length} fast feeds read ${seen(F)} times, ${S.length} others ${seen(S)}`);
clock = Date.UTC(2026, 11, 30, 20); await run(60); // 1:30 AM in India
ok(all(F, 19, 22) && all(S, 11, 14), `night, 1 hour: fast ${seen(F)} times, others ${seen(S)}`);
// Business Standard (owner, 1 Jan): its six web pages, each once an hour, one after the other, refused or not, also after a restart
const BS = FEEDS.filter(f => f.site === "Business Standard"), bs = () => BS.map(f => per[f.url] || 0).join("/");
ok(BS.length === 6 && BS.every(f => f.page && f.every === 3600e3) && FEEDS.filter(f => f.every).length === 6, "Business Standard only: six web pages");
ok(bs() === "1/1/1/1/1/1", `each page once in that night hour (${bs()})`);
clock = Date.UTC(2026, 11, 31, 6); await run(180);
ok(BS.every(f => per[f.url] >= 2 && per[f.url] <= 4) && all(S, 170, 182), `by day: ${bs()} times in 3 hours, the others still once a minute`);
mode = 403; const was = HOSTS.size; HOSTS.add("www.business-standard.com"); await run(180);
const H = async () => (await hub.healthAnswer()).json();
ok(was === 1 && BS.every(f => per[f.url] === 3), `refused: three tries an hour apart (${bs()})`);
{ const h = await H(); ok(!h.failingNow.some(x => /Business Standard/.test(x)) && !h.problems.some(x => /Business Standard/.test(x)) && h.switchedOff.length === 6 && /^Business Standard home page \(refused, HTTP 403, next try 20/.test(h.switchedOff[0]) && !hub.errors().some(x => /Business/.test(x) && /Standard/.test(x)), "then switched off: no problem in the report, named with its next try"); }
const tries = async () => { for (const k in per) delete per[k]; for (let i = 0; i < 12; i++) { clock += 5000; await hub.refresh(); } return bs(); };
clock += 6.9 * 864e5; ok(await tries() === "0/0/0/0/0/0", "not asked for almost a week");
{ const again = new Hub({ storage: { sql: doSql(db), getAlarm: async () => null, setAlarm: async () => {} }, blockConcurrencyWhile: f => f(), getWebSockets: () => [] }, {});
  ok(BS.every(f => again.feedState.get(f.url).next === hub.feedState.get(f.url).next), "a restart doesn't ask it sooner while it is off"); }
clock += 0.11 * 864e5; ok(await tries() === "1/1/1/1/1/1" && (await H()).switchedOff.length === 6, "asked once after a week, still refused: off again");
mode = "ok"; clock += 7.01 * 864e5; await tries(); ok(bs() === "1/1/1/1/1/1" && !(await H()).switchedOff.length, "a week later it answers: on again");
clock += 3601e3; ok(await tries() === "1/1/1/1/1/1", "and read once an hour again");
mode = "ok"; for (const f of BS) hub.feedState.get(f.url).next = 0; for (const k in per) delete per[k]; await hub.refresh();
ok(bs() === "1/0/0/0/0/0", "never two pages at the same moment");
{ for (let i = 0; i < 6; i++) { clock += 5000; await hub.refresh(); }
  const again = new Hub({ storage: { sql: doSql(db), getAlarm: async () => null, setAlarm: async () => {} }, blockConcurrencyWhile: f => f(), getWebSockets: () => [] }, {});
  ok(BS.every(f => again.feedState.get(f.url).next === hub.feedState.get(f.url).next), "a restart doesn't ask it sooner"); }
const ist = (h, m) => Date.UTC(2026, 11, 31, h, m) - 330 * 60e3, fast = { fast: true };
ok([[0, 59, 30, 60], [1, 0, 180, 300], [5, 50, 180, 300], [5, 56, 180, 240], [5, 58, 120, 120], [6, 0, 30, 60], [22, 0, 30, 60]].every(([h, m, a, b]) => feedPace(fast, ist(h, m)) === a * 1000 && feedPace({}, ist(h, m)) === b * 1000), "slow from exactly 1 AM, back to normal at exactly 6 AM");
console.log(bad ? `\n${bad} FAILED` : "\nAll good"); process.exit(bad ? 1 : 0);
