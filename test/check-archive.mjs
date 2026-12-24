// Checks the archive's own database (TODO 1.1, worker/archive.js) against the hub's old search.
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

// Periods and per-day counts (365-day archive, 18 Dec): counts add up to every match, and a
// month / day / range shows exactly the matches published in it (India time).
const istDay = t => new Date(Date.parse(t) + 330 * 60e3).toISOString().slice(0, 10);
for (const q of ["", "rbi", "ate", "ai", "sensex"]) {
  const all = [];
  { let after = null; do {
    const u = new URL("https://x/archive"); u.searchParams.set("until", new Date(now).toISOString()); if (q) u.searchParams.set("q", q);
    if (after) u.searchParams.set("after", JSON.stringify(after));
    const a = await searchArchive(arc, u.searchParams); all.push(...a.items); after = a.after; } while (after); }
  const u = new URL("https://x/archive"); u.searchParams.set("until", new Date(now).toISOString()); if (q) u.searchParams.set("q", q); u.searchParams.set("counts", "1");
  const c = await searchArchive(arc, u.searchParams);
  check(c.total === all.length, `counts for ${JSON.stringify(q)}: total ${c.total}, matches ${all.length}`);
  const perDay = new Map(); for (const it of all) perDay.set(istDay(it.published), (perDay.get(istDay(it.published)) || 0) + 1);
  check(c.days.every(([d, n]) => perDay.get(d) === n) && c.days.length === perDay.size, `per-day counts for ${JSON.stringify(q)}`);
  // One day in the middle, and a 5-day range.
  const mid = c.days[Math.floor(c.days.length / 2)]?.[0];
  if (!mid) continue;
  const next = d => new Date(Date.parse(d + "T00:00:00+05:30") + 36 * 3600e3 + 330 * 60e3).toISOString().slice(0, 10);
  for (const [a, b] of [[mid, mid], [mid, next(next(next(next(mid))))]]) {
    const r = new URL("https://x/archive"); r.searchParams.set("until", new Date(now).toISOString()); if (q) r.searchParams.set("q", q);
    r.searchParams.set("from", new Date(a + "T00:00:00+05:30").toISOString()); r.searchParams.set("to", new Date(Date.parse(next(b) + "T00:00:00+05:30")).toISOString());
    const got = []; let after = null;
    do { if (after) r.searchParams.set("after", JSON.stringify(after)); const x = await searchArchive(arc, r.searchParams); got.push(...x.items); after = x.after; } while (after);
    const want = all.filter(it => istDay(it.published) >= a && istDay(it.published) <= b);
    check(got.length === want.length && got.every((it, i) => it.id === want[i].id), `period ${a}..${b} for ${JSON.stringify(q)}: got ${got.length}, want ${want.length}`);
  }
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

// Highlights and tags are searched too (owner, 24 Dec), also on headlines stored before that.
const pli = { ...sample[3], id: "pli", title: "Budget 2027: Railways weighs incentives", summary: "", published: new Date(now).toISOString(),
  ai: { l: "notable", w: "", t: ["RAILWAYS", "PLI"], s: "A scheme covering wheels and axles.", sv: 3 } };
const plain = { ...pli, id: "plain", title: "Another story", ai: { l: "normal", t: ["STEEL"], s: "Hidden axles text.", sv: 3 } };
for (const it of [pli, plain]) hubDb.prepare("INSERT OR REPLACE INTO items (id, published, json, rev) VALUES (?, ?, ?, ?)").run(it.id, it.published, JSON.stringify(it), rev + 1);
await syncArchive(arc, fetchChanges);
const find = async q => (await searchArchive(arc, new URL("https://x/archive?q=" + encodeURIComponent(q)).searchParams)).items.filter(it => ["pli", "plain"].includes(it.id)).map(it => it.id).join();
const all4 = async when => {
  check(await find("PLI railway") === "pli", when + ": a tag and the headline, words in any order");
  check(await find("axles") === "pli", when + ": Highlights, only where the page shows them");
  check(await find("steel") === "plain", when + ": tag of a normal headline");
};
await all4("new");
for (const it of [pli, plain]) arcDb.prepare("UPDATE items SET text = ? WHERE id = ?").run((it.title + " " + it.summary).toLowerCase(), it.id); // as stored before 24 Dec
check(await find("axles") === "", "old text really is old");
arcDb.prepare("DELETE FROM meta WHERE k = 'text_v'").run();
check((await syncArchive(arc, fetchChanges)).retexted === 2, "old headlines brought up to date");
await all4("old");
check((await syncArchive(arc, fetchChanges)).retexted === 0, "only once");

// Pruning: 365 days after the oldest, everything older goes (index included).
await pruneArchive(arc, now + 366 * 864e5 - (DAYS - 10) * 864e5); // KEEP_DAYS = 365
const left = arcDb.prepare("SELECT COUNT(*) AS n FROM items").get().n;
check(left > 0 && left < total, `pruning kept ${left}`);
const allQ = new URL("https://x/archive"); allQ.searchParams.set("q", "the");
const hits = (await searchArchive(arc, allQ.searchParams)).items.length;
check(hits > 0, "search still works after pruning");
check(arcDb.prepare("SELECT COUNT(*) AS n FROM search WHERE search MATCH '\"the\"'").get().n <= left, "index pruned too");

console.log(bad ? `${bad} archive checks failed` : "All archive checks passed");
process.exit(bad ? 1 : 0);
