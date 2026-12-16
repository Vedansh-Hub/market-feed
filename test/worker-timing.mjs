// Sends a series of requests to the deployed Worker and prints each one's
// status, time and size, to spot failures (e.g. Cloudflare's CPU limit).
//   node test/worker-timing.mjs
// Times include downloading the body (sizes are before compression).
import { readFile } from "node:fs/promises";
const html = await readFile("docs/index.html", "utf8");
const url = /const LIVE_URL = "([^"]*)"/.exec(html)?.[1];
let v = "";
for (let i = 1; i <= 12; i++) {
  const full = i === 1 || i === 7;             // two "page opens", the rest like normal checks
  // A page opening asks for the last 12 hours (START_WINDOW), like docs/index.html's start().
  const q = full ? `?since=${new Date(Date.now() - 12 * 3600e3).toISOString()}&t=${Date.now()}` : `?v=${v}&t=${Date.now()}`;
  const t0 = Date.now();
  try {
    const res = await fetch(url + q);
    const body = await res.text();
    const ms = Date.now() - t0;
    let note = "";
    try { const j = JSON.parse(body); v = j.v || v; note = j.same ? "same" : `${j.items?.length} items, errors ${JSON.stringify(j.errors)}`; }
    catch { note = "NOT JSON: " + body.replace(/\s+/g, " ").slice(0, 160); }
    console.log(`#${i} ${full ? "open " : "check"} HTTP ${res.status} ${String(ms).padStart(5)} ms ${String(body.length).padStart(7)} B  ${note}`);
  } catch (e) { console.log(`#${i} FAILED after ${Date.now() - t0} ms: ${e.message}`); }
  await new Promise(r => setTimeout(r, i === 6 ? 70000 : 3000)); // a 70 s pause before #7, so the Worker may go cold
}
