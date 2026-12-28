// Scraping guard (21 Dec, owner): bulk data (Archive, PIB, Insights, Signals) only for our own pages,
// a daily Archive allowance per address, and the Console's "heavy users" list (worker/stats.js).
// The real Worker entry + the real Stats class on node:sqlite; D1 and the edge cache are stand-ins.
//   node test/check-guard.mjs
import { DatabaseSync } from "node:sqlite";
import { Stats } from "../worker/stats.js";

const sql = new DatabaseSync(":memory:");
const stmt = (q, p = []) => ({ bind: (...a) => stmt(q, a), first: async () => { try { return sql.prepare(q).get(...p) ?? null; } catch { return null; } }, all: async () => { try { return { results: sql.prepare(q).all(...p) }; } catch { return { results: [] }; } }, run: async () => { try { return sql.prepare(q).run(...p); } catch { return {}; } } });
const db = { prepare: q => stmt(q), batch: async l => Promise.all(l.map(s => s.run())), exec: async () => ({}) };
const store = new Map();
globalThis.caches = { default: { match: async k => store.has(k) ? new Response(store.get(k)) : undefined, put: async (k, r) => store.set(k, await r.text()), delete: async k => store.delete(k) } };

const sdb = new DatabaseSync(":memory:");
const state = {
  storage: { sql: { exec: (q, ...p) => { const st = sdb.prepare(q); const rows = /^\s*SELECT|RETURNING/i.test(q) ? st.all(...p) : (st.run(...p), []); return { toArray: () => rows }; } } },
  getWebSockets: () => [], getTags: () => [], getWebSocketAutoResponseTimestamp: () => null, setWebSocketAutoResponse() {},
};
const S = new Stats(state, {});
let statsDown = false;
const env = {
  ARCHIVE: db, ARCHIVE_DAY_MAX: "3",
  HUB: { idFromName: n => n, get: () => ({ fetch: async () => Response.json({ items: [], oldest: null }) }) },
  STATS: { idFromName: n => n, get: () => ({ fetch: async (u, o) => { if (statsDown) throw new Error("down"); return S.fetch(new Request(u, o)); } }) },
};
const waits = [];
const ctx = { waitUntil: p => waits.push(p) };
const { default: w } = await import("../worker/worker.js");
const ORIGIN = { Origin: "https://mktflash.in" };
const call = async (path, headers = {}, ip = "1.2.3.4") => {
  const r = await w.fetch(new Request("https://api.mktflash.in" + path, { headers: { "CF-Connecting-IP": ip, ...headers } }), env, ctx);
  await Promise.all(waits.splice(0)); return r;
};
let bad = 0; const ok = (c, m) => { console.log((c ? "OK   " : "FAIL ") + m); if (!c) bad++; };

// 1. No Origin = a script, not our page: refused on the bulk addresses.
for (const p of ["/archive", "/pib", "/pib?q=steel", "/pib/judge?d=2026-12-01", "/reads", "/alt"]) {
  const r = await call(p);
  ok(r.status === 403, `${p} without Origin → 403`);
}
// 2. With our page's Origin: answered (whatever the stand-in database gives, but never 403/429).
for (const p of ["/pib", "/reads", "/alt"]) {
  const r = await call(p, ORIGIN);
  ok(r.status !== 403 && r.status !== 429, `${p} from mktflash.in → answered (${r.status})`);
}
// 3. Health checks, the PIB feed and the live feed stay open to scripts.
for (const p of ["/pib/status", "/reads/status", "/alt/status", "/pib/rss"]) {
  const r = await call(p);
  ok(r.status !== 403, `${p} without Origin → still open (${r.status})`);
}
// 3b. Without the Console's key the status pages give only a short answer; the long one needs it.
{
  const KEY = "k".repeat(24); env.ADMIN_KEY = KEY;
  sql.exec("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)");
  sql.exec("INSERT OR REPLACE INTO meta VALUES ('reads_secret', 'x'), ('pib_last_ok', 'now'), ('pib_secret', 'x'), ('alt_pdf_used', 'x')");
  const auth = { Authorization: "Bearer " + KEY }, text = async (p, h) => (await call(p, h)).text();
  for (const [p, secret] of [["/reads/status", "reads_secret"], ["/pib/status", "pib_secret"], ["/alt/status", "alt_pdf_used"]]) {
    const open = await text(p), wrong = await text(p, { Authorization: "Bearer " + "z".repeat(24) }), full = await text(p, auth);
    ok(!open.includes(secret) && !wrong.includes(secret) && full.includes(secret), `${p}: details only with the key`);
  }
  const s = JSON.parse(await text("/reads/status?scored=1"));
  ok(!s.scored && !!s.side && Array.isArray(JSON.parse(await text("/reads/status?scored=1", auth)).scored), "/reads/status?scored=1 lists the scores only with the key; the code label stays public");
  ok(!JSON.parse(await text("/reads/status?site=X")).rows, "/reads/status?site= needs the key too");
}
// 4. Other sites stay refused as before.
ok((await call("/archive", { Origin: "https://copycat.example" })).status === 403, "another website's Origin → 403 (as before)");
// 5. robots.txt on the API host: no crawling.
let r = await call("/robots.txt"); const rt = await r.text();
ok(r.status === 200 && /User-agent: \*/.test(rt) && /Disallow: \//.test(rt), "api robots.txt says Disallow: /");
// 6. Archive allowance: 3 a day in this test (ARCHIVE_DAY_MAX), then 429; another address is unaffected.
const codes = [];
for (let i = 0; i < 4; i++) codes.push((await call("/archive", ORIGIN, "9.9.9.9")).status);
ok(codes.slice(0, 3).every(c => c !== 429 && c !== 403) && codes[3] === 429, `Archive: 3 answered, 4th → 429 (${codes.join(",")})`);
ok((await call("/archive", ORIGIN, "8.8.8.8")).status !== 429, "another address still gets the Archive");
// 7. Stats down = no cap, never a refusal.
statsDown = true;
ok((await call("/archive", ORIGIN, "9.9.9.9")).status !== 429, "Stats unreachable → Archive answered anyway (no cap)");
statsDown = false;
// 7b. New sync codes: an allowance per address a day; codes that exist always work.
{
  env.SYNC_NEW_MAX = "2";
  const make = async (i, ip, create = true) => { const r = await w.fetch(new Request("https://api.mktflash.in/sync", { method: "POST", headers: { "CF-Connecting-IP": ip, ...ORIGIN }, body: JSON.stringify({ k: String(i).repeat(64), create, f: { "set:view": { v: "key", t: Date.now() + i } } }) }), env, ctx); await Promise.all(waits.splice(0)); return r.status; };
  const got = [await make(1, "7.7.7.7"), await make(2, "7.7.7.7"), await make(3, "7.7.7.7")];
  ok(got.join() === "200,200,429", `new sync codes: 2 made, the 3rd refused (${got})`);
  ok(await make(1, "7.7.7.7", false) === 200 && await make(4, "6.6.6.6") === 200, "a code that exists still syncs from there; another address can still make one");
  const six = [await make(5, "2405:201:c00a:7812::1"), await make(6, "2405:201:c00a:78ff:aa:bb:cc:dd"), await make(7, "2405:201:c00a:7801:9::"), await make(8, "2405:201:c00a:7912::1")];
  ok(six.join() === "200,200,429,200", `newer addresses (IPv6): one home counts as one, the neighbour on its own (${six})`);
}
// 7c. "Are you human" before a new sync code: off without both keys; no or a wrong ticket = 403 with the site key; codes that exist never need it.
{
  const real = globalThis.fetch; let said = null, asked = [];
  globalThis.fetch = async (u, o) => { if (!String(u).includes("siteverify")) return real(u, o); asked.push(JSON.parse(o.body)); if (said === "down") throw new Error("down"); return Response.json(said); };
  env.SYNC_NEW_MAX = "50";
  const send = async (c, h, create = true) => { const r = await w.fetch(new Request("https://api.mktflash.in/sync", { method: "POST", headers: { "CF-Connecting-IP": "5.5.5.5", ...ORIGIN }, body: JSON.stringify({ k: c.repeat(64), create, h, f: { "set:view": { v: "key", t: Date.now() } } }) }), env, ctx); await Promise.all(waits.splice(0)); return [r.status, await r.json()]; };
  env.HUMAN_SITE = "SITE";
  ok((await send("a"))[0] === 200, "human check: off while the secret key is missing");
  env.TURNSTILE_SECRET = "SECRET";
  const none = await send("b");
  ok(none[0] === 403 && none[1].why === "human" && none[1].site === "SITE" && !asked.length, "no ticket: refused, the page gets the box's key");
  said = { success: false, "error-codes": ["invalid-input-response"] };
  ok((await send("b", "fake"))[0] === 403 && (await send("b", "x".repeat(3000)))[0] === 403 && asked.length === 1, "a made-up ticket is refused");
  said = { success: true };
  ok((await send("b", "good"))[0] === 200 && asked[1].secret === "SECRET" && asked[1].response === "good" && !asked[1].remoteip, "a real ticket makes the code (the reader's address isn't sent)");
  ok((await send("a", undefined))[0] === 200 && asked.length === 2, "a code that exists syncs without the check");
  said = "down"; const down = (await send("c", "t"))[0]; said = { success: false, "error-codes": ["invalid-input-secret"] };
  ok(down === 200 && (await send("d", "t"))[0] === 200, "Cloudflare down or our key wrong: readers get through");
  // 7d. The same box in the Archive: after every 2 requests here (50 live), 5 a day in all; one home = one count.
  Object.assign(env, { ARCHIVE_ASK_EVERY: "2", ARCHIVE_DAY_MAX: "5" });
  said = { success: false, "error-codes": ["invalid-input-response"] };
  const get = async (n, h) => { const r = await call("/archive" + (h ? "?h=" + h : ""), ORIGIN, `2405:201:c00a:78${n}::1`); return [r.status, r.ok ? {} : await r.json()]; };
  const two = [(await get("01"))[0], (await get("02"))[0]], third = await get("03");
  ok(two.join() === "200,200" && third[0] === 403 && third[1].why === "human" && third[1].site === "SITE", `Archive: the box after 2 requests from one home, any address in it (${two},${third[0]})`);
  const before = asked.length;
  ok((await get("03"))[0] === 403 && asked.length === before && (await get("03", "fake"))[0] === 403 && asked.length === before + 1, "Archive: no ticket or a made-up one is refused");
  said = { success: true };
  const more = [(await get("03", "good"))[0], (await get("04"))[0], (await get("04"))[0], (await get("04", "good"))[0]], end = await get("04", "good");
  ok(more.join() === "200,200,403,200", `Archive: a passed box gives the next 2, then asks again (${more})`);
  ok(end[0] === 429 && end[1].why === "today", "Archive: the day's limit holds even with a passed box");
  ok((await call("/archive", ORIGIN, "4.4.4.4")).status === 200, "Archive: another home isn't asked");
  env.ARCHIVE_ASK_EVERY = "1"; // switched on in the middle of a day: one passed box is enough
  for (let i = 0; i < 3; i++) { delete env.TURNSTILE_SECRET; await call("/archive", ORIGIN, "4.4.4.5"); env.TURNSTILE_SECRET = "SECRET"; }
  env.ARCHIVE_ASK_EVERY = "2"; env.ARCHIVE_DAY_MAX = "9";
  ok((await call("/archive?h=good", ORIGIN, "4.4.4.5")).status === 200, "Archive: switched on midday, one box is enough");
  env.ARCHIVE_DAY_MAX = "3"; delete env.ARCHIVE_ASK_EVERY;
  delete env.TURNSTILE_SECRET; delete env.HUMAN_SITE; globalThis.fetch = real;
}
// 7e. Rented servers (28 Dec): the box before the first answer on every bulk page, kept apart from people and home connections.
{
  const real = globalThis.fetch; let said = { success: true }, asked = 0;
  globalThis.fetch = async (u, o) => { if (!String(u).includes("siteverify")) return real(u, o); asked++; return Response.json(said); };
  Object.assign(env, { HUMAN_SITE: "SITE", TURNSTILE_SECRET: "SECRET", SERVER_ASK_EVERY: "3", ARCHIVE_DAY_MAX: "50" });
  const OVH = { asn: 16276, asOrganization: "OVH Hosting, Inc.", country: "CA" }, UA = { "User-Agent": "Mozilla/5.0 (compatible; TestBot/2.1; +http://x)" };
  const get = async (path, ip, cf) => { const q = new Request("https://api.mktflash.in" + path, { headers: { "CF-Connecting-IP": ip, ...ORIGIN, ...UA } }); q.cf = cf; Object.defineProperty(q, "cf", { value: cf }); const r = await w.fetch(q, env, ctx); await Promise.all(waits.splice(0)); return [r.status, r.status === 403 ? await r.json() : {}]; };
  for (const p of ["/pib", "/pib?d=2026-12-01", "/pib?q=steel", "/reads", "/alt", "/archive"]) { const [s, j] = await get(p, "3.3.3.1", OVH); ok(s === 403 && j.why === "human" && j.first === true && j.site === "SITE", `server: ${p} → the box`); }
  ok((await get("/pib?brief=1", "3.3.3.1", OVH))[0] !== 403 && (await get("/reads?last=1", "3.3.3.1", OVH))[0] !== 403, "server: the tiny 'anything new?' questions stay open");
  ok((await get("/archive?last=1", "3.3.3.1", OVH))[0] === 403, "server: ?last=1 is no way around it on the Archive");
  for (const cf of [{ asn: 55836, asOrganization: "Reliance Jio" }, { asn: 8075, asOrganization: "Microsoft" }, { asn: 13335, asOrganization: "Cloudflare" }, undefined]) ok((await get("/pib", "3.3.4.1", cf))[0] !== 403, `${cf?.asOrganization || "unknown network"}: no box`);
  const h = r => r.heavy.find(x => x.net === OVH.asOrganization);
  let x = h(S.report()); ok(x.away === 7 && x.total === 0 && x.srv === 1 && x.ua === "TestBot/2.1", `heavy users: stopped ones are listed and counted, with the bot's own name (${JSON.stringify(x)})`);
  asked = 0; ok((await get("/archive?h=good", "3.3.3.1", OVH))[0] === 200 && asked === 1, "server: one passed box opens the Archive too, the ticket is used once");
  const after = []; for (let i = 0; i < 3; i++) after.push((await get("/pib", "3.3.3.1", OVH))[0]);
  ok(after[0] !== 403 && after[1] !== 403 && after[2] === 403, `server: asked again after 3 requests here (${after})`);
  said = { success: false, "error-codes": ["invalid-input-response"] }; ok((await get("/pib?h=fake", "3.3.3.1", OVH))[0] === 403, "server: a made-up ticket is refused");
  statsDown = true; ok((await get("/pib", "3.3.3.2", OVH))[0] !== 403, "Stats unreachable: let through"); statsDown = false;
  delete env.TURNSTILE_SECRET; ok((await get("/pib", "3.3.3.3", OVH))[0] !== 403, "server: no secret key = no box");
  delete env.HUMAN_SITE; delete env.SERVER_ASK_EVERY; globalThis.fetch = real;
  // Page opens from there: bot visits, never readers; a page can't claim or deny it itself.
  const day = () => S.report().today, before = day(), hit = async (cf, extra = "") => { const q = new Request(`https://api.mktflash.in/live/hit?p=pib&d=${"ab".repeat(16)}${extra}`, { headers: { "CF-Connecting-IP": "3.3.3.1", ...ORIGIN } }); Object.defineProperty(q, "cf", { value: cf }); await w.fetch(q, env, ctx); };
  await hit(OVH, "&b=0"); let t = day();
  ok(t.bot === 1 && t["botpage:pib"] === 1 && t["botcty:CA"] === 1 && t["botnet:OVH Hosting, Inc."] === 1 && (t.opens || 0) === (before.opens || 0) && !t["cty:CA"] && !t.devices, "a page opened from a server is a bot visit, not a reader");
  await hit({ asn: 55836, country: "IN" }, "&b=1&net=x"); t = day();
  ok(t.bot === 1 && t.opens === (before.opens || 0) + 1 && t["cty:IN"] === 1, "a phone network is a reader, whatever the page says");
}
// 8. Heavy users report: tags (never the address), counts per kind, capped and refused.
const rep = S.report();
const top = rep.heavy[0], all = JSON.stringify(rep.heavy);
ok(Array.isArray(rep.heavy) && rep.heavy.length >= 3, `heavy users listed (${rep.heavy.length})`);
ok(!/9\.9\.9\.9|1\.2\.3\.4|8\.8\.8\.8/.test(all) && /^[0-9a-f]{12}$/.test(top.h), "only short tags stored, never the address");
const nine = rep.heavy.find(x => x.k.capped && x.k.archive === 3);
ok(nine?.k.capped === 1, "the capped address shows 3 Archive requests, 1 capped");
const one = rep.heavy.find(x => x.k.refused);
ok(one && one.k.refused === 6 && one.k.pib >= 1, "the script address shows 6 refused + its allowed requests");
ok(top.total >= rep.heavy[rep.heavy.length - 1].total, "busiest first");

console.log(bad ? `\n${bad} FAILED` : "\nAll guard checks passed");
process.exit(bad ? 1 : 0);
