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
const AI_DAY_MAX = 4000;        // releases judged per day at most (cost guard; ~150/day normally)
export const PIB_MODEL = "claude-haiku-5-5";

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
  const known = new Set((await db.all(`SELECT id FROM pib WHERE id IN (${items.map(() => "?").join(",")})`, ...items.map(i => i.id))).map(r => r.id));
  await db.batch(items.map(it => known.has(it.id)
    ? ["UPDATE pib SET day = ?, title = ?, ministry = ? WHERE id = ?", [day, it.title, it.ministry, it.id]]
    : ["INSERT INTO pib (id, day, title, ministry, seen) VALUES (?, ?, ?, ?, ?)", [it.id, day, it.title, it.ministry, now]]));
  return items.filter(it => !known.has(it.id)).length;
}

const getMeta = async (db, k) => (await db.all("SELECT v FROM meta WHERE k = ?", k))[0]?.v ?? null;
const setMeta = (db, k, v) => db.batch([["INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)", [k, String(v)]]]);
const istDay = t => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(t);
const prevDay = d => istDay(new Date(Date.parse(`${d}T12:00:00+05:30`) - 864e5));

// When to read today's page: every 5 minutes 8 AM-10 PM IST, every 30 minutes at night.
// Daytime (8 AM-10 PM IST): every `every` minutes (owner, 19 Dec: every minute once the history is loaded; 5 while
// the backfill still needs the other minutes). Night: every 30 minutes.
export function pibDue(t, every = 1) {
  const ist = new Date(t.getTime() + 5.5 * 3600e3), h = ist.getUTCHours(), m = ist.getUTCMinutes();
  return h >= 8 && h < 22 ? m % every === 0 : m % 30 === 0;
}

// --- Claude Haiku: is it market-relevant? ---------------------------------------------------------------
export const PIB_SYSTEM = `You screen Indian government press releases (PIB, Press Information Bureau) for MKT FLASH, a news site read by Indian stock market investors.

For each release (ministry + title) decide whether it is MARKET-RELEVANT: something that could matter to listed companies, a sector, markets, the economy or investors. For example:
- policy decisions, Cabinet approvals, new or changed schemes and incentives (PLI, subsidies), budgets and spending
- taxes, customs or export duties, GST, tariffs, trade agreements, export or import rules, minimum prices (MSP)
- rules and regulation for a sector, approvals and bans, auctions (coal or mineral blocks, spectrum), disinvestment, PSU news
- big government orders and contracts (defence, railways, roads, ports, power), infrastructure projects with money or dates
- economic data and official numbers (inflation, GDP, trade, industrial output, core sector, GST collections, tax collections)
- energy, fuel, power, mining, commodities, agriculture output, monsoon and crop estimates

NOT relevant: greetings, condolences, tributes, ceremonies, convocations, speeches and visits without a decision or number, awareness campaigns, culture, sports, routine meetings, appointments of junior officials, "Year End Review" summaries of old news.
If unsure, answer not relevant: a wrong pick is worse than a missed one.

Answer with only JSON, one entry per release, same order:
[{"id": <id>, "r": 1 or 0, "a": "<area, 1-3 words, e.g. Exports, Defence orders, GST, Coal, Railways, Economic data; only if r is 1>", "w": "<only if r is 1: one plain sentence, at most 18 words, on what it means for investors>"}]`;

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
    out.set(id, r ? { r, a: String(x.a || "").slice(0, 40), w: String(x.w || "").slice(0, 200) } : { r: 0 });
  }
  return out;
}
export async function judgePib(client, rows, model = PIB_MODEL) {
  const res = await client.messages.create({
    model, max_tokens: 3000,
    system: [{ type: "text", text: PIB_SYSTEM, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: rows.map(r => `id ${r.id} | ${r.ministry} | ${r.title}`).join("\n") }],
  });
  if (res.stop_reason === "refusal") return null;
  return readPibAnswer(res.content.filter(b => b.type === "text").map(b => b.text).join(""), rows.map(r => r.id));
}
// Judge releases that have no answer yet (newest first, so today's come before the backfill).
export async function judgePending(db, client, model = PIB_MODEL, today = istDay(new Date())) {
  const key = `pib_ai_${today}`;
  let used = +(await getMeta(db, key)) || 0;
  let done = 0;
  while (done < AI_PER_RUN && used < AI_DAY_MAX) {
    const rows = await db.all("SELECT id, title, ministry FROM pib WHERE ai IS NULL AND tries < 3 ORDER BY id DESC LIMIT ?", AI_BATCH);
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

// --- the timer's job ------------------------------------------------------------------------------------
// One run: today's page if due, else one step of the backfill; then judge what's new. Never throws.
export async function pibTick(db, env, t = new Date(), { client = null, fetchToday = fetchPibToday, fetchDay = fetchPibDay } = {}) {
  await pibSchema(db);
  const log = { at: t.toISOString() };
  try {
    const stop = env.PIB_BACK_TO || istDay(new Date(t.getTime() - BACK_DAYS * 864e5));
    const next = (await getMeta(db, "pib_back_next")) || prevDay(istDay(t));
    const backfilling = next >= stop && (await getMeta(db, "pib_back_off")) !== "1";
    if (pibDue(t, backfilling ? 5 : Math.max(1, +env.PIB_EVERY || 1))) {
      const p = await fetchToday();
      log.day = p.day; log.found = p.items.length;
      log.added = p.day ? await savePib(db, p.day, p.items, t.toISOString()) : 0;
      await setMeta(db, "pib_last_ok", t.toISOString());
    } else {
      // Backfill: one past day per run, from yesterday back to BACK_DAYS ago (or PIB_BACK_TO).
      if (backfilling) {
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
  if (client) { try { log.judged = await judgePending(db, client, env.PIB_MODEL || PIB_MODEL, istDay(t)); } catch (e) { log.aiError = e.message.slice(0, 160); } }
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
  const where = ws.map(() => "(LOWER(title) LIKE ? ESCAPE '\\' OR LOWER(ministry) LIKE ? ESCAPE '\\')").join(" AND ");
  const args = ws.flatMap(w => [esc(w), esc(w)]);
  const total = (await db.all(`SELECT COUNT(*) AS n FROM pib WHERE ${where}`, ...args))[0]?.n || 0;
  const items = (await db.all(`SELECT id, day, title, ministry, seen, ai FROM pib WHERE ${where} ORDER BY day DESC, id DESC LIMIT ${SEARCH_CAP}`, ...args))
    .map(r => ({ id: r.id, day: r.day, title: r.title, ministry: r.ministry, seen: r.seen, ai: r.ai ? JSON.parse(r.ai) : null }));
  return { q: ws.join(" "), items, total, cap: SEARCH_CAP };
}
export async function pibAnswer(db, params) {
  await pibSchema(db);
  if (params.has("q")) return pibSearch(db, params.get("q"));
  const days = (await db.all("SELECT day, COUNT(*) AS n, SUM(CASE WHEN ai LIKE '{\"r\":1%' THEN 1 ELSE 0 END) AS rel FROM pib GROUP BY day ORDER BY day DESC")).map(r => [r.day, r.n, r.rel || 0]);
  const want = params.get("d");
  const day = /^\d{4}-\d{2}-\d{2}$/.test(want || "") ? want : days[0]?.[0] || istDay(new Date());
  const items = (await db.all("SELECT id, title, ministry, seen, ai FROM pib WHERE day = ? ORDER BY id DESC", day))
    .map(r => ({ id: r.id, title: r.title, ministry: r.ministry, seen: r.seen, ai: r.ai ? JSON.parse(r.ai) : null }));
  const lastOk = await getMeta(db, "pib_last_ok"), backNext = await getMeta(db, "pib_back_next");
  return { day, items, days, lastOk, backTo: backNext ? istDay(new Date(Date.parse(`${backNext}T12:00:00+05:30`) + 864e5)) : null };
}
// For /stats-style checks (no secrets).
export async function pibStatus(db) {
  await pibSchema(db);
  const n = (await db.all("SELECT COUNT(*) AS n, SUM(ai IS NULL) AS waiting FROM pib"))[0];
  const m = Object.fromEntries((await db.all("SELECT k, v FROM meta WHERE k LIKE 'pib_%' ORDER BY k DESC LIMIT 12")).map(r => [r.k, r.v]));
  return { releases: n.n, waitingForAi: n.waiting || 0, ...m };
}
