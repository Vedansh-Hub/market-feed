// UptimeRobot in the Console (owner, 26 Dec; Console → Limits): are our two addresses up, uptime of the last 7 and 30
// days, answer time, past incidents with their reason. UptimeRobot looks from outside, so it also sees what we can't see
// ourselves; its own emails stay the real alarm (if everything is down, the Console is down too).
//
// Secret UPTIMEROBOT_KEY = their READ-ONLY key (it can't change a monitor). Asked every 10 minutes by the timer and when
// the Console is opened, at most once in 2 minutes (free plan: 10 requests a minute); the last answer stays in meta "uptime" and is shown with its age when
// UptimeRobot doesn't answer. The older "v2" address is used on purpose: one request brings everything.
const URL_V2 = "https://api.uptimerobot.com/v2/getMonitors";
const FRESH = 2 * 60e3, KEEP_LOGS = 50, TIMEOUT = 8000;
const STATE = { 0: "paused", 1: "new", 2: "up", 8: "down", 9: "down" }; // 8 = "seems down"

const num = v => { const n = parseFloat(v); return v == null || v === "" || !Number.isFinite(n) ? null : n; };
const ms = s => +s > 0 ? +s * 1000 : null;
// Their answer → only what the Console shows (nothing secret is passed on: their answer can hold passwords of a monitor).
export function uptimeRead(a, now = Date.now()) {
  if (a?.stat !== "ok" || !Array.isArray(a.monitors)) throw new Error(String(a?.error?.message || "an answer we don't understand").slice(0, 120));
  return a.monitors.map(m => {
    const [d1, d7, d30] = String(m.custom_uptime_ratio || "").split("-").map(num);
    const logs = Array.isArray(m.logs) ? m.logs : [], state = STATE[m.status] || "unknown";
    const downs = logs.filter(l => +l.type === 1 && ms(l.datetime)).sort((x, y) => y.datetime - x.datetime)
      .map((l, i) => {
        const at = ms(l.datetime), open = state === "down" && i === 0;
        return { at, for: open ? now - at : (+l.duration || 0) * 1000, open, why: [l.reason?.code, l.reason?.detail].filter(Boolean).join(" · ").slice(0, 160) || null };
      });
    return { name: String(m.friendly_name || m.url || "?").slice(0, 80), url: String(m.url || "").slice(0, 200), state, every: (+m.interval || 0) / 60,
      up: { d1: d1 ?? null, d7: d7 ?? null, d30: d30 ?? null }, ms: num(m.average_response_time), downs };
  }).sort((x, y) => (y.state === "down") - (x.state === "down"));
}

// {on: false} = no key yet. Else {on, at, list, error?}: error = the newest try failed, list is from `at`.
export async function uptimeStatus(db, key, { get = fetch, now = Date.now() } = {}) {
  if (!key) return { on: false };
  let old = null;
  try { old = JSON.parse((await db.all("SELECT v FROM meta WHERE k = 'uptime'"))[0]?.v || "null"); } catch {}
  if (old?.list && now - old.at < FRESH && now >= old.at) return { on: true, at: old.at, list: old.list };
  try {
    const r = await get(URL_V2, { method: "POST", signal: AbortSignal.timeout(TIMEOUT), headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ api_key: String(key).trim(), format: "json", logs: "1", log_types: "1", logs_limit: String(KEEP_LOGS), custom_uptime_ratios: "1-7-30", response_times: "1", response_times_average: "60", response_times_limit: "24" }).toString() });
    if (r.status === 429) throw new Error("asked too often, try again in a minute");
    if (!r.ok) throw new Error(`answer ${r.status}`);
    const list = uptimeRead(await r.json(), now);
    await db.batch([["CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)", []], ["INSERT OR REPLACE INTO meta (k, v) VALUES ('uptime', ?)", [JSON.stringify({ at: now, list })]]]);
    return { on: true, at: now, list };
  } catch (e) {
    const text = e?.name === "TimeoutError" ? "no answer in 8 seconds" : String(e?.message || e).replaceAll(String(key).trim(), "…").slice(0, 160);
    await db.batch([["INSERT OR REPLACE INTO meta (k, v) VALUES ('uptime', ?)", [JSON.stringify({ at: old?.at || null, list: old?.list || null, err: { at: now, text } })]]]).catch(() => {});
    return { on: true, at: old?.at || null, list: old?.list || [], error: text };
  }
}
// For /reads/status: does the key work? Counts only, no names.
export async function uptimeNote(db, key) {
  if (!key) return "no key yet";
  let o = null; try { o = JSON.parse((await db.all("SELECT v FROM meta WHERE k = 'uptime'"))[0]?.v || "null"); } catch {}
  if (!o) return "key saved, not asked yet";
  if (o.err) return "failing: " + o.err.text;
  return `works: ${o.list.length} monitors, ${o.list.filter(m => m.state === "up").length} up, ${o.list.reduce((n, m) => n + m.downs.length, 0)} incidents, read ${new Date(o.at).toISOString()}`;
}
