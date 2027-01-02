// Late headlines land on top with "N min late" (owner, 24 Dec; the "Arrived late" box is gone).
// Blue "unread" tint: closing the "While you were away" card clears the tint, and the card hides itself
// once every headline it counted has been seen (scrolled through).
//   node test/check-tray.mjs [360]   (needs playwright + chromium)
// Runs the page from a local copy of docs/ with test/sample-feed.json as its
// feed (LIVE_URL "" so it reads feed.json; re-read every 3 s to feed arrivals).
import { createRequire } from "module";
import fs from "fs";
import os from "os";
import path from "path";
import http from "http";
const { chromium } = createRequire(import.meta.url)("playwright");

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mkt-tray-"));
fs.cpSync(path.join(root, "docs"), dir, { recursive: true });
fs.rmSync(path.join(dir, "sw.js"), { force: true });
let html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
html = html.replace(/const LIVE_URL = "[^"]*";/, 'const LIVE_URL = "";').replace(/const HISTORY_EVERY = [^;]+;/, "const HISTORY_EVERY = 3000;");
fs.writeFileSync(path.join(dir, "index.html"), html);
const base = JSON.parse(fs.readFileSync(path.join(root, "test/sample-feed.json"), "utf8"));
// The keyword rules are gone (Important = Opus's rating, ai.l): rate every 10th sample headline
// Important so the "Important only" view still has headlines below the markers.
base.items.forEach((it, i) => { if (i % 10 === 5) it.ai = { l: "major" }; });
const newest = Date.parse(base.items[0].published);
const WORDS = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf", "hotel"];
const mk = (p, n, t0, step) => Array.from({ length: n }, (_, i) => ({
  id: p + i, title: `Zylophone ${p} widget ${WORDS[i]} quarterly filing number ${i}`, link: `https://example.com/${p}${i}`,
  summary: "", published: new Date(t0 - i * step).toISOString(), site: "Livemint", sources: ["Livemint"] }));

let feed = base;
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
async function open(width) {
  feed = base;
  const page = await browser.newPage({ viewport: { width, height: 780 } });
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(URL0);
  await page.waitForSelector(".item");
  return page;
}
const tinted = page => page.evaluate(() => dispatchEvent(new Event("beforeprint")) && [...document.querySelectorAll("#feed .item.unread")].map(e => e.dataset.id));
// Hide the tab, let headlines arrive, come back 3 minutes "later" (Date.now shifted).
async function awayAndBack(page, items) {
  await page.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); document.dispatchEvent(new Event("visibilitychange")); });
  feed = { ...base, items: [...items(Date.now()), ...base.items] };
  await page.waitForTimeout(4000);
  await page.evaluate(() => { const r = Date.now; Date.now = () => r() + 180e3; Object.defineProperty(document, "hidden", { configurable: true, get: () => false }); document.dispatchEvent(new Event("visibilitychange")); });
  await page.waitForTimeout(2500);
}

for (const width of process.argv[2] ? [+process.argv[2]] : [360, 412, 1280]) {
  console.log(`\n— ${width} px`);
  // 1. Late headlines (owner, 24 Dec): on top at the time they reached us, "N min late" from 15 minutes, however old.
  {
    const page = await open(width);
    const now = Date.now(), at = (id, min, ago, extra) => ({ ...mk(id, 1, now - ago - min * 60e3, 0)[0], id, title: `Zylophone ${id} widget filing`, seen: new Date(now - ago).toISOString(), ...extra });
    feed = { ...base, items: [at("l10", 10, 1000), at("l32", 32, 2000), at("l252", 252, 3000), at("l4d", 4 * 1440, 4000), at("sebi", 3 * 1440, 5000, { dateOnly: true }), ...base.items] };
    await page.waitForSelector('.item[data-id="l10"]', { timeout: 10000 });
    const rows = await page.evaluate(() => [...document.querySelectorAll("#feed .item")].slice(0, 5).map(e => [e.dataset.id, e.querySelector(".late")?.textContent || "", e.querySelector("time").dateTime]));
    check(rows.map(r => r[0]).join() === "l10,l32,l252,l4d,sebi", `Late: all on top, in order of arrival (${rows.map(r => r[0])})`);
    check(rows.map(r => r[1]).join("|") === "|32 min late|4h 12m late|4 days late|3 days late", `Late: labels (${rows.map(r => r[1] || "none").join(" | ")})`);
    check(rows[2][2] === new Date(now - 3000).toISOString(), "Late: its time = when it reached us");
    check((await tinted(page)).length === 5 && !(await page.locator(".justin").count()), "Late: tinted as new, no box on top");
    for (const v of ["compact", "short", "key", "headlines"]) {
      await page.evaluate(v => document.documentElement.dataset.view = v, v);
      const bad = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll("#feed .late")].some(b => { const r = b.getBoundingClientRect(), h = b.closest(".item").querySelector("h3").getBoundingClientRect(); return r.right > h.left && r.bottom > h.top + 1 && r.top < h.bottom; }));
      check(!bad, `Late: label clear of the headline, no overflow (${v})`);
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/late-${width}-${v}.png` });
    }
    await page.evaluate(() => document.documentElement.dataset.view = "compact");
    await page.click('.item[data-id="l252"] .late');
    const msg = await page.evaluate(() => document.querySelector("#toast").textContent);
    check(/^Published .*\d\d:\d\d by Livemint · reached MKT Flash \d\d:\d\d$/.test(msg), `Late: tapping the label tells both times (${msg})`);
    await page.close();
  }
  // 1b. A late one that came in while you were away counts on the card and sits above "you left here".
  {
    const page = await open(width);
    await awayAndBack(page, now => mk("lateaway", 2, now - 5 * 3600e3, 5e3).map(it => ({ ...it, seen: new Date(now + 90e3).toISOString() })));
    check(/^2 new headlines/.test(await page.evaluate(() => document.querySelector("#away .aw-sum").textContent)), "Late while away: counted on the away card");
    check(await page.evaluate(() => { const m = document.querySelector("#leftHere"), e = document.querySelector('.item[data-id="lateaway1"]'); return !!(m && e && e.compareDocumentPosition(m) & 4); }), "Late while away: above \"you left here\"");
    await page.close();
  }
  // 2. Away card: close it → its headlines lose their tint; the "you left here" marker stays.
  {
    const page = await open(width);
    await awayAndBack(page, now => mk("away", 6, now + 90e3, 5e3));
    check(await page.locator("#away").isVisible(), "Away card shows after coming back");
    check((await tinted(page)).filter(id => id.startsWith("away")).length === 6, "Away card: 6 new headlines tinted");
    await page.click('#away [data-away="close"]');
    await page.waitForTimeout(300);
    check(!(await page.locator("#away").isVisible()), "Away card: closes on ×");
    check((await tinted(page)).length === 0, "Away card: closing clears the tints");
    check(await page.locator("#leftHere").count() === 1, "Away card: 'you left here' marker stays");
    await page.close();
  }
  // 3. Away card hides itself once all its headlines have been seen (each on screen 1.2 s).
  {
    const page = await open(width);
    await awayAndBack(page, now => mk("seen", 6, now + 90e3, 5e3));
    check(await page.locator("#away").isVisible(), "Away card shows (auto-hide test)");
    await page.click('#away [data-away="jump"]'); // "Where I left off", then read upwards
    await page.waitForTimeout(1500);
    for (let i = 0; i < 40 && (await tinted(page)).length; i++) {
      await page.evaluate(() => scrollBy(0, -200));
      await page.waitForTimeout(1400);
    }
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(1500);
    check((await tinted(page)).length === 0, "Away card: all its headlines seen while scrolling");
    check(!(await page.locator("#away").isVisible()), "Away card: hides itself once all are seen");
    await page.close();
  }
  // 4. The card hides while scrolled past it: the headline you're reading must not move.
  {
    const page = await open(width);
    await awayAndBack(page, now => mk("hold", 3, now + 90e3, 5e3));
    // Scroll so the card is just above the screen and the 3 new headlines are on it.
    await page.evaluate(() => { const a = document.querySelector("#away"), top = document.querySelector(".top").getBoundingClientRect().bottom;
      scrollBy(0, a.getBoundingClientRect().bottom - top + 2); });
    const pos = () => page.evaluate(() => document.querySelector('#feed .item[data-id="hold2"]')?.getBoundingClientRect().top);
    const before = await pos();
    await page.waitForTimeout(2500);
    const hidden = !(await page.locator("#away").isVisible());
    check(hidden, "Away card: hides once seen, also when scrolled past it");
    const after = await pos();
    check(Math.abs(after - before) < 2, `Away card: the page doesn't move when it hides (${Math.round(before)} → ${Math.round(after)} px)`);
    await page.close();
  }
  // 5. "You left here" and "new while you were reading" on the same spot (owner's
  // screenshot, 18 Dec): nothing between them, so only one divider may show.
  {
    const page = await open(width);
    await awayAndBack(page, now => mk("plain", 1, now + 90e3, 5e3));
    await page.click('#away [data-away="close"]');
    await page.click(width <= 600 ? ".day [data-dlv=\"2\"]" : "#imp button[data-lv=\"2\"]"); // Important only: the away headline is hidden, nothing new above the marker
    await page.waitForTimeout(300);
    await page.evaluate(() => scrollTo(0, 600)); // reading down the page
    await page.waitForTimeout(300);
    const t = Date.now() + 200e3; // later than anything on the feed (the page's clock runs 3 min ahead)
    feed = { ...feed, items: [{ id: "hot0", title: "RBI cuts repo rate by 25 bps to 5.25%", link: "https://example.com/hot0", summary: "",
      published: new Date(t).toISOString(), site: "Livemint", sources: ["Livemint"], ai: { l: "major" } }, ...feed.items] }; // rated Important by Opus (keyword rules are gone)
    await page.waitForSelector("#more:not([hidden])", { timeout: 10000 });
    // The blue tab hangs from the date bar (owner, 2 Jan): joined to it, over neither the day button nor the page's edges.
    await page.waitForTimeout(350);
    const tab = await page.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(), m = r("#more"), g = r("#more .go"), x = r("#more .x"), d = r("#feed .day"), c = r("#feed .dchip");
      return { cross: x.left >= g.right + 4 && x.width >= 28, gap: m.top - d.bottom, chip: m.top >= c.bottom, mid: m.left + m.width / 2, inside: m.left >= 0 && m.right <= innerWidth, w: document.documentElement.clientWidth, dot: !!document.querySelector("#toTop .dot") }; });
    check(Math.abs(tab.gap) < 1 && tab.chip && tab.cross && tab.inside && Math.abs(tab.mid - tab.w / 2) < 2 && !tab.dot, `New headlines: the tab hangs from the date bar (${JSON.stringify(tab)})`);
    await page.click("#more");
    await page.waitForTimeout(500);
    const dividers = await page.evaluate(() => [...document.querySelectorAll("#feed .since")].map(e => e.textContent));
    check(dividers.length === 1 && /while you were reading/.test(dividers[0]), `One divider on the same spot (${dividers.join(" | ")})`);
    await page.close();
  }
  // 5b. The blue tab's cross, and what you missed while away when you come back further down (owner, 2 Jan).
  {
    const page = await open(width), tab = () => page.evaluate(() => document.querySelector("#more").hidden ? "" : document.querySelector("#more .go").textContent);
    const y = n => page.evaluate(n => scrollTo(0, n), n).then(() => page.waitForTimeout(300));
    const more = async items => { const t = await page.evaluate(() => Date.now()); feed = { ...feed, items: [...items(t), ...feed.items] }; await page.waitForTimeout(3600); };
    await awayAndBack(page, now => mk("top", 3, now + 90e3, 5e3));
    await page.evaluate(() => scrollTo(0, 900)); await page.waitForTimeout(300);
    check(await tab() === "", "Blue tab: back at the top, the card is enough: no tab, also after a jump down");
    await y(0); await y(900);
    await awayAndBack(page, now => mk("deep", 4, now + 290e3, 5e3).map((it, i) => i ? it : { ...it, ai: { l: "major" } }));
    check(await tab() === "4 new headlines1 important", `Blue tab: back further down, it says what you missed (${await tab()})`);
    await more(t => mk("late", 1, t, 0));
    check(await tab() === "5 new headlines1 important", `Blue tab: one more arrives (${await tab()})`);
    const where = await page.evaluate(() => scrollY);
    await page.click("#more .x"); check(await tab() === "" && await page.evaluate(() => scrollY) === where, "Blue tab: the cross puts it away, the page doesn't move");
    await more(t => mk("after", 1, t, 0));
    check(await tab() === "", "Blue tab: stays away while you read on");
    await y(0); check(await page.locator('.item[data-id="after0"]').count() === 1 && await page.locator("#away").isVisible(), "Blue tab: nothing lost, all at the top");
    await y(900); check(await tab() === "", "Blue tab: what was at the top isn't brought up again");
    await more(t => mk("anew", 1, t, 0)); check(await tab() === "1 new headline", `Blue tab: starts afresh after the top (${await tab()})`);
    await page.click("#more .go"); await page.waitForTimeout(1200);
    check(await tab() === "" && await page.evaluate(() => scrollY < 50), "Blue tab: a tap goes to the top");
    await page.close();
  }
  // 6. "Where I left off" with a filter that hides everything new (owner, 20 Dec: Notable on, "0 new in your view",
  // the button only said "Your place is hidden by the filters"): it goes to the first shown headline from before.
  {
    const page = await open(width);
    await page.click(width <= 600 ? ".day [data-dlv=\"2\"]" : "#imp button[data-lv=\"2\"]"); // Notable view (Important included)
    await page.waitForTimeout(300);
    await page.evaluate(() => scrollTo(0, 900));
    await awayAndBack(page, now => mk("plainaway", 2, now + 90e3, 5e3)); // 2 new, none Notable
    check(await page.locator("#away").isVisible(), "Filtered away card shows");
    // The card names the chosen level (owner, 23 Dec), not "in your view".
    const said = () => page.evaluate(() => document.querySelector("#away .aw-sum").textContent);
    const level = n => page.evaluate(n => document.querySelector(`#imp button[data-lv="${n}"]`).click(), n);
    check(/^0 new headlines in Important \(2 in total\)/.test(await said()), `Card names the level (${await said()})`);
    await level(1);
    check(/^0 new headlines in Notable \(2 in total\)/.test(await said()), `Card names the level (${await said()})`);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/away-${width}.png` });
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "No sideways overflow");
    await level(0);
    check(/^2 new headlines(?! in)/.test(await said()), `All: plain count (${await said()})`);
    await level(2);
    await page.evaluate(() => scrollTo(0, 2000));
    await page.waitForTimeout(300);
    await page.click('#away [data-away="jump"]').catch(() => page.evaluate(() => document.querySelector('#away [data-away="jump"]').click()));
    await page.waitForTimeout(1200);
    const msg = await page.evaluate(() => document.querySelector("#toast")?.textContent || "");
    const top = await page.evaluate(() => { const el = document.querySelector("#feed .item"); const r = el.getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; });
    check(!/hidden by the filters/.test(msg) && top, `Filtered: "Where I left off" goes to the first shown headline (toast: ${msg})`);
    await page.close();
  }
}
check(!errors.length, `No page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
await browser.close();
server.close();
fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
