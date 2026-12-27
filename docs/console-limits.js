// Two pages of the Console's System group (owner, 26 Dec), both from the same answer:
// Limits = every limit, credit, plan and end date the site depends on, one card per service.
// Spending = what each service costs and the limits set there (worker/spend.js).
// Data: GET /ai/limits (worker/limits.js, where a new limit gets its row). This file only draws it.
// MKTLimits.show(element, answer, { call(body) → answer, got(answer), api, up = GET /ai/uptime, page: "limits" | "spending" }) · .busy() = the owner is typing here · .name(row)
(() => {
  const css = `
.lm{padding:6px 20px 30px;font-variant-numeric:tabular-nums}
.lm .top{display:flex;flex-wrap:wrap;gap:10px 14px;align-items:center;margin-bottom:14px}
.lm .sum{flex:1 1 260px;font-size:17px;font-weight:700;line-height:1.35}.lm .sum small{display:block;font-size:13px;font-weight:400;color:var(--grey);margin-top:2px}
.lm .top .btns{display:flex;flex-wrap:wrap;gap:8px}
.lm .cols{columns:2;column-gap:14px}
.lm .cd{break-inside:avoid;border:1px solid var(--line);border-radius:14px;margin:0 0 14px;overflow:hidden;background:var(--panel)}
.lm .ch{display:flex;align-items:center;gap:8px;padding:12px 16px;font-weight:700;font-size:15px;border-bottom:1px solid var(--line)}
.lm .ch .st{margin-left:auto;font-size:12px;font-weight:600;color:var(--grey);background:none;padding:0;white-space:nowrap}.lm .ch .st.out{color:var(--red)}.lm .ch .st.low{color:var(--amber)}
.lm summary.ch{cursor:pointer;list-style:none}.lm summary.ch::-webkit-details-marker{display:none}.lm details:not([open])>.ch{border-bottom:0}
.lm summary.ch::after{content:"";width:7px;height:7px;border:solid var(--grey);border-width:0 1.8px 1.8px 0;transform:rotate(45deg) translate(-2px,-2px);flex:none}.lm details[open]>.ch::after{transform:rotate(225deg) translate(-2px,-2px)}
.lm .lr{padding:11px 16px;border-bottom:1px solid var(--line)}.lm .lr:last-child{border-bottom:0}
.lm .l{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 8px}.lm .l .nm{flex:1 1 0;min-width:120px;font-weight:600;font-size:14px;overflow-wrap:anywhere}
.lm .l .dot{position:relative;top:-1px}.lm .dot.n{margin:0;padding:0;background:none;box-shadow:inset 0 0 0 1.5px var(--grey)}
.lm .v{margin-left:auto;font-size:13.5px;font-weight:600;white-space:nowrap}.lm .v i{font-style:normal;font-weight:400;color:var(--grey)}
.lm .b{height:6px;border-radius:3px;background:var(--chip);margin:7px 0 0 16px;overflow:hidden}.lm .b i{display:block;height:100%;border-radius:3px;background:var(--blue)}.lm .s-low .b i{background:var(--amber)}.lm .s-out .b i{background:var(--red)}
.lm .t{margin:4px 0 0 16px;font-size:13px;line-height:1.45;color:var(--grey);overflow-wrap:anywhere}.lm .s-low .t b{color:var(--amber)}.lm .s-out .t b{color:var(--red)}.lm .t a{color:var(--blue);font-weight:600;text-decoration:none}
.lm h2{margin:22px 0 4px;font-size:17px}.lm h2+p{margin:0 0 10px}
.lm p{font-size:13.5px;color:var(--grey);line-height:1.5}
.lm form{display:flex;flex-wrap:wrap;gap:8px;align-items:end;padding:12px 16px;border-bottom:1px solid var(--line)}.lm form:last-child{border-bottom:0}
.lm label{flex:1 1 130px;font-size:12.5px;font-weight:600;color:var(--grey)}.lm label.wd{flex-basis:220px}.lm label input{margin-top:3px;min-height:40px;font-size:16px}
.lm form b{flex:1 0 100%;font-size:14px}.lm form b small{display:block;font-weight:400;font-size:13px;color:var(--grey);margin-top:2px;line-height:1.45}
.lm .er{flex:1 0 100%;color:var(--red);font-size:13px;font-weight:600}.lm .er:empty{display:none}
.lm ol{margin:0;padding:4px 16px 14px 36px;font-size:14px;line-height:1.6}.lm ol a{color:var(--blue);font-weight:600}.lm code{font-size:13px;background:var(--chip);border-radius:5px;padding:1px 5px;overflow-wrap:anywhere}
.lm .h{display:grid;grid-template-columns:104px 1fr;gap:2px 10px;padding:9px 16px;border-bottom:1px solid var(--line);font-size:13.5px}.lm .h:last-child{border-bottom:0}.lm .h time{color:var(--grey)}.lm .h span{overflow-wrap:anywhere}.lm .h small{display:block;color:var(--grey);font-size:13px}
.lm .sp{margin-bottom:22px}.lm .sp .ch .cc{margin-left:auto;display:flex;gap:4px}.lm .sp .ch .cc button{min-width:38px;padding:3px 10px}.lm .sp .ch .cc button[aria-pressed=true]{background:var(--ink);color:var(--panel);border-color:var(--ink)}
.lm .big{display:grid;grid-template-columns:repeat(3,1fr);border-bottom:1px solid var(--line)}.lm .big div{padding:12px 16px;border-right:1px solid var(--line);font-size:13px;color:var(--grey)}.lm .big div:last-child{border-right:0}.lm .big b{display:block;font-size:22px;color:var(--ink);line-height:1.25}
.lm .sr{display:grid;grid-template-columns:minmax(0,1fr) 92px 104px minmax(0,250px);gap:2px 14px;padding:11px 16px;border-bottom:1px solid var(--line);align-items:start}.lm .sr:last-child{border-bottom:0}
.lm .sr.hd{padding:8px 16px;font-size:12px;font-weight:600;color:var(--grey)}.lm .sr .m{text-align:right;font-weight:600;font-size:14px;white-space:nowrap}.lm .sr.hd .m{font-size:12px}.lm .sr .m small{display:none}
.lm .sr .sn{font-weight:600;font-size:14px}.lm .sr .sn small{display:block;font-weight:400;font-size:13px;color:var(--grey);line-height:1.45;margin-top:2px}.lm .sr .cp{font-size:13px;line-height:1.45}.lm .sr .cp span{display:block}.lm .sr .cp .none{color:var(--grey)}.lm .sr .cp a{color:var(--blue);font-weight:600;text-decoration:none}
.lm label select{display:block;width:100%;margin-top:3px;min-height:40px;font:inherit;font-size:16px;color:var(--ink);background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:0 8px}.lm form[data-lm=months] label{flex:1 1 30%;min-width:140px}
@media(max-width:1100px){.lm .cols{columns:1}}
@media(max-width:1000px){.lm .sr{grid-template-columns:1fr 1fr;}.lm .sr.hd{display:none}.lm .sr .sn,.lm .sr .cp{grid-column:1/-1}.lm .sr .m{text-align:left}.lm .sr .m small{display:block;font-weight:400;font-size:12px;color:var(--grey)}.lm .sr .cp{margin-top:3px}}
@media(max-width:360px){.lm .big b{font-size:16px!important}.lm .big div{padding-left:9px!important;padding-right:4px!important}}
@media(max-width:600px){.lm{padding:6px 12px 24px}.lm .lr,.lm .ch,.lm form,.lm .h{padding-left:12px;padding-right:12px}.lm .top .btns button{flex:1 1 auto}.lm .h{grid-template-columns:1fr}.lm .big div{padding:10px 8px 10px 12px;font-size:12px}.lm .big b{font-size:18px}.lm .sr{padding:11px 12px}}`;
  document.head.append(Object.assign(document.createElement("style"), { textContent: css }));
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const F = o => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", ...o }), fT = F({ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }), when = t => fT.format(new Date(t));
  const store = (k, v) => { try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch { return null; } };
  const short = n => { const a = Math.abs(n), f = (x, u) => (x >= 99.5 ? Math.round(x) : +x.toFixed(x >= 10 ? 1 : 2)) + u; return a >= 1e9 ? f(n / 1e9, " billion") : a >= 1e6 ? f(n / 1e6, " million") : a >= 1e4 ? Math.round(n / 1e3) + ",000" : Math.round(n).toLocaleString("en-US"); };
  const size = n => n >= 1e9 ? +(n / 1e9).toFixed(1) + " GB" : n >= 1e6 ? Math.round(n / 1e6) + " MB" : Math.round(n / 1e3) + " KB", usd = n => "$" + (n >= 100 || n === Math.round(n) ? Math.round(n).toLocaleString("en-US") : n.toFixed(2));
  const amount = (r, n) => r.unit === "B" ? size(n) : r.unit === "$" ? usd(n) : short(n), words = u => u && !["B", "$"].includes(u) ? " " + u : "";
  const CLS = { ok: "g", low: "a", out: "r", wait: "n", info: "n" }, NAME = { out: "Stopped or used up", low: "Running low" };
  const HOW = { read: "read from the service", count: "counted by us", typed: "from what you typed in" };
  const name = r => /^(cap|own|dom):/.test(r.id) ? r.name : `${r.svc.replace(/ \(.*| and the website/, "")}: ${r.name}`;
  let el, D, A, msg = "", working = "", editing = null, priceOf = "", page = "limits"; // priceOf: a domain whose price is being typed in
  const typing = () => !!el?.isConnected && (el.contains(document.activeElement) && /INPUT/.test(document.activeElement.tagName) || [...el.querySelectorAll("form input")].some(i => i.value !== i.defaultValue));

  function row(r, said) {
    const has = r.used != null && r.max, left = r.left != null, p = has ? r.used / r.max : left && r.max ? 1 - r.left / r.max : null;
    const v = has ? `${amount(r, r.used)} <i>of ${amount(r, r.max)}${esc(words(r.unit))}</i>` : left ? `${amount(r, r.left)} <i>left</i>` : r.used != null ? `${amount(r, r.used)}<i>${esc(words(r.unit))}</i>` : "";
    const bad = NAME[r.s], stops = said && r.stops === said ? "" : r.stops && r.s !== "info" ? `${/^(own|dom|claude:(site|radar)$|x:login|web|cf:(human|key)|gh:key)/.test(r.id) ? "If it stops" : "If it runs out"}: ${/^(AI|You|X|Radar|Cloudflare) /.test(r.stops) && !/^You /.test(r.stops) ? r.stops : r.stops[0].toLowerCase() + r.stops.slice(1)}` : r.stops || "";
    return `<div class="lr s-${r.s}"><div class="l"><span class="dot ${CLS[r.s]}"></span><span class="nm">${esc(r.name)}</span>${v ? `<span class="v">${v}</span>` : ""}</div>
      ${p != null ? `<div class="b"><i style="width:${Math.max(p > 0 ? 1 : 0, Math.min(100, p * 100)).toFixed(1)}%"></i></div>` : ""}
      <div class="t">${r.text ? `${bad ? `<b>${esc(r.text)}</b>` : esc(r.text)}${/\.$/.test(r.text) ? "" : "."} ` : ""}${esc(stops.trim())}${bad && r.since ? ` <span>Since ${esc(when(r.since))}.</span>` : ""}${bad && r.link ? ` <a href="${esc(r.link)}" target="_blank" rel="noopener noreferrer">Open ↗</a>` : ""}</div>
      ${r.mine ? `<div class="t"><button type="button" class="lnk" data-lm="edit" data-id="${esc(r.mine)}">Change</button> · <button type="button" class="lnk" data-lm="drop" data-id="${esc(r.mine)}">Remove</button></div>` : ""}</div>`;
  }
  // ---- Spending: one row per service, in rupees or dollars (the same switch as AI costs)
  const MON = m => new Date(m + "-15").toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const cash = n => { const rs = store("costCur") !== "$", v = rs ? n * D.spend.rs : n; return (rs ? "₹" : "$") + (v >= 100 || rs && v >= 10 || v === 0 ? Math.round(v).toLocaleString(rs ? "en-IN" : "en-US") : v.toFixed(2)); };
  const SRC = { read: "Read from the service", count: "Counted by us", typed: "Typed in by you" };
  function spending() {
    const S = D.spend; if (!S) return ""; const cur = store("costCur") === "$" ? "$" : "rs", past = S.past || [], tot = v => Object.values(v).reduce((a, b) => a + b, 0), missing = S.rows.filter(r => r.ask).length;
    const line = r => `<div class="sr"><div class="sn">${esc(r.name)}<small>${esc(r.text)}. ${r.ask ? `<button type="button" class="lnk" data-lm="price" data-id="${esc(r.ask)}">Type in the price</button>` : r.mine ? `<button type="button" class="lnk" data-lm="edit" data-id="${esc(r.mine)}">Change</button>` : SRC[r.how] + "."}</small></div>
      <div class="m"><small>So far</small>${r.ask ? "?" : cash(r.so)}</div><div class="m"><small>Whole month</small>${r.ask ? "?" : cash(r.month)}</div>
      <div class="cp">${r.caps.map(c => `<span class="${c.s}">${esc(c.t)}</span>`).join("") || (r.fixed || r.ask ? `<span class="none">Fixed price</span>` : "")}${r.link ? `<a href="${esc(r.link)}" target="_blank" rel="noopener noreferrer">Change it there ↗</a>` : ""}</div></div>`;
    return `<section class="cd sp"><div class="ch">What each service costs<span class="cc"><button type="button" data-lm="cur" data-id="rs" aria-pressed="${cur === "rs"}">₹</button><button type="button" data-lm="cur" data-id="$" aria-pressed="${cur === "$"}">$</button></span></div>
      <div class="big"><div><b>${cash(S.so)}</b>this month so far</div><div><b>${cash(S.month)}</b>expected this month</div><div><b>${cash(S.usual * 12)}</b>a year at today's pace</div></div>
      <div class="sr hd"><div>Paid to</div><div class="m">So far</div><div class="m">Whole month</div><div>Limit or alert set there</div></div>${S.rows.map(line).join("")}
      <div class="lr"><div class="t" style="margin:0">Before tax, at ₹${S.rs} a dollar.${missing ? ` ${missing === 1 ? "One price is" : missing + " prices are"} still missing in the sum.` : ""} Yearly prices are spread over the months. Cloudflare's month runs from the 16th to the 16th.</div></div>
      ${past.length ? `<div class="sr hd"><div>Earlier months</div><div class="m"></div><div class="m">Paid</div><div></div></div>${past.map(p => `<div class="sr"><div class="sn">${esc(MON(p.m))}<small>${Object.entries(p.v).filter(e => e[1]).map(([k, v]) => `${esc({ claude: "Site's AI", radar: "Radar's AI", tests: "Test runs", cf: "Cloudflare", gh: "GitHub", x: "X", fixed: "Subscriptions" }[k] || k)} ${cash(v)}`).join(" · ")}</small></div><div class="m"></div><div class="m">${cash(tot(p.v))}</div><div></div></div>`).join("")}` : ""}</section>`;
  }
  const card = (svc, l) => {
    const n = s => l.filter(r => r.s === s).length, st = n("out") ? `<span class="st out">${n("out")} stopped</span>` : n("low") ? `<span class="st low">${n("low")} running low</span>` : n("wait") === l.length ? `<span class="st">not readable yet</span>` : `<span class="st">fine</span>`;
    const ours = l[0].id.startsWith("cap:"), open = ours ? store("limOpen") === "1" || n("out") : true, said = l.map(r => r.stops).find((x, i, a) => x && a.filter(y => y === x).length > l.length / 2 && l.length > 4), order = { out: 0, low: 1 }, // said by most rows = said once, on top
      body = (said ? `<div class="lr"><div class="t" style="margin:0">If one runs out: ${esc(said[0].toLowerCase() + said.slice(1))}</div></div>` : "") + [...l].sort((a, b) => (order[a.s] ?? 2) - (order[b.s] ?? 2)).map(r => row(r, said)).join("");
    return ours ? `<details class="cd" data-lm-ours${open ? " open" : ""}><summary class="ch">${esc(svc)}${st}</summary>${body}</details>` : `<section class="cd"><div class="ch">${esc(svc)}${st}</div>${body}</section>`;
  };
  // ---- warnings on this device: the browser's own push address, kept apart from the bells on the live feed and Radar
  const PUSH = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window, bellOn = () => PUSH && Notification.permission === "granted" && store("limBell") === "1";
  const key64 = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));
  async function bell() {
    const on = !bellOn();
    if (!PUSH) { msg = "This browser can't show notifications. On an iPhone, add MKT Flash to the Home Screen and open the Console from there."; return; }
    if (on && Notification.permission !== "granted" && await Notification.requestPermission() !== "granted") { msg = "Notifications are blocked. Allow them in the browser's settings for this site first."; return; }
    await navigator.serviceWorker.register("sw.js"); const reg = await navigator.serviceWorker.ready; let sub = await reg.pushManager.getSubscription();
    if (on && !sub) { const { key } = await (await fetch(A.api + "push/key", { cache: "no-store" })).json(); sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key64(key) }); }
    if (sub) await A.call({ do: "bell", sub: sub.toJSON(), on });
    store("limBell", on ? "1" : "0"); msg = on ? "On. This device tells you when something runs low, stops or works again." : "Off on this device.";
  }
  const SETUP = {
    cf: ["Cloudflare: exact use, plan and renewal date", `<li>Open <a href="https://dash.cloudflare.com/profile/api-tokens" target="_blank" rel="noopener noreferrer">Cloudflare → API Tokens</a>, tap Create Token, then Create Custom Token.</li><li>Name it "Limits". Under Permissions add two lines: <b>Account · Account Analytics · Read</b> and <b>Account · Billing · Read</b>. It can only read, never change anything.</li><li>Continue, Create Token, copy it.</li><li>In Cloudflare open Workers &amp; Pages → market-flash → Settings → Variables and Secrets → Add. Type: Secret. Name: <code>CF_READ_TOKEN</code>. Paste, Deploy.</li>`],
    gh: ["GitHub: exact test and publish minutes", `<li>Open <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">GitHub → new fine-grained token</a>.</li><li>Name it "Limits", pick the longest expiry. Repository access: Only select repositories → market-feed. Permissions: under Account, <b>Plan · Read-only</b>.</li><li>Generate, copy it.</li><li>Add it in Cloudflare the same way as above, as a Secret called <code>GITHUB_READ_TOKEN</code>.</li>`],
    x: ["X: credit left", `<li>Our X login wasn't allowed to see the credit. Open <a href="https://console.x.com/" target="_blank" rel="noopener noreferrer">console.x.com</a> → your app → Keys and tokens → Bearer Token, copy it.</li><li>Add it in Cloudflare as a Secret called <code>X_BEARER_TOKEN</code>.</li>`],
  };
  // "Outside watchdog" shows only when it needs a look: otherwise UptimeRobot's own card says it all.
  function draw() {
    const l = D.rows, out = l.filter(r => r.s === "out"), low = l.filter(r => r.s === "low"), by = new Map(), own = D.own || {}, dis = working ? " disabled" : "";
    for (const r of l) if (!(r.id === "own:dog" && r.s === "ok" && A.up?.on && !A.up.error)) by.set(r.svc, [...(by.get(r.svc) || []), r]);
    const xBad = l.some(r => r.id === "x:credit" && r.s === "wait" && /didn't/.test(r.text)), todo = [!D.keys.cf && "cf", !D.keys.gh && "gh", xBad && "x"].filter(Boolean), e = editing ? (own.dates || []).find(d => d.id === editing) : null;
    const er = f => `<div class="er" role="alert">${working === "" && msg.startsWith(f + "|") ? esc(msg.slice(f.length + 1)) : ""}</div>`;
    const dateForm = `<form data-lm="date"><b>${e ? "Change this one" : "Add a subscription, a yearly price or an end date"}<small>With a price it counts in your spending. With a date you are warned 30 days before. Example: Claude plan, a domain, a licence.</small></b><label class="wd">Name<input name="name" maxlength="60" autocomplete="off" value="${esc(e?.name || priceOf)}"></label><label>Price<input name="amt" inputmode="decimal" autocomplete="off" value="${esc(e?.amt ?? "")}"></label><label>In<select name="cur"><option value="₹">₹</option><option value="$"${e?.cur === "$" ? " selected" : ""}>$</option></select></label><label>Paid every<select name="every">${[[1, "month"], [12, "year"], [24, "2 years"], [36, "3 years"]].map(([n, t]) => `<option value="${n}"${n === (e?.every || (priceOf === "mktflash.in" ? 36 : 12)) ? " selected" : ""}>${t}</option>`).join("")}</select></label><label>Ends or renews (optional)<input name="end" type="date" value="${esc(e?.end || "")}"></label><label class="wd">What stops then (optional)<input name="note" maxlength="160" autocomplete="off" value="${esc(e?.note || "")}"></label><button class="${e || priceOf ? "main" : ""}"${dis}>${e || priceOf ? "Save" : "Add"}</button>${e ? `<button type="button" data-lm="drop" data-id="${esc(e.id)}">Remove</button>` : ""}${e || priceOf ? `<button type="button" data-lm="stop">Cancel</button>` : ""}${er("date")}</form>`;
    const note = msg && !msg.includes("|") ? esc(msg) : "", checked = `Checked ${D.checked ? esc(when(D.checked)) : "for the first time in a few minutes"}, every 10 minutes by itself`, check = `<button type="button" data-lm="check"${dis}>${working === "check" ? "Asking them…" : "Check now"}</button>`;
    if (page === "spending") {
      el.innerHTML = `<div class="lm"><div class="top"><div class="sum"><small>${note || checked}</small></div><div class="btns">${check}</div></div>
      ${spending()}
      <h2>What only you know</h2><p>For the prices and limits no service tells a program.</p>
      <div class="cd">${dateForm}
        <form data-lm="months"><b>Limits you have set at each service<small>Monthly, in dollars, as they stand there. Empty = none. Typing one here doesn't set it there: it is shown above and you are warned near it. The bank's limit = the largest automatic payment your bank lets Cloudflare take.</small></b>${[["site", "Claude, whole site", own.siteMonth], ["radar", "Claude, Radar", own.radarMonth], ["cfAlert", "Cloudflare, email alert", (own.caps || { cfAlert: 10 }).cfAlert], ["cfBank", "Bank's limit per payment", own.caps?.cfBank], ["gh", "GitHub, budget", own.caps?.gh], ["x", "X, spending limit", own.caps?.x]].map(([k, t, v]) => `<label>${t}, $<input name="${k}" inputmode="decimal" autocomplete="off" value="${esc(v ?? "")}"></label>`).join("")}<button${dis}>Save</button>${er("months")}</form></div></div>`;
      return;
    }
    el.innerHTML = `<div class="lm"><div class="top"><div class="sum">${out.length ? `<span class="bad">${out.length} stopped or used up</span>${low.length ? `, ${low.length} running low` : ""}` : low.length ? `${low.length} running low, nothing has stopped` : "Everything is within its limits"}
        <small>${note || checked}</small></div>
      <div class="btns">${check}<button type="button" data-lm="bell" aria-pressed="${bellOn()}"${dis}>${bellOn() ? "Warnings on this device: on" : "Warn me on this device"}</button></div></div>
      <div class="cols">${window.MKTUptime ? MKTUptime.html(A.up) : ""}${[...by].map(([s, x]) => card(s, x)).join("")}</div>
      ${todo.length ? `<h2>To read the exact numbers</h2><p>Each key is made once and can only read. Never send one in a chat: it goes straight into Cloudflare.</p>${todo.map(k => `<details class="cd"><summary class="ch">${esc(SETUP[k][0])}</summary><ol>${SETUP[k][1]}</ol></details>`).join("")}` : ""}
      <h2>What only you know</h2><p>For the things no service tells a program.</p>
      <div class="cd"><form data-lm="credit"><b>Claude credit<small>Type in what <a href="https://platform.claude.com/settings/billing" target="_blank" rel="noopener noreferrer" style="color:var(--blue)">Claude's billing page</a> shows now, and again after each top-up. Our spending is taken off from there.</small></b><label>Credit now, $<input name="usd" inputmode="decimal" autocomplete="off" placeholder="45.20"></label><button class="main"${dis}>Save</button><button type="button" data-lm="auto"${dis}>It tops up by itself</button>${er("credit")}</form>
        ${dateForm}</div>
      <h2>What happened</h2><p>Every time something ran low, stopped or came back. Kept for a year.</p>
      <div class="cd">${D.log.length ? D.log.map(h => `<div class="h"><time>${esc(when(h.at))}</time><span><b class="${h.s === "out" ? "bad" : h.s === "ok" ? "ok" : ""}">${h.s === "out" ? "Stopped or used up" : h.s === "low" ? "Running low" : "Fine again"}</b> · ${esc(h.name)}<small>${esc(h.text)}</small></span></div>`).join("") : `<div class="lr"><div class="t" style="margin-left:0">Nothing yet.</div></div>`}</div></div>`;
  }
  const paint = () => { const y = scrollY; draw(); if (Math.abs(scrollY - y) > 1) scrollTo(0, y); };
  async function run(id, f) {
    if (working) return; working = id; msg = ""; if (id === "check" || id === "bell") paint();
    try { await f(); } catch (e) { if (e.message === "locked") return; msg = (["credit", "months", "date"].includes(id) ? id + "|" : "") + e.message; }
    working = "";
    if (msg.includes("|")) { const x = el.querySelector(`form[data-lm=${id}] .er`); if (x) { x.textContent = msg.split("|")[1]; return; } } // what was typed stays
    paint();
  }
  const save = body => async () => { D = await A.call(body); A.got(D); };
  function wire() {
    el.addEventListener("submit", e => { const f = e.target.closest("form[data-lm]"); if (!f) return; e.preventDefault(); const v = Object.fromEntries(new FormData(f)), k = f.dataset.lm; run(k, async () => { await save({ do: k, ...v, ...(k === "date" && editing ? { id: editing } : {}) })(); if (k === "date") { editing = null; priceOf = ""; } msg = "Saved."; }); });
    el.addEventListener("click", e => { const b = e.target.closest("button[data-lm]"); if (!b) return; const k = b.dataset.lm;
      if (k === "check") run("check", save({ do: "check" })); else if (k === "bell") run("bell", bell); else if (k === "auto") run("credit", save({ do: "credit", auto: 1 })); else if (k === "drop") run("drop", async () => { await save({ do: "drop", id: b.dataset.id })(); editing = null; }); else if (k === "cur") { store("costCur", b.dataset.id); paint(); }
      else { editing = k === "edit" ? b.dataset.id : null; priceOf = k === "price" ? b.dataset.id : ""; paint(); if (editing || priceOf) { const i = el.querySelector("form[data-lm=date] [name=amt]"); i.scrollIntoView({ block: "center" }); i.focus(); } } });
    el.addEventListener("toggle", e => { if (e.target.matches?.("[data-lm-ours]")) store("limOpen", e.target.open ? "1" : "0"); }, true);
  }
  window.MKTLimits = { show(x, d, api) { const first = el !== x; if (api.page !== page) { page = api.page; msg = ""; editing = null; priceOf = ""; } el = x; D = d; A = api; if (first) wire(); paint(); }, busy: typing, name };
})();
