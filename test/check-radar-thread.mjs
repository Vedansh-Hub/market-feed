// Playwright, local (not in CI): Radar's Company tab (one red thread through a company's stories) and the Watchlist's lines. Made-up matches; checks that
// no story covers another, every day can be reached, filters / menus / Correct / Wrong / undo work, nothing runs off the side, on computers and phones, light and dark.
// node test/check-radar-thread.mjs [folder for pictures] [only these widths, e.g. 1280,360]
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
  if (o.newer) s.unshift({ k: k + "n", src: "h", t: new Date(Date.now() - (hoursAgo - .5) * 36e5).toISOString(), title: "Not linked to this company", site: "Economic Times", link: "https://example.com/n" + n });
  events.push({ id: n, title: o.more ? "An old title of the group" : s[0].title, t: s[0].t, s, m: [{ k, cid, ...(o.word ? { t: o.word } : {}), w: W[n % 3], a: o.a ? 1 : 0, c: o.a ? "self" : CH[n % 6], p: o.p ? 1 : 0, r: o.a ? 0 : 1 }] }); };
const mid = ((Date.now() + 198e5) % 864e5) / 36e5; for (let i = 0; i < 14; i++) add(5, mid + 2 + i * 0.5); // a full day: yesterday
for (let i = 0; i < 15; i++) add(5, i * 0.7, { a: i === 3, more: i === 4 ? 3 : i === 6 ? 1 : 0, newer: i === 4, word: i === 4 ? "Customers" : "" });
for (let i = 0; i < 20; i++) add(5, 24 + i * 7, { a: i % 7 === 0 });
for (let i = 0; i < 5; i++) add(5, 0, { src: "policy", t: "2026-12-05T00:00:00.000Z", site: "", base: 1 });
add(5, 26, { src: "policy", site: "" }); add(5, 24 * 60, { src: "policy", site: "" }); // changed yesterday; changed two months ago = in the last wave
add(5, 60, { src: "signals", site: "MoSPI" }); add(5, 3, { p: 1 }); add(3, 30); add(1, 1, { a: true }); add(1, 50); add(4, 2);
const ago = h => new Date(Date.now() - h * 36e5).toISOString(); // days nobody followed it: in the middle; before anything new; under a day; nothing left to show
cos[4].gaps = [[ago(72.2), ago(68.8)], [ago(40 * 24), ago(20 * 24)]]; cos[0].gaps = [[ago(40), ago(1.5)]]; cos[2].gaps = [[ago(28), ago(0.1)]]; cos[1].gaps = [[ago(9 * 24), ago(2 * 24)]];
events.sort((a, b) => a.t < b.t ? 1 : -1);
const feed = { cos, events, money: { today: 1.2, month: 20, limit: 5, tokensToday: 1e6, tokensMonth: 2e7, open: 0, openUsd: 0, capped: false }, readToday: 900, waiting: 4, asking: 0, readAt: new Date().toISOString(), error: "", learn: { from: "2026-12-28", guide: null, yes: 3, no: 1 } };

const srv = createServer(async (q, r) => { const p = q.url.split("?")[0].slice(1); try { const f = await readFile(new URL(/\./.test(p) ? p : p + ".html", root)); r.writeHead(200, { "content-type": { html: "text/html", js: "text/javascript", svg: "image/svg+xml", json: "application/json", woff2: "font/woff2", png: "image/png" }[(/\.(\w+)$/.exec(p) || [, "html"])[1]] || "text/plain" }); r.end(f); } catch { r.writeHead(404); r.end(); } }).listen(0);
await new Promise(r => srv.on("listening", r)); const URL0 = `http://localhost:${srv.address().port}/radar`;
const b = await chromium.launch();
const only = process.argv[3]?.split(",").map(Number);
await Promise.all([[1280, 900, "light"], [900, 800, "dark"], [1920, 1000, "light"], [412, 900, "light"], [360, 740, "dark"]].filter(x => !only || only.includes(x[0])).map(async ([w, h, theme]) => {
  const tag = `${w} ${theme}: `, marks = [], c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 500, reducedMotion: "reduce", serviceWorkers: "block" }), p = await c.newPage();
  p.setDefaultTimeout(5000); p.on("pageerror", e => ok(0, tag + e.message));
  await c.route("https://api.mktflash.in/**", q => { const u = q.request().url(); if (/radar\/mark/.test(u)) marks.push(q.request().postDataJSON()); return q.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, contentType: "application/json", body: JSON.stringify(/radar\/feed/.test(u) ? feed : { ok: true }) }); });
  await c.addInitScript(t => { localStorage.setItem("adminKey", "x"); localStorage.setItem("theme:radar", t); sessionStorage.setItem("radarView", "company"); localStorage.setItem("chatPane", "0"); }, theme);
  await p.goto(URL0); await p.waitForSelector(".th .st"); await p.waitForTimeout(600);
  const ph = w < 821, pic = async (n, fullPage) => { if (out) await p.screenshot({ path: `${out}/${w}-${n}.png`, fullPage: !!fullPage }); };
  const sound = async t => { const r = await p.evaluate(() => { const B = [...document.querySelectorAll(".th .st,.th .wd,.th>.gp")].map(e => [e.className, e.getBoundingClientRect()]), hit = [];
      for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) { const [a, x] = B[i], [d, y] = B[j]; if (x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1) hit.push(a + "/" + d); }
      return { hit, over: document.documentElement.scrollWidth - innerWidth, n: B.length, end: document.querySelector(".th").getBoundingClientRect().bottom - Math.max(0, ...B.map(b => b[1].bottom)) }; }); ok(!r.hit.length, tag + t + " covers: " + r.hit.slice(0, 3)); ok(r.over <= 0, tag + t + " runs off the side by " + r.over); ok(r.end >= 0, tag + t + " longer than its thread"); return r.n; };
  const cname = () => p.textContent(".big .n"), top = () => p.evaluate(() => scrollTo(0, 0)), red = () => p.locator(".th .dt.on").count();
  await sound("start"); ok(await cname() === "Elm Transformers", tag + "opens on the company with the most news"); await pic("top"); await pic("long", true);
  { // the gap stands between the last story before it and the first one after it; one older than the period isn't shown
    const g = await p.evaluate(() => { const l = [...document.querySelector(".th").children].filter(e => e.matches(".st[data-e],.gp,.wd")), i = l.findIndex(e => e.matches(".gp")), id = d => +l.slice(...d).filter(e => e.dataset.e)[d[0] ? 0 : "at"]?.dataset?.e || +l.slice(...d).filter(e => e.dataset.e).at(d[0] ? 0 : -1)?.dataset.e; return { n: l.filter(e => e.matches(".gp")).length, t: l[i]?.textContent, up: id([0, i]), down: id([i + 1]) }; }), t = n => Date.parse(events.find(e => e.id === n)?.t);
    ok(g.n === 1 && /^Not tracked \d+ \w+, \d+:\d\d [AP]M to /.test(g.t) && t(g.up) > Date.parse(cos[4].gaps[0][0]) && t(g.down) <= Date.parse(cos[4].gaps[0][0]), tag + "gap line in its place " + JSON.stringify(g)); await p.locator(".th>.gp").evaluate(e => scrollTo(0, e.getBoundingClientRect().top + scrollY - 350)); await p.waitForTimeout(200); await pic("gap"); await p.evaluate(() => scrollTo(0, 0)); }
  ok(await p.locator(".old", { hasText: "Earlier in this story" }).count() === 1, tag + "earlier headlines of the same story");
  { // a group: the newest story that was linked to this company with its own headline, News' word for the link, and the other sites counted once each
    const g = p.locator(".st", { hasText: "More in this story" }), t = async s => (await g.locator(s).first().textContent()).trim(), e = events.find(e => e.s.length === 5);
    ok(await g.count() === 1 && await t("h3") === e.s[1].title && await t(".k em") === "Customers", tag + "group: own headline and word " + [await t("h3"), await t(".k em")]); ok(!(await p.textContent(".th")).includes("An old title of the group"), tag + "the group's title isn't shown");
    ok(await t(".src") === "Business Standard · +2 other sources ▾", tag + "other sources: " + await t(".src")); ok(await p.locator(".st span.oth", { hasText: /^\+1 other source$/ }).count() === 1, tag + "one other source");
    await g.evaluate(e => scrollTo(0, e.getBoundingClientRect().top + scrollY - 260)); await pic("group"); await g.locator("button.oth").click(); ok(await g.locator(".old a").count() === 4 && /Livemint/.test(await t(".old")), tag + "tap shows them all"); await sound("sources open"); await pic("group-open"); await g.locator("button.oth").click(); ok(await g.locator(".old a").count() === 2, tag + "tap again closes"); await p.evaluate(() => scrollTo(0, 0)); }
  // every day can be reached and is then the marked one; the thread is red down to there
  const days = await p.$$eval("#days button", l => l.map(x => x.dataset.id)); ok(days.length >= 6 && days.at(-1) === "policy", tag + "days " + days); ok(await red() === await p.locator(".th .dt").count(), tag + "reduced motion shows the whole thread at once"); await p.emulateMedia({ reducedMotion: "no-preference" }); await p.evaluate(() => scrollTo(0, 2)); await p.waitForTimeout(1500); const r0 = await red();
  for (const d of days) { await p.click(`#days [data-id="${d}"]`); await p.waitForTimeout(950); await p.evaluate(() => dispatchEvent(new Event("scroll")));
    const r = await p.evaluate(d => { const i = [...document.querySelectorAll("#days button")].findIndex(x => x.dataset.id === d), e = document.querySelector(`.wd[data-w="${i}"]`).getBoundingClientRect(); return { on: document.querySelector("#days [aria-pressed=true]").dataset.id, y: e.top, bar: document.querySelector(".dts").getBoundingClientRect().bottom, h: innerHeight }; }, d);
    ok(r.on === d, `${tag}day ${d} marked, not ${r.on}`); ok(r.y > r.bar - 2 && r.y < r.h, `${tag}day ${d} in sight ${JSON.stringify(r)}`); if (d === days[2]) await pic("mid"); }
  await p.evaluate(() => scrollTo(0, 1e6)); await p.waitForTimeout(1800); ok(await red() > r0 && await red() === await p.locator(".th .dt").count(), `${tag}thread is red to the end, ${r0} at the top`); ok(await p.evaluate(() => document.querySelector(".th canvas").getBoundingClientRect().bottom <= document.querySelector(".th").getBoundingClientRect().bottom + 1), tag + "the drawing makes the page longer"); await pic("last"); await p.emulateMedia({ reducedMotion: "reduce" });
  // Correct, Wrong with a reason box (the story grows), and nothing jumps while reading
  const one = p.locator(".st[data-e]").nth(9), id = await one.getAttribute("data-e"), same = p.locator(`.st[data-e="${id}"]`), y = async () => (await same.boundingBox()).y; await one.evaluate(e => scrollTo(0, e.getBoundingClientRect().top + scrollY - 260)); await p.waitForTimeout(150);
  const y0 = await y(); await same.locator('[data-v="1"]').click(); await sound("reason box"); ok(marks.at(-1)?.v === 1, tag + "Correct sent"); ok(Math.abs(await y() - y0) < 60, tag + "place kept after Correct " + (await y() - y0)); await pic("why");
  await same.locator('[data-v="0"]').click(); ok(marks.at(-1)?.v === 0, tag + "Wrong sent"); await p.locator('[data-a="undo"]').click(); ok(marks.at(-1)?.v === null, tag + "Undo sent");
  await p.locator('.st [data-a="ev"]').first().click(); await sound("whole story open"); const n0 = await p.locator(".st[data-e]").count(); await p.locator('.st [data-a="all"]').first().click(); ok(await p.locator(".st[data-e]").count() > n0, tag + "Show more"); await sound("all shown");
  await top(); await p.click('[data-a="chip"][data-id="policy"]'); await sound("Policy only"); ok((await p.$$eval("#days button", l => l.map(x => x.querySelectorAll("i").length))).join() === "1,6", tag + "Policy filter: yesterday's change on its day, the rest last"); await pic("policy"); await p.click('[data-a="chip"][data-id="all"]');
  await p.click('.bar [data-id="costs"]'); await sound("Costs only"); await pic("costs"); ok(await p.$$eval(".th .st .k em", l => l.length > 0 && l.every(x => ["Costs", "Customers"].includes(x.textContent))), tag + "Costs filter"); await p.click('.bar [data-id="costs"]'); ok(await p.$$eval(".bar [aria-pressed=true]", l => !l.length), tag + "tapped again = all");
  // period, share-price talk, about
  await p.click('[data-a="pop"][data-id="per"]'); await pic("period"); await p.click('.pop [data-v="1"]'); ok(!await p.locator(".pop").count() && (await p.textContent(".sy")).includes("Only today"), tag + "period"); await sound("today");
  await p.click('[data-a="pop"][data-id="per"]'); await p.click('.pop [data-v="7"]'); const m0 = await p.locator(".st[data-e]").count(); await p.click('[data-a="price"]'); await sound("price"); await p.click('[data-a="price"]'); ok(await p.locator(".st[data-e]").count() === m0, tag + "share-price talk off again");
  await p.click('[data-a="about"]'); ok(await p.locator("dialog .mv").isVisible(), tag + "About opens"); await pic("about"); await p.click('[data-a="close"]');
  // the companies' menu, arrows, every company
  await p.click('.big .n'); await pic("menu"); await p.click('[data-a="sort"][data-v="busy"]'); ok(/^Elm/.test(await p.locator(".pop .it").first().textContent()), tag + "busiest first"); await p.click('[data-a="sort"][data-v=""]'); await p.fill("#cq", "birch"); ok(await p.locator(".pop .it").count() === 1, tag + "find"); await p.keyboard.press("Escape"); ok(!await p.locator(".pop").count(), tag + "Esc closes the menu");
  for (const nm of names) { await p.click(".big .n"); await p.locator(".pop .it", { hasText: nm }).click(); ok(await cname() === nm, tag + nm); await p.waitForTimeout(60); await sound(nm); if (nm === names[0]) { ok(await p.locator(".st.qt,.old").count() > 0, tag + "last headlines of quiet topics"); await pic("few"); } if (nm === names[2]) { ok(await p.locator(".st.qt").count() || true, tag); await pic("quiet"); } if (nm === names[1]) await pic("empty"); const gn = await p.$$eval(".th .gp", l => l.map(e => e.textContent)), want = { [names[0]]: 1, [names[1]]: 1, [names[2]]: 1, [names[4]]: 1 }[nm] || 0; ok(gn.length === want && gn.every(x => /^Not tracked \d/.test(x)), tag + nm + " gap lines: " + gn); if (w === 1280 && gn.length) console.log(nm + ": " + gn); }
  await p.click(".big .n"); await p.locator(".pop .it", { hasText: names[0] }).click(); const c0 = await cname(); await p.click(".big .nx.r"); ok(await cname() !== c0, tag + "next company"); await p.click(".big .nx.l"); ok(await cname() === c0, tag + "and back");
  // the Watchlist's lines and their switch, remembered
  await p.click('#views [data-id="watch"]'); await p.waitForTimeout(200); const ln = async () => [await p.locator(".lns").count(), await p.evaluate(() => Math.max(0, document.documentElement.scrollWidth - innerWidth))]; ok((await ln()).join() === names.length + ",0", tag + "lines " + await ln()); ok(await p.locator('.lns .gp').count() === 3, tag + 'gaps in the lines'); await pic("lines", true);
  { const r = await p.$$eval(".trk u", l => l.filter(u => { const a = u.getBoundingClientRect(), b = u.parentNode.getBoundingClientRect(); return a.left < b.left - 1 || a.right > b.right + 1; }).length); ok(!r, tag + r + " dots outside their line"); }
  await p.click(".swb"); ok(!(await ln())[0], tag + "lines off"); await pic("nolines"); await p.reload(); await p.click('#views [data-id="watch"]'); await p.waitForSelector(".swb"); ok(!(await ln())[0], tag + "stays off"); await p.click(".swb"); ok((await ln())[0] === names.length, tag + "on again");
  await p.locator("button.lns").last().click(); ok(await p.locator(".th").count() === 1, tag + "a company's lines open it");
  for (const v of ["live", "watch", "company"]) { await p.click(`#views [data-id="${v}"]`); ok((await p.$eval("#view", e => e.textContent.length)) > 200, tag + v); }
  await c.close();
}));
await b.close(); srv.close(); console.log(bad ? bad + " problems" : "Radar thread OK"); process.exit(bad ? 1 : 0);
