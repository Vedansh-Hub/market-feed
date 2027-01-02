// Reading "How MKT Flash works" (it stands below the feed): scrolling up and down in it, and whatever happens to the
// headlines above meanwhile, never takes you out of it (owner, 2 Jan: "suddenly I am taken to headlines somewhere").
//   node test/check-guide-stay.mjs   (Playwright, local; made-up headlines)
import { createRequire } from "module";
import fs from "fs"; import path from "path"; import http from "http";
const { chromium } = createRequire(import.meta.url)("playwright");
const docs = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../docs");
const types = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".woff2": "font/woff2", ".png": "image/png" };
const server = http.createServer((q, r) => {
  let u = decodeURIComponent(q.url.split("?")[0]); if (u === "/") u = "/index.html";
  const f = path.join(docs, u);
  if (u === "/sw.js" || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": types[path.extname(f)] || "text/plain" }); r.end(fs.readFileSync(f));
}).listen(0);
const now = Date.now(), W = "Cement Solar Sugar Textile Paper Steel Copper Tea Dairy Port".split(" ");
const mk = (k, t, ai = {}) => ({ id: "s" + k, title: `${W[k % 10]}${k} maker number ${k} sees orders${k * 3} rising and plans unit${k * 7} by year${k * 5}`, link: "https://www.livemint.com/s" + k, summary: "",
  site: ["CNBC-TV18", "Livemint", "The Hindu"][k % 3], sources: ["Markets"], published: new Date(t).toISOString(), seen: new Date(t + 2e3).toISOString(), ai: { l: "normal", w: "", t: [], ...ai } });
let failed = 0; const check = (ok, what) => { console.log(`${ok ? "OK  " : "FAIL"} ${what}`); if (!ok) failed++; };
const browser = await chromium.launch(), errors = [];
// anchor = the browser itself holds the place when something above changes (Chrome); Safari doesn't.
await Promise.all([[360, true], [360, false], [1280, true], [1280, false]].flatMap(([w, a]) => [[w, a, false], [w, a, true]]).map(async ([width, anchor, pinned]) => {
  const items = Array.from({ length: 320 }, (_, k) => mk(k, now - (k + 5) * 240e3)), at = `${width}${anchor ? "" : ", like Safari"}${pinned ? ", with a pin" : ""}: `;
  const ctx = await browser.newContext({ viewport: { width, height: 800 } });
  await ctx.addInitScript(o => Object.assign(localStorage, o), { tourBanOff: "1", instBanOff: String(now + 864e5), lastSeen: String(now), ...(pinned ? { feedPin: JSON.stringify(items[30]) } : {}) });
  let rev = 0;
  await ctx.route("https://api.mktflash.in/**", r => new URL(r.request().url()).pathname === "/"
    ? r.fulfill({ json: { updated: new Date().toISOString(), code: 1, feeds: 5, sections: [], sites: [], errors: [], v: "v" + rev, items }, headers: { "access-control-allow-origin": "*" } }) : r.fulfill({ status: 503, body: "" }));
  const p = await ctx.newPage(); p.on("pageerror", e => errors.push(at + e.message));
  await p.goto(`http://localhost:${server.address().port}/`); await p.waitForSelector("#feed .item"); await p.waitForTimeout(1500);
  if (!anchor) await p.addStyleTag({ content: "*{overflow-anchor:none!important}" });
  const top = () => p.evaluate(() => Math.round(document.querySelector("#guide").getBoundingClientRect().top));
  const wheel = async y => { for (let i = 0; i < 10; i++) { await p.mouse.wheel(0, y / 10); await p.waitForTimeout(25); } await p.waitForTimeout(150); }; // in small steps, like a real one
  await p.mouse.move(width / 2, 500); await p.click("#guideBtn"); await p.waitForTimeout(300); await p.mouse.move(width / 2, 500);
  const t0 = await top(); let sum = 0, off = 0;
  for (const y of [500, -300, -350, 400, -500, 200, 500, -300, 500]) { await wheel(y); sum += y; off = Math.max(off, Math.abs(await top() - (t0 - sum))); }
  check(off <= 2, at + `up and down in the guide: it only moves as far as you scroll (${off} px off)`);
  await p.waitForTimeout(1200); const t1 = await top();
  // Meanwhile: new headlines, and older ones above get their Highlights (taller rows).
  for (const k of [3, 8, 14, 20]) items[k] = { ...items[k], ai: { l: "major", w: "", t: ["CEMENT"], sv: 3, s: "The company won a large order and will build a new unit. ".repeat(6) } };
  items.unshift(...Array.from({ length: 6 }, (_, k) => mk(900 + k, Date.now() - k * 1000 - 2000))); rev++;
  await p.waitForFunction(() => document.querySelector('#feed .item.hot'), null, { timeout: 25000 }).catch(() => check(false, at + "the news came in"));
  await p.waitForTimeout(600); const t2 = await top();
  check(Math.abs(t2 - t1) <= 2, at + `news coming in and rows above growing: the guide stays (${t1} → ${t2})`);
  // Back up in the headlines the feed goes on as usual.
  const n = () => p.locator("#feed .item").count(), n0 = await n();
  for (let i = 0; i < 4; i++) await wheel(-700);
  await wheel(700); await p.waitForTimeout(300); check(await n() > n0, at + `back in the headlines: more of them are drawn again (${n0} → ${await n()})`);
  await ctx.close();
}));
check(!errors.length, "no errors " + errors.join(" | "));
await browser.close(); server.close();
console.log(failed ? `${failed} FAILED` : "All good"); process.exit(failed ? 1 : 0);
