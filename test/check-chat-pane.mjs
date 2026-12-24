// Chat beside the live feed (owner, 24 Dec): on computers "right, inside the page", on phones a sheet that slides up from below.
//   node test/check-chat-pane.mjs [folder for screenshots] [wide|phone]   (Playwright, local; made-up chat room, no real connection)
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
  const ctx = await browser.newContext({ viewport: { width, height }, ...(width <= 600 ? { isMobile: true, hasTouch: true } : {}) });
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

// − / + in the chat's title: text and spacing of the messages step together, kept on the device, the newest message stays in view.
async function sizes(where, f, scroller, snap) {
  const m = () => f.locator("#room").evaluate(r => { const b = [...r.querySelectorAll(".bub")], h = innerHeight; const box = b.at(-1).getBoundingClientRect(), e = document.documentElement;
    return { high: r.scrollHeight, end: Math.round(e.scrollHeight - innerHeight - scrollY), over: e.scrollWidth - e.clientWidth, out: b.filter(x => x.getBoundingClientRect().right > e.clientWidth || x.getBoundingClientRect().left < 0).length, w: Math.round(Math.max(...b.map(x => x.getBoundingClientRect().width)) / e.clientWidth * 100), box: box.bottom <= h }; });
  const all = [await m()]; for (let i = 0; i < 3; i++) { await f.locator("#szLess").evaluate(b => b.click()); await f.locator("body").evaluate(() => new Promise(r => setTimeout(r, 120))); all.push(await m()); }
  if (snap) await snap("small");
  check(all.every((x, i) => !i || x.high < all[i - 1].high) && await f.locator("#szLess").isDisabled(), `${where}: − three times = more messages fit (${all.map(x => x.high).join(" > ")} px)`);
  for (let i = 0; i < 5; i++) { await f.locator("#szMore").evaluate(b => b.click()); await f.locator("body").evaluate(() => new Promise(r => setTimeout(r, 120))); all.push(await m()); }
  if (snap) await snap("big");
  check(all.at(-1).high > all[0].high && await f.locator("#szMore").isDisabled(), `${where}: + makes them bigger again`);
  check(all.every(x => x.end < 3 && x.over <= 0 && !x.out && x.box), `${where}: always at the newest message, nothing sticks out (widest ${Math.max(...all.map(x => x.w))}%) ${JSON.stringify(all.map(x => [x.end, x.over, x.out, x.box]))}`);
  await f.locator("#szLess").click(); await f.locator("#szLess").click(); check((await m()).high === all[0].high, `${where}: back to normal = as before`);
}
const only = process.argv[3]; // "wide" or "phone": just that half
if (only !== "phone") {
{ // sizes beside the feed, and on the Chat page itself
  const { page, ctx } = await open(1366, { theme: "dark" }); await page.click("#chatBtn"); const f = page.frameLocator("#chatFrame"); await f.locator("#msgIn").waitFor(); await page.waitForTimeout(400);
  await sizes("beside the feed", f, null, n => shot(page, "size-pane-" + n));
  await f.locator("#szLess").click(); await page.reload(); await f.locator("#msgIn").waitFor(); check(await f.locator("html").evaluate(e => e.classList.contains("sized") && e.style.getPropertyValue("--cz") === "0.9"), "size: kept after a reload");
  await page.evaluate(() => localStorage.setItem("chatPane", "0")); await page.evaluate(() => localStorage.removeItem("chatSize"));
  for (const w of [360, 412, 800, 1280]) { const p2 = await ctx.newPage(); await p2.setViewportSize({ width: w, height: 760 }); await p2.goto(URL0 + "chat.html"); await p2.locator("#msgIn").waitFor(); await p2.waitForTimeout(400);
    await p2.evaluate(() => scrollTo(0, 1e6)); await sizes(`Chat page ${w}`, p2.locator("html"), null, n => shot(p2, `size-page-${w}-${n}`)); await p2.evaluate(() => localStorage.removeItem("chatSize")); await p2.close(); }
  await ctx.close();
}
await Promise.all([[1920, "light"], [1366, "dark"], [1280, "light"], [1001, "light"]].map(async ([w, theme]) => {
  const { page, ctx, seen } = await open(w, { theme });
  const h0 = await box(page, ".item h3"), top0 = await box(page, ".top"), icon0 = await box(page, "#chatBtn");
  check(seen.chat === 0 && !await page.locator("#chatFrame").count(), `${w}: chat isn't loaded until opened`);
  await page.click("#chatBtn");
  const f = page.frameLocator("#chatFrame"); await f.locator("#msgIn").waitFor(); await page.waitForTimeout(400);
  const pane = await box(page, "#chatPane"), top = await box(page, ".top"), it = await box(page, ".item"), h1 = await box(page, ".item h3");
  check(Math.abs(pane.x + pane.width - w) < 1.5 && top.x === 0 && pane.y <= 4.5 && Math.abs(top.x + top.width - pane.x) < 1.5, `${w}: panel up to the top, page full screen beside it`);
  const fits = () => page.evaluate(() => {
    const t = document.querySelector(".top").getBoundingClientRect(), all = [...document.querySelectorAll(".top :is(button,a,.mkt,.livetag,.viewers,.brand)")].filter(e => e.getClientRects().length && !e.closest(".tpanel")).map(e => [e, e.getBoundingClientRect()]);
    for (const [e, r] of all) if (r.left < t.left || r.right > t.right + .5) return "outside: " + (e.id || e.className || e.textContent);
    for (const [a, x] of all) for (const [b, y] of all) if (a !== b && !a.contains(b) && !b.contains(a) && x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1) return `overlap: ${a.id || a.textContent} / ${b.id || b.textContent}`;
    return ""; });
  let bad = await fits(); check(!bad, `${w}: everything in the top bar fits (${Math.round(top.width)} × ${Math.round(top.height)} px) ${bad}`);
  await page.evaluate(() => { document.querySelector("#mkt .mlab").textContent = "Closing session"; document.querySelector("#nHot").textContent = "288"; document.querySelector("#nSoft").textContent = "888"; document.querySelectorAll(".conbtn").forEach(e => e.hidden = false); });
  bad = await fits(); check(!bad, `${w}: also with long texts ${bad}`);
  await page.click("#moreBtn"); const names = await page.locator("#morePanel .tile:visible").allInnerTexts(); await shot(page, `more-${w}`);
  check(names.join() === "Policy,PIB,Insights,Signals,Radar", `${w}: the other pages are under More (${names})`);
  await page.keyboard.press("Escape"); check(await page.locator("#morePanel").isHidden(), `${w}: Esc closes it`);
  await page.click("#searchBtn"); bad = await fits(); check(!bad && (await box(page, "#q")).width > 90, `${w}: search opens beside the filters (${Math.round((await box(page, "#q")).width)} px) ${bad}`); await page.click("#qClose");
  await page.evaluate(() => scrollTo(0, 900)); await page.waitForTimeout(150);
  check((await box(page, "#chatPane")).y === 0, `${w}: scrolled: the panel touches the top edge`); await page.evaluate(() => scrollTo(0, 0));
  check(Math.abs(h1.x - (h0.x - top0.x)) < 1 && Math.abs(it.x + it.width - pane.x) < 1.5, `${w}: headlines start at the left and end at the panel (${Math.round(it.width)} px)`);
  check(await wide(page) <= 0 && await f.locator("html").evaluate(e => e.scrollWidth <= e.clientWidth), `${w}: no sideways scroll`);
  check(await f.locator("header").isHidden() && await f.locator("html").evaluate(e => getComputedStyle(e).colorScheme) === theme, `${w}: no second top bar, same ${theme} look`);
  check(await page.evaluate(() => { const a = document.querySelector('.day .dchip'), b = document.querySelector('.day .dhint'); return !b?.getClientRects().length || b.firstElementChild.getBoundingClientRect().left > a.getBoundingClientRect().right; }), `${w}: date bar doesn't overlap`);
  await shot(page, `pane-${w}`);
  await page.evaluate(() => { document.querySelector("#mkt .mlab").textContent = "Markets open"; document.querySelectorAll(".conbtn").forEach(e => e.hidden = true); });
  await f.locator("#paneClose").click(); await page.waitForTimeout(200);
  const t2 = await box(page, ".top"), i2 = await box(page, "#chatBtn");
  check(t2.width === top0.width && Math.abs(t2.height - top0.height) < 1 && Math.abs(i2.x - icon0.x) < 2 && await page.locator("#moreBtn").count() === 0 && await page.locator(".tools > #imp").count() === 1, `${w}: closing brings the normal top bar back ${[t2.width, top0.width, t2.height, top0.height, i2.x, icon0.x].map(Math.round)}`);
  await ctx.close();
}));
// A small window or a chat dragged wide: the top bar keeps its parts on two or three lines, nothing cut off
await Promise.all([[1366, 480], [1366, 420], [1280, 300], [1100, 360], [1001, 480]].map(async ([w, cw]) => {
  const { page, ctx } = await open(w, { ls: { chatPane: "1", chatPaneW: String(cw), adminKey: "x" } });
  await page.waitForTimeout(900);
  const [room, high, out] = await page.evaluate(() => {
    document.querySelector("#mkt .mlab").textContent = "Closing session"; document.querySelector("#nHot").textContent = "288"; document.querySelector("#nSoft").textContent = "888";
    const l = document.querySelector("#live"), t = document.querySelector(".top"); l.hidden = false; l.textContent = "Connecting…";
    const r = t.getBoundingClientRect(); return [r.width, r.height, [...t.querySelectorAll("button,a,.mkt,.livetag,.viewers")].filter(e => e.getClientRects().length && e.getBoundingClientRect().right > r.right).map(e => e.id)]; });
  check(!out.length && high <= (room < 780 ? 170 : 135), `${w}, chat ${cw} wide: top bar ${Math.round(room)} × ${Math.round(high)} px ${out}`);
  if (shots) await page.screenshot({ path: path.join(shots, `x-${w}-${cw}.png`), clip: { x: 0, y: 0, width: w, height: 330 } });
  await ctx.close();
}));
{
  const { page, ctx, seen } = await open(1366); const f = page.frameLocator("#chatFrame");
  await page.waitForTimeout(1500); // the first headlines have faded in
  await page.mouse.move(400, 500); await page.mouse.wheel(0, 1200); await page.waitForTimeout(400);
  const at = () => page.evaluate(() => { const l = document.querySelector(".top").getBoundingClientRect().bottom, e = [...document.querySelectorAll(".item")].find(e => e.getBoundingClientRect().bottom > l); return e.dataset.id + "|" + Math.round(e.getBoundingClientRect().top); });
  const a = await at(); await page.click("#chatBtn"); const b = await at(); await f.locator("#msgIn").waitFor();
  await page.waitForTimeout(400);
  { const t = await f.locator(".hero .when").innerText(); check(!/online|Live|Connecting/.test(t) && !(await f.locator("#ldot").isVisible()), `beside the live feed: no "N online" (${JSON.stringify(t)})`); }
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
  await page.waitForTimeout(900); // the new colours have grown in
  const g = await box(page, ".cgrip"); await page.mouse.move(g.x + 5, 400); await page.mouse.down(); await page.mouse.move(g.x - 75, 400, { steps: 4 }); await page.mouse.up();
  const pw = (await box(page, "#chatPane")).width; check(pw > 425 && pw < 455, `dragging the edge resizes (${pw} px)`);
  await page.reload(); await page.waitForSelector(".item"); await f.locator("#msgIn").waitFor();
  check((await box(page, "#chatPane")).width === pw, "left open: open again next time, same width");
  await page.setViewportSize({ width: 900, height: 800 }); await page.waitForTimeout(300);
  check(await page.locator("#chatPane").isHidden() && !await page.locator("#chatFrame").count(), "narrow window: panel gone");
  await page.setViewportSize({ width: 1366, height: 800 }); await f.locator("#msgIn").waitFor(); check(true, "wide again: panel back");
  await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(300); await page.setViewportSize({ width: 1366, height: 800 }); await f.locator("#msgIn").waitFor();
  await page.click("#moreBtn"); check((await page.locator("#morePanel .tile:visible").allInnerTexts()).length === 5 && (await page.locator(".search > .tiles:not(.tmore) .tile").allInnerTexts()).join() === "Search,Archive,Notebook", "down to a phone's width and back: every icon in its place"); await page.keyboard.press("Escape");
  await f.locator("#paneFull").click(); await page.waitForURL(/\/chat$/); await page.locator("#msgIn").waitFor();
  check(await page.locator("header").isVisible(), "full page button opens the chat page"); await ctx.close();
}
{
  const { page, ctx } = await open(1366, { member: false }); const f = page.frameLocator("#chatFrame");
  const item = page.locator(".item").nth(3); await page.click("#chatBtn"); await f.locator("#bar button").waitFor(); await shot(page, "pane-reader"); await f.locator("#bar button").click(); await f.locator("#handle").waitFor(); check(true, "reader: read-only line and join form in the panel"); await shot(page, "pane-join");
  await ctx.close();
}
}
if (only !== "wide") {
// Phones (owner, 24 Dec): a sheet over the lower half; full screen has the newest headline on top.
for (const [w, theme] of [[360, "light"], [412, "dark"]]) {
  const { page, ctx, seen } = await open(w, { height: 740, theme, ls: { chatPane: "1" } }); const f = page.frameLocator("#chatFrame"), T = `${w}: `;
  await page.waitForTimeout(1500);
  check(await page.locator("#chatPane").isHidden() && seen.chat === 0, T + "chat isn't open by itself");
  await page.evaluate(() => scrollTo(0, 900)); await page.waitForTimeout(300); await page.evaluate(() => scrollTo(0, 860)); await page.waitForTimeout(400); // scrolling up brings the menu button back
  const y = () => page.evaluate(() => Math.round(scrollY)), y0 = await y(), mode = () => page.evaluate(() => MKTChatPane.mode);
  const openIt = async () => { await page.click(".pg-mbtn"); await page.click('.pg-mlist [data-m="chat"]'); await f.locator("#msgIn").waitFor(); await page.waitForTimeout(500); };
  await openIt();
  let p = await box(page, "#chatPane"); const top = await box(page, ".top");
  check(await mode() === "half" && Math.abs(p.y + p.height - 740) < 2 && p.width === w && p.y > top.y + top.height + 100, T + `opens over the lower half (from ${Math.round(p.y)} px)`);
  check(await y() === y0, T + "the feed above didn't move");
  check(await f.locator("#newsline").isHidden() && await f.locator("#findBtn").isVisible() && await f.locator("#rules summary").isVisible() && await f.locator("#adminBtn").count() === 0, T + "half: no headline line; search and rules in the title row, no admin menu for readers");
  check(await page.locator(".pg-mbtn").isHidden() && await page.locator("#toTop").isHidden(), T + "round buttons out of the way");
  const last = () => f.locator("#room .m").last().evaluate(e => { const c = document.querySelector("#compose .in").getBoundingClientRect().top, b = e.getBoundingClientRect().bottom; return b <= c + 1 && b > c - 80; });
  check(await last(), T + "newest message above the box"); await shot(page, `phone-half-${w}`);
  await page.evaluate(() => { for (const el of document.querySelectorAll(".item")) el.classList.add("unread"); }); // what lies behind the chat isn't "seen"
  await f.locator("#msgIn").click(); await page.waitForTimeout(500); p = await box(page, "#chatPane");
  check(await mode() === "full" && p.y === 0 && p.height === 740, T + "typing: full screen");
  const newest = await page.evaluate(() => [...document.querySelectorAll(".item h3")][0].textContent.trim());
  check((await f.locator("#newsline b").innerText()).trim() === newest && await f.locator("#newsline").isVisible(), T + "full: newest headline on top"); check(await last(), T + "full: still at the newest message"); await shot(page, `phone-full-${w}`);
  check(await wide(page) <= 0 && await f.locator("html").evaluate(e => e.scrollWidth <= e.clientWidth), T + "no sideways scroll");
  await f.locator("#msgIn").fill("hi all"); await f.locator("#sendMsg").click(); check(seen.sent.some(x => x.includes("hi all")), T + "sending works");
  await f.locator("#newsline").click(); await page.waitForTimeout(600);
  const at = id => page.evaluate(id => { const e = document.querySelector(id ? `.item[data-id="${CSS.escape(id)}"]` : ".item"), r = e.getBoundingClientRect(); return r.top >= document.querySelector(".top").getBoundingClientRect().bottom && r.top + 60 < document.querySelector("#chatPane").getBoundingClientRect().top; }, id);
  check(await mode() === "half" && await at(), T + "tapping it: half screen, headline visible above the chat");
  await f.locator("#paneFull").click(); await page.waitForTimeout(300); check(await mode() === "full", T + "arrow: full screen"); await f.locator(".lc").click(); await page.waitForTimeout(600);
  check(await mode() === "half" && await at(linked.id), T + "a chat headline shows above the chat"); await shot(page, `phone-shown-${w}`);
  const drag = async by => { const h = await f.locator(".hero h1").boundingBox(); await page.mouse.move(h.x + 60, h.y + 5); await page.mouse.down(); await page.mouse.move(h.x + 60, h.y + 5 + by, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(350); };
  await drag(-180); check(await mode() === "full", T + "drag up: full screen"); await drag(200); check(await mode() === "half", T + "drag down: half"); check(await last(), T + "messages stay at the newest");
  await drag(15); p = await box(page, "#chatPane"); check(await mode() === "half" && Math.abs(p.height - 407) < 3, T + "a small nudge changes nothing");
  const y1 = await y(); await drag(150); check(!await mode() && await page.locator("#chatFrame").count() === 0 && seen.chat === 0, T + "drag down again: closed"); check(await y() === y1, T + "feed stays where it was");
  await page.evaluate(() => scrollBy(0, 90)); await page.waitForTimeout(150); await page.evaluate(() => scrollBy(0, -50)); await page.waitForTimeout(400); await openIt(); const y2 = await y(); await page.goBack(); await page.waitForTimeout(300);
  check(!await mode() && page.url() === URL0 && await y() === y2, T + "phone's Back closes the chat, page stays");
  await page.locator(".pg-mbtn").waitFor(); await openIt(); await f.locator("#msgIn").fill("draft"); await f.locator("#paneClose").click(); await page.waitForTimeout(300);
  check(!await mode() && await page.evaluate(() => !history.state?.chat), T + "✕ closes"); 
  await page.locator(".item [data-act=share]").nth(await page.evaluate(() => [...document.querySelectorAll(".item [data-act=share]")].findIndex(e => e.getBoundingClientRect().top > 200))).click(); await page.locator('[data-sh="chat"]').click(); await f.locator("#sbar").waitFor(); await page.waitForTimeout(400);
  check(await mode() === "half" && await f.locator("#msgIn").inputValue() === "draft", T + "Share → Chat opens it with the headline, draft kept"); check(await last(), T + "newest message still above the box"); await shot(page, `phone-share-${w}`);
  // The on-screen keyboard can't be opened here, so the visible part of the screen is made shorter by hand.
  const keys = h => page.evaluate(h => { Object.defineProperty(visualViewport, "height", { configurable: true, get: () => h }); visualViewport.dispatchEvent(new Event("resize")); }, h);
  await f.locator("#msgIn").click(); await keys(430); await page.waitForTimeout(400); p = await box(page, "#chatPane");
  check(await mode() === "full" && p.y === 0 && p.height === 430 && await f.locator("#newsline").isVisible(), T + "keyboard up: chat fits exactly above it"); await shot(page, `phone-keys-${w}`);
  await keys(740); await page.waitForTimeout(700); check(await mode() === "half", T + "keyboard gone: half again"); await page.evaluate(() => { delete visualViewport.height; });
  await page.setViewportSize({ width: 740, height: w }); await page.waitForTimeout(400); p = await box(page, "#chatPane"); check(p.height === w, T + "phone on its side: whole screen");
  await ctx.close();
}
{
  const { page, ctx } = await open(360, { member: false, height: 740 }); const f = page.frameLocator("#chatFrame");
  await page.click(".pg-mbtn"); await page.click('.pg-mlist [data-m="chat"]'); await f.locator("#bar button").waitFor(); await page.waitForTimeout(400); await shot(page, "phone-reader"); await f.locator("#bar button").click(); await f.locator("#handle").click(); await page.waitForTimeout(400);
  check(await page.evaluate(() => MKTChatPane.mode) === "full", "reader on a phone: join form, full screen while typing"); await shot(page, "phone-join"); await ctx.close();
}
{
  const { page, ctx } = await open(900, { ls: { chatPane: "1" } });
  check(await page.locator("#chatPane").isHidden() && await wide(page) <= 0, "900: no panel, no sideways scroll");
  await page.click("#chatBtn"); await page.waitForURL(/\/chat$/); check(true, "900: Chat opens the full page"); await ctx.close();
}
}
// The message menu under a finger (owner, 24 Dec: Edit / Delete couldn't be reached in the half-height sheet).
if (only !== "wide") for (const [w, height, lying] of [[320, 560], [360, 740], [360, 740, true], [412, 915]]) {
  const name = `${w}${lying ? " (phone that says it has a mouse)" : ""}`, { page, ctx, seen } = await open(w, { height });
  if (lying) await ctx.addInitScript(() => { const mm = window.matchMedia.bind(window); window.matchMedia = q => q === "(hover:none)" ? { matches: false, addEventListener() {} } : mm(q); });
  await page.locator(".pg-mbtn, #chatBtn").first().waitFor({ state: "attached" });
  await page.evaluate(() => document.querySelector("#chatBtn").click());
  const f = page.frameLocator("#chatFrame"), mine = () => f.locator(".m.mine .bub").last(), menu = f.locator("#room .menu");
  await f.locator("#msgIn").waitFor(); await page.waitForTimeout(700);
  const cut = () => f.locator("body").evaluate(() => [...document.querySelectorAll("#room .menu button")].filter(b => { const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !(b === e || b.contains(e)); }).map(b => b.textContent));
  const place = () => f.locator("body").evaluate(() => Math.round(document.querySelector(".m.mine .bub").getBoundingClientRect().bottom));
  const away = async () => page.touchscreen.tap(5, (await menu.boundingBox()).y - 15);
  const y0 = await place(); await mine().tap(); await menu.waitFor(); await away(); await page.waitForTimeout(300); const y1 = await place();
  check(!await menu.count() && Math.abs(y0 - y1) <= 1, `${name}: opened and closed, the message is back where it was (${y0}, ${y1})`);
  await mine().tap(); await menu.waitFor(); const c = await cut();
  check(!c.length && await menu.locator("button").count() === 13, `${name}: tapping my message shows every choice, none cut off ${c.join(", ")}`);
  check(await f.locator("body").evaluate(() => document.querySelector(".m.sel .bub").getBoundingClientRect().bottom <= document.querySelector("#room .menu").getBoundingClientRect().top), `${name}: the message stays readable above its menu`);
  await shot(page, `menu-${w}`);
  await menu.locator("[data-act=edit]").tap(); await f.locator("#msgIn").fill("Agreed fully"); await f.locator("#sendMsg").tap(); await page.waitForTimeout(200);
  check(seen.sent.some(x => /"t":"edit"/.test(x) && /Agreed fully/.test(x)), `${name}: Edit works`);
  await page.waitForTimeout(500); await mine().tap(); await menu.locator("[data-act=delOwn]").tap(); await menu.locator("[data-act=delOwn]").tap(); await page.waitForTimeout(200);
  check(seen.sent.some(x => /"t":"del"/.test(x)), `${name}: Delete works (two taps)`);
  const b = await mine().boundingBox(), cdp = await ctx.newCDPSession(page), pt = [{ x: b.x + 20, y: b.y + b.height / 2 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt }); await page.waitForTimeout(650);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await page.waitForTimeout(300);
  check(await menu.isVisible(), `${name}: holding a message opens the menu and it stays`);
  await away(); await page.waitForTimeout(200); check(!await menu.count(), `${name}: a tap elsewhere closes it`);
  await ctx.close();
}
// Messages posted as MKT Flash: Edit on the owner's device only (24 Dec).
for (const [w, admin] of only === "wide" ? [[1280, true], [1280, false]] : only === "phone" ? [[360, true]] : [[1280, true], [1280, false], [360, true]]) {
  hello.msgs.push(said(30, "MKT Flash", "", "Welcome to the chat", 600, { official: 1 }));
  const { page, ctx } = await open(w, admin ? { ls: { adminKey: "test" } } : {}), posts = [];
  await ctx.route("https://api.mktflash.in/chat/admin/room", r => { if (r.request().method() === "POST") posts.push(r.request().postDataJSON()); return r.fulfill({ json: { ok: true }, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } }); });
  await page.evaluate(() => document.querySelector("#chatBtn").click());
  const f = page.frameLocator("#chatFrame"), m = f.locator('.m[data-id="30"]'); await f.locator("#msgIn").waitFor(); await page.waitForTimeout(700);
  if (w <= 600) await m.locator(".bub").tap(); else { await m.hover(); await m.locator(".more").click(); }
  const ed = m.locator("[data-act=edit]");
  if (!admin) check(!await ed.count(), `${w}: readers get no Edit on MKT Flash's messages`);
  else {
    const go = w <= 600 ? "tap" : "click"; await ed[go](); await f.locator("#msgIn").fill("Welcome, everyone"); await f.locator("#sendMsg")[go](); await page.waitForTimeout(300);
    check(posts.length === 1 && posts[0].action === "edit" && posts[0].id === 30 && posts[0].text === "Welcome, everyone" && await f.locator("#msgIn").inputValue() === "" && !await f.locator("#noEdit").count(), `${w}: the owner edits MKT Flash's message ${JSON.stringify(posts)}`);
  }
  hello.msgs.pop(); await ctx.close();
}
check(!errors.length, "no script errors " + errors.join(" | "));
await browser.close(); server.close(); process.exit(failed ? 1 : 0);
