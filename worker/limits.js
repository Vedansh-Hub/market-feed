// Limits (owner, 26 Dec: "a monitor on all these limits … if something stops working because of one of those limits or a
// subscription ended, I should have a note of it"; Console → System → Limits, docs/console-limits.js).
// ANYTHING NEW ON THE SITE THAT HAS A LIMIT, A COST CAP, A SUBSCRIPTION OR AN END DATE GETS A ROW HERE (and remind the owner).
//
// One row = { id, svc, name, s, used, max, unit, how, text, stops, link, end }:
//   s    ok | low (running low, or costing extra) | out (used up, refused or ended) | wait (can't be read yet) | info (nothing to watch)
//   how  read (the service's own number) | count (counted by us) | typed (from an amount or date the owner typed in)
//   stop: true = part of the site really stands still when it is "out": /health says so too (UptimeRobot mails the owner)
//   bell: true = a change for the worse goes to the phones that asked for it (push.js, column w)
// Timer: every 10 minutes the rows are worked out and compared with the last time (`limitsTick`); the services themselves are
// asked once an hour, X every 6 hours, the domain registries once a day (`readOutside`). No AI, never the hub's answer path.
import { costOf, jobTable, testUse } from "./aicost.js";
import { PLAN, passed, cfCost, spendRows, spendAnswer, keepMonth } from "./spend.js";

const DAY = 864e5, HOUR = 36e5;
const istDay = (t = Date.now()) => new Date(t + 330 * 60e3).toISOString().slice(0, 10);
const LOW = 0.8;               // from here a limit is "running low"
const END_DAYS = 30;           // an end date is "soon" this many days before
const CREDIT_DAYS = 7;         // Claude credit is low when it lasts fewer days than this
const CF = "https://api.cloudflare.com/client/v4", GH = "https://api.github.com", GH_USER = "vedansh-hub", GH_REPO = "vedansh-hub/market-feed";
const CF_DAY = 16;             // the Workers plan was bought on 16 Dec: its month starts on the 16th (exact once the key may read billing)
const DOMAINS = [["mktflash.in", "https://rdap.nixiregistry.in/rdap/domain/mktflash.in"], ["mktflash.com", "https://rdap.verisign.com/com/v1/domain/mktflash.com"]];

// ---------- What we keep: table `lim` (k → v JSON, at) ----------
let ready = null;
export const limitsReset = () => { ready = null; };
const table = db => ready ||= db.batch([db.prepare("CREATE TABLE IF NOT EXISTS lim (k TEXT PRIMARY KEY, at INTEGER NOT NULL, v TEXT NOT NULL)"),
  db.prepare("CREATE TABLE IF NOT EXISTS lim_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, row TEXT NOT NULL, name TEXT NOT NULL, s TEXT NOT NULL, text TEXT)")]).catch(e => { ready = null; throw e; });
const all = async (db, sql, ...p) => (await db.prepare(sql).bind(...p).all()).results || [];
const putter = (db, k, v, at) => db.prepare("INSERT OR REPLACE INTO lim (k, at, v) VALUES (?, ?, ?)").bind(k, at, JSON.stringify(v));
const put = (db, k, v, at = Date.now()) => putter(db, k, v, at).run();
const isDbError = e => /^D1_|\bD1 DB\b/.test(String(e?.message || e));
// Cloudflare repeats a failed read by itself, never a failed save: one more try after a second.
const again = async f => { try { return await f(); } catch { await new Promise(r => setTimeout(r, 1000)); return f(); } };
const load = async db => Object.fromEntries((await all(db, "SELECT k, at, v FROM lim")).map(r => [r.k, { at: r.at, v: JSON.parse(r.v) }]));

// ---------- Notes left by other parts of the Worker. None of them may ever throw or slow anything down. ----------
export const noteLimit = async (db, k, v, at) => { try { await table(db); await put(db, k, v, at); } catch {} };
// Claude refused a call: why? (null = something else, e.g. a bad question or Anthropic being busy.)
export function refusal(status, text) {
  const t = String(text || "");
  if (/credit balance is too low|billing_error/i.test(t) || status === 402) return "credit";
  if (/usage limit|spend limit|spending limit/i.test(t)) return "spend";
  if (status === 401 || status === 403) return "key";
  return status === 429 ? "speed" : null;
}
const keyOf = page => page === "Radar" ? "radar" : "site";
export const noteRefusal = (db, page, status, text) => { const why = refusal(status, text); return why ? noteLimit(db, "no:" + keyOf(page), { why, text: String(text).slice(0, 300), page }) : null; };
// Every answer says how much of this minute's allowance is left. The tightest moment of the day is kept.
const seen = new Map();
export async function noteSpeed(db, page, headers, model, now = Date.now()) {
  try {
    let worst = null;
    for (const k of ["requests", "input-tokens", "output-tokens"]) {
      const max = +headers.get(`anthropic-ratelimit-${k}-limit`), left = headers.get(`anthropic-ratelimit-${k}-remaining`);
      if (max && left != null) { const p = 1 - left / max; if (!worst || p > worst.p) worst = { p, k, max, used: max - left, model, day: istDay(now) }; }
    }
    const id = keyOf(page), was = seen.get(id);
    if (!worst || was?.day === worst.day && was.p >= worst.p) return; // nothing tighter than what this copy of the Worker already noted
    seen.set(id, worst); await table(db);
    await db.prepare(`INSERT INTO lim (k, at, v) VALUES (?1, ?2, ?3) ON CONFLICT (k) DO UPDATE SET at = excluded.at, v = excluded.v
      WHERE json_extract(v, '$.day') <> ?4 OR json_extract(v, '$.p') < ?5`).bind("speed:" + id, now, JSON.stringify(worst), worst.day, worst.p).run();
  } catch {}
}

// ---------- Asking the services (each part on its own: one that fails leaves the others alone) ----------
async function ask(url, x = {}) {
  const r = await fetch(url, { ...x, signal: AbortSignal.timeout(15e3), headers: { Accept: "application/json", "User-Agent": "MKTFlashCheck/1.0", ...x.headers } });
  const o = await r.json().catch(() => null);
  if (!r.ok) throw Object.assign(new Error(o?.errors?.[0]?.message || o?.detail || o?.message || o?.title || "answer " + r.status), { status: r.status });
  return { o, r };
}
// The month the Workers plan is counted in: from its start day to the same day next month.
export function planMonth(now, day = CF_DAY) {
  const d = new Date(now), a = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - (d.getUTCDate() < day ? 1 : 0), day));
  return { from: a.getTime(), to: Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + 1, day) };
}
async function cloudflare(env, now) {
  const H = { Authorization: "Bearer " + env.CF_READ_TOKEN, "Content-Type": "application/json" }, A = env.CF_ACCOUNT_ID;
  const key = (await ask(CF + "/user/tokens/verify", { headers: H })).o?.result || {};
  // The plan itself (needs "Billing: Read"; without it the month is taken to start on the 16th).
  let plans = null;
  try { plans = ((await ask(`${CF}/accounts/${A}/subscriptions`, { headers: H })).o?.result || []).map(p => ({ name: p.rate_plan?.public_name || p.rate_plan?.id || "Plan", state: p.state, from: p.current_period_start, to: p.current_period_end, price: p.price, cur: p.currency, every: p.frequency })); } catch {}
  // The extra as Cloudflare itself bills it (its running month), and the spending limits set there. Neither is needed for the rest.
  const list = async path => { try { const l = (await ask(`${CF}/accounts/${A}/${path}`, { headers: H })).o?.result; if (Array.isArray(l)) return l; no[path] = "no list"; } catch (e) { no[path] = e.status || "no answer"; } return null; }, no = {};
  const [b, c] = await Promise.all([list("billable-usage"), list("billing/spend-policies")]);
  const bill = b?.length ? { usd: b.reduce((n, r) => n + (+r.BilledCost || 0), 0) } : null, caps = c && c.map(p => ({ product: p.product_id, usd: p.threshold_cents / 100, block: p.action === "usage_block", on: !!p.enabled }));
  const w = plans?.find(p => /worker/i.test(p.name) && p.from && p.to), m = w ? { from: Date.parse(w.from), to: Date.parse(w.to) } : planMonth(now);
  const when = `filter:{date_geq:"${new Date(m.from).toISOString().slice(0, 10)}",date_leq:"${new Date(now).toISOString().slice(0, 10)}"}`, lim = `limit:1000,${when}`;
  const { o } = await ask(CF + "/graphql", { method: "POST", headers: H, body: JSON.stringify({ query: `query($a:string!){viewer{accounts(filter:{accountTag:$a}){
    w:workersInvocationsAdaptive(${lim}){sum{requests cpuTimeUs}} i:durableObjectsInvocationsAdaptiveGroups(${lim}){sum{requests}}
    p:durableObjectsPeriodicGroups(${lim}){sum{duration inboundWebsocketMsgCount rowsRead rowsWritten}} d:d1AnalyticsAdaptiveGroups(${lim}){sum{rowsRead rowsWritten}}
    r:r2OperationsAdaptiveGroups(${lim}){sum{requests} dimensions{actionType}} }}}`, variables: { a: A } }) });
  if (o?.errors?.length) throw new Error(o.errors[0].message);
  const x = o?.data?.viewer?.accounts?.[0]; if (!x) throw new Error("no numbers in the answer");
  const sum = (l, k) => (l || []).reduce((n, r) => n + (r.sum?.[k] || 0), 0);
  // R2: class A = writing and listing, class B = reading.
  const A2 = (x.r || []).filter(r => !/^(Get|Head|Delete|Abort|Usage)/.test(r.dimensions?.actionType || ""));
  const B2 = (x.r || []).filter(r => /^(Get|Head|Usage)/.test(r.dimensions?.actionType || ""));
  return { ...m, keyEnd: key.expires_on || null, plans, bill, caps, no: { bill: no["billable-usage"] || (bill ? null : "empty"), caps: no["billing/spend-policies"] || null }, n: { req: sum(x.w, "requests"), cpu: sum(x.w, "cpuTimeUs") / 1000, doReq: sum(x.i, "requests") + sum(x.p, "inboundWebsocketMsgCount") / 20, doDur: sum(x.p, "duration"),
    d1r: sum(x.d, "rowsRead"), d1w: sum(x.d, "rowsWritten"), doR: sum(x.p, "rowsRead"), doW: sum(x.p, "rowsWritten"), r2a: sum(A2, "requests"), r2b: sum(B2, "requests") } };
}
async function github(env) {
  const H = { Authorization: "Bearer " + env.GITHUB_READ_TOKEN, "X-GitHub-Api-Version": "2022-11-28", Accept: "application/vnd.github+json" };
  const { o, r } = await ask(`${GH}/users/${GH_USER}/settings/billing/usage/summary?product=actions`, { headers: H });
  const l = (o?.usageItems || []).filter(i => /actions/i.test(i.product || "") && /minute/i.test(i.unitType || "")), sum = k => l.reduce((n, i) => n + (+i[k] || 0), 0);
  const repo = await ask(`${GH}/repos/${GH_REPO}`, { headers: H }).then(x => x.o).catch(() => null);
  const end = r.headers.get("github-authentication-token-expiration");
  return { min: sum("grossQuantity"), usd: sum("netAmount"), priv: repo ? !!repo.private : null, keyEnd: end ? new Date(end.replace(" UTC", "Z").replace(/^(\S+) (\d)/, "$1T$2").replace(/ ([+-]\d{4})$/, "$1")).toISOString() : null };
}
async function domain(url) {
  const { o } = await ask(url, { headers: { Accept: "application/rdap+json, application/json" } }), end = (o?.events || []).find(e => e.eventAction === "expiration")?.eventDate;
  if (!end) throw new Error("no end date in the answer");
  return { end, hold: (o.status || []).filter(s => /hold|redemption|pending delete/i.test(s)) };
}
// `xCredit` = worker/xpost.js (it holds X's login).
const JOBS = (env, now, xCredit) => [
  env.CF_READ_TOKEN && env.CF_ACCOUNT_ID && ["cf", HOUR, () => cloudflare(env, now)],
  env.GITHUB_READ_TOKEN && ["gh", HOUR, () => github(env)],
  xCredit && ["x", 6 * HOUR, xCredit],
  ["web", HOUR, async () => { const r = await fetch("https://mktflash.in/versions.json?limits", { signal: AbortSignal.timeout(15e3), cf: { cacheTtl: 0 } }); if (!r.ok) throw new Error("answer " + r.status); await r.text(); return { ok: 1 }; }],
  ...DOMAINS.map(([d, u]) => ["dom:" + d, DAY, () => domain(u)]),
].filter(Boolean);
// A reading that fails keeps the last good one and notes the error and since when; it is tried again after 10 minutes.
export async function readOutside(db, env, { now = Date.now(), xCredit = null, force = false } = {}) {
  await table(db); const L = await load(db);
  let dbErr = null; // our own database's trouble is not the service's (28 Dec: a save that failed was shown as "website not answering")
  await Promise.all(JOBS(env, now, xCredit).map(async ([k, every, get]) => {
    const was = L[k], bad = L["err:" + k];
    if (!force && was && now - was.at < every - 5 * 60e3 && !bad && !(k === "cf" && !was.v.no)) return; // no `no` = read before Spending existed
    let v, e = null;
    try { v = await get(); } catch (x) { e = x; }
    if (e && isDbError(e)) { dbErr = e; return; } // X's login is read from our database first
    try {
      if (e) await again(() => put(db, "err:" + k, { text: String(e?.message || e).slice(0, 200), status: e?.status || 0, since: bad?.v.since || now, n: (bad?.v.n || 0) + 1 }, now));
      else await again(() => db.batch([putter(db, k, v, now), db.prepare("DELETE FROM lim WHERE k = ?").bind("err:" + k)]));
    } catch (x) { dbErr = x; } // not saved: still due, so asked again at the next look
  }));
  const bad = L["err:db"]?.v;
  try {
    if (dbErr) await put(db, "err:db", { text: String(dbErr?.message || dbErr).slice(0, 200), since: bad?.since || now, n: (bad?.n || 0) + 1 }, now);
    else if (bad) await db.prepare("DELETE FROM lim WHERE k = 'err:db'").run();
  } catch {}
}

// For /reads/status, open to everyone, so no numbers: is each key saved, and does its service answer?
export async function limitKeys(db, env) {
  const L = await load(db), say = (has, k) => !has ? "missing" : L["err:" + k] ? "refused " + (L["err:" + k].v.status || "") : L[k] ? "works" : "not asked yet";
  return { cloudflare: say(env.CF_READ_TOKEN, "cf"), billing: L.cf ? (L.cf.v.plans ? "works" : "not readable") : "-", bill: L.cf ? (L.cf.v.bill ? "works" : "not readable: " + (L.cf.v.no?.bill || "not asked yet")) : "-", spendLimits: L.cf ? (L.cf.v.caps ? "works" : "not readable: " + (L.cf.v.no?.caps || "not asked yet")) : "-", github: say(env.GITHUB_READ_TOKEN, "gh"), x: say(env.X_CLIENT_ID, "x") };
}

// ---------- The rows ----------
const date = t => new Date(t).toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
const usd = n => "$" + (n >= 100 ? Math.round(n) : n.toFixed(2));
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
export function endRow(r, end, now, gone) {
  const d = Math.floor((Date.parse(end) - now) / DAY);
  return { ...r, end, s: d < 0 ? "out" : d <= END_DAYS ? "low" : "ok", text: d < 0 ? gone : `Ends ${date(Date.parse(end))}, in ${d > 730 ? `about ${Math.round(d / 365)} years` : plural(d, "day")}` };
}
const capRow = r => ({ ...r, s: r.used >= r.max ? "out" : r.used >= r.max * LOW ? "low" : "ok" });

// o = answers the caller already has the means to get: { rater, push, health, x, backups, radarCap, readsCaps… }; all optional.
export async function limitRows(db, env, o = {}, now = Date.now()) {
  await table(db); await jobTable(db);
  const L = await load(db), today = istDay(now), month = today.slice(0, 7), own = L.own?.v || {}, rows = [], add = r => rows.push(r);
  const meta = Object.fromEntries((await all(db, "SELECT k, v FROM meta WHERE k IN (?, ?, ?, ?, ?, ?, ?, ?, ?, 'sync_size')", `pib_ai_${today}`, `pib_sum_${today}`, `pib_req_${today}`, `reads_ai_${today}`, `reads_whole_${today}`, `reads_sift_${today}`, `reads_pts_${today}`, `tweet_n_${today}`, `ask_n_${today}`).catch(() => [])).map(r => [r.k, +r.v || 0]));
  const err = k => L["err:" + k]?.v, old = k => { const e = err(k); return e && now - e.since > DAY ? ` Not readable since ${date(e.since)} (${e.text}).` : ""; };

  // --- Claude: no way to read the credit that is left, so: the amount the owner typed in minus what we have spent since.
  const spent = await all(db, "SELECT * FROM ai_use WHERE day >= ?", [month + "-01", istDay(now - 8 * DAY), own.credit?.day || today].sort()[0]).catch(() => []);
  const sum = f => spent.filter(f).reduce((n, r) => n + costOf(r), 0), week = [1, 2, 3, 4, 5, 6, 7].map(i => istDay(now - i * DAY)), had = week.filter(d => spent.some(r => r.day === d));
  const tests = await testUse(db, month + "-01").catch(() => []), tsum = f => tests.filter(f).reduce((n, r) => n + costOf(r), 0); // on the site's key, Radar's too
  const aDay = had.length ? sum(r => had.includes(r.day)) / had.length : 0, C = "Claude (Anthropic)", BILL = "https://platform.claude.com/settings/billing", LIM = "https://platform.claude.com/settings/limits";
  if (own.credit && !own.credit.auto) {
    const left = own.credit.usd - (sum(r => r.day >= own.credit.day) - own.credit.used) - tsum(r => r.at >= own.credit.at), days = aDay ? left / aDay : Infinity;
    add({ id: "claude:credit", svc: C, name: "Credit left", how: "typed", bell: true, link: BILL, left: Math.max(0, left), max: own.credit.usd, unit: "$", s: days < CREDIT_DAYS || left <= 0 ? "low" : "ok",
      text: left <= 0 ? `The ${usd(own.credit.usd)} of ${date(own.credit.at)} should be used up` : `About ${usd(left)} of ${usd(own.credit.usd)} left${aDay ? `, enough for ${days > 365 ? "over a year" : plural(Math.floor(days), "day")}` : ""}`, stops: "All AI stops: headlines come in plain, no Highlights, no Insights, no Radar." });
  } else add({ id: "claude:credit", svc: C, name: "Credit left", how: "typed", link: BILL, s: own.credit ? "ok" : "wait", text: own.credit ? "Automatic top-up is on" : "Anthropic doesn't let any program read this. Type in the credit you have and it is counted down from there.", stops: "All AI stops: headlines come in plain, no Highlights, no Insights, no Radar." });
  const lastOk = { site: +(await all(db, "SELECT MAX(at) AS t FROM ai_job").catch(() => []))[0]?.t || 0, radar: +(await all(db, "SELECT MAX(at) AS t FROM radar_use").catch(() => []))[0]?.t || 0 };
  const WHY = { credit: "Refused: the credit is used up", spend: "Refused: the spending limit is reached", key: "Refused: the key no longer works", speed: "Too many calls in one minute" };
  for (const [k, name, stops] of [["site", "Site's key", "AI on the live feed, Insights, PIB, Signals and X posts stops."], ...(env.RADAR_ANTHROPIC_KEY ? [["radar", "Radar's own key", "Radar stops reading news."]] : [])]) {
    const no = L["no:" + k], bad = no && no.at > lastOk[k] ? no : null; // an answer after the refusal = it works again
    add({ id: "claude:" + k, svc: C, name: `${name} works`, how: "read", bell: true, stop: true, link: bad?.v.why === "key" ? "https://platform.claude.com/settings/keys" : bad?.v.why === "spend" ? LIM : BILL, s: bad ? bad.v.why === "speed" ? "low" : "out" : lastOk[k] ? "ok" : "wait",
      text: bad ? `${WHY[bad.v.why]}, since ${new Date(bad.at + 330 * 60e3).toISOString().slice(11, 16)} IST` : lastOk[k] ? "Answering" : "No answer counted yet", at: lastOk[k] || null, stops });
    const cap = k === "site" ? own.siteMonth : own.radarMonth, m = sum(r => r.day.startsWith(month) && keyOf(r.page) === k) + (k === "site" ? tsum(r => r.day.startsWith(month)) : 0);
    if (cap) add(capRow({ id: "claude:month:" + k, svc: C, name: `${name}: spending limit this month`, how: "typed", bell: true, link: LIM, used: m, max: cap, unit: "$", text: k === "site" ? "Our test runs are included" : "", stops }));
    const sp = L["speed:" + k]; if (sp?.v.day === today) add({ ...capRow({ id: "claude:speed:" + k, svc: C, name: `${name}: speed limit, tightest minute today`, how: "read", link: LIM, used: sp.v.used, max: sp.v.max, unit: `${sp.v.k.replace("-", " ")} a minute` }), s: sp.v.p >= 0.95 ? "low" : "ok", text: String(sp.v.model || "").replace("claude-", ""), stops: "Answers wait a moment and are asked again." });
  }

  // --- Cloudflare
  const F = "Cloudflare", cf = L.cf?.v, dash = "https://dash.cloudflare.com/";
  if (cf) {
    const part = passed(cf, now), upto = date(cf.to);
    for (const [k, name, max, unit, more] of PLAN) {
      const used = cf.n[k] || 0, pace = used / part, over = Math.max(0, used - max) * more, will = Math.max(0, pace - max) * more;
      add({ id: "cf:" + k, svc: F, name, how: "read", bell: over > 1, link: dash, used, max, unit, pace, s: used >= max || used >= max * LOW && pace > max ? "low" : "ok", at: L.cf.at,
        text: used >= max ? `Included amount used up: about ${usd(over)} extra so far, ${usd(will)} by ${upto} at this pace` : pace > max ? `At this pace over by ${upto}: about ${usd(will)} extra` : `Starts again ${upto}`, stops: "Nothing stops. Cloudflare charges the extra." });
    }
    for (const p of cf.plans || []) if (p.to) { const bad = /cancel|expired|failed|unpaid|suspend/i.test(p.state || ""); add({ id: "cf:plan:" + p.name, svc: F, name: `Plan: ${p.name}`, how: "read", bell: true, stop: true, link: dash, s: bad ? "out" : "ok", text: bad ? `Plan is ${String(p.state).toLowerCase()}` : `Paid. Renews ${date(Date.parse(p.to))}${p.price ? ` for ${p.cur === "USD" || !p.cur ? "$" : p.cur + " "}${p.price}` : ""}`, stops: "The whole site's engine: headlines, database, chat, sync." }); }
    const bank = own.caps?.cfBank, due = cfCost(cf, now); // the biggest automatic payment the owner's bank lets through
    if (bank) add({ id: "cf:bank", svc: F, name: "Your bank's limit for one payment", how: "typed", bell: true, link: dash, used: due.price + due.will, max: bank, unit: "$", s: (due.price + due.will) * 1.18 > bank ? "low" : "ok", text: "The next bill as it looks now, before tax", stops: "The bank refuses the bill. Cloudflare tries again for 5 days, then the site falls back to the free plan." });
    if (old("cf")) add({ id: "cf:key", svc: F, name: "Reading Cloudflare's numbers", how: "read", bell: true, link: dash, s: "low", text: old("cf").trim(), stops: "Only this page: the numbers above are old." });
    else if (cf.keyEnd) add(endRow({ id: "cf:key", svc: F, name: "Key for reading these numbers", how: "read", bell: true, link: "https://dash.cloudflare.com/profile/api-tokens", stops: "Only this page: Cloudflare's numbers stop here." }, cf.keyEnd, now, "Ended"));
  } else add({ id: "cf:all", svc: F, name: "Requests, computing time, databases", how: "read", s: "wait", key: "cf", link: dash, text: err("cf") ? `Cloudflare refused: ${err("cf").text}` : "Exact numbers once the reading key is added (see the end of this page)", stops: "Nothing stops. Cloudflare charges the extra." });
  const dbe = err("db"); add({ id: "cf:dbup", svc: F, name: "Main database: answers", how: "read", bell: dbe?.n >= 3, link: dash, s: dbe?.n >= 3 ? "out" : dbe ? "low" : "ok", text: dbe ? `Our database didn't answer (${dbe.text})` : "Answering", stops: "Archive, PIB, Insights and Signals may not open. New headlines keep coming." });
  if (o.dbBytes) add({ ...capRow({ id: "cf:db", svc: F, name: "Main database: size", how: "read", bell: true, link: dash, used: o.dbBytes, max: 10e9, unit: "B", stops: "New headlines could no longer be stored." }), stop: true, text: "The most one database may hold" });
  if (o.backups) add({ ...capRow({ id: "cf:r2", svc: F, name: "Backup storage: size", how: "read", link: dash, used: o.backups.bytes, max: 10e9, unit: "B", stops: "Nothing stops. $0.015 a month per extra GB." }), text: "Free up to here" });
  const tk = L["no:turnstile"], tkBad = tk && now - tk.at < 2 * DAY;
  add({ id: "cf:human", svc: F, name: "\"Are you human\" box (Turnstile)", how: env.TURNSTILE_SECRET ? "read" : "", s: tkBad ? "low" : "info", bell: true, link: dash, text: tkBad ? `Our key was refused (${tk.v.text})` : env.TURNSTILE_SECRET ? "Free, no limit on checks" : "Off", stops: "Everyone is let through without the check." });

  // --- GitHub and the website
  const G = "GitHub and the website", gh = L.gh?.v, act = "https://github.com/settings/billing";
  if (gh) {
    const base = { id: "gh:min", svc: G, name: "Test and publish minutes this month", how: "read", bell: true, link: act, at: L.gh.at, stops: "New versions can no longer be tested and published. The site itself keeps running." };
    add(gh.priv ? { ...capRow({ ...base, used: gh.min, max: 2000, unit: "min" }), stop: false, text: "Free minutes of a private project" } : { ...base, s: "ok", used: gh.min, unit: "min", text: "Free without limit while the project is public (2,000 a month once private)" });
    if (old("gh")) add({ id: "gh:key", svc: G, name: "Reading GitHub's numbers", how: "read", bell: true, link: act, s: "low", text: old("gh").trim(), stops: "Only this page: the number above is old." });
    else if (gh.keyEnd) add(endRow({ id: "gh:key", svc: G, name: "Key for reading these numbers", how: "read", bell: true, link: "https://github.com/settings/personal-access-tokens", stops: "Only this page: GitHub's numbers stop here." }, gh.keyEnd, now, "Ended"));
  } else add({ id: "gh:min", svc: G, name: "Test and publish minutes this month", how: "read", s: "wait", key: "gh", link: act, text: err("gh") ? `GitHub refused: ${err("gh").text}` : "Free while the project is public. Exact minutes once the reading key is added (see the end of this page)", stops: "New versions can no longer be tested and published. The site itself keeps running." });
  if (gh && own.caps?.gh > 0) add(capRow({ id: "gh:cap", svc: G, name: "Budget this month", how: "typed", bell: true, link: "https://github.com/settings/billing/budgets", used: gh.usd, max: own.caps.gh, unit: "$", stops: "New versions can no longer be tested and published. The site itself keeps running." }));
  const web = err("web"); if (web || L.web) add({ id: "web:up", svc: G, name: "Website answers", how: "read", bell: true, stop: true, link: "https://mktflash.in/", s: web?.n >= 3 ? "out" : web ? "low" : "ok", at: L.web?.at, text: web ? `No good answer (${web.text})` : "Answering, and its security certificate is good", stops: "Readers can't open the site." });
  add({ id: "web:traffic", svc: G, name: "Website traffic", how: "", s: "info", link: "https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits", text: "GitHub allows about 100 GB a month and shows it to nobody. Goes away with the move to Cloudflare.", stops: "GitHub could slow the site down or write to you." });

  // --- X
  const X = "X (@mktFlashfeed)", x = L.x?.v, dev = "https://console.x.com/";
  if (o.x?.connected) {
    add({ id: "x:login", svc: X, name: "Login works", how: "read", bell: true, link: dev, s: o.x.broken ? "out" : "ok", text: o.x.broken ? "X no longer accepts our login: connect again in X account" : `Connected as @${o.x.user}`, stops: "Posts from the X queue don't go out." });
    if (x) { const posts = Math.floor(x.total / (o.x.usd || 0.015)); add({ id: "x:credit", svc: X, name: "Credit left", how: "read", bell: true, link: dev, left: x.total, unit: "$", at: L.x.at, s: posts < 1 ? "out" : posts < 50 ? "low" : "ok", text: `Enough for about ${posts.toLocaleString("en-IN")} posts${old("x")}`, stops: "Posts from the X queue don't go out." }); }
    else add({ id: "x:credit", svc: X, name: "Credit left", how: "read", s: "wait", key: "x", link: dev, text: err("x") ? `X didn't show it: ${err("x").text}` : "Not read yet", stops: "Posts from the X queue don't go out." });
    add(capRow({ id: "x:day", svc: X, name: "Posts today", how: "count", link: dev, used: o.x.today, max: o.x.max, unit: "posts", text: "Our own safety limit", stops: "Further posts wait for tomorrow." }));
    if (own.caps?.x > 0) add(capRow({ id: "x:cap", svc: X, name: "Spending limit this month", how: "typed", bell: true, link: dev, used: (o.x.month || 0) * (o.x.usd || 0.015), max: own.caps.x, unit: "$", stops: "Posts from the X queue don't go out." }));
  } else if (o.x) add({ id: "x:login", svc: X, name: "Login", how: "read", s: "info", text: "Not connected", stops: "Posts from the X queue don't go out." });

  // --- Domains and everything the owner typed in
  const D = "Subscriptions and end dates";
  for (const [d] of DOMAINS) { const v = L["dom:" + d]?.v, e = err("dom:" + d), r = { id: "dom:" + d, svc: D, name: d, how: "read", bell: true, stop: d === "mktflash.in", link: "https://hpanel.hostinger.com/domains", at: L["dom:" + d]?.at, stops: d === "mktflash.in" ? "The whole site is unreachable." : "People who type .com no longer reach the site." };
    if (v) { const y = endRow(r, v.end, now, "Ended"); add(v.hold?.length ? { ...y, s: "out", text: `Blocked by the registry: ${v.hold.join(", ")}` } : y); } else add({ ...r, s: "wait", text: e ? `Registry didn't answer (${e.text})` : "Not read yet" }); }
  for (const i of own.dates || []) if (i.end) add({ ...endRow({ id: "own:" + i.id, svc: D, name: i.name, how: "typed", bell: true, mine: i.id, stops: i.note || "" }, i.end + "T23:59:59+05:30", now, `Ended ${date(Date.parse(i.end + "T12:00:00+05:30"))}. Renewed? Type in the new date.`) });

  // --- Other parts that can stop
  const O = "The site's own parts", h = o.health;
  if (h) { const n = h.failingNow?.length || 0, off = h.switchedOff || [], read = h.feeds - off.length, note = off.length ? `. Switched off, tried once a week: ${[...new Set(off.map(x => x.replace(/ \S+ page \(.*/, "")))].join(", ")}` : "", stale = (h.problems || []).filter(p => /^(no new headline|failing)/.test(p)); add({ id: "own:feeds", svc: O, name: "News sources", how: "read", s: stale.some(p => /^no new/.test(p)) ? "out" : stale.length ? "low" : "ok", text: (n ? `${n} of ${read} feeds not answering now: ${h.failingNow.slice(0, 3).join(", ")}${n > 3 ? "…" : ""}` : `All ${read} feeds answering`) + note, stops: "Headlines of that source are missing.", bell: stale.some(p => /^no new/.test(p)) }); }
  if (o.backups) add({ id: "own:backup", svc: O, name: "Nightly backup", how: "read", bell: true, s: o.backups.problem ? "out" : "ok", text: o.backups.problem || (o.backups.at ? `Last one ${date(o.backups.at)}` : "First one is still to come"), stops: "No fresh copy if something is lost." });
  if (o.push) { const p = o.push, bad = p.today?.failed > 20 && p.today.failed > (p.today.sent || 0); add({ id: "own:push", svc: O, name: "Phone notifications", how: "read", bell: false, s: bad ? "low" : "ok", text: bad ? `${p.today.failed} failed today, ${p.today.sent || 0} sent` : `${p.today?.sent || 0} sent today to ${plural(p.devices || 0, "device")}`, stops: "Readers get no alerts." }); }
  const dog = L.watchdog; add({ id: "own:dog", svc: O, name: "Outside watchdog (UptimeRobot)", how: "read", bell: true, link: "https://dashboard.uptimerobot.com/monitors", s: !dog ? "wait" : now - dog.at > 45 * 60e3 ? "low" : "ok", at: dog?.at, text: !dog ? "Hasn't asked for our health page yet" : now - dog.at > 45 * 60e3 ? `Hasn't checked us since ${date(dog.at)}` : "Checking us every few minutes", stops: "You get no email when the site is down." });

  // --- Our own daily safety limits (they stop runaway AI costs)
  const S = "Our own daily limits", cap = (id, name, used, max, stops, x = {}) => max && add(capRow({ id: "cap:" + id, svc: S, name, how: "count", used: used || 0, max, unit: "", stops, ...x, bell: !!x.bell && (used || 0) >= max })); // the phone only hears "used up"
  if (o.radar) cap("radar", "Radar's AI", o.radar.used, o.radar.max, "Stories wait until midnight.", { unit: "$", bell: true });
  const u = o.rater?.today || {}, c = o.rater?.caps;
  if (c) { const at = "New headlines come in without it until 5:30 AM."; cap("rate", "Live feed: Opus ratings", u.n, c.rate, at, { bell: true }); cap("tag", "Live feed: first check and tags", u.nt, c.tag, at, { bell: true }); cap("group", "Live feed: repeat checks", u.ng, c.group, "Repeats show as separate headlines."); cap("red", "Live feed: Highlights for Important", u.s, c.sum, at); cap("bronze", "Live feed: Highlights for Notable", u.ns, c.short, at); cap("search", "Live feed: web searches for Highlights", u.nw, c.search, "Locked articles get no Highlights."); cap("line", "Live feed: our own line under headlines", u.nl, c.line, "New headlines show without a line until 5:30 AM."); }
  const K = o.caps || {}, w = "The rest waits for tomorrow.";
  cap("reads", "Insights: pieces scored", meta[`reads_ai_${today}`], K.reads, w); cap("whole", "Insights: whole articles scored", meta[`reads_whole_${today}`], K.whole, "The score of the opening counts."); cap("sift", "Insights: title checks", meta[`reads_sift_${today}`], K.sift, w); cap("points", "Insights: Key points", meta[`reads_pts_${today}`], K.points, w);
  cap("pib", "PIB: releases judged", meta[`pib_ai_${today}`], K.pib, w); cap("pibsum", "PIB: Highlights", meta[`pib_sum_${today}`], K.pibSum, w); cap("pibreq", "PIB: older days on request", meta[`pib_req_${today}`], K.pibReq, "\"Ask AI\" says busy."); cap("tweet", "X posts: AI texts", meta[`tweet_n_${today}`], K.tweet, "No suggested text."); cap("ask", "Archive: questions answered", meta[`ask_n_${today}`], K.ask, "No answers until midnight.");
  if (K.syncDay) { const n = (await all(db, "SELECT COUNT(*) AS n FROM sync WHERE created >= ?", Date.parse(today + "T00:00:00+05:30")).catch(() => []))[0]?.n || 0; cap("sync", "New sync codes", n, K.syncDay, "New readers can't turn on sync until midnight.", { bell: true }); cap("syncsize", "Sync records: size", meta.sync_size, K.syncFull, "No new sync codes.", { unit: "B", bell: true }); }
  return rows;
}

// ---------- Noticing changes ----------
const RANK = { out: 3, low: 2 };
// Compares with the last look, writes the log, returns what the phones should hear. The first look only remembers.
export async function noteChanges(db, rows, now = Date.now()) {
  await table(db);
  const was = (await load(db)).state?.v || null, is = {}, say = [], st = [];
  for (const r of rows) {
    const s = RANK[r.s] ? r.s : "ok", o = was?.[r.id];
    if (s !== "ok" || o) is[r.id] = { s, at: o?.s === s ? o.at : now, name: r.name, svc: r.svc, ...(r.stop ? { stop: 1 } : {}) };
    if ((o?.s || "ok") === s) continue;
    st.push(db.prepare("INSERT INTO lim_log (at, row, name, s, text) VALUES (?, ?, ?, ?, ?)").bind(now, r.id, `${r.svc}: ${r.name}`, s, r.text || ""));
    if (r.bell && ((RANK[s] || 0) > (RANK[o?.s] || 0) || o?.s === "out" && s === "ok")) say.push({ ...r, s });
  }
  for (const k of Object.keys(is)) if (is[k].s === "ok" && now - is[k].at > DAY) delete is[k];
  st.push(db.prepare("DELETE FROM lim_log WHERE at < ?").bind(now - 365 * DAY));
  await db.batch(st); await put(db, "state", is, now);
  return say;
}
export const limitNote = say => {
  const w = { out: "Stopped", low: "Running low", ok: "Works again" }, l = [...say].sort((a, b) => (RANK[b.s] || 0) - (RANK[a.s] || 0)), a = l[0];
  return { title: l.length === 1 ? `${w[a.s]}: ${a.name}` : `${l.length} limits need a look`, body: l.length === 1 ? [a.svc, a.text, a.s === "ok" ? "" : a.stops].filter(Boolean).join("\n") : l.slice(0, 6).map(r => `${w[r.s]}: ${r.svc}, ${r.name}`).join("\n"), url: "console#limits", tag: "limits" };
};
// For /health: only what makes part of the site stand still.
export async function limitsProblem(db) {
  const v = (await all(db, "SELECT v FROM lim WHERE k = 'state'"))[0]?.v, l = v ? Object.values(JSON.parse(v)).filter(x => x.s === "out" && x.stop) : [];
  return l.length ? `limit reached or ended: ${l.map(x => `${x.svc}, ${x.name}`).join("; ")} (Console → Limits)` : null;
}

// ---------- What the owner types in ----------
export async function saveOwn(db, b, now = Date.now()) {
  await table(db); const own = (await load(db)).own?.v || {}, money = v => { const n = +v; return Number.isFinite(n) && n >= 0 && n < 1e6 ? Math.round(n * 100) / 100 : null; };
  if (b.do === "credit") {
    if (b.auto) own.credit = { auto: 1, at: now };
    else { const n = money(b.usd); if (n == null || b.usd === "") return { error: "Type the credit in dollars, for example 45.20" };
      const day = istDay(now); own.credit = { usd: n, at: now, day, used: (await all(db, "SELECT * FROM ai_use WHERE day = ?", day).catch(() => [])).reduce((s, r) => s + costOf(r), 0) }; }
  } else if (b.do === "months") { own.siteMonth = money(b.site) || null; own.radarMonth = money(b.radar) || null;
    const n = v => v === "" || v == null ? null : money(v); own.caps = { cfAlert: n(b.cfAlert) || null, cfBank: n(b.cfBank) || null, gh: n(b.gh), x: n(b.x) }; } // $0 is a real budget at GitHub
  else if (b.do === "date") {
    const name = String(b.name || "").trim().slice(0, 60), note = String(b.note || "").trim().slice(0, 160), end = String(b.end || "");
    if (!name) return { error: "Give it a name" };
    const amt = money(b.amt) || null, every = [1, 12, 24, 36].includes(+b.every) ? +b.every : 12;
    if (end || !amt) if (!/^20\d\d-\d\d-\d\d$/.test(end) || Number.isNaN(Date.parse(end))) return { error: "Type in the price, or pick the date it ends or renews" };
    own.dates = (own.dates || []).filter(d => d.id !== b.id); if (own.dates.length >= 40) return { error: "The list is full (40)" };
    own.dates.push({ id: b.id && /^\w{1,20}$/.test(b.id) ? b.id : now.toString(36), name, note, end, ...(amt ? { amt, cur: b.cur === "$" ? "$" : "₹", every } : {}) }); own.dates.sort((a, c) => (a.end || "9") < (c.end || "9") ? -1 : 1);
  } else if (b.do === "drop") own.dates = (own.dates || []).filter(d => d.id !== b.id);
  else return { error: "not here" };
  await put(db, "own", own, now); return { ok: true };
}
// What everything costs (worker/spend.js): this month's AI use is read here, the rest was already asked for.
async function spending(db, L, o, now) {
  const from = [istDay(now).slice(0, 7) + "-01", istDay(now - 8 * DAY)].sort()[0];
  return spendRows({ L, own: L.own?.v || {}, use: await all(db, "SELECT * FROM ai_use WHERE day >= ?", from).catch(() => []), tests: await testUse(db, from).catch(() => []), x: o.x, radarDay: o.radar?.max, domains: DOMAINS.map(d => d[0]) }, now);
}
export async function keepSpending(db, o, now = Date.now()) {
  await table(db); const L = await load(db), m = keepMonth(L, await spending(db, L, o, now), now);
  for (const k of Object.keys(m)) await put(db, "spend:" + k, m[k], now);
}
export async function limitsAnswer(db, env, o, now = Date.now()) {
  const rows = await limitRows(db, env, o, now), L = await load(db), own = L.own?.v || {}, st = L.state?.v || {};
  for (const r of rows) if (RANK[r.s] && st[r.id]?.s === r.s) r.since = st[r.id].at;
  return { at: now, spend: spendAnswer(L, await spending(db, L, o, now), now), rows, own, keys: { cf: !!env.CF_READ_TOKEN, gh: !!env.GITHUB_READ_TOKEN, x: !!L.x }, checked: L.state?.at || null, log: await all(db, "SELECT at, name, s, text FROM lim_log ORDER BY id DESC LIMIT 60") };
}
