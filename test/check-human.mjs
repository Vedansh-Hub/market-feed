// "Are you human" box before a new sync code (25 Dec, owner: look B). Playwright, local: a stand-in for Cloudflare's script,
// so no real check happens. Pages: notebook, live feed, chat.   node test/check-human.mjs [screenshots folder]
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
const base = `http://localhost:${srv.address().port}/`, cors = { "access-control-allow-origin": "*" };
let bad = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };
const SCRIPT = `window.BOX={n:0,resets:0};window.turnstile={render(el,o){BOX.n++;BOX.o={sitekey:o.sitekey,theme:o.theme,size:o.size};BOX.go=t=>o.callback(t);
  const c=o.size==="compact";el.innerHTML='<div id="ts" style="width:'+(c?150:300)+'px;height:'+(c?140:65)+'px;box-sizing:border-box;border:1px solid #999">stand-in</div>';return "w1"},reset(){BOX.resets++}}`;
const br = await chromium.launch();
await Promise.all([[320, 0, "notebook"], [360, 0, "notebook"], [412, 1, ""], [1280, 1, "notebook"], [360, 0, "chat"], [1280, 0, ""]].map(async ([w, dark, page]) => {
  const name = `${w} ${page || "live feed"}`, cx = await br.newContext({ viewport: { width: w, height: 760 }, colorScheme: dark ? "dark" : "light", hasTouch: w < 600 });
  const have = new Set(), posts = []; let blocked = false, loads = 0, used = 0;
  await cx.route(u => !u.href.startsWith(base), rt => {
    const q = rt.request(), u = q.url();
    if (u.startsWith("https://challenges.cloudflare.com/turnstile/v0/api.js")) { loads++; return blocked ? rt.abort() : rt.fulfill({ contentType: "text/javascript", body: SCRIPT }); }
    if (/\/chat\/request/.test(u)) return rt.fulfill({ headers: cors, json: { status: "pending", rid: "ABC123", handle: "me", name: "Me" } });
    if (/\/sync\?|\/sync$/.test(u)) {
      const b = q.method() === "POST" ? JSON.parse(q.postData()) : null; if (b) posts.push(b);
      const k = b?.k || new URL(u).searchParams.get("k");
      if (!have.has(k)) { if (!b?.create) return rt.fulfill({ status: 404, headers: cors, json: {} });
        if (b.h) used++;
        if (b.h !== "good") return rt.fulfill({ status: 403, headers: cors, json: { why: "human", site: "SITE" } }); have.add(k); }
      return rt.fulfill({ headers: cors, json: { m: 1, f: {} } });
    }
    return rt.abort();
  });
  const pg = await cx.newPage(), csp = []; pg.on("console", m => /Content Security/.test(m.text()) && csp.push(m.text()));
  await pg.goto(base + page); await pg.waitForTimeout(400);
  const none = loads;
  if (page === "chat") {
    await pg.locator('[data-act="join"], #join, button:has-text("Request to join")').first().click();
    await pg.fill("#handle", "me"); await pg.fill("#name", "Me"); await pg.locator('#send').click();
  } else {
    await pg.locator("[data-sync-cloud]").first().click();
    blocked = true; await pg.click('#syncPanel [data-do="on"]');
    await pg.getByText("The check couldn't load").waitFor(); blocked = false; await pg.click('#syncPanel [data-do="again"]');
  }
  await pg.waitForSelector("#ts");
  const s = await pg.evaluate(() => { const r = document.querySelector("#ts").getBoundingClientRect(), p = document.querySelector("#syncPanel").getBoundingClientRect();
    return { in: r.left >= p.left && r.right <= p.right && p.right <= innerWidth && p.bottom <= innerHeight, wide: document.documentElement.scrollWidth > innerWidth, box: BOX.o, code: document.querySelector("#syncPanel .code") ? 1 : 0 }; });
  ok(!none && s.in && !s.wide && !s.code && s.box.sitekey === "SITE" && s.box.theme === (dark && page !== "x" ? "dark" : "light"), `${name}: box inside the panel, nothing loaded before, no code yet ${JSON.stringify(s.box)}`);
  if (shots) await pg.screenshot({ path: `${shots}/human-${w}-${page || "home"}.png` });
  await pg.evaluate(() => BOX.go("fake")); await pg.waitForFunction(() => BOX.resets === 1);
  const n = posts.length; await pg.waitForTimeout(700);
  ok(posts.length === n && await pg.evaluate(() => BOX.n === 1), name + ": a refused answer gets a fresh box, no repeated asking");
  await pg.evaluate(() => BOX.go("good")); await pg.waitForSelector("#syncPanel .code");
  ok(have.size === 1 && used === 2 && await pg.evaluate(() => MKTSync.status === "synced" && !MKTSync.human), name + ": passed, the code appears");
  await pg.reload(); await pg.waitForFunction(() => MKTSync.status === "synced");
  ok(!csp.length && await pg.evaluate(() => !window.BOX), name + ": next opening needs no check" + (csp[0] || ""));
  if (page === "notebook" && w === 360) { // left without passing, then typing an existing code
    const c = await pg.evaluate(() => { const c = MKTSync.code; MKTSync.off(); return c; });
    await pg.locator("[data-sync-cloud]").first().click(); await pg.click('#syncPanel [data-do="on"]'); await pg.waitForSelector("#ts"); await pg.reload();
    await pg.waitForFunction(() => MKTSync.status === "human");
    ok(await pg.locator("[data-sync-cloud][data-nudge]").count() > 0 && await pg.locator("#syncPanel").isHidden(), name + ": left without passing: the cloud keeps its red cross, no pop-up");
    await pg.locator("[data-sync-cloud]").first().click(); await pg.waitForSelector("#ts"); await pg.click('#syncPanel [data-do="join"]');
    await pg.fill("#spJoinInput", c); await pg.press("#spJoinInput", "Enter"); await pg.waitForSelector("#syncPanel .code");
    ok(await pg.evaluate(x => MKTSync.code === x, c), name + ": an existing code connects without the check");
  }
  await cx.close();
}).map(p => p.catch(e => ok(false, e.message.slice(0, 300)))));
await br.close(); srv.close(); console.log(bad ? bad + " failed" : "all ok"); process.exit(bad ? 1 : 0);
