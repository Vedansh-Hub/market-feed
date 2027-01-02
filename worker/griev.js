// Complaints reports (owner, 2 Jan 2027; docs/complaints.html, Console → Community → Complaints report). The IT Rules, 2021 (rule 19)
// ask a news site to publish every month how many complaints it got and what it did, in the Ministry's format, by about the 10th of the
// next month. The owner types the numbers in the Console; nothing is ever published by itself, not even zeros.
//   D1 table griev: m = "2026-12", n = JSON of the typed numbers (KEYS), at = published, fixed = last corrected.
// Lines 1 and 5 of the format (pending at the start / at the end) are never typed: they follow from the months before.
export const FIRST = "2026-12"; // the site opened on 16 December 2026
export const KEYS = ["got", "oldDone", "newDone", "other", "agreed", "not", "else", "orders", "obeyed"];
const table = "CREATE TABLE IF NOT EXISTS griev (m TEXT PRIMARY KEY, n TEXT, at INTEGER, fixed INTEGER)";
const ist = t => new Date(t + 198e5).toISOString();
export const nextMonth = m => { const [y, k] = m.split("-").map(Number); return k === 12 ? `${y + 1}-01` : `${y}-${String(k + 1).padStart(2, "0")}`; };

// The months in order, each with its pending numbers. Throws in plain words when the numbers can't be right.
export function chain(rows) {
  let open = 0;
  return rows.map(({ m, n, at, fixed }) => {
    const start = open, end = start + n.got - n.oldDone - n.newDone;
    if (n.oldDone > start) throw new Error(`${m}: more older complaints settled than were pending (${start}).`);
    if (n.newDone > n.got) throw new Error(`${m}: more of this month's complaints settled than received.`);
    if (n.other + n.agreed + n.not + n.else !== n.oldDone + n.newDone) throw new Error(`${m}: the four kinds of settled complaints must add up to ${n.oldDone + n.newDone}.`);
    if (n.obeyed > n.orders) throw new Error(`${m}: more orders followed than received.`);
    open = end;
    return { m, at, ...(fixed ? { fixed } : {}), n: { start, ...n, end } };
  });
}
const stored = async db => { await db.batch([[table, []]]); return (await db.all("SELECT m, n, at, fixed FROM griev ORDER BY m")).map(r => ({ ...r, n: JSON.parse(r.n) })); };
// {reports: newest first, due: {m, by, late} | null}: due = the oldest finished month without a report.
export async function grievances(db, now = Date.now()) {
  const list = chain(await stored(db)), today = ist(now).slice(0, 10), have = new Set(list.map(r => r.m));
  let due = null;
  for (let m = FIRST; m < today.slice(0, 7); m = nextMonth(m)) if (!have.has(m)) { const by = nextMonth(m) + "-10"; due = { m, by, late: today > by }; break; }
  return { reports: list.reverse(), due, next: due ? null : { m: today.slice(0, 7), by: nextMonth(today.slice(0, 7)) + "-10" } };
}
// Console: {m, n: {…}} publishes the month that is due, or corrects one that is already published.
export async function saveGriev(db, b, now = Date.now()) {
  const rows = await stored(db), m = String(b?.m || ""), old = rows.find(r => r.m === m), { due } = await grievances(db, now), n = {};
  if (!old && due?.m !== m) return [{ error: "That month can't be published now." }, 400];
  for (const k of KEYS) { const v = b?.n?.[k]; if (!Number.isInteger(v) || v < 0 || v > 1e5) return [{ error: "Every line needs a whole number, 0 or more." }, 400]; n[k] = v; }
  try { chain([...rows.filter(r => r.m !== m), { m, n }].sort((a, c) => a.m < c.m ? -1 : 1)); } catch (e) { return [{ error: e.message }, 400]; }
  await db.batch([old ? ["UPDATE griev SET n = ?, fixed = ? WHERE m = ?", [JSON.stringify(n), now, m]] : ["INSERT INTO griev (m, n, at) VALUES (?, ?, ?)", [m, JSON.stringify(n), now]]]);
  return [await grievances(db, now), 200];
}
