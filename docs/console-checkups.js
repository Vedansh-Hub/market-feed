// Console → System → Checkups (owner, 26 Dec): the weekly checkup reports, newest open. MKTCheckups.html(list of GET /ai/checkups).
// The words come from worker/checkup.js. Everything goes through esc() first; only headings, points, bold and https links are drawn.
(() => {
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fD = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" }), day = d => fD.format(new Date(d + "T00:00:00Z"));
  document.head.insertAdjacentHTML("beforeend", `<style>.ck{border:1px solid var(--line);border-radius:14px;margin:10px 20px 0;background:var(--panel)}.ck summary{cursor:pointer;padding:13px 16px;display:flex;gap:10px;align-items:baseline;list-style:none}.ck summary::-webkit-details-marker{display:none}.ck summary b{white-space:nowrap}.ck summary span{flex:1;min-width:0;overflow-wrap:anywhere}.ck summary i{flex:none;align-self:center;width:8px;height:8px;border-radius:50%;background:#2f9e5b}.ck summary i.look{background:#c98a1b}.ck summary::after{content:"";flex:none;align-self:center;width:7px;height:7px;border:solid var(--grey);border-width:0 2px 2px 0;transform:rotate(45deg)}.ck[open] summary::after{transform:rotate(-135deg)}.ck .bd{padding:2px 16px 14px;line-height:1.55;max-width:760px;overflow-wrap:anywhere}.ck h3{font-size:15px;margin:16px 0 4px}.ck p{margin:8px 0}.ck ul{margin:6px 0;padding-left:20px}.ck li{margin:5px 0}.ck a{color:inherit;text-underline-offset:2px}.ck summary i.bad{background:var(--grey)}@media(max-width:760px){.ck{margin:10px 12px 0}}@media(max-width:600px){.ck summary{flex-wrap:wrap}.ck summary span{order:3;flex-basis:100%}.ck summary b{flex:1}}</style>`);
  const line = s => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  function text(t) {
    let h = "", list = false;
    for (const s of String(t || "").split(/\n/).map(x => x.trim())) {
      const li = s.startsWith("- ");
      if (list && !li) { h += "</ul>"; list = false; }
      if (li) { if (!list) { h += "<ul>"; list = true; } h += `<li>${line(s.slice(2))}</li>`; }
      else if (s.startsWith("## ")) h += `<h3>${line(s.slice(3))}</h3>`;
      else if (s) h += `<p>${line(s)}</p>`;
    }
    return h + (list ? "</ul>" : "");
  }
  const html = l => `<div class="bar"><span>Every Saturday around 10:36 AM IST, Claude looks over the site, the feeds, the AI and the week's changes. It changes nothing by itself: to have something from a report done, write it in the "Review" thread.</span></div>`
    + (l.length ? l.map((r, i) => `<details class="ck"${i ? "" : " open"} data-day="${esc(r.day)}"><summary><i class="${r.bad && !r.title ? "bad" : r.state === "look" ? "look" : ""}"></i><b>${day(r.day)}</b><span>${r.bad && !r.title ? "This report couldn't be opened." : esc(r.title)}</span></summary><div class="bd">${text(r.text)}</div></details>`).join("") : `<div class="empty">No reports yet.</div>`);
  // Dashboard "Needs you": the newest report until it was opened on this device (localStorage "conCheckup" = its day).
  const last = () => { try { return localStorage.getItem("conCheckup") || ""; } catch { return ""; } };
  const fresh = l => l?.[0] && l[0].day > last() ? l[0] : null;
  const seen = l => { try { if (l[0]) localStorage.setItem("conCheckup", l[0].day); } catch {} };
  window.MKTCheckups = { html, fresh, seen };
})();
