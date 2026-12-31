// Share pictures of publishers' stories (owner, 25 Dec): the author under the publisher's line, "Full story at <publisher>" just
// above the bottom divider and our own line under it (26 Dec), every picture for X inside X's uncut shape (4:5); PIB, RBI, SEBI and our own pages' cards stay as they were. The live feed, Archive, Notebook and
// Insights with made-up answers: what each page really puts on its card.
//   node test/check-share-credit.mjs [folder for pictures]      (Playwright, local; not in CI)
import http from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const out = process.argv[2]; if (out) await mkdir(out, { recursive: true });
let bad = 0; const ok = (c, m) => { console.log((c ? "OK   " : "FAIL ") + m); if (!c) bad++; };
const type = f => f.endsWith(".js") ? "text/javascript" : f.endsWith(".json") ? "application/json" : f.endsWith(".woff2") ? "font/woff2" : f.endsWith(".png") ? "image/png" : f.endsWith(".svg") ? "image/svg+xml" : "text/html";
const srv = http.createServer(async (q, r) => { let f = decodeURIComponent(new URL(q.url, "http://x").pathname).slice(1) || "index.html"; if (!/\.\w+$/.test(f)) f += ".html";
  try { const b = await readFile("docs/" + f); r.writeHead(200, { "Content-Type": type(f) }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(0);
const base = `http://localhost:${srv.address().port}/`;
const at = m => new Date(Date.now() - m * 60e3).toISOString();
const ai = { l: "notable", w: "", t: ["RBI", "NBFC & FINTECH"], s: "Gold prices fell 16.8% between April 1 and December 17. RBI has not agreed to a blanket relaxation.", sv: 3, sk: 1 };
const H = (id, site, title, more) => ({ id, title, link: "https://" + id + ".example/story", summary: "", site, sources: ["Business"], published: at(10), seen: at(9), ...more });
const items = [H("bs", "Business Standard", "RBI sounds out gold loan NBFCs on relief", { ai, au: "Subrata Panda" }), H("pl", "Powerline", "Saudi Energy plans grid investment by 2030", { ai }),
  H("pib", "PIB", "Cabinet approves shipbuilding scheme", { ai }), H("rbi", "RBI", "Reserve Bank announces auction of securities", {}),
  H("many", "Defense News", "Spaceport picks second launch site", { au: "Akash Sriram, Anhata Rooprai and 2 more" })];
const picks = [{ id: "a1", site: "The Core", title: "Exports Have A Long Way To Go", link: "https://core.example/1", published: at(60), pay: "free", score: 7.4, stars: 2, w: "Separates three trade deals by legal stage.", t: "Trade", m: 4, b: ["Shrimp stocks rallied.", "The US deal is at stage one."], au: "Dev Chandrasekhar" },
  { id: "a2", site: "RBI Speeches", title: "Remarks on financial stability", link: "https://rbi.example/2", published: at(90), pay: "free", score: 7, stars: 2, w: "On risk.", t: "Banking", m: 5 }];
const answer = u => { const p = new URL(u).pathname;
  if (p === "/reads") return { day: at(0).slice(0, 10), today: at(0).slice(0, 10), items: picks, days: [[at(0).slice(0, 10), 2, 0]], cut: [6, 7, 8], waiting: 0, sources: 40, feeds: 40, updated: at(1) };
  if (p === "/archive") return { until: at(0), q: "", oldest: at(9999), from: "d1", items, total: items.length, days: [[at(0).slice(0, 10), items.length]], sections: ["Business"], sites: [] };
  if (p === "/") return { updated: at(0), v: "1", code: "1 · x", sections: ["Business"], sites: [...new Set(items.map(i => i.site))], errors: [], items };
  return {}; };
const b = await chromium.launch();
async function open(path, init) {
  const p = await b.newPage({ viewport: { width: 360, height: 800 } }); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await p.addInitScript(() => { window.WebSocket = class { constructor() { setTimeout(() => this.onerror?.({}), 5); } send() {} close() {} addEventListener() {} }; });
  if (init) await p.addInitScript(init, items);
  await p.route(u => !u.href.startsWith(base), r => r.request().url().includes("api.mktflash.in") ? r.fulfill({ json: answer(r.request().url()), headers: { "Access-Control-Allow-Origin": "*" } }) : r.abort());
  await p.goto(base + path); return p;
}
// Every word the picture shows, by tapping the page's own Share button and drawing its card.
async function words(p, sel, name) {
  await p.waitForSelector(sel, { timeout: 15000 });
  const r = await p.evaluate(sel => { let item; const real = MKTShare.open; MKTShare.open = (btn, it) => { item = it; }; document.querySelector(sel).click(); MKTShare.open = real;
    const t = [], f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (s, ...a) { t.push(s); return f.call(this, s, ...a); };
    const c = MKTShare.canvas(item.card()); CanvasRenderingContext2D.prototype.fillText = f; return { t: t.join("").replace(/\s+/g, " "), png: c.toDataURL() }; }, sel);
  if (out) await writeFile(`${out}/${name}.png`, Buffer.from(r.png.split(",")[1], "base64"));
  return r.t;
}
const news = (t, site, au, what) => ok(t.endsWith("Full story at " + site + "Get headlines firstmktflash.in") && !/Worth reading/.test(t) && (au ? t.includes("By " + au) : !/By [A-Z]/.test(t)), `${what}: ${au ? "By " + au : "no author line"}, Full story at ${site}, then our line`);
const same = (t, l, r, what) => ok(t.endsWith(l + r) && !/Full story/.test(t), `${what}: still "${l} · ${r}"`);

const live = await open("");
const L = id => `#feed .item[data-id="${id}"] [data-act="share"]`;
news(await words(live, L("bs"), "live-author"), "Business Standard", "Subrata Panda", "Live feed");
news(await words(live, L("pl"), "live-none"), "Powerline", "", "Live feed, site without a name");
news(await words(live, L("many"), "live-many"), "Defense News", "Akash Sriram, Anhata Rooprai and 2 more", "Live feed, many authors");
same(await words(live, L("pib"), "live-pib"), "Get headlines first", "mktflash.in", "Live feed, PIB");
same(await words(live, L("rbi"), "live-rbi"), "Get headlines first", "mktflash.in", "Live feed, RBI");
await live.click(`#feed .item[data-id="bs"] [data-act="save"]`);
ok(await live.evaluate(() => JSON.parse(localStorage.notebook)[0].au) === "Subrata Panda", "a bookmark keeps the author");
const arch = await open("archive");
news(await words(arch, `[data-share]`, "archive"), "Business Standard", "Subrata Panda", "Archive");
const nb = await open("notebook", items => { localStorage.nbTab = "news"; localStorage.notebook = JSON.stringify([{ ...items[0], tags: ["RBI"], savedAt: new Date().toISOString() }]); });
news(await words(nb, `[data-act="share"]`, "notebook"), "Business Standard", "Subrata Panda", "Notebook");
const nr = await open("notebook#insights", items => { localStorage.nbTab = "insights"; localStorage.notebook = JSON.stringify([{ id: "read:a1", title: "Exports Have A Long Way To Go", link: "https://core.example/1", site: "The Core", published: items[0].published, savedAt: new Date().toISOString(), labels: ["Insights"] }]); });
const keys = p => p.evaluate(() => [...document.querySelectorAll("#shareMenu [data-sh]")].map(b => b.dataset.sh).filter(k => k !== "more").join());
await nr.click(`[data-act="share"]`); ok(await keys(nr) === "copy,wa,x", "Notebook, a saved Insights piece: no Picture buttons"); if (out) await nr.screenshot({ path: `${out}/notebook-insights.png` });
await nb.click(`[data-act="share"]`); ok(await keys(nb) === "pic,piclink,copy,wa,x", "Notebook, a saved headline: keeps them");
const ins = await open("mustread");
news(await words(ins, `[data-share="a1"]`, "insights"), "The Core", "Dev Chandrasekhar", "Insights (owner's X box)");
same(await words(ins, `[data-share="a2"]`, "insights-rbi"), "Worth reading today", "mktflash.in/mustread", "Insights, RBI speech");
// Insights has no Picture buttons (owner, 31 Dec); the rest of the menu stays. Readers' X opens its post box at once, the owner's X card stays.
for (const [w, h, who] of [[320, 640, "reader"], [360, 800, "reader"], [412, 900, "admin"], [1280, 800, "admin"]]) {
  await ins.setViewportSize({ width: w, height: h });
  await ins.evaluate(a => { if (a) localStorage.adminKey = "x"; else localStorage.removeItem("adminKey"); localStorage.chatOk = "1"; window.opened = []; window.open = u => { opened.push(u); }; }, who === "admin");
  await ins.click(`[data-share="a1"]`);
  const m = await ins.evaluate(() => { const e = document.querySelector("#shareMenu"), r = e.getBoundingClientRect(); return { t: e.innerText, k: [...e.querySelectorAll("[data-sh]")].map(b => b.dataset.sh).filter(k => k !== "more").join(), in: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, flow: document.documentElement.scrollWidth <= innerWidth }; });
  ok(m.k === "copy,wa,x,chat" && !/picture/i.test(m.t), `Insights ${w} ${who}: Link, WhatsApp, X, Chat, no picture`); ok(m.in && m.flow, `Insights ${w}: menu inside the screen`);
  if (out) await ins.screenshot({ path: `${out}/insights-${w}.png` });
  await ins.click(`#shareMenu [data-sh="x"]`);
  if (who === "admin") { const x = await ins.evaluate(() => [[...document.querySelectorAll("#shareMenu [data-sh]")].map(b => b.dataset.sh).join(), document.querySelectorAll("#shareMenu .twhead").length]);
    ok(x[0] === "back,xlink" && x[1] === 1, `Insights ${w} admin: X card = Link + the owner's post box`); if (out) await ins.screenshot({ path: `${out}/insights-x-${w}.png` }); await ins.click(`#shareMenu [data-sh="xlink"]`); }
  ok(await ins.evaluate(() => document.querySelector("#shareMenu").hidden && opened.length === 1 && opened[0].startsWith("https://x.com/intent/post?") && opened[0].includes(encodeURIComponent("https://core.example/1"))), `Insights ${w}: X opens its post box with title + link`);
}
await live.click(L("bs")); ok(await live.evaluate(() => [...document.querySelectorAll("#shareMenu [data-sh]")].map(b => b.dataset.sh).join().startsWith("pic,piclink,copy,wa,x")), "Live feed: the menu keeps its pictures"); await live.click(`#shareMenu [data-sh="x"]`);
ok(await live.isVisible(`#shareMenu [data-sh="xpic"]`), "Live feed: X still offers the picture");
const own = await ins.evaluate(() => { const t = [], f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (s, ...a) { t.push(s); return f.call(this, s, ...a); }; MKTShare.canvas(MKTShare.briefSpec({ day: "2026-12-24", n: 3, b: ["Ships: a scheme."] })); CanvasRenderingContext2D.prototype.fillText = f; return t.join(""); });
same(own, "Daily PIB brief", "mktflash.in/pib", "PIB's daily brief");
// X shows a picture whole only down to 4:5: short, usual and very long cards, with the longest label and publisher.
const xs = await ins.evaluate(() => { const say = n => "Lenders have been informally urged to allow more time before auctions of pledged gold. ".repeat(n), r = [];
  const add = (what, spec) => { const i = MKTShare.canvas(spec, true); r.push([what, i.width, i.height]); };
  for (const n of [0, 1, 3, 6, 9, 14, 20]) add(`headline, ${n} sentences`, MKTShare.headlineSpec({ title: "RBI sounds out gold loan NBFCs on regulatory relief amid price correction", site: "Interesting Engineering", au: "Akash Sriram, Anhata Rooprai and 2 more", when: "25 Dec, 6:55 PM", level: "hot", tags: ["RBI", "NBFC & FINTECH", "COMMODITY - GOLD"], ai: say(n) }));
  for (const n of [1, 2, 3, 4]) add(`Insights, 5 points of ${n} sentences`, { name: "x", bg: "#fdfaf5", ...MKTShare.storyFoot("Interesting Engineering"), label: { t: "INSIGHT ★★★", c: "#8a5a1c" }, blocks: [{ k: "meta", t: "THE CORE · TRADE" }, { k: "by", t: "Dev Chandrasekhar" }, { k: "title", t: "Government claims India's trade deals are a win", serif: true }, { k: "text", t: say(2), serif: true, s: 15, lh: 24 }, { k: "bullets", items: Array(5).fill(say(n)) }] });
  return r; });
for (const [what, w, h] of xs) ok(h <= w * 1.25 + 1, `X: ${what}: ${w} x ${h} (${(h / w).toFixed(3)}, limit 1.25)`);
for (const [k, p] of Object.entries({ live, arch, nb, nr, ins })) ok(!p.errs.length, `${k}: no script errors ${p.errs.join(" | ")}`);
await b.close(); srv.close();
console.log(bad ? `\n${bad} FAILED` : "\nAll share-credit checks passed"); process.exit(bad ? 1 : 0);
