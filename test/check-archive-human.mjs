// "Are you human" in the Archive (26 Dec, owner): Playwright, local, a stand-in for Cloudflare's script and for the Worker.
//   node test/check-archive-human.mjs [screenshots folder]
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
const base = `http://localhost:${srv.address().port}/`, headers = { "access-control-allow-origin": "*" };
let bad = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };
const SCRIPT = `window.BOX={n:0};window.turnstile={render(el,o){BOX.n++;BOX.o=o.sitekey+" "+o.theme;BOX.go=t=>o.callback(t);el.innerHTML='<div id="ts" style="width:300px;height:65px;box-sizing:border-box;border:1px solid #999">stand-in</div>'}}`;
const br = await chromium.launch();
await Promise.all([[320, 0], [360, 1], [412, 0], [1280, 0], [1280, 1]].map(async ([w, dark]) => {
  const name = `${w} ${dark ? "dark" : "light"}`, cx = await br.newContext({ viewport: { width: w, height: 760 }, colorScheme: dark ? "dark" : "light", hasTouch: w < 600 });
  let used = 0, allowed = 2, max = 5, minute = false, blocked = true, loads = 0; const asks = [], csp = [];
  await cx.route(u => !u.href.startsWith(base), rt => {
    const u = new URL(rt.request().url());
    if (u.hostname === "challenges.cloudflare.com") { loads++; return blocked ? rt.abort() : rt.fulfill({ contentType: "text/javascript", body: SCRIPT }); }
    if (u.pathname !== "/archive") return rt.abort();
    const h = u.searchParams.get("h"); asks.push(h);
    if (minute) return rt.fulfill({ status: 429, headers, body: "Too many requests" });
    if (used >= max) return rt.fulfill({ status: 429, headers, json: { why: "today" } });
    if (used >= allowed) { if (h !== "good") return rt.fulfill({ status: 403, headers, json: { why: "human", site: "SITE" } }); allowed += 2; }
    const n = used++, now = Date.now();
    rt.fulfill({ headers, json: { from: "d1", oldest: new Date(now - 9e8).toISOString(), total: 900, days: [[new Date(now + 198e5).toISOString().slice(0, 10), 900]], after: [n, "x"],
      items: Array.from({ length: 20 }, (_, i) => ({ id: n + "-" + i, title: `Headline ${n}-${i} about steel`, link: "https://example.com/" + n + i, site: "Livemint", sources: ["Markets"], published: new Date(now - (n * 20 + i) * 6e4).toISOString() })) } });
  });
  const pg = await cx.newPage(); pg.on("console", m => /Content Security/.test(m.text()) && csp.push(m.text())); pg.on("pageerror", e => ok(false, name + ": " + e.message));
  const items = () => pg.locator("#list .item").count(), down = () => pg.evaluate(() => scrollTo(0, document.body.scrollHeight));
  const until = async (f, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await pg.waitForTimeout(50); } return false; };
  await pg.goto(base + "archive"); await until(async () => await items() === 20);
  const none = loads; await down(); await until(async () => await items() === 40); await down();
  await pg.getByText("The check couldn't load").waitFor(); const n = asks.length; blocked = false; await pg.click(".human button"); await pg.waitForSelector("#ts");
  await down(); await pg.waitForTimeout(400);
  const s = await pg.evaluate(() => { const r = document.querySelector("#ts").getBoundingClientRect(); return { in: r.left >= 0 && r.right <= innerWidth, mid: Math.abs((r.left + r.right) / 2 - innerWidth / 2) < 12, wide: document.documentElement.scrollWidth > innerWidth, o: BOX.o }; });
  ok(!none && s.in && s.mid && !s.wide && s.o === `SITE ${dark ? "dark" : "light"}` && asks.length === n && await items() === 40, `${name}: the box under the headlines, no repeated asking ${JSON.stringify(s)}`);
  if (shots) await pg.screenshot({ path: `${shots}/archive-human-${w}-${dark}.png` });
  await pg.evaluate(() => BOX.go("fake")); ok(await until(() => pg.evaluate(() => BOX.n === 2)), name + ": a refused answer gets a fresh box");
  await pg.evaluate(() => BOX.go("good")); ok(await until(async () => await items() === 60) && !await pg.locator(".human").count(), name + ": passed, the next headlines follow, none lost");
  await down(); await until(async () => await items() === 80); await down(); await pg.waitForSelector("#ts");
  await pg.fill("#q", "steel"); ok(await until(async () => await items() === 0 && await pg.locator("#ts").count() === 1), name + ": a new search asks in the same place");
  await pg.evaluate(() => BOX.go("good")); ok(await until(async () => await items() === 20) && /900 headlines/.test(await pg.textContent("#sum")), name + ": and then shows its results with the counts");
  await down(); await pg.getByText("today's Archive limit").waitFor(); ok(!await pg.locator("#more").count() && await items() === 20, name + ": the day's limit is said, the list stays");
  max = 99; allowed = 99; minute = true; await pg.fill("#q", "stee"); await pg.getByText("try again in a minute").waitFor(); minute = false;
  await pg.fill("#q", "ste"); ok(await until(async () => await items() >= 20) && !csp.length, name + ": too many in a minute is said; works again after" + (csp[0] || ""));
  await cx.close();
}).map(p => p.catch(e => ok(false, e.message.slice(0, 300)))));
await br.close(); srv.close(); console.log(bad ? bad + " failed" : "all ok"); process.exit(bad ? 1 : 0);
