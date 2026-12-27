// AI costs in the Console, page by page and job by job (owner, 26 Dec: "each page's analytics, what's happening, what
// model is used, just like what we did for radar"). GET /ai/costs (master key) → docs/console-costs.js draws it and holds
// the plain-words description of each job. Real tokens per job = D1 ai_job (worker/aicost.js), per page = ai_use (since 20 Dec).
// NEW AI JOB = give its call { job: "<id>" } (rate.js apiClient), one line here, one line of words in docs/console-costs.js.
import { costOf, jobTable, meterCalls, testUse, PRICE } from "./aicost.js";
import { MODEL, SCREEN_MODEL, TAG_MODEL, SUMMARY_MODEL, SHORT_MODEL } from "./rate.js";
import { GROUP_MODEL } from "./group.js";
import { LINE_MODEL } from "./ownline.js";
import { PIB_MODEL } from "./pib.js";
import { READS_MODEL, SIFT_MODEL, BULLET_MODEL, SEARCH_MODEL, TEACH_FROM } from "./mustread.js";
import { ALT_MODELS } from "./altdata.js";
import { TWEET_MODEL } from "./tweet.js";
import { ASK_MODEL } from "./ask.js";
import { costs as radarCosts, radarSchema } from "./radar.js";
import { d1 } from "./archive.js";

// est = dollars one run is expected to cost until a real one is counted (tests, or worked out from the text sent).
// from = first whole day that looks like today's setup (older days don't count for "a usual month").
// was(model, batch) = which job an answer from before the split must have been; null = can't be told apart.
export const PAGES = env => [
  { id: "live", page: "Live feed", from: "2026-12-25", was: m => /opus/.test(m) ? "rate" : /sonnet/.test(m) ? "red" : null, jobs: [
    { id: "group", model: env.GROUP_MODEL || GROUP_MODEL, est: 0.0001 }, { id: "screen", model: env.SCREEN_MODEL || SCREEN_MODEL, est: 0.0002 },
    { id: "rate", model: env.AI_MODEL || MODEL, est: 0.002 }, { id: "red", model: env.SUMMARY_MODEL || SUMMARY_MODEL, est: 0.005 },
    { id: "short", model: env.SHORT_MODEL || SHORT_MODEL, est: 0.0005 }, { id: "tag", model: env.TAG_MODEL === "same" ? env.AI_MODEL || MODEL : env.TAG_MODEL || TAG_MODEL, est: 0.0001 },
    { id: "line", model: env.LINE_MODEL || LINE_MODEL, est: 0.00015 }, { id: "linecheck", model: env.LINE_MODEL || LINE_MODEL, est: 0.00015 },
    { id: "guide", model: env.AI_MODEL || MODEL, est: 0.1 }, { id: "guidetry", model: env.AI_MODEL || MODEL, est: 0.003 } ] },
  { id: "insights", page: "Insights", from: "2026-12-22", was: (m, b) => b ? /sonnet/.test(m) ? "points" : "score" : null, jobs: [
    { id: "sift", model: env.READS_SIFT_MODEL || SIFT_MODEL, est: 0.0004 }, { id: "score", model: env.READS_MODEL || READS_MODEL, batch: env.READS_BATCH === "0" ? 0 : 1, est: 0.0028 },
    { id: "whole", model: env.READS_MODEL || READS_MODEL, batch: 1, est: 0.0046 },
    { id: "points", model: env.READS_POINTS_MODEL || BULLET_MODEL, batch: 1, est: 0.0032 }, { id: "search", model: SEARCH_MODEL, est: 0.02 },
    { id: "taste", model: env.READS_MODEL || READS_MODEL, est: 0.12 } ] },
  { id: "pib", page: "PIB", from: "2026-12-22", was: () => null, jobs: ["judge", "sum", "brief"].map((id, i) => ({ id, model: env.PIB_MODEL || PIB_MODEL, est: [0.0004, 0.0003, 0.001][i] })) },
  { id: "signals", page: "Signals", from: "2026-12-22", was: () => null, jobs: [
    { id: "edition", model: env.ALT_PULSE_MODEL || ALT_MODELS.pulse, est: 0.04 }, ...["figures", "fuel", "pmi"].map((id, i) => ({ id, model: env.ALT_PDF_MODEL || ALT_MODELS.pdf, est: [0.0005, 0.003, 0.0005][i] })),
    { id: "hist", model: env.ALT_PULSE_MODEL || ALT_MODELS.pulse, est: 0.1 } ] },
  { id: "x", page: "X posts", from: "2026-12-22", was: () => "tweet", jobs: [{ id: "tweet", model: env.TWEET_MODEL || TWEET_MODEL, est: 0.008 }] },
  { id: "archive", page: "Archive", from: "2026-12-27", was: () => null, jobs: ["askplan", "ask"].map((id, i) => ({ id, model: env.ASK_MODEL || ASK_MODEL, est: [0.0002, 0.0015][i] })) },
];
const USE = ["n", "i", "o", "cr", "cw5", "cw1", "ws"], istDay = (t = Date.now()) => new Date(+t + 5.5 * 3600e3).toISOString().slice(0, 10);

export async function siteCosts(binding, env = {}, t = new Date()) {
  const db = d1(binding), today = istDay(t), back = n => istDay(t.getTime() - n * 864e5), month = today.slice(0, 7), from = [month + "-01", back(29)].sort()[0], week = back(7);
  await meterCalls(binding); await jobTable(binding); // the tables exist
  const [meter, own] = await Promise.all([db.all("SELECT * FROM ai_use WHERE day >= ?", from), db.all("SELECT * FROM ai_job")]);
  const usd = (l, f = () => true) => l.reduce((n, r) => n + (f(r) ? costOf(r) : 0), 0), num = (l, k = "n") => l.reduce((n, r) => n + (r[k] || 0), 0);
  const cat = PAGES(env), known = new Set([...cat.map(p => p.page), "Radar"]);
  const page = (p, name, was, jobs, start) => {
    const all = meter.filter(r => r.page === name), mine = own.filter(r => r.page === name), rows = mine.filter(r => r.day >= from), split = mine.map(r => r.day).sort()[0] || null;
    // What the page's total holds and the jobs don't: days before the split, by model where the model tells the job.
    for (const a of all) {
      const l = mine.filter(r => r.day === a.day && r.model === a.model && r.batch === a.batch), left = { day: a.day, model: a.model, batch: a.batch, job: was(a.model, a.batch) || "old", u: 0 };
      for (const k of USE) left[k] = Math.max(0, a[k] - num(l, k));
      if (left.n || left.i || left.o) rows.push(left);
    }
    const days = []; for (let i = 29; i >= 0; i--) { const d = back(i), l = rows.filter(r => r.day === d), o = {}; for (const r of l) o[r.job] = (o[r.job] || 0) + costOf(r); if (l.length || days.length) days.push({ d, ...o }); }
    const has = new Set(all.map(r => r.day)), first = [...has].sort()[0], whole = []; for (let i = 1; i <= 7; i++) { const d = back(i); if (d >= start && first && d >= first) whole.push(d); } // a day without any AI counts as a whole day too
    const apart = whole.filter(d => split && d > split), sum = l => ({ usd: usd(l), n: num(l), u: num(l, "u") }), of = id => rows.filter(r => r.job === id), td = l => l.filter(r => r.day === today), mo = l => l.filter(r => r.day.startsWith(month));
    const job = j => { const l = of(j.id), e = mine.filter(r => r.job === j.id), b = e.filter(r => apart.includes(r.day)), n = num(e);
      return { ...j, batch: j.batch || 0, today: sum(td(l)), month: sum(mo(l)), one: n ? usd(e) / n : null, at: Math.max(0, ...e.map(r => r.at)) || null, base: apart.length ? Object.fromEntries(USE.map(k => [k, num(b, k) / apart.length])) : null }; };
    return { id: p, page: name, today: usd(td(rows)), month: usd(mo(rows)), n: num(td(rows)), usual: whole.length ? usd(rows, r => whole.includes(r.day)) / whole.length * 30.4 : null, whole: whole.length, apart: apart.length, split, days, jobs: jobs.map(job),
      old: { today: sum(td(of("old"))), month: sum(mo(of("old"))) }, models: [...new Set(jobs.map(j => j.model))] };
  };
  const pages = cat.map(p => page(p.id, p.page, p.was, p.jobs, p.from));
  for (const name of new Set(meter.map(r => r.page))) if (!known.has(name)) pages.push({ ...page("gone:" + name, name, () => null, [], "9999"), gone: true }); // Paper, taken off on 24 Dec
  let radar; try { await radarSchema(db); radar = await radarCosts(db, env, t); } catch (e) { radar = { error: String(e.message || e).slice(0, 160) }; }
  const models = [...new Set(meter.map(r => r.model))].map(m => ({ m, today: usd(meter, r => r.model === m && r.day === today), month: usd(meter, r => r.model === m && r.day.startsWith(month)), n: num(meter.filter(r => r.model === m && r.day === today)) })).sort((a, b) => b.month - a.month);
  // Test runs on GitHub: one entry per run, its models together. They never count as part of "a usual month".
  const runs = new Map(), tl = await testUse(binding, from).catch(() => []);
  for (const r of tl) { const o = runs.get(r.run) || { test: r.test, note: r.note, at: r.at, day: r.day, n: 0, usd: 0, est: 0, models: [] }; o.n += r.n; o.usd += costOf(r); o.est ||= r.est; for (const m of r.model.split(",")) if (m && !o.models.includes(m)) o.models.push(m); // an older run: all its models in one row
    runs.set(r.run, o); }
  const tests = { today: usd(tl, r => r.day === today), yesterday: usd(tl, r => r.day === back(1)), month: usd(tl, r => r.day.startsWith(month)), runs: [...runs.values()].sort((a, b) => b.at - a.at) };
  const y = back(1);
  return { at: t.getTime(), today, month, since: meter.map(r => r.day).sort()[0] || null, sum: { today: usd(meter, r => r.day === today), yesterday: usd(meter, r => r.day === y), month: usd(meter, r => r.day.startsWith(month)), n: num(meter.filter(r => r.day === today)) }, pages, radar, tests, models, price: PRICE, tasteFrom: env.READS_TEACH_FROM || TEACH_FROM };
}
