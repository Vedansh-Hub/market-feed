// "Are you human" on PIB, Insights and Signals (28 Dec, owner): only visitors from rented servers get it (worker/servers.js), before
// their first answer. MKTHuman.fetch(url, options) = fetch; when the Worker wants the box passed (403, why "human") a small card
// with Cloudflare's box shows, and the question is asked again with its ticket. Several questions at once share one box.
// Cloudflare's script loads only then. The Archive and the sync panel have their own box.
(() => {
  let script = null, open = null;
  const load = () => script ||= new Promise((ok, fail) => {
    const t = document.createElement("script"); t.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    t.onload = () => window.turnstile ? ok() : fail(); t.onerror = fail; document.head.append(t);
  }).catch(e => { script = null; throw e; });
  function box(site) {
    if (!document.getElementById("mktHumanCss")) document.head.insertAdjacentHTML("beforeend", `<style id="mktHumanCss">
      #mktHuman{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:60;box-sizing:border-box;width:min(348px,calc(100vw - 8px));padding:20px 10px;border-radius:14px;text-align:center;
        font:13.5px/1.5 Inter,system-ui,sans-serif;background:var(--panel,#fff);color:var(--grey,#666);border:1px solid var(--line,#ddd);box-shadow:0 12px 40px rgba(0,0,0,.22)}
      #mktHuman b{display:block;font-size:16px;color:var(--ink,#111)} #mktHuman p{margin:4px 0 14px} #mktHuman div{display:flex;justify-content:center;align-items:center;min-height:65px}
      #mktHuman button{font:inherit;color:var(--ink,#111);background:none;border:1px solid var(--line,#ddd);border-radius:999px;padding:6px 16px;margin-top:10px;cursor:pointer}</style>`);
    return new Promise(done => {
      const el = document.createElement("section"); el.id = "mktHuman"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "One quick check");
      el.innerHTML = `<b>One quick check</b><p>Please confirm you're not a robot to see this page.</p><div>Loading…</div>`;
      document.body.append(el);
      const at = el.querySelector("div");
      const draw = () => load().then(() => {
        at.textContent = "";
        const dark = (getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g) || [255]).slice(0, 3).every(v => v < 100);
        turnstile.render(at, { sitekey: site, theme: dark ? "dark" : "light", size: "normal", action: "page", "response-field": false, callback: t => { el.remove(); done(t); } });
      }).catch(() => {
        at.innerHTML = `<span>The check couldn't load. An ad blocker or your connection may be stopping it.<br><button type="button">Try again</button></span>`;
        at.querySelector("button").onclick = () => { at.textContent = "Loading…"; draw(); };
      });
      draw();
    });
  }
  async function ask(url, o) {
    let ticket = "", free = null; // free = this question holds the box; the others wait until its ticket is accepted
    try {
      for (;;) {
        const r = await fetch(ticket ? url + (url.includes("?") ? "&" : "?") + "h=" + encodeURIComponent(ticket) : url, o);
        const no = r.status === 403 ? await r.clone().json().catch(() => null) : null;
        if (no?.why !== "human") return r;
        if (open && !free) { ticket = ""; await open; continue; } // passed by another question meanwhile: ask again
        if (!free) open = new Promise(ok => free = ok);
        ticket = await box(no.site);
      }
    } finally { if (free) { open = null; free(); } }
  }
  window.MKTHuman = { fetch: ask };
})();
