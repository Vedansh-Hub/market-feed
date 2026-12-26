// UptimeRobot's card in Console → Limits (owner, 26 Dec): MKTUptime.html(answer of GET /ai/uptime) → one card.
// The numbers come from worker/uptime.js; the look (.cd, .ch, .lr, .t) from console-limits.js. Their text goes through esc().
(() => {
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fT = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }), when = t => fT.format(new Date(t));
  const long = ms => { const m = Math.max(1, Math.round(ms / 60e3)), h = Math.floor(m / 60); return m < 60 ? `${m} min` : h < 24 ? `${h} h${m % 60 ? ` ${m % 60} min` : ""}` : `${Math.floor(h / 24)} d${h % 24 ? ` ${h % 24} h` : ""}`; };
  const pct = v => v == null ? "–" : v >= 100 ? "100%" : v.toFixed(2) + "%";
  const STATE = { up: ["g", "Up"], down: ["r", "Down"], paused: ["n", "Paused"], new: ["n", "Not checked yet"], unknown: ["n", "Unknown"] };
  const line = d => `<div class="t"><b style="color:var(--ink)">${when(d.at)}</b> · ${d.open ? `down for ${long(d.for)} so far` : `down ${long(d.for)}`}${d.why ? ` · ${esc(d.why)}` : ""}</div>`;
  function one(m) {
    const [dot, word] = STATE[m.state] || STATE.unknown, rest = m.downs.slice(3);
    return `<div class="lr${m.state === "down" ? " s-out" : ""}"><div class="l"><span class="dot ${dot}"></span><span class="nm">${esc(m.name)}</span><span class="v">${word}</span></div>
      <div class="t">${esc(m.url)}<br>Up ${pct(m.up.d7)} of the last 7 days, ${pct(m.up.d30)} of 30${m.ms ? ` · answers in ${(m.ms / 1000).toFixed(1)} s` : ""}</div>
      ${m.downs.slice(0, 3).map(line).join("") || `<div class="t">No incidents on record.</div>`}
      ${rest.length ? `<details><summary class="t" style="cursor:pointer;font-weight:600">${rest.length} earlier</summary>${rest.map(line).join("")}</details>` : ""}</div>`;
  }
  const say = (b, t) => `<div class="lr"><div class="t" style="margin:0">${b ? `<b style="color:var(--ink)">${b}</b> ` : ""}${t}</div></div>`;
  function html(u) {
    const l = u?.list || [], n = l.filter(m => m.state === "down").length;
    const st = n ? `<span class="st out">${n} down</span>` : `<span class="st">${!u || u.on == null || u.error ? "no answer" : !u.on ? "not connected" : l.length ? "all up" : ""}</span>`.replace("all up", l.every(m => m.state === "up") ? "all up" : "none down");
    const body = !u || u.on == null ? say("", "Its numbers aren't available right now.")
      : !u.on ? say("Not connected yet.", "Save UptimeRobot's Read-only API key in Cloudflare as the secret <code>UPTIMEROBOT_KEY</code>.")
      : (u.error ? say("UptimeRobot didn't answer", `(${esc(u.error)}).${u.at ? ` This is from ${when(u.at)}.` : ""}`) : "") + (l.map(one).join("") || (u.error ? "" : say("", "No monitors in this account.")));
    return `<section class="cd"><div class="ch">Is the site up? (UptimeRobot)${st}</div>${body}</section>`;
  }
  window.MKTUptime = { html };
})();
