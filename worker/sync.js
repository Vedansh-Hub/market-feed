// Personal sync (18 Dec, owner): your Notebook, settings and "where you left" on every device,
// with no login. A device makes a random sync code (80 bits, e.g. K7QF-2M9X-PR4T-8HZW); the
// page sends only a SHA-256 fingerprint of it (`k`), never the code itself, so this database
// can't tell anyone's code. Lives in the archive's D1 database (table `sync`), answered by
// the Worker's front door: the headline hub is never involved.
//
// A synced record is a set of named fields, each { v: value, t: when it was changed on a
// device, s: server stamp }. The newest t wins per field (a deleted bookmark is v = null,
// so a newer delete beats an older add). The page asks "what changed since stamp N?"
// (GET /sync?k=…&since=N) and sends its own changes (POST /sync, body {k, since, f, create}).
//
// Only functions are exported (a plain exported value would break the Worker).

const SCHEMA = "CREATE TABLE IF NOT EXISTS sync (k TEXT PRIMARY KEY, doc TEXT NOT NULL, rev INTEGER NOT NULL, created INTEGER NOT NULL, touched INTEGER NOT NULL)";
const MAX_BODY = 300_000;          // one upload (characters)
const MAX_DOC = 1_500_000;         // a whole synced record (~2,000 bookmarks)
const KEEP_DELETED_DAYS = 90;      // forgotten bookmarks are remembered this long, so old copies can't bring them back
export const NEW_PER_DAY = 2000;          // new sync codes a day from everybody together (var SYNC_NEW_DAY); a safety stop, not a target
export const FULL_AT = 3e9;               // all records together (characters): no new codes beyond this (the database holds 10 GB at most)
const UNUSED_DAYS = 365;           // a code no device has used for a year is deleted (owner, 25 Dec)
const EMPTY_DAYS = 30;             // a code with nothing saved in it that was only used on its first day goes sooner (owner, 25 Dec)
const GONE_DAYS = 400;             // a deleted code stays deleted this long (longer than any backup is kept)
const TOUCH_EVERY = 7 * 864e5;     // a device that only reads still counts as use: noted at most once a week
const PAPER_DAYS = 14;             // reading place kept for this many papers (the same number in docs/sync.js)
const FIELD = /^(set:[a-zA-Z]{1,30}|nb:.{1,600}|read|paper:\d{4}-\d{2}-\d{2}|paperDone)$/;

let schemaReady = false;
async function ensure(db) {
  if (!schemaReady) { await db.batch([[SCHEMA, []], ["CREATE INDEX IF NOT EXISTS sync_created ON sync (created)", []], ["CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)", []], ["CREATE TABLE IF NOT EXISTS sync_gone (k TEXT PRIMARY KEY, at INTEGER NOT NULL)", []]]); schemaReady = true; }
}

// Today's paper (23 Dec, owner): one field per day, { at: card you're on, p: its number, t: when you moved there,
// r: { story id: when it was read, negative = undone } } (times in seconds). Two devices can both go through the same
// paper, so nothing overwrites: every story keeps its newest mark and the place is where you moved last. Always gives
// the same text for the same content. The same function is in docs/sync.js: change both.
export function mergePaper(a, b) {
  const place = v => ({ at: String(v?.at || "").slice(0, 120), p: +(v?.p ?? v?.pos) || 0, t: +v?.t || (v?.p || v?.pos ? 1 : 0) });
  const x = place(a), y = place(b);
  const later = (y.t - x.t || y.p - x.p || (y.at > x.at ? 1 : -1)) > 0 ? y : x;
  const r = new Map();
  for (const v of [a, b]) {
    const marks = v?.r && typeof v.r === "object" ? Object.entries(v.r) : (Array.isArray(v?.read) ? v.read : []).map(id => [id, 1]);
    for (const [id, t] of marks) {
      if (!Number.isFinite(t) || !t || id.length > 120) continue;
      const old = r.get(id) || 0;
      if (Math.abs(t) > Math.abs(old) || (Math.abs(t) === Math.abs(old) && t > old)) r.set(id, t);
    }
  }
  return { ...later, r: Object.fromEntries([...r].sort((m, n) => (m[0] < n[0] ? -1 : 1)).slice(0, 600)) };
}
// Finished papers (for "days in a row"): both devices' days together, newest 90.
export const mergeDone = (a, b) => [...new Set([a, b].flatMap(v => Array.isArray(v) ? v : []).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort().slice(-90);

// Merge a device's changes into the record. Returns true if anything changed.
export function mergeFields(doc, patch, now) {
  let changed = false;
  doc.f ||= {};
  let s = Math.max(now, (doc.m || 0) + 1);
  for (const [name, p] of Object.entries(patch || {})) {
    if (!FIELD.test(name) || !p || typeof p.t !== "number" || !isFinite(p.t)) continue;
    const old = doc.f[name];
    if (name.startsWith("paper")) { // combined, never overwritten
      const v = name === "paperDone" ? mergeDone(old?.v, p.v) : mergePaper(old?.v, p.v);
      if (old && JSON.stringify(old.v) === JSON.stringify(v)) continue;
      doc.f[name] = { v, t: Math.max(old?.t || 0, p.t), s: s++ };
      changed = true;
      continue;
    }
    if (old && !(p.t > old.t)) continue;                       // an older (or same) change loses
    doc.f[name] = { v: p.v === undefined ? null : p.v, t: p.t, s: s++ };
    changed = true;
  }
  if (changed) doc.m = s - 1;
  for (const name of Object.keys(doc.f).filter(n => n.startsWith("paper:")).sort().slice(0, -PAPER_DAYS)) { delete doc.f[name]; changed = true; }
  const cut = now - KEEP_DELETED_DAYS * 864e5;
  for (const [name, f] of Object.entries(doc.f)) if (f.v === null && f.s < cut) { delete doc.f[name]; changed = true; }
  return changed;
}
// The fields stamped after `since` (what another device hasn't seen yet).
export function changesSince(doc, since) {
  const out = {};
  for (const [name, f] of Object.entries(doc.f || {})) if (f.s > since) out[name] = f;
  return out;
}

const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });

// Once a day (the Worker's timer): forget codes nobody used for a year, and note how much is stored.
export async function syncTidy(db, now = Date.now()) {
  await ensure(db);
  await db.batch([["DELETE FROM sync WHERE touched < ?", [now - UNUSED_DAYS * 864e5]],
    // Nothing saved = no bookmark or note ever, and no chat membership. (A device that comes back later makes its code again: docs/sync.js.)
    [`DELETE FROM sync WHERE created < ? AND touched - created < 864e5 AND instr(doc, '"nb:') = 0 AND instr(doc, '"set:chatCode"') = 0`, [now - EMPTY_DAYS * 864e5]]]);
  await db.batch([["DELETE FROM sync_gone WHERE at < ?", [now - GONE_DAYS * 864e5]]]);
  const size = (await db.all("SELECT COUNT(*) AS n, COALESCE(SUM(LENGTH(doc)), 0) AS size FROM sync"))[0];
  await db.batch([["INSERT OR REPLACE INTO meta (k, v) VALUES ('sync_size', ?)", [String(size.size)]]]);
  return size;
}
// "Delete my synced data" (owner, 26 Dec): the record goes at once and its code's fingerprint is remembered, so no device
// makes it again and a restored backup can't bring it back. That list is also kept beside the backups (`bucket`, "gone/<k>"): a
// restored database is older than the deletion. goneAgain() runs once a day and right after a restore (tools/backup/README.md).
async function forget(db, k, bucket, now = Date.now()) {
  if (bucket) await bucket.put("gone/" + k, String(now)); // first: if this fails nothing is deleted and the reader is told to try again
  await db.batch([["INSERT OR REPLACE INTO sync_gone (k, at) VALUES (?, ?)", [k, now]], ["DELETE FROM sync WHERE k = ?", [k]]]);
}
export async function goneAgain(db, bucket, now = Date.now()) {
  await ensure(db);
  let cursor, n = 0;
  do {
    const r = await bucket.list({ prefix: "gone/", cursor });
    for (let i = 0; i < r.objects.length; i += 50) {
      const part = r.objects.slice(i, i + 50), old = part.filter(o => +o.uploaded < now - GONE_DAYS * 864e5).map(o => o.key);
      if (old.length) await bucket.delete(old);
      await db.batch(part.filter(o => !old.includes(o.key)).flatMap(o => { const k = o.key.slice(5); return [["INSERT OR IGNORE INTO sync_gone (k, at) VALUES (?, ?)", [k, +o.uploaded]], ["DELETE FROM sync WHERE k = ?", [k]]]; }));
      n += part.length;
    }
    cursor = r.truncated ? r.cursor : null;
  } while (cursor);
  return n;
}
// For /health: a warning well before new codes are refused.
export async function syncProblem(db) {
  const v = +(await db.all("SELECT v FROM meta WHERE k = 'sync_size'"))[0]?.v || 0;
  return v > FULL_AT / 2 ? `sync records use ${(v / 1e9).toFixed(1)} GB (no new codes beyond ${FULL_AT / 1e9} GB)` : null;
}
// Why a new code can't be made now: "today" (daily total reached), "full" (no space), or null = it can.
async function roomForNew(db, now, max) {
  const day = Math.floor((now + 330 * 60e3) / 864e5) * 864e5 - 330 * 60e3; // midnight IST
  const [n, size] = await Promise.all([db.all("SELECT COUNT(*) AS n FROM sync WHERE created >= ?", day), db.all("SELECT v FROM meta WHERE k = 'sync_size'")]);
  return (+size[0]?.v || 0) >= FULL_AT ? "full" : n[0].n >= max ? "today" : null;
}

// "Are you human" (25 Dec, owner: look B, always shown): Cloudflare Turnstile, only when a NEW code is made. The page's
// box gives a ticket (`h`, good for one use), Cloudflare says here whether it is real. Cloudflare not answering, or our
// own key being wrong = let through: the daily limits still hold, and readers never pay for our mistake.
export async function humanOk(secret, ticket, ask = fetch, trouble = null) { // trouble(text) = our own key was refused (Console → Limits)
  if (typeof ticket !== "string" || !ticket || ticket.length > 2048) return false;
  try {
    const r = await ask("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", signal: AbortSignal.timeout(5000),
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ secret, response: ticket }) });
    const a = await r.json();
    if (a.success === true) return true;
    const ours = (a["error-codes"] || []).filter(x => /-input-secret$|^internal-error$/.test(x));
    if (ours.length) { if (ours.some(x => /secret/.test(x))) trouble?.(ours.join()); console.log("human check not usable:", ours.join()); return true; }
    return false;
  } catch (e) { console.log("human check failed:", e.message); return true; }
}

// GET /sync?k=&since=  ·  POST /sync  {k, since, f, create, h}
// `mayCreate` = the Worker's check that this address hasn't made too many new codes today. Only NEW codes are
// limited: a code that exists always works. `human` = { site, ok(ticket) }: the check above, null = off.
export async function syncAnswer(db, request, url, { mayCreate = null, human = null, newPerDay = NEW_PER_DAY, bucket = null } = {}) {
  await ensure(db);
  let del = false, k, since, patch = null, create = false, device = "", ticket = "";
  if (request.method === "POST") {
    const text = await request.text();
    if (text.length > MAX_BODY) return reply({ error: "too big" }, 413);
    let b; try { b = JSON.parse(text); } catch { return reply({ error: "bad request" }, 400); }
    k = b.k; since = +b.since || 0; patch = b.f && typeof b.f === "object" ? b.f : {}; create = b.create === true; device = String(b.d || "").slice(0, 40); ticket = b.h; del = b.delete === true;
  } else if (request.method === "GET") {
    k = url.searchParams.get("k"); since = +url.searchParams.get("since") || 0;
  } else return reply({ error: "method" }, 405);
  if (!/^[0-9a-f]{64}$/.test(k || "")) return reply({ error: "bad code" }, 400);
  const gone = async () => (await db.all("SELECT 1 FROM sync_gone WHERE k = ?", k)).length > 0;
  if (del) {
    if (!(await db.all("SELECT 1 FROM sync WHERE k = ?", k)).length) return await gone() ? reply({ ok: true }) : reply({ error: "not found" }, 404);
    await forget(db, k, bucket);
    const res = reply({ ok: true });
    res.headers.set("X-Sync-Changed", "1"); res.headers.set("X-Sync-Key", k); res.headers.set("X-Sync-From", device); // the other devices hear it at once
    return res;
  }

  for (let attempt = 0; attempt < 4; attempt++) {
    let wrote = false;
    const row = (await db.all("SELECT doc, rev, created, touched FROM sync WHERE k = ?", k))[0];
    if (!row && await gone()) return reply({ error: "deleted", why: "deleted" }, 410);
    if (!row && !create) return reply({ error: "not found" }, 404);
    const doc = row ? JSON.parse(row.doc) : { f: {}, m: 0 };
    const now = Date.now();
    if (!row && !attempt) {
      let no = await roomForNew(db, now, newPerDay);
      if (!no && human && !(await human.ok(ticket))) return reply({ error: "One quick check first.", why: "human", site: human.site }, 403); // the page shows the box
      if (!no && mayCreate && !(await mayCreate())) no = "today";
      if (no === "full") return reply({ error: "No room for new sync codes right now." }, 503);
      if (no) return reply({ error: "Too many new sync codes today. Please try again tomorrow.", why: "today" }, 429); // the page says so (docs/sync.js)
    }
    if (patch && Object.keys(patch).length || !row) {
      const changed = mergeFields(doc, patch || {}, now);
      if (changed || !row) {
        const text = JSON.stringify(doc);
        if (text.length > MAX_DOC) return reply({ error: "too big" }, 413);
        if (!row) {
          const r = await db.batch([["INSERT OR IGNORE INTO sync (k, doc, rev, created, touched) VALUES (?, ?, 1, ?, ?)", [k, text, now, now]]]);
          if (!(r?.[0]?.meta?.changes ?? r?.changes ?? 1)) continue; // another device created it at the same moment: merge again
          wrote = true;
        } else {
          // Only if nobody else wrote in between (compare-and-swap on rev); otherwise read again and merge.
          const r = await db.batch([["UPDATE sync SET doc = ?, rev = rev + 1, touched = ? WHERE k = ? AND rev = ?", [text, now, k, row.rev]]]);
          if (!(r?.[0]?.meta?.changes ?? r?.changes ?? 1)) continue;
          wrote = true;
        }
      }
    }
    // (the first use after a code's first day is noted at once: it tells real codes from throwaway ones)
    if (row && !wrote && (now - row.touched > TOUCH_EVERY || (row.touched - row.created < 864e5 && now - row.created >= 864e5))) await db.batch([["UPDATE sync SET touched = ? WHERE k = ?", [now, k]]]);
    const res = reply({ m: doc.m || 0, f: changesSince(doc, since) });
    if (wrote) { res.headers.set("X-Sync-Changed", String(doc.m || 0)); res.headers.set("X-Sync-Key", k); res.headers.set("X-Sync-From", device); }
    return res;
  }
  return reply({ error: "busy, try again" }, 503);
}

// ---------- Instant sync (18 Dec, owner: "I want it instantaneous, without slowing or costing more") ----------
// One small "room" (a Durable Object) per sync code. Only open pages with sync turned on connect to it
// (GET /sync/ws?k=…&d=<device>). When a device saves a change (POST /sync), the Worker tells the room,
// and the room tells that code's OTHER open devices "changed"; they fetch the change at once. Between
// changes the room sleeps (hibernating WebSockets): Cloudflare charges nothing for sleeping time, and
// the pages' keep-alive "ping" is answered without waking it. The headline hub is never involved.
const MAX_ROOM_SOCKETS = 20;  // devices/tabs of one person; more is a misuse
export class SyncRoom {
  constructor(state) {
    this.state = state;
    try { state.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong")); } catch {}
  }
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/notify") {
      const from = url.searchParams.get("from") || "";
      const msg = JSON.stringify({ type: "changed", m: +url.searchParams.get("m") || 0 });
      let n = 0;
      for (const ws of this.state.getWebSockets()) {
        if (from && this.state.getTags(ws).includes(from)) continue; // not back to the device that made the change
        try { ws.send(msg); n++; } catch {}
      }
      return new Response(String(n));
    }
    if (request.headers.get("Upgrade") !== "websocket") return new Response("expected a live connection", { status: 426 });
    if (this.state.getWebSockets().length >= MAX_ROOM_SOCKETS) return new Response("too many devices on this code", { status: 429 });
    const d = (url.searchParams.get("d") || "").replace(/[^\w-]/g, "").slice(0, 40) || "x";
    const pair = new WebSocketPair();
    this.state.acceptWebSocket(pair[1], [d]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  // Devices send only the auto-answered "ping" and "ask" (owner's idea, 18 Dec: "where are you reading?"):
  // a device that opens asks; the room passes it to the code's OTHER open devices, which answer by saving
  // their current reading place (a normal POST /sync → "changed" → the asker pulls it). Nothing is relayed
  // unless someone asks. At most one ask per socket every 3 s; anything else closes the socket.
  webSocketMessage(ws, msg) {
    if (msg !== "ask") { try { ws.close(1008, "send nothing"); } catch {} return; }
    const now = Date.now(), a = ws.deserializeAttachment() || {};
    if (now - (a.ask || 0) < 3000) return;
    ws.serializeAttachment({ ...a, ask: now });
    const from = this.state.getTags(ws)[0];
    for (const o of this.state.getWebSockets()) {
      if (o === ws || this.state.getTags(o).includes(from)) continue;
      try { o.send('{"type":"ask"}'); } catch {}
    }
  }
  webSocketClose(ws, code) { try { ws.close(code, "bye"); } catch {} }
  webSocketError(ws) { try { ws.close(1011, "error"); } catch {} }
}
