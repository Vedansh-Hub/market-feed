// Real browser + the real Hub code: a page that was asleep gets the new headlines FIRST, then the marks made meanwhile on
// older ones (owner, 24 Dec: Important on the PC, plain on the phone; "so that it doesn't slow our wake up").
//   node test/check-wake.mjs     (needs playwright + chromium)
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { Hub } from "../worker/worker.js";
process.removeAllListeners("warning");
let bad = 0;
const check = (ok, what) => { if (!ok) bad++; console.log((ok ? "ok    | " : "WRONG | ") + what); };
const now = Date.now(), at = min => new Date(now - min * 60e3).toISOString();
const mk = (id, min, l = "normal") => ({ id, title: `Story ${id} unique${id}`, link: "https://example.com/" + id, summary: "", published: at(min), seen: at(min), site: "Livemint", sources: ["Markets"], ai: { l, w: "", t: [] } });
const doSql = db => ({ exec(sql, ...p) { const st = db.prepare(sql); const rows = st.columns().length ? st.all(...p) : (st.run(...p), []); return { toArray: () => rows, [Symbol.iterator]: () => rows[Symbol.iterator]() }; } });
const db = new DatabaseSync(":memory:");
db.exec("CREATE TABLE items (id TEXT PRIMARY KEY, published TEXT, json TEXT)");
for (let k = 0; k < 200; k++) { const it = mk("a" + k, 1 + k * 4); db.prepare("INSERT INTO items VALUES (?, ?, ?)").run(it.id, it.published, JSON.stringify(it)); }
const hub = new Hub({ storage: { sql: doSql(db), getAlarm: async () => null, setAlarm: async () => {} }, blockConcurrencyWhile: f => f(), getWebSockets: () => [] }, {});

let asleep = false, failChanged = 0;
const asks = [], types = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".woff2": "font/woff2", ".png": "image/png" };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://x"), path = url.pathname;
  if (path === "/api/") {
    if (asleep) return res.destroy();
    const kind = ["changed", "rest", "since"].find(k => url.searchParams.has(k)) || "open";
    if (kind === "changed" && failChanged-- > 0) { res.writeHead(503); return res.end(); }
    const body = hub.answer(url);
    if (!body.startsWith('{"same"')) asks.push({ kind, ids: JSON.parse(body).items.map(x => x.id) });
    res.writeHead(200, { "content-type": "application/json" }); return res.end(body);
  }
  const f = path === "/" ? "index.html" : path.slice(1);
  try {
    let b = await readFile("docs/" + f);
    if (f === "index.html") b = String(b).replaceAll("https://api.mktflash.in/", `http://localhost:${server.address().port}/api/`).replace("connect-src ", `connect-src http://localhost:${server.address().port} `);
    res.writeHead(200, { "content-type": types[extname(f)] || "application/octet-stream" }); res.end(b);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(0, r));
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 360, height: 740 }, serviceWorkers: "block" })).newPage();
const errors = []; page.on("pageerror", e => errors.push(e.message));
await page.goto(`http://localhost:${server.address().port}/`);
await page.waitForSelector("#feed .item");
const nImp = () => page.locator("#nHot").first().innerText();
const wait = async (f, ms = 20e3) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f()) return true; await page.waitForTimeout(100); } return false; };
await page.waitForTimeout(2500);
const before = await nImp();

// Asleep: a 9-hour-old headline is marked Important on the PC, and a new one arrives. The first ask for changes fails.
asleep = true; asks.length = 0; failChanged = 1;
await page.waitForTimeout(1500);
hub.applyAi([{ id: "a135", ai: { l: "major" } }], true);
const fresh = { ...mk("new1", 0), seen: new Date().toISOString(), published: new Date().toISOString() };
hub.items.set(fresh.id, fresh); hub.bump();
asleep = false;
check(await wait(() => page.locator('#feed .item[data-id="new1"]').count()), "awake again: the new headline shows");
check(asks[0]?.kind === "since" && asks[0].ids.includes("new1") && !asks[0].ids.includes("a135"), "the first answer holds only the recent headlines");
check(await wait(async () => (await nImp()) !== before), `then the older one turns Important, though the first try failed (${before || 0} → ${await nImp()})`);
const c = asks.find(a => a.kind === "changed");
check(c?.ids.length === 1 && c.ids[0] === "a135", "the second answer holds only what changed");
hub.applyAi([{ id: "a135", ai: { l: "normal" } }], true);
check(await wait(async () => (await nImp()) === before), "taking the mark off arrives too");
await page.waitForTimeout(2500); const n = asks.length; await page.waitForTimeout(4000);
check(asks.length === n, "nothing new: no more questions about changes");
check(!errors.length, "no page errors " + errors.join(" | "));
await browser.close(); server.close();
console.log(bad ? `${bad} wake-up checks wrong` : "All wake-up checks passed");
process.exit(bad ? 1 : 0);
