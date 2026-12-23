// sw.js — Service Worker PWA v0.4.0 (Network-First para app-shell, Cache-First para bundles de campus)
const CACHE_NAME = "mapa-iscte-ia-v0.4.0";
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/tokens.css",
  "./css/layout.css",
  "./css/map.css",
  "./js/theme.js",
  "./js/main.js",
  "./js/store.js",
  "./js/astar.js",
  "./js/search.js",
  "./js/mapRenderer.js",
  "./js/ui.js",
  "./data/manifest.json"
];

self.addEventListener("install", (ev) => {
  ev.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (ev) => {
  ev.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (ev) => {
  if (ev.request.method !== "GET") return;
  const url = new URL(ev.request.url);
  if (url.origin !== self.location.origin) return;

  // Bundles de campus pesados: Cache-First com atualização em fundo
  if (url.pathname.includes("/data/campuses/")) {
    ev.respondWith(
      caches.match(ev.request).then((cached) => {
        const net = fetch(ev.request).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(ev.request, copy));
          }
          return res;
        }).catch(() => cached);
        return cached || net;
      })
    );
    return;
  }

  // App-shell (HTML/CSS/JS/manifest): Network-First para refletir deploys GitHub Pages de imediato
  ev.respondWith(
    fetch(ev.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(ev.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(ev.request))
  );
});
