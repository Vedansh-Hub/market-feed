// My words (owner, 26 Dec): words the reader follows get a mark on the live feed, "Only my words" shows just those, both synced.
//   node --no-warnings test/check-my-words.mjs [folder for screenshots]   (Playwright, local; made-up headlines)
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
const MADE = [
  ["Railways to order 200 new trains", ""],                              // 0 plural
  ["Oil supplies tighten after storm", ""],                              // 1 "PLI" inside another word
  ["Cabinet clears PLI scheme for drones", ""],                          // 2
  ["Port operator raises guidance", "Adani-Ports said volumes rose."],   // 3 only in the summary, with a hyphen
  ["Adani wins power bid", ""],                                          // 4 not the whole phrase
  ["Railway PLI and Adani Ports in one story", ""],                      // 5 three words
  ["Rupee ends flat", "", { l: "notable", w: "x", s: "Exports of ethanol rose 4%. Traders had expected less than that this month.", sv: 3, t: [] }], // 6 only in Highlights
  ["M&M (auto) sales up 5%", ""],                                        // 7 signs in the word
];
const sites = ["CNBC-TV18", "Livemint", "The Hindu", "Business Today"];
const items = MADE.map(([title, summary, ai], i) => ({ id: "x" + i, title, link: "https://www.livemint.com/x" + i, summary, site: sites[i % 4], sources: ["Economy"], published: new Date(Date.now() - (i + 5) * 60e3).toISOString(), seen: null, ...(ai ? { ai } : {}) }));
let failed = 0; const check = (ok, what) => { console.log(`${ok ? "OK  " : "FAIL"} ${what}`); if (!ok) failed++; };
const errors = [], browser = await chromium.launch(), url = `http://localhost:${server.address().port}/`;
const sql = new DatabaseSync(":memory:"), db = {
  all: async (q, ...a) => sql.prepare(q).all(...a),
  batch: async l => l.map(([q, a]) => ({ meta: { changes: Number(sql.prepare(q).run(...a).changes) } })) };
async function device(width, theme, code) {
  const ctx = await browser.newContext({ viewport: { width, height: 800 }, ...(width < 600 ? { isMobile: true, hasTouch: true } : {}) });
  await ctx.addInitScript(([t, c]) => Object.assign(localStorage, { theme: t, tourBanOff: "1", instBanOff: String(Date.now()), lastSeen: String(Date.now()), ...(c ? { syncCode: c } : {}) }), [theme, code]);
  await ctx.route("https://api.mktflash.in/**", async r => {
    const q = r.request(), u = new URL(q.url()), headers = { "access-control-allow-origin": "*" };
    if (u.pathname === "/") return r.fulfill({ json: { updated: new Date().toISOString(), code: 1, feeds: 5, sections: [], sites, errors: [], v: "a", items }, headers });
    if (u.pathname !== "/sync" || !code) return r.fulfill({ status: 503, body: "" });
    const a = await syncAnswer(db, new Request(u, { method: q.method(), body: q.postData() || undefined }), u);
    return r.fulfill({ status: a.status, body: await a.text(), headers });
  });
  const p = await ctx.newPage(); p.on("pageerror", e => errors.push(`${width}: ${e.message}`));
  await p.goto(url); await p.waitForSelector("#feed .item"); return p;
}
const shown = p => p.$$eval("#feed .item[data-id]", l => l.map(x => x.dataset.id).sort().join());
const marks = p => p.$$eval("#feed .item[data-id]", l => Object.fromEntries(l.map(x => [x.dataset.id, [...x.querySelectorAll(".tag.mw")].map(t => t.textContent).join("|")])));
const add = async (p, w) => { await p.fill("#mwAdd", w); await p.press("#mwAdd", "Enter"); };
const only = p => p.locator('#topicPanel [data-mw="only"]');
await Promise.all([[320, "dark"], [360, "light"], [412, "dark"], [768, "light"], [1280, "light"], [1280, "dark"]].map(async ([width, theme]) => {
  const p = await device(width, theme), w = `${width} ${theme}: `, all = await shown(p);
  check(all.split(",").length === MADE.length && await p.locator(".tag.mw").count() === 0, w + "no words: no marks, nothing hidden");
  await p.click("#topicBtn");
  if (shots) await p.screenshot({ path: `${shots}/empty-${width}-${theme}.png` });
  await add(p, "railway"); await add(p, "pli, Adani Ports"); await add(p, "ethanol"); await add(p, "M&M (auto)");
  const m = await marks(p);
  check(m.x0 === "railway" && m.x2 === "pli" && m.x1 === "" && m.x4 === "", w + "whole words and plurals, not inside another word, not half a name");
  check(m.x3 === "Adani Ports" && m.x6 === "ethanol" && m.x7 === "M&M (auto)", w + "found in the summary, in Highlights, and with signs");
  check(m.x5 === "railway|pli|+1", w + "two words at most, then +1");
  await add(p, "RAILWAY"); await add(p, "x"); await p.fill("#mwAdd", "");
  check(await p.locator("#topicPanel .mwchip").count() === 5, w + "no doubles, nothing of one letter");
  await add(p, '<img src=x onerror="window.bad=1">');
  check(await p.locator("#topicPanel .mwchip img").count() === 0 && !await p.evaluate(() => window.bad), w + "code typed as a word stays text");
  if (shots) await p.screenshot({ path: `${shots}/words-${width}-${theme}.png` });
  await p.locator("#topicPanel .mwchip").nth(5).locator("button").click();
  await only(p).click();
  check(await shown(p) === "x0,x2,x3,x5,x6,x7" && /My words/.test(await p.textContent("#topicBtn")), w + "Only my words: just those, named on the button");
  check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("#topicPanel *")].every(e => { const r = e.getBoundingClientRect(); return !r.width || (r.left >= -1 && r.right <= innerWidth + 1); })), w + "nothing runs off the side");
  await p.locator('#topicPanel [data-tp="done"]').click();
  if (shots) await p.screenshot({ path: `${shots}/only-${width}-${theme}.png` });
  await p.reload(); await p.waitForSelector("#feed .item");
  check(await shown(p) === "x0,x2,x3,x5,x6,x7", w + "kept after a reload");
  await p.click("#topicBtn"); await p.locator('#topicPanel [data-tp="clear"]').click();
  check(await shown(p) === all && await p.locator("#topicPanel .mwchip").count() === 5, w + "Clear shows everything again, the words stay");
  await p.fill("#topicFind", "rail"); check(!await p.locator(".mywords").isVisible(), w + "looking for a topic: only topics"); await p.fill("#topicFind", "");
  await only(p).click();
  while (await p.locator("#topicPanel .mwchip").count()) await p.locator("#topicPanel .mwchip button").first().click();
  check(await shown(p) === all && await p.locator(".tag.mw").count() === 0, w + "last word removed: everything back, no marks");
  await p.context().close();
}));
{ // Two devices with one sync code.
  const code = "K7QF-2M9X-PR4T-8HZW", k = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("mktflash-sync:" + code.replace(/-/g, ""))))].map(x => x.toString(16).padStart(2, "0")).join("");
  await syncAnswer(db, new Request("https://x/sync", { method: "POST", body: JSON.stringify({ k, create: true, f: {} }) }), new URL("https://x/sync"));
  const pc = await device(1280, "light", code), phone = await device(360, "light", code);
  await pc.waitForTimeout(2500);
  await pc.click("#topicBtn"); await add(pc, "railway"); await only(pc).click(); await pc.waitForTimeout(1500);
  await phone.evaluate(() => MKTSync.now()); await phone.waitForTimeout(400);
  check(await shown(phone) === "x0,x5" && (await marks(phone)).x0 === "railway", "synced: word and switch reach the open phone page");
  await phone.click("#topicBtn"); await phone.locator("#topicPanel .mwchip button").click(); await phone.waitForTimeout(1500);
  await pc.evaluate(() => MKTSync.now()); await pc.waitForTimeout(400);
  check((await shown(pc)).split(",").length === MADE.length && await pc.locator(".tag.mw").count() === 0, "synced: removed on the phone, gone on the computer");
}
check(!errors.length, "no page errors " + errors.join(" | "));
await browser.close(); server.close();
console.log(failed ? `${failed} failed` : "All passed"); process.exit(failed ? 1 : 0);
