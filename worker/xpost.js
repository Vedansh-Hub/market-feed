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

export const X_POST_MAX = 50; // owner, 21 Dec: 50 a day (was 20)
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

// The credit left in the X developer account, in dollars (Console → Limits). Our own login first; if X wants the app's own
// key for it, the secret X_BEARER_TOKEN. Throws X's reason when neither is accepted.
export async function xCredit(env, db) {
  await tables(db); if (!await getMeta(db, "x_auth")) throw new Error("X isn't connected");
  let why = "", status = 0;
  for (const token of [async () => (await accessToken(env, db)).access, env.X_BEARER_TOKEN && (async () => env.X_BEARER_TOKEN)].filter(Boolean)) try {
    const r = await fetch(API + "usage/credits", { signal: AbortSignal.timeout(15e3), headers: { Authorization: "Bearer " + await token() } }), j = await r.json().catch(() => ({}));
    if (r.ok && Number.isFinite(j?.data?.total_balance)) return { total: j.data.total_balance, prepaid: j.data.prepaid_balance, free: j.data.free_balance };
    why = xError(j, r.status); status = r.status;
  } catch (e) { why = e.message; status = e.status || 0; }
  throw Object.assign(new Error(why), { status });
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

// ---------- The X review queue (owner, 21 Dec: "share → it goes to the Console, I review and approve, then it posts") ----------
// Share → X on an admin device sends the X-sized picture + the card's words → POST /ai/x/queue. The AI writes a first post
// text at once (worker/tweet.js, the same Opus brief), the owner edits it / asks for another / approves (post now or at a
// time) / rejects in Console → X queue. Scheduled ones go out from the minute cron (xQueueTick, one a minute).
// Pictures are kept in D1 in pieces (a D1 value is at most ~2 MB) and deleted once the post went out or was rejected.
const PIC_PART = 700000;
const Q_KEEP_DAYS = 30;
let qReady = null;
function qTables(db) {
  return (qReady ||= tables(db).then(() => db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS x_queue (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, k TEXT, title TEXT, link TEXT, card TEXT, note TEXT, text TEXT, versions TEXT, state TEXT NOT NULL, due INTEGER, tweet TEXT, url TEXT, err TEXT, done INTEGER)"),
    db.prepare("CREATE INDEX IF NOT EXISTS x_queue_state ON x_queue (state, due)"),
    db.prepare("CREATE TABLE IF NOT EXISTS x_qpic (q INTEGER NOT NULL, i INTEGER NOT NULL, part TEXT NOT NULL, PRIMARY KEY (q, i))"),
  ])).catch(e => { qReady = null; throw e; }));
}
const OPEN = "('wait','sched','posting','failed')";
const picOf = async (db, id) => ((await db.prepare("SELECT part FROM x_qpic WHERE q = ? ORDER BY i").bind(id).all()).results || []).map(r => r.part).join("");
const dropPic = (db, id) => db.prepare("DELETE FROM x_qpic WHERE q = ?").bind(id).run();
const getQ = (db, id) => db.prepare("SELECT * FROM x_queue WHERE id = ?").bind(+id || 0).first();
const versionsOf = r => { try { return JSON.parse(r?.versions || "[]"); } catch { return []; } };
const checkText = text => [...text].length > 280 ? "Text is longer than 280 characters"
  : hasLink(text) ? "Remove the link from the text: X charges ~13x more for a post with a link" : "";

const savePic = (db, id, image, mime) => {
  const parts = [db.prepare("DELETE FROM x_qpic WHERE q = ?").bind(id)];
  for (let i = 0, n = 0; i < image.length; i += PIC_PART, n++) parts.push(db.prepare("INSERT INTO x_qpic (q, i, part) VALUES (?, ?, ?)").bind(id, n, (n ? "" : mime + ":") + image.slice(i, i + PIC_PART)));
  return db.batch(parts);
};
const mimeOf = s => /^data:image\/jpeg/.test(String(s || "")) ? "jpeg" : "png";
const rawOf = s => String(s || "").replace(/^data:[^,]*,/, "").replace(/\s+/g, "");

// ---------- PIB's daily brief (owner, 22 Dec): once the 6 AM brief is final it joins the queue by itself, text
// "PIB BRIEF - 21st DECEMBER 2026"; the owner approves it whenever there is time. The Worker can't draw, so the picture is
// drawn by the Console the first time the queue is opened (`draw` in the list → POST /ai/x/qpicset) and nothing can be
// posted or scheduled before that. A brief written again while it waits = new picture.
const BRIEF_K = "pib-brief:";
const isBrief = r => String(r?.k || "").startsWith(BRIEF_K);
export function briefTitle(day) {
  const [y, m, d] = day.split("-").map(Number), th = d % 100 >= 11 && d % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][d % 10] || "th";
  return `PIB BRIEF - ${d}${th} ${["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"][m - 1]} ${y}`;
}
const briefCard = br => ("PIB daily brief\n" + br.b.join("\n")).slice(0, 4000);
export async function xQueueBrief(db, br) { // br = {day, n, b: [bullets]}
  await qTables(db);
  const k = BRIEF_K + br.day, title = briefTitle(br.day);
  if (await db.prepare("SELECT id FROM x_queue WHERE k = ? LIMIT 1").bind(k).first()) return false; // once per day, also after a Reject
  await db.prepare("INSERT INTO x_queue (at, k, title, link, card, note, text, versions, state) VALUES (?, ?, ?, ?, ?, '', ?, ?, 'wait')")
    .bind(Date.now(), k, title, `https://mktflash.in/pib?d=${br.day}#brief`, briefCard(br), title, JSON.stringify([title])).run();
  return true;
}
// For the list: the brief to draw, or null when its picture is there and still right.
async function briefToDraw(db, r) {
  const row = await db.prepare("SELECT day, n, b FROM pib_brief WHERE day = ? AND n > 0").bind(r.k.slice(BRIEF_K.length)).first().catch(() => null);
  if (!row) return null;
  const br = { day: row.day, n: row.n, b: JSON.parse(row.b) }, card = briefCard(br);
  if (r.state === "wait" && card !== r.card) { await db.prepare("UPDATE x_queue SET card = ? WHERE id = ?").bind(card, r.id).run(); await dropPic(db, r.id); return br; }
  return await db.prepare("SELECT i FROM x_qpic WHERE q = ? LIMIT 1").bind(r.id).first() ? null : br;
}
export async function xQueueSetPic(db, body) { // {id, image}: the Console's drawing of a waiting brief
  await qTables(db);
  const r = await getQ(db, body?.id), image = rawOf(body?.image);
  if (!r || !isBrief(r) || !["wait", "failed"].includes(r.state)) return [{ error: "Not waiting in the queue" }, 404];
  if (!image) return [{ error: "Picture needed" }, 400];
  if (image.length * 0.75 > MAX_IMAGE) return [{ error: "Picture is bigger than X's 5 MB limit" }, 413];
  await savePic(db, r.id, image, mimeOf(body.image));
  return [{ ok: true }, 200];
}

// suggest(card, rejected) → text (throws on failure). Kept outside so tests can stand in for the AI.
async function addVersion(db, id, suggest, card, rejected) {
  const text = await suggest(card, rejected);
  const r = await getQ(db, id);
  const versions = [...versionsOf(r), text].slice(-10);
  await db.prepare("UPDATE x_queue SET text = ?, versions = ? WHERE id = ?").bind(text, JSON.stringify(versions), id).run();
  return { text, versions };
}

// body = {k, title, link, card (the card's words for the AI), note?, text? (the share menu's suggested post), image (data URL or base64), again?}
export async function xQueueAdd(env, db, body, suggest) {
  await qTables(db);
  const k = String(body?.k || "").slice(0, 500), card = String(body?.card || "").trim().slice(0, 4000);
  const image = rawOf(body?.image), mime = mimeOf(body?.image);
  if (!k || !image) return [{ error: "Picture and card needed" }, 400];
  if (image.length * 0.75 > MAX_IMAGE) return [{ error: "Picture is bigger than X's 5 MB limit" }, 413];
  if (!body.again) {
    const w = await db.prepare(`SELECT id FROM x_queue WHERE k = ? AND state IN ${OPEN} LIMIT 1`).bind(k).first();
    if (w) return [{ error: "This card is already waiting in the X queue", waiting: true, id: w.id }, 409];
  }
  const r = await db.prepare("INSERT INTO x_queue (at, k, title, link, card, note, text, versions, state) VALUES (?, ?, ?, ?, ?, ?, '', '[]', 'wait') RETURNING id")
    .bind(Date.now(), k, String(body.title || "").slice(0, 500), String(body.link || "").slice(0, 500), card, String(body.note || "").trim().slice(0, 300)).first();
  const id = r.id;
  await savePic(db, id, image, mime);
  let text = "", aiErr = "";
  // The share menu's suggested post (owner, 21 Dec evening: the AI box is back in Share → X) comes along as version 1:
  // no second AI call. Without it the AI writes the first version here as before.
  const given = String(body.text || "").replace(/\r/g, "").trim().slice(0, 1000);
  if (given) { text = given; await db.prepare("UPDATE x_queue SET text = ?, versions = ? WHERE id = ?").bind(text, JSON.stringify([text]), id).run(); }
  else if (suggest && card) { try { text = (await addVersion(db, id, suggest, card, [])).text; } catch (e) { aiErr = String(e.message || e).slice(0, 160); } }
  return [{ ok: true, id, text, aiErr }, 200];
}

// The queue for the Console: everything open + the newest 20 finished. No pictures (asked one by one: /ai/x/qpic).
export async function xQueueList(env, db) {
  await qTables(db);
  const open = (await db.prepare(`SELECT id, at, k, title, link, card, note, text, versions, state, due, err FROM x_queue WHERE state IN ${OPEN} ORDER BY COALESCE(due, at)`).all()).results || [];
  const done = (await db.prepare("SELECT id, at, title, link, text, state, url, done FROM x_queue WHERE state IN ('posted','rejected') ORDER BY done DESC LIMIT 20").all()).results || [];
  const since = Date.now() - 864e5;
  for (const r of open) {
    r.versions = versionsOf(r);
    const p = r.k ? await db.prepare("SELECT tweet, user FROM x_posts WHERE k = ? AND at > ? ORDER BY id DESC LIMIT 1").bind(r.k, since).first() : null;
    r.postedBefore = p ? `https://x.com/${p.user || "i"}/status/${p.tweet}` : "";
    if (isBrief(r)) { r.brief = true; r.draw = await briefToDraw(db, r); }
    delete r.k; delete r.card;
  }
  return { open, done, x: await xStatus(env, db) };
}

export async function xQueuePic(db, id) {
  await qTables(db);
  const s = await picOf(db, +id || 0);
  if (!s) return [{ error: "No picture (already posted or rejected)" }, 404];
  const m = /^(png|jpeg):/.exec(s);
  return [{ image: `data:image/${m ? m[1] : "png"};base64,` + (m ? s.slice(m[0].length) : s) }, 200];
}

export async function xQueueSuggest(db, body, suggest) {
  await qTables(db);
  const r = await getQ(db, body?.id);
  if (!r || !["wait", "failed"].includes(r.state)) return [{ error: "Not waiting in the queue" }, 404];
  const rejected = [...versionsOf(r), ...(body.current ? [String(body.current)] : [])].slice(-5);
  try { return [await addVersion(db, r.id, suggest, r.card, rejected), 200]; }
  catch (e) { return [{ error: "AI error: " + String(e.message || e).slice(0, 160) }, 502]; }
}

// The actual post of a queue item (now, or from the cron when it is due).
async function postQueued(env, db, r, text) {
  await db.prepare("UPDATE x_queue SET state = 'posting', text = ?, err = '', due = ? WHERE id = ?").bind(text, Date.now(), r.id).run();
  const s = await picOf(db, r.id);
  const [o, status] = await xPost(env, db, { k: r.k, text, image: s.replace(/^(png|jpeg):/, ""), again: true });
  if (status !== 200) {
    await db.prepare("UPDATE x_queue SET state = 'failed', err = ? WHERE id = ?").bind(String(o.error || "Couldn't post"), r.id).run();
    return [o, status];
  }
  await db.prepare("UPDATE x_queue SET state = 'posted', tweet = ?, url = ?, done = ? WHERE id = ?").bind(o.id, o.url, Date.now(), r.id).run();
  await dropPic(db, r.id);
  return [o, 200];
}

// body = {id, text, due?: ms (later = scheduled; missing / past = post now)}
export async function xQueueApprove(env, db, body) {
  await qTables(db);
  const r = await getQ(db, body?.id);
  if (!r || !["wait", "sched", "failed"].includes(r.state)) return [{ error: "Not waiting in the queue" }, 404];
  const text = String(body.text ?? r.text ?? "").replace(/\r/g, "").trim();
  const bad = checkText(text); if (bad) return [{ error: bad }, 400];
  if (isBrief(r) && !(await db.prepare("SELECT i FROM x_qpic WHERE q = ? LIMIT 1").bind(r.id).first())) return [{ error: "The picture isn't drawn yet: open the X queue again in a moment" }, 409];
  const due = +body.due || 0;
  if (due > Date.now() + 60e3) {
    if (due > Date.now() + 14 * 864e5) return [{ error: "Pick a time within the next 14 days" }, 400];
    await db.prepare("UPDATE x_queue SET state = 'sched', due = ?, text = ?, err = '' WHERE id = ?").bind(due, text, r.id).run();
    return [{ ok: true, scheduled: due }, 200];
  }
  return postQueued(env, db, r, text);
}

// body = {id, action: "reject" | "unschedule" | "save", text?, note?}
export async function xQueueEdit(db, body) {
  await qTables(db);
  const r = await getQ(db, body?.id);
  if (!r || !["wait", "sched", "failed"].includes(r.state)) return [{ error: "Not waiting in the queue" }, 404];
  if (body.action === "reject") {
    await db.prepare("UPDATE x_queue SET state = 'rejected', done = ? WHERE id = ?").bind(Date.now(), r.id).run();
    await dropPic(db, r.id);
  } else if (body.action === "unschedule") {
    await db.prepare("UPDATE x_queue SET state = 'wait', due = NULL WHERE id = ?").bind(r.id).run();
  } else if (body.action === "save") {
    if (r.state === "sched") return [{ error: "Cancel the schedule first, then change the text" }, 409]; // it was let through with the PIN as it is
    const text = String(body.text ?? r.text ?? "").replace(/\r/g, "").trim().slice(0, 1000);
    await db.prepare("UPDATE x_queue SET text = ? WHERE id = ?").bind(text, r.id).run();
  } else return [{ error: "action must be reject, unschedule or save" }, 400];
  return [{ ok: true }, 200];
}

// Minute cron: one due scheduled post a minute; a post stuck in "posting" for 10 min goes to failed; old rows go.
export async function xQueueTick(env, db, now = Date.now()) {
  if (!setUp(env)) return null;
  await qTables(db);
  await db.prepare("UPDATE x_queue SET state = 'failed', err = 'Posting was cut off: check X before trying again' WHERE state = 'posting' AND due < ?").bind(now - 600e3).run();
  if (new Date(now).getUTCMinutes() === 11) {
    const old = (await db.prepare("SELECT id FROM x_queue WHERE state IN ('posted','rejected') AND done < ?").bind(now - Q_KEEP_DAYS * 864e5).all()).results || [];
    for (const o of old) { await dropPic(db, o.id); await db.prepare("DELETE FROM x_queue WHERE id = ?").bind(o.id).run(); }
  }
  const r = await db.prepare("SELECT * FROM x_queue WHERE state = 'sched' AND due <= ? ORDER BY due LIMIT 1").bind(now).first();
  if (!r) return { due: 0 };
  const [o, status] = await postQueued(env, db, r, r.text || "");
  return { posted: status === 200 ? o.id : null, error: status === 200 ? "" : o.error };
}

export async function xQueueCounts(db) {
  await qTables(db);
  const r = await db.prepare("SELECT SUM(state = 'wait') AS wait, SUM(state = 'sched') AS sched, SUM(state = 'failed') AS failed FROM x_queue WHERE state IN ('wait','sched','failed')").first();
  return { wait: r?.wait || 0, sched: r?.sched || 0, failed: r?.failed || 0 };
}
