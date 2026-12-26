// Who wrote the story (owner, 25 Dec: the author's name on share pictures, beside the publisher). No AI and no extra page
// visits: the name comes from the site's own feed, or from the article page we already open (Highlights of Important /
// Notable headlines, scoring of Insights). Accuracy first: only a person's name is kept. Desks, bureaus, news agencies,
// user names and the publisher's own name give "" and the card then shows the publisher alone. Never guessed.
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’" };
const plain = s => String(s ?? "").replace(/<!\[CDATA\[|\]\]>/g, "").replace(/<[^>]*>/g, " ")
  .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => { try { return e[0] === "#" ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? m; } catch { return m; } })
  .replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const letters = s => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
// Words that never stand in a person's by-line here: desks and roles, news agencies, publishers.
const NOT_NAME = /\b(desk|bureau|team|staff|editors?|editorial|editor-in-chief|board|correspondents?|reporters?|contributors?|contributed|newsroom|news|online|web|admin|administrator|agenc(y|ies)|press|trust|report|research|media|network|digital|syndicate|wire|guest|author|writers?|columnists?|analysts?|unknown|anonymous|special|sponsored|partner|content|magazine|journal|limited|ltd|pvt|inc|llp|pti|ani|ians|afp|reuters|bloomberg|xinhua|tnn|toi|livemint|mint|businessline|moneycontrol|ndtv|cnbc|cnbctv18|etmarkets|etprime|etbfsi|economic times|business standard|business today|the hindu|theprint|indian express|financial express|project syndicate|financial times)\b/iu;
const nice = w => w.replace(/(^|[\s.'’-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());

// Initials at the end lose their capitals in a by-line typed in small letters: "harini ts" → "Harini TS" (Ng is a surname).
const initials = n => n.replace(/ ([b-df-hj-np-tv-xz]{2,3})$/i, (m, w) => /^ng$/i.test(w) ? m : " " + w.toUpperCase());

function onePerson(raw, site) {
  let n = plain(raw).replace(/^(written |reported |story )?by[:\s]+/i, "").replace(/^[\s,;:|-]+|[\s,;:|-]+$/g, "");
  if (n.length < 3 || n.length > 40 || /[\d_@/\\#:<>|()[\]{}"!?*=+]/.test(n) || /\.\p{L}{2,}/u.test(n)) return "";
  if (!/^[\p{L}\p{M}.'’\s-]+$/u.test(n) || NOT_NAME.test(n) || /^(ET|BL|BS) /.test(n) || /businessline/i.test(n) || n.split(" ").length > 5) return "";
  if (n !== n.toUpperCase()) n = n.replace(/ [A-Z]{4,}$/, ""); // "Sanjay Kumar CSDS"
  const a = letters(n), b = letters(site || "");
  if (b && (a.includes(b) || b.includes(a))) return ""; // "Power Line" on Powerline, "Zerodha" on Zerodha Daily Brief
  const one = !n.includes(" ");
  if (one && n === n.toUpperCase()) return ""; // IFP, CSDS…
  if (n === n.toLowerCase()) n = initials(nice(n)); // "prashanth perumal"
  else if (n === n.toUpperCase()) n = initials(nice(n.toLowerCase())); // "DEV CHANDRASEKHAR"
  return n;
}
// Raw name(s) (text, or a list of texts) → "A", "A and B", "A, B and 2 more", or "" when nobody is named.
export function cleanAuthor(raw, site = "") {
  const parts = (Array.isArray(raw) ? raw : [raw]).flatMap(r => plain(r).split(/\s*[,;&|]\s*|\s+and\s+/i));
  const names = [];
  for (const p of parts) { const n = onePerson(p, site); if (n && !names.some(x => letters(x) === letters(n))) names.push(n); }
  return names.length < 2 ? names[0] || "" : names.length === 2 ? names.join(" and ") : `${names[0]}, ${names[1]} and ${names.length - 2} more`;
}

// An article page → the same. Its structured data (JSON-LD) names the author on nearly every news site; the page's author
// tag is the fallback (on some sites it only holds the publisher's name, which cleanAuthor drops).
export function pageAuthor(html, site = "") {
  const found = [], byId = new Map();
  const walk = (o, d = 0) => {
    if (!o || typeof o !== "object" || d > 4) return;
    if (Array.isArray(o)) { for (const x of o) walk(x, d + 1); return; }
    if (o["@id"] && typeof o.name === "string") byId.set(o["@id"], o.name);
    if (o.author && /Article|BlogPosting|Report/.test(String(o["@type"]))) found.push(o.author);
    walk(o["@graph"], d + 1); walk(o.mainEntity, d + 1);
  };
  const h = String(html || "");
  for (const m of h.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    if (!m[1].includes('"author"') && !m[1].includes('"@graph"')) continue;
    try { walk(JSON.parse(m[1].replace(/[\u0000-\u001f]+/g, " "))); } catch {}
  }
  const nameOf = a => typeof a === "string" ? [a] : Array.isArray(a) ? a.flatMap(nameOf) : a && typeof a === "object" ? nameOf(a.name ?? byId.get(a["@id"]) ?? "") : [];
  for (const a of found) { const n = cleanAuthor(nameOf(a), site); if (n) return n; }
  for (const m of h.matchAll(/<meta\b[^>]*\bname=["'](?:author|parsely-author)["'][^>]*>/gi)) {
    const n = cleanAuthor((m[0].match(/\bcontent="([^"]*)"/i) || m[0].match(/\bcontent='([^']*)'/i) || [])[1] || "", site);
    if (n) return n;
  }
  return "";
}
