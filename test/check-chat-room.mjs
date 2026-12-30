// The chat room (worker/chat.js ChatRoom + checkPost), with stand-ins for Cloudflare's parts:
// Node's SQLite for the room's database and for the archive (D1), and fake live connections.
//   node test/check-chat-room.mjs
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import { ChatRoom, checkPost, linkVariants, cleanText } from "../worker/chat.js";

let bad = 0;
const ok = (cond, msg) => { console.log(`${cond ? "OK  " : "FAIL"} ${msg}`); if (!cond) bad++; };

// The archive with two feed articles.
const arch = new DatabaseSync(":memory:");
arch.exec("CREATE TABLE items (id TEXT PRIMARY KEY, published TEXT NOT NULL, json TEXT NOT NULL, text TEXT NOT NULL)");
const put = it => arch.prepare("INSERT INTO items VALUES (?, ?, ?, '')").run(it.id, it.published, JSON.stringify(it));
put({ id: "a1", published: "2026-12-18T05:00:00Z", title: "Sensex jumps 800 points as FIIs return", site: "Livemint", link: "https://www.livemint.com/market/sensex-jumps-800-11734.html" });
put({ id: "a2", published: "2026-12-18T06:00:00Z", title: "Films that defined 2026", site: "NDTV Profit", link: "https://www.ndtvprofit.com/entertainment/films-2026-12472074#publisher=newsstand" });
const db = { all: async (q, ...p) => arch.prepare(q).all(...p), batch: async s => s.map(([q, p]) => ({ meta: { changes: Number(arch.prepare(q).run(...p).changes) } })) };

// ---- the message rules ----
ok(cleanText("  hi \u202e there\n\n\n\nok ") === "hi there\n\nok", "text is tidied (hidden characters, blank lines)");
ok(linkVariants("https://www.ndtvprofit.com/entertainment/films-2026-12472074").includes("https://www.ndtvprofit.com/entertainment/films-2026-12472074#publisher=newsstand"), "link spellings include the feed's #publisher form");
let c = await checkPost("Big day! https://www.livemint.com/market/sensex-jumps-800-11734.html", db);
ok(c.link?.title === "Sensex jumps 800 points as FIIs return" && c.text === "Big day!", "a feed article link becomes a headline card");
c = await checkPost("www.livemint.com/market/sensex-jumps-800-11734.html?utm=x", db);
ok(c.link?.site === "Livemint" && c.text === "", "…also typed without https:// and with tracking bits");
c = await checkPost("https://www.ndtvprofit.com/entertainment/films-2026-12472074", db);
ok(!!c.link, "…and NDTV links without #publisher");
// ---- our own pages (chatlinks.js): found in our data, titled by us ----
arch.exec(`CREATE TABLE pib (id INTEGER PRIMARY KEY, day TEXT, title TEXT, ministry TEXT, ai TEXT); INSERT INTO pib VALUES (2208123, '2026-12-24', 'Cabinet approves container scheme', 'PMO', '{"r":1,"s":"Ten thousand crore for containers."}'), (2208124, '2026-12-24', 'Minister greets', 'PMO', '{"r":0,"s":"x"}');
  CREATE TABLE pib_brief (day TEXT PRIMARY KEY, b TEXT, n INTEGER, at TEXT); INSERT INTO pib_brief VALUES ('2026-12-24', '["Containers: a scheme","Steel: a duty"]', 5, '');
  CREATE TABLE reads (id TEXT, site TEXT, title TEXT, link TEXT, day TEXT, state TEXT, score REAL, own INTEGER, bul TEXT);
  INSERT INTO reads VALUES ('r1', 'Mint', 'Why copper matters', 'https://www.livemint.com/opinion/copper-1.html', '2026-12-24', 'done', 7.5, NULL, '["Copper is short.","Mines take years."]'), ('r2', 'Mint', 'A weak one', 'https://www.livemint.com/opinion/weak-2.html', '2026-12-24', 'done', 4, NULL, NULL), ('r3', 'Mint', 'Hidden by the owner', 'https://www.livemint.com/opinion/hid-3.html', '2026-12-24', 'done', 9, 0, NULL);
  CREATE TABLE alt (series TEXT, period TEXT, value REAL, at TEXT); INSERT INTO alt VALUES ('gst', '2026-10', 1.9, ''), ('gst', '2026-11', 1.957, '');
  CREATE TABLE meta (k TEXT, v TEXT); INSERT INTO meta VALUES ('alt_pulse', '{"head":"Factories hum, exports cool","line":"Output rose."}');`);
const hi = JSON.parse(fs.readFileSync(new URL("../docs/policy-highlights.json", import.meta.url), "utf8"));
const P = JSON.parse(fs.readFileSync(new URL("../docs/policy.json", import.meta.url), "utf8")), own = { policyData: async () => ({ ...P, hi }) };
const linkOf = async t => (await checkPost(t, db, own)).link;
let l = await linkOf("https://www.pib.gov.in/PressReleasePage.aspx?PRID=2208123");
ok(l?.title === "Cabinet approves container scheme" && l.site === "PIB · 24 Dec 2026" && l.url.endsWith("PRID=2208123"), "a PIB release becomes a card");
ok(l.s === "Ten thousand crore for containers." && l.l === "hot" && !(await linkOf("https://www.pib.gov.in/PressReleasePage.aspx?PRID=2208124")).s, "an Important release brings its Highlights, others none");
put({ id: "a3", published: "2026-12-18T07:00:00Z", title: "Rates cut", site: "Mint", link: "https://x.in/rates", ai: { l: "notable", s: "The RBI cut rates.", sv: 3 } }); put({ id: "a4", published: "2026-12-18T07:00:00Z", title: "Plain", site: "Mint", link: "https://x.in/plain", ai: { l: "normal", s: "no", sv: 3 } });
{ const a = await linkOf("https://x.in/rates"), b = await linkOf("https://x.in/plain"); ok(a.s === "The RBI cut rates." && a.l === "soft" && !b.s && !b.l, "a Notable headline brings its Highlights, a plain one none"); }
ok(!await linkOf("https://www.pib.gov.in/PressReleasePage.aspx?PRID=999999") && !await linkOf("https://www.pib.gov.in/other.aspx"), "an unknown release or another PIB page is held");
l = await linkOf("https://mktflash.in/pib?d=2026-12-24#brief"); ok(/24 Dec 2026/.test(l?.title) && l.url === "https://mktflash.in/pib?d=2026-12-24#brief" && l.s === "• Containers: a scheme\n• Steel: a duty", "the day's PIB brief");
ok(!await linkOf("https://mktflash.in/pib?d=2026-01-01#brief"), "a day without a brief is held");
arch.prepare("INSERT INTO pib_brief VALUES ('2026-12-23', ?, 14, '')").run(JSON.stringify(Array.from({ length: 14 }, (_, i) => `Point ${i + 1}: ${"a long sentence with figures ".repeat(10)}`)));
l = await linkOf("https://mktflash.in/pib?d=2026-12-23#brief"); ok(l.s.split("\n").length === 14, "a long brief: all 14 points, nothing cut");
l = await linkOf("Read this https://www.livemint.com/opinion/copper-1.html?utm=x"); ok(l?.title === "Why copper matters" && l.site === "Insights · Mint" && l.s === "• Copper is short.\n• Mines take years.", "an Insights pick with its key points");
put({ id: "a5", published: "2026-12-18T07:00:00Z", title: "Why copper matters", site: "Livemint", link: "https://www.livemint.com/opinion/copper-1.html" });
l = await linkOf("https://www.livemint.com/opinion/copper-1.html"); ok(l.site === "Livemint" && l.s?.startsWith("• Copper"), "on the feed too, without Highlights: the key points come along");
ok(!await linkOf("https://www.livemint.com/opinion/weak-2.html") && !await linkOf("https://www.livemint.com/opinion/hid-3.html"), "pieces not shown on Insights are held");
l = await linkOf("https://mktflash.in/signals#gst"); ok(l?.title === "GST collections (gross): 1.96 ₹ lakh crore" && l.site === "Signals · Nov 2026", "a signal, with its latest figure " + l?.title);
ok((await linkOf("https://mktflash.in/signals"))?.title === "Factories hum, exports cool", "the economy pulse");
{ // every entry the Policy page can share, exactly as it writes the link; and nothing made up
  const plain = s => String(s ?? "").replace(/\*\*/g, "").replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?![*\w])/g, "$1$2"), ref = (n, p) => (p ? plain(p) + " › " : "") + plain(n).replace(/^[—–]\s*/, "").replace(/\s+/g, " ").trim();
  let n = 0, texts = 0; const lost = [];
  for (const s of P.sections) if (!["0", "8", "9"].includes(s.n)) for (const b of s.blocks) for (const r of b.rows || []) {
    const key = ref(r.c[0], s.n === "10" ? "" : r.p), url = "https://mktflash.in/policy#p=" + encodeURIComponent(key).replace(/['()]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase());
    const c = await checkPost("look " + url, db, own); n++; if (c.link?.s) texts++; if (c.link?.url !== url || c.text !== "look") lost.push(key);
  }
  ok(n > 300 && !lost.length && texts > 100, // on the day of a new monthly file the changed ones still wait for their texts
     `all ${n} policy entries become cards, ${texts} with Highlights ${lost.slice(0, 3)}`);
}
ok(!await linkOf("https://mktflash.in/policy#p=Buy%20this%20stock%20now"), "made-up words in our own address are held");
ok((await linkOf("https://mktflash.in/policy#new"))?.title.includes(new Date(P.month + "-01T00:00Z").toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })), "the month's policy changes");
ok((await linkOf("https://mktflash.in/archive"))?.url === "https://mktflash.in/archive" && !await linkOf("https://mktflash.in/console") && !await linkOf("https://mktflash.in.evil.com/pib") && !await linkOf("https://evil.com/pib") && !await linkOf("https://mktflash.in@evil.com/pib"), "our pages yes; the Console and look-alikes no");
ok(/Try again/.test((await checkPost("https://mktflash.in/policy#new", db, { policyData: async () => { throw new Error("down"); } })).why), "policy data unreachable: try again");
ok((await checkPost("join https://t.me/freetips now", db)).why?.includes("Only links from MKT Flash"), "other links are held");
ok((await checkPost("join t.me/freetips now", db)).why?.includes("Only links from MKT Flash"), "Telegram/WhatsApp links without https are held");
ok((await checkPost("https://www.livemint.com/some-other-page.html", db)).why?.includes("Only links from MKT Flash"), "a page of a news site that wasn't on our feed is held");
ok((await checkPost("x".repeat(1001), db)).why?.includes("1000"), "1,001 characters are too many");
ok((await checkPost("x".repeat(1000), db)).text?.length === 1000, "1,000 characters are fine");
ok((await checkPost("   ", db)).why, "an empty message is held");
ok((await checkPost("Nifty target 26000 tomorrow, buy now", db)).text, "no word filters (owner's choice)");

// ---- the room ----
const rdb = new DatabaseSync(":memory:");
const sockets = [];
const state = {
  storage: { alarmAt: null, getAlarm: async () => state.storage.alarmAt, setAlarm: async t => { state.storage.alarmAt = t; }, sql: { exec: (q, ...p) => { const st = rdb.prepare(q); const rows = /^\s*(SELECT|INSERT[\s\S]*RETURNING|UPDATE[\s\S]*RETURNING|DELETE[\s\S]*RETURNING)/i.test(q) ? st.all(...p) : (st.run(...p), []); return { toArray: () => rows }; } } },
  getTags: ws => ws.tags || [],
  getWebSockets: tag => sockets.filter(s => s.open && (!tag || s.tags.includes(tag))),
  acceptWebSocket: (ws, tags) => { ws.tags = tags; ws.open = true; sockets.push(ws); },
  setWebSocketAutoResponse() {},
};
globalThis.WebSocketRequestResponsePair ||= class {};
const fake = () => { const s = { got: [], att: null, send: m => s.got.push(JSON.parse(m)), close: (code) => { s.open = false; s.closed = code; }, serializeAttachment: a => s.att = structuredClone(a), deserializeAttachment: () => structuredClone(s.att) }; return s; };
globalThis.WebSocketPair = function () { const a = fake(), b = fake(); return [a, b]; };
const room = new ChatRoom(state, { ARCHIVE: null });
room.env = { ARCHIVE: { prepare: q => ({ bind: (...p) => ({ all: async () => ({ results: arch.prepare(q).all(...p) }) }) }), batch: async st => [] } };
const join = async (who) => {
  const h = who ? { Upgrade: "websocket", "X-Chat-K": who.k, "X-Chat-Handle": who.handle, "X-Chat-Name": encodeURIComponent(who.name) } : { Upgrade: "websocket" };
  try { await room.fetch(new Request("https://room/ws", { headers: h })); } catch {} // Node can't make a "101" answer; the room's work is done by then
  return sockets.at(-1);
};
const say = async (ws, text, cid = "c" + Math.random()) => { await room.webSocketMessage(ws, JSON.stringify({ t: "say", text, cid })); return ws.got.at(-1); };
const adminPost = async body => (await room.fetch(new Request("https://room/admin", { method: "POST", body: JSON.stringify(body) }))).json();
const adminGet = async () => (await room.fetch(new Request("https://room/admin"))).json();

const ravi = await join({ k: "a".repeat(64), handle: "Ravi_K", name: "Ravi K" });
const neha = await join({ k: "b".repeat(64), handle: "neha_t", name: "Neha" });
const amit = await join({ k: "c".repeat(64), handle: "amit", name: "Amit" });
const visitor = await join(null);
ok(ravi.got[0].type === "hello" && ravi.got[0].member === true && ravi.got[0].me.name === "Ravi K", "a member is greeted as a member (name decoded)");
ok(visitor.got[0].member === false && Array.isArray(visitor.got[0].msgs), "a visitor is greeted read-only, with the history");
let r = await say(visitor, "hello");
ok(r.type === "held" && /approved members/.test(r.why), "a visitor can't post");
r = await say(ravi, "Nifty looks strong today");
ok(r.type === "ok" && visitor.got.some(m => m.type === "msg" && m.m.text === "Nifty looks strong today" && m.m.name === "Ravi K" && !("handle" in m.m) && /^[0-9a-f]{12}$/.test(m.m.u)), "a member's message reaches everyone, visitors too (name only, never the X handle)");
ok(ravi.got[0].me.u && visitor.got.find(m => m.type === "msg").m.u === ravi.got[0].me.u && !JSON.stringify(visitor.got).includes("Ravi_K"), "the member's public id matches their own (for \"mine\"); visitors never see the handle");
r = await say(ravi, "again");
ok(r.type === "held" && /2 seconds/.test(r.why), "flood guard: 2 seconds between messages");
// pretend time passes for the flood guard
const backdate = (ws, ms) => { ws.att.posts = ws.att.posts.map(t => t - ms); };
for (let i = 0; i < 7; i++) { backdate(ravi, 3000); await say(ravi, "msg " + i); }
backdate(ravi, 3000);
r = await say(ravi, "one more");
ok(r.type === "held" && /a minute/.test(r.why), "flood guard: at most 8 a minute");
r = await say(neha, "see https://www.livemint.com/market/sensex-jumps-800-11734.html");
const linked = amit.got.filter(m => m.type === "msg").at(-1).m;
ok(r.type === "ok" && linked.link?.title.startsWith("Sensex jumps") && linked.text === "see", "a feed link arrives as a headline card");

// History on arrival, newest last; older on request
const late = await join(null);
const hist = late.got[0].msgs;
ok(hist.length === 9 && hist.at(-1).text === "see" && hist[0].text === "Nifty looks strong today", "a newcomer gets the history in order");
await room.webSocketMessage(late, JSON.stringify({ t: "older", before: hist[3].id }));
ok(late.got.at(-1).type === "older" && late.got.at(-1).msgs.length === 3, "older messages on request");

// Reports: 3 different members hide a message; your own can't be reported; repeats count once
const target = hist[1].id; // Ravi's
await room.webSocketMessage(ravi, JSON.stringify({ t: "report", id: target }));
await room.webSocketMessage(neha, JSON.stringify({ t: "report", id: target }));
await room.webSocketMessage(neha, JSON.stringify({ t: "report", id: target }));
ok(!visitor.got.some(m => m.type === "hide"), "own report and repeated reports don't count");
await room.webSocketMessage(amit, JSON.stringify({ t: "report", id: target }));
const dan = await join({ k: "d".repeat(64), handle: "dan", name: "Dan" });
await room.webSocketMessage(dan, JSON.stringify({ t: "report", id: target }));
ok(visitor.got.some(m => m.type === "hide" && m.id === target), "3 reports from different members hide the message for everyone");
ok(!(await join(null)).got[0].msgs.some(m => m.id === target), "…and it's left out of the history");
let a = await adminGet();
ok(a.reported.some(m => m.id === target && m.reports === 3 && m.hidden === 1), "the owner sees it under Reports");
await adminPost({ action: "keep", id: target });
ok(visitor.got.some(m => m.type === "show" && m.m.id === target) && (await adminGet()).reported.length === 0, "Keep: reports cleared, message shown again");

// Owner's controls
await adminPost({ action: "delete", id: hist[2].id });
ok(visitor.got.some(m => m.type === "del" && m.id === hist[2].id), "Delete removes a message for everyone");
const mu = await adminPost({ action: "mute", handle: "@Neha_T", hours: 1 });
ok(mu.ok && neha.got.at(-1).type === "muted" && neha.got.at(-1).until > Date.now(), "Mute tells that member at once");
r = await say(neha, "hello?");
ok(r.type === "held" && /muted/.test(r.why), "a muted member can't post");
await adminPost({ action: "unmute", handle: "neha_t" });
backdate(neha, 5000);
ok((await say(neha, "back")).type === "ok", "unmute");
await adminPost({ action: "on", on: false });
ok(visitor.got.at(-1).type === "state" && visitor.got.at(-1).on === false, "pause tells everyone");
backdate(neha, 5000);
ok(/paused/.test((await say(neha, "x")).why), "nobody can post while paused");
await adminPost({ action: "on", on: true });
const pin = await adminPost({ action: "post", text: "Welcome! Market talk only. Not investment advice.", pin: true });
ok(pin.ok && visitor.got.some(m => m.type === "msg" && m.m.official === 1) && visitor.got.some(m => m.type === "pin" && m.pinned?.id === pin.id), "the owner posts and pins as MKT Flash");
ok((await join(null)).got[0].pinned?.id === pin.id, "newcomers see the pinned message");
await adminPost({ action: "post", text: "Worth a look https://www.pib.gov.in/PressReleasePage.aspx?PRID=2208123" });
{ const m = visitor.got.filter(m => m.type === "msg").at(-1).m; ok(m.official && m.text === "Worth a look" && m.link?.title === "Cabinet approves container scheme", "MKT Flash's own shares are cards too"); }
await adminPost({ action: "post", text: "See https://example.com/x" });
{ const m = visitor.got.filter(m => m.type === "msg").at(-1).m; ok(m.text === "See https://example.com/x" && !m.link, "…other links stay as typed"); }
const fix = await adminPost({ action: "edit", id: pin.id, text: "Welcome! Market talk only." }), fixed = (await join(null)).got[0];
ok(fix.ok && visitor.got.some(m => m.type === "edit" && m.m.id === pin.id && m.m.official === 1 && m.m.edited === 1) && fixed.msgs.find(m => m.id === pin.id).text === "Welcome! Market talk only." && fixed.pinned.text === "Welcome! Market talk only.", "MKT Flash's own message can be edited; the pinned copy follows");
const theirs = fixed.msgs.find(m => !m.official);
ok((await adminPost({ action: "edit", id: theirs.id, text: "changed" })).error && (await join(null)).got[0].msgs.find(m => m.id === theirs.id).text === theirs.text, "a member's message can't be edited by the owner");
await room.webSocketMessage(ravi, JSON.stringify({ t: "report", id: pin.id }));
ok(!(await adminGet()).reported.length, "MKT Flash's own messages can't be reported");

// Kicks (revoke / ban / rename) close only that member's pages
await room.fetch(new Request("https://room/kick", { method: "POST", body: JSON.stringify({ ks: ["b".repeat(64)], code: 4003 }) }));
ok(neha.closed === 4003 && ravi.open && visitor.open, "a revoked member's page is closed; others stay");

// A flood of messages closes the connection
const spam = await join(null);
for (let i = 0; i < 45; i++) await room.webSocketMessage(spam, JSON.stringify({ t: "older", before: 1 }));
ok(spam.closed === 1008, "more than 40 messages a minute from one page: connection closed");

// The main page's unread check: newest visible message
const last = await (await room.fetch(new Request("https://room/last"))).json();
const newest = rdb.prepare("SELECT max(id) AS id FROM msgs WHERE deleted = 0 AND hidden = 0").get().id;
ok(last.id === newest && last.at > 0, "/last gives the newest visible message (for the unread dot)");
ok(Array.isArray(last.recent) && last.recent.at(-1)[0] === newest && last.recent.length <= 100 && last.recent.every(x => x.length === 4), "/last also lists the newest messages as [id, author, replied-to] (for the chat icon's number)");

// 30 days kept (owner, 18 Dec; was 7)
rdb.prepare("UPDATE msgs SET at = ? WHERE id = ?").run(Date.now() - 8 * 864e5, hist[0].id);
ok((await join(null)).got[0].msgs.some(m => m.id === hist[0].id), "an 8-day-old message is still sent (30 days kept)");
rdb.prepare("UPDATE msgs SET at = ? WHERE id = ?").run(Date.now() - 31 * 864e5, hist[0].id);
ok(!(await join(null)).got[0].msgs.some(m => m.id === hist[0].id), "messages older than 30 days are not sent");

// ---- Chat features (owner, 18 Dec evening): replies, delete own, reactions, people here ----
const p1 = await join({ k: "d".repeat(64), handle: "pia", name: "Pia" });
const q1 = await join({ k: "e".repeat(64), handle: "quinn", name: "Quinn" });
const watcher = await join(null);
ok(typeof p1.got[0].here === "number" && p1.got[0].here > 0, "hello says how many are here");
ok(state.storage.alarmAt > 0, "people coming in sets a short timer for the \"here\" count");
await room.alarm();
ok(watcher.got.at(-1).type === "here" && watcher.got.at(-1).n === room.here(), "the timer tells everyone the count");
r = await say(p1, "Is the RBI meeting today?");
const orig = r.id;
r = await room.webSocketMessage(q1, JSON.stringify({ t: "say", text: "Yes, at 10", cid: "r1", re: orig }));
const rep1 = watcher.got.filter(m => m.type === "msg").at(-1).m;
ok(rep1.reply?.id === orig && rep1.reply.text === "Is the RBI meeting today?" && rep1.reply.name === "Pia" && !JSON.stringify(rep1.reply).includes("pia\""), "a reply carries a small copy of the message it answers (name, never the handle)");
await room.webSocketMessage(q1, JSON.stringify({ t: "react", id: orig, e: "👍" }));
let rx = watcher.got.at(-1);
ok(rx.type === "react" && rx.id === orig && rx.re["👍"] === 1 && rx.on === true && rx.by === q1.got[0].me.u, "a reaction reaches everyone with the new count");
await room.webSocketMessage(p1, JSON.stringify({ t: "react", id: orig, e: "👍" }));
ok(watcher.got.at(-1).re["👍"] === 2, "two members, two 👍");
await room.webSocketMessage(q1, JSON.stringify({ t: "react", id: orig, e: "👍" }));
rx = watcher.got.at(-1);
ok(rx.re["👍"] === 1 && rx.on === false, "tapping again takes it back");
await room.webSocketMessage(q1, JSON.stringify({ t: "react", id: orig, e: "🇮🇳" }));
ok(watcher.got.at(-1).e === "🇮🇳" && watcher.got.at(-1).re["🇮🇳"] === 1, "any emoji can be a reaction (like WhatsApp)");
await room.webSocketMessage(q1, JSON.stringify({ t: "react", id: orig, e: "🔥" }));
ok(watcher.got.at(-1).re["🔥"] === 1 && !watcher.got.at(-1).re["🇮🇳"], "one reaction per member: a new one replaces theirs");
await room.webSocketMessage(q1, JSON.stringify({ t: "react", id: orig, e: "🔥" }));
for (const bad of ["abc", "👍 hi", "<b>", "👍👍👍👍👍👍👍👍👍"]) await room.webSocketMessage(q1, JSON.stringify({ t: "react", id: orig, e: bad }));
ok(watcher.got.at(-1).e === "🔥" && watcher.got.at(-1).on === false, "text is never a reaction");
const wn = watcher.got.length;
await room.webSocketMessage(watcher, JSON.stringify({ t: "react", id: orig, e: "🔥" }));
ok(watcher.got.length === wn, "visitors can't react");
const again = await join({ k: "d".repeat(64), handle: "pia", name: "Pia" });
ok(again.got[0].msgs.find(m => m.id === orig)?.re?.["👍"] === 1 && again.got[0].mine.some(([id, e]) => id === orig && e === "👍"), "on arrival: counts, and which ones are mine");
await room.webSocketMessage(q1, JSON.stringify({ t: "del", id: orig }));
ok(watcher.got.at(-1).type !== "del" && /own messages/.test(q1.got.at(-1).why), "can't delete someone else's message");
rdb.prepare("UPDATE msgs SET at = ? WHERE id = ?").run(Date.now() - 11 * 60000, orig);
await room.webSocketMessage(p1, JSON.stringify({ t: "del", id: orig }));
ok(/10 minutes/.test(p1.got.at(-1).why), "own messages can be deleted for 10 minutes only");
rdb.prepare("UPDATE msgs SET at = ? WHERE id = ?").run(Date.now() - 60000, orig);
await room.webSocketMessage(p1, JSON.stringify({ t: "del", id: orig }));
ok(watcher.got.at(-1).type === "del" && watcher.got.at(-1).id === orig, "deleting my own message removes it for everyone");
const after = (await join(null)).got[0].msgs;
ok(!after.some(m => m.id === orig) && after.find(m => m.reply?.id === orig)?.reply.gone === 1, "replies to it now say it was deleted");

// ---- Reply alerts: the main page's quiet connection (members only) ----
const joinLite = async who => {
  const h = who ? { Upgrade: "websocket", "X-Chat-K": who.k, "X-Chat-Handle": who.handle, "X-Chat-Name": encodeURIComponent(who.name) } : { Upgrade: "websocket" };
  const before = sockets.length; let res = null;
  try { res = await room.fetch(new Request("https://room/ws?lite=1", { headers: h })); } catch {}
  return sockets.length > before ? sockets.at(-1) : res;
};
const hereBefore = room.here();
const lite = await joinLite({ k: "d".repeat(64), handle: "pia", name: "Pia" });
ok(lite.got[0].type === "hello" && lite.got[0].lite === 1 && lite.got[0].me.u === p1.got[0].me.u && !lite.got[0].msgs, "a quiet connection gets only who it is (no history)");
ok(room.here() === hereBefore, "quiet connections aren't counted in \"N here\"");
{ // "N online" = different browsers (owner, 24 Dec: 2 beside Live, 4 in the chat)
  const tab = async d => { try { await room.fetch(new Request("https://room/ws?d=" + d, { headers: { Upgrade: "websocket" } })); } catch {} return sockets.at(-1); };
  const [t1, t2, t3] = [await tab("1".repeat(32)), await tab("1".repeat(32)), await tab("2".repeat(32))];
  ok(room.here() === hereBefore + 2, "one browser with two chat tabs counts once, another browser separately");
  ok(!JSON.stringify(t1.att).includes("1".repeat(32)), "the device id itself is never kept");
  ok(room.here(Date.now() + 200e3) === 0, "connections silent for more than 2.5 minutes don't count");
  t1.close(1000); ok(room.here() === hereBefore + 2, "closing one of two tabs changes nothing");
  t2.close(1000); t3.close(1000); ok(room.here() === hereBefore, "closing the last one does");
}
const vLite = await joinLite(null);
ok(vLite && vLite.status === 403, "visitors can't open a quiet connection");
backdate(q1, 5000); q1.att.posts = [];
await room.webSocketMessage(q1, JSON.stringify({ t: "say", text: "Replying to Pia", cid: "z", re: rep1.id }));
p1.att.posts = [];
await room.webSocketMessage(p1, JSON.stringify({ t: "say", text: "Pia asks again", cid: "y" }));
const pm = p1.got.filter(m => m.type === "msg").at(-1).m;
p1.att.posts = []; q1.att.posts = [];
await room.webSocketMessage(q1, JSON.stringify({ t: "say", text: "Answer for Pia", cid: "x", re: pm.id }));
const heard = lite.got.filter(m => m.type === "msg").at(-1)?.m;
ok(heard?.reply?.u === lite.got[0].me.u && heard.text === "Answer for Pia", "the quiet connection hears a reply to its member (reply.u = their id)");
await room.webSocketMessage(lite, JSON.stringify({ t: "say", text: "sneaky", cid: "s" }));
ok(!lite.got.some(m => m.type === "ok"), "a quiet connection can't post");

// ---- @mentions, pin from the chat, daily poll (owner, 18 Dec) ----
const piaU = p1.got[0].me.u, quinnU = q1.got[0].me.u;
p1.att.posts = []; q1.att.posts = [];
await room.webSocketMessage(q1, JSON.stringify({ t: "say", text: "@Pia what do you think?", cid: "m1", at: [piaU, "nobody"] }));
const men = q1.got.filter(m => m.type === "msg").at(-1).m;
ok(men.ats?.length === 1 && men.ats[0].u === piaU && men.ats[0].name === "Pia", "a mention keeps only real members named in the text");
ok(lite.got.filter(m => m.type === "msg").at(-1)?.m.ats?.[0]?.u === piaU, "the quiet connection hears the mention (for the ping)");
q1.att.posts = [];
await room.webSocketMessage(q1, JSON.stringify({ t: "say", text: "no name here", cid: "m2", at: [piaU] }));
ok(!q1.got.filter(m => m.type === "msg").at(-1).m.ats, "naming someone without @Name in the text pings nobody");
const last2 = await (await room.fetch(new Request("https://room/last"))).json();
ok(last2.recent.find(x => x[0] === men.id)?.[3] === piaU, "/last lists who a message mentions");
let ar = await adminPost({ action: "pin", id: men.id });
ok(ar.ok && p1.got.at(-1).type === "pin" && p1.got.at(-1).pinned.id === men.id, "the admin can pin any message from the chat");
ok((await join(null)).got[0].pinned?.id === men.id, "newcomers see the pinned message");
ar = await adminPost({ action: "poll", q: "Nifty today?", opts: ["Up", "Down", "Flat"], hours: 2 });
const pl = p1.got.at(-1);
ok(ar.ok && pl.type === "poll" && pl.poll.q === "Nifty today?" && pl.poll.counts.join() === "0,0,0" && pl.fresh, "the admin starts a poll; everyone gets it");
ok((await adminPost({ action: "poll", q: "x", opts: ["only one"] })).error, "a poll needs 2+ options");
await room.webSocketMessage(p1, JSON.stringify({ t: "vote", poll: pl.poll.id, opt: 0 }));
await room.webSocketMessage(q1, JSON.stringify({ t: "vote", poll: pl.poll.id, opt: 1 }));
ok(p1.got.find(m => m.type === "myVote")?.opt === 0 && q1.got.at(-1).poll.counts.join() === "1,1,0", "members vote; counts go to everyone");
await room.webSocketMessage(p1, JSON.stringify({ t: "vote", poll: pl.poll.id, opt: 1 }));
ok(p1.got.at(-1).poll.counts.join() === "0,2,0", "voting again moves your vote (one each)");
await room.webSocketMessage(p1, JSON.stringify({ t: "vote", poll: pl.poll.id, opt: 1 }));
ok(p1.got.at(-1).poll.counts.join() === "0,1,0", "tapping your choice again takes the vote back");
const vis2 = await join(null); const nvis = vis2.got.length;
await room.webSocketMessage(vis2, JSON.stringify({ t: "vote", poll: pl.poll.id, opt: 0 }));
ok(vis2.got.length === nvis && vis2.got[0].poll?.counts.join() === "0,1,0", "visitors see results but can't vote");
const pq = await join({ k: "e".repeat(64), handle: "quinn", name: "Quinn" });
ok(pq.got[0].myVote === 1, "your vote is remembered when you come back");
await adminPost({ action: "endpoll" });
ok(p1.got.at(-1).poll.closed === 1, "the admin can end the poll");
await room.webSocketMessage(q1, JSON.stringify({ t: "vote", poll: pl.poll.id, opt: 2 }));
ok(p1.got.at(-1).poll.counts.join() === "0,1,0", "no votes after it ends");
await adminPost({ action: "endpoll", remove: true });
ok(p1.got.at(-1).type === "poll" && p1.got.at(-1).poll === null && (await join(null)).got[0].poll === null, "the admin can remove it");

// ---- Typing and editing (owner, 18 Dec: "like WhatsApp") ----
const tBefore = watcher.got.length, liteBefore = lite.got.length, qBefore = q1.got.length;
await room.webSocketMessage(p1, '{"t":"typing"}');
ok(watcher.got.at(-1)?.type === "typing" && watcher.got.at(-1).name === "Pia" && watcher.got.at(-1).u === piaU && !JSON.stringify(watcher.got.at(-1)).includes("pia\""), "typing reaches others (name + id, never the handle)");
ok(lite.got.length === liteBefore && !p1.got.slice(-1).some(m => m.type === "typing"), "not sent to the quiet connection or back to the typer");
await room.webSocketMessage(p1, '{"t":"typing"}');
ok(watcher.got.length === tBefore + 1, "at most once every 2.5 s");
await room.webSocketMessage(watcher, '{"t":"typing"}');
ok(q1.got.slice(qBefore).filter(m => m.type === "typing").length === 1, "visitors can't type-signal");
p1.att.posts = [];
await room.webSocketMessage(p1, JSON.stringify({ t: "say", text: "Nifty up 1%", cid: "e0" }));
const toEdit = p1.got.filter(m => m.type === "msg").at(-1).m;
await room.webSocketMessage(p1, JSON.stringify({ t: "edit", id: toEdit.id, text: "Nifty up 1.2% @Quinn", cid: "e1", at: [quinnU] }));
const ed = watcher.got.filter(m => m.type === "edit").at(-1)?.m;
ok(ed?.id === toEdit.id && ed.text === "Nifty up 1.2% @Quinn" && ed.edited === 1 && ed.ats?.[0]?.u === quinnU && p1.got.at(-1).type === "ok", "editing your own message updates it for everyone (marked edited)");
await room.webSocketMessage(q1, JSON.stringify({ t: "edit", id: toEdit.id, text: "hacked", cid: "e2" }));
ok(q1.got.at(-1).type === "held" && (await join(null)).got[0].msgs.find(m => m.id === toEdit.id).text === "Nifty up 1.2% @Quinn", "nobody can edit someone else's message");

await adminPost({ action: "mute", handle: p1.att.handle, hours: 1 });
await room.webSocketMessage(p1, JSON.stringify({ t: "edit", id: toEdit.id, text: "while muted", cid: "e3" }));
const mutedEdit = p1.got.at(-1);
await adminPost({ action: "unmute", handle: p1.att.handle });
ok(mutedEdit.type === "held" && /muted/.test(mutedEdit.why) && (await join(null)).got[0].msgs.find(m => m.id === toEdit.id).text === "Nifty up 1.2% @Quinn", "a muted member can't edit either");
await adminPost({ action: "on", on: false });
await room.webSocketMessage(p1, JSON.stringify({ t: "edit", id: toEdit.id, text: "while paused", cid: "e4" }));
ok(p1.got.at(-1).type === "held" && /paused/.test(p1.got.at(-1).why), "no edits while the chat is paused");
await adminPost({ action: "on", on: true });

// ---- Search, slow mode (owner, 18 Dec) ----
const finder = await join(null);
await room.webSocketMessage(finder, JSON.stringify({ t: "search", q: "nifty 1.2%" }));
let fd = finder.got.at(-1);
ok(fd.type === "found" && fd.msgs.length >= 1 && fd.msgs.every(m => /nifty/i.test(m.text) && m.text.includes("1.2%")), "search finds messages with every word (visitors too)");
await room.webSocketMessage(finder, JSON.stringify({ t: "search", q: "pia" }));
ok(finder.got.at(-1).msgs.some(m => m.name === "Pia") && !JSON.stringify(finder.got.at(-1)).includes('"handle"'), "search matches chat names, never shows handles");
await room.webSocketMessage(finder, JSON.stringify({ t: "search", q: "%" }));
ok(finder.got.at(-1).msgs.length === 0, "a lone % is not a wildcard");
ar = await adminPost({ action: "slow", secs: 30 });
ok(ar.secs === 30 && p1.got.at(-1).type === "slow" && p1.got.at(-1).secs === 30 && (await join(null)).got[0].slow === 30, "the admin turns slow mode on (30 s); everyone is told");
p1.att.posts = [];
await room.webSocketMessage(p1, JSON.stringify({ t: "say", text: "first under slow mode", cid: "s1" }));
backdate(p1, 5000);
await room.webSocketMessage(p1, JSON.stringify({ t: "say", text: "too soon", cid: "s2" }));
ok(p1.got.at(-1).type === "held" && /Slow mode/.test(p1.got.at(-1).why), "a second message within 30 s is held with a slow-mode note");
backdate(p1, 30000);
await room.webSocketMessage(p1, JSON.stringify({ t: "say", text: "after the wait", cid: "s3" }));
ok(p1.got.at(-1).type === "ok", "after the wait it goes through");
await adminPost({ action: "slow", secs: 0 });
ok(p1.got.at(-1).type === "slow" && p1.got.at(-1).secs === 0, "slow mode off");

console.log(bad ? `\n${bad} check(s) FAILED` : "\nAll chat room checks passed.");
process.exit(bad ? 1 : 0);
