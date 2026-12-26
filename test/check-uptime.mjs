// UptimeRobot in the Console (worker/uptime.js): their answer read right, asked at most once in 2 minutes, last answer kept.
import { DatabaseSync } from "node:sqlite";
import { uptimeRead, uptimeStatus, uptimeNote } from "../worker/uptime.js";
let bad = 0; const ok = (c, t) => { console.log((c ? "ok   " : "FAIL ") + t); if (!c) bad++; };
const sq = new DatabaseSync(":memory:"); sq.exec("CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT)");
const db = { all: async (s, ...p) => sq.prepare(s).all(...p), batch: async l => l.map(([s, p]) => sq.prepare(s).run(...p)) };
const NOW = Date.UTC(2026, 11, 26, 8), S = NOW / 1000, KEY = "ur-readonly-123";
const answer = { stat: "ok", monitors: [
  { id: 1, friendly_name: "www", url: "https://www.mktflash.in", http_password: "secret!", status: 2, interval: 300, custom_uptime_ratio: "100.000-99.697-99.751", average_response_time: "412.5", logs: [] },
  { id: 2, friendly_name: "health", url: "https://api.mktflash.in/health", status: 9, interval: 300, custom_uptime_ratio: "98.1-99.6-99.7", logs: [
    { type: 1, datetime: S - 7200, duration: 900, reason: { code: "503", detail: "Service Unavailable" } }, { type: 2, datetime: S - 6300, duration: 5000 }, { type: 1, datetime: S - 600, duration: 0, reason: {} }] },
  { id: 3, friendly_name: "old", url: "x", status: 0, interval: 300 } ] };
const l = uptimeRead(answer, NOW);
ok(l[0].name === "health" && l[0].state === "down", "a monitor that is down comes first");
ok(l[0].downs.length === 2 && l[0].downs[0].open && l[0].downs[0].for === 600e3, "running incident: counted until now");
ok(l[0].downs[0].why === null && l[0].downs[1].why === "503 · Service Unavailable" && l[0].downs[1].for === 900e3 && !l[0].downs[1].open, "finished incident: length and reason");
ok(l[1].up.d7 === 99.697 && l[1].up.d30 === 99.751 && l[1].ms === 412.5, "uptime and answer time");
ok(l[2].state === "paused" && l[2].up.d7 === null && l[2].ms === null, "paused one without numbers");
ok(!JSON.stringify(l).includes("secret!"), "nothing else from their answer is passed on");
let asked = 0, how = () => new Response(JSON.stringify(answer)), sent; const get = async (u, o) => { asked++; sent = o.body; return how(); };
ok((await uptimeStatus(db, "", { get })).on === false && asked === 0, "no key: off, nobody asked");
let r = await uptimeStatus(db, KEY + "\n", { get, now: NOW });
ok(r.list.length === 3 && r.at === NOW && new URLSearchParams(sent).get("api_key") === KEY, "asked with the key (stray line break dropped)");
await uptimeStatus(db, KEY, { get, now: NOW + 60e3 }); ok(asked === 1, "again within 2 minutes: not asked again");
how = () => new Response("", { status: 500 });
r = await uptimeStatus(db, KEY, { get, now: NOW + 5 * 60e3 }); ok(asked === 2 && r.error === "answer 500" && r.list.length === 3 && r.at === NOW, "UptimeRobot down: last answer with its time");
how = () => new Response(JSON.stringify({ stat: "fail", error: { message: `api_key ${KEY} is wrong` } }));
r = await uptimeStatus(db, KEY, { get, now: NOW + 9 * 60e3 }); ok(/is wrong/.test(r.error) && !r.error.includes(KEY), "wrong key: said, and the key itself never shown");
how = () => new Response("", { status: 429 });
ok(/too often/.test((await uptimeStatus(db, KEY, { get, now: NOW + 12 * 60e3 })).error), "too many requests: said");
ok(/^failing: .*too often/.test(await uptimeNote(db, KEY)) && await uptimeNote(db, "") === "no key yet", "short note: failing / no key");
how = () => new Response(JSON.stringify(answer)); await uptimeStatus(db, KEY, { get, now: NOW + 20 * 60e3 });
ok(/^works: 3 monitors, 1 up, 2 incidents/.test(await uptimeNote(db, KEY)), "short note: works again");
console.log(bad ? `${bad} FAILED` : "all good"); process.exit(bad ? 1 : 0);
