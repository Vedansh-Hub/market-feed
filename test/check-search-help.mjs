// In a real browser (owner, 26 Dec): "Did you mean…?" on the live feed, Archive, PIB and Insights, and Trending now under the
// live feed's empty search box. Made-up headlines, 5 screen sizes.
//   node test/check-search-help.mjs [folder for screenshots]   (needs playwright + chromium)
import { createRequire } from "module";
import fs from "fs"; import os from "os"; import path from "path"; import http from "http";
const { chromium } = createRequire(import.meta.url)("playwright");
const shots = process.argv[2];
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mkt-help-"));
fs.cpSync(path.join(root, "docs"), dir, { recursive: true });
fs.rmSync(path.join(dir, "sw.js"), { force: true });
const home = path.join(dir, "index.html");
fs.writeFileSync(home, fs.readFileSync(home, "utf8").replace(/const LIVE_URL = "[^"]*";/, 'const LIVE_URL = "";'));
// Stories: [title, level, sites], each site's copy a minute later. Fillers in between.
const ago = m => new Date(Date.now() - m * 60e3).toISOString(), items = [];
const story = (id, title, l, sites, min) => sites.forEach((site, i) => items.push({ id: `${id}-${i}`, title: i ? `${title} (${site})` : title, link: `https://x.example/${id}/${i}`, summary: "", site,
  sources: ["Markets"], published: ago(min - i), seen: ago(min - i), ai: { l: i ? "normal" : l, w: "", t: [] }, ...(i ? { g: `${id}-0` } : {}) }));
story("gst", "LS passes three GST reform Bills to curb arrest powers and raise the threshold for small companies", "major", ["Livemint", "Business Standard", "Economic Times", "CNBC-TV18", "The Hindu"], 400);
story("bank", "Bank of India detects cyber incident, suspends online fund transfers", "notable", ["Livemint", "Business Standard", "Economic Times", "CNBC-TV18"], 200);
story("mine", "Several feared trapped at coal mine", "notable", ["Livemint", "Business Standard", "The Hindu"], 100);
story("old", "Yesterday's cabinet nod for railway lines", "major", ["Livemint", "Business Standard", "The Hindu", "CNBC-TV18", "NDTV Profit", "Economic Times"], 1000);
story("snow", "Snowfall disrupts flights", "normal", ["Livemint", "Business Standard", "The Hindu", "CNBC-TV18", "NDTV Profit"], 90);
story("times", "Only the Times group covers this one", "notable", ["Economic Times", "ETInfra", "ETAuto", "Livemint"], 80);
for (let i = 0; i < 160; i++) story("f" + i, i % 20 ? `Filler number ${i} about item${i}` : `Reliance plant update ${i}`, "normal", ["Livemint"], 5 + i * 8);
items.sort((a, b) => a.seen < b.seen ? 1 : -1);
fs.writeFileSync(path.join(dir, "feed.json"), JSON.stringify({ updated: ago(0), feeds: 1, sections: ["Markets"], sites: [...new Set(items.map(x => x.site))], items }));
const types = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".woff2": "font/woff2", ".png": "image/png" };
const server = http.createServer((req, res) => {
  const f = path.join(dir, decodeURIComponent(req.url.split("?")[0]));
  if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(res);
}).listen(0);
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? "OK  " : "FAIL"} ${what}`); if (!ok) failed++; };
const browser = await chromium.launch(), at = u => `http://localhost:${server.address().port}/${u}`;
const has = q => /^(reliance|coal)$/.test(q); // what the stand-in Worker finds
async function api(r, asked) {
  const u = new URL(r.request().url()), q = u.searchParams.get("q"); asked.push(u.pathname + (q ? "?q=" + q : ""));
  const day = new Date(Date.now() + 330 * 60e3).toISOString().slice(0, 10), json = o => r.fulfill({ json: o, headers: { "access-control-allow-origin": "*" } });
  if (u.pathname === "/") return json({ items });
  if (u.pathname === "/archive") return json({ from: "d1", oldest: ago(9999), items: !q || has(q) ? items.slice(0, 5) : [], after: null, days: !q || has(q) ? [[day, 5]] : [], total: !q || has(q) ? 5 : 0 });
  if (u.pathname === "/pib") { const l = [{ id: 1, day, title: "Coal output rises", ministry: "Ministry of Coal", seen: ago(9), ai: null }];
    return json(q ? { q, items: has(q) ? l : [], total: has(q) ? 1 : 0, cap: 300 } : { day, items: l, days: [[day, 1, 0]], lastOk: ago(1), brief: null, backTo: null }); }
  if (u.pathname === "/reads") return json(q ? { q, items: has(q) ? [{ id: "a", day, site: "Mint", title: "Coal's long goodbye", link: "https://x.example/r", s: 2, w: "why" }] : [], total: has(q) ? 1 : 0 } : { day, items: [], days: [[day, 0]] });
  return r.fulfill({ status: 404, body: "" });
}
async function open(width, height, theme, page0) {
  const touch = width < 800, ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: shots ? 2 : 1, isMobile: touch, hasTouch: touch, colorScheme: theme });
  ctx.setDefaultTimeout(8000);
  const page = await ctx.newPage(), errors = [], asked = []; page.on("pageerror", e => errors.push(e.message));
  await page.route(/^https:/, r => api(r, asked)); await page.goto(at(page0)); return { ctx, page, errors, asked };
}
const flat = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

async function feed(width, height, theme) {
  const { ctx, page, errors } = await open(width, height, theme, "index.html"), n = `feed ${width} ${theme}`;
  await page.waitForSelector("#feed .item h3 a"); await page.waitForTimeout(1500);
  check(await page.locator("#trend").isHidden(), `${n}: Trending is out of the way until search opens`);
  await page.click("#searchBtn"); await page.waitForSelector("#trend button");
  const rows = await page.locator("#trend .tt").allTextContents(), txt = await page.locator("#trend").innerText();
  check(rows.length === 4 && /GST/.test(rows[1]) && /cabinet/.test(rows[0]) && /cyber/.test(rows[2]) && /trapped/.test(rows[3]), `${n}: most covered first: ${rows.map(r => r.slice(0, 18)).join(" | ")}`);
  check(/last 24 hours/.test(txt) && /5 publishers/.test(txt) && !/Snowfall|Times group/.test(txt), `${n}: fewer than five in 12 hours = 24; plain ones and one publisher's own sites don't count`);
  const b = await page.locator("#trend").boundingBox();
  check(b.x >= 0 && b.x + b.width <= width && b.y + b.height <= height && await flat(page), `${n}: the list fits the screen`);
  if (shots) await page.screenshot({ path: path.join(shots, `trend-${width}-${theme}.png`) });
  await page.locator("#trend button").first().click(); await page.waitForTimeout(900);
  const seen = await page.evaluate(() => { const e = document.querySelector('#feed .item[data-id="old-0"]'), r = e?.getBoundingClientRect(); return !!r && r.top > 0 && r.bottom < innerHeight; });
  check(seen && await page.locator("#trend").isHidden() && await page.locator("#q").isHidden(), `${n}: a tap closes search and lands on the story, far down the feed`);
  await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(300);
  await page.click("#searchBtn"); await page.waitForSelector("#trend button");
  await page.fill("#q", "relaince");
  await page.waitForSelector(".dym button");
  check(await page.locator("#trend").isHidden() && (await page.locator(".dym").innerText()).replace(/\s+/g, " ").trim() === "Did you mean reliance?", `${n}: typing hides Trending; "relaince" offers reliance`);
  if (shots) await page.screenshot({ path: path.join(shots, `typo-${width}-${theme}.png`) });
  await page.click(".dym button"); await page.waitForTimeout(200);
  check(await page.inputValue("#q") === "reliance" && await page.locator("#feed .item").count() === 8 && !await page.locator(".dym").count(), `${n}: a tap searches it: 8 headlines`);
  await page.fill("#q", "zzzqqqx"); await page.waitForTimeout(250);
  check(!await page.locator(".dym").count() && await page.locator("#feed > .none").count() === 1, `${n}: nothing close = no guess`);
  await page.fill("#q", ""); check(await page.locator("#trend button").count() === 4 && await page.locator("#trend").isVisible(), `${n}: emptied box = Trending again`);
  await page.mouse.click(width / 2, height - 60); check(await page.locator("#trend").isHidden(), `${n}: a tap elsewhere puts it away`);
  check(!errors.length, `${n}: no errors ${errors.join("; ")}`); await ctx.close();
}
async function side(name, width, theme) {
  const { ctx, page, errors, asked } = await open(width, 780, theme, name + ".html"), n = `${name} ${width} ${theme}`;
  await page.waitForTimeout(700); asked.length = 0;
  if (name === "mustread") await page.locator("#findBtn, #findBtn2").filter({ visible: true }).first().click();
  await page.fill("#q", "coal"); await page.waitForTimeout(700);
  check(!asked.some(u => u === "/") && !await page.locator(".dym").count(), `${n}: a search that finds something: no extra load, no question`);
  await page.fill("#q", "relaince"); await page.waitForSelector(".dym button", { timeout: 5000 }).catch(() => {});
  check((await page.locator(".dym button").allTextContents()).join() === "reliance", `${n}: "relaince" offers reliance`);
  check(asked.filter(u => /q=/.test(u)).length <= 4 && await flat(page), `${n}: few requests (${asked.length}), no sideways overflow`);
  if (shots) await page.screenshot({ path: path.join(shots, `typo-${name}-${width}.png`) });
  await page.locator(".dym button").click(); await page.waitForTimeout(800);
  check(await page.inputValue("#q") === "reliance" && !await page.locator(".dym").count(), `${n}: a tap searches it`);
  check(!errors.length, `${n}: no errors ${errors.join("; ")}`); await ctx.close();
}
await Promise.all([feed(320, 568, "light"), feed(360, 780, "dark"), feed(412, 860, "light")]);
await Promise.all([feed(1280, 800, "light"), feed(900, 800, "dark")]);
for (const p of ["archive", "pib", "mustread"]) await Promise.all([side(p, 360, "light"), side(p, 1280, "dark")]);
await browser.close(); server.close(); fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `${failed} checks failed` : "All search-help checks passed");
process.exit(failed ? 1 : 0);
