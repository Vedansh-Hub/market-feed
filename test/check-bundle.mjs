// SEBI appeal filings that sit next to each other on the feed become ONE row
// ("11 SEBI appeals filed"), tap to show them (owner, 18 Dec).
//   node test/check-bundle.mjs [shotsDir]   (needs playwright + chromium; local copy of docs/)
// Checks at 360/412/1280: one row instead of 11, tap opens/closes in place, search finds a single
// appeal as a normal row, bookmarks work inside, "N new" + seen-on-screen clears them all,
// an important or non-appeal SEBI item is never bundled, no sideways overflow, no errors.
import { createRequire } from "module";
import fs from "fs";
import os from "os";
import path from "path";
import http from "http";
const { chromium } = createRequire(import.meta.url)("playwright");

const shots = process.argv[2];
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mkt-bundle-"));
fs.cpSync(path.join(root, "docs"), dir, { recursive: true });
fs.rmSync(path.join(dir, "sw.js"), { force: true });
let html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
html = html.replace(/const LIVE_URL = "[^"]*";/, 'const LIVE_URL = "";').replace(/const HISTORY_EVERY = [^;]+;/, "const HISTORY_EVERY = 3000;");
fs.writeFileSync(path.join(dir, "index.html"), html);
const base = JSON.parse(fs.readFileSync(path.join(root, "test/sample-feed.json"), "utf8"));
const newest = Date.parse(base.items[0].published);
const NAMES = ["V KAMATCHISUNDARAM", "Haribhajan Meena", "MANOJ JAIN", "Sanjaykumar Laxmanbhai Prajapati", "Sanjaykumar Laxmanbhai Prajapati",
  "Pulkit Prashant", "Vinod Kumar Jain", "Navnii Shenoy", "Krishna Kumar Singh", "Sawai Ram", "Praveen Kumar Jain"];
const sebi = (id, title, t) => ({ id, title, link: `https://www.sebi.gov.in/x/${id}.html`, summary: title, published: new Date(t).toISOString(),
  site: "SEBI", sources: ["Regulators"], seenTime: true });
const appeals = t => NAMES.map((n, i) => sebi("ap" + i, `Appeal No. ${7202 - i} of 2026 filed by ${n}`, t));
const T1 = newest + 60e3;
let feed = { ...base, items: [...appeals(T1),
  sebi("circ", "Circular on settlement of running account of client's funds", T1 - 30e3),
  sebi("ap-lone", "Appeal No. 7150 of 2026 filed by Lone Filer", T1 - 40e3),
  ...base.items] };
const types = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".woff2": "font/woff2", ".png": "image/png" };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split("?")[0]);
  if (u.endsWith("/feed.json")) { res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify(feed)); }
  const f = path.join(dir, u === "/" ? "index.html" : u);
  if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
}).listen(0);
const URL0 = `http://localhost:${server.address().port}/index.html`;

let failed = 0;
const check = (ok, what) => { console.log(`${ok ? "OK  " : "FAIL"} ${what}`); if (!ok) failed++; };
const browser = await chromium.launch();
const errors = [];
const rows = page => page.evaluate(() => [...document.querySelectorAll("#feed .item")].map(e => e.dataset.id));
const overflow = page => page.evaluate(() => document.documentElement.scrollWidth > innerWidth);

for (const [width, dark] of [[360, false], [412, true], [1280, false]]) {
  const ctx = await browser.newContext({ viewport: { width, height: 800 }, colorScheme: dark ? "dark" : "light" });
  const page = await ctx.newPage();
  page.on("pageerror", e => errors.push(`${width}: ${e.message}`));
  await page.goto(URL0);
  await page.waitForSelector(".item.bundle");
  await page.waitForFunction(() => !document.querySelector("#feed.arrive")); // first headlines finished fading in
  let ids = await rows(page);
  check(ids.filter(id => /^ap\d/.test(id)).length === 0 && ids.includes("bundle:ap0"), `${width}: 11 appeals = one row`);
  check(await page.textContent(".bundle h3") === "11 SEBI appeals filed", `${width}: row says "11 SEBI appeals filed"`);
  check(ids.includes("circ") && ids.includes("ap-lone"), `${width}: other SEBI item and a lone appeal stay normal rows`);
  check(ids.indexOf("bundle:ap0") < ids.indexOf("circ"), `${width}: bundle keeps its place in the timeline`);
  check(!(await overflow(page)), `${width}: no sideways overflow (closed)`);
  if (shots) await page.locator(".item.bundle").screenshot({ path: `${shots}/closed-${width}${dark ? "-dark" : ""}.png` });
  if (shots) await page.screenshot({ path: `${shots}/feed-closed-${width}${dark ? "-dark" : ""}.png` });

  const y0 = await page.evaluate(() => document.querySelector(".item.bundle").getBoundingClientRect().top);
  await page.click(".item.bundle .bundlett");
  ids = await rows(page);
  check(ids.filter(id => /^ap\d/.test(id)).length === 11 && ids.includes("bundle:ap0"), `${width}: tap shows all 11 under the row`);
  const y1 = await page.evaluate(() => document.querySelector(".item.bundle").getBoundingClientRect().top);
  check(Math.abs(y1 - y0) < 1, `${width}: row stays in place when opened`);
  check(!(await overflow(page)), `${width}: no sideways overflow (open)`);
  if (shots) await page.screenshot({ path: `${shots}/feed-open-${width}${dark ? "-dark" : ""}.png` });

  await page.click('.item[data-id="ap3"] [data-act="save"]');
  const saved = await page.evaluate(() => JSON.parse(localStorage.notebook || "[]").map(x => x.id));
  check(saved.includes("ap3"), `${width}: bookmark inside the bundle saves that appeal`);

  await page.click(".item.bundle .t"); // anywhere on the row
  ids = await rows(page);
  check(ids.filter(id => /^ap\d/.test(id)).length === 0, `${width}: tap again closes it`);

  if (!(await page.isVisible("#q"))) await page.click("#searchBtn");
  await page.fill("#q", "Meena");
  await page.waitForTimeout(400);
  ids = await rows(page);
  check(ids.length === 1 && ids[0] === "ap1", `${width}: search "Meena" shows that appeal as a normal row`);
  await page.fill("#q", "appeal no");
  await page.waitForTimeout(400);
  ids = await rows(page);
  check(ids.length === 1 && ids[0] === "bundle:ap0" && await page.textContent(".bundle h3") === "12 SEBI appeals filed",
    `${width}: search "appeal no" bundles all 12 (the lone one is now a neighbour)`);
  await page.fill("#q", "");
  await page.waitForTimeout(400);
  await ctx.close();
}

// Unread: a new batch arriving while reading is marked "N new"; seen on screen = all 11 read.
{
  const ctx = await browser.newContext({ viewport: { width: 412, height: 800 } });
  const page = await ctx.newPage();
  page.on("pageerror", e => errors.push(`unread: ${e.message}`));
  await page.goto(URL0);
  await page.waitForSelector(".item.bundle");
  await page.waitForFunction(() => !document.querySelector("#feed.arrive")); // first headlines finished fading in
  await page.evaluate(() => window.scrollTo(0, 600));
  await page.waitForTimeout(300);
  const T2 = Date.now() - 5e3;
  feed = { ...feed, items: [...NAMES.slice(0, 5).map((n, i) => sebi("nw" + i, `Appeal No. ${7300 + i} of 2026 filed by ${n}`, T2)), ...feed.items] };
  await page.waitForSelector("#more:not([hidden])", { timeout: 15000 });
  await page.click("#more");
  await page.waitForTimeout(300);
  const st = await page.evaluate(() => { const b = document.querySelector('.item[data-id="bundle:nw0"]'); return b && { unread: b.classList.contains("unread"), text: b.querySelector(".bnew")?.textContent }; });
  check(st && st.unread && st.text === "5 new", `new batch is one unread row "5 new"`);
  if (shots) await page.screenshot({ path: `${shots}/new-412.png` });
  await page.waitForTimeout(2000);
  const left = await page.evaluate(() => document.querySelector('.item[data-id="bundle:nw0"]')?.classList.contains("unread"));
  check(left === false, `seen on screen for 1.2 s: the whole bundle is read`);
  await ctx.close();
}

check(errors.length === 0, `no page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
await browser.close();
server.close();
console.log(failed ? `${failed} FAILED` : "All bundle checks passed");
process.exit(failed ? 1 : 0);
