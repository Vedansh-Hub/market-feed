// Chat beside the live feed on computers (owner, 24 Dec: "right, inside the page"); phones keep the full page.
//   node test/check-chat-pane.mjs [folder for screenshots]   (Playwright, local; made-up chat room, no real connection)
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
  let u = decodeURIComponent(q.url.split("?")[0]); if (u === "/") u = "/index.html"; if (u === "/chat") u = "/chat.html";
  const f = path.join(docs, u);
  if (u === "/sw.js" || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": types[path.extname(f)] || "text/plain" }); r.end(fs.readFileSync(f));
}).listen(0);
const URL0 = `http://localhost:${server.address().port}/`;
let failed = 0; const check = (ok, what) => { console.log(`${ok ? "OK  " : "FAIL"} ${what}`); if (!ok) failed++; };
const errors = [], linked = feed.items[25];
const now = Date.now(), said = (id, name, u, text, min, more = {}) => ({ id, name, u, text, at: now - min * 60e3, ...more });
const hello = { type: "hello", on: true, pinned: null, muted: 0, slow: 0, here: 3, me: { u: "me" }, mine: [], msgs: [
  ...Array.from({ length: 14 }, (_, i) => said(i + 1, i % 3 ? "Meera" : "Arjun", i % 3 ? "u2" : "u1", `Sample message number ${i + 1} about the market today`, 90 - i)),
  said(20, "Meera", "u2", "This one matters", 20, { link: { url: linked.link, title: linked.title, site: linked.site, published: linked.published } }), said(21, "Me", "me", "Agreed", 5)] };
const browser = await chromium.launch();
async function open(width, { member = true, theme = "light", ls = {}, height = 800 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.addInitScript(([member, theme, ls]) => {
    if (sessionStorage.t) return; sessionStorage.t = 1;
    Object.assign(localStorage, { theme, tourBanOff: "1", instBanOff: String(Date.now()), chatWelcomeSeen: "1", syncCodeKept: "1", lastSeen: String(Date.now()) }, ls);
    if (member) Object.assign(localStorage, { chatCode: "AAAA-BBBB-CCCC-DDDD", chatOk: "1", syncCode: "AAAA-BBBB-CCCC-DDDD" });
  }, [member, theme, ls]);
  const live = new Set(), seen = { get chat() { return live.size; }, sent: [] };
  await ctx.route("https://api.mktflash.in/**", r => {
    const p = new URL(r.request().url()).pathname, h = { "access-control-allow-origin": "*" };
    if (p === "/") return r.fulfill({ json: feed, headers: h });
    if (p === "/chat/me") return r.fulfill({ json: { status: "approved", name: "Me", handle: "me" }, headers: h });
    return r.fulfill({ status: 503, body: "", headers: h });
  });
  await ctx.routeWebSocket(/api\.mktflash\.in/, ws => {
    const u = ws.url();
    if (u.includes("/chat/ws") && !u.includes("lite")) { live.add(ws); ws.onMessage(m => seen.sent.push(String(m))); ws.send(JSON.stringify(hello)); ws.onClose(() => live.delete(ws)); }
  });
  const page = await ctx.newPage(); page.on("pageerror", e => errors.push(e.message)); page.on("console", m => m.type() === "error" && /Content Security|Refused/.test(m.text()) && errors.push(m.text()));
  await page.goto(URL0); await page.waitForSelector(".item");
  return { page, ctx, seen };
}
const box = (page, s) => page.locator(s).first().boundingBox();
const shot = (page, n) => shots && page.screenshot({ path: path.join(shots, n + ".png") });
const wide = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const [w, theme] of [[1920, "light"], [1366, "dark"], [1280, "light"], [1001, "light"]]) {
  const { page, ctx, seen } = await open(w, { theme });
  const h0 = await box(page, ".item h3"), top0 = await box(page, ".top"), icon0 = await box(page, "#chatBtn");
  check(seen.chat === 0 && !await page.locator("#chatFrame").count(), `${w}: chat isn't loaded until opened`);
  await page.click("#chatBtn");
  const f = page.frameLocator("#chatFrame"); await f.locator("#msgIn").waitFor(); await page.waitForTimeout(400);
  const pane = await box(page, "#chatPane"), top = await box(page, ".top"), it = await box(page, ".item"), h1 = await box(page, ".item h3"), icon1 = await box(page, "#chatBtn");
  check(Math.abs(pane.x + pane.width - top.x - top.width) < 1.5, `${w}: panel's right edge in line with the top bar`);
  check(Math.abs(top.width - top0.width) < 1 && Math.abs(icon0.x - icon1.x) < 1, `${w}: top bar doesn't change`);
  check(Math.abs(h1.x - h0.x) < 1 && Math.abs(it.x + it.width - pane.x) < 1.5, `${w}: headlines start where they did and end at the panel (${Math.round(it.width)} px)`);
  check(await wide(page) <= 0 && await f.locator("html").evaluate(e => e.scrollWidth <= e.clientWidth), `${w}: no sideways scroll`);
  check(await f.locator("header").isHidden() && await f.locator("html").evaluate(e => getComputedStyle(e).colorScheme) === theme, `${w}: no second top bar, same ${theme} look`);
  check(await page.evaluate(() => { const a = document.querySelector('.day .dchip'), b = document.querySelector('.day .dhint'); return !b?.getClientRects().length || b.firstElementChild.getBoundingClientRect().left > a.getBoundingClientRect().right; }), `${w}: date bar doesn't overlap`);
  await shot(page, `pane-${w}`); await ctx.close();
}
{
  const { page, ctx, seen } = await open(1366); const f = page.frameLocator("#chatFrame");
  await page.waitForTimeout(1500); // the first headlines have faded in
  await page.mouse.move(400, 500); await page.mouse.wheel(0, 1200); await page.waitForTimeout(400);
  const at = () => page.evaluate(() => { const l = document.querySelector(".top").getBoundingClientRect().bottom, e = [...document.querySelectorAll(".item")].find(e => e.getBoundingClientRect().bottom > l); return e.dataset.id + "|" + Math.round(e.getBoundingClientRect().top); });
  const a = await at(); await page.click("#chatBtn"); const b = await at(); await f.locator("#msgIn").waitFor();
  check(a === b, `opening: the headline being read stays put ${a === b ? "" : a + " → " + b}`);
  await f.locator("#msgIn").fill("half a thought"); await f.locator("#paneClose").click(); await page.waitForTimeout(200);
  const c = await at();
  check(c === a, `✕: reading place kept ${c === a ? "" : a + " → " + c}`);
  check(await page.locator("#chatPane").isHidden() && seen.chat === 0, `✕: closed, left the chat (${seen.chat} connections)`);
  await page.click("#chatBtn"); await f.locator("#msgIn").waitFor(); await page.waitForTimeout(300);
  check(await f.locator("#msgIn").inputValue() === "half a thought", "a half-written message comes back");
  await f.locator("#msgIn").fill("");
  check(await f.locator(".lc em").innerText() === "Show in the feed", "a headline in the chat offers its place in the feed");
  await f.locator(".lc").click(); await page.waitForTimeout(300);
  check(ctx.pages().length === 1 && await page.evaluate(id => { const e = [...document.querySelectorAll(".item")].find(e => e.dataset.id === id), r = e?.getBoundingClientRect(); return !!r && r.top > 100 && r.bottom < innerHeight; }, linked.id), "tapping it shows it in the feed, no new tab");
  const item = page.locator(".item").nth(26); await item.scrollIntoViewIfNeeded(); await item.locator("[data-act=share]").click(); await page.locator('[data-sh="chat"]').click(); await page.waitForTimeout(300);
  check(await f.locator("#sbar").count() === 1 && page.url() === URL0, "Share → Chat puts the headline in the open panel"); await shot(page, "pane-share");
  await f.locator("#msgIn").fill("look"); await f.locator("#sendMsg").click();
  check(seen.sent.some(x => x.includes("look") && x.includes('"say"')), "sending works");
  await page.click("#themeBtn"); await page.waitForTimeout(150);
  check(await f.locator("html").evaluate(e => getComputedStyle(e).colorScheme) === "dark", "light / dark follows the feed");
  const g = await box(page, ".cgrip"); await page.mouse.move(g.x + 5, 400); await page.mouse.down(); await page.mouse.move(g.x - 75, 400, { steps: 4 }); await page.mouse.up();
  const pw = (await box(page, "#chatPane")).width; check(pw > 425 && pw < 455, `dragging the edge resizes (${pw} px)`);
  await page.reload(); await page.waitForSelector(".item"); await f.locator("#msgIn").waitFor();
  check((await box(page, "#chatPane")).width === pw, "left open: open again next time, same width");
  await page.setViewportSize({ width: 900, height: 800 }); await page.waitForTimeout(300);
  check(await page.locator("#chatPane").isHidden() && !await page.locator("#chatFrame").count(), "narrow window: panel gone");
  await page.setViewportSize({ width: 1366, height: 800 }); await f.locator("#msgIn").waitFor(); check(true, "wide again: panel back");
  await f.locator("#paneFull").click(); await page.waitForURL(/\/chat$/); await page.locator("#msgIn").waitFor();
  check(await page.locator("header").isVisible(), "full page button opens the chat page"); await ctx.close();
}
{
  const { page, ctx } = await open(1366, { member: false }); const f = page.frameLocator("#chatFrame");
  const item = page.locator(".item").nth(3); await page.click("#chatBtn"); await f.locator("#bar button").waitFor(); await shot(page, "pane-reader"); await f.locator("#bar button").click(); await f.locator("#handle").waitFor(); check(true, "reader: read-only line and join form in the panel"); await shot(page, "pane-join");
  await ctx.close();
}
for (const w of [360, 412, 900]) {
  const { page, ctx } = await open(w, { ls: { chatPane: "1" } });
  check(await page.locator("#chatPane").isHidden() && await wide(page) <= 0, `${w}: no panel, no sideways scroll`);
  if (w === 900) { await page.click("#chatBtn"); await page.waitForURL(/\/chat$/); check(true, "900: Chat opens the full page"); }
  await ctx.close();
}
check(!errors.length, "no script errors " + errors.join(" | "));
await browser.close(); server.close(); process.exit(failed ? 1 : 0);
