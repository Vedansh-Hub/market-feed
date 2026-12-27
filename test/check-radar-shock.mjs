// Playwright, local (not in CI): the "Affects every company" card on Radar. Made-up news: it stands on top of all three tabs, News still fills the screen under it,
// closing keeps it away until a turn, "Not a big shock" takes it off, and there is nothing at all on an ordinary day.
// node test/check-radar-shock.mjs [folder for pictures]
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright"), out = process.argv[2], root = new URL("../docs/", import.meta.url);
let bad = 0; const ok = (c, t) => { if (!c) { bad++; console.log("FAIL " + t); } }, ago = h => new Date(Date.now() - h * 36e5).toISOString();
const names = ["Amber Cinemas", "Birch Networks", "Cedar Insulators", "Dune Ice Cream"], cos = names.map((name, i) => ({ cid: i + 1, lid: "INE00" + i, name, place: "India", checked: ago(50), about: name + " makes things.", moves: [], sig: [] }));
const events = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, title: "Story " + i, t: ago(i + 1), s: [{ k: "h:" + i, src: "h", t: ago(i + 1), title: ["Copper up as mines shut", "Grid operator awards transmission lines to nine bidders"][i % 2] + " " + i, site: "Mint", link: "https://example.com/" + i }], m: [{ k: "h:" + i, cid: i % 4 + 1, w: "Copper is in every product it makes.", a: 0, c: "costs", t: "Raw material", p: 0, r: 1, at: ago(i + 1) }] }));
const shock = (h, title, id = 900) => ({ id, t: ago(h), title, site: "Business Standard", link: "https://example.com/s", w: "All shops, factories and offices close for 21 days; only essential services go on.", ks: ["h:s1", "h:s2"] });
const L1 = "Prime Minister announces complete lockdown of the entire country for 21 days from midnight";
const feed = all => ({ cos, events, all, money: { today: 1, month: 20, limit: 5, capped: false }, readToday: 9, waiting: 0, asking: 0, readAt: ago(0), error: "", learn: { from: "2026-12-28", guide: null, yes: 0, no: 0 } });
const srv = createServer(async (q, r) => { const p = q.url.split("?")[0].slice(1); try { const f = await readFile(new URL(/\./.test(p) ? p : p + ".html", root)); r.writeHead(200, { "content-type": { html: "text/html", js: "text/javascript", svg: "image/svg+xml", json: "application/json", woff2: "font/woff2", png: "image/png" }[(/\.(\w+)$/.exec(p) || [, "html"])[1]] || "text/plain" }); r.end(f); } catch { r.writeHead(404); r.end(); } }).listen(0);
await new Promise(r => srv.on("listening", r)); const b = await chromium.launch();
for (const [w, h, theme] of [[320, 640, "light"], [360, 740, "dark"], [412, 880, "light"], [768, 1000, "light"], [1280, 800, "light"], [1920, 1050, "dark"]]) {
  const t = w + ": ", c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 500, serviceWorkers: "block" }), p = await c.newPage(); let now = feed([]), marks = []; p.on("pageerror", e => ok(0, t + e.message));
  await c.route("https://api.mktflash.in/**", q => { const u = q.request().url(); if (/radar\/mark/.test(u)) marks.push(q.request().postDataJSON()); return q.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, contentType: "application/json", body: JSON.stringify(/radar\/feed/.test(u) ? now : { ok: true }) }); });
  await c.addInitScript(t => { localStorage.setItem("adminKey", "x"); localStorage.setItem("theme:radar", t); }, theme);
  const again = async all => { now = feed(all); await p.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); }); await p.waitForTimeout(500); }, fits = () => p.evaluate(() => ({ side: document.documentElement.scrollWidth - innerWidth, low: document.querySelector(".lvs")?.getBoundingClientRect().bottom - innerHeight, r: document.querySelector(".lvs")?.offsetHeight }));
  await p.goto(`http://localhost:${srv.address().port}/radar`); await p.waitForSelector(".ls.on"); ok(await p.locator(".shk").count() === 0 && await p.locator("#shock").evaluate(e => e.offsetHeight) === 0, t + "nothing on an ordinary day"); const r0 = await fits();
  await again([shock(.2, L1)]); ok(await p.locator(".shk").count() === 1 && await p.locator(".shk h2 a").textContent() === L1, t + "one card"); const r1 = await fits(); ok(r1.side <= 0, t + "runs off the side"); ok(r1.r < r0.r, t + "News didn't make room"); if (w >= 768) ok(r1.low <= 0, t + "News ends below the screen: " + r1.low);
  if (out) await p.screenshot({ path: `${out}/shock-${w}-${theme}.png` });
  for (const v of ["watch", "company", "live"]) { await p.click(`[data-a=view][data-id=${v}]`); await p.waitForTimeout(250); ok(await p.locator(".shk").isVisible() && (await fits()).side <= 0, t + "card on " + v); if (out && w === 1280 && v !== "live") await p.screenshot({ path: `${out}/shock-${w}-${v}.png` }); }
  await p.click(".shk .x"); await p.waitForTimeout(200); ok(await p.locator(".shk").count() === 0 && (await fits()).r === r0.r, t + "closed, News has its room back"); await again([shock(.1, L1 + ".")]); ok(await p.locator(".shk").count() === 0, t + "stays closed");
  await p.evaluate(() => localStorage.setItem("radarShockOff", String(Date.now() - 5 * 36e5))); await again([shock(.05, "Lockdown extended to 3 May")]); ok(await p.locator(".shk").count() === 1, t + "a turn brings it back");
  await p.click("[data-a=noshock]"); await p.waitForTimeout(200); ok(await p.locator(".shk").count() === 0 && marks[0]?.cid === 0 && marks[0].v === 0 && marks[0].ks.length === 2, t + "not a big shock: " + JSON.stringify(marks));
  await c.close();
}
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "All shock card checks passed"); process.exit(bad ? 1 : 0);
