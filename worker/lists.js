// Whole-site story lists (24 Dec, owner: "from today and forward it includes all sources"). A site's section feeds (RSS)
// carry only part of its stories: ET puts ~10% of them there, and two Mint Budget stories never reached MKT Flash. These
// are the lists the same sites publish for search engines (sitemaps): every story, minutes after it's out, with its exact
// time but no description. The section feeds stay: they are faster for the markets sections and bring the description.
//
// `pick` = what we take, tested in order against the address after the site's name: [pattern, our section]. Anything that
// matches no line is left out (sport, entertainment, astrology, personal finance, city news, press releases…).
// How often they are read: feedPace in worker.js (`every` = a pace of its own). Adding a section = one more line here.
const CHECK_UA = "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)"; // same honest name as in worker.js
const list = (site, url, pick, more) => ({ site, section: pick[0][1], url, ua: CHECK_UA, pick, ...more });
const etSector = (site, name, section) => list(site, `https://${name}.economictimes.indiatimes.com/jcms-sitemaps/${name}/48hours/sitemap-48hours.xml`,
  [[/^(news\/(?!education|blog|portal)|articles\/)/, section]]);

export const LISTS = [
  list("Economic Times", "https://economictimes.indiatimes.com/etstatic/sitemaps/et/news/sitemap-today.xml", [
    [/^industry\//, "Business"], [/^markets\/(?!crypto|expert|forex)/, "Markets"], [/^markets\/forex\//, "Forex"], [/^news\/economy\//, "Economy"],
    [/^news\/company\//, "Business"], [/^tech\/(?!newsletters)/, "Tech"], [/^news\/(india|defence)\//, "India"], [/^news\/(international|newsblogs)\//, "Economy"],
    [/^(world\/business|small-biz\/(trade|sme|policy)[a-z-]*)\//, "Business"]]),
  list("Livemint", "https://www.livemint.com/sitemap/today.xml", [
    [/^(industry|companies|insurance|auto-news)\//, "Business"], [/^market\/(?!crypto)/, "Markets"], [/^(budget|economy|politics)\//, "Economy"],
    [/^money\/[^/]+$/, "Economy"], [/^(ai|technology)\//, "Tech"], [/^news\/(india\/|[^/]+$)/, "India"], [/^news\/(world|us-news)\//, "Economy"]]),
  list("Business Standard", "https://www.business-standard.com/sitemap/news-sitemap.xml", [
    [/^(industry|companies|finance\/(news|insurance))\//, "Business"], [/^markets\/(?!crypto)/, "Markets"], [/^(budget|economy)\//, "Economy"],
    [/^technology\//, "Tech"], [/^(india-news|external-affairs-defence-security)\//, "India"], [/^world-news\//, "Economy"]], { every: 30 * 60e3 }), // owner, 1 Jan: it refuses us; its only address we ask
  list("Hindu BusinessLine", "https://www.thehindubusinessline.com/sitemap/googlenews/all/all.xml", [
    [/^companies\//, "Business"], [/^markets\//, "Markets"], [/^(economy|money-and-banking)\//, "Economy"], [/^info-tech\//, "Tech"],
    [/^news\/real-estate\//, "Business"], [/^news\/world\//, "Economy"], [/^news\/(?!variety|science|sports|education)/, "India"]]),
  list("Business Today", "https://www.businesstoday.in/rssfeeds/news-sitemap.xml", [
    [/^markets\//, "Markets"], [/^(industry|real-estate|auto|latest\/corporate)\//, "Business"], [/^(union-budget|latest\/(economy|world)|world)\//, "Economy"],
    [/^technology\//, "Tech"], [/^india\//, "India"], [/^magazine\/deep/, "Business"]]),
  // TOI lists every story of the day (~1.2 MB): only its business pages are taken.
  list("Times of India", "https://timesofindia.indiatimes.com/staticsitemap/toi/news/sitemap-today-1.xml", [[/^business\//, "Business"]]),
  list("Mining.com", "https://www.mining.com/news-sitemap.xml", [[/^(?!videos?\/|podcasts?\/)/, "Commodities"]]),
  etSector("ETEnergyWorld", "energy", "Business"), etSector("ETBFSI", "bfsi", "Business"), etSector("ETInfra", "infra", "Business"),
  etSector("ETRealty", "realty", "Business"), etSector("ETRetail", "retail", "Business"), etSector("ETTelecom", "telecom", "Tech"),
  etSector("ETPharma", "pharma", "Business"), etSector("ETGovernment", "government", "Economy"),
];

// Never, whatever the section: pictures, videos, round-ups for other languages, live match pages, gold-rate-by-city pages.
const NEVER = /\/(hindi|videos?|videoshow|slideshow|photos?|photo-gallery|web-?stor(y|ies)|podcasts?|audio|press-releases?[a-z-]*|personal-finance|jobs?|sports?|entertainment)\/|gold-(rate|price)s?-today/;
export const sectionOf = (feed, link) => {
  const path = link.replace(/^https?:\/\/[^/]+\//, "").toLowerCase();
  if (NEVER.test("/" + path)) return "";
  return feed.pick.find(([re]) => re.test(path))?.[1] || "";
};

// The same story arrives twice from these sites: in a section feed (whose id may be a number of its own) and in the list
// (its address). One key per story: the story number at the end of the address, else the address without its tail.
const LIST_SITES = new Set(LISTS.map(f => f.site));
export function storyKey(it) {
  if (!LIST_SITES.has(it.site) || !it.link) return "";
  const path = it.link.replace(/^https?:\/\/[^/]+\//, "").replace(/[?#].*$/, "").replace(/\/+$/, "").toLowerCase();
  const n = it.site === "Mining.com" ? null : path.match(/\d{6,}/g);
  return it.site + "|" + (n ? n.at(-1) : path.replace(/\.(cms|ece|html?)$/, ""));
}
