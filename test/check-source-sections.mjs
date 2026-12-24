// Sources panel: big sites opened into their sections, an arrow folds each source, one switch all of them (owner, 24 Dec).
//   node test/check-source-sections.mjs [folder for screenshots]   (Playwright, local; made-up headlines)
import { createRequire } from "module";
import fs from "fs";
import path from "path";
import http from "http";
const { chromium } = createRequire(import.meta.url)("playwright");
const docs = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../docs"), shots = process.argv[2];
const types = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".woff2": "font/woff2", ".png": "image/png", ".svg": "image/svg+xml" };
const server = http.createServer((q, r) => {
  let u = decodeURIComponent(q.url.split("?")[0]); if (u === "/") u = "/index.html";
  const f = path.join(docs, u);
  if (u === "/sw.js" || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": types[path.extname(f)] || "text/plain" }); r.end(fs.readFileSync(f));
}).listen(0);
const HOSTS = { "NDTV Profit": "www.ndtvprofit.com", "Business Standard": "www.business-standard.com", "Economic Times": "economictimes.indiatimes.com", "Livemint": "www.livemint.com", "CNBC-TV18": "www.cnbctv18.com", "The Hindu": "www.thehindu.com" };
// [site, address, feed's section, expected section in the panel]
const MADE = [
  ["NDTV Profit", "markets/a", "Latest", "Markets"], ["NDTV Profit", "business/b", "Latest", "Companies"], ["NDTV Profit", "entertainment/c", "Latest", "Life & sport"],
  ["NDTV Profit", "trending/d", "Latest", "Life & sport"], ["NDTV Profit", "world/e", "Latest", "World"], ["NDTV Profit", "odd-page", "Latest", "Other news"],
  ["Business Standard", "markets/news/f", "Markets", "Markets"], ["Business Standard", "economy/news/g", "Economy", "Economy"], ["Business Standard", "world-news/h", "Economy", "World"],
  ["Economic Times", "news/economy/policy/i", "Economy", "Economy"], ["Economic Times", "news/international/j", "Economy", "World"], ["Economic Times", "tech/k", "Tech", "Tech"],
  ["Livemint", "companies/l", "Business", "Companies"], ["CNBC-TV18", "photos/m", "Business", "Companies"], ["The Hindu", "business/n", "Business", ""],
];
const words = "alpha bravo copper delta ember falcon granite harbor indigo jasmine kettle lantern marble nectar orchid".split(" ");
const items = MADE.map(([site, p, sec], i) => ({ id: "x" + i, title: `Plain ${words[i]} headline`, link: `https://${HOSTS[site]}/${p}`, summary: "", site, sources: [sec], published: new Date(Date.now() - (i + 5) * 60e3).toISOString(), seen: null }));
let failed = 0; const check = (ok, what) => { console.log(`${ok ? "OK  " : "FAIL"} ${what}`); if (!ok) failed++; };
const errors = [], browser = await chromium.launch(), url = `http://localhost:${server.address().port}/`;
await Promise.all([[320, "dark"], [360, "light"], [412, "dark"], [1280, "light"], [1280, "dark"]].map(async ([width, theme]) => {
  const ctx = await browser.newContext({ viewport: { width, height: 800 }, ...(width < 600 ? { isMobile: true, hasTouch: true } : {}) });
  await ctx.addInitScript(t => Object.assign(localStorage, { theme: t, tourBanOff: "1", instBanOff: String(Date.now()), lastSeen: String(Date.now()) }), theme);
  await ctx.route("https://api.mktflash.in/**", r => new URL(r.request().url()).pathname === "/"
    ? r.fulfill({ json: { updated: new Date().toISOString(), code: 1, feeds: 5, sections: [], sites: Object.keys(HOSTS), errors: [], v: "a", items }, headers: { "access-control-allow-origin": "*" } })
    : r.fulfill({ status: 503, body: "" }));
  const p = await ctx.newPage(), w = `${width} ${theme}: `;
  p.on("pageerror", e => errors.push(w + e.message));
  await p.goto(url); await p.waitForSelector("#feed .item");
  const shown = () => p.$$eval("#feed .item[data-id]", l => l.map(x => x.dataset.id));
  const idsOf = (site, part) => MADE.flatMap((m, i) => m[0] === site && (!part || m[3] === part) ? ["x" + i] : []);
  const tap = sel => p.locator("#sitePanel " + sel).click();
  const part = (s, x) => `[data-part="${s}|${x}"]`, state = sel => p.getAttribute("#sitePanel " + sel, "aria-pressed");
  const n0 = (await shown()).length;
  await p.click("#siteBtn");
  check(n0 === MADE.length, w + "all headlines shown at first");
  const listed = await p.$$eval("#sitePanel [data-part]", l => l.map(x => x.dataset.part + "=" + x.querySelector("small").textContent));
  const want = {}; for (const [s, , , x] of MADE) if (x) want[s + "|" + x] = (want[s + "|" + x] || 0) + 1;
  check(listed.slice().sort().join() === Object.entries(want).map(([k, n]) => k + "=" + n).sort().join(), w + "each headline counted in the right section, once");
  if (shots) await p.screenshot({ path: `${shots}/open-${width}-${theme}.png` });
  await tap(part("NDTV Profit", "Life & sport"));
  let now = await shown();
  check(now.length === n0 - 2 && !idsOf("NDTV Profit", "Life & sport").some(i => now.includes(i)), w + "one section off: only its headlines go");
  check(await state('[data-site="NDTV Profit"]') === "mixed" && await p.$eval("#siteBtn", b => b.classList.contains("on")), w + "its source shows a dash, the Sources button is lit");
  await tap('[data-site="NDTV Profit"]'); check((await shown()).length === n0 && !await p.$eval("#siteBtn", b => b.classList.contains("on")), w + "tap on the source brings them back");
  await tap('[data-tp="none"]'); check((await shown()).length === 0, w + "Deselect all");
  await tap(part("Business Standard", "Markets")); now = await shown();
  check(now.join() === idsOf("Business Standard", "Markets").join(), w + "then one section: only that");
  await tap(part("Business Standard", "Economy")); await tap(part("Business Standard", "World"));
  check(await state('[data-site="Business Standard"]') === "true" && (await shown()).length === 3, w + "all its sections ticked = whole source");
  for (const x of ["Markets", "Economy", "World"]) await tap(part("Business Standard", x));
  check((await shown()).length === 0 && await state('[data-site="Business Standard"]') === "false", w + "last section off = source off, feed empty");
  await tap('[data-tp="all"]'); check((await shown()).length === n0, w + "Select all");
  await tap(part("Livemint", "Companies")); check(await state('[data-site="Livemint"]') === "false" && (await shown()).length === n0 - 1, w + "only section off = source off, others stay");
  await tap(part("Livemint", "Companies")); check((await shown()).length === n0, w + "and on again = no filter");
  await tap(part("Economic Times", "World"));
  const inSite = s => p.locator(`#sitePanel [data-part^="${s}|"]`).count(), checked = () => p.getAttribute("#sitePanel .sectog", "aria-checked");
  await tap('[data-fold="Economic Times"]');
  check(await inSite("Economic Times") === 0 && await inSite("NDTV Profit") > 0 && await checked() === "true" && await state('[data-site="Economic Times"]') === "mixed" && (await shown()).length === n0 - 1, w + "arrow folds only its source, its ticks stay");
  if (shots) await p.screenshot({ path: `${shots}/fold-${width}-${theme}.png` });
  await tap('[data-fold="Economic Times"]'); check(await inSite("Economic Times") === 3, w + "arrow opens it again");
  await tap(".sectog"); check(await checked() === "false" && await p.locator("#sitePanel [data-part]").count() === 0 && await state('[data-site="Economic Times"]') === "mixed" && (await shown()).length === n0 - 1, w + "switch closes every section, the choice stays");
  if (shots) await p.screenshot({ path: `${shots}/closed-${width}-${theme}.png` });
  check(await p.evaluate(() => { const o = document.querySelector("#sitePanel"); return document.documentElement.scrollWidth <= innerWidth && [...o.querySelectorAll("*")].every(e => { const r = e.getBoundingClientRect(); return !r.width || (r.left >= -1 && r.right <= innerWidth + 1); }) && o.querySelector(".tp-find").scrollWidth <= o.querySelector(".tp-find").clientWidth; }), w + "nothing runs off the side");
  await p.reload(); await p.waitForSelector("#feed .item"); await p.click("#siteBtn");
  check(await p.locator("#sitePanel [data-part]").count() === 0, w + "closed stays closed after a reload");
  await tap('[data-fold="Livemint"]'); check(await inSite("Livemint") === 1 && await inSite("NDTV Profit") === 0, w + "with all closed, an arrow opens just one");
  await tap(".sectog"); await tap(".sectog"); check(await p.locator("#sitePanel [data-part]").count() === listed.length, w + "switch opens them all again");
  // The choice is remembered: after a reload, and as a synced setting another device takes over.
  check(await state('[data-site="Economic Times"]') === "mixed" && (await shown()).length === n0 - 1, w + "a section switched off stays off after a reload");
  await tap('[data-site="The Hindu"]');
  const pick = await p.evaluate(() => JSON.parse(localStorage.srcPick));
  check(pick.off?.join() === "The Hindu" && pick.parts?.join() === "Economic Times|World", w + "kept as what is off, so a new source shows by itself");
  await tap('[data-tp="none"]'); await p.reload(); await p.waitForSelector("#feed .item");
  check((await shown()).length === n0 - 2, w + "Deselect all alone is not kept: no empty feed on opening");
  await p.click("#siteBtn"); await tap('[data-tp="none"]'); await tap('[data-site="Livemint"]'); await p.reload(); await p.waitForSelector("#feed .item");
  check((await shown()).join() === idsOf("Livemint").join() && /Livemint/.test(await p.textContent("#siteBtn")), w + "only one source: kept, named on the button");
  await p.click("#siteBtn"); await tap('[data-tp="all"]'); await p.reload(); await p.waitForSelector("#feed .item");
  check((await shown()).length === n0, w + "Select all is kept too");
  await ctx.close();
}));
{ // Two devices with one sync code (worker/sync.js on node:sqlite): a tick on one shows on the other, already open.
  const { DatabaseSync } = await import("node:sqlite"), { syncAnswer } = await import("../worker/sync.js");
  const sql = new DatabaseSync(":memory:"), db = {
    all: async (q, ...a) => sql.prepare(q).all(...a),
    batch: async l => l.map(([q, a]) => ({ meta: { changes: Number(sql.prepare(q).run(...a).changes) } })) };
  const device = async width => {
    const ctx = await browser.newContext({ viewport: { width, height: 800 } });
    await ctx.addInitScript(() => Object.assign(localStorage, { tourBanOff: "1", instBanOff: String(Date.now()), lastSeen: String(Date.now()), syncCode: "K7QF-2M9X-PR4T-8HZW" }));
    await ctx.route("https://api.mktflash.in/**", async r => {
      const q = r.request(), u = new URL(q.url()), headers = { "access-control-allow-origin": "*" };
      if (u.pathname === "/") return r.fulfill({ json: { updated: new Date().toISOString(), code: 1, feeds: 5, sections: [], sites: Object.keys(HOSTS), errors: [], v: "a", items }, headers });
      if (u.pathname !== "/sync") return r.fulfill({ status: 503, body: "" });
      const a = await syncAnswer(db, new Request(u, { method: q.method(), body: q.postData() || undefined }), u);
      return r.fulfill({ status: a.status, body: await a.text(), headers });
    });
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push("sync " + e.message));
    await p.goto(url); await p.waitForSelector("#feed .item"); return p;
  };
  await syncAnswer(db, new Request("https://x/sync", { method: "POST", body: JSON.stringify({ k: [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("mktflash-sync:K7QF2M9XPR4T8HZW")))].map(x => x.toString(16).padStart(2, "0")).join(""), create: true, f: {} }) }), new URL("https://x/sync"));
  const pc = await device(1280), phone = await device(360), count = p => p.locator("#feed .item[data-id]").count();
  await pc.waitForTimeout(2500);
  await pc.click("#siteBtn"); await pc.locator('#sitePanel [data-part="NDTV Profit|Life & sport"]').click(); await pc.locator('#sitePanel [data-fold="Livemint"]').click();
  await pc.waitForTimeout(2500);
  await phone.evaluate(() => MKTSync.now()); await phone.waitForTimeout(300); // (live: the room tells it at once)
  check(await count(pc) === MADE.length - 2 && await count(phone) === MADE.length - 2, "synced: switched off on the computer, gone on the open phone page");
  await phone.click("#siteBtn");
  check(await phone.locator('#sitePanel [data-part^="Livemint|"]').count() === 0, "synced: the closed source is closed there too");
  await phone.locator('#sitePanel [data-tp="all"]').click(); await phone.waitForTimeout(1000); await pc.evaluate(() => MKTSync.now()); await pc.waitForTimeout(300);
  check(await count(pc) === MADE.length, "synced: Select all on the phone brings them back on the computer");
  // Categories picks: remembered and synced the same way.
  await pc.click("#topicBtn"); await pc.locator("#topicPanel .tchip").first().click(); const some = await count(pc);
  await pc.waitForTimeout(1000); await phone.evaluate(() => MKTSync.now()); await phone.waitForTimeout(300);
  check(some > 0 && some < MADE.length && await count(phone) === some, "synced: a category picked on the computer shows on the phone");
  await phone.reload(); await phone.waitForSelector("#feed .item"); check(await count(phone) === some, "a picked category is kept after a reload");
  await phone.click("#topicBtn"); await phone.locator('#topicPanel [data-tp="clear"]').click(); await phone.waitForTimeout(1000);
  await pc.evaluate(() => MKTSync.now()); await pc.waitForTimeout(300); check(await count(pc) === MADE.length, "synced: Clear on the phone clears the computer");
}
check(!errors.length, "no page errors " + errors.join(" | "));
await browser.close(); server.close();
console.log(failed ? `${failed} failed` : "All passed"); process.exit(failed ? 1 : 0);
