// Console → Limits (worker/limits.js, docs/console-limits.js): the rows on a real table, stand-ins for Cloudflare, GitHub and
// the registries, warnings, what the owner types in. With "page": the page in a browser at six sizes (needs Playwright, local).
// node test/check-limits.mjs [page] [folder for pictures]
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { limitRows, readOutside, noteChanges, limitNote, limitsProblem, limitsAnswer, saveOwn, refusal, noteRefusal, noteSpeed, planMonth, endRow, limitsReset, limitKeys, keepSpending } from "../worker/limits.js";
import { meterUse } from "../worker/aicost.js";
import { apiClient } from "../worker/rate.js";
let bad = 0; const ok = (c, t) => { console.log((c ? "ok   " : "FAIL ") + t); if (!c) bad++; };
const raw = new DatabaseSync(":memory:"), stmt = (s, p = []) => ({ bind: (...a) => stmt(s, a), all: async () => ({ results: raw.prepare(s).all(...p) }), run: async () => { raw.prepare(s).run(...p); return {}; }, first: async () => raw.prepare(s).get(...p) ?? null });
const db = { prepare: s => stmt(s), batch: async l => { for (const x of l) await x.run(); } };
raw.exec("CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT); CREATE TABLE sync (k TEXT, created INTEGER); CREATE TABLE radar_use (at INTEGER)");
const O = "claude-opus-5-5", now = Date.parse("2026-12-26T09:00:00Z"), use = (d, page, dollars) => meterUse(db, page, O, { i: dollars * 25e4, o: 0, cr: 0, cw5: 0, cw1: 0, ws: 0 }, false, 1, Date.parse(d), page === "Radar" ? null : "rate");
for (const d of ["2026-12-23", "2026-12-24", "2026-12-25"]) { await use(d + "T09:00:00Z", "Live feed", 4); await use(d + "T09:00:00Z", "Radar", 1); }
await use("2026-12-26T05:00:00Z", "Live feed", 2); raw.exec(`INSERT INTO radar_use VALUES (${now - 6e4})`);
raw.prepare("INSERT INTO meta VALUES (?, ?)").run("reads_ai_2026-12-26", "480");

// stand-ins for the outside
let bill = null, hard = false, web = 200, cfDown = false, plan = true; const asked = [];
const cfAnswer = () => ({ data: { viewer: { accounts: [{ w: [{ sum: { requests: 9.1e6, cpuTimeUs: 1.5e9 } }], i: [{ sum: { requests: 1.2e6 } }], p: [{ sum: { duration: 230e3, inboundWebsocketMsgCount: 2e6, rowsRead: 8e7, rowsWritten: 3e5 } }], d: [{ sum: { rowsRead: 3.4e8, rowsWritten: 1e6 } }],
  r: [{ dimensions: { actionType: "PutObject" }, sum: { requests: 8 } }, { dimensions: { actionType: "GetObject" }, sum: { requests: 28 } }, { dimensions: { actionType: "HeadBucket" }, sum: { requests: 2 } }] }] } } });
const realFetch = globalThis.fetch, J = (o, s = 200, h = {}) => new Response(JSON.stringify(o), { status: s, headers: h });
globalThis.fetch = async (u, x) => { u = String(u); asked.push([u, x]);
  if (u.includes("tokens/verify")) return cfDown ? J({ errors: [{ message: "Invalid API Token" }] }, 401) : J({ result: { status: "active", expires_on: "2027-01-10T00:00:00Z" } });
  if (u.includes("/subscriptions")) return plan ? J({ result: [{ rate_plan: { public_name: "Workers Paid" }, state: "Paid", current_period_start: "2026-12-16T00:00:00Z", current_period_end: "2027-01-16T00:00:00Z", price: 5, currency: "USD" }] }) : J({ errors: [{ message: "Authentication error" }] }, 403);
  if (u.includes("/billable-usage")) return bill ? J({ result: bill }) : J({ errors: [{ message: "no" }] }, 403);
  if (u.includes("/spend-policies")) return bill ? J({ result: [{ product_id: "workers", action: "usage_block", threshold_cents: 5000, enabled: hard }] }) : J({ errors: [] }, 403);
  if (u.includes("/graphql")) return J(cfAnswer());
  if (u.includes("billing/usage")) return J({ usageItems: [{ product: "Actions", sku: "actions_linux", unitType: "minutes", grossQuantity: 4399, netAmount: 0 }, { product: "Actions", sku: "actions_storage", unitType: "GigabyteHours", grossQuantity: 9 }] }, 200, { "github-authentication-token-expiration": "2027-12-25 08:00:00 UTC" });
  if (u.includes("api.github.com/repos")) return J({ private: false });
  if (u.includes("mktflash.in/versions")) return J({}, web);
  if (u.includes("rdap.nixi")) return J({ events: [{ eventAction: "expiration", eventDate: "2029-12-16T14:51:13Z" }], status: ["client transfer prohibited"] });
  if (u.includes("rdap.veri")) return J({ events: [{ eventAction: "expiration", eventDate: "2027-12-21T07:07:12Z" }], status: [] });
  return J({ error: "?" }, 404); };
const env = { CF_READ_TOKEN: "secret-cf", CF_ACCOUNT_ID: "acc", GITHUB_READ_TOKEN: "secret-gh", RADAR_ANTHROPIC_KEY: "r", TURNSTILE_SECRET: "t" };
const parts = { rater: { today: { n: 1000, nt: 2500, nw: 60, nl: 1300 }, caps: { rate: 2500, tag: 3000, group: 1500, sum: 80, short: 400, search: 60, line: 4000 } }, push: { devices: 12, today: { sent: 40, failed: 1 } }, health: { feeds: 91, failingNow: ["Mint whole site (5 min)"], problems: [] }, x: { connected: true, user: "mktFlashfeed", today: 3, max: 50, usd: 0.015 }, dbBytes: 58e6, backups: { bytes: 9e6, at: now - 6e7, problem: null }, radar: { used: 1.2, max: 5 }, caps: { reads: 600, sift: 2000, syncDay: 2000, syncFull: 3e9 } };
const rows = async (e = env, t = now, p = parts) => { const l = await limitRows(db, e, p, t); return id => id ? l.find(r => r.id === id) : l; };

let R = await rows({});
ok(["cf:all", "gh:min", "dom:mktflash.in", "claude:credit"].every(id => R(id).s === "wait") && !R().some(r => r.s === "out" && !r.id.startsWith("cap:")), "without keys: says it can't be read yet, never that something is wrong");
await readOutside(db, env, { now, xCredit: async () => ({ total: 9.5 }) }); R = await rows();
ok(R("cf:req").used === 9.1e6 && R("cf:req").s === "low" && /\$/.test(R("cf:req").text) && R("cf:cpu").used === 1.5e6 && R("cf:cpu").s === "ok", "Cloudflare: requests and computing time in milliseconds, warns when the month won't be enough");
ok(R("cf:doReq").used === 1.3e6 && R("cf:doReq").s === "low" && /used up/.test(R("cf:doReq").text) && R("cf:r2a").used === 8 && R("cf:r2b").used === 30, "Cloudflare: live messages count 20 to 1; over the included amount = costs extra, not stopped");
ok(R("cf:plan:Workers Paid").s === "ok" && /16 Jan 2027/.test(R("cf:plan:Workers Paid").text) && R("cf:key").s === "low", "Cloudflare: plan with its renewal date; a key that ends within 30 days is said");
ok(R("gh:min").used === 4399 && R("gh:min").s === "ok" && !R("gh:min").max && R("gh:key").end === "2027-12-25T08:00:00.000Z", "GitHub: minutes without storage, no limit while the project is public");
ok(R("dom:mktflash.in").s === "ok" && /2029/.test(R("dom:mktflash.in").text) && R("dom:mktflash.com").s === "ok", "domains: end dates from the registries");
ok(R("x:credit").left === 9.5 && /633/.test(R("x:credit").text) && R("web:up").s === "ok", "X credit and the website");
ok(R("cap:search").s === "out" && R("cap:tag").s === "low" && !R("cap:tag").bell && R("cap:reads").s === "low" && R("cap:reads").used === 480 && R("cap:rate").s === "ok", "our own daily limits");
ok(!JSON.stringify(await limitsAnswer(db, env, parts, now)).includes("secret-"), "no key is ever sent to the page");
ok(!/secret-|\d{4}/.test(JSON.stringify(await limitKeys(db, env))) && (await limitKeys(db, {})).cloudflare === "missing", "the open status says only whether each key works");

const n0 = asked.length; await readOutside(db, env, { now: now + 6e5 }); ok(asked.length === n0, "asked again only after an hour");
cfDown = true; web = 503; for (let i = 1; i <= 3; i++) await readOutside(db, env, { now: now + 36e5 + i * 6e5 }); R = await rows(env, now + 36e5 + 18e5);
ok(R("cf:req").used === 9.1e6 && R("web:up").s === "out", "a service that doesn't answer: last numbers stay; the website is down after three tries");
R = await rows(env, now + 26 * 36e5 + 18e5); ok(R("cf:key").s === "low" && /Invalid API Token/.test(R("cf:key").text), "a reading that fails for a day is said, with the reason");
cfDown = false; web = 200; plan = false; await readOutside(db, env, { now: now + 72e5 }); R = await rows(env, now + 72e5); ok(R("web:up").s === "ok" && R("cf:req").s === "low" && !R("cf:plan:Workers Paid"), "back again; without billing rights the month still starts on the 16th");
ok(planMonth(Date.parse("2027-01-03T00:00:00Z")).from === Date.UTC(2026, 11, 16) && planMonth(Date.parse("2026-12-16T00:00:00Z")).to === Date.UTC(2027, 0, 16), "the plan's month");

// Our own database failing is never the website's fault (28 Dec)
{ const t = now + 96e5, flaky = n => { let left = n; return { prepare: q => { const s = db.prepare(q); return { ...s, bind: (...p) => Object.assign(s.bind(...p), { q, p }), all: (...a) => s.all(...a), run: (...a) => s.run(...a) }; },
    batch: l => l[0]?.p?.[0] === "web" && left-- > 0 ? Promise.reject(new Error("D1_ERROR: Network connection lost.")) : db.batch(l) }; };
  await readOutside(flaky(1), env, { now: t, force: true }); R = await rows(env, t); ok(R("web:up").s === "ok" && R("cf:dbup").s === "ok", "a save that fails once is tried again, nothing is shown");
  for (let i = 1; i <= 3; i++) { await readOutside(flaky(9), env, { now: t + i * 6e5, force: true }); R = await rows(env, t + i * 6e5); if (i === 1) ok(R("cf:dbup").s === "low" && !R("cf:dbup").bell && /Network connection lost/.test(R("cf:dbup").text), "database trouble has its own row"); }
  ok(R("web:up").s === "ok" && R("cf:dbup").s === "out" && R("cf:dbup").bell && !R("cf:dbup").stop, "three times in a row: the database is marked, the website never");
  await readOutside(db, env, { now: t + 24e5, force: true, xCredit: async () => { throw new Error("D1_ERROR: Network connection lost."); } }); R = await rows(env, t + 24e5); ok(R("cf:dbup").s === "low" || R("cf:dbup").s === "out", "X's login not readable from our database = the database, not X");
  await readOutside(db, env, { now: t + 30e5, force: true, xCredit: async () => ({ total: 9.5 }) }); R = await rows(env, t + 30e5); ok(R("cf:dbup").s === "ok" && R("web:up").s === "ok", "and it clears by itself"); }

// Claude
await saveOwn(db, { do: "credit", usd: "50" }, now); await use("2026-12-26T09:30:00Z", "Live feed", 3); await use("2026-12-27T09:30:00Z", "Radar", 7); R = await rows(env, now + DAY());
ok(Math.abs(R("claude:credit").left - 40) < 1e-6 && R("claude:credit").s === "ok", "credit: only what was spent after it was typed in is taken off"); function DAY() { return 864e5; }
await saveOwn(db, { do: "credit", usd: "20" }, now + 864e5); R = await rows(env, now + 864e5 + 1); ok(R("claude:credit").s === "low", "credit for less than a week = low");
ok((await saveOwn(db, { do: "credit", usd: "abc" })).error && (await saveOwn(db, { do: "date", name: "x", end: "soon" })).error && (await saveOwn(db, { do: "nope" })).error, "nonsense is refused");
ok(refusal(400, "Your credit balance is too low to access the Anthropic API") === "credit" && refusal(400, "You have reached your specified API usage limits") === "spend" && refusal(401, "invalid x-api-key") === "key" && refusal(400, "max_tokens: bad") === null && refusal(529, "Overloaded") === null, "why Claude refused");
raw.exec("UPDATE ai_job SET at = 5"); // the days above are made up
const mock = globalThis.fetch; let good = false;
globalThis.fetch = async () => good ? J({ model: O, usage: { input_tokens: 1 }, content: [] }, 200, { "anthropic-ratelimit-requests-limit": "1000", "anthropic-ratelimit-requests-remaining": "400" }) : J({ error: { message: "Your credit balance is too low to access the Anthropic API." } }, 400);
const cl = apiClient("k", "http://ai", { db, page: "Live feed" }), wait = () => new Promise(r => setTimeout(r, 40)); let said = ""; await cl.messages.create({ model: O }, { job: "rate" }).catch(e => { said = e.message; }); await wait();
let l = await limitRows(db, env, parts, Date.now()), c = l.find(r => r.id === "claude:site"); ok(/credit balance/.test(said) && c.s === "out" && /credit is used up/.test(c.text) && l.find(r => r.id === "claude:radar").s === "ok", "a refused call shows at once, for that key only, and the caller still gets its error");
await noteChanges(db, [], now); let say = await noteChanges(db, l); ok(say.some(r => r.id === "claude:site") && /Stopped: Site's key works|limits need a look/.test(limitNote(say).title) && /Claude/.test(await limitsProblem(db)), "phones and /health hear it");
ok(!(await noteChanges(db, l)).length, "said once, not every ten minutes");
good = true; await new Promise(r => setTimeout(r, 5)); await cl.messages.create({ model: O }, { job: "rate" }); await wait(); l = await limitRows(db, env, parts, Date.now()); say = await noteChanges(db, l);
ok(l.find(r => r.id === "claude:site").s === "ok" && say.some(r => r.id === "claude:site" && r.s === "ok") && /^Works again/.test(limitNote(say.filter(r => r.id === "claude:site")).title) && !await limitsProblem(db), "the next good answer clears it by itself, and says so");
const sp = l.find(r => r.id === "claude:speed:site"); ok(sp?.used === 600 && sp.max === 1000, "speed limit from the answer itself");
globalThis.fetch = mock;

// dates
await saveOwn(db, { do: "date", name: "Claude Max", end: "2027-01-05", note: "Building stops" }, now); let id = (await limitsAnswer(db, env, parts, now)).own.dates[0].id; R = await rows(); ok(R("own:" + id).s === "low" && /in 10 days/.test(R("own:" + id).text), "a typed date: warned 30 days before");
await saveOwn(db, { do: "date", id, name: "Claude Max", end: "2027-06-05" }, now); R = await rows(); ok(R("own:" + id).s === "ok" && R("own:" + id).name === "Claude Max", "changed in place"); ok(endRow({}, "2026-12-01", now, "gone").s === "out", "past = ended");
// spending: a warning near a limit typed in for GitHub or X
cfDown = false; plan = true; await readOutside(db, env, { now, force: true, xCredit: async () => ({ total: 9.5 }) }); parts.x.month = 20; parts.radar = { used: 1, max: 5 };
const spend = async (t = now) => { const a = (await limitsAnswer(db, env, parts, t)).spend; return id => id ? a.rows.find(r => r.id === id) : a; }; let Z = await spend();
ok(Math.abs(Z("claude").so - 17) < 1e-3 && Math.abs(Z("radar").so - 10) < 1e-6 && Z("claude").month > 30 && Z("claude").month < 40, "spending: Claude from every answer, the rest of the month at the usual pace " + [Z("claude").so, Z("radar").so, Z("claude").month]);
ok(Math.abs(Z("cf").so - 5.045) < 1e-6 && Z("cf").month > 5.5 && !Z("cf").caps.some(c => /hard/.test(c.t)) && Z("cf").caps.some(c => c.t === "Email at $10"), "spending: Cloudflare's plan + our sum of the extra; nothing said about hard stops when they can't be read");
bill = [{ BilledCost: 0.11, ServiceName: "Durable Objects" }, { BilledCost: "0.02" }]; await readOutside(db, env, { now, force: true }); Z = await spend(); ok(Math.abs(Z("cf").so - 5.13) < 1e-6 && Z("cf").caps[0].t === "No hard stop set: extra use is charged", "spending: Cloudflare's own bill wins; no hard stop is said");
hard = true; await readOutside(db, env, { now, force: true }); Z = await spend(); ok(Z("cf").caps[0].t === "Stops the Worker at $50", "spending: a hard stop set there shows"); hard = false; await readOutside(db, env, { now, force: true });
ok(Z("gh").so === 0 && /\$14\.39 once/.test(Z("gh").text) && Math.abs(Z("x").so - 0.3) < 1e-9 && Z("dom:mktflash.in").ask, "spending: GitHub free now and its price once private, X by posts, domains ask for their price");
await saveOwn(db, { do: "date", name: "mktflash.in", amt: "2790", every: "36" }, now); await saveOwn(db, { do: "date", name: "Claude plan", amt: "20", cur: "$", every: "1", end: "2027-05-01" }, now + 1); Z = await spend();
ok(!Z("dom:mktflash.in") && Math.abs(Z().rows.find(r => r.name === "mktflash.in").so - 2790 / 93 / 36) < 1e-6 && Z().rows.find(r => r.name === "Claude plan").so === 20 && (await limitRows(db, env, parts, now)).filter(r => /mktflash\.in/.test(r.name)).length === 1, "spending: typed prices spread per month; a price without a date adds no end-date row");
await saveOwn(db, { do: "months", site: "", radar: "", cfAlert: "", cfBank: "5", gh: "0", x: "" }, now); Z = await spend(); R = await rows(); ok(R("cf:bank").s === "low" && Z("gh").caps[0].t === "Stops at $0 a month" && !Z("cf").caps.some(c => /Email/.test(c.t)), "typed limits: the bank's limit warns before a bill is refused; $0 is a real budget, empty is none");
await saveOwn(db, { do: "months", cfBank: "5", gh: "0", x: "0.35" }, now); R = await rows(); ok(R("x:cap").s === "low" && !R("gh:cap"), "a limit typed in for X warns near it; a $0 budget with nothing spent does not"); await keepSpending(db, parts, now); const jan = Date.parse("2027-01-05T09:00:00Z"); await keepSpending(db, parts, jan); let past = (await spend(jan))().past; ok(past.length === 1 && past[0].m === "2026-12" && Math.abs(past[0].v.claude - 17) < 0.01 && past[0].v.cf >= 5.13 && past[0].v.fixed > 20, "finished months stay; Cloudflare's month counts where it started");
const src = await readFile(new URL("../worker/worker.js", import.meta.url), "utf8"); ok(/minute % 10 === 1\)\s*\n\s*ctx\.waitUntil\(limitsTick/.test(src) && src.indexOf('auth !== "ok"') < src.indexOf('"/ai/limits"'), "on the timer, and behind the master key");

if (process.argv[2] === "page") {
  const { createRequire } = await import("node:module"), { createServer } = await import("node:http"); const { chromium } = createRequire(import.meta.url)("playwright");
  const dir = process.argv[3]; let ans = await limitsAnswer(db, env, parts, now); ans.spend.past = [{ m: "2026-11", v: { claude: 118.4, radar: 41, cf: 5.2, fixed: 21 } }]; const posts = []; globalThis.fetch = realFetch;
  ans.rows = ans.rows.map(r => r.id === "own:dog" ? { ...r, s: "ok" } : r); const rowsX = ans.rows.map(r => r.id === "claude:site" ? { ...r, s: "out", text: "Refused: the credit is used up, since 13:20 IST", since: now } : r); ans = { ...ans, rows: rowsX, keys: { cf: false, gh: false, x: true } };
  const srv = createServer(async (q, a) => { let p = new URL(q.url, "http://x").pathname; if (p === "/console") p = "/console.html"; try { const b = await readFile(new URL("../docs" + p, import.meta.url)); a.setHeader("Content-Type", p.endsWith("js") ? "text/javascript" : p.endsWith("html") ? "text/html" : "application/octet-stream"); a.end(b); } catch { a.statusCode = 404; a.end(); } }).listen(0); const at = `http://localhost:${srv.address().port}/console#limits`;
  const T = Date.now(), D = 864e5, mon = (name, state, downs, x) => ({ name, url: "https://api.mktflash.in/" + name, state, up: { d7: 99.697, d30: 99.751 }, ms: 512, downs, ...x }), many = [2, 5, 9, 12, 20].map(d => ({ at: T - d * D, for: d * 9e5, why: "503 · Service Unavailable" }));
  const UP = { 0: { on: true, at: T, list: [mon("health", "up", many), mon("www", "up", [], { up: { d7: 100, d30: 100 } })] }, 320: { on: true, at: T, error: "no answer in 8 seconds", list: [mon("health", "down", [{ at: T - 6e5, for: 6e5, open: true, why: "<img src=x onerror=alert(1)>" }, ...many])] }, 412: { on: false }, 900: { on: true, at: null, list: [], error: "answer 500" } };
  const br = await chromium.launch();
  await Promise.all([[320, "dark"], [360, "light"], [412, "dark"], [900, "light"], [1280, "dark"], [1280, "light"], [1920, "light"]].map(async ([w, th]) => {
    const cx = await br.newContext({ viewport: { width: w, height: 850 }, serviceWorkers: "block" }), pg = await cx.newPage(), errs = []; pg.on("pageerror", e => errs.push(e.message));
    await cx.addInitScript(t => { localStorage.setItem("adminKey", "k"); localStorage.setItem("theme:console", t); }, th);
    await cx.route("https://api.mktflash.in/**", async r => { const u = r.request().url(), H = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" }; if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: H });
      let o = {}, s = 200; if (u.endsWith("/ai/limits")) { const b = r.request().postDataJSON(); if (b) { posts.push(b); if (b.do === "credit" && !b.auto && isNaN(+b.usd)) { s = 400; o = { error: "Type the credit in dollars" }; } else o = ans; } else o = ans; } else if (u.endsWith("/ai/uptime")) o = UP[w] || UP[0]; else if (u.includes("list?")) o = { rows: [], counts: {} }; else if (u.includes("room")) o = { reported: [], msgs: [], mutes: [] };
      return r.fulfill({ status: s, headers: H, contentType: "application/json", body: JSON.stringify(o) }); });
    await pg.goto(at); await pg.waitForSelector(".lm .cd"); await pg.evaluate(() => document.fonts.ready);
    const fits = async name => { const over = await pg.evaluate(() => [document.documentElement.scrollWidth - innerWidth, [...document.querySelectorAll(".lm .cd *")].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline").map(e => e.className || e.tagName).slice(0, 5)]);
      ok(over[0] <= 0 && !over[1].length && !errs.length, `${w} ${th} ${name}: nothing runs over the edge, no errors ${errs.join()} ${over}`); };
    const go = async v => { await pg.evaluate(v => { const b = document.querySelector(`#side [data-view="${v}"]`) || document.querySelector(`#ptabs [data-view="${v}"]`); b.click(); }, v); await pg.waitForSelector(v === "spending" ? ".lm .sp" : ".lm .cols"); };
    await fits("Limits"); ok(!await pg.locator(".lm .sp, form[data-lm=months]").count(), `${w}: no spending on the Limits page`);
    const up = await pg.evaluate(() => { const c = document.querySelector(".lm .cols .cd"); return [c.textContent.replace(/\s+/g, " "), c.querySelectorAll("img").length]; }), want = { 320: /1 down.*didn't answer.*down for 10 min so far · <img.*3 earlier/, 412: /not connected.*UPTIMEROBOT_KEY/, 900: /no answer.*answer 500/ }[w] || /all up.*Up 99\.70% of the last 7 days, 99\.75% of 30.*503 · Service Unavailable.*2 earlier.*Up 100% .*No incidents/;
    ok(want.test(up[0]) && !up[1], `${w}: UptimeRobot card` + (want.test(up[0]) ? "" : " " + up[0].slice(0, 400)));
    ok(/Outside watchdog/.test(await pg.locator(".lm .cols").innerText()) === (w <= 320 || w === 412 || w === 900 || ans.rows.find(r => r.id === "own:dog").s !== "ok"), `${w}: UptimeRobot isn't there twice`);
    if (dir) await pg.screenshot({ path: `${dir}/limits-${w}-${th}.png`, fullPage: true });
    await go("spending"); await fits("Spending"); ok(!await pg.locator(".lm .cols, form[data-lm=credit]").count() && await pg.locator("form[data-lm=months], form[data-lm=date]").count() === 2, `${w}: Spending is its own page`);
    if (dir) await pg.screenshot({ path: `${dir}/spending-${w}-${th}.png`, fullPage: true }); await go("limits");
    if (w === 1280 && th === "light") {
      ok(await pg.locator("#side .sd.on .n.r").innerText() === String(rowsX.filter(r => r.s === "out").length), "red number in the menu");
      const f = pg.locator("form[data-lm=credit]"); await f.locator("[name=usd]").fill("lots"); await f.locator("button.main").click(); await pg.waitForFunction(() => document.querySelector("form[data-lm=credit] .er").textContent); ok(await f.locator("[name=usd]").inputValue() === "lots", "a mistake is explained next to the box, what was typed stays");
      ok(await pg.evaluate(() => MKTLimits.busy()), "the minute refresh waits while something is typed"); await f.locator("[name=usd]").fill("45.2"); await f.locator("button.main").click(); await pg.waitForFunction(() => /Saved/.test(document.querySelector(".lm .sum").textContent)); ok(posts.at(-1).usd === "45.2", "saved");
      await go("spending"); await pg.locator('.sp [data-id="$"]').click(); ok(/\$5\.13/.test(await pg.locator(".sp").innerText()), "₹ / $"); await pg.locator("[data-lm=price]").click(); ok(await pg.locator("form[data-lm=date] [name=name]").inputValue() === "mktflash.com", "type in a domain's price"); await pg.locator("[data-lm=stop]").click();
      await go("limits"); await pg.locator(".cols [data-lm=edit]").first().click(); ok(await pg.locator("form[data-lm=date] [name=name]").inputValue() === "Claude plan" && await pg.locator("form[data-lm=date] [name=amt]").inputValue() === "20", "change a date"); await pg.locator("[data-lm=stop]").click();
      await pg.locator("[data-lm=check]").click(); await pg.waitForFunction(() => document.querySelector("[data-lm=check]").textContent === "Check now"); ok(posts.at(-1).do === "check", "check now");
      await pg.locator('#side [data-view="summary"]').click(); await pg.waitForSelector(".needs"); ok(/Stopped · Claude: Site's key works/.test(await pg.locator(".needs").innerText()), "the Dashboard says so"); if (dir) await pg.screenshot({ path: `${dir}/dash.png` }); } await cx.close(); }));
  await br.close(); srv.close();
}
globalThis.fetch = realFetch; console.log(bad ? bad + " problems" : "All good"); process.exit(bad ? 1 : 0);
