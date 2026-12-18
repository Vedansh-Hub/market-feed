// Checks the archive's own database (TODO 2.8, worker/archive.js) against the hub's old search.
//   node test/check-archive.mjs
// Builds a hub (the real Hub class, with Node's built-in SQLite standing in for Cloudflare's)
// holding ~32,000 headlines (the 800 sample headlines repeated over 40 days), copies them into
// an archive database the way the Worker's minute timer does, then asks both the same
// questions and compares every page of every answer. Also: later changes are copied,
// unchanged ones cost no writes, short words, odd characters, and pruning.
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { Hub } from "../worker/worker.js";
import { syncArchive, searchArchive, pruneArchive, archiveReady } from "../worker/archive.js";

process.removeAllListeners("warning"); // "SQLite is experimental" note
let bad = 0;
const check = (ok, what) => { if (!ok) { bad++; console.log("WRONG | " + what); } };

// Cloudflare's Durable Object SQL API, on Node's SQLite.
function doSql(db) {
  return { exec(sql, ...params) {
    const st = db.prepare(sql);
    const rows = st.columns().length ? st.all(...params) : (st.run(...params), []);
    return { toArray: () => rows, [Symbol.iterator]: () => rows[Symbol.iterator]() };
  } };
}
// The archive's helper (same shape as d1() in worker/archive.js), counting writes.
function nodeDb(db) {
  const h = { writes: 0,
    all: async (sql, ...params) => db.prepare(sql).all(...params),
    run: async sql => { db.exec(sql); },
    batch: async stmts => { db.exec("BEGIN"); try { for (const [sql, params] of stmts) h.writes += Number(db.prepare(sql).run(...params).changes); db.exec("COMMIT"); } catch (e) { db.exec("ROLLBACK"); throw e; } },
  };
  return h;
}

// A hub with an old-style database (no change numbers yet), filled with 40 days of headlines.
const sample = JSON.parse(await readFile(new URL("./sample-feed.json", import.meta.url), "utf8")).items;
const hubDb = new DatabaseSync(":memory:");
hubDb.exec("CREATE TABLE items (id TEXT PRIMARY KEY, published TEXT, json TEXT)");
const ins = hubDb.prepare("INSERT INTO items (id, published, json) VALUES (?, ?, ?)");
const newest = Math.max(...sample.map(it => Date.parse(it.published)));
const now = newest + 60e3, DAYS = 40;
hubDb.exec("BEGIN");
for (let d = 0; d < DAYS; d++) for (const s of sample) {
  const it = { ...s, id: d ? `${s.id}#${d}` : s.id, published: new Date(Date.parse(s.published) - d * 864e5).toISOString() };
  if (it.seen) it.seen = new Date(Date.parse(it.seen) - d * 864e5).toISOString();
  ins.run(it.id, it.published, JSON.stringify(it));
}
hubDb.exec("COMMIT");
const total = DAYS * sample.length;
const state = { storage: { sql: doSql(hubDb) }, blockConcurrencyWhile: f => f(), getWebSockets: () => [] };
const hub = new Hub(state, {});
check(hubDb.prepare("SELECT COUNT(*) AS n FROM items WHERE rev = 0").get().n === total, "old rows get change number 0");

// Copy into the archive, a page at a time, as the minute timer would.
const arcDb = new DatabaseSync(":memory:"), arc = nodeDb(arcDb);
const fetchChanges = async cur => JSON.parse(hub.changes(new URL(`https://hub/changes?r=${cur.r}&i=${encodeURIComponent(cur.i)}`)));
check(!(await archiveReady(arc)), "not ready before the first copy");
let runs = 0, r;
do { r = await syncArchive(arc, fetchChanges); runs++; } while (!r.caughtUp && runs < 50);
const copied = arcDb.prepare("SELECT COUNT(*) AS n FROM items").get().n;
console.log(`One-off copy: ${copied} of ${total} headlines in ${runs} timer runs`);
check(copied === total, `copied ${copied}, expected ${total}`);
check(await archiveReady(arc), "ready after catching up");

// Same questions to both: walk every page and compare the headlines, in order.
const ask = async (q, which) => {
  const until = new Date(now).toISOString(), ids = [];
  let after = null, pages = 0, t = 0;
  do {
    const u = new URL("https://x/archive"); u.searchParams.set("until", until); if (q) u.searchParams.set("q", q);
    if (after) u.searchParams.set("after", JSON.stringify(after));
    const t0 = performance.now();
    const a = which === "hub" ? JSON.parse(hub.archive(u)) : await searchArchive(arc, u.searchParams);
    t += performance.now() - t0;
    ids.push(...a.items.map(it => it.id)); after = a.after; pages++;
  } while (after && pages < 400);
  return { ids, pages, ms: t };
};
const queries = ["", "rbi", "RBI repo", "ate", "sensex", "nifty bank", "ai", "a", "₹", "tata motors", "zzqqxxyy",
  "%", "_", "'", "it's", "u.s.", "q3 results", "gold price", "rupee dollar", "a b c d e f g"];
console.log("search            old hub   new archive   (headlines found; time for all pages)");
for (const q of queries) {
  const old = await ask(q, "hub"), neu = await ask(q, "arc");
  const same = old.ids.length === neu.ids.length && old.ids.every((id, i) => id === neu.ids[i]);
  console.log(`${JSON.stringify(q).padEnd(17)} ${String(old.ids.length).padStart(6)} ${old.ms.toFixed(0).padStart(5)} ms  ${String(neu.ids.length).padStart(6)} ${neu.ms.toFixed(0).padStart(5)} ms  ${same ? "same" : "DIFFERENT"}`);
  check(same, `search ${JSON.stringify(q)}: old ${old.ids.length}, new ${neu.ids.length}`);
}

// Later changes: a new headline and one with an added source are copied; a re-sent unchanged one is not written.
const fresh = { ...sample[0], id: "new-story", title: "RBI keeps repo rate unchanged at 5.5%", published: new Date(now).toISOString() };
const upd = JSON.parse(hubDb.prepare("SELECT json FROM items WHERE id = ?").get(sample[1].id).json);
upd.sources = [...(upd.sources || []), "Extra"];
const same = JSON.parse(hubDb.prepare("SELECT json FROM items WHERE id = ?").get(sample[2].id).json);
const rev = Date.now() + 1;
for (const it of [fresh, upd, same]) hubDb.prepare("INSERT OR REPLACE INTO items (id, published, json, rev) VALUES (?, ?, ?, ?)").run(it.id, it.published, JSON.stringify(it), rev);
arc.writes = 0;
r = await syncArchive(arc, fetchChanges);
check(r.copied === 3, `3 changes read, got ${r.copied}`);
check(arc.writes === 3, `2 headlines + the bookmark written, got ${arc.writes} writes`); // fresh, upd, cursor
const u = new URL("https://x/archive"); u.searchParams.set("q", "unchanged at 5.5");
check((await searchArchive(arc, u.searchParams)).items[0]?.id === "new-story", "new headline is searchable");
check(JSON.parse(arcDb.prepare("SELECT json FROM items WHERE id = ?").get(sample[1].id).json).sources.includes("Extra"), "update copied");
r = await syncArchive(arc, fetchChanges);
check(r.copied === 0 && r.caughtUp, "nothing new = nothing copied");

// Pruning: 90 days after the oldest, everything older goes (index included).
await pruneArchive(arc, now + 91 * 864e5 - (DAYS - 10) * 864e5);
const left = arcDb.prepare("SELECT COUNT(*) AS n FROM items").get().n;
check(left > 0 && left < total, `pruning kept ${left}`);
const allQ = new URL("https://x/archive"); allQ.searchParams.set("q", "the");
const hits = (await searchArchive(arc, allQ.searchParams)).items.length;
check(hits > 0, "search still works after pruning");
check(arcDb.prepare("SELECT COUNT(*) AS n FROM search WHERE search MATCH '\"the\"'").get().n <= left, "index pruned too");

console.log(bad ? `${bad} archive checks failed` : "All archive checks passed");
process.exit(bad ? 1 : 0);
