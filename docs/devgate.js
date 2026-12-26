/* A new page opens in steps (owner, 20 and 26 Dec): only the owner, then readers the owner picked, then everyone. The step and the
   readers are set in the Console (System → New pages; worker/early.js answers GET /early), so nothing is published for it.
   Use: <script src="devgate.js" data-page="ideas" data-name="Ideas"></script> in <head> (not deferred), one line in GATED (worker/early.js),
   and have the page's own script skip its loading while window.MKTDevLocked is true. Everybody else sees an "Under development"
   card. The owner's devices (localStorage "adminKey") always see the page, with a small amber pill saying who else does.
   A reader who may come in is asked about once: the answer stays on the device ("earlyPages") and is checked again at each opening. */
(() => {
  const me = document.currentScript, name = me?.dataset.name || "This page", page = me?.dataset.page || "";
  const API = window.MKT_API || "https://api.mktflash.in/", html = document.documentElement;
  const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const known = () => { try { return JSON.parse(get("earlyPages")) || {}; } catch { return {}; } };
  const keep = on => { const o = known(); if (on) o[page] = 1; else delete o[page]; try { localStorage.setItem("earlyPages", JSON.stringify(o)); } catch {} };
  const admin = !!get("adminKey"), was = !!known()[page];
  window.MKTDevLocked = !admin && !was;
  const css = document.createElement("style");
  css.textContent = `html.devlock main>*{display:none!important}html.devlock main>.devcard{display:block!important}
.devcard{max-width:520px;margin:12vh auto 30vh;padding:28px 24px;text-align:center;border:1px solid var(--line,#e3e3e3);border-radius:16px;background:var(--panel,#fff)}
.devcard .dv{display:inline-block;padding:4px 12px;border-radius:999px;background:#fff4e0;color:#8a5a00;font:700 12px/1.4 Inter,system-ui,sans-serif;letter-spacing:.04em;text-transform:uppercase}
.devcard h1{margin:14px 0 8px;font-size:22px}.devcard p{margin:0 0 18px;color:var(--grey,#666);line-height:1.5}
.devcard a{display:inline-block;padding:9px 18px;border-radius:999px;background:var(--ink,#222);color:var(--panel,#fff);text-decoration:none;font-weight:600}
.devpill{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:50;padding:5px 12px;border-radius:999px;background:#fff4e0;color:#8a5a00;border:1px solid #f0d49a;font:600 12px/1.3 Inter,system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.12);pointer-events:none;white-space:nowrap}
@media(max-width:820px){.devpill{bottom:84px}}`; // phones: above the menu button
  document.head.appendChild(css);
  if (window.MKTDevLocked) html.classList.add("devlock");

  const ready = f => document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", f) : f();
  const pill = text => ready(() => {
    let p = document.querySelector(".devpill");
    if (!p) { p = document.createElement("div"); p.className = "devpill"; document.body.appendChild(p); }
    p.textContent = text;
  });
  const card = () => ready(() => {
    const main = document.querySelector("main") || document.body;
    const c = document.createElement("section");
    c.className = "devcard";
    c.innerHTML = `<span class="dv">Under development</span><h1></h1><p>We're still building this page. Check back soon.</p><a href="./">← Back to the live feed</a>`;
    c.querySelector("h1").textContent = name;
    main.prepend(c);
  });
  if (admin) pill("Under development · only you see this");
  if (!page) { if (!admin) card(); return; }

  const show = step => pill(step === "picked" ? "New page · you and the readers you picked see this" : "Under development · only you see this");
  (async () => {
    if (admin) { // who else sees it (the Console's own answer)
      const r = await fetch(API + "ai/early", { headers: { Authorization: "Bearer " + get("adminKey") }, cache: "no-store" });
      const step = r.ok && (await r.json()).pages.find(p => p.p === page)?.step;
      if (step === "all") ready(() => document.querySelector(".devpill")?.remove()); else show(step);
      return;
    }
    let k = "";
    if (get("chatOk") === "1" && get("chatCode")) k = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("mktflash-chat:" + get("chatCode").replace(/-/g, ""))))].map(x => x.toString(16).padStart(2, "0")).join("");
    const r = await fetch(`${API}early?p=${encodeURIComponent(page)}&k=${k}`, { cache: "no-store" });
    if (!r.ok) throw new Error(r.status);
    const { open } = await r.json();
    keep(open);
    if (open !== was && !!known()[page] === open) location.reload(); // let in, or no longer: open the page the right way round
    else if (!open || !was) card(); // (a browser that keeps nothing can't be let in: no endless reloading)
  })().catch(() => { if (!admin && !was) card(); }); // no answer: as it was
})();
