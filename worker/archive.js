// The archive's own database (TODO 1.1, owner chose option C on 18 Dec).
//
// Why: Archive searches used to run inside the hub, the one program that also reads
// the feeds and pushes live headlines, and it does one thing at a time. Now the
// archive lives in Cloudflare D1, a separate database: searching can never make a
// live headline wait.
//
//   hub (its own database) --/changes--> Worker's minute timer --> D1 "mktflash-archive"
//   archive page --> GET /archive --> Worker --> D1 (falls back to the hub if D1 fails)
//
// Search uses a "trigram" index (SQLite FTS5): it finds your letters anywhere in a
// word, like before ("ate" finds "rate"), but without reading every row. Words of
// 1-2 letters can't use the index and are checked row by row (still inside D1).
//
// Everything here takes a small `db` helper, so the same code runs on D1 (Worker)
// and on Node's built-in SQLite (test/check-archive.mjs):
//   db.all(sql, ...params) -> rows    db.batch([[sql, params], ...])    db.run(sql)
// Only functions are exported (a plain exported value would break the Worker).

const KEEP_DAYS = 365;       // owner, 18 Dec: a year (the hub keeps its own 90, only used if D1 fails)
const PAGE = 100;            // headlines per archive page (same as before)
const MAX_QUERY = 100;       // characters
const MAX_WORDS = 6;

const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, published TEXT NOT NULL, json TEXT NOT NULL, text TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS items_published ON items (published, id)",
  "CREATE VIRTUAL TABLE IF NOT EXISTS search USING fts5(text, content='items', content_rowid='rowid', tokenize='trigram')",
  // Keep the search index in step with the table.
  "CREATE TRIGGER IF NOT EXISTS items_ai AFTER INSERT ON items BEGIN INSERT INTO search(rowid, text) VALUES (new.rowid, new.text); END",
  "CREATE TRIGGER IF NOT EXISTS items_ad AFTER DELETE ON items BEGIN INSERT INTO search(search, rowid, text) VALUES ('delete', old.rowid, old.text); END",
  "CREATE TRIGGER IF NOT EXISTS items_au AFTER UPDATE ON items WHEN old.text IS NOT new.text BEGIN " +
    "INSERT INTO search(search, rowid, text) VALUES ('delete', old.rowid, old.text); INSERT INTO search(rowid, text) VALUES (new.rowid, new.text); END",
  "CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)",
];
export async function ensureSchema(db) { for (const s of SCHEMA) await db.run(s); }

// What a search looks in, lower case: the headline, the site's summary, our Highlights (only where the page shows
// them: Important / Notable) and the AI's tags (owner, 24 Dec: "railway PLI" found nothing). Same places as the
// live feed's search box. Changing this = raise TEXT_V, so stored headlines are brought up to date.
const TEXT_V = "2";
export function searchText(it) {
  const ai = it.ai || {}, s = (ai.l === "major" || ai.l === "notable") && ai.sv >= 2 ? ai.s : "";
  return [it.title, it.summary, s, (ai.t || []).join(" ")].filter(Boolean).join(" ").toLowerCase();
}
// Headlines stored before a change of searchText: a few hundred a minute, only rated ones, then never again.
async function refreshTexts(db, chunks = 6, size = 250) {
  const v = (await db.all("SELECT v FROM meta WHERE k = 'text_v'"))[0]?.v || "";
  if (v === TEXT_V) return 0;
  let at = v.startsWith(TEXT_V + ":") ? +v.slice(TEXT_V.length + 1) : 0, n = 0;
  for (let c = 0; c < chunks; c++) {
    const rows = await db.all(`SELECT rowid AS r, json, text FROM items WHERE rowid > ? AND json LIKE '%"ai":{%' ORDER BY rowid LIMIT ?`, at, size);
    const stmts = rows.map(r => [r.r, searchText(JSON.parse(r.json)), r.text]).filter(([, now, old]) => now !== old)
      .map(([r, now]) => ["UPDATE items SET text = ? WHERE rowid = ?", [now, r]]);
    n += stmts.length;
    const done = rows.length < size;
    if (rows.length) at = rows[rows.length - 1].r;
    stmts.push(["INSERT OR REPLACE INTO meta (k, v) VALUES ('text_v', ?)", [done ? TEXT_V : `${TEXT_V}:${at}`]]);
    await db.batch(stmts);
    if (done) break;
  }
  return n;
}

// A stored headline, cleaned the way the hub cleans it when it loads.
function clean(json) {
  const it = JSON.parse(json);
  delete it.image;                                            // pictures are no longer sent (review 2.5)
  if (it.seen && it.published > it.seen) it.published = it.seen; // undo re-stamps stored before 17 Dec
  return it;
}

const UPSERT = "INSERT INTO items (id, published, json, text) VALUES (?, ?, ?, ?) " +
  "ON CONFLICT(id) DO UPDATE SET published = excluded.published, json = excluded.json, text = excluded.text " +
  "WHERE items.json IS NOT excluded.json"; // unchanged headlines cost no write

// Copy what changed in the hub since last time. `fetchChanges(cursor)` asks the hub's
// /changes for the next page ({rows: [{r, id, json}]}). Returns how many were copied
// and whether it caught up. The first catch-up (the one-off copy of the whole archive,
// done in pieces over a few minutes) marks the archive "ready"; until then /archive
// keeps using the hub.
export async function syncArchive(db, fetchChanges, { pages = 20, pageSize = 250 } = {}) {
  await ensureSchema(db);
  let cur = { r: -1, i: "" };
  try { cur = JSON.parse((await db.all("SELECT v FROM meta WHERE k = 'cursor'"))[0]?.v) || cur; } catch {}
  let copied = 0, caughtUp = false;
  for (let p = 0; p < pages; p++) {
    const { rows = [] } = await fetchChanges(cur);
    if (rows.length) {
      const stmts = rows.map(row => {
        const it = clean(row.json);
        return [UPSERT, [it.id, it.published, JSON.stringify(it), searchText(it)]];
      });
      const last = rows[rows.length - 1];
      cur = { r: last.r, i: last.id };
      stmts.push(["INSERT OR REPLACE INTO meta (k, v) VALUES ('cursor', ?)", [JSON.stringify(cur)]]);
      await db.batch(stmts);
      copied += rows.length;
    }
    if (rows.length < pageSize) { caughtUp = true; break; }
  }
  if (caughtUp) await db.batch([["INSERT OR IGNORE INTO meta (k, v) VALUES ('ready', ?)", [new Date().toISOString()]]]);
  const retexted = caughtUp ? await refreshTexts(db) : 0;
  return { copied, caughtUp, cursor: cur, retexted };
}

// Delete headlines older than KEEP_DAYS (the Worker calls this once an hour).
export async function pruneArchive(db, now = Date.now()) {
  await db.batch([["DELETE FROM items WHERE published < ?", [new Date(now - (KEEP_DAYS + 1) * 864e5).toISOString()]]]);
}

// Has the one-off copy finished? (Until then, the hub answers /archive.)
export async function archiveReady(db) {
  try { return !!(await db.all("SELECT v FROM meta WHERE k = 'ready'"))[0]; } catch { return false; }
}

// The archive page's question, answered the same way the hub did: headlines published
// up to `until`, newest first, PAGE at a time (`after` = where the last page ended),
// only those whose text (searchText) contains every word of `q`.
// Added 18 Dec (365-day archive, owner): `from` / `to` (ISO times) narrow it to a month,
// a day or any range (from inclusive, to exclusive); `counts=1` adds `days`: how many
// matches each day (India time) has, over the whole snapshot (ignoring from/to), for the
// page's month strip and calendar, plus `total`.
const iso = v => isNaN(Date.parse(v)) ? null : new Date(v).toISOString();
export async function searchArchive(db, params) {
  const p = params;
  const until = iso(p.get("until")) || new Date().toISOString();
  const from = iso(p.get("from")), to = iso(p.get("to"));
  const upper = to && to <= until ? new Date(Date.parse(to) - 1).toISOString() : until; // newest allowed
  const words = (p.get("q") || "").slice(0, MAX_QUERY).toLowerCase().split(/\s+/).filter(Boolean).slice(0, MAX_WORDS);
  let curPub = upper, curId = "\uffff";
  try { const c = JSON.parse(p.get("after") || "null"); if (c && c.p && c.i) { curPub = String(c.p); curId = String(c.i); } } catch {}
  const long = words.filter(w => [...w].length >= 3);   // the trigram index needs 3+ letters
  const short = words.filter(w => [...w].length < 3);
  const like = w => "%" + w.replace(/[\\%_]/g, m => "\\" + m) + "%";
  const wordCond = short.map(() => " AND i.text LIKE ? ESCAPE '\\'").join("");
  const cond = "i.published <= ? AND (i.published, i.id) < (?, ?)" + (from ? " AND i.published >= ?" : "") + wordCond;
  const args = [upper, curPub, curId, ...(from ? [from] : []), ...short.map(like)];
  const match = long.map(w => '"' + w.replace(/"/g, '""') + '"').join(" AND ");
  const rows = long.length
    ? await db.all(`SELECT i.id, i.published, i.json, i.text FROM search JOIN items i ON i.rowid = search.rowid
        WHERE search MATCH ? AND ${cond} ORDER BY i.published DESC, i.id DESC LIMIT ?`,
        match, ...args, PAGE + 1)
    : await db.all(`SELECT i.id, i.published, i.json, i.text FROM items i WHERE ${cond} ORDER BY i.published DESC, i.id DESC LIMIT ?`,
        ...args, PAGE + 1);
  // Final check in plain code (same rule as before), in case the index is looser.
  const page = rows.slice(0, PAGE);
  const items = page.filter(r => words.every(w => r.text.includes(w))).map(r => JSON.parse(r.json));
  const last = rows.length > PAGE ? rows[PAGE - 1] : null;
  const oldest = (await db.all("SELECT MIN(published) AS m FROM items"))[0]?.m || null;
  const out = { until, q: words.join(" "), oldest, items, after: last ? { p: last.published, i: last.id } : null };
  if (p.get("counts") === "1" && !p.get("after")) {
    // India time = UTC + 5:30. One grouped count over the snapshot; the index does the word matching.
    const day = "substr(datetime(i.published, '+330 minutes'), 1, 10)";
    const countRows = long.length
      ? await db.all(`SELECT ${day} AS d, COUNT(*) AS n FROM search JOIN items i ON i.rowid = search.rowid
          WHERE search MATCH ? AND i.published <= ?${wordCond} GROUP BY d ORDER BY d`, match, until, ...short.map(like))
      : await db.all(`SELECT ${day} AS d, COUNT(*) AS n FROM items i WHERE i.published <= ?${wordCond} GROUP BY d ORDER BY d`,
          until, ...short.map(like));
    out.days = countRows.map(r => [r.d, r.n]);
    out.total = countRows.reduce((t, r) => t + r.n, 0);
  }
  return out;
}

// The Worker's helper around a D1 binding.
export function d1(binding) {
  return {
    all: async (sql, ...params) => (await binding.prepare(sql).bind(...params).all()).results,
    batch: stmts => binding.batch(stmts.map(([sql, params]) => binding.prepare(sql).bind(...params))),
    run: sql => binding.prepare(sql).run(),
  };
}
