// Radar rehearsal with the real AI (workflow "Important AI check", models = "radar-e2e"): the live archive's newest headlines, PIB's
// day and the Policy page go through worker/radar.js on node:sqlite, with real half-price batches. Report only; costs about $1.
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import { radarTick, radarFeed, findOne, whatIf } from "../worker/radar.js";
import { apiClient } from "../worker/rate.js";
const raw = new DatabaseSync(":memory:");
const db = { all: async (q, ...p) => raw.prepare(q).all(...p).map(r => ({ ...r })), run: async q => { raw.exec(q); },
  batch: async l => { raw.exec("BEGIN"); try { for (const [q, p] of l) raw.prepare(q).run(...p); raw.exec("COMMIT"); } catch (e) { raw.exec("ROLLBACK"); throw e; } } };
const binding = { prepare: q => { const s = p => ({ bind: (...a) => s(a), run: async () => { raw.prepare(q).run(...p); return {}; }, all: async () => ({ results: raw.prepare(q).all(...p).map(r => ({ ...r })) }) }); return s([]); } };
const client = apiClient(process.env.ANTHROPIC_API_KEY, undefined, { db: binding, page: "Radar" });
const get = async u => (await fetch("https://api.mktflash.in/" + u, { headers: { Origin: "https://mktflash.in" } })).json();
raw.exec("CREATE TABLE items (id TEXT PRIMARY KEY, published TEXT, json TEXT, text TEXT); CREATE TABLE pib (id INTEGER PRIMARY KEY, day TEXT, title TEXT, ministry TEXT, seen TEXT, ai TEXT); CREATE TABLE alt (series TEXT, period TEXT, value REAL, at TEXT, PRIMARY KEY (series, period))");
let after = "", n = 0;
for (let i = 0; i < +(process.env.PAGES || 4); i++) { const a = await get("archive?" + (after ? "after=" + encodeURIComponent(JSON.stringify(after)) : "")); for (const x of a.items) { n++; raw.prepare("INSERT OR IGNORE INTO items VALUES (?, ?, ?, '')").run(x.id, x.published, JSON.stringify(x)); } after = a.next || a.after; if (!after) break; }
const pib = await get("pib"); for (const x of pib.items || []) raw.prepare("INSERT OR IGNORE INTO pib VALUES (?, ?, ?, ?, ?, ?)").run(x.id, pib.day, x.title, x.ministry, x.seen || new Date().toISOString(), JSON.stringify(x.ai || null));
for (const s of (await get("alt")).series || []) for (const [p, v] of s.points) raw.prepare("INSERT OR IGNORE INTO alt VALUES (?, ?, ?, ?)").run(s.id, p, v, s.seen || new Date().toISOString());
console.log("headlines", n, "pib", (pib.items || []).length);
const getPolicy = async u => JSON.parse(fs.readFileSync("docs/" + u.split("/").pop()));
const names = ["hindustan zinc", "tata", "hal", "samsung electronics", "eimco", "kfin", "patanjali", "Zorblatt Widgets", "TSMC", "bajaj", "sbi", "Mother Dairy", "Prizor", "msumi"];
for (const r of await Promise.all(names.map(x => findOne(client, x).catch(e => ({ text: x, err: e.message }))))) console.log("FIND " + JSON.stringify(r));
console.log("FIND2 " + JSON.stringify(await findOne(client, "tata", [{ q: "Which Tata company?", a: "the one that makes cars" }])));
const T0 = Date.now(), bell = [];
for (let i = 0; i < 45; i++) { // the clock runs a minute a round, starting at :01
  const l = await radarTick(db, {}, new Date(T0 + i * 60e3), { client, send: async x => bell.push(...x), getPolicy }); if (Object.keys(l).length) console.log("TICK " + i + " " + JSON.stringify(l));
  if (i > 6 && !raw.prepare("SELECT COUNT(*) AS n FROM radar_req").get().n && !raw.prepare("SELECT COUNT(*) AS n FROM radar_story WHERE ev IS NULL AND same IS NULL AND k IN (SELECT k FROM radar_match)").get().n) break;
  await new Promise(r => setTimeout(r, i < 3 ? 1000 : 40e3));
}
const F = await radarFeed(db, {}, new Date(T0 + 60 * 60e3), 0), nm = Object.fromEntries(F.cos.map(c => [c.cid, c.name]));
for (const c of F.cos) console.log("CO " + JSON.stringify(c));
for (const e of F.events) console.log("EV " + JSON.stringify({ t: e.title, s: e.s.map(s => s.src + ": " + s.title), m: e.m.map(m => `${nm[m.cid]} [${m.c}${m.r}${m.p ? " price" : ""}] ${m.w}`) }));
console.log("MONEY " + JSON.stringify(F.money) + " error " + F.error);
for (const q of ["copper prices double", "the government bans Chinese CCTV and drone parts", "Coal India halves underground mining"]) console.log("IF " + JSON.stringify({ q, a: (await whatIf(db, client, q)).m?.map(m => `${nm[m.cid]} ${m.c} ${m.h}: ${m.w}`) }));
console.log("MONEY " + JSON.stringify((await radarFeed(db, {}, new Date(), 0)).money));
fs.writeFileSync("/tmp/radar-feed.json", JSON.stringify(F)); console.log("FEED " + Buffer.from((await import("node:zlib")).gzipSync(JSON.stringify(F))).toString("base64"));
