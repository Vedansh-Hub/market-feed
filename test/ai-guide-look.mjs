// Reads the finished guide test again (its batches stay at Anthropic for 29 days; no new AI call, $0) and prints guides, marks and
// answers LOCKED with a one-time public key: the repo and its logs are public, the owner's marks are not. Workflow models = guide-look.
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { publicEncrypt, randomBytes, createCipheriv } from "node:crypto";
import { apiClient } from "../worker/rate.js";
const client = apiClient(process.env.ANTHROPIC_API_KEY), out = {};
for (const id of ["msgbatch_01WTMv5QBw4hY9mQMcfh6KAs", "msgbatch_01W9wpME9iBLigDppuhWErbJ", "msgbatch_012hUYbdoPf64XTGgodvGRMh"]) {
  const b = await client.batches.get(id);
  for (const l of (await client.batches.results(b.results_url)).split("\n").filter(Boolean)) {
    const x = JSON.parse(l); out[x.custom_id] = (x.result?.message?.content || []).filter(c => c.type === "text").map(c => c.text).join("");
  }
}
const rows = f => JSON.parse(readFileSync(f, "utf8"))[0].results;
const data = gzipSync(JSON.stringify({ out, marks: rows("/tmp/marks.json"), guide: rows("/tmp/guide.json"), fresh: rows("/tmp/fresh.json"), recent: rows("/tmp/recent.json") }));
const key = randomBytes(32), iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key, iv), body = Buffer.concat([c.update(data), c.final(), c.getAuthTag()]);
const lock = publicEncrypt({ key: readFileSync(new URL("./guide-look.pub.pem", import.meta.url)), oaepHash: "sha256" }, Buffer.concat([key, iv]));
console.log("LOCK " + lock.toString("base64"));
for (const p of body.toString("base64").match(/.{1,4000}/g)) console.log("PART " + p);
