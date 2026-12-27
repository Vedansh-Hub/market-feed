// Live feed: a new base for the importance instructions (owner, 27 Dec), tested before anything changes on the site.
// Two tests: (A) lessons written from two thirds of the owner's marks, tried on the other third, twice, the same thirds as in
// ai-guide-test.mjs; (B) the finished draft against what runs today, on the marks and on ordinary headlines.
// The repo and its logs are public, the draft and the marks are not: the draft comes in locked (test/guide-base.locked) and
// the answers go out locked. compare = "key" prints the public key the draft must be locked with (no AI, $0).
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { hkdfSync, createPrivateKey, createPublicKey, generateKeyPairSync, diffieHellman, randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
import { apiClient, withExamples, readAnswer, SYSTEM_OWNER, MODEL } from "../worker/rate.js";
import { costOf, useOf } from "../worker/aicost.js";

// This key exists only while the workflow runs; it is made from a secret only GitHub has.
const seed = Buffer.from(hkdfSync("sha256", process.env.ANTHROPIC_API_KEY, "mktflash", "guide-base-test", 32));
const mine = createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b656e04220420", "hex"), seed]), format: "der", type: "pkcs8" });
const pubOf = b64 => createPublicKey({ key: Buffer.from(b64, "base64"), format: "der", type: "spki" });
const shared = (priv, pub) => Buffer.from(hkdfSync("sha256", diffieHellman({ privateKey: priv, publicKey: pub }), "", "lock", 32));
if (process.argv[2] === "key") { console.log("KEY " + createPublicKey(mine).export({ format: "der", type: "spki" }).toString("base64")); process.exit(0); }
const [from, iv, data] = readFileSync(new URL("./guide-base.locked", import.meta.url), "utf8").trim().split(".");
const d = createDecipheriv("aes-256-gcm", shared(mine, pubOf(from)), Buffer.from(iv, "base64")), raw = Buffer.from(data, "base64");
d.setAuthTag(raw.subarray(-16));
const draft = JSON.parse(Buffer.concat([d.update(raw.subarray(0, -16)), d.final()]).toString());
function printLocked(o) {
  const k = generateKeyPairSync("x25519"), iv = randomBytes(12), c = createCipheriv("aes-256-gcm", shared(k.privateKey, pubOf(draft.reply)), iv);
  const body = Buffer.concat([c.update(gzipSync(JSON.stringify(o))), c.final(), c.getAuthTag()]);
  console.log("LOCK " + k.publicKey.export({ format: "der", type: "spki" }).toString("base64") + "." + iv.toString("base64"));
  for (const p of body.toString("base64").match(/.{1,4000}/g)) console.log("PART " + p);
}

const rowsOf = f => JSON.parse(readFileSync(f, "utf8"))[0].results;
const marks = rowsOf("/tmp/marks.json"), guide = rowsOf("/tmp/guide.json")[0], fresh = rowsOf("/tmp/fresh.json").map(r => JSON.parse(r.json));
const L = ["major", "notable", "normal"], name = { major: "Important", notable: "Notable", normal: "Not important" };
const hash = s => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7), byChance = (a, b) => hash(a.id) - hash(b.id);
const words = t => new Set(String(t).toLowerCase().match(/[a-z0-9]{4,}/g) || []);
const alike = (a, b) => { const A = words(a), B = words(b); let n = 0; for (const w of A) if (B.has(w)) n++; return n >= 4 && n / Math.min(A.size, B.size) >= .5; };
const parts = [0, 1, 2].map(() => ({ hidden: [] }));
let k = 0;
for (const lv of L) for (const m of marks.filter(m => m.level === lv).sort(byChance)) parts[k++ % 3].hidden.push(m);
const markIds = new Set(marks.map(m => m.id));
const plain = fresh.filter(it => !markIds.has(it.id) && !it.g && it.ai?.by !== "owner").sort(byChance).slice(0, draft.plain ?? 100);

const client = apiClient(process.env.ANTHROPIC_API_KEY), spent = {}, out = {};
const total = () => Object.values(spent).reduce((a, b) => a + b, 0);
const add$ = (what, u, batch) => { spent[what] = (spent[what] || 0) + costOf({ model: MODEL, batch, ...useOf(u) }); };
async function batch(jobs) {
  const b = await client.batches.create(jobs.map(j => ({ custom_id: j.id, params: j.body })));
  console.log(`${jobs.length} requests, ${b.id}`);
  let info;
  for (let i = 0; i < 100; i++) { await new Promise(r => setTimeout(r, 20e3)); info = await client.batches.get(b.id); if (info.processing_status === "ended") break; }
  if (info.processing_status !== "ended") throw new Error("the batch took too long");
  for (const line of (await client.batches.results(info.results_url)).split("\n").filter(Boolean)) {
    const x = JSON.parse(line), m = x.result?.message;
    if (!m) { console.log("no answer:", x.custom_id); continue; }
    add$(x.custom_id.split("_")[0], m.usage, 1);
    out[x.custom_id] = m.content.filter(c => c.type === "text").map(c => c.text).join("").trim();
  }
}
const system = text => [{ type: "text", text, cache_control: { type: "ephemeral", ttl: "1h" } }];
const ask = (id, sys, it) => ({ id, body: { model: MODEL, max_tokens: 2000, output_config: { effort: "low" }, system: system(sys), messages: [{ role: "user", content: `Source: ${it.site}\nHeadline: ${it.title}` }] } });
const whole = lessons => `${draft.base}\n\n${lessons}\n\n${draft.end}`;

const systems = {};
if (draft.a) {
  await batch(parts.map((p, i) => ({ id: `lessons_${i}`, body: { model: MODEL, max_tokens: 16000, output_config: { effort: "medium" }, system: draft.writer, messages: [{ role: "user", content:
    `THE BASE (fixed):\n${draft.base}\n\nTHE OWNER'S MARKS (newest first; "AI said" = what the AI had decided before the owner corrected it):\n` +
    marks.filter(m => !p.hidden.some(h => h.id === m.id || alike(h.title, m.title))).map(m => `- ${name[m.level]}${m.ai && m.ai !== m.level ? ` (AI said ${name[m.ai] || m.ai})` : ""}: ${m.title} [${m.site || ""}]`).join("\n") }] } })));
  parts.forEach((p, i) => { systems["a" + i] = whole(out[`lessons_${i}`]); });
}
systems.new = whole(draft.lessons);
if (draft.bare) systems.bare = SYSTEM_OWNER; // the AI by itself: no guide, no marks
if (draft.live) systems.live = withExamples(marks, guide.text);
await Promise.all(Object.values(systems).map(async text => {
  const r = await client.messages.create({ ...ask("", text, { site: "Livemint", title: "Sensex ends flat" }).body }, { timeout: 60e3 });
  add$("first", r.usage, 0);
}));
console.log(`so far $${total().toFixed(2)}`);
const jobs = [];
if (draft.a) for (const run of [1, 2]) parts.forEach((p, i) => p.hidden.forEach((m, n) => jobs.push(ask(`hidden_${run}_${i}_${n}`, systems["a" + i], m))));
for (const run of [1, 2]) for (const w of draft.bare ? ["new", "bare"] : ["new"]) marks.forEach((m, n) => jobs.push(ask(`${w}_${run}_m${n}`, systems[w], m)));
plain.forEach((it, n) => jobs.push(ask(`new_1_p${n}`, systems.new, it)));
if (draft.live) { marks.forEach((m, n) => jobs.push(ask(`live_1_m${n}`, systems.live, m))); plain.forEach((it, n) => jobs.push(ask(`live_1_p${n}`, systems.live, it))); }
if (total() + jobs.length * .0045 > (draft.max ?? 2)) throw new Error("dearer than allowed: stopped");
await batch(jobs);
const lv = id => readAnswer(out[id] || "")?.l || "?", right = (id, l) => l.filter((m, n) => lv(id(m, n)) === m.level).length;
if (draft.a) for (const run of [1, 2]) console.log(`A, marks never seen, run ${run}: right ${parts.reduce((s, p, i) => s + right((m, n) => `hidden_${run}_${i}_${n}`, p.hidden), 0)}/${marks.length}`);
for (const run of [1, 2]) console.log(`B, new draft, run ${run}: right ${right((m, n) => `new_${run}_m${n}`, marks)}/${marks.length}`);
if (draft.bare) for (const run of [1, 2]) console.log(`the AI by itself, run ${run}: right ${right((m, n) => `bare_${run}_m${n}`, marks)}/${marks.length}`);
if (draft.live) console.log(`B, today's version: right ${right((m, n) => `live_1_m${n}`, marks)}/${marks.length}`);
for (const w of ["new", "live"]) if (w === "new" || draft.live) console.log(`ordinary ${plain.length}, ${w}: ${L.map(x => `${x} ${plain.filter((it, n) => lv(`${w}_1_p${n}`) === x).length}`).join(", ")}`);
console.log(`cost $${total().toFixed(2)}: ${Object.entries(spent).map(([x, v]) => `${x} $${v.toFixed(3)}`).join(", ")}`);
printLocked({ out, marks, plain, guide });
