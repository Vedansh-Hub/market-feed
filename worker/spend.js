// Spending (owner, 26 Dec: "I should also see those spendings … and what limits I have set on each of those"; Console → System → Spending).
// One row per service we pay: this month so far, what the month will come to, and every limit that is set there.
//   how    read (the service's own number) | count (counted by us) | typed (the owner typed it in)
//   caps   [{ t, s }]  s: stop (the service stops there) | mail (only an email) | none
// A NEW SERVICE THAT COSTS MONEY GETS A ROW HERE. All sums in dollars, before tax. Nothing here asks a service: worker/limits.js does.
import { costOf } from "./aicost.js";

export const RS = 93; // rupees a dollar, as in docs/console-costs.js
const DAY = 864e5, istDay = t => new Date(t + 330 * 60e3).toISOString().slice(0, 10);
const usd = n => "$" + (n >= 100 || n === Math.round(n) ? Math.round(n) : n.toFixed(2));
const sum = (l, f) => l.reduce((n, x) => n + f(x), 0);

// What each included amount of the Workers plan is, and the price beyond it: [id, name, included, unit, $ per one more].
export const PLAN = [
  ["req", "Requests to our Worker", 10e6, "requests", 0.30 / 1e6], ["cpu", "Computing time", 30e6, "ms", 0.02 / 1e6],
  ["doReq", "Live rooms: requests (feed, chat, sync)", 1e6, "requests", 0.15 / 1e6], ["doDur", "Live rooms: running time", 400e3, "GB-seconds", 12.5 / 1e6],
  ["d1r", "Main database: rows read", 25e9, "rows", 0.001 / 1e6], ["d1w", "Main database: rows written", 50e6, "rows", 1 / 1e6],
  ["doR", "Live rooms: rows read", 25e9, "rows", 0.001 / 1e6], ["doW", "Live rooms: rows written", 50e6, "rows", 1 / 1e6],
  ["r2a", "Backup storage: files written", 1e6, "actions", 4.5 / 1e6], ["r2b", "Backup storage: files read", 10e6, "actions", 0.36 / 1e6],
];
// How much of the plan's month has passed (never less than a day's worth, or the forecast jumps about).
export const passed = (cf, now) => Math.max(0.03, (Math.min(now, cf.to) - cf.from) / (cf.to - cf.from));
// Cloudflare's month: the plan's price, the extra so far (its own bill when it shows one, else our sum) and by the end.
export function cfCost(cf, now) {
  const part = passed(cf, now), over = (n, r) => Math.max(0, n - r[2]) * r[4], n = r => cf.n?.[r[0]] || 0;
  const paid = (cf.plans || []).filter(p => +p.price > 0 && !/cancel|expired/i.test(p.state || "")), price = paid.length ? sum(paid, p => /year|annual/i.test(p.every || "") ? p.price / 12 : +p.price) : 5;
  const ours = sum(PLAN, r => over(n(r), r)), extra = cf.bill ? cf.bill.usd : ours, first = [...PLAN].sort((a, b) => n(b) / b[2] - n(a) / a[2])[0];
  return { price, extra, will: Math.max(extra, sum(PLAN, r => over(n(r) / part, r))), first: { name: first[1], p: n(first) / first[2] } };
}
// A price the owner typed in, per month in dollars.
export const perMonth = d => d.amt ? d.amt / (d.cur === "$" ? 1 : RS) / (d.every || 12) : 0;

// L = the table `lim`, own = what the owner typed in, use = rows of ai_use since the 1st, x = xStatus, domains = [names].
export function spendRows({ L, own, use, tests = [], x, radarDay, domains }, now) {
  const day = istDay(now), month = day.slice(0, 7), [y, m, d] = day.split("-").map(Number), days = new Date(Date.UTC(y, m, 0)).getUTCDate(), rows = [], caps = own.caps || { cfAlert: 10 }; // the $10 alert: owner, 17 Dec
  // --- Claude: every answer is counted by us (ai_use). Whole days of the last week give the pace.
  const week = [1, 2, 3, 4, 5, 6, 7].map(i => istDay(now - i * DAY)), isRadar = r => r.page === "Radar";
  for (const [id, name, mine, cap] of [["claude", "Claude: the site's AI", r => !isRadar(r), own.siteMonth], ["radar", "Claude: Radar's AI", isRadar, own.radarMonth]]) {
    const l = use.filter(mine), had = week.filter(w => l.some(r => r.day === w)), pace = had.length ? sum(l.filter(r => had.includes(r.day)), costOf) / had.length : 0;
    const so = sum(l.filter(r => r.day.startsWith(month)), costOf), today = sum(l.filter(r => r.day === day), costOf), from = l.map(r => r.day).filter(k => k.startsWith(month)).sort()[0];
    rows.push({ id, name, how: "count", so, month: so - today + Math.max(today, pace) + pace * (days - d), pace: pace * 30, link: "https://platform.claude.com/settings/limits",
      text: `Grows with the news, not with readers${from && from > month + "-01" ? `. Counted since ${+from.slice(8)} ${new Date(from).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}` : ""}`,
      caps: [cap ? { t: `Stops at ${usd(cap)} a month`, s: "stop" } : { t: "Monthly limit: not typed in", s: "none" }, ...(id === "radar" && radarDay ? [{ t: `Our own stop at ${usd(radarDay)} a day`, s: "stop" }] : [])] });
  }
  // --- Tests we run outside the site, on the site's key: only what was really run, no forecast (aicost.js ai_test)
  const ran = tests.filter(r => r.day.startsWith(month));
  if (ran.length) rows.push({ id: "tests", name: "Claude: our test runs", how: "count", so: sum(ran, costOf), month: sum(ran, costOf), pace: 0, link: "https://platform.claude.com/settings/limits", text: `${new Set(ran.map(r => r.run)).size} tests this month, only when we try a change`, caps: [{ t: "Counts towards the site key's limit", s: "none" }] });
  // --- Cloudflare: the plan and what goes beyond it
  const cf = L.cf?.v, link = "https://dash.cloudflare.com/?to=/:account/billing";
  if (cf) {
    const c = cfCost(cf, now), hard = (cf.caps || []).filter(p => p.on && p.block), mail = (cf.caps || []).filter(p => p.on && !p.block), what = p => p.product === "workers" ? "Worker" : p.product === "durable_objects" ? "live rooms" : p.product;
    rows.push({ id: "cf", name: "Cloudflare", how: "read", so: c.price + c.extra, month: c.price + c.will, link, from: cf.from,
      text: `${usd(c.price)} plan + ${usd(c.extra)} extra so far. Grows with readers. ${c.first.name}: ${Math.round(c.first.p * 100)}% of what the plan includes`,
      caps: [...hard.map(p => ({ t: `Stops the ${what(p)} at ${usd(p.usd)}`, s: "stop" })), ...(cf.caps && !hard.length ? [{ t: "No hard stop set: extra use is charged", s: "none" }] : []), ...mail.map(p => ({ t: `Email at ${usd(p.usd)} (${what(p)})`, s: "mail" })),
        ...(caps.cfAlert ? [{ t: `Email at ${usd(caps.cfAlert)}`, s: "mail" }] : []), ...(caps.cfBank ? [{ t: `Your bank allows ${usd(caps.cfBank)} a payment`, s: "stop" }] : [])] });
  } else rows.push({ id: "cf", name: "Cloudflare", how: "typed", so: 5, month: 5, link, text: "$5 plan. The extra can't be read right now", caps: caps.cfAlert ? [{ t: `Email at ${usd(caps.cfAlert)}`, s: "mail" }] : [] });
  // --- GitHub
  const gh = L.gh?.v, g = gh?.usd || 0, will = g / Math.max(0.03, (now - Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), 1)) / DAY / days);
  const later = gh && !gh.priv ? Math.max(0, gh.min - 2000) * 0.006 : 0;
  rows.push({ id: "gh", name: "GitHub", how: gh ? "read" : "typed", so: g, month: Math.max(g, will), link: "https://github.com/settings/billing/budgets",
    text: !gh ? "Can't be read right now" : gh.priv ? "Minutes beyond the 2,000 free ones" : `Free while the project is public. The same ${Math.round(gh.min).toLocaleString("en-US")} minutes would cost ${usd(later)} once it is private`,
    caps: [caps.gh != null ? { t: `Stops at ${usd(caps.gh)} a month`, s: "stop" } : { t: "Budget: not typed in", s: "none" }] });
  // --- X
  if (x?.connected) { const so = x.month * (x.usd || 0.015), left = L.x?.v?.total;
    rows.push({ id: "x", name: "X (@mktFlashfeed)", how: "count", so, month: so / d * days, link: "https://console.x.com/", text: `${x.month} posts this month at ${"$" + (x.usd || 0.015)}${left != null ? `. ${usd(left)} credit left` : ""}`,
      caps: [{ t: `Our own stop at ${x.max} posts a day`, s: "stop" }, ...(caps.x != null ? [{ t: `X stops at ${usd(caps.x)}`, s: "stop" }] : [])] }); }
  // --- Domains and subscriptions: the owner types in the price
  const list = own.dates || [], low = s => s.trim().toLowerCase();
  for (const n of domains) if (!list.some(i => low(i.name) === n && i.amt)) rows.push({ id: "dom:" + n, name: n, how: "typed", ask: n, so: 0, month: 0, text: `Website address, ${L["dom:" + n]?.v ? `paid until ${date(L["dom:" + n].v.end)}` : "yearly"}. Price not typed in yet`, caps: [] });
  for (const i of list) if (i.amt) { const p = perMonth(i), end = i.end || L["dom:" + low(i.name)]?.v?.end, every = i.every || 12;
    rows.push({ id: "own:" + i.id, mine: i.id, name: i.name, how: "typed", fixed: 1, so: p, month: p, text: `${i.cur === "$" ? usd(i.amt) : "₹" + i.amt.toLocaleString("en-IN")} every ${every === 1 ? "month" : every === 12 ? "year" : `${every / 12} years`}${end ? `, ${domains.includes(low(i.name)) ? "paid until" : "next on"} ${date(end)}` : ""}`, caps: [] }); }
  return rows;
}
const date = t => new Date(/^\d{4}-\d\d-\d\d$/.test(t) ? t + "T12:00:00+05:30" : t).toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });

// The month's figure of each service, kept so that finished months can be compared. Cloudflare's month starts on the 16th:
// it belongs to the month it started in, so its figure is still written for two weeks after that month is over.
export function keepMonth(L, rows, now) {
  const month = istDay(now).slice(0, 7), out = {}, set = (k, id, v) => { const o = out[k] ||= { ...(L["spend:" + k]?.v || {}) }; o[id] = Math.round(v * 100) / 100; };
  for (const r of rows) if (!r.ask) set(r.from ? istDay(r.from).slice(0, 7) : month, r.id.startsWith("own:") ? "fixed" : r.id, r.id.startsWith("own:") ? sum(rows.filter(x => x.fixed), x => x.so) : r.so);
  return out;
}
export function spendAnswer(L, rows, now) {
  const month = istDay(now).slice(0, 7), past = Object.keys(L).filter(k => k.startsWith("spend:") && k.slice(6) < month).sort().reverse().slice(0, 12).map(k => ({ m: k.slice(6), v: L[k].v }));
  return { rows, so: sum(rows, r => r.so), month: sum(rows, r => r.month), usual: sum(rows, r => r.pace ?? r.month), rs: RS, past };
}
