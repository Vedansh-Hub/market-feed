// Used by the "Hub stress test" workflow: stand-in news feeds for a local hub.
// A stand-in for the 29 news feeds: each feed has 5 old headlines; the
// Livemint Markets feed gains a new headline every 6 s, and every 4th one
// is stamped 20 minutes in the past (a late feed).
const http = require('http');
const T0 = Date.now();
const rss = items => `<?xml version="1.0"?><rss><channel>${items.map(i => `<item><title>${i.t}</title><link>https://e.com/${i.id}</link><guid>${i.id}</guid><pubDate>${new Date(i.p).toUTCString()}</pubDate><description>Summary ${i.id}</description></item>`).join('')}</channel></rss>`;
let hits = 0;
http.createServer((req, res) => {
  hits++;
  const u = new URL(req.url, 'http://x').searchParams.get('u') || '';
  const key = u.replace(/\W+/g, '').slice(-24);
  const items = Array.from({ length: 5 }, (_, i) => ({ id: key + '-old' + i, t: `Old headline ${i} from ${key}`, p: T0 - (i + 1) * 3600e3 }));
  if (u.includes('livemint.com/rss/markets')) {
    const n = Math.floor((Date.now() - T0) / 6000);
    for (let k = 1; k <= n; k++) items.unshift({ id: 'live' + k, t: `Live headline number ${k} ${k % 4 === 0 ? 'stamped late' : 'just published'}`, p: k % 4 === 0 ? T0 + k * 6000 - 20 * 60e3 : T0 + k * 6000 });
  }
  res.writeHead(200, { 'Content-Type': 'application/rss+xml' });
  res.end(rss(items));
}).listen(9100, () => console.log('mock feeds on 9100'));
setInterval(() => {}, 1e9);
