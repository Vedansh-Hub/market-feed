// The page menu (owner, 22 Dec: "I have to toggle between pages many times, feels inefficient"; he picked the looks).
//  - Computers and tablets (≥821 px): the live feed's icon row in the header of every other page, one click to any page.
//  - Phones and narrow windows: a round button at the bottom, in the exact middle of every page (owner, 22 Dec evening:
//    in the corner it sat over share and bookmark and people pressed them by mistake; anything in between looked awkward);
//    it opens the list of pages. The ↑ sits beside it. It slides away while scrolling down, back on scrolling up. On Chat it sits in the header instead:
//    the message box is in that corner.
// Side pages load it right after their </header> (not deferred, so the row is there from the first paint) and their
// "← Live feed" link hides; if this file ever fails to load, that link is still there. The live feed loads it too, for
// phones only (≤600 px, in place of its old bottom bar): its own icons stay the masters there, the menu copies their
// badges and passes taps on to them. New page = one line in PAGES and its name in PHONE (+ its tile on the live feed).
(() => {
  if (window.MKTPane) return; // the chat beside the live feed: the feed's own icons are right above it
  const S = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  // One red piece in every icon, like Chat's bolt and Radar's wedge (owner, 22 Dec, set A): .rd = filled, .rl = a red stroke.
  // The same icons are in index.html, radar.html, radar-teaser.js (+ Notebook's empty list, Signals' and Insights' titles): change together.
  // [page (mkt-ver), address, name, icon, the live feed's own button], in the order of the icon row (owner, 22 Dec;
  // the live feed's own icons follow the same order)
  const PAGES = [
    ["home", "./", "Live", '<path class="rd" d="M13 2 4 14h7l-1 8 9-12h-7z" fill="#c0392f" stroke="none"/><path d="M13 2 4 14h7l-1 8 9-12h-7z"/>', ""],
    ["archive", "archive", "Archive", '<rect x="2.5" y="4" width="19" height="4.5" rx="1"/><path d="M4.5 8.5V19a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5V8.5"/><rect class="rd" x="8.2" y="11.4" width="7.6" height="4.4" rx="1" fill="#c0392f" stroke="none"/>', "archiveBtn"],
    ["notebook", "notebook", "Notebook", '<path d="M4 19.5V5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2v0a2 2 0 0 0 2 2h13"/><path class="rd" d="M10.4 3.9h5v8.3l-2.5-2-2.5 2z" fill="#c0392f" stroke="none"/>', "notebookBtn"],
    ["policy", "policy", "Policy", '<path d="M3 21h18"/><path d="M4 10h16"/><path d="M12 3 4 7.5V10h16V7.5z"/><path d="M6.5 10v8M10.5 10v8M13.5 10v8M17.5 10v8"/><path d="M4 18h16"/><path class="rd" d="M12 4.1 5 8.1V9h14v-.9z" fill="#c0392f" stroke="none"/>', "policyBtn"],
    ["pib", "pib", "PIB", '<path d="M4 4h12v15a1.5 1.5 0 0 0 1.5 1.5H6A2 2 0 0 1 4 18.5z"/><path d="M16 8h3.5v11a1.5 1.5 0 0 1-3 0"/><path class="rd" d="M6.7 7h6.6v4.6H6.7z" fill="#c0392f" stroke="none"/><path d="M7.5 14.6h5"/>', "pibBtn"],
    ["mustread", "mustread", "Insights", '<path d="M4 10h12v4.5a5.5 5.5 0 0 1-5.5 5.5h-1A5.5 5.5 0 0 1 4 14.5z"/><path d="M16 11.5h1.3a2.5 2.5 0 0 1 0 5H16"/><path class="rd" d="M6.2 12.2h7.6v2.3a3.3 3.3 0 0 1-3.3 3.3h-1a3.3 3.3 0 0 1-3.3-3.3z" fill="#c0392f" stroke="none"/><path class="wst" d="M8.2 3.5c-.7.9.7 1.6 0 2.6"/><path class="wst" d="M11.8 3.5c-.7.9.7 1.6 0 2.6"/>', "readsBtn"],
    ["signals", "signals", "Signals", '<path class="wln" d="M2 12h4l2.5-6 4 12 3-9 2 3H22"/><path class="wln rl" d="M8.5 6l4 12" stroke="#c0392f" stroke-width="2.8"/>', "signalsBtn"],
    // For everyone since 22 Dec (owner): readers get the teaser there (radar-teaser.js), admin devices the real page
    ["radar", "radar", "Radar", '<path d="M12 12V4.6A7.4 7.4 0 0 1 18.95 9.47z" fill="#c0392f" stroke="none"/><circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/>', "radarBtn"],
    ["chat", "chat", "Chat", '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M13 5.8 9.5 11h3l-1.2 4.2L15 10h-3z" fill="#c0392f" stroke="none"/>', "chatBtn"],
  ];
  // Icon row: a space with a thin line before these = Live | Archive Notebook | the rest (owner, 22 Dec)
  const GROUPS = ["archive", "policy"];
  // The live feed on phones already has these two at the top, so its list leaves them out (owner, 22 Dec)
  const ON_TOP = ["archive", "notebook"];
  // Phones keep the order they had before the menu (filter row, then the old bottom bar; owner, 22 Dec)
  const PHONE = ["home", "archive", "notebook", "signals", "policy", "pib", "mustread", "radar", "chat"].filter(id => PAGES.some(p => p[0] === id)); // Radar, then Chat last, as in the icon row (owner, 22 Dec)
  const page = document.querySelector('meta[name="mkt-ver"]')?.dataset.page || "", home = page === "home", chat = page === "chat";
  const inHead = chat;     // phones: button in the header, the bottom corner is taken there
  const html = document.documentElement, head = document.querySelector("header");
  if (!head || !PAGES.some(p => p[0] === page)) return;
  const store = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const small = matchMedia(home ? "(max-width:600px)" : "(max-width:820px)");

  const css = document.createElement("style");
  css.textContent = `
.pg-mrow,.pg-mbtn,.pg-mlist{--mp:var(--card,var(--panel));--mg:var(--grey,var(--mute));--mr:light-dark(#17181b,#fff);--mh:light-dark(rgba(60,50,40,.07),rgba(255,255,255,.08));font-family:Inter,system-ui,sans-serif}
.pg-mi{display:flex;align-items:center;color:var(--ink);text-decoration:none;position:relative;border-radius:10px;-webkit-tap-highlight-color:transparent}
.pg-mi .pg-mic{position:relative;flex:none;width:21px;height:21px}.pg-mi svg{display:block;width:21px;height:21px}
/* The open page: bright icon and name + a short red line, under it in the row, at its left in the phone list (owner, 22 Dec: the red tint looked bad in the dark) */
.pg-mi[aria-current],.pg-mi[aria-current] .pg-mn{color:var(--mr)}.pg-mi[aria-current] .pg-mn{font-weight:750}
.pg-mi[aria-current]::after{content:"";position:absolute;background:#c0392f;border-radius:3px}
.pg-mrow .pg-mi[aria-current]::after{left:50%;width:26px;margin-left:-13px;bottom:-5px;height:3px}
.pg-mlist .pg-mi[aria-current]::after{left:0;top:12px;bottom:12px;width:3px}
.pg-mi:focus-visible,.pg-mbtn:focus-visible{outline:2px solid light-dark(#1f6feb,#3b82f6);outline-offset:2px}
@media(hover:hover){.pg-mi:not([aria-current]):hover{background:var(--mh)}}
.pg-mb{position:absolute;top:-3px;right:-5px;width:9px;height:9px;border-radius:50%;background:light-dark(#1f6feb,#3b82f6)}
.pg-mb.n{top:-7px;right:auto;left:12px;width:auto;min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:var(--ink);color:var(--mp);font:700 10.5px/18px Inter,system-ui,sans-serif;text-align:center}
.pg-mb[hidden],.pg-mrow[hidden],.pg-mbtn[hidden],.pg-mlist[hidden],.pg-mveil2[hidden]{display:none}
.pg-mrow{display:flex;flex:0 1 692px;min-width:0;gap:2px;margin:-4px auto}
.pg-ms{flex:0 12 39px;min-width:5px;align-self:center;height:26px;background:linear-gradient(var(--line,#8885),var(--line,#8885)) center/1px 100% no-repeat}
.pg-mrow .pg-mi{flex:0 1 66px;min-width:0;flex-direction:column;gap:3px;padding:5px 4px 4px}
.pg-mrow .pg-mn{font-size:11px;line-height:1.1;font-weight:600;color:var(--mg);white-space:nowrap}
.pg-mbtn{all:unset;box-sizing:border-box;position:fixed;right:calc(50% - 26px);bottom:max(16px,env(safe-area-inset-bottom));z-index:13;width:52px;height:52px;border-radius:50%;display:grid;place-items:center;cursor:pointer;background:light-dark(#24262a,#e4e6e9);color:light-dark(#fff,#1b1d20);box-shadow:0 6px 20px rgba(0,0,0,.28);transition:transform .22s ease,opacity .22s,border-radius .2s;-webkit-tap-highlight-color:transparent}
.pg-mbtn svg{width:23px;height:23px}.pg-mbtn .x,.pg-mbtn[aria-expanded=true] .g{display:none}.pg-mbtn[aria-expanded=true] .x{display:block}
.pg-mbtn>.pg-mb{top:1px;right:1px;width:13px;height:13px;border:2px solid light-dark(#fff,#171a1e)}
.pg-mbtn.away{transform:translateY(90px);opacity:0;pointer-events:none}
.pg-mbtn[aria-expanded=true]{z-index:91}
.pg-mbtn.top{position:relative;right:auto;bottom:auto;z-index:auto;flex:none;width:38px;height:38px;box-shadow:none}
.pg-mbtn.top svg{width:18px;height:18px}.pg-mbtn.top>.pg-mb{top:-2px;right:-2px}
.pg-mveil2{position:fixed;inset:0;z-index:89;background:rgba(18,18,20,.34)}
.pg-mlist{position:fixed;right:calc(50% - 93px);bottom:calc(max(16px,env(safe-area-inset-bottom)) + 62px);z-index:90;box-sizing:border-box;width:186px;max-height:calc(100dvh - 100px);overflow-y:auto;overscroll-behavior:contain;padding:8px;border-radius:18px;background:var(--mp);box-shadow:0 14px 40px rgba(0,0,0,.28);transform-origin:50% 100%;animation:pg-mpop .14s ease-out}
.pg-mlist.top{right:14px;bottom:auto;top:62px;transform-origin:100% 0}
.pg-mlist .pg-mi{gap:15px;min-height:47px;padding:0 14px}.pg-mlist .pg-mn{font-size:15px;font-weight:600}
@keyframes pg-mpop{from{opacity:0;transform:scale(.94)}}
.pg-mwake .wln{stroke-dasharray:48;animation:pg-mln 1.6s linear 3}.pg-mwake .wst{animation:pg-mst 1.6s ease-in-out 3}
.pg-mi .rl{--o:10.5px}
@keyframes pg-mln{from{stroke-dashoffset:calc(48px + var(--o,0px))}60%,to{stroke-dashoffset:var(--o,0px)}}
@keyframes pg-mst{0%{opacity:0;transform:translateY(3px)}40%{opacity:1}100%{opacity:0;transform:translateY(-3px)}}
html.mmenu header>.brand,html.mmenu header>.adm{flex:none}
.pg-con{position:relative;box-sizing:border-box;flex:none;width:38px;height:38px;display:grid;place-items:center;border:1px solid var(--line);border-radius:50%;color:var(--ink);text-decoration:none;-webkit-tap-highlight-color:transparent}
.pg-con[hidden]{display:none}@media(max-width:345px){html.mcon:has(.mkt-upd) .pg-con{display:none}} /* 320 px: no room beside an update button */
.pg-con svg{display:block;width:20px;height:20px}
.pg-con:focus-visible{outline:2px solid light-dark(#1f6feb,#3b82f6);outline-offset:2px}
@media(hover:hover){.pg-con:hover{background:light-dark(rgba(60,50,40,.07),rgba(255,255,255,.08))}}
.pg-con b{position:absolute;top:-6px;right:-6px;min-width:18px;height:18px;padding:0 5px;box-sizing:border-box;border-radius:9px;background:light-dark(#1f6feb,#3b82f6);color:#fff;font:700 10.5px/18px Inter,system-ui,sans-serif;text-align:center}.pg-con b:empty{display:none}
html.mmenu header>a.back:not(.adm){display:none}
/* The row stands in exactly the same place on every page (owner, 22 Dec: it moved a few pixels from page to page): centred on the header whatever
   sits at its right end, every header 63 px high and 4 px down (pages without the red top line get 4 px), room for the
   scrollbar always kept, and pinned to the top while scrolling (owner, 22 Dec evening): --pgh = its visible height, 0 on phones; anything
   else that sticks to the top of a page starts below it (top:var(--pgh,0px)), and jumps stop below it (scroll-padding); narrower pages (Chat) get a full-width header too */
@media(min-width:821px){html.mmenu{scrollbar-gutter:stable}
html.mmenu{--pgh:63px}html.mmenu:not(.mchat){scroll-padding-top:var(--pgh)}
html.mmenu header{position:sticky;top:0;z-index:12;background:var(--pgbar,var(--panel));box-sizing:border-box;height:63px;margin:0 min(0px,(100% - min(1240px,100vw))/2)}html.mflat header{top:-4px;height:67px;padding-top:16px}
html.mmenu header>.brand{margin-right:auto}
html.mmenu .pg-mrow{position:absolute;left:max(175px,50% - 346px);width:min(692px,100% - 175px - var(--mroom,122px));margin:0}
/* Console shield (admin devices): the row leaves room for one more button at the right end */
html.mcon{--mroom:150px}html.mcon header{gap:8px}html.mcon:has(.mkt-upd){--mroom:196px}
/* Chat beside a side page (owner, 24 Dec: "when chat is on on any page, we go to full screen"): full width only while it's open. The chat
   stands up to the very top, as beside the live feed (owner, same day); the header shares the page's narrower width, and every page icon
   stays in it, only Chat's own is away (it has its ✕). */
html.pgchat body .wrap{max-width:none;padding-right:var(--cpw)}html.pgchat body header{margin:0}
html.pgchat .pg-mrow{left:max(170px,50% - 313px);width:min(626px,100% - 170px - var(--mroom,122px))}html.pgchat .pg-mrow [data-m="chat"]{display:none}
html.pgtight .pg-mrow{gap:0}html.pgtight .pg-mrow .pg-mi{padding-left:0;padding-right:0}
html.pgchat :is(.item h3,.item p,.item .aisum,.kv .v){max-width:1100px}
html.pgchat body :is(#toast,.toast,.devpill){left:calc(50% - var(--cpw)/2)}
html.pgchat body #toTop{right:calc(var(--cpw) + 20px)}html.pgchat body .fab{right:calc(var(--cpw) + 18px)}
.pg-chat{position:fixed;z-index:11;top:var(--cpt,4px);right:0;bottom:0;width:var(--cpw);background:var(--panel);border-left:1px solid var(--line);color:var(--grey);font-size:13.5px}
.pg-chat>span{position:absolute;inset:0;display:grid;place-items:center;animation:pgwait .2s .6s both}@keyframes pgwait{from{opacity:0}}.pg-chat iframe{position:relative;display:block;width:100%;height:100%;border:0}.pg-chat.drag iframe{pointer-events:none}
.pg-chat>i{position:absolute;z-index:1;left:-6px;top:0;bottom:0;width:11px;cursor:col-resize;touch-action:none}
.pg-chat>i::after{content:"";position:absolute;left:4px;top:calc(50% - 20px);width:3px;height:40px;border-radius:2px;background:var(--grey);opacity:.4}.pg-chat>i:is(:hover,:focus-visible)::after{opacity:1}
@media print{.pg-chat{display:none}}
html.mmenu:not(.mflat) header::before{content:"";position:absolute;left:0;right:0;top:-4px;height:4px;background:var(--red)}}
@media(min-width:821px) and (max-width:1130px){html.mchat header>.adm{display:none!important}} /* no room beside the row; the Console is one tap from the live feed */
html.mfab:not(.mhome) :is(#toast,.toast){bottom:calc(max(24px,env(safe-area-inset-bottom)) + var(--mfh,0px))}
/* ↑ stands straight above the menu button and joins it into one shape (owner, 24 Dec, draft B); both work as before: the menu button slides
   away while reading down and ↑ stays, so ↑ alone is a full circle in the same place. */
html.mfab body #toTop{right:calc(50% - 26px);bottom:calc(max(16px,env(safe-area-inset-bottom)) + 52px);width:52px;height:52px;border:0;background:light-dark(#24262a,#e4e6e9);color:light-dark(#fff,#1b1d20);transition:opacity .2s,transform .2s,border-radius .2s}
html.mfab body #toTop .dot{border-color:light-dark(#24262a,#e4e6e9)}
html.mfab:has(.pg-mbtn:not(.away):not([aria-expanded=true])) body #toTop{border-radius:26px 26px 0 0;box-shadow:inset 0 -1px light-dark(#4d5057,#b6bac0)}
html.mfab:has(.pg-mbtn[aria-expanded=true]) body #toTop{opacity:0;pointer-events:none}
html.mfab:has(#toTop:not([hidden])) .pg-mbtn:not(.away):not([aria-expanded=true]){border-radius:0 0 26px 26px}
html.mfab:has(#toTop:not([hidden])) .pg-mbtn>.pg-mb{top:7px;right:7px;border-color:light-dark(#24262a,#e4e6e9)}
html.mfab:has(#toTop:not([hidden])) body :is(#toast,.toast){bottom:calc(max(16px,env(safe-area-inset-bottom)) + 116px)} /* toasts sit above both */
@media(max-width:600px){html.mtop header{padding:10px 12px}}
@media(prefers-reduced-motion:reduce){html.mfab body #toTop,.pg-mbtn,.pg-mlist,.pg-mwake .wln,.pg-mwake .wst{transition:none;animation:none}}`;
  document.head.append(css);

  // ---- what's new: the same two signs as on the live feed (PIB brief waiting, unread chat messages) ----
  let pibDay = "", chatN = 0, chatDot = false;
  const wake = new Set();                       // phones: icons that should move the next time the list opens
  const item = ([id, url, name, icon]) => `<a class="pg-mi" href="${url}" data-m="${id}"${id === page ? ' aria-current="page"' : ""}><span class="pg-mic">${S(icon)}<i class="pg-mb" hidden></i></span><span class="pg-mn">${name}</span></a>`;
  function paint() {
    if (home) {                                 // the live feed keeps the count itself: copy its badges
      const on = q => { const e = document.querySelector(q); return !!e && !e.hidden; };
      pibDay = on("#pibBtn .rdot") ? "x" : "";
      chatN = on("#chatBtn .cnum") ? document.querySelector("#chatBtn .cnum").textContent : 0;
      chatDot = on("#chatBtn .cdot") || on("#chatBtn .cadm");
    }
    for (const a of document.querySelectorAll('.pg-mi[data-m="pib"],.pg-mi[data-m="chat"]')) {
      const b = a.querySelector(".pg-mb"), isChat = a.dataset.m === "chat", n = isChat ? chatN : 0;
      b.hidden = a.dataset.m === page || (isChat && side) || !(isChat ? n || chatDot : pibDay);
      b.classList.toggle("n", !!n); b.textContent = n || "";
      if (!isChat && !home) a.href = pibDay && page !== "pib" ? `pib?d=${pibDay}#brief` : "pib";
    }
    if (btn) btn.querySelector(".pg-mb").hidden = !((pibDay && page !== "pib") || ((chatN || chatDot) && !chat));
  }

  // ---- computers: the icon row ----
  let row = null;
  if (!home) {
    row = document.createElement("nav");
    row.className = "pg-mrow"; row.setAttribute("aria-label", "Pages"); row.innerHTML = PAGES.map(p => (GROUPS.includes(p[0]) ? '<i class="pg-ms" aria-hidden="true"></i>' : "") + item(p)).join("");
    head.querySelector(".brand").after(row);
    html.classList.add("mmenu"); html.classList.toggle("mchat", chat);
    html.classList.toggle("mflat", !parseFloat(getComputedStyle(head.parentElement).borderTopWidth));
  } else html.classList.add("mhome");

  // ---- the Console shield, last in the header of every side page (owner, 25 Dec); the live feed has its own. Only on devices
  // where the Console was unlocked: the master key is kept there and never syncs. Chat puts its waiting join requests on it. ----
  if (!home) {
    const con = document.createElement("a");
    con.className = "pg-con"; con.href = "console"; con.title = "Console"; con.setAttribute("aria-label", "Console");
    con.innerHTML = S('<path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6z"/><path d="M13 7.5 9.8 12.4h2.6l-1.2 4.1 3.3-5h-2.6z" fill="#c0392f" stroke="#c0392f" stroke-width="1"/>') + "<b></b>";
    // As on the live feed: beside the page on a computer, in the same view on a phone or in the installed app
    if (!matchMedia("(display-mode: standalone), (pointer: coarse)").matches) { con.target = "_blank"; con.rel = "noopener"; }
    head.append(con);
    const mark = () => { const k = !!store("adminKey"); con.hidden = !k; html.classList.toggle("mcon", k); };
    mark(); addEventListener("pageshow", mark); addEventListener("storage", e => { if (e.key === "adminKey" || e.key === null) mark(); });
  }

  // ---- computers: chat beside the page (the live feed has its own, in index.html; the same device settings "chatPane" = open,
  // "chatPaneW" = width, so an open chat stays open from page to page until you close it) ----
  let btn = null, side = null;                              // its panel while open
  if (!home && !chat && page !== "radar") { // Radar always has the whole page (owner, 24 Dec); its Chat icon opens the Chat page, an open panel is back on the next page
    const wide = matchMedia("(min-width:1001px)"), save = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
    const width = () => { const w = html.clientWidth, most = Math.max(480, Math.min(640, w * .4)); // the page keeps at least 721 px
      return Math.round(Math.min(most, w - 721, Math.max(300, +store("chatPaneW") || Math.min(480, Math.max(360, w * .26))))); };
    // The page's own "little room" rules (@media … 721-1300 px) look at the window; beside the chat the page has less, so they count from there.
    const own = [];
    function rules(by) {
      if (by) for (const st of document.querySelectorAll("style")) if (st !== css) (function walk(list) {
        for (const x of list) if (x.media) { if (/width:\s*\d/.test(x.media.mediaText) && !own.some(o => o[0] === x.media)) own.push([x.media, x.media.mediaText, ""]); walk(x.cssRules); }
      })(st.sheet?.cssRules || []);
      for (const o of own) { const t = o[1].replace(/(width:\s*)([\d.]+)px/g, (m, a, n) => n > 720 && n < 1300 ? a + (+n + by) + "px" : m); if (t !== (o[2] || o[1])) o[0].mediaText = o[2] = t; }
    }
    const lay = () => { const w = side ? width() : 0; html.classList.toggle("pgtight", w > 0 && html.clientWidth - w < 860); if (side) html.style.setProperty("--cpw", w + "px"); rules(w); };
    const top = () => side && html.style.setProperty("--cpt", (html.classList.contains("mflat") ? 0 : Math.max(0, 4 - scrollY)) + "px"); // under the thin red line on top, which scrolls away
    const still = change => {                   // what you're reading stays where it is
      const stuck = e => { for (; e && e !== html; e = e.parentElement) if (/sticky|fixed/.test(getComputedStyle(e).position)) return true; }; // pinned headings don't scroll
      let el = null;
      for (let y = innerHeight / 4; scrollY > 5 && !el && y < innerHeight; y += 40) el = document.elementsFromPoint(Math.min(300, innerWidth / 4), y).find(e => e.closest(".wrap") && e.clientHeight < innerHeight / 2 && e.textContent.trim().length > 12 && !stuck(e));
      const y = el && el.getBoundingClientRect().top;
      html.style.overflowAnchor = "none";       // or the browser would correct it a second time
      const text = el?.textContent, kind = el?.tagName;
      change(); dispatchEvent(new Event("resize")); // charts and lists that measure themselves (Policy draws its list again)
      if (el && !el.isConnected) el = [...document.querySelectorAll(kind)].find(e => e.textContent === text && e.getClientRects().length && !stuck(e));
      if (el) scrollBy(0, el.getBoundingClientRect().top - y);
      setTimeout(() => { html.style.overflowAnchor = ""; }, 100);
    };
    const api = window.MKTChatPane = { draft: "", auto: false, mode: "", close: () => { save("chatPane", "0"); set(false); row.querySelector('[data-m="chat"]').focus({ preventScroll: true }); },
      full: () => { location.href = "chat"; }, has: () => false, show: () => false, toggle() {}, typing() {}, drag() {}, ready() {}, toNews() {} };
    let hash = "";                            // Share → Chat: what the chat opens with
    function load(auto) {
      if (!side) return;
      let copy = null; try { copy = sessionStorage.getItem("chatCopy"); } catch {}
      if (auto && copy && document.readyState === "loading") return document.addEventListener("DOMContentLoaded", () => load(true), { once: true }); // was open on the page before: back at once
      if (auto && !copy && document.readyState !== "complete") return addEventListener("load", () => setTimeout(load, 300, true), { once: true }); // the page itself first
      if (side.querySelector("iframe")) return;
      api.auto = !!auto;
      const f = document.createElement("iframe"); f.id = "chatFrame"; f.title = "Chat"; f.src = "chat" + hash; hash = ""; side.append(f);
    }
    function set(on, auto) {
      if (on === !!side) return;
      still(() => {
        if (on) {
          side = document.createElement("aside"); side.className = "pg-chat"; side.setAttribute("aria-label", "Chat");
          side.innerHTML = '<span>Opening the chat…</span><i role="separator" aria-orientation="vertical" aria-label="Chat width" tabindex="0"></i>';
          const grip = side.querySelector("i"), to = w => { save("chatPaneW", String(Math.round(w))); lay(); };
          grip.addEventListener("pointerdown", e => { e.preventDefault(); grip.setPointerCapture(e.pointerId); side.classList.add("drag"); });
          grip.addEventListener("pointermove", e => { if (side?.classList.contains("drag")) to(side.getBoundingClientRect().right - e.clientX); });
          for (const t of ["pointerup", "pointercancel"]) grip.addEventListener(t, () => { side?.classList.remove("drag"); dispatchEvent(new Event("resize")); });
          grip.addEventListener("keydown", e => { const d = { ArrowLeft: 20, ArrowRight: -20 }[e.key]; if (d) { e.preventDefault(); to(side.offsetWidth + d); } });
          document.body.append(side);
        } else { try { api.draft = side.querySelector("iframe")?.contentWindow.MKTDraft?.() || ""; } catch {} side.remove(); side = null; }
        html.classList.toggle("pgchat", on); lay(); top();
      });
      row.querySelector('[data-m="chat"]').setAttribute("aria-expanded", String(on)); paint();
      if (on) load(auto);
    }
    row.querySelector('[data-m="chat"]').addEventListener("click", e => {
      if (!wide.matches || e.ctrlKey || e.metaKey || e.shiftKey) return; // little room: the full page
      e.preventDefault(); e.stopPropagation(); const on = !side; save("chatPane", on ? "1" : "0"); set(on);
    });
    // Share → Chat (share.js, owner 25 Dec): beside the page, above the message box; false = no room, the Chat page opens.
    window.MKTChatShare = url => {
      if (!wide.matches) return false;
      const m = url.match(/^chat#discuss=([^&]+)&t=(.*)$/), into = side?.querySelector("iframe")?.contentWindow?.MKTShareIn;
      if (into) { into(decodeURIComponent(m[1]), decodeURIComponent(m[2])); return true; }
      hash = url.slice(4); save("chatPane", "1");
      if (side) { side.querySelector("iframe")?.remove(); load(); } else set(true);
      return true;
    };
    const start = () => set(wide.matches && store("chatPane") === "1", true);
    start(); wide.addEventListener("change", start); addEventListener("scroll", top, { passive: true });
    let w0 = 0; addEventListener("resize", () => { if (side && html.clientWidth !== w0) { w0 = html.clientWidth; lay(); } });
    document.addEventListener("DOMContentLoaded", lay); // styles that came after this script
    window.MKTRoom = () => innerWidth - (side ? width() : 0); // the page's own width, for scripts that ask
  }

  // ---- phones: the round button and its list ----
  btn = document.createElement("button"); let veil = null, list = null;
  btn.type = "button"; btn.className = "pg-mbtn" + (inHead ? " top" : "");
  btn.title = "All pages"; btn.setAttribute("aria-label", "All pages"); btn.setAttribute("aria-expanded", "false");
  btn.innerHTML = `<svg class="g" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/></svg><svg class="x" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg><i class="pg-mb" hidden></i>`;
  (inHead ? head : document.body).append(btn);
  function open(on) {
    if (on && !list) {
      veil = document.createElement("div"); veil.className = "pg-mveil2"; veil.addEventListener("click", () => open(false));
      list = document.createElement("nav"); list.className = "pg-mlist" + (inHead ? " top" : ""); list.setAttribute("aria-label", "Pages");
      list.innerHTML = PHONE.filter(id => !home || !ON_TOP.includes(id)).map(id => item(PAGES.find(p => p[0] === id))).join("");
      document.body.append(veil, list);
    }
    if (!list) return;
    veil.hidden = list.hidden = !on; btn.setAttribute("aria-expanded", String(on));
    if (!on) return;
    paint();
    for (const id of wake) { const a = list.querySelector(`[data-m="${id}"]`); a?.classList.add("pg-mwake"); setTimeout(() => a?.classList.remove("pg-mwake"), 5200); }
    wake.clear();
  }
  const isOpen = () => btn.getAttribute("aria-expanded") === "true";
  btn.addEventListener("click", () => open(!isOpen()));
  addEventListener("keydown", e => { if (e.key === "Escape" && isOpen()) { open(false); btn.focus(); } });
  addEventListener("pageshow", e => { if (e.persisted) { open(false); show(true); refresh(); } }); // back from another page
  document.addEventListener("click", e => {
    const a = e.target.closest(".pg-mi"); if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const p = PAGES.find(x => x[0] === a.dataset.m);
    if (p[0] === page) { e.preventDefault(); open(false); scrollTo(0, 0); return; }
    if (home) { e.preventDefault(); open(false); document.getElementById(p[4])?.click(); }
  });

  // slides away while reading down, back on scrolling up or near the top; never over the keyboard
  let y0 = scrollY, turn = scrollY, down = false, typing = false;
  function show(on) {
    on = on && !typing;
    btn.classList.toggle("away", !on && !inHead);
  }
  addEventListener("scroll", () => {
    const y = scrollY, d = y > y0;
    if (d !== down) { down = d; turn = y0; }
    y0 = y;
    if (y < 120) show(true); else if (Math.abs(y - turn) > 12) show(!d);
  }, { passive: true });
  const isText = el => el?.matches?.('textarea,[contenteditable=true],input:not([type=checkbox]):not([type=radio]):not([type=button])');
  addEventListener("focusin", e => { if (isText(e.target)) { typing = true; show(false); } });
  addEventListener("focusout", () => { if (typing) { typing = false; show(true); } });

  function fit() {
    open(false);
    btn.hidden = !small.matches; if (row) row.hidden = small.matches;
    const low = small.matches && !inHead, h = low ? "62px" : "0px";
    html.classList.toggle("mfab", low); html.classList.toggle("mtop", small.matches && inHead);
    html.style.setProperty("--mfh", h);         // toasts sit above the button and ↑
    if (home) html.style.setProperty("--bnh", h);
    show(true);
  }
  small.addEventListener("change", fit); fit();

  // ---- side pages ask for the two signs themselves (tiny answers kept at the edge; at most every 2 min per tab) ----
  let asked = 0;
  async function refresh() {
    if (home) return paint();
    if (document.hidden) return;
    let c = null; try { c = JSON.parse(sessionStorage.getItem("menuNew") || "null"); } catch {}
    if (!c || Date.now() - c.t > 2 * 60e3) {
      const api = window.MKT_API || "https://api.mktflash.in/";
      const get = p => fetch(api + p, { cache: "no-store" }).then(r => r.ok ? r.json() : null).catch(() => null);
      const [p, m] = await Promise.all([
        store("pibOpened") || store("pibBriefSeen") ? get("pib?brief=1") : null, // never opened that page = no sign, as on the live feed
        store("chatSeenId") !== null ? get("chat/last") : null]);
      c = { t: Date.now(), brief: p?.brief || "", recent: m?.recent || [] };
      try { sessionStorage.setItem("menuNew", JSON.stringify(c)); } catch {}
    }
    asked = Date.now();
    pibDay = /^\d{4}-\d{2}-\d{2}$/.test(c.brief) && c.brief > (store("pibBriefSeen") || "") ? c.brief : "";
    const seen = store("chatSeenId"), me = store("chatMyU") || "";
    const fresh = seen === null ? [] : c.recent.filter(([id, u]) => id > +seen && (!me || u !== me));
    const n = new Set(fresh.map(x => x[0])).size;
    chatN = n > 99 ? "99+" : n;
    chatDot = store("chatWelcome") === "1";
    paint();
  }
  if (home) {
    const tiles = document.querySelector(".search .tmore");
    if (tiles) new MutationObserver(paint).observe(tiles, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden"] });
    paint();
  } else {
    setTimeout(refresh, 3000);                  // after the page's own content
    setInterval(refresh, 5 * 60e3);
    document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - asked > 2 * 60e3) refresh(); });
    addEventListener("storage", e => { if (e.key === "pibBriefSeen" || e.key === "chatSeenId") refresh(); });
  }
  // The live feed: "something new landed on Insights / Signals" = that icon moves when the list opens next.
  window.MKTMenu = { phone: () => small.matches, wake: id => { const p = PAGES.find(x => x[4] === id); if (p) wake.add(p[0]); } };
})();
