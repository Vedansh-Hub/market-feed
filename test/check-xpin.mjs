// The PIN for posting on X (worker/xpin.js + the Console): what needs it, five tries a day, midnight, a changed PIN.
//   node --no-warnings test/check-xpin.mjs          rules (node:sqlite)
//   node --no-warnings test/check-xpin.mjs page     also the Console in a browser, five sizes (Playwright, local)
import { DatabaseSync } from "node:sqlite";
import { pinState, pinOpen, pinRefusal, pinUnlock } from "../worker/xpin.js";
let bad = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };
const sq = new DatabaseSync(":memory:");
const db = { prepare: q => { let p = []; const o = { bind: (...a) => (p = a, o), run: async () => { sq.prepare(q).run(...p); return {}; }, first: async () => sq.prepare(q).get(...p) ?? null }; return o; } };
const env = { X_PIN: "482913", X_CLIENT_SECRET: "sec" }, T = Date.parse("2026-12-26T12:00:00Z"), DAY = 864e5;

ok(pinState({}) === "off" && await pinRefusal({}, "approve", "", T) === null, "no X_PIN = posting works as before");
ok(pinState({ X_PIN: "12345" }) === "bad" && (await pinRefusal({ X_PIN: "12345" }, "approve", "", T))[1] === 403 && !(await pinOpen({ X_PIN: "abcdef" }, "", T)), "an X_PIN that isn't six digits = nothing is posted");
for (const w of ["approve", "post", "connect", "backup"]) ok((await pinRefusal(env, w, undefined, T))?.[1] === 403, w + " needs the PIN");
for (const w of ["queue", "qpic", "qsuggest", "qedit", "qcount", "status", "disconnect"]) ok(await pinRefusal(env, w, undefined, T) === null, w + " doesn't");
let [o, s] = await pinUnlock(env, db, "482913", T);
ok(s === 200 && await pinRefusal(env, "approve", o.pass, T) === null, "right PIN = open");
ok(await pinOpen(env, o.pass, Date.parse("2026-12-26T18:29:00Z")) && !(await pinOpen(env, o.pass, Date.parse("2026-12-26T18:31:00Z"))), "until midnight IST, not a minute longer");
ok(!(await pinOpen({ ...env, X_PIN: "111111" }, o.pass, T)), "a changed PIN closes every device");
ok((await pinUnlock(env, db, "48291", T))[1] === 400 && !sq.prepare("SELECT 1 FROM meta").get(), "five digits = not counted as a try");
const says = []; for (let i = 0; i < 5; i++) says.push((await pinUnlock(env, db, "00000" + i, T))[0]);
ok(/4 tries left/.test(says[0].error) && /1 try left/.test(says[3].error) && says[4].why === "locked", "wrong PINs count down, the fifth locks");
ok((await pinUnlock(env, db, "482913", T))[1] === 403, "locked = the right PIN doesn't open it either");
ok((await pinUnlock({ ...env, X_PIN: "777777" }, db, "777777", T))[1] === 200, "a new X_PIN in Cloudflare opens it at once");
for (let i = 0; i < 5; i++) await pinUnlock(env, db, "000001", T);
ok((await pinUnlock(env, db, "482913", T + DAY))[1] === 200, "open again the next day");
const many = await Promise.all(Array.from({ length: 40 }, (_, i) => pinUnlock(env, db, String(100000 + i), T)));
ok(many.filter(x => /left today/.test(x[0].error)).length === 4, "40 guesses at once still get five tries");
ok(!JSON.stringify(sq.prepare("SELECT * FROM meta").all()).includes("482913"), "the PIN is never in the database");

if (process.argv[2] === "page") {
  const { createRequire } = await import("node:module"), http = (await import("node:http")).default, { readFile } = await import("node:fs/promises");
  const { chromium } = createRequire(import.meta.url)("playwright"), shots = process.argv[3];
  const srv = http.createServer(async (q, r) => { let p = new URL(q.url, "http://x").pathname.slice(1) || "index.html"; if (!/\.\w+$/.test(p)) p += ".html";
    try { const b = await readFile(new URL("../docs/" + p, import.meta.url)); r.writeHead(200, { "content-type": { html: "text/html", js: "text/javascript" }[p.split(".").pop()] || "application/octet-stream" }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(0);
  await new Promise(f => srv.on("listening", f));
  const br = await chromium.launch(), H = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*, Authorization" };
  for (const [w, dark] of [[320, 0], [360, 1], [412, 0], [1280, 0], [1280, 1]]) {
    const cx = await br.newContext({ viewport: { width: w, height: 800 }, colorScheme: dark ? "dark" : "light" }), posted = [], got = [];
    sq.exec("DELETE FROM meta"); let E = { ...env, X_PIN: "" };
    await cx.addInitScript(() => localStorage.setItem("adminKey", "k".repeat(24)));
    await cx.route("https://api.mktflash.in/**", async rt => {
      const u = new URL(rt.request().url()), b = JSON.parse(rt.request().postData() || "{}"), say = (j, status = 200) => rt.fulfill({ status, headers: H, json: j });
      if (rt.request().method() === "OPTIONS") return rt.fulfill({ status: 204, headers: H });
      if (u.pathname === "/ai/backup") {
        if (!b.do) return say({ copies: ["2026-12-26-2030", "2026-12-25-2030"].map(id => ({ id, at: T, bytes: 6.4e6, rows: { "main.items": 12000 } })), dl: null });
        const no = b.do === "link" ? await pinRefusal(E, "backup", b.pass) : null; got.push({ ...b, ok: !no }); if (no) return say(...no);
        return say(b.do === "now" ? { ok: true } : { url: "https://api.mktflash.in/backup/get?t=x" });
      }
      if (u.pathname === "/backup/get") return rt.fulfill({ status: 200, headers: { ...H, "Content-Disposition": "attachment; filename=b.gz" }, body: "x" });
      const what = u.pathname.replace("/ai/x/", ""), no = await pinRefusal(E, what, b.pass); if (no) return say(...no);
      const x = { setUp: true, connected: true, user: "mktFlashfeed", since: T, today: 0, month: 3, max: 50, usd: .015, recent: [] };
      if (what === "pin") return say({ pin: pinState(E), open: await pinOpen(E, b.pass) });
      if (what === "unlock") return say(...await pinUnlock(E, db, b.pin));
      if (what === "status") return say(x);
      if (what === "queue") return say({ open: posted.length ? [] : [{ id: 7, at: Date.now(), title: "RBI cuts the repo rate by 25 bps", text: "The rate cut is here.", versions: ["The rate cut is here."], state: "wait" }], done: [], x });
      if (what === "approve") { posted.push(b); return say({ ok: true, url: "https://x.com/i/status/1" }); }
      return say({}, u.pathname.startsWith("/ai/x/") ? 200 : 404);
    });
    const pg = await cx.newPage(), errs = []; pg.on("pageerror", e => errs.push(e.message));
    const at = `http://localhost:${srv.address().port}/console#xq`, n = `${w}${dark ? " dark" : ""}: `;
    await pg.goto(at); await pg.waitForSelector(".xq");
    ok(/No PIN set yet/.test(await pg.innerText("#app")), n + "no PIN yet = says how to set one");
    if (shots) await pg.screenshot({ path: `${shots}/xpin-none-${w}${dark ? "-dark" : ""}.png` });
    E = { ...env }; await pg.goto(at.replace("#xq", "?2#xq")); await pg.waitForSelector(".xq");
    await pg.click('[data-a="qpost"]');
    ok(await pg.locator(".xpin input").evaluate(e => e === document.activeElement), n + "Post now asks for the PIN, ready to type");
    await pg.keyboard.type("111111"); await pg.keyboard.press("Enter"); await pg.waitForFunction(() => /4 tries left/.test(document.querySelector(".xpin")?.innerText || ""));
    if (shots) await pg.screenshot({ path: `${shots}/xpin-ask-${w}${dark ? "-dark" : ""}.png` });
    ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), n + "no sideways scroll");
    await pg.keyboard.type("482913"); await pg.keyboard.press("Enter"); await pg.waitForFunction(() => /unlocked on this device until midnight/.test(document.querySelector("#app").innerText));
    ok(!posted.length, n + "the right PIN alone posts nothing");
    await pg.click('[data-a="qpost"]'); await pg.click('[data-a="qpost"]'); await pg.waitForFunction(() => /Posted/.test(document.querySelector("#app").innerText));
    ok(posted.length === 1 && posted[0].pass && !JSON.stringify(posted[0]).includes("482913"), n + "then Post now, twice, posts it");
    await pg.click('[data-a="pinlock"]'); ok(/Posting is locked/.test(await pg.innerText("#app")), n + "Lock now locks it");
    // Backups: Download asks for the PIN, the right one starts that very download; "Back up now" never asks.
    got.length = 0; await pg.goto(at.replace("#xq", "?3")); await pg.evaluate(() => document.querySelector('[data-view="backups"]').click()); await pg.waitForSelector('[data-a="bkGet"]');
    ok(/Downloads are locked/.test(await pg.innerText("#app")), n + "Backups says downloads are locked");
    await pg.click('.list [data-a="bkGet"] >> nth=1'); ok(await pg.locator(".list .it:nth-child(2) .xpin input").evaluate(e => e === document.activeElement), n + "Download asks for the PIN, at the copy that was tapped");
    await pg.keyboard.type("222222"); await pg.keyboard.press("Enter"); await pg.waitForFunction(() => /4 tries left/.test(document.querySelector(".xpin")?.innerText || ""));
    if (shots) await pg.screenshot({ path: `${shots}/xpin-backup-${w}${dark ? "-dark" : ""}.png`, fullPage: true });
    ok(!got.some(g => g.do === "link") && await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), n + "a wrong PIN downloads nothing, no sideways scroll");
    await pg.keyboard.type("482913"); await pg.keyboard.press("Enter"); await pg.waitForFunction(() => /Your download is starting/.test(document.querySelector("#app").innerText));
    ok(got.length === 1 && got[0].id === "2026-12-25-2030" && got[0].ok, n + "the right PIN starts that download, once");
    await pg.click('[data-a="bkGet"] >> nth=0'); await pg.waitForFunction(() => /starting/.test(document.querySelector("#app").innerText)); ok(got.length === 2, n + "the next one doesn't ask again");
    await pg.evaluate(() => localStorage.setItem("xPass", "old")); await pg.click('[data-a="bkGet"] >> nth=0'); await pg.waitForSelector(".xpin input"); ok(got.filter(g => g.ok).length === 2, n + "after midnight it asks again");
    await pg.click('[data-a="bkNow"]'); await pg.waitForFunction(() => /starts within a minute/.test(document.querySelector("#app").innerText)); ok(got.at(-1).do === "now", n + "Back up now needs no PIN");
    ok(!errs.length, n + "no errors " + errs.join());
    await cx.close();
  }
  await br.close(); srv.close();
}
console.log(bad ? `\n${bad} FAILED` : "\nAll X PIN checks passed"); process.exit(bad ? 1 : 0);
