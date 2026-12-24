import { createRequire } from "module";
import fs from "fs";
import path from "path";
import http from "http";
const { chromium } = createRequire(import.meta.url)("playwright");
const docs = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../docs"), shots = process.argv[2];
const feed = JSON.parse(fs.readFileSync(path.join(docs, "../test/sample-feed.json"), "utf8"));
const shift = Date.now() - 60e3 - Date.parse(feed.items[0].published); // the frozen sample, moved to now
feed.items.forEach(it => { it.published = new Date(Date.parse(it.published) + shift).toISOString(); });
const types = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".woff2": "font/woff2", ".png": "image/png", ".svg": "image/svg+xml" };
const server = http.createServer((q, r) => {
  let u = decodeURIComponent(q.url.split("?")[0]); if (u === "/") u = "/index.html"; if (!path.extname(u)) u += ".html";
  const f = path.join(docs, u);
  if (u === "/sw.js" || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": types[path.extname(f)] || "text/plain" }); r.end(fs.readFileSync(f));
}).listen(0);
// Chat stays on screen while you switch pages (owner, 24 Dec: "why does chat reload every time?"): the last messages come from
// this tab's own copy at once, although the room here answers only after 1.5 s; its answer then replaces the copy without a jump.
const URL0 = `http://localhost:${server.address().port}/`, now = Date.now();
let failed = 0; const check = (ok, what) => { console.log(`${ok ? "OK  " : "FAIL"} ${what}`); if (!ok) failed++; };
const errors = [], browser = await chromium.launch();
await Promise.all([1366, 1001, 400].map(async w => {
  let msgs = Array.from({ length: 60 }, (_, i) => ({ id: i + 1, name: i % 3 ? "Meera" : "Arjun", u: i % 3 ? "u2" : "u1", text: `Sample message number ${i + 1} about the market today`, at: now - (90 - i) * 60e3 })), slow = 0;
  const ctx = await browser.newContext({ viewport: { width: w, height: 800 } }), wait = () => new Promise(r => setTimeout(r, slow));
  await ctx.addInitScript(phone => { if (localStorage.theme) return; Object.assign(localStorage, { theme: "dark", tourBanOff: "1", instBanOff: String(Date.now()), chatWelcomeSeen: "1", syncCodeKept: "1", chatPane: phone ? "0" : "1", lastSeen: String(Date.now()), chatCode: "AAAA-BBBB-CCCC-DDDD", chatOk: "1", syncCode: "AAAA-BBBB-CCCC-DDDD" }); }, w < 1000);
  await ctx.route("https://api.mktflash.in/**", async r => {
    const p = new URL(r.request().url()).pathname, h = { "access-control-allow-origin": "*" };
    if (p === "/") return r.fulfill({ json: feed, headers: h });
    if (p === "/chat/me") { await wait(); return r.fulfill({ json: { status: "approved", name: "Me", handle: "me" }, headers: h }); }
    return r.fulfill({ status: 503, body: "", headers: h });
  });
  await ctx.routeWebSocket(/api\.mktflash\.in/, async ws => { if (!ws.url().includes("/chat/ws") || ws.url().includes("lite")) return; await wait(); ws.send(JSON.stringify({ type: "hello", on: true, pinned: null, muted: 0, slow: 0, here: 3, me: { u: "me" }, mine: [], msgs })); });
  const page = await ctx.newPage(); page.setDefaultTimeout(8000); page.on("pageerror", e => errors.push(e.message));
  const root = () => w < 1000 ? page.mainFrame() : page.frames().find(f => /\/chat(\.html)?$/.test(f.url()) && f !== page.mainFrame());
  const look = () => root().evaluate(() => { const l = document.querySelectorAll("#room .m"); return { n: l.length, end: Math.round(document.documentElement.scrollHeight - innerHeight - scrollY), y: Object.fromEntries([...l].map(e => [e.dataset.id, Math.round(e.getBoundingClientRect().top)])), state: document.querySelector(".hero .when").innerText, box: !!document.querySelector("#msgIn"), draft: document.querySelector("#msgIn")?.value, line: !!document.querySelector("#newline") }; });
  const go = async p => { // → ms until messages are on screen
    if (w < 1000) await page.goto(URL0 + "archive"); // phones: away and back to the Chat page
    const t = Date.now(); await page.goto(URL0 + (w < 1000 ? "chat" : p), { waitUntil: "commit" });
    for (;;) { try { if ((await look()).n) return Date.now() - t; } catch {} if (Date.now() - t > 7000) return 9999; await new Promise(r => setTimeout(r, 15)); } };
  await go("pib"); await page.waitForTimeout(300); slow = 1500;
  for (const p of ["policy", "signals", ""]) {
    const ms = await go(p), a = await look(); await page.waitForTimeout(2300); const b = await look();
    check(ms < 1400 && a.n === 60 && a.box && !/Connecting/.test(a.state), `${w} ${p || "live feed"}: messages and box there after ${ms} ms, before the room answered (1,500+ ms) ${JSON.stringify(a.state)}`);
    check(b.n === 60 && b.end < 3 && !b.line, `${w} ${p || "live feed"}: then the room's own list, still at the newest message (${b.end})`);
  }
  // (1001: the panel is narrower beside other pages than beside the feed, so the texts wrap anew)
  // reading further up, half a message typed, one message deleted and two new ones while switching
  await root().evaluate(() => { document.querySelector("#msgIn").value = "half a thought"; scrollTo(0, document.querySelector('#room .m[data-id="30"]').offsetTop - 200); }); await page.waitForTimeout(150);
  const c = await look(); msgs = msgs.filter(m => m.id !== 58).concat([61, 62].map(id => ({ id, name: "Meera", u: "u2", text: "New one " + id, at: now })));
  await go("pib"); await page.waitForTimeout(100); const d = await look(); await page.waitForTimeout(2300); const e = await look();
  check(Math.abs(d.y[30] - c.y[30]) < (w === 1001 ? 90 : 3) && Math.abs(e.y[30] - d.y[30]) < 3, `${w}: the message being read stays put (${c.y[30]} → ${d.y[30]} → ${e.y[30]})`);
  check(e.n === 61 && !e.y[58] && e.y[62] && d.draft === "half a thought" && e.draft === "half a thought", `${w}: deleted one gone, two new ones in, half-written message kept`);
  check(await root().evaluate(() => document.querySelector("#newpill b").textContent) === "2", `${w}: the ↓ button says 2 new`);
  // at the newest message: a "New messages" line, as when you come back to the tab
  await root().evaluate(() => scrollTo(0, 1e6)); await page.waitForTimeout(150); msgs = msgs.concat({ id: 63, name: "Arjun", u: "u1", text: "One more", at: now });
  await go("policy"); await page.waitForTimeout(2500); const g = await look(); check(g.line && g.end < 3 && g.y[63], `${w}: a message that came meanwhile gets the "New messages" line`);
  // another member's code: never the old copy
  await page.evaluate(() => { localStorage.chatCode = "BBBB-BBBB-CCCC-DDDD"; }); const ms = await go("pib"); check(ms > 1400, `${w}: another code on this device = no copy shown (${ms} ms)`);
  await ctx.close();
}));
check(!errors.length, `no page errors ${errors}`);
await browser.close(); server.close(); process.exit(failed ? 1 : 0);
