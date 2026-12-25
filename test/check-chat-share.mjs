// Share → Chat on every page with a Share button (owner, 25 Dec): members only, lands above the message box, goes out with it.
//   node test/check-chat-share.mjs [folder for screenshots]   (Playwright, local; made-up chat room, no real connection)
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
const iso = new Date().toISOString(), today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date()), art = "https://www.livemint.com/x/y-1.html";
const MADE = {
  "/pib": { day: today, items: [{ id: 2208123, title: "Cabinet approves container scheme", ministry: "Prime Minister's Office", seen: iso, ai: { r: 1, t: ["PLI"], s: "A short text." } }], days: [[today, 1, 1]], lastOk: iso, brief: { b: ["Containers: ₹10,000 crore scheme"], n: 1 }, backTo: null },
  "/reads": { day: today, today, items: [{ id: "r1", site: "Mint", title: "Why copper matters", link: art, published: iso, pay: "free", score: 8.4, stars: 3, w: "Good", t: "Metals", m: 4, b: [] }], days: [[today, 1, 1]], cut: [6, 7, 8], waiting: 0, sources: 72, feeds: 79, updated: iso },
  "/alt": { series: [{ id: "gst", name: "GST collections (gross)", unit: "₹ lakh crore", group: "Trade & transport", kind: "m", src: "GSTN", dp: 2, seen: iso, points: Array.from({ length: 24 }, (_, i) => [`${2025 + (i / 12 | 0)}-${String(i % 12 + 1).padStart(2, "0")}`, 1.7 + i / 100]) }], pulse: { verdict: "Mixed", head: "Factories hum", line: "A line.", notes: {}, at: iso, month: today.slice(0, 7) }, updated: iso },
  "/archive": { until: iso, q: "", oldest: iso, from: "d1", sections: ["Markets"], sites: ["Livemint"], items: [{ ...feed.items[3] }], after: null, days: [[today, 1]], total: 1 },
};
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
    const made = MADE[p]; if (made) return r.fulfill({ json: made, headers: h });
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




const SAVED = JSON.stringify([{ id: "h1", title: "A saved headline", link: art, site: "Livemint", published: iso, savedAt: iso, summary: "" }, { id: "paper:mint:1", title: "A printed story", link: art, site: "Mint", published: iso, dateOnly: true, savedAt: iso }]);
const WAYS = [ // page, share button, link that must go out
  ["archive", "[data-share]", feed.items[3].link], ["notebook#headlines", "[data-act=share]", art], ["pib", "[data-act=share]", "https://www.pib.gov.in/PressReleasePage.aspx?PRID=2208123"],
  ["pib", "BRIEF", `https://mktflash.in/pib?d=${today}#brief`], ["mustread", "[data-share]", art], ["policy#p=PLI%201.0%20%2814%20sectors%29", "[data-pshare]", /^https:\/\/mktflash\.in\/policy#p=[^\s'()]+$/], ["policy#new", "MONTH", "https://mktflash.in/policy#new"],
  ["signals", "[data-share-pulse]", "https://mktflash.in/signals"], ["signals#gst", "[data-share-sig]", "https://mktflash.in/signals#gst"],
];
const find = { BRIEF: ".brief [aria-haspopup=menu]", MONTH: "[data-mshare]" };
await Promise.all([[360, 740], [412, 860], [1280, 800]].map(async ([w, height]) => {
  for (const [p, sel, want] of WAYS) {
    const { page, ctx, seen } = await open(w, { height, ls: { notebook: SAVED, nbTab: "h" } }), n = `${w} ${p} ${sel}: `;
    try {
      await page.go(p);
      let b = page.locator(find[sel] || sel);
      await b.first().waitFor(); await b.first().scrollIntoViewIfNeeded(); await page.waitForTimeout(150); await b.first().click();
      const c = page.locator('#shareMenu [data-sh="chat"]'); await c.waitFor();
      const m = await box(page, "#shareMenu"); check(m.x >= 0 && m.x + m.width <= w && await wide(page) <= 0, n + `Chat in the menu, menu on the screen (${Math.round(m.width)} px)`); if (p === "pib") await shot(page, `share-menu-${w}`);
      await c.click();
      const f = w > 1000 ? page.frameLocator("#chatFrame") : page.frameLocator(":scope"), r = w > 1000 ? f : page;
      await r.locator("#sbar").waitFor(); await page.waitForTimeout(250); const t = await r.locator("#sbar span").innerText();
      if (p === "pib") await shot(page, `share-waiting-${w}`);
      check(w > 1000 ? page.url().startsWith(URL0 + p.split("#")[0]) : page.url() === URL0 + "chat", n + (w > 1000 ? "opens beside the page" : "opens the Chat page"));
      await r.locator("#msgIn").fill("worth a look"); await r.locator("#sendMsg").click(); await page.waitForTimeout(150);
      const said = JSON.parse(seen.sent.filter(x => x.includes('"say"')).at(-1) || "{}").text || "", url = said.replace("worth a look ", "");
      check(said.startsWith("worth a look ") && (want.test ? want.test(url) : url === want) && t.length > 5, n + `goes out with the message: ${t.slice(0, 50)} | ${url.slice(0, 90)}`);
    } catch (e) { check(false, n + String(e.message).split("\n")[0]); await shot(page, `fail-${w}-${p.replace(/\W/g, "")}`); }
    await ctx.close();
  }
}));
{ // chat already open beside the page: nothing reloads, a half-written message stays; the card leads to our page in the same tab
  const { page, ctx, seen } = await open(1280, { ls: { chatPane: "1" } }), f = page.frameLocator("#chatFrame"); await page.go("pib"); await f.locator("#msgIn").waitFor(); await f.locator("#msgIn").fill("half a thought");
  await page.locator("[data-act=share]").first().click(); await page.locator('[data-sh="chat"]').click(); await f.locator("#sbar").waitFor();
  check(await f.locator("#msgIn").inputValue() === "half a thought" && seen.chat === 1, "an open chat takes it in without reloading");
  hello.msgs.push(said(30, "Meera", "u2", "", 1, { link: { url: "https://mktflash.in/signals#gst", title: "GST collections (gross): 1.96", site: "Signals · Nov 2026", published: null } }));
  await page.go("signals"); await f.locator('.m[data-id="30"] .lc').waitFor(); await f.locator('.m[data-id="30"] .lc').click(); await page.waitForTimeout(1500);
  check(ctx.pages().length === 1 && page.url().startsWith(URL0 + "signals") && await page.locator("[data-share-sig=gst]").isVisible(), "a card about the page you're on opens its place there, same tab " + page.url()); await shot(page, "card-1280");
  await page.go("pib"); await f.locator('.m[data-id="30"] .lc').waitFor(); await f.locator('.m[data-id="30"] .lc').click(); await page.locator("[data-share-sig=gst]").waitFor(); check(ctx.pages().length === 1, "from another page too, same tab");
  hello.msgs.pop(); await ctx.close();
}
{ // readers who aren't members, and newspaper stories
  const { page, ctx } = await open(1280, { member: false }); await page.go("pib"); await page.locator("[data-act=share]").first().click(); await page.locator('[data-sh="pic"]').waitFor();
  check(!await page.locator('[data-sh="chat"]').count(), "not a member: no Chat in the menu"); await ctx.close();
  const b = await open(1280, { ls: { notebook: SAVED, nbTab: "e", adminKey: "x" } }); await b.page.go("notebook"); await b.page.locator("[data-act=share]").first().click(); await b.page.locator('[data-sh="pic"]').waitFor();
  check(!await b.page.locator('[data-sh="chat"]').count(), "a saved newspaper story: no Chat (the room would refuse it)"); await b.ctx.close();
}
check(!errors.length, "no page errors " + errors.slice(0, 3));
await browser.close(); server.close(); console.log(failed ? `\n${failed} FAILED` : "\nall share-to-chat checks passed"); process.exit(failed ? 1 : 0);
