// Weekly checkup reports in the Console (owner, 26 Dec; Console → System → Checkups). Claude writes the report on Saturdays
// and sends it with tools/checkup/send.mjs. The repository is public and a report can name a weak spot, so it travels locked:
//   GET /checkup/key = our public key → send.mjs locks the report with it → workflow "Save checkup report" puts the locked
//   text into D1 (only someone who may run our workflows can do that) → the Worker unlocks it here, once, and keeps the text.
// The private key is in meta "checkup_key" and is left out of the backups (NO_KEYS); reports already unlocked don't need it.
const RSA = { name: "RSA-OAEP", hash: "SHA-256" }, DAY = /^\d{4}-\d\d-\d\d$/;
const b64 = b => { let s = ""; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s); };
const raw = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export const checkupTable = "CREATE TABLE IF NOT EXISTS checkup (day TEXT PRIMARY KEY, at INTEGER, sealed TEXT, doc TEXT)";

const keyRow = async db => { try { return JSON.parse((await db.all("SELECT v FROM meta WHERE k = 'checkup_key'"))[0]?.v || "null"); } catch { return null; } };
// The public key (spki, base64); the pair is made on the first ask. Two asks at once: the first one stored counts.
export async function checkupKey(db) {
  let k = await keyRow(db);
  if (!k) {
    const p = await crypto.subtle.generateKey({ ...RSA, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ["encrypt", "decrypt"]);
    const v = JSON.stringify({ pub: b64(await crypto.subtle.exportKey("spki", p.publicKey)), priv: b64(await crypto.subtle.exportKey("pkcs8", p.privateKey)) });
    await db.batch([["CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)", []], ["INSERT OR IGNORE INTO meta (k, v) VALUES ('checkup_key', ?)", [v]]]);
    k = await keyRow(db);
  }
  return k.pub;
}
// Lock a report ({state: "good" | "look", title, text}) → one line of text. The report's day is locked in with it.
export async function seal(pub, day, doc) {
  const aes = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt"]), iv = crypto.getRandomValues(new Uint8Array(12));
  const rsa = await crypto.subtle.importKey("spki", raw(pub), RSA, false, ["encrypt"]);
  const k = await crypto.subtle.encrypt(RSA, rsa, await crypto.subtle.exportKey("raw", aes));
  const t = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(day) }, aes, new TextEncoder().encode(JSON.stringify(doc)));
  return [k, iv, t].map(b64).join(".");
}
export async function unseal(priv, day, sealed) {
  const [k, iv, t] = sealed.split(".").map(raw);
  const rsa = await crypto.subtle.importKey("pkcs8", raw(priv), RSA, false, ["decrypt"]);
  const aes = await crypto.subtle.importKey("raw", await crypto.subtle.decrypt(RSA, rsa, k), "AES-GCM", false, ["decrypt"]);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(day) }, aes, t)));
}
async function openNew(db) {
  await db.batch([[checkupTable, []]]);
  const l = await db.all("SELECT day, sealed FROM checkup WHERE sealed IS NOT NULL LIMIT 10");
  if (!l.length) return;
  const k = await keyRow(db);
  for (const r of l) try {
    const d = await unseal(k.priv, r.day, r.sealed);
    const doc = JSON.stringify({ state: d.state === "look" ? "look" : "good", title: String(d.title || "").slice(0, 200), text: String(d.text || "").slice(0, 60000) });
    await db.batch([["UPDATE checkup SET doc = ?, sealed = NULL WHERE day = ? AND sealed = ?", [doc, r.day, r.sealed]]]);
  } catch (e) { console.log("checkup", r.day, "can't be unlocked:", e.message); }
}
// Console: every report, newest first. A report that can't be unlocked shows as {bad: true}.
export async function checkupList(db) {
  await openNew(db);
  return (await db.all("SELECT day, at, doc, sealed FROM checkup ORDER BY day DESC LIMIT 200")).map(r => ({ day: r.day, at: r.at, ...(r.doc ? JSON.parse(r.doc) : {}), ...(r.sealed ? { bad: true } : {}) }));
}
// For /reads/status: did the newest report arrive and open? Never its words.
export async function checkupNote(db) {
  const l = await checkupList(db);
  return l.length ? `${l.length} saved, newest ${l[0].day}${l.some(r => r.bad) ? ", NOT ALL UNLOCKED" : ", all unlocked"}` : "none yet";
}
export const okDay = d => DAY.test(d || "") && !isNaN(Date.parse(d));
