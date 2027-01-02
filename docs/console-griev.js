// Console → Community → Complaints report (owner, 2 Jan 2027): the month's numbers, typed by the owner; worker/griev.js checks and keeps them.
// MKTGrievCon.html(answer of GET /ai/griev), .need(answer) = the Dashboard's reminder. Uses docs/griev-table.js.
(() => {
  const G = window.MKTGriev, esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  document.head.insertAdjacentHTML("beforeend", `<style>.gvc{margin:10px 20px 0;border:1px solid var(--line);border-radius:14px;padding:14px 16px;max-width:760px}.gvc h3{margin:0 0 4px;font-size:16px}.gvc p{margin:4px 0 10px;line-height:1.5}.gvc .late{color:var(--red)}.gv{width:100%;border-collapse:collapse;font-size:14px}.gv th{text-align:left;font-size:12px;color:var(--grey)}.gv th,.gv td{padding:7px 8px 7px 0;border-bottom:1px solid var(--line);vertical-align:middle}.gv td:first-child{width:44px;color:var(--grey)}.gv th:last-child,.gv td:last-child:not([colspan]){width:84px;text-align:right;padding-right:0;font-variant-numeric:tabular-nums}.gv .h td{font-weight:600}.gv input{width:76px;padding:7px 8px;border:1px solid var(--line);border-radius:8px;background:var(--panel);color:var(--ink);font:inherit;font-size:16px;text-align:right}.gvc .acts{margin-top:12px;display:flex;gap:8px;flex-wrap:wrap}.gvc details{border-top:1px solid var(--line)}.gvc details summary{cursor:pointer;padding:10px 0;font-weight:600}@media(max-width:760px){.gvc{margin:10px 12px 0;padding:12px}}</style>`);
  let typed = null, fix = null, sure = false, msg = "", good = "", busy = false; // typed = {key: text}; fix = the published month being corrected
  const open = d => fix || d.due?.m;
  const val = k => Number(typed?.[k] ?? 0);
  const start = d => { const m = open(d), before = d.reports.find(r => r.m < m); return before ? before.n.end : 0; };
  const sums = d => ({ start: start(d), end: start(d) + val("got") - val("oldDone") - val("newDone") });
  function html(d) {
    const m = open(d), s = m ? sums(d) : {};
    const form = m ? `<div class="gvc"><h3>${G.month(m)}${fix ? " · correction" : ""}</h3>
      <p>${fix ? "The page will say that this report was corrected." : `<span class="${d.due.late ? "late" : ""}">${d.due.late ? "Was due" : "Publish it"} by ${G.day(d.due.by)}.</span> Count complaints about what we publish that came by email, on X or in the chat. Nobody complained? Leave every line at 0.`}</p>
      ${G.table(k => k === "start" || k === "end" ? `<b data-sum="${k}">${s[k]}</b>` : `<input type="number" inputmode="numeric" min="0" step="1" data-gv="${k}" aria-label="${k}" value="${esc(typed?.[k] ?? 0)}"${busy ? " disabled" : ""}>`)}
      ${msg ? `<p class="late" role="alert">${esc(msg)}</p>` : ""}
      <div class="acts"><button type="button" class="${sure ? "sure" : "main"}" data-a="gvSave"${busy ? " disabled" : ""}>${busy ? "Publishing…" : sure ? "Tap again: these numbers are right" : "Publish on the website"}</button>${fix ? `<button type="button" data-a="gvStop">Cancel</button>` : ""}</div></div>`
      : `<div class="gvc"><h3>Nothing to do now</h3><p>The report for ${G.month(d.next.m)} can be published from the 1st, and is due by ${G.day(d.next.by)}. The Dashboard reminds you.</p></div>`;
    return `<div class="bar"><span>The IT Rules ask a news site to publish each month how many complaints it got and what it did. The numbers go on <a href="complaints" style="color:inherit" target="_blank" rel="noopener">the Complaints page</a>, they are not sent to the Ministry. Nothing is published until you tap Publish.</span></div>
      ${good ? `<div class="it"><div class="txt">${esc(good)}</div></div>` : ""}${form}
      ${d.reports.length ? `<div class="gvc"><h3>Published</h3>${d.reports.map(r => `<details><summary>${G.month(r.m)} · ${r.n.got} received, ${r.n.end} pending</summary>${G.table(k => r.n[k])}<div class="acts"><button type="button" data-a="gvFix" data-m="${esc(r.m)}">Correct</button></div></details>`).join("")}</div>` : ""}`;
  }
  // Typing changes the two worked-out lines in place, so the keyboard stays open.
  function input(e, d) {
    const k = e.target.dataset?.gv; if (!k || !d) return;
    (typed ||= {})[k] = e.target.value; good = msg = "";
    const s = sums(d); for (const x of ["start", "end"]) { const el = document.querySelector(`[data-sum="${x}"]`); if (el) el.textContent = Number.isFinite(s[x]) ? s[x] : "–"; }
    if (sure) { sure = false; const b = document.querySelector('[data-a="gvSave"]'); if (b) { b.className = "main"; b.textContent = "Publish on the website"; } }
  }
  // → the new answer when something was published, else undefined. redraw() = draw the page again.
  async function act(a, b, d, call, redraw) {
    if (busy) return;
    msg = good = "";
    if (a === "gvFix") { fix = b.dataset.m; typed = { ...d.reports.find(r => r.m === fix).n }; sure = false; redraw(); scrollTo(0, 0); return; }
    if (a === "gvStop") { fix = typed = null; sure = false; return redraw(); }
    if (!sure) { sure = true; return redraw(); }
    const m = open(d), n = Object.fromEntries(G.keys.map(k => [k, String(typed?.[k] ?? 0).trim() === "" ? NaN : val(k)]));
    sure = false; busy = true; redraw();
    try { const r = await call("griev", { m, n }); good = `${G.month(m)} is ${fix ? "corrected" : "published"} on the Complaints page.`; fix = typed = null; busy = false; return r; }
    catch (e) { busy = false; if (e.message !== "locked") { msg = e.message; redraw(); } }
  }
  const need = d => d?.due ? [d.due.late ? "r" : "a", `Complaints report for <b>${G.month(d.due.m)}</b> · ${d.due.late ? "was due" : "due"} ${G.day(d.due.by)}`, "griev"] : null;
  window.MKTGrievCon = { html, input, act, need, editing: () => !!typed || sure || busy };
})();
