// Real-browser instant-sync test on the LIVE site (run from GitHub: "Sync live check").
// Phone-sized browser A turns sync on in its Notebook; laptop browser B joins with the code and stays
// on the main page. A bookmarks a headline on its main page; we time how long until B's main page shows
// it as saved, and log every live-connection event on both. Repeats 3 times.
import { chromium } from "playwright";
const SITE = process.env.SITE || "https://mktflash.in/";
const log = (...a) => console.log(new Date().toISOString().slice(11, 23), ...a);
const spy = () => {
  window.__ev = [];
  const W = window.WebSocket;
  window.WebSocket = function (u, p) {
    const s = new W(u, p); const t = () => Math.round(performance.now());
    if (String(u).includes("/sync")) {
      window.__ev.push([t(), "ws new", String(u).replace(/k=\w+/, "k=…")]);
      s.addEventListener("open", () => window.__ev.push([t(), "ws open"]));
      s.addEventListener("message", e => window.__ev.push([t(), "ws msg", String(e.data).slice(0, 60)]));
      s.addEventListener("close", e => window.__ev.push([t(), "ws close", e.code, e.reason]));
      s.addEventListener("error", () => window.__ev.push([t(), "ws error"]));
    }
    return s;
  };
  window.WebSocket.prototype = W.prototype; Object.assign(window.WebSocket, { OPEN: 1, CLOSED: 3, CONNECTING: 0, CLOSING: 2 });
};
const b = await chromium.launch();
const A = await b.newContext({ viewport: { width: 412, height: 900 }, isMobile: true, hasTouch: true });
const B = await b.newContext({ viewport: { width: 1280, height: 900 } });
for (const c of [A, B]) await c.addInitScript(spy);
const pa = await A.newPage(), pb = await B.newPage();
for (const [n, p] of [["A", pa], ["B", pb]]) {
  p.on("console", m => m.type() === "error" && log(n, "console error:", m.text()));
  p.on("pageerror", e => log(n, "page error:", e.message));
  p.on("requestfailed", r => r.url().includes("api.") && log(n, "request failed:", r.url().slice(0, 80), r.failure()?.errorText));
}
await pa.goto(SITE + "notebook"); await pa.waitForFunction(() => window.MKTSync);
log("A turnOn:", await pa.evaluate(() => MKTSync.turnOn()));
const code = await pa.evaluate(() => MKTSync.code); log("code made");
await pb.goto(SITE + "notebook"); await pb.waitForFunction(() => window.MKTSync);
log("B join:", await pb.evaluate(c => MKTSync.join(c), code));
await pa.goto(SITE); await pb.goto(SITE);
for (const p of [pa, pb]) await p.waitForSelector('#feed [data-act="save"]', { timeout: 30000 });
await pa.waitForTimeout(6000); // sync starts ~2.5 s after the page opens
for (const [n, p] of [["A", pa], ["B", pb]]) log(n, "events so far:", JSON.stringify(await p.evaluate(() => window.__ev)));
const times = [];
for (let i = 0; i < 3; i++) {
  const before = await pb.evaluate(() => JSON.parse(localStorage.getItem("notebook") || "[]").length);
  const id = await pa.evaluate(() => { const btn = document.querySelector('#feed [data-act="save"]:not(.on)'); btn.click(); return btn.closest("article")?.dataset.id; });
  const t0 = Date.now();
  log(`A bookmarked #${i + 1}`, id);
  try {
    await pb.waitForFunction(n => JSON.parse(localStorage.getItem("notebook") || "[]").length > n, before, { timeout: 70000, polling: 50 });
    times.push(Date.now() - t0); log(`B has it after ${Date.now() - t0} ms`);
  } catch { times.push(null); log("B did NOT get it within 70 s"); }
  await pa.waitForTimeout(3000);
}
for (const [n, p] of [["A", pa], ["B", pb]]) log(n, "events:", JSON.stringify(await p.evaluate(() => window.__ev)));
await pa.evaluate(() => MKTSync.off()); await pb.evaluate(() => MKTSync.off());
await b.close();
console.log("RESULT", JSON.stringify(times));
if (times.some(t => t === null || t > 5000)) process.exit(1);
