// Links to MKT Flash's own pages in the chat (owner, 25 Dec: Share → Chat on every page that has Share, not only the
// live feed). Each one is looked up in our own data, so a card's title is always ours, never typed by the member.
// Everything else stays blocked (checkPost in chat.js).
//   a PIB release (pib.gov.in/PressReleasePage.aspx?PRID=…)   table pib
//   mktflash.in/pib?d=<day>#brief                             table pib_brief
//   an Insights pick (the article's own address)              table reads, only picks shown on the page
//   mktflash.in/policy#p=<entry>, /policy#new                 docs/policy.json
//   mktflash.in/signals#<series>, /signals                    tables alt, meta
//   the pages themselves (/, /archive, /policy, /pib, /mustread, /signals)
import { SERIES } from "./altdata.js";
import { SHOWN, cuts } from "./mustread.js";
import { hlKey } from "./radar.js";

const SITE = "https://mktflash.in/";
const PAGES = { "": "MKT Flash: the live feed", archive: "Archive: every headline of the last 365 days", policy: "Govt. Policy Tracker", pib: "PIB press releases, sorted daily", mustread: "Insights: the most curated reads of the day", signals: "Signals: India's economy on the ground" };
const day = (iso, o = {}) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", ...o }).format(new Date(iso + "T12:00:00+05:30"));
const month = ym => day(ym + "-01", { day: undefined });
const card = (url, title, site, published = null, s = "", l = "") => ({ url, title: String(title).slice(0, 300), site, published, ...(s ? { s } : {}), ...(l ? { l } : {}) });
// The card's text (owner, 25 Dec: "does share to chat capture that summary as well?"): the Highlights already written for
// that item, never new AI. s = plain sentences, or points as "• …" lines; l = "hot" (Important, red edge) / "soft" (Notable).
const points = list => { const out = []; let n = 0; for (const x of Array.isArray(list) ? list : []) { const p = "• " + String(x).replace(/\s+/g, " ").trim(); if ((n += p.length) > 1400) break; out.push(p); } return out.join("\n"); };
const parse = j => { try { return JSON.parse(j) || {}; } catch { return {}; } };
export function headlineText(ai) { // same rule as the pages: only Important / Notable, only summaries of today's kind (sv 2+)
  const l = ai?.l === "major" ? "hot" : ai?.l === "notable" ? "soft" : "";
  return l ? { l, ...(ai.s && ai.sv >= 2 ? { s: String(ai.s).replace(/\s+/g, " ").trim().slice(0, 900) } : {}) } : {};
}

// The Policy page's data, kept 10 minutes (it changes once a month).
let policy = null, policyAt = 0;
async function getPolicy() {
  if (policy && Date.now() - policyAt < 600e3) return policy;
  const r = await fetch(SITE + "policy.json", { headers: { "User-Agent": "MKTFlash/1.0" }, signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error("policy " + r.status);
  const hi = await fetch(SITE + "policy-highlights.json", { headers: { "User-Agent": "MKTFlash/1.0" }, signal: AbortSignal.timeout(6000) }).then(x => x.ok ? x.json() : {}).catch(() => ({})); // none = a card without text
  policy = { ...await r.json(), hi }; policyAt = Date.now();
  return policy;
}
// Same words as rowRef() and the share title in docs/policy.html.
const plain = s => String(s ?? "").replace(/\*\*/g, "").replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?![*\w])/g, "$1$2");
const rowRef = (name, p) => (p ? plain(p) + " › " : "") + plain(name).replace(/^[—–]\s*/, "").replace(/\s+/g, " ").trim();
export function policyEntry(P, key) {
  for (const s of P.sections || []) if (["1", "2", "3", "4", "5", "6", "7", "10"].includes(String(s.n)))
    for (const b of s.blocks || []) for (const r of b.rows || []) {
      if (!r.c?.[0] || rowRef(r.c[0], String(s.n) === "10" ? "" : r.p) !== key) continue;
      const name = rowRef(r.c[0]);
      return { title: r.p ? `${plain(r.p).replace(/\s*\([^)]*\)\s*$/, "")}: ${name}` : name, s: P.hi?.[hlKey(["e", r.p || "", ...r.c])]?.s || "" };
    }
  return null;
}

// raw = the link as typed. Returns {url, title, site, published} or null (not ours, or not on our pages).
export async function ownLink(db, raw, { env = {}, variants = [], policyData = getPolicy } = {}) {
  let u; try { u = new URL(/^www\./i.test(raw) ? "https://" + raw : raw); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.port || u.username) return null;
  const host = u.hostname.replace(/^www\./, "");
  if (host === "pib.gov.in") {
    const id = /^\/PressRelea?se(?:Page|Detail|IframePage)\.aspx$/i.test(u.pathname) && [...u.searchParams].find(([k]) => k.toLowerCase() === "prid")?.[1].match(/^\d{4,9}/)?.[0];
    const r = id && (await db.all("SELECT id, day, title, ai FROM pib WHERE id = ?", +id))[0];
    const ai = parse(r?.ai);
    return r ? card(`https://www.pib.gov.in/PressReleasePage.aspx?PRID=${r.id}`, r.title, "PIB · " + day(r.day), null, ai.r ? ai.s || ai.w : "", ai.r ? "hot" : "") : null;
  }
  if (host !== "mktflash.in") { // an Insights pick: only what the page shows
    if (!variants.length) return null;
    const c = cuts(env), r = (await db.all(`SELECT title, site, link, bul FROM reads WHERE state = 'done' AND ${SHOWN.replace("?", "?1")} AND link IN (${variants.map((_, i) => "?" + (i + 2)).join(",")}) LIMIT 1`, c[0], ...variants))[0];
    return r ? card(r.link, r.title, `Insights · ${r.site}`, null, points(parse(r.bul))) : null;
  }
  const page = u.pathname.slice(1).replace(/\.html$/, "").replace(/\/$/, "").replace(/^index$/, "");
  if (!Object.hasOwn(PAGES, page)) return null;
  let hash = u.hash.slice(1); try { hash = decodeURIComponent(hash); } catch { return null; }
  if (page === "policy" && hash.startsWith("p=")) {
    const P = await policyData(), key = hash.slice(2);
    for (const k of [key, key.replace(/[.,;:!?)\]]+$/, "")]) { // a full stop typed after the link
      const t = policyEntry(P, k);
      if (t) return card(SITE + "policy#p=" + encodeURIComponent(k).replace(/['()]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase()), t.title, "Policy tracker", null, t.s);
    }
    return null;
  }
  if (page === "policy" && /^new\b/.test(hash)) { const P = await policyData(), m = P.changes?.month || P.month; return card(SITE + "policy#new", `What changed in India's policies in ${day(m + "-01", { day: undefined, month: "long" })}`, "Policy tracker"); }
  if (page === "pib" && /^\d{4}-\d\d-\d\d$/.test(u.searchParams.get("d") || "")) {
    const d = u.searchParams.get("d"), r = (await db.all("SELECT b FROM pib_brief WHERE day = ?", d))[0];
    return r ? card(`${SITE}pib?d=${d}#brief`, `PIB daily brief: what the government announced on ${day(d)}`, "PIB daily brief", null, points(parse(r.b))) : null;
  }
  if (page === "signals") {
    const s = SERIES.find(x => x.id === hash.replace(/\W+$/, ""));
    if (s) {
      const p = (await db.all("SELECT period, value FROM alt WHERE series = ? ORDER BY period DESC LIMIT 1", s.id))[0];
      return card(`${SITE}signals#${s.id}`, p ? `${s.name}: ${Number(p.value).toLocaleString("en-IN", { minimumFractionDigits: s.dp, maximumFractionDigits: s.dp })} ${s.unit}` : s.name, p ? `Signals · ${p.period.length > 7 ? day(p.period) : month(p.period)}` : "Signals");
    }
    const p = JSON.parse((await db.all("SELECT v FROM meta WHERE k = 'alt_pulse'"))[0]?.v || "null");
    return card(SITE + "signals", p?.head || PAGES.signals, "Signals", null, p?.line || "");
  }
  return card(SITE + page, PAGES[page], "MKT Flash");
}
