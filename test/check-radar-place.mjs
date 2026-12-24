// Playwright, local (not in CI): Radar's "You left here" on two devices with the same sync code (real sync.js and the server's own merging rules).
// What the computer has shown is not new on the phone; an older place never pushes a newer one back; nothing is sent while nothing changes.
// node test/check-radar-place.mjs [folder for pictures]
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { mergeFields, changesSince } from "../worker/sync.js";
const { chromium } = createRequire(import.meta.url)("playwright"), out = process.argv[2], root = new URL("../docs/", import.meta.url);
let bad = 0; const ok = (c, t) => { if (!c) { bad++; console.log("FAIL " + t); } };
const cos = ["Amber Cinemas", "Birch Networks", "Cedar Insulators"].map((name, i) => ({ cid: i + 1, lid: "INE" + i, name, place: "Pune", checked: "2026-12-23T06:00:00Z", about: name, moves: [], sig: [] }));
let id = 0; const ago = h => new Date(Date.now() - h * 36e5).toISOString();
const ev = h => { const n = ++id, k = "h:" + n; return { id: n, title: "Story " + n, t: ago(h), s: [{ k, src: "h", t: ago(h), title: "Story " + n, site: "Mint", link: "https://example.com/" + n }], m: [{ k, cid: n % 3 + 1, w: "Its customers buy more of it.", a: 0, c: "demand", t: "Demand", p: 0, r: 1, at: ago(h) }] }; };
const list = Array.from({ length: 12 }, (_, i) => ev(1 + i)); // Story 1 = the newest
const doc = { m: 0, f: {} }; let posts = 0;
const srv = createServer(async (q, r) => { const p = q.url.split("?")[0].slice(1); try { r.writeHead(200, { "content-type": { html: "text/html", js: "text/javascript", svg: "image/svg+xml", json: "application/json", woff2: "font/woff2" }[(/\.(\w+)$/.exec(p) || [, "html"])[1]] || "text/plain" }); r.end(await readFile(new URL(/\./.test(p) ? p : p + ".html", root))); } catch { r.end(); } }).listen(0);
await new Promise(r => srv.on("listening", r)); const b = await chromium.launch(), URL0 = `http://localhost:${srv.address().port}/radar`;
const device = async (w, h, left) => {
  const c = await b.newContext({ viewport: { width: w, height: h }, serviceWorkers: "block" }), p = await c.newPage(); p.on("pageerror", e => ok(0, w + ": " + e.message));
  await c.route("https://api.mktflash.in/**", q => { const u = new URL(q.request().url()); let a = { ok: true };
    if (/radar\/feed/.test(u)) a = { cos, events: [...list].sort((x, y) => x.t < y.t ? 1 : -1), money: {}, waiting: 0, learn: {} };
    else if (u.pathname === "/sync") { let since = +u.searchParams.get("since"); if (q.request().method() === "POST") { posts++; const d = JSON.parse(q.request().postData()); since = d.since; mergeFields(doc, d.f, Date.now()); } a = { m: doc.m, f: changesSince(doc, since) }; }
    return q.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, contentType: "application/json", body: JSON.stringify(a) }); });
  await c.addInitScript(l => { localStorage.setItem("adminKey", "x"); localStorage.setItem("syncCode", "ABCD-EFGH-JKMN-PQRS"); if (!localStorage.getItem("radarLeft")) localStorage.setItem("radarLeft", l); }, JSON.stringify({ at: left, from: left, t: 0 }));
  await p.goto(URL0); await p.waitForSelector(".ls.on"); return { c, p, n: async () => +await p.textContent("#views .nn"), line: async () => await p.locator(".lleft").getAttribute("hidden") === null };
};
const a = await device(1280, 800, ago(5.5)); await a.p.waitForTimeout(500); ok(await a.line(), "computer: a line"); await a.p.waitForTimeout(13500);
ok(doc.f["set:radarAt"]?.v === list[0].m[0].at, "the computer's place reached the server: " + JSON.stringify(doc.f["set:radarAt"]));
const f = await device(390, 800, ago(9.5)); await f.p.waitForTimeout(2500); ok(await f.n() === 0 && !await f.line(), "phone: nothing is new, all of it was on the computer: " + await f.n()); await f.c.close();
const quiet = posts; list.push(ev(.4), ev(.3)); await a.p.waitForTimeout(12000); ok(posts <= quiet + 2, "no chatter: " + (posts - quiet));
const g = await device(390, 800, ago(9.5)); await g.p.waitForTimeout(1200); ok(await g.line(), "phone: two came in since, a line under them"); if (out) await g.p.screenshot({ path: out + "/place-phone.png" });
ok(await g.p.evaluate(() => { const y = document.querySelector(".lleft").getBoundingClientRect().top; return [...document.querySelectorAll(".ls")].filter(e => getComputedStyle(e).visibility !== "hidden" && e.getBoundingClientRect().bottom <= y + 2).length; }) === 2, "exactly the two are above it");
await g.p.waitForTimeout(13000); ok(doc.f["set:radarAt"].v === list.at(-1).m[0].at, "the phone's place went out");
ok(await a.line(), "computer: its line stays while it is open"); await a.p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await a.p.waitForTimeout(3500); ok(await a.n() === 0, "computer: the two aren't counted as new, they were on the phone: " + await a.n());
ok(await a.p.evaluate(() => localStorage.getItem("radarAt")) === list.at(-1).m[0].at, "an older place never wins");
await b.close(); srv.close(); console.log(bad ? bad + " problems" : "Radar place OK"); process.exit(bad ? 1 : 0);
