// "How MKT Flash works": a new reader meets the cards first, What's new stands after them (owner, 26 Dec). Only a reader
// who opened the guide before and hasn't seen the newest lines finds What's new on top.
//   node test/check-guide.mjs [folder for screenshots]   (needs playwright + chromium)
import { createRequire } from "module";
import fs from "fs"; import os from "os"; import path from "path"; import http from "http";
const { chromium } = createRequire(import.meta.url)("playwright");
const shots = process.argv[2];
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mkt-guide-"));
fs.cpSync(path.join(root, "docs"), dir, { recursive: true });
fs.rmSync(path.join(dir, "sw.js"), { force: true });
const home = path.join(dir, "index.html");
fs.writeFileSync(home, fs.readFileSync(home, "utf8").replace(/const LIVE_URL = "[^"]*";/, 'const LIVE_URL = "";'));
fs.copyFileSync(path.join(root, "test/sample-feed.json"), path.join(dir, "feed.json"));
const types = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".woff2": "font/woff2", ".png": "image/png" };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split("?")[0]);
  const f = path.join(dir, u === "/" ? "index.html" : u);
  if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
}).listen(0);
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? "OK  " : "FAIL"} ${what}`); if (!ok) failed++; };
const browser = await chromium.launch();
const READERS = {
  new: [{}, { top: false, dot: false }],
  "regular, guide never opened": [{ lastSeen: "2026-12-20T10:00:00Z", banVisits: "99" }, { top: false, dot: true }],
  "regular, new lines unseen": [{ lastSeen: "2026-12-20T10:00:00Z", banVisits: "99", guideSeen: "2026-12-22a" }, { top: true, dot: true }],
};
for (const [width, theme] of [[320, "light"], [360, "light"], [412, "dark"], [1280, "light"]]) for (const [who, [set, want]] of Object.entries(READERS)) {
  const ctx = await browser.newContext({ viewport: { width, height: 780 }, deviceScaleFactor: shots ? 2 : 1 });
  await ctx.addInitScript(o => { if (sessionStorage.t) return; sessionStorage.t = 1; for (const k in o) localStorage.setItem(k, o[k]); }, { ...set, theme });
  const page = await ctx.newPage(), errors = [], at = `${width} ${who}`;
  page.on("pageerror", e => errors.push(e.message));
  const open = async () => { await page.goto(`http://localhost:${server.address().port}/index.html`); await page.waitForSelector(".item"); };
  const look = () => page.evaluate(() => {
    const t = s => document.querySelector(s).getBoundingClientRect(), link = document.querySelector("#gNewsLink");
    return { news: t(".gnew").top, cards: t("#guide .ggrid").top, title: t("#guideTitle").top, link: !link.hidden, dot: !document.querySelector("#guideBtn .upd").hidden, wide: document.documentElement.scrollWidth, bar: document.querySelector(".top, header").getBoundingClientRect().bottom };
  });
  await open();
  check((await look()).dot === want.dot, `${at}: blue dot ${want.dot ? "shown" : "not shown"}`);
  await page.click("#guideBtn"); await page.waitForTimeout(300);
  let s = await look();
  check((s.news < s.cards) === want.top && s.link === !want.top, `${at}: ${want.top ? "What's new first" : "cards first, link to What's new"}`);
  check(s.title >= 0 && s.title < 300 && !s.dot && s.wide <= width, `${at}: guide lands at the top, dot gone, no sideways scroll`);
  if (shots) await page.screenshot({ path: path.join(shots, `${width}-${who.replace(/\W+/g, "-")}.png`) });
  if (!want.top) {
    await page.click("#gNewsLink"); await page.waitForTimeout(300); s = await look();
    check(s.news >= 0 && s.news < 700, `${at}: the link brings What's new on screen (${Math.round(s.news)})`);
    if (shots) await page.screenshot({ path: path.join(shots, `${width}-${who.replace(/\W+/g, "-")}-link.png`) });
  }
  await page.click("#gHistBtn");
  check(await page.isVisible("#gHist li") && await page.locator("#gHist > ul").count() <= 10, `${at}: Earlier updates opens, at most 10`);
  await open(); await page.click("#guideBtn"); s = await look();
  check(s.news > s.cards && !s.dot, `${at}: next opening = cards first, no dot`);
  check(!errors.length, `${at}: no errors ${errors.join(" | ")}`);
  await ctx.close();
}
await browser.close(); server.close();
console.log(failed ? `${failed} FAILED` : "All good"); process.exit(failed ? 1 : 0);
