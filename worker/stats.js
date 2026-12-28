// Site analytics for the owner's Console (20 Dec, owner: "how many people are on the site, every page,
// and lots more analytics like that"). Totals only: nothing here can tell who a reader is.
//
// One small Durable Object "Stats" (binding STATS, migration v7, near India). It never touches the hub.
//  - Live now: every side page (Archive, Notebook, Chat, Policy, PIB, Insights, Signals, Paper) keeps one
//    sleeping WebSocket here (/ws?p=<page>), tagged with its page. A page pings every 60 s (answered without
//    waking this object); a socket with no ping for ALIVE_MS (phone asleep, tab frozen) no longer counts.
//    Since Worker code 142 (owner, 20 Dec: "the exact number of people live on the website") the live feed
//    (home) is connected here too, a few seconds after its headlines show. Each socket carries a short
//    fingerprint of the browser's device id, so a browser with several tabs/pages open counts ONCE in the
//    site total (`total()`); per page, a browser counts once on each page it has open. The total is sent to
//    every open page as {"type":"viewers","n"} ~1 s after anyone joins or leaves (5 s / 12 s with big crowds)
//    and after each minute sample (sockets that went silent drop off then). The hub no longer counts for readers.
//  - Every minute the timer stores one sample {home, pages…} (samples table, 30 days): the 24-hour chart
//    and each day's peak.
//  - Each page open sends one "hit" (the side pages' first connection carries it; home sends GET /live/hit
//    a few seconds after headlines load): page, a random anonymous device id the browser made itself
//    (localStorage "mktDev"; stored here only as a short SHA-256 fingerprint), phone or computer, installed
//    app or browser, and where the visit came from (only the referring site's name, e.g. "X", "Google").
//    Devices with the Console key (the owner) send no hits, so the daily numbers are readers only.
//  Daily counters (IST day): opens, open:<page>, devices, new (first time ever), phone, computer, app,
//  ref:<name>, pdev:<page> (devices that opened that page), peak, peak:<page>, peakAt.

//  Visits from rented servers (28 Dec, owner; worker/servers.js) are kept apart: bot (page opens), botpage:<page>, botcty:<CC>,
//  botnet:<network>. They never reach the readers' numbers, the live count or the most-read lists.

import { backupRead } from "./backup.js";
import { calledItself } from "./servers.js";
export const STATS_PAGES = ["home", "archive", "notebook", "chat", "policy", "pib", "mustread", "signals", "paper", "radar"];
const ALIVE_MS = 150e3;          // no ping for 2.5 minutes = not on the page any more
const SAMPLE_DAYS = 30;          // minute samples kept
const SEEN_DAYS = 35;            // device fingerprints per day kept (for 7- and 30-day unique devices)
const DEV_DAYS = 400;            // "seen before?" memory for new vs returning devices
const MAX_PER_IP = 250;          // like the hub's live connections (mobile networks share addresses)
// Scraping guard (21 Dec, owner): requests for the bulk data (Archive, PIB, Insights, Paper, Signals) are
// counted per address per IST day, so the Console can show "heavy users" and the Worker can cap the Archive.
// The address itself is never stored: only a short SHA-256 tag, the country and the network's name.
export const GUARD_KINDS = ["archive", "pib", "reads", "paper", "alt", "sync", "capped", "refused", "human", "asked", "server"]; // asked = got the "are you human" box and hasn't passed it; server = next box due (serverGate); // sync = new sync codes made (worker/sync.js)
const GUARD_DAYS = 7;            // heavy-user counts kept
const NAME_FROM = 500;           // the name a browser gives itself is kept only for rented servers and addresses with this many requests in a day

const IST = 5.5 * 3600e3;
export const istDay = t => new Date(t + IST).toISOString().slice(0, 10);
const dayBefore = (day, n) => istDay(Date.parse(day + "T12:00:00Z") - IST - n * 864e5);

// Where a visit came from: only a short name, never the full address.
const REFS = [
  [/(^|\.)t\.co$|(^|\.)x\.com$|twitter\.com$/, "X"], [/(^|\.)google\.|googlequicksearchbox/, "Google"], [/whatsapp/, "WhatsApp"],
  [/(^|\.)facebook\.com$|(^|\.)fb\.(com|me)$|com\.facebook/, "Facebook"], [/instagram/, "Instagram"], [/linkedin|lnkd\.in/, "LinkedIn"],
  [/(^|\.)t\.me$|telegram/, "Telegram"], [/reddit/, "Reddit"], [/(^|\.)bing\.com$/, "Bing"], [/duckduckgo/, "DuckDuckGo"],
  [/youtube|youtu\.be/, "YouTube"], [/(^|\.)github\.com$/, "GitHub"], [/chatgpt|openai|perplexity|claude\.ai/, "AI assistants"],
];
export function refName(r) {
  r = String(r || "").toLowerCase().slice(0, 200);
  if (!r) return "Direct";
  if (r === "notif") return "Notification";
  let host = r;
  try { host = new URL(r).host || r; } catch {}
  if (/(^|\.)mktflash\.in$|vedansh-hub\.github\.io/.test(host)) return null; // our own pages: not a source
  for (const [re, name] of REFS) if (re.test(host)) return name;
  return "Other sites";
}

// Things readers do (GET /ev?e=…): only these names are counted.
export const EVENTS = ["read", "share", "save", "unsave", "search", "imp1", "imp2", "out", "install"];
// Time from opening the live feed to the first headlines on screen, in buckets (ms upper bounds).
export const SPEED = [500, 1000, 1500, 2000, 3000, 4000, 6000, 8000, 12000, 20000, 60000];
const istHour = t => new Date(t + IST).getUTCHours();

async function ipTag(ip) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("mktflash-guard:" + ip));
  return [...new Uint8Array(b).slice(0, 6)].map(x => x.toString(16).padStart(2, "0")).join("");
}

async function fingerprint(d) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("mktflash-stats:" + d));
  return [...new Uint8Array(b).slice(0, 8)].map(x => x.toString(16).padStart(2, "0")).join("");
}

export class Stats {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.sql = state.storage.sql;
    try { state.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong")); } catch {}
    this.sql.exec("CREATE TABLE IF NOT EXISTS samples (t INTEGER PRIMARY KEY, total INTEGER, j TEXT)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS daily (day TEXT, k TEXT, n INTEGER, PRIMARY KEY (day, k))");
    this.sql.exec("CREATE TABLE IF NOT EXISTS seen (day TEXT, d TEXT, PRIMARY KEY (day, d))");
    this.sql.exec("CREATE TABLE IF NOT EXISTS devs (d TEXT PRIMARY KEY, first TEXT, last TEXT)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS hl (day TEXT, id TEXT, title TEXT, site TEXT, n INTEGER, PRIMARY KEY (day, id))");
    this.sql.exec("CREATE TABLE IF NOT EXISTS guard (day TEXT, h TEXT, k TEXT, n INTEGER, cc TEXT, net TEXT, PRIMARY KEY (day, h, k))");
    this.sql.exec("CREATE TABLE IF NOT EXISTS guard_who (day TEXT, h TEXT, ua TEXT, srv INTEGER, PRIMARY KEY (day, h))");
  }
  rows(q, ...p) { return this.sql.exec(q, ...p).toArray(); }
  add(day, k, n = 1) { this.sql.exec("INSERT INTO daily (day, k, n) VALUES (?, ?, ?) ON CONFLICT(day, k) DO UPDATE SET n = n + excluded.n", day, k, n); }
  max(day, k, n) { this.sql.exec("INSERT INTO daily (day, k, n) VALUES (?, ?, ?) ON CONFLICT(day, k) DO UPDATE SET n = MAX(n, excluded.n)", day, k, n); }

  // Who is here now: sockets that pinged recently. Per page = different browsers on that page;
  // total = different browsers anywhere on the site (a browser on three pages counts once).
  alive(now = Date.now()) {
    const out = [];
    for (const ws of this.state.getWebSockets()) {
      if (ws.readyState !== 1) continue;
      let last = 0, a = null;
      try { a = ws.deserializeAttachment(); } catch {}
      try { last = this.state.getWebSocketAutoResponseTimestamp(ws)?.getTime() || 0; } catch {}
      if (!last) last = a?.t || 0;
      if (now - last >= ALIVE_MS) continue;
      if (a?.b) continue; // a rented server, not a reader
      let p = a?.p;
      if (!p) try { p = this.state.getTags(ws).find(t => STATS_PAGES.includes(t)); } catch {}
      if (p) out.push({ p, who: a?.f || a?.s || Math.random() });
    }
    return out;
  }
  live(now = Date.now()) {
    const per = Object.fromEntries(STATS_PAGES.map(p => [p, new Set()]));
    for (const x of this.alive(now)) per[x.p].add(x.who);
    return Object.fromEntries(STATS_PAGES.map(p => [p, per[p].size]));
  }
  total(now = Date.now()) { return new Set(this.alive(now).map(x => x.who)).size; }

  // Tell every open page the site total. Bundled: every 1 s (<200), 5 s (<2,000), else 12 s, like the hub did.
  tellSoon() {
    if (this.tellTimer) return;
    const n = this.lastTold || 0;
    this.tellTimer = setTimeout(() => { this.tellTimer = null; this.tell(); }, n < 200 ? 1000 : n < 2000 ? 5000 : 12000);
  }
  tell(force = false) {
    const n = this.total();
    if (!force && n === this.lastTold) return n;
    this.lastTold = n;
    const msg = JSON.stringify({ type: "viewers", n });
    for (const ws of this.state.getWebSockets()) { try { if (ws.readyState === 1) ws.send(msg); } catch {} }
    return n;
  }

  // One page open (see the top of this file). q = URLSearchParams-like.
  async hit(q, now = Date.now()) {
    const p = q.get("p");
    if (!STATS_PAGES.includes(p) || q.get("o") === "1") return false;
    const day = istDay(now);
    if (q.get("b") === "1") {
      this.add(day, "bot"); this.add(day, "botpage:" + p);
      this.add(day, "botcty:" + ((/^[A-Z]{2}$/.exec(q.get("cc") || "") || ["??"])[0]));
      this.add(day, "botnet:" + (String(q.get("net") || "").slice(0, 60) || "??"));
      return true;
    }
    this.add(day, "opens");
    this.add(day, "open:" + p);
    this.add(day, "hr:" + istHour(now));
    const t = +q.get("t");
    if (p === "home" && t > 0 && t < 600e3) this.add(day, "spd:" + (SPEED.find(b => t <= b) || "more"));
    if (q.get("r") === "notif") this.add(day, "ev:notif");
    const d = q.get("d") || "";
    if (!/^[0-9a-f]{16,64}$/.test(d)) return true;
    const fp = await fingerprint(d);
    if (this.rows("INSERT INTO seen (day, d) VALUES (?, ?) ON CONFLICT DO NOTHING RETURNING d", day, fp + ":" + p).length) this.add(day, "pdev:" + p);
    if (!this.rows("INSERT INTO seen (day, d) VALUES (?, ?) ON CONFLICT DO NOTHING RETURNING d", day, fp).length) return true; // already counted today
    this.add(day, "devices");
    this.add(day, q.get("m") === "p" ? "phone" : "computer");
    if (q.get("a") === "1") this.add(day, "app");
    const cc = (q.get("cc") || "").toUpperCase();
    this.add(day, "cty:" + (/^[A-Z]{2}$/.test(cc) && cc !== "XX" && cc !== "T1" ? cc : "??"));
    const ref = refName(q.get("r"));
    this.add(day, "ref:" + (ref || "Direct"));
    const first = this.rows("INSERT INTO devs (d, first, last) VALUES (?, ?, ?) ON CONFLICT(d) DO UPDATE SET last = excluded.last RETURNING first", fp, day, day)[0]?.first;
    if (first === day) this.add(day, "new");
    return true;
  }

  // Something a reader did (EVENTS). "read" also counts the headline and its source.
  ev(q, now = Date.now()) {
    const e = q.get("e"), p = q.get("p");
    if (!EVENTS.includes(e) || !STATS_PAGES.includes(p) || q.get("o") === "1" || q.get("b") === "1") return false;
    const day = istDay(now);
    this.add(day, "ev:" + e);
    if (e === "out") this.add(day, "out:" + p);
    if (e === "read") {
      const id = String(q.get("id") || "").slice(0, 120), title = String(q.get("t") || "").slice(0, 220), site = String(q.get("s") || "").slice(0, 40);
      if (site) this.add(day, "site:" + site);
      if (id && title) this.sql.exec("INSERT INTO hl (day, id, title, site, n) VALUES (?, ?, ?, ?, 1) ON CONFLICT(day, id) DO UPDATE SET n = n + 1", day, id, title, site);
    }
    return true;
  }

  // The timer's minute sample: home = the hub's count of live-feed readers (null if the hub didn't answer).
  sample(home, now = Date.now()) {
    const t = Math.floor(now / 60e3) * 60e3, day = istDay(now);
    const pages = this.live(now);
    if (home != null && home >= 0 && !pages.home) pages.home = home | 0; // old: the hub's count (before code 142)
    const total = this.total(now) || (home != null && home >= 0 ? home | 0 : 0);
    this.sql.exec("INSERT OR REPLACE INTO samples (t, total, j) VALUES (?, ?, ?)", t, total, JSON.stringify(pages));
    const before = this.rows("SELECT n FROM daily WHERE day = ? AND k = 'peak'", day)[0]?.n ?? -1;
    if (total > before) { this.max(day, "peak", total); this.sql.exec("INSERT OR REPLACE INTO daily (day, k, n) VALUES (?, 'peakAt', ?)", day, t); }
    for (const [p, n] of Object.entries(pages)) if (n) this.max(day, "peak:" + p, n);
    if (new Date(now).getUTCMinutes() === 17) this.prune(now); // once an hour
    return { total, pages };
  }
  prune(now = Date.now()) {
    const day = istDay(now);
    this.sql.exec("DELETE FROM samples WHERE t < ?", now - SAMPLE_DAYS * 864e5);
    this.sql.exec("DELETE FROM seen WHERE day < ?", dayBefore(day, SEEN_DAYS));
    this.sql.exec("DELETE FROM devs WHERE last < ?", dayBefore(day, DEV_DAYS));
    this.sql.exec("DELETE FROM daily WHERE day < ?", dayBefore(day, 800));
    this.sql.exec("DELETE FROM hl WHERE day < ?", dayBefore(day, 35));
    this.sql.exec("DELETE FROM guard WHERE day < ?", dayBefore(day, GUARD_DAYS));
    this.sql.exec("DELETE FROM guard_who WHERE day < ?", dayBefore(day, GUARD_DAYS));
  }

  // One bulk-data request from an address (kind = archive/pib/reads/paper/alt, or capped/refused).
  // Answers today's count for that address and kind (the Worker caps the Archive with it).
  async guard(ip, kind, cc, net, now = Date.now(), ua = "", srv = false) {
    if (!GUARD_KINDS.includes(kind)) return 0;
    const day = istDay(now), h = await ipTag(ip || "unknown");
    this.sql.exec(`INSERT INTO guard (day, h, k, n, cc, net) VALUES (?, ?, ?, 1, ?, ?)
      ON CONFLICT (day, h, k) DO UPDATE SET n = n + 1`, day, h, kind, String(cc || "").slice(0, 2), String(net || "").slice(0, 60));
    const n = this.rows("SELECT n FROM guard WHERE day = ? AND h = ? AND k = ?", day, h, kind)[0]?.n || 0;
    if (kind !== "sync" && (srv || n >= NAME_FROM)) this.who(day, h, ua, srv);
    return n;
  }
  who(day, h, ua, srv) {
    this.sql.exec(`INSERT INTO guard_who (day, h, ua, srv) VALUES (?, ?, ?, ?) ON CONFLICT (day, h) DO UPDATE SET ua = excluded.ua, srv = MAX(srv, excluded.srv)
      WHERE ua <> excluded.ua OR srv < excluded.srv`, day, h, calledItself(ua), srv ? 1 : 0);
  }
  // "Asked" counts boxes nobody has passed yet: one more when it's shown, one less when it's passed.
  passedBox(day, h) { this.sql.exec("UPDATE guard SET n = MAX(0, n - 1) WHERE day = ? AND h = ? AND k = 'asked'", day, h); }
  // A rented server (28 Dec, owner): the box before the first answer, then again after every `step` requests.
  async serverGate(ip, step, passed, cc, net, ua, now = Date.now()) {
    const day = istDay(now), h = await ipTag(ip || "unknown");
    const used = this.rows("SELECT SUM(n) AS n FROM guard WHERE day = ? AND h = ? AND k IN ('archive', 'pib', 'reads', 'alt')", day, h)[0]?.n || 0;
    const until = this.rows("SELECT n FROM guard WHERE day = ? AND h = ? AND k = 'server'", day, h)[0]?.n || 0; // the next box is due at this many
    if (used < until) return "ok";
    if (!passed) { await this.guard(ip, "asked", cc, net, now, ua, true); return "human"; }
    this.sql.exec("INSERT OR REPLACE INTO guard (day, h, k, n, cc, net) VALUES (?, ?, 'server', ?, '', '')", day, h, used + step);
    this.passedBox(day, h);
    return "ok";
  }
  // The Archive's daily allowance for one home (26 Dec, owner): `step` requests, then "are you human"; each passed check
  // gives `step` more, up to `max`. step 0 = no check. Refused requests don't use up the allowance.
  // Answers "ok", "human" (show the box) or "capped" (tomorrow again).
  async archiveGate(ip, step, max, passed, cc, net, now = Date.now()) {
    const day = istDay(now), h = await ipTag(ip || "unknown");
    const n = k => this.rows("SELECT n FROM guard WHERE day = ? AND h = ? AND k = ?", day, h, k)[0]?.n || 0;
    const used = n("archive");
    if (used >= max) { await this.guard(ip, "capped", cc, net, now); return "capped"; }
    if (step && used >= step * (1 + n("human"))) {
      if (!passed) { await this.guard(ip, "asked", cc, net, now); return "human"; }
      this.passedBox(day, h);
      this.sql.exec("INSERT OR REPLACE INTO guard (day, h, k, n, cc, net) VALUES (?, ?, 'human', ?, '', '')", day, h, Math.floor(used / step)); // the next `step` from here
    }
    await this.guard(ip, "archive", cc, net, now);
    return "ok";
  }
  // Today's busiest addresses (by tag), most requests first.
  heavy(day, limit = 15) {
    const by = new Map();
    for (const r of this.rows("SELECT h, k, n, cc, net FROM guard WHERE day = ?", day)) {
      if (r.k === "sync" || r.k === "human" || r.k === "server") continue; // turning sync on / a passed check: not bulk use
      if (!by.has(r.h)) by.set(r.h, { h: r.h, cc: r.cc, net: r.net, total: 0, k: {} });
      const x = by.get(r.h); x.k[r.k] = r.n;
      if (r.k === "capped" || r.k === "refused" || r.k === "asked") x.away = (x.away || 0) + r.n; else x.total += r.n;
      if (!x.net && r.net) x.net = r.net;
    }
    for (const r of this.rows("SELECT h, ua, srv FROM guard_who WHERE day = ?", day)) { const x = by.get(r.h); if (x) { x.ua = r.ua; x.srv = r.srv; } }
    return [...by.values()].sort((a, b) => b.total + (b.away || 0) - a.total - (a.away || 0)).slice(0, limit);
  }

  // Everything the Console's "Visitors" section shows, in one answer.
  report(now = Date.now()) {
    const day = istDay(now);
    const dayObj = d => Object.fromEntries(this.rows("SELECT k, n FROM daily WHERE day = ?", d).map(r => [r.k, r.n]));
    const today = dayObj(day), yesterday = dayObj(dayBefore(day, 1));
    const uniq = n => this.rows("SELECT COUNT(DISTINCT d) AS n FROM seen WHERE day >= ? AND d NOT LIKE '%:%'", dayBefore(day, n - 1))[0]?.n || 0;
    // Last 24 hours in 10-minute steps (the busiest minute of each step), for the chart.
    const since = now - 24 * 3600e3, buckets = new Map();
    for (const r of this.rows("SELECT t, total, j FROM samples WHERE t >= ? ORDER BY t", since)) {
      const b = Math.floor(r.t / 600e3) * 600e3, cur = buckets.get(b);
      if (!cur || r.total > cur[1]) buckets.set(b, [b, r.total, JSON.parse(r.j || "{}").home ?? null]);
    }
    const daysRows = this.rows("SELECT day, k, n FROM daily WHERE day >= ? AND k IN ('devices','new','opens','peak','app','phone','bot') ORDER BY day DESC", dayBefore(day, 89));
    const days = new Map();
    for (const r of daysRows) { if (!days.has(r.day)) days.set(r.day, { day: r.day }); days.get(r.day)[r.k] = r.n; }
    // Return rate: of the devices first seen on a day, how many came back the next day / within 7 days.
    for (const d of days.values()) {
      if (d.day >= day || d.day < dayBefore(day, SEEN_DAYS - 8)) continue;
      const r = this.rows(`SELECT COUNT(*) AS n, SUM(EXISTS (SELECT 1 FROM seen s WHERE s.d = v.d AND s.day = ?)) AS b1,
        SUM(EXISTS (SELECT 1 FROM seen s WHERE s.d = v.d AND s.day > ? AND s.day <= ?)) AS b7 FROM devs v WHERE v.first = ?`,
        dayBefore(d.day, -1), d.day, dayBefore(d.day, -7), d.day)[0] || {};
      if (r.n) { d.back1 = r.b1 || 0; d.back7 = r.b7 || 0; d.cohort = r.n; d.b7done = d.day <= dayBefore(day, 7); }
    }
    const top = this.rows("SELECT id, title, site, n FROM hl WHERE day = ? ORDER BY n DESC, rowid LIMIT 20", day);
    const first = this.rows("SELECT MIN(day) AS d FROM daily")[0]?.d || null;
    return { at: now, day, live: this.live(now), liveTotal: this.total(now), today, yesterday, week: uniq(7), month: uniq(30), chart: [...buckets.values()], days: [...days.values()], top, since: first, heavy: this.heavy(day), heavyBefore: this.heavy(dayBefore(day, 1), 5) };
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/ws") {
      if (request.headers.get("Upgrade") !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
      const p = url.searchParams.get("p");
      if (!STATS_PAGES.includes(p)) return new Response("unknown page", { status: 400 });
      const ip = "ip:" + (request.headers.get("CF-Connecting-IP") || "unknown");
      if (this.state.getWebSockets(ip).length >= MAX_PER_IP) return new Response("too many connections from this address", { status: 429 });
      const pair = new WebSocketPair();
      this.state.acceptWebSocket(pair[1], [p, ip]);
      const d = url.searchParams.get("d") || "";
      // f = short fingerprint of the browser's device id (never the id itself); s = this socket only (no id sent).
      pair[1].serializeAttachment({ t: Date.now(), p, b: url.searchParams.get("b") === "1" ? 1 : 0, f: /^[0-9a-f]{16,64}$/.test(d) ? await fingerprint(d) : null, s: crypto.randomUUID().slice(0, 8) });
      if (url.searchParams.get("h") === "1") await this.hit(url.searchParams);
      // The new page gets the number at once: tell() only sends when the total CHANGES, so a refresh
      // (old socket gone, new one in, total the same) would otherwise leave it on "–" (owner, 20 Dec).
      try { pair[1].send(JSON.stringify({ type: "viewers", n: this.total() })); } catch {}
      this.tellSoon();
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    if (url.pathname === "/hit") { await this.hit(url.searchParams); return new Response(null, { status: 204 }); }
    if (url.pathname === "/ev") { this.ev(url.searchParams); return new Response(null, { status: 204 }); }
    if (url.pathname === "/sample" && request.method === "POST") {
      let b = {}; try { b = await request.json(); } catch {}
      const r = this.sample(b.home ?? null);
      this.tell(true); // every minute: the number goes to EVERY open page even if unchanged (owner: fixed interval, safety net); silent sockets (phone asleep) drop off here
      return Response.json(r);
    }
    if (url.pathname === "/archive-gate" && request.method === "POST") {
      const p = url.searchParams;
      return Response.json({ say: await this.archiveGate(request.headers.get("CF-Connecting-IP"), +p.get("step") || 0, +p.get("max") || 300, p.get("passed") === "1", p.get("cc"), p.get("net")) });
    }
    if (url.pathname === "/server-gate" && request.method === "POST") {
      const p = url.searchParams;
      return Response.json({ say: await this.serverGate(request.headers.get("CF-Connecting-IP"), +p.get("step") || 200, p.get("passed") === "1", p.get("cc"), p.get("net"), request.headers.get("User-Agent") || "") });
    }
    if (url.pathname === "/guard" && request.method === "POST") {
      const n = await this.guard(request.headers.get("CF-Connecting-IP"), url.searchParams.get("k"), url.searchParams.get("cc"), url.searchParams.get("net"), Date.now(), request.headers.get("User-Agent") || "", url.searchParams.get("srv") === "1");
      return Response.json({ n });
    }
    if (url.pathname === "/backup" && request.method === "POST") return Response.json(await backupRead((q, ...p) => this.sql.exec(q, ...p).toArray(), await request.json())); // only our own timer gets here
    if (url.pathname === "/report") return Response.json(this.report());
    return new Response("not here", { status: 404 });
  }
  // Pages only ever send "ping" (answered automatically). Anything else = close.
  webSocketMessage(ws) { try { ws.close(1008, "nothing to say"); } catch {} }
  webSocketClose(ws, code) { try { ws.close(code, "bye"); } catch {} this.tellSoon(); }
  webSocketError() { this.tellSoon(); }
}
