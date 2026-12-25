// Sync in the browser (25 Dec, owner): (1) the day's allowance of new codes is used up = the panel says so and the same
// code connects later; (2) scripts typed as a sync code, or hidden in synced notes, never run. Playwright; local, not in CI.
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
const base = `http://localhost:${srv.address().port}/`, MSG = "Too many new sync codes today. It will connect by itself after midnight.";
let bad = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };
const X = `"><img src=x onerror="window.HACKED=1"><script>window.HACKED=1</script>'`, at = new Date().toISOString();
const evil = [
  { id: X, title: X, link: "javascript:window.HACKED=1", summary: X, site: X, tags: [X], labels: [X.slice(0, 24)], note: X, noteAt: X, published: at, savedAt: at, ai: { l: "major", s: X, sv: 9 } },
  { id: "note:" + X, kind: "note", text: X + "\n" + X, savedAt: at, noteAt: at, labels: [X], color: X, src: X },
  { id: "note:p", kind: "note", text: X + "\n" + X, savedAt: at, noteAt: X, labels: ["Policy", X], color: X, src: "policy:" + X },
  ...["pib:", "read:", "paper:"].map(p => ({ id: p + X, title: X, link: "javascript:window.HACKED=1", summary: X, site: X, labels: [X], savedAt: at, published: X, dateOnly: true })),
];
const br = await chromium.launch(), cors = { "access-control-allow-origin": "*" };
for (const [w, dark] of [[360, 0], [412, 1], [1280, 0]]) {
  const cx = await br.newContext({ viewport: { width: w, height: 800 }, colorScheme: dark ? "dark" : "light", hasTouch: w < 600 });
  let full = true, gone = false, keys = new Set(), made = [];
  await cx.route(u => !u.href.startsWith(base), rt => {
    const q = rt.request(); if (!q.url().includes("/sync")) return rt.abort();
    if (q.method() === "POST") keys.add(JSON.parse(q.postData()).k);
    if (gone) { const b = q.method() === "POST" ? JSON.parse(q.postData()) : {}; if (!b.create) return rt.fulfill({ status: 404, headers: cors, json: { error: "not found" } }); gone = false; made.push(b); }
    if (full) return rt.fulfill({ status: 429, headers: cors, json: { error: "Too many new sync codes today. Please try again tomorrow.", why: "today" } });
    return rt.fulfill({ headers: cors, json: { m: 1, f: q.url().includes("since=0") ? Object.fromEntries(evil.map((e, i) => ["nb:" + i, { v: e, t: Date.now(), s: 1 }])) : {} } });
  });
  const pg = await cx.newPage(); let dialogs = 0; pg.on("dialog", d => { dialogs++; d.dismiss(); });
  await pg.goto(base + "notebook");
  await pg.locator("[data-sync-cloud]").first().click(); await pg.click('#syncPanel [data-do="on"]');
  await pg.getByText(MSG).waitFor({ timeout: 5000 });
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), w + ": message shown in the panel, no overflow");
  if (shots) await pg.screenshot({ path: `${shots}/full-${w}.png` });
  full = false; await pg.reload(); await pg.waitForFunction(() => MKTSync.status === "synced");
  ok(keys.size === 1, w + ": later the same code connects by itself");
  // the server deleted this code (unused for long): the device makes the same one again, with everything it has
  await pg.evaluate(() => localStorage.setItem("notebook", JSON.stringify([{ id: "h1", title: "Kept", link: "https://x.in/a", savedAt: new Date().toISOString() }])));
  gone = true; await pg.reload(); await pg.waitForFunction(() => MKTSync.status === "synced");
  ok(made.length === 1 && keys.has(made[0].k) && keys.size === 1 && made[0].f["nb:h1"]?.v.title === "Kept", w + ": a deleted code is made again by itself, Notebook included");
  // scripts
  await pg.evaluate(() => { localStorage.clear(); }); await pg.goto("about:blank"); await pg.goto(base + "notebook");
  await pg.locator("[data-sync-cloud]").first().click(); await pg.click('#syncPanel [data-do="join"]');
  await pg.fill("#spJoinInput", X); await pg.press("#spJoinInput", "Enter");
  ok(/doesn't look like a sync code/.test(await pg.locator("#syncPanel").innerText()), w + ": a script typed as the code is refused");
  await pg.fill("#spJoinInput", "K7QF-2M9X-PR4T-8HZW"); await pg.press("#spJoinInput", "Enter");
  await pg.waitForFunction(() => JSON.parse(localStorage.notebook || "[]").length >= 6);
  await pg.reload();
  let shown = 0;
  for (const b of await pg.locator(".tabs button").all()) { if (!await b.isVisible()) continue; await b.click(); await pg.waitForTimeout(250); shown += await pg.locator("#list > *").count(); }
  const seen = await pg.evaluate(() => ({ h: window.HACKED, img: document.querySelectorAll('img[src="x"]').length, js: document.querySelectorAll('a[href^="javascript"]').length }));
  ok(shown >= 6 && !seen.h && !seen.img && !seen.js && !dialogs, `${w}: scripts inside synced notes show as plain text (${shown} items) ${JSON.stringify(seen)}`);
  await cx.close();
}
await br.close(); srv.close(); console.log(bad ? bad + " failed" : "all ok"); process.exit(bad ? 1 : 0);
