// Market Flash service worker: lets the installed app open offline.
//
// Always the network first, so you never see old news while online; the
// saved copy is used only when the network fails. Live updates from the
// Cloudflare Worker (another site) are never touched.
const CACHE = "market-flash-v2";
const SHELL = ["./", "index.html", "manifest.json", "favicon.svg", "favicon-32.png", "icon-192.png", "icon-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return; // only our own files
  // One saved copy per file: the page adds ?t=… to feed.json to avoid caches.
  // Only the app itself is saved as "./"; other pages (the archive) keep their own entry.
  const isApp = url.pathname.endsWith("/") || url.pathname.endsWith("/index.html");
  const key = url.pathname.endsWith("feed.json") ? new Request(url.origin + url.pathname)
    : req.mode === "navigate" ? new Request(isApp ? new URL("./", self.registration.scope) : url.origin + url.pathname)
    : req;
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
      return res;
    }).catch(() => caches.match(key).then(hit => hit || Response.error()))
  );
});
