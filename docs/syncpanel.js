// MKT Flash sync panel (owner, 18 Dec): sync is the one "login" for everything (Notebook, settings, chat), so it
// no longer lives inside the Notebook page. Every page has a cloud button (main page: next to Refresh; Notebook and chat:
// in the header). Tapping it opens this small panel right where you are: status, your code with Copy / Save as file /
// Share / QR, "I have a code", Turn off. Needs sync.js (window.MKTSync) loaded first.
//
// Page hooks:
//   any element with [data-sync-cloud]  gets data-state (off | synced | saving | offline | error | missing) and
//                                       data-nudge="1" while sync is off (the red cross; owner: on every unsynced
//                                       device); clicking it opens the panel.
//   MKTSyncPanel.open(view?, anchor?)   view "" (default) or "join"; anchor = the button to hang under.
//   window event "mktsyncpanel"         {detail: {open: bool} | {changed: true}} so pages can repaint.
//   Links: #sync=CODE (QR / file link) opens "connect this device"; #keep opens the panel when sync is on (save-your-code
//   reminders); #synchint points at the cloud for a few seconds when sync is off.
(() => {
  const S = () => window.MKTSync;
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ls = {
    get: k => { try { return localStorage.getItem(k); } catch { return null; } },
    set: k => { try { localStorage.setItem(k, "1"); } catch {} },
  };
  const fClock = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false });
  const root = location.pathname.replace(/[^/]*$/, ""); // the site's folder (pages live side by side)
  const linkFor = c => `${location.origin}${root}notebook#sync=${c}`;
  const kept = () => ls.get("syncCodeKept") === "1";
  const markKept = () => { ls.set("syncCodeKept"); S()?.now(); };
  const nudged = () => !S()?.code; // owner (18 Dec): every device without sync shows the red cross on the cloud
  const CLOUD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 18.5h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.6 9.1 4.75 4.75 0 0 0 7 18.5z"/></svg>';

  // ---- look: uses each page's colour variables (same names on all pages), with fallbacks ----
  const css = document.createElement("style");
  css.textContent = `
.sp-veil{position:fixed;inset:0;z-index:999;background:light-dark(rgba(20,22,26,.18),rgba(0,0,0,.45))}
.sp{position:fixed;z-index:1000;width:min(400px,calc(100vw - 16px));max-height:calc(100dvh - var(--sp-top,60px) - 12px);overflow:auto;
  overscroll-behavior:contain;box-sizing:border-box;padding:16px 18px 16px;border:1px solid var(--line,#e5e5e5);border-radius:14px;
  background:var(--panel,#fff);color:var(--ink,#222);box-shadow:0 14px 40px rgba(0,0,0,.22);font:14px/1.55 Inter,system-ui,sans-serif;text-align:left}
.sp[hidden],.sp-veil[hidden]{display:none}
.sp h2{margin:0 34px 2px 0;font-size:17px;letter-spacing:-.2px;line-height:1.35;display:flex;align-items:center;gap:8px}
.sp h2 svg{width:20px;height:20px;color:var(--grey,#777);flex:none}
.sp h2.on svg{color:var(--green,#2f7637)}
.sp .sp-x{position:absolute;top:10px;right:10px;width:34px;height:34px;border:0;border-radius:50%;background:none;color:var(--grey,#777);font-size:18px;cursor:pointer;line-height:1}
.sp .sp-x:hover{background:var(--chip,#f1f1f1);color:var(--ink,#222)}
.sp p{margin:6px 0 0;color:var(--grey,#666);font-size:14px;line-height:1.55}
.sp .row{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.sp .row button{font:inherit;font-size:14px;font-weight:600;min-height:38px;padding:6px 16px;border:1px solid var(--line,#ddd);border-radius:19px;background:var(--panel,#fff);color:var(--ink,#222);cursor:pointer}
.sp .row button:hover{border-color:var(--grey,#777)}
.sp .row button.main{background:var(--ink,#222);border-color:var(--ink,#222);color:var(--panel,#fff)}
.sp .row button.link{border:0;background:none;padding:6px 0;color:var(--grey,#777);font-weight:500;text-decoration:underline;min-height:0}
.sp .row a.link{padding:6px 0;color:var(--grey,#777);font-size:14px;font-weight:500}
.sp .row .link+.link{margin-left:8px}
.sp .row button.del{background:var(--red,#b83a34);border-color:var(--red,#b83a34);color:#fff}
.sp .codebox{margin-top:12px;padding:12px 14px;border:1px solid var(--line,#ddd);border-radius:12px;background:var(--chip,#f5f5f5)}
.sp .codebox small{display:block;color:var(--grey,#777);font-size:12px;font-weight:600;letter-spacing:.04em;text-transform:uppercase}
.sp .code{display:block;margin-top:4px;font:700 clamp(17px,5.4vw,21px)/1.3 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.06em;color:var(--ink,#222);user-select:all;overflow-wrap:anywhere}
.sp input{font:600 16px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.05em;text-transform:uppercase;min-height:42px;padding:6px 12px;border:1.5px solid var(--line,#ddd);border-radius:10px;background:var(--panel,#fff);color:var(--ink,#222);width:min(100%,270px);box-sizing:border-box}
.sp input:focus{outline:none;border-color:var(--ink,#222)}
.sp .msg{color:var(--ink,#222);font-weight:600}
.sp .warn{color:var(--amber,#9a6412)}
.sp .ok{color:var(--green,#2f7637)}
/* "Save this code now" (owner, 18 Dec: amber was irritating, a full red box pinched the eyes): calm card,
   normal text, only the small heading and a thin left edge in red. */
.sp .keep{margin-top:12px;padding:10px 12px 10px 14px;border:1px solid var(--line,#ddd);border-left:3px solid var(--red,#b83a34);border-radius:10px;background:var(--panel,#fff)}
.sp .keep b{display:block;color:var(--red,#b83a34);font-size:13px;font-weight:700;letter-spacing:.01em}
.sp .keep span{display:block;margin-top:2px;color:var(--ink,#222);font-size:13.5px;line-height:1.5}
.sp .keep span+span{margin-top:6px}
.sp .keep i{font-style:normal;font-weight:700}
.sp .keep .kh{color:var(--grey,#777);font-size:12.5px}
.sp .qr{margin-top:12px;display:inline-block;padding:10px;background:#fff;border-radius:10px;line-height:0}
.sp .qr img{width:180px;height:180px;image-rendering:pixelated}
.sp .human{margin-top:12px;min-height:65px;color:var(--grey,#666)}
.sp .fine{font-size:12.5px}
[data-sync-cloud].sp-point{animation:sp-pulse 1.2s ease-out 4}
@keyframes sp-pulse{0%{box-shadow:0 0 0 0 light-dark(rgba(31,111,235,.45),rgba(59,130,246,.55))}100%{box-shadow:0 0 0 12px rgba(59,130,246,0)}}
.sp-bubble{position:fixed;z-index:998;max-width:230px;padding:8px 12px;border-radius:10px;background:var(--ink,#222);color:var(--panel,#fff);font:600 13px/1.35 Inter,system-ui,sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.18);cursor:pointer}
@media(prefers-reduced-motion:reduce){[data-sync-cloud].sp-point{animation:none}}`;
  document.head.append(css);

  const veil = document.createElement("div"); veil.className = "sp-veil"; veil.hidden = true;
  const box = document.createElement("section");
  box.className = "sp"; box.id = "syncPanel"; box.hidden = true;
  box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Sync"); box.setAttribute("aria-live", "polite");
  document.body.append(veil, box);

  let view = "", note = "", joinCode = "", confirmOff = false, confirmWipe = false, anchor = null;
  const tooMany = () => "Too many new sync codes today. " + (S().checked ? "Please open this again after midnight." : "It will connect by itself after midnight.");
  const STATUS = {
    synced: () => `<span class="ok">✓ Synced</span>${S().lastOk ? " · " + esc(fClock.format(new Date(S().lastOk))) : ""}`,
    saving: () => "Saving…",
    offline: () => `<span class="msg warn">You're offline: changes will sync when you're back online.</span>`,
    error: () => `<span class="msg warn">${S().tooMany ? tooMany() : "Can't reach sync right now: trying again by itself."}</span>`,
    missing: () => `<span class="msg warn">This sync code no longer exists on the server.</span>`,
  };
  const X = `<button type="button" class="sp-x" data-do="close" aria-label="Close" title="Close">✕</button>`;

  // Cloudflare's "are you human" box (25 Dec, owner: look B, always shown), only before a NEW code is made. Its script comes from
  // Cloudflare and is loaded at that moment, never before. The box stays in place while the panel redraws.
  let boxLoading = null, boxId = null, boxUsed = false;
  function boxScript() {
    boxLoading ||= new Promise((ok, fail) => {
      const t = document.createElement("script"); t.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      t.onload = () => window.turnstile ? ok() : fail(); t.onerror = fail; document.head.append(t);
    });
    boxLoading.catch(() => { boxLoading = null; });
    return boxLoading;
  }
  function askHuman() {
    const el = $("#spHuman");
    if (el) { // already there: a refused answer needs a fresh box
      if (boxUsed && S().status === "human") { boxUsed = false; try { turnstile.reset(boxId); } catch {} }
      return;
    }
    box.innerHTML = `${X}<h2>${CLOUD}Sync across your devices</h2>
      <p>Use your Notebook, settings, chat and where you left off on your phone and laptop alike. No account needed: you get a private sync code.</p>
      <p class="msg">One quick check before we make your code:</p>
      <div class="human" id="spHuman">Loading…</div>
      <div class="row"><button type="button" class="main" data-do="again" disabled>Turning on…</button><button type="button" data-do="join">I have a code</button></div>`;
    boxUsed = false;
    boxScript().then(() => {
      const at = $("#spHuman"); if (!at || !S().human) return;
      at.textContent = "";
      const dark = (getComputedStyle(box).backgroundColor.match(/[\d.]+/g) || [255]).slice(0, 3).every(v => v < 100);
      boxId = turnstile.render(at, { sitekey: S().human, theme: dark ? "dark" : "light", size: at.clientWidth < 300 ? "compact" : "normal", action: "sync",
        "response-field": false, callback: t => { boxUsed = true; S().pass(t); } });
      place();
    }).catch(() => {
      const at = $("#spHuman"); if (!at) return;
      at.innerHTML = `<span class="warn">The check couldn't load. An ad blocker or your connection may be stopping it.</span>`;
      const b = box.querySelector('[data-do="again"]'); b.disabled = false; b.textContent = "Try again";
    });
  }

  function render() {
    const s = S();
    if (s?.human && view !== "join") return askHuman();
    if (!s) { box.innerHTML = `${X}<h2>${CLOUD}Sync</h2><p>Sync is loading…</p>`; return; }
    if (s.code && !s.human) {
      box.innerHTML = `${X}<h2 class="on">${CLOUD}Sync is on</h2>
        <p>${(STATUS[s.status] || STATUS.saving)()}</p>
        ${`<div class="keep" role="note"><b>${kept() ? "Keep this code safe" : "Save this code now"}</b><span><i>What it is:</i> your personal key to MKT Flash. There are no accounts or passwords, so this code is how we know which Notebook, settings and chat are yours.</span><span><i>How it helps:</i> enter the same code on all your devices (phone, laptop, tablet, as many as you like) and they stay in sync: save a headline or write a note on one and it shows up on the others, along with your settings and chat.</span><span><i>Why save it:</i> if you lose this device or clear your browser, this code is the only way to get it all back. We don't know who you are, so nobody can recover it for you.</span><span class="kh">Copy it, save it as a file or keep the QR somewhere private.</span></div>`}
        <div class="codebox"><small>Your sync code</small><span class="code">${esc(s.code)}</span></div>
        <div class="row"><button type="button" data-do="copy">Copy</button><button type="button" data-do="file">Save as file</button>${navigator.share ? `<button type="button" data-do="share">Share</button>` : ""}<button type="button" data-do="qr">${view === "qr" ? "Hide QR" : "Show QR"}</button></div>
        ${view === "qr" ? `<div class="qr" id="spQr">Loading…</div><p class="fine">Scan it with the other device's camera: it opens MKT Flash there and connects.</p>` : ""}
        ${note ? `<p class="msg">${esc(note)}</p>` : ""}
        <p class="fine">Your Notebook, settings, chat membership and where you left off follow you to every device with this code. To add a device: open MKT Flash there, tap the cloud at the top, then <b>I have a code</b>. Keep the code private: anyone with it can see and change your Notebook.</p>
        <div class="row"><button type="button" class="link" data-do="off">${confirmOff ? "Turn off anyway" : "Turn off sync on this device"}</button><button type="button" class="link" data-do="wipe">Delete my synced data</button><a class="link" href="${root}privacy">Privacy</a></div>
        ${confirmWipe ? `<div class="keep wipe" role="alertdialog" aria-label="Delete my synced data"><b>Delete everything saved online?</b><span>Your synced Notebook, settings and reading place are deleted from MKT Flash, and sync stops on all your devices. This can't be undone, and this code never works again.</span>
          <span>What is on each device now stays on that device.${ls.get("chatOk") === "1" ? " You also leave the chat: to come back you'd have to ask to join again." : ""}</span>
          <div class="row"><button type="button" class="del" data-do="wipeYes">Yes, delete it</button><button type="button" data-do="wipeNo">Keep it</button></div></div>` : ""}`;
      if (confirmWipe) box.querySelector(".wipe").scrollIntoView({ block: "nearest" });
      if (view === "qr") showQr(s.code);
      return;
    }
    if (view === "join") {
      box.innerHTML = `${X}<h2>${CLOUD}Connect this device</h2>
        <p>Enter the sync code from your other device (tap the cloud at the top there).</p>
        <form class="row" id="spJoin" novalidate><input id="spJoinInput" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX" aria-label="Sync code" value="${esc(joinCode)}"><button type="submit" class="main">Connect</button></form>
        ${note ? `<p class="msg warn">${esc(note)}</p>` : ""}
        <p class="fine">Your synced settings, chat membership and reading place will be used here; bookmarks from both devices are kept.</p>
        <div class="row"><button type="button" class="link" data-do="back">Back</button></div>`;
      return;
    }
    box.innerHTML = `${X}<h2>${CLOUD}Sync across your devices</h2>
      <p>Use your Notebook, settings, chat and where you left off on your phone and laptop alike. No account needed: you get a private sync code.</p>
      <div class="row"><button type="button" class="main" data-do="on">Turn on sync</button><button type="button" data-do="join">I have a code</button></div>
      ${note ? `<p class="msg">${esc(note)}</p>` : ""}
      <p class="fine"><a href="${root}privacy" style="color:inherit">Privacy: what MKT Flash keeps</a></p>`;
  }

  function place() {
    if (box.hidden) return;
    const a = anchor && anchor.isConnected ? anchor : document.querySelector("[data-sync-cloud]");
    const r = a ? a.getBoundingClientRect() : { bottom: 56, right: innerWidth - 8 };
    const top = Math.max(8, Math.min(r.bottom + 8, innerHeight - 200));
    box.style.top = top + "px";
    box.style.setProperty("--sp-top", top + "px");
    const w = box.offsetWidth;
    box.style.left = Math.max(8, Math.min(r.right - w + 6, innerWidth - w - 8)) + "px";
  }
  const tell = detail => dispatchEvent(new CustomEvent("mktsyncpanel", { detail }));
  function open(v = "", a = null) {
    if (a) anchor = a;
    view = v; note = ""; confirmOff = confirmWipe = false;
    // Deleted on another of your devices since this one was last used (docs/sync.js): said once.
    if (!S()?.code && ls.get("syncDeleted") === "1") { note = "Your synced data was deleted from one of your devices. What's on this device is still here."; try { localStorage.removeItem("syncDeleted"); } catch {} }
    render();
    box.hidden = veil.hidden = false;
    place();
    for (const c of document.querySelectorAll("[data-sync-cloud]")) c.setAttribute("aria-expanded", "true");
    (box.querySelector("button.main") || box.querySelector("[data-do=copy]") || box.querySelector(".sp-x"))?.focus({ preventScroll: true });
    tell({ open: true });
  }
  function close() {
    if (box.hidden) return;
    box.hidden = veil.hidden = true; view = ""; note = ""; confirmOff = confirmWipe = false;
    for (const c of document.querySelectorAll("[data-sync-cloud]")) c.setAttribute("aria-expanded", "false");
    tell({ open: false });
  }
  function paint() {
    const st = S()?.code && S().status !== "human" ? S().status || "saving" : "off", n = nudged() || S()?.status === "human"; // waiting for the box = not on yet
    for (const c of document.querySelectorAll("[data-sync-cloud]")) {
      c.dataset.state = st;
      if (n) c.dataset.nudge = "1"; else delete c.dataset.nudge;
      c.title = st === "off" ? "Sync is off: your Notebook, settings and chat are only on this device. Tap to turn it on."
        : { synced: "Synced across your devices: tap for your sync code", saving: "Saving…", offline: "Offline: will sync when you're back online",
            error: S()?.tooMany ? tooMany() : "Can't reach sync right now", missing: "Sync code not found" }[st] || "Sync";
    }
  }
  function changed() { paint(); tell({ changed: true }); }

  let qrLoading = null;
  function showQr(c) {
    qrLoading ||= new Promise((ok, fail) => { const t = document.createElement("script"); t.src = root + "qr.js"; t.onload = ok; t.onerror = fail; document.head.append(t); });
    qrLoading.then(() => {
      const q = qrcode(0, "M"); q.addData(linkFor(c)); q.make();
      const el = $("#spQr"); if (el) el.innerHTML = `<img alt="QR code for your sync code" src="${q.createDataURL(6, 0)}">`;
    }).catch(() => { const el = $("#spQr"); if (el) el.textContent = "Couldn't make the QR code."; });
  }

  veil.addEventListener("click", close);
  addEventListener("keydown", e => { if (e.key === "Escape" && !box.hidden) close(); });
  addEventListener("resize", place);
  document.addEventListener("click", e => {
    const c = e.target.closest("[data-sync-cloud]");
    if (!c) return;
    e.preventDefault();
    box.hidden ? open("", c) : close();
  });
  box.addEventListener("submit", async e => {
    e.preventDefault();
    const input = $("#spJoinInput"); joinCode = input.value;
    if (!S().normalize(joinCode)) { note = "That doesn't look like a sync code: 16 letters and numbers, like K7QF-2M9X-PR4T-8HZW."; return render(); }
    note = ""; e.target.querySelector("button").textContent = "Connecting…";
    const r = await S().join(joinCode);
    note = { ok: "", "not found": "No sync found for this code. Check it and try again.", offline: "You're offline. Try again when you're connected.", "bad code": "That doesn't look like a sync code.", deleted: "The synced data of this code was deleted, so it can't be used any more. Turn on sync for a new code.", error: "Sync isn't available right now. Try again in a minute." }[r] ?? "";
    if (r === "ok") { view = ""; note = "Connected: this device is now synced."; joinCode = ""; }
    render(); changed();
  });
  box.addEventListener("click", async e => {
    const b = e.target.closest("[data-do]"); if (!b) return;
    const s = S(), act = b.dataset.do;
    if (act === "close") return close();
    note = "";
    if (act === "on") { b.textContent = "Turning on…"; b.disabled = true; await s.turnOn(); view = ""; }
    else if (act === "join") view = "join";
    else if (act === "again") { $("#spHuman")?.remove(); view = ""; }
    else if (act === "back") view = "";
    else if (act === "qr") { view = view === "qr" ? "" : "qr"; if (view) markKept(); }
    else if (act === "wipe") { confirmWipe = !confirmWipe; confirmOff = false; }
    else if (act === "wipeNo") confirmWipe = false;
    else if (act === "wipeYes") {
      b.disabled = true; b.textContent = "Deleting…";
      if (await s.wipe()) { confirmWipe = false; view = ""; try { localStorage.removeItem("syncCodeKept"); } catch {} note = "Deleted. Nothing of yours is saved online any more. Your Notebook on this device is still here."; }
      else note = "Couldn't delete it just now, so everything is still there. Check your connection and try again.";
    }
    else if (act === "copy") { try { await navigator.clipboard.writeText(s.code); note = "Code copied. Keep it somewhere safe, like your notes or password app."; markKept(); } catch { note = "Couldn't copy: select the code and copy it by hand."; } }
    else if (act === "share") { try { await navigator.share({ title: "My MKT Flash sync code", text: `My MKT Flash sync code: ${s.code}`, url: linkFor(s.code) }); markKept(); } catch {} }
    else if (act === "file") {
      const text = `MKT Flash sync code\n\n${s.code}\n\nTo connect a device: open ${location.origin}${root}, tap the cloud at the top, then "I have a code".\nOr open this link on it: ${linkFor(s.code)}\n\nKeep this private: anyone with the code can see and change your Notebook.\n`;
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" })); a.download = "mktflash-sync-code.txt"; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      note = "Saved as mktflash-sync-code.txt."; markKept();
    } else if (act === "off") {
      // Warn first and show the code to save. Sync is the chat's login: off = this device leaves the chat;
      // the same code later brings chat access back (no new request).
      if (!confirmOff) {
        confirmOff = true;
        note = `Before you turn it off, save your sync code above (Copy or Save as file). Your saved headlines stay on this device.${ls.get("chatOk") === "1" ? " This also signs this device out of the chat. Enter the same code again later and you're back in the chat, no new request needed." : ""}`;
        render(); return;
      }
      confirmOff = false; s.off(); view = ""; note = "Sync is off on this device. Your other devices keep syncing.";
    }
    render(); changed();
  });

  // Links from another device or a reminder.
  function point() {
    const c = document.querySelector("[data-sync-cloud]");
    if (!c || S()?.code) return;
    c.classList.add("sp-point");
    const tip = document.createElement("span");
    tip.className = "sp-bubble"; tip.textContent = "Turn on sync here to use MKT Flash on all your devices"; tip.setAttribute("role", "note");
    document.body.append(tip);
    const r = c.getBoundingClientRect();
    tip.style.top = r.bottom + 10 + "px";
    tip.style.left = Math.max(8, Math.min(r.right - tip.offsetWidth + 6, innerWidth - tip.offsetWidth - 8)) + "px";
    const done = () => { c.classList.remove("sp-point"); tip.remove(); };
    setTimeout(done, 6000);
    tip.addEventListener("click", () => { done(); open("", c); });
    c.addEventListener("click", done, { once: true });
  }
  const h = location.hash, fromLink = (h.match(/^#sync=([\w-]+)$/) || [])[1];
  if (fromLink || h === "#keep" || h === "#synchint") history.replaceState(null, "", location.pathname + location.search);
  if (fromLink) joinCode = fromLink;

  window.MKTSyncPanel = { open, close, paint, isOpen: () => !box.hidden };
  paint();
  S()?.on(e => { paint(); if (!box.hidden && (e.status || e.changed) && !document.activeElement?.closest("#spJoin")) render(); });
  addEventListener("storage", e => { if (e.key === "syncCode" || e.key === "notebook" || e.key === "chatOk" || e.key === null) paint(); });
  addEventListener("load", () => {
    paint();
    if (fromLink && !S()?.code) open("join");
    else if (h === "#keep" && S()?.code) open("");
    else if (h === "#synchint" || (h === "#keep" && !S()?.code)) point();
  });
})();
