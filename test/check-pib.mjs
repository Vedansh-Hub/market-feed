// PIB releases (worker/pib.js): reading PIB's list page, saving by day, the timer's schedule and
// backfill, Haiku's answers, and the page's question. Runs on Node's built-in SQLite (no network).
//   node test/check-pib.mjs
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { parsePibList, savePib, pibDue, pibTick, pibAnswer, pibStatus, readPibAnswer, judgePending, pibSchemaReset, releaseText, summarizeOne, judgeDay, makeBrief, briefsDue, pibFeedXml, PIB_SYSTEM } from "../worker/pib.js";

let fails = 0, n = 0;
const ok = (c, what) => { n++; if (!c) { fails++; console.log("FAIL", what); } };
const nodeDb = db => ({
  all: async (sql, ...p) => db.prepare(sql).all(...p).map(r => ({ ...r })),
  run: async sql => { db.exec(sql); },
  batch: async stmts => { db.exec("BEGIN"); try { for (const [sql, p] of stmts) db.prepare(sql).run(...p); db.exec("COMMIT"); } catch (e) { db.exec("ROLLBACK"); throw e; } },
});

// 1. The real page (19 Dec 2026, 12 releases under 8 ministry headings).
const html = await readFile(new URL("./pib-sample.html", import.meta.url), "utf8");
const p = parsePibList(html);
ok(p.day === "2026-12-19", `page date ${p.day}`);
ok(p.items.length === 12 && p.shown === 12, `12 releases, got ${p.items.length} (page says ${p.shown})`);
ok(p.items[0].id === 2351747 && p.items[0].ministry === "Prime Minister's Office", "first: PMO greeting");
const fin = p.items.find(i => i.id === 2351828);
ok(fin?.ministry === "Ministry of Finance" && fin.title === "Government Steps Up Efforts to Strengthen Export Credit and Boost Export Growth", "finance release + title");
ok(p.items.find(i => i.id === 2351786)?.ministry === "PIB Backgrounder", "backgrounder heading");
ok(p.items.every(i => i.title === i.title.trim() && !/&#|&amp;/.test(i.title)), "titles clean (no entities, trimmed)");
ok(p.items.some(i => i.title.includes("Morocco’s")), "curly apostrophe kept");
ok(parsePibList("<html>nothing</html>").items.length === 0, "empty page = nothing");

// 2. Saving: new ones added once; a past-day page moves a release to its own date and keeps its AI answer.
const raw = new DatabaseSync(":memory:"), db = nodeDb(raw);
await pibTick(db, {}, new Date("2026-12-19T03:30:00Z"), { fetchToday: async () => p, fetchDay: async () => { throw new Error("no"); } });
ok((await db.all("SELECT COUNT(*) AS n FROM pib"))[0].n === 12, "12 saved by the timer (09:00 IST = due)");
ok(await savePib(db, "2026-12-19", p.items) === 0, "same list again adds nothing");
await db.batch([["UPDATE pib SET ai = ? WHERE id = ?", ['{"r":1,"a":"Exports","w":"x"}', 2351828]]]);
await savePib(db, "2026-12-18", [fin]);
const row = (await db.all("SELECT day, ai FROM pib WHERE id = 2351828"))[0];
ok(row.day === "2026-12-18" && row.ai.includes("Exports"), "day corrected, AI answer kept");
await savePib(db, "2026-12-19", [fin]);

// 3. Schedule: every minute 8 AM-10 PM IST (every 5 while backfilling), every 30 min at night.
const at = s => pibDue(new Date(s), 5);
ok(at("2026-12-19T03:30:00Z") && at("2026-12-19T03:35:00Z") && !at("2026-12-19T03:33:00Z"), "day while backfilling: every 5 min");
ok(pibDue(new Date("2026-12-19T03:33:00Z")) && !pibDue(new Date("2026-12-19T20:35:00Z")), "day after backfill: every minute; night still 30 min");
ok(at("2026-12-19T20:30:00Z") && !at("2026-12-19T20:35:00Z") && at("2026-12-19T21:00:00Z"), "night (2 AM IST): every 30 min");
ok(at("2026-12-19T16:25:00Z") && !at("2026-12-19T16:35:00Z"), "21:55 IST due, 22:05 not");

// 4. Backfill: off-minutes read one past day each, going back, and stop at the limit.
const asked = [];
const fetchDay = async d => { asked.push(d); return { day: d, items: [{ id: 1000 + asked.length, title: `Release of ${d}`, ministry: "Ministry of Finance" }] }; };
const env = { PIB_BACK_TO: "2026-12-16" };
for (const t of ["2026-12-19T03:31:00Z", "2026-12-19T03:32:00Z", "2026-12-19T03:33:00Z", "2026-12-19T03:34:00Z", "2026-12-19T03:36:00Z"])
  await pibTick(db, env, new Date(t), { fetchToday: async () => p, fetchDay });
ok(asked.join() === "2026-12-18,2026-12-17,2026-12-16", `backfill 18→16 then stops: ${asked.join()}`);
let todayReads = 0;
await pibTick(db, env, new Date("2026-12-19T03:37:00Z"), { fetchToday: async () => { todayReads++; return p; }, fetchDay });
ok(todayReads === 1 && asked.length === 3, "history done: today is read every minute");
// A failing day is retried next time, not skipped.
const raw2 = new DatabaseSync(":memory:"), db2 = nodeDb(raw2); pibSchemaReset();
const l1 = await pibTick(db2, env, new Date("2026-12-19T03:31:00Z"), { fetchDay: async () => { throw new Error("PIB answered 403"); } });
const l2 = await pibTick(db2, env, new Date("2026-12-19T03:32:00Z"), { fetchDay });
ok(l1.error && l2.back === "2026-12-18", "a blocked day is tried again");
ok((await pibStatus(db2)).pib_last_error?.includes("403"), "error shown in /pib/status");

// 5. Haiku's answers: only known ids, r must be 0/1; wrong JSON = nothing.
const a = readPibAnswer('Here: [{"id":1,"r":1,"a":"GST","w":"Lower GST on cars."},{"id":2,"r":0},{"id":9,"r":1},{"id":3,"r":"maybe"}]', [1, 2, 3]);
ok(a.get(1).a === "GST" && a.get(2).r === 0 && !a.has(9) && !a.has(3), "answers read safely");
ok(readPibAnswer("no json", [1]) === null, "no JSON = null");
// judgePending: batches of 20, newest first, failures counted; a broken answer doesn't mark anything.
let calls = 0;
const client = { messages: { create: async body => {
  calls++;
  const ids = body.messages[0].content.split("\n").map(l => +l.match(/^id (\d+)/)[1]);
  return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(ids.map(id => ({ id, r: id === 2351828 ? 1 : 0, a: "Exports", w: "More export credit." }))) }] };
} } };
const judged = await judgePending(db, client, "m", "2026-12-19");
ok(judged === 14 && calls === 1, `14 judged (one already had an answer) in one call (got ${judged}, ${calls} calls)`);
ok((await db.all("SELECT COUNT(*) AS n FROM pib WHERE ai IS NULL"))[0].n === 0, "none left waiting");
const bad = { messages: { create: async () => ({ content: [{ type: "text", text: "sorry" }] }) } };
await db.batch([["INSERT INTO pib (id, day, title, ministry, seen) VALUES (5, '2026-12-19', 't', 'm', 'x')", []]]);
await judgePending(db, bad, "m", "2026-12-19");
ok((await db.all("SELECT ai, tries FROM pib WHERE id = 5"))[0].tries === 1, "bad answer: tries + 1, still waiting");

// 6. The page's question.
pibSchemaReset();
const ans = await pibAnswer(db, new URLSearchParams());
ok(ans.day === "2026-12-19" && ans.items.length === 13 && ans.items[0].id === 2351830, `newest day by default, newest release first (${ans.items[0]?.id})`);
ok(ans.days[0][0] === "2026-12-19" && ans.days[0][2] === 1, "day list: relevant count");
ok(ans.items.find(i => i.id === 2351828).ai.a === "Exports", "AI answer in the item");
const past = await pibAnswer(db, new URLSearchParams("d=2026-12-17"));
ok(past.items.length === 1 && past.items[0].title === "Release of 2026-12-17", "a past day");
ok((await pibAnswer(db, new URLSearchParams("d=drop table"))).day === "2026-12-19", "bad date ignored");


// Search across every stored day (owner, 19 Dec: one search box does both).
const s1 = await pibAnswer(db, new URLSearchParams("q=export"));
ok(s1.total >= 1 && s1.items.every(i => /export/i.test(i.title + i.ministry)) && s1.items[0].day, `search finds export releases with their day (${s1.total})`);
const s2 = await pibAnswer(db, new URLSearchParams("q=release 2026-12-17"));
ok(s2.total === 1 && s2.items[0].day === "2026-12-17", "every word must match; finds an older day");
const s3 = await pibAnswer(db, new URLSearchParams("q=finance ministry"));
ok(s3.items.length && s3.items.every(i => /finance/i.test(i.ministry + i.title)), "ministry name searchable");
ok((await pibAnswer(db, new URLSearchParams("q=%_"))).total === 0 && (await pibAnswer(db, new URLSearchParams("q=a"))).q === "", "% and _ are plain letters; 1-letter words ignored");
const days = s1.items.map(i => i.day); ok(days.join() === [...days].sort().reverse().join(), "newest day first");

// 7. AI features (owner, 19 Dec: "build 1 to 5").
ok(/container manufactur/i.test(PIB_SYSTEM) && /EPR/.test(PIB_SYSTEM) && /Sagarmala/.test(PIB_SYSTEM) && /Chinese imports/i.test(PIB_SYSTEM), "owner's top categories in the instructions");
const tg = readPibAnswer('[{"id":1,"r":1,"a":"Ports","w":"x","t":["SHIPPING & PORTS","made up","COMMODITY - COAL","commodity - coal"]},{"id":2,"r":0,"t":["COAL"]}]', [1, 2]);
ok(tg.get(1).t?.join() === "SHIPPING & PORTS,COMMODITY - COAL", `tags kept only from the list (${tg.get(1).t})`);
ok(!tg.get(1).t.includes("MADE UP") && tg.get(1).t.length === 2 && !tg.get(2).t, "unknown and repeated tags dropped; none on unimportant");
const page = `<html><p>Intro menu</p><p>The Union Cabinet approved a ₹10,000 crore scheme for container manufacturing &amp; ports.</p><p>The Union Cabinet approved a ₹10,000 crore scheme for container manufacturing &amp; ports.</p><p>It runs to 2031.</p><p>****</p><p>Footer text</p></html>`;
const rt = releaseText(page);
ok(rt.includes("& ports") && rt.split("container").length === 2 && rt.includes("2031") && !rt.includes("Footer"), "release text: paragraphs once, stops at ****");
const r3 = new DatabaseSync(":memory:"), d3 = nodeDb(r3); pibSchemaReset();
await pibTick(d3, { PIB_BACK_TO: "2099-01-01" }, new Date("2026-12-19T05:00:00Z"), { fetchToday: async () => ({ day: "2026-12-19", items: [
  { id: 11, title: "Cabinet approves container manufacturing scheme", ministry: "Cabinet" }, { id: 12, title: "PM greets nation on Goa Liberation Day", ministry: "Prime Minister's Office" }] }) });
await savePib(d3, "2026-12-01", [{ id: 5, title: "Old: ban on Chinese CCTV imports", ministry: "Ministry of Commerce and Industry" }], "2026-12-19T05:00:00Z"); // backfilled today
const judge = { messages: { create: async body => {
  const sys = body.system[0].text;
  if (sys.startsWith("You screen")) { const ids = body.messages[0].content.split("\n").map(l => +l.match(/^id (\d+)/)[1]);
    return { content: [{ type: "text", text: JSON.stringify(ids.map(id => id === 12 ? { id, r: 0 } : { id, r: 1, a: "Ports", w: "Orders for container makers.", t: ["SHIPPING & PORTS"] })) }] }; }
  if (sys.startsWith("You write short")) return { content: [{ type: "text", text: "The Cabinet approved a ₹10,000 crore container manufacturing scheme running to 2031. Shipping container makers and port companies stand to gain orders." }] };
  return { content: [{ type: "text", text: '["Cabinet backs container making with ₹10,000 crore."]' }] };
} } };
const lj = await pibTick(d3, { PIB_BACK_TO: "2099-01-01" }, new Date("2026-12-19T05:01:00Z"), { client: judge, fetchToday: async () => ({ day: "2026-12-19", items: [] }), fetchText: async () => releaseText(page) });
ok(lj.judged === 2 && lj.summary === 11, `judged 2 (the 1 Dec one is older than 7 days: on request only), summary for the newest Important on an odd minute (${JSON.stringify(lj)})`);
const st = await pibStatus(d3);
ok(st.important === 1 && st.summaries === 1 && st.waitingForAi === 1, `status counts (${st.important} important, ${st.summaries} summaries)`);
const l4 = await pibTick(d3, { PIB_BACK_TO: "2099-01-01" }, new Date("2026-12-19T05:02:00Z"), { client: judge, fetchToday: async () => ({ day: "2026-12-19", items: [] }), fetchText: async () => { throw new Error("should not read"); } });
ok(l4.summary === undefined, "even minute: no release page read");
ok(!lj.brief && !l4.brief, `no brief for an unjudged old day, today's waits for the next morning (${lj.brief}/${l4.brief})`);
{ const r4 = new DatabaseSync(":memory:"), d4 = nodeDb(r4); pibSchemaReset(); await pibTick(d4, { PIB_BACK_TO: "2099-01-01" }, new Date("2026-12-19T05:00:00Z"), { fetchToday: async () => ({ day: "2026-12-18", items: [{ id: 1, title: "t", ministry: "m" }] }) });
  await d4.batch([["UPDATE pib SET ai = ? WHERE id = 1", ['{"r":1,"a":"x","w":"y"}']]]);
  const messy = { messages: { create: async () => ({ content: [{ type: "text", text: 'Here is the brief:\n- Cabinet clears a "big" container scheme for makers.\n- Ports get twelve new projects worth crores.' }] }) } };
  ok(await makeBrief(d4, messy, "2026-12-18") === 2, "a brief that isn't clean JSON is read from its bullet lines"); pibSchemaReset(); }
{ const r5 = new DatabaseSync(":memory:"), d5 = nodeDb(r5); pibSchemaReset();
  for (const [day, id] of [["2026-12-17", 1], ["2026-12-16", 2]]) await pibTick(d5, { PIB_BACK_TO: "2099-01-01" }, new Date("2026-12-19T05:00:00Z"), { fetchToday: async () => ({ day, items: [{ id, title: "Cabinet approves a scheme " + id, ministry: "m" }] }) });
  await d5.batch([["UPDATE pib SET ai = ? WHERE id IN (1, 2)", ['{"r":1,"a":"x","w":"y"}']]]);
  const bad = { messages: { create: async ({ messages }) => ({ stop_reason: "end_turn", content: [{ type: "text", text: messages[0].content.includes("2026-12-17") ? "" : '["Cabinet approves a scheme for makers of things."]' }] }) } };
  let lt; for (const m of ["02", "04", "06"]) lt = await pibTick(d5, { PIB_BACK_TO: "2099-01-01" }, new Date(`2026-12-19T05:${m}:00Z`), { client: bad, fetchToday: async () => ({ day: "2026-12-19", items: [] }) });
  const b16 = await pibAnswer(d5, new URLSearchParams("d=2026-12-16")), b17 = await pibAnswer(d5, new URLSearchParams("d=2026-12-17"));
  ok(b16.brief?.b.length === 1, "a failing day doesn't block the next day's brief");
  ok(!b17.brief && /2026-12-17 unreadable brief/.test(lt.briefError), `after 3 failed tries the day gets an empty brief and is left alone (${lt.briefError})`);
  ok((await briefsDue(d5, new Date("2026-12-19T05:08:00Z"))).length === 0, "nothing left to retry"); pibSchemaReset(); }
const jd = await judgeDay(d3, judge, "2026-12-01", "m", new Date("2026-12-19T05:03:00Z"));
ok(jd.judged === 1 && jd.brief === 1, `older day judged on request + its brief (${JSON.stringify(jd)})`);
ok((await judgeDay(d3, judge, "2026-12-01", "m", new Date("2026-12-19T05:04:00Z"))).judged === 0, "asking again does nothing");
// The day's brief (owner, 22 Dec): 6 AM IST the next morning, after one last look at the finished day.
let looks = 0, pibDown = true; const lookedAt = [], queuedX = [];
const night = iso => pibTick(d3, { PIB_BACK_TO: "2099-01-01" }, new Date(iso), { client: judge, fetchToday: async () => ({ day: "2026-12-20", items: [] }), fetchText: async () => releaseText(page), queueBrief: async b => { queuedX.push(b); },
  fetchDay: async day => { looks++; if (pibDown) throw new Error("PIB answered 403"); lookedAt.push(day); return { day, items: day !== "2026-12-19" ? [] : [{ id: 13, title: "Cabinet approves container manufacturing scheme, part two", ministry: "Cabinet" }] }; } });
ok(!(await night("2026-12-19T16:31:00Z")).brief && !(await night("2026-12-19T19:05:00Z")).brief && looks === 0, "no brief at 10 PM or just after midnight");
await night("2026-12-19T23:35:00Z"); // 5:05 AM, PIB down
ok(looks === 1 && !(await night("2026-12-20T00:31:00Z")).brief, "PIB down at 5:05: the brief waits at 6:01");
ok((await briefsDue(d3, new Date("2026-12-20T01:31:00Z"))).includes("2026-12-19"), "...but not past 7 AM");
pibDown = false;
const lb = await night("2026-12-20T00:35:00Z"); // 6:05 AM
ok(looks === 2 && lb.added === 1 && lb.judged === 1 && lb.brief?.includes("2026-12-19"), `last look finds the late release, then the brief is written (${JSON.stringify(lb)})`);
for (const m of ["00:45", "00:55", "01:05", "01:15"]) await night(`2026-12-20T${m}:00Z`);
ok(queuedX.length === 1 && queuedX[0].day === "2026-12-19" && queuedX[0].n === 2 && queuedX[0].b.length === 1, `the final brief goes to the X queue once (${JSON.stringify(queuedX)})`);
ok(lookedAt.join() === "2026-12-19,2026-12-18,2026-12-17,2026-12-16,2026-12-15", `then the 4 days before, one per slot (${lookedAt})`);
for (const m of ["23:35", "23:45", "23:55"]) await night(`2026-12-20T${m}:00Z`);
for (const m of ["00:05", "00:15", "00:25", "00:35"]) await night(`2026-12-21T${m}:00Z`);
ok(lookedAt.slice(5).join() === "2026-12-20,2026-12-19,2026-12-18,2026-12-17,2026-12-16", `next morning: the last 5 days, each once (${lookedAt.slice(5)})`);
const ans3 = await pibAnswer(d3, new URLSearchParams("d=2026-12-19"));
ok(ans3.brief?.b[0].includes("container") && ans3.brief.n === 2, "brief (late release included) in the day's answer");
ok((await briefsDue(d3, new Date("2026-12-20T02:00:00Z"))).length === 0, "each brief made once");
{ const at = s => d3.batch([["UPDATE pib_brief SET at = ? WHERE day = '2026-12-19'", [s]]]), was = ans3.brief.at;
  await at("2026-12-19T16:30:00.000Z");
  ok((await briefsDue(d3, new Date("2026-12-20T02:00:00Z"))).join() === "2026-12-19", "an Important release seen after the brief = written again");
  const bad = { messages: { create: async () => ({ content: [] }) } };
  for (const m of ["00", "02", "04"]) await pibTick(d3, { PIB_BACK_TO: "2099-01-01" }, new Date(`2026-12-20T02:${m}:00Z`), { client: bad, fetchToday: async () => ({ day: "2026-12-20", items: [] }) });
  const kept = await pibAnswer(d3, new URLSearchParams("d=2026-12-19"));
  ok(kept.brief?.n === 2 && !(await briefsDue(d3, new Date("2026-12-20T02:06:00Z"))).length, "a rewrite that keeps failing leaves the old brief in place");
  await at(was); }
const xml = await pibFeedXml(d3, new Date("2026-12-19T06:00:00Z"));
ok(xml.includes("<guid isPermaLink=\"false\">pib:11</guid>") && !xml.includes("pib:12<") && !xml.includes("pib:5<") && xml.includes("container manufacturing scheme running"), "live-feed RSS: today's Important only (not the backfill, not greetings), summary as description");
const { parseFeed } = await import("../worker/worker.js").catch(() => ({}));
if (parseFeed) { const its = parseFeed(xml, { site: "PIB", section: "Economy" }); ok(its.length === 1 && its[0].id === "pib:11" && its[0].published === "2026-12-19T05:00:00.000Z", "the hub reads it like any feed (time = first seen)"); }
const tagHit = await pibAnswer(d3, new URLSearchParams("q=#shipping_%26_ports"));
ok(tagHit.total === 3, `tag search finds all three (${tagHit.total})`);
{ // plain words look in the Highlights and tags too, in any order (owner, 24 Dec)
  const w = await pibAnswer(d3, new URLSearchParams("q=ports+shipping")), s = await pibAnswer(d3, new URLSearchParams("q=scheme+manufacturing+running"));
  ok(w.total >= 3, `tag words without # (${w.total})`); ok(s.items.some(i => String(i.id) === "11"), "words of the Highlights find the release"); }
{ const b0 = (await briefsDue(d3, new Date("2026-12-20T02:00:00Z"))).length;
  await d3.batch([["INSERT OR REPLACE INTO meta (k, v) VALUES ('pib_brief_v', '1')", []]]);
  const b1 = await briefsDue(d3, new Date("2026-12-20T02:00:00Z"));
  ok(b0 === 0 && b1.length > 0, `a new brief version remakes the briefs (${b0} → ${b1})`);
  ok(/one bullet per separate story/.test((await import("../worker/pib.js")).BRIEF_SYSTEM), "brief asks for one bullet per story (owner: enough to catch up)");
  await d3.batch([["INSERT OR REPLACE INTO meta (k, v) VALUES ('pib_back_busy', '0')", []]]);
  ok((await pibAnswer(d3, new URLSearchParams("d=2026-12-19"))).backTo === null, "no 'older days still loading' once the backlog is done"); }
{ await d3.batch([["INSERT OR REPLACE INTO pib_brief (day, b, n, at) VALUES ('2026-12-17', '[\"a\"]', 2, 'x')", []], ["INSERT OR REPLACE INTO pib_brief (day, b, n, at) VALUES ('2026-12-18', '[]', 0, 'x')", []]]);
  const lb2 = await pibAnswer(d3, new URLSearchParams("brief=1"));
  ok(lb2.brief === "2026-12-17", `brief=1 gives the newest day with a real brief, for the home page dot (${lb2.brief})`); }
{ // Days with more than 100 releases (22 Dec): D1 refuses a question with over 100 values.
  const base = nodeDb(new DatabaseSync(":memory:")), d6 = { ...base, batch: q => base.batch(q), all: (q, ...v) => { if (v.length > 100) throw new Error("too many SQL variables"); return base.all(q, ...v); } };
  pibSchemaReset();
  const many = Array.from({ length: 130 }, (_, i) => ({ id: 5000 + i, title: "Release " + i, ministry: "m" })), day = "2026-12-22";
  const run = (items, m) => pibTick(d6, { PIB_BACK_TO: "2099-01-01" }, new Date(`2026-12-22T14:0${m}:00Z`), { fetchToday: async () => ({ day, items }) });
  const a = await run(many.slice(0, 97), 0), b = await run(many, 1), c = await run(many, 2);
  ok(a.added === 97 && b.added === 33 && c.added === 0 && !b.error, `a day with 130 releases is saved whole, none twice (${a.added}/${b.added}/${c.added} ${b.error || ""})`); pibSchemaReset(); }
console.log(fails ? `${fails} of ${n} checks FAILED` : `All ${n} PIB checks passed`);
process.exit(fails ? 1 : 0);
