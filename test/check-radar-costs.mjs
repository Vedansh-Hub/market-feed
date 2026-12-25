// Radar's Costs tab (admin only): the Worker's sums per job on the real tables, then the page in a browser at five sizes.
// node test/check-radar-costs.mjs [folder for pictures]      (the page part needs Playwright: local, not in CI)
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { costs, radarSchema, poll } from "../worker/radar.js";
import { costOf } from "../worker/aicost.js";
let bad = 0; const ok = (c, t) => { console.log((c ? "ok   " : "FAIL ") + t); if (!c) bad++; }, near = (a, b) => Math.abs(a - b) < 1e-6;

const raw = new DatabaseSync(":memory:"), db = { run: async s => raw.exec(s), all: async (s, ...p) => raw.prepare(s).all(...p), batch: async l => { for (const [s, p] of l) raw.prepare(s).run(...p); } };
await radarSchema(db);
raw.exec("CREATE TABLE ai_use (day TEXT, page TEXT, model TEXT, batch INTEGER, n INTEGER, i INTEGER, o INTEGER, cr INTEGER, cw5 INTEGER, cw1 INTEGER, ws INTEGER)");
const O = "claude-opus-5-5", N = "claude-sonnet-5-5", t = new Date("2026-12-26T09:00:00Z");
const meter = (...r) => raw.prepare(`INSERT INTO ai_use VALUES (${r.map(() => "?").join(",")})`).run(...r), mine = (...r) => raw.prepare(`INSERT INTO radar_use VALUES (${r.map(() => "?").join(",")})`).run(...r);
for (const [d, n] of [["2026-12-23", 160], ["2026-12-24", 145], ["2026-12-25", 90]]) { meter(d, "Radar", O, 1, n, n * 1500, n * 280, n * 6400, 0, n * 120, 0); meter(d, "Radar", N, 0, n * .8 | 0, n * 1900, n * 70, 0, 0, 0, 0); }
meter("2026-12-23", "Radar", O, 0, 40, 9e5, 5e4, 0, 0, 0, 30); meter("2026-12-24", "Live feed", O, 0, 9e3, 9e6, 9e5, 0, 0, 0, 0);
for (let i = 1; i <= 17; i++) { raw.prepare("INSERT INTO radar_co (cid, name, nk, about, at, checked) VALUES (?, ?, ?, ?, 'x', 'x')").run(i, "Co " + i, "co" + i, "It makes things. ".repeat(50)); raw.prepare("INSERT INTO radar_follow (who, cid, at) VALUES ('admin', ?, 'x')").run(i); }
const story = (k, src, day, st = "read") => raw.prepare("INSERT INTO radar_story (k, src, day, t, title, body, st) VALUES (?, ?, ?, ?, 'T', 'b', ?)").run(k, src, day, day + "T05:00:00Z", st);
for (let i = 0; i < 408; i++) story("policy:" + i, "policy", "2026-12-05"); for (let i = 0; i < 60; i++) story("h:" + i, "h", "2026-12-25"); for (let i = 0; i < 10; i++) story("pib:" + i, "pib", "2026-12-25"); for (let i = 0; i < 30; i++) story("reads:" + i, "reads", "2026-12-25");
// today: one bulk answer of reading and one of a new company's policies come in; the site's meter sees both
raw.exec(`INSERT INTO radar_req (id, bid, ks, cids, back, at) VALUES (1, 'b', '["h:1","h:2"]', '[1]', 0, '2026-12-26T08:00:00Z'), (2, 'b', '["policy:1"]', '[1]', 1, '2026-12-26T08:00:00Z')`);
const u = { input_tokens: 1500, output_tokens: 300, cache_read_input_tokens: 6000 }, res = id => JSON.stringify({ custom_id: id, result: { type: "succeeded", message: { model: O, usage: u, content: [{ type: "text", text: '{"m":[]}' }] } } });
await poll(db, { batches: { get: async () => ({ processing_status: "ended", results_url: "x" }), results: async () => res("r1") + "\n" + res("r2") } }, t); meter("2026-12-26", "Radar", O, 1, 2, 3000, 600, 12000, 0, 0, 0);
mine("2026-12-26", "group", N, 0, 1, 0, 3000, 200, 0, 0, 0, 0); meter("2026-12-26", "Radar", N, 0, 1, 3000, 200, 0, 0, 0, 0); // older = the meter only
const C = await costs(db, {}, t), J = id => C.jobs.find(j => j.id === id), all = raw.prepare("SELECT * FROM ai_use WHERE page = 'Radar'").all().reduce((n, r) => n + costOf(r), 0);
ok(J("read").today.n === 1 && J("read").today.u === 2 && J("policy").today.n === 1 && near(J("read").today.usd, J("policy").today.usd), "bulk answers are noted under their own job");
ok(near(C.sum.month, all) && near(C.jobs.reduce((n, j) => n + j.month.usd, 0) + C.sum.old.month.usd, all), "the jobs add up to the site's own meter, nothing twice");
ok(J("read").month.n === 396 && C.sum.old.month.n === 40 && C.split === "2026-12-26", "older days: bulk = reading, the rest stays together");
ok(C.base.days === 2 && Math.abs(C.base.read.n - 117.5) < 1e-6, "a usual day = whole days since 24 Dec, not today");
ok(C.nextQ === "2026-12-31" && C.nextGuide === "2026-12-28" && C.cos === 17 && C.policies === 408 && C.src.h === 60, "dates and counts");
ok(J("first").one === null && J("group").one > 0, "not run yet = no measured price");

let chromium; try { ({ chromium } = createRequire(import.meta.url)("playwright")); } catch { console.log("no browser here: page not checked"); process.exit(bad ? 1 : 0); }
const out = process.argv[2], root = new URL("../docs/", import.meta.url), feed = { cos: Array.from({ length: 17 }, (_, i) => ({ cid: i + 1, name: "Co " + i, place: "Pune", about: "Makes things", checked: t.toISOString(), moves: [], sig: [] })), events: [], money: { limit: 5 }, readToday: 0, waiting: 0, asking: 0, learn: {} };
const srv = createServer(async (q, r) => { const p = q.url.split("?")[0].slice(1); try { const f = await readFile(new URL(/\./.test(p) ? p : p + ".html", root)); r.writeHead(200, { "content-type": { html: "text/html", js: "text/javascript", svg: "image/svg+xml", json: "application/json", woff2: "font/woff2", png: "image/png" }[(/\.(\w+)$/.exec(p) || [, "html"])[1]] || "text/plain" }); r.end(f); } catch { r.writeHead(404); r.end(); } }).listen(0);
await new Promise(r => srv.on("listening", r)); const b = await chromium.launch();
for (const [w, h, theme] of [[1280, 900, "light"], [900, 800, "dark"], [1920, 1000, "dark"], [412, 900, "light"], [360, 740, "dark"], [320, 640, "light"]]) {
  const tag = `${w} ${theme}: `, c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 500, serviceWorkers: "block" }), p = await c.newPage(); p.setDefaultTimeout(5000); let err = "";
  p.on("pageerror", e => err += e.message); await c.route("https://api.mktflash.in/**", q => { const x = q.request().url(); return q.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, contentType: "application/json", body: JSON.stringify(/radar\/feed/.test(x) ? feed : /radar\/costs/.test(x) ? C : { ok: true }) }); });
  await c.addInitScript(t => { localStorage.setItem("adminKey", "x"); localStorage.setItem("theme:radar", t); localStorage.setItem("chatPane", "0"); }, theme);
  await p.goto(`http://localhost:${srv.address().port}/radar`); await p.click('.vt [data-id="costs"]'); await p.waitForSelector(".jt"); await p.waitForTimeout(400);
  const over = () => p.evaluate(() => { const bad = [...document.querySelectorAll("#view *,.vt *")].filter(e => e.getBoundingClientRect().right > innerWidth + 1 || e.scrollWidth > e.clientWidth + 2 && e.clientWidth && getComputedStyle(e).display !== "inline" && !e.closest(".dx,select,thead")).map(e => e.className || e.tagName); return [document.documentElement.scrollWidth - innerWidth, bad.slice(0, 4)]; });
  let o = await over(); ok(o[0] <= 0 && !o[1].length, tag + "nothing runs off or is cut " + JSON.stringify(o)); if (out) await p.screenshot({ path: `${out}/${w}.png`, fullPage: true });
  const plr = () => p.textContent("#plr"), base = await plr(); ok(/^≈ ₹[\d,]+ a month, ₹[\d,.]+ per company\./.test(base), tag + base);
  await p.click('[data-a="setup"][data-id="1"]'); const live = await plr(); ok(/more than the setup of today/.test(live), tag + live); await p.click('[data-a="setup"][data-id="2"]'); if (w === 1280) console.log("     " + await plr());
  ok(await p.locator('[data-pl="h"][data-i="1"]').isDisabled(), tag + "DeepSeek has no bulk choice"); await p.selectOption('[data-pl="r"][data-i="0"]', "claude-sonnet-5-5"); ok((await p.textContent("#view")).includes("28 weak ones"), tag + "what the test said stands under Sonnet"); await p.click('[data-a="setup"][data-id="0"]');
  await p.locator("#cn").fill("60"); if (w === 1280) console.log("     60: " + await plr()); await p.locator("#cn").fill("61"); if (w === 1280) console.log("     61: " + await plr());
  await p.click('[data-a="cday"] >> nth=0'); ok((await p.textContent(".dv")).startsWith("23 Dec"), tag + "a day on a tap"); await p.click('[data-a="cur"][data-id="usd"]'); ok(/\$/.test(await p.textContent(".ct")) && await p.evaluate(() => localStorage.radarCur) === "usd", tag + "dollars"); o = await over(); ok(o[0] <= 0 && !o[1].length, tag + "dollars fit " + JSON.stringify(o));
  await p.click('.vt [data-id="watch"]'); await p.waitForSelector("#rows"); await p.click('.vt [data-id="costs"]'); await p.waitForSelector(".jt"); await p.reload(); await p.waitForSelector(".jt"); ok(!err, tag + "no errors " + err); await c.close();
}
await b.close(); srv.close(); console.log(bad ? `\n${bad} FAILED` : "\nAll good"); process.exit(bad ? 1 : 0);
