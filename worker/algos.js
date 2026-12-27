// Version history of everything we tell the AIs (owner, 27 Dec: "save the version files of all algorithms, all of this should be
// available to me on console"; Console → Content & AI → Version history, docs/console-algos.js).
//
// One row per version in D1 table `algo` (made by worker/feedalgo.js too: same table, its own names feed-…):
//   name "<page>.<job>" (job = the id in aijobs.js / radar.js), v 1, 2, 3…, at = since when, state live | old,
//   text = the whole instruction, note = why it changed, info = {model, side, test}.
// A new version is saved BY ITSELF: after every deploy the minute timer compares the texts in the code with the newest rows
// (algoTick). Its "why" and the test's result are added with tools/algo/history.mjs. The texts live only in the database: the
// repository is public, so never commit a readable collection of them.
//
// NEW AI JOB = one line in JOBS here (check-algos.mjs fails otherwise) and its text in `texts`.
// GOING BACK to an older version: copy its text from the Console into the code (or ask Claude to), test, publish. It becomes a new version.
import * as rate from "./rate.js";
import { GROUP_SYSTEM } from "./group.js";
import { TAG_SYSTEM } from "./tags.js";
import { WRITE, CHECK } from "./ownline.js";
import * as reads from "./mustread.js";
import { PIB_SYSTEM, SUM_SYSTEM, BRIEF_SYSTEM } from "./pib.js";
import * as alt from "./altdata.js";
import { TWEET_SYSTEM } from "./tweet.js";
import { PLAN_SYSTEM, ANSWER_SYSTEM } from "./ask.js";
import * as radar from "./radar.js";
import { POLICY_SYSTEM, POLICY_MODEL } from "./policy-words.js";
import { PAGES } from "./aijobs.js";
import { checkupKey, unseal } from "./checkup.js";

// [name, page, title, what it does, {same: other jobs that get the same text, gone: 1 = no longer used, guide: table of the guides the AI wrote,
// own: 1 = saves its own rows in `algo` (the live feed's base and lessons, worker/feedalgo.js); no line in the Console while there are none}]
export const JOBS = [
  ["feed-base", "Live feed", "Important or Notable: the base", "Decides how big a headline is", { own: 1 }],
  ["feed-lessons", "Live feed", "Important or Notable: weekly lessons", "What your flags taught it, once you approved it", { own: 1 }],
  ["live.rate", "Live feed", "Important or Notable", "Decides how big a headline is"],
  ["live.screen", "Live feed", "First look and tags", "Drops routine headlines, sport and party politics, and gives the tags"],
  ["live.group", "Live feed", "Repeat check", "Is it the same news as an earlier headline?"],
  ["live.red", "Live feed", "Highlights, Important", "3 to 5 sentences from the article"],
  ["live.short", "Live feed", "Highlights, Notable", "2 or 3 sentences from the article"],
  ["live.line", "Live feed", "Line under the headline", "The publisher's description in our own words"],
  ["live.linecheck", "Live feed", "Second look at the line", "Is anything in the line added or changed?"],
  ["live.tag", "Live feed", "Tags on their own", "The backup when the first look gave no answer"],
  ["live.guide", "Live feed", "How the importance guide is written", "Turns your flags into a guide"],
  ["live.guides", "Live feed", "Importance guides", "What the AI wrote from your flags", { guide: "ai_guide" }],
  ["insights.score", "Insights", "Stars", "Scores each piece from 0 to 10", { same: ["insights.whole"] }],
  ["insights.sift", "Insights", "Title check", "Drops the obvious misses before anything is opened"],
  ["insights.points", "Insights", "Key points", "3 to 5 points from each piece with a star"],
  ["insights.search", "Insights", "AI web search", "Finds new pieces on sites that block us"],
  ["insights.taste", "Insights", "How the taste guide is written", "Turns your stars and hides into a guide"],
  ["insights.guides", "Insights", "Taste guides", "What the AI wrote from your stars and hides", { guide: "reads_guide" }],
  ["radar.read", "Radar", "Matching news to companies", "Your 13 checks, the big shocks and the wording", { same: ["radar.policy"] }],
  ["radar.group", "Radar", "Same development", "Puts stories about one development together"],
  ["radar.check", "Radar", "Company descriptions", "Writes them and keeps them up to date", { same: ["radar.first"] }],
  ["radar.moves", "Radar", "What moves a company", "The short list on each company"],
  ["radar.guide", "Radar", "How the weekly lessons are written", "Turns your Correct and Wrong marks into checks"],
  ["radar.guides", "Radar", "Weekly lessons", "What the AI wrote from your marks", { guide: "radar_guide" }],
  ["pib.judge", "PIB", "Important or not", "Marks what matters to investors, with the reason and tags"],
  ["pib.sum", "PIB", "Highlights", "2 or 3 sentences for each Important release"],
  ["pib.brief", "PIB", "The day's brief", "One line per story"],
  ["policy.highlights", "Policy", "Highlights on share pictures", "2 or 3 sentences for each policy"],
  ["signals.edition", "Signals", "Monthly edition", "The headline on top and a note for each row"],
  ["signals.figures", "Signals", "Figures from press releases", "Takes the number out of a release"],
  ["signals.fuel", "Signals", "Fuel reports", "Reads fuel sales from the ministry's PDF"],
  ["signals.pmi", "Signals", "PMI", "Reads the figure from our own headlines"],
  ["signals.hist", "Signals", "Missing history", "Finds older months of a series"],
  ["x.tweet", "X posts", "Suggested post", "The lines above a share picture"],
  ["archive.askplan", "Archive", "Ask: understanding the question", "Turns it into searches"],
  ["archive.ask", "Archive", "Ask: the answer", "Answers from the headlines found"],
  ["paper.sum", "No longer used", "Newspaper: summaries", "Removed with the Newspaper page on 24 Dec", { gone: 1 }],
  ["paper.brief", "No longer used", "Newspaper: the 5-line brief", "Removed with the Newspaper page on 24 Dec", { gone: 1 }],
  ["paper.match", "No longer used", "Newspaper: already on our feed?", "Removed with the Newspaper page on 24 Dec", { gone: 1 }],
  ["paper.pair", "No longer used", "Newspaper: same story in both papers", "Removed with the Newspaper page on 24 Dec", { gone: 1 }],
  ["radar.find", "No longer used", "Radar: finding companies by name", "Companies are picked from the stock list since 23 Dec", { gone: 1 }],
  ["radar.improve", "No longer used", "Radar: \"Improve\" box", "Descriptions update themselves since 23 Dec", { gone: 1 }],
];
export const G = { guide: "[the newest guide stands here]", marks: "[your newest marks stand here]", cos: "[the companies' names and descriptions stand here]" };
export const part = (title, text) => `\n\n[${title}]\n${String(text).trim()}`;
// The whole instruction of each job, as the AI gets it. [..] = what changes from day to day and is added when it is asked.
export const texts = () => ({
  "live.rate": rate.withExamples([{ level: "major", title: G.marks }], G.guide),
  "live.screen": rate.screenWithMarks([{ level: "major", title: G.marks }]),
  "live.group": GROUP_SYSTEM,
  "live.red": rate.SUMMARY_SYSTEM + part("Added when the article can't be opened", rate.SEARCH_NOTE),
  "live.short": rate.SUMMARY_SHORT + part("Added when the article can't be opened", rate.SEARCH_NOTE),
  "live.line": WRITE, "live.linecheck": CHECK, "live.tag": TAG_SYSTEM, "live.guide": rate.GUIDE_WRITER,
  "insights.score": reads.READS_SYSTEM + part("Added once there is a taste guide", reads.TASTE_HEAD + "\n" + G.guide)
    + part("Settings", `1 star from 6, 2 stars from 7, 3 stars from 8.\nFree pieces that get ${reads.WHOLE_FROM} or more on their opening are scored again on the whole article, and that score counts.`),
  "insights.sift": part("For the pages of news sites", reads.SIFT_SYSTEM).trim() + part("For opinion and analysis sections", reads.SIFT_LENIENT),
  "insights.points": reads.BULLETS_SYSTEM, "insights.search": reads.SEARCH_SYSTEM, "insights.taste": reads.TASTE_WRITER,
  "radar.read": radar.readParams([], [{ name: G.cos, about: "" }], G.guide).system.map(x => x.text).join("\n\n").trim(),
  "radar.group": radar.GROUP_SYSTEM, "radar.check": radar.REVIEW_SYSTEM, "radar.moves": radar.PROFILE_SYSTEM, "radar.guide": radar.GUIDE_WRITER,
  "pib.judge": PIB_SYSTEM, "pib.sum": SUM_SYSTEM, "pib.brief": BRIEF_SYSTEM, "policy.highlights": POLICY_SYSTEM,
  "signals.edition": alt.PULSE_SYSTEM, "signals.figures": alt.PIB_FIG_SYSTEM, "signals.fuel": alt.FUEL_SYSTEM, "signals.pmi": alt.NEWS_SYSTEM, "signals.hist": alt.HIST_SYSTEM,
  "x.tweet": TWEET_SYSTEM, "archive.askplan": PLAN_SYSTEM, "archive.ask": ANSWER_SYSTEM,
});
export const models = (env = {}) => ({ ...Object.fromEntries([...PAGES(env).flatMap(p => p.jobs.map(j => [`${p.id}.${j.id}`, j.model])), ...radar.jobs(env).map(j => [`radar.${j.id}`, j.model])]), "policy.highlights": POLICY_MODEL });

export const TABLE = "CREATE TABLE IF NOT EXISTS algo (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, v INTEGER, at INTEGER NOT NULL, state TEXT NOT NULL, text TEXT NOT NULL, note TEXT, info TEXT)";
const IN = "CREATE TABLE IF NOT EXISTS algo_mail (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, sealed TEXT)", META = "CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)";
const parse = (x, d) => { try { return JSON.parse(x) ?? d; } catch { return d; } };
const metaOf = async (db, k) => (await db.all("SELECT v FROM meta WHERE k = ?", k))[0]?.v;
const setMeta = (k, v) => ["INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)", [k, v]];
const newest = db => db.all("SELECT id, name, v, state, text, note, info FROM algo a WHERE v = (SELECT MAX(v) FROM algo b WHERE b.name = a.name AND b.state IN ('live', 'old'))");

// What tools/algo/history.mjs sent, locked like the checkup reports (same key): {rows: [versions]} from before this page existed, or
// {notes: [{name, v, note, test}]}. {ready: true} comes with the last of the old versions; new ones are saved from then on.
export const LOCK = "algo";
export async function readIn(db) {
  await db.batch([[TABLE, []], [IN, []], [META, []]]);
  const l = await db.all("SELECT id, sealed FROM algo_mail ORDER BY id LIMIT 5"); let n = 0;
  if (!l.length) return 0;
  await checkupKey(db); const key = parse(await metaOf(db, "checkup_key"), {});
  for (const r of l) {
    const st = [];
    try {
      const d = await unseal(key.priv, LOCK, r.sealed);
      for (const x of d.rows || []) st.push(["INSERT INTO algo (name, v, at, state, text, note, info) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7 WHERE NOT EXISTS (SELECT 1 FROM algo WHERE name = ?1 AND v = ?2)", [x.name, x.v, x.at, x.state === "live" ? "live" : "old", x.text, x.note || null, JSON.stringify(x.info || {})]]);
      for (const x of d.notes || []) st.push(["UPDATE algo SET note = COALESCE(?, note), info = json_patch(COALESCE(info, '{}'), ?) WHERE name = ? AND v = ?", [x.note || null, JSON.stringify(x.test ? { test: x.test } : {}), x.name, x.v]]);
      if (d.ready) st.push(setMeta("algo_ready", "1"));
      n += st.length;
    } catch (e) { console.log("algo: something sent can't be unlocked:", e.message); }
    await db.batch([...st, ["DELETE FROM algo_mail WHERE id = ?", [r.id]]]);
  }
  return n;
}
// The minute timer. `side` = the label of the running code: the texts can only change with a deploy, so they are compared once per label
// and model setting. Returns the names that got a new version.
export async function algoTick(db, env, side, now = Date.now(), T = texts(), M = models(env)) {
  await readIn(db);
  if (await metaOf(db, "algo_ready") !== "1") return [];
  const print = [...JSON.stringify([side, T, M])].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261).toString(36);
  if (await metaOf(db, "algo_seen") === print) return [];
  if (await metaOf(db, "algo_next") !== print) { await db.batch([setMeta("algo_next", print)]); return []; } // two minutes in a row: just after a deploy the old code can still run once
  const last = new Map((await newest(db)).map(r => [r.name, r])), st = [], names = [];
  for (const [name, text] of Object.entries(T)) {
    const r = last.get(name), model = M[name] || "";
    if (r && r.text === text && (parse(r.info, {}).model || "") === model) continue;
    names.push(name);
    st.push(["UPDATE algo SET state = 'old' WHERE name = ? AND state = 'live'", [name]],
      ["INSERT INTO algo (name, v, at, state, text, note, info) VALUES (?, ?, ?, 'live', ?, NULL, ?)", [name, (r?.v || 0) + 1, now, text, JSON.stringify({ model, side })]]);
  }
  for (const [name, r] of last) if (r.state === "live" && !(name in T) && !JOBS.some(j => j[0] === name && j[4]?.own)) st.push(["UPDATE algo SET state = 'old' WHERE name = ? AND state = 'live'", [name]]); // no longer used
  await db.batch([...st, setMeta("algo_seen", print)]);
  return names;
}

// ---- for the Console ----
const GUIDES = { ai_guide: "SELECT v, at, model, marks, note, text FROM ai_guide ORDER BY v", reads_guide: "SELECT v, at, model, marks, note, text FROM reads_guide ORDER BY v", radar_guide: "SELECT v, at, model, marks, NULL AS note, text FROM radar_guide ORDER BY v" };
async function guides(db, table) {
  let l = []; try { l = await db.all(GUIDES[table]); } catch {} // no table yet = none written yet
  return l.map((r, i) => ({ v: r.v, at: typeof r.at === "number" ? r.at : Date.parse(r.at), state: i === l.length - 1 ? "live" : "old", text: r.text, model: r.model, note: `Written by the AI from ${r.marks || 0} of your marks${r.note ? ` (${r.note})` : ""}`, by: "ai" }));
}
const row = r => { const i = parse(r.info, {}); return { v: r.v, at: r.at, state: r.state, text: r.text, note: r.note || null, model: i.model || null, side: i.side || null, test: i.test || null }; };
// GET /ai/algos = every job with its versions, newest first, without the texts; ?name= = one job with them.
export async function algoAnswer(db, name) {
  await readIn(db);
  const job = async j => { const o = j[4] || {}; return { name: j[0], page: j[1], title: j[2], what: j[3], gone: o.gone || 0, list: (o.guide ? await guides(db, o.guide) : (await db.all(`SELECT v, at, state, ${name ? "text" : "'' AS text"}, note, info FROM algo WHERE name = ? ORDER BY at, id`, j[0])).map(row)).reverse() }; };
  if (name) { const j = JOBS.find(x => x[0] === name); return j ? { job: await job(j) } : null; }
  const jobs = (await Promise.all(JOBS.map(job))).filter((j, i) => j.list.length || !JOBS[i][4]?.own); for (const j of jobs) for (const x of j.list) delete x.text;
  return { jobs, ready: await metaOf(db, "algo_ready") === "1" };
}
// For /reads/status: enough to see from outside that it works, never a text.
export async function algoNote(db) {
  await readIn(db);
  const l = await db.all("SELECT name, v, note FROM algo WHERE name NOT LIKE 'feed-%' ORDER BY name, v"), no = l.filter(r => !r.note).map(r => `${r.name} v${r.v}`);
  return `${new Set(l.map(r => r.name)).size} instructions, ${l.length} versions${await metaOf(db, "algo_ready") === "1" ? "" : ", old ones not complete"}${no.length ? `, without a reason: ${no.join(", ")}` : ""}`;
}
