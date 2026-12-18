// MKT Flash personal sync (18 Dec, owner): your Notebook, settings and "where you left"
// on all your devices, with a private sync code instead of a login.
//
// Local first: everything still lives in this browser's storage (localStorage) and works
// without sync. When sync is on, this file notices what changed here (it looks every
// 1.5 s; bookmarks and settings reach the server within ~2 s), sends just those changes,
// and every 30 s (and whenever you come back to the tab) asks the server what other
// devices changed. Per item, the newest change wins; a removed bookmark beats an older save.
//
// The code never leaves the device: the server only gets a SHA-256 fingerprint of it.
// Talks to the Worker's /sync (worker/sync.js, the archive's D1 database), never the hub.
//
// Used by index.html (green check on the book button, bookmarks, theme) and notebook.html.
(() => {
  const API = "https://api.mktflash.in/sync";
  const SETTINGS = ["theme", "view", "impOnly", "alerts", "guideSeen"]; // what follows you between devices
  const SCAN_EVERY = 1500, PULL_EVERY = 30000;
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
    for (const it of json("notebook", [])) if (it && it.id) f["nb:" + it.id] = it;
    const last = +ls.get("lastSeen") || 0;
    if (last) f.read = { lastSeen: last, seenFrom: +ls.get("seenFrom") || 0, ids: json("seenIds", []).map(x => x.startsWith("#") ? x : tag(x)) };
    return f;
  }
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

  // st = { m: server stamp seen, f: {name: {v, t}} as last agreed, p: {name: {v, t}} waiting to be sent }
  let st = json("syncState", null) || { m: 0, f: {}, p: {} };
  const save = () => ls.set("syncState", JSON.stringify(st));
  let code = normalize(ls.get("syncCode")), key = null;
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
      if (name.startsWith("nb:") ? !st.f[name] || st.f[name].v === null : !same(st.f[name]?.v, v)) {
        st.p[name] = st.f[name] = { v, t: now }; found = true;
      }
    }
    for (const [name, f] of Object.entries(st.f)) // bookmarks removed here
      if (name.startsWith("nb:") && f.v !== null && !(name in cur)) { st.p[name] = st.f[name] = { v: null, t: now }; found = true; }
    if (found) save();
    return found;
  }

  // Take in other devices' changes (newest wins) and write them to this browser's storage.
  function apply(fields) {
    const changed = { settings: [], notebook: false, read: false };
    let nb = null;
    for (const [name, r] of Object.entries(fields || {})) {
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
        changed.notebook = true;
      }
    }
    if (nb) { nb.sort((a, b) => String(b.savedAt || "").localeCompare(String(a.savedAt || ""))); ls.set("notebook", JSON.stringify(nb)); }
    if (changed.settings.length || changed.notebook || changed.read) emit({ changed });
  }

  async function talk(create) {
    key ||= await keyOf(code);
    const pending = st.p, names = Object.keys(pending);
    const res = names.length || create
      ? await fetch(API, { method: "POST", body: JSON.stringify({ k: key, since: st.m, f: pending, create: !!create }),
        keepalive: document.hidden, headers: { "Content-Type": "text/plain" } }) // keepalive: still sent while the page closes
      : await fetch(`${API}?k=${key}&since=${st.m}`, { cache: "no-store" });
    if (res.status === 404) return "not found";
    if (!res.ok) throw new Error("HTTP " + res.status);
    const a = await res.json();
    for (const n of names) if (st.p[n] === pending[n]) delete st.p[n]; // sent (unless changed again meanwhile)
    apply(a.f);
    st.m = Math.max(st.m, a.m || 0);
    save();
    return "ok";
  }
  let failures = 0;
  async function cycle(create) {
    if (!code || busy) return;
    busy = true;
    try {
      scan();
      if (Object.keys(st.p).length) setStatus("saving");
      const r = await talk(create || st.create);
      if (r === "not found") { setStatus("missing"); return; }
      if (st.create) { delete st.create; save(); } // the record exists now
      failures = 0; lastOk = Date.now();
      setStatus(Object.keys(st.p).length ? "saving" : "synced");
      if (Object.keys(st.p).length) soon(300);
    } catch {
      failures++;
      setStatus(navigator.onLine === false ? "offline" : "error");
      soon(Math.min(60000, 2000 * 2 ** failures)); // try again, slower each time
    } finally { busy = false; }
  }
  const soon = ms => { clearTimeout(timer); timer = setTimeout(() => cycle(), ms); };

  // ---- the rhythm ----
  let started = false;
  function start(delay = 0) {
    if (started || !code) return;
    started = true;
    setTimeout(() => cycle(), delay);
    setInterval(() => { if (code && !document.hidden && scan()) soon(400); }, SCAN_EVERY);
    setInterval(() => { if (code && !document.hidden) cycle(); }, PULL_EVERY);
    document.addEventListener("visibilitychange", () => { if (!code) return; if (document.hidden) { scan(); cycle(); } else cycle(); });
    addEventListener("pagehide", () => { if (code) { scan(); cycle(); } });
    addEventListener("online", () => code && cycle());
  }

  // ---- what the pages use ----
  window.MKTSync = {
    get code() { return code; },
    get status() { return status; },
    get lastOk() { return lastOk; },
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    normalize,
    tag,
    // Turn on: a new code for this device's Notebook and settings.
    async turnOn() {
      code = normalize(newCode()); key = null;
      st = { m: 0, f: {}, p: {}, create: true }; // create the record on the first successful send (even if offline now)
      ls.set("syncCode", code); save();
      setStatus("saving");
      busy = false; await cycle(true);
      start(SCAN_EVERY);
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
      if (!res.ok) return "error";
      const a = await res.json();
      code = c; key = k;
      st = { m: 0, f: {}, p: {} };
      // Their settings and reading place win; bookmarks from both devices are kept.
      const local = localFields();
      for (const [name, r] of Object.entries(a.f || {})) if (!name.startsWith("nb:") || !(name in local)) st.f[name] = { v: r.v, t: r.t - 1 };
      apply(a.f);
      st.m = a.m || 0;
      ls.set("syncCode", code); save();
      start(0);
      return "ok";
    },
    // Turn off on this device: keeps everything here, just stops syncing (other devices keep theirs).
    off() {
      code = null; key = null;
      ls.set("syncCode", null); ls.set("syncState", null);
      st = { m: 0, f: {}, p: {} };
      setStatus("off");
    },
    now: () => cycle(),
  };
  // Turned on, joined or turned off in another tab of this browser (e.g. the Notebook page): follow it.
  addEventListener("storage", e => {
    if (e.key !== "syncCode" && e.key !== null) return;
    const c = normalize(ls.get("syncCode"));
    if (c === code) return;
    code = c; key = null;
    st = json("syncState", null) || { m: 0, f: {}, p: {} };
    if (code) { setStatus("saving"); started ? cycle() : start(0); } else setStatus("off");
  });
  if (code) start(+(document.currentScript?.dataset.delay || 0));
})();
