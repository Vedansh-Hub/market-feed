// Footer + "back to top" button on /policy and /pib only (owner, 19 Dec; first asked for every page, then "only on policy and PIB"; same as on live feed, change
// wording that fits the page, only leave the chat page untouched"). Copies the live page's look: the grey
// "Not investment advice…" line, "Made by VaR" as the last line, and the round ↑ button bottom-right.
// Each page passes its own wording in data-note on the <script> tag (HTML, written by us, never feed text).
(() => {
  const me = document.currentScript, note = me?.dataset.note || "";
  const css = `
.sfoot{padding:20px 20px 8px;color:var(--grey);font-size:13px;line-height:1.55;border-top:1px solid var(--line);margin-top:8px}
.sfoot b{color:var(--ink)}
.sfoot a{color:inherit}
.madeby{display:flex;align-items:center;gap:7px;padding:10px 20px 28px;margin:0;font-size:13px;font-weight:800;letter-spacing:-.02em;color:var(--ink)}
.madeby a{display:inline-flex;align-items:center;background:#c0392f;color:#fff;border-radius:6px;padding:3px 8px;font-weight:800;font-size:13px;letter-spacing:.03em;line-height:1.2;text-decoration:none}
.madeby a svg{width:11px;height:11px;margin-left:4px;flex:none}
.madeby a:hover{filter:brightness(1.12)}
.madeby a:focus-visible{outline:2px solid light-dark(#1f6feb,#3b82f6);outline-offset:2px}
.endline{display:flex;flex-wrap:wrap;align-items:center;gap:8px 36px;margin-top:12px;padding:14px 20px 26px;border-top:1px solid var(--line)}.endline .madeby{margin:0;padding:0}
.legal{display:flex;flex-wrap:wrap;gap:0 20px;font-size:13.5px}.legal a{color:var(--grey);text-decoration:none;padding:6px 0}.legal a:hover{color:var(--ink);text-decoration:underline;text-underline-offset:3px}
@media(max-width:600px){.endline{flex-direction:column-reverse;align-items:flex-start;gap:6px;padding-bottom:84px}.legal{gap:0 clamp(7px,3.2vw,24px)}.legal a{padding:9px 0}}@media(max-width:345px){.legal{font-size:12.2px}}
#toTop{all:unset;box-sizing:border-box;position:fixed;right:max(20px,calc((100vw - 1240px) / 2 + 20px));bottom:max(20px,env(safe-area-inset-bottom));z-index:15;width:48px;height:48px;border-radius:50%;
  border:1px solid var(--line);background:var(--panel);color:var(--ink);display:grid;place-items:center;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.25);transition:opacity .2s,transform .2s}
#toTop[hidden]{display:grid;opacity:0;transform:translateY(12px);pointer-events:none}
#toTop:focus-visible{outline:2px solid light-dark(#1f6feb,#3b82f6);outline-offset:2px}
#toTop svg{width:22px;height:22px}
@media(max-width:720px){#toTop{right:14px;bottom:max(16px,env(safe-area-inset-bottom));width:46px;height:46px}}
@media(max-width:600px){body.hasfab #toTop{bottom:calc(max(18px,env(safe-area-inset-bottom)) + 70px)}}
@media (prefers-reduced-motion:reduce){#toTop{transition:none}}`;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
  const wrap = document.querySelector(".wrap") || document.body;
  const foot = document.createElement("footer");
  foot.innerHTML = `${note ? `<p class="sfoot">${note}</p>` : ""}<div class="endline"><p class="madeby">Made by <a href="https://x.com/Vedansh_Ag" target="_blank" rel="noopener" title="VaR on X" aria-label="VaR on X">VaR<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M8 7h9v9"/></svg></a></p><nav class="legal" aria-label="About MKT Flash"><a href="terms">Terms</a><a href="privacy">Privacy</a><a href="contact">Contact</a><a href="complaints">Complaints</a><a href="refunds">Refunds</a></nav></div>`;
  wrap.appendChild(foot);
  if (!note) return; // Archive, Notebook: only the last line, no note and no ↑ (owner, 27 Dec: these links at the end of every page)
  const top = document.createElement("button");
  top.type = "button"; top.id = "toTop"; top.hidden = true; top.title = "Back to top"; top.setAttribute("aria-label", "Back to top");
  top.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></svg>`;
  document.body.appendChild(top);
  let ticking = false;
  const paint = () => { ticking = false; top.hidden = scrollY < 600; };
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(paint); } }, { passive: true });
  paint();
  top.addEventListener("click", () => scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
})();
