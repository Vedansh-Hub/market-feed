// Run by the "Save checkup report" workflow: puts a LOCKED report into D1 (worker/checkup.js unlocks it). Nothing readable is printed.
import { checkupTable, okDay } from "../../worker/checkup.js";
const { DAY: day, SEALED: sealed, CLOUDFLARE_ACCOUNT_ID: acc, CLOUDFLARE_API_TOKEN: token } = process.env;
if (!okDay(day) || !/^[\w+/=]+\.[\w+/=]+\.[\w+/=]+$/.test(sealed || "")) throw new Error("not a locked report");
const at = `https://api.cloudflare.com/client/v4/accounts/${acc}/d1/database`;
const call = async (path, body) => {
  const r = await fetch(at + path, { headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, method: body ? "POST" : "GET", body: body && JSON.stringify(body) }), j = await r.json();
  if (!r.ok || j.success === false) throw new Error(`${r.status} ${(j.errors || []).map(e => e.message).join("; ")}`);
  return j.result;
};
const db = (await call("?name=mktflash-archive")).find(d => d.name === "mktflash-archive");
await call(`/${db.uuid}/query`, { sql: checkupTable });
await call(`/${db.uuid}/query`, { sql: "INSERT INTO checkup (day, at, sealed) VALUES (?, ?, ?) ON CONFLICT(day) DO UPDATE SET at = excluded.at, sealed = excluded.sealed", params: [day, Date.now(), sealed] });
console.log("Saved the report of", day);
