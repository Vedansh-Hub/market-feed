// Playwright, local (not in CI): Radar's Company tab = waves. Made-up matches; checks that no card covers another, every day can be reached,
// filters / Correct / Wrong / undo work, nothing runs off the side, on computers and phones, light and dark.
// node test/check-radar-waves.mjs [folder for pictures]
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright"), out = process.argv[2], root = new URL("../docs/", import.meta.url);
let bad = 0; const ok = (c, t) => { if (!c) { bad++; console.log("FAIL " + t); } };

const names = ["Amber Cinemas", "Birch Networks", "Cedar Insulators & Industries", "Dune Ice Cream", "Elm Transformers", "Fern Logistics", "Grove Minerals"], CH = ["demand", "costs", "supply", "rules", "loans", "competition"];
const H = ["Power grid operator awards ₹31,427 crore of transmission lines to nine bidders in the western region", "Copper prices edge up 1%", "Budget 2027: what cloud and data centre companies want from the Finance Minister", "Rival opens two new sites in Kerala and says more are on the way next year"];
const W = ["Copper is used in the conductors.", "A line this size needs many new substations, and every power transformer in them needs the parts that the company makes in its two plants near Vadodara.", "Its main customers buy from this budget."];
const cos = names.map((name, i) => ({ cid: i + 1, lid: "INE00" + i, name, place: "Ahmedabad", checked: "2026-12-23T06:00:00Z", about: name + " makes things. ".repeat(30), moves: [{ t: "Grid spending", c: "demand", w: "More lines need more parts." }], sig: [] }));
const events = []; let id = 0;
const add = (cid, hoursAgo, o = {}) => { const n = ++id, t = new Date(Date.now() - hoursAgo * 36e5).toISOString(), k = (o.src || "h") + ":" + n;
  const s = [{ k, src: o.src || "h", t: o.t || t, title: H[n % 4], site: o.site ?? "Business Standard", link: "https://example.com/" + n, ...(o.base ? { base: 1 } : {}) }];
  if (o.more) for (let i = 1; i <= o.more; i++) s.push({ k: k + "x" + i, src: "h", t: new Date(Date.now() - (hoursAgo + i) * 36e5).toISOString(), title: H[(n + i) % 4], site: "Livemint", link: "https://example.com/m" + i });
  events.push({ id: n, title: s[0].title, t: s[0].t, s, m: [{ k, cid, w: W[n % 3], a: o.a ? 1 : 0, c: o.a ? "self" : CH[n % 6], p: o.p ? 1 : 0, r: o.a ? 0 : 1 }] }); };
for (let i = 0; i < 15; i++) add(5, i * 0.7, { a: i === 3, more: i === 4 ? 3 : 0 });
for (let i = 0; i < 20; i++) add(5, 24 + i * 7, { a: i % 7 === 0 });
for (let i = 0; i < 5; i++) add(5, 0, { src: "policy", t: "2026-12-05T00:00:00.000Z", site: "", base: 1 });
add(5, 26, { src: "policy", site: "" }); add(5, 24 * 60, { src: "policy", site: "" }); // changed yesterday; changed two months ago = in the last wave
add(5, 60, { src: "signals", site: "MoSPI" }); add(5, 3, { p: 1 }); add(3, 30); add(1, 1, { a: true }); add(1, 50); add(4, 2);
events.sort((a, b) => a.t < b.t ? 1 : -1);
const feed = { cos, events, money: { today: 1.2, month: 20, limit: 5, tokensToday: 1e6, tokensMonth: 2e7, open: 0, openUsd: 0, capped: false }, readToday: 900, waiting: 4, asking: 0, readAt: new Date().toISOString(), error: "", learn: { from: "2026-12-28", guide: null, yes: 3, no: 1 } };

const srv = createServer(async (q, r) => { const p = q.url.split("?")[0].slice(1); try { const f = await readFile(new URL(/\./.test(p) ? p : p + ".html", root)); r.writeHead(200, { "content-type": { html: "text/html", js: "text/javascript", svg: "image/svg+xml", json: "application/json", woff2: "font/woff2", png: "image/png" }[(/\.(\w+)$/.exec(p) || [, "html"])[1]] || "text/plain" }); r.end(f); } catch { r.writeHead(404); r.end(); } }).listen(0);
await new Promise(r => srv.on("listening", r)); const URL0 = `http://localhost:${srv.address().port}/radar`;
const b = await chromium.launch();
await Promise.all([[1280, 900, "light"], [900, 800, "dark"], [1920, 1000, "light"], [412, 900, "light"], [360, 740, "dark"]].map(async ([w, h, theme]) => {
  const tag = `${w} ${theme}: `, marks = [], c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 500, serviceWorkers: "block" }), p = await c.newPage();
  p.on("pageerror", e => ok(0, tag + e.message));
  await c.route("https://api.mktflash.in/**", q => { const u = q.request().url(); if (/radar\/mark/.test(u)) marks.push(q.request().postDataJSON()); return q.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, contentType: "application/json", body: JSON.stringify(/radar\/feed/.test(u) ? feed : { ok: true }) }); });
  await c.addInitScript(t => { localStorage.setItem("adminKey", "x"); localStorage.setItem("theme:radar", t); sessionStorage.setItem("radarView", "company"); localStorage.setItem("chatPane", "0"); }, theme);
  await p.goto(URL0); await p.waitForSelector(".wv .wc"); await p.waitForTimeout(500);
  const ph = w < 821, pic = async n => { if (out) await p.screenshot({ path: `${out}/${w}-${n}.png` }); };
  const sound = async t => { const r = await p.evaluate(() => { const B = [...document.querySelectorAll(".wv .wc,.wv .wd,.wv .hub")].map(e => [e.className, e.getBoundingClientRect()]), hit = [];
      for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) { const [a, x] = B[i], [d, y] = B[j]; if (x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1) hit.push(a + "/" + d); }
      return { hit, over: document.documentElement.scrollWidth - innerWidth, n: B.length }; }); ok(!r.hit.length, tag + t + " covers: " + r.hit.slice(0, 3)); ok(r.over <= 0, tag + t + " runs off the side by " + r.over); return r.n; };
  await sound("start"); ok(await p.textContent(".cn") === "Elm Transformers", tag + "opens on the company with the most news");
  await pic("top"); await p.locator(".dts").evaluate(e => scrollTo(0, e.getBoundingClientRect().top + scrollY - 70)); await p.waitForTimeout(200); await pic("board");
  // every day can be reached and is then the marked one
  const days = await p.$$eval("#days button", l => l.map(x => x.dataset.id)); ok(days.length >= 6 && days.at(-1) === "policy", tag + "days " + days);
  for (const d of days) { await p.click(`#days [data-id="${d}"]`); await p.waitForTimeout(1000); await p.evaluate(() => dispatchEvent(new Event("scroll")));
    const r = await p.evaluate(d => { const i = [...document.querySelectorAll("#days button")].findIndex(x => x.dataset.id === d), e = document.querySelector(`.wd[data-w="${i}"]`).getBoundingClientRect(); return { on: document.querySelector("#days [aria-pressed=true]").dataset.id, x: e.left, y: e.top, h: innerHeight, w: innerWidth }; }, d);
    ok(r.on === d, `${tag}day ${d} marked, not ${r.on}`); ok(r.x > -20 && r.x < r.w && (!ph || r.y > 0 && r.y < r.h), `${tag}day ${d} in sight`); }
  await pic("last");
  if (!ph) { await p.click(`#days [data-id="${days[0]}"]`); await p.waitForTimeout(950); const box = await p.locator("#pan").boundingBox(); await p.mouse.move(box.x + 700, box.y + 12); await p.mouse.down(); await p.mouse.move(box.x + 200, box.y + 12, { steps: 5 }); await p.mouse.up(); ok(await p.$eval("#pan", e => e.scrollLeft) > 400, tag + "drag"); }
  // Correct, Wrong with a reason box (the card grows), a quiet reload keeps the place
  const was = ph ? 0 : await p.$eval("#pan", e => e.scrollLeft), one = p.locator(".wc .mt").nth(4); await one.locator('[data-v="1"]').click(); await sound("reason box"); ok(marks.at(-1)?.v === 1, tag + "Correct sent");
  if (!ph) ok(Math.abs(await p.$eval("#pan", e => e.scrollLeft) - was) < 300, tag + "place kept after Correct"); await pic("why");
  await one.locator('[data-v="0"]').click(); ok(marks.at(-1)?.v === 0, tag + "Wrong sent"); await p.locator('[data-a="undo"]').click(); ok(marks.at(-1)?.v === null, tag + "Undo sent");
  await p.locator('.wc [data-a="ev"]').first().click(); await sound("several stories open");
  const n0 = await p.locator(".wc .mt").count(); await p.locator('.wc [data-a="all"]').first().click(); ok(await p.locator(".wc .mt").count() > n0, tag + "Show more"); await sound("all shown");
  await p.click('#chips [data-id="policy"]'); await sound("Policy only"); ok(await p.$$eval("#days button", l => l.map(x => x.querySelectorAll("i").length).join()) === "1,6", tag + "Policy filter: yesterday's change on its day, the rest in the last wave"); await p.click('#chips [data-id="reads"]'); ok(await p.locator(".wno").isVisible(), tag + "empty filter says so"); await sound("empty"); await pic("empty"); await p.click('#chips [data-id="all"]');
  await p.click('#eff [data-id="costs"]'); await sound("Costs only"); await pic("costs"); ok(await p.$$eval(".wc .ch", l => l.length > 0 && l.every(x => /Costs|About it/.test(x.textContent))), tag + "Costs filter"); await p.click('#eff [data-id="all"]');
  await p.click('[data-a="sort"][data-v="busy"]'); { const r = await p.$$eval("#cos button", l => l.map(x => +(x.querySelector("i")?.textContent || 0))); ok(r[0] > 0 && r.every((x, i) => !i || r[i - 1] >= x), tag + "busiest first: " + r); } await sound("busiest first"); await pic("busy"); await p.click('[data-a="sort"][data-v=""]');
  for (let i = 1; i <= names.length; i++) { await p.click(`#cos [data-id="${i}"]`); ok(await p.textContent(".cn") === names[i - 1], tag + "company " + i); await sound(names[i - 1]); if (i === 1) { await p.waitForTimeout(300); await pic("few"); } }
  await p.click(".abt summary"); ok(await p.locator(".abt .mv").isVisible(), tag + "About opens"); await sound("about"); await p.click('#cos [data-id="3"]'); ok(await p.locator(".abt .mv").isVisible(), tag + "About stays open"); await pic("about");
  for (const v of ["live", "watch", "company"]) { await p.click(`#views [data-id="${v}"]`); ok((await p.$eval("#view", e => e.textContent.length)) > 200, tag + v); }
  await c.close();
}));
await b.close(); srv.close(); console.log(bad ? bad + " problems" : "Radar waves OK"); process.exit(bad ? 1 : 0);
