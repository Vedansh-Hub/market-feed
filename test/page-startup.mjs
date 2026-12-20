// Opens the live site in a real browser and records how the page starts:
// every request to the Worker and every change of the Live/Delayed badge.
//   node test/page-startup.mjs   (needs: npm i playwright && npx playwright install chromium)
import { chromium } from "playwright";
const SITE = process.env.SITE || "https://mktflash.in/";  // SITE=https://mktflash.pages.dev/ to check the Cloudflare Pages copy
const browser = await chromium.launch();
for (let run = 1; run <= 3; run++) {
  const page = await browser.newPage();
  const t0 = Date.now();
  const at = () => `${String(Date.now() - t0).padStart(5)} ms`;
  page.on("console", m => { if (m.type() === "error") console.log(`${at()}  console error: ${m.text().slice(0, 200)}`); });
  page.on("pageerror", e => console.log(`${at()}  PAGE ERROR: ${e.message}`));
  page.on("request", r => { if (/workers\.dev|feed\.json/.test(r.url())) console.log(`${at()}  -> ${r.url().replace(/^https:\/\/[^/]+/, "").slice(0, 70)}`); });
  page.on("requestfinished", async r => { if (/workers\.dev|feed\.json/.test(r.url())) { const res = await r.response(); console.log(`${at()}  <- ${res?.status()} ${r.url().replace(/^https:\/\/[^/]+/, "").slice(0, 50)}`); } });
  page.on("requestfailed", r => { if (/workers\.dev|feed\.json/.test(r.url())) console.log(`${at()}  FAILED ${r.url().replace(/^https:\/\/[^/]+/, "").slice(0, 50)}: ${r.failure()?.errorText}`); });
  console.log(`\n=== Load ${run}`);
  await page.goto(SITE + "?run=" + run);
  let last = "";
  for (let i = 0; i < 50; i++) {
    const b = await page.evaluate(() => { const e = document.querySelector("#live"); return e ? (e.hidden ? "(hidden)" : e.textContent) : "?"; });
    if (b !== last) { console.log(`${at()}  badge: ${b}`); last = b; }
    await page.waitForTimeout(200);
  }
  await page.close();
}
// The archive page (opened from the Archive button): loads headlines and searches.
{
  const page = await browser.newPage();
  const errs = []; page.on("pageerror", e => errs.push(e.message));
  const t0 = Date.now();
  await page.goto(SITE + "archive");
  await page.waitForSelector("#list .item", { timeout: 15000 }).catch(() => {});
  console.log(`\n=== Archive page: ${await page.locator("#list .item").count()} headlines after ${Date.now() - t0} ms | ${await page.textContent("#when")}`);
  await page.fill("#q", "rupee"); await page.waitForTimeout(2500);
  console.log(`    search "rupee": ${await page.textContent("#status")} | page errors: ${JSON.stringify(errs)}`);
  await page.close();
}
await browser.close();
