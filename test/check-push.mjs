// Phone notifications (worker/push.js): the encryption every browser expects (checked by decrypting it
// independently with Node's own crypto, the way a phone would), the signed VAPID note, and the Pusher's
// rules (who gets what, no repeats, dead devices removed), with Node's SQLite and a fake push service.
//   node test/check-push.mjs
import { DatabaseSync } from "node:sqlite";
import nodeCrypto from "node:crypto";
import { Pusher, encryptPayload, vapidHeader, makeVapidKeys, pushHostOk, headlineNote, b64u, unb64u } from "../worker/push.js";

let bad = 0;
const ok = (cond, msg) => { console.log(`${cond ? "OK  " : "FAIL"} ${msg}`); if (!cond) bad++; };

// A "browser": its own key pair + auth secret, and a decrypter written straight from RFC 8291 with node:crypto.
function browser() {
  const ecdh = nodeCrypto.createECDH("prime256v1"); ecdh.generateKeys();
  const auth = nodeCrypto.randomBytes(16);
  return {
    keys: { p256dh: b64u(ecdh.getPublicKey()), auth: b64u(auth) },
    decrypt(body) {
      body = Buffer.from(body);
      const salt = body.subarray(0, 16), rs = body.readUInt32BE(16), idlen = body[20], asPub = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen);
      const shared = ecdh.computeSecret(asPub);
      const hk = (salt, ikm, info, len) => Buffer.from(nodeCrypto.hkdfSync("sha256", ikm, salt, info, len));
      const ikm = hk(auth, shared, Buffer.concat([Buffer.from("WebPush: info\0"), ecdh.getPublicKey(), asPub]), 32);
      const cek = hk(salt, ikm, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
      const nonce = hk(salt, ikm, Buffer.from("Content-Encoding: nonce\0"), 12);
      const d = nodeCrypto.createDecipheriv("aes-128-gcm", cek, nonce);
      d.setAuthTag(ct.subarray(ct.length - 16));
      const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
      if (rs !== 4096 || plain[plain.length - 1] !== 2) throw new Error("bad record");
      return plain.subarray(0, plain.length - 1).toString();
    },
  };
}

// ---- encryption + signature ----
const b1 = browser();
const msg = JSON.stringify({ title: "RBI cuts repo rate by 25 bps ₹", body: "Important · Reuters" });
ok(b1.decrypt(await encryptPayload(msg, b1.keys.p256dh, b1.keys.auth)) === msg, "a phone can decrypt what we send (RFC 8291, incl. ₹)");
const keys = await makeVapidKeys();
ok(unb64u(keys.pub).length === 65, "public signing key is 65 bytes (what browsers ask for)");
const h = await vapidHeader("https://fcm.googleapis.com/fcm/send/abc", keys, Date.parse("2026-12-19T10:00:00Z"));
const [, jwt, k] = h.match(/^vapid t=([^,]+), k=(.+)$/) || [];
const [hd, bd, sg] = jwt.split(".");
const claims = JSON.parse(Buffer.from(unb64u(bd)).toString());
ok(claims.aud === "https://fcm.googleapis.com" && claims.sub === "https://mktflash.in" && claims.exp === Date.parse("2026-12-19T22:00:00Z") / 1000, "VAPID note: push service, our site, 12 hours");
const pubKey = nodeCrypto.createPublicKey({ key: { kty: "EC", crv: "P-256", x: b64u(unb64u(k).slice(1, 33)), y: b64u(unb64u(k).slice(33)) }, format: "jwk" });
ok(nodeCrypto.verify("sha256", Buffer.from(hd + "." + bd), { key: pubKey, dsaEncoding: "ieee-p1363" }, Buffer.from(unb64u(sg))), "VAPID signature checks out with the public key");
ok(pushHostOk("https://fcm.googleapis.com/fcm/send/x") && pushHostOk("https://web.push.apple.com/abc") && pushHostOk("https://updates.push.services.mozilla.com/wpush/v2/x") && pushHostOk("https://wns2-pn1p.notify.windows.com/w/?token=x"), "real push services are accepted");
ok(!pushHostOk("https://evil.example/fcm.googleapis.com") && !pushHostOk("http://fcm.googleapis.com/x") && !pushHostOk("https://fcm.googleapis.com.evil.io/x"), "other addresses are refused");
const note = headlineNote({ id: "x1", title: "Sebi bans firm", site: "Livemint", s: "The regulator barred the firm for two years. More follows here." }, "major");
ok(note.title === "Sebi bans firm" && note.body === "Important · Livemint\nThe regulator barred the firm for two years. More follows here." && note.url === "./?h=x1" && note.tag === "h-x1", "headline notification: title = headline, level · source + the whole summary");
const long = headlineNote({ id: "x2", title: "T", site: "ET", s: "First sentence is here and fine. ".repeat(30) }, "notable");
ok(long.body.length < 640 && long.body.endsWith("fine."), "a very long summary is cut at a sentence end");

// ---- the Pusher ----
const db = new DatabaseSync(":memory:");
const state = { storage: { alarmAt: null, setAlarm: async t => { state.storage.alarmAt = t; }, sql: { exec: (q, ...p) => { const st = db.prepare(q); const rows = /^\s*(SELECT|INSERT[\s\S]*RETURNING|UPDATE[\s\S]*RETURNING|DELETE[\s\S]*RETURNING)/i.test(q) ? st.all(...p) : (st.run(...p), []); return { toArray: () => rows }; } } } };
const P = new Pusher(state, {});
const sent = []; let gone = new Set();
const devices = {};
globalThis.fetch = async (url, init) => {
  const d = devices[url];
  sent.push({ url, note: JSON.parse(d.decrypt(init.body)), headers: init.headers });
  return new Response("", { status: gone.has(url) ? 410 : 201 });
};
const call = async (path, body) => (await P.fetch(new Request("https://push" + path, body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }))).json();
const sub = async (name, prefs, hlc) => {
  const b = devices["https://fcm.googleapis.com/fcm/send/" + name] = browser();
  return call("/sub", { sub: { endpoint: "https://fcm.googleapis.com/fcm/send/" + name, keys: b.keys }, ...prefs, hlc });
};
const key1 = (await call("/key")).key, key2 = (await call("/key")).key;
ok(unb64u(key1).length === 65 && key1 === key2, "the Pusher makes its signing key once and keeps it");
ok((await sub("imp", { i: 1 })).ok, "device that wants Important signs up");
await sub("not", { n: 1 });
await sub("both", { i: 1, n: 1 });
ok((await sub("chatA", { r: 1 }, "alice")).chat, "device that wants chat replies is linked to its member");
await sub("chatNoMember", { r: 1 });
ok((await call("/sub", { sub: { endpoint: "https://evil.example/x", keys: browser().keys }, i: 1 })).error, "a made-up push address is refused");
ok((await call("/status")).devices === 5, "5 devices on the list");

const now = new Date().toISOString(), names = () => sent.map(s => s.url.split("/").pop()).sort().join(",");
await call("/headlines", { items: [{ id: "h1", l: "notable", title: "Tata Steel raises prices", site: "ET", seen: now }] });
ok(names() === "both,not", "Notable → only devices that picked Notable");
ok(sent[0].headers.Urgency === "high" && sent[0].headers["Content-Encoding"] === "aes128gcm" && /^vapid t=/.test(sent[0].headers.Authorization) && sent[0].headers.TTL > 0, "sent with the right headers (encryption, VAPID, urgency, time to live)");
sent.length = 0;
await call("/headlines", { items: [{ id: "h1", l: "notable", title: "Tata Steel raises prices", site: "ET", seen: now }] });
ok(sent.length === 0, "the same headline is never told twice");
await call("/headlines", { items: [{ id: "h1", l: "major", title: "Tata Steel raises prices", site: "ET", seen: now }] });
ok(names() === "both,imp" && sent[0].note.body.startsWith("Important"), "Notable that turns Important → Important devices (same tag replaces it)");
sent.length = 0;
await call("/headlines", { items: [{ id: "h1", l: "notable", seen: now }, { id: "h2", l: "major", title: "Old", seen: new Date(Date.now() - 20 * 60e3).toISOString() }] });
ok(sent.length === 0, "never steps back down, and headlines seen >15 min ago don't notify");
await call("/headlines", { items: [{ id: "h5", l: "major", title: "Late summary", site: "ET", seen: now }] });
sent.length = 0;
await call("/headlines", { items: [{ id: "h5", l: "major", title: "Late summary", site: "ET", s: "Now it has one.", seen: now }] });
ok(names() === "both,imp" && sent.every(x => x.note.quiet && x.note.body.endsWith("Now it has one.") && x.headers.Urgency === "normal"), "a summary arriving later updates the notification quietly (same tag, no sound)");
sent.length = 0;
await call("/headlines", { items: [{ id: "h5", l: "major", title: "Late summary", site: "ET", s: "Now it has one.", seen: now }] });
ok(sent.length === 0, "…only once");
await call("/chat", { hlcs: ["alice"], name: "Bob", text: "agree with you", id: 7 });
ok(names() === "chatA" && sent[0].note.title === "Bob replied to you" && sent[0].note.url === "chat", "chat reply → only that member's device");
sent.length = 0;
await call("/chat", { hlcs: ["alice"], name: "Bob", text: "@Alice look", id: 8, mention: true });
ok(sent[0]?.note.title === "Bob mentioned you", "@mention says so");
sent.length = 0;
gone = new Set(["https://fcm.googleapis.com/fcm/send/imp"]);
await call("/headlines", { items: [{ id: "h3", l: "major", title: "Big news", site: "Reuters", seen: now }] });
ok((await call("/status")).devices === 4, "a device the push service says is gone (410) is removed");
ok((await call("/sub", { sub: { endpoint: "https://fcm.googleapis.com/fcm/send/both", keys: devices["https://fcm.googleapis.com/fcm/send/both"].keys } })).off && (await call("/status")).devices === 3, "all switches off = removed from the list");
ok((await call("/status")).today?.sent >= 6, "day counts kept");

// Many devices: sent in rounds (the rest continue from the alarm).
sent.length = 0;
for (let i = 0; i < 450; i++) await sub("m" + i, { i: 1 });
await call("/headlines", { items: [{ id: "h4", l: "major", title: "Crash", site: "X", seen: now }] });
ok(sent.length === 400 && state.storage.alarmAt, "first 400 at once, the rest scheduled");
await P.alarm();
ok(sent.length === 450 && (await call("/status")).waiting === 0, "the alarm sends the rest");

console.log(bad ? `\n${bad} FAILED` : "\nAll push checks passed");
process.exit(bad ? 1 : 0);
