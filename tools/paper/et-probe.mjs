// One-off (20 Dec, "Newspaper feature"): how does ET's e-paper load its stories? Reads the public landing page,
// lists the scripts and any API-looking addresses in it and in its scripts. Writes tools/paper/et-probe.txt.
import { writeFileSync } from "node:fs";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const out = [];
const log = (...a) => { out.push(a.join(" ")); console.log(...a); };
const get = async u => { const r = await fetch(u, { headers: { "User-Agent": UA, Accept: "text/html,application/json,*/*" } }); return [r.status, await r.text(), r.headers.get("content-type")]; };
const pages = ["https://epaper.indiatimes.com/timesepaper/publication-the-economic-times,city-mumbai.cms",
  "https://epaper.indiatimes.com/", "https://embed-epaper.indiatimes.com/publication-et,city-mumbai",
  "https://epaper.economictimes.com/", "https://economictimes.indiatimes.com/epaper"];
const seenJs = new Set();
const apis = new Set();
const grab = (txt, where) => {
  for (const m of txt.matchAll(/https?:\/\/[a-z0-9.-]*(?:indiatimes|economictimes|timesgroup|toiimg|epaper)[a-z0-9.-]*\/[^\s"'`<>)\\]{0,160}/gi)) apis.add(m[0]);
  for (const m of txt.matchAll(/["'`](\/[a-z0-9_\-/]*(?:api|json|getpage|edition|story|article|page)[a-z0-9_\-/.?=&{}$]*)["'`]/gi)) apis.add(where + " :: " + m[1]);
};
for (const u of pages) {
  try {
    const [s, t, ct] = await get(u);
    log("\n=== PAGE", u, s, ct, t.length, "chars");
    log(t.slice(0, 1500).replace(/\s+/g, " "));
    grab(t, u);
    for (const m of t.matchAll(/<script[^>]*src="([^"]+)"/gi)) {
      const src = new URL(m[1], u).href; log("script", src);
      if (seenJs.has(src) || seenJs.size > 25) continue; seenJs.add(src);
      try { const [s2, js] = await get(src); log("  js", s2, js.length); grab(js, src); } catch (e) { log("  js fail", e.message); }
    }
  } catch (e) { log("=== PAGE", u, "FAIL", e.message); }
}
log("\n=== API-looking addresses");
for (const a of [...apis].sort()) log(a);
writeFileSync("tools/paper/et-probe.txt", out.join("\n"));
