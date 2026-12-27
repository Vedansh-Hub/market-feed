// Version history of the AIs' instructions (worker/algos.js, docs/console-algos.js): every AI job is in it, a changed text or model
// becomes a version by itself, what is sent stays locked, nothing readable from outside.
// With "page": the Console page in a browser (Playwright). node --no-warnings test/check-algos.mjs [page] [folder for pictures]
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { JOBS, texts, models, algoTick as tick1, algoAnswer, algoNote, readIn } from "../worker/algos.js";
import { PAGES } from "../worker/aijobs.js";
import { jobs as radarJobs } from "../worker/radar.js";
import { algoTable } from "../worker/feedalgo.js";
import { checkupKey, seal } from "../worker/checkup.js";
const algoTick = async (...a) => [...await tick1(...a), ...await tick1(...a)]; // it waits for a second look
let bad = 0; const ok = (c, t) => { console.log((c ? "ok   " : "FAIL ") + t); if (!c) bad++; };

if (process.argv[2] !== "page") {
  const sq = new DatabaseSync(":memory:"), db = { all: async (s, ...p) => sq.prepare(s).all(...p), batch: async l => l.map(([s, p]) => sq.prepare(s).run(...p)) };
  const T = texts(), M = models({}), names = JOBS.map(j => j[0]), known = new Set(JOBS.flatMap(j => [j[0], ...(j[4]?.same || [])]));
  const all = [...PAGES({}).flatMap(p => p.jobs.map(j => `${p.id}.${j.id}`)), ...radarJobs({}).map(j => `radar.${j.id}`)], miss = all.filter(x => !known.has(x));
  ok(!miss.length, `every AI job has its line in JOBS ${miss.join()}`);
  const need = JOBS.filter(j => !j[4]?.gone && !j[4]?.guide && !j[4]?.own).map(j => j[0]);
  ok(need.every(n => T[n]?.length > 60 && M[n]) && Object.keys(T).every(n => names.includes(n)) && !/undefined|\[object/.test(JSON.stringify(T)), `each has its text and model ${need.filter(n => !(T[n]?.length > 60 && M[n])).join()}`);

  const t0 = Date.UTC(2026, 11, 20), N = "radar.group", old = (v, text, at) => ({ name: N, v, at, state: "old", text, note: `why ${v}`, info: { model: "claude-sonnet-5-5" } });
  ok(!(await algoTick(db, {}, "1", t0)).length, "nothing is saved before the old versions are in");
  let no = 0; const send = async d => { const k = `part-${++no}`; await algoTable(db); sq.prepare("INSERT INTO algo_in VALUES (?, 1, ?)").run(k, await seal(await checkupKey(db), k, d)); };
  await send([old(1, "Secret first", t0), old(2, "Secret second", t0 + 1)]); await send([old(2, "Secret second", t0 + 1)]); await send({ ready: true });
  ok(!JSON.stringify(sq.prepare("SELECT * FROM algo_in").all()).includes("Secret"), "on the way nobody can read it");
  await readIn(db);
  let a = (await algoAnswer(db, N)).job;
  ok(a.list.length === 2 && a.list[0].v === 2 && a.list[0].text === "Secret second" && a.list[1].note === "why 1" && !sq.prepare("SELECT COUNT(*) n FROM algo_in").get().n, "opened once, newest first, twice the same counts once");
  await tick1(db, {}, "1", t0 + 4); await tick1(db, {}, "0", t0 + 4); ok((await algoAnswer(db, N)).job.list.length === 2, "old and new code taking turns after a deploy: nothing yet");
  const made = await algoTick(db, {}, "1", t0 + 5); a = (await algoAnswer(db, N)).job;
  ok(made.length === Object.keys(T).length && a.list[0].v === 3 && a.list[0].state === "live" && a.list[0].text === T[N] && a.list.filter(x => x.state === "live").length === 1, "the text in the code becomes the version in use");
  ok(!(await algoTick(db, {}, "1", t0 + 6)).length && !(await algoTick(db, {}, "2", t0 + 7)).length, "same text = no new version, also after another deploy");
  const T2 = { ...T, [N]: T[N] + " One more check." };
  ok((await algoTick(db, {}, "3", t0 + 8, T2)).join() === N, "a changed text = one new version, of that one only");
  ok((await algoTick(db, {}, "3", t0 + 9, T2, { ...M, [N]: "claude-opus-6-0" })).join() === N, "another model = a new version too");
  a = (await algoAnswer(db, N)).job; ok(a.list[0].v === 5 && a.list[0].model === "claude-opus-6-0" && a.list[1].text === T2[N], "both kept, with the model");
  ok((await algoNote(db)).includes(`${N} v5`), "a version without a reason is named");
  await send({ notes: [{ name: N, v: 5, note: "Newer model", test: "10 of 10" }] }); a = (await algoAnswer(db, N)).job;
  ok(a.list[0].note === "Newer model" && a.list[0].test === "10 of 10" && a.list[0].model === "claude-opus-6-0" && !(await algoNote(db)).includes(`${N} v5`), "the reason and the test come later, the rest stays");
  const T3 = { ...T2 }; delete T3["x.tweet"]; await algoTick(db, {}, "4", t0 + 10, T3, { ...M, [N]: "claude-opus-6-0" }); ok((await algoAnswer(db, "x.tweet")).job.list[0].state === "old", "an instruction that is gone is no longer \"in use\"");
  await send([{ name: "feed-base", v: 1, at: t0, state: "live", text: "Secret base", note: "first" }]); await algoTick(db, {}, "5", t0 + 11, T3, M);
  ok((await algoAnswer(db)).jobs.find(j => j.name === "feed-base").list[0].state === "live", "the live feed's own rows show and are left alone");
  const n = await algoNote(db), l = await algoAnswer(db);
  ok(!Object.values(T).some(x => n.includes(x.slice(0, 40))) && l.jobs.length === JOBS.length - 1 && l.jobs.every(j => j.list.every(x => x.text === undefined)) && l.ready && await algoAnswer(db, "nope") === null, "no text in the public status or the list");
  sq.exec("CREATE TABLE radar_guide (v INTEGER, at INTEGER, model TEXT, marks INTEGER, text TEXT)"); sq.exec("INSERT INTO radar_guide VALUES (1, 5, 'claude-opus-5-5', 12, 'one'), (2, 9, 'claude-opus-5-5', 20, 'two')");
  const g = (await algoAnswer(db, "radar.guides")).job.list; ok(g.length === 2 && g[0].text === "two" && g[0].state === "live" && /20 of your marks/.test(g[0].note), "guides the AI wrote show too");
  const w = await readFile(new URL("../worker/worker.js", import.meta.url), "utf8"); ok(w.indexOf('auth !== "ok"') < w.indexOf('"/ai/algos"') && w.match(/algoHistory\(/g).length === 1, "behind the master key");
} else {
  const { createRequire } = await import("node:module"), { createServer } = await import("node:http"), { chromium } = createRequire(import.meta.url)("playwright"), dir = process.argv[3];
  const srv = createServer(async (q, a) => { let p = new URL(q.url, "http://x").pathname; if (p === "/console") p = "/console.html"; try { const f = await readFile(new URL("../docs" + p, import.meta.url)); a.setHeader("Content-Type", p.endsWith("js") ? "text/javascript" : p.endsWith("html") ? "text/html" : "application/octet-stream"); a.end(f); } catch { a.statusCode = 404; a.end(); } }).listen(0);
  const at = Date.UTC(2026, 11, 27, 9), base = Array.from({ length: 12 }, (_, i) => `Check number ${i + 1} is about something the AI should look at.`).join("\n");
  const L = [{ v: null, at: at + 9, state: "draft", text: base, note: "Lessons of the week" }, { v: 4, at, state: "live", text: base.replace("number 6 is about something", "number 6 is about <img src=x onerror=alert(1)> anything") + "\nA new last rule. " + "averyveryverylongword".repeat(12), note: "One rule was added. <script>alert(1)</script>", model: "claude-opus-5-5", test: "7 of 7" }, { v: 3, at: at - 864e5, state: "old", text: base, note: null, model: "claude-opus-5-5" }, { v: 2, at: at - 2 * 864e5, state: "old", text: base, note: "Another model", model: "claude-haiku-5-5" }, { v: 1, at: at - 3 * 864e5, state: "old", text: "First", note: "First version", model: "claude-haiku-5-5" }];
  const jobs = JOBS.map((j, i) => ({ name: j[0], page: j[1], title: j[2], what: j[3], list: i === 3 ? [] : L.map(x => ({ ...x, text: undefined })).slice(i ? 1 : 0) }));
  const br = await chromium.launch();
  for (const [w, th] of [[320, "dark"], [360, "light"], [412, "dark"], [768, "light"], [900, "light"], [1280, "light"], [1280, "dark"]]) {
    const cx = await br.newContext({ viewport: { width: w, height: 850 }, serviceWorkers: "block" }), pg = await cx.newPage(), errs = []; pg.on("pageerror", e => errs.push(e.message)); pg.on("dialog", d => { errs.push("ran"); d.dismiss(); });
    await cx.addInitScript(t => { localStorage.setItem("adminKey", "k"); localStorage.setItem("theme:console", t); }, th);
    await cx.route("https://api.mktflash.in/**", r => { const u = new URL(r.request().url()), H = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" }, nm = u.searchParams.get("name"); return r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: H }) : r.fulfill({ headers: H, contentType: "application/json", body: JSON.stringify(u.pathname === "/ai/algos" ? nm ? { job: { ...jobs.find(j => j.name === nm), list: L } } : { jobs, ready: true } : u.pathname.endsWith("list") ? { rows: [], counts: {} } : u.pathname.endsWith("room") ? { reported: [], msgs: [], mutes: [] } : {}) }); });
    await pg.goto(`http://localhost:${srv.address().port}/console#algos`); await pg.waitForSelector(".al .jb");
    const over = () => pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(await over() <= 0 && await pg.locator(".al .jb").count() === JOBS.length && /New one waiting/.test(await pg.locator(".al .jb").first().innerText()), `${w} ${th}: all of them, nothing over the edge`);
    if (dir) await pg.screenshot({ path: `${dir}/list-${w}-${th}.png` });
    await pg.locator(".al .jb").nth(10).scrollIntoViewIfNeeded(); await pg.evaluate(() => scrollBy(0, 90)); const y = await pg.evaluate(() => scrollY);
    await pg.locator(".al .jb").nth(10).click(); await pg.waitForSelector(".al .v");
    await pg.locator('[data-av="4"][data-m="diff"]').click();
    const tx = pg.locator(".al .v").nth(1).locator(".tx");
    const d = { ins: await tx.locator("ins").allInnerTexts(), del: await tx.locator("del").allInnerTexts(), gap: await tx.locator(".gap").count() };
    ok(d.del.join("|") === "something" && /anything/.test(d.ins.join()) && /new last rule/.test(d.ins.join("")) && d.gap === 2 && await over() <= 0, `${w} ${th}: only what changed is marked, the rest folded ${JSON.stringify(d).slice(0, 200)}`);
    if (dir) await pg.screenshot({ path: `${dir}/one-${w}-${th}.png` });
    await pg.locator('[data-av="3"][data-m="diff"]').click(); ok(/The text is the same. Haiku 5.5 did this job before, Opus 5.5 since then/.test(await pg.locator(".al").innerText()), `${w} ${th}: only the model changed = says so`);
    await pg.locator('[data-av="1"][data-m="text"]').click(); ok(await pg.locator(".al .v").last().locator(".tx").innerText() === "First" && await pg.locator('[data-av="1"][data-m="diff"]').count() === 0, `${w} ${th}: whole text; the first version has nothing to compare with`);
    await pg.locator(".al .bk").click(); await pg.waitForSelector(".al .jb");
    ok(Math.abs(await pg.evaluate(() => scrollY) - y) < 3 && !errs.length && !await pg.evaluate(() => document.querySelectorAll(".al img, .al script").length), `${w} ${th}: back in the same place, no strange code runs ${errs.join()}`);
    await cx.close();
  }
  await br.close(); srv.close();
}
console.log(bad ? `${bad} FAILED` : "all good"); process.exit(bad ? 1 : 0);
