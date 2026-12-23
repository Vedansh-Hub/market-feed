// One-off probe (20 Dec, "Newspaper feature"): reads a whole Mint Mumbai edition through the e-paper's own
// public JSON (page list → story boxes → story) and writes tools/paper/sample-<date>.json for the design mock-ups.
// Polite: one request at a time, 300 ms apart.
import { writeFileSync } from "node:fs";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const wait = ms => new Promise(r => setTimeout(r, ms));
const get = async (u, json) => { await wait(300); const r = await fetch(u, { headers: { "User-Agent": UA, Accept: json ? "application/json" : "text/html" } }); if (!r.ok) throw new Error(u + " " + r.status); return json ? r.json() : r.text(); };
const strip = h => String(h || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
for (const date of (process.env.DATES || "2026-12-18").split(",")) {
  const html = await get(`https://epaper.livemint.com/edition/mumbai?date=${date}&page=1`);
  const nd = JSON.parse(html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)[1]).props.pageProps;
  const out = { date, edition: nd.edition.city.name, issue: nd.edition.issueLabel, pages: [] };
  for (const p of nd.edition.pages) {
    const page = { n: p.pageNumber, section: p.section.split("_").slice(1, -1).join("_"), supplement: p.supplement, thumb: p.thumbnailSrc, stories: [] };
    let rects = [];
    try { rects = await get(`https://epaper.livemint.com/be-api/Home/getingRectangleObject?pageid=${p.pageId}&ref=lm`, true); } catch (e) { page.error = e.message; }
    for (const r of rects.filter(r => r.ObjectType === "Story" && r.Storyid)) {
      try {
        const s = await get(`https://epaper.livemint.com/be-api/Home/getstorydetail?Storyid=${r.Storyid}&ref=lm`, true);
        const body = strip(s.body);
        page.stories.push({ id: r.Storyid, h: strip(s.headline), k: strip(s.HeadKicker), by: strip(s.Byline), img: s.ImagePath || "",
          area: Math.round((r.rect_right - r.rect_left) * (r.rect_bottom - r.rect_top) / (r.PageWidth * r.PageHeight) * 1000) / 10,
          top: Math.round(r.rect_top / r.PageHeight * 100), words: body.split(" ").length, open: body.slice(0, 320), linked: s.LinkedUrl || "" });
      } catch (e) { page.stories.push({ id: r.Storyid, error: e.message }); }
    }
    out.pages.push(page);
    console.log(date, "page", p.pageNumber, page.section, page.stories.length, "stories");
  }
  writeFileSync(`tools/paper/sample-${date}.json`, JSON.stringify(out, null, 1));
}
// ET check: the reader page, as a browser would ask for it.
for (const u of ["https://embed-epaper.indiatimes.com/publication-et,city-mumbai", "https://epaper.indiatimes.com/timesepaper/publication-the-economic-times,city-mumbai.cms"]) {
  try { const r = await fetch(u, { headers: { "User-Agent": UA } }); console.log("ET", u, r.status); } catch (e) { console.log("ET", u, e.message); }
}
