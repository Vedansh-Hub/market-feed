// Stress test: N simulated readers connect to the local hub in a rush.
// node load-test.mjs <N> <seconds to stay> [processes]   (hub on ws://localhost:8787/ws)
// Cloud test (hub-cloud-test.yml): HUB_WS = the test copy's wss address, START_AT = wall-clock
// ms when every machine starts joining, RAW_OUT = file for this machine's raw results;
// then `node load-test.mjs merge <files…>` adds up all machines.
// With processes > 1 the readers are split over that many Node processes (one
// Node process can't keep up with tens of thousands of sockets on its own) and
// the results are merged using wall-clock times.
import { fork } from "node:child_process";
const N = +process.argv[2] || 1000, STAYs = +process.argv[3] || 40, P = +process.argv[4] || 1;
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))]) : null; };
const now = () => performance.timeOrigin + performance.now();

async function run(n, startAt) {
  const STAY = STAYs * 1000;
  const since = new Date(Date.now() - 2 * 3600e3).toISOString();
  const joinWait = [], recv = {}; let failed = 0, open = 0, viewerMsgs = 0, closedEarly = 0;
  const socks = [];
  while (Date.now() < startAt) await new Promise(r => setTimeout(r, 20));
  const t0 = Date.now();
  await new Promise(done => {
    let started = 0;
    const startOne = () => {
      const ws = new WebSocket(process.env.HUB_WS || "ws://localhost:8787/ws");
      let tOpen = 0, gotInitial = false;
      ws.onopen = () => { open++; tOpen = now(); ws.send(JSON.stringify({ since })); };
      ws.onmessage = e => {
        const d = JSON.parse(e.data);
        if (d.type === "viewers") { viewerMsgs++; return; }
        if (d.initial && !gotInitial) { gotInitial = true; joinWait.push(now() - tOpen); return; }
        for (const it of d.items || []) if (/^live\d+$/.test(it.id)) (recv[it.id] ||= []).push(now());
      };
      ws.onerror = () => { if (!tOpen) failed++; };
      ws.onclose = () => { if (Date.now() - t0 < STAY) closedEarly++; };
      socks.push(ws);
    };
    // all processes together: 500 every 0.1 s = a rush; JOIN_PER_SEC (this machine) = a steadier pace
    const per = Math.max(1, Math.round((+process.env.JOIN_PER_SEC || 5000) / 10 / P));
    const tick = setInterval(() => { for (let i = 0; i < per && started < n; i++, started++) startOne(); if (started >= n) { clearInterval(tick); done(); } }, 100);
  });
  await new Promise(r => setTimeout(r, STAY));
  for (const ws of socks) try { ws.close(); } catch {}
  return { n, open, failed, closedEarly, viewerMsgs, joinWait, recv };
}

function summary(parts, N) {
  const open = parts.reduce((s, p) => s + p.open, 0);
  const joinWait = parts.flatMap(p => p.joinWait);
  const recv = {};
  for (const p of parts) for (const [k, a] of Object.entries(p.recv)) (recv[k] ||= []).push(...a);
  // headline delivery: for items received by (nearly) everyone, spread from first to last reader
  const spreads = Object.values(recv).filter(a => a.length > open * 0.9).map(a => Math.max(...a) - Math.min(...a));
  return { readers: N, connected: open, failed: parts.reduce((s, p) => s + p.failed, 0),
    closedEarly: parts.reduce((s, p) => s + p.closedEarly, 0),
    catchUpWait_ms: { median: q(joinWait, .5), p95: q(joinWait, .95), max: q(joinWait, 1), got: joinWait.length },
    newHeadlines_reachedAll: spreads.length, newHeadlines_seen: Object.keys(recv).length,
    deliverySpread_ms: { median: q(spreads, .5), max: q(spreads, 1) },
    peopleCountMsgsPerReader: +(parts.reduce((s, p) => s + p.viewerMsgs, 0) / Math.max(1, open)).toFixed(1) };
}

if (process.argv[2] === "merge") {
  const { readFileSync } = await import("node:fs");
  const parts = process.argv.slice(3).flatMap(f => JSON.parse(readFileSync(f, "utf8")));
  console.log(JSON.stringify(summary(parts, parts.reduce((s, p) => s + p.n, 0))));
} else if (process.argv[5] === "child") {
  const r = await run(+process.argv[2], +process.argv[6]);
  process.send(r, () => process.exit(0));
} else {
  let parts;
  const startAt = +process.env.START_AT || Date.now() + (P > 1 ? 1500 : 0);
  if (P === 1) parts = [await run(N, startAt)];
  else {
    const share = Math.ceil(N / P);
    parts = await Promise.all(Array.from({ length: P }, (_, i) => new Promise(res => {
      const n = Math.min(share, N - i * share);
      const c = fork(new URL(import.meta.url).pathname, [String(n), String(STAYs), String(P), "child", String(startAt)], { serialization: "advanced" });
      c.on("message", res);
    })));
  }
  if (process.env.RAW_OUT) (await import("node:fs")).writeFileSync(process.env.RAW_OUT, JSON.stringify(parts));
  console.log(JSON.stringify(summary(parts, N)));
  setTimeout(() => process.exit(0), 500);
}
