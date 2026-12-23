// Coming back to the live feed from the Archive / Notebook (phones: same view): headlines at once,
// no "Connecting…" flash, same reading place, missed headlines caught up, live connection reopened.
// Stand-in hub: test/return-hub.mjs. Local only (not in CI).   node test/check-return.mjs
import os from "os";
import { createRequire } from "module";
import { startServer } from "./return-hub.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const ROOT = process.argv[2] || new URL("..", import.meta.url).pathname;
let fails = 0; const check = (ok, w) => { console.log(`${ok ? "OK  " : "FAIL"} ${w}`); if (!ok) fails++; };
const mkItem = (id, ago) => ({ id, title: `Sensex zylophone test headline ${id}`, link: "https://example.com/" + id, summary: "", published: new Date(Date.now() - ago).toISOString(), site: "Livemint", sources: ["Livemint"], seen: new Date().toISOString() });
async function watch(page, ms) { // badge + item count every 100 ms
  const out = []; const t0 = Date.now();
  while (Date.now() - t0 < ms) { out.push([Date.now() - t0, await page.textContent("#live").catch(() => "?"), await page.locator("#feed .item").count().catch(() => -1)]); await page.waitForTimeout(100); }
  return out;
}
async function scenario(name, { bfcache, width = 360, via = "back", httpDelay = 0, wsDelay = 0, scroll = 1500 }) {
  console.log(`\n== ${name}`);
  const srv = await startServer(ROOT, {});
  const browser = await chromium.launch(bfcache ? { ignoreDefaultArgs: ["--disable-back-forward-cache"] } : {});
  const mobile = width < 700;
  const ctx = await browser.newContext({ viewport: { width, height: 740 }, isMobile: mobile, hasTouch: mobile });
  await ctx.route(/api\.mktflash\.in/, r => r.abort());
  const page = await ctx.newPage();
  const errs = []; page.on("pageerror", e => errs.push(e.message));
  await page.goto(`http://localhost:${srv.port}/`);
  await page.waitForSelector("#feed .item"); await page.waitForTimeout(1500);
  if (scroll) { await page.evaluate(y => window.scrollTo(0, y), scroll); await page.waitForTimeout(400); }
  const topId = await page.evaluate(() => { const line = document.querySelector(".top").getBoundingClientRect().bottom; return [...document.querySelectorAll("#feed .item")].find(e => e.getBoundingClientRect().bottom > line)?.dataset.id; });
  const nBefore = await page.locator("#feed .item").count();
  await page.evaluate(() => { window.__kept = 1; });
  if (mobile) await page.evaluate(() => document.querySelector("#archiveBtn").click()); /* a real click would scroll up to the button first */ else await page.evaluate(() => location.href = "archive");
  await page.waitForURL(/archive/); await page.waitForTimeout(1200);
  srv.push(mkItem("away-new-1", 30e3)); // came in while away
  srv.state.opts.httpDelay = httpDelay; srv.state.opts.wsDelay = wsDelay;
  const wsBefore = srv.state.wsOpens;
  // "link" = Live in the Pages menu, which took the "← Live feed" link's place (22 Dec)
  if (via === "link") { await page.click(".pg-mbtn"); await page.click('.pg-mlist [data-m="home"]'); } else if (via === "reload") { await page.goBack(); } else await page.goBack({ waitUntil: "commit" });
  if (via === "reload") { await page.reload({ waitUntil: "commit" }); }
  const seq = await watch(page, Math.max(2500, httpDelay + 2000));
  if (httpDelay) await page.waitForTimeout(5000); // the live connection opens ~12 s after coming back
  const persisted = await page.evaluate(() => performance.getEntriesByType("navigation")[0].type).catch(() => "?");
  const restored = await page.evaluate(() => window.__kept === 1).catch(() => null);
  // Headless Chromium under Playwright never keeps pages in the back/forward cache ("masked"), so these runs test the copy path.
  console.log("nav type:", persisted, "| first samples:", seq.slice(0, 6).map(s => s.join(":")).join("  "), "| last:", seq.at(-1).join(":"));
  const connecting = seq.filter(s => s[1] === "Connecting…");
  const emptyAfter = seq.filter(s => s[0] > 300 && s[2] === 0);
  check(errs.length === 0, "no page errors " + errs.join("; "));
  if (via !== "reload") {
    check(emptyAfter.length === 0, "headlines on screen at once (no empty feed after 300 ms)");
    if (httpDelay < 3500 && wsDelay < 3500) check(connecting.length === 0, "never shows Connecting…");
    else check(connecting.length > 0 && connecting[0][0] >= 3500, `slow hub: Connecting… appears only after ~4 s (first at ${connecting[0]?.[0]} ms)`);
    const nowTop = await page.evaluate(() => { const line = document.querySelector(".top").getBoundingClientRect().bottom; return [...document.querySelectorAll("#feed .item")].find(e => e.getBoundingClientRect().bottom > line)?.dataset.id; });
    if (scroll) check(nowTop === topId, `same headline at the top of the screen (${topId} → ${nowTop})`);
  } else console.log("reload samples", seq.slice(0,3));
  await page.waitForTimeout(1500);
  const has = await page.evaluate(() => !!document.querySelector('[data-id="away-new-1"]') || /away-new-1/.test(document.body.innerHTML));
  check(has, "headline published while away is caught up");
  if (!httpDelay) check(srv.state.wsOpens > wsBefore, "live connection reopened"); // slow hub: opens later, after the HTTP catch-up
  check(await page.textContent("#live") === "Live", "badge Live at the end");
  srv.push(mkItem("after-back-1", 1e3)); await page.waitForTimeout(1500); await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(800);
  check(await page.evaluate(() => /after-back-1/.test(document.body.innerHTML)), "new push after return arrives (live connection works)");
  await page.screenshot({ path: `${os.tmpdir()}/${name.replace(/\W+/g, "-")}.png` });
  await browser.close(); srv.close();
}
await scenario("bfcache back 360", { bfcache: true });
await scenario("no-bfcache back 360", { bfcache: false });
await scenario("no-bfcache back 412 at top", { bfcache: false, width: 412, scroll: 0 });
await scenario("link back 360 bfcache", { bfcache: true, via: "link" });
await scenario("link back 360 no-bfcache", { bfcache: false, via: "link" });
await scenario("slow hub 360 no-bfcache", { bfcache: false, httpDelay: 6000, wsDelay: 6000 });
await scenario("reload 360", { bfcache: false, via: "reload" });
await scenario("desktop 1280 no-bfcache", { bfcache: false, width: 1280 });
console.log(fails ? `\n${fails} FAILED` : "\nall OK"); process.exit(fails ? 1 : 0);
