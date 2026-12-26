// Weekly checkup reports (worker/checkup.js, docs/console-checkups.js): locked on the way, unlocked once, shown safely.
// With "page": the Console page in a browser (Playwright, local). node test/check-checkup.mjs [page] [folder for pictures]
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { checkupKey, checkupList, checkupNote, checkupTable, seal, okDay } from "../worker/checkup.js";
let bad = 0; const ok = (c, t) => { console.log((c ? "ok   " : "FAIL ") + t); if (!c) bad++; };
const sq = new DatabaseSync(":memory:"), db = { all: async (s, ...p) => sq.prepare(s).all(...p), batch: async l => l.map(([s, p]) => sq.prepare(s).run(...p)) };
ok(await checkupNote(db) === "none yet", "nothing yet");
const key = await checkupKey(db); ok(key.length > 300 && await checkupKey(db) === key, "one key pair, kept");
const doc = { state: "look", title: "₹ report", text: "A secret finding" }, put = (d, s) => { sq.exec(checkupTable); sq.prepare("INSERT OR REPLACE INTO checkup (day, at, sealed) VALUES (?, 1, ?)").run(d, s); };
const s = await seal(key, "2026-12-26", doc);
ok(!s.includes("secret") && !atob(s.split(".")[2]).includes("secret"), "on the way nobody can read it");
put("2026-12-26", s); put("2027-01-02", s); // the second: locked for another day
let l = await checkupList(db);
ok(l[1].title === doc.title && l[1].text === doc.text && l[1].state === "look" && !l[1].bad, "unlocked in the Console");
ok(l[0].bad && !l[0].title && /NOT ALL/.test(await checkupNote(db)), "one that can't be unlocked says so, the rest still show");
put("2027-01-02", await seal(key, "2027-01-02", { state: "x", title: "New", text: "t" })); l = await checkupList(db);
ok(l[0].title === "New" && l[0].state === "good" && /^2 saved, newest 2027-01-02, all unlocked$/.test(await checkupNote(db)), "same day again replaces it");
ok(!okDay("2026-13-40") && !okDay("x") && okDay("2026-12-26"), "days");
const w = await readFile(new URL("../worker/worker.js", import.meta.url), "utf8"), b = await readFile(new URL("../worker/backup.js", import.meta.url), "utf8");
ok(w.indexOf('auth !== "ok"') < w.indexOf('"/ai/checkups"') && /NO_KEYS = \[.*"checkup_key"/.test(b), "behind the master key; the private key isn't in backups");

if (process.argv[2] === "page") {
  const { createRequire } = await import("node:module"), { createServer } = await import("node:http"), { chromium } = createRequire(import.meta.url)("playwright"), dir = process.argv[3];
  const srv = createServer(async (q, a) => { let p = new URL(q.url, "http://x").pathname; if (p === "/console") p = "/console.html"; try { const f = await readFile(new URL("../docs" + p, import.meta.url)); a.setHeader("Content-Type", p.endsWith("js") ? "text/javascript" : p.endsWith("html") ? "text/html" : "application/octet-stream"); a.end(f); } catch { a.statusCode = 404; a.end(); } }).listen(0);
  const list = [{ day: "2027-01-02", at: 1, state: "look", title: "All is well, two small suggestions <img src=x onerror=alert(1)>", text: "I changed nothing. **Bold** and a [link](https://mktflash.in/console).\n\n## Suggestions\n- First one\n- Second [bad](javascript:alert(1)) <script>alert(1)</script>\n\n" + "averyveryverylongwordwithoutanyspaces".repeat(6) }, { day: "2026-12-26", at: 1, state: "good", title: "All is well", text: "Older" }, { day: "2026-12-19", at: 1, bad: true }];
  const br = await chromium.launch();
  await Promise.all([[320, "dark"], [360, "light"], [412, "dark"], [900, "light"], [1280, "light"], [1280, "dark"]].map(async ([w, th]) => {
    const cx = await br.newContext({ viewport: { width: w, height: 850 }, serviceWorkers: "block" }), pg = await cx.newPage(), errs = []; pg.on("pageerror", e => errs.push(e.message));
    await cx.addInitScript(t => { localStorage.setItem("adminKey", "k"); localStorage.setItem("theme:console", t); }, th);
    await cx.route("https://api.mktflash.in/**", r => { const u = r.request().url(), H = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" }; return r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: H }) : r.fulfill({ headers: H, contentType: "application/json", body: JSON.stringify(u.endsWith("/ai/checkups") ? { list } : u.endsWith("/ai/limits") ? { rows: [] } : u.includes("list?") ? { rows: [], counts: {} } : u.includes("room") ? { reported: [], msgs: [], mutes: [] } : {}) }); });
    await pg.goto(`http://localhost:${srv.address().port}/console#checkups`); await pg.waitForSelector(".ck");
    const g = await pg.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, n: document.querySelectorAll(".ck").length, open: document.querySelectorAll(".ck[open]").length, li: document.querySelectorAll(".ck li").length, a: document.querySelectorAll(".ck a").length, evil: document.querySelectorAll(".ck img, .ck script").length }));
    ok(g.over <= 0 && g.n === 3 && g.open === 1 && g.li === 2 && g.a === 1 && !g.evil && !errs.length, `${w} ${th}: newest open, nothing over the edge, no strange code runs ${errs.join()} ${JSON.stringify(g)}`);
    if (dir) await pg.screenshot({ path: `${dir}/checkups-${w}-${th}.png` });
    const dash = async () => { await pg.reload(); await pg.waitForFunction(() => /^Good /m.test(document.body.innerText), null, { timeout: 8000 }).catch(() => {}); return pg.evaluate(() => document.body.innerText); };
    const quiet = await dash(); ok(/^Good /m.test(quiet) && !/New checkup report/.test(quiet), `${w}: opened, so the Dashboard is quiet`);
    await pg.evaluate(() => localStorage.setItem("conCheckup", "2026-12-26"));
    ok(/New checkup report · something to look at/.test(await dash()) && await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${w}: a new report shows on the Dashboard ${errs.join()}`);
    if (dir) await pg.screenshot({ path: `${dir}/dash-${w}-${th}.png` });
    await cx.close();
  }));
  await br.close(); srv.close();
}
console.log(bad ? `${bad} FAILED` : "all good"); process.exit(bad ? 1 : 0);
