// Production service worker: network-first for HTML navigations so Vite hashed
// module scripts always match the latest index.html; self-unregisters on localhost.
const CACHE = "school-v9";
const IS_LOCAL = self.location.hostname === "localhost" || self.location.hostname === "127.0.0.1";

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => IS_LOCAL || k !== CACHE).map((k) => caches.delete(k))))
      .then(() => (IS_LOCAL ? self.registration.unregister() : self.clients.claim()))
  );
});

self.addEventListener("fetch", (event) => {
  if (IS_LOCAL) return;
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/@") || url.pathname.startsWith("/src/")) return;

  // Network-first for HTML navigations so pages always reference current Vite hashed assets.
  // Each page is cached under its own key, so /docs/ never replaces the offline app shell.
  if (req.mode === "navigate") {
    const key = url.pathname.startsWith("/docs") ? "/docs/" : url.pathname.startsWith("/classic") ? "/classic.html" : "./";
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(key, copy)); }
          return res;
        })
        .catch(() => caches.match(key))
    );
    return;
  }

  // Cache-first for static/hashed assets, never caching HTML responses for JS/CSS requests
  event.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        const ct = res.headers.get("content-type") || "";
        const isAsset = /\.(js|mjs|css|svg|png|webmanifest)$/i.test(url.pathname);
        if (res.ok && !(isAsset && ct.includes("text/html"))) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      });
    })
  );
});
