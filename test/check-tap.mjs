// Tapping a headline on phones (owner, 24 Dec): the row presses in, ↗ after the source, opened headlines faded
// (also after a refresh). Scrolling never leaves a row pressed; computers look as before.
//   node test/check-tap.mjs [folder for screenshots]   (needs playwright + chromium)
import { createRequire } from "module";
import fs from "fs"; import os from "os"; import path from "path"; import http from "http";
const { chromium } = createRequire(import.meta.url)("playwright");
const shots = process.argv[2];
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mkt-tap-"));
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

async function run(width, theme, touch) {
  const ctx = await browser.newContext({ viewport: { width, height: 780 }, deviceScaleFactor: shots ? 2 : 1, isMobile: touch, hasTouch: touch, colorScheme: theme });
  await ctx.route(/^https:/, r => r.fulfill({ body: "article", contentType: "text/html" }));
  const page = await ctx.newPage(), errors = [], at = `${width} ${theme}`;
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(`http://localhost:${server.address().port}/index.html`);
  await page.waitForSelector(".item h3 a");
  await page.waitForTimeout(1500); // the first headlines have faded in
  const n = s => page.locator(s).count(), link = page.locator("#feed .item h3 a").nth(2);
  const arrows = await n("#feed .ext:visible");
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${at}: no sideways overflow`);
  if (!touch) {
    check(arrows === 0, `${at}: no arrows on computers`);
    await link.hover(); await page.mouse.down(); await page.waitForTimeout(100);
    check(await n(".press") === 0, `${at}: no pressed look on computers`);
    const [tab] = await Promise.all([ctx.waitForEvent("page"), page.mouse.up()]); await tab.close(); await page.waitForTimeout(700);
    check(await link.evaluate(a => getComputedStyle(a.closest("h3")).opacity) === "1", `${at}: opened headline not faded on computers`);
  } else {
    check(arrows > 0, `${at}: ↗ after the source`);
    await link.scrollIntoViewIfNeeded();
    const b = await link.boundingBox(), cdp = await ctx.newCDPSession(page);
    const touchAt = (type, dy = 0) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: b.x + 30, y: b.y + 8 + dy }] });
    await touchAt("touchStart"); await page.waitForTimeout(160);
    check(await n(".item.press") === 1, `${at}: pressed while the finger is down`);
    if (shots) await page.screenshot({ path: path.join(shots, `tap-${width}-${theme}.png`) });
    for (let d = -20; d >= -160; d -= 20) { await touchAt("touchMove", d); await page.waitForTimeout(20); }
    check(await n(".item.press") === 0 && ctx.pages().length === 1, `${at}: scrolling lets go of the row, nothing opens`);
    await touchAt("touchEnd"); await page.waitForTimeout(500);
    await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(400);
    const [tab] = await Promise.all([ctx.waitForEvent("page"), link.tap()]);
    check(!!tab, `${at}: a tap opens the website`);
    await tab.close(); await page.waitForTimeout(900);
    check(await n(".item.press,.item.tap") === 0 && await n(".item.opened") === 1, `${at}: afterwards released and marked as opened`);
    check(Number(await link.evaluate(a => getComputedStyle(a.closest("h3")).opacity)) < .6, `${at}: opened headline faded`);
    if (shots) await page.screenshot({ path: path.join(shots, `opened-${width}-${theme}.png`) });
    await page.reload(); await page.waitForSelector(".item h3 a");
    check(await n(".item.opened") === 1, `${at}: still marked after a refresh`);
  }
  check(!errors.length, `${at}: no errors ${errors.join("; ")}`);
  await ctx.close();
}
await Promise.all([run(360, "light", true), run(412, "dark", true), run(320, "light", true), run(1280, "light", false)]);
await browser.close(); server.close(); fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `${failed} failed` : "All good");
process.exit(failed ? 1 : 0);
