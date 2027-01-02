// Terms, Privacy, Contact, Complaints, Refunds at the end of every page, in the Chat's rules card and on its join form. Playwright, local.
//   node test/check-endline.mjs [folder for pictures]
import { createRequire } from "node:module"; import http from "node:http"; import { readFile } from "node:fs/promises";
const { chromium } = createRequire(import.meta.url)("playwright"), shots = process.argv[2];
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log("FAIL " + m); } };
const srv = http.createServer(async (q, r) => { let p = new URL(q.url, "http://x").pathname.slice(1) || "index.html"; if (!/\.\w+$/.test(p)) p += ".html";
  try { const b = await readFile(new URL("../docs/" + p, import.meta.url)); r.writeHead(200, { "content-type": { html: "text/html", js: "text/javascript", json: "application/json" }[p.split(".").pop()] || "application/octet-stream" }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(0);
await new Promise(f => srv.on("listening", f)); const base = `http://localhost:${srv.address().port}/`, br = await chromium.launch(), LINKS = "Terms Privacy Contact Complaints Refunds";
const item = i => ({ id: "a" + i, title: "Port operator adds container berth number " + i, link: "https://x.in/" + i, site: "Livemint", section: "Markets", summary: "", published: new Date(Date.now() - 6e4 * (i + 1)).toISOString() });
for (const w of [320, 360, 412, 1280]) await Promise.all(["", "archive", "notebook", "policy", "pib", "mustread", "signals", "radar", "chat", "terms", "contact", "refunds", "complaints", "privacy"].map(async p => {
  const cx = await br.newContext({ viewport: { width: w, height: 800 }, hasTouch: w < 600, isMobile: w < 600 }), g = await cx.newPage(), n = `${w} /${p}: `, errs = []; let asked = 0; g.on("pageerror", e => errs.push(e.message));
  await cx.route(u => !u.href.startsWith(base), rt => { const u = new URL(rt.request().url()); if (u.pathname !== "/archive") return rt.abort(); asked++;
    return rt.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { from: "d1", total: 9999, days: [], oldest: item(9e4).published, after: "c" + asked, items: Array.from({ length: 100 }, (_, i) => item(asked * 100 + i)) } }); });
  await g.goto(base + p); await g.waitForTimeout(900);
  if (p === "chat") {
    await g.click("#rules summary"); const nav = g.locator("#rules .legal"); ok((await nav.innerText()).split(/\s+/).join(" ") === LINKS, n + "links in the rules card");
    ok(await g.evaluate(() => { const r = document.querySelector("#rules .pop"), b = r.getBoundingClientRect(); return [...r.querySelectorAll("li:not([hidden]), .legal a, h2")].every(e => { const x = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(x.left + 8, x.top + x.height / 2)) || document.elementFromPoint(x.left + 8, x.top + x.height / 2)?.contains(e); }) && b.right <= innerWidth && b.left >= 0; }), n + "nothing lies over the rules card");
    if (shots) await g.screenshot({ path: `${shots}/chat-${w}.png` });
    await g.keyboard.press("Escape"); await g.evaluate(() => document.querySelector('#bar [data-v="form"]')?.click()); await g.waitForTimeout(200);
    ok(/accept the Terms and confirm that you are 18/.test(await g.innerText("#card")), n + "Terms on the join form"); if (shots) await g.screenshot({ path: `${shots}/join-${w}.png`, fullPage: true });
  } else {
    let h = 0; for (let i = 0; i < 40; i++) { await g.evaluate(() => scrollTo(0, 1e7)); await g.waitForTimeout(120); const now = await g.evaluate(() => document.documentElement.scrollHeight); if (now === h && i > 3) break; h = now; }
    if (p === "archive") ok(asked === 6, n + `5 more pages by themselves, then the end (${asked})`);
    const r = await g.evaluate(() => { const v = [...document.querySelectorAll(".legal, nav.foot")].filter(e => e.offsetWidth), a = v.at(-1) ? [...v.at(-1).querySelectorAll("a")] : [];
      return { t: a.map(e => e.textContent).join(" "), row: new Set(a.map(e => Math.round(e.getBoundingClientRect().top))).size, free: a.filter(e => { const x = e.getBoundingClientRect(); return [x.left + 2, (x.left + x.right) / 2, x.right - 2].every(q => e.contains(document.elementFromPoint(q, x.top + x.height / 2))); }).length, wide: document.documentElement.scrollWidth - innerWidth, old: /What we keep about readers/.test(document.body.innerText) }; });
    ok(r.t === LINKS, n + "links at the end: " + r.t); ok(r.row === 1, n + "on one line"); ok(r.free === 5, n + `no button lies over a link (${r.free} of 5 free)`); ok(r.wide <= 0, n + "nothing sideways"); ok(!r.old, n + "old privacy link gone");
    if (shots) await g.screenshot({ path: `${shots}/${p || "home"}-${w}.png` });
    if (p === "archive") { await g.click("#more"); await g.waitForTimeout(300); ok(asked > 6, n + "Load more goes on"); }
  }
  ok(!errs.length, n + "no errors " + errs.join(" | ")); await cx.close();
}));
await br.close(); srv.close(); console.log(bad ? `${bad} FAILED` : "All end-of-page checks passed"); process.exit(bad ? 1 : 0);
