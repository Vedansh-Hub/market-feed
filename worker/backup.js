// Daily backup (owner, 26 Dec): every night after 2 AM IST the main database (Archive, readers' Notebooks + sync, chat
// members, Insights, PIB, Signals, Radar, the owner's marks), the chat room and the visitor numbers are copied into
// Cloudflare's file storage R2, private bucket "mktflash-backups" (binding BACKUPS). Kept: the last 7 days, the first copy
// of each of the last 8 weeks and of each of the last 12 months (a monthly copy loses the synced Notebooks once it is too old
// to be a weekly one: owner, 26 Dec, so deleted data is gone everywhere within 8 weeks). Restoring: tools/backup/README.md.
//
// One copy = files "b/<id>/0000.jsonl.gz", "0001…" of about 4 MB of text each + "manifest.json" written LAST: without it
// the copy is unfinished and doesn't count. The parts joined together are one valid .gz file (that is the download).
// Lines: {"mkt":1,"id","schema"} first; then per table {"s": store, "t": table, "c": [columns]} followed by one [values] a row.
// Cloudflare's own export can't be used: it refuses databases with a search index and blocks the site while it runs.
//
// The work runs in small steps from the minute timer (≤ 20 s and ≤ 8 files a minute); where it is stands in meta "backup_run".

const PART = 4e6, PAGE = 3e6, PAGE_ROWS = 2000;     // characters per file, bytes per read, rows per read
const PARTS_A_TICK = 8, TICK_MS = 20e3;
const HOUR = 2;                                      // IST: a quiet hour
export const KEEP = { days: 7, weeks: 8, months: 12 };
const SYNC_DAYS = 56;                                // readers' synced data stays in a copy this long (docs/privacy.html says 8 weeks)
const LATE_H = 30;                                   // /health: no complete copy for this long = a problem
const GIVE_UP_MS = 20 * 36e5;                        // a copy that isn't done by then is thrown away and started again
// Left out: login keys and one-time tickets (a copy must never let anyone post to X), pictures waiting in the X queue
// (deleted within days), the search index (made again from the headlines).
const NO_KEYS = ["x_auth", "x_oauth_pending", "backup_run", "backup_ticket", "checkup_key"];
const NO_TABLES = /^(sqlite_|_cf_|d1_|x_qpic$|search_)/;
// If one of these loses half its rows from one copy to the next, something is wrong: say so and delete no old copies.
const WATCHED = ["main.items", "main.sync", "main.reads", "main.pib", "main.alt", "main.ai_teach", "main.chat_codes", "main.radar_story", "main.radar_match"];

const ist = t => new Date(t + 330 * 60e3).toISOString();
export const copyId = t => ist(t).slice(0, 10) + "-" + ist(t).slice(11, 16).replace(":", "");   // 2026-12-26-0201
const q = s => '"' + String(s).replace(/"/g, '""') + '"';
const get = async (db, k) => { const v = (await db.all("SELECT v FROM meta WHERE k = ?", k))[0]?.v; try { return v == null ? null : JSON.parse(v); } catch { return null; } };
const set = (db, k, v) => db.batch([["INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)", [k, JSON.stringify(v)]]]);
const del = (db, k) => db.batch([["DELETE FROM meta WHERE k = ?", [k]]]);

// ---------- Reading one store (the main database, or inside the chat room / visitor numbers) ----------
// {op: "tables"} → {tables, schema}; {op: "page", t, after} → {c, rows, after, end}. `all(sql, ...params)` → rows.
export async function backupRead(all, o) {
  if (o.op === "tables") {
    const l = await all("SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY CASE type WHEN 'table' THEN 0 WHEN 'index' THEN 1 ELSE 2 END, name");
    const keep = l.filter(x => !NO_TABLES.test(x.name));
    return { tables: keep.filter(x => x.type === "table" && !/^\s*CREATE VIRTUAL/i.test(x.sql)).map(x => x.name), schema: keep.map(x => ({ type: x.type, name: x.name, sql: x.sql })) };
  }
  const t = q(o.t), after = +o.after || 0;
  const one = (await all(`SELECT * FROM ${t} LIMIT 1`))[0];
  if (!one) return { c: [], rows: [], after, end: true };
  const c = Object.keys(one);
  // As many rows as fit in PAGE bytes (a Notebook can be large), always at least one.
  const size = c.map(x => `COALESCE(LENGTH(CAST(${q(x)} AS BLOB)), 0)`).join(" + ");
  const cut = (await all(`SELECT MAX(r) AS r FROM (SELECT r, SUM(b) OVER (ORDER BY r) AS s, ROW_NUMBER() OVER (ORDER BY r) AS i FROM ` +
    `(SELECT rowid AS r, ${size} AS b FROM ${t} WHERE rowid > ? ORDER BY rowid LIMIT ${PAGE_ROWS})) WHERE s <= ${PAGE} OR i = 1`, after))[0]?.r;
  if (cut == null) return { c, rows: [], after, end: true };
  const rows = await all(`SELECT * FROM ${t} WHERE rowid > ? AND rowid <= ? ORDER BY rowid`, after, cut);
  const k = o.t === "meta" ? c.indexOf("k") : -1;
  return { c, rows: rows.map(r => c.map(x => r[x])).filter(r => k < 0 || !NO_KEYS.includes(r[k])), after: cut, end: false };
}

const pack = async text => new Uint8Array(await new Response(new Response(text).body.pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
const unpack = obj => new Response(obj.body.pipeThrough(new DecompressionStream("gzip"))).text();

// ---------- Which copies stay ----------
const week = day => { const d = new Date(day + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); };
export function keepCopies(ids) {
  const l = [...ids].sort(), keep = new Set();
  const group = (f, n, last) => { const m = new Map(); for (const id of l) if (last || !m.has(f(id))) m.set(f(id), id); [...m.values()].slice(-n).forEach(x => keep.add(x)); };
  group(id => id.slice(0, 10), KEEP.days, true);          // the newest copy of each of the last 7 days
  group(id => week(id.slice(0, 10)), KEEP.weeks);         // the first of each week
  group(id => id.slice(0, 7), KEEP.months);               // the first of each month
  return keep;
}
// Take the readers' synced data (table "sync") out of a finished copy. Every file starts with its own table line, so each is
// done by itself; the shape of the table stays, so the copy still restores. The manifest is written last: cut off halfway = done again.
export async function stripSync(bucket, m) {
  let bytes = 0, size = 0;
  for (let i = 0; i < m.parts; i++) {
    const key = `b/${m.id}/${String(i).padStart(4, "0")}.jsonl.gz`, o = await bucket.get(key);
    if (!o) throw new Error("a file is missing");
    let text = await unpack(o), n = o.size;
    if (text.includes('{"s":"main","t":"sync","c":')) {
      let inside = false;
      text = text.split("\n").filter(l => { if (l[0] === "{") inside = l.startsWith('{"s":"main","t":"sync","c":'); return !inside; }).join("\n");
      n = await save(bucket, key, text);
    }
    bytes += n; size += text.length;
  }
  await bucket.put(`b/${m.id}/manifest.json`, JSON.stringify({ ...m, bytes, text: size, rows: { ...m.rows, "main.sync": 0 }, noSync: true }));
}
async function folders(bucket) {
  const out = []; let cursor;
  do { const r = await bucket.list({ prefix: "b/", delimiter: "/", cursor }); out.push(...r.delimitedPrefixes.map(p => p.slice(2, -1))); cursor = r.truncated ? r.cursor : null; } while (cursor);
  return out;
}
async function drop(bucket, id) {
  if (!/^\d{4}-\d\d-\d\d-\d{4}$/.test(id)) return;
  // The manifest goes first, so a half-deleted copy never looks complete.
  await bucket.delete(`b/${id}/manifest.json`);
  for (;;) { const r = await bucket.list({ prefix: `b/${id}/` }); if (!r.objects.length) return; await bucket.delete(r.objects.map(o => o.key)); }
}
const manifest = async (bucket, id) => { const o = await bucket.get(`b/${id}/manifest.json`); return o ? JSON.parse(await o.text()) : null; };
export async function copies(bucket) {
  const l = await Promise.all((await folders(bucket)).map(id => manifest(bucket, id)));
  return l.filter(Boolean).sort((a, b) => a.id < b.id ? 1 : -1);
}

// ---------- The timer ----------
// stores = [{ name, read(o) → answer of backupRead }]. Returns what it did (for the log), or null.
export async function backupTick(db, bucket, stores, now = Date.now(), clock = Date.now) {
  let run = await get(db, "backup_run");
  if (run && now - run.at > GIVE_UP_MS) { await drop(bucket, run.id); await del(db, "backup_run"); run = null; }
  try {
    if (!run) {
      const last = await get(db, "backup_last"), asked = await get(db, "backup_ask");
      const today = ist(now).slice(0, 10);
      if (!asked && last && (last.id.slice(0, 10) >= today || +ist(now).slice(11, 13) < HOUR)) return null;
      if (!last && !await get(db, "backup_since")) await set(db, "backup_since", now);
      run = { id: copyId(now), at: now, part: 0, s: 0, ti: 0, after: 0, rows: {}, bytes: 0, text: 0 };
      // Everything's shape first: which tables there are and how to make them again.
      const all = {}; run.tables = [];
      for (const st of stores) { const r = await st.read({ op: "tables" }); all[st.name] = r.schema; run.tables.push(r.tables); }
      await put(bucket, run, JSON.stringify({ mkt: 1, id: run.id, schema: all }) + "\n");
      await set(db, "backup_run", run); await del(db, "backup_ask");
    }
    const t0 = clock();
    for (let n = 0; n < PARTS_A_TICK && run.s < stores.length && clock() - t0 < TICK_MS; n++) {
      let text = "", head = "";
      while (text.length < PART && run.s < stores.length) {
        const st = stores[run.s], t = run.tables[run.s][run.ti];
        if (t == null) { run.s++; run.ti = 0; run.after = 0; continue; }
        const r = await st.read({ op: "page", t, after: run.after });
        const name = `${st.name}.${t}`; run.rows[name] ??= 0;
        if (r.end) { run.ti++; run.after = 0; continue; }
        const h = JSON.stringify({ s: st.name, t, c: r.c });
        if (h !== head) { text += h + "\n"; head = h; }
        for (const x of r.rows) text += JSON.stringify(x) + "\n";
        run.rows[name] += r.rows.length; run.after = r.after;
      }
      if (text) await put(bucket, run, text);
      await set(db, "backup_run", run);
    }
    if (run.s < stores.length) return { id: run.id, part: run.part };
    // Done: the manifest makes it count.
    const prev = await get(db, "backup_last");
    const lost = WATCHED.filter(k => prev?.rows?.[k] >= 20 && (run.rows[k] || 0) < prev.rows[k] / 2);
    const m = { id: run.id, at: run.at, done: clock(), parts: run.part, bytes: run.bytes, text: run.text, rows: run.rows, ...(lost.length ? { lost } : {}) };
    await bucket.put(`b/${run.id}/manifest.json`, JSON.stringify(m));
    await set(db, "backup_last", m); await del(db, "backup_run"); await del(db, "backup_err");
    let gone = 0;
    if (!lost.length) {
      const ids = await folders(bucket), whole = (await copies(bucket)).map(c => c.id), keep = keepCopies(whole);
      for (const id of ids) if (!keep.has(id)) { await drop(bucket, id); gone++; }
      const old = (await copies(bucket)).findLast(c => !c.noSync && c.at < now - SYNC_DAYS * 864e5); // one a night is plenty: they come once a month
      if (old) await stripSync(bucket, old).catch(e => set(db, "backup_err", { at: now, text: `synced data still in ${old.id}: ${String(e?.message || e).slice(0, 150)}` })); // tried again tomorrow
    }
    return { id: run.id, done: true, bytes: run.bytes, gone, lost };
  } catch (e) { // tried again next minute from the last file that was saved
    await set(db, "backup_err", { at: now, text: String(e?.message || e).slice(0, 200) }).catch(() => {});
    throw e;
  }
}
// Save one file, then read it back: a file that can't be opened again is no backup.
async function put(bucket, run, text) {
  run.bytes += await save(bucket, `b/${run.id}/${String(run.part).padStart(4, "0")}.jsonl.gz`, text);
  run.part++; run.text += text.length;
}
async function save(bucket, key, text) { // → its size
  const z = await pack(text);
  await bucket.put(key, z);
  const back = await bucket.get(key);
  if (!back || await unpack(back) !== text) throw new Error(`file ${key.slice(-13, -9)} did not read back the same`);
  return z.length;
}

// ---------- /health, Console ----------
export async function backupProblem(db, now = Date.now()) {
  const last = await get(db, "backup_last"), since = last ? last.at : await get(db, "backup_since");
  if (!since) return null; // the timer hasn't started yet
  const h = (now - since) / 36e5, err = await get(db, "backup_err");
  if (h > LATE_H) return `no complete backup for ${Math.round(h)} hours${err ? ` (${err.text})` : ""}`;
  return last?.lost ? `the newest backup has far fewer rows than the one before: ${last.lost.join(", ")}` : null;
}
export async function backupStatus(db, bucket) {
  const [run, last, err, dl, list] = await Promise.all([get(db, "backup_run"), get(db, "backup_last"), get(db, "backup_err"), get(db, "backup_dl"), copies(bucket)]);
  return { running: run ? { id: run.id, part: run.part } : null, asked: !!await get(db, "backup_ask"), last: last && { id: last.id, at: last.done, lost: last.lost }, err, dl, copies: list, problem: await backupProblem(db), keep: KEEP };
}
export const backupAsk = db => set(db, "backup_ask", 1);
// The download is an ordinary link (large files go straight to disk), so it carries a ticket good for 10 minutes instead of the key.
export async function backupLink(db, bucket, id, now = Date.now()) {
  if (!/^\d{4}-\d\d-\d\d-\d{4}$/.test(id || "") || !await manifest(bucket, id)) return null;
  const t = [...crypto.getRandomValues(new Uint8Array(24))].map(x => x.toString(16).padStart(2, "0")).join("");
  await set(db, "backup_ticket", { t, id, until: now + 6e5 });
  return t;
}
export async function backupFile(db, bucket, t, wait, now = Date.now()) {
  const k = await get(db, "backup_ticket");
  if (!k || !/^[0-9a-f]{48}$/.test(t || "") || k.t !== t || now > k.until) return null;
  const m = await manifest(bucket, k.id);
  if (!m) return null;
  const { readable, writable } = globalThis.FixedLengthStream ? new FixedLengthStream(m.bytes) : new TransformStream();
  wait((async () => {
    try {
      for (let i = 0; i < m.parts; i++) {
        const o = await bucket.get(`b/${k.id}/${String(i).padStart(4, "0")}.jsonl.gz`);
        if (!o) throw new Error("a file is missing");
        await o.body.pipeTo(writable, { preventClose: true });
      }
      await writable.close();
      await set(db, "backup_dl", { at: Date.now(), id: k.id });
    } catch (e) { try { await writable.abort(e); } catch {} }
  })());
  return new Response(readable, { headers: { "Content-Type": "application/gzip", "Content-Length": String(m.bytes), "Content-Disposition": `attachment; filename="mktflash-backup-${k.id}.jsonl.gz"`, "Cache-Control": "no-store" } });
}
