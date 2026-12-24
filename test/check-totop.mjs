// Phones: ↑ stands straight above the menu button and joins it (owner, 24 Dec). While reading down the menu button
// slides away and ↑ stays where it is, as a full circle. Computers: ↑ stays in the bottom right corner.
//   node test/check-totop.mjs [folder for screenshots]   (needs playwright + chromium)
import { createRequire } from "module";
import fs from "fs"; import os from "os"; import path from "path"; import http from "http";
const { chromium } = createRequire(import.meta.url)("playwright");
const shots = process.argv[2];
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mkt-totop-"));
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
const look = page => page.evaluate(() => {
  const b = s => { const e = document.querySelector(s), r = e.getBoundingClientRect(), c = getComputedStyle(e); return { mid: r.left + r.width / 2, top: r.top, bottom: r.bottom, right: r.right, round: c.borderRadius, seen: c.opacity === "1" && c.display !== "none" }; };
  return { up: b("#toTop"), menu: b(".pg-mbtn"), wide: document.documentElement.scrollWidth, w: innerWidth };
});
const go = async (page, y) => { await page.evaluate(y => scrollTo(0, y), y); await page.waitForTimeout(450); };

async function run(name, width, theme) {
  const ctx = await browser.newContext({ viewport: { width, height: 780 }, deviceScaleFactor: shots ? 2 : 1 });
  await ctx.addInitScript(t => { for (const k of ["theme", "theme:policy", "theme:pib", "theme:mustread", "theme:signals"]) localStorage.setItem(k, t); }, theme);
  const page = await ctx.newPage(), errors = [], at = `${name} ${width} ${theme}`;
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(`http://localhost:${server.address().port}/${name}.html`);
  if (name === "index") await page.waitForSelector(".item");
  await page.addStyleTag({ content: "body{min-height:5000px}" }); // pages without data here are short
  await page.waitForTimeout(500);
  let s = await look(page);
  const phone = width <= 820;
  check(!s.up.seen && (!phone || s.menu.round === "50%"), `${at}: at the top no ↑${phone ? ", menu button round" : ""}`);
  await go(page, 2400);
  s = await look(page);
  if (phone) check(s.up.seen && !s.menu.seen && s.up.round === "50%" && Math.abs(s.up.mid - width / 2) < 1, `${at}: reading down = ↑ alone, round, in the middle`);
  else check(s.up.seen && s.up.right > width - 60, `${at}: ↑ in the corner`);
  const y = s.up.top;
  if (shots) await page.screenshot({ path: path.join(shots, `${name}-${width}-${theme}-down.png`) });
  if (phone) {
    await go(page, 2300);
    s = await look(page);
    check(s.menu.seen && s.up.top === y && s.up.bottom === s.menu.top && s.up.mid === s.menu.mid && s.up.round.startsWith("26px 26px 0") && s.menu.round.startsWith("0px 0px 26px"), `${at}: scrolling up = joined, ↑ hasn't moved`);
    if (shots) await page.screenshot({ path: path.join(shots, `${name}-${width}-${theme}-up.png`) });
    const toast = await page.evaluate(() => { const t = document.querySelector("#toast,.toast"); if (!t) return null; t.hidden = false; t.classList.add("show"); if (!t.textContent.trim()) t.textContent = "Saved"; t.style.transition = "none"; const b = t.getBoundingClientRect().bottom; t.hidden = true; t.classList.remove("show"); return b; });
    if (toast !== null) check(toast <= s.up.top, `${at}: a toast sits above both`);
    await page.click(".pg-mbtn"); await page.waitForTimeout(300);
    const o = await look(page); check(o.menu.round === "50%" && !o.up.seen && await page.isVisible(".pg-mlist"), `${at}: menu opens, ↑ out of the way`);
    if (shots) await page.screenshot({ path: path.join(shots, `${name}-${width}-${theme}-open.png`) });
    await page.keyboard.press("Escape"); await page.waitForTimeout(300);
  }
  check(s.wide <= s.w, `${at}: no sideways scroll`);
  await page.click("#toTop"); await page.waitForFunction(() => scrollY === 0, null, { timeout: 5000 }).catch(() => {});
  check(await page.evaluate(() => scrollY === 0), `${at}: ↑ goes to the top`);
  check(!errors.length, `${at}: no errors ${errors.join(" | ")}`);
  await ctx.close();
}
await Promise.all([["index", 360, "dark"], ["index", 412, "light"], ["index", 1280, "light"], ["policy", 360, "light"], ["pib", 412, "dark"], ["mustread", 360, "light"], ["signals", 360, "dark"], ["policy", 1280, "light"]].map(a => run(...a)));
await browser.close(); server.close();
console.log(failed ? `${failed} failed` : "All good");
process.exit(failed ? 1 : 0);
