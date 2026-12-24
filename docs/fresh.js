// New-version dot for the side pages (PIB, Policy, Archive, Notebook, Chat) — owner, 19 Dec.
//
// The publish step (tools/stamp-versions.mjs, in publish-site.yml) writes a tiny "notice board",
// versions.json = {page: fingerprint}, and stamps each page's own fingerprint into
// <meta name="mkt-ver" data-page="pib" content="…">. This script reads the notice board (~300 bytes)
// 5 s after opening, when you come back to the tab (at most every 2 min) and every 15 min while the
// tab is in view. If this page's line differs from its own stamp, a small refresh button with a blue
// dot appears next to the light/dark switch. Nothing reloads by itself: a tap updates the page and
// puts you back where you were (same address state via window.MKTFresh.url(), same scroll position).
(() => {
  const meta = document.querySelector('meta[name="mkt-ver"]');
  const page = meta?.dataset.page, mine = meta?.content;
  const PLACE = "freshPlace:" + location.pathname;

  // ---- back from an update: the same spot as before the tap ----
  let place = null;
  try { place = JSON.parse(sessionStorage.getItem(PLACE) || "null"); sessionStorage.removeItem(PLACE); } catch {}
  if (place && Date.now() - place.t < 120e3 && place.y > 0) {
    // The page draws its content after loading data, so try a few times until it's tall enough;
    // stop as soon as the reader scrolls themselves.
    let moved = false;
    const mine = () => { moved = true; };
    addEventListener("wheel", mine, { once: true, passive: true });
    addEventListener("touchstart", mine, { once: true, passive: true });
    addEventListener("keydown", mine, { once: true });
    const tries = [300, 800, 1500, 2500, 4000];
    for (const ms of tries) setTimeout(() => {
      if (moved) return;
      if (document.documentElement.scrollHeight >= place.y + innerHeight * 0.5) scrollTo(0, place.y);
    }, ms);
  }

  if (!page) return;

  // ---- Site analytics (owner, 20 Dec; worker/stats.js): totals for the Console, nothing personal ----
  // A random anonymous device id made here (localStorage "mktDev", never synced), phone or computer, app or
  // browser, and only the NAME of the site that sent the visit. Side pages keep one sleeping connection
  // (pinged every minute) so the Console can say who's on which page now. Since Worker code 142 (owner, 20 Dec:
  // "the exact number of people live on the website") the live feed keeps one too, opened only once its first
  // headlines are on screen (≥4 s, never before them). The counter sends {"type":"viewers","n"} = different
  // browsers on the whole site; pages get it as the "mktviewers" event (window.MKTViewers = last number).
  (() => {
    if (!/^(home|archive|notebook|chat|policy|pib|mustread|signals|paper|radar)$/.test(page) || !("WebSocket" in window)) return;
    const api = window.MKT_API || "https://api.mktflash.in/";
    let dev = "", owner = false;
    try {
      dev = localStorage.getItem("mktDev") || "";
      if (!/^[0-9a-f]{32}$/.test(dev)) { dev = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, "0")).join(""); localStorage.setItem("mktDev", dev); }
      owner = !!localStorage.getItem("adminKey");
    } catch {}
    let ref = window.MKTFromNotif ? "notif" : "";
    if (!ref) try { const r = document.referrer && new URL(document.referrer); if (r && r.origin !== location.origin) ref = r.protocol.startsWith("http") ? r.origin : document.referrer.slice(0, 80); } catch {}
    const q = new URLSearchParams({ p: page, d: dev, m: matchMedia("(pointer: coarse)").matches ? "p" : "c",
      a: matchMedia("(display-mode: standalone)").matches || navigator.standalone ? "1" : "0", r: ref, o: owner ? "1" : "0" });
    // Things readers do (owner, 20 Dec: "as much analytics as possible"), counted as totals: window.MKTStat(name, extra).
    // Pages call it for headline taps, shares, bookmarks, searches, the Important/Notable switch; links out to articles
    // and app installs are seen here. Nothing is sent from the owner's devices.
    const send = path => fetch(api + path, { cache: "no-store", keepalive: true }).catch(() => {});
    window.MKTStat = (e, extra = {}) => { if (owner) return; const x = new URLSearchParams({ e, p: page, d: dev }); for (const [k, v] of Object.entries(extra)) x.set(k, String(v ?? "").slice(0, 220)); send("live/ev?" + x); };
    addEventListener("appinstalled", () => window.MKTStat("install"));
    if (page !== "home") document.addEventListener("click", e => {
      const a = e.target.closest("a[href]");
      if (a && /^https?:/.test(a.href) && new URL(a.href).origin !== location.origin && !/mktflash\.in|x\.com\/(intent|Vedansh)/.test(a.href)) window.MKTStat("out");
    }, true);
    let ws = null, tries = 0, first = !window.MKTPane?.auto /* chat panel that opened by itself: not a new "page opened" */, timer = 0, ready = page !== "home"; // home: not before its headlines
    const open = () => {
      clearTimeout(timer);
      if (!ready) return;
      if (ws && ws.readyState <= 1) return;
      try { ws = new WebSocket(api.replace(/^http/, "ws") + "live/ws?" + q + (first ? "&h=1" : "")); } catch { return; }
      ws.onopen = () => { first = false; tries = 0; };
      ws.onmessage = e => {
        let m; try { m = JSON.parse(e.data); } catch { return; } // "pong" answers to our pings
        if (m && m.type === "viewers" && m.n >= 0) { window.MKTViewers = m.n; dispatchEvent(new CustomEvent("mktviewers", { detail: m.n })); }
      };
      ws.onclose = () => { ws = null; if (!document.hidden && tries < 8) timer = setTimeout(open, Math.min(300e3, 5e3 * 2 ** tries++)); };
    };
    if (page === "home") {
      // Headlines first: the connection (and this open's "page opened" note, with how long the headlines took) waits
      // for the first headlines on screen, at least 4 s, at most 30 s.
      let waited = 0;
      const go = () => {
        if (!window.MKTFirstAt && (waited += 1000) < 30000) return setTimeout(go, 1000);
        if (window.MKTFirstAt) q.set("t", String(Math.round(window.MKTFirstAt)));
        ready = true; open();
      };
      setTimeout(go, 4000);
    } else setTimeout(open, 1500);
    setInterval(() => { if (ws && ws.readyState === 1) ws.send("ping"); }, 60e3);
    document.addEventListener("visibilitychange", () => { if (document.hidden) return; if (ws && ws.readyState === 1) ws.send("ping"); else { tries = 0; open(); } });
    addEventListener("pagehide", () => { try { ws && ws.close(1000); } catch {} ws = null; });
    addEventListener("pageshow", e => { if (e.persisted) { tries = 0; open(); } });
  })();

  const stamped = mine && mine !== "dev"; // a local copy isn't stamped: no dot (force updates still work)

  // ---- Force update (owner, 19 Dec): the owner orders every open copy of a page (or all pages) to update ----
  // Orders come from GET /force ({f: {page: time}, now}) at the same moments as the dot check, and on the main
  // page also live over its connection (MKTForce.order). A copy opened after the order is already new: it only
  // notes the order. Each order is obeyed once per device (localStorage "forceDone:<page>"), after a random
  // 0-30 s wait (1,000 readers don't all reload in the same second) and never while someone is typing.
  const API = window.MKT_API || "https://api.mktflash.in/";
  const DONE = "forceDone:" + page, opened = performance.timeOrigin || Date.now();
  const doneUpTo = () => { try { return +localStorage.getItem(DONE) || 0; } catch { return 0; } };
  const markDone = t => { try { localStorage.setItem(DONE, String(t)); } catch {} };
  let lastKey = 0, forcing = 0;
  addEventListener("keydown", () => { lastKey = Date.now(); }, true);
  addEventListener("input", () => { lastKey = Date.now(); }, true);
  function order(p, t, openedServer) {
    if ((p !== "all" && p !== page) || !(t > 0) || forcing || t <= doneUpTo()) return;
    markDone(t);
    if (openedServer && t <= openedServer) return; // opened after the order: already the newest version
    forcing = Date.now();
    setTimeout(go, Math.random() * 30e3);
  }
  function go() {
    const el = document.activeElement;
    const writing = el && (el.isContentEditable || /^(TEXTAREA|INPUT)$/.test(el.tagName)) && el.value;
    // Typing now, or a half-written message/note: wait (a written text waits up to 3 minutes).
    if (Date.now() - lastKey < 8000 || (writing && Date.now() - forcing < 180e3)) return setTimeout(go, 3000);
    const f = window.MKTFresh?.force;
    if (f) f(); else update(null);
  }
  window.MKTForce = { order: (p, t) => order(p, +t, 0) };
  async function checkForce() {
    try {
      const r = await fetch(API + "force", { cache: "no-store" });
      if (!r.ok) return;
      const d = await r.json(), skew = (+d.now || Date.now()) - Date.now(), f = d.f || {};
      for (const p of ["all", page]) order(p, +f[p] || 0, opened + skew);
    } catch {}
  }

  let last = 0, shown = false;
  async function check() {
    last = Date.now();
    checkForce();
    if (shown || !stamped || page === "home") return; // the main page has its own dot
    try {
      const r = await fetch("versions.json", { cache: "no-store" });
      if (!r.ok) return;
      const v = (await r.json())[page];
      if (v && v !== mine) show();
    } catch {}
  }

  function show() {
    if (shown) return;
    const theme = document.getElementById("themeBtn");
    if (!theme) return;
    shown = true;
    const st = document.createElement("style");
    st.textContent = `.mkt-upd{position:relative;flex:none;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0}
.mkt-upd svg{width:17px;height:17px}
.mkt-upd i{position:absolute;top:3px;right:3px;width:9px;height:9px;border-radius:50%;background:#2f7de1;box-shadow:0 0 0 2px var(--mkt-upd-ring,#fff)}
.mkt-upd.spin svg{animation:mktupd .8s linear infinite}
@keyframes mktupd{to{transform:rotate(360deg)}}`;
    document.head.appendChild(st);
    const b = document.createElement("button");
    b.type = "button";
    b.className = "mkt-upd " + theme.className.replace(/\bon\b/g, "");
    b.title = "A newer version of this page is ready: tap to update";
    b.setAttribute("aria-label", b.title);
    b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg><i></i>';
    // Look like the light/dark switch next to it (same size, border, colours), whatever the page styled it with.
    const cs = getComputedStyle(theme);
    for (const k of ["width", "height", "borderTop", "borderRight", "borderBottom", "borderLeft", "borderRadius", "backgroundColor", "color"])
      b.style[k] = cs[k];
    b.style.setProperty("--mkt-upd-ring", cs.backgroundColor === "rgba(0, 0, 0, 0)" ? getComputedStyle(document.body).backgroundColor : cs.backgroundColor);
    b.addEventListener("click", update);
    // The switch carries the "push to the right" margin; the new button takes it over.
    if (cs.marginLeft !== "0px") { b.style.marginLeft = cs.marginLeft === "auto" || parseFloat(cs.marginLeft) > 24 ? "auto" : cs.marginLeft; theme.style.marginLeft = "0"; }
    theme.before(b);
    // Narrow phones: keep the header on one line ("← Live feed" becomes "← Live", then a smaller gap).
    const head = b.parentElement, back = head.querySelector("a.back");
    if (back) back.style.whiteSpace = "nowrap";
    const brand = head.firstElementChild;
    const tight = () => head.scrollWidth > head.clientWidth + 1 || (back && back.offsetHeight > 44) || (brand && brand !== b && [brand, ...brand.querySelectorAll("*")].some(e => e.scrollWidth > e.clientWidth + 1));
    if (tight() && back && /Live feed/.test(back.textContent)) for (const n of back.childNodes) if (n.nodeType === 3) n.textContent = n.textContent.replace("Live feed", "Live");
    if (tight()) head.style.gap = "8px";
  }

  async function update(e) {
    const b = e?.currentTarget;
    b?.classList.add("spin");
    try { sessionStorage.setItem(PLACE, JSON.stringify({ y: Math.round(scrollY), t: Date.now() })); } catch {}
    // Fetch the newest page and its own scripts past the browser's 10-minute copy (at most 3 s, then reload anyway).
    const urls = [location.pathname, ...[...document.scripts].map(s => s.src).filter(s => s && new URL(s).origin === location.origin)];
    const prep = Promise.all([
      ...urls.map(u => fetch(u, { cache: "reload" }).catch(() => {})),
      ("serviceWorker" in navigator ? navigator.serviceWorker.getRegistration().then(r => r && r.update()) : null),
    ]).catch(() => {});
    await Promise.race([prep, new Promise(r => setTimeout(r, 3000))]);
    let to = null;
    try { to = window.MKTFresh?.url?.(); } catch {}
    if (to && to !== location.pathname + location.search + location.hash) location.href = to; else location.reload();
  }

  setTimeout(check, 5000);
  setInterval(() => { if (!document.hidden) check(); }, 15 * 60e3);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - last > 2 * 60e3) check(); });
})();
