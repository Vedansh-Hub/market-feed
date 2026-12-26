// Notebook export (26 Dec, owner): the "Export" button beside the Notebook's search box. A spreadsheet file (CSV: Excel,
// Google Sheets) or everything copied as text. Made in the browser from what is on this device: nothing is sent anywhere.
// rows / csv / text are plain functions (no page needed), so test/check-notebook-export.mjs can check them.
(() => {
  const TZ = "Asia/Kolkata";
  const fIst = new Intl.DateTimeFormat("sv-SE", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  const fDay = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" });
  const fLong = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
  const ok = t => t && !isNaN(new Date(t));
  // "2026-12-26 16:04": the one form every spreadsheet reads as a date.
  const ist = (t, dayOnly) => ok(t) ? fIst.format(new Date(t)).slice(0, dayOnly ? 10 : 16) : "";
  const web = u => /^https?:\/\//i.test(u || "") ? u : "";
  const KIND = { h: "Headline", n: "Note", p: "PIB release", o: "Policy", i: "Insight", e: "Newspaper" };
  const one = s => String(s ?? "").replace(/\r\n?/g, "\n").trim();

  // One plain object per saved thing. An own note's first line is its title, as on the page.
  function row(it, tabOf, siteOf) {
    const own = it.kind === "note", lines = one(it.text).split("\n");
    return {
      type: KIND[tabOf(it)] || "Headline",
      title: own ? lines[0] : one(it.title),
      source: own ? "" : one(siteOf(it)),
      published: own ? "" : ist(it.published, it.dateOnly),
      when: own || !ok(it.published) ? "" : (it.dateOnly ? fDay : fLong).format(new Date(it.published)),
      saved: ist(it.savedAt),
      mark: it.ai?.l === "major" ? "Important" : it.ai?.l === "notable" ? "Notable" : "",
      note: own ? one(lines.slice(1).join("\n")) : one(it.note),
      labels: (Array.isArray(it.labels) ? it.labels : []).join(", "),
      highlights: own ? "" : one(it.ai?.s),
      summary: own ? "" : one(it.summary),
      tags: (Array.isArray(it.tags) ? it.tags : []).join(", "),
      link: web(it.link),
    };
  }
  const COLS = [["type", "Type"], ["title", "Title"], ["source", "Source"], ["published", "Published (IST)"], ["saved", "Saved (IST)"], ["mark", "Mark"],
    ["note", "My note"], ["labels", "Labels"], ["highlights", "Highlights"], ["summary", "Summary"], ["tags", "Tags"], ["link", "Link"]];
  // A cell that starts like a formula (= + - @) gets a ' in front, or a spreadsheet would try to run it.
  const cell = v => { const s = /^\s*[=+\-@]/.test(v) ? "'" + v : v; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  // The first character (BOM) tells Excel the file is UTF-8: without it ₹ and Hindi turn into rubbish.
  const csv = rows => "\ufeff" + [COLS.map(c => c[1]), ...rows.map(r => COLS.map(c => r[c[0]]))].map(a => a.map(cell).join(",")).join("\r\n") + "\r\n";

  function text(rows, what) {
    const out = [`MKT Flash Notebook · ${what} · ${fDay.format(new Date())}`];
    rows.forEach((r, i) => {
      const a = [`${i + 1}. ${r.title}`];
      const meta = [r.source, r.when, r.mark].filter(Boolean).join(" · ");
      if (meta) a.push(meta);
      if (r.note) a.push(r.type === "Note" || r.type === "Policy" ? r.note : "My note: " + r.note);
      if (r.highlights || r.summary) a.push(r.highlights ? "Highlights: " + r.highlights : r.summary);
      if (r.labels) a.push("Labels: " + r.labels);
      if (r.link) a.push(r.link);
      out.push(a.join("\n"));
    });
    return out.join("\n\n") + "\n";
  }
  const api = { row, csv, text };
  if (typeof window === "undefined") { globalThis.MKTExport = api; return; }

  document.head.insertAdjacentHTML("beforeend", `<style>
.trow{display:flex;align-items:center;gap:8px;justify-content:flex-end;position:relative}
.trow .nbq{flex:1}.trow .nbq[hidden]{display:none}
.exbtn{flex:none;display:inline-flex;align-items:center;gap:6px;font:inherit;font-size:13.5px;font-weight:600;min-height:40px;padding:4px 14px 4px 11px;border:1px solid var(--line);border-radius:20px;background:none;color:var(--ink);cursor:pointer}
.exbtn:hover,.exbtn[aria-expanded=true]{background:var(--chip)}
.exbtn svg,.exgo svg{width:17px;height:17px;flex:none}
.expop{position:absolute;z-index:11;top:calc(100% + 6px);right:0;width:min(330px,100%);padding:12px;border:1px solid var(--line);border-radius:14px;background:var(--panel);box-shadow:0 10px 30px rgba(0,0,0,.2);text-align:left}
.expop h2{margin:0 0 8px;font-size:14px;letter-spacing:-.1px}
.exwhat{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}
.exwhat button{font:inherit;font-size:13px;font-weight:600;min-height:34px;padding:3px 12px;border:1px solid var(--line);border-radius:17px;background:none;color:var(--grey);cursor:pointer}
.exwhat button[aria-pressed=true]{background:var(--ink);border-color:var(--ink);color:var(--panel)}
.exgo{display:flex;align-items:center;gap:11px;width:100%;min-height:52px;padding:7px 10px;border:0;border-radius:10px;background:none;color:var(--ink);font:inherit;text-align:left;cursor:pointer}
.exgo:hover{background:var(--chip)}
.exgo b{display:block;font-size:14px;font-weight:600;line-height:1.35}
.exgo small{display:block;color:var(--grey);font-size:12.5px;line-height:1.35}
</style>`);
  const I = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  let pop = null, btn = null;
  function close(focus) { if (!pop) return; pop.remove(); pop = null; btn.setAttribute("aria-expanded", "false"); if (focus) btn.focus(); }
  // sets = [[name, items]…], the first one is picked; how = { tabOf, siteOf, toast }
  api.open = (b, sets, how) => {
    if (pop) { close(); return; }
    btn = b; let pick = 0;
    pop = document.createElement("div"); pop.className = "expop"; pop.setAttribute("role", "dialog"); pop.setAttribute("aria-label", "Export your Notebook");
    pop.innerHTML = `<h2>Export</h2><div class="exwhat" role="group" aria-label="What to export"></div>
      <button type="button" class="exgo" data-x="csv">${I('<path d="M4 4h16v16H4zM4 10h16M4 15h16M10 4v16"/>')}<span><b>Spreadsheet</b><small>A file for Excel or Google Sheets</small></span></button>
      <button type="button" class="exgo" data-x="text">${I('<path d="M9 9h11v11H9z"/><path d="M5 15H4V4h11v1"/>')}<span><b>Copy as text</b><small>To paste into an email or a document</small></span></button>`;
    const what = pop.querySelector(".exwhat");
    for (const [i, [name, items]] of sets.entries()) {
      const c = document.createElement("button"); c.type = "button"; c.dataset.i = i; c.setAttribute("aria-pressed", i === 0);
      c.textContent = `${name} · ${items.length.toLocaleString("en-IN")}`; what.append(c);
    }
    pop.addEventListener("click", async e => {
      const w = e.target.closest("[data-i]"), g = e.target.closest("[data-x]");
      if (w) { pick = +w.dataset.i; for (const c of what.children) c.setAttribute("aria-pressed", c === w); return; }
      if (!g) return;
      const [name, items] = sets[pick], rows = items.map(it => row(it, how.tabOf, how.siteOf)), n = rows.length === 1 ? "1 item" : rows.length.toLocaleString("en-IN") + " items";
      if (g.dataset.x === "csv") {
        const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv(rows)], { type: "text/csv;charset=utf-8" }));
        a.download = `mktflash-notebook-${ist(new Date(), true)}.csv`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
        how.toast(`Spreadsheet made: ${n}`);
      } else {
        try { await navigator.clipboard.writeText(text(rows, name)); how.toast(`Copied: ${n}`); } catch { how.toast("This browser didn't allow copying. Try Spreadsheet."); }
      }
      close(true);
    });
    b.after(pop); b.setAttribute("aria-expanded", "true"); what.firstChild.focus({ preventScroll: true });
  };
  api.close = close;
  document.addEventListener("click", e => { if (pop && !pop.contains(e.target) && !btn.contains(e.target)) close(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") close(true); });
  window.MKTExport = api;
})();
