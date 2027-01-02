// MKT Flash personal sync (18 Dec, owner): your Notebook, settings, "where you left" and your place in today's paper
// on all your devices, with a private sync code instead of a login.
//
// Local first: everything still lives in this browser's storage (localStorage) and works
// without sync. When sync is on, this file notices what changed here (it looks every
// 1.5 s; bookmarks and settings reach the server within ~2 s), sends just those changes,
// and learns about other devices' changes at once through a live connection (see "Instant sync"
// below), with a regular check as a backup and whenever you come back to the tab. Per item, the newest change wins; a removed bookmark beats an older save.
//
// The code never leaves the device: the server only gets a SHA-256 fingerprint of it.
// Talks to the Worker's /sync (worker/sync.js, the archive's D1 database), never the hub.
//
// Used by index.html (green check on the book button, bookmarks, theme), notebook.html and chat.html
// (one code for everything, owner 18 Dec: joining the chat turns sync on, and the chat membership rides inside it).
(() => {
  const API = "https://api.mktflash.in/sync";
  const SETTINGS = ["theme", "view", "impOnly", "alerts", "alertChat", "guideSeen", "chatAdminHint", "syncCodeKept", "srcPick", "srcShut", "topicPick", "myWords", "myWordsOnly", "radarAt", "radarPer", "radarSort", "radarLines", "radarShockOff", "feedPin"]; // chatAdminHint: only shows "Manage 🔒" (Console link) on the chat page; the master key itself never syncs // what follows you between devices
  const SCAN_EVERY = 1500;
  // Instant sync (18 Dec): while this page is open it keeps a live connection to its code's "room";
  // another device's save arrives as "changed" and is fetched at once. The regular check is then only
  // a backup (5 min); without the live connection it's every 30 s as before.
  const PULL_LIVE = 300000, PULL_SLOW = 30000, PING_EVERY = 60000;
  const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // Crockford base 32: no I, L, O, U
  const ls = {
    get: k => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); return true; } catch { return false; } },
  };
  const json = (k, d) => { try { const v = JSON.parse(ls.get(k)); return v ?? d; } catch { return d; } };

  // ---- the code ----
  function newCode() {
    const b = crypto.getRandomValues(new Uint8Array(10)); // 80 random bits
    let bits = 0, n = 0, out = "";
    for (const x of b) { n = (n << 8) | x; bits += 8; while (bits >= 5) { out += ALPHABET[(n >> (bits - 5)) & 31]; bits -= 5; } }
    return out.match(/.{4}/g).join("-");
  }
  // Forgiving about how a code is typed: spaces, dashes, lower case, O for 0, I/L for 1.
  function normalize(code) {
    const s = String(code || "").toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1").replace(/U/g, "V");
    return /^[0-9A-HJKMNP-TV-Z]{16}$/.test(s) ? s.match(/.{4}/g).join("-") : null;
  }
  async function keyOf(code) {
    const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("mktflash-sync:" + code.replace(/-/g, "")));
    return [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, "0")).join("");
  }

  // ---- headline ids for "where you left": short fingerprints instead of full links ----
  const tag = id => { let h = 2166136261; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619); return "#" + (h >>> 0).toString(36); };

  // ---- what this device has now, as sync fields ----
  function localFields() {
    const f = {};
    for (const s of SETTINGS) f["set:" + s] = ls.get(s);
    // Chat (owner, 18 Dec): your chat code follows you to your other devices, but only once approved.
    if (ls.get("chatOk") === "1" && ls.get("chatCode")) f["set:chatCode"] = ls.get("chatCode");
    for (const it of json("notebook", [])) if (it && it.id) f["nb:" + it.id] = it;
    const paper = json("paperState", {});
    for (const day of Object.keys(paper).sort().slice(-PAPER_DAYS)) {
      const v = mergePaper(null, paper[day]);
      if (v.t || v.p || Object.keys(v.r).length) f["paper:" + day] = v; // only looked at = nothing to tell
    }
    const done = mergeDone(null, json("paperDone", []));
    if (done.length) f.paperDone = done;
    const last = +ls.get("lastSeen") || 0;
    if (last) f.read = { lastSeen: last, seenFrom: +ls.get("seenFrom") || 0, ids: json("seenIds", []).map(x => x.startsWith("#") ? x : tag(x)) };
    return f;
  }
  // Today's paper (23 Dec, owner): one field per day, { at: card you're on, p: its number, t: when you moved there,
  // r: { story id: when it was read, negative = undone } } (times in seconds). Two devices can both go through the same
  // paper, so nothing overwrites: every story keeps its newest mark and the place is where you moved last. Always gives
  // the same text for the same content. The same function is in worker/sync.js: change both.
  function mergePaper(a, b) {
    const place = v => ({ at: String(v?.at || "").slice(0, 120), p: +(v?.p ?? v?.pos) || 0, t: +v?.t || (v?.p || v?.pos ? 1 : 0) });
    const x = place(a), y = place(b);
    const later = (y.t - x.t || y.p - x.p || (y.at > x.at ? 1 : -1)) > 0 ? y : x;
    const r = new Map();
    for (const v of [a, b]) {
      const marks = v?.r && typeof v.r === "object" ? Object.entries(v.r) : (Array.isArray(v?.read) ? v.read : []).map(id => [id, 1]);
      for (const [id, t] of marks) {
        if (!Number.isFinite(t) || !t || id.length > 120) continue;
        const old = r.get(id) || 0;
        if (Math.abs(t) > Math.abs(old) || (Math.abs(t) === Math.abs(old) && t > old)) r.set(id, t);
      }
    }
    return { ...later, r: Object.fromEntries([...r].sort((m, n) => (m[0] < n[0] ? -1 : 1)).slice(0, 600)) };
  }
  const mergeDone = (a, b) => [...new Set([a, b].flatMap(v => Array.isArray(v) ? v : []).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort().slice(-90);
  const PAPER_DAYS = 14; // the newest papers' reading places are synced

  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

  // st = { m: server stamp seen, f: {name: {v, t}} as last agreed, p: {name: {v, t}} waiting to be sent }
  // pv = this record already knows about the paper's fields. One written by an older version of this page may have
  // passed them by, so it asks for everything once more (anything already known is skipped).
  const blank = () => ({ m: 0, f: {}, p: {}, pv: 1 });
  const loadState = () => { const s = json("syncState", null); return !s ? blank() : s.pv ? s : { ...s, m: 0, pv: 1 }; };
  let st = loadState();
  // This browser's own name for the room (so it isn't told about its own saves).
  let device = ls.get("syncDevice");
  if (!device) { device = [...crypto.getRandomValues(new Uint8Array(8))].map(x => x.toString(16).padStart(2, "0")).join(""); ls.set("syncDevice", device); }
  const save = () => ls.set("syncState", JSON.stringify(st));
  let code = normalize(ls.get("syncCode")), key = null;
  let tooMany = false; // today's allowance of new codes is used up (worker/sync.js): this one connects after midnight IST
  // A NEW code may need Cloudflare's "are you human" box first (25 Dec, owner). `human` = the box's key while it is asked for; the
  // panel (syncpanel.js) shows it and hands its answer to pass(). `ticket` = that answer, good for one use.
  let human = null, ticket = null, checked = false;
  let status = code ? "saving" : "off", lastOk = 0, busy = false, timer = 0;
  const listeners = new Set();
  const emit = what => { for (const fn of listeners) try { fn(what); } catch {} };
  const setStatus = s => { if (s !== status) { status = s; emit({ status }); } };

  // Notice local changes (compare with what was last agreed).
  function scan() {
    if (!code) return false;
    const now = Date.now(), cur = localFields();
    let found = false;
    for (const [name, v] of Object.entries(cur)) {
      if (name === "read") {
        if (!st.f.read || v.lastSeen > (st.f.read.v?.lastSeen || 0)) { st.p.read = st.f.read = { v, t: v.lastSeen }; found = true; }
        continue;
      }
      // Bookmarks: new ones, and since 18 Dec edited ones too (a note added or changed in the Notebook).
      if (name.startsWith("nb:") ? !st.f[name] || st.f[name].v === null || !same(st.f[name].v, v) : !same(st.f[name]?.v, v)) {
        st.p[name] = st.f[name] = { v, t: now }; found = true;
      }
    }
    for (const [name, f] of Object.entries(st.f)) // bookmarks removed here
      if (name.startsWith("nb:") && f.v !== null && !(name in cur)) { st.p[name] = st.f[name] = { v: null, t: now }; found = true; }
    for (const name of Object.keys(st.f)) if (name.startsWith("paper:") && !(name in cur)) delete st.f[name]; // an old paper, no longer kept
    if (found) save();
    return found;
  }

  // Take in other devices' changes (newest wins) and write them to this browser's storage.
  function apply(fields) {
    const changed = { settings: [], notebook: false, read: false, paper: false };
    let nb = null, paper = null;
    for (const [name, r] of Object.entries(fields || {})) {
      if (name.startsWith("paper")) { // combined with what's here; anything only this device has is sent by the next scan
        st.f[name] = { v: name === "paperDone" ? mergeDone(null, r.v) : mergePaper(null, r.v), t: r.t };
        if (name === "paperDone") {
          const old = mergeDone(null, json("paperDone", [])), all = mergeDone(old, r.v);
          if (!same(old, all)) { ls.set("paperDone", JSON.stringify(all)); changed.paper = true; }
        } else {
          const all = paper || json("paperState", {}), day = name.slice(6), v = mergePaper(all[day], r.v);
          if (!same(mergePaper(null, all[day]), v)) { all[day] = v; paper = all; changed.paper = true; }
        }
        continue;
      }
      const mine = st.f[name];
      if (mine && !(r.t > mine.t)) continue;
      if (name === "read") {
        const local = +ls.get("lastSeen") || 0;
        st.f.read = { v: r.v, t: r.t };
        if (r.v && r.v.lastSeen > local) {
          ls.set("lastSeen", String(r.v.lastSeen)); ls.set("seenFrom", String(r.v.seenFrom || 0)); ls.set("seenIds", JSON.stringify(r.v.ids || []));
          changed.read = true;
        }
        continue;
      }
      st.f[name] = { v: r.v, t: r.t };
      delete st.p[name];
      if (name.startsWith("set:")) { ls.set(name.slice(4), r.v); changed.settings.push(name.slice(4)); }
      else if (name.startsWith("nb:")) {
        nb ||= json("notebook", []);
        const id = name.slice(3), i = nb.findIndex(x => x.id === id);
        if (r.v === null) { if (i >= 0) nb.splice(i, 1); }
        else if (i < 0) nb.push(r.v);
        else nb[i] = r.v; // edited on another device (its note)
        changed.notebook = true;
      }
    }
    if (nb) { nb.sort((a, b) => String(b.savedAt || "").localeCompare(String(a.savedAt || ""))); ls.set("notebook", JSON.stringify(nb)); }
    if (paper) { for (const d of Object.keys(paper).sort().slice(0, -20)) delete paper[d]; ls.set("paperState", JSON.stringify(paper)); }
    if (changed.settings.length || changed.notebook || changed.read || changed.paper) emit({ changed });
  }

  async function talk(create) {
    key ||= await keyOf(code);
    const pending = st.p, names = Object.keys(pending);
    const res = names.length || create
      ? await fetch(API, { method: "POST", body: JSON.stringify({ k: key, d: device, since: st.m, f: pending, create: !!create, ...(create && ticket ? { h: ticket } : {}) }),
        keepalive: document.hidden, headers: { "Content-Type": "text/plain" } }) // keepalive: still sent while the page closes
      : await fetch(`${API}?k=${key}&since=${st.m}`, { cache: "no-store" });
    if (res.status === 404) return "not found";
    if (res.status === 410) return "deleted";
    tooMany = false;
    if (res.status >= 500) throw new Error("HTTP " + res.status);
    const why = res.status === 429 || res.status === 403 ? await res.json().catch(() => null) : null;
    tooMany = res.status === 429 && why?.why === "today";
    human = res.status === 403 && why?.why === "human" ? why.site : null; ticket = null;
    if (!res.ok) throw new Error("HTTP " + res.status);
    const a = await res.json();
    for (const n of names) if (st.p[n] === pending[n]) delete st.p[n]; // sent (unless changed again meanwhile)
    apply(a.f);
    st.m = Math.max(st.m, a.m || 0);
    save();
    return "ok";
  }
  let failures = 0, again = false, remade = false;
  let waiters = []; // now() callers waiting for the sync round to finish
  const settle = () => { const w = waiters; waiters = []; for (const f of w) f(); };
  async function cycle(create) {
    if (!code || (human && !ticket)) return settle(); // (waiting for the box: nothing to send yet)
    if (busy) { again = true; return; } // one at a time; run once more right after
    busy = true; again = false;
    try {
      scan();
      if (Object.keys(st.p).length) setStatus("saving");
      const r = await talk(create || st.create);
      if (r === "deleted") { ls.set("syncDeleted", "1"); again = false; window.MKTSync.off(); return; } // "Delete my synced data" on another device: what's on this one stays
      if (r === "not found") {
        // The server let this code go (unused for long): make it again from what this device has.
        if (remade) { setStatus("missing"); return; }
        remade = true; st = { ...blank(), create: true }; save(); again = true; setStatus("saving"); return;
      }
      if (st.create) { delete st.create; save(); } // the record exists now
      failures = 0; lastOk = lastPull = Date.now();
      setStatus(Object.keys(st.p).length ? "saving" : "synced");
      if (Object.keys(st.p).length) soon(300);
    } catch {
      if (human) { failures = 0; again = false; setStatus("human"); return; }
      failures++;
      setStatus(navigator.onLine === false ? "offline" : "error");
      soon(tooMany ? 600000 : Math.min(60000, 2000 * 2 ** failures)); // try again, slower each time (10 min while waiting for midnight)
    } finally { busy = false; if (again) soon(0); else settle(); }
  }
  const soon = ms => { clearTimeout(timer); timer = setTimeout(() => cycle(), ms); };
  // Leaving the page (owner, 19 Dec: the phone's reading place didn't reach the PC). A round that's already
  // running would leave this one to a timer, and phones freeze timers in the background: send what's
  // waiting (your reading place) right now instead, as a request that survives the page closing.
  // Sending it twice is harmless (an equal or older change loses on the server).
  function leave() {
    if (!busy) return cycle();
    const f = st.p;
    if (!key || !Object.keys(f).length) return;
    fetch(API, { method: "POST", body: JSON.stringify({ k: key, d: device, since: st.m, f }), keepalive: true, headers: { "Content-Type": "text/plain" } }).catch(() => {});
  }

  // ---- the live connection to this code's room ----
  let ws = null, wsTries = 0, wsTimer = 0, lastPull = 0;
  const live = () => ws && ws.readyState === 1;
  async function connect() {
    clearTimeout(wsTimer); wsTimer = 0;
    if (!code || document.hidden || ws || !("WebSocket" in window)) return;
    key ||= await keyOf(code);
    let sock;
    try { sock = new WebSocket(`${API.replace(/^http/, "ws")}/ws?k=${key}&d=${device}`); } catch { return; }
    ws = sock;
    sock.onopen = () => { wsTries = 0; cycle(); }; // catch up on anything missed while not connected
    sock.onmessage = e => {
      if (e.data === "pong") return;
      if (e.data === '{"type":"ask"}') return emit({ ask: true }); // another device asks where you're reading (the live page answers)
      cycle(); // "changed": fetch it
    };
    sock.onclose = () => {
      if (ws === sock) ws = null;
      if (code && !document.hidden) wsTimer = setTimeout(connect, Math.min(60000, 1000 * 2 ** wsTries++)); // back off
    };
  }
  function disconnect() { clearTimeout(wsTimer); wsTimer = 0; const s = ws; ws = null; try { s?.close(1000, "page hidden"); } catch {} }

  // ---- the rhythm ----
  let started = false;
  function start(delay = 0) {
    if (started || !code) return;
    started = true;
    setTimeout(() => { cycle(); connect(); }, delay);
    setInterval(() => { if (code && !document.hidden && scan()) soon(400); }, SCAN_EVERY);
    let lastPing = 0;
    setInterval(() => { // looks every 5 s; talks to the server only when something is due
      if (!code || document.hidden) return;
      if (live() && Date.now() - lastPing >= PING_EVERY) { lastPing = Date.now(); try { ws.send("ping"); } catch {} } // keep-alive, answered without waking the room
      if (Date.now() - lastPull >= (live() ? PULL_LIVE : PULL_SLOW)) cycle();
      if (!ws && !wsTimer) connect();
    }, 5000);
    document.addEventListener("visibilitychange", () => {
      if (!code) return;
      if (document.hidden) { scan(); leave(); disconnect(); } // a hidden page doesn't need instant updates
      else { cycle(); connect(); }
    });
    addEventListener("pagehide", () => { if (code) { scan(); leave(); } });
    addEventListener("online", () => code && cycle());
  }

  // ---- what the pages use ----
  window.MKTSync = {
    get code() { return code; },
    get status() { return status; },
    get tooMany() { return tooMany && status === "error"; },
    get human() { return human; },     // the box's key while a new code waits for it
    get checked() { return checked; }, // a box was passed: after "too many today" it has to be passed again
    pass(t) { ticket = t; checked = true; setStatus("saving"); return cycle(true); },
    get lastOk() { return lastOk; },
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    normalize,
    tag,
    // Turn on: a new code for this device's Notebook and settings.
    async turnOn() {
      code = normalize(newCode()); key = null; human = ticket = null;
      st = { ...blank(), create: true }; // create the record on the first successful send (even if offline now)
      ls.set("syncCode", code); save();
      setStatus("saving");
      busy = false; await cycle(true);
      started ? connect() : start(SCAN_EVERY);
      return status === "synced";
    },
    // Join with a code from another device: take what's synced first, then add what only this device has.
    async join(input) {
      const c = normalize(input);
      if (!c) return "bad code";
      const k = await keyOf(c);
      let res;
      try { res = await fetch(`${API}?k=${k}&since=0`, { cache: "no-store" }); } catch { return "offline"; }
      if (res.status === 404) return "not found";
      if (res.status === 410) return "deleted";
      if (!res.ok) return "error";
      const a = await res.json();
      code = c; key = k; human = ticket = null;
      st = blank();
      ls.set("syncCodeKept", "1"); // the code now lives on two devices: that counts as kept
      // Their settings and reading place win; bookmarks from both devices are kept.
      const local = localFields();
      // A headline saved on both: the copy with a note wins (this device's if both have one), so no note is lost.
      const take = {};
      for (const [name, r] of Object.entries(a.f || {})) {
        if (name.startsWith("nb:") && name in local && (local[name].note || !r.v?.note)) continue;
        take[name] = r;
        if (!name.startsWith("nb:") || !(name in local)) st.f[name] = { v: r.v, t: r.t - 1 };
      }
      apply(take);
      st.m = a.m || 0;
      ls.set("syncCode", code); save();
      started ? (cycle(), connect()) : start(0);
      return "ok";
    },
    // Turn off on this device: keeps everything here, just stops syncing (other devices keep theirs).
    off() {
      disconnect();
      code = null; key = null; human = ticket = null;
      ls.set("syncCode", null); ls.set("syncState", null);
      // Sync is the chat's login (owner, 18 Dec): turning it off also signs this device out of the chat.
      // The membership stays on the code; "Use my sync code" on the chat page brings it back.
      if (ls.get("chatOk") === "1") { ls.set("chatCode", null); ls.set("chatOk", null); }
      st = blank();
      setStatus("off");
    },
    // Delete everything saved online under this code (owner, 26 Dec). Every device keeps what is on it; sync stops on all of them.
    // → true, or false = nothing was deleted (offline, or the server couldn't).
    async wipe() {
      if (!code) return false;
      key ||= await keyOf(code);
      try {
        const res = await fetch(API, { method: "POST", body: JSON.stringify({ k: key, d: device, delete: true }), headers: { "Content-Type": "text/plain" } });
        if (!res.ok && res.status !== 404) return false; // 404 = it wasn't online (any more)
      } catch { return false; }
      this.off();
      return true;
    },
    // Where are your other devices reading? (owner's idea, 18 Dec) Ask the open ones through the room; they
    // save their current place, which arrives here as "changed". Then fetch: a device that isn't open already
    // saved its place on leaving, and the newest place wins. Settles within `wait` ms.
    async askPlace(wait = 1500) {
      if (!code) return;
      const until = Date.now() + wait, sleep = ms => new Promise(r => setTimeout(r, ms));
      connect();
      while (!live() && Date.now() < until - 600) await sleep(40);
      if (live()) {
        let heard = false; const s = ws, prev = s.onmessage;
        s.onmessage = e => { if (e.data !== "pong" && e.data !== '{"type":"ask"}') heard = true; prev.call(s, e); };
        try { s.send("ask"); } catch {}
        while (!heard && Date.now() < until - 300) await sleep(40);
        s.onmessage = prev;
      }
      await Promise.race([this.now(), sleep(Math.max(300, until - Date.now()))]);
    },
    // Sync now; the promise settles when this round (or the one already running + a re-run) is done.
    now: () => new Promise(res => { if (!code) return res(); waiters.push(res); cycle(); }),
  };
  // Turned on, joined or turned off in another tab of this browser (e.g. the Notebook page): follow it.
  addEventListener("storage", e => {
    if (e.key !== "syncCode" && e.key !== null) return;
    const c = normalize(ls.get("syncCode"));
    if (c === code) return;
    code = c; key = null; human = ticket = null;
    st = loadState();
    disconnect();
    if (code) { setStatus("saving"); started ? (cycle(), connect()) : start(0); } else setStatus("off");
  });
  if (code) start(+(document.currentScript?.dataset.delay || 0));
})();
