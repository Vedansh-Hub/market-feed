// Playwright, local (not in CI): the light / dark circle (docs/flip.js) on every page. One tap = one change with the circle,
// quick taps are never lost, reduced motion = at once, a tap during the circle reaches what's under the finger.
// Run: node test/check-flip.mjs [folder for screenshots]
import { createRequire } from "node:module";
import http from "node:http";
import fs from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const docs = new URL("../docs/", import.meta.url).pathname, shots = process.argv[2];
const PAGES = ["index", "archive", "notebook", "chat", "policy", "pib", "mustread", "signals", "radar", "console"];
const server = http.createServer((q, r) => {
  let f = docs + (q.url.split(/[?#]/)[0].slice(1) || "index");
  if (!fs.existsSync(f)) f += ".html";
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  const t = { html: "text/html", js: "text/javascript", json: "application/json", png: "image/png", woff2: "font/woff2" }[f.split(".").pop()] || "text/plain";
  r.writeHead(200, { "content-type": t }); r.end(fs.readFileSync(f));
}).listen(0);
await new Promise(ok => server.on("listening", ok));
const url = `http://localhost:${server.address().port}/`, browser = await chromium.launch();
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log("BAD", m); } };
const VT = 'document.getAnimations().filter(a => a.effect.pseudoElement?.includes("view-transition"))';
await Promise.all([[360, 740], [412, 850], [1280, 800], [360, 740, "reduce"]].map(async ([w, h, calm]) => {
  for (const name of PAGES) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, reducedMotion: calm || "no-preference", serviceWorkers: "block", bypassCSP: true }), p = await ctx.newPage(), at = `${name} ${w}${calm ? " reduced" : ""}`;
    p.on("pageerror", e => ok(false, `${at}: ${e.message}`));
    await p.route(/api\.mktflash/, r => r.abort());
    await p.addInitScript(() => { try { localStorage.setItem("adminKey", "x"); } catch {} });
    await p.goto(url + (name === "index" ? "" : name)); await p.waitForTimeout(name === "index" ? 3500 : 400); // the live feed's "can't reach" note moves the page once
    const T = () => p.evaluate(() => { const e = document.documentElement; return (e.dataset.theme ? e.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches) + "" + e.classList.contains("is-dark") + (e.dataset.flip || ""); });
    await p.evaluate(() => scrollTo(0, 120));
    // Side pages on phones have a header that scrolls away: there the button is used at the top.
    if ((await p.locator("#themeBtn").boundingBox()).y < 0) await p.evaluate(() => scrollTo(0, 0));
    const box = await p.locator("#themeBtn").boundingBox(), hit = () => p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    const y = await p.evaluate(() => scrollY);
    ok(await T() === "falsefalse", `${at}: starts light (${await T()})`);
    await hit();
    if (calm) { await p.waitForTimeout(100); ok(await T() === "truetrue", `${at}: at once (${await T()})`); }
    else {
      const n = await p.waitForFunction(`${VT}.length`, null, { timeout: 3000 }).then(() => 1, () => 0); ok(n, `${at}: no circle`);
      if (shots && n) { await p.evaluate(`${VT}.forEach(a => { a.pause(); a.currentTime = 375; })`); await p.screenshot({ path: `${shots}/${name}-${w}.png` }); await p.evaluate(`${VT}.forEach(a => a.play())`); }
      await p.waitForTimeout(1000);
      ok(await T() === "truetrue", `${at}: dark after one tap (${await T()})`);
    }
    for (const taps of [2, 3]) { const was = await T(); for (let i = 0; i < taps; i++) { await hit(); await p.waitForTimeout(90); } await p.waitForTimeout(1000); ok((await T() !== was) === (taps % 2 === 1), `${at}: ${taps} quick taps (${was} → ${await T()})`); }
    ok(await p.evaluate(() => scrollY) === y, `${at}: the page moved (${y} → ${await p.evaluate(() => scrollY)})`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, `${at}: sideways`);
    if (name === "index") { await hit(); await p.waitForTimeout(150); await p.click("#viewBtn", { force: true }); await p.waitForTimeout(400); ok(await p.evaluate(() => !document.querySelector("#viewPanel").hidden), `${at}: tap on Aa during the circle was lost`); }
    await ctx.close();
  }
}));
await browser.close(); server.close();
console.log(bad ? `${bad} problem(s)` : `Light / dark circle OK on ${PAGES.length} pages`);
process.exit(bad ? 1 : 0);
