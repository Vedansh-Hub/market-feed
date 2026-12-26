// "Last publish" on the Console's Dashboard: what is noted after a publish (tools/publish-log.mjs), and how it looks.
//   node test/check-publog.mjs [page [folder for pictures]]     (page needs Playwright)
import http from "node:http"; import { readFile } from "node:fs/promises"; import { createRequire } from "node:module";
import { whatFailed, entry } from "../tools/publish-log.mjs";
let bad = 0; const ok = (c, m) => { console.log((c ? "OK   " : "FAIL ") + m); if (!c) bad++; };
const good = { conclusion: "success" };
ok(whatFailed([{ name: "test", ...good }]) === "" && whatFailed(null) === "", "nothing failed = nothing named");
ok(whatFailed([{ name: "test", conclusion: "failure", steps: [{ name: "Set up job", ...good }, { name: "Topic tags on real headlines", conclusion: "failure" }] }, { name: "publish", conclusion: "skipped" }]) === "Topic tags on real headlines", "the failed step is named, not what was skipped after it");
ok(whatFailed([{ name: "browser / Notebook, sync and privacy", conclusion: "failure", steps: [{ name: "Check", conclusion: "failure" }] }]) === "Browser check: Notebook, sync and privacy", "a browser check by its group");
ok(whatFailed([{ name: "deploy", conclusion: "timed_out", steps: [] }]) === "deploy", "too slow counts as failed");
const x = { sha: "1234567890", title: "Fix\n\nlong", run: 5 }, a = entry(null, { ...x, ok: true, now: 100 }), b = entry(a, { ...x, ok: false, step: "Reader tests", now: 200 });
ok(a.good === 100 && a.title === "Fix" && a.sha === "1234567" && b.good === 100 && b.step === "Reader tests" && !b.ok, "a failure remembers the last good one");
if (process.argv[2] === "page") {
  const { chromium } = createRequire(import.meta.url)("playwright"), shots = process.argv[3], H = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" };
  const srv = http.createServer(async (q, r) => { let p = new URL(q.url, "http://x").pathname.slice(1); if (!/\.\w+$/.test(p)) p += ".html"; try { const f = await readFile(new URL("../docs/" + p, import.meta.url)); r.writeHead(200, { "content-type": { html: "text/html", js: "text/javascript" }[p.split(".").pop()] || "application/octet-stream" }); r.end(f); } catch { r.writeHead(404); r.end(); } }).listen(0);
  await new Promise(f => srv.on("listening", f)); const br = await chromium.launch(), now = Date.now();
  const cases = { "all well": { site: { ...a, at: now - 6e5 }, worker: { ...a, at: now - 9e5 } }, failed: { site: { ...b, at: now - 6e5, step: 'Browser check: <img src=x onerror="window.hit=1">' }, worker: { ...b, at: now, step: "Check the deployed Worker" } }, none: null };
  await Promise.all([[320, 0], [360, 1], [412, 0], [1280, 0], [1280, 1]].map(async ([w, dark]) => { for (const [name, published] of Object.entries(cases)) {
    const cx = await br.newContext({ viewport: { width: w, height: 900 }, colorScheme: dark ? "dark" : "light" }), pg = await cx.newPage(), errs = []; pg.on("pageerror", e => errs.push(e.message));
    await cx.addInitScript(() => localStorage.setItem("adminKey", "k".repeat(24)));
    await cx.route("https://api.mktflash.in/**", rt => new URL(rt.request().url()).pathname === "/ai/console" ? rt.fulfill({ headers: H, json: { at: now, published } }) : rt.request().method() === "OPTIONS" ? rt.fulfill({ status: 204, headers: H }) : new URL(rt.request().url()).pathname === "/chat/admin/list" ? rt.fulfill({ headers: H, json: { counts: {}, rows: [] } }) : rt.fulfill({ status: 404, headers: H, json: {} }));
    await pg.goto(`http://localhost:${srv.address().port}/console`); await pg.waitForSelector(".hrow");
    const t = await pg.evaluate(() => ({ rows: [...document.querySelectorAll(".hrow")].map(x => x.innerText.replace(/\s+/g, " ")).filter(x => /update/i.test(x)), needs: document.querySelector(".needs").innerText, over: document.documentElement.scrollWidth > innerWidth, hit: window.hit, links: document.querySelectorAll('a.hrow[href$="/runs/5"]').length }));
    const n = `${w}${dark ? " dark" : ""}, ${name}: `;
    if (name === "all well") ok(t.rows.length === 2 && t.rows.every(r => /all checks passed/.test(r)) && !/update failed/.test(t.needs) && t.links === 2, n + "two green lines, nothing needs you");
    if (name === "failed") ok(/Website update failed/.test(t.needs) && /Worker update failed/.test(t.needs) && /readers still see the version before/.test(t.rows[0]) && /new version is live/.test(t.rows[1]) && !t.hit, n + "says what failed and what readers see");
    if (name === "none") ok(t.rows.length === 1 && /from the next publish on/.test(t.rows[0]), n + "before the first one: says so");
    ok(!t.over && !errs.length, n + "fits, no errors " + errs.join(" | "));
    if (shots && name === "failed") await pg.screenshot({ path: `${shots}/pub-${w}${dark ? "-dark" : ""}.png`, fullPage: true });
    await cx.close();
  } }));
  await br.close(); srv.close();
}
console.log(bad ? `\n${bad} FAILED` : "\nAll publish-line checks passed"); process.exit(bad ? 1 : 0);
