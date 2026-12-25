// Playwright, local (not in CI): the film on top of the Radar preview page (docs/radar-video.js) as a reader sees it. Right file per
// screen and colour, sound from the beginning, light / dark flipped midway carries on at the same second, nothing sideways, the page
// never moves by itself while the film runs, animation and texts below it.
// The test browser can't play MP4 (no H.264), so small WebM stand-ins are made with ffmpeg (same length).
// Run: node test/check-radar-film.mjs [folder for screenshots]
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
const { chromium } = createRequire(import.meta.url)("playwright");
const docs = new URL("../docs/", import.meta.url).pathname, shots = process.argv[2], tmp = os.tmpdir() + "/radar-film/";
fs.mkdirSync(tmp, { recursive: true });
for (const f of ["computer-dark", "computer-light", "phone-dark", "phone-light"]) if (!fs.existsSync(`${tmp}${f}.webm`))
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", `${docs}video/radar-${f}.mp4`, "-vf", `fps=20,scale=${f.startsWith("phone") ? 360 : 640}:-2`, "-c:v", "libvpx", "-deadline", "realtime", "-cpu-used", "8", "-b:v", "500k", "-g", "40", "-c:a", "libopus", "-b:a", "48k", `${tmp}${f}.webm`]);
const asked = [];
const server = http.createServer(async (q, r) => {
  const path = q.url.split(/[?#]/)[0].slice(1); let f = docs + (path || "index.html"), type;
  const film = path.match(/^video\/radar-(.+)\.mp4$/);
  if (film) { asked.push(film[1]); f = `${tmp}${film[1]}.webm`; type = "video/webm"; const ms = +(/slow=(\d+)/.exec(q.headers.cookie) || [])[1]; if (ms) await new Promise(ok => setTimeout(ok, ms)); }
  if (path === "versions.json") { r.writeHead(200, { "content-type": "application/json" }); return r.end('{"radar":"newer"}'); }
  if (!fs.existsSync(f)) f += ".html";
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  type ||= { html: "text/html", js: "text/javascript", jpg: "image/jpeg", png: "image/png", woff2: "font/woff2", svg: "image/svg+xml" }[f.split(".").pop()] || "text/plain";
  let all = fs.readFileSync(f); if (path === "radar") all = Buffer.from(all.toString().replace(/(name="mkt-ver"[^>]*content=")dev"/, '$1live"')); // as published: with the refresh button
  const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || "");
  if (!m) { r.writeHead(200, { "content-type": type, "accept-ranges": "bytes" }); return r.end(all); }
  const a = +m[1], b = m[2] ? +m[2] : all.length - 1;
  r.writeHead(206, { "content-type": type, "accept-ranges": "bytes", "content-range": `bytes ${a}-${b}/${all.length}` }); r.end(all.subarray(a, b + 1));
}).listen(0);
await new Promise(ok => server.on("listening", ok));
const url = `http://localhost:${server.address().port}/radar`;
const browser = await chromium.launch({ args: ["--autoplay-policy=document-user-activation-required"] });
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log("BAD", m); } };
const state = p => p.evaluate(() => { const v = document.querySelector(".rv video.top"), b = document.querySelector(".rv-big"); return { f: (v.currentSrc.match(/radar-(\w+-\w+)\./) || [])[1], t: v.currentTime, on: !v.paused, m: v.muted, big: b.hidden ? "" : b.innerText.trim(), still: document.querySelector(".rv").classList.contains("still"), y: scrollY, side: document.documentElement.scrollWidth - innerWidth, n: [...document.querySelectorAll(".rv video")].filter(x => !x.paused).length }; });
const open = async (w, h, o = {}) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: "block", hasTouch: w < 821, ...o }), p = await ctx.newPage();
  p.on("pageerror", e => ok(false, `${w}: ${e.message}`)); p.on("console", m => /Content Security/.test(m.text()) && !/api\.mktflash/.test(m.text()) && ok(false, `${w}: ${m.text()}`));
  await p.route(/api\.mktflash/, r => r.abort());
  await p.goto(url); return p;
};
const jobs = [[320, 568], [360, 740], [390, 664], [412, 850], [740, 360], [768, 1024], [1100, 700], [1280, 800], [1920, 1080]].flatMap(([w, h]) => ["light", "dark"].map(c => [w, h, c]));
if (process.env.ONLY) jobs.splice(0, jobs.length, ...jobs.filter(j => j[0] === +process.env.ONLY)); // ONLY=360
jobs.sort((a, b) => [360, 1280].includes(b[0]) - [360, 1280].includes(a[0])); // the long ones first
const one = async ([w, h, colorScheme]) => {
  const at = `${w}x${h} ${colorScheme}`, p = await open(w, h, { colorScheme }), up = w < h;
  await p.waitForTimeout(1800); let s = await state(p);
  ok(s.f === `${up ? "phone" : "computer"}-${colorScheme}`, `${at}: file ${s.f}`);
  ok(s.on && s.m && s.big === "Play with sound", `${at}: starts by itself, muted ${JSON.stringify(s)}`);
  ok(s.side <= 0, `${at}: sideways ${s.side}`);
  const g = await p.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(); return { film: r(".rv-p").toJSON(), ctl: r(".rv-b").bottom, line: r(".rv input").width, h1: r(".tz h1").bottom, scr: r(".tz-scr").top, six: r(".tz-six").top, facts: r(".tz-facts").top, h: innerHeight }; });
  ok(g.h1 < g.film.top && g.ctl < g.scr && g.scr < g.six && g.six < g.facts, `${at}: order`);
  ok(g.line >= 90, `${at}: progress line only ${g.line} px`);
  if (h > 600) ok(g.ctl <= g.h, `${at}: film and its buttons fit the first screen (${Math.round(g.ctl)} of ${g.h})`);
  if (shots) await p.screenshot({ path: `${shots}/top-${w}-${colorScheme}.png` });
  await p.click(".rv-big"); await p.waitForTimeout(500); s = await state(p);
  ok(s.on && !s.m && s.t < 1 && !s.big, `${at}: sound from the start ${JSON.stringify(s)}`);
  if ([360, 1280].includes(w)) {
    // the bar, then the switch midway: same second, sound stays, only one film runs
    await p.evaluate(() => { const b = document.querySelector(".rv input"); b.value = 400; b.dispatchEvent(new Event("input")); b.dispatchEvent(new Event("change")); });
    await p.waitForTimeout(700); s = await state(p); ok(Math.abs(s.t - 32) < 1.2 && s.on, `${at}: bar to 0:31 ${s.t}`);
    for (const [ms, name] of [[0, "quick"], [900, "slow line"]]) {
      await p.evaluate(ms => { document.cookie = "slow=" + ms; }, ms); const was = await state(p), t0 = Date.now(), before = was.f;
      const trace = p.evaluate(ms => new Promise(done => { const o = [], t0 = performance.now(), f = () => { const v = document.querySelector(".rv video.top"); o.push([v.currentTime, +getComputedStyle(v).opacity, v.readyState]); performance.now() - t0 < ms ? requestAnimationFrame(f) : done(o); }; f(); }), 2600 + ms * 3);
      await p.click("#themeBtn"); const tr = await trace; s = await state(p);
      let hop = 0; for (let i = 1; i < tr.length; i++) hop = Math.max(hop, Math.abs(tr[i][0] - tr[i - 1][0]));
      ok(s.f !== before && s.f.split("-")[0] === before.split("-")[0], `${at} ${name}: ${before} → ${s.f}`);
      ok(s.on && !s.m && s.n === 1, `${at} ${name}: carries on with sound ${JSON.stringify(s)}`);
      ok(hop < .6 && tr.every(x => x[2] >= 2), `${at} ${name}: jump of ${hop.toFixed(2)} s, empty ${tr.filter(x => x[2] < 2).length}`);
      console.log(`${at} ${name}: ${before} → ${s.f}, biggest step in the film ${hop.toFixed(2)} s, held back ${(was.t + (Date.now() - t0) / 1000 - s.t).toFixed(2)} s`);
    }
    await p.evaluate(() => { document.cookie = "slow=0"; });
    // three quick flips end on the right file; paused stays paused at its second
    for (let i = 0; i < 3; i++) { await p.click("#themeBtn"); await p.waitForTimeout(120); } await p.waitForTimeout(1800);
    const d = await p.evaluate(() => document.documentElement.dataset.theme); s = await state(p); ok(s.f.endsWith(d) && s.on && s.n === 1, `${at}: 3 quick flips ${d} ${JSON.stringify(s)}`);
    await p.click("[data-a=play]"); const held = (await state(p)).t; await p.click("#themeBtn"); await p.waitForTimeout(1500); s = await state(p);
    ok(!s.on && Math.abs(s.t - held) < .1 && !s.f.endsWith(d), `${at}: flipped while paused ${held} ${JSON.stringify(s)}`);
    // out of sight = waits; the radar below plays; back = carries on
    await p.click("[data-a=play]"); ok((await state(p)).y === 0, `${at}: page moved by itself`);
    await p.evaluate(() => document.querySelector(".tz-a").scrollIntoView()); await p.waitForTimeout(900); s = await state(p); ok(!s.on, `${at}: film runs out of sight`);
    await p.waitForTimeout(1800); ok(await p.evaluate(() => document.querySelectorAll(".tz-cs .in").length > 3), `${at}: the radar below starts`);
    if (shots) await p.screenshot({ path: `${shots}/radar-${w}-${colorScheme}.png` });
    await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(700); ok((await state(p)).on, `${at}: carries on when back`);
    // the end, and again
    await p.evaluate(() => { document.querySelector(".rv video.top").currentTime = 78.3; }); await p.waitForTimeout(1500); s = await state(p);
    ok(s.big === "Watch again" && s.still, `${at}: the end ${JSON.stringify(s)}`); if (shots) await p.screenshot({ path: `${shots}/end-${w}-${colorScheme}.png` });
    await p.click("#themeBtn"); await p.waitForTimeout(1100); await p.click(".rv-big"); await p.waitForTimeout(700); s = await state(p); ok(s.on && s.t < 1.2 && !s.m && !s.big, `${at}: again ${JSON.stringify(s)}`);
    await p.click("[data-a=full]"); await p.waitForTimeout(500); ok(await p.evaluate(() => !!document.fullscreenElement), `${at}: full screen`); if (shots) await p.screenshot({ path: `${shots}/full-${w}-${colorScheme}.png` });
  }
  { // the way back to the live feed: always on the screen on phones (also with the refresh button there), not on computers (icon row)
    const back = () => p.evaluate(() => { const a = document.querySelector("header>a.back"), r = a.getBoundingClientRect(), t = r.width && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { shown: !!t && a.contains(t) && r.left >= 0 && r.right <= innerWidth && r.height < 46, head: document.querySelector("header").offsetHeight, side: document.documentElement.scrollWidth - innerWidth }; });
    await p.evaluate(() => document.fullscreenElement && document.exitFullscreen()); await p.waitForTimeout(200);
    for (const y of [0, 300, 99999]) { await p.evaluate(y => scrollTo(0, y), y); await p.waitForTimeout(250); const b = await back(); ok(b.shown === w < 821 && b.side <= 0 && b.head < 70, `${at}: way back at ${y} ${JSON.stringify(b)}`); if (shots && y === 300) await p.screenshot({ path: `${shots}/back-${w}-${colorScheme}.png` }); }
    if (w > 360 && w < 821) ok(/Live\s+feed/.test(await p.evaluate(() => document.querySelector("header>a.back").innerText)), `${at}: says Live feed`);
    if (w < 821) { await p.waitForSelector(".mkt-upd", { timeout: 9000 }); const b = await back(); ok(b.shown && b.side <= 0 && b.head < 70, `${at}: way back with the refresh button ${JSON.stringify(b)}`); if (shots) await p.screenshot({ path: `${shots}/upd-${w}-${colorScheme}.png` }); }
    await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(500);
  }
  if (up && w < 821) ok(await p.evaluate(() => { const b = document.querySelector(".pg-mbtn"); return !b || getComputedStyle(b).opacity === "0"; }), `${at}: menu button lies on the running film`);
  if (w === 390) { await p.click("header>a.back"); await p.waitForTimeout(300); ok(new URL(p.url()).pathname === "/", `${at}: the link opens ${p.url()}`); }
  await p.context().close();
};
await Promise.all([1, 2].map(async () => { while (jobs.length) await one(jobs.shift()); })); // two at a time: more would starve the film
{ // a phone turned midway; less motion waits for a tap; a device with the key gets no film
  const p = await open(412, 850, { colorScheme: "dark" }); await p.click(".rv-big"); await p.waitForTimeout(1500); const t = (await state(p)).t;
  await p.setViewportSize({ width: 850, height: 412 }); await p.waitForTimeout(1500); const s = await state(p); ok(s.f === "computer-dark" && s.on && s.t > t, `turned: ${JSON.stringify(s)}`); await p.context().close();
  asked.length = 0; const c = await open(360, 740, { reducedMotion: "reduce" }); await c.waitForTimeout(800); const r = await state(c); ok(!r.on && r.big === "Play the film" && r.still && !asked.length, `less motion: ${JSON.stringify(r)} ${asked}`);
  if (shots) await c.screenshot({ path: `${shots}/calm-360.png` }); await c.click(".rv-big"); await c.waitForTimeout(700); ok((await state(c)).on, "less motion: plays on a tap"); await c.context().close();
  asked.length = 0; const ctx = await browser.newContext(), a = await ctx.newPage(); await a.addInitScript(() => localStorage.setItem("adminKey", "x")); await a.route(/api\.mktflash/, r => r.abort()); await a.goto(url); await a.waitForTimeout(600);
  ok(!asked.length && !await a.locator(".rv").count(), "the real page loads no film"); await ctx.close();
}
await browser.close(); server.close();
console.log(bad ? `${bad} problem(s)` : "Radar film OK"); process.exit(bad ? 1 : 0);
