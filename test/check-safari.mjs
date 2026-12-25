// Opens the live site in WebKit (Safari's engine, used by every iPhone browser)
// as an iPhone and as desktop Safari, and checks the things that matter.
//   node test/check-safari.mjs   (needs: npm i playwright && npx playwright install --with-deps webkit)
import { webkit, devices } from "playwright";
import { mkdir } from "node:fs/promises";
const SITE = process.env.SITE || "https://mktflash.in/";  // SITE=https://mktflash.pages.dev/ to check the Cloudflare Pages copy
await mkdir("safari-shots", { recursive: true });
const browser = await webkit.launch();
let problems = 0;
const ok = (cond, label) => { console.log(`  ${cond ? "ok  " : "FAIL"} ${label}`); if (!cond) problems++; };

for (const [name, opts] of [
  ["iPhone 13 (Safari)", { ...devices["iPhone 13"] }],
  ["iPhone SE (small screen)", { ...devices["iPhone SE"] }],
  ["Desktop Safari", { ...devices["Desktop Safari"], viewport: { width: 1280, height: 800 } }],
]) {
  console.log(`\n=== ${name}`);
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const errors = [], sockets = [];
  page.on("pageerror", e => errors.push("page error: " + e.message));
  page.on("console", m => { if (m.type() === "error") errors.push("console: " + m.text().slice(0, 160)); });
  page.on("websocket", ws => sockets.push(ws.url()));
  const t0 = Date.now();
  await page.goto(SITE + "?safari-check");
  const loaded = await page.waitForSelector("article.item", { timeout: 15000 }).then(() => true, () => false);
  ok(loaded, `headlines shown (${await page.locator("article.item").count()}) after ${Date.now() - t0} ms`);
  const live = await page.waitForFunction(() => document.querySelector("#live")?.textContent === "Live", null, { timeout: 15000 }).then(() => true, () => false);
  ok(live, `badge turns Live after ${Date.now() - t0} ms`);
  const count = await page.waitForFunction(() => /\d/.test(document.querySelector("#viewers")?.textContent || "") && !document.querySelector("#viewers").hidden, null, { timeout: 15000 }).then(() => true, () => false);
  ok(count && sockets.some(u => u.includes("/ws")), `live connection open, people count shows "${(await page.textContent("#viewers")).trim()}"`);
  const fonts = await page.evaluate(async () => { await document.fonts.ready; return [...document.fonts].some(f => f.family.replace(/"/g, "") === "Inter" && f.status === "loaded"); });
  ok(fonts, "Inter font loaded from mktflash.in");
  const rows = await page.evaluate(() => {
    const fits = sel => { const el = document.querySelector(sel); if (!el) return true; const kids = [...el.children].filter(k => k.offsetParent); return kids.every(k => k.scrollWidth <= k.clientWidth + 1) && new Set(kids.map(k => Math.round(k.getBoundingClientRect().top + k.getBoundingClientRect().height / 2))).size <= 1; };
    const why = [...(document.querySelector(".status")?.children || [])].filter(k => k.offsetParent && k.scrollWidth > k.clientWidth + 1).map(k => k.id || k.className);
    return { status: fits(".status"), overflow: document.documentElement.scrollWidth > innerWidth, why, sw: document.documentElement.scrollWidth };
  });
  if (!rows.status || rows.overflow) console.log(`       (status fits: ${rows.status}, too wide: ${rows.why.join(", ") || "none"}; page ${rows.sw} px)`);
  ok(rows.status && !rows.overflow, `status row on one line, no sideways scrolling`);
  await page.screenshot({ path: `safari-shots/${name.replace(/\W+/g, "-")}-top.png` });
  await page.click("#viewBtn").catch(() => {});
  await page.waitForTimeout(500);
  ok(await page.evaluate(() => !document.querySelector("#viewPanel").hidden), "Aa menu opens");
  await page.screenshot({ path: `safari-shots/${name.replace(/\W+/g, "-")}-aa.png` });
  await page.keyboard.press("Escape").catch(() => {});
  await page.mouse.click(5, 300).catch(() => {});
  // Light / dark circle (24 Dec, docs/flip.js): each tap changes the colours once and the page is usable again afterwards.
  const mode = () => page.evaluate(() => document.documentElement.classList.contains("is-dark"));
  const was = await mode(); await page.click("#themeBtn"); await page.waitForTimeout(350);
  await page.screenshot({ path: `safari-shots/${name.replace(/\W+/g, "-")}-flip.png` }).catch(() => {});
  await page.waitForTimeout(1200); const turned = await mode(); await page.click("#themeBtn"); await page.waitForTimeout(1200);
  const flip = await page.evaluate(() => ({ circle: !!document.startViewTransition, left: document.documentElement.dataset.flip || "" }));
  ok(turned !== was && await mode() === was && !flip.left, `light / dark switch works both ways (${flip.circle ? "with the circle" : "at once: this Safari has no circle"})`);
  const sw = await page.evaluate(async () => !!(await navigator.serviceWorker?.getRegistration()));
  ok(sw, "app helper (service worker) registered");
  // Archive: opens in the same tab everywhere (22 Dec)
  const [popup] = await Promise.all([page.waitForEvent("popup", { timeout: 4000 }).catch(() => null), page.click("#archiveBtn")]);
  const ap = popup || page;
  const arch = await ap.waitForSelector("#list .item", { timeout: 15000 }).then(() => true, () => false);
  ok(arch, `Archive opens (${popup ? "new tab" : "same view"}) with ${await ap.locator("#list .item").count()} headlines`);
  await ap.fill("#q", "rupee"); await ap.waitForTimeout(2500);
  // The count is in the total line (#sum) when the archive database answers, or in #status on the hub fallback.
  const found = ((await ap.textContent("#sum").catch(() => "")) || "") + " " + ((await ap.textContent("#status")) || "");
  ok(/\d/.test(found) && /rupee/i.test(found), `Archive search works: ${found.trim()}`);
  await ap.screenshot({ path: `safari-shots/${name.replace(/\W+/g, "-")}-archive.png` });
  // Chat (18 Dec): read-only visit, never sends a join request. Messages (or the empty room) show, the join card
  // opens with its two boxes, nothing sideways. Kept to generic selectors: the chat's look is being reworked.
  const cp = await ctx.newPage();
  cp.on("pageerror", e => errors.push("chat page error: " + e.message));
  cp.on("console", m => { if (m.type() === "error") errors.push("chat console: " + m.text().slice(0, 160)); });
  await cp.goto(SITE + "chat");
  const room = await cp.waitForFunction(() => { const r = document.querySelector("#room"); return r?.children.length > 0 && !/connecting/i.test(r.textContent); }, null, { timeout: 15000 }).then(() => true, () => false);
  ok(room, `Chat room connects (${await cp.evaluate(() => document.querySelector("#room")?.children.length || 0)} items; ${(await cp.textContent("#room")).trim().slice(0, 60)})`);
  await cp.getByRole("button", { name: /request to join/i }).first().click({ timeout: 5000 }).catch(() => {});
  const form = await cp.waitForSelector("#handle", { timeout: 5000 }).then(() => true, () => false);
  const chatWide = await cp.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  ok(form && !chatWide, `Chat join card opens, no sideways scrolling`);
  await cp.screenshot({ path: `safari-shots/${name.replace(/\W+/g, "-")}-chat-join.png`, fullPage: true });
  // PIB releases (19 Dec): opened from its icon on the main page; releases under ministry cards, older day works.
  const mp = await ctx.newPage();
  mp.on("pageerror", e => errors.push("pib page error: " + e.message));
  mp.on("console", m => { if (m.type() === "error") errors.push("pib console: " + m.text().slice(0, 160)); });
  await mp.goto(SITE);
  await mp.waitForSelector("#pibBtn", { state: "attached", timeout: 15000 }); await mp.waitForSelector("article.item", { timeout: 15000 });
  // Wait for the live connection: leaving while it is still opening makes Safari log a harmless error.
  await mp.waitForFunction(() => document.querySelector("#live")?.textContent === "Live" && /\d/.test(document.querySelector("#viewers")?.textContent || ""), null, { timeout: 15000 }).catch(() => {});
  // Chat beside the feed (24 Dec, computers): opens inside the page with its messages, closes again.
  if (name === "Desktop Safari") {
    await mp.click("#chatBtn");
    const pane = await mp.frameLocator("#chatFrame").locator("#room > *").first().waitFor({ timeout: 15000 }).then(() => true, () => false);
    await mp.waitForTimeout(1500);
    const g = await mp.evaluate(() => ({ url: location.pathname, right: Math.round(document.querySelector("#chatPane").getBoundingClientRect().right), left: Math.round(document.querySelector("#chatPane").getBoundingClientRect().left), page: document.documentElement.clientWidth, top: Math.round(document.querySelector(".top").getBoundingClientRect().right), wide: document.documentElement.scrollWidth > innerWidth }));
    ok(pane && g.url === "/" && !g.wide && Math.abs(g.right - g.page) <= 1 && Math.abs(g.left - g.top) <= 1, `Chat opens beside the feed, full screen (feed 0-${g.top}, chat ${g.left}-${g.right})`);
    await mp.screenshot({ path: "safari-shots/Desktop-Safari-chat-beside.png" });
    await mp.frameLocator("#chatFrame").locator("#paneClose").click(); await mp.waitForTimeout(500);
    ok(await mp.evaluate(() => !document.querySelector("#chatFrame")?.getClientRects().length), "Chat closes again");
  } else { // phones: a sheet over the lower half; full screen has the newest headline on top
    await mp.click(".pg-mbtn"); await mp.click('.pg-mlist [data-m="chat"]');
    const fr = mp.frameLocator("#chatFrame"), room = await fr.locator("#room > *").first().waitFor({ timeout: 15000 }).then(() => true, () => false);
    await mp.waitForTimeout(1200);
    const b = await mp.locator("#chatPane").boundingBox(), vh = await mp.evaluate(() => document.documentElement.clientHeight);
    ok(room && b.y > vh * .3 && Math.abs(b.y + b.height - vh) < 3, `Chat slides up over the lower half (from ${Math.round(b.y)} of ${vh} px)`);
    await mp.screenshot({ path: `safari-shots/${name.replace(/\W+/g, "-")}-chat-half.png` });
    await fr.locator("#paneFull").click(); await mp.waitForTimeout(500);
    ok(await fr.locator("#newsline").isVisible() && (await mp.locator("#chatPane").boundingBox()).y < 2, `Full screen, newest headline on top: ${(await fr.locator("#newsline b").textContent()).slice(0, 50)}`);
    await mp.screenshot({ path: `safari-shots/${name.replace(/\W+/g, "-")}-chat-full.png` });
    await fr.locator("#paneClose").click(); await mp.waitForTimeout(500);
    ok(await mp.evaluate(() => !document.querySelector("#chatFrame")) && new URL(mp.url()).pathname === "/", "Chat closes again, still on the live feed");
    await mp.evaluate(() => scrollTo(0, 0)); await mp.waitForTimeout(400);
  }
  // Phones reach it through the round Pages button (docs/menu.js), computers through the icon row.
  const openPib = async () => {
    if (await mp.locator(".pg-mbtn").isVisible()) { await mp.click(".pg-mbtn"); await mp.click('.pg-mlist [data-m="pib"]'); } else await mp.click("#pibBtn");
  };
  const [pibPop] = await Promise.all([mp.waitForEvent("popup", { timeout: 4000 }).catch(() => null), openPib()]);
  const pp = pibPop || mp;
  if (pibPop) { pp.on("pageerror", e => errors.push("pib page error: " + e.message)); }
  const pibOk = await pp.waitForSelector(".rel", { timeout: 15000 }).then(() => true, () => false);
  const nRel = await pp.locator(".rel").count();
  ok(pibOk, `PIB opens (${pibPop ? "new tab" : "same view"}) with ${nRel} releases on ${(await pp.textContent("#dSmall").catch(() => "")).trim()}`);
  await pp.waitForTimeout(500);
  const menu = await pp.evaluate(() => { const v = q => !!document.querySelector(q)?.getClientRects().length; return [v(".pg-mrow"), v(".pg-mbtn")]; });
  ok(menu[0] !== menu[1], `Page menu on PIB: ${menu[0] ? "icon row" : menu[1] ? "round button" : "missing"}`);
  await pp.screenshot({ path: `safari-shots/${name.replace(/\W+/g, "-")}-pib.png` });
  await pp.click("#older").catch(() => {}); await pp.waitForTimeout(3000);
  const nOld = await pp.locator(".rel").count();
  const pibWide = await pp.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  ok(nOld > 0 && !pibWide, `PIB previous day: ${nOld} releases, no sideways scrolling`);
  // The Radar film on the readers' preview (25 Dec): starts by itself without sound, sound on a tap, light / dark flipped midway
  const rp = await ctx.newPage(); rp.on("pageerror", e => errors.push("radar page error: " + e.message));
  await rp.goto(new URL("radar", SITE).href);
  const film = () => rp.evaluate(() => { const v = document.querySelector(".rv video.top"); return { file: (v?.currentSrc.match(/radar-(\w+-\w+)\./) || [])[1], t: +v?.currentTime.toFixed(2), on: !v?.paused, muted: v?.muted, big: !document.querySelector(".rv-big")?.hidden, all: [...document.querySelectorAll(".rv video")].map(x => [x.readyState, x.networkState, x.seeking, +x.currentTime.toFixed(1), x.buffered.length ? +x.buffered.end(x.buffered.length - 1).toFixed(1) : 0].join("/")).join(" "), err: v?.error?.message, wide: document.documentElement.scrollWidth > innerWidth }; });
  await rp.waitForFunction(() => document.querySelector(".rv video.top")?.currentTime > 1, null, { timeout: 15000 }).catch(() => {});
  const f1 = await film(); ok(f1.file === (name === "Desktop Safari" ? "computer-light" : "phone-light") && f1.on && f1.t > 1 && f1.muted && !f1.wide, `Radar film runs by itself, silent: ${JSON.stringify(f1)}`);
  await rp.screenshot({ path: `safari-shots/${name.replace(/\W+/g, "-")}-radar-film.png` });
  await rp.locator(".rv-big").click({ timeout: 4000 }).catch(() => {}); await rp.waitForTimeout(1500);
  const f2 = await film(); ok(f2.on && !f2.muted && f2.t < 3, `Radar film with sound from the start: ${JSON.stringify(f2)}`);
  await rp.click("#themeBtn"); await rp.waitForFunction(() => /dark/.test(document.querySelector(".rv video.top").currentSrc), null, { timeout: 12000 }).catch(() => {}); await rp.waitForTimeout(1500); // slow machine: no graphics chip
  const f3 = await film(); ok(f3.file?.endsWith("dark") && f3.on && !f3.muted && f3.t > f2.t && f3.t < f2.t + 15, `Flipped to dark, it carries on: ${JSON.stringify(f3)}`);
  await rp.screenshot({ path: `safari-shots/${name.replace(/\W+/g, "-")}-radar-film-dark.png` }); await rp.close();
  ok(errors.length === 0, `no errors${errors.length ? ": " + errors.join(" | ") : ""}`);
  await ctx.close();
}
await browser.close();
console.log(problems ? `\n${problems} problem(s) found` : "\nSafari check passed");
process.exit(problems ? 1 : 0);
