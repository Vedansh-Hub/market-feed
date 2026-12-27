// The live feed's algorithm: what the AI that picks Important / Notable is told (owner, 27 Dec).
//   base    = what we look for and how to use the rest ("a recommendation of the highest order, not a strict rule, not complete")
//   lessons = the essence of the owner's marks, numbered; a number never changes its meaning and is never used again
// Both stand in D1 table `algo`, never in the code: the repository is public. Every version is kept.
// How it grows (owner: "it doesn't bloat, only the essence goes in, and only after I have reviewed it"): a mark changes its own
// headline at once and is otherwise only collected. Once a week (Monday, just after midnight IST) the AI turns the new marks into
// proposed changes to the lessons and tries them out; they wait in Console → Content & AI → Feed algorithm. Nothing goes in
// without the owner's yes. A new model gets the same two texts.
// `algo` is meant for every algorithm: one name each, versions count up, one row per name has state "live".
//   state: live / old / draft (waits for the owner) / no (rejected) / late (a newer draft took its place)
// First texts and old versions come in locked: tools/algo/send.mjs → workflow "Save checkup report" → algo_in → openIn().
import { unseal } from "./checkup.js";
export const BASE = "feed-base", LESSONS = "feed-lessons";
export const WEEK_FROM = Date.parse("2027-01-04T00:00:00+05:30"); // the first weekly file
const GROUPS = { higher: "Rate higher than you might expect", lower: "Rate lower than you might expect", middle: "Notable, not major" };
const NAME = { major: "Important", notable: "Notable", normal: "Not important" };
const js = (s, d = {}) => { try { return JSON.parse(s) ?? d; } catch { return d; } };

export async function algoTable(db) {
  await db.batch([
    ["CREATE TABLE IF NOT EXISTS algo (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, v INTEGER, at INTEGER NOT NULL, state TEXT NOT NULL, text TEXT NOT NULL, note TEXT, info TEXT)", []],
    ["CREATE UNIQUE INDEX IF NOT EXISTS algo_nv ON algo (name, v)", []],
    ["CREATE TABLE IF NOT EXISTS algo_in (k TEXT PRIMARY KEY, at INTEGER, sealed TEXT)", []],
  ]);
}
// Texts that arrived locked: opened once, then the locked copy is deleted. doc = [{name, v, at, state, text, note, info}], or
// {notes: [{name, v, note, test}]} = the reason and test of versions that are already there, {ready: true} (both worker/algos.js).
export async function openIn(db) {
  const l = await db.all("SELECT k, sealed FROM algo_in LIMIT 20");
  if (!l.length) return;
  const key = js((await db.all("SELECT v FROM meta WHERE k = 'checkup_key'"))[0]?.v);
  for (const r of l) try {
    const d = await unseal(key.priv, r.k, r.sealed), rows = Array.isArray(d) ? d : [], todo = [];
    for (const x of rows) {
      if (x.state === "live") todo.push(["UPDATE algo SET state = 'old' WHERE name = ? AND state = 'live'", [x.name]]);
      todo.push(["INSERT INTO algo (name, v, at, state, text, note, info) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (name, v) DO UPDATE SET at = excluded.at, state = excluded.state, text = excluded.text, note = excluded.note, info = excluded.info",
        [x.name, x.v, x.at, x.state, x.text, x.note || "", JSON.stringify(x.info || {})]]);
    }
    for (const x of d.notes || []) todo.push(["UPDATE algo SET note = ?, info = json_patch(COALESCE(info, '{}'), ?) WHERE name = ? AND v = ?", [x.note, JSON.stringify(x.test ? { test: x.test } : {}), x.name, x.v]]);
    if (d.ready) todo.push(["INSERT OR REPLACE INTO meta (k, v) VALUES ('algo_ready', '1')", []]);
    await db.batch([...todo, ["DELETE FROM algo_in WHERE k = ?", [r.k]]]);
  } catch (e) { console.log("algo", r.k, "can't be opened:", e.message); }
}

const live = async (db, name) => (await db.all("SELECT * FROM algo WHERE name = ? AND state = 'live' ORDER BY v DESC LIMIT 1", name))[0] || null;
// Marks up to here have been turned into lessons, or were turned down.
const untilOf = async db => (await db.all("SELECT MAX(json_extract(info, '$.until')) AS u FROM algo WHERE name = ? AND state IN ('live', 'old', 'no')", LESSONS))[0]?.u || 0;
// What the rating needs: {base, lessons, until, v} or null while there is no base yet.
export async function feedAlgo(db) {
  await algoTable(db); await openIn(db);
  const [b, l] = await Promise.all([live(db, BASE), live(db, LESSONS)]);
  return b && l ? { base: b.text, lessons: l.text, until: await untilOf(db), v: `base ${b.v}, lessons ${l.v}` } : null;
}
export const feedSystem = (a, end) => `${a.base}\n\n${a.lessons}\n\n${end}`;

// ---------- The lessons as a numbered list ----------
export const lessonsOf = text => { let g = null; const out = []; for (const s of text.split("\n")) { const h = Object.keys(GROUPS).find(k => s.trim() === GROUPS[k]), m = s.match(/^(\d+)\. (.+)$/); if (h) g = h; else if (m) out.push({ n: +m[1], g, text: m[2] }); } return out; };
// changes = [{op: add | change | remove, n, g, text}] → the new text. New lessons get the next number `from` (numbers aren't used twice).
export function applyChanges(text, changes, from = Math.max(0, ...lessonsOf(text).map(l => l.n)) + 1) {
  const lines = text.split("\n"), at = n => lines.findIndex(s => s.startsWith(n + ". "));
  for (const c of changes) {
    const t = String(c.text || "").replace(/\s+/g, " ").trim(), i = c.op === "add" ? -1 : at(c.n);
    if (c.op === "remove" && i >= 0) lines.splice(i, 1);
    else if (c.op === "change" && i >= 0 && t) lines[i] = `${c.n}. ${t}`;
    else if (c.op === "add" && t) {
      const head = GROUPS[c.g] || GROUPS.higher; let h = lines.findIndex(s => s.trim() === head);
      if (h < 0) { lines.push("", head); h = lines.length - 1; }
      let e = h; while (e + 1 < lines.length && /^\d+\. /.test(lines[e + 1])) e++;
      lines.splice(e + 1, 0, `${from++}. ${t}`);
    }
  }
  return lines.join("\n");
}
// The next free number, counting lessons that were removed in earlier versions too.
const nextNo = async db => Math.max(0, ...(await db.all("SELECT text FROM algo WHERE name = ? AND state IN ('live', 'old')", LESSONS)).flatMap(r => lessonsOf(r.text).map(l => l.n))) + 1;

// ---------- The weekly file ----------
export const WRITER = `You look after the instructions of the AI that picks the important headlines for MKT FLASH, a live news feed read by Indian stock market investors. They are the base (fixed) and the lessons learnt from the owner's marks. You get the marks of the past days. Propose the changes the lessons need. The owner reads your proposals and decides; only what they accept goes in.

- Work out why the owner sees a headline differently from the AI and write down that essence, so that it also helps with news nobody has seen yet. Never copy a headline into a lesson, no names of single companies, no amounts as limits.
- First look whether a mark belongs to a lesson that is already there: sharpen or widen that lesson, or take "(once)" off it because it has now been seen again. Add a new lesson only when none fits. Remove one only when the new marks show it is wrong or another lesson now covers it.
- A new lesson may rest on a single mark: end it with "(once)", which means a weaker hint. Put marks with the same reason into one lesson.
- One or two plain sentences: the kind of news, the level (major, notable or normal) and the reason. Don't widen it further than its reason allows, don't repeat what the base already says clearly. If two lessons could be read against each other, say what makes the difference.
- "AI said" is what the AI had decided with today's instructions. When the owner's mark corrects something one of our own lessons caused, correct that lesson.
- A mark that needs no change (the AI was right, or a lesson already says it clearly) needs no proposal: name it under "nothing".
- Keep the numbers of existing lessons. "why" is for the owner: one short sentence in everyday words.

Answer with only JSON: {"changes":[{"op":"add|change|remove","n":number of the existing lesson or 0,"group":"higher|lower|middle","text":"the whole new wording, empty for remove","why":"...","marks":[numbers of the marks behind it]}],"nothing":[numbers of marks that need no change]}
group: higher = rate higher than you might expect, lower = rate lower than you might expect, middle = notable, not major.`;

const textOf = res => res.content.filter(b => b.type === "text").map(b => b.text).join("").trim();
export const newMarks = (db, until) => db.all("SELECT id, title, site, level, ai, at FROM ai_teach WHERE at > ? ORDER BY at DESC LIMIT 200", until);
// Writes this week's proposals. rate(system, title, site, job) = one real rating with other instructions (rate.js).
export async function writeWeek(db, client, model, end, rate, now = Date.now()) {
  const a = await feedAlgo(db);
  if (!a) return { ok: false, reason: "no algorithm yet" };
  const marks = await newMarks(db, a.until), was = (await db.all("SELECT * FROM algo WHERE name = ? AND state = 'draft' ORDER BY id DESC LIMIT 1", LESSONS))[0];
  if (!marks.length) return { ok: false, reason: "no new marks" };
  if (was && js(was.info).until === marks[0].at) return { ok: false, reason: "already waiting for you" };
  const res = await client.messages.create({ model, max_tokens: 16000, output_config: { effort: "medium" }, system: WRITER, messages: [{ role: "user", content:
    `THE BASE (fixed):\n${a.base}\n\nTODAY'S LESSONS:\n${a.lessons}\n\nTHE OWNER'S NEW MARKS:\n` +
    marks.map((m, i) => `${i + 1}. ${NAME[m.level] || m.level}${m.ai && m.ai !== m.level ? ` (AI said ${NAME[m.ai] || m.ai})` : ""}: ${m.title} [${m.site || ""}]`).join("\n") }] }, { timeout: 180e3, job: "guide" });
  const t = textOf(res), o = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)), have = new Map(lessonsOf(a.lessons).map(l => [l.n, l]));
  const pick = l => (Array.isArray(l) ? l : []).map(i => marks[i - 1]).filter(Boolean).map(m => ({ t: m.title, l: m.level, a: m.ai || null }));
  const changes = (Array.isArray(o.changes) ? o.changes : []).map(c => ({ op: c.op, n: +c.n || 0, g: GROUPS[c.group] ? c.group : "higher", text: String(c.text || "").replace(/\s+/g, " ").trim().slice(0, 900), why: String(c.why || "").slice(0, 400), was: have.get(+c.n)?.text || "", marks: pick(c.marks) }))
    .filter(c => c.op === "add" ? c.text : c.op === "remove" ? c.was : c.op === "change" && c.was && c.text && c.text !== c.was);
  const info = { until: marks[0].at, n: marks.length, changes, nothing: pick(o.nothing) };
  if (changes.length) try { info.trial = await trial(db, feedSystem({ base: a.base, lessons: applyChanges(a.lessons, changes) }, end), marks, rate, now); } catch (e) { info.trial = { error: String(e.message).slice(0, 120) }; }
  await db.batch([["UPDATE algo SET state = 'late' WHERE name = ? AND state = 'draft'", [LESSONS]],
    ["INSERT INTO algo (name, v, at, state, text, note, info) VALUES (?, NULL, ?, ?, ?, ?, ?)", [LESSONS, now, changes.length ? "draft" : "no", applyChanges(a.lessons, changes, await nextNo(db)), `Weekly file, ${marks.length} new mark${marks.length === 1 ? "" : "s"}${changes.length ? "" : ": nothing to change"}`, JSON.stringify(info)]]]);
  return { ok: true, changes: changes.length, marks: marks.length };
}
// Tries the proposals out: the new marks, and 40 ordinary headlines of the week. What would have been different?
async function trial(db, system, marks, rate, now) {
  const mine = marks.slice(0, 40), ids = new Set(marks.map(m => m.id));
  const rows = await db.all("SELECT id, json FROM items WHERE published > ? AND json_extract(json, '$.ai.l') IS NOT NULL ORDER BY published DESC LIMIT 4000", new Date(now - 7 * 864e5).toISOString());
  const plain = rows.map(r => ({ id: r.id, ...js(r.json) })).filter(x => !ids.has(x.id) && !x.g && !x.ai.sc && !x.ai.off && x.ai.by !== "owner"), step = Math.max(1, plain.length / 40);
  const jobs = [...mine.map(m => ({ m, title: m.title, site: m.site })), ...Array.from({ length: Math.min(40, plain.length) }, (_, i) => plain[Math.floor(i * step)]).map(x => ({ x, title: x.title, site: x.site }))];
  const out = { marks: 0, right: 0, was: 0, plain: 0, changed: [] }; let i = 0;
  await Promise.all(Array.from({ length: 3 }, async () => { // three at a time: new headlines share the AI's speed limit
    while (i < jobs.length) {
      const j = jobs[i++], r = await rate(system, j.title, j.site).catch(() => null);
      if (!r) continue;
      if (j.m) { out.marks++; if (r.l === j.m.level) out.right++; if ((j.m.ai || j.m.level) === j.m.level) out.was++; }
      else { out.plain++; if (r.l !== j.x.ai.l) out.changed.push({ t: j.title, from: j.x.ai.l, to: r.l }); }
    }
  }));
  return out;
}
// Is this Monday's file due? `done` = the Monday it was last written for (kept by the Rater).
export function weekDue(now, done) {
  const ist = new Date(now + 5.5 * 3600e3), day = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() - (ist.getUTCDay() + 6) % 7), monday = new Date(day).toISOString().slice(0, 10);
  return now >= WEEK_FROM && monday !== done ? monday : null;
}

// ---------- The owner's decision (Console) ----------
async function goLive(db, name, text, note, info, draft = 0) {
  const v = ((await db.all("SELECT MAX(v) AS v FROM algo WHERE name = ?", name))[0]?.v || 0) + 1, at = Date.now();
  await db.batch([["UPDATE algo SET state = 'old' WHERE name = ? AND state = 'live'", [name]],
    draft ? ["UPDATE algo SET state = 'live', v = ?, at = ?, text = ?, note = ?, info = ? WHERE id = ? AND state = 'draft'", [v, at, text, note, JSON.stringify(info), draft]]
      : ["INSERT INTO algo (name, v, at, state, text, note, info) VALUES (?, ?, ?, 'live', ?, ?, ?)", [name, v, at, text, note, JSON.stringify(info)]]]);
  return { ok: true, v };
}
// {do: "approve", id, keep: [0, 2], text: {"0": "edited"}} | {do: "reject", id} | {do: "edit", name, text} | {do: "again", id}
export async function decide(db, b) {
  await algoTable(db);
  const row = b.id ? (await db.all("SELECT * FROM algo WHERE id = ? AND name IN (?, ?)", +b.id, BASE, LESSONS))[0] : null;
  if (b.do === "approve" || b.do === "reject") {
    if (row?.state !== "draft") return { error: "This file was already decided, or a newer one took its place." };
    const info = js(row.info), keep = b.do === "approve" ? info.changes.map((c, i) => [c, i]).filter(([, i]) => (b.keep || []).includes(i)) : [];
    if (!keep.length) { await db.batch([["UPDATE algo SET state = 'no', at = ? WHERE id = ? AND state = 'draft'", [Date.now(), row.id]]]); return { ok: true, rejected: true }; }
    const take = keep.map(([c, i]) => ({ ...c, text: String(b.text?.[i] ?? c.text).slice(0, 900) })), cur = await live(db, LESSONS);
    return goLive(db, LESSONS, applyChanges(cur.text, take, await nextNo(db)), `Weekly file, ${info.n} new mark${info.n === 1 ? "" : "s"}: ${keep.length} of ${info.changes.length} changes taken`, { ...info, kept: keep.map(([, i]) => i) }, row.id);
  }
  if (b.do === "edit") {
    const text = String(b.text || "").replace(/\r/g, "").trim();
    if (![BASE, LESSONS].includes(b.name) || text.length < 200 || text.length > 30000 || b.name === LESSONS && !lessonsOf(text).length) return { error: "That text is too short or too long, or has no numbered lessons." };
    if (text === (await live(db, b.name))?.text) return { error: "Nothing was changed." };
    return goLive(db, b.name, text, "Changed by you", {});
  }
  if (b.do === "again" && row?.v && row.state === "old") return goLive(db, row.name, row.text, `Version ${row.v} again`, {});
  return { error: "Not understood." };
}
// GET /ai/guide: what is live, what waits, what was before. ?id= = one earlier version, whole.
export async function algoAnswer(db, id = 0) {
  if (id) return { one: (await db.all("SELECT id, name, v, at, state, text, note FROM algo WHERE id = ? AND name IN (?, ?)", id, BASE, LESSONS))[0] || null };
  const a = await feedAlgo(db), full = r => r && ({ ...r, info: js(r.info) }), marks = a ? await newMarks(db, a.until) : [];
  return { base: await live(db, BASE), lessons: full(await live(db, LESSONS)), draft: full((await db.all("SELECT * FROM algo WHERE name = ? AND state = 'draft' ORDER BY id DESC LIMIT 1", LESSONS))[0] || null),
    versions: await db.all("SELECT id, name, v, at, state, note FROM algo WHERE name IN (?, ?) AND state <> 'draft' ORDER BY at DESC, id DESC LIMIT 200", BASE, LESSONS),
    marks: (await db.all("SELECT COUNT(*) AS n FROM ai_teach"))[0].n, fresh: marks, from: WEEK_FROM };
}
// Dashboard + /reads/status (no text of it).
export async function algoNote(db) {
  const a = await feedAlgo(db), d = (await db.all("SELECT id, at FROM algo WHERE name = ? AND state = 'draft' LIMIT 1", LESSONS))[0];
  return { live: a?.v || "none yet", waiting: !!d, fresh: a ? (await newMarks(db, a.until)).length : 0 };
}
