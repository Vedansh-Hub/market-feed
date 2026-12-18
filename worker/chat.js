// Invite-only chat, step 1 (18 Dec, owner): join requests and the owner's admin page.
// Plan: https://claude.ai/artifact/A9bv6n88BtQ3oHmfgDzqh1
//
// How joining works:
//   1. The chat page (docs/chat.html) makes a secret chat code on the device (like a sync code)
//      and sends only its SHA-256 fingerprint `k`, with the X handle and display name the
//      reader typed (POST /chat/request). We answer with a short public REQUEST NUMBER.
//   2. The reader DMs that request number from their X account to MKT Flash's X account.
//      (Never the code: whoever has the code can chat as them.)
//   3. The owner opens docs/admin.html, unlocks it with the master key (Cloudflare secret
//      ADMIN_KEY, never in the code), and approves or rejects (POST /chat/admin/act).
//   4. The chat page asks "what's my status?" (GET /chat/me?k=) and opens when approved.
//
// Everything lives in the archive's D1 database (tables chat_codes, chat_bans, chat_log),
// answered by the Worker's front door: the headline hub is never involved.
// Only functions are exported (a plain exported value would break the Worker).

const SCHEMA = [
  // One row per chat code (its fingerprint k). status: pending | approved | rejected | revoked | banned
  "CREATE TABLE IF NOT EXISTS chat_codes (k TEXT PRIMARY KEY, rid TEXT NOT NULL UNIQUE, handle TEXT NOT NULL, hlc TEXT NOT NULL, name TEXT NOT NULL, status TEXT NOT NULL, reason TEXT, created INTEGER NOT NULL, decided INTEGER)",
  "CREATE INDEX IF NOT EXISTS chat_codes_hlc ON chat_codes (hlc)",
  "CREATE INDEX IF NOT EXISTS chat_codes_status ON chat_codes (status, created)",
  "CREATE TABLE IF NOT EXISTS chat_bans (hlc TEXT PRIMARY KEY, handle TEXT NOT NULL, reason TEXT, at INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS chat_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, action TEXT NOT NULL, rid TEXT, handle TEXT, note TEXT)",
];
const EXPIRE_DAYS = 7;              // a request nobody acted on is "expired" after this (owner's plan)
const MAX_PENDING_PER_HANDLE = 3;   // stops one person filling the owner's list
const RID_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ"; // easy to read aloud: no 0/O, 1/I/L, U
const HANDLE = /^[A-Za-z0-9_]{1,15}$/;  // X's own rule for handles

let schemaReady = false;
async function ensure(db) {
  if (!schemaReady) { await db.batch(SCHEMA.map(s => [s, []])); schemaReady = true; }
}
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
const changes = r => r?.[0]?.meta?.changes ?? r?.changes ?? 1;

// A display name: the reader's choice (owner, 18 Dec), 1-40 characters, no line breaks or
// invisible control characters, spaces tidied. Their @handle is always shown beside it.
export function cleanName(s) {
  const t = String(s ?? "").normalize("NFC").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "").replace(/\s+/g, " ").trim();
  return t.length >= 1 && t.length <= 40 ? t : null;
}
export function cleanHandle(s) {
  const t = String(s ?? "").trim().replace(/^@/, "").replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//i, "").replace(/[/?#].*$/, "");
  return HANDLE.test(t) ? t : null;
}
function newRid() {
  const b = crypto.getRandomValues(new Uint8Array(6));
  return [...b].map(x => RID_ALPHABET[x % RID_ALPHABET.length]).join("");
}
// What the reader sees about their own code. A pending request older than 7 days reads "expired".
function publicStatus(row, now) {
  if (!row) return { status: "none" };
  const status = row.status === "pending" && row.created < now - EXPIRE_DAYS * 864e5 ? "expired" : row.status;
  return { status, rid: row.rid, handle: row.handle, name: row.name, reason: status === "rejected" || status === "banned" || status === "revoked" ? row.reason || "" : "", created: row.created, decided: row.decided || null };
}
const log = (action, rid, handle, note, now) => ["INSERT INTO chat_log (at, action, rid, handle, note) VALUES (?, ?, ?, ?, ?)", [now, action, rid || null, handle || null, note || null]];

// ---------- the reader's side ----------
// POST /chat/request {k, handle, name}  ·  GET /chat/me?k=
export async function chatAnswer(db, request, url) {
  await ensure(db);
  const now = Date.now();
  if (url.pathname === "/chat/me" && request.method === "GET") {
    const k = url.searchParams.get("k") || "";
    if (!/^[0-9a-f]{64}$/.test(k)) return reply({ error: "bad code" }, 400);
    const row = (await db.all("SELECT * FROM chat_codes WHERE k = ?", k))[0];
    return reply(publicStatus(row, now));
  }
  if (url.pathname === "/chat/request" && request.method === "POST") {
    const text = await request.text();
    if (text.length > 2000) return reply({ error: "too big" }, 413);
    let b; try { b = JSON.parse(text); } catch { return reply({ error: "bad request" }, 400); }
    const k = String(b.k || ""), handle = cleanHandle(b.handle), name = cleanName(b.name);
    if (!/^[0-9a-f]{64}$/.test(k)) return reply({ error: "bad code" }, 400);
    if (!handle) return reply({ error: "bad handle" }, 400);
    if (!name) return reply({ error: "bad name" }, 400);
    const hlc = handle.toLowerCase();
    const old = (await db.all("SELECT * FROM chat_codes WHERE k = ?", k))[0];
    if (old) return reply(publicStatus(old, now)); // asked twice (e.g. a double tap): same answer
    const ban = (await db.all("SELECT reason FROM chat_bans WHERE hlc = ?", hlc))[0];
    if (ban) return reply({ status: "banned", handle, reason: ban.reason || "" }, 403);
    const waiting = (await db.all("SELECT COUNT(*) AS n FROM chat_codes WHERE hlc = ? AND status = 'pending' AND created >= ?", hlc, now - EXPIRE_DAYS * 864e5))[0]?.n || 0;
    if (waiting >= MAX_PENDING_PER_HANDLE) return reply({ error: "too many requests for this handle" }, 429);
    for (let i = 0; i < 5; i++) {
      const rid = newRid();
      let r;
      try { r = await db.batch([["INSERT OR IGNORE INTO chat_codes (k, rid, handle, hlc, name, status, created) VALUES (?, ?, ?, ?, ?, 'pending', ?)", [k, rid, handle, hlc, name, now]]]); }
      catch { continue; } // the request number was taken (UNIQUE): pick another
      if (!changes(r)) { const again = (await db.all("SELECT * FROM chat_codes WHERE k = ?", k))[0]; if (again) return reply(publicStatus(again, now)); continue; }
      return reply(publicStatus({ k, rid, handle, name, status: "pending", created: now }, now));
    }
    return reply({ error: "busy, try again" }, 503);
  }
  return reply({ error: "not found" }, 404);
}

// ---------- the owner's side ----------
// Every admin request carries "Authorization: Bearer <master key>". Compared as SHA-256 digests
// so the comparison takes the same time whatever the guess.
async function digest(s) { return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(s)))); }
export async function adminOk(request, env) {
  const want = env.ADMIN_KEY;
  if (!want || String(want).length < 20) return "not set up";
  const got = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!got) return "no key";
  const [a, b] = await Promise.all([digest(got), digest(want)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0 ? "ok" : "wrong key";
}

// GET  /chat/admin/list?view=requests|members|closed|banned|log
// POST /chat/admin/act {action, rid?, handle?, reason?, name?}
//   approve · reject · revoke · rename (rid) · ban · unban (handle)
export async function adminAnswer(db, request, url, env) {
  const auth = await adminOk(request, env);
  if (auth === "not set up") return reply({ error: "The master key is not set up yet (Cloudflare secret ADMIN_KEY)." }, 503);
  if (auth !== "ok") return reply({ error: auth }, 401);
  await ensure(db);
  const now = Date.now(), cut = now - EXPIRE_DAYS * 864e5;
  if (url.pathname === "/chat/admin/list" && request.method === "GET") {
    const view = url.searchParams.get("view") || "requests";
    const counts = (await db.all("SELECT (SELECT COUNT(*) FROM chat_codes WHERE status = 'pending' AND created >= ?) AS requests, (SELECT COUNT(*) FROM chat_codes WHERE status = 'approved') AS members, (SELECT COUNT(*) FROM chat_bans) AS banned", cut))[0];
    let rows;
    if (view === "requests") rows = await db.all("SELECT rid, handle, name, created FROM chat_codes WHERE status = 'pending' AND created >= ? ORDER BY created DESC LIMIT 500", cut);
    else if (view === "members") rows = await db.all("SELECT rid, handle, name, created, decided FROM chat_codes WHERE status = 'approved' ORDER BY decided DESC LIMIT 2000");
    else if (view === "closed") rows = await db.all("SELECT rid, handle, name, status, reason, created, decided FROM chat_codes WHERE status IN ('rejected','revoked','banned') OR (status = 'pending' AND created < ?) ORDER BY COALESCE(decided, created) DESC LIMIT 300", cut);
    else if (view === "banned") rows = await db.all("SELECT handle, reason, at FROM chat_bans ORDER BY at DESC LIMIT 1000");
    else if (view === "log") rows = await db.all("SELECT at, action, rid, handle, note FROM chat_log ORDER BY id DESC LIMIT 300");
    else return reply({ error: "unknown view" }, 400);
    for (const r of rows) if (r.status === "pending") r.status = "expired";
    return reply({ view, counts, rows });
  }
  if (url.pathname === "/chat/admin/act" && request.method === "POST") {
    const text = await request.text();
    if (text.length > 2000) return reply({ error: "too big" }, 413);
    let b; try { b = JSON.parse(text); } catch { return reply({ error: "bad request" }, 400); }
    const action = String(b.action || ""), reason = String(b.reason || "").replace(/\s+/g, " ").trim().slice(0, 200);
    const byRid = async () => (await db.all("SELECT * FROM chat_codes WHERE rid = ?", String(b.rid || "").toUpperCase().replace(/[^0-9A-Z]/g, "")))[0];
    if (action === "approve") {
      const row = await byRid();
      if (!row) return reply({ error: "no such request" }, 404);
      if (row.status !== "pending" || row.created < cut) return reply({ error: `this request is ${publicStatus(row, now).status}` }, 409);
      if ((await db.all("SELECT 1 FROM chat_bans WHERE hlc = ?", row.hlc)).length) return reply({ error: "this handle is banned" }, 409);
      // One code per handle: approving a new request switches off that handle's older codes
      // (a new phone, a lost code) and its other waiting requests.
      await db.batch([
        ["UPDATE chat_codes SET status = 'approved', decided = ?, reason = NULL WHERE k = ? AND status = 'pending'", [now, row.k]],
        ["UPDATE chat_codes SET status = 'revoked', decided = ?, reason = 'replaced by a newer request' WHERE hlc = ? AND k != ? AND status IN ('approved','pending')", [now, row.hlc, row.k]],
        log("approve", row.rid, row.handle, row.name, now),
      ]);
      return reply({ ok: true });
    }
    if (action === "reject" || action === "revoke") {
      const row = await byRid();
      if (!row) return reply({ error: "no such request" }, 404);
      const from = action === "reject" ? "pending" : "approved", to = action === "reject" ? "rejected" : "revoked";
      if (row.status !== from) return reply({ error: `this code is ${publicStatus(row, now).status}` }, 409);
      await db.batch([
        ["UPDATE chat_codes SET status = ?, decided = ?, reason = ? WHERE k = ?", [to, now, reason || null, row.k]],
        log(action, row.rid, row.handle, reason, now),
      ]);
      return reply({ ok: true });
    }
    if (action === "rename") {
      const row = await byRid(), name = cleanName(b.name);
      if (!row) return reply({ error: "no such request" }, 404);
      if (!name) return reply({ error: "names are 1 to 40 characters" }, 400);
      await db.batch([["UPDATE chat_codes SET name = ? WHERE k = ?", [name, row.k]], log("rename", row.rid, row.handle, `${row.name} → ${name}`, now)]);
      return reply({ ok: true });
    }
    if (action === "ban" || action === "unban") {
      const handle = cleanHandle(b.handle);
      if (!handle) return reply({ error: "bad handle" }, 400);
      const hlc = handle.toLowerCase();
      if (action === "ban") {
        await db.batch([
          ["INSERT OR REPLACE INTO chat_bans (hlc, handle, reason, at) VALUES (?, ?, ?, ?)", [hlc, handle, reason || null, now]],
          ["UPDATE chat_codes SET status = 'banned', decided = ?, reason = ? WHERE hlc = ? AND status IN ('approved','pending')", [now, reason || null, hlc]],
          log("ban", null, handle, reason, now),
        ]);
      } else {
        // Unbanning lets them request again; their old codes stay switched off.
        await db.batch([
          ["DELETE FROM chat_bans WHERE hlc = ?", [hlc]],
          ["UPDATE chat_codes SET status = 'revoked', reason = 'unbanned: request again' WHERE hlc = ? AND status = 'banned'", [hlc]],
          log("unban", null, handle, reason, now),
        ]);
      }
      return reply({ ok: true });
    }
    return reply({ error: "unknown action" }, 400);
  }
  if (url.pathname === "/chat/admin/ping") return reply({ ok: true });
  return reply({ error: "not found" }, 404);
}
