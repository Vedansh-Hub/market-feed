// Posting to our own X account (worker/xpost.js, admin-only): connect (OAuth 2.0 + PKCE), callback, token refresh,
// picture + text post, link refusal, daily cap, already-posted guard, disconnect. X itself is a stand-in (fetch).
// Run: node test/check-xpost.mjs
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { xConnect, xCallback, xStatus, xPost, xDisconnect, hasLink } from "../worker/xpost.js";

let fails = 0;
const ok = (c, m) => { console.log((c ? "ok  " : "FAIL") + "  " + m); if (!c) fails++; };

const sq = new DatabaseSync(":memory:");
const stmt = q => { const st = sq.prepare(q); let p = []; const o = {
  bind: (...a) => { p = a; return o; },
  run: async () => { st.run(...p); return {}; },
  all: async () => ({ results: st.all(...p) }),
  first: async () => st.get(...p) ?? null, _run: () => st.run(...p) }; return o; };
const db = { prepare: stmt, batch: async list => { for (const s of list) s._run(); return []; } };
const meta = k => { const r = sq.prepare("SELECT v FROM meta WHERE k = ?").get(k); return r ? JSON.parse(r.v) : null; };

// Stand-in X.
const calls = [];
let tokenN = 0, refuseRefresh = false, verifierSeen = "";
globalThis.fetch = async (url, init = {}) => {
  url = String(url); const body = init.body; calls.push({ url, init });
  const js = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });
  if (url.endsWith("/oauth2/token")) {
    const f = new URLSearchParams(body);
    if (!String(init.headers.Authorization).startsWith("Basic ")) return js({ error: "unauthorized_client" }, 401);
    if (f.get("grant_type") === "authorization_code") { verifierSeen = f.get("code_verifier"); if (f.get("code") !== "good") return js({ error: "invalid_request", error_description: "bad code" }, 400); }
    if (f.get("grant_type") === "refresh_token" && (refuseRefresh || f.get("refresh_token") !== "r" + tokenN)) return js({ error: "invalid_grant", error_description: "Value passed for the token was invalid." }, 400);
    tokenN++;
    return js({ token_type: "bearer", access_token: "a" + tokenN, refresh_token: "r" + tokenN, expires_in: 7200, scope: "tweet.write media.write" });
  }
  if (url.endsWith("/users/me")) return js({ data: { id: "42", username: "mktFlashfeed" } });
  if (url.endsWith("/media/upload")) { const b = JSON.parse(body); return b.media && b.media_category === "tweet_image" ? js({ data: { id: "m1" } }) : js({ title: "Invalid Request" }, 400); }
  if (url.endsWith("/2/tweets")) { const b = JSON.parse(body); return js({ data: { id: "t" + calls.filter(c => c.url.endsWith("/2/tweets")).length, text: b.text } }, 201); }
  if (url.endsWith("/oauth2/revoke")) return js({ revoked: true });
  return js({ title: "Not Found" }, 404);
};

const env = { ARCHIVE: db, X_CLIENT_ID: "cid", X_CLIENT_SECRET: "sec", X_POST_MAX: "3" };
const IMG = Buffer.from("fake png bytes").toString("base64");

// 1. Not set up.
let st = await xStatus({ ARCHIVE: db }, db);
ok(!st.setUp && !st.connected, "no secrets = not set up");
let threw = ""; try { await xConnect({}, db); } catch (e) { threw = e.message; }
ok(/X_CLIENT_ID/.test(threw), "connect without secrets says which secrets to add");
let [o, s] = await xPost(env, db, { text: "Hello", image: IMG });
ok(s === 409 && /Connect X/.test(o.error), "post before connecting = 409, tells to connect");

// 2. Connect: authorize address with PKCE.
const { url } = await xConnect(env, db, "https://mktflash.in/console");
const u = new URL(url), pend = meta("x_oauth_pending");
ok(u.origin + u.pathname === "https://x.com/i/oauth2/authorize", "authorize address is X's");
ok(u.searchParams.get("redirect_uri") === "https://api.mktflash.in/x/callback" && u.searchParams.get("client_id") === "cid", "callback + client id");
ok(/tweet\.write/.test(u.searchParams.get("scope")) && /media\.write/.test(u.searchParams.get("scope")) && /offline\.access/.test(u.searchParams.get("scope")), "scopes: post, upload pictures, stay logged in");
const want = createHash("sha256").update(pend.verifier).digest("base64url");
ok(u.searchParams.get("code_challenge") === want && u.searchParams.get("code_challenge_method") === "S256", "PKCE challenge = SHA-256 of the kept verifier");
const { url: url2 } = await xConnect(env, db, "https://evil.example/");
ok(meta("x_oauth_pending").back === "https://mktflash.in/console", "a strange return address is replaced by the Console");

// 3. Callback.
const state = new URL(url2).searchParams.get("state");
let r = await xCallback(env, db, new URL("https://api.mktflash.in/x/callback?state=WRONG&code=good"));
ok(r.status === 302 && r.headers.get("Location").endsWith("#x=expired"), "wrong state = refused");
ok(!meta("x_auth"), "… and nothing saved");
await xConnect(env, db);
const st2 = meta("x_oauth_pending").state;
r = await xCallback(env, db, new URL(`https://api.mktflash.in/x/callback?state=${st2}&error=access_denied`));
ok(r.headers.get("Location").endsWith("#x=denied") && !meta("x_oauth_pending"), "cancelled on X = denied, state used up");
await xConnect(env, db);
const st3 = meta("x_oauth_pending").state, ver3 = meta("x_oauth_pending").verifier;
r = await xCallback(env, db, new URL(`https://api.mktflash.in/x/callback?state=${st3}&code=good`));
ok(r.headers.get("Location") === "https://mktflash.in/console#x=ok", "good approval = back to the Console with #x=ok");
ok(verifierSeen === ver3, "code swapped with the right verifier");
const auth = meta("x_auth");
ok(auth.access === "a1" && auth.refresh === "r1" && auth.user === "mktFlashfeed", "tokens + account name kept");
r = await xCallback(env, db, new URL(`https://api.mktflash.in/x/callback?state=${st3}&code=good`));
ok(r.headers.get("Location").endsWith("#x=expired"), "the same approval link can't be used twice");
st = await xStatus(env, db);
ok(st.setUp && st.connected && st.user === "mktFlashfeed" && st.today === 0 && st.max === 3, "status: connected as @mktFlashfeed, 0 of 3 today");

// 4. Posting.
ok(hasLink("see https://a.b") && hasLink("visit mktflash.in today") && hasLink("www.x.org") && !hasLink("Repo at 6.5%. Banks gain.") && !hasLink("U.S. inflation eases"), "link check: addresses and bare domains, not ordinary text");
[o, s] = await xPost(env, db, { k: "h1", text: "Read more at mktflash.in", image: IMG });
ok(s === 400 && /link/.test(o.error), "text with a link refused (X charges ~13x)");
[o, s] = await xPost(env, db, { k: "h1", text: "x".repeat(281), image: IMG });
ok(s === 400, "over 280 characters refused");
const before = calls.length;
[o, s] = await xPost(env, db, { k: "h1", text: "RBI holds rates.\nBanks get room.", image: "data:image/png;base64," + IMG });
const made = calls.slice(before);
ok(s === 200 && o.ok && o.url === "https://x.com/mktFlashfeed/status/t1", "posted: link to the post returned");
ok(made[0].url.endsWith("/media/upload") && JSON.parse(made[0].init.body).media === IMG, "picture uploaded first (data: prefix stripped)");
ok(made[1].url.endsWith("/2/tweets") && JSON.parse(made[1].init.body).media.media_ids[0] === "m1" && made[1].init.headers.Authorization === "Bearer a1", "post carries the picture and our token");
[o, s] = await xPost(env, db, { k: "h1", text: "Again", image: IMG });
ok(s === 409 && o.posted && /Already posted/.test(o.error), "same card twice in a day = asked first");
[o, s] = await xPost(env, db, { k: "h1", text: "Again", image: IMG, again: true });
ok(s === 200, "… posts when confirmed");

// 5. Token refresh.
sq.prepare("UPDATE meta SET v = ? WHERE k = 'x_auth'").run(JSON.stringify({ ...meta("x_auth"), exp: Date.now() - 1 }));
[o, s] = await xPost(env, db, { k: "h2", text: "Third", image: IMG });
ok(s === 200 && meta("x_auth").access === "a2" && meta("x_auth").refresh === "r2", "expired token refreshed, newest refresh token kept");
[o, s] = await xPost(env, db, { k: "h3", text: "Fourth", image: IMG });
ok(s === 429 && /limit of 3/.test(o.error), "daily cap");
env.X_POST_MAX = "10";
sq.prepare("UPDATE meta SET v = ? WHERE k = 'x_auth'").run(JSON.stringify({ ...meta("x_auth"), exp: Date.now() - 1 }));
refuseRefresh = true;
[o, s] = await xPost(env, db, { k: "h3", text: "Fourth", image: IMG });
ok(s === 409 && /Reconnect X/.test(o.error), "X refuses our refresh = 'Reconnect X'");
st = await xStatus(env, db);
ok(st.broken && st.today === 3 && st.month === 3 && st.recent.length === 3, "status shows it's broken + today's posts");

// 6. Disconnect.
await xDisconnect(env, db);
ok(!meta("x_auth") && calls.some(c => c.url.endsWith("/oauth2/revoke")), "disconnect = token revoked on X and forgotten");

console.log(fails ? `\n${fails} FAILED` : "\nAll X posting checks passed");
process.exit(fails ? 1 : 0);
