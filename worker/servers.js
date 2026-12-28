// Which visitors come from a rented server instead of a home, office or phone connection (28 Dec, owner, after one OVH
// server opened /pib 1,340 times in a day, each time as a "new visitor"). Cloudflare tells us the network's number (asn) and
// name with every request. Used by worker.js: such visitors get the "are you human" box at once on the bulk pages and are
// counted as bot visits, apart from the readers (worker/stats.js).
// Left out on purpose: Google and Microsoft's own networks (search engines; GitHub's machines run our checks), Cloudflare,
// Akamai and Fastly's relays (iPhones with Private Relay come through them), and networks mostly known for VPNs.
const NUMBERS = new Set([
  16276, 35540,                       // OVH
  24940, 213230, 212317, 215859,      // Hetzner
  14061,                              // DigitalOcean
  63949,                              // Linode
  20473,                              // Vultr
  51167, 40021, 141995,               // Contabo
  12876,                              // Scaleway
  16509, 14618,                       // Amazon
  396982,                             // Google Cloud (rented machines; Google's crawler is 15169)
  45102, 37963,                       // Alibaba
  132203, 45090,                      // Tencent
  31898,                              // Oracle
  136907,                             // Huawei Cloud
  60781, 28753, 30633, 59253, 7203,   // Leaseweb
  8560,                               // IONOS
  47583,                              // Hostinger
  36352,                              // ColoCrossing
  135377,                             // UCloud
]);
const NAMES = /\b(ovh|hetzner|digital ?ocean|linode|vultr|choopa|contabo|scaleway|leaseweb|hostinger|colocrossing|ucloud|alibaba|tencent)\b/i;
export const isServer = cf => !!cf && (NUMBERS.has(+cf.asn) || NAMES.test(cf.asOrganization || ""));

// The name a visitor's browser gives itself (User-Agent), short enough for one table cell. Anyone can write anything there.
export function calledItself(ua) {
  ua = String(ua || "").replace(/[^\x20-\x7e]/g, "").slice(0, 300);
  if (!ua) return "no name given";
  const bot = ua.match(/[A-Za-z][\w.-]*(?:bot|crawler|spider|scraper|headless\w*)\b[\w./-]*/i) || ua.match(/\b(?:bot|HeadlessChrome|python-requests|curl|Go-http-client|axios|node|Scrapy|Playwright|Puppeteer)\b[\w./-]*/i);
  if (bot) return bot[0].slice(0, 40);
  const b = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "";
  const o = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /Linux|X11/.test(ua) ? "Linux" : "";
  return b ? b + (o ? " on " + o : "") : ua.slice(0, 40);
}
