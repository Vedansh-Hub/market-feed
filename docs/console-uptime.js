// UptimeRobot section of the Console's Limits tab (owner, 26 Dec): MKTUptime.html(answer of GET /ai/uptime) → HTML.
// The numbers come from worker/uptime.js. Text from UptimeRobot always goes through esc().
(() => {
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const css = document.createElement("style");
  css.textContent = `.upt .um{padding:12px 16px;border-top:1px solid var(--line)}.upt .um:first-child{border-top:0}
.upt .ut{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.upt .ut b{overflow-wrap:anywhere}
.upt .ud{width:9px;height:9px;border-radius:50%;background:#8a8f98;flex:none}.upt .ud.up{background:#2e9e5b}.upt .ud.down{background:#d23f31}
.upt .un{color:var(--grey);font-size:13.5px;margin-top:4px;overflow-wrap:anywhere}
.upt .ul{margin:8px 0 0;padding:0;list-style:none;font-size:13.5px}.upt .ul li{padding:5px 0;border-top:1px dashed var(--line);overflow-wrap:anywhere}
.upt summary{cursor:pointer;margin-top:8px;font-size:13.5px;font-weight:600}`;
  document.head.append(css);
  const when = t => new Date(t).toLocaleString("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).replace(/ (am|pm)$/i, x => x.toUpperCase());
  const long = ms => { const m = Math.max(1, Math.round(ms / 60e3)); return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${Math.floor(m / 1440)} d${Math.floor(m % 1440 / 60) ? ` ${Math.floor(m % 1440 / 60)} h` : ""}`; };
  const pct = v => v == null ? "–" : v >= 100 ? "100%" : v.toFixed(2) + "%";
  const STATE = { up: "Up", down: "Down", paused: "Paused", new: "Not checked yet", unknown: "Unknown" };
  const line = d => `<li><b>${when(d.at)}</b> · ${d.open ? `down for ${long(d.for)} so far` : `down ${long(d.for)}`}${d.why ? ` · ${esc(d.why)}` : ""}</li>`;
  function one(m) {
    const few = m.downs.slice(0, 3), rest = m.downs.slice(3);
    return `<div class="um"><div class="ut"><span class="ud ${esc(m.state)}"></span><b>${esc(m.name)}</b><span>${STATE[m.state] || "Unknown"}</span></div>
      <div class="un">${esc(m.url)}</div>
      <div class="un">Uptime: 7 days ${pct(m.up.d7)} · 30 days ${pct(m.up.d30)}${m.ms ? ` · answers in ${Math.round(m.ms)} ms` : ""}</div>
      ${few.length ? `<ul class="ul">${few.map(line).join("")}</ul>` : `<div class="un">No incidents on record.</div>`}
      ${rest.length ? `<details><summary>${rest.length} older</summary><ul class="ul">${rest.map(line).join("")}</ul></details>` : ""}</div>`;
  }
  function html(u) {
    if (!u || u.on == null) return `<div class="box upt"><div class="um un">UptimeRobot's data isn't available right now.</div></div>`;
    if (!u.on) return `<div class="box upt"><div class="um"><b>Not connected yet</b><div class="un">Save UptimeRobot's Read-only API key in Cloudflare as the secret UPTIMEROBOT_KEY.</div></div></div>`;
    const err = u.error ? `<div class="um un"><b>UptimeRobot didn't answer</b> (${esc(u.error)}).${u.at ? ` This is from ${when(u.at)}.` : ""}</div>` : "";
    return `<div class="box upt">${err}${u.list.map(one).join("") || (err ? "" : `<div class="um un">No monitors in this account.</div>`)}</div>`;
  }
  // For a Dashboard note: the names of what is down now.
  const down = u => (u?.list || []).filter(m => m.state === "down").map(m => m.name);
  window.MKTUptime = { html, down };
})();
