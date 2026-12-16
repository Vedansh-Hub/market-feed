// Stress test: N simulated readers connect to the local hub in a rush.
// node load.mjs <N> <seconds to stay>   (hub on ws://localhost:8787/ws)
const N = +process.argv[2] || 1000, STAY = (+process.argv[3] || 40) * 1000;
const since = new Date(Date.now() - 2 * 3600e3).toISOString();
const joinWait = [], recv = new Map(); let failed = 0, open = 0, viewerMsgs = 0, closedEarly = 0;
const socks = [];
const t0 = Date.now();
await new Promise(done => {
  let started = 0;
  const startOne = () => {
    const ws = new WebSocket("ws://localhost:8787/ws");
    let tOpen = 0, gotInitial = false;
    ws.onopen = () => { open++; tOpen = performance.now(); ws.send(JSON.stringify({ since })); };
    ws.onmessage = e => {
      const d = JSON.parse(e.data);
      if (d.type === "viewers") { viewerMsgs++; return; }
      if (d.initial && !gotInitial) { gotInitial = true; joinWait.push(performance.now() - tOpen); return; }
      for (const it of d.items || []) if (/^live\d+$/.test(it.id)) { const a = recv.get(it.id) || []; a.push(performance.now()); recv.set(it.id, a); }
    };
    ws.onerror = () => { if (!tOpen) failed++; };
    ws.onclose = () => { if (Date.now() - t0 < STAY) closedEarly++; };
    socks.push(ws);
  };
  const tick = setInterval(() => { for (let i = 0; i < 500 && started < N; i++, started++) startOne(); if (started >= N) { clearInterval(tick); done(); } }, 100); // 500 every 0.1 s = a rush
});
await new Promise(r => setTimeout(r, STAY));
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))]) : null; };
// headline delivery: for items received by (nearly) everyone, spread from first to last reader
const spreads = [...recv.values()].filter(a => a.length > open * 0.9).map(a => Math.max(...a) - Math.min(...a));
console.log(JSON.stringify({ readers: N, connected: open, failed, closedEarly,
  catchUpWait_ms: { median: q(joinWait, .5), p95: q(joinWait, .95), max: q(joinWait, 1), got: joinWait.length },
  newHeadlines_reachedAll: spreads.length, deliverySpread_ms: { median: q(spreads, .5), max: q(spreads, 1) },
  peopleCountMsgsPerReader: +(viewerMsgs / Math.max(1, open)).toFixed(1) }));
for (const ws of socks) try { ws.close(); } catch {}
setTimeout(() => process.exit(0), 500);
