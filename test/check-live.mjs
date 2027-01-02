// Checks that the deployed Cloudflare Worker (LIVE_URL in docs/index.html)
// answers with fresh headlines and lets the website read them.
import { readFile } from "node:fs/promises";

const html = await readFile("docs/index.html", "utf8");
const url = /const LIVE_URL = "([^"]*)"/.exec(html)?.[1];
if (!url) { console.log("LIVE_URL is empty: nothing to check."); process.exit(0); }

// Right after a deploy, Cloudflare can answer with an error page for a few
// seconds while it swaps versions: try up to 4 times, 5 s apart.
let res, t0;
for (let i = 1; i <= 4; i++) {
  t0 = Date.now();
  res = await fetch(url, { headers: { Origin: "https://mktflash.in" } });
  if ((res.headers.get("content-type") || "").includes("json")) break;
  console.log(`(attempt ${i}: HTTP ${res.status}, not the feed yet; waiting for the new version)`);
  await new Promise(r => setTimeout(r, 5000));
}
const ms = Date.now() - t0;
const cors = res.headers.get("access-control-allow-origin");
const data = await res.json();
const newest = data.items?.[0];
const ageMin = newest ? Math.round((Date.now() - Date.parse(newest.published)) / 60000) : null;

console.log(`Worker: ${url}`);
console.log(`Hub code: ${data.code || "(older, no label)"}, feeds read: ${data.feeds ?? "?"}`);
console.log(`HTTP ${res.status} in ${ms} ms, CORS: ${cors}`);
console.log(`Items: ${data.items?.length}, sections: ${data.sections?.join(", ")}, feed errors: ${JSON.stringify(data.errors)}`);
console.log(`Newest: "${newest?.title}" (${ageMin} min old)`);
const perSection = {};
for (const it of data.items || []) for (const sec of it.sources || []) perSection[sec] = (perSection[sec] || 0) + 1;
console.log(`Headlines per feed section: ${Object.entries(perSection).map(([k, n]) => `${k} ${n}`).join(", ")}`);

let ok = res.ok && (cors === "*" || cors === "https://mktflash.in") && data.items?.length > 0;

// Newer Workers: version codes and "only what's new".
if (data.v) {
  const same = await (await fetch(`${url}?v=${data.v}`)).text();
  console.log(`?v=<current version> -> ${same.length} bytes: ${same}`);
  const since = new Date(Date.now() - 2 * 3600e3).toISOString();
  const delta = await (await fetch(`${url}?since=${encodeURIComponent(since)}`)).json();
  console.log(`?since=<2 hours ago> -> ${delta.items.length} items (of ${data.items.length})`);
  const t1 = Date.now(); await fetch(`${url}?v=${data.v}`); console.log(`a "same" check took ${Date.now() - t1} ms`);
  // Brackets matter: without them a failed check could pass (review 2.3). OK = the answer is
  // "same", or a full answer because a new version landed between the two calls.
  ok = ok && (/"same":true/.test(same) || !/"same"/.test(same));
} else {
  console.log("This Worker is the older version (no version codes).");
}
// The archive (90 days, frozen at a moment): a first page, newest first, nothing after the snapshot.
if (data.code) {
  const until = new Date().toISOString();
  const r = await fetch(`${url}archive?until=${encodeURIComponent(until)}`, { headers: { Origin: "https://mktflash.in" } }), a = await r.json();
  // A machine on a rented server gets Cloudflare's "are you human" box first (worker/servers.js): the Archive can't be read from here then, which isn't a fault.
  const box = r.status === 403 && a.why === "human" && !!a.site;
  if (box) console.log("Archive: NOT CHECKED, this machine was asked \"are you human\" first (rented server)");
  else {
  const okA = Array.isArray(a.items) && a.items.length > 0 && a.items.every((it, i) => it.published <= until && (!i || a.items[i - 1].published >= it.published));
  console.log(`Archive: ${a.items?.length} headlines on the first page, goes back to ${a.oldest}, more: ${!!a.after} → ${okA ? "ok" : "PROBLEM"}`);
  // Since TODO 1.1 (18 Dec) the archive has its own database (D1); the hub answers only until the first copy is done.
  console.log(`Archive answered by: ${a.from === "d1" ? "its own database (D1)" : "the hub (D1 not ready yet, or not set up)"}`);
  ok = ok && okA;
  }
}

// The live connection (hub pushes headlines): connect, ask for the last hour, expect an answer.
// Only the hub has it (its headlines carry "seen"). An older Worker can still be
// answering while a new one deploys: then this part is skipped, not failed.
const isHub = data.items?.some(i => "seen" in i);
if (!isHub) console.log("Live connection: skipped (this is the older Worker; a deploy may be in progress)");
if (isHub && typeof WebSocket !== "undefined") {
  let ws;
  const wsOk = await new Promise(resolve => {
    const t = setTimeout(() => resolve("no answer within 8 s"), 8000);
    try {
      ws = new WebSocket(url.replace(/^http/, "ws") + "ws");
      ws.onopen = () => ws.send(JSON.stringify({ since: new Date(Date.now() - 3600e3).toISOString() }));
      ws.onmessage = e => {
        const m = JSON.parse(e.data);
        if (m.type === "viewers") return; // the live count; wait for the headlines
        clearTimeout(t); ws.close();
        resolve(m.type === "items" ? `ok, ${m.items.length} headlines from the last hour, first seen: ${m.items.filter(i => i.seen).length}, people live now: ${m.viewers ?? "?"}` : "unexpected message");
      };
      ws.onerror = () => { clearTimeout(t); resolve("connection failed"); };
    } catch (e) { clearTimeout(t); resolve("error " + e.message); }
  });
  try { ws?.close(); } catch {}
  console.log(`Live connection: ${wsOk}`);
  ok = ok && wsOk.startsWith("ok");
}
if (!ok) { console.error("Worker check FAILED"); process.exit(1); }
// The saved copy (the page's fallback if the hub can't answer): refreshed every 10 minutes by the timer.
if (isHub) {
  const r = await fetch(`${url}saved?t=${Date.now()}`);
  if (r.status === 404) console.log("Saved copy: none yet (the timer writes it within 10 minutes of a deploy)");
  else {
    const s = await r.json();
    const age = Math.round((Date.now() - Date.parse(s.updated)) / 60000);
    console.log(`Saved copy: ${s.items?.length} headlines, saved list from ${age} min ago`);
    if (!s.items?.length) { console.log("PROBLEM: saved copy is empty"); process.exit(1); }
  }
}
// Security (Worker code 8+): other websites are refused; ours gets its own address back.
if (parseInt(data.code) >= 8) {
  const other = await fetch(url, { headers: { Origin: "https://some-other-site.example" } });
  const mine = res.headers.get("access-control-allow-origin");
  const sec = other.status === 403 && mine === "https://mktflash.in";
  console.log(`Security: another website gets ${other.status} (want 403), our site is allowed: ${mine} → ${sec ? "ok" : "PROBLEM"}`);
  if (!sec) process.exit(1);
}
// The Worker's own address on our domain (until the page uses it, just report it).
if (!url.includes("api.mktflash.in")) {
  try { const r = await fetch("https://api.mktflash.in/?t=" + Date.now(), { headers: { Origin: "https://mktflash.in" } }); const d = await r.json(); console.log(`api.mktflash.in: HTTP ${r.status}, ${d.items?.length} headlines, hub ${d.code}`); }
  catch (e) { console.log("api.mktflash.in: not reachable yet (" + e.message + ")"); }
}
// Instant sync (Worker code 25+): a device saves on a test code; another device's live connection to that
// code's room must hear "changed". Uses one fixed test record, so nothing piles up.
if (parseInt(data.code) >= 25 && typeof WebSocket !== "undefined") {
  const k = "0".repeat(63) + "1", api = url.replace(/\/$/, "") + "/sync";
  const heard = await new Promise(done => {
    const ws = new WebSocket(`${api.replace(/^http/, "ws")}/ws?k=${k}&d=checker-laptop`);
    const t = setTimeout(() => done("no message in 10 s"), 10000);
    ws.onerror = () => { clearTimeout(t); done("connection failed"); };
    ws.onmessage = e => { clearTimeout(t); try { ws.close(); } catch {} done(JSON.parse(e.data).type === "changed" ? "ok" : "unexpected " + e.data); };
    ws.onopen = () => fetch(api, { method: "POST", headers: { Origin: "https://mktflash.in", "Content-Type": "text/plain" },
      body: JSON.stringify({ k, d: "checker-phone", create: true, since: 0, f: { "set:view": { v: "compact", t: Date.now() } } }) })
      .then(r => { if (!r.ok) { clearTimeout(t); done("save failed: HTTP " + r.status); } }).catch(e => { clearTimeout(t); done("save failed: " + e.message); });
  });
  console.log(`Instant sync: a save on one device reached the other's live connection → ${heard}`);
  if (heard !== "ok") { console.error("Worker check FAILED (sync)"); process.exit(1); }
}
console.log("Worker check passed");
process.exit(0); // an open connection must never keep the check running
