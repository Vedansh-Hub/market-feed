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

import { backupRead } from "./backup.js";
import { ownLink, headlineText } from "./chatlinks.js";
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
// Tell the Worker which open chat pages to close (their status changed); it passes this to the room.
const withKick = (res, ks, code = 4003) => { if (ks.length) res.headers.set("X-Chat-Kick", JSON.stringify({ ks, code })); return res; };
const changes = r => r?.[0]?.meta?.changes ?? r?.changes ?? 1;

// A display name: the reader's choice (owner, 18 Dec), 1-40 characters, no line breaks or
// invisible control characters, spaces tidied. (Shown alone; the @handle is only seen by the admin.)
export function cleanName(s) {
  const t = String(s ?? "").normalize("NFC").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "").replace(/\s+/g, " ").trim();
  return t.length >= 1 && t.length <= 40 ? t : null;
}
// Names are private-first since 18 Dec (owner): members pick any name, the X handle is only seen on
// /admin. So a name must be unique (compared without case, spaces or punctuation) and must not pose
// as MKT Flash or an official body.
export const nameKey = s => String(s ?? "").toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "");
const BLOCKED = /^(admin|administrator|mod|moderator|official|support|team|staff|system|sebi|rbi|nse|bse|amfi|irdai|govt|government|financeministry)$|mktflash|marketflash/;
export const nameBlocked = s => { const k = nameKey(s); return !k || BLOCKED.test(k); };
async function nameTaken(db, name, hlc) {
  const key = nameKey(name);
  const rows = await db.all("SELECT name, hlc FROM chat_codes WHERE (status = 'approved' OR (status = 'pending' AND created >= ?)) AND hlc != ?", Date.now() - EXPIRE_DAYS * 864e5, hlc || "");
  return rows.some(r => nameKey(r.name) === key);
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
    if (nameBlocked(name)) return reply({ error: "name not allowed" }, 400);
    const old = (await db.all("SELECT * FROM chat_codes WHERE k = ?", k))[0];
    if (old) return reply(publicStatus(old, now)); // asked twice (e.g. a double tap): same answer
    const ban = (await db.all("SELECT reason FROM chat_bans WHERE hlc = ?", hlc))[0];
    if (ban) return reply({ status: "banned", handle, reason: ban.reason || "" }, 403);
    const waiting = (await db.all("SELECT COUNT(*) AS n FROM chat_codes WHERE hlc = ? AND status = 'pending' AND created >= ?", hlc, now - EXPIRE_DAYS * 864e5))[0]?.n || 0;
    if (waiting >= MAX_PENDING_PER_HANDLE) return reply({ error: "too many requests for this handle" }, 429);
    if (await nameTaken(db, name, hlc)) return reply({ error: "name taken" }, 409);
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

// The live connection's door: who is this code? (approved members get their name and handle,
// everyone else reads only). Returns headers for the room.
export async function memberHeaders(db, k) {
  if (!/^[0-9a-f]{64}$/.test(k || "")) return {};
  await ensure(db);
  const row = (await db.all("SELECT handle, name, status FROM chat_codes WHERE k = ?", k))[0];
  return row?.status === "approved" ? { "X-Chat-K": k, "X-Chat-Handle": row.handle, "X-Chat-Name": encodeURIComponent(row.name) } : {};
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
      if (await nameTaken(db, row.name, row.hlc)) return reply({ error: `another member already uses the name "${row.name}": rename this request first` }, 409);
      if ((await db.all("SELECT 1 FROM chat_bans WHERE hlc = ?", row.hlc)).length) return reply({ error: "this handle is banned" }, 409);
      // One code per handle: approving a new request switches off that handle's older codes
      // (a new phone, a lost code) and its other waiting requests.
      const old = (await db.all("SELECT k FROM chat_codes WHERE hlc = ? AND k != ? AND status = 'approved'", row.hlc, row.k)).map(r => r.k);
      await db.batch([
        ["UPDATE chat_codes SET status = 'approved', decided = ?, reason = NULL WHERE k = ? AND status = 'pending'", [now, row.k]],
        ["UPDATE chat_codes SET status = 'revoked', decided = ?, reason = 'replaced by a newer request' WHERE hlc = ? AND k != ? AND status IN ('approved','pending')", [now, row.hlc, row.k]],
        log("approve", row.rid, row.handle, row.name, now),
      ]);
      return withKick(reply({ ok: true }), old);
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
      return withKick(reply({ ok: true }), action === "revoke" ? [row.k] : []);
    }
    if (action === "rename") {
      const row = await byRid(), name = cleanName(b.name);
      if (!row) return reply({ error: "no such request" }, 404);
      if (!name) return reply({ error: "names are 1 to 40 characters" }, 400);
      if (await nameTaken(db, name, row.hlc)) return reply({ error: "another member already uses that name" }, 409);
      await db.batch([["UPDATE chat_codes SET name = ? WHERE k = ?", [name, row.k]], log("rename", row.rid, row.handle, `${row.name} → ${name}`, now)]);
      return withKick(reply({ ok: true }), row.status === "approved" ? [row.k] : [], 4001); // 4001 = reconnect with the new name
    }
    if (action === "ban" || action === "unban") {
      const handle = cleanHandle(b.handle);
      if (!handle) return reply({ error: "bad handle" }, 400);
      const hlc = handle.toLowerCase();
      if (action === "ban") {
        const ks = (await db.all("SELECT k FROM chat_codes WHERE hlc = ? AND status = 'approved'", hlc)).map(r => r.k);
        await db.batch([
          ["INSERT OR REPLACE INTO chat_bans (hlc, handle, reason, at) VALUES (?, ?, ?, ?)", [hlc, handle, reason || null, now]],
          ["UPDATE chat_codes SET status = 'banned', decided = ?, reason = ? WHERE hlc = ? AND status IN ('approved','pending')", [now, reason || null, hlc]],
          log("ban", null, handle, reason, now),
        ]);
        return withKick(reply({ ok: true }), ks);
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

// =====================================================================================
// Steps 2 + 3 (18 Dec): the chat room itself.
// One Durable Object ("ChatRoom", binding CHATROOM, name "main", near India) holds the last 30 days
// of messages in its own small database and every open chat page's live connection (hibernating
// WebSockets: between messages the room sleeps and costs almost nothing). Never the headline hub.
//
// Who may do what (the Worker checks the chat code in D1 before connecting, and tells the room):
//   anyone            read (the last 100 messages on arrival, older ones on request)
//   approved member   + post (owner's rules below) and report
//   the owner         (admin page, master key) delete, keep, mute, pause, post + pin as MKT Flash
// Owner's rules (18 Dec): no word filters. Basic checks only: text, 1-1000 characters, flood guard
// (2 s between messages, at most 8 a minute), and links only to articles that were on the
// MKT Flash feed (looked up in the archive; shown as a headline card) or to our own pages (chatlinks.js). 3 reports from different
// members hide a message until the owner looks at it.
// =====================================================================================
const KEEP_MS = 30 * 864e5;          // history: 30 days (owner, 18 Dec; was 7)
const MAX_LEN = 1000;              // owner, 25 Dec (was 280); the page folds a message after 500
const GAP_MS = 2000, PER_MIN = 8;    // flood guard per member
const REPORTS_TO_HIDE = 3;
const FIRST = 100;                   // messages sent on arrival / per "older" page
const MAX_SOCKETS = 20000;
const SOCKET_MSGS_PER_MIN = 40;      // anything a page sends (posts, reports, "older"); pings don't count
const DELETE_OWN_MS = 10 * 60000;   // members may delete their own message for 10 minutes (owner, 18 Dec)
export const REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"]; // the menu's quick row; since 18 Dec evening any emoji (owner: "like WhatsApp")
// One emoji (incl. flags, skin tones, joined ones like 👨‍💻), nothing else: a reaction can't carry text.
export const isEmoji = e => typeof e === "string" && e.length <= 16 && /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator})[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200d\ufe0f\u20e3\u{E0020}-\u{E007F}]*$/u.test(e);
const EDIT_OWN_MS = 15 * 60000;     // members may edit their own message for 15 minutes (like WhatsApp)
const TYPING_GAP_MS = 2500;
const SLOW_STEPS = [0, 10, 30, 60];  // slow mode (owner, 18 Dec): seconds between one member's messages, set by the admin         // "… is typing" at most this often per connection
const HERE_ALIVE = 150e3;            // no ping for 2.5 minutes (the page sends one every 50 s) = not here any more
const HERE_EVERY = 2000;             // "N here" count: sent at most every 2 s after people come or go
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi;
const SNEAKY_RE = /\b(?:t\.me|wa\.me|chat\.whatsapp\.com|telegram\.me|bit\.ly|tinyurl\.com)\/\S*/i;

// Text as typed, tidied: no invisible control characters, at most one blank line in a row.
export function cleanText(s) {
  return String(s ?? "").normalize("NFC").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "")
    .replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
// Different spellings of one link (the feed may have it with or without #… or ?…).
export function linkVariants(u) {
  let s = String(u).replace(/[.,;:!?)\]]+$/, "");
  if (/^www\./i.test(s)) s = "https://" + s;
  let url; try { url = new URL(s); } catch { return []; }
  if (!/^https?:$/.test(url.protocol)) return [];
  const out = new Set([url.href]);
  url.protocol = "https:"; out.add(url.href);
  url.hash = ""; out.add(url.href);
  out.add(url.href + "#publisher=newsstand"); // NDTV Profit's feed links carry this
  url.search = ""; out.add(url.href);
  if (url.pathname.endsWith("/")) out.add(url.href.replace(/\/$/, "")); else out.add(url.href + "/");
  return [...out];
}
// Is this link an article that was on our feed? Looks it up in the archive (D1, 365 days).
let linkIndexReady = false;
export async function feedArticle(db, raw) {
  if (!db) return null;
  if (!linkIndexReady) {
    try { await db.batch([["CREATE INDEX IF NOT EXISTS items_link ON items (json_extract(json, '$.link'))", []]]); } catch {}
    linkIndexReady = true;
  }
  const v = linkVariants(raw);
  if (!v.length) return null;
  const rows = await db.all(`SELECT json FROM items WHERE json_extract(json, '$.link') IN (${v.map(() => "?").join(",")}) LIMIT 1`, ...v);
  if (!rows.length) return null;
  const it = JSON.parse(rows[0].json);
  return { url: it.link, title: String(it.title || "").slice(0, 300), site: String(it.site || "").slice(0, 60), published: it.published || null, ...headlineText(it.ai) };
}
// Check a member's message. Returns { text, link } or { why } (shown only to the writer).
const ONLY_OURS = "Only links from MKT Flash can be shared: headlines, or anything with a Share button.";
export async function checkPost(raw, db, opts = {}) {
  const text0 = cleanText(raw);
  const urls = text0.match(URL_RE) || [];
  if (SNEAKY_RE.test(text0.replace(URL_RE, ""))) return { why: ONLY_OURS };
  if (urls.length > 1) return { why: "One link per message, please." };
  let link = null, text = text0;
  if (urls.length) {
    link = await feedArticle(db, urls[0]).catch(() => null);
    if (!link && db) try { link = await ownLink(db, urls[0], { ...opts, variants: linkVariants(urls[0]) }); } // our other pages (owner, 25 Dec)
      catch { return { why: "Couldn't check that link just now. Try again in a minute." }; }
    if (!link) return { why: ONLY_OURS };
    if (db && !link.s) { const own = await ownLink(db, urls[0], { ...opts, variants: linkVariants(urls[0]) }).catch(() => null); if (own?.s) link = { ...link, s: own.s }; } // on the feed without Highlights, but an Insights pick with key points
    text = cleanText(text0.replace(urls[0], ""));
  }
  if (!text && !link) return { why: "Type a message first." };
  if (text.length > MAX_LEN) return { why: `Messages are up to ${MAX_LEN} characters.` };
  return { text, link };
}

export class ChatRoom {
  constructor(state, env) {
    this.state = state; this.env = env;
    try { state.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong")); } catch {}
    const sql = state.storage.sql;
    this.q = (s, ...p) => sql.exec(s, ...p).toArray();
    this.q("CREATE TABLE IF NOT EXISTS msgs (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, hlc TEXT, handle TEXT, name TEXT, text TEXT, link TEXT, official INTEGER DEFAULT 0, hidden INTEGER DEFAULT 0, deleted INTEGER DEFAULT 0)");
    this.q("CREATE INDEX IF NOT EXISTS msgs_at ON msgs (at)");
    this.q("CREATE TABLE IF NOT EXISTS reports (id INTEGER NOT NULL, hlc TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (id, hlc))");
    this.q("CREATE TABLE IF NOT EXISTS mutes (hlc TEXT PRIMARY KEY, handle TEXT, until INTEGER NOT NULL)");
    this.q("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)");
    // Private names (owner, 18 Dec): readers never see X handles. Each member gets a random public id
    // (for "is this mine?" and "hide this person"), stable across their codes and renames.
    this.q("CREATE TABLE IF NOT EXISTS users (hlc TEXT PRIMARY KEY, u TEXT NOT NULL)");
    try { this.q("ALTER TABLE msgs ADD COLUMN u TEXT"); } catch {} // already there
    // Chat features (owner, 18 Dec evening): replies (a small copy of the message answered), reactions.
    try { this.q("ALTER TABLE msgs ADD COLUMN reply TEXT"); } catch {}
    this.q("CREATE TABLE IF NOT EXISTS reacts (id INTEGER NOT NULL, hlc TEXT NOT NULL, e TEXT NOT NULL, PRIMARY KEY (id, hlc, e))");
    // @mentions (owner, 18 Dec): [{u, name}] of the people a message names; polls (admin starts, members vote).
    try { this.q("ALTER TABLE msgs ADD COLUMN ats TEXT"); } catch {}
    try { this.q("ALTER TABLE msgs ADD COLUMN edited INTEGER"); } catch {}
    this.q("CREATE TABLE IF NOT EXISTS votes (poll INTEGER NOT NULL, hlc TEXT NOT NULL, opt INTEGER NOT NULL, PRIMARY KEY (poll, hlc))");
  }
  meta(k, v) {
    if (v === undefined) { const r = this.q("SELECT v FROM meta WHERE k = ?", k)[0]; return r ? JSON.parse(r.v) : null; }
    this.q("INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)", k, JSON.stringify(v));
  }
  // What readers get: name + random id, never the X handle. The owner's page adds the handle (forAdmin).
  pub(r) {
    const re = this.reactsOf(r.id);
    return { id: r.id, at: r.at, name: r.name, u: r.u || (r.hlc ? this.uid(r.hlc) : ""), text: r.text || "", link: r.link ? JSON.parse(r.link) : null, ...(r.official ? { official: 1 } : {}),
      ...(r.reply ? { reply: JSON.parse(r.reply) } : {}), ...(re ? { re } : {}), ...(r.ats ? { ats: JSON.parse(r.ats) } : {}), ...(r.edited ? { edited: 1 } : {}) };
  }
  // Reactions on a message: {"👍": 3, "🔥": 1} (null if none).
  reactsOf(id) {
    const rows = this.q("SELECT e, COUNT(*) AS n, MIN(rowid) AS f FROM reacts WHERE id = ? GROUP BY e ORDER BY n DESC, f", id);
    return rows.length ? Object.fromEntries(rows.map(x => [x.e, x.n])) : null;
  }
  // The small copy of a message shown above a reply.
  quote(r) {
    const link = r.link ? JSON.parse(r.link) : null;
    return { id: r.id, name: r.official ? "MKT Flash" : r.name, u: r.official ? "" : (r.u || (r.hlc ? this.uid(r.hlc) : "")), text: String(r.text || link?.title || "").slice(0, 140), ...(r.official ? { official: 1 } : {}) };
  }
  // @mentions: the page says whom it means ([u, …]); keep only real members whose current chat name really
  // appears as "@Name" in the text (so nobody can ping people silently). At most 5.
  mentions(text, us) {
    const out = [], low = String(text).toLowerCase();
    for (const u of [...new Set((Array.isArray(us) ? us : []).map(String))].slice(0, 5)) {
      const r = this.q("SELECT name FROM msgs WHERE u = ? AND official = 0 ORDER BY id DESC LIMIT 1", u)[0];
      if (r && low.includes("@" + String(r.name).toLowerCase())) out.push({ u, name: r.name });
    }
    return out;
  }
  // The current poll with its counts (votes are per member, one each; visitors see results).
  pollNow() {
    const p = this.meta("poll");
    if (!p) return null;
    const counts = p.opts.map(() => 0);
    for (const r of this.q("SELECT opt, COUNT(*) AS n FROM votes WHERE poll = ? GROUP BY opt", p.id)) if (counts[r.opt] !== undefined) counts[r.opt] = r.n;
    return { ...p, closed: p.closed || (p.ends && Date.now() > p.ends) ? 1 : 0, counts };
  }
  // How many browsers have the chat open right now ("N online"), told to everyone a moment after people come or go. Counted like the
  // site's own number beside Live (owner, 24 Dec: 2 there, 4 here): a browser with several tabs once, silent connections not at all.
  here(now = Date.now()) {
    const who = new Set();
    for (const ws of this.state.getWebSockets()) {
      if (ws.readyState !== undefined && ws.readyState !== 1) continue;
      let a = null, last = 0;
      try { a = ws.deserializeAttachment(); } catch {}
      if (a?.lite) continue; // the main page's quiet connection isn't an open chat
      try { last = this.state.getWebSocketAutoResponseTimestamp(ws)?.getTime() || 0; } catch {}
      if (now - (last || a?.t || 0) < HERE_ALIVE) who.add(a?.d || a?.k || ws);
    }
    return who.size;
  }
  hereSoon(ms = HERE_EVERY) { try { this.state.storage.getAlarm().then(t => { if (!t || t > Date.now() + ms) this.state.storage.setAlarm(Date.now() + ms); }).catch(() => {}); } catch {} }
  async alarm() {
    this.all({ type: "here", n: this.here() });
    if (this.state.getWebSockets().length > this.state.getWebSockets("lite").length) this.hereSoon(HERE_ALIVE); // look again: a silent one drops off
  }
  forAdmin(r) { return { ...this.pub(r), handle: r.handle || "" }; }
  uid(hlc) {
    const r = this.q("SELECT u FROM users WHERE hlc = ?", hlc)[0];
    if (r) return r.u;
    const u = [...crypto.getRandomValues(new Uint8Array(6))].map(x => x.toString(16).padStart(2, "0")).join("");
    this.q("INSERT OR IGNORE INTO users (hlc, u) VALUES (?, ?)", hlc, u);
    return this.q("SELECT u FROM users WHERE hlc = ?", hlc)[0].u;
  }
  visible(before, n = FIRST) {
    const cut = Date.now() - KEEP_MS;
    const rows = before ? this.q("SELECT * FROM msgs WHERE id < ? AND at >= ? AND hidden = 0 AND deleted = 0 ORDER BY id DESC LIMIT ?", before, cut, n)
      : this.q("SELECT * FROM msgs WHERE at >= ? AND hidden = 0 AND deleted = 0 ORDER BY id DESC LIMIT ?", cut, n);
    return rows.reverse().map(r => this.pub(r));
  }
  mutedUntil(hlc) { const r = this.q("SELECT until FROM mutes WHERE hlc = ?", hlc)[0]; return r && r.until > Date.now() ? r.until : 0; }
  send(ws, o) { try { ws.send(JSON.stringify(o)); } catch {} }
  all(o, tag) { const s = JSON.stringify(o); for (const ws of this.state.getWebSockets(tag)) { try { ws.send(s); } catch {} } }
  prune() {
    const now = Date.now();
    if ((this.meta("pruned") || 0) > now - 3600e3) return;
    const cut = now - KEEP_MS;
    this.q("DELETE FROM reports WHERE id IN (SELECT id FROM msgs WHERE at < ?)", cut);
    this.q("DELETE FROM reacts WHERE id IN (SELECT id FROM msgs WHERE at < ?)", cut);
    this.q("DELETE FROM msgs WHERE at < ?", cut);
    this.q("DELETE FROM mutes WHERE until < ?", now);
    this.meta("pruned", now);
  }
  add(m) {
    const r = this.q("INSERT INTO msgs (at, hlc, handle, name, text, link, official, u, reply, ats) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *", Date.now(), m.hlc || null, m.handle || "", m.name, m.text, m.link ? JSON.stringify(m.link) : null, m.official ? 1 : 0, m.hlc ? this.uid(m.hlc) : null, m.reply ? JSON.stringify(m.reply) : null, m.ats?.length ? JSON.stringify(m.ats) : null)[0];
    const p = this.pub(r);
    this.all({ type: "msg", m: p });
    this.prune();
    this.notifyPhones(r, m);
    return p;
  }
  // Phone notifications (19 Dec, owner): members who were replied to or @mentioned and asked for it in the
  // bell menu get a notification (worker/push.js keeps the list; here we only say who and what).
  notifyPhones(r, m) {
    if (!this.env?.PUSH) return;
    const us = new Map();
    if (m.reply?.u) us.set(m.reply.u, false);
    for (const a of m.ats || []) if (a.u && !us.has(a.u)) us.set(a.u, true);
    if (!us.size) return;
    const rows = this.q(`SELECT hlc, u FROM users WHERE u IN (${[...us.keys()].map(() => "?").join(",")})`, ...us.keys()).filter(x => x.hlc !== r.hlc);
    for (const mention of [false, true]) {
      const hlcs = rows.filter(x => us.get(x.u) === mention).map(x => x.hlc);
      if (!hlcs.length) continue;
      this.env.PUSH.get(this.env.PUSH.idFromName("main"), { locationHint: "apac" }).fetch("https://push/chat", { method: "POST",
        body: JSON.stringify({ hlcs, name: r.official ? "MKT Flash" : r.name, text: r.text, id: r.id, mention }) }).catch(() => {});
    }
  }

  // Delete a message for everyone (the owner, or its writer within 10 minutes). Replies to it say "deleted".
  edited(row) { // tell everyone; a pinned copy follows
    const m = this.pub(row);
    this.all({ type: "edit", m });
    if (this.meta("pinned")?.id === m.id) { this.meta("pinned", m); this.all({ type: "pin", pinned: m }); }
  }
  remove(id) {
    if (!this.q("UPDATE msgs SET deleted = 1 WHERE id = ? AND deleted = 0 RETURNING id", id).length) return false;
    this.q("DELETE FROM reports WHERE id = ?", id);
    this.q("DELETE FROM reacts WHERE id = ?", id);
    this.q("UPDATE msgs SET reply = json_set(reply, '$.text', '', '$.gone', 1) WHERE reply IS NOT NULL AND json_extract(reply, '$.id') = ?", id);
    if (this.meta("pinned")?.id === id) { this.meta("pinned", null); this.all({ type: "pin", pinned: null }); }
    this.all({ type: "del", id });
    return true;
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/kick") {
      // The owner revoked, banned or renamed someone: close their open chat pages (they reconnect
      // and see their new status). Body: {ks: [code fingerprints], code}
      const b = await request.json().catch(() => ({}));
      let n = 0;
      for (const k of b.ks || []) for (const ws of this.state.getWebSockets("k:" + k)) { try { ws.close(b.code || 4003, "status changed"); n++; } catch {} }
      return new Response(String(n));
    }
    if (url.pathname === "/admin") return this.admin(request);
    if (url.pathname === "/backup" && request.method === "POST") return Response.json(await backupRead(this.q, await request.json())); // only our own timer gets here
    if (url.pathname === "/last") {
      // Step 4: the main page's unread dot asks "newest message id?" (the Worker caches this 60 s at the edge).
      // Also the newest 100 as [id, author id, replied-to id]: the chat icon's number and "replied to you" dot.
      const rows = this.q("SELECT id, at, u, official, json_extract(reply, '$.u') AS ru, ats FROM msgs WHERE deleted = 0 AND hidden = 0 AND at >= ? ORDER BY id DESC LIMIT 100", Date.now() - KEEP_MS);
      const r = rows[0];
      return new Response(JSON.stringify({ id: r?.id || 0, at: r?.at || 0, recent: rows.reverse().map(x => [x.id, x.official ? "" : x.u || "", x.ru || "", x.ats ? JSON.parse(x.ats).map(a => a.u).join(",") : ""]) }), { headers: { "Content-Type": "application/json; charset=utf-8" } });
    }
    if (request.headers.get("Upgrade") !== "websocket") return new Response("expected a live connection", { status: 426 });
    if (this.state.getWebSockets().length >= MAX_SOCKETS) return new Response("chat is full right now", { status: 503 });
    const k = request.headers.get("X-Chat-K") || "", handle = request.headers.get("X-Chat-Handle") || "", name = decodeURIComponent(request.headers.get("X-Chat-Name") || "");
    const member = !!(k && handle && name);
    const hlc = handle.toLowerCase();
    // Reply alerts (owner, 18 Dec): the main page keeps a quiet connection for approved members who turned
    // "Replies to you in chat" on. No history, can't post, not counted in "N here"; it just hears new messages.
    if (url.searchParams.get("lite") === "1") {
      if (!member) return new Response("members only", { status: 403 });
      const pair = new WebSocketPair();
      this.state.acceptWebSocket(pair[1], ["lite", "k:" + k, "h:" + hlc]);
      pair[1].serializeAttachment({ lite: 1, n: 0, t: Date.now() });
      this.send(pair[1], { type: "hello", lite: 1, me: { u: this.uid(hlc) } });
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    const pair = new WebSocketPair();
    this.state.acceptWebSocket(pair[1], member ? ["m", "k:" + k, "h:" + hlc] : ["v"]);
    // d = a short fingerprint of the browser's device id (never the id itself, and not the one Visitors keeps), only for "N online"
    const dev = url.searchParams.get("d") || "", d = /^[0-9a-f]{32}$/.test(dev) ? [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("chat-here:" + dev)))].slice(0, 8).map(x => x.toString(16).padStart(2, "0")).join("") : undefined;
    pair[1].serializeAttachment(member ? { member: 1, k, hlc, handle, name, d, posts: [], n: 0, t: Date.now() } : { d, n: 0, t: Date.now() });
    const vis = this.visible();
    this.send(pair[1], { type: "hello", member, me: member ? { name, u: this.uid(hlc) } : null, on: this.meta("on") !== false, pinned: this.meta("pinned"), slow: this.meta("slow") || 0,
      muted: member ? this.mutedUntil(hlc) : 0, msgs: vis, oldest: Date.now() - KEEP_MS, here: this.here(), poll: this.pollNow(),
      myVote: member && this.meta("poll") ? (this.q("SELECT opt FROM votes WHERE poll = ? AND hlc = ?", this.meta("poll").id, hlc)[0]?.opt ?? null) : null,
      mine: member ? this.q("SELECT id, e FROM reacts WHERE hlc = ? AND id >= ?", hlc, vis[0]?.id || 0).map(x => [x.id, x.e]) : [] });
    this.hereSoon();
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(ws, data) {
    const a = ws.deserializeAttachment() || { n: 0, t: Date.now() };
    const now = Date.now();
    if (now - a.t > 60000) { a.t = now; a.n = 0; }
    a.n++;
    if (data === '{"t":"typing"}') { // "… is typing" (members, at most every 2.5 s; doesn't count against the limit)
      a.n--;
      if (a.member && now - (a.ty || 0) >= TYPING_GAP_MS && !this.mutedUntil(a.hlc)) {
        a.ty = now; ws.serializeAttachment(a);
        const s = JSON.stringify({ type: "typing", u: this.uid(a.hlc), name: a.name });
        for (const o of this.state.getWebSockets()) if (o !== ws && !this.state.getTags(o).includes("lite")) { try { o.send(s); } catch {} }
      }
      return;
    }
    if (typeof data !== "string" || data.length > 4000 || a.n > SOCKET_MSGS_PER_MIN) { try { ws.close(1008, "too much"); } catch {} return; }
    let b; try { b = JSON.parse(data); } catch { ws.serializeAttachment(a); return; }
    if (b.t === "search") {
      // Search the room's 30 days (anyone who can read): words in the text or the chat name, newest first, 50 max.
      const q = String(b.q || "").trim().slice(0, 60), words = q.toLowerCase().split(/\s+/).filter(w => w.length >= 2).slice(0, 5);
      let msgs = [];
      if (words.length) {
        const esc = w => "%" + w.replace(/[\\%_]/g, c => "\\" + c) + "%";
        const where = words.map(() => "(lower(text) LIKE ? ESCAPE '\\' OR lower(name) LIKE ? ESCAPE '\\' OR lower(COALESCE(json_extract(link, '$.title'), '')) LIKE ? ESCAPE '\\')").join(" AND ");
        msgs = this.q(`SELECT * FROM msgs WHERE at >= ? AND hidden = 0 AND deleted = 0 AND ${where} ORDER BY id DESC LIMIT 50`, now - KEEP_MS, ...words.flatMap(w => [esc(w), esc(w), esc(w)])).map(r => this.pub(r));
      }
      this.send(ws, { type: "found", q, msgs });
    } else if (b.t === "older") {
      this.send(ws, { type: "older", msgs: this.visible(Math.max(0, +b.before || 0) || 1) });
    } else if (b.t === "say") {
      const cid = String(b.cid || "").slice(0, 40);
      const held = why => this.send(ws, { type: "held", cid, why });
      if (!a.member) held("Only approved members can post.");
      else if (this.meta("on") === false) held("Chat is paused by MKT Flash for now.");
      else if (this.mutedUntil(a.hlc)) held("You're muted for now.");
      else {
        a.posts = (a.posts || []).filter(t => t > now - 60000);
        const slow = (this.meta("slow") || 0) * 1000;
        if (slow && a.posts.length && now - a.posts.at(-1) < slow) held(`Slow mode is on: one message every ${slow >= 60000 ? "minute" : slow / 1000 + " seconds"}. Try again in ${Math.ceil((slow - (now - a.posts.at(-1))) / 1000)} s.`);
        else if (a.posts.length && now - a.posts.at(-1) < GAP_MS) held("Slow down a little: one message every 2 seconds.");
        else if (a.posts.length >= PER_MIN) held("That's a lot of messages. Wait a minute.");
        else {
          const c = await checkPost(b.text, this.env?.ARCHIVE ? d1Of(this.env.ARCHIVE) : null, { env: this.env });
          if (c.why) held(c.why);
          else {
            a.posts.push(now);
            const to = +b.re ? this.q("SELECT * FROM msgs WHERE id = ? AND deleted = 0 AND hidden = 0", +b.re)[0] : null;
            const ats = this.mentions(c.text, b.at).filter(x => x.u !== this.uid(a.hlc));
            const m = this.add({ hlc: a.hlc, handle: a.handle, name: a.name, text: c.text, link: c.link, reply: to ? this.quote(to) : null, ats });
            this.send(ws, { type: "ok", cid, id: m.id });
          }
        }
      }
    } else if (b.t === "del" && a.member) {
      // Delete my own message, within 10 minutes of sending it.
      const id = +b.id || 0, r = this.q("SELECT * FROM msgs WHERE id = ? AND deleted = 0", id)[0];
      if (!r || r.hlc !== a.hlc || r.official) this.send(ws, { type: "held", why: "You can only delete your own messages." });
      else if (now - r.at > DELETE_OWN_MS) this.send(ws, { type: "held", why: "Messages can be deleted for 10 minutes after sending." });
      else this.remove(id);
    } else if (b.t === "edit" && a.member) {
      // Edit my own message, within 15 minutes (shows "edited"). Same rules as a new message.
      const id = +b.id || 0, r = this.q("SELECT * FROM msgs WHERE id = ? AND deleted = 0", id)[0];
      const cid = String(b.cid || "").slice(0, 40), held = why => this.send(ws, { type: "held", cid, why });
      if (!r || r.hlc !== a.hlc || r.official) held("You can only edit your own messages.");
      else if (this.meta("on") === false) held("Chat is paused by MKT Flash for now.");
      else if (this.mutedUntil(a.hlc)) held("You're muted for now.");
      else if (r.hidden) held("This message is hidden while MKT Flash looks at it.");
      else if (now - r.at > EDIT_OWN_MS) held("Messages can be edited for 15 minutes after sending.");
      else {
        const c = await checkPost(b.text, this.env?.ARCHIVE ? d1Of(this.env.ARCHIVE) : null, { env: this.env });
        if (c.why) held(c.why);
        else {
          const ats = this.mentions(c.text, b.at).filter(x => x.u !== this.uid(a.hlc));
          const u = this.q("UPDATE msgs SET text = ?, link = ?, ats = ?, edited = 1 WHERE id = ? RETURNING *", c.text, c.link ? JSON.stringify(c.link) : null, ats.length ? JSON.stringify(ats) : null, id)[0];
          this.edited(u);
          this.send(ws, { type: "ok", cid, id });
        }
      }
    } else if (b.t === "vote" && a.member) {
      // Poll vote: one per member; tapping another option moves it; tapping yours again takes it back.
      const p = this.pollNow(), opt = +b.opt;
      if (p && !p.closed && +b.poll === p.id && Number.isInteger(opt) && opt >= 0 && opt < p.opts.length) {
        const had = this.q("SELECT opt FROM votes WHERE poll = ? AND hlc = ?", p.id, a.hlc)[0];
        if (had && had.opt === opt) this.q("DELETE FROM votes WHERE poll = ? AND hlc = ?", p.id, a.hlc);
        else this.q("INSERT OR REPLACE INTO votes (poll, hlc, opt) VALUES (?, ?, ?)", p.id, a.hlc, opt);
        this.send(ws, { type: "myVote", poll: p.id, opt: had && had.opt === opt ? null : opt });
        this.all({ type: "poll", poll: this.pollNow() });
      }
    } else if (b.t === "react" && a.member) {
      // Reactions like WhatsApp: any one emoji per member per message; another one replaces it; the same
      // one again takes it back. Everyone gets the new counts.
      const id = +b.id || 0, e = String(b.e || "");
      if (isEmoji(e) && this.q("SELECT id FROM msgs WHERE id = ? AND deleted = 0 AND hidden = 0", id).length) {
        const had = this.q("DELETE FROM reacts WHERE id = ? AND hlc = ? AND e = ? RETURNING id", id, a.hlc, e).length;
        if (!had) { this.q("DELETE FROM reacts WHERE id = ? AND hlc = ?", id, a.hlc); this.q("INSERT OR IGNORE INTO reacts (id, hlc, e) VALUES (?, ?, ?)", id, a.hlc, e); }
        this.all({ type: "react", id, re: this.reactsOf(id), by: this.uid(a.hlc), e, on: !had });
      }
    } else if (b.t === "report" && a.member) {
      const id = +b.id || 0, r = this.q("SELECT * FROM msgs WHERE id = ? AND deleted = 0", id)[0];
      if (r && r.hlc !== a.hlc && !r.official) {
        this.q("INSERT OR IGNORE INTO reports (id, hlc, at) VALUES (?, ?, ?)", id, a.hlc, now);
        const n = this.q("SELECT COUNT(*) AS n FROM reports WHERE id = ?", id)[0].n;
        if (n >= REPORTS_TO_HIDE && !r.hidden) { this.q("UPDATE msgs SET hidden = 1 WHERE id = ?", id); this.all({ type: "hide", id }); }
      }
      this.send(ws, { type: "reported", id });
    }
    ws.serializeAttachment(a);
  }
  webSocketClose(ws, code) { try { ws.close(code === 1005 ? 1000 : code, "bye"); } catch {} this.hereSoon(); }
  webSocketError(ws) { try { ws.close(1011, "error"); } catch {} }

  // The owner's room controls (the Worker has already checked the master key).
  async admin(request) {
    const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });
    const now = Date.now();
    if (request.method === "GET") {
      const msgs = this.q("SELECT m.*, (SELECT COUNT(*) FROM reports r WHERE r.id = m.id) AS reports FROM msgs m WHERE m.deleted = 0 AND m.at >= ? ORDER BY m.id DESC LIMIT 300", now - KEEP_MS)
        .map(r => ({ ...this.forAdmin(r), hidden: r.hidden, reports: r.reports }));
      const reported = this.q("SELECT m.*, COUNT(r.hlc) AS reports, GROUP_CONCAT(r.hlc, ', ') AS by FROM msgs m JOIN reports r ON r.id = m.id WHERE m.deleted = 0 GROUP BY m.id ORDER BY MAX(r.at) DESC LIMIT 200")
        .map(r => ({ ...this.forAdmin(r), hidden: r.hidden, reports: r.reports, by: r.by }));
      const mutes = this.q("SELECT handle, until FROM mutes WHERE until > ? ORDER BY until", now);
      return json({ on: this.meta("on") !== false, pinned: this.meta("pinned"), msgs, reported, mutes, online: this.state.getWebSockets().length, members: this.state.getWebSockets("m").length });
    }
    const b = await request.json().catch(() => ({}));
    const id = +b.id || 0;
    switch (b.action) {
      case "delete": {
        if (!this.remove(id)) return json({ error: "no such message" }, 404);
        return json({ ok: true });
      }
      case "keep": { // reports were wrong: clear them and show the message again
        const r = this.q("UPDATE msgs SET hidden = 0 WHERE id = ? AND deleted = 0 RETURNING *", id)[0];
        if (!r) return json({ error: "no such message" }, 404);
        this.q("DELETE FROM reports WHERE id = ?", id);
        this.all({ type: "show", m: this.pub(r) });
        return json({ ok: true });
      }
      case "mute": {
        const handle = String(b.handle || "").replace(/^@/, ""), hours = Math.min(24 * 30, Math.max(0.25, +b.hours || 1));
        if (!/^[A-Za-z0-9_]{1,15}$/.test(handle)) return json({ error: "bad handle" }, 400);
        const until = now + hours * 3600e3;
        this.q("INSERT OR REPLACE INTO mutes (hlc, handle, until) VALUES (?, ?, ?)", handle.toLowerCase(), handle, until);
        this.all({ type: "muted", until }, "h:" + handle.toLowerCase());
        return json({ ok: true, until });
      }
      case "unmute": {
        const hlc = String(b.handle || "").replace(/^@/, "").toLowerCase();
        this.q("DELETE FROM mutes WHERE hlc = ?", hlc);
        this.all({ type: "muted", until: 0 }, "h:" + hlc);
        return json({ ok: true });
      }
      case "on": { this.meta("on", !!b.on); this.all({ type: "state", on: !!b.on }); return json({ ok: true }); }
      case "slow": { // slow mode: 0 (off), 10, 30 or 60 seconds between one member's messages
        const secs = SLOW_STEPS.includes(+b.secs) ? +b.secs : 0;
        this.meta("slow", secs); this.all({ type: "slow", secs });
        return json({ ok: true, secs });
      }
      case "post": {
        const c = cleanText(b.text);
        if (!c || c.replace(URL_RE, "").length > MAX_LEN) return json({ error: `1 to ${MAX_LEN} characters` }, 400);
        const to = +b.re ? this.q("SELECT * FROM msgs WHERE id = ? AND deleted = 0 AND hidden = 0", +b.re)[0] : null;
        // One link that is ours = the same card as in members' messages; any other link stays as typed.
        const own = (c.match(URL_RE) || []).length === 1 ? await checkPost(c, this.env?.ARCHIVE ? d1Of(this.env.ARCHIVE) : null, { env: this.env }) : null;
        const m = this.add({ name: "MKT Flash", text: own?.link ? own.text : c, link: own?.link || null, official: 1, reply: to ? this.quote(to) : null, ats: this.mentions(c, b.at) });
        if (b.pin) { this.meta("pinned", m); this.all({ type: "pin", pinned: m }); }
        return json({ ok: true, id: m.id });
      }
      case "edit": { // MKT Flash's own messages, any time (owner's device); members' words are never changed
        const c = cleanText(b.text), r = this.q("SELECT * FROM msgs WHERE id = ? AND deleted = 0 AND official = 1", id)[0];
        if (!r) return json({ error: "no such message" }, 404);
        if (!c || c.replace(URL_RE, "").length > MAX_LEN) return json({ error: `1 to ${MAX_LEN} characters` }, 400);
        const ats = this.mentions(c, b.at);
        this.edited(this.q("UPDATE msgs SET text = ?, ats = ?, edited = 1 WHERE id = ? RETURNING *", c, ats.length ? JSON.stringify(ats) : null, id)[0]);
        return json({ ok: true });
      }
      case "pin": { // pin a message from the chat (owner's device)
        const r = this.q("SELECT * FROM msgs WHERE id = ? AND deleted = 0", id)[0];
        if (!r) return json({ error: "no such message" }, 404);
        const m = this.pub(r); this.meta("pinned", m); this.all({ type: "pin", pinned: m });
        return json({ ok: true });
      }
      case "poll": { // start a poll (owner): question + 2-4 options; replaces any running poll
        const q = cleanText(b.q).slice(0, 140), opts = (Array.isArray(b.opts) ? b.opts : []).map(o => cleanText(o).slice(0, 40)).filter(Boolean).slice(0, 4);
        if (!q || opts.length < 2) return json({ error: "a question and 2 to 4 options" }, 400);
        const hours = Math.min(72, Math.max(0.25, +b.hours || 24));
        const p = { id: now, q, opts, at: now, ends: now + hours * 3600e3 };
        this.meta("poll", p);
        this.q("DELETE FROM votes WHERE poll < ?", now - 30 * 864e5);
        this.all({ type: "poll", poll: this.pollNow(), fresh: 1 });
        return json({ ok: true, id: p.id });
      }
      case "endpoll": {
        const p = this.meta("poll"); if (!p) return json({ error: "no poll" }, 404);
        if (b.remove) { this.meta("poll", null); this.all({ type: "poll", poll: null }); }
        else { p.closed = 1; this.meta("poll", p); this.all({ type: "poll", poll: this.pollNow() }); }
        return json({ ok: true });
      }
      case "unpin": { this.meta("pinned", null); this.all({ type: "pin", pinned: null }); return json({ ok: true }); }
    }
    return json({ error: "unknown action" }, 400);
  }
}
// D1 helper (same shape as archive.js d1(); repeated here so this file stands alone).
function d1Of(binding) {
  return {
    all: async (sql, ...params) => (await binding.prepare(sql).bind(...params).all()).results,
    batch: stmts => binding.batch(stmts.map(([sql, params]) => binding.prepare(sql).bind(...params))),
  };
}
