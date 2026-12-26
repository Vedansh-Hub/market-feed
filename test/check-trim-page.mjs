// Real-browser check of the long-open-tab trim (TODO 2.9), on a local copy of the page
// with 1,300 made-up headlines (no internet needed):
//   A. fresh visit: after a minute the feed is trimmed to the newest 300, the end shows the Archive link,
//      and the saved copy re-sending old headlines doesn't bring them back;
//   B. back after a break with 5 old headlines that "arrived late": they stay listed and unread;
//   C. reading further down the page: nothing is trimmed until you're back at the top.
//   D. the opening list (newest 300 + older Important and Notable): the line, counts, trimming.
// Also takes screenshots of the feed end at 360/412/1280 px.
//   node test/check-trim-page.mjs   (needs playwright + chromium)
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { createServer } from "node:http";
import { readFile, mkdtemp, cp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, extname } from "node:path";

const dir = await mkdtemp(join(tmpdir(), "trim-"));
await cp("docs", dir, { recursive: true });
const page0 = await readFile(join(dir, "index.html"), "utf8");
await writeFile(join(dir, "index.html"), page0.replace(/const LIVE_URL = "[^"]*"/, 'const LIVE_URL = ""'));
// One every 5 minutes: the newest 300 reach back 25 hours, so the "at least 300" part of the rule decides
// (the "whole last 24 hours" part: section E).
const N = 1300, now = Date.now();
const words = ["Alpha", "Bravo", "Cobalt", "Delta", "Ember", "Falcon", "Garnet", "Harbor", "Indigo", "Jasper"];
const items = Array.from({ length: N }, (_, k) => ({
  id: "t" + k, title: `Story ${k} ${words[k % 10]} ${words[(k * 7) % 10]} unique${k} widget${k * 3}`,
  link: "https://example.com/" + k, summary: "", published: new Date(now - 60e3 - k * 300e3).toISOString(),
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
// Only the rows near the screen are drawn (24 Dec): "beforeprint" makes the page draw them all.
const drawAll = page => page.evaluate(() => { dispatchEvent(new Event("beforeprint")); });
const count = async page => { await drawAll(page); return page.locator("#feed .item").count(); };

// A. Fresh visit
{
  const { ctx, page } = await open(1280, { view: "compact" });
  check(await count(page) === N, `A: opening shows all ${N}`);
  await page.clock.runFor(61e3);
  const n = await count(page);
  check(n === 300, `A: after a minute, trimmed to ${n}`);
  const link = page.locator(".older a[data-archive]");
  check(await link.count() === 1, "A: the feed has the Archive links (where the full list ends + the end)");
  const until = +(await link.getAttribute("data-archive"));
  check(until === Date.parse(items[300].published), "A: the link opens the Archive at the newest trimmed headline");
  check(!(await page.locator(`#feed .item[data-id="t1200"]`).count()), "A: old headline t1200 gone");
  // It opens in the same tab since 22 Dec: catch the address and stay on the feed for the next checks.
  let went = "";
  await page.route(/\/archive\?/, r => { went = r.request().url(); r.fulfill({ status: 204 }); });
  await link.click(); await expectSoon(() => went);
  check(went && new URL(went).searchParams.get("until") === items[300].published, "A: tapping it opens the Archive at that time");
  await page.clock.runFor(10 * 60e3 + 5e3); // the saved copy is read again (with the old headlines)
  check(await count(page) === 300, `A: re-sent old headlines don't come back (${await count(page)})`);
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
// B. Back after a break: 5 old headlines reached us while you were away (owner, 24 Dec: late ones land on top).
{
  const late = ["t1100", "t1101", "t1150", "t1200", "t1250"];
  const seenIds = items.map(it => it.id).filter(id => !late.includes(id));
  await writeFile(join(dir, "feed.json"), JSON.stringify({ updated: new Date(now).toISOString(), sites: ["Livemint"],
    items: items.map(it => late.includes(it.id) ? { ...it, seen: new Date(now - 10 * 60e3).toISOString() } : it) }));
  const { ctx, page } = await open(1280, {
    view: "compact", seenIds: JSON.stringify(seenIds), seenFrom: String(Date.parse(items[N - 1].published)),
    lastSeen: String(now - 30 * 60e3),
  });
  await page.waitForSelector("#away:not([hidden])");
  const unreadIds = async () => (await drawAll(page), await page.$$eval("#feed .item.unread", els => els.map(e => e.dataset.id)));
  const before = await unreadIds(), top = (await page.$$eval("#feed .item", els => els.map(e => e.dataset.id))).slice(0, 8);
  check(late.every(id => before.includes(id) && top.includes(id)), `B: the 5 late ones are on top, as new (${top})`);
  await page.clock.runFor(61e3);
  check(await count(page) === 300, `B: trimmed to 300 (${await count(page)})`);
  const onFeed = new Set(await page.$$eval("#feed .item", els => els.map(e => e.dataset.id)));
  check(late.every(id => onFeed.has(id)), "B: the late ones are still there after trimming");
  check(before.length >= 5 && before.every(id => onFeed.has(id)), `B: none of the ${before.length} unread headlines was trimmed`);
  check(await page.locator("#away").isVisible(), "B: the While you were away card is still there");
  await ctx.close();
  await writeFile(join(dir, "feed.json"), JSON.stringify({ updated: new Date(now).toISOString(), sites: ["Livemint"], items }));
}
// C. Reading down the page: no trim until back at the top.
{
  const { ctx, page } = await open(412, { view: "compact" });
  await page.evaluate(() => window.scrollTo(0, 20000));
  await page.clock.runFor(61e3);
  check(await count(page) === N, "C: scrolled down, nothing trimmed");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.clock.runFor(61e3);
  check(await count(page) === 300, "C: back at the top, trimmed within a minute");
  await ctx.close();
}
// D. The opening list (owner, 24 Dec): newest 300 + older Important / Notable only, `allFrom` = where the full list ends.
{
  const lv = k => k % 100 === 50 ? "major" : k % 20 === 10 ? "notable" : "normal";
  const all = items.map((it, k) => ({ ...it, seen: it.published, ai: { l: lv(k), w: "" } }));
  const list = [...all.slice(0, 300), ...all.slice(300).filter(it => it.ai.l !== "normal")];
  const older = list.length - 300, hotAll = list.filter(it => it.ai.l !== "normal").length;
  await writeFile(join(dir, "feed.json"), JSON.stringify({ updated: new Date(now).toISOString(), sites: ["Livemint"], items: list, allFrom: all[300].published }));
  for (const w of [360, 412, 1280]) {
    const { ctx, page } = await open(w, { view: "compact", lastSeen: String(now - 30 * 3600e3), seenIds: "[]" });
    check(await count(page) === 300 + older, `D ${w}: 300 + ${older} older Important / Notable`);
    const line = page.locator(".older.sparse");
    check(await line.count() === 1 && await line.evaluate(e => { let n = 0; for (const x of e.parentElement.children) { if (x === e) break; if (x.matches(".item")) n++; } return n; }) === 300, `D ${w}: the line sits right under the 300th headline`);
    check((await page.locator("#away").innerText()).includes("+ new headlines"), `D ${w}: away longer than the full list: the count has a "+"`);
    await line.scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(tmpdir(), `sparse-${w}.png`) });
    check(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), `D ${w}: no sideways overflow`);
    await page.evaluate(() => { scrollTo(0, 0); document.querySelector('#imp [data-lv="1"]').click(); });
    check(await count(page) === hotAll && !(await line.count()), `D ${w}: Notable shows all ${hotAll}, without the line`);
    check(!(await page.locator("#away").innerText()).includes("+ new"), `D ${w}: …and an exact away count`);
    await page.evaluate(() => { document.querySelector('#imp [data-lv="0"]').click(); });
    await page.clock.runFor(61e3);
    check(await count(page) === 300 + older, `D ${w}: a minute later nothing was dropped`);
    await ctx.close();
  }
  // The page left open while headlines keep coming: cut back to 300, every Important / Notable stays.
  await writeFile(join(dir, "feed.json"), JSON.stringify({ updated: new Date(now).toISOString(), sites: ["Livemint"], items: all }));
  const { ctx, page } = await open(1280, { view: "compact" });
  await page.clock.runFor(61e3);
  await drawAll(page);
  const hot = await page.locator("#feed .item:is(.hot,.soft)").count(), hotFrom = (Math.floor((now + 330 * 60e3) / 864e5) - 2) * 864e5 - 330 * 60e3;
  check(hot === all.filter(it => it.ai.l !== "normal" && Date.parse(it.published) >= hotFrom).length, `D: long-open page: all ${hot} Important / Notable kept`);
  check(await count(page) === 300 + all.slice(300).filter(it => it.ai.l !== "normal" && Date.parse(it.published) >= hotFrom).length, "D: …the rest cut back to the newest 300");
  check(await page.locator(".older.sparse").count() === 1, "D: …with the line where the full list ends");
  await ctx.close();
}
// E. Busy days (one a minute = 1,440 a day): the whole last 24 hours stays.
{
  await writeFile(join(dir, "feed.json"), JSON.stringify({ updated: new Date(now).toISOString(), sites: ["Livemint"],
    items: Array.from({ length: 2000 }, (_, k) => ({ ...items[k % N], id: "b" + k, title: `Busy ${k} unique${k} widget${k * 3}`, published: new Date(now - 60e3 - k * 60e3).toISOString() })) }));
  const { ctx, page } = await open(1280, { view: "compact" });
  await page.clock.runFor(61e3);
  const n = await count(page);
  check(Math.abs(n - 1439) <= 2, `E: a busy day: all ${n} headlines of the last 24 hours kept, older ones dropped`);
  await ctx.close();
}
await browser.close(); server.close();
console.log(bad ? `${bad} checks wrong` : "All trim page checks passed");
process.exit(bad ? 1 : 0);
