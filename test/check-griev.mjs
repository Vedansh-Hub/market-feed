// Monthly complaints reports (worker/griev.js, docs/complaints.html, docs/console-griev.js). "page" = in a browser too (Playwright).
// node --no-warnings test/check-griev.mjs [page] [folder for pictures]
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { grievances, saveGriev, KEYS, nextMonth } from "../worker/griev.js";
let bad = 0; const ok = (c, t) => { console.log((c ? "ok   " : "FAIL ") + t); if (!c) bad++; };
const fresh = () => { const sq = new DatabaseSync(":memory:"); return { all: async (s, ...p) => sq.prepare(s).all(...p), batch: async l => l.map(([s, p]) => sq.prepare(s).run(...p)) }; };
const T = s => Date.parse(s + "+05:30"), N = (o = {}) => ({ ...Object.fromEntries(KEYS.map(k => [k, 0])), ...o });
const db = fresh(), jan2 = T("2027-01-02T12:00"), feb = T("2027-02-11T00:01");
let g = await grievances(db, jan2);
ok(g.reports.length === 0 && g.due.m === "2026-12" && g.due.by === "2027-01-10" && !g.due.late, "December is due by 10 January");
ok((await grievances(db, T("2026-12-31T23:59"))).due === null && (await grievances(db, T("2027-01-01T00:01"))).due.m === "2026-12", "only from the 1st, India time");
ok(!(await grievances(db, T("2027-01-10T23:59"))).due.late && (await grievances(db, T("2027-01-11T00:01"))).due.late, "late from the 11th");
const no = async (m, n, now = jan2) => (await saveGriev(db, { m, n }, now))[1] === 400;
ok(await no("2027-01", N()) && await no("2026-11", N()) && await no("x", N()) && (await saveGriev(db, null, jan2))[1] === 400, "a month that isn't finished, is too old or is nonsense: refused");
ok(await no("2026-12", N({ got: -1 })) && await no("2026-12", N({ got: 1.5 })) && await no("2026-12", N({ got: "1" })) && await no("2026-12", { got: 1 }), "only whole numbers, every line");
ok(await no("2026-12", N({ newDone: 1, agreed: 1 })) && await no("2026-12", N({ oldDone: 1, agreed: 1 })) && await no("2026-12", N({ got: 2, newDone: 2, agreed: 1 })) && await no("2026-12", N({ obeyed: 1 })), "numbers that can't be right: refused");
ok((await grievances(db, jan2)).reports.length === 0, "nothing was published by any of that");
let [r, s] = await saveGriev(db, { m: "2026-12", n: N({ got: 3, newDone: 1, other: 1 }) }, jan2);
ok(s === 200 && r.reports[0].n.end === 2 && r.due === null && r.next.m === "2027-01", "December published, 2 pending");
[r, s] = await saveGriev(db, { m: "2027-01", n: N({ oldDone: 2, agreed: 1, not: 1 }) }, feb);
ok(s === 200 && r.reports[0].m === "2027-01" && r.reports[0].n.start === 2 && r.reports[0].n.end === 0, "January starts with December's 2");
ok(await no("2026-12", N(), feb) && (await grievances(db, feb)).reports[1].n.got === 3, "a correction that would break a later month is refused");
[r, s] = await saveGriev(db, { m: "2026-12", n: N({ got: 2 }) }, feb);
ok(s === 200 && r.reports[1].fixed === feb && r.reports[1].at === jan2, "a correction is marked as one");
ok(nextMonth("2026-12") === "2027-01" && nextMonth("2027-09") === "2027-10", "months");
const w = await readFile(new URL("../worker/worker.js", import.meta.url), "utf8");
ok(w.indexOf('auth !== "ok"') < w.indexOf('"/ai/griev"') && /"\/complaints"\) \{\s+if \(request\.method !== "GET"/.test(w), "publishing needs the master key; readers can only read");

if (process.argv[2] === "page") {
  const { createRequire } = await import("node:module"), { createServer } = await import("node:http"), { chromium } = createRequire(import.meta.url)("playwright"), dir = process.argv[3];
  const srv = createServer(async (q, a) => { let p = new URL(q.url, "http://x").pathname; if (!/\.\w+$/.test(p)) p += ".html"; try { const f = await readFile(new URL("../docs" + p, import.meta.url)); a.setHeader("Content-Type", p.endsWith("js") ? "text/javascript" : p.endsWith("html") ? "text/html" : "application/octet-stream"); a.end(f); } catch { a.statusCode = 404; a.end(); } }).listen(0);
  const br = await chromium.launch(), base = `http://localhost:${srv.address().port}/`;
  await Promise.all([[320, "dark"], [360, "light"], [412, "dark"], [900, "light"], [1280, "light"], [1280, "dark"]].map(async ([w, th]) => {
    const cx = await br.newContext({ viewport: { width: w, height: 850 }, serviceWorkers: "block", hasTouch: w < 600 }), pg = await cx.newPage(), errs = [], n = `${w} ${th}: `, d2 = fresh(); let down = false, now = jan2;
    pg.setDefaultTimeout(12000); pg.on("pageerror", e => errs.push(e.message));
    await cx.addInitScript(t => { localStorage.setItem("adminKey", "k"); localStorage.setItem("theme:console", t); localStorage.setItem("theme:complaints", t); }, th);
    await cx.route("https://api.mktflash.in/**", async r => { const q = r.request(), u = q.url(), H = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" }; if (q.method() === "OPTIONS") return r.fulfill({ status: 204, headers: H });
      if (u.endsWith("/complaints") || u.endsWith("/ai/griev")) { if (down) return r.abort(); const [b, s] = q.method() === "POST" ? await saveGriev(d2, q.postDataJSON(), now) : [await grievances(d2, now), 200]; return r.fulfill({ status: s, headers: H, json: b }); }
      return r.fulfill({ headers: H, json: u.endsWith("/ai/limits") ? { rows: [] } : u.endsWith("/ai/checkups") ? { list: [] } : u.includes("list?") ? { rows: [], counts: {} } : u.includes("room") ? { reported: [], msgs: [], mutes: [] } : {} }); });
    const over = () => pg.evaluate(() => document.documentElement.scrollWidth - innerWidth), shot = x => dir && pg.screenshot({ path: `${dir}/${x}-${w}-${th}.png`, fullPage: true });
    const says = re => pg.waitForFunction(s => new RegExp(s, "m").test(document.body.innerText), re);
    await pg.goto(base + "complaints"); await says("first report, for December 2026, will be here by 10 January 2027");
    ok(await over() <= 0 && /Vedansh Agarwal/.test(await pg.innerText(".addr")), n + "officer shown, first report announced"); await shot("empty");
    await pg.goto(base + "console"); await says("^Good ");
    const pill = pg.locator('.np[data-view="griev"]'); ok(/Complaints report for December 2026 · due 10 January 2027/.test(await pill.innerText()), n + "the Dashboard reminds"); await shot("dash");
    await pill.click(); await pg.waitForSelector("[data-gv=got]"); ok(await over() <= 0, n + "form fits"); await shot("form");
    await pg.fill("[data-gv=got]", "2"); await pg.fill("[data-gv=newDone]", "1"); ok(await pg.innerText("[data-sum=end]") === "1", n + "pending is worked out");
    const save = pg.locator('[data-a="gvSave"]'); await save.click(); ok(/Tap again/.test(await save.innerText()) && !(await grievances(d2, now)).reports.length, n + "one tap publishes nothing");
    await save.click(); await pg.waitForSelector(".gvc .late[role=alert]"); ok(/must add up to 1/.test(await pg.innerText(".gvc .late[role=alert]")) && await pg.inputValue("[data-gv=got]") === "2", n + "a mistake is explained, what was typed stays");
    await pg.fill("[data-gv=agreed]", "1"); await save.click(); await save.click(); await says("December 2026 is published");
    ok(/Nothing to do now/.test(await pg.innerText("#app")) && await over() <= 0, n + "published"); await shot("done");
    await pg.goto(base + "complaints"); await pg.waitForSelector(".gv"); const t = await pg.innerText("#reports-list");
    ok(/December 2026/.test(t) && await pg.locator(".gv tbody tr").count() === 14 && /next report, for January 2027/.test(t) && await over() <= 0, n + "readers see it"); await shot("report");
    await pg.goto(base + "console#griev"); await pg.click(".gvc details summary"); await pg.click('[data-a="gvFix"]'); await pg.fill("[data-gv=got]", "1"); await save.click(); await save.click(); await says("is corrected"); ok((await grievances(d2, now)).reports[0].n.end === 0, n + "corrected");
    await pg.goto(base + "console"); await says("^Good "); ok(await pill.count() === 0, n + "the reminder is gone");
    now = T("2027-02-11T09:00"); await pg.reload(); await pill.waitFor(); ok(/January 2027 · was due/.test(await pill.innerText()) && await pill.locator(".dot.r").count() === 1, n + "red once it is late");
    down = true; await pg.goto(base + "complaints"); await says("can't be loaded right now"); ok(!errs.length, n + "says so when it can't load; no errors " + errs.join());
    await cx.close();
  }));
  await br.close(); srv.close();
}
console.log(bad ? `${bad} FAILED` : "all good"); process.exit(bad ? 1 : 0);
