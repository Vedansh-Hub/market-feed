// Phone notifications (19 Dec, owner): Web Push, the browser's own notification system. A reader picks
// Important / Notable / Replies to you in the bell menu; their browser gives us an address at its push
// service (Google, Apple, Mozilla, Microsoft) and we send each notification there, encrypted so only that
// browser can read it. Works with MKT Flash closed (Android, desktop; iPhone once added to the Home Screen).
//
// One Durable Object `Pusher` (binding PUSH) keeps the list of devices in its own small database and does
// all the sending, so the headline hub and the chat room only hand it one small message and go on.
// The signing key (VAPID) is made by the object itself the first time and kept in its storage: nothing
// to set up, and the public half is served at GET /push/key.
//
// Standards: RFC 8030 (Web Push), RFC 8291 (message encryption, aes128gcm), RFC 8292 (VAPID).

const enc = new TextEncoder();
export const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const unb64u = s => Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((String(s).length + 3) % 4)), c => c.charCodeAt(0));
const cat = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
async function hmac(key, data) {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
}

// Only real push services: a made-up address would turn us into a machine that pokes other sites.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /(^|\.)push\.services\.mozilla\.com$/,
  /^web\.push\.apple\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/, /^wns2-[a-z0-9-]+\.notify\.windows\.com$/];
export function pushHostOk(endpoint) {
  try { const u = new URL(endpoint); return u.protocol === "https:" && PUSH_HOSTS.some(r => r.test(u.hostname)); } catch { return false; }
}

// RFC 8291: encrypt `payload` (string) for one browser (its p256dh public key + auth secret).
export async function encryptPayload(payload, p256dh, auth) {
  const uaPub = unb64u(p256dh), secret = unb64u(auth);
  const as = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", as.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, as.privateKey, 256));
  const prkKey = await hmac(secret, shared);
  const ikm = (await hmac(prkKey, cat(enc.encode("WebPush: info\0"), uaPub, asPub, new Uint8Array([1])))).slice(0, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, cat(enc.encode("Content-Encoding: aes128gcm\0"), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, cat(enc.encode("Content-Encoding: nonce\0"), new Uint8Array([1])))).slice(0, 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, cat(enc.encode(payload), new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]); // record size 4096
  return cat(salt, rs, new Uint8Array([asPub.length]), asPub, ct);
}

// RFC 8292: a signed note saying "this is MKT Flash" for one push service, valid 12 hours.
export async function vapidHeader(endpoint, keys, now = Date.now()) {
  const aud = new URL(endpoint).origin;
  const head = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: "https://mktflash.in" })));
  const priv = await crypto.subtle.importKey("jwk", keys.jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, priv, enc.encode(head + "." + body));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${keys.pub}`;
}

export async function makeVapidKeys() {
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  return { jwk: await crypto.subtle.exportKey("jwk", kp.privateKey), pub: b64u(await crypto.subtle.exportKey("raw", kp.publicKey)) };
}

// What a notification says (owner, 19 Dec: "cleaner, no logo on the right, with the summary"): the headline as
// the title, then "Important · Reuters" and the whole AI summary (cut only at a sentence end). Phones show the
// first lines and the rest when the notification is pulled open.
const wholeSummary = (s, max = 600) => {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max), end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return end > 80 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, "") + "…";
};
export function headlineNote(it, l, quiet) {
  const lab = l === "major" ? "Important" : "Notable";
  const s = wholeSummary(it.s);
  return { title: String(it.title || "").slice(0, 200), body: `${lab} · ${it.site || "MKT Flash"}${s ? "\n" + s : ""}`, tag: "h-" + it.id, url: "./?h=" + encodeURIComponent(it.id), k: l === "major" ? "i" : "n", ts: Date.now(), ...(quiet ? { quiet: 1 } : {}) };
}

// Radar: one match = its headline and why; several = a short list, one line each.
export function radarNote(list, now = Date.now()) {
  if (!list.length) return null;
  const line = m => `${m.name}: ${String(m.title).slice(0, 110)}`;
  return { title: list.length === 1 ? `${list[0].name}: ${String(list[0].title).slice(0, 160)}` : `${list.length} new on your Radar`,
    body: list.length === 1 ? String(list[0].w || "").slice(0, 300) : list.slice(0, 5).map(line).join("\n") + (list.length > 5 ? `\n+${list.length - 5} more` : ""), tag: "r-" + now, url: "radar", k: "x", ts: now };
}

const MAX_SUBS = 100000;   // devices kept (a cap so a flood of fake sign-ups can't grow forever)
const BATCH = 400;         // sends per round (each round is its own request, well inside Cloudflare's limits)
const AT_ONCE = 25;        // sends in flight at the same time
const FRESH_MS = 15 * 60e3; // only headlines seen in the last 15 minutes notify

export class Pusher {
  constructor(state, env) {
    this.state = state; this.env = env; this.sql = state.storage.sql;
    this.q("CREATE TABLE IF NOT EXISTS subs (id TEXT PRIMARY KEY, ep TEXT NOT NULL, p256 TEXT NOT NULL, auth TEXT NOT NULL, i INTEGER NOT NULL DEFAULT 0, n INTEGER NOT NULL DEFAULT 0, r INTEGER NOT NULL DEFAULT 0, hlc TEXT, created INTEGER NOT NULL, touched INTEGER NOT NULL)");
    try { this.q("ALTER TABLE subs ADD COLUMN x INTEGER NOT NULL DEFAULT 0"); } catch {} // Radar's own bell: 1 = everything, 2 = only news about a company itself
    this.q("CREATE INDEX IF NOT EXISTS subs_hlc ON subs (hlc)");
    this.q("CREATE TABLE IF NOT EXISTS sent (id TEXT PRIMARY KEY, l TEXT NOT NULL, at INTEGER NOT NULL)");
    try { this.q("ALTER TABLE subs ADD COLUMN w INTEGER NOT NULL DEFAULT 0"); } catch {} // 1 = the owner's limit warnings (Console → Limits)
    try { this.q("ALTER TABLE sent ADD COLUMN s INTEGER NOT NULL DEFAULT 0"); } catch {} // 1 = told with its summary
    this.q("CREATE TABLE IF NOT EXISTS jobs (job INTEGER PRIMARY KEY AUTOINCREMENT, body TEXT NOT NULL, ttl INTEGER NOT NULL, urgency TEXT NOT NULL, at INTEGER NOT NULL)");
    this.q("CREATE TABLE IF NOT EXISTS queue (q INTEGER PRIMARY KEY AUTOINCREMENT, sub TEXT NOT NULL, job INTEGER NOT NULL)");
    this.q("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)");
  }
  q(sql, ...args) { return this.sql.exec(sql, ...args).toArray(); }
  meta(k, v) {
    if (v === undefined) { const r = this.q("SELECT v FROM meta WHERE k = ?", k)[0]; return r ? JSON.parse(r.v) : null; }
    this.q("INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)", k, JSON.stringify(v));
  }
  async keys() {
    let k = this.meta("vapid");
    if (!k) { k = await makeVapidKeys(); this.meta("vapid", k); }
    return k;
  }
  count(what, n = 1) {
    const day = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10); // IST day
    const c = this.meta("day"); const d = c?.day === day ? c : { day };
    d[what] = (d[what] || 0) + n; this.meta("day", d);
  }

  async fetch(request) {
    const url = new URL(request.url), out = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
    if (url.pathname === "/key") return out({ key: (await this.keys()).pub });
    if (url.pathname === "/status") {
      const s = this.q("SELECT COUNT(*) AS all_, SUM(i) AS i, SUM(n) AS n, SUM(r) AS r, SUM(hlc IS NOT NULL AND r = 1) AS rm FROM subs")[0];
      return out({ devices: s.all_, important: s.i || 0, notable: s.n || 0, replies: s.r || 0, repliesLinked: s.rm || 0, waiting: this.q("SELECT COUNT(*) AS n FROM queue")[0].n, today: this.meta("day"), lastError: this.meta("lastError") });
    }
    let b; try { b = await request.json(); } catch { return out({ error: "bad request" }, 400); }
    if (url.pathname === "/sub") {
      const s = b.sub || {}, ep = String(s.endpoint || ""), p = String(s.keys?.p256dh || ""), a = String(s.keys?.auth || "");
      if (!pushHostOk(ep) || ep.length > 1000 || !/^[A-Za-z0-9_-]{80,100}$/.test(p) || !/^[A-Za-z0-9_-]{16,32}$/.test(a)) return out({ error: "bad subscription" }, 400);
      const id = b64u(await crypto.subtle.digest("SHA-256", enc.encode(ep)));
      const i = b.i ? 1 : 0, n = b.n ? 1 : 0, r = b.r ? 1 : 0, now = Date.now();
      if (!i && !n && !r) { this.q("DELETE FROM subs WHERE id = ? AND x = 0 AND w = 0", id); this.q("UPDATE subs SET i = 0, n = 0, r = 0, hlc = NULL WHERE id = ?", id); return out({ ok: true, off: true }); }
      if (!this.q("SELECT 1 FROM subs WHERE id = ?", id).length && this.q("SELECT COUNT(*) AS c FROM subs")[0].c >= MAX_SUBS) return out({ error: "full" }, 503);
      this.q(`INSERT INTO subs (id, ep, p256, auth, i, n, r, hlc, created, touched) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET ep = excluded.ep, p256 = excluded.p256, auth = excluded.auth, i = excluded.i, n = excluded.n, r = excluded.r, hlc = excluded.hlc, touched = excluded.touched`,
        id, ep, p, a, i, n, r, r && b.hlc ? String(b.hlc) : null, now, now);
      return out({ ok: true, chat: !!(r && b.hlc) });
    }
    if (url.pathname === "/unsub") {
      const ep = String(b.endpoint || "");
      if (ep) this.q("DELETE FROM subs WHERE id = ?", b64u(await crypto.subtle.digest("SHA-256", enc.encode(ep))));
      return out({ ok: true });
    }
    // Radar's bell (22 Dec; only reached through /ai/radar/bell, master key checked): {sub, x: 0 | 1 | 2}. Separate from the
    // bell on the live feed: switching one off leaves the other alone, though both use this browser's one address.
    if (url.pathname === "/radar-sub") {
      const s = b.sub || {}, ep = String(s.endpoint || ""), p = String(s.keys?.p256dh || ""), a = String(s.keys?.auth || ""), x = b.x === 1 || b.x === 2 ? b.x : 0;
      if (!pushHostOk(ep) || ep.length > 1000 || !/^[A-Za-z0-9_-]{80,100}$/.test(p) || !/^[A-Za-z0-9_-]{16,32}$/.test(a)) return out({ error: "bad subscription" }, 400);
      const id = b64u(await crypto.subtle.digest("SHA-256", enc.encode(ep))), now = Date.now();
      if (x) this.q("INSERT INTO subs (id, ep, p256, auth, x, created, touched) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET ep = excluded.ep, p256 = excluded.p256, auth = excluded.auth, x = excluded.x, touched = excluded.touched", id, ep, p, a, x, now, now);
      else { this.q("UPDATE subs SET x = 0 WHERE id = ?", id); this.q("DELETE FROM subs WHERE id = ? AND i = 0 AND n = 0 AND r = 0 AND w = 0", id); }
      return out({ ok: true, x });
    }
    // Limit warnings for the owner (26 Dec; only reached through /ai/limits, master key checked): {sub, w: 0 | 1}.
    if (url.pathname === "/limit-sub") {
      const s = b.sub || {}, ep = String(s.endpoint || ""), p = String(s.keys?.p256dh || ""), a = String(s.keys?.auth || "");
      if (!pushHostOk(ep) || ep.length > 1000 || !/^[A-Za-z0-9_-]{80,100}$/.test(p) || !/^[A-Za-z0-9_-]{16,32}$/.test(a)) return out({ error: "bad subscription" }, 400);
      const id = b64u(await crypto.subtle.digest("SHA-256", enc.encode(ep))), now = Date.now();
      if (b.w) this.q("INSERT INTO subs (id, ep, p256, auth, w, created, touched) VALUES (?, ?, ?, ?, 1, ?, ?) ON CONFLICT(id) DO UPDATE SET ep = excluded.ep, p256 = excluded.p256, auth = excluded.auth, w = 1, touched = excluded.touched", id, ep, p, a, now, now);
      else { this.q("UPDATE subs SET w = 0 WHERE id = ?", id); this.q("DELETE FROM subs WHERE id = ? AND i = 0 AND n = 0 AND r = 0 AND x = 0", id); }
      return out({ ok: true, w: b.w ? 1 : 0 });
    }
    if (url.pathname === "/limits") { // one notification from the limits timer: {title, body, url, tag}
      const queued = this.enqueue({ title: String(b.title || "").slice(0, 120), body: String(b.body || "").slice(0, 500), url: b.url, tag: b.tag, k: "w", ts: Date.now() }, "w = 1", [], 24 * 3600, "high");
      if (queued) await this.drain();
      return out({ queued });
    }
    // From Radar's timer: new matches [{name, title, w, a}] → one notification for "everything" and one for "about the company".
    if (url.pathname === "/radar") {
      const list = (Array.isArray(b.list) ? b.list : []).filter(m => m?.name && m?.title);
      const all = radarNote(list), own = radarNote(list.filter(m => m.a));
      let queued = all ? this.enqueue(all, "x = 1", [], 6 * 3600, "normal") : 0;
      if (own) queued += this.enqueue(own, "x = 2", [], 6 * 3600, "normal");
      if (queued) await this.drain();
      return out({ queued });
    }
    // From the hub: headlines that were just rated Important or Notable. [{id, l, title, site, s, seen}]
    if (url.pathname === "/headlines") {
      const now = Date.now();
      this.q("DELETE FROM sent WHERE at < ?", now - 3 * 864e5);
      let queued = 0;
      for (const it of (Array.isArray(b.items) ? b.items : []).slice(0, 50)) {
        if (!it?.id || !["major", "notable"].includes(it.l) || !(now - Date.parse(it.seen) < FRESH_MS)) continue;
        const row = this.q("SELECT l, s FROM sent WHERE id = ?", String(it.id))[0], prev = row?.l, hasS = it.s ? 1 : 0;
        if (prev && (prev === "major" || prev === it.l)) {
          // Already told. If its summary only arrived now, update that notification quietly (same tag, no sound).
          if (hasS && !row.s && (prev === it.l)) {
            this.q("UPDATE sent SET s = 1 WHERE id = ?", String(it.id));
            queued += this.enqueue(headlineNote(it, prev, true), prev === "major" ? "i = 1" : "n = 1", [], 900, "normal");
          }
          continue; // (a Notable that turns Important is told again below: the tag replaces it)
        }
        this.q("INSERT OR REPLACE INTO sent (id, l, at, s) VALUES (?, ?, ?, ?)", String(it.id), it.l, now, hasS);
        queued += this.enqueue(headlineNote(it, it.l), it.l === "major" ? "i = 1" : "n = 1", [], 900, "high");
      }
      if (queued) await this.drain();
      return out({ queued });
    }
    // From the chat room: someone replied to / mentioned these members. {hlcs, name, text, id, mention}
    if (url.pathname === "/chat") {
      const hlcs = (Array.isArray(b.hlcs) ? b.hlcs : []).map(String).slice(0, 10);
      if (!hlcs.length) return out({ queued: 0 });
      const note = { title: `${String(b.name || "Someone").slice(0, 40)} ${b.mention ? "mentioned you" : "replied to you"}`, body: String(b.text || "").replace(/\s+/g, " ").slice(0, 160), tag: "c-" + (+b.id || 0), url: "chat", k: "r", ts: Date.now() };
      const queued = this.enqueue(note, `r = 1 AND hlc IN (${hlcs.map(() => "?").join(",")})`, hlcs, 3600, "high");
      if (queued) await this.drain();
      return out({ queued });
    }
    // A test notification to one device (the bell menu's "Send a test").
    if (url.pathname === "/test") {
      const ep = String(b.endpoint || ""), id = b64u(await crypto.subtle.digest("SHA-256", enc.encode(ep)));
      const sub = this.q("SELECT * FROM subs WHERE id = ?", id)[0];
      if (!sub) return out({ error: "not signed up" }, 404);
      const res = await this.sendOne(sub, { title: "MKT Flash notifications are on", body: "This is how Important headlines will look on this device.", tag: "test", url: "./", k: "t", ts: Date.now() }, 120, "high");
      return out({ ok: res });
    }
    return out({ error: "not found" }, 404);
  }

  enqueue(note, where, args, ttl, urgency) {
    const job = this.q("INSERT INTO jobs (body, ttl, urgency, at) VALUES (?, ?, ?, ?) RETURNING job", JSON.stringify(note), ttl, urgency, Date.now())[0].job;
    this.q(`INSERT INTO queue (sub, job) SELECT id, ? FROM subs WHERE ${where}`, job, ...args);
    const n = this.q("SELECT COUNT(*) AS n FROM queue WHERE job = ?", job)[0].n;
    if (!n) this.q("DELETE FROM jobs WHERE job = ?", job);
    return n;
  }

  async sendOne(sub, note, ttl, urgency) {
    try {
      const body = await encryptPayload(JSON.stringify(note), sub.p256, sub.auth);
      const res = await fetch(sub.ep, { method: "POST", body, signal: AbortSignal.timeout(10000), headers: {
        Authorization: await vapidHeader(sub.ep, await this.keys()), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream",
        TTL: String(ttl), Urgency: urgency } });
      if (res.status === 404 || res.status === 410) { this.q("DELETE FROM subs WHERE id = ?", sub.id); this.count("gone"); return false; } // the reader turned it off / uninstalled
      if (!res.ok) { this.count("failed"); this.meta("lastError", { at: new Date().toISOString(), status: res.status, host: new URL(sub.ep).hostname, text: (await res.text()).slice(0, 200) }); return false; }
      this.count("sent");
      return true;
    } catch (e) { this.count("failed"); this.meta("lastError", { at: new Date().toISOString(), error: String(e.message || e).slice(0, 200) }); return false; }
  }

  // Send up to BATCH waiting notifications; the rest continue in the next round (alarm) at once.
  async drain() {
    if (this.draining) return; this.draining = true;
    try {
      const rows = this.q(`SELECT q.q, q.job, s.id, s.ep, s.p256, s.auth, j.body, j.ttl, j.urgency, j.at FROM queue q JOIN subs s ON s.id = q.sub JOIN jobs j ON j.job = q.job ORDER BY q.q LIMIT ${BATCH}`);
      this.q("DELETE FROM queue WHERE sub NOT IN (SELECT id FROM subs)"); // devices removed meanwhile
      for (let i = 0; i < rows.length; i += AT_ONCE) {
        await Promise.all(rows.slice(i, i + AT_ONCE).map(r => {
          const left = Math.max(30, r.ttl - Math.round((Date.now() - r.at) / 1000));
          return this.sendOne(r, JSON.parse(r.body), left, r.urgency);
        }));
        this.q(`DELETE FROM queue WHERE q IN (${rows.slice(i, i + AT_ONCE).map(r => r.q).join(",")})`);
      }
      this.q("DELETE FROM jobs WHERE job NOT IN (SELECT DISTINCT job FROM queue)");
      if (this.q("SELECT 1 FROM queue LIMIT 1").length) await this.state.storage.setAlarm(Date.now() + 50);
    } finally { this.draining = false; }
  }
  async alarm() { await this.drain(); }
}
