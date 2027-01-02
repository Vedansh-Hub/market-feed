// Real browser + the real Hub code (made-up headlines, no internet): 1 full day + 2 more days of Important and
// Notable, loaded in two steps and drawn as you scroll (owner, 24 Dec). Checks that nothing is lost and that every
// jump lands: "Where I left off", a tapped notification, the guide, coming back from another page.
//   node test/check-fullday.mjs [360] [slow]     (needs playwright + chromium; "slow" = 4x slower phone, prints times)
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import { readFile, mkdtemp, cp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, extname } from "node:path";
import { Hub } from "../worker/worker.js";
process.removeAllListeners("warning");
let bad = 0;
const check = (ok, what) => { if (!ok) bad++; console.log((ok ? "ok    | " : "WRONG | ") + what); };
const arg = process.argv.slice(2), slow = arg.includes("slow"), only = arg.map(Number).filter(Boolean);

// 3,000 headlines over almost 3 days, one every 80 s; every 20th Notable, every 100th Important.
const now = Date.now(), H = 3600e3, W = "Alpha Bravo Cobalt Delta Ember Falcon Garnet Harbor Indigo Jasper".split(" ");
const mk = (id, t, k, l) => ({ id, title: `Story ${id} ${W[k % 10]} ${W[(k * 7) % 10]} unique${k} widget${k * 3}`, link: "https://example.com/" + id, summary: k % 3 ? "A line about it, as the site wrote it." : "",
  published: new Date(t).toISOString(), seen: new Date(t + 5e3).toISOString(), site: ["Livemint", "CNBC-TV18", "FT"][k % 3], sources: ["Markets"], ai: { l, w: "", t: [] } });
const all = Array.from({ length: 3000 }, (_, k) => mk("t" + k, now - 60e3 - k * 80e3, k, k % 100 === 50 ? "major" : k % 20 === 10 ? "notable" : "normal"));
const doSql = db => ({ exec(sql, ...p) { const st = db.prepare(sql); const rows = st.columns().length ? st.all(...p) : (st.run(...p), []); return { toArray: () => rows, [Symbol.iterator]: () => rows[Symbol.iterator]() }; } });
const db = new DatabaseSync(":memory:");
db.exec("CREATE TABLE items (id TEXT PRIMARY KEY, published TEXT, json TEXT)");
for (const it of all) db.prepare("INSERT INTO items VALUES (?, ?, ?)").run(it.id, it.published, JSON.stringify(it));
const hub = new Hub({ storage: { sql: doSql(db), getAlarm: async () => null, setAlarm: async () => {} }, blockConcurrencyWhile: f => f(), getWebSockets: () => [] }, {});
const arrive = it => { hub.items.set(it.id, it); hub.bump(); };

const dir = await mkdtemp(join(tmpdir(), "fullday-"));
await cp("docs", dir, { recursive: true });
let restDelay = 300, restAsks = 0;
const types = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".woff2": "font/woff2", ".png": "image/png" };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://x"), path = decodeURIComponent(url.pathname);
  if (path === "/api/") {
    if (url.searchParams.has("rest")) { restAsks++; await new Promise(r => setTimeout(r, restDelay)); }
    res.writeHead(200, { "content-type": "application/json" }); return res.end(hub.answer(url));
  }
  if (path.startsWith("/api/")) { res.writeHead(404); return res.end(); }
  const f = path === "/" ? "index.html" : extname(path) ? path : path + ".html";
  try { const body = await readFile(join(dir, f)); res.writeHead(200, { "content-type": types[extname(f)] || "application/octet-stream" }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
}).listen(0);
const BASE = `http://127.0.0.1:${server.address().port}/`;
await writeFile(join(dir, "index.html"), (await readFile(join(dir, "index.html"), "utf8")).replace(/const LIVE_URL = "[^"]*"/, `const LIVE_URL = "${BASE}api/"`));
await writeFile(join(dir, "sw.js"), "");
await writeFile(join(dir, "fresh.js"), "");
await writeFile(join(dir, "other.html"), "<!doctype html><title>other</title><p>other page");

const browser = await chromium.launch(), errors = [];
async function open(width, storage, q = "") {
  const ctx = await browser.newContext({ viewport: { width, height: 800 } }), page = await ctx.newPage();
  page.on("pageerror", e => errors.push(e.message));
  if (slow) await (await ctx.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.addInitScript(s => { if (!sessionStorage.done) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); sessionStorage.done = 1; } }, { view: "compact", ...storage });
  await page.goto(BASE + q); await page.waitForSelector("#feed .item");
  return { ctx, page };
}
const ids = page => page.$$eval("#feed .item", els => els.map(e => e.dataset.id));
const settle = page => page.waitForTimeout(slow ? 3500 : 1500);
const topRow = page => page.evaluate(() => { const l = document.querySelector(".top").getBoundingClientRect().bottom; const e = [...document.querySelectorAll("#feed .item")].find(e => e.getBoundingClientRect().bottom > l); return [e.dataset.id, Math.round(e.getBoundingClientRect().top)]; });
const dayN = () => all.filter(it => Date.parse(it.published) >= Date.now() - 24 * H).length;
const HOT_FROM = (Math.floor((now + 5.5 * H) / (24 * H)) - 2) * 24 * H - 5.5 * H;
const hot = all.filter(it => it.ai.l !== "normal" && Date.parse(it.published) >= HOT_FROM);
const near = (a, b, d = 3) => Math.abs(a - b) <= d; // the day's edge moves while the test runs

for (const w of only.length ? only : [360, 412, 1280]) {
  console.log(`— ${w} px`);
  { // A. A fresh opening, then reading to the end
    const { ctx, page } = await open(w, {});
    const n0 = (await ids(page)).length;
    check(n0 >= 60 && n0 <= 180, `A: only the rows near the screen are drawn (${n0})`);
    await settle(page);
    const n1 = (await ids(page)).length;
    check(n1 <= 180, `A: …also after the rest of the day came in (${n1})`);
    await page.evaluate(() => { document.querySelector('#imp [data-lv="1"]').click(); dispatchEvent(new Event("beforeprint")); });
    check((await ids(page)).length === hot.length, `A: Notable shows all ${hot.length} of 3 days`);
    const nums = () => page.evaluate(() => { const s = document.querySelector("#feed .dlvl")?.offsetParent ? "#feed .dlvl [data-dlv" : "#imp [data-lv"; return [2, 1].map(l => +document.querySelector(`${s}="${l}"] .lvn`).textContent); });
    const red = hot.filter(it => it.ai.l === "major").length, wantN = [red, hot.length - red].join();
    check((await nums()).join() === wantN, `A: the switch counts all 3 days (Important, Notable = ${wantN})`);
    await page.evaluate(() => { document.querySelector('#imp [data-lv="2"]').click(); dispatchEvent(new Event("beforeprint")); });
    check((await ids(page)).length === red && (await nums()).join() === wantN, `A: Important shows exactly its ${red}; the counts stay the same`);
    await page.evaluate(() => { document.querySelector('#imp [data-lv="0"]').click(); });
    check((await nums()).join() === wantN, "A: same counts back on All");
    let last = 0, same = 0;
    for (let i = 0; i < 400 && same < 4; i++) { const n = await page.evaluate(() => { scrollTo(0, document.querySelector("#feed").getBoundingClientRect().bottom + scrollY - innerHeight); return document.querySelectorAll("#feed .item").length; }); same = n === last ? same + 1 : 0; last = n; await page.waitForTimeout(40); }
    const got = await ids(page), want = new Set([...all.slice(0, dayN()), ...hot].map(it => it.id));
    check(near(got.length, want.size) && new Set(got).size === got.length, `A: scrolling to the end shows everything once (${got.length} of ${want.size})`);
    check(got.every((id, i) => !i || +id.slice(1) > +got[i - 1].slice(1)), "A: in time order");
    const at = await page.evaluate(() => { let n = 0; for (const x of document.querySelector("#feed").children) { if (x.matches(".sparse")) return n; if (x.matches(".item")) n++; } return -1; });
    check(near(at, dayN()), `A: "Only Important and Notable below" sits after the full day (${at})`);
    check(await page.locator(".older:not(.sparse)").count() === 1 && !(await page.locator(".feedmore").count()), "A: the page ends with the Archive link");
    check(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), "A: no sideways overflow");
    await ctx.close();
  }
  { // B. Away for 9 hours → "Where I left off"
    const T = now - 9 * H, n = all.filter(it => Date.parse(it.published) > T).length;
    const { ctx, page } = await open(w, { lastSeen: String(T), seenIds: JSON.stringify(all.filter(it => Date.parse(it.published) <= T).slice(0, 1000).map(it => it.id)), seenFrom: String(T - 20 * H) });
    await page.waitForSelector("#away:not([hidden])");
    const card = await page.locator("#away .aw-sum").innerText();
    check(card.includes(`${n} new headlines`), `B: the away card counts all ${n} (${card.split("·")[0].trim()})`);
    check(!(await page.locator("#feed .late").count()), "B: nothing is called late");
    const ms = await page.evaluate(() => { const t = performance.now(); document.querySelector('#away [data-away="jump"]').click(); document.body.offsetHeight; return Math.round(performance.now() - t); });
    await page.waitForTimeout(600);
    const p = await page.evaluate(() => { const m = document.querySelector("#leftHere"); if (!m) return null; const r = m.getBoundingClientRect(); let a = m.previousElementSibling, b = m.nextElementSibling; while (a && !a.matches(".item")) a = a.previousElementSibling; while (b && !b.matches(".item")) b = b.nextElementSibling; return { y: r.top, h: innerHeight, above: a?.dataset.id, below: b?.dataset.id, text: m.textContent }; });
    check(p && p.y > 0 && p.y < p.h, `B: the jump lands on the line (${p && Math.round(p.y)} px from the top; took ${ms} ms)`);
    check(p && p.above === "t" + (n - 1) && p.below === "t" + n, `B: between the right two headlines (${p?.above} | ${p?.below}) "${p?.text}"`);
    // C. New headlines while reading there: the page must not move.
    const before = await topRow(page);
    arrive(mk("new" + w, Date.now() - 1000, 5, "normal"));
    await page.waitForSelector("#more:not([hidden])", { timeout: 15000 }).catch(() => {});
    const after = await topRow(page);
    check(before[0] === after[0] && near(before[1], after[1], 1), `C: a new headline comes in while reading there: nothing moves (${before} → ${after})`);
    // D. To another page and back: the same headline at the same height.
    await page.evaluate(() => { addEventListener("unload", () => {}); location.href = "other.html"; }); // unload = no page kept in memory: the reload way
    await page.waitForURL(/other/); await page.goBack(); await page.waitForSelector("#feed .item"); await settle(page);
    const back = await topRow(page);
    check(back[0] === before[0] && near(back[1], before[1], 3), `D: back from another page: same headline, same height (${before} → ${back})`);
    hub.items.delete("new" + w); hub.bump();
    await ctx.close();
  }
  { // E. Away for 30 hours: longer than the full day
    const { ctx, page } = await open(w, { lastSeen: String(now - 30 * H), seenIds: "[]" });
    await page.waitForSelector("#away:not([hidden])");
    const card = await page.locator("#away .aw-sum").innerText();
    check(/\d\+ new headlines/.test(card), `E: away 30 hours: the count has a "+" (${card.split("·")[0].trim()})`);
    await page.click('#away [data-away="jump"]'); await page.waitForTimeout(600);
    const y = await page.evaluate(() => document.querySelector("#leftHere")?.getBoundingClientRect().top);
    check(y > 0 && y < 800, "E: …and the jump still lands on the line");
    await page.evaluate(() => scrollTo(0, 0));
    // F. The guide, at the very end of the page
    await page.click("#guideBtn"); await page.waitForTimeout(1200);
    const g = await page.evaluate(() => document.querySelector("#guide").getBoundingClientRect().top);
    check(g >= -5 && g < 200, `F: the guide opens and stays put (${Math.round(g)} px)`);
    await page.evaluate(() => scrollBy(0, -innerHeight * 1.5)); await page.waitForTimeout(300);
    const f1 = (await ids(page)).length; await page.evaluate(() => scrollBy(0, 300)); await page.waitForTimeout(600);
    check((await ids(page)).length > f1 || !(await page.locator(".feedmore").count()), "F: back up into the headlines: more are drawn again");
    await ctx.close();
  }
  { // G. A tapped notification for a headline far down that only step 2 brings
    const { ctx, page } = await open(w, {}, "?h=t777"); await settle(page); await page.waitForTimeout(700);
    const y = await page.evaluate(() => document.querySelector('#feed .item[data-id="t777"]')?.getBoundingClientRect().top);
    check(y > 0 && y < 800, `G: a notification's headline far down is found and shown (${Math.round(y)} px)`);
    await ctx.close();
  }
  { // I. The date chip: a list of the days, each jumps to its first headline, "Older" = the Archive (owner, 2 Jan)
    const { ctx, page } = await open(w, {}); await settle(page);
    const key = t => new Date(t + 5.5 * H).toISOString().slice(0, 10), at = it => key(Date.parse(it.seen));
    const chip = async () => { // the date bar stuck to the top: its chip, tapped
      const [x, y] = await page.evaluate(() => { const l = document.querySelector(".top").getBoundingClientRect().bottom, b = [...document.querySelectorAll("#feed .day")].filter(b => b.getBoundingClientRect().top < l + 2).pop() || document.querySelector("#feed .day"), r = b.querySelector(".dchip").getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
      await page.mouse.click(x, y); await page.waitForSelector("#dayMenu:not([hidden])");
    };
    await chip();
    const rows = await page.$$eval("#dayMenu [data-goday]", els => els.map(e => [e.dataset.goday, e.innerText.replace(/\s+/g, " ")]));
    const days = [...new Set([...all.slice(0, dayN()), ...hot].map(at))];
    check(rows.length === days.length + 1 && days.every((d, i) => rows[i][0] === d) && /^Today/.test(rows[0][1]) && /^Yesterday/.test(rows[1][1]) && /^Older/.test(rows.at(-1)[1]), `I: the list: ${rows.map(r => r[1]).join(" | ")}`);
    const fits = await page.evaluate(() => { const r = document.querySelector("#dayMenu").getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth; });
    check(fits, "I: the list fits on the screen");
    await page.keyboard.press("Escape");
    check(await page.evaluate(() => document.querySelector("#dayMenu").hidden && !document.querySelector(".dchip[aria-expanded=true]")), "I: Esc closes it");
    for (const d of [...days.slice(1).reverse(), days[1]]) { // down to the oldest, back up, each lands on its first headline
      await chip(); await page.click(`#dayMenu [data-goday="${d}"]`); await page.waitForTimeout(250);
      const got = await page.evaluate(d => { const b = document.querySelector(`#feed .day[data-day="${d}"]`).getBoundingClientRect(), l = document.querySelector(".top").getBoundingClientRect().bottom, e = [...document.querySelectorAll("#feed .item")].find(e => e.getBoundingClientRect().bottom > b.bottom + 1); return [e.dataset.id, Math.round(b.top - l), Math.round(e.getBoundingClientRect().top - b.bottom)]; }, d);
      const want = [...all.slice(0, dayN()), ...hot].find(it => at(it) === d).id;
      check(got[0] === want && near(got[1], 0, 1) && near(got[2], 0, 1), `I: ${d} lands on its first headline (${got} / ${want})`);
    }
    await chip(); await page.click(`#dayMenu [data-goday="${days[0]}"]`); await page.waitForTimeout(250);
    check(await page.evaluate(() => scrollY) === 0, "I: Today = the top of the page");
    await chip(); const [ask] = await Promise.all([page.waitForRequest(/archive\?/), page.click('#dayMenu [data-goday=""]')]);
    const until = new URL(ask.url()).searchParams.get("until");
    check(until && key(Date.parse(until)) < days.at(-1), `I: Older opens the Archive before the oldest day (${until})`);
    await ctx.close();
  }
  if (w === 360 || only.length) { // H. Step 2 slow (5 s): the page is usable, the card's count is put right when it comes
    restDelay = 5000;
    const T = now - 12 * H, n = all.filter(it => Date.parse(it.published) > T).length;
    const { ctx, page } = await open(w, { lastSeen: String(T), seenIds: "[]" });
    await page.waitForSelector("#away:not([hidden])");
    const c1 = await page.locator("#away .aw-sum").innerText();
    await page.waitForTimeout(3000);
    const c2 = await page.locator("#away .aw-sum").innerText();
    check(/\d\+ new/.test(c1) && c2.includes(`${n} new headlines`), `H: slow second step: "${c1.split("·")[0].trim()}" then "${c2.split("·")[0].trim()}"`);
    restDelay = 300; await ctx.close();
  }
}
check(!errors.length, `no page errors ${errors.slice(0, 3).join(" | ")}`);
await browser.close(); server.close();
console.log(bad ? `${bad} full-day checks wrong` : "All full-day checks passed");
process.exit(bad ? 1 : 0);
