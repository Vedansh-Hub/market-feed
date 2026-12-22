// Real-browser check of the long-open-tab trim (TODO 2.9), on a local copy of the page
// with 1,300 made-up headlines (no internet needed):
//   A. fresh visit: after a minute the feed is trimmed to ~1,000, the end shows the Archive link,
//      and the saved copy re-sending old headlines doesn't bring them back;
//   B. back after a break with 5 old headlines that "arrived late": they stay listed and unread;
//   C. reading further down the page: nothing is trimmed until you're back at the top.
// Also takes screenshots of the feed end at 360/412/1280 px.
//   node test/check-trim-page.mjs   (needs playwright + chromium)
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile, mkdtemp, cp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, extname } from "node:path";

const dir = await mkdtemp(join(tmpdir(), "trim-"));
await cp("docs", dir, { recursive: true });
const page0 = await readFile(join(dir, "index.html"), "utf8");
await writeFile(join(dir, "index.html"), page0.replace(/const LIVE_URL = "[^"]*"/, 'const LIVE_URL = ""'));
const N = 1300, now = Date.now();
const words = ["Alpha", "Bravo", "Cobalt", "Delta", "Ember", "Falcon", "Garnet", "Harbor", "Indigo", "Jasper"];
const items = Array.from({ length: N }, (_, k) => ({
  id: "t" + k, title: `Story ${k} ${words[k % 10]} ${words[(k * 7) % 10]} unique${k} widget${k * 3}`,
  link: "https://example.com/" + k, summary: "", published: new Date(now - 60e3 - k * 120e3).toISOString(),
  site: "Livemint", sources: ["Markets"],
}));
await writeFile(join(dir, "feed.json"), JSON.stringify({ updated: new Date(now).toISOString(), sites: ["Livemint"], items }));
await writeFile(join(dir, "sw.js"), ""); // no service worker caching in the test

const types = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".woff2": "font/woff2", ".png": "image/png", ".css": "text/css" };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  try { const body = await readFile(join(dir, path === "/" ? "index.html" : path)); res.writeHead(200, { "content-type": types[extname(path)] || "text/html" }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
}).listen(0);
const BASE = `http://127.0.0.1:${server.address().port}/`;

let bad = 0;
const check = (ok, what) => { console.log((ok ? "ok    | " : "WRONG | ") + what); if (!ok) bad++; };
const browser = await chromium.launch();
async function open(width, storage) {
  const ctx = await browser.newContext({ viewport: { width, height: 800 } });
  const page = await ctx.newPage();
  await page.clock.install({ time: now });
  if (storage) await page.addInitScript(s => { if (!sessionStorage.done) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); sessionStorage.done = 1; } }, storage);
  await page.goto(BASE);
  await page.waitForSelector("#feed .item");
  return { ctx, page };
}
const count = page => page.locator("#feed .item").count();

// A. Fresh visit
{
  const { ctx, page } = await open(1280, { view: "compact" });
  check(await count(page) === N, `A: opening shows all ${N}`);
  await page.clock.runFor(61e3);
  const n = await count(page);
  check(n === 1000, `A: after a minute, trimmed to ${n}`);
  const link = page.locator(".older a[data-archive]");
  check(await link.count() === 1, "A: the end of the feed has the Archive link");
  const until = +(await link.getAttribute("data-archive"));
  check(until === Date.parse(items[1000].published), "A: the link opens the Archive at the newest trimmed headline");
  check(!(await page.locator(`#feed .item[data-id="t1200"]`).count()), "A: old headline t1200 gone");
  // It opens in the same tab since 22 Dec: catch the address and stay on the feed for the next checks.
  let went = "";
  await page.route(/\/archive\?/, r => { went = r.request().url(); r.fulfill({ status: 204 }); });
  await link.click(); await expectSoon(() => went);
  check(went && new URL(went).searchParams.get("until") === items[1000].published, "A: tapping it opens the Archive at that time");
  await page.clock.runFor(10 * 60e3 + 5e3); // the saved copy is read again (with the old headlines)
  check(await count(page) === 1000, `A: re-sent old headlines don't come back (${await count(page)})`);
  check(!(await page.locator("#more").isVisible()), "A: and aren't shown as new");
  for (const w of [360, 412, 1280]) {
    await page.setViewportSize({ width: w, height: 800 });
    await page.locator(".older").scrollIntoViewIfNeeded();
    const over = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    check(!over, `A: no sideways overflow at ${w}px`);
    await page.screenshot({ path: join(tmpdir(), `trim-end-${w}.png`) });
  }
  await ctx.close();
}
async function expectSoon(f) { for (let i = 0; i < 50 && !f(); i++) await new Promise(r => setTimeout(r, 100)); }
// B. Back after a break: 5 old headlines weren't on the feed when you left (they arrived late).
{
  const late = ["t1100", "t1101", "t1150", "t1200", "t1250"];
  const seenIds = items.map(it => it.id).filter(id => !late.includes(id));
  const { ctx, page } = await open(1280, {
    view: "compact", seenIds: JSON.stringify(seenIds), seenFrom: String(Date.parse(items[N - 1].published)),
    lastSeen: String(now - 30 * 60e3),
  });
  const trayN = async () => +(await page.locator(".justin .ji-n").textContent().catch(() => "0"));
  const unreadIds = () => page.$$eval("#feed .item.unread", els => els.map(e => e.dataset.id));
  const before = [await trayN(), await unreadIds()];
  check(before[0] === 5, `B: Arrived late lists the 5 (${before[0]})`);
  await page.clock.runFor(61e3);
  check(await count(page) === 1005, `B: trimmed, keeping the 5 late ones (${await count(page)})`);
  check(await trayN() === 5, `B: Arrived late still lists 5 after trimming`);
  const onFeed = new Set(await page.$$eval("#feed .item", els => els.map(e => e.dataset.id)));
  check(before[1].length >= 5 && before[1].every(id => onFeed.has(id)), `B: none of the ${before[1].length} unread headlines was trimmed`);
  check(await page.locator("#away").isVisible(), "B: the While you were away card is still there");
  await ctx.close();
}
// C. Reading down the page: no trim until back at the top.
{
  const { ctx, page } = await open(412, { view: "compact" });
  await page.evaluate(() => window.scrollTo(0, 20000));
  await page.clock.runFor(61e3);
  check(await count(page) === N, "C: scrolled down, nothing trimmed");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.clock.runFor(61e3);
  check(await count(page) === 1000, "C: back at the top, trimmed within a minute");
  await ctx.close();
}
await browser.close(); server.close();
console.log(bad ? `${bad} checks wrong` : "All trim page checks passed");
process.exit(bad ? 1 : 0);
