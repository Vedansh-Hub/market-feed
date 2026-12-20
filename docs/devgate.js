/* Under-development gate (owner, 20 Dec): a page that loads this in its <head> shows readers only an
   "Under development" card; the owner's devices (localStorage "adminKey", set by unlocking the Console;
   never synced) see the real page with a small amber "Under development · only you see this" pill.
   Use: <script src="devgate.js" data-name="Signals"></script> in <head> (not deferred), and have the
   page's own script skip its loading while window.MKTDevLocked is true. Remove the tag to publish. */
(() => {
  const me = document.currentScript, name = me?.dataset.name || "This page";
  let admin = false;
  try { admin = !!localStorage.getItem("adminKey"); } catch {}
  window.MKTDevLocked = !admin;
  const css = document.createElement("style");
  css.textContent = `html.devlock main>*{display:none!important}html.devlock main>.devcard{display:block!important}
.devcard{max-width:520px;margin:12vh auto 30vh;padding:28px 24px;text-align:center;border:1px solid var(--line,#e3e3e3);border-radius:16px;background:var(--panel,#fff)}
.devcard .dv{display:inline-block;padding:4px 12px;border-radius:999px;background:#fff4e0;color:#8a5a00;font:700 12px/1.4 Inter,system-ui,sans-serif;letter-spacing:.04em;text-transform:uppercase}
.devcard h1{margin:14px 0 8px;font-size:22px}.devcard p{margin:0 0 18px;color:var(--muted,#666);line-height:1.5}
.devcard a{display:inline-block;padding:9px 18px;border-radius:999px;background:var(--ink,#222);color:var(--panel,#fff);text-decoration:none;font-weight:600}
.devpill{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:50;padding:5px 12px;border-radius:999px;background:#fff4e0;color:#8a5a00;border:1px solid #f0d49a;font:600 12px/1.3 Inter,system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.12);pointer-events:none}`;
  document.head.appendChild(css);
  if (!admin) document.documentElement.classList.add("devlock");
  document.addEventListener("DOMContentLoaded", () => {
    if (admin) {
      const p = document.createElement("div");
      p.className = "devpill"; p.textContent = "Under development · only you see this";
      document.body.appendChild(p);
      return;
    }
    const main = document.querySelector("main") || document.body;
    const c = document.createElement("section");
    c.className = "devcard";
    c.innerHTML = `<span class="dv">Under development</span><h1></h1><p>We're still building this page. Check back soon.</p><a href="./">← Back to the live feed</a>`;
    c.querySelector("h1").textContent = name;
    main.prepend(c);
  });
})();
