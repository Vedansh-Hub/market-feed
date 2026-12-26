// Ask the Archive (worker/ask.js): searches, picking, sources, daily limit (node:sqlite, a stand-in for the AI).
//   node --no-warnings test/check-ask.mjs            → the server part (before every deploy)
//   node --no-warnings test/check-ask.mjs page [dir] → the box on the Archive page (Playwright, 6 sizes; dir = screenshots)
import { DatabaseSync } from "node:sqlite";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { ensureSchema, searchText } from "../worker/archive.js";
import { askAnswer, readPlan, readReply, gather, lineOf } from "../worker/ask.js";
let bad = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };

if (process.argv[2] !== "page") {
  const raw = new DatabaseSync(":memory:"), stmt = (q, p = []) => ({ bind: (...a) => stmt(q, a), all: async () => ({ results: raw.prepare(q).all(...p) }), run: async () => raw.prepare(q).run(...p) });
  const D1 = { prepare: q => stmt(q), batch: async l => { for (const s of l) await s.run(); } }, h = { all: async (q, ...p) => raw.prepare(q).all(...p) };
  await ensureSchema({ run: q => raw.exec(q) });
  const add = (id, day, title, x = {}) => { const it = { id, title, link: "https://e.com/" + id, site: "Mint", published: day + "T06:00:00.000Z", ...x }; raw.prepare("INSERT INTO items VALUES (?,?,?,?)").run(id, it.published, JSON.stringify(it), searchText(it)); };
  add("a", "2026-12-20", "Coal India output rises 6% in November", { ai: { l: "notable", sv: 3, s: "Output reached 72 million tonnes." } });
  add("b", "2026-12-24", "Coal India cuts its output target");
  add("c", "2026-12-24", "Coal India trims production goal, says report", { g: "b", site: "ET", summary: "output" });
  add("d", "2026-12-25", "Every retailer reports strong sales");
  add("e", "2026-12-25", "New EV policy cleared by cabinet");
  add("f", "2026-12-10", "Coal India output flat");
  const ids = async p => (await gather(h, { from: null, to: null, ...p })).items.map(i => i.id).join("");
  ok(await ids({ searches: [["coal india", "output"]] }) === "fab", "every term must be there; in order of time; another site's copy left out");
  ok(await ids({ searches: [["ev"]] }) === "e", "a two-letter word is only found as a word of its own");
  ok(await ids({ searches: [["coal india"]], from: "2026-12-20", to: "2026-12-20" }) === "a", "a period: both days counted in");
  ok(await ids({ searches: [["zinc"], ["ev", "policy"]] }) === "e", "a search without a find does no harm");
  ok(await ids({ searches: [["100%_x"]] }) === "", "odd characters break nothing");
  for (let i = 0; i < 300; i++) add("n" + i, "2026-12-22", `Steel story ${i}`); add("s", "2026-12-01", "Steel duty raised", { ai: { l: "major" } });
  const g = await gather(h, { searches: [["steel", "duty"], ["steel"]], from: null, to: null }); ok(g.items.length === 100 && g.items[0].id === "s", "at most 100 headlines, the best match among them though it is the oldest");
  ok(readPlan("no") === null && readPlan('x {"searches":[["A \\"B\\"","a b"],"gold",[""],["x"]],"from":"2026-12-30","to":"2026-12-01"}').searches.join("|") === "a b|gold", "the first answer is cleaned");
  ok(readPlan('{"searches":[["a1"]],"from":"2026-12-30","to":"2026-12-01"}').from === "2026-12-01" && readPlan('{"searches":[["a1"]],"from":"soon"}').from === null, "a period the wrong way round is turned, nonsense dropped");
  const L = [{ title: "A" }, { title: "B" }, { title: "C" }], r = readReply("**X** rose [3][1]. Y fell [3, 9].", L);
  ok(r.text === "X rose [1][2]. Y fell [1]." && r.sources.map(s => s.title).join("") === "CA", "numbers follow the text; made-up ones vanish"); ok(readReply("NOTHING", L) === null && readReply("Gold rose.", L) === null, "no source = no answer");
  ok(/72 million/.test(lineOf({ ...JSON.parse(raw.prepare("SELECT json FROM items WHERE id='a'").get().json) }, 1)), "Highlights are read too");

  const asks = []; let say = ['{"searches":[["coal india","output"]]}', "It cut its target [3]."];
  const client = { messages: { create: async (b, o) => { asks.push([b, o]); return { content: [{ type: "text", text: say[(asks.length - 1) % 2] }] }; } } }, now = Date.parse("2026-12-26T20:00:00Z"), env = { ARCHIVE: D1, ASK_MAX: "3" };
  let [o, st] = await askAnswer({ q: "  What about  Coal India? " }, env, client, now);
  ok(st === 200 && o.text === "It cut its target [1]." && o.sources[0].link === "https://e.com/b" && o.read === 3, "a question → an answer with its source");
  ok(asks.every(([b]) => b.model === "claude-haiku-5-5" && /Sunday, 2026-12-27/.test(b.messages[0].content)) && asks.map(a => a[1].job).join() === "askplan,ask", "Haiku both times, told today's date in India, costs noted per job");
  say = ['{"searches":[]}']; const n = asks.length; [o, st] = await askAnswer({ q: "a biryani recipe" }, env, { messages: { create: async (...a) => { asks.push(a); return { content: [{ type: "text", text: say[0] }] }; } } }, now); ok(o.none && asks.length === n + 1, "not about news: no second call");
  [o, st] = await askAnswer({ q: "x" }, env, client, now); ok(st === 400, "too short");
  await askAnswer({ q: "third" }, env, { messages: { create: async () => { throw new Error("down"); } } }, now).catch(() => {}); [o, st] = await askAnswer({ q: "fourth" }, env, client, now); ok(st === 429 && /3 questions/.test(o.error), "the day's limit");
  [o, st] = await askAnswer({ q: "next day" }, env, { messages: { create: async () => ({ content: [], stop_reason: "refusal" }) } }, now + 864e5); ok(st === 502, "a new day counts anew; an empty answer is said");
} else {
  const { chromium } = createRequire(import.meta.url)("playwright"), root = new URL("../docs/", import.meta.url), shots = process.argv[3], types = { html: "text/html", js: "text/javascript", json: "application/json", woff2: "font/woff2" };
  const srv = http.createServer(async (q, r) => { let p = new URL(q.url, "http://x").pathname.slice(1) || "index.html"; if (!/\.\w+$/.test(p)) p += ".html"; try { const b = await readFile(new URL(p, root)); r.writeHead(200, { "content-type": types[p.split(".").pop()] || "text/plain" }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(0);
  await new Promise(k => srv.on("listening", k)); const base = `http://localhost:${srv.address().port}/`, headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
  const src = (i, x = {}) => ({ title: `Government raises the import duty on flat steel products to 12% for three years, part ${i}`, link: "https://example.com/" + i, site: "Economic Times", published: "2026-12-24T06:12:00.000Z", ...x });
  const A = { text: "The government raised the duty on flat steel to 12% on 24 December [1][2].\n- Tata Steel and JSW Steel said prices will rise [3].\n- <img src=x onerror=window.HACK=1> small makers asked for relief [2].", read: 84, found: 190, from: "2026-12-16T04:00:00Z", to: "2026-12-26T04:00:00Z", sources: [src(1), src(2, { title: "<script>window.HACK=1</script> relief", link: "javascript:window.HACK=1" }), src(3)] };
  const br = await chromium.launch();
  await Promise.all([[320, 0], [360, 1], [412, 0], [768, 0], [1280, 0], [1440, 1]].map(async ([w, dark]) => {
    const cx = await br.newContext({ viewport: { width: w, height: 800 }, colorScheme: dark ? "dark" : "light", hasTouch: w < 600, deviceScaleFactor: shots ? 2 : 1 }); let reply = { json: A }, sent = [], arch = [];
    await cx.route(u => !u.href.startsWith(base), async rt => { const q = rt.request(), u = new URL(q.url()); if (q.method() === "OPTIONS") return rt.fulfill({ status: 204, headers });
      if (u.pathname === "/ai/ask") { sent.push([q.postDataJSON().q, q.headers().authorization]); await new Promise(k => setTimeout(k, 150)); return rt.fulfill({ headers, ...reply }); }
      if (u.pathname === "/archive") arch.push(u.searchParams);
      if (u.pathname === "/archive") return rt.fulfill({ headers, json: { from: "d1", oldest: "2026-11-17T01:00:00Z", total: 9 + 40, days: [["2026-12-26", 9], ["2026-12-25", 30], ["2026-11-20", 10]], after: null, items: Array.from({ length: 9 }, (_, i) => ({ id: "i" + i, title: "Headline " + i, link: "https://example.com", site: "Mint", published: "2026-12-26T06:00:00Z" })) } });
      return rt.abort(); });
    const pg = await cx.newPage(); pg.on("pageerror", e => ok(false, w + ": " + e.message)); await pg.clock.setFixedTime(new Date("2026-12-26T12:00:00Z")); await pg.goto(base + "archive"); await pg.waitForSelector("#list .item"); const wide = () => pg.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    ok(!await pg.isVisible("#ask") && await pg.isVisible("#q"), w + ": readers see the box without the switch"); await pg.evaluate(() => localStorage.setItem("adminKey", "K")); await pg.reload(); await pg.waitForSelector("#ask"); await pg.waitForSelector("#list .item");
    // The "All dates" menu
    ok(/^49 headlines$/.test(await pg.textContent("#sum")) && await pg.textContent("#perName") === "All dates" && !await pg.isVisible("#perMenu"), w + ": one quiet line under the box");
    await pg.click("#perBtn"); await pg.click('#perList [data-m="2026-12"]'); await pg.waitForSelector(".cal"); await pg.waitForSelector("#list .item"); const last = () => arch[arch.length - 1];
    const m = await pg.evaluate(() => { const r = document.querySelector("#perMenu").getBoundingClientRect(); return { in: r.left >= 0 && r.right <= innerWidth, days: document.querySelectorAll(".cal button").length, live: document.querySelectorAll(".cal button:not(:disabled)").length, name: document.querySelector("#perName").textContent, sum: document.querySelector("#sum").textContent, col: [...document.querySelector(".cal").children].indexOf(document.querySelector('.cal [data-d="2026-12-26"]')) % 7 }; });
    ok(m.in && m.days === 31 && m.live === 2 && m.name === "Dec 2026" && m.sum === "39 headlines" && m.col === 5 && last().get("from") === "2026-11-30T18:30:00.000Z", `${w}: a month: shown, its days open in the menu, 26 Dec under Saturday ${JSON.stringify(m)}`);
    if (shots) await pg.screenshot({ path: `${shots}/dates-${w}.png` });
    await pg.click('.cal [data-d="2026-12-25"]'); ok(!await pg.isVisible("#perMenu") && await pg.textContent("#perName") === "Yesterday" && await pg.textContent("#sum") === "30 headlines", w + ": a day: menu closes, the button says which");
    await pg.click("#perBtn"); await pg.click("#rngBtn"); await pg.fill("#dFrom", "2026-11-18"); await pg.fill("#dTo", "2026-12-25"); if (shots) await pg.screenshot({ path: `${shots}/pick-${w}.png` }); await pg.click("#rngGo"); ok(/^18 Nov – 25 Dec$/.test(await pg.textContent("#perName")) && await pg.textContent("#sum") === "40 headlines" && !await wide(), w + ": own dates");
    await pg.click("#perBtn"); await pg.keyboard.press("Escape"); ok(!await pg.isVisible("#perMenu"), w + ": Esc closes the menu"); await pg.click("#perBtn"); await pg.click("#perList [data-all]"); ok(await pg.textContent("#perName") === "All dates", w + ": back to all dates");
    await pg.fill("#q", "steel"); await pg.waitForFunction(() => /match/.test(document.querySelector("#sum").textContent)); ok(last().get("q") === "steel" && await pg.textContent("#sum") === "49 headlines match “steel”", w + ": search counts its matches");
    if (shots) await pg.screenshot({ path: `${shots}/search-${w}.png` });
    await pg.click("#askGo"); ok(await pg.isVisible("#askQ") && !await pg.isVisible("#q") && await pg.inputValue("#askQ") === "steel" && !sent.length, w + ": Ask turns the box into a question, nothing sent yet"); await pg.click("#askOff"); ok(await pg.isVisible("#q") && await pg.inputValue("#q") === "steel", w + ": Search brings the search back"); await pg.fill("#q", ""); await pg.waitForFunction(() => !/match/.test(document.querySelector("#sum").textContent)); await pg.click("#askGo");
    await pg.fill("#askQ", "What did the government decide on the import duty for flat steel products, and who asked for relief from it?"); const box = await pg.locator("#askQ").evaluate(e => [e.scrollHeight - e.clientHeight, e.clientHeight]); ok(box[0] <= 0 && box[1] <= 140, `${w}: a long question is seen whole ${box}`);
    await pg.press("#askQ", "Enter"); await pg.waitForSelector("#ans p:text('Reading the headlines')"); await pg.waitForSelector("#ans ol"); await pg.waitForTimeout(150);
    const s = await pg.evaluate(() => ({ hack: window.HACK, cites: [...document.querySelectorAll("#ans sup")].map(x => x.textContent).join(""), li: document.querySelectorAll("#ans p.li").length, src: document.querySelectorAll("#ans li").length, js: [...document.querySelectorAll("#ans a")].some(a => a.protocol === "javascript:"), blank: [...document.querySelectorAll("#ans a")].every(a => a.target === "_blank"), list: document.querySelectorAll("#list .item").length }));
    ok(!s.hack && !s.js && s.cites === "1232" && s.li === 2 && s.src === 3 && s.blank && s.list === 9 && !await wide() && sent[0][1] === "Bearer K", `${w}: answer, numbers and sources; nothing in it runs; the list stays ${JSON.stringify(s)}`);
    if (shots) await pg.screenshot({ path: `${shots}/ask-${w}.png` });
    await pg.click(".ansx"); ok(!await pg.isVisible("#ans") && await pg.isVisible("#askQ"), w + ": ✕ closes it");
    reply = { json: { none: true, read: 12 } }; await pg.click("#askGo"); await pg.waitForSelector("#ans p:text('Nothing in the Archive')"); reply = { status: 429, json: { error: "Today's 200 questions are used up." } }; await pg.click("#askGo"); await pg.waitForSelector("#ans p:text('used up')"); ok(!await wide() && await pg.isEnabled("#askGo"), w + ": nothing found, and the limit, are said"); await cx.close();
  }));
  await br.close(); srv.close();
}
console.log(bad ? `\n${bad} FAILED` : "\nAll good."); process.exit(bad ? 1 : 0);
