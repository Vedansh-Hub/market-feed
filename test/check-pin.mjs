// The pin (owner, 2 Jan): the live feed opens on the pinned headline until it's unpinned, synced between devices.
//   node --no-warnings test/check-pin.mjs [folder for screenshots]   (Playwright, local; made-up headlines)
import { createRequire } from "module";
import fs from "fs";
import path from "path";
import http from "http";
import { DatabaseSync } from "node:sqlite";
import { syncAnswer } from "../worker/sync.js";
const { chromium } = createRequire(import.meta.url)("playwright");
const docs = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../docs"), shots = process.argv[2];
const types = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".woff2": "font/woff2", ".png": "image/png", ".svg": "image/svg+xml" };
const server = http.createServer((q, r) => {
  let u = decodeURIComponent(q.url.split("?")[0]); if (u === "/") u = "/index.html";
  const f = path.join(docs, u);
  if (u === "/sw.js" || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": types[path.extname(f)] || "text/plain" }); r.end(fs.readFileSync(f));
}).listen(0);
const W = "Cement Solar Sugar Textile Paper Steel Copper Tea Dairy Port".split(" "), now = Date.now();
const mk = (id, t, k) => ({ id, title: `${W[k % 10]}${k} maker number ${k} sees orders${k * 3} rising and plans unit${k * 7} by year${k * 5}`, link: "https://www.livemint.com/" + id, summary: k % 3 ? "A line about the order book and the new unit." : "",
  site: ["CNBC-TV18", "Livemint", "The Hindu"][k % 3], sources: ["Markets"], published: new Date(t).toISOString(), seen: new Date(t + 2e3).toISOString(), ai: { l: k % 9 === 4 ? "notable" : "normal", w: "", t: k % 2 ? ["CEMENT"] : [] } });
const BASE = Array.from({ length: 320 }, (_, k) => mk("s" + k, now - (k + 5) * 240e3, k)); // 21 hours
let failed = 0; const check = (ok, what) => { console.log(`${ok ? "OK  " : "FAIL"} ${what}`); if (!ok) failed++; };
const errors = [], browser = await chromium.launch(), url = `http://localhost:${server.address().port}/`;
const sql = new DatabaseSync(":memory:"), db = { all: async (q, ...a) => sql.prepare(q).all(...a), batch: async l => l.map(([q, a]) => ({ meta: { changes: Number(sql.prepare(q).run(...a).changes) } })) };
async function device(width, { theme = "light", code, feed = { items: BASE }, more = {} } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 800 }, ...(width < 600 ? { isMobile: true, hasTouch: true } : {}) });
  await ctx.addInitScript(([o, c]) => { if (!localStorage.ready) Object.assign(localStorage, { ready: "1", ...o, ...(c ? { syncCode: c } : {}) }); // the clock and "hidden" can be moved by the test
    const real = Date.now.bind(Date); window.ahead = 0; Date.now = () => real() + window.ahead;
    window.hid = false; Object.defineProperty(document, "hidden", { get: () => window.hid }); },
    [{ theme, tourBanOff: "1", instBanOff: String(now + 864e5), lastSeen: String(now), ...more }, code]);
  await ctx.route("https://api.mktflash.in/**", async r => {
    const q = r.request(), u = new URL(q.url()), headers = { "access-control-allow-origin": "*" };
    if (u.pathname === "/") return r.fulfill({ json: { updated: new Date().toISOString(), code: 1, feeds: 5, sections: [], sites: [], errors: [], v: "v" + feed.items.length + feed.items[0].id, items: feed.items }, headers });
    if (u.pathname !== "/sync" || !code) return r.fulfill({ status: 503, body: "" });
    const a = await syncAnswer(db, new Request(u, { method: q.method(), body: q.postData() || undefined }), u);
    return r.fulfill({ status: a.status, body: await a.text(), headers });
  });
  const p = await ctx.newPage(); p.on("pageerror", e => errors.push(`${width}: ${e.message}`));
  await open(p); return p;
}
// A fresh opening, not "back from another page of the site" (that one keeps your spot: the returnCopy is dropped here).
async function open(p, q = "", left) { await p.goto(url + "404"); await p.evaluate(t => { sessionStorage.clear(); if (t) localStorage.setItem("lastSeen", String(t)); }, left); await p.goto(url + q); await p.waitForSelector("#feed .item"); await p.waitForTimeout(1900); } // the last landing: after the sync question
const at = (p, id) => p.evaluate(id => { const e = [...document.querySelectorAll("#feed .item")].find(x => x.dataset.id === id), r = e?.getBoundingClientRect(), day = document.querySelector("#feed .day").offsetHeight;
  return { y: scrollY, top: r ? Math.round(r.top) : null, line: Math.round(document.querySelector(".top").getBoundingClientRect().bottom + day), h: innerHeight, pinned: [...document.querySelectorAll("#feed .pinned")].map(x => x.dataset.id).join(),
    bar: document.querySelector("#pinBar").hidden ? "" : document.querySelector("#pinBar").innerText.replace(/\s+/g, " ").trim(), wide: document.documentElement.scrollWidth > innerWidth }; }, id);
const landed = a => a.top >= a.line - 1 && a.top < a.h * .5;
const row = (p, id) => p.locator(`#feed .item[data-id="${id}"]`);
const toRow = async (p, id, n) => { await p.evaluate(() => dispatchEvent(new Event("beforeprint"))); await row(p, id).evaluate(e => scrollBy(0, e.getBoundingClientRect().top - 380)); await p.waitForTimeout(200); };

await Promise.all([[320, "dark"], [360, "light"], [412, "dark"], [768, "light"], [1280, "light"], [1280, "dark"]].map(async ([width, theme]) => {
  const w = `${width} ${theme}: `, feed = { items: BASE }, p = await device(width, { theme, feed });
  // No row gets taller because of the pin, in any of the four steps of the Aa menu.
  const taller = await p.evaluate(() => { const bad = [], css = document.head.appendChild(document.createElement("style")), was = document.documentElement.dataset.view;
    for (const v of ["compact", "short", "key", "headlines"]) { document.documentElement.dataset.view = v; const h = () => [...document.querySelectorAll("#feed .item")].slice(0, 30).map(e => e.offsetHeight);
      css.textContent = ".pinb{display:none!important}"; const a = h(); css.textContent = ""; const b = h(), d = Math.max(...b.map((x, i) => x - a[i])); if (d > 0) bad.push(v + " +" + d); }
    css.remove(); document.documentElement.dataset.view = was; return bad.join(", "); });
  check(!taller, w + "no row is taller with a pin" + (taller && `: ${taller}`));
  // Computers: the pin stands in the middle under the time (owner, 2 Jan).
  const off = await p.evaluate(() => { if (innerWidth <= 720) return 0; const mid = (e) => { const r = e.getBoundingClientRect(); return r.left + r.width / 2; };
    return Math.max(...["Inter", "monospace", "Arial"].map((f) => { const t = document.querySelector("#feed .item time"); t.style.fontFamily = f;
      const d = Math.abs(mid(t.querySelector(".clk")) - mid(t.querySelector(".pinb"))); t.style.fontFamily = ""; return d; })); });
  check(off < 1, w + "the pin is centred under the time" + (off < 1 ? "" : `: ${off} px off`));
  let a = await at(p, "s0"); check(a.y === 0 && !a.bar, w + "no pin: opens at the top, no bar");
  await toRow(p, "s70"); const b0 = await at(p, "s70");
  await row(p, "s70").locator(".pinb").click(); await p.waitForTimeout(250);
  a = await at(p, "s70"); check(a.pinned === "s70" && Math.abs(a.top - b0.top) <= 2, w + `pinned, the headline doesn't move (${b0.top} → ${a.top})`);
  check(/^70 above your pin ↑ Latest Unpin$/.test(a.bar) && !a.wide, w + `the bar: "${a.bar}"`);
  if (shots) await p.screenshot({ path: `${shots}/pinned-${width}-${theme}.png` });
  feed.items = [...Array.from({ length: 12 }, (_, k) => mk("n" + k, Date.now() - k * 1000 - 4000, 900 + k)), ...BASE];
  await open(p, "", Date.now() - 12e4); a = await at(p, "s70"); check(landed(a) && /^82 above/.test(a.bar), w + `opened again with 12 new ones: on the pin (${a.top} px, "${a.bar}")`);
  // The blue tab says what you missed (owner, 2 Jan), fits with its widest text, and the pinned headline isn't under it.
  const tab = () => p.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(), m = r("#more"), pin = r("#feed .pinned h3"); return { gap: Math.round(m.top - r("#feed .day").bottom), day: r("#feed .day").top, top: r(".top").bottom, t: document.querySelector("#more").hidden ? "" : document.querySelector("#more .go").textContent, l: m.left, r: innerWidth - m.right, clear: pin.top >= m.bottom - 2, cut: [...document.querySelectorAll("#more .go")].some(b => b.scrollWidth > b.clientWidth + 1) }; });
  await p.waitForSelector("#more:not([hidden])", { timeout: 8000 }).catch(() => {});
  let b = await tab(); check(b.t === "12 new headlines" && b.clear && b.gap === 0, w + `the blue tab says what you missed (${JSON.stringify(b)})`);
  if (shots) await p.screenshot({ path: `${shots}/opened-${width}-${theme}.png` });
  await p.evaluate(() => { const g = document.querySelector("#more .go"); g.dataset.was = g.innerHTML; g.querySelector("span").textContent = "288+ new headlines"; g.insertAdjacentHTML("beforeend", '<span class="imp">24<i> important</i></span>'); });
  b = await tab(); check(b.l >= 4 && b.r >= 4 && !b.cut, w + `its widest text fits (${JSON.stringify(b)})`);
  if (shots) await p.screenshot({ path: `${shots}/wide-${width}-${theme}.png` });
  await p.evaluate(() => { const g = document.querySelector("#more .go"); g.innerHTML = g.dataset.was; });
  await p.click('[data-pin="top"]'); await p.waitForFunction(() => scrollY < 2); await p.waitForTimeout(200);
  a = await at(p, "s70"); check(/maker number 70 .*↓ My pin Unpin$/.test(a.bar) && !a.wide, w + `at the top the bar says where the pin is: "${a.bar}"`);
  if (shots) await p.screenshot({ path: `${shots}/top-${width}-${theme}.png` });
  check(await p.evaluate(() => { const r = [...document.querySelectorAll("#pinBar button")].map(b => b.getBoundingClientRect()); return r.every(x => x.right <= innerWidth && x.height >= 34) && r[0].right <= r[1].left + 1; }), w + "both buttons fit");
  await p.click('[data-pin="go"]'); await p.waitForTimeout(250); a = await at(p, "s70"); check(landed(a), w + `My pin: back on it (${a.top} px)`);
  // Filters and search
  await p.evaluate(() => { scrollTo(0, 0); document.querySelector('#imp [data-lv="1"]').click(); }); await p.waitForTimeout(250);
  check(await row(p, "s70").count() === 1 && await row(p, "s71").count() === 0, w + "Notable only: the pinned plain one still shows");
  await p.evaluate(() => document.querySelector('#imp [data-lv="0"]').click());
  await p.evaluate(() => { document.querySelector("#searchBtn").click(); const q = document.querySelector("#q"); q.value = "number 33"; q.dispatchEvent(new Event("input", { bubbles: true })); }); await p.waitForTimeout(500);
  check(await row(p, "s70").count() === 0 && await row(p, "s33").count() === 1, w + "a search shows only what it finds");
  await p.click('[data-pin="go"]'); await p.waitForTimeout(300); a = await at(p, "s70"); check(landed(a) && await p.inputValue("#q") === "", w + "My pin during a search: the search closes, on the pin");
  // Another one: the pin moves
  await row(p, "s72").locator(".pinb").click(); await p.waitForTimeout(200); check((await at(p, "s72")).pinned === "s72", w + "another headline pinned: the pin moves");
  // The feed no longer brings it
  feed.items = feed.items.filter(x => x.id !== "s72"); await open(p); a = await at(p, "s72"); check(landed(a), w + "the feed dropped it: still there, opened on it");
  // Away 5 minutes: the spot you were at. Away 40 minutes: the pin.
  const away = min => p.evaluate(async m => { hid = true; document.dispatchEvent(new Event("visibilitychange")); ahead += m * 6e4; hid = false; document.dispatchEvent(new Event("visibilitychange")); await new Promise(r => setTimeout(r, 2000)); }, min);
  await p.mouse.wheel(0, 0).catch(() => {}); await p.evaluate(() => { dispatchEvent(new Event("touchstart")); scrollTo(0, 1500); }); await p.waitForTimeout(200);
  const spot = await p.evaluate(() => scrollY); await away(5); a = await at(p, "s72"); check(!landed(a), w + `back after 5 minutes: where you were (${spot} → ${a.y})`);
  await away(40); a = await at(p, "s72"); check(landed(a), w + "back after 40 minutes: on the pin");
  // Unpin
  const u0 = await at(p, "s72"); await p.click('[data-pin="off"]'); await p.waitForTimeout(250); a = await at(p, "s72");
  check(!a.pinned && !a.bar && Math.abs(a.top - u0.top) <= 2, w + `Unpin: no bar, the page doesn't move (${u0.top} → ${a.top})`);
  await open(p); a = await at(p, "s0"); check(a.y === 0 && !a.bar, w + "after Unpin: opens at the top again");
}));
{ // A 10-day-old pin: still there, and the day list and the Archive link aren't led astray by it
  const old = mk("old", now - 10 * 864e5, 5), p = await device(360, { more: { feedPin: JSON.stringify(old) } });
  let a = await at(p, "old"); check(landed(a), `a pin from 10 days ago: opened on it (${a.top} px)`);
  await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(200); await p.locator("#feed .dchip").first().click();
  check(await p.locator("#dayMenu [data-goday]").count() <= 4, "…its day isn't in the list of days"); 
  for (const bad of ["{", "5", '{"id":"x"}', "null"]) { await p.evaluate(b => localStorage.setItem("feedPin", b), bad); await open(p); a = await at(p, "s0"); check(a.y === 0 && !a.bar, `broken saved pin (${bad}): as if there were none`); }
  // A tapped notification wins over the pin; code hidden in a synced pin stays text
  await p.evaluate(o => localStorage.setItem("feedPin", JSON.stringify(o)), { ...old, title: '<img src=x onerror="window.bad=1">', link: "javascript:window.bad=1" });
  await open(p, "?h=s40"); await p.waitForTimeout(900); a = await at(p, "s40"); check(a.top > 0 && a.top < a.h, "a tapped notification opens its own headline");
  check(!await p.evaluate(() => window.bad) && await p.locator("#pinBar img, #feed .pinned img").count() === 0, "code in a saved pin never runs");
}
{ // Two devices with one sync code
  const code = "K7QF-2M9X-PR4T-8HZW", key = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("mktflash-sync:" + code.replace(/-/g, ""))))].map(x => x.toString(16).padStart(2, "0")).join("");
  await syncAnswer(db, new Request("https://x/sync", { method: "POST", body: JSON.stringify({ k: key, d: "t", since: 0, f: {}, create: true }) }), new URL("https://x/sync"));
  const phone = await device(360, { code }), pc = await device(1280, { code });
  await toRow(phone, "s90"); await row(phone, "s90").locator(".pinb").click(); await phone.waitForTimeout(3500);
  await open(pc); await pc.waitForTimeout(1500); let a = await at(pc, "s90"); check(a.pinned === "s90" && landed(a), `pinned on the phone: the computer opens on it (${a.top} px)`);
  await pc.click('[data-pin="off"]'); await pc.waitForTimeout(3500);
  await open(phone); await phone.waitForTimeout(1500); a = await at(phone, "s90"); check(!a.pinned && !a.bar, "unpinned on the computer: gone on the phone too");
}
check(!errors.length, "no script errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
await browser.close(); server.close();
console.log(failed ? `\n${failed} FAILED` : "\nAll good"); process.exit(failed ? 1 : 0);
