// Console → Content & AI → Feed algorithm (owner, 27 Dec): what the AI that picks Important / Notable is told, and the weekly
// file of lessons from the owner's marks, which goes in only after their yes. Data: GET/POST /ai/guide (worker/feedalgo.js).
// MKTAlgo.html(data) draws it; MKTAlgo.act(button, action, {call, get, load, render}) does what a button says.
(() => {
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fD = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }), when = t => fD.format(new Date(t));
  const fM = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long" });
  const LV = { major: "Important", notable: "Notable", normal: "Not important" }, OP = { add: "New lesson", change: "Changed lesson", remove: "Lesson taken out" };
  const PART = { "feed-base": "Base", "feed-lessons": "Lessons" }, ST = { live: "in use", old: "", no: "not used", late: "replaced by a newer file" };
  const G = { higher: "Rate higher", lower: "Rate lower", middle: "Notable, not Important" };
  let off = new Set(), text = {}, edit = "", draftText = "", busy = "", msg = "", one = null, forId = 0, sure = "";
  document.head.insertAdjacentHTML("beforeend", `<style>
.al{border:1px solid var(--line);border-radius:14px;margin:10px 20px 0;background:var(--panel);padding:14px 16px;min-width:0}.al h3{margin:0 0 4px;font-size:15px}.al p{margin:4px 0;overflow-wrap:anywhere}.al .gr{color:var(--grey);font-size:13px}
.al .tx{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.5;margin-top:8px}.al textarea{width:100%;box-sizing:border-box;font:inherit;line-height:1.5;border:1px solid var(--line);border-radius:10px;padding:10px;background:transparent;color:inherit;resize:vertical}.al .ch textarea{field-sizing:content;min-height:3.6em}
.al .ch{border-top:1px solid var(--line);padding:12px 0 4px;margin-top:12px}.al .ch.no{opacity:.5}.al .ch label{display:flex;gap:9px;align-items:center;font-weight:600;cursor:pointer}.al .ch input{width:20px;height:20px;margin:0;flex:none}
.al .ch textarea{margin-top:8px}.al ul{margin:6px 0 0;padding-left:18px}.al li{overflow-wrap:anywhere;margin:3px 0}.al .row{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;align-items:center}.al details{margin-top:8px}.al summary{cursor:pointer}.al .old{text-decoration:line-through;color:var(--grey)}
.al .vr{display:flex;gap:10px;align-items:baseline;border-top:1px solid var(--line);padding:8px 0;flex-wrap:wrap}.al .vr span{flex:1;min-width:160px;overflow-wrap:anywhere}</style>`);
  const btn = (a, t, c = "", x = "") => `<button type="button" class="${c}" data-a="${a}"${x}${busy ? " disabled" : ""}>${t}</button>`;
  const mark = m => `<li>${esc(m.t)} <span class="gr">· you: ${LV[m.l] || esc(m.l)}${m.a && m.a !== m.l ? `, AI: ${LV[m.a] || esc(m.a)}` : ""}</span></li>`;

  function draftHtml(d) {
    if (forId !== d.id) { forId = d.id; off = new Set(); text = {}; }
    const i = d.info, t = i.trial, n = i.changes.length - off.size;
    const tried = !t ? "" : t.error ? `<p class="gr">The try-out didn't work: ${esc(t.error)}</p>` : `<details${t.changed.length ? " open" : ""}><summary>Tried out: ${t.right} of your ${t.marks} new marks now right (${t.was} before)${t.plain ? `, ${t.changed.length} of ${t.plain} other headlines judged differently` : ""}</summary>${t.changed.length ? `<ul>${t.changed.map(c => `<li>${esc(c.t)} <span class="gr">· ${LV[c.from]} → ${LV[c.to]}</span></li>`).join("")}</ul><p class="gr">A few of these always change by chance. If one looks wrong, leave out the lesson that caused it.</p>` : ""}</details>`;
    return `<div class="al" id="alDraft"><h3>This week's lessons, waiting for you</h3><p class="gr">From ${i.n} new mark${i.n === 1 ? "" : "s"} · written ${esc(when(d.at))}. Untick what you don't want, change any words, then approve. Nothing is used before that.</p>${tried}
      ${i.changes.map((c, k) => `<div class="ch${off.has(k) ? " no" : ""}"><label><input type="checkbox" data-tick="${k}"${off.has(k) ? "" : " checked"}>${OP[c.op]}${c.op === "add" ? ` · ${G[c.g]}` : ` ${c.n}`}</label>
        ${c.why ? `<p>${esc(c.why)}</p>` : ""}${c.was ? `<p class="gr${c.op === "remove" ? " old" : ""}">${c.op === "remove" ? "" : "Now: "}${esc(c.was)}</p>` : ""}
        ${c.op === "remove" ? "" : `<textarea rows="4" data-al="${k}" aria-label="Wording of this lesson">${esc(text[k] ?? c.text)}</textarea>`}
        ${c.marks.length ? `<details><summary class="gr">${c.marks.length} mark${c.marks.length === 1 ? "" : "s"} behind it</summary><ul>${c.marks.map(mark).join("")}</ul></details>` : ""}</div>`).join("")}
      ${i.nothing?.length ? `<details class="ch"><summary class="gr">${i.nothing.length} mark${i.nothing.length === 1 ? "" : "s"} that need${i.nothing.length === 1 ? "s" : ""} no change</summary><ul>${i.nothing.map(mark).join("")}</ul></details>` : ""}
      <div class="row">${n ? btn("alYes", busy === "yes" ? "Saving…" : `Approve ${n === i.changes.length ? (n === 1 ? "it" : `all ${n}`) : `${n} of ${i.changes.length}`}`, "main") : ""}${btn("alNo", sure === "no" ? "Sure? These marks won't come back" : "Use none of it", sure === "no" ? "sure" : "")}</div></div>`;
  }
  function partHtml(r, name, about) {
    if (!r) return "";
    return `<div class="al"><h3>${PART[name]} <span class="gr">· version ${r.v} · ${esc(when(r.at))}</span></h3><p class="gr">${about}</p>
      ${edit === name ? `<textarea rows="18" id="alText" aria-label="${PART[name]}">${esc(draftText)}</textarea><div class="row">${btn("alSave", busy === "edit" ? "Saving…" : "Save as a new version", "main")}${btn("alStop", "Cancel")}</div>`
        : `<details${name === "feed-lessons" ? " open" : ""}><summary>${name === "feed-lessons" ? "The lessons" : "The whole text"}</summary><div class="tx">${esc(r.text)}</div></details><div class="row">${btn("alEdit", "Edit", "", ` data-n="${name}"`)}</div>`}</div>`;
  }
  function html(d) {
    const say = msg ? `<div class="al"><p>${esc(msg)}</p></div>` : "", fresh = d.fresh || [];
    const next = Math.max(d.from, Date.now()), day = new Date(next + 5.5 * 36e5).getUTCDay(), monday = d.from > Date.now() ? d.from : Date.now() + ((8 - day) % 7 || 7) * 864e5;
    const olds = [...(d.versions || []).map(x => ({ k: "id=" + x.id, id: x.id, t: `${PART[x.name]}${x.v ? ` ${x.v}` : ""}`, at: x.at, s: ST[x.state], n: x.note, again: x.state === "old" })), ...(d.guides || []).map(x => ({ k: "old=" + x.v, t: `Old guide ${x.v}`, at: x.at, s: "until 27 Dec", n: "" }))];
    return `<div class="bar"><span>What the AI is told before it calls a headline Important or Notable. A mark of yours changes that headline at once; for all other news it only counts after it has become a lesson here and you said yes.</span></div>${say}
      ${d.draft ? draftHtml(d.draft) : `<div class="al"><h3>Next lessons</h3><p class="gr">${fresh.length ? `${fresh.length} new mark${fresh.length === 1 ? "" : "s"} collected.` : "No new marks since the last lessons."} The next file is written on ${esc(fM.format(new Date(monday)))}, just after midnight${fresh.length ? "" : ", if there are any by then"}.</p>
        ${fresh.length ? `<details><summary class="gr">The marks</summary><ul>${fresh.map(m => mark({ t: m.title, l: m.level, a: m.ai })).join("")}</ul></details><div class="row">${btn("alWrite", busy === "write" ? "Writing and trying out… (1 to 2 minutes)" : "Write it now")}</div>` : ""}</div>`}
      ${d.base ? "" : `<div class="al"><p>The new algorithm isn't in the database yet; the old one is still in use.</p></div>`}
      ${partHtml(d.lessons, "feed-lessons", "Learnt from your marks. (once) = seen in one case only, a weaker hint.")}${partHtml(d.base, "feed-base", "What we look for, and that everything here is a strong recommendation, not a strict rule.")}
      ${olds.length ? `<div class="al"><h3>Versions</h3>${olds.map(x => `<div class="vr"><b>${esc(x.t)}</b><span class="gr">${esc(when(x.at))}${x.s ? ` · ${x.s}` : ""}${x.n ? ` · ${esc(x.n)}` : ""}</span>${btn("alShow", one?.k === x.k ? "Close" : "Read", "", ` data-k="${x.k}"`)}${x.again ? btn("alAgain", sure === "again" + x.id ? "Sure?" : "Use again", sure === "again" + x.id ? "sure" : "", ` data-id="${x.id}"`) : ""}${one?.k === x.k ? `<div class="tx" style="flex-basis:100%">${esc(one.text)}</div>` : ""}</div>`).join("")}</div>` : ""}`;
  }
  // Words typed so far are kept while the page redraws.
  document.addEventListener("input", e => { if (e.target.dataset?.al) text[e.target.dataset.al] = e.target.value; if (e.target.id === "alText") draftText = e.target.value; });
  let last = null;
  document.addEventListener("change", e => {
    const k = e.target.dataset?.tick; if (k == null) return;
    e.target.checked ? off.delete(+k) : off.add(+k);
    document.getElementById("alDraft").outerHTML = draftHtml(last.draft); document.querySelector(`[data-tick="${k}"]`)?.focus();
  });
  async function act(b, a, { call, get, load, render }) {
    const was = sure; sure = ""; msg = "";
    const go = async (name, body, done) => {
      if (busy) return; busy = name; render();
      try { const r = await call(body); msg = r.ok === false ? "Not done: " + r.reason : done; edit = ""; } catch (e) { msg = e.message === "locked" ? "" : "Not done: " + e.message; }
      busy = ""; await load(); scrollTo(0, 0);
    };
    if (a === "alYes") { const n = document.querySelectorAll("#alDraft .ch input").length; return go("yes", { do: "approve", id: forId, keep: [...Array(n).keys()].filter(k => !off.has(k)), text }, "Approved. New headlines are judged with it from now on."); }
    if (a === "alNo") { if (was !== "no") { sure = "no"; return render(); } return go("no", { do: "reject", id: forId }, "Not used. The algorithm stays as it was."); }
    if (a === "alWrite") return go("write", { do: "write" }, "Written.");
    if (a === "alEdit") { edit = b.dataset.n; draftText = last[edit === "feed-base" ? "base" : "lessons"].text; return render(); }
    if (a === "alStop") { edit = ""; return render(); }
    if (a === "alSave") return go("edit", { do: "edit", name: edit, text: draftText }, "Saved. New headlines are judged with it from now on.");
    if (a === "alAgain") { const id = +b.dataset.id; if (was !== "again" + id) { sure = "again" + id; return render(); } return go("again", { do: "again", id }, "In use again, as a new version."); }
    if (a === "alShow") { const k = b.dataset.k; if (one?.k === k) { one = null; return render(); } try { const r = await get(k); one = { k, text: r.one?.text || "Not found." }; } catch (e) { msg = e.message; } return render(); }
  }
  window.MKTAlgo = { html: d => html(last = d), act };
})();
