// Visitors from rented servers (28 Dec, owner): the "are you human" card on PIB, Insights, Signals and the Archive, and how the Console
// shows bots. Playwright, local; stand-ins for Cloudflare's script and for the Worker (its rules: check-guard.mjs).
//   node test/check-servers.mjs [screenshots folder]
import { createRequire } from "node:module";
import http from "node:http";
import { readFile } from "node:fs/promises";
const { chromium } = createRequire(import.meta.url)("playwright");
const root = new URL("../docs/", import.meta.url), shots = process.argv[2];
const types = { html: "text/html", js: "text/javascript", json: "application/json", woff2: "font/woff2", png: "image/png" };
const srv = http.createServer(async (q, r) => {
  let p = new URL(q.url, "http://x").pathname.slice(1) || "index.html"; if (!/\.\w+$/.test(p)) p += ".html";
  try { const b = await readFile(new URL(p, root)); r.writeHead(200, { "content-type": types[p.split(".").pop()] || "text/plain" }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(0);
await new Promise(ok => srv.on("listening", ok));
const base = `http://localhost:${srv.address().port}/`, H = { "access-control-allow-origin": "*", "access-control-allow-headers": "*, Authorization" };
let bad = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };
const SCRIPT = `window.BOX={n:0};window.turnstile={render(el,o){BOX.n++;BOX.o=o.sitekey+" "+o.theme;BOX.go=t=>o.callback(t);el.innerHTML='<div id="ts" style="width:300px;height:65px;box-sizing:border-box;border:1px solid #999">stand-in</div>'}}`;
const day = new Date(Date.now() + 198e5).toISOString().slice(0, 10), now = new Date().toISOString();
const ANSWER = {
  pib: { day, lastOk: now, days: [[day, 1, 0]], items: [{ id: "1", title: "Cabinet approves a new steel scheme", ministry: "Ministry of Steel", day, seen: now }] },
  reads: { day, items: [], days: [[day, 0]] }, alt: { series: {}, pulse: null },
  archive: { from: "d1", oldest: now, total: 1, days: [[day, 1]], after: null, items: [{ id: "1", title: "Steel headline", link: "https://example.com/1", site: "Livemint", sources: ["Markets"], published: now }] },
};
const br = await chromium.launch();
const until = async (pg, f, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await pg.waitForTimeout(50); } return false; };
const jobs = [];
for (const [page, path] of [["pib", "pib"], ["mustread", "reads"], ["signals", "alt"], ["archive", "archive"]]) for (const [w, dark] of [[320, 0], [360, 1], [412, 0], [1280, 1]]) jobs.push(async () => {
  const name = `${page} ${w} ${dark ? "dark" : "light"}`, cx = await br.newContext({ viewport: { width: w, height: 760 }, hasTouch: w < 600 });
  await cx.addInitScript(([k, v]) => { localStorage.setItem("theme:" + k, v); }, [page, dark ? "dark" : "light"]);
  let passed = false, blocked = true, loads = 0; const asks = [], csp = [];
  await cx.route(u => !u.href.startsWith(base), rt => {
    const u = new URL(rt.request().url());
    if (u.hostname === "challenges.cloudflare.com") { loads++; return blocked ? rt.abort() : rt.fulfill({ contentType: "text/javascript", body: SCRIPT }); }
    if (u.pathname !== "/" + path || u.searchParams.has("last")) return rt.abort();
    const h = u.searchParams.get("h"); asks.push(h); if (h === "good") passed = true;
    passed ? rt.fulfill({ headers: H, json: ANSWER[path] }) : rt.fulfill({ status: 403, headers: H, json: { why: "human", first: true, site: "SITE" } });
  });
  const pg = await cx.newPage(); pg.on("console", m => /Content Security/.test(m.text()) && csp.push(m.text()));
  const card = page === "archive" ? ".human" : "#mktHuman";
  await pg.goto(base + page); await pg.getByText("The check couldn't load").waitFor();
  const n = asks.length; blocked = false; await pg.click(card + " button"); await pg.waitForSelector("#ts");
  const s = await pg.evaluate(() => { const r = document.querySelector("#ts").getBoundingClientRect(); return { in: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, wide: document.documentElement.scrollWidth > innerWidth, o: BOX.o }; });
  ok(s.in && !s.wide && s.o === `SITE ${dark ? "dark" : "light"}` && asks.length === n && !csp.length, `${name}: the box fits, no repeated asking ${JSON.stringify(s)}${csp[0] || ""}`);
  ok(!/a lot of the Archive/.test(await pg.textContent(card)), name + ": doesn't blame a first visit");
  if (shots) await pg.screenshot({ path: `${shots}/server-${page}-${w}.png` });
  await pg.evaluate(() => BOX.go("fake")); ok(await until(pg, () => pg.evaluate(() => BOX.n === 2)), name + ": a refused answer gets a fresh box");
  await pg.evaluate(() => BOX.go("good"));
  ok(await until(pg, async () => !await pg.locator(card).count()) && asks.at(-1) === "good" && asks.filter(x => x === "good").length === 1, name + ": passed, the card goes, the ticket is used once");
  if (page === "pib") ok(await until(pg, async () => /new steel scheme/.test(await pg.textContent("#list"))), name + ": and the releases show");
  await cx.close();
});
// An ordinary reader never loads Cloudflare's script.
jobs.push(async () => {
  const cx = await br.newContext(); let loads = 0;
  await cx.route(u => !u.href.startsWith(base), rt => { const u = new URL(rt.request().url()); if (/challenges/.test(u.host)) loads++; return u.pathname === "/pib" ? rt.fulfill({ headers: H, json: ANSWER.pib }) : rt.abort(); });
  const pg = await cx.newPage(); await pg.goto(base + "pib"); await pg.getByText("new steel scheme").first().waitFor(); ok(!loads && !await pg.locator("#mktHuman").count(), "an ordinary reader: no card, nothing extra loaded"); await cx.close();
});
// Several questions at once: one box, all answered.
jobs.push(async () => {
  const cx = await br.newContext({ bypassCSP: true }); let passed = false; // the Privacy page may not ask anything itself: just a quiet place to try human.js
  await cx.route(u => !u.href.startsWith(base), rt => { const u = new URL(rt.request().url()); if (/challenges/.test(u.host)) return rt.fulfill({ contentType: "text/javascript", body: SCRIPT }); if (u.pathname !== "/x") return rt.abort(); if (u.searchParams.get("h") === "good") passed = true; return passed ? rt.fulfill({ headers: H, json: { q: u.searchParams.get("q") } }) : rt.fulfill({ status: 403, headers: H, json: { why: "human", site: "SITE" } }); });
  const pg = await cx.newPage(); await pg.goto(base + "privacy"); await pg.addScriptTag({ url: base + "human.js" });
  const all = pg.evaluate(() => Promise.all([1, 2, 3].map(i => MKTHuman.fetch("https://api.mktflash.in/x?q=" + i).then(r => r.json()).then(j => +j.q))));
  await pg.waitForSelector("#ts"); await pg.waitForTimeout(300); const boxes = await pg.evaluate(() => BOX.n); await pg.evaluate(() => BOX.go("good"));
  ok((await all).join() === "1,2,3" && boxes === 1 && await pg.evaluate(() => BOX.n) === 1, "three questions at once: one box, all three answered"); await cx.close();
});
// The Console.
const evil = "<img src=x onerror=window.HACK=1>";
const visitors = { at: Date.now(), day, live: {}, liveTotal: 3, week: 90, month: 200, chart: [], top: [], yesterday: {}, since: "2026-12-20",
  today: { opens: 60, devices: 56, new: 9, bot: 1540, "botpage:pib": 1342, "botpage:signals": 142, "botpage:archive": 56, "botcty:CA": 1540, "botnet:OVH Hosting, Inc.": 1540, "cty:IN": 24 },
  days: [{ day, devices: 56, new: 9, opens: 60, peak: 4, bot: 1540 }, { day: "2026-12-20", devices: 40, new: 9, opens: 60, peak: 4 }],
  heavy: [{ h: "e4445bffffff", cc: "CA", net: "OVH Hosting, Inc.", total: 0, away: 1624, k: { asked: 1624 }, srv: 1, ua: evil }, { h: "aaaaaaffffff", cc: "IN", net: "Reliance Jio", total: 700, k: { pib: 700 } }],
  heavyBefore: [{ h: "bbbbbbffffff", cc: "DE", net: "Hetzner", total: 600, k: { pib: 600 }, srv: 1, ua: "ExampleBot/1.0" }] };
for (const [w, dark] of [[320, 0], [360, 1], [412, 0], [1280, 0], [1280, 1]]) jobs.push(async () => {
  const name = `Console ${w} ${dark ? "dark" : "light"}`, cx = await br.newContext({ viewport: { width: w, height: 900 } });
  await cx.addInitScript(d => { localStorage.setItem("adminKey", "k"); localStorage.setItem("theme:console", d ? "dark" : "light"); }, dark);
  await cx.route("https://api.mktflash.in/**", rt => { const p = new URL(rt.request().url()).pathname; return rt.request().method() === "OPTIONS" ? rt.fulfill({ status: 204, headers: H }) : p === "/ai/console" ? rt.fulfill({ headers: H, json: { at: Date.now(), visitors } }) : p === "/chat/admin/list" ? rt.fulfill({ headers: H, json: { counts: {}, rows: [] } }) : rt.fulfill({ status: 404, headers: H, json: {} }); });
  const pg = await cx.newPage(); pg.on("pageerror", e => ok(false, name + ": " + e.message));
  await pg.goto(base + "console"); await pg.getByText("Possible scraper").first().waitFor();
  const dash = await pg.textContent("body");
  ok(/Possible scraper · OVH Hosting, Inc\., Canada, 1,624 requests/.test(dash) && /Possible scraper yesterday · Hetzner/.test(dash) && !/scraper[^·]*· Reliance/.test(dash), name + ": the Dashboard warns about servers, today and yesterday, not about a busy phone network");
  await pg.getByText("Possible scraper").first().click(); await pg.getByRole("heading", { name: "Bot visits today" }).waitFor();
  const v = await pg.textContent("body"), wide = await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  ok(/1,540/.test(v) && /1,624/.test(v) && v.includes(evil) && !await pg.evaluate(() => window.HACK) && !wide, name + ": bots apart, box stops counted, a made-up name is only text, nothing sticks out");
  if (shots) { await pg.getByRole("heading", { name: "Bot visits today" }).scrollIntoViewIfNeeded(); await pg.screenshot({ path: `${shots}/console-${w}-${dark}.png`, fullPage: true }); }
  await cx.close();
});
for (let i = 0; i < jobs.length; i += 5) await Promise.all(jobs.slice(i, i + 5).map(f => f().catch(e => ok(false, e.message.slice(0, 300)))));
await br.close(); srv.close(); console.log(bad ? bad + " failed" : "all ok"); process.exit(bad ? 1 : 0);
