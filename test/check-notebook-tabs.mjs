// Notebook tabs + Policy bookmarks (22 Dec, owner): Notes is the first tab; a saved policy shows a filled bookmark
// that removes it (on the Policy page too, and on synced devices). Playwright, 360/412/1280; local, not in CI.
import { createRequire } from "node:module";
import http from "node:http";
import { readFile } from "node:fs/promises";
const { chromium } = createRequire(import.meta.url)("playwright");
const root = new URL("../docs/", import.meta.url), shots = process.argv[2];
const types = { html: "text/html", js: "text/javascript", json: "application/json", woff2: "font/woff2", png: "image/png" };
const srv = http.createServer(async (q, r) => {
  let p = new URL(q.url, "http://x").pathname.slice(1) || "index.html"; if (!/\.\w+$/.test(p)) p += ".html";
  try { const b = await readFile(new URL(p, root)); r.writeHead(200, { "content-type": types[p.split(".").pop()] || "text/plain" }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(0);
await new Promise(ok => srv.on("listening", ok));
const base = `http://localhost:${srv.address().port}/`;
let bad = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };
const at = new Date().toISOString();
const pol = (id, row) => ({ id: "note:" + id, kind: "note", text: row + "\nOutlay: Rs 100 crore\nStatus: Live", savedAt: at, noteAt: at, labels: ["Policy"], color: "blue", src: "policy:" + row });
const seed = [{ id: "h1", title: "Sensex ends higher", link: "https://x.in/a", site: "Livemint", published: at, savedAt: at },
  pol("a1", "Scheme A"), pol("a2", "Scheme A"), pol("b1", "Scheme B"), { id: "note:n1", kind: "note", text: "My note", savedAt: at, noteAt: at }];
const br = await chromium.launch();
for (const [w, dark] of [[360, 0], [412, 1], [1280, 0], [1280, 1]]) {
  const cx = await br.newContext({ viewport: { width: w, height: 800 }, colorScheme: dark ? "dark" : "light", hasTouch: w < 600, deviceScaleFactor: 2 });
  const sent = {}; // what sync would tell the other devices
  await cx.route(u => !u.href.startsWith(base), async rt => {
    if (rt.request().url().includes("/sync") && rt.request().method() === "POST") { try { Object.assign(sent, JSON.parse(rt.request().postData()).f); } catch {} return rt.fulfill({ json: { m: 1, f: {} }, headers: { "access-control-allow-origin": "*" } }); }
    return rt.abort();
  });
  const pg = await cx.newPage(); const errs = []; pg.on("pageerror", e => errs.push(e.message));
  await pg.goto(base + "notebook"); // empty, nothing picked yet
  ok(await pg.locator("#tabN").getAttribute("aria-selected") === "true", w + ": empty Notebook opens on Notes");
  await pg.evaluate(s => { localStorage.setItem("notebook", JSON.stringify(s)); localStorage.setItem("syncCode", "K7QF2M9XPR4T8HZW"); }, seed);
  await pg.reload();
  ok(await pg.locator(".tabs button").first().getAttribute("id") === "tabN", w + ": Notes is the first tab");
  ok(await pg.locator("#tabN").getAttribute("aria-selected") === "true", w + ": opens on Notes");
  ok(await pg.locator("#list .cbtn.rm").getAttribute("title") === "Delete this note", w + ": own notes keep the bin");
  if (shots) await pg.screenshot({ path: `${shots}/notes-${w}${dark ? "-dark" : ""}.png` });
  await pg.click("#tabO"); 
  const bm = pg.locator("#list .cbtn.bm");
  ok(await bm.count() === 3 && await bm.first().evaluate(e => getComputedStyle(e).opacity === "1" && getComputedStyle(e.firstElementChild).fill !== "none"), w + ": filled bookmark on each saved policy");
  if (shots) await pg.screenshot({ path: `${shots}/policy-${w}${dark ? "-dark" : ""}.png` });
  await pg.waitForTimeout(2500); // first sync round done
  await bm.first().click();
  ok(await pg.locator("#list .item").count() === 1 && /Removed from Notebook/.test(await pg.locator("#toast").innerText()), w + ": tap removes it (both copies)");
  await pg.click("#undo"); ok(await pg.locator("#list .item").count() === 2, w + ": Undo brings it back");
  await bm.first().click(); await pg.waitForTimeout(3000);
  ok(sent["nb:note:a2"]?.v === null || sent["nb:note:a1"]?.v === null, w + ": removal is sent to the other devices");
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector(".tabs").scrollWidth <= document.querySelector(".tabs").clientWidth + 1), w + ": tabs fit, no sideways scroll");
  // only headlines so far, no tab picked: they show
  await pg.evaluate(s => { localStorage.removeItem("nbTab"); localStorage.setItem("notebook", JSON.stringify([s])); }, seed[0]); await pg.reload();
  ok(await pg.locator("#tabH").getAttribute("aria-selected") === "true", w + ": only headlines saved = opens on them");
  // The Policy page: save, then remove two copies
  await pg.goto(base + "policy"); await pg.waitForSelector(".row,.sec,.fold,[data-fold]");
  if (await pg.locator("#foldAll").count()) await pg.locator("#foldAll").click();
  if (!await pg.locator(".row .rh").first().isVisible().catch(() => false)) await pg.locator("[data-fold]").first().click();
  await pg.locator(".row .rh:visible").first().click();
  const b = pg.locator(".tbtn.nb:visible").first(); await b.click();
  ok(await b.getAttribute("aria-pressed") === "true", w + ": Policy page: saved");
  await pg.evaluate(() => { const l = JSON.parse(localStorage.notebook); const p = l.find(x => x.src); l.push({ ...p, id: "note:other" }); localStorage.notebook = JSON.stringify(l); });
  await b.click(); await pg.reload(); await pg.waitForTimeout(500);
  ok(await pg.evaluate(() => !JSON.parse(localStorage.notebook).some(x => x.src)), w + ": Policy page: tapping again removes it, every copy");
  ok(!errs.length, w + ": no errors " + errs.join("; "));
  await cx.close();
}
await br.close(); srv.close();
console.log(bad ? bad + " FAILED" : "all good"); process.exit(bad ? 1 : 0);
