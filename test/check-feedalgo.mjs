// The live feed's algorithm and its weekly file (worker/feedalgo.js, docs/console-algo.js): base + lessons reach the rating, single
// marks don't, nothing changes without the owner's yes, numbers stay, every version is kept. Stand-in AI, no real calls.
// With "page": the Console page in a browser (Playwright, local). node test/check-feedalgo.mjs [page] [folder for pictures]
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { d1 } from "../worker/archive.js";
import { algoAnswer, algoNote, algoTable, applyChanges, decide, feedAlgo, lessonsOf, weekDue, writeWeek } from "../worker/feedalgo.js";
import { Rater, rateEnd, teachTable, SYSTEM_OWNER } from "../worker/rate.js";
import { checkupKey, seal } from "../worker/checkup.js";
process.removeAllListeners("warning");
let bad = 0; const ok = (c, t) => { console.log((c ? "ok   " : "FAIL ") + t); if (!c) bad++; };
const sq = new DatabaseSync(":memory:");
const D1 = { prepare(sql) { let a = []; const st = () => sq.prepare(sql), o = { bind: (...x) => { a = x; return o; }, all: async () => ({ results: st().all(...a) }), first: async () => st().all(...a)[0] ?? null, run: async () => st().run(...a), now: () => st().run(...a) }; return o; },
  batch: async l => { sq.exec("BEGIN"); try { l.forEach(x => x.now()); sq.exec("COMMIT"); } catch (e) { sq.exec("ROLLBACK"); throw e; } } };
const db = d1(D1); sq.exec("CREATE TABLE items (id TEXT PRIMARY KEY, published TEXT, json TEXT, text TEXT)"); await teachTable(D1);
const base = "BASE TEXT. " + "What we look for. ".repeat(20), lessons = "LESSONS\n\nRate higher than you might expect\n1. Duties are major.\n2. RBI signals are major. (once)\n\nRate lower than you might expect\n3. Tax demands are normal.\n\nNotable, not major\n4. Plans are notable, see 3.";
const mark = (id, title, level, ai, at) => sq.prepare("INSERT OR REPLACE INTO ai_teach VALUES (?, ?, 'X', ?, ?, ?)").run(id, title, level, ai, at);
mark("m0", "An old mark about coal", "notable", "normal", 1000);

// The rating's instructions
const store = new Map(), state = { storage: { get: async k => store.get(k), put: async (k, v) => store.set(k, structuredClone(v)) }, blockConcurrencyWhile: f => f() };
const R = env => { const r = new Rater(state, { ANTHROPIC_API_KEY: "t", ARCHIVE: D1, ...env }); return r; };
let sys = await R().system();
ok(sys.startsWith(SYSTEM_OWNER) && sys.includes("An old mark about coal"), "no algorithm in the database yet: the old way goes on");
const doc = [{ name: "feed-base", v: 1, at: 5, state: "live", text: base }, { name: "feed-lessons", v: 1, at: 5, state: "live", text: lessons, note: "first", info: { until: 1000 } }];
const locked = await seal(await checkupKey(db), "feed-1", doc);
ok(!Buffer.from(locked.split(".")[2], "base64").includes("BASE TEXT"), "on the way nobody can read it");
await algoTable(db); sq.prepare("INSERT INTO algo_in VALUES ('feed-1', 1, ?)").run(locked);
mark("m1", "A new mark about ships", "major", "notable", 2000);
const r1 = R(); sys = await r1.system();
ok(sys === `${base}\n\n${lessons}\n\n${rateEnd()}` && sq.prepare("SELECT COUNT(*) n FROM algo_in").get().n === 0, "opened once: base, lessons and the answer format, nothing else");
ok(!sys.includes("ships") && !r1.screenSys.includes("ships") && r1.screenSys.includes("coal"), "a new mark goes into neither the rating nor the first look");
ok(rateEnd(true).includes("Also pick topic tags") && rateEnd(true).includes('"tags"') && !rateEnd().includes("tag"), "tags inside the rating only when asked");
const broken = R({ ARCHIVE: { prepare() { throw new Error("down"); }, batch() { throw new Error("down"); } } });
ok(await broken.system() === sys, "database down: the copy the Rater kept");

// Changing the list
const two = applyChanges(lessons, [{ op: "change", n: 2, text: "RBI signals\nare major." }, { op: "add", g: "lower", text: "Speeches are normal." }, { op: "remove", n: 1 }, { op: "change", n: 99, text: "x" }]);
ok(two === "LESSONS\n\nRate higher than you might expect\n2. RBI signals are major.\n\nRate lower than you might expect\n3. Tax demands are normal.\n5. Speeches are normal.\n\nNotable, not major\n4. Plans are notable, see 3.", "changed, added in its group, taken out; the other numbers stay");

// The weekly file
const start = Date.parse("2027-01-04T00:00:00+05:30");
ok(!weekDue(start - 1, "") && weekDue(start, "") === "2027-01-04" && !weekDue(start + 6.9 * 864e5, "2027-01-04") && weekDue(start + 7 * 864e5, "2027-01-04") === "2027-01-11", "due every Monday from midnight IST, first on 4 January");
for (let i = 0; i < 60; i++) sq.prepare("INSERT INTO items VALUES (?, ?, ?, '')").run("p" + i, new Date(Date.now() - i * 36e5).toISOString(), JSON.stringify({ title: "Plain " + i, site: "X", ai: { l: "notable" }, ...(i === 3 ? { g: "x" } : {}) }));
let asked = "", answer = { changes: [{ op: "add", n: 0, group: "middle", text: "Ships are major when a route closes.", why: "You saw it bigger.", marks: [1] }, { op: "change", n: 1, group: "higher", text: "Duties and bans are major.", why: "Again.", marks: [1, 7] }, { op: "change", n: 42, text: "no such lesson" }, { op: "remove", n: 3, why: "Covered." }], nothing: [] };
const client = { messages: { create: async b => { asked = b.messages[0].content; return { content: [{ type: "text", text: "Here: " + JSON.stringify(answer) }] }; } } };
const tried = []; const rate = async (s, t) => { tried.push([s, t]); return { l: t === "Plain 0" ? "major" : t.startsWith("A new mark") ? "major" : "notable" }; };
let w = await writeWeek(db, client, "m", "END", rate);
ok(w.ok && w.changes === 3 && asked.includes("Important (AI said Notable): A new mark about ships") && !asked.includes("coal"), "only marks since the last file go to the AI; a change to a lesson that isn't there is dropped");
let a = await algoAnswer(db);
ok(a.draft.info.trial.right === 1 && a.draft.info.trial.was === 0 && a.draft.info.trial.plain === 40 && a.draft.info.trial.changed.length === 1 && tried.every(([s]) => s.includes("Ships are major") && s.endsWith("END")), "tried out on the new marks and 40 other headlines");
ok((await R().system()) === sys && a.lessons.v === 1 && (await algoNote(db)).waiting, "it waits: the rating is unchanged");
ok((await writeWeek(db, client, "m", "END", rate)).reason === "already waiting for you", "no second file for the same marks");
const id = a.draft.id;
ok((await decide(db, { do: "approve", id, keep: [0, 1], text: { 0: "Ships: my own words." } })).v === 2, "approved: two of three, one in the owner's words");
const l2 = (await feedAlgo(db)).lessons;
ok(l2.includes("5. Ships: my own words.") && l2.includes("1. Duties and bans are major.") && l2.includes("3. Tax demands"), "only what was ticked went in");
ok((await R().system()).includes("Ships: my own words.") && R() && (await feedAlgo(db)).until === 2000, "the rating uses it, and those marks count as done");
ok((await decide(db, { do: "approve", id, keep: [0] })).error, "a file can't be decided twice");
mark("m2", "Third mark", "normal", "major", 3000);
await writeWeek(db, client, "m", "END", rate);
ok((await decide(db, { do: "reject", id: (await algoAnswer(db)).draft.id })).rejected && (await feedAlgo(db)).lessons === l2 && (await writeWeek(db, client, "m", "END", rate)).reason === "no new marks", "rejected: nothing changes, the marks don't come back");
await decide(db, { do: "edit", name: "feed-lessons", text: l2.replace(/\n5\. .*/, "") + " ".repeat(5) + "\n".repeat(3) + "x".repeat(200) });
ok(applyChanges("", []) === "" && lessonsOf((await feedAlgo(db)).lessons).length === 4, "the owner can edit the text");
mark("m3", "Fourth mark", "normal", "major", 4000); answer = { changes: [{ op: "add", group: "lower", text: "New one.", marks: [1] }], nothing: [] };
await writeWeek(db, client, "m", "END", rate); await decide(db, { do: "approve", id: (await algoAnswer(db)).draft.id, keep: [0] });
ok((await feedAlgo(db)).lessons.includes("6. New one."), "a number that was taken out isn't used again");
const v1 = (await algoAnswer(db)).versions.find(x => x.v === 1 && x.name === "feed-lessons");
await decide(db, { do: "again", id: v1.id }); a = await algoAnswer(db);
ok(a.lessons.text === lessons && a.lessons.v === 5 && a.versions.filter(x => x.state === "live").length === 2 && (await feedAlgo(db)).until === 4000, "back to version 1 as a new version, one live each, marks stay done");
mark("m4", "Fifth mark", "normal", "normal", 5000); answer = { changes: [], nothing: [1] };
w = await writeWeek(db, client, "m", "END", rate); ok(w.ok && !(await algoAnswer(db)).draft && (await feedAlgo(db)).until === 5000, "nothing to change: noted, nothing to decide");
const src = await readFile(new URL("../worker/worker.js", import.meta.url), "utf8");
ok(src.indexOf('auth !== "ok"') < src.indexOf('"/ai/guide"') && !/guide\/write/.test(src), "behind the master key; the old automatic rewrite is gone");
ok(!JSON.stringify(await algoNote(db)).includes("major"), "the public status holds no text");
const wk = R(); wk.client = client; const f = b => wk.fetch(new Request("https://rater/algo/week", { method: "POST", body: b })).then(r => r.json());
ok((await f("{}")).reason === (Date.now() < start ? "not due" : "no new marks") && (await f('{"force":true}')).reason === "no new marks", "the timer waits for Monday; the button works at once");

if (process.argv[2] === "page") {
  const { createRequire } = await import("node:module"), { createServer } = await import("node:http"), { chromium } = createRequire(import.meta.url)("playwright"), dir = process.argv[3];
  const srv = createServer(async (q, a) => { let p = new URL(q.url, "http://x").pathname; if (p === "/console") p = "/console.html"; try { const f = await readFile(new URL("../docs" + p, import.meta.url)); a.setHeader("Content-Type", p.endsWith("js") ? "text/javascript" : p.endsWith("html") ? "text/html" : "application/octet-stream"); a.end(f); } catch { a.statusCode = 404; a.end(); } }).listen(0);
  const evil = "<img src=x onerror=window.evil=1>", T = Date.now();
  const full = { base: { id: 1, v: 1, at: T, text: base }, lessons: { id: 2, v: 1, at: T, text: lessons + evil }, marks: 50, fresh: [{ title: "A mark" + evil, level: "major", ai: "normal", at: T }], from: start,
    versions: [{ id: 2, name: "feed-lessons", v: 1, at: T, state: "live", note: "First version" }, { id: 1, name: "feed-base", v: 1, at: T, state: "live", note: "" }, { id: 9, name: "feed-lessons", v: 0, at: T, state: "old", note: "x" }], guides: [{ v: 2, at: T }] };
  const draft = { id: 7, at: T, info: { n: 3, nothing: [{ t: "Fine", l: "normal", a: "normal" }], trial: { marks: 3, right: 3, was: 0, plain: 40, changed: [{ t: "A changed headline with quite some words in it", from: "notable", to: "major" }] },
    changes: [{ op: "add", n: 0, g: "higher", text: "Ships " + evil, why: "You rate it higher.", was: "", marks: [{ t: "Ship hit", l: "major", a: "notable" }] }, { op: "change", n: 2, g: "higher", text: "RBI signals are major.", why: "Seen again.", was: "RBI signals are major. (once)", marks: [] }, { op: "remove", n: 3, g: "lower", text: "", why: "Covered.", was: "Tax demands are normal.", marks: [] }] } };
  const br = await chromium.launch();
  await Promise.all([[320, "dark"], [360, "light"], [412, "dark"], [900, "light"], [1280, "light"], [1280, "dark"]].map(async ([w, th]) => {
    const cx = await br.newContext({ viewport: { width: w, height: 850 }, serviceWorkers: "block" }), pg = await cx.newPage(), errs = [], sent = []; let cur = { ...full, draft }; pg.on("pageerror", e => errs.push(e.message));
    await cx.addInitScript(t => { localStorage.setItem("adminKey", "k"); localStorage.setItem("theme:console", t); }, th);
    await cx.route("https://api.mktflash.in/**", r => { const u = r.request().url(), H = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" }; if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: H });
      let o = {}; if (u.includes("/ai/guide")) { if (r.request().method() === "POST") { sent.push(JSON.parse(r.request().postData())); cur = full; o = { ok: true, v: 2 }; } else o = u.includes("?") ? { one: { text: "OLD WORDS" } } : cur; }
      else if (u.includes("/ai/console")) o = { teach: { marks: 50, major: 1, notable: 2, algo: { live: "base 1, lessons 1", waiting: !!cur.draft, fresh: 1 } } }; else if (u.includes("list?")) o = { counts: {}, rows: [] }; else if (u.includes("room")) o = { reported: [], msgs: [], mutes: [] }; else if (u.endsWith("/ai/limits")) o = { rows: [] };
      return r.fulfill({ status: 200, headers: H, contentType: "application/json", body: JSON.stringify(o) }); });
    await pg.goto(`http://localhost:${srv.address().port}/console#guide`); await pg.waitForSelector(".al .ch");
    const over = () => pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(await over() <= 0 && await pg.locator(".al .ch input").count() === 3, `${w} ${th}: the weekly file shows, nothing over the edge`);
    if (dir) await pg.screenshot({ path: `${dir}/algo-${w}-${th}.png`, fullPage: true });
    await pg.fill('textarea[data-al="1"]', "My words."); await pg.locator(".al .ch input").nth(2).click();
    ok(await pg.inputValue('textarea[data-al="1"]') === "My words." && /Approve 2 of 3/.test(await pg.innerText("#alDraft")), `${w}: unticked one, typed words kept`);
    await pg.click('[data-a="alYes"]'); await pg.waitForFunction(() => /Approved\./.test(document.body.innerText));
    ok(JSON.stringify(sent[0]) === JSON.stringify({ do: "approve", id: 7, keep: [0, 1], text: { 1: "My words." } }) && /Next lessons/.test(await pg.innerText("#app")) && /Monday,? 4 January|Monday/.test(await pg.innerText("#app")), `${w}: approve sends just that`);
    await pg.locator('[data-a="alShow"]').last().click(); await pg.waitForFunction(() => /OLD WORDS/.test(document.body.innerText));
    await pg.locator('[data-a="alAgain"]').click(); await pg.locator('[data-a="alAgain"]').click(); await pg.waitForFunction(() => /In use again/.test(document.body.innerText));
    await pg.locator('[data-a="alEdit"]').first().click(); await pg.fill("#alText", "New text of the lessons"); await pg.click('[data-a="alSave"]'); await pg.waitForFunction(() => /Saved\./.test(document.body.innerText));
    ok(sent[1].do === "again" && sent[1].id === 9 && sent[2].do === "edit" && sent[2].name === "feed-lessons" && await over() <= 0 && !await pg.evaluate(() => window.evil), `${w}: read an old one, use it again, edit; no strange code runs`);
    if (dir) await pg.screenshot({ path: `${dir}/algo-rest-${w}-${th}.png`, fullPage: true });
    cur = { ...full, draft }; await pg.goto(`http://localhost:${srv.address().port}/console?x=1#summary`); await pg.waitForFunction(() => /Good (morning|afternoon|evening)/i.test(document.body.innerText)); await pg.waitForTimeout(300);
    ok(/waiting for your yes/.test(await pg.innerText("#app")) && !errs.length, `${w}: the Dashboard says so ${errs.join()}`);
    await cx.close();
  }));
  await br.close(); srv.close();
}
console.log(bad ? `${bad} FAILED` : "all good"); process.exit(bad ? 1 : 0);
