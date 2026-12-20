// The real Hub (worker/worker.js) on Node's SQLite, with made-up feeds: a SEBI item (date
// only) gets the time Market Flash first saw it, keeps it when SEBI re-sends it, and SEBI
// items stored at midnight before the fix are moved to their first-seen time on start.
//   node test/check-dateonly-hub.mjs
import { DatabaseSync } from "node:sqlite";
import { Hub } from "../worker/worker.js";
process.removeAllListeners("warning");
let bad = 0;
const check = (ok, what) => { if (!ok) bad++; console.log((ok ? "ok    | " : "WRONG | ") + what); };
function doSql(db) {
  return { exec(sql, ...params) {
    const st = db.prepare(sql);
    const rows = st.columns().length ? st.all(...params) : (st.run(...params), []);
    return { toArray: () => rows, [Symbol.iterator]: () => rows[Symbol.iterator]() };
  } };
}
const IST = 330 * 60e3, day = 864e5;
const today = Math.floor((Date.now() + IST) / day) * day - IST;           // today 00:00 IST
const sebiDate = t => { const d = new Date(t + IST); return `${d.getUTCDate()} ${"Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[d.getUTCMonth()]}, ${d.getUTCFullYear()} +0530`; };

// A database from before the fix: one SEBI item stored at midnight, seen arriving at 2:32 PM.
const db = new DatabaseSync(":memory:");
db.exec("CREATE TABLE items (id TEXT PRIMARY KEY, published TEXT, json TEXT)");
const old = { id: "sebi-old", title: "Old SEBI order", link: "https://www.sebi.gov.in/old", summary: "", published: new Date(today - day).toISOString(),
  site: "SEBI", sources: ["Regulators"], dateOnly: true, seen: new Date(today - day + 14.5 * 3600e3).toISOString() };
const never = { ...old, id: "sebi-never", link: "https://www.sebi.gov.in/never", seen: null };
const timed = { id: "cnbc-1", title: "Sensex up", link: "https://x/1", summary: "", published: new Date(Date.now() - 3600e3).toISOString(), site: "CNBC-TV18", sources: ["Markets"], seen: new Date(Date.now() - 3500e3).toISOString() };
for (const it of [old, never, timed]) db.prepare("INSERT INTO items (id, published, json) VALUES (?, ?, ?)").run(it.id, it.published, JSON.stringify(it));
db.exec("CREATE TABLE feeds (url TEXT PRIMARY KEY, etag TEXT, modified TEXT, hash TEXT)");

// Made-up feeds: SEBI serves `sebiXml`, every other feed an empty list.
let sebiXml = "<rss><channel></channel></rss>";
globalThis.fetch = async url => new Response(url.includes("sebi.gov.in") ? sebiXml : "<rss><channel></channel></rss>", { status: 200 });
const hub = new Hub({ storage: { sql: doSql(db), getAlarm: async () => null, setAlarm: async () => {} }, blockConcurrencyWhile: f => f(), getWebSockets: () => [] }, {});
for (const f of hub.feeds) { db.prepare("INSERT INTO feeds (url, etag, modified, hash) VALUES (?, '', '', 'x')").run(f.url); hub.feedState.set(f.url, { hash: "x", next: 0, known: true }); }

const o = hub.items.get("sebi-old");
check(o.published === old.seen && !o.dateOnly && o.seenTime, "on start: an old SEBI item stored at midnight moves to when it was first seen");
const row = JSON.parse(db.prepare("SELECT json, rev FROM items WHERE id = 'sebi-old'").get().json);
check(row.published === old.seen && db.prepare("SELECT rev FROM items WHERE id = 'sebi-old'").get().rev > 0, "…and is saved that way, with a new change number (the Archive copies it)");
check(hub.items.get("sebi-never").dateOnly, "on start: one never seen arriving stays date-only");

// A new SEBI order appears, dated today.
const item = (n, t) => `<item><title>Appeal No. ${n} of 2026 filed by Someone</title><link>https://www.sebi.gov.in/${n}</link><pubDate>${sebiDate(t)}</pubDate></item>`;
sebiXml = `<rss><channel>${item(7190, today)}</channel></rss>`;
const before = Date.now();
await hub.refresh();
let n = hub.items.get("https://www.sebi.gov.in/7190");
check(n && !n.dateOnly && n.seenTime && Date.parse(n.published) >= before && n.published === n.seen, "new SEBI order: its time = the moment Market Flash saw it");
check(hub.sorted()[0] === n, "…so it is the newest headline (top of the feed)");
const first = n.published;

// SEBI re-sends it (feed changed because another order was added): the time must not go back to midnight.
await new Promise(r => setTimeout(r, 20));
for (const f of hub.feeds) hub.feedState.get(f.url).next = 0;
sebiXml = `<rss><channel>${item(7191, today)}${item(7190, today)}</channel></rss>`;
await hub.refresh();
n = hub.items.get("https://www.sebi.gov.in/7190");
check(n.published === first && !n.dateOnly, "re-sent by SEBI: keeps its first-seen time (no jump back to midnight)");
const m = hub.items.get("https://www.sebi.gov.in/7191");
check(m.seenTime && m.published > first, "the next order gets its own, later time");
const since = JSON.parse(hub.answer(new URL(`https://hub/?since=${encodeURIComponent(new Date(Date.now() + 60e3).toISOString())}`))).items.map(x => x.id);
check(!since.includes("https://www.sebi.gov.in/7190") && !since.includes("sebi-old"), "timed SEBI items aren't re-sent with every catch-up any more");

// A site stamps a headline ~3 hours in the FUTURE (NDTV Profit, 20 Dec): it gets the time we read it instead.
await new Promise(r => setTimeout(r, 20));
for (const f of hub.feeds) hub.feedState.get(f.url).next = 0;
const fut = new Date(Date.now() + 3 * 3600e3).toUTCString();
sebiXml = `<rss><channel><item><title>Future-stamped story</title><link>https://www.sebi.gov.in/future</link><pubDate>${fut}</pubDate></item>${item(7191, today)}${item(7190, today)}</channel></rss>`;
const b2 = Date.now();
await hub.refresh();
const fu = hub.items.get("https://www.sebi.gov.in/future");
check(fu && Date.parse(fu.published) >= b2 && Date.parse(fu.published) <= Date.now() && fu.futureFixed, "a headline dated 3 h ahead gets the time we read it");

console.log(bad ? `\n${bad} wrong` : "\nAll hub date-only checks pass");
process.exit(bad ? 1 : 0);
