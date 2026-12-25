// Playwright, local (not in CI): the icon row stands in exactly the same place on every side page (owner, 22 Dec).
// Run: node test/check-menu-place.mjs [folder for screenshots]
import { createRequire } from "node:module";
import http from "node:http";
import fs from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const docs = new URL("../docs/", import.meta.url).pathname, shots = process.argv[2];
const PAGES = ["archive", "notebook", "chat", "policy", "pib", "mustread", "signals", "radar"];
const server = http.createServer((q, r) => {
  let f = docs + q.url.split(/[?#]/)[0].slice(1);
  if (!fs.existsSync(f)) f += ".html";
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  const t = { html: "text/html", js: "text/javascript", png: "image/png", woff2: "font/woff2" }[f.split(".").pop()] || "text/plain";
  r.writeHead(200, { "content-type": t }); r.end(fs.readFileSync(f));
}).listen(0);
await new Promise(ok => server.on("listening", ok));
const url = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });
let bad = 0;
await Promise.all([[821, 700], [900, 700], [1024, 768], [1140, 700], [1280, 720], [1536, 730], [1920, 950]].flatMap(x => [[...x, false], [...x, true]]).map(async ([w, h, admin]) => { // admin = Console unlocked: the shield too
  const seen = new Map();
  for (const name of PAGES) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } }), p = await ctx.newPage();
    p.on("pageerror", e => { bad++; console.log("ERROR", w, name, e.message); });
    await p.route(/api\.mktflash/, r => r.abort());
    if (admin) await p.addInitScript(() => localStorage.setItem("adminKey", "x"));
    await p.goto(url + name, { waitUntil: "domcontentloaded" });
    await p.waitForTimeout(700);
    const m = await p.evaluate(() => {
      const R = e => e.getBoundingClientRect(), row = R(document.querySelector(".pg-mrow")), head = document.querySelector("header");
      const icons = [...document.querySelectorAll(".pg-mrow a")].map(a => Math.round(R(a).left * 10) / 10);
      const near = [...head.children].filter(e => !e.matches(".pg-mrow") && e.offsetWidth && R(e).left < row.right - .5 && R(e).right > row.left + .5);
      return { place: `logo ${R(head.querySelector(".brand")).left} · icons ${icons} · top ${row.top} · line ${R(head).bottom}`, touch: near.map(e => e.id || e.className), shield: document.querySelectorAll(".pg-con:not([hidden])").length, over: document.documentElement.scrollWidth - innerWidth };
    });
    if (m.touch.length || m.over > 0) { bad++; console.log("BAD", w, name, "touches", m.touch, "sideways", m.over); }
    if (m.shield !== +admin) { bad++; console.log("BAD", w, name, "shield", m.shield, "admin", admin); }
    seen.set(m.place, [...(seen.get(m.place) || []), name]);
    if (shots && w === 1280) await p.screenshot({ path: `${shots}/${name + (admin ? "-admin" : "")}.png` });
    await ctx.close();
  }
  if (seen.size > 1) { bad++; for (const [k, v] of seen) console.log("DIFFERS", w, admin, v.join(","), k); }
  else console.log(w, admin ? "admin" : "reader", "same place on all", PAGES.length, "·", [...seen.keys()][0]);
}));
await browser.close(); server.close();
console.log(bad ? `${bad} problem(s)` : "Menu place OK");
process.exit(bad ? 1 : 0);
