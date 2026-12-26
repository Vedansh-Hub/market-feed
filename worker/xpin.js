// A PIN for posting on X (owner, 26 Dec): the master key alone can no longer post, schedule or connect X. The owner picks six
// digits and saves them as the Cloudflare secret X_PIN; the Console asks for them once a day. Right PIN = a pass that is good
// until midnight IST on that device. Five wrong PINs = locked until midnight; a different X_PIN in Cloudflare opens it at once.
// No X_PIN = everything works as before the PIN (the Console says so). An X_PIN that isn't six digits = no posting at all.
// Scheduled posts still go out by themselves: they were let through with the PIN when they were scheduled.
// Downloading a backup needs it too (owner, 26 Dec): a copy holds every synced reader's Notebook, so a stolen key isn't enough.
export const PIN_TRIES = 5;
const NEEDS_PIN = ["connect", "post", "approve", "backup"]; // worker.js /ai/x/<these>; "backup" = the download link

const istDay = now => new Date(now + 5.5 * 3600e3).toISOString().slice(0, 10);
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
// Made with the PIN and the X app's secret, neither of which the Console, the master key or the database knows.
async function sign(env, text) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(`${pinOf(env)}|${env.X_CLIENT_SECRET || ""}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)));
}
const pinOf = env => String(env.X_PIN || "").trim();
function same(a, b) { // takes the same time wherever they differ
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const passOf = (env, now) => sign(env, "pass|" + istDay(now));
const triesKey = async (env, now) => `x_pin_tries:${istDay(now)}:${(await sign(env, "tries")).slice(0, 16)}`; // another PIN = a new count

// "off" = no PIN saved in Cloudflare, "bad" = saved, but not six digits, "on".
export const pinState = env => !pinOf(env) ? "off" : /^\d{6}$/.test(pinOf(env)) ? "on" : "bad";
export async function pinOpen(env, pass, now = Date.now()) {
  const s = pinState(env);
  return s === "off" || (s === "on" && typeof pass === "string" && same(pass, await passOf(env, now)));
}
// For the X routes: null = go ahead, else [answer, status].
export async function pinRefusal(env, what, pass, now = Date.now()) {
  if (!NEEDS_PIN.includes(what) || await pinOpen(env, pass, now)) return null;
  return [{ error: pinState(env) === "bad" ? "X_PIN in Cloudflare has to be exactly six digits." : "Type your PIN first.", why: "pin" }, 403];
}
// POST /ai/x/unlock {pin} → {pass}. The try is counted BEFORE the PIN is looked at, so many at once don't get extra tries.
export async function pinUnlock(env, db, pin, now = Date.now()) {
  if (pinState(env) !== "on") return pinState(env) === "bad" ? pinRefusal(env, "post", "", now) : [{ error: "No PIN is set in Cloudflare yet." }, 409];
  if (!/^\d{6}$/.test(String(pin ?? "").trim())) return [{ error: "The PIN is six digits.", why: "pin" }, 400];
  await db.prepare("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)").run();
  const k = await triesKey(env, now);
  const n = +(await db.prepare("INSERT INTO meta (k, v) VALUES (?, '1') ON CONFLICT(k) DO UPDATE SET v = CAST(CAST(v AS INTEGER) + 1 AS TEXT) RETURNING v").bind(k).first()).v;
  const locked = [{ error: "Locked after 5 wrong PINs. It opens again after midnight, or at once if you save a new X_PIN in Cloudflare.", why: "locked" }, 403];
  if (n > PIN_TRIES) return locked;
  if (!same(await sign(env, "pin|" + String(pin).trim()), await sign(env, "pin|" + pinOf(env)))) {
    const left = PIN_TRIES - n;
    return left ? [{ error: `Wrong PIN. ${left} ${left === 1 ? "try" : "tries"} left today.`, why: "pin" }, 403] : locked;
  }
  await db.prepare("DELETE FROM meta WHERE substr(k, 1, 12) = 'x_pin_tries:'").run();
  return [{ ok: true, pass: await passOf(env, now) }, 200];
}
