// The "notice board" for the blue new-version dot (owner, 19 Dec). Run by the publish workflow right before
// the site is uploaded (never committed):  node tools/stamp-versions.mjs [docs]
//  1. For each page, a fingerprint = SHA-256 of the page + the site's own scripts it loads (sync.js, theme.js…),
//     so a change to a shared script counts as a new version of every page that uses it.
//  2. Writes docs/versions.json = {home: "…", pib: "…", …} (~300 bytes; pages read it to see if they're old).
//  3. Stamps each page's own fingerprint into <meta name="mkt-ver" data-page="…" content="dev">.
//  4. Gives every script tag its script's own fingerprint (menu.js?v=1a2b3c4d), so a page never runs with an older copy of a
//     script (25 Dec, owner: the new share.js with a 10-minute-old menu.js opened the full Chat page instead of the chat beside it).
// Pushes that don't change a page (notes, tests, another page) leave its line as it was: no dot.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

const dir = process.argv[2] || "docs";
const PAGES = { home: "index.html", archive: "archive.html", notebook: "notebook.html", chat: "chat.html", policy: "policy.html", pib: "pib.html", mustread: "mustread.html", signals: "signals.html", radar: "radar.html" };
const META = /<meta name="mkt-ver" data-page="([a-z]+)" content="dev">/;
const out = {};
const hash = (data, n) => createHash("sha256").update(data).digest("hex").slice(0, n);
const stamped = html => html.replace(/(<script[^>]*\ssrc=")([a-z0-9_-]+\.js)"/gi, (all, tag, src) =>
  existsSync(join(dir, src)) ? `${tag}${src}?v=${hash(readFileSync(join(dir, src)), 8)}"` : all);
for (const [page, file] of Object.entries(PAGES)) {
  const html = readFileSync(join(dir, file), "utf8");
  const m = html.match(META);
  if (!m || m[1] !== page) throw new Error(`${file}: missing <meta name="mkt-ver" data-page="${page}" content="dev">`);
  const h = createHash("sha256").update(html);
  for (const [, src] of html.matchAll(/<script[^>]*\ssrc="([a-z0-9_-]+\.js)"/gi))
    if (existsSync(join(dir, src))) h.update("\n" + src + "\n").update(readFileSync(join(dir, src)));
  out[page] = h.digest("hex").slice(0, 12);
  writeFileSync(join(dir, file), stamped(html.replace(META, `<meta name="mkt-ver" data-page="${page}" content="${out[page]}">`)));
}
writeFileSync(join(dir, "console.html"), stamped(readFileSync(join(dir, "console.html"), "utf8"))); // no dot there, same scripts
writeFileSync(join(dir, "versions.json"), JSON.stringify(out) + "\n");
console.log(JSON.stringify(out));
