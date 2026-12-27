// AI cost meter (owner, 20 Dec: "all AI related costs tracked daily for each page and total, in the Console").
// Every answer from Anthropic carries its real token counts (`usage`). apiClient (rate.js) hands them to `meterUse`,
// which adds them to one D1 row per IST day + page + model + batch/direct. The Console turns tokens into dollars with
// PRICE below (list prices, $ per million tokens); Message Batches are billed at half price.
// Pages: "Live feed" (Rater: Important/Notable, tags, repeat check, summaries, guide), "Insights", "PIB", "Signals", "Paper".

// $ per million tokens: [input, output, cache read]. Cache writes: 5-minute = 1.25 x input, 1-hour = 2 x input.
export const PRICE = {
  "claude-opus-5-6": [4, 20, 0.2],
  "claude-opus-5-5": [4, 20, 0.2],
  "claude-sonnet-5-6": [2, 10, 0.1],
  "claude-sonnet-5-5": [2, 10, 0.1],
  "claude-haiku-5-5": [0.1, 0.5, 0.01],
};
export const SEARCH_PRICE = 10 / 1000; // $ per web search
const FALLBACK = [4, 20, 0.2]; // unknown model: priced like Opus (never under-reports)

const istDay = (t = Date.now()) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);

let ready = null; // one CREATE per isolate
function table(db) {
  return (ready ||= db.prepare(`CREATE TABLE IF NOT EXISTS ai_use (day TEXT NOT NULL, page TEXT NOT NULL, model TEXT NOT NULL,
    batch INTEGER NOT NULL, n INTEGER NOT NULL DEFAULT 0, i INTEGER NOT NULL DEFAULT 0, o INTEGER NOT NULL DEFAULT 0,
    cr INTEGER NOT NULL DEFAULT 0, cw5 INTEGER NOT NULL DEFAULT 0, cw1 INTEGER NOT NULL DEFAULT 0, ws INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, page, model, batch))`).run().catch(e => { ready = null; throw e; }));
}

// One answer's usage → the numbers we keep.
export function useOf(u = {}) {
  const cc = u.cache_creation || {};
  const cwAll = u.cache_creation_input_tokens || 0;
  const cw1 = cc.ephemeral_1h_input_tokens || 0;
  return { i: u.input_tokens || 0, o: u.output_tokens || 0, cr: u.cache_read_input_tokens || 0,
    cw1, cw5: Math.max(0, (cc.ephemeral_5m_input_tokens ?? cwAll - cw1) || 0), ws: u.server_tool_use?.web_search_requests || 0 };
}

// The same per JOB (owner, 26 Dec: "each page's analytics, what's happening, what model is used"): one row per day + page +
// job + model + batch/direct, `u` = things handled (headlines, titles…), `at` = its last answer. Jobs = worker/aijobs.js.
// ai_use above stays the total: days before 26 Dec have no jobs. Radar keeps its own table (radar_use, worker/radar.js).
let jobsReady = null;
export function jobTable(db) {
  return (jobsReady ||= db.prepare(`CREATE TABLE IF NOT EXISTS ai_job (day TEXT NOT NULL, page TEXT NOT NULL, job TEXT NOT NULL, model TEXT NOT NULL,
    batch INTEGER NOT NULL, n INTEGER NOT NULL DEFAULT 0, u INTEGER NOT NULL DEFAULT 0, i INTEGER NOT NULL DEFAULT 0, o INTEGER NOT NULL DEFAULT 0,
    cr INTEGER NOT NULL DEFAULT 0, cw5 INTEGER NOT NULL DEFAULT 0, cw1 INTEGER NOT NULL DEFAULT 0, ws INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, page, job, model, batch))`).run().catch(e => { jobsReady = null; throw e; }));
}
// Which job a bulk answer belongs to: its custom_id's beginning.
const BULK_JOB = Object.freeze({ Insights: { s_: "score", w_: "whole", b_: "points" } });

// Add `count` answers' usage (already summed) to today's row. Never throws: a meter must not break the AI work.
export async function meterUse(db, page, model, use, batch = false, count = 1, t = Date.now(), job = null, units = count) {
  if (!db || !model) return;
  try {
    await table(db);
    await db.prepare(`INSERT INTO ai_use (day, page, model, batch, n, i, o, cr, cw5, cw1, ws) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (day, page, model, batch) DO UPDATE SET n = n + excluded.n, i = i + excluded.i, o = o + excluded.o,
      cr = cr + excluded.cr, cw5 = cw5 + excluded.cw5, cw1 = cw1 + excluded.cw1, ws = ws + excluded.ws`)
      .bind(istDay(t), page, model, batch ? 1 : 0, count, use.i, use.o, use.cr, use.cw5, use.cw1, use.ws).run();
  } catch {}
  if (job) try {
    await jobTable(db);
    await db.prepare(`INSERT INTO ai_job (day, page, job, model, batch, n, u, i, o, cr, cw5, cw1, ws, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (day, page, job, model, batch) DO UPDATE SET n = n + excluded.n, u = u + excluded.u, i = i + excluded.i, o = o + excluded.o,
      cr = cr + excluded.cr, cw5 = cw5 + excluded.cw5, cw1 = cw1 + excluded.cw1, ws = ws + excluded.ws, at = excluded.at`)
      .bind(istDay(t), page, job, model, batch ? 1 : 0, count, units, use.i, use.o, use.cr, use.cw5, use.cw1, use.ws, t).run();
  } catch {}
}

// Batch results (JSON lines): one meter write per job + model.
export async function meterBatch(db, page, text) {
  const by = new Map();
  for (const line of String(text || "").split("\n")) {
    if (!line.trim()) continue;
    let m, job; try { const x = JSON.parse(line); m = x.result?.message; job = BULK_JOB[page]?.[String(x.custom_id).slice(0, 2)] || ""; } catch { continue; }
    if (!m?.model) continue;
    const u = useOf(m.usage), k0 = job + "|" + m.model, s = by.get(k0) || { n: 0, i: 0, o: 0, cr: 0, cw5: 0, cw1: 0, ws: 0 };
    s.n++; for (const k of ["i", "o", "cr", "cw5", "cw1", "ws"]) s[k] += u[k];
    by.set(k0, s);
  }
  for (const [k, s] of by) { const [job, model] = k.split("|"); await meterUse(db, page, model, s, true, s.n, Date.now(), job || null); }
}

// Test runs (owner, 27 Dec: "add a tab calling Test Runs"): tests run on GitHub, on the site's key, so they are on Anthropic's bill
// but not in ai_use. Each run stores its own rows here (tools/ai-tests). usd = a cost taken from the log of a run from before that; est = estimated.
export const testTable = `CREATE TABLE IF NOT EXISTS ai_test (run TEXT NOT NULL, test TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, day TEXT NOT NULL,
  model TEXT NOT NULL, batch INTEGER NOT NULL DEFAULT 0, n INTEGER NOT NULL DEFAULT 0, i INTEGER NOT NULL DEFAULT 0, o INTEGER NOT NULL DEFAULT 0, cr INTEGER NOT NULL DEFAULT 0,
  cw5 INTEGER NOT NULL DEFAULT 0, cw1 INTEGER NOT NULL DEFAULT 0, ws INTEGER NOT NULL DEFAULT 0, usd REAL, est INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (run, model, batch))`;
let testsReady = null;
export async function testUse(db, from) { // db = the raw D1 binding or our d1() wrapper
  if (!db.prepare) { await db.run(testTable.replace(/\s+/g, " ")); return db.all("SELECT * FROM ai_test WHERE day >= ?", from); }
  await (testsReady ||= db.prepare(testTable).run().catch(e => { testsReady = null; throw e; }));
  return (await db.prepare("SELECT * FROM ai_test WHERE day >= ?").bind(from).all()).results || [];
}

// Dollars for one row.
export function costOf(r) {
  if (r.usd != null) return r.usd; // a test's cost from its log
  const p = PRICE[r.model] || PRICE[Object.keys(PRICE).find(k => String(r.model).startsWith(k))] || FALLBACK;
  const tokens = (r.i * p[0] + r.o * p[1] + r.cr * p[2] + r.cw5 * p[0] * 1.25 + r.cw1 * p[0] * 2) / 1e6;
  return (r.batch ? tokens / 2 : tokens) + r.ws * SEARCH_PRICE;
}

// Console answer: last `days` IST days, per day + page + model, with dollars.
export async function costReport(db, days = 35) {
  await table(db);
  const from = istDay(Date.now() - (days - 1) * 864e5);
  const rows = (await db.prepare("SELECT * FROM ai_use WHERE day >= ? ORDER BY day DESC").bind(from).all()).results || [];
  return { today: istDay(), since: rows.length ? rows[rows.length - 1].day : null,
    rows: rows.map(r => ({ day: r.day, page: r.page, model: r.model, batch: r.batch, n: r.n, i: r.i, o: r.o, cr: r.cr, cw: r.cw5 + r.cw1, ws: r.ws, usd: Math.round(costOf(r) * 1e4) / 1e4 })) };
}

// Public, harmless check (GET /reads/status → meter): how many answers were metered today per page. No dollars.
export async function meterCalls(db) {
  await table(db);
  const rows = (await db.prepare("SELECT page, SUM(n) AS n FROM ai_use WHERE day = ? GROUP BY page").bind(istDay()).all()).results || [];
  return Object.fromEntries(rows.map(r => [r.page, r.n]));
}
// The same per job, for a look from outside that every job is counted (GET /reads/status → meterJobs). No dollars.
export async function meterJobs(db) {
  await jobTable(db);
  const out = {};
  for (const r of (await db.prepare("SELECT page, job, SUM(n) AS n FROM ai_job WHERE day = ? GROUP BY page, job").bind(istDay()).all()).results || []) (out[r.page] ||= {})[r.job] = r.n;
  return out;
}
