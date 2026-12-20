// Checks that the live site is installable as an app (PWA) in Chrome.
//   node test/check-app.mjs   (needs playwright + chromium)
import { chromium } from "playwright";
const SITE = process.env.SITE || "https://mktflash.in/";  // SITE=https://mktflash.pages.dev/ to check the Cloudflare Pages copy
const browser = await chromium.launch();
const ctx = await browser.newContext();
const page = await ctx.newPage();
await page.goto(SITE);
await page.waitForSelector(".item", { timeout: 20000 });
const swActive = await page.evaluate(async () => !!(await navigator.serviceWorker.ready).active);
const cdp = await ctx.newCDPSession(page);
const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
const { url, errors } = await cdp.send("Page.getAppManifest");
console.log(`Manifest: ${url}`);
console.log(`Manifest errors: ${errors.length ? JSON.stringify(errors) : "none"}`);
console.log(`Service worker active: ${swActive}`);
console.log(`Installability errors: ${installabilityErrors.length ? installabilityErrors.map(e => e.errorId).join(", ") : "none — installable"}`);
await browser.close();
if (installabilityErrors.length || errors.length || !swActive) process.exit(1);
