// Site analytics (worker/stats.js): live count per page, daily totals, unique devices, peaks, where from.
// Node's SQLite stands in for the Durable Object's storage; fake sockets for the live count.
//   node test/check-stats.mjs
import { DatabaseSync } from "node:sqlite";
import { Stats, refName, istDay } from "../worker/stats.js";

let bad = 0;
const ok = (cond, msg) => { console.log(`${cond ? "OK  " : "FAIL"} ${msg}`); if (!cond) bad++; };

const db = new DatabaseSync(":memory:");
const sockets = [];
const state = {
  storage: { sql: { exec: (q, ...p) => { const st = db.prepare(q); const rows = /^\s*SELECT|RETURNING/i.test(q) ? st.all(...p) : (st.run(...p), []); return { toArray: () => rows }; } } },
  getWebSockets: tag => tag ? sockets.filter(s => s.tags.includes(tag)) : sockets,
  getTags: ws => ws.tags,
  getWebSocketAutoResponseTimestamp: ws => ws.ping ? new Date(ws.ping) : null,
  setWebSocketAutoResponse() {},
};
const S = new Stats(state, {});
const sent = [];
const sock = (page, t, ping = null, readyState = 1, f = null) => { const a = { t, f, s: "s" + sockets.length }; sockets.push({ tags: [page, "ip:1"], readyState, ping, deserializeAttachment: () => a, send: m => sent.push(m) }); };
const now = Date.parse("2026-12-20T06:00:00Z"); // 11:30 IST
const q = o => new URLSearchParams(o);
const D1 = "a".repeat(32), D2 = "b".repeat(32), D3 = "c".repeat(32);

// ---- names of sources ----
ok(refName("https://t.co") === "X" && refName("https://x.com") === "X" && refName("https://www.google.co.in") === "Google", "X and Google recognised");
ok(refName("android-app://com.whatsapp/") === "WhatsApp" && refName("https://l.facebook.com") === "Facebook" && refName("") === "Direct", "WhatsApp app, Facebook, direct");
ok(refName("https://mktflash.in") === null && refName("https://someblog.example") === "Other sites" && refName("notif") === "Notification", "own site isn't a source; unknown = Other sites");
ok(istDay(Date.parse("2026-12-19T19:00:00Z")) === "2026-12-20", "IST day starts at 18:30 UTC");

// ---- live now ----
sock("pib", now - 10e3); sock("pib", now - 400e3, now - 30e3); sock("pib", now - 400e3, now - 200e3); sock("mustread", now - 5e3); sock("mustread", now - 5e3, null, 3);
const live = S.live(now);
ok(live.pib === 2 && live.mustread === 1 && live.policy === 0 && live.home === 0, "live: fresh or recently pinged sockets count; silent 3+ min or closed don't");
ok(S.total(now) === 3, "site total = 3 different sockets (no device ids)");
// Owner, 20 Dec: "the exact number of people live". One browser (same device fingerprint) on the live feed, Insights
// and Policy counts once in the total, once on each page; a second browser with two live-feed tabs counts once too.
sock("home", now - 5e3, null, 1, "dev1"); sock("mustread", now - 5e3, null, 1, "dev1"); sock("policy", now - 5e3, null, 1, "dev1");
sock("home", now - 5e3, null, 1, "dev2"); sock("home", now - 5e3, null, 1, "dev2");
const live2 = S.live(now);
ok(live2.home === 2 && live2.mustread === 2 && live2.policy === 1, "per page: each browser once on each page it has open");
ok(S.total(now) === 5, "site total: 3 plain sockets + 2 browsers = 5 (a browser with many tabs/pages counts once)");
const realNow = Date.now; Date.now = () => now;
ok(S.tell() === 5 && sent.length === 9 && JSON.parse(sent[0]).type === "viewers" && JSON.parse(sent[0]).n === 5, "the total is sent to every open page");
ok(S.tell() === 5 && sent.length === 9, "nothing sent again while the total is unchanged");
S.tell(true); ok(sent.length === 18, "the minute send (safety net) goes to every page even when unchanged");
sent.length = 9;
ok(S.report().liveTotal === 5, "Console report carries the same total");
{ // a refresh: a new page joins while the total stays the same -> it still gets the number at once (20 Dec bug: "–")
  const got = [];
  globalThis.WebSocketPair = function () { const ws = { tags: null, readyState: 1, ping: null, a: null,
    serializeAttachment(x) { this.a = x; }, deserializeAttachment() { return this.a; }, send: m => got.push(m) }; return [{}, ws]; };
  state.acceptWebSocket = (ws, tags) => { ws.tags = tags; sockets.push(ws); };
  const R = globalThis.Response; globalThis.Response = class { constructor(b, o) { this.status = o?.status; } static json(x) { return x; } };
  sockets.splice(sockets.findIndex(x => x.tags[0] === "home" && x.deserializeAttachment().f === "dev2"), 1); // dev2's old tab closed
  await S.fetch(new Request("https://stats/ws?p=home&d=" + "ab".repeat(16), { headers: { Upgrade: "websocket" } }));
  globalThis.Response = R;
  ok(got.length === 1 && JSON.parse(got[0]).type === "viewers" && JSON.parse(got[0]).n >= 1, "a newly opened page is told the total at once, even if unchanged");
  clearTimeout(S.tellTimer); S.tellTimer = null;
}
Date.now = realNow;
sockets.splice(5); // back to the first five for the rest of the checks

// ---- hits ----
await S.hit(q({ p: "home", d: D1, m: "p", a: "0", r: "https://t.co" }), now);
await S.hit(q({ p: "pib", d: D1, m: "p", r: "" }), now + 1000);       // same device, other page
await S.hit(q({ p: "home", d: D1, m: "p" }), now + 2000);             // same device again
await S.hit(q({ p: "home", d: D2, m: "c", a: "1", r: "https://www.google.com" }), now);
await S.hit(q({ p: "home", d: D3, m: "c", o: "1" }), now);            // the owner: not counted
await S.hit(q({ p: "nope", d: D3 }), now);                            // unknown page
await S.hit(q({ p: "signals", d: "short" }), now);                    // bad device id: open counted only
let r = S.report(now + 5000), T = r.today;
ok(T.opens === 5 && T["open:home"] === 3 && T["open:pib"] === 1 && T["open:signals"] === 1, "page opens counted per page (owner + unknown page left out)");
ok(T.devices === 2 && T.phone === 1 && T.computer === 1 && T.app === 1, "devices counted once a day: 2 devices, 1 phone, 1 computer, 1 app");
ok(T["ref:X"] === 1 && T["ref:Google"] === 1 && !T["ref:Direct"], "where from = the device's first open of the day");
ok(T["pdev:home"] === 2 && T["pdev:pib"] === 1, "devices per page");
ok(T.new === 2, "both devices are new today");
ok(!JSON.stringify(db.prepare("SELECT * FROM seen").all()).includes(D1), "the device id itself is never stored (fingerprint only)");

// next day: D1 returns, a new D3 arrives
const next = now + 864e5;
await S.hit(q({ p: "home", d: D1, m: "p" }), next);
await S.hit(q({ p: "home", d: D3, m: "p" }), next);
r = S.report(next); T = r.today;
ok(T.devices === 2 && T.new === 1 && r.yesterday.devices === 2, "next day: 2 devices, 1 new (returning one isn't new); yesterday kept");
ok(r.week === 3 && r.month === 3, "7- and 30-day different devices = 3");

// ---- samples, peaks, chart ----
const s1 = S.sample(5, next);
ok(s1.total === 5 + 0 && s1.pages.home === 5, "sample: home from the hub");
sockets.length = 0; sock("pib", next); sock("chat", next);
S.sample(3, next + 60e3);
S.sample(null, next + 120e3);
r = S.report(next + 130e3); T = r.today;
ok(T.peak === 5 && T.peakAt === Math.floor(next / 60e3) * 60e3, "day's peak and its minute");
ok(T["peak:home"] === 5 && T["peak:pib"] === 1, "peak per page");
ok(r.chart.length >= 1 && r.chart[0][1] === 5, "chart: busiest minute per 10 minutes");
ok(r.days[0].day === "2026-12-21" && r.days[1].day === "2026-12-20" && r.since === "2026-12-20", "day-by-day list, newest first");
S.sample(0, next + 40 * 864e5);
ok(db.prepare("SELECT COUNT(*) AS n FROM samples").get().n >= 1, "samples survive");
S.prune(next + 40 * 864e5);
ok(db.prepare("SELECT COUNT(*) AS n FROM samples WHERE t < ?").get(next + 39 * 864e5).n === 0 && db.prepare("SELECT COUNT(*) AS n FROM seen").get().n === 0, "old samples and device fingerprints pruned");

// ---- events, most-read, speed, countries, hours, return rate ----
const db2 = new DatabaseSync(":memory:");
const st2 = { ...state, storage: { sql: { exec: (q, ...p) => { const st = db2.prepare(q); const rows = /^\s*SELECT|RETURNING/i.test(q) ? st.all(...p) : (st.run(...p), []); return { toArray: () => rows }; } } } };
const S2 = new Stats(st2, {});
const t0 = Date.parse("2026-12-20T04:00:00Z"); // 09:30 IST
await S2.hit(q({ p: "home", d: D1, m: "p", t: "1200", cc: "IN" }), t0);
await S2.hit(q({ p: "home", d: D2, m: "c", t: "7000", cc: "us", r: "notif" }), t0);
await S2.hit(q({ p: "home", d: D3, m: "c", t: "abc", cc: "" }), t0 + 3600e3);
for (let i = 0; i < 3; i++) S2.ev(q({ e: "read", p: "home", id: "h1", t: "RBI cuts rate", s: "Livemint" }), t0);
S2.ev(q({ e: "read", p: "home", id: "h2", t: "Sensex up", s: "ET" }), t0);
S2.ev(q({ e: "share", p: "home" }), t0); S2.ev(q({ e: "out", p: "pib" }), t0);
S2.ev(q({ e: "hack", p: "home" }), t0); S2.ev(q({ e: "share", p: "home", o: "1" }), t0);
let R = S2.report(t0 + 4000e3), U = R.today;
ok(R.top[0].id === "h1" && R.top[0].n === 3 && R.top[0].site === "Livemint" && R.top.length === 2, "most-read headlines today, with source");
ok(U["site:Livemint"] === 3 && U["site:ET"] === 1, "most-read sources");
ok(U["ev:share"] === 1 && U["ev:out"] === 1 && U["out:pib"] === 1 && !U["ev:hack"], "feature use: allowed names only, owner left out");
ok(U["spd:1500"] === 1 && U["spd:8000"] === 1 && Object.keys(U).filter(k => k.startsWith("spd:")).length === 2, "speed buckets (bad value ignored)");
ok(U["cty:IN"] === 1 && U["cty:US"] === 1 && U["cty:??"] === 1, "countries per device, unknown kept as ??");
ok(U["hr:9"] === 2 && U["hr:10"] === 1, "opens by IST hour");
ok(U["ev:notif"] === 1, "opens from a phone notification");
await S2.hit(q({ p: "home", d: D1, m: "p" }), t0 + 864e5);      // D1 back next day
await S2.hit(q({ p: "pib", d: D2, m: "c" }), t0 + 3 * 864e5);   // D2 back on day 3
R = S2.report(t0 + 9 * 864e5);
const d20 = R.days.find(d => d.day === "2026-12-20");
ok(d20.cohort === 3 && d20.back1 === 1 && d20.back7 === 2 && d20.b7done, "return rate: 3 new, 1 back next day, 2 within 7 days");

console.log(bad ? `\n${bad} FAILED` : "\nAll stats checks passed");
process.exit(bad ? 1 : 0);
