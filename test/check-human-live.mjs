// "Are you human" on the LIVE site with Cloudflare's real box (run from GitHub: "Sync live check"): does the box load
// with our key on mktflash.in, before a new sync code and in the Archive after 50 requests, and does the server refuse a
// made-up ticket? It never clicks the box: passing it is for a person. Screenshots go to the side branch "human-shots".
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
const SITE = process.env.SITE || "https://mktflash.in/", API = "https://api.mktflash.in/";
mkdirSync("human-shots", { recursive: true });
let bad = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };
const H = { Origin: "https://mktflash.in" };
const post = h => fetch(API + "sync", { method: "POST", headers: H, body: JSON.stringify({ k: [...crypto.getRandomValues(new Uint8Array(32))].map(x => x.toString(16).padStart(2, "0")).join(""), since: 0, f: {}, create: true, h }) });
for (const t of [undefined, "made-up"]) { const r = await post(t), j = await r.json(); ok(r.status === 403 && j.why === "human", `new code, ticket ${t}: ${r.status} ${j.why}`); }
// 51+ requests from this one address: the Archive must start asking.
const seen = []; for (let i = 0; i < 55 && !seen.includes(403); i += 5) seen.push(...await Promise.all([1, 2, 3, 4, 5].map(() => fetch(API + "archive?q=steel", { headers: H }).then(r => r.status))));
ok(seen.includes(403) && seen.filter(s => s === 200).length === 50, `Archive: ${seen.filter(s => s === 200).length} answered, then ${seen.at(-1)}`);
const r = await fetch(API + "archive?q=steel&h=made-up", { headers: H }); ok(r.status === 403, "Archive, made-up ticket: " + r.status);
// Pictures at normal scale: at scale 2 the browser draws another site's frame at half size (picture only, seen 26 Dec).
const b = await chromium.launch();
await Promise.all([[412, "notebook"], [1280, "archive"], [412, "archive"]].map(async ([w, page]) => {
  const p = await (await b.newContext({ viewport: { width: w, height: 900 } })).newPage(), log = [], name = `${page} ${w}`;
  p.on("console", m => /turnstile|Content Security/i.test(m.text()) && log.push(m.text().slice(0, 160)));
  try {
    await p.goto(SITE + page);
    if (page === "notebook") { await p.waitForFunction(() => window.MKTSync); await p.locator("[data-sync-cloud]").first().click(); await p.click('#syncPanel [data-do="on"]'); }
    const box = page === "notebook" ? "#spHuman" : "#hbox";
    await p.waitForFunction(s => { const e = document.querySelector(s); return e && e.querySelector("div") && e.getBoundingClientRect().height > 50; }, box, { timeout: 20000 });
    await p.waitForTimeout(6000);
    const frame = p.frames().some(f => f.url().startsWith("https://challenges.cloudflare.com"));
    const f = p.frames().find(f => f.url().startsWith("https://challenges.cloudflare.com"));
    const size = f && await f.frameElement().then(e => e.boundingBox()).catch(() => null), inner = f && await f.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]).catch(() => null);
    ok(size?.width === 300 && size?.height === 65, `${name}: whole box on the page ${JSON.stringify({ size, inner })}`);
    const err = log.filter(x => /1[01]0\d{3}|Content Security/.test(x)); // 110xxx = wrong key or website name
    ok(frame && !err.length, `${name}: Cloudflare's box is there ${JSON.stringify(log.slice(0, 3))}`);
  } catch (e) { ok(false, name + ": " + e.message.slice(0, 200) + JSON.stringify(log)); }
  await p.screenshot({ path: `human-shots/${page}-${w}.png` });
}));
await b.close(); process.exit(bad ? 1 : 0);
