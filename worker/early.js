// New pages open in steps (owner, 26 Dec): only the owner → readers the owner picked → everyone. The owner moves a page along and picks the
// readers in Console → System → New pages; no publishing needed. The page itself loads docs/devgate.js, which asks here.
// A picked reader = an approved chat member (their chat code's fingerprint, the same proof the chat uses), kept by X handle, so
// a new phone or a new code changes nothing. A member who is removed or banned is out here too.
// NEW PAGE: one line in GATED + <script src="devgate.js" data-page="…" data-name="…"></script> in its <head>. If it has a data address of
// its own, that address has to call earlyOpen() as well: devgate.js hides the page, it can't lock the data. Open to all for
// good: take both lines out and give the page its icon (docs/menu.js).
import { memberHeaders } from "./chat.js";

export const GATED = []; // ["ideas", "Ideas"] = [the page's address, its name]
const STEPS = ["owner", "picked", "all"];
const MAX_PICKED = 200;

const read = async db => {
  const o = (await db.all("SELECT v FROM meta WHERE k = 'early'").catch(() => []))[0]?.v;
  const v = o ? JSON.parse(o) : {};
  return { pages: v.pages || {}, who: v.who || [] };
};
const write = (db, v) => db.batch([["CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)", []], ["INSERT OR REPLACE INTO meta (k, v) VALUES ('early', ?)", [JSON.stringify(v)]]]);
const stepOf = (v, p) => STEPS.includes(v.pages[p]) ? v.pages[p] : "owner";

// May this reader (k = chat code fingerprint, "" = none) open page p? A page that isn't on the list is open.
export async function earlyOpen(db, p, k, gated = GATED) {
  if (!gated.some(g => g[0] === p)) return true;
  const v = await read(db), step = stepOf(v, p);
  if (step !== "picked") return step === "all";
  if (!v.who.length) return false;
  const h = (await memberHeaders(db, k))["X-Chat-Handle"];
  return !!h && v.who.includes(h.toLowerCase());
}
// Console: GET, or POST {page, step} · {handle, on}. → [answer, status]
export async function earlyAdmin(db, b = null, gated = GATED) {
  const v = await read(db);
  if (b?.page !== undefined) {
    if (!gated.some(g => g[0] === b.page) || !STEPS.includes(b.step)) return [{ error: "No such page or step." }, 400];
    v.pages = Object.fromEntries([...Object.entries(v.pages).filter(([p]) => gated.some(g => g[0] === p)), [b.page, b.step]]); // finished pages are forgotten
    await write(db, v);
  } else if (b) {
    const h = String(b.handle || "").toLowerCase();
    if (!/^[a-z0-9_]{1,15}$/.test(h)) return [{ error: "No such member." }, 400];
    if (b.on && !(await db.all("SELECT 1 FROM chat_codes WHERE hlc = ? AND status = 'approved' LIMIT 1", h)).length) return [{ error: "Only approved chat members can be picked." }, 400];
    if (b.on && !v.who.includes(h) && v.who.length >= MAX_PICKED) return [{ error: `At most ${MAX_PICKED} readers.` }, 400];
    v.who = b.on ? [...new Set([...v.who, h])] : v.who.filter(x => x !== h);
    await write(db, v);
  }
  return [{ pages: gated.map(([p, name]) => ({ p, name, step: stepOf(v, p) })), who: v.who }, 200];
}
