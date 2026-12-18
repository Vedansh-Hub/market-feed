// Invite-only chat, step 1 (worker/chat.js): join requests + the owner's admin actions,
// on Node's built-in SQLite standing in for D1.
//   node test/check-chat.mjs
import { DatabaseSync } from "node:sqlite";
import { chatAnswer, adminAnswer, cleanName, cleanHandle } from "../worker/chat.js";

const sql = new DatabaseSync(":memory:");
const db = {
  all: async (q, ...p) => sql.prepare(q).all(...p),
  batch: async stmts => stmts.map(([q, p]) => ({ meta: { changes: Number(sql.prepare(q).run(...p).changes) } })),
};
let bad = 0;
const ok = (cond, msg) => { console.log(`${cond ? "OK  " : "FAIL"} ${msg}`); if (!cond) bad++; };
const KEY = "test-master-key-0123456789-abcdefghij";
const env = { ADMIN_KEY: KEY };
const k = c => c.repeat(64);

const ask = async (path, { method = "GET", body, key } = {}) => {
  const url = new URL("https://x" + path);
  const headers = key ? { Authorization: "Bearer " + key } : {};
  const req = new Request(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const res = path.startsWith("/chat/admin/") ? await adminAnswer(db, req, url, env) : await chatAnswer(db, req, url);
  return [res.status, await res.json()];
};
const request = (kk, handle, name) => ask("/chat/request", { method: "POST", body: { k: kk, handle, name } });
const me = kk => ask(`/chat/me?k=${kk}`);
const act = (body, key = KEY) => ask("/chat/admin/act", { method: "POST", body, key });
const list = (view, key = KEY) => ask(`/chat/admin/list?view=${view}`, { key });

// Names and handles
ok(cleanHandle("@Vedansh_Ag") === "Vedansh_Ag" && cleanHandle("https://x.com/Some_One?s=1") === "Some_One", "handles: @ and profile links are accepted");
ok(cleanHandle("has space") === null && cleanHandle("waytoolonghandle16") === null && cleanHandle("") === null, "handles: X's rules (letters, digits, _; max 15)");
ok(cleanName("  Ravi   Kumar \n") === "Ravi Kumar" && cleanName("x".repeat(41)) === null && cleanName("\u202eevil") === "evil", "names: tidied, 1-40 characters, no hidden direction tricks");

// Reader side
ok((await me(k("a")))[1].status === "none", "an unknown code has no request");
ok((await me("xyz"))[0] === 400, "a malformed code is refused");
ok((await request(k("a"), "not a handle", "Ravi"))[0] === 400, "a bad handle is refused");
ok((await request(k("a"), "ravi_k", ""))[0] === 400, "an empty name is refused");
let [st, a] = await request(k("a"), "@Ravi_K", "Ravi");
ok(st === 200 && a.status === "pending" && /^[2-9A-HJ-NP-TV-Z]{6}$/.test(a.rid) && a.handle === "Ravi_K", "a request gets a 6-character request number");
const ridA = a.rid;
ok((await request(k("a"), "Ravi_K", "Ravi"))[1].rid === ridA, "asking twice with the same code gives the same request number");
ok((await me(k("a")))[1].status === "pending", "the reader sees 'pending'");
await request(k("b"), "ravi_k", "Ravi 2"); await request(k("c"), "RAVI_K", "Ravi 3");
ok((await request(k("d"), "Ravi_K", "Ravi 4"))[0] === 429, "at most 3 waiting requests per handle (any capitals)");

// Admin key
ok((await list("requests", ""))[0] === 401, "admin without a key: refused");
ok((await list("requests", "wrong-key"))[0] === 401, "admin with a wrong key: refused");
ok((await adminAnswer(db, new Request("https://x/chat/admin/list", { headers: { Authorization: "Bearer " + KEY } }), new URL("https://x/chat/admin/list"), {})).status === 503, "no ADMIN_KEY secret set: admin is switched off (503)");
[st, a] = await list("requests");
ok(st === 200 && a.rows.length === 3 && a.counts.requests === 3, "the owner sees 3 waiting requests");

// Approve: one code per handle
ok((await act({ action: "approve", rid: ridA.toLowerCase() }))[0] === 200, "approve (request number typed in lower case)");
ok((await me(k("a")))[1].status === "approved", "the reader sees 'approved'");
ok((await me(k("b")))[1].status === "revoked" && (await me(k("c")))[1].status === "revoked", "approving switches off the same handle's other requests");
ok((await act({ action: "approve", rid: ridA }))[0] === 409, "approving twice is refused");
[st, a] = await list("members");
ok(a.rows.length === 1 && a.rows[0].handle === "Ravi_K" && a.counts.members === 1, "Members list shows the approved person");

// Rename, revoke, reject
ok((await act({ action: "rename", rid: ridA, name: "Ravi Kumar" }))[0] === 200 && (await me(k("a")))[1].name === "Ravi Kumar", "the owner can correct a display name");
// Private names (owner, 18 Dec): unique, nobody posing as MKT Flash or an official body
ok((await request(k("5"), "Someone_Else", "RAVI  kumar!"))[0] === 409, "a name another member uses is refused (capitals, spaces, punctuation ignored)");
ok((await request(k("5"), "Someone_Else", "MKT Flash Team"))[0] === 400 && (await request(k("5"), "Someone_Else", "S.E.B.I"))[0] === 400 && (await request(k("5"), "Someone_Else", "Admin"))[0] === 400, "MKT Flash / SEBI / Admin-style names are refused");
ok((await request(k("5"), "Someone_Else", "Ravi K Trader"))[0] === 200, "a different name is fine");
ok((await act({ action: "rename", rid: ridA, name: "Ravi K Trader" }))[0] === 409, "the owner can't rename someone to a name another member asked for");
ok((await request(k("6"), "Ravi_K", "Ravi Kumar"))[1].status === "pending", "the same X account may ask again under its own name");
ok((await act({ action: "revoke", rid: ridA, reason: "lost phone" }))[0] === 200 && (await me(k("a")))[1].status === "revoked", "revoke switches a code off");
const [, e] = await request(k("e"), "Neha_T", "Neha");
ok((await act({ action: "reject", rid: e.rid, reason: "no DM received" }))[0] === 200, "reject");
[st, a] = await me(k("e"));
ok(a.status === "rejected" && a.reason === "no DM received", "the reader sees 'rejected' and the reason");
const [, e2] = await request(k("f"), "Neha_T", "Neha");
ok(e2.status === "pending", "after a rejection they can request again with a new code");

// Ban / unban
const [, g] = await request(k("1"), "Spam_Bot", "Free tips");
await act({ action: "approve", rid: g.rid });
ok((await act({ action: "ban", handle: "@spam_bot", reason: "tips" }))[0] === 200, "ban a handle");
ok((await me(k("1")))[1].status === "banned", "a banned member's code stops working");
[st, a] = await request(k("2"), "SPAM_BOT", "Again");
ok(st === 403 && a.status === "banned", "a banned handle cannot request again (any capitals)");
ok((await act({ action: "approve", rid: g.rid }))[0] === 409, "a banned code can't be approved");
[st, a] = await list("banned");
ok(a.rows.length === 1 && a.rows[0].handle === "spam_bot", "Banned list");
await act({ action: "unban", handle: "Spam_Bot" });
ok((await request(k("2"), "Spam_Bot", "Again"))[1].status === "pending" && (await me(k("1")))[1].status === "revoked", "unban: they may request again; the old code stays off");

// Expiry after 7 days
sql.prepare("UPDATE chat_codes SET created = ? WHERE k = ?").run(Date.now() - 8 * 864e5, k("f"));
ok((await me(k("f")))[1].status === "expired", "a request left for 8 days reads 'expired'");
ok((await act({ action: "approve", rid: e2.rid }))[0] === 409, "an expired request can't be approved");
ok(!(await list("requests"))[1].rows.some(r => r.rid === e2.rid), "expired requests leave the Requests list");
ok((await list("closed"))[1].rows.some(r => r.rid === e2.rid && r.status === "expired"), "…and show under Closed as 'expired'");

// Log
[st, a] = await list("log");
ok(a.rows.length >= 7 && a.rows[0].action === "unban" && a.rows.some(r => r.action === "approve"), "every admin action is in the log, newest first");
ok((await act({ action: "explode" }))[0] === 400 && (await list("nonsense"))[0] === 400, "unknown actions and views are refused");

console.log(bad ? `\n${bad} check(s) FAILED` : "\nAll chat checks passed.");
process.exit(bad ? 1 : 0);
