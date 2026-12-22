// Posting to our own X account (worker/xpost.js, admin-only): connect (OAuth 2.0 + PKCE), callback, token refresh,
// picture + text post, link refusal, daily cap, already-posted guard, disconnect. X itself is a stand-in (fetch).
// Run: node test/check-xpost.mjs
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { xConnect, xCallback, xStatus, xPost, xDisconnect, hasLink, xQueueAdd, xQueueList, xQueuePic, xQueueSuggest, xQueueApprove, xQueueEdit, xQueueTick, xQueueCounts, xQueueBrief, xQueueSetPic, briefTitle } from "../worker/xpost.js";

let fails = 0;
const ok = (c, m) => { console.log((c ? "ok  " : "FAIL") + "  " + m); if (!c) fails++; };

const sq = new DatabaseSync(":memory:");
const stmt = q => { let st0 = null; const st = { run: (...a) => (st0 ||= sq.prepare(q)).run(...a), all: (...a) => (st0 ||= sq.prepare(q)).all(...a), get: (...a) => (st0 ||= sq.prepare(q)).get(...a) }; let p = []; const o = { // prepared when run, like D1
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

// 5b. The review queue (owner, 21 Dec): share → queue → Console approves (now / later) or rejects.
refuseRefresh = false;
sq.prepare("UPDATE meta SET v = ? WHERE k = 'x_auth'").run(JSON.stringify({ ...meta("x_auth"), broken: "", access: "a9", exp: Date.now() + 3600e3 }));
let aiN = 0, aiSeen = null;
const suggest = async (card, rejected) => { aiN++; aiSeen = { card, rejected }; if (card.includes("AIFAIL")) throw new Error("AI down"); return "Take " + aiN + ": " + card.slice(0, 20); };
const BIG = "x".repeat(1500000); // bigger than one stored piece (700k)
[o, s] = await xQueueAdd(env, db, { k: "q1", title: "RBI cuts", link: "https://e.com/a", card: "RBI cuts repo rate by 25 bp", note: "after 3:30", image: "data:image/jpeg;base64," + BIG }, suggest);
ok(s === 200 && o.id && o.text === "Take 1: RBI cuts repo rate b", "queued + first AI text written at once");
const q1 = o.id;
ok(sq.prepare("SELECT COUNT(*) AS n FROM x_qpic WHERE q = ?").get(q1).n === 3, "big picture kept in 3 pieces");
[o, s] = await xQueuePic(db, q1);
ok(s === 200 && o.image === "data:image/jpeg;base64," + BIG, "picture comes back whole, as JPEG");
[o, s] = await xQueueAdd(env, db, { k: "q1", card: "RBI cuts repo rate by 25 bp", image: IMG }, suggest);
ok(s === 409 && o.waiting, "same card already waiting = refused");
[o, s] = await xQueueAdd(env, db, { k: "q2", title: "AIFAIL", card: "AIFAIL card text here", image: IMG }, suggest);
ok(s === 200 && !o.text && /AI down/.test(o.aiErr), "AI failing still queues it (text empty, error shown)");
const q2 = o.id;
[o, s] = await xQueueSuggest(db, { id: q1, current: "my edit" }, suggest);
ok(s === 200 && o.text.startsWith("Take 3") && o.versions.length === 2 && aiSeen.rejected.includes("Take 1: RBI cuts repo rate b") && aiSeen.rejected.includes("my edit"), "another version: told what came before, versions kept");
let L = await xQueueList(env, db);
ok(L.open.length === 2 && L.open[0].note === "after 3:30" && !("card" in L.open[0]) && !("k" in L.open[0]) && L.x.connected, "list: open items with notes, no card/picture data");
ok((await xQueueCounts(db)).wait === 2, "counts: 2 waiting");
[o, s] = await xQueueApprove(env, db, { id: q1, text: "See mktflash.in" });
ok(s === 400 && /link/.test(o.error), "approve refuses links");
const due = Date.now() + 3600e3;
[o, s] = await xQueueApprove(env, db, { id: q1, text: "Rates down.\nEMIs ease.", due });
ok(s === 200 && o.scheduled === due && (await xQueueCounts(db)).sched === 1, "approve with a time = scheduled");
let T = await xQueueTick(env, db, Date.now());
ok(T.due === 0, "cron: not due yet = nothing posted");
const before2 = calls.length;
T = await xQueueTick(env, db, due + 1000);
const up = calls.slice(before2).find(c => c.url.endsWith("/media/upload"));
ok(T.posted && up && JSON.parse(up.init.body).media === BIG, "cron posts it when due, with the whole picture");
L = await xQueueList(env, db);
ok(L.done[0].state === "posted" && /status\/t/.test(L.done[0].url) && L.done[0].text === "Rates down.\nEMIs ease.", "posted: link + text kept");
ok(sq.prepare("SELECT COUNT(*) AS n FROM x_qpic WHERE q = ?").get(q1).n === 0, "picture deleted once posted");
[o, s] = await xQueueAdd(env, db, { k: "q1", card: "RBI cuts repo rate by 25 bp", image: IMG }, suggest);
L = await xQueueList(env, db);
ok(s === 200 && L.open.find(r => r.id === o.id).postedBefore, "queued again after posting = marked 'posted earlier'");
await xQueueEdit(db, { id: o.id, action: "reject" });
[o, s] = await xQueueApprove(env, db, { id: q2, text: "" });
ok(s === 200 && o.ok, "approve now posts at once (picture-only text allowed)");
[o, s] = await xQueueApprove(env, db, { id: q2, text: "x" });
ok(s === 404, "can't approve twice");
[o, s] = await xQueueAdd(env, db, { k: "q3", card: "Some card words", image: IMG }, null);
[, s] = await xQueueApprove(env, db, { id: o.id, text: "Later", due: Date.now() + 7200e3 });
await xQueueEdit(db, { id: o.id, action: "unschedule" });
ok((await xQueueCounts(db)).wait === 1, "unschedule = back to waiting");
await xQueueEdit(db, { id: o.id, action: "save", text: "Edited" });
ok(sq.prepare("SELECT text FROM x_queue WHERE id = ?").get(o.id).text === "Edited", "save keeps the edited text");
await xQueueEdit(db, { id: o.id, action: "reject" });
ok((await xQueueCounts(db)).wait === 0 && sq.prepare("SELECT state FROM x_queue WHERE id = ?").get(o.id).state === "rejected", "reject = out of the queue");
sq.prepare("UPDATE x_queue SET state = 'posting', due = ? WHERE id = ?").run(Date.now() - 700e3, q2);
await xQueueTick(env, db);
ok(sq.prepare("SELECT state FROM x_queue WHERE id = ?").get(q2).state === "failed", "a post stuck for 10 min = failed (not posted twice by itself)");

// 6. Disconnect.
// The share menu's suggested post rides along as version 1 (owner, 21 Dec evening): no extra AI call.
{ const before = aiN;
  const [o2, s2] = await xQueueAdd(env, db, { k: "q-given", card: "Some card words here", text: "Hook line.\n\nDetail line.", image: IMG }, suggest);
  const row = sq.prepare("SELECT text, versions FROM x_queue WHERE id = ?").get(o2.id);
  ok(s2 === 200 && o2.text === "Hook line.\n\nDetail line." && aiN === before && JSON.parse(row.versions).length === 1, "text from the share menu kept as version 1, no AI call");
  await xQueueEdit(db, { id: o2.id, action: "reject" }); }

// PIB's daily brief (owner, 22 Dec): joins the queue by itself, drawn by the Console, never posted without its picture.
{ ok(["2026-09-21", "2026-12-02", "2026-12-03", "2026-12-11", "2026-12-12", "2026-12-24"].map(briefTitle).join("|") === "PIB BRIEF - 21st SEPTEMBER 2026|PIB BRIEF - 2nd DECEMBER 2026|PIB BRIEF - 3rd DECEMBER 2026|PIB BRIEF - 11th DECEMBER 2026|PIB BRIEF - 12th DECEMBER 2026|PIB BRIEF - 24th DECEMBER 2026", "brief title: PIB BRIEF - 21st SEPTEMBER 2026");
  sq.exec("CREATE TABLE IF NOT EXISTS pib_brief (day TEXT PRIMARY KEY, b TEXT NOT NULL, n INTEGER NOT NULL, at TEXT NOT NULL)");
  const put = b => sq.prepare("INSERT OR REPLACE INTO pib_brief VALUES ('2026-12-22', ?, 2, 'x')").run(JSON.stringify(b)), br = { day: "2026-12-22", n: 2, b: ["Cabinet: ports", "Coal rises"] };
  put(br.b);
  ok(await xQueueBrief(db, br) && !(await xQueueBrief(db, br)), "one queue entry per brief");
  const find = async () => (await xQueueList(env, db)).open.find(r => r.brief);
  let r = await find();
  ok(r.text === "PIB BRIEF - 22nd DECEMBER 2026" && r.draw?.b.length === 2 && !("card" in r), "waits with its text; the Console is asked to draw it");
  const posts = () => calls.filter(c => c.url.endsWith("/2/tweets")).length, p0 = posts();
  ok((await xQueueApprove(env, db, { id: r.id }))[1] === 409 && (await xQueueApprove(env, db, { id: r.id, due: Date.now() + 3600e3 }))[1] === 409 && posts() === p0, "no posting or scheduling without the picture");
  ok((await xQueueSetPic(db, { id: r.id, image: IMG }))[1] === 200 && !(await find()).draw && (await xQueuePic(db, r.id))[1] === 200, "picture saved once");
  put([...br.b, "Late: a third one"]);
  r = await find(); ok(r.draw?.b.length === 3 && (await xQueuePic(db, r.id))[1] === 404, "brief written again while waiting = drawn again");
  await xQueueSetPic(db, { id: r.id, image: IMG });
  const [o3, s3] = await xQueueApprove(env, db, { id: r.id });
  ok(s3 === 200 && posts() === p0 + 1 && !(await xQueueBrief(db, br)), `approved = posted, never queued again (${s3} ${o3.error || ""})`); }

await xDisconnect(env, db);
ok(!meta("x_auth") && calls.some(c => c.url.endsWith("/oauth2/revoke")), "disconnect = token revoked on X and forgotten");

console.log(fails ? `\n${fails} FAILED` : "\nAll X posting checks passed");
process.exit(fails ? 1 : 0);
