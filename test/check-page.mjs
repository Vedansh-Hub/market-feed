// Fails if a page's script has a syntax error (which would blank the site).
//   node test/check-page.mjs
import { readFile } from "node:fs/promises";
let bad = false;
for (const file of ["docs/index.html", "docs/archive.html", "docs/notebook.html", "docs/chat.html", "docs/console.html", "docs/policy.html", "docs/pib.html", "docs/mustread.html", "docs/signals.html", "docs/radar.html", "docs/privacy.html", "docs/terms.html", "docs/contact.html", "docs/refunds.html", "docs/complaints.html"]) {
  const html = await readFile(file, "utf8");
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  try {
    for (const js of scripts) new Function(js);
    console.log(`${file} script OK (${scripts.length} script blocks)`);
  } catch (e) {
    console.error(`${file} script has an error:`, e.message);
    bad = true;
  }
}
// Plain script files the pages load.
for (const file of ["docs/sync.js", "docs/syncpanel.js", "docs/sw.js", "docs/share.js", "docs/nbexport.js", "docs/spell.js", "docs/radar-teaser.js", "docs/devgate.js"]) {
  try { new Function(await readFile(file, "utf8")); console.log(`${file} OK`); }
  catch (e) { console.error(`${file} has an error:`, e.message); bad = true; }
}
// The copy a page keeps when you leave it must hold each headline's story link (`g`): without it repeats showed separately again (25 Dec).
if (!/RAW_KEYS = \[[^\]]*"g"[^\]]*\]/.test(await readFile("docs/index.html", "utf8"))) { console.error("docs/index.html: the saved copy leaves out the story link (RAW_KEYS needs \"g\")"); bad = true; }
if (bad) process.exit(1);
