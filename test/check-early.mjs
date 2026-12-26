// New pages in steps (worker/early.js, docs/devgate.js, Console → New pages): only the owner → picked readers → everyone.
//   node --no-warnings test/check-early.mjs         rules (node:sqlite)
//   node --no-warnings test/check-early.mjs page    also in a browser (Playwright, local): a stand-in page "ideas" + the Console
import { DatabaseSync } from "node:sqlite";
import { earlyOpen, earlyAdmin } from "../worker/early.js";
import { memberHeaders } from "../worker/chat.js";
let bad = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };
const make = () => { const sq = new DatabaseSync(":memory:");
  return { sq, all: async (q, ...p) => sq.prepare(q).all(...p), batch: async l => l.map(([q, p]) => ({ meta: { changes: sq.prepare(q).run(...p).changes } })) }; };
const G = [["ideas", "Ideas"], ["other", "Other"]], K = c => c.repeat(64);
async function seed(db) {
  await memberHeaders(db, K("0")); // makes the chat's tables
  for (const [k, h, st] of [["a", "Asha_1", "approved"], ["b", "Bala", "approved"], ["c", "Chand", "pending"]]) db.sq.prepare("INSERT INTO chat_codes (k, rid, handle, hlc, name, status, created, decided) VALUES (?, ?, ?, ?, ?, ?, 1, 1)").run(K(k), "R" + k, h, h.toLowerCase(), h + " name", st);
}
const db = make(); await seed(db);
const open = (k, p = "ideas") => earlyOpen(db, p, k ? K(k) : "", G);
ok(!(await open("a")) && !(await open("")) && await open("", "signals"), "a new page starts with only the owner; ordinary pages are never asked about");
await earlyAdmin(db, { handle: "Asha_1", on: true }, G);
ok(!(await open("a")), "picked, but the page is still at 'only you'");
let [o, s] = await earlyAdmin(db, { page: "ideas", step: "picked" }, G);
ok(s === 200 && o.pages[0].step === "picked" && o.who.join() === "asha_1", "step and reader saved");
ok(await open("a") && !(await open("b")) && !(await open("")) && !(await open("a", "other")), "picked reader in; other members, visitors and the other page stay out");
ok(!(await earlyOpen(db, "ideas", "x' OR 1=1", G)), "a made-up code is out");
db.sq.exec("UPDATE chat_codes SET status = 'revoked' WHERE hlc = 'asha_1'"); ok(!(await open("a")), "removed from the chat = out");
db.sq.prepare("INSERT INTO chat_codes (k, rid, handle, hlc, name, status, created) VALUES (?, 'Rd', 'Asha_1', 'asha_1', 'n', 'approved', 1)").run(K("d")); ok(await open("d"), "back with a new code = in again");
ok((await earlyAdmin(db, { handle: "chand", on: true }, G))[1] === 400 && (await earlyAdmin(db, { page: "signals", step: "all" }, G))[1] === 400 && (await earlyAdmin(db, { page: "ideas", step: "x" }, G))[1] === 400, "no unapproved readers, unknown pages or steps");
await earlyAdmin(db, { page: "ideas", step: "all" }, G); ok(await open("") && !(await open("", "other")), "everyone = everyone, that page only");
await earlyAdmin(db, { page: "ideas", step: "picked" }, G); await earlyAdmin(db, { handle: "asha_1", on: false }, G); ok(!(await open("d")) && !(await open("")), "and back; an unpicked reader is out");

if (process.argv[2] === "page") {
  const { createRequire } = await import("node:module"), http = (await import("node:http")).default, { readFile } = await import("node:fs/promises"), { createHash } = await import("node:crypto");
  const { chromium } = createRequire(import.meta.url)("playwright"), shots = process.argv[3];
  const srv = http.createServer(async (q, r) => { let p = new URL(q.url, "http://x").pathname.slice(1) || "index.html"; if (!/\.\w+$/.test(p)) p += ".html";
    try { let b = await readFile(new URL("../docs/" + (p === "ideas.html" ? "signals.html" : p), import.meta.url));
      if (p === "ideas.html") b = String(b).replace("</head>", '<script src="devgate.js" data-page="ideas" data-name="Ideas"></script></head>');
      r.writeHead(200, { "content-type": { html: "text/html", js: "text/javascript" }[p.split(".").pop()] || "application/octet-stream" }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(0);
  await new Promise(f => srv.on("listening", f)); const base = `http://localhost:${srv.address().port}/`;
  const br = await chromium.launch(), H = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*, Authorization" };
  const CODE = "AAAABBBBCCCCDDDD", k = createHash("sha256").update("mktflash-chat:" + CODE).digest("hex");
  for (const [w, dark] of [[320, 0], [360, 1], [412, 0], [1280, 0], [1280, 1]]) {
    const D = db; D.sq.exec("DELETE FROM chat_codes; DELETE FROM meta"); await seed(D); D.sq.prepare("UPDATE chat_codes SET k = ? WHERE hlc = 'asha_1'").run(k);
    for (let i = 0; i < 9; i++) D.sq.prepare("INSERT INTO chat_codes (k, rid, handle, hlc, name, status, created, decided) VALUES (?, ?, ?, ?, ?, 'approved', 1, 1)").run("m" + i, "M" + i, "member" + i, "member" + i, "A Longer Member Name " + i);
    let dataAsked = 0; const n = `${w}${dark ? " dark" : ""}: `, errs = [];
    const person = async set => { const cx = await br.newContext({ viewport: { width: w, height: 800 }, colorScheme: dark ? "dark" : "light" });
      await cx.addInitScript(s => { for (const [a, b] of Object.entries(s)) localStorage.setItem(a, b); }, set);
      await cx.route("https://api.mktflash.in/**", async rt => { const u = new URL(rt.request().url()), body = rt.request().postData(), say = (j, status = 200) => rt.fulfill({ status, headers: H, json: j });
        if (rt.request().method() === "OPTIONS") return rt.fulfill({ status: 204, headers: H });
        if (u.pathname === "/early") return say({ open: await earlyOpen(D, u.searchParams.get("p"), u.searchParams.get("k"), G) });
        if (u.pathname === "/ai/early") return say(...await earlyAdmin(D, body ? JSON.parse(body) : null, G.slice(0, 1)));
        if (u.pathname === "/chat/admin/list") return say({ counts: {}, rows: D.sq.prepare("SELECT rid, handle, name, created, decided FROM chat_codes WHERE status = 'approved'").all() });
        if (u.pathname === "/alt" && !u.search) dataAsked++;
        return say({}, 404); });
      const pg = await cx.newPage(); pg.on("pageerror", e => errs.push(e.message)); return pg; };
    const reader = await person({}), asha = await person({ chatOk: "1", chatCode: CODE }), me = await person({ adminKey: "k".repeat(24) });
    const sees = async pg => { dataAsked = 0; await pg.goto(base + "ideas"); await pg.waitForTimeout(700); return await pg.locator(".devcard").count() ? "card" : dataAsked ? "page" : "nothing"; };
    ok(await sees(reader) === "card" && await sees(asha) === "card" && await sees(me) === "page", n + "only you: readers get the card and no data is asked for");
    ok(/only you see this/.test(await me.innerText(".devpill")), n + "your own note says so");
    await me.goto(base + "console"); await me.waitForSelector("#side [data-view]", { state: "attached" }); await me.evaluate(() => document.querySelector('[data-view="early"]').click());
    await me.waitForSelector(".est"); await me.click('[data-step="picked"]'); await me.waitForSelector('[data-step="picked"][aria-pressed="true"]:not([disabled])');
    await me.fill("#earlyQ", "asha"); await me.click('.esw'); await me.waitForSelector('.esw[aria-checked="true"]:not([disabled])'); await me.fill("#earlyQ", "");
    ok(await me.evaluate(() => document.documentElement.scrollWidth <= innerWidth), n + "Console: no sideways scroll");
    if (shots) await me.screenshot({ path: `${shots}/early-${w}${dark ? "-dark" : ""}.png` });
    ok(await sees(asha) === "page" && await sees(reader) === "card", n + "the picked reader is let in, others not");
    ok(/readers you picked/.test((await sees(me), await me.innerText(".devpill"))), n + "your note names the picked readers too");
    await earlyAdmin(D, { page: "ideas", step: "owner" }, G); await sees(asha); ok(await sees(asha) === "card", n + "taken back = the card again");
    await earlyAdmin(D, { page: "ideas", step: "all" }, G); const r1 = await sees(reader), m1 = await sees(me); ok(r1 === "page" && m1 === "page" && !(await me.locator(".devpill").count()), n + "everyone = everyone, no note " + r1 + m1);
    ok(!errs.length, n + "no errors " + errs.join(" | "));
    if (shots) { await earlyAdmin(D, { page: "ideas", step: "owner" }, G); await sees(reader); await sees(reader); await reader.screenshot({ path: `${shots}/card-${w}.png` }); }
    for (const p of [reader, asha, me]) await p.context().close();
  }
  await br.close(); srv.close();
}
console.log(bad ? `\n${bad} FAILED` : "\nAll new-page step checks passed"); process.exit(bad ? 1 : 0);
