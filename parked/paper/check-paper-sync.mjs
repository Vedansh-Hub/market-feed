// Playwright (local, not in CI): two devices read the same paper with sync on. The real docs/ pages and the real
// worker/sync.js (node:sqlite), a made-up paper, and a stand-in for the live "changed" connection.
//   node test/check-paper-sync.mjs
import { createRequire } from "node:module";
import { readFileSync, existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { syncAnswer } from "../../worker/sync.js";
const { chromium } = createRequire(import.meta.url)("playwright");
let bad = 0;
const ok = (c, m) => { console.log(`${c ? "OK  " : "FAIL"} ${m}`); if (!c) bad++; };
const sql = new DatabaseSync(":memory:");
const db = { all: async (q, ...p) => sql.prepare(q).all(...p), batch: async l => l.map(([q, p]) => ({ meta: { changes: Number(sql.prepare(q).run(...p).changes) } })) };

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const story = (id, i) => ({ id, p: i + 1, sec: "News", h: "Story " + id, o: "Opening lines.", w: 300, a: 10, l: "https://example.com/" + id });
const mint = { paper: "mint", name: "Mint", stories: ["m1", "m2", "m3", "m4", "m5", "m6"].map(story) };
const et = { paper: "et", name: "ET", stories: ["e1", "e2"].map(story) };
let papers = [mint];
let posts = 0;
const socks = new Set();
const docs = new URL("../../docs/", import.meta.url).pathname;
const TYPE = { html: "text/html", js: "text/javascript", json: "application/json", woff2: "font/woff2", png: "image/png" };

const browser = await chromium.launch();
async function device(name, width) {
  const ctx = await browser.newContext({ viewport: { width, height: 850 }, serviceWorkers: "block" });
  ctx.errors = [];
  await ctx.route("**/*", async route => {
    const req = route.request(), u = new URL(req.url());
    if (u.host === "mktflash.in") {
      let f = docs + u.pathname.slice(1); if (!/\.\w+$/.test(f)) f += ".html";
      return existsSync(f) ? route.fulfill({ body: readFileSync(f), contentType: TYPE[f.split(".").pop()] || "text/plain" }) : route.fulfill({ status: 404 });
    }
    const headers = { "Access-Control-Allow-Origin": "https://mktflash.in" };
    if (u.pathname === "/paper") return route.fulfill({ headers, json: { day: today, days: [[today, 6]], papers } });
    if (u.pathname === "/sync") {
      if (ctx.down) return route.abort();
      const body = req.postData(); if (body) posts++;
      const r = await syncAnswer(db, new Request(u, body ? { method: "POST", body } : {}), u);
      const from = r.headers.get("X-Sync-From");
      if (r.headers.get("X-Sync-Changed")) for (const s of socks) if (s.d !== from) s.ws.send('{"type":"changed"}');
      return route.fulfill({ status: r.status, headers, body: await r.text(), contentType: "application/json" });
    }
    return route.fulfill({ status: 404, headers, body: "" });
  });
  await ctx.routeWebSocket(/api\.mktflash\.in/, ws => {
    const u = new URL(ws.url()); if (u.pathname !== "/sync/ws") return;
    const s = { ws, d: u.searchParams.get("d") }; socks.add(s); ws.onClose(() => socks.delete(s)); ws.onMessage(() => {});
  });
  const page = await ctx.newPage();
  page.on("pageerror", e => { ctx.errors.push(e.message); console.log(name, "page error:", e.message); });
  await page.goto("https://mktflash.in/paper"); await page.waitForSelector("#deck .c1 :is(h2,h3)", { timeout: 8000 });
  return { ctx, page, name };
}
const head = d => d.page.evaluate(() => document.querySelector("#deck .c1 :is(h2,h3)").textContent);
const ring = d => d.page.evaluate(() => document.querySelector("#ring .l b").textContent);
const skip = async (d, n = 1) => { for (let i = 0; i < n; i++) { const h = await head(d); await d.page.keyboard.press("ArrowLeft"); await d.page.waitForFunction(x => document.querySelector("#deck .c1 :is(h2,h3)").textContent !== x, h); } };
const until = async (f, want, ms = 9000) => { const end = Date.now() + ms; let v; do { v = await f(); if (v === want) return v; await new Promise(r => setTimeout(r, 100)); } while (Date.now() < end); return v; };
const idle = d => d.page.evaluate(() => { const n = Date.now; Date.now = () => n() + 61e3; }); // nobody touched it for a minute

const phone = await device("phone", 360), laptop = await device("laptop", 1280);
// Phone read two before sync existed (the old way of storing it).
await phone.page.evaluate(d => localStorage.setItem("paperState", JSON.stringify({ [d]: { pos: 2, read: ["m1", "m2"] } })), today);
await phone.page.reload(); await phone.page.waitForSelector("#deck .c1 :is(h2,h3)", { timeout: 8000 });
ok(await head(phone) === "Story m3" && await ring(phone) === "2 of 6", "a place saved before this version still opens where it was");
await phone.page.evaluate(() => MKTSync.turnOn());
const code = await phone.page.evaluate(() => MKTSync.code);
ok(await laptop.page.evaluate(c => MKTSync.join(c), code) === "ok", "the laptop joins with the code");
ok(await until(() => head(laptop), "Story m3") === "Story m3" && await ring(laptop) === "2 of 6", "the laptop opens at the phone's story, 2 of 6 read");

await skip(phone);
ok(await until(() => head(laptop), "Story m4") === "Story m4", "an open, untouched laptop follows the phone");
await laptop.page.screenshot({ path: "/tmp/laptop.png" });

// Both read at once while the laptop is in use: marks arrive, the card stays put.
await laptop.page.mouse.click(5, 5);
await skip(phone);
await until(() => ring(laptop), "4 of 6");
ok(await ring(laptop) === "4 of 6" && await head(laptop) === "Story m4", "while you're using the laptop its card stays; only the marks are updated");

// Offline on both sides, then back: everything adds up.
phone.ctx.down = laptop.ctx.down = true;
await laptop.page.click('#next [data-go="5"]', { timeout: 5000 }); await skip(laptop);      // laptop reads m6
await skip(phone);                                                       // phone reads m5
phone.ctx.down = laptop.ctx.down = false;
for (const d of [phone, laptop]) await d.page.evaluate(() => MKTSync.now());
ok(await until(() => ring(phone), "6 of 6", 20000) === "6 of 6" && await until(() => ring(laptop), "6 of 6", 20000) === "6 of 6", "read offline on both: all 6 are counted on both");
const done = d => d.page.evaluate(() => localStorage.getItem("paperDone"));
ok(await until(() => done(phone), JSON.stringify([today])) === JSON.stringify([today]), "finished on the laptop = finished on the phone (streak)");

// Undo travels too.
await laptop.page.keyboard.press("u");
ok(await until(() => ring(phone), "5 of 6") === "5 of 6", "an undo on the laptop also counts on the phone");
await skip(laptop);
await until(() => ring(phone), "6 of 6");

// ET comes out later: the finished paper opens at ET's first story, not at the end.
papers = [mint, et];
for (const d of [phone, laptop]) { await d.page.reload(); await d.page.waitForSelector("#deck .c1 :is(h2,h3)", { timeout: 8000 }); }
ok(await until(() => head(phone), "Story e1") === "Story e1" && await until(() => head(laptop), "Story e1") === "Story e1", "ET arriving after you finished Mint: both open at ET's first story");

// Opening or leaving open changes nothing, and nothing is sent back and forth.
await idle(phone); await idle(laptop);
await new Promise(r => setTimeout(r, 3000)); const n = posts; await new Promise(r => setTimeout(r, 6000));
ok(posts === n, `quiet when nobody reads (${posts - n} uploads in 6 s)`);

// A device that is not synced keeps everything to itself.
const other = await device("other", 412);
await skip(other); await other.page.reload(); await other.page.waitForSelector("#deck .c1 :is(h2,h3)", { timeout: 8000 });
ok(await head(other) === "Story m2" && await ring(other) === "1 of 8", "without sync the place is kept on the device as before");
for (const d of [phone, laptop, other]) {
  ok(await d.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${d.name}: no sideways scroll`);
  ok(!d.ctx.errors.length, `${d.name}: no page errors`);
}
await browser.close();
console.log(bad ? `\n${bad} check(s) failed` : "\nAll paper sync checks passed");
process.exit(bad ? 1 : 0);
