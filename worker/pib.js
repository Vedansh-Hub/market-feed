// PIB press releases (19 Dec, owner): the government's Press Information Bureau, every release
// of every day, on its own page (/pib). NOT part of the live feed: nothing here touches the hub.
//
//   Worker's minute timer --(every 5 min 8 AM-10 PM IST, every 30 min at night)--> PIB's "all releases"
//   page (today) --> table `pib` in the archive's D1 database --> Claude Haiku marks each release
//   market-relevant or not (+ area + one line why) --> GET /pib?d=YYYY-MM-DD --> docs/pib.html
//
// Backfill (owner: "last 3 months"): the same timer reads ONE past day per minute (PIB's date form),
// going back day by day until PIB_BACK_TO, then stops. Slow on purpose: PIB's security service blocks
// fast readers. We read with an honest identity and never try to get around a block.
//
// AI (owner, 19 Dec: "build 1 to 5"): Haiku judges each release (Important or not, area, why, feed tags);
// Important ones get a short summary from the release text (one PIB page read every 2 minutes, newest first);
// each day gets a brief at 6 AM IST the next morning (owner, 22 Dec; was 10 PM the same day); Important releases of today also go to the live feed as source "PIB"
// (pibFeedXml, read by the hub like any RSS feed, straight from D1).
//
// Everything takes the small `db` helper from archive.js (D1 in the Worker, node:sqlite in tests).
// Only functions are exported (a plain exported value would break the Worker).

const PIB_PAGE = "https://www.pib.gov.in/allRel.aspx?reg=3&lang=1"; // region 3 = PIB Delhi (national), lang 1 = English
// Our honest automated name. PIB refuses "MKTFlash/1.0; +https://mktflash.in" but accepts this one (tested 19 Dec);
// owner chose to use it. Never disguise the reader as a person's browser.
const UA = "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)";
const TIMEOUT = 15e3;
const BACK_DAYS = 92;           // owner: about three months of history
const AI_BATCH = 20;            // releases per Haiku call
const AI_PER_RUN = 60;          // releases judged per timer run (the backfill gets judged over a few hours)
export const AI_DAY_MAX = 4000;        // releases judged per day at most (cost guard; ~150/day normally)
export const PIB_MODEL = "claude-haiku-5-5";
export const SUM_DAY_MAX = 300;        // summaries per day at most (each = one PIB page read + one Haiku call)
const BRIEF_PER_RUN = 2;        // past days' briefs made per run once every release is judged
import { TAGS, cleanTags } from "./tags.js";

const SCHEMA = [
  // id = PIB's own release number (PRID), rising. day = PIB's date (India time). seen = when we first read it.
  // ai = {"r":1|0,"a":"area","w":"why"} once judged; tries = failed judging attempts.
  "CREATE TABLE IF NOT EXISTS pib (id INTEGER PRIMARY KEY, day TEXT NOT NULL, title TEXT NOT NULL, ministry TEXT NOT NULL, seen TEXT NOT NULL, ai TEXT, tries INTEGER NOT NULL DEFAULT 0)",
  "CREATE INDEX IF NOT EXISTS pib_day ON pib (day, id)",
  "CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)",
];
let schemaDone = false;
export async function pibSchema(db) { if (schemaDone) return; for (const s of SCHEMA) await db.run(s); schemaDone = true; }
export function pibSchemaReset() { schemaDone = false; } // tests: a second, empty database

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const unent = s => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => e[0] === "#"
  ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? m);
const clean = s => unent(s.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();

// The selected option of one of the page's date dropdowns.
function selected(html, name) {
  const i = html.indexOf(`name="ctl00$ContentPlaceHolder1$${name}"`);
  if (i < 0) return null;
  const end = html.indexOf("</select>", i);
  const m = html.slice(i, end).match(/<option[^>]*selected="selected"[^>]*value="(\d+)"|<option[^>]*value="(\d+)"[^>]*selected="selected"/);
  return m ? +(m[1] || m[2]) : null;
}

// PIB's list page → { day: "YYYY-MM-DD" (the date the page says it shows), items: [{ id, title, ministry }] }.
// Releases sit under ministry headings: <h3 class='font104'>Ministry of Finance</h3> … PRID=2351828'>Title</a>
export function parsePibList(html) {
  const d = selected(html, "ddlday"), m = selected(html, "ddlMonth"), y = selected(html, "ddlYear");
  const day = d && m && y ? `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : null;
  const start = html.indexOf("content-area");
  const body = start >= 0 ? html.slice(start) : html;
  const items = [], ids = new Set();
  let ministry = "";
  for (const x of body.matchAll(/<h3[^>]*class=['"]font104['"][^>]*>([\s\S]*?)<\/h3>|<a\b([^>]*PRID=(\d+)[^>]*)>([\s\S]*?)<\/a>/g)) {
    if (x[1] !== undefined) { ministry = clean(x[1]); continue; }
    const id = +x[3];
    const title = clean(x[4]) || clean((x[2].match(/title=['"]([^'"]*)['"]/) || [])[1] || "");
    if (!id || !title || ids.has(id)) continue;
    ids.add(id);
    items.push({ id, title: title.slice(0, 400), ministry: ministry.slice(0, 120) || "PIB" });
  }
  return { day, items, shown: +((html.match(/Displaying\s+(\d+)\s+Press Release/i) || [])[1] ?? NaN) };
}

const field = (html, name) => (html.match(new RegExp(`name="${name.replace(/\$/g, "\\$")}"[^>]*value="([^"]*)"`)) || [])[1] ?? "";
async function get(url, init = {}) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT), headers: { "User-Agent": UA, ...init.headers } });
  const text = await res.text();
  if (!res.ok) { const e = new Error(`PIB answered ${res.status}`); e.status = res.status; throw e; }
  return { res, text };
}
// Today's page.
export async function fetchPibToday() { return parsePibList((await get(PIB_PAGE)).text); }
// A past day: PIB's page is a form; choosing a date posts it back with the page's own hidden fields.
export async function fetchPibDay(day) {
  const { res, text } = await get(PIB_PAGE);
  const cookie = (res.headers.getSetCookie?.() || []).map(c => c.split(";")[0]).join("; ");
  const [y, m, d] = day.split("-").map(Number);
  const f = new URLSearchParams();
  for (const k of ["__VIEWSTATE", "__VIEWSTATEGENERATOR", "__EVENTVALIDATION", "__VIEWSTATEENCRYPTED", "ctl00$ContentPlaceHolder1$hydregionid", "ctl00$ContentPlaceHolder1$hydLangid"]) f.set(k, field(text, k));
  f.set("__EVENTTARGET", "ctl00$ContentPlaceHolder1$ddlday"); f.set("__EVENTARGUMENT", "");
  f.set("ctl00$Bar1$ddlLang", "1"); f.set("ctl00$Bar1$ddlregion", "3");
  f.set("ctl00$ContentPlaceHolder1$ddlMinistry", "0");
  f.set("ctl00$ContentPlaceHolder1$ddlday", String(d)); f.set("ctl00$ContentPlaceHolder1$ddlMonth", String(m)); f.set("ctl00$ContentPlaceHolder1$ddlYear", String(y));
  const r = await get(PIB_PAGE, { method: "POST", body: f.toString(), headers: { "Content-Type": "application/x-www-form-urlencoded", Referer: PIB_PAGE, ...(cookie ? { Cookie: cookie } : {}) } });
  const out = parsePibList(r.text);
  // Safety: only keep what PIB says is that date. A page for another day would put releases on the wrong date.
  if (out.day !== day) throw new Error(`asked for ${day}, PIB showed ${out.day}`);
  return out;
}

// Save releases of one day. New ones are added; known ones keep their AI answer, but take the day
// from the list they came from (a past-day page is the authority on its date).
export async function savePib(db, day, items, now = new Date().toISOString()) {
  if (!items.length) return 0;
  // D1 takes at most 100 values per question: a day with more releases is looked up in parts (22 Dec: PIB passed 100).
  const known = new Set();
  for (let k = 0; k < items.length; k += 80) {
    const part = items.slice(k, k + 80);
    for (const r of await db.all(`SELECT id FROM pib WHERE id IN (${part.map(() => "?").join(",")})`, ...part.map(i => i.id))) known.add(r.id);
  }
  await db.batch(items.map(it => known.has(it.id)
    ? ["UPDATE pib SET day = ?, title = ?, ministry = ? WHERE id = ?", [day, it.title, it.ministry, it.id]]
    : ["INSERT INTO pib (id, day, title, ministry, seen) VALUES (?, ?, ?, ?, ?)", [it.id, day, it.title, it.ministry, now]]));
  return items.filter(it => !known.has(it.id)).length;
}

const getMeta = async (db, k) => (await db.all("SELECT v FROM meta WHERE k = ?", k))[0]?.v ?? null;
const setMeta = (db, k, v) => db.batch([["INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)", [k, String(v)]]]);
const istDay = t => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(t);
const istHour = t => new Date(t.getTime() + 5.5 * 3600e3).getUTCHours();
const prevDay = d => istDay(new Date(Date.parse(`${d}T12:00:00+05:30`) - 864e5));

// When to read today's page: every 5 minutes 8 AM-10 PM IST, every 30 minutes at night.
// Daytime (8 AM-10 PM IST): every `every` minutes (owner, 19 Dec: every minute once the history is loaded; 5 while
// the backfill still needs the other minutes). Night: every 30 minutes.
export function pibDue(t, every = 1) {
  const ist = new Date(t.getTime() + 5.5 * 3600e3), h = ist.getUTCHours(), m = ist.getUTCMinutes();
  return h >= 8 && h < 22 ? m % every === 0 : m % 30 === 0;
}

// The morning look, 5-7 AM IST before the brief (owner, 22 Dec): PIB's own list for yesterday, then the 4 days before
// it, one day every 10 minutes (a failed one is tried again in the next slot). The night reads only see PIB's "today", so
// the last half hour before midnight was never picked up; and PIB adds releases to past dates (one dated 18 Dec came
// about 3 days later). meta pib_last_look = yesterday once read; pib_look = "<yesterday>:<days read>".
const LOOK_DAYS = 5;
export async function lastLook(db, t) {
  const h = istHour(t), yest = prevDay(istDay(t));
  if ((h !== 5 && h !== 6) || t.getUTCMinutes() % 10 !== 5) return null;
  const [d, k] = ((await getMeta(db, "pib_look")) || "").split(":"), n = d === yest ? +k || 0 : 0;
  if (n >= LOOK_DAYS) return null;
  let day = yest; for (let x = 0; x < n; x++) day = prevDay(day);
  return { day, yest, n };
}

// --- Claude Haiku: is it market-relevant? ---------------------------------------------------------------
export const PIB_SYSTEM = `You screen Indian government press releases (PIB, Press Information Bureau) for MKT FLASH, a news site read by Indian stock market investors.

For each release (ministry + title) decide whether it is IMPORTANT for investors: something that could matter to listed companies, a sector, markets or the economy.
MOST IMPORTANT (the owner's top categories; these matter for many listed companies, always mark them):
- government spending schemes and money for an industry (e.g. a container manufacturing scheme, PLI schemes, capital subsidies, viability gap funding)
- government incentive schemes and rules that create demand or costs for companies (e.g. EPR rules, ethanol blending, battery or waste rules, quality control orders)
- government restrictions (e.g. bans or curbs on Chinese imports, anti-dumping duties, export bans, import licensing)
- updates on large national projects and programmes (e.g. Sagarmala 2.0, Gati Shakti, Bharatmala, railway corridors, new ports, nuclear or power capacity) with money, targets or dates
Also important, for example:
- policy decisions, Cabinet approvals, new or changed schemes and incentives (PLI, subsidies), budgets and spending
- taxes, customs or export duties, GST, tariffs, trade agreements, export or import rules, minimum prices (MSP)
- rules and regulation for a sector, approvals and bans, auctions (coal or mineral blocks, spectrum), disinvestment, PSU news
- big government orders and contracts (defence, railways, roads, ports, power), infrastructure projects with money or dates
- economic data and official numbers (inflation, GDP, trade, industrial output, core sector, GST collections, tax collections)
- energy, fuel, power, mining, commodities, agriculture output, monsoon and crop estimates

NOT relevant: greetings, condolences, tributes, ceremonies, convocations, speeches and visits without a decision or number, awareness campaigns, culture, sports, routine meetings, appointments of junior officials, "Year End Review" summaries of old news.
If unsure, answer not important: a wrong pick is worse than a missed one.

For important releases also pick up to 4 topic tags from this fixed list, most specific first (readers skim and filter by them; a wrong tag is worse than none): ${TAGS.map(t => t[0]).join(", ")}. A commodity not in the list may be written as "COMMODITY - NAME" in capitals.

Answer with only JSON, one entry per release, same order:
[{"id": <id>, "r": 1 or 0, "a": "<area, 1-3 words, e.g. Exports, Defence orders, GST, Coal, Railways, Economic data; only if r is 1>", "w": "<only if r is 1: one plain sentence, at most 18 words, on what it means for investors>", "t": ["<only if r is 1: 0-4 tags>"]}]`;

export function readPibAnswer(text, ids) {
  const m = text.match(/\[[\s\S]*\]/);
  if (!m) return null;
  let arr; try { arr = JSON.parse(m[0]); } catch { return null; }
  if (!Array.isArray(arr)) return null;
  const want = new Set(ids), out = new Map();
  for (const x of arr) {
    const id = +x?.id;
    if (!want.has(id) || (x.r !== 0 && x.r !== 1 && x.r !== true && x.r !== false)) continue;
    const r = x.r === 1 || x.r === true ? 1 : 0;
    const t = r ? cleanTags(x.t) : [];
    out.set(id, r ? { r, a: String(x.a || "").slice(0, 40), w: String(x.w || "").slice(0, 200), ...(t.length ? { t } : {}) } : { r: 0 });
  }
  return out;
}
export async function judgePib(client, rows, model = PIB_MODEL) {
  const res = await client.messages.create({
    model, max_tokens: 3000,
    system: [{ type: "text", text: PIB_SYSTEM, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: rows.map(r => `id ${r.id} | ${r.ministry} | ${r.title}`).join("\n") }],
  }, { job: "judge", units: rows.length });
  if (res.stop_reason === "refusal") return null;
  return readPibAnswer(res.content.filter(b => b.type === "text").map(b => b.text).join(""), rows.map(r => r.id));
}
// Judge releases that have no answer yet, newest first, only the last AUTO_DAYS days (owner, 19 Dec: "do only for
// last 7 days, and rest on request": older days are judged when a reader taps "Ask AI" on that day, judgeDay).
const AUTO_DAYS = 7;
export const REQ_DAY_MAX = 40;         // older days judged on request, per day at most (cost guard)
export async function judgePending(db, client, model = PIB_MODEL, today = istDay(new Date())) {
  const from = istDay(new Date(Date.parse(`${today}T12:00:00+05:30`) - (AUTO_DAYS - 1) * 864e5));
  const key = `pib_ai_${today}`;
  let used = +(await getMeta(db, key)) || 0;
  let done = 0;
  while (done < AI_PER_RUN && used < AI_DAY_MAX) {
    const rows = await db.all("SELECT id, title, ministry FROM pib WHERE ai IS NULL AND tries < 3 AND day >= ? ORDER BY id DESC LIMIT ?", from, AI_BATCH);
    if (!rows.length) break;
    let got = null, err = "";
    try { got = await judgePib(client, rows, model); if (!got) err = "unreadable answer"; } catch (e) { err = e.message; }
    used += rows.length; done += rows.length;
    await db.batch(rows.map(r => got?.has(r.id) ? ["UPDATE pib SET ai = ? WHERE id = ?", [JSON.stringify(got.get(r.id)), r.id]]
      : ["UPDATE pib SET tries = tries + 1 WHERE id = ?", [r.id]]));
    if (err) { await setMeta(db, "pib_ai_error", `${new Date().toISOString()} ${err.slice(0, 160)}`); break; }
  }
  await setMeta(db, key, used);
  return done;
}

// A reader asked for an older day (GET /pib/judge?d=): judge all of it now, then write its brief.
export async function judgeDay(db, client, day, model = PIB_MODEL, t = new Date()) {
  await pibSchema(db);
  const today = istDay(t), key = `pib_req_${today}`, used = +(await getMeta(db, key)) || 0;
  const waiting = () => db.all("SELECT id, title, ministry FROM pib WHERE day = ? AND ai IS NULL AND tries < 3 ORDER BY id DESC LIMIT ?", day, AI_BATCH);
  let rows = await waiting();
  if (!rows.length) return { day, judged: 0 };
  if (used >= REQ_DAY_MAX) return { day, judged: 0, busy: true };
  await setMeta(db, key, used + 1);
  let judged = 0;
  for (let i = 0; rows.length && i < 10; i++, rows = await waiting()) {
    const got = await judgePib(client, rows, model);
    await db.batch(rows.map(r => got?.has(r.id) ? ["UPDATE pib SET ai = ? WHERE id = ?", [JSON.stringify(got.get(r.id)), r.id]]
      : ["UPDATE pib SET tries = tries + 1 WHERE id = ?", [r.id]]));
    judged += got ? got.size : 0;
  }
  let brief = 0;
  if (day < today && !(await waiting()).length) try { brief = await makeBrief(db, client, day, model, t.toISOString()); } catch {}
  return { day, judged, brief };
}

// --- Summaries of Important releases (the release text from PIB's own page) ------------------------------
const releaseUrl = id => `https://www.pib.gov.in/PressReleasePage.aspx?PRID=${id}`;
// The release page → its text: the <p> paragraphs (PIB prints them twice; kept once), up to the "****" end mark.
export function releaseText(html) {
  const out = [], seen = new Set();
  for (const m of html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
    const t = clean(m[1]);
    if (/^\*{3,}$/.test(t)) break;
    if (t.length < 3 || seen.has(t)) continue;
    seen.add(t); out.push(t);
  }
  return out.join("\n").slice(0, 6000);
}
export const SUM_SYSTEM = `You write short summaries of Indian government press releases (PIB) for MKT FLASH, read by Indian stock market investors.
From the release text, write 2-3 plain sentences (40-70 words): the decision or numbers (amounts, targets, dates, who gains), then what it means for listed companies or sectors if that is clear. Facts from the text only; no advice, no hype, never mention "the release" or "the text".
Answer with only the summary.`;
export async function summarizeOne(db, client, model = PIB_MODEL, { fetchText = async id => releaseText((await get(releaseUrl(id))).text) } = {}) {
  const row = (await db.all(`SELECT id, title, ministry, ai FROM pib WHERE ai LIKE '{"r":1%' AND ai NOT LIKE '%"s":%' AND ai NOT LIKE '%"st":3%' ORDER BY id DESC LIMIT 1`))[0];
  if (!row) return null;
  const ai = JSON.parse(row.ai);
  let text = "", err = "";
  try { text = await fetchText(row.id); } catch (e) { err = e.message; }
  if (!err && text.length < 100) err = "release text too short";
  if (!err) {
    try {
      const res = await client.messages.create({ model, max_tokens: 400, system: [{ type: "text", text: SUM_SYSTEM, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: `${row.ministry}\n${row.title}\n\n${text}` }] }, { job: "sum" });
      const s = res.content.filter(b => b.type === "text").map(b => b.text).join("").trim();
      if (s.length >= 40 && !/\b(the|this) (release|text|press release) (says|states|adds)\b/i.test(s)) ai.s = s.slice(0, 700); else err = "empty summary";
    } catch (e) { err = e.message; }
  }
  if (err) ai.st = (ai.st || 0) + 1;
  // A PIB block (403) stops the summaries for this run without counting against the release.
  if (err && /answered 403/.test(err)) { ai.st--; await setMeta(db, "pib_sum_error", `${new Date().toISOString()} ${err}`); }
  else if (err) await setMeta(db, "pib_sum_error", `${new Date().toISOString()} ${row.id} ${err.slice(0, 140)}`);
  await db.batch([["UPDATE pib SET ai = ? WHERE id = ?", [JSON.stringify(ai), row.id]]]);
  return ai.s ? row.id : 0;
}

// --- The day's brief (6 AM IST the next morning; older days once everything is judged) ----------------------
const BRIEF_SCHEMA = "CREATE TABLE IF NOT EXISTS pib_brief (day TEXT PRIMARY KEY, b TEXT NOT NULL, n INTEGER NOT NULL, at TEXT NOT NULL)";
export const BRIEF_SYSTEM = `You write the end-of-day brief of Indian government press releases (PIB) for MKT FLASH, read by Indian stock market investors who did not read the releases and want to catch up on the day from this brief alone.
You get the day's releases that matter for investors. Write one bullet per separate story, most important first; merge only releases about the same thing. Each bullet: what the government decided or announced, the key numbers (amounts, targets, dates, who gets what), and which sectors or kinds of listed companies it touches. One or two plain sentences, at most 45 words. A busy day gets a longer brief: a day with 15 important releases should have around 10-12 bullets. No advice, no hype.
Answer with only JSON: ["bullet", "bullet", …]`;
export async function makeBrief(db, client, day, model = PIB_MODEL, now = new Date().toISOString()) {
  await db.run(BRIEF_SCHEMA);
  const rows = await db.all(`SELECT id, title, ministry, ai FROM pib WHERE day = ? AND ai LIKE '{"r":1%' ORDER BY id`, day);
  if (!rows.length) { await db.batch([["INSERT OR REPLACE INTO pib_brief (day, b, n, at) VALUES (?, ?, 0, ?)", [day, "[]", now]]]); return 0; }
  const list = rows.slice(0, 40).map(r => { const a = JSON.parse(r.ai); return `- ${r.ministry} | ${r.title}${a.s ? " | " + a.s : a.w ? " | " + a.w : ""}`; }).join("\n");
  const res = await client.messages.create({ model, max_tokens: 4000, output_config: { effort: "low" }, system: [{ type: "text", text: BRIEF_SYSTEM, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: `Releases of ${day}:\n${list}` }] }, { job: "brief" });
  const text = res.content.filter(b => b.type === "text").map(b => b.text).join("");
  let b; try { b = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1)); } catch { b = null; }
  // Not clean JSON (seen live, 19 Dec): take the bullet lines instead.
  if (!Array.isArray(b)) b = text.split("\n").map(l => l.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, "").replace(/^"|",?$/g, "").trim()).filter(l => l.length > 15 && !/:$/.test(l) && !/^[\[\]{}]/.test(l) && !/^```/.test(l));
  if (!Array.isArray(b) || !b.length) throw new Error(`unreadable brief (${res.stop_reason || "?"}): ${text.replace(/\s+/g, " ").slice(0, 90)}`);
  b = b.map(x => String(x).trim().slice(0, 400)).filter(Boolean).slice(0, 14);
  await db.batch([["INSERT OR REPLACE INTO pib_brief (day, b, n, at) VALUES (?, ?, ?, ?)", [day, JSON.stringify(b), rows.length, now]]]);
  return b.length;
}
// Which days need a brief now: finished days without one (newest first), only once no release of that day is still
// waiting for its AI answer. Yesterday's waits for 6 AM IST and for its last look at PIB (`lastLook`; not after 7 AM,
// so a PIB outage can't hold it back). Owner, 22 Dec: at 10 PM the same day, later releases were in no brief.
// A brief of the last 7 days is made again if an Important release of that day was first seen after it was written.
// Raise BRIEF_V to remake every brief (2 = owner, 19 Dec: "more than enough for a user to catch up").
const BRIEF_V = "3";
export async function briefsDue(db, t) {
  await db.run(BRIEF_SCHEMA);
  if ((await getMeta(db, "pib_brief_v")) !== BRIEF_V) {
    await db.batch([["DELETE FROM pib_brief", []], ["DELETE FROM meta WHERE k LIKE 'pib_brief_fail_%'", []]]);
    await setMeta(db, "pib_brief_v", BRIEF_V);
  }
  const today = istDay(t), yest = prevDay(today), h = istHour(t);
  const yestReady = h >= 7 || (h === 6 && (await getMeta(db, "pib_last_look")) === yest);
  const have = new Set((await db.all("SELECT day FROM pib_brief")).map(r => r.day));
  const from = istDay(new Date(t.getTime() - 7 * 864e5));
  for (const r of await db.all(`SELECT DISTINCT p.day FROM pib p JOIN pib_brief b ON b.day = p.day WHERE p.day >= ? AND p.ai LIKE '{"r":1%' AND p.seen > b.at`, from)) have.delete(r.day);
  const waiting = new Set((await db.all("SELECT DISTINCT day FROM pib WHERE ai IS NULL AND tries < 3")).map(r => r.day));
  const days = (await db.all("SELECT DISTINCT day FROM pib ORDER BY day DESC")).map(r => r.day);
  return days.filter(d => !have.has(d) && !waiting.has(d) && (d < yest || (d === yest && yestReady))).slice(0, BRIEF_PER_RUN);
}

// The finished day's brief for the Console's X queue (owner, 22 Dec), once a morning: only when it is final (last look done,
// nothing of that day waiting for the AI, no rewrite due). meta pib_x_queued = the day handed over.
export async function briefForX(db, t) {
  const h = istHour(t), yest = prevDay(istDay(t));
  if (h < 6 || h >= 12 || (await getMeta(db, "pib_x_queued")) === yest) return null;
  if (h === 6 && (await getMeta(db, "pib_last_look")) !== yest) return null;
  const br = (await db.all("SELECT day, n, b FROM pib_brief WHERE day = ? AND n > 0", yest))[0];
  if (!br || (await db.all("SELECT id FROM pib WHERE day = ? AND ai IS NULL AND tries < 3 LIMIT 1", yest)).length || (await briefsDue(db, t)).includes(yest)) return null;
  return { day: br.day, n: br.n, b: JSON.parse(br.b) };
}

// --- Important releases into the live feed (owner, 19 Dec: step 5) -----------------------------------------
// An RSS feed of today's Important releases, built straight from D1 for the hub (FEEDS entry with pib: true)
// and served at /pib/rss. Time = when MKT Flash first saw the release (PIB gives no time), like SEBI.
// Only releases first seen on their own day (the 3-month backfill never floods the live feed).
const xmlEsc = s => String(s).replace(/[<>&'"]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[c]));
export async function pibFeedXml(db, now = new Date()) {
  await pibSchema(db);
  const since = new Date(now.getTime() - 36 * 3600e3).toISOString();
  const rows = await db.all(`SELECT id, day, title, ministry, seen, ai FROM pib WHERE seen >= ? AND ai LIKE '{"r":1%' ORDER BY id DESC LIMIT 40`, since);
  const items = rows.filter(r => istDay(new Date(r.seen)) === r.day).map(r => {
    const a = JSON.parse(r.ai);
    return `<item><title>${xmlEsc(r.title)}</title><link>${xmlEsc(releaseUrl(r.id))}</link><guid isPermaLink="false">pib:${r.id}</guid>` +
      `<pubDate>${new Date(r.seen).toUTCString()}</pubDate><description>${xmlEsc(a.s || a.w || r.ministry)}</description></item>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>PIB · Important releases (MKT Flash)</title><link>https://mktflash.in/pib</link><description>Government press releases marked Important by MKT Flash's AI</description>${items}</channel></rss>`;
}

// --- the timer's job ------------------------------------------------------------------------------------
// One run: today's page if due, else one step of the backfill; then judge what's new. Never throws.
export async function pibTick(db, env, t = new Date(), opts = {}) {
  const { client = null, fetchToday = fetchPibToday, fetchDay = fetchPibDay } = opts;
  await pibSchema(db);
  const log = { at: t.toISOString() };
  try {
    const stop = env.PIB_BACK_TO || istDay(new Date(t.getTime() - BACK_DAYS * 864e5));
    const next = (await getMeta(db, "pib_back_next")) || prevDay(istDay(t));
    const backfilling = next >= stop && (await getMeta(db, "pib_back_off")) !== "1";
    // "Older days still loading" only while a real backlog is left (the window moves a day each day).
    const busy = backfilling && Date.parse(next) - Date.parse(stop) > 2 * 864e5 ? "1" : "0";
    if ((await getMeta(db, "pib_back_busy")) !== busy) await setMeta(db, "pib_back_busy", busy);
    if (pibDue(t, backfilling ? 5 : Math.max(1, +env.PIB_EVERY || 1))) {
      const p = await fetchToday();
      log.day = p.day; log.found = p.items.length;
      log.added = p.day ? await savePib(db, p.day, p.items, t.toISOString()) : 0;
      await setMeta(db, "pib_last_ok", t.toISOString());
    } else {
      const look = await lastLook(db, t);
      // Backfill: one past day per run, from yesterday back to BACK_DAYS ago (or PIB_BACK_TO).
      if (look) {
        const p = await fetchDay(look.day);
        log.lastLook = look.day; log.found = p.items.length;
        log.added = await savePib(db, look.day, p.items, t.toISOString());
        if (!look.n) await setMeta(db, "pib_last_look", look.yest);
        await setMeta(db, "pib_look", `${look.yest}:${look.n + 1}`);
      } else if (backfilling) {
        const p = await fetchDay(next);
        log.back = next; log.found = p.items.length;
        log.added = await savePib(db, next, p.items, t.toISOString());
        await setMeta(db, "pib_back_next", prevDay(next));
      }
    }
  } catch (e) {
    log.error = e.message.slice(0, 160);
    await setMeta(db, "pib_last_error", `${t.toISOString()} ${log.error}`).catch(() => {});
  }
  if (client) {
    const model = env.PIB_MODEL || PIB_MODEL;
    try { log.judged = await judgePending(db, client, model, istDay(t)); } catch (e) { log.aiError = e.message.slice(0, 160); }
    // One release page every 2 minutes at most (PIB blocks fast readers), newest Important first.
    if (t.getUTCMinutes() % 2 === 1) try {
      const key = `pib_sum_${istDay(t)}`, used = +(await getMeta(db, key)) || 0;
      if (used < SUM_DAY_MAX) { const r = await summarizeOne(db, client, model, opts.fetchText ? { fetchText: opts.fetchText } : {}); if (r !== null) { log.summary = r; await setMeta(db, key, used + 1); } }
    } catch (e) { log.sumError = e.message.slice(0, 160); }
    // One bad day never blocks the others (19 Dec: one day failed every minute); after 3 failed tries it gets an
    // empty brief (the page shows none) and is left alone.
    let due = []; try { due = await briefsDue(db, t); } catch (e) { log.briefError = e.message.slice(0, 160); }
    for (const d of due) {
      log.brief = (log.brief || []).concat(d);
      try { await makeBrief(db, client, d, model, t.toISOString()); }
      catch (e) {
        log.briefError = `${d} ${e.message}`.slice(0, 200);
        await setMeta(db, "pib_brief_error", `${t.toISOString()} ${log.briefError}`).catch(() => {});
        const k = `pib_brief_fail_${d}`, n = (+(await getMeta(db, k).catch(() => 0)) || 0) + 1;
        await setMeta(db, k, String(n)).catch(() => {});
        // (a real brief that couldn't be made again stays as it was)
        if (n >= 3) await db.batch([["INSERT INTO pib_brief (day, b, n, at) VALUES (?, ?, 0, ?) ON CONFLICT(day) DO UPDATE SET at = excluded.at", [d, "[]", t.toISOString()]]]).catch(() => {});
      }
    }
    if (opts.queueBrief) try {
      const br = await briefForX(db, t);
      if (br) { await opts.queueBrief(br); await setMeta(db, "pib_x_queued", br.day); log.xQueued = br.day; }
    } catch (e) { log.xError = e.message.slice(0, 160); }
  }
  return log;
}

// --- the page's question --------------------------------------------------------------------------------
// GET /pib?d=YYYY-MM-DD (default: the newest day with releases) →
//   { day, items: [{ id, title, ministry, seen, ai }], days: [[day, releases, relevant], …] newest first, status }
// Search every stored release (owner, 19 Dec: "one search bar does both"): every word (≥2 letters, max 8)
// must be in the title or ministry; newest first, ≤SEARCH_CAP rows + the total and per-day counts.
const SEARCH_CAP = 300;
export async function pibSearch(db, q) {
  const ws = [...new Set(String(q || "").slice(0, 100).toLowerCase().split(/\s+/).filter(w => w.length >= 2))].slice(0, 8);
  if (!ws.length) return { q: "", items: [], total: 0 };
  const esc = w => "%" + w.replace(/[\\%_]/g, c => "\\" + c) + "%";
  // "#coal" / "#psu_banks" = a feed tag the AI gave (tap a tag on the page); other words = title, ministry, or the AI's
  // Highlights, one-line why, area and tags (owner, 24 Dec); the same places as the page's own filter.
  const ai = k => `COALESCE(json_extract(ai, '$.${k}'), '')`;
  const text = `title || ' ' || ministry || ' ' || CASE WHEN json_valid(ai) THEN ${["s", "w", "a", "t"].map(ai).join(" || ' ' || ")} ELSE '' END`;
  const tagOf = w => w.slice(1).replace(/_/g, " ").toUpperCase();
  const where = ws.map(w => w[0] === "#" ? "ai LIKE ?" : `LOWER(${text}) LIKE ? ESCAPE '\\'`).join(" AND ");
  const args = ws.flatMap(w => w[0] === "#" ? [`%"${tagOf(w).replace(/["%_\\]/g, "")}"%`] : [esc(w)]);
  const total = (await db.all(`SELECT COUNT(*) AS n FROM pib WHERE ${where}`, ...args))[0]?.n || 0;
  const items = (await db.all(`SELECT id, day, title, ministry, seen, ai FROM pib WHERE ${where} ORDER BY day DESC, id DESC LIMIT ${SEARCH_CAP}`, ...args))
    .map(r => ({ id: r.id, day: r.day, title: r.title, ministry: r.ministry, seen: r.seen, ai: r.ai ? JSON.parse(r.ai) : null }));
  return { q: ws.join(" "), items, total, cap: SEARCH_CAP };
}
export async function pibAnswer(db, params) {
  await pibSchema(db);
  if (params.has("q")) return pibSearch(db, params.get("q"));
  // The home page's PIB dot (owner, 19 Dec): the newest day that has a real brief.
  if (params.has("brief")) { await db.run(BRIEF_SCHEMA); return { brief: (await db.all("SELECT day FROM pib_brief WHERE n > 0 ORDER BY day DESC LIMIT 1"))[0]?.day || null }; }
  const days = (await db.all("SELECT day, COUNT(*) AS n, SUM(CASE WHEN ai LIKE '{\"r\":1%' THEN 1 ELSE 0 END) AS rel FROM pib GROUP BY day ORDER BY day DESC")).map(r => [r.day, r.n, r.rel || 0]);
  const want = params.get("d");
  const day = /^\d{4}-\d{2}-\d{2}$/.test(want || "") ? want : days[0]?.[0] || istDay(new Date());
  const items = (await db.all("SELECT id, title, ministry, seen, ai FROM pib WHERE day = ? ORDER BY id DESC", day))
    .map(r => ({ id: r.id, title: r.title, ministry: r.ministry, seen: r.seen, ai: r.ai ? JSON.parse(r.ai) : null }));
  const lastOk = await getMeta(db, "pib_last_ok"), backNext = (await getMeta(db, "pib_back_busy")) === "0" ? null : await getMeta(db, "pib_back_next");
  await db.run(BRIEF_SCHEMA);
  const br = (await db.all("SELECT b, n, at FROM pib_brief WHERE day = ?", day))[0];
  const brief = br && br.n ? { b: JSON.parse(br.b), n: br.n, at: br.at } : null;
  return { day, items, days, lastOk, brief, backTo: backNext ? istDay(new Date(Date.parse(`${backNext}T12:00:00+05:30`) + 864e5)) : null };
}
// For /stats-style checks (no secrets).
export async function pibStatus(db) {
  await pibSchema(db);
  await db.run(BRIEF_SCHEMA);
  const n = (await db.all(`SELECT COUNT(*) AS n, SUM(ai IS NULL) AS waiting, SUM(ai LIKE '{"r":1%') AS imp, SUM(ai LIKE '%"s":%') AS sum FROM pib`))[0];
  const briefs = (await db.all("SELECT COUNT(*) AS n FROM pib_brief WHERE n > 0"))[0].n;
  const m = Object.fromEntries((await db.all("SELECT k, v FROM meta WHERE k LIKE 'pib_%' ORDER BY k DESC LIMIT 24")).map(r => [r.k, r.v]));
  return { releases: n.n, waitingForAi: n.waiting || 0, important: n.imp || 0, summaries: n.sum || 0, briefs, ...m };
}
