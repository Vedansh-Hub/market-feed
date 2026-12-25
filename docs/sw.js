// Market Flash service worker: lets the installed app open offline.
//
// Always the network first, so you never see old news while online; the
// saved copy is used only when the network fails. Live updates from the
// Cloudflare Worker (another site) are never touched.
const CACHE = "market-flash-v6";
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
  if (url.pathname.endsWith(".mp4")) return; // films are read in pieces and are far too big for the saved copy
  // One saved copy per file: the page adds ?t=… to feed.json to avoid caches.
  // Only the app itself is saved as "./"; other pages (the archive) keep their own entry.
  const isApp = url.pathname.endsWith("/") || url.pathname.endsWith("/index.html");
  // Scripts carry their version in the address (menu.js?v=…, tools/stamp-versions.mjs): one saved copy each, the newest.
  const key = /(feed\.json|\.js)$/.test(url.pathname) ? new Request(url.origin + url.pathname)
    : req.mode === "navigate" ? new Request(isApp ? new URL("./", self.registration.scope) : url.origin + url.pathname)
    : req;
  // Pages (navigations) always ask GitHub "has this changed?" (a tiny 304 answer if not) instead of
  // using the browser's 10-minute copy, so a new version shows on the very next open (18 Dec, owner:
  // visitors can't be expected to clear their browser data).
  // Our own scripts too (sync.js, syncpanel.js, emoji.js…; 18 Dec: the owner's tablet showed a new page with
  // the old syncpanel.js from that 10-minute copy). Fonts and pictures keep the browser's copy.
  const fresh = req.mode === "navigate" || /\.(js|css|json)$/.test(url.pathname);
  const net = fresh ? fetch(new Request(req, { cache: "no-cache" })) : fetch(req);
  e.respondWith(
    net.then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
      return res;
    }).catch(() => caches.match(key).then(hit => hit || Response.error()))
  );
});

// Phone notifications (19 Dec, owner): Important / Notable headlines and chat replies the reader switched on in
// the bell menu. The Worker (worker/push.js) sends them through the browser's push service; this shows them in
// the phone's notification panel, also with MKT Flash closed. Tapping one opens the app at that headline.
const visibleOn = async path => (await self.clients.matchAll({ type: "window", includeUncontrolled: true }))
  .some(c => c.visibilityState === "visible" && c.focused && new URL(c.url).pathname.replace(/\/index\.html$/, "/") === path);
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: e.data?.text() || "MKT Flash" }; }
  const target = new URL(d.url || "./", self.registration.scope);
  e.waitUntil((async () => {
    // Already looking at that page: it shows the news itself, no need for a pop-up on top.
    if (d.k !== "t" && await visibleOn(target.pathname)) return;
    await self.registration.showNotification(d.title || "MKT Flash", {
      // No big icon (owner, 19 Dec: cleaner without the logo on the right). With no icon at all, Android draws a grey
      // letter circle ("M") there, so we give it a fully transparent picture: the spot stays empty. The small bolt still marks it as ours.
      // A quiet one = the same notification getting its summary: it replaces the old one without a sound.
      body: d.body || "", tag: d.tag || undefined, renotify: !!d.tag && !d.quiet, silent: !!d.quiet, badge: "badge-96.png", icon: "notif-blank.png",
      timestamp: d.ts || Date.now(), data: { url: target.href }, lang: "en",
    });
  })());
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || "./", self.registration.scope);
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const same = list.find(c => new URL(c.url).pathname.replace(/\/index\.html$/, "/") === url.pathname);
    if (same) { await same.focus(); same.postMessage({ type: "open", url: url.href }); return; }
    await self.clients.openWindow(url.href);
  })());
});
