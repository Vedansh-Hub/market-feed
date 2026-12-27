// Console → Content & AI → Version history (owner, 27 Dec): every instruction we give the AIs, all its versions, what changed and why.
// Data: GET /ai/algos (the list, no texts), GET /ai/algos?name= (one instruction with its texts): worker/algos.js.
// MKTAlgos.show(el, answer, get): draws the list; get(path) asks the Worker. MKTAlgos.busy() = one is open (the minute refresh leaves it alone).
(() => {
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fD = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" }), fT = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
  const model = m => { const x = String(m || "").match(/^claude-([a-z]+)-(\d+)-(\d+)/); return x ? `${x[1][0].toUpperCase()}${x[1].slice(1)} ${x[2]}.${x[3]}` : m || ""; };
  const css = `.al{padding:10px 20px 30px;max-width:900px;overflow-wrap:anywhere}.al p{margin:0}.al .say{color:var(--grey);margin-bottom:14px;max-width:70ch;line-height:1.5}
.al h2{font-size:15px;margin:22px 0 8px}.al .bx{border:1px solid var(--line);border-radius:14px;overflow:hidden;background:var(--panel)}
.al .jb{all:unset;box-sizing:border-box;cursor:pointer;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 16px;width:100%;padding:12px 16px;border-top:1px solid var(--line)}.al .jb:first-child{border-top:0}.al .jb:hover{background:var(--chip)}.al .jb:focus-visible{outline:2px solid var(--ink);outline-offset:-3px;border-radius:14px}
.al .jb b{font-weight:650}.al .jb span{color:var(--grey);font-size:14px;line-height:1.4}.al .jb .num{text-align:right;white-space:nowrap;color:var(--ink)}.al .jb .num+span{grid-column:1}.al .jb .d{text-align:right;white-space:nowrap}
.al .bk{all:unset;cursor:pointer;color:var(--grey);font-weight:600;padding:6px 0;margin-bottom:6px}.al .bk:hover{color:var(--ink)}.al .bk:focus-visible{outline:2px solid var(--ink);outline-offset:3px;border-radius:4px}
.al h1{font-size:21px;letter-spacing:-.02em;margin:0 0 2px}.al .v{border:1px solid var(--line);border-radius:14px;background:var(--panel);padding:14px 16px;margin-top:12px}
.al .v h3{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:baseline;margin:0 0 6px;font-size:16px}.al .v h3 small{font-size:13.5px;font-weight:400;color:var(--grey)}.al .v h3 i{font-style:normal;font-size:12.5px;font-weight:650;padding:2px 8px;border-radius:99px;background:var(--chip)}.al .v h3 i.live{background:#2f9e5b26;color:light-dark(#1f7a43,#6fd39a)}
.al .v p{line-height:1.5;max-width:75ch}.al .v p+p{margin-top:4px}.al .v .none{color:var(--grey)}.al .ab{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}.al .ab button[aria-pressed=true]{background:var(--ink);color:var(--panel);border-color:var(--ink)}
.al .tx{margin-top:12px;padding:12px 14px;border-radius:10px;background:var(--chip);font-size:14px;line-height:1.55;white-space:pre-wrap}.al .tx ins{text-decoration:none;background:#2f9e5b38;border-radius:3px}.al .tx del{background:#c0392f2e;border-radius:3px;text-decoration-thickness:1px}.al .tx .gap{display:block;color:var(--grey);margin:6px 0}
@media(max-width:760px){.al{padding:10px 12px 24px}.al .jb,.al .v{padding:12px 13px}}@media(max-width:420px){.al .jb{gap:2px 10px}}`;

  // ---- what changed: sentences first, then the words inside changed sentences ----
  const lcs = (a, b, same = (x, y) => x === y) => { // → [[-1|0|1, piece]]
    let s = 0, e = 0; while (s < a.length && s < b.length && a[s] === b[s]) s++; while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
    const A = a.slice(s, a.length - e), B = b.slice(s, b.length - e), w = B.length + 1, t = new Uint32Array((A.length + 1) * w), out = a.slice(0, s).map(x => [0, x]);
    for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) t[i * w + j] = same(A[i], B[j]) ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
    let i = 0, j = 0; while (i < A.length || j < B.length) { if (i < A.length && j < B.length && same(A[i], B[j])) { out.push([0, B[j]]); i++; j++; } else if (i < A.length && (j >= B.length || t[(i + 1) * w + j] >= t[i * w + j + 1])) out.push([-1, A[i++]]); else out.push([1, B[j++]]); }
    return [...out, ...a.slice(a.length - e).map(x => [0, x])];
  };
  const sentences = t => t.match(/[^\n]*?(?:(?<!\d)[.!?:]["”)]?(?= ) |\n|$)/g).filter(Boolean), words = t => t.match(/\s+|[^\s]+/g) || [];
  const tag = (k, x) => k ? `<${k > 0 ? "ins" : "del"}>${esc(x)}</${k > 0 ? "ins" : "del"}>` : esc(x);
  function diff(a, b) {
    const rows = lcs(sentences(a), sentences(b)), out = [];
    for (let i = 0; i < rows.length;) {
      if (!rows[i][0]) { let j = i; while (j < rows.length && !rows[j][0]) j++;
        const l = rows.slice(i, j).map(r => r[1]), head = i ? l.slice(0, 1) : [], tail = j < rows.length ? l.slice(Math.max(head.length, l.length - 1)) : [], n = l.length - head.length - tail.length; // one unchanged sentence either side
        out.push(esc(head.join("")), n > 0 ? `<span class="gap">… ${n} sentence${n > 1 ? "s" : ""} the same …</span>` : "", esc(tail.join(""))); i = j; continue; }
      let was = "", now = ""; while (i < rows.length && rows[i][0]) { if (rows[i][0] < 0) was += rows[i][1]; else now += rows[i][1]; i++; }
      const w = was && now ? lcs(words(was), words(now)) : null, kept = w ? w.filter(x => !x[0] && x[1].trim()).length / Math.max(1, words(was).filter(x => x.trim()).length, words(now).filter(x => x.trim()).length) : 0;
      out.push(kept > .6 ? w.map(x => tag(...x)).join("").replace(/<\/(ins|del)><\1>/g, "") : (was ? tag(-1, was) : "") + (now ? tag(1, now) : "")); // mostly new = whole sentences, easier to read
    }
    return out.join("");
  }

  let open = null, job = null, sel = {}, el, ans, ask, err = "", y0 = 0; // sel: version → "diff" | "text"
  const STATE = { live: "In use", draft: "Waiting for your answer", no: "Not used", late: "Replaced before it was used" };
  const key = x => x.v == null ? "d" + x.at : String(x.v);
  function list() {
    const pages = [...new Set(ans.jobs.map(j => j.page))], total = ans.jobs.reduce((n, j) => n + j.list.length, 0);
    return `<p class="say">Everything we tell the AIs: ${ans.jobs.length} instructions and guides, ${total} versions. Tap one to see what changed, when and why. A new version is saved by itself. To go back to an older one, say so in the project chat.</p>${ans.ready ? "" : `<p class="say">The older versions are still being filled in.</p>`}`
      + pages.map(p => `<h2>${esc(p)}</h2><div class="bx">${ans.jobs.filter(j => j.page === p).map(j => { const n = j.list.length, x = j.list.find(v => v.state === "live") || j.list[0], w = j.list.filter(v => v.state === "draft").length;
        return `<button type="button" class="jb" data-al="${esc(j.name)}"><b>${esc(j.title)}</b><span class="num">${n ? w ? "New one waiting" : `${n} version${n > 1 ? "s" : ""}` : "None yet"}</span><span>${esc(j.what)}</span><span class="d">${x ? fD.format(x.at) : ""}</span></button>`; }).join("")}</div>`).join("");
  }
  function one() {
    const back = `<button type="button" class="bk" data-al="">← All instructions</button>`;
    if (!job) return back + `<p class="say">${esc(err || "Loading…")}</p>`;
    const L = job.list, before = i => L.slice(i + 1).find(x => x.state === "live" || x.state === "old");
    return `${back}<h1>${esc(job.title)}</h1><p class="say">${esc(job.page)} · ${esc(job.what)}</p>${L.length ? "" : `<p class="say">None written yet.</p>`}` + L.map((x, i) => {
      const k = key(x), prev = before(i), m = sel[k];
      return `<div class="v"><h3>${x.v == null ? "Draft" : `Version ${x.v}`}${STATE[x.state] ? `<i class="${esc(x.state)}">${STATE[x.state]}</i>` : ""}<small>${fT.format(x.at)}${x.model ? " · " + esc(model(x.model)) : ""}</small></h3>
        ${x.note ? `<p>${esc(x.note)}</p>` : `<p class="none">No reason noted yet.</p>`}${x.test ? `<p><b>Test:</b> ${esc(x.test)}</p>` : ""}
        <div class="ab">${prev ? `<button type="button" data-av="${esc(k)}" data-m="diff" aria-pressed="${m === "diff"}">What changed</button>` : ""}<button type="button" data-av="${esc(k)}" data-m="text" aria-pressed="${m === "text"}">Whole text</button>${m ? `<button type="button" data-ac="${esc(k)}">Copy text</button>` : ""}</div>
        ${m === "diff" && prev ? `<div class="tx">${prev.text === x.text ? `The text is the same. ${esc(model(prev.model))} did this job before, ${esc(model(x.model))} since then.` : diff(prev.text, x.text)}</div>` : m === "text" ? `<div class="tx">${esc(x.text)}</div>` : ""}</div>`; }).join("");
  }
  const paint = () => { if (el?.isConnected) el.innerHTML = `<div class="al">${open ? one() : list()}</div>`; };
  async function go(name) {
    if (name) { y0 = scrollY; open = name; job = null; sel = {}; err = ""; paint(); scrollTo(0, 0);
      try { const r = await ask("algos?name=" + encodeURIComponent(name)); if (open !== name) return; job = r.job; if (job.list[0]) sel[key(job.list[0])] = job.list.length > 1 ? "diff" : "text"; } catch (e) { if (open !== name) return; err = "This can't be opened right now. " + e.message; }
      paint();
    } else { open = job = null; paint(); scrollTo(0, y0); }
  }
  document.addEventListener("click", async e => {
    const b = e.target.closest?.(".al button"); if (!b) return;
    if (b.dataset.al != null) return go(b.dataset.al);
    if (b.dataset.av) { const k = b.dataset.av; sel[k] = sel[k] === b.dataset.m ? null : b.dataset.m; const y = scrollY; paint(); scrollTo(0, y); el.querySelector(`[data-av="${CSS.escape(k)}"][data-m="${b.dataset.m}"]`)?.focus({ preventScroll: true }); return; }
    if (b.dataset.ac) { const x = job.list.find(v => key(v) === b.dataset.ac); try { await navigator.clipboard.writeText(x.text); b.textContent = "Copied"; } catch { b.textContent = "Can't copy here"; } }
  });
  let styled = 0;
  window.MKTAlgos = {
    show(node, answer, get) { if (!styled++) document.head.insertAdjacentHTML("beforeend", `<style>${css}</style>`); el = node; ans = answer; ask = get; paint(); },
    busy: () => !!open, reset() { open = job = null; }, diff, sentences,
  };
})();
