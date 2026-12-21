// Posting to MKT Flash's own X account (@mktFlashfeed) (owner, 21 Dec). ADMIN-ONLY: every /ai/x/* answer is behind the
// master key (aiAnswer in worker.js); only /x/callback is public (X sends the owner's browser back there after "Authorize").
// Flow: Console → System → X account → "Connect X" → POST /ai/x/connect gives X's authorize address (OAuth 2.0 with PKCE;
// new X apps can't use the old OAuth 1.0a keys) → the owner approves as @mktFlashfeed → GET /x/callback swaps the code for
// tokens and keeps them in D1 meta "x_auth" → back to the Console. The access token lasts 2 h; the refresh token
// ("offline.access") makes a new one when needed (X replaces the refresh token each time: always keep the newest).
// Posting: the Share → X menu on an admin device sends the X-sized picture (drawn on the device, docs/share.js) + the text
// → POST /ai/x/post → media upload + post. X charges per post (pay-per-use, ~$0.015; a post WITH A LINK ~$0.20, so links
// are refused). Daily cap X_POST_MAX (var X_POST_MAX). Secrets: X_CLIENT_ID, X_CLIENT_SECRET (Cloudflare).
// Nothing runs in the background: no timer, no automatic posts.

export const X_POST_MAX = 20;
export const X_POST_USD = 0.015; // pay-per-use price of one post without a link (X price list, Oct 2026)
const AUTH_URL = "https://x.com/i/oauth2/authorize";
const TOKEN_URL = "https://api.x.com/2/oauth2/token";
const REVOKE_URL = "https://api.x.com/2/oauth2/revoke";
const API = "https://api.x.com/2/";
const SCOPES = "tweet.read tweet.write users.read media.write offline.access";
const BACK_OK = /^https:\/\/(www\.)?mktflash\.in\/|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//;
const MAX_IMAGE = 5 * 1024 * 1024; // X's limit for a picture

const istDay = (t = Date.now()) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);
const b64url = u8 => { let s = ""; for (const b of u8) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const rand = n => b64url(crypto.getRandomValues(new Uint8Array(n)));
const challengeOf = async v => b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v))));
export const redirectOf = env => env.X_REDIRECT || "https://api.mktflash.in/x/callback";
const basic = env => "Basic " + btoa(`${env.X_CLIENT_ID}:${env.X_CLIENT_SECRET}`);
const setUp = env => !!(env.X_CLIENT_ID && env.X_CLIENT_SECRET);

let ready = null;
function tables(db) {
  return (ready ||= db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)"),
    db.prepare("CREATE TABLE IF NOT EXISTS x_posts (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, day TEXT NOT NULL, k TEXT, text TEXT, tweet TEXT, user TEXT)"),
  ]).catch(e => { ready = null; throw e; }));
}
const getMeta = async (db, k) => { const r = await db.prepare("SELECT v FROM meta WHERE k = ?").bind(k).first(); try { return r ? JSON.parse(r.v) : null; } catch { return null; } };
const setMeta = (db, k, v) => v == null ? db.prepare("DELETE FROM meta WHERE k = ?").bind(k).run()
  : db.prepare("INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(k, JSON.stringify(v)).run();

// X's error answers come in a few shapes; one readable line.
const xError = (j, status) => String(j?.error_description || j?.detail || j?.errors?.[0]?.message || j?.title || j?.error || `X answered ${status}`).slice(0, 200);

// Step 1: the address the owner opens to approve the app as @mktFlashfeed.
export async function xConnect(env, db, back) {
  if (!setUp(env)) throw Object.assign(new Error("Add X_CLIENT_ID and X_CLIENT_SECRET in Cloudflare first"), { status: 503 });
  await tables(db);
  const state = rand(24), verifier = rand(48);
  await setMeta(db, "x_oauth_pending", { state, verifier, at: Date.now(), back: BACK_OK.test(back || "") ? back : "https://mktflash.in/console" });
  const q = new URLSearchParams({ response_type: "code", client_id: env.X_CLIENT_ID, redirect_uri: redirectOf(env), scope: SCOPES,
    state, code_challenge: await challengeOf(verifier), code_challenge_method: "S256" });
  return { url: AUTH_URL + "?" + q };
}

async function tokenCall(env, form) {
  const r = await fetch(TOKEN_URL, { method: "POST", headers: { Authorization: basic(env), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env.X_CLIENT_ID, ...form }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw Object.assign(new Error(xError(j, r.status)), { status: r.status });
  return j;
}

// Step 2 (public): X sends the browser here with ?code&state. Swap the code for tokens, note who we are, go back.
export async function xCallback(env, db, url) {
  await tables(db);
  const p = await getMeta(db, "x_oauth_pending");
  const back = p?.back || "https://mktflash.in/console";
  const go = res => new Response(null, { status: 302, headers: { Location: back.replace(/#.*$/, "") + "#x=" + res, "Cache-Control": "no-store" } });
  if (!p || p.state !== url.searchParams.get("state") || Date.now() - p.at > 15 * 60e3) return go("expired");
  await setMeta(db, "x_oauth_pending", null); // one use only
  if (url.searchParams.get("error") || !url.searchParams.get("code")) return go("denied");
  try {
    const t = await tokenCall(env, { grant_type: "authorization_code", code: url.searchParams.get("code"), redirect_uri: redirectOf(env), code_verifier: p.verifier });
    const me = await fetch(API + "users/me", { headers: { Authorization: "Bearer " + t.access_token } }).then(r => r.json()).catch(() => ({}));
    await setMeta(db, "x_auth", { access: t.access_token, refresh: t.refresh_token || "", exp: Date.now() + (+t.expires_in || 7200) * 1000,
      user: me?.data?.username || "", uid: me?.data?.id || "", at: Date.now(), scope: t.scope || "" });
    return go("ok");
  } catch (e) { console.log("x callback failed:", e.message); return go("failed"); }
}

// A working access token (refreshed when it has < 2 min left). Throws "Reconnect X" when X no longer accepts ours.
async function accessToken(env, db) {
  const a = await getMeta(db, "x_auth");
  if (!a) throw Object.assign(new Error("X isn't connected yet: Console → X account → Connect X"), { status: 409 });
  if (a.exp - 120e3 > Date.now() && a.access) return a;
  if (!a.refresh) throw Object.assign(new Error("Reconnect X in the Console (no refresh token)"), { status: 409 });
  try {
    const t = await tokenCall(env, { grant_type: "refresh_token", refresh_token: a.refresh });
    const n = { ...a, access: t.access_token, refresh: t.refresh_token || a.refresh, exp: Date.now() + (+t.expires_in || 7200) * 1000, broken: "" };
    await setMeta(db, "x_auth", n);
    return n;
  } catch (e) {
    if (e.status === 400 || e.status === 401) await setMeta(db, "x_auth", { ...a, broken: e.message });
    throw Object.assign(new Error("Reconnect X in the Console (" + e.message + ")"), { status: 409 });
  }
}

export async function xStatus(env, db) {
  await tables(db);
  const a = await getMeta(db, "x_auth"), day = istDay();
  const today = (await db.prepare("SELECT COUNT(*) AS n FROM x_posts WHERE day = ?").bind(day).first())?.n || 0;
  const month = (await db.prepare("SELECT COUNT(*) AS n FROM x_posts WHERE day >= ?").bind(day.slice(0, 8) + "01").first())?.n || 0;
  const recent = (await db.prepare("SELECT at, text, tweet, user FROM x_posts ORDER BY id DESC LIMIT 10").all()).results || [];
  return { setUp: setUp(env), connected: !!a, user: a?.user || "", since: a?.at || null, broken: a?.broken || "",
    today, month, max: +env.X_POST_MAX || X_POST_MAX, usd: X_POST_USD, callback: redirectOf(env), recent };
}

export async function xDisconnect(env, db) {
  await tables(db);
  const a = await getMeta(db, "x_auth");
  if (a?.refresh && setUp(env)) await fetch(REVOKE_URL, { method: "POST", headers: { Authorization: basic(env), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token: a.refresh, token_type_hint: "refresh_token", client_id: env.X_CLIENT_ID }) }).catch(() => {});
  await setMeta(db, "x_auth", null);
  return { ok: true };
}

// Anything X would turn into a link (and charge ~13x for): http(s) addresses and bare domain names like mktflash.in.
export const hasLink = t => /https?:\/\/|www\.|\b[a-z0-9-]+\.(in|com|org|net|io|co|gov|ai|app|news|me|ly)\b/i.test(t);

// body = {k: card key, text, image: base64 (png or jpeg, no "data:" prefix), again?: true = post a card posted before}
export async function xPost(env, db, body) {
  await tables(db);
  const text = String(body?.text || "").replace(/\r/g, "").trim();
  const k = String(body?.k || "").slice(0, 500);
  const image = String(body?.image || "").replace(/^data:[^,]*,/, "").replace(/\s+/g, "");
  if (!text && !image) return [{ error: "Nothing to post" }, 400];
  if ([...text].length > 280) return [{ error: "Text is longer than 280 characters" }, 400];
  if (hasLink(text)) return [{ error: "Remove the link from the text: X charges ~13x more for a post with a link" }, 400];
  if (image && image.length * 0.75 > MAX_IMAGE) return [{ error: "Picture is bigger than X's 5 MB limit" }, 413];
  const max = +env.X_POST_MAX || X_POST_MAX, day = istDay();
  const n = (await db.prepare("SELECT COUNT(*) AS n FROM x_posts WHERE day = ?").bind(day).first())?.n || 0;
  if (n >= max) return [{ error: `Today's limit of ${max} posts is used up` }, 429];
  if (k && !body.again) {
    const was = await db.prepare("SELECT tweet, user FROM x_posts WHERE k = ? AND at > ? ORDER BY id DESC LIMIT 1").bind(k, Date.now() - 864e5).first();
    if (was) return [{ error: "Already posted today", posted: true, url: `https://x.com/${was.user || "i"}/status/${was.tweet}` }, 409];
  }
  let a; try { a = await accessToken(env, db); } catch (e) { return [{ error: e.message }, e.status || 409]; }
  const auth = { Authorization: "Bearer " + a.access, "Content-Type": "application/json" };
  let media = null;
  if (image) {
    const r = await fetch(API + "media/upload", { method: "POST", headers: auth, body: JSON.stringify({ media: image, media_category: "tweet_image" }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j?.data?.id) return [{ error: "Picture upload failed: " + xError(j, r.status) }, 502];
    media = j.data.id;
  }
  const r = await fetch(API + "tweets", { method: "POST", headers: auth, body: JSON.stringify({ ...(text ? { text } : {}), ...(media ? { media: { media_ids: [media] } } : {}) }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j?.data?.id) return [{ error: "X refused the post: " + xError(j, r.status) }, 502];
  await db.prepare("INSERT INTO x_posts (at, day, k, text, tweet, user) VALUES (?, ?, ?, ?, ?, ?)").bind(Date.now(), day, k, text, j.data.id, a.user).run();
  return [{ ok: true, id: j.data.id, url: `https://x.com/${a.user || "i"}/status/${j.data.id}`, today: n + 1, max }, 200];
}
