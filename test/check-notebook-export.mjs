// Notebook export (26 Dec, owner): the spreadsheet and the text are right, and the menu works on phones and computers.
//   node test/check-notebook-export.mjs [folder for screenshots]     Playwright, local, not in CI
import { createRequire } from "node:module";
import http from "node:http";
import { readFile } from "node:fs/promises";
const { chromium } = createRequire(import.meta.url)("playwright");
const root = new URL("../docs/", import.meta.url), shots = process.argv[2];
const types = { html: "text/html", js: "text/javascript", json: "application/json", woff2: "font/woff2", png: "image/png" };
let bad = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };
// A CSV read back the way a spreadsheet does (quotes, commas and line breaks inside cells).
const parse = s => { const out = [[]]; let c = "", q = false; for (let i = 0; i < s.length; i++) { const x = s[i];
  if (q) { if (x === '"' && s[i + 1] === '"') { c += '"'; i++; } else if (x === '"') q = false; else c += x; }
  else if (x === '"') q = true; else if (x === ",") { out.at(-1).push(c); c = ""; } else if (x === "\r") continue; else if (x === "\n") { out.at(-1).push(c); c = ""; out.push([]); } else c += x; }
  out.pop(); return out; };
const at = "2026-12-26T10:34:00Z";
const seed = [
  { id: "h1", title: 'RBI says "no change", keeps ₹2,000 crore plan', summary: "Short, plain", link: "https://x.in/a", site: "Livemint", published: "2026-12-25T20:00:00Z", savedAt: at, tags: ["RBI", "BANKS"], labels: ["Watch"], note: "Check on Monday\nsecond line, with comma", noteAt: at, ai: { l: "major", s: "Three facts." } },
  { id: "h2", title: "=HYPERLINK(1)", link: "javascript:alert(1)", site: "Mint", published: "2026-12-24T18:30:00Z", dateOnly: true, savedAt: at },
  { id: "note:n1", kind: "note", text: "Older note\nbody", savedAt: at, noteAt: at },
  { id: "note:n2", kind: "note", text: "Pinned: निफ्टी\n- level 1\n- level 2", savedAt: at, noteAt: at, pinned: true, labels: ["Watch", "Levels"] },
  { id: "note:p1", kind: "note", text: "Scheme A\nOutlay: Rs 100 crore", src: "policy:Scheme A", savedAt: at, noteAt: at, labels: ["Policy"] },
  { id: "pib:9", title: "Cabinet approves", link: "https://pib.gov.in/9", site: "PIB", published: "2026-12-23T18:30:00Z", dateOnly: true, savedAt: at },
  { id: "read:7", title: "Long read", link: "https://y.com/7", site: "HBR", published: at, savedAt: at }];
const srv = http.createServer(async (q, r) => {
  let p = new URL(q.url, "http://x").pathname.slice(1) || "index.html"; if (!/\.\w+$/.test(p)) p += ".html";
  try { const b = await readFile(new URL(p, root)); r.writeHead(200, { "content-type": types[p.split(".").pop()] || "text/plain" }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(0);
await new Promise(go => srv.on("listening", go));
const base = `http://localhost:${srv.address().port}/`, br = await chromium.launch();
for (const [w, dark] of [[320, 0], [360, 0], [412, 1], [768, 0], [1280, 0], [1280, 1]]) {
  const cx = await br.newContext({ viewport: { width: w, height: 780 }, colorScheme: dark ? "dark" : "light", hasTouch: w < 600, deviceScaleFactor: 2, permissions: ["clipboard-read", "clipboard-write"], acceptDownloads: true });
  await cx.route(u => !u.href.startsWith(base) && !u.href.startsWith("blob:"), rt => rt.abort());
  const pg = await cx.newPage(), errs = []; pg.on("pageerror", e => errs.push(e.message));
  const clip = () => pg.evaluate(() => navigator.clipboard.readText()), what = () => pg.locator(".exwhat button").allInnerTexts();
  const sheet = async () => { const [d] = await Promise.all([pg.waitForEvent("download"), pg.click('[data-x="csv"]')]); return [d.suggestedFilename(), await readFile(await d.path(), "utf8")]; };
  await pg.goto(base + "notebook");
  ok(!await pg.locator("#exBtn").isVisible(), w + ": empty Notebook has no Export");
  await pg.evaluate(s => { localStorage.setItem("notebook", JSON.stringify(s)); localStorage.setItem("nbTab", "h"); }, seed); await pg.reload();
  await pg.click("#exBtn");
  ok((await what()).join("|") === "This tab · 2|Whole Notebook · 7", w + ": choices " + (await what()).join(" | "));
  const box = await pg.locator(".expop").boundingBox();
  ok(box.x >= 0 && box.x + box.width <= w && await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), w + ": menu inside the screen, no sideways scroll");
  ok(await pg.evaluate(() => [...document.querySelectorAll(".expop button")].every(b => { const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })), w + ": nothing lies over the menu");
  if (shots) await pg.screenshot({ path: `${shots}/export-${w}${dark ? "-dark" : ""}.png` });
  const [name, raw] = await sheet(), t = parse(raw.slice(1)), col = n => t[0].indexOf(n);
  ok(/^mktflash-notebook-\d{4}-\d\d-\d\d\.csv$/.test(name) && raw[0] === "\ufeff" && t.length === 3 && t.every(r => r.length === 12), w + ": spreadsheet file, 2 rows, 12 columns each");
  ok(t[1][col("Title")] === seed[0].title && t[1][col("My note")] === seed[0].note && t[1][col("Mark")] === "Important" && t[1][col("Highlights")] === "Three facts.", w + ": quotes, commas, ₹ and line breaks survive");
  ok(t[1][col("Published (IST)")] === "2026-12-26 01:30" && t[2][col("Published (IST)")] === "2026-12-25", w + ": times in IST, date-only stays a date");
  ok(t[2][col("Title")] === "'=HYPERLINK(1)" && t[2][col("Link")] === "", w + ": a formula can't run, no javascript link");
  ok(!await pg.locator(".expop").count() && /2 items/.test(await pg.locator("#toast").innerText()), w + ": menu closes, says what was made");
  await pg.click("#exBtn"); await pg.click(".exwhat button:nth-child(2)"); const all = parse((await sheet())[1].slice(1));
  ok(all.length === 8 && all.slice(1).map(r => r[0]).join() === "Note,Note,Headline,Headline,PIB release,Policy,Insight", w + ": whole Notebook, tab by tab");
  await pg.fill("#nbq", "rbi"); await pg.click("#exBtn");
  ok((await what())[0] === "Shown now · 1", w + ": a search gives 'Shown now'");
  await pg.click('[data-x="text"]'); await pg.waitForTimeout(100); const c = await clip();
  ok(/^MKT Flash Notebook · Shown now/.test(c) && c.includes("1. RBI says") && c.includes("My note: Check on Monday") && c.includes("https://x.in/a") && !c.includes("HYPERLINK"), w + ": text copied, only what is shown");
  await pg.click("#tabN"); await pg.click("#exBtn"); await pg.click('[data-x="text"]'); await pg.waitForTimeout(100);
  const n = await clip(); ok(n.indexOf("Pinned: निफ्टी") > 0 && n.indexOf("Pinned") < n.indexOf("Older note") && n.includes("Labels: Watch, Levels"), w + ": notes: pinned first");
  // half-written note is kept and exported
  await pg.locator("#list .txt").first().click(); await pg.locator(".ned textarea").fill("Pinned: changed"); await pg.click("#exBtn"); await pg.click('[data-x="text"]'); await pg.waitForTimeout(100);
  ok((await clip()).includes("Pinned: changed"), w + ": a note being written is saved first");
  await pg.click("#tabP"); ok(await pg.locator("#exBtn").isVisible() && !await pg.locator("#nbq").isVisible(), w + ": one item: Export without a search box");
  await pg.click("#exBtn"); await pg.keyboard.press("Escape"); ok(!await pg.locator(".expop").count(), w + ": Esc closes");
  await pg.click("#exBtn"); await pg.click("h1"); ok(!await pg.locator(".expop").count(), w + ": a tap outside closes");
  ok(!errs.length, w + ": no errors " + errs.join("; "));
  await cx.close();
}
await br.close(); srv.close();
console.log(bad ? bad + " FAILED" : "all good"); process.exit(bad ? 1 : 0);
