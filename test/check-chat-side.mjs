// Chat beside every side page on computers (owner, 24 Dec): full screen only while it's open, back to 1,240 px when closed.
//   node test/check-chat-side.mjs [folder for screenshots]   (Playwright, local; made-up chat room, no real connection)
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
  
  page.go = async u => { await page.goto(URL0 + u); await page.waitForTimeout(900); };
  return { page, ctx, seen };
}
const box = (page, s) => page.locator(s).first().boundingBox();
const shot = (page, n) => shots && page.screenshot({ path: path.join(shots, n + ".png") });
const wide = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);



const PAGES = ["archive", "notebook", "policy", "pib", "mustread", "signals", "radar"]; // Radar = the readers' preview here; the real one = last check
const state = page => page.evaluate(() => { const R = s => document.querySelector(s)?.getBoundingClientRect(), h = R("header"), w = R(".wrap");
  return { icons: [...document.querySelectorAll(".pg-mrow a")].map(a => Math.round(a.getBoundingClientRect().left)).join(), head: Math.round(h.width), left: Math.round(w.left), wrap: Math.round(w.width), over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    media: [...document.querySelectorAll("style")].flatMap(s => [...s.sheet.cssRules].filter(r => r.media).map(r => r.media.mediaText)).join("|") }; });
await Promise.all([[1001, 700], [1428, 700], [1920, 950]].map(async ([w, height]) => {
  const { page, ctx, seen } = await open(w, { height });
  const icons = new Set();
  for (const p of PAGES) {
    const n = `${w} ${p}: `; await page.go(p);
    const a = await state(page); check(a.wrap <= 1240 && !await page.locator(".pg-chat").count(), n + `chat closed: the page as before (${a.wrap} px)`);
    await page.click('.pg-mrow [data-m="chat"]'); const f = page.frameLocator("#chatFrame"); await f.locator("#msgIn").waitFor(); await page.waitForTimeout(150);
    const b = await state(page), pane = await box(page, ".pg-chat"), head = await box(page, "header"), out = await page.evaluate(x => [...document.querySelectorAll("main *,.wrap > :not(header) *")].filter(e => e.getClientRects().length && !e.closest("header,.pg-chat,[hidden]") && getComputedStyle(e).position !== "fixed" && e.getBoundingClientRect().right > x + 1 && ![...(function* (q) { while ((q = q.parentElement)) yield q; })(e)].some(q => /auto|scroll|hidden|clip/.test(getComputedStyle(q).overflowX) && q !== document.body && q !== document.documentElement)).slice(0, 3).map(e => e.id || e.className || e.tagName), pane.x);
    const m = await page.evaluate(() => { const R = e => e.getBoundingClientRect(), h = R(document.querySelector("header")), k = [...document.querySelectorAll(".pg-mrow a,header > :not(nav)")].filter(e => e.offsetWidth).map(e => [e.dataset.m || e.id || e.className, R(e)]).sort((a, b) => a[1].left - b[1].left);
      const names = [...document.querySelectorAll(".pg-mrow .pg-mn")].filter(e => e.offsetWidth).map(e => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); });
      return { bad: [...k.filter((x, i) => i && x[1].left < k[i - 1][1].right - .5).map(x => x[0]), ...names.filter((x, i) => i && x.left < names[i - 1].right + 1.5).map(x => "name " + Math.round(x.left))], n: names.length, end: h.right }; });
    check(page.url() === URL0 + p && b.left === 0 && Math.abs(m.end - pane.x) < 2 && pane.y <= 4 && Math.abs(pane.x + pane.width - await page.evaluate(() => document.documentElement.offsetWidth)) < 1, n + `chat open: up to the very top (${pane.y}), the menu ends where it starts (${m.end} | ${pane.x})`);
    check(m.n === 8 && !m.bad.length, n + `all 8 other pages in the menu, nothing touches ${m.bad}`); icons.add(b.icons);
    check(b.over <= 0 && !out.length, n + `nothing runs under the chat ${out} ${b.over}`); await shot(page, `side-${p}-${w}`);
    check(/3 online/.test(await f.locator(".hero .when").innerText()), "on other pages the chat still says how many are online");
    await f.locator("#msgIn").fill("half a thought"); await f.locator("#paneClose").click(); await page.waitForTimeout(150);
    const c = await state(page); check(JSON.stringify(c) === JSON.stringify(a) && seen.chat === 0, n + "closed: exactly the old page again, chat left");
    if (p === "policy") { await page.click('.pg-mrow [data-m="chat"]'); await f.locator("#msgIn").waitFor(); await page.waitForTimeout(300); check(await f.locator("#msgIn").inputValue() === "half a thought", n + "a half-written message comes back"); await f.locator("#msgIn").fill(""); await f.locator("#paneClose").click(); check(!await page.locator(".pg-chat").count() && await page.locator('.pg-mrow [data-m="chat"]').isVisible(), n + "✕ closes it, the Chat icon is back"); }
  }
  check(icons.size === 1, `${w}: with the chat open the icons stand in the same place on every page ${[...icons].join(' / ')}`);
  // stays open from page to page, on the live feed too, until closed
  await page.click('.pg-mrow [data-m="chat"]'); await page.go("policy"); await page.frameLocator("#chatFrame").locator("#msgIn").waitFor();
  check(await page.locator(".pg-chat").isVisible(), `${w}: open on the next page too`);
  await page.evaluate(() => { document.querySelector("#main,main")?.scrollIntoView(); scrollTo(0, 600); }); await page.waitForTimeout(150);
  const line = () => page.evaluate(() => { const e = [...document.querySelectorAll("main *")].find(e => !e.children.length && e.textContent.trim().length > 12 && e.getBoundingClientRect().top > 200 && !e.closest(".sech,.sec > button")); return [e.textContent, Math.round(e.getBoundingClientRect().top)]; });
  const [txt, y] = await line(); await page.locator(".pg-chat > i").press("ArrowLeft"); await page.evaluate(() => document.querySelector('.pg-mrow [data-m="chat"]').click()); // (a Playwright click scrolls the page itself)
  await page.waitForTimeout(150);
  const all = await page.evaluate(t => [...document.querySelectorAll("main *")].filter(e => !e.children.length && e.textContent === t).map(e => Math.round(e.getBoundingClientRect().top)), txt), y2 = all.sort((p, q) => Math.abs(p - y) - Math.abs(q - y))[0];
  check(Math.abs(y2 - y) < 40, `${w}: closing keeps your place (${y} → ${y2}) ${txt.slice(0, 40)} ${all}`);
  await page.evaluate(() => { localStorage.chatPane = "1"; }); await page.go(""); await page.waitForSelector("html.chatopen"); check(true, `${w}: and beside the live feed`);
  await ctx.close();
}));
for (const [w, pw] of [[1001, 300], [1100, 340], [1250, 370], [1428, 371], [1428, 420]]) { // the chat's own title row, admin device: everything visible, nothing on top of each other
  const { page, ctx } = await open(w, { ls: { adminKey: "k", chatPane: "1", chatPaneW: String(pw) } }); await page.go("pib"); const f = page.frameLocator("#chatFrame"); await f.locator("#adminBtn").waitFor(); await page.waitForTimeout(400);
  const t = await f.locator(".hero").evaluate(h => { const T = h.getBoundingClientRect(), k = [...h.querySelectorAll("h1,.when,#findBtn,#rules summary,.szb button,#adminBtn,.pbtns button")].map(e => { const g = document.createRange(); g.selectNodeContents(e); const r = e.matches("h1,.when") ? g.getBoundingClientRect() : e.getBoundingClientRect(); return { n: e.id || e.className || e.tagName, l: r.left, r: r.right, t: r.top }; }).filter(x => x.t < T.bottom - 15);
    return { w: Math.round(T.width), n: k.length, when: k.some(x => x.n === "when"), bad: k.filter((x, i) => x.l < T.left || x.r > T.right + 1 || (i && x.l < k[i - 1].r - 1)).map(x => x.n), cut: h.querySelector(".htext").getBoundingClientRect().right < k[0].r }; });
  check(t.n >= 8 && (t.when || t.w < 330) && !t.bad.length && !t.cut, `${w}: chat title row, admin, ${t.w} px wide: ${t.n} things in a row, "N online" ${t.when ? "shown" : "left out"} ${t.bad} ${t.cut}`); await shot(page, `title-${w}-${pw}`); await ctx.close();
}
// The real Radar (admin device, made-up stories) beside the chat: every tab, nothing under the chat, menus stay beside it, closing gives the old page back
await Promise.all([1001, 1280, 1428].map(async w => {
  const src = fs.readFileSync(path.join(docs, "../test/check-radar-live.mjs"), "utf8"), stories = new Function(src.slice(src.indexOf("const names ="), src.indexOf("const srv =")) + ";return feed(evs)")();
  for (const v of ["watch", "new", "company"]) {
    const n = `${w} Radar ${v}: `, { page, ctx } = await open(w, { ls: { adminKey: "k", radarView: v } });
    await ctx.route("https://api.mktflash.in/ai/radar/feed**", r => r.fulfill({ json: stories, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } }));
    await ctx.addInitScript(v => { sessionStorage.radarView = v; }, v);
    const see = () => page.evaluate(() => { const R = e => e.getBoundingClientRect(), P = document.querySelector(".pg-chat"), x = P ? R(P).left : innerWidth, held = q => { while ((q = q.parentElement) && q !== document.body) if (/auto|scroll|hidden|clip/.test(getComputedStyle(q).overflowX)) return true; };
      const names = [...document.querySelectorAll(".pg-mrow .pg-mn")].filter(e => e.offsetWidth).map(e => { const g = document.createRange(); g.selectNodeContents(e); return R(g); }), st = [...document.querySelectorAll(".th > .st")].map(R);
      return { wrap: document.querySelector(".wrap").clientWidth, main: Math.round(R(document.querySelector("main")).right), out: [...document.querySelectorAll("main *")].filter(e => e.getClientRects().length && R(e).right > x + 1 && !held(e)).length, over: Math.max(0, document.documentElement.scrollWidth - innerWidth),
        touch: names.filter((r, i) => i && r.left < names[i - 1].right + 1.5).length, cover: st.filter((a, i) => st.slice(i + 1).some(b => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)).length, news: document.querySelector(".lvs canvas")?.clientWidth }; });
    await page.go("radar"); await page.waitForTimeout(500); const a = await see(); await page.click('.pg-mrow [data-m="chat"]'); await page.frameLocator("#chatFrame").locator("#adminBtn").waitFor(); await page.waitForTimeout(600);
    const o = await see(), x = (await box(page, ".pg-chat")).x; check(Math.abs(o.main - x) < 2 && !o.out && !o.over && !o.touch && !o.cover && (v !== "new" || o.news < x), n + "chat beside it " + JSON.stringify(o)); await shot(page, `radar-${v}-${w}`);
    if (v === "company") for (const k of ["per", "co"]) { await page.locator(`[data-a="pop"][data-id="${k}"]`).first().click(); const p = await box(page, ".pop"); check(p.x >= 0 && p.x + p.width <= x, n + `menu "${k}" beside the chat`); await page.keyboard.press("Escape"); }
    await page.frameLocator("#chatFrame").locator("#paneClose").click(); await page.waitForTimeout(600); const c = await see(); check(JSON.stringify(c) === JSON.stringify(a), n + "closed: the old page again"); await ctx.close();
  }
}));
{ // little room: Chat is its own page, as before; phones untouched
  const { page, ctx } = await open(900); await page.go("pib"); await page.click('.pg-mrow [data-m="chat"]'); await page.waitForURL(/chat$/); check(true, "900: opens the full chat page"); await ctx.close();
  const m = await open(360, { ls: { chatPane: "1" } }); await m.page.go("pib"); check(!await m.page.locator(".pg-chat").count(), "360: no panel on phones"); await m.ctx.close();
}
check(!errors.length, `no page errors ${errors}`);
await browser.close(); server.close(); process.exit(failed ? 1 : 0);
