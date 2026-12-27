// Console → AI costs: every page's sums per job (worker/aijobs.js, Radar's in worker/radar.js) on the real tables, every AI call
// names a job the Console knows, then the page itself in a browser at six sizes.
// node test/check-costs.mjs [folder for pictures]      (the page part needs Playwright: local, not in CI)
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import { readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { costs, radarSchema, poll } from "../worker/radar.js";
import { costOf, meterUse, meterBatch, useOf, testTable } from "../worker/aicost.js";
import { rowsOf, insert } from "../tools/ai-tests/save.mjs";
import { siteCosts, PAGES } from "../worker/aijobs.js";
import { apiClient } from "../worker/rate.js";
let bad = 0; const ok = (c, t) => { console.log((c ? "ok   " : "FAIL ") + t); if (!c) bad++; }, near = (a, b) => Math.abs(a - b) < 1e-6;

const raw = new DatabaseSync(":memory:"), db = { run: async s => raw.exec(s), all: async (s, ...p) => raw.prepare(s).all(...p), batch: async l => { for (const [s, p] of l) raw.prepare(s).run(...p); } };
await radarSchema(db);
const stmt = (s, p = []) => ({ bind: (...a) => stmt(s, a), all: async () => ({ results: raw.prepare(s).all(...p) }), run: async () => { raw.prepare(s).run(...p); return {}; }, first: async () => raw.prepare(s).get(...p) ?? null });
const D1 = { prepare: s => stmt(s), batch: async l => { for (const x of l) await x.run(); } };
await meterUse(D1, "x", "y", useOf(), false, 0); raw.exec("DELETE FROM ai_use"); // makes the table
const O = "claude-opus-5-5", N = "claude-sonnet-5-5", t = new Date("2026-12-26T09:00:00Z");
const meter = (...r) => raw.prepare(`INSERT INTO ai_use VALUES (${r.map(() => "?").join(",")})`).run(...r), mine = (...r) => raw.prepare(`INSERT INTO radar_use VALUES (${r.map(() => "?").join(",")}, 0)`).run(...r);
for (const [d, n] of [["2026-12-23", 160], ["2026-12-24", 145], ["2026-12-25", 90]]) { meter(d, "Radar", O, 1, n, n * 1500, n * 280, n * 6400, 0, n * 120, 0); meter(d, "Radar", N, 0, n * .8 | 0, n * 1900, n * 70, 0, 0, 0, 0); }
meter("2026-12-23", "Radar", O, 0, 40, 9e5, 5e4, 0, 0, 0, 30); 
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
ok(C.nextQ === "2027-01-07" && C.nextGuide === "2027-01-04" && C.cos === 17 && C.policies === 408 && C.src.h === 60, "dates and counts");
ok(J("first").one === null && J("group").one > 0, "not run yet = no measured price");

// ---- the other pages
const H = "claude-haiku-5-5", at = d => Date.parse(d + "T09:00:00Z"), say = (page, model, d, n, job, i, o, x = {}, bulk = false) => meterUse(D1, page, model, { i: 0, o: 0, cr: 0, cw5: 0, cw1: 0, ws: 0, ...x, ...(i ? { i: i * n } : {}), ...(o ? { o: o * n } : {}) }, bulk, n, at(d), job);
for (const [d, k] of [["2026-12-20", .3], ["2026-12-21", 1], ["2026-12-22", 1], ["2026-12-23", 1.1], ["2026-12-24", 1.2], ["2026-12-25", .8]]) { const N0 = x => Math.round(x * k);
  await say("Live feed", O, d, N0(600), null, 60, 45, { cr: 6500 * N0(600) }); await say("Live feed", H, d, N0(2200), null, 90, 60, { cr: 3000 * N0(2200), ws: N0(9) }); await say("Live feed", N, d, N0(18), null, 2600, 260, { ws: 3 });
  await say("Insights", O, d, N0(380), null, 1100, 44, { cr: 1100 * N0(380) }, true); await say("Insights", N, d, N0(120), null, 1700, 250, {}, true); await say("Insights", H, d, N0(170), null, 1500, 90, { ws: 6 }); await say("PIB", H, d, N0(90), null, 1900, 120); await say("Signals", H, d, 3, null, 3500, 60); await say("X posts", O, d, 4, null, 1500, 80); if (d < "2026-12-25") await say("Paper", H, d, 12, null, 5000, 900, {}, true); }
await say("Signals", N, "2026-12-20", 1, null, 3000, 1800);
// today: jobs named by the calls themselves, through the real client
const realFetch = globalThis.fetch, uso = { input_tokens: 70, output_tokens: 45, cache_read_input_tokens: 6500 }; let ask = null;
globalThis.fetch = async (u, x) => { if (x?.body) ask = JSON.parse(x.body); return new Response(/results/.test(u) ? [["s_1", O], ["s_2", O], ["b_1", N]].map(([id, model]) => JSON.stringify({ custom_id: id, result: { type: "succeeded", message: { model, usage: uso } } })).join("\n") : JSON.stringify({ model: ask.model, usage: uso, content: [] })); };
const today = new Date().toISOString(), realNow = Date.now; Date.now = () => t.getTime();
const live = apiClient("k", "http://ai", { db: D1, page: "Live feed" }), ins = apiClient("k", "http://ai", { db: D1, page: "Insights" });
for (let i = 0; i < 300; i++) await live.messages.create({ model: H }, { job: "screen" }); for (let i = 0; i < 160; i++) await live.messages.create({ model: O }, { job: "rate", timeout: 5e3 }); for (let i = 0; i < 90; i++) await live.messages.create({ model: H }, { job: "group" }); for (let i = 0; i < 5; i++) await live.messages.create({ model: N }, { job: "red" });
await ins.messages.create({ model: H }, { job: "sift", units: 38 }); await ins.batches.results("http://ai/results"); await new Promise(r => setTimeout(r, 30));
ok(!("job" in ask) && !("units" in ask), "the job's name never goes to Anthropic"); Date.now = realNow; globalThis.fetch = realFetch;
const S = await siteCosts(D1, {}, t), P = id => S.pages.find(p => p.id === id), JJ = (p, id) => P(p).jobs.find(j => j.id === id), every = raw.prepare("SELECT * FROM ai_use").all(), money = f => every.filter(f).reduce((n, r) => n + costOf(r), 0);
ok(near(S.sum.month, money(() => true)) && near(S.pages.reduce((n, p) => n + p.month, 0) + S.radar.sum.month, S.sum.month), "the pages add up to the whole bill");
ok(S.pages.every(p => near(p.jobs.reduce((n, j) => n + j.month.usd, 0) + p.old.month.usd, p.month) && near(p.month, money(r => r.page === p.page)) && near(p.days.reduce((n, d) => n + Object.entries(d).reduce((a, [k, v]) => a + (k === "d" ? 0 : v), 0), 0), p.month)), "on every page the jobs add up to the page, and so do the days");
ok(JJ("live", "screen").today.n === 300 && JJ("live", "rate").today.n === 160 && JJ("live", "group").today.n === 90 && JJ("live", "red").today.n === 5 && JJ("live", "screen").at === t.getTime(), "direct answers are counted under their own job, with the time of the last one");
ok(JJ("insights", "score").today.n === 2 && JJ("insights", "points").today.n === 1 && JJ("insights", "sift").today.u === 38, "bulk answers too, and how many titles one call took");
ok(JJ("live", "rate").month.n === 160 + 3240 && P("live").old.month.n > 1e4 && P("live").split === "2026-12-26" && JJ("pib", "judge").month.n === 0 && P("pib").old.month.n > 0, "older days: told apart by model where that is certain, else kept together");
ok(P("live").whole === 1 && P("insights").whole === 4 && P("live").apart === 0 && near(P("live").usual, money(r => r.page === "Live feed" && r.day === "2026-12-25") * 30.4), "a usual month = whole days of today's setup only");
ok(P("gone:Paper").gone && P("gone:Paper").month > 0, "a page that was taken off still counts");
const S2 = await siteCosts(D1, {}, new Date("2026-12-27T09:00:00Z")), j2 = S2.pages.find(p => p.id === "live"); ok(j2.apart === 0 && j2.whole === 2, "the day of the split isn't a whole day per job");
await say("Live feed", O, "2026-12-27", 600, "rate", 60, 45); const S3 = await siteCosts(D1, {}, new Date("2026-12-28T09:00:00Z")), j3 = S3.pages.find(p => p.id === "live"); ok(j3.apart === 1 && j3.jobs.find(j => j.id === "rate").base.n === 600, "the calculator has its first whole day the day after"); raw.exec("DELETE FROM ai_use WHERE day = '2026-12-27'; DELETE FROM ai_job WHERE day = '2026-12-27'");
// every AI call in the Worker names a job, and the Console has words for each
const words = await readFile(new URL("../docs/console-costs.js", import.meta.url), "utf8"), ids = new Set(PAGES({}).flatMap(p => p.jobs.map(j => j.id))), used = new Set(); let blind = [];
for (const f of (await readdir(new URL("../worker/", import.meta.url))).filter(f => /\.js$/.test(f) && f !== "radar.js")) { const x = await readFile(new URL("../worker/" + f, import.meta.url), "utf8"), n = x.split("client.messages.create(").length - 1, l = [...x.matchAll(/\bjob: (?:short \? "short" : )?"(\w+)"/g)]; for (const m of l) used.add(m[1]); if (f === "rate.js") used.add("short"); if (f === "aicost.js") used.add("points").add("whole"); if (n && !l.length || n > l.length + (f === "rate.js" ? 2 : 0)) blind.push(f + " " + n + "/" + l.length); }
ok(!blind.length && [...used].every(j => ids.has(j)) && [...ids].every(j => used.has(j) && new RegExp(`\\b${j}: \\["`).test(words)), "every AI call has a job, every job has its words " + blind);

// ---- test runs: counted on the way (tools/ai-tests/meter.mjs), stored, and shown apart from the site
const tf = `${tmpdir()}/ai-test-${process.pid}.jsonl`, use = { input_tokens: 1000, output_tokens: 100, cache_read_input_tokens: 5000, server_tool_use: { web_search_requests: 1 } }; process.env.AI_TEST_USE = tf;
globalThis.fetch = async (u, x) => new Response(/results$/.test(u) ? [1, 2].map(i => JSON.stringify({ custom_id: "a" + i, result: { type: "succeeded", message: { model: O, usage: use } } })).join("\n") : /batches$/.test(u) ? '{"id":"mine"}' : /example/.test(u) ? "plain" : JSON.stringify({ model: H, usage: use, content: [{ type: "text", text: "hi" }] }), { status: /broken/.test(x?.body || "") ? 500 : 200 });
await import("../tools/ai-tests/meter.mjs"); const A = "https://api.anthropic.com/v1/messages", post = b => ({ method: "POST", body: b });
ok((await (await fetch(A, post("{}"))).json()).content[0].text === "hi" && (await fetch(A, post("broken"))).status === 500 && await (await fetch("https://example.com")).text() === "plain", "a test gets its answers as before");
await fetch(A + "/batches", post("{}")); for (const id of ["mine", "mine", "site"]) await (await fetch(`${A}/batches/${id}/results`)).text();
globalThis.fetch = realFetch; const rows = rowsOf(await readFile(tf, "utf8"), { run: "1.1", test: "off-test", note: "", at: at("2026-12-26") }), R1 = m => rows.find(r => r.model === m); await rm(tf);
ok(rows.length === 2 && R1(H).n === 1 && R1(H).ws === 1 && R1(H).batch === 0 && R1(O).n === 2 && R1(O).batch === 1 && R1(O).i === 2000 && R1(O).day === "2026-12-26", "every answer once, bulk ones too, the site's own bulk answers never");
const store = async r => { const q = insert(r); await D1.prepare(q.sql).bind(...q.params).run(); }; await D1.prepare(testTable).run(); for (const r of rows) await store(r); for (const r of rows) await store(r);
await store({ ...R1(O), run: "2.1", test: "radar-models", model: O + "," + N, at: at("2026-12-25"), day: "2026-12-25", n: 0, usd: 2.815 }); for (let i = 0; i < 18; i++) await store({ ...R1(H), run: "3." + i, test: i ? "why-no-summary" : "new-<b>one", at: at("2026-12-22") + i, day: "2026-12-22", n: 0, usd: .05, est: 1 });
const S4 = await siteCosts(D1, {}, t), Z = S4.tests, cost1 = rows.reduce((n, r) => n + costOf(r), 0);
ok(near(Z.today, cost1) && near(Z.yesterday, 2.815) && near(Z.month, cost1 + 2.815 + .9) && Z.runs.length === 20 && Z.runs[0].n === 3 && Z.runs[1].models.length === 2 && near(S4.sum.month, S.sum.month) && near(S4.pages.find(p => p.id === "live").usual, P("live").usual), "test runs are summed per run, saving twice counts once, the site's own figures stay the same");
const yml = await readFile(new URL("../.github/workflows/important-ai.yml", import.meta.url), "utf8"), names = [...new Set([...yml.matchAll(/if \[ "\$\{\{ inputs\.models \}\}" = "([\w-]+)"/g)].map(m => m[1]))], flows = []; for (const f of await readdir(new URL("../.github/workflows/", import.meta.url))) { const x = await readFile(new URL("../.github/workflows/" + f, import.meta.url), "utf8"); if (/secrets\.ANTHROPIC_API_KEY/.test(x) && !(/ai-tests\/meter\.mjs/.test(x) && /ai-tests\/save\.mjs/.test(x))) flows.push(f); }
const mute = names.filter(n => !words.includes(`"${n}": ["`)); ok(names.length > 25 && !mute.length && !flows.length, "every test has its words in the Console, every workflow with the AI key counts its cost " + mute + flows);

let chromium; try { ({ chromium } = createRequire(import.meta.url)("playwright")); } catch { console.log("no browser here: page not checked"); process.exit(bad ? 1 : 0); }
const out = process.argv[2], root = new URL("../docs/", import.meta.url);
const later = structuredClone(S4); for (const id of ["live", "insights"]) { const p = later.pages.find(p => p.id === id); p.apart = 2; p.jobs.forEach(j => j.base = { n: 500, i: 5e4, o: 3e4, cr: 3e6, cw5: 0, cw1: 2e4, ws: 0 }); }
const srv = createServer(async (q, r) => { const p = q.url.split("?")[0].slice(1); try { const f = await readFile(new URL(/\./.test(p) ? p : p + ".html", root)); r.writeHead(200, { "content-type": { html: "text/html", js: "text/javascript", svg: "image/svg+xml", json: "application/json", woff2: "font/woff2", png: "image/png" }[(/\.(\w+)$/.exec(p) || [, "html"])[1]] || "text/plain" }); r.end(f); } catch { r.writeHead(404); r.end(); } }).listen(0);
await new Promise(r => srv.on("listening", r)); const b = await chromium.launch();
for (const [w, h, theme] of [[1280, 900, "light"], [900, 800, "dark"], [1920, 1000, "dark"], [412, 900, "light"], [360, 740, "dark"], [320, 640, "light"]]) {
  const tag = `${w} ${theme}: `, c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 500, serviceWorkers: "block" }), p = await c.newPage(); p.setDefaultTimeout(5000); let err = "", ans = S4;
  p.on("pageerror", e => err += e.message); p.on("console", m => { if (m.type() === "error" && !/Failed to load/.test(m.text())) err += m.text(); });
  await c.route("https://api.mktflash.in/**", q => q.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, contentType: "application/json", body: JSON.stringify(/ai\/costs/.test(q.request().url()) ? ans : { rows: [], counts: {}, msgs: [], reported: [], mutes: [] }) }));
  await c.addInitScript(t => { localStorage.setItem("adminKey", "x"); localStorage.setItem("theme:console", t); }, theme);
  await p.goto(`http://localhost:${srv.address().port}/console`); await p.evaluate(() => go("cost")); await p.waitForSelector(".a-p"); await p.waitForTimeout(300);
  const over = () => p.evaluate(() => { const box = document.querySelector("#app").getBoundingClientRect(), bad = [...document.querySelectorAll(".aic *")].filter(e => !e.closest(".a-tabs") && (e.getBoundingClientRect().right > box.right + 1 || e.scrollWidth > e.clientWidth + 2 && e.clientWidth && getComputedStyle(e).display !== "inline" && !e.closest(".a-x,select,thead"))).map(e => (e.className || e.tagName) + ":" + e.textContent.slice(0, 20)); return [document.documentElement.scrollWidth - innerWidth, bad.slice(0, 4)]; });
  const fits = async t => { const o = await over(); ok(o[0] <= 0 && !o[1].length, tag + t + " fits " + JSON.stringify(o)); };
  const open = async id => { await p.click(`.a-tabs [data-ct="${id}"]`); await p.waitForTimeout(80); await fits(id); if (out) await p.screenshot({ path: `${out}/${w}-${id}.png`, fullPage: true }); };
  for (const id of ["all", "live", "insights", "pib", "signals", "x", "tests", "radar"]) await open(id);
  await p.click('.a-tabs [data-ct="all"]'); ok(/of it test runs/.test(await p.textContent(".a-t")), tag + "All pages says how much was tests"); await p.click('.go[data-ct="tests"]'); const rowsN = () => p.locator(".a-p tbody tr").count(), txt = await p.textContent(".aic");
  ok(await rowsN() === 15 && /Which model for Radar/.test(txt) && /Dearest this month/.test(txt) && txt.includes("Sport and politics off the feed") && /≈ ₹/.test(txt), tag + "Test Runs lists the newest 15 in plain words"); await p.click("[data-cx]"); ok(await rowsN() === 20 && (await p.textContent(".aic")).includes("new-<b>one"), tag + "and all of them on a tap, an unknown name as it is"); await fits("all tests"); await p.click('.a-tabs [data-ct="radar"]');
  const plr = () => p.textContent("#aOut"), base = await plr(); ok(/^≈ ₹[\d,]+ a month, ₹[\d,.]+ per company\./.test(base), tag + base);
  await p.click('[data-cs="1"]'); ok(/more than the setup of today/.test(await plr()), tag + "Radar live costs more"); ok(await p.locator('[data-cp="h"][data-i="1"]').isEnabled(), tag + "speed can be chosen"); await p.click('[data-cs="2"]'); ok(await p.locator('[data-cp="h"][data-i="1"]').isDisabled(), tag + "DeepSeek has no bulk choice");
  await p.selectOption('[data-cp="r"][data-i="0"]', "claude-sonnet-5-5"); ok((await p.textContent(".aic")).includes("28 weak ones"), tag + "what the test said stands under Sonnet"); await p.locator("#aCos").fill("61"); ok((await p.textContent("#aCosN")) === "61", tag + "number of companies");
  await p.click('[data-cd] >> nth=0'); ok(/^2\d Dec/.test(await p.textContent(".a-v")), tag + "a day on a tap"); await p.click('[data-cc="usd"]'); ok(/\$/.test(await p.textContent(".a-t")), tag + "dollars"); await fits("dollars");
  ans = later; await p.click("#refresh"); await p.waitForTimeout(150); await open("live"); ok(await p.locator('[data-cp="rate"][data-i="1"]').isDisabled(), tag + "live feed: nothing in bulk, readers wait"); await p.click('[data-cs="1"]'); ok(/less than the setup of today/.test(await plr()) && (await p.textContent(".aic")).includes("207 Important"), tag + "live feed on Sonnet: " + await plr());
  await open("insights"); ok(await p.locator('[data-cp="score"][data-i="1"]').isEnabled(), tag + "Insights can go either way"); await p.click('[data-ct="all"]'); await p.click('.go[data-ct="pib"]'); ok(await p.locator('.a-tabs [aria-pressed=true]').textContent() === "PIB", tag + "a page opens from the list");
  ans = { ...S4, radar: { error: "no such table" } }; await p.click("#refresh"); await p.waitForTimeout(150); await p.click('.a-tabs [data-ct="all"]'); await fits("without Radar"); await p.click('.a-tabs [data-ct="radar"]'); ok((await p.textContent(".aic")).includes("can't be loaded"), tag + "Radar missing is said"); ok(!err, tag + "no errors " + err);
  if (w === 1280) { await p.goto(`http://localhost:${srv.address().port}/radar`); await p.waitForTimeout(500); ok(!(await p.locator('.vt [data-id="costs"]').count()), "no Costs tab on Radar"); }
  await c.close();
}
await b.close(); srv.close(); console.log(bad ? `\n${bad} FAILED` : "\nAll good"); process.exit(bad ? 1 : 0);
