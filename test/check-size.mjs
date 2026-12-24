// Full screen while the chat is open + size slider in the Aa menu (owner, 24 Dec): computers resize everything together, phones the headlines.
//   node test/check-size.mjs [folder for screenshots]   (Playwright, local; made-up chat room, no real connection)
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
async function open(width, { member = true, theme = "light", ls = {}, height = 800, scale = 1 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, ...(width <= 600 ? { isMobile: true, hasTouch: true } : {}) });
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
  const page = await ctx.newPage(); page.setDefaultTimeout(8000); page.on("pageerror", e => errors.push(e.message)); page.on("console", m => m.type() === "error" && /Content Security|Refused/.test(m.text()) && errors.push(m.text()));
  await page.goto(URL0); await page.waitForSelector(".item");
  return { page, ctx, seen };
}
const box = (page, s) => page.locator(s).first().boundingBox();
const shot = (page, n) => shots && page.screenshot({ path: path.join(shots, n + ".png") });
const wide = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);


const h3 = page => page.evaluate(() => document.querySelector(".item h3 a").getClientRects()[0].height);
const at = page => page.evaluate(() => { const l = document.querySelector(".top").getBoundingClientRect().bottom, e = [...document.querySelectorAll(".item")].find(e => e.getBoundingClientRect().bottom > l); return [e.dataset.id, e.getBoundingClientRect().top]; });
const topOf = (page, id) => page.evaluate(id => [...document.querySelectorAll(".item")].find(e => e.dataset.id === id).getBoundingClientRect().top, id);

// The top row stays one line with the widest texts it can have (owner, 24 Dec: "drifted lower"), chat closed and open
await Promise.all([[1428, 100], [1428, 130], [1280, 100], [1240, 100], [1211, 100], [1156, 100], [1101, 100], [1001, 100]].map(async ([w, size]) => {
  const { page, ctx } = await open(w, { ls: { adminKey: "x", fontSize: String(size) } });
  for (const chat of [false, true]) {
    if (chat) { await page.click("#chatBtn"); await page.frameLocator("#chatFrame").locator("#msgIn").waitFor(); await page.waitForTimeout(400); }
    const bad = await page.evaluate(() => {
      const $ = s => document.querySelector(s), bad = [];
      $("#live").hidden = false; $("#viewers").lastChild.textContent = "999"; $("#nHot").textContent = "188"; $("#nSoft").textContent = "888";
      for (const label of ["Closing session", "Markets closed", "Markets open"]) for (const live of ["Live", "Connecting…"]) { // the people count shows only while Live
        $("#mkt .mlab").textContent = label; $("#live").textContent = live; $("#viewers").hidden = live !== "Live";
        const b = $(".brand").getBoundingClientRect(), t = $(".tools").getBoundingClientRect(), s = $(".status").getBoundingClientRect(), slim = document.documentElement.classList.contains("chatslim");
        if (t.top > b.bottom || (!slim && s.top > b.bottom) || s.height > 45) bad.push(`${label} + ${live}: ${Math.round([...document.querySelectorAll('.brand,.status,.tools')].reduce((n, e) => n + e.offsetWidth, 32) - $('.top').clientWidth + 40)} px too wide`);
      }
      return bad;
    });
    check(!bad.length, `${w} at ${size}%: top row on one line, chat ${chat ? "open" : "closed"} ${bad}`);
    if (!chat) await shot(page, `top-${w}-${size}`);
  }
  await ctx.close();
}));

// ... and at every width from the smallest phone to a big monitor
await Promise.all([[320, 600, 4], [601, 1000, 9], [1001, 1300, 6], [1340, 2600, 90]].map(async ([from, to, step]) => {
  const { page, ctx } = await open(from, { ls: { adminKey: "x" } }), bad = [];
  for (let w = from; w <= to; w += step) {
    await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(60);
    const what = await page.evaluate(() => {
      const $ = s => document.querySelector(s), rect = e => e.getBoundingClientRect(), out = new Set();
      $("#live").hidden = false; $("#viewers").lastChild.textContent = "999"; $("#nHot").textContent = "188"; $("#nSoft").textContent = "888";
      for (const label of ["Closing session", "Markets closed"]) for (const live of ["Live", "Connecting…"]) {
        $("#mkt .mlab").textContent = label; $("#live").textContent = live; $("#viewers").hidden = live !== "Live";
        const kids = [...$(".status").children].filter(e => e.offsetWidth).map(rect);
        if (rect($(".tools")).top >= rect($(".brand")).bottom) out.add("icons under the logo");
        if (Math.max(...kids.map(k => k.top)) >= Math.min(...kids.map(k => k.bottom))) out.add("status on two lines");
        if (Math.max(...kids.map(k => k.right)) > innerWidth || document.documentElement.scrollWidth > innerWidth) out.add("cut off");
      }
      return [...out].join(", ");
    });
    if (what) bad.push(`${w}: ${what}`);
  }
  check(!bad.length, `top row in order at every width ${from}-${to} ${bad.slice(0, 5).join(" | ")}`);
  await ctx.close();
}));

await Promise.all([[1428, 700, 1.33, "dark"], [1280, 800, 1, "light"], [1920, 1000, 1, "light"], [2560, 1300, 1, "dark"]].map(async ([w, height, scale, theme]) => {
  const { page, ctx } = await open(w, { theme, height, scale }), n = `${w}: `;
  const top = await box(page, ".top"), acts = await page.locator(".item .acts").first().evaluate(e => getComputedStyle(e).flexDirection);
  check(Math.abs(top.width - Math.min(w, 1240)) < 1 && Math.abs(top.x - (w - top.width) / 2) < 1 && acts === "column", n + `chat closed: the page as before (${top.width} px in the middle)`);
  const full = await h3(page), txt = await page.locator(".item").first().innerText();
  await page.waitForTimeout(1300); await page.evaluate(() => scrollTo(0, 1500)); await page.waitForTimeout(300);
  await page.click("#viewBtn"); const p0 = await box(page, "#viewPanel"), [id, y0] = await at(page);
  await page.locator("#viewPanel input[type=range]").fill("80"); const p1 = await box(page, "#viewPanel");
  check(Math.abs(await h3(page) / full - .8) < .03, n + "80%: headlines are 80%");
  check(Math.abs(await topOf(page, id) - y0) < 2.5, n + `the headline being read stays put (${y0} → ${await topOf(page, id)})`);
  check(Math.abs(p1.x - p0.x) < 2 && Math.abs(p1.y - p0.y) < 2 && Math.abs(p1.width - p0.width) < 2, n + `the menu doesn't move while you drag (${[p0.x, p1.x, p0.y, p1.y].map(Math.round)})`);
  check(await page.locator("#viewPanel output").innerText() === "80%", n + "says 80%"); await shot(page, `size-${w}-menu`);
  await page.keyboard.press("Escape"); await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(200);
  check(await page.locator(".item").first().innerText() === txt, n + "nothing left out of the headline");
  await page.click("#chatBtn"); const f = page.frameLocator("#chatFrame"); await f.locator("#msgIn").waitFor(); await page.waitForTimeout(400);
  check((await box(page, ".top")).x === 0 && (await box(page, ".item h3")).width <= 1101 && await page.locator(".item .acts").first().evaluate(e => getComputedStyle(e).flexDirection) === "row", n + "chat open: full screen, icons in one line");
  const pane = await box(page, "#chatPane"), msg = await f.locator("#msgIn").boundingBox(), ttop = await box(page, ".top"), day = await box(page, ".day");
  check(Math.abs(ttop.x + ttop.width - pane.x) < 1.5 && Math.abs(pane.x + pane.width - w) < 1.5, n + `chat beside it, up to the edge (${Math.round(pane.width)} px)`);
  check(msg.y + msg.height <= height + 1 && msg.x + msg.width <= w + 1, n + "the message box is in view");
  const sw = await box(page, "#imp"); check(Math.abs(sw.x + sw.width / 2 - pane.x / 2) < 3, n + `All / Important / Notable in the middle (${Math.round(sw.x + sw.width / 2)} of ${Math.round(pane.x)})`);
  check(await wide(page) <= 0, n + "no sideways scroll"); await shot(page, `size-${w}-chat`);
  await f.locator(".lc").click(); await page.waitForTimeout(400);
  check(await page.evaluate(id => { const r = [...document.querySelectorAll(".item")].find(e => e.dataset.id === id)?.getBoundingClientRect(), t = document.querySelector(".top").getBoundingClientRect().bottom; return !!r && r.top > t && r.bottom < innerHeight; }, linked.id), n + "a jump to a headline lands on it");
  const sh = page.locator(".item [data-act=share]").nth(28); await sh.scrollIntoViewIfNeeded(); await sh.click(); const b = await sh.boundingBox(), m = await box(page, "#shareMenu");
  check(m.x >= 0 && m.x + m.width <= w && (Math.abs(m.y - b.y - b.height) < 12 || Math.abs(m.y + m.height - b.y) < 12 || m.y <= 9), n + "the share menu opens at its button"); await page.keyboard.press("Escape");
  await page.evaluate(() => scrollTo(0, 900)); await page.waitForTimeout(200);
  const [tb, db, tt] = await page.evaluate(() => { const t = document.querySelector(".top").getBoundingClientRect(); return [t.bottom, Math.min(...[...document.querySelectorAll(".day")].map(e => Math.abs(e.getBoundingClientRect().top - t.bottom))), document.querySelector("#toTop").getBoundingClientRect().right]; });
  check(db < 2, n + `the date bar sticks right under the top bar (${db})`); check(tt < pane.x, n + "↑ stays left of the chat");
  await f.locator("#paneClose").click(); await page.waitForTimeout(200); const t2 = await box(page, ".top"), up = await box(page, "#toTop");
  check(Math.abs(t2.width - Math.min(w, 1240)) < 1.5 && Math.abs(up.x + up.width - t2.x - t2.width) < 24, n + `chat closed again: 1,240 px back, ↑ in its corner (${Math.round(t2.width)})`);
  await page.reload(); await page.waitForSelector(".item"); check(Math.abs(await h3(page) / full - .8) < .03, n + "still 80% after a reload");
  await page.click("#viewBtn"); await page.locator('#viewPanel [data-fs="100"]').click(); check(Math.abs(await h3(page) - full) < .6, n + "Reset = 100%");
  for (let i = 0; i < 8; i++) await page.locator('#viewPanel [data-fs="+5"]').click();
  await page.keyboard.press("Escape"); await page.waitForTimeout(100);
  check(await wide(page) <= 0, n + `biggest size (${Math.round(await h3(page) / full * 100)}%): no sideways scroll`); await shot(page, `size-${w}-big`);
  await ctx.close();
}));
await Promise.all([360, 412, 800].map(async w => {
  const { page, ctx } = await open(w), n = `${w}: `, full = await h3(page), top = await box(page, ".top");
  await page.click("#viewBtn"); await shot(page, `size-${w}-menu`); await page.locator("#viewPanel input[type=range]").fill("80");
  check(Math.abs(await h3(page) / full - .8) < .03 && (await box(page, ".top")).height === top.height, n + "80%: headlines smaller, the top bar unchanged");
  await page.keyboard.press("Escape"); await page.evaluate(() => scrollTo(0, 0)); await shot(page, `size-${w}-80`);
  await page.click("#viewBtn"); await page.locator("#viewPanel input[type=range]").fill("130"); await page.keyboard.press("Escape"); await shot(page, `size-${w}-130`);
  check(await wide(page) <= 0, n + "130%: no sideways scroll"); await ctx.close();
}));
check(!errors.length, `no page errors ${errors}`);
await browser.close(); server.close(); process.exit(failed ? 1 : 0);
