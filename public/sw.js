// Production service worker: network-first for HTML navigations so Vite hashed
// module scripts always match the latest index.html; self-unregisters on localhost.
const CACHE = "school-v10";
const IS_LOCAL = self.location.hostname === "localhost" || self.location.hostname === "127.0.0.1";

self.addEventListener("install", (event) => {
  event.waitUntil(
    (IS_LOCAL ? Promise.resolve() : caches.open(CACHE).then((c) => c.add("./").catch(() => {})))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => IS_LOCAL || k !== CACHE).map((k) => caches.delete(k))))
      .then(() => (IS_LOCAL ? self.registration.unregister() : self.clients.claim()))
  );
});

function canCache(pathname, res) {
  if (res.status !== 200) return false;
  const ct = res.headers.get("content-type") || "";
  const isAsset = /\.(js|mjs|css|svg|png|woff2?|webmanifest)$/i.test(pathname);
  return !(isAsset && ct.includes("text/html"));
}

self.addEventListener("fetch", (event) => {
  if (IS_LOCAL) return;
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/@") || url.pathname.startsWith("/src/")) return;

  // Network-first for HTML navigations so pages always reference current Vite hashed assets.
  // Each page is cached under its own key, so /docs/ never replaces the offline app shell.
  if (req.mode === "navigate") {
    const key = url.pathname.startsWith("/docs") ? "/docs/" : "./";
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.status === 200) {
            const copy = res.clone();
            event.waitUntil(caches.open(CACHE).then((c) => c.put(key, copy)));
          }
          return res;
        })
        .catch(async () =>
          (await caches.match(key)) ||
          (await caches.match("./")) ||
          new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } })
        )
    );
    return;
  }

  // Vite hashed /assets/* are immutable -> cache-first.
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(req).then((hit) => {
        if (hit) return hit;
        return fetch(req).then((res) => {
          if (canCache(url.pathname, res)) {
            const copy = res.clone();
            event.waitUntil(caches.open(CACHE).then((c) => c.put(req, copy)));
          }
          return res;
        });
      })
    );
    return;
  }

  // Unhashed same-origin files (manifest, icons) -> network-first with cache fallback so updates apply.
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (canCache(url.pathname, res)) {
          const copy = res.clone();
          event.waitUntil(caches.open(CACHE).then((c) => c.put(req, copy)));
        }
        return res;
      })
      .catch(async () => (await caches.match(req)) || new Response("", { status: 504 }))
  );
});
