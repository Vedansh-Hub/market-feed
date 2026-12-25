// A restart while the AI works on a new headline must not lose it, a stuck database must not hold up the feeds, and
// /health must say when the AI has stopped (25 Dec, Opus 5.6 review). The real Hub on node:sqlite, made-up feeds.
//   node test/check-held.mjs
import { DatabaseSync } from "node:sqlite";
import { Hub } from "../worker/worker.js";
process.removeAllListeners("warning");
let bad = 0;
const ok = (c, m) => { console.log((c ? "OK   " : "FAIL ") + m); if (!c) bad++; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const doSql = db => ({ exec(sql, ...p) { const st = db.prepare(sql); const rows = st.columns().length ? st.all(...p) : (st.run(...p), []); return { toArray: () => rows, [Symbol.iterator]: () => rows[Symbol.iterator]() }; } });
const EMPTY = "<rss><channel></channel></rss>";
let xml = EMPTY;
globalThis.fetch = async u => new Response(String(u).includes("cnbctv18.com") ? xml : EMPTY, { status: 200 });
const story = (n, title) => `<item><title>${title}</title><link>https://www.cnbctv18.com/market/story-${n}.htm</link><pubDate>${new Date(Date.now() - 60e3).toUTCString()}</pubDate></item>`;
const db = new DatabaseSync(":memory:");
db.exec("CREATE TABLE items (id TEXT PRIMARY KEY, published TEXT, json TEXT)");
const put = (d, o) => d.prepare("INSERT INTO items (id, published, json) VALUES (?, ?, ?)").run(o.id, o.published, JSON.stringify(o));
const head = (id, minAgo, more = {}) => { const t = new Date(Date.now() - minAgo * 60e3).toISOString(); return { id, title: "Headline " + id, link: "https://x/" + id, summary: "", site: "Livemint", sources: ["Markets"], published: t, seen: t, ...more }; };
put(db, head("old", 50, { ai: { l: "normal", w: "" } }));
const hub = (d, env) => new Hub({ storage: { sql: doSql(d), getAlarm: async () => null, setAlarm: async () => {} }, blockConcurrencyWhile: f => f(), getWebSockets: () => [] }, env);
const raterWith = answer => ({ idFromName: () => 1, get: () => ({ fetch: answer }) });
const never = raterWith(() => new Promise(() => {}));
const works = raterWith(async (u, o) => Response.json(String(u).endsWith("/rate") ? JSON.parse(o.body).map(x => ({ id: x.id, ai: { l: "normal", w: "", t: [] } })) : []));
const again = async h => { for (const f of h.feeds) { const s = h.feedState.get(f.url); if (s) s.next = 0; } await h.refresh(); await wait(120); };
const titles = d => d.prepare("SELECT json FROM items").all().map(r => JSON.parse(r.json).title);
const rows = d => d.prepare("SELECT url FROM feeds WHERE url LIKE '%cnbctv18.com%'").all().length;

// 1. The hub restarts while the AI is still thinking.
const h1 = hub(db, { RATER: never });
await h1.refresh(); await wait(120);
ok(rows(db) > 0, "feeds with nothing new are noted as read at once");
const T = "Repo rate cut by 50 bps in surprise move";
xml = `<rss><channel>${story(1, T)}</channel></rss>`;
await again(h1);
ok(h1.held.size === 1 && !titles(db).includes(T), "a new headline is held for its AI work, not stored yet");
const h2 = hub(db, { RATER: works }); // = restarted; the site's feed has NOT changed since
await again(h2);
ok(titles(db).filter(t => t === T).length === 1 && !h2.held.size, "after a restart the unchanged feed is read again and the headline comes out, once");
// 2. After that the feed counts as read: the next restart doesn't bring it back as new.
const before = JSON.stringify(db.prepare("SELECT * FROM items ORDER BY id").all());
const h3 = hub(db, { RATER: works });
await again(h3);
ok(!h3.unsaved.size && JSON.stringify(db.prepare("SELECT * FROM items ORDER BY id").all()) === before, "a later restart changes nothing: no doubles, same first-seen time");
// 3. A second headline arrives while the first is still held; one of the two finishes.
const h4 = hub(db, { RATER: never });
xml = `<rss><channel>${story(2, "SEBI bars broker from taking new clients")}${story(1, T)}</channel></rss>`;
await again(h4);
xml = `<rss><channel>${story(3, "Cabinet approves new shipbuilding scheme")}${story(2, "SEBI bars broker from taking new clients")}${story(1, T)}</channel></rss>`;
await again(h4);
ok(h4.held.size === 2, "two headlines held from two reads of one feed");
h4.release([[...h4.held.values()].find(x => /shipbuilding/.test(x.title))]);
ok(h4.unsaved.size > 0, "one of them out: the feed is still not noted as read");
const h5 = hub(db, { RATER: works });
await again(h5);
ok(titles(db).filter(t => /SEBI bars/.test(t)).length === 1 && titles(db).filter(t => /shipbuilding/.test(t)).length === 1, "restart: the other one is found again, the finished one isn't doubled");

// 4. Our own database stuck (PIB's part of the feed list): that feed fails, the round goes on.
{
  const real = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => real(f, ms > 5000 && ms < 10000 ? 50 : ms, ...a);
  const stuck = { prepare: () => ({ bind() { return this; }, all: () => new Promise(() => {}), run: () => new Promise(() => {}), first: () => new Promise(() => {}) }), batch: () => new Promise(() => {}) };
  const h = hub(new DatabaseSync(":memory:"), { ARCHIVE: stuck });
  const done = await Promise.race([h.refresh().then(() => true), wait(3000).then(() => false)]);
  globalThis.setTimeout = real;
  ok(done && h.feedState.get(h.feeds.find(f => f.pib).url).failed, "a stuck database: PIB is skipped this round, the others carry on");
}

// 5. /health when the AI stops.
const health = async (list, env = { RATER: works }) => { const d = new DatabaseSync(":memory:"); d.exec("CREATE TABLE items (id TEXT PRIMARY KEY, published TEXT, json TEXT)"); list.forEach(o => put(d, o)); const r = hub(d, env).healthAnswer(); return [r.status, (await r.json()).problems.filter(p => /^AI/.test(p)).length]; };
const rated = { ai: { l: "normal", w: "" } }, plain = n => Array.from({ length: n }, (_, i) => head("p" + i, 3 + i * 4));
ok((await health([...plain(6), head("r", 40, rated)])).join() === "503,1", "6 newest headlines without a rating over 23 min → alert");
ok((await health([head("r", 3, rated), ...plain(6)]))[1] === 0, "the newest one is rated again → no alert");
ok((await health([...plain(4), head("r", 40, rated)]))[1] === 0, "only 4 → no alert yet");
ok((await health(Array.from({ length: 8 }, (_, i) => head("b" + i, 3 + i / 2)).concat(head("r", 20, rated))))[1] === 0, "a short hiccup (8 in 4 minutes) → no alert yet");
ok((await health([...plain(8).map(o => ({ ...o, g: "r" })), head("r", 40, rated)]))[1] === 0, "repeats are never rated: no alert");
ok((await health(plain(6), {}))[1] === 0, "a hub without AI → no alert");

console.log(bad ? `\n${bad} FAILED` : "\nAll held-headline and AI health checks passed");
process.exit(bad ? 1 : 0);
