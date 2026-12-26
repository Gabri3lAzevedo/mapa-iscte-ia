// sw.js — Service Worker PWA v1.0.0 (Network-First shell, Hash-Versioned Campus JSON, Update Notify)
const CACHE_NAME = "mapa-iscte-ia-v1.0.0";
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
  ev.waitUntil(
    caches.open(CACHE_NAME)
      .then((c) => c.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (ev) => {
  ev.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(async () => {
        const list = await self.clients.matchAll({ type: "window", includeUncontrolled: false });
        for (const client of list) {
          client.postMessage({ type: "SW_UPDATED", version: CACHE_NAME });
        }
      })
  );
});

self.addEventListener("fetch", (ev) => {
  if (ev.request.method !== "GET") return;
  const url = new URL(ev.request.url);
  if (url.origin !== self.location.origin) return;

  // Dados de campus versionados por ?v=<dataHash>: Cache-First seguro (URL muda a cada compilação)
  if (url.pathname.includes("/data/campuses/")) {
    ev.respondWith(
      caches.match(ev.request).then((cached) => {
        if (cached && url.searchParams.has("v")) return cached;
        return fetch(ev.request)
          .then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((c) => {
                // Limpa versões antigas do mesmo ficheiro de campus
                c.keys().then((keys) => {
                  for (const req of keys) {
                    const ku = new URL(req.url);
                    if (ku.pathname === url.pathname && req.url !== ev.request.url) {
                      c.delete(req);
                    }
                  }
                });
                c.put(ev.request, copy);
              });
            }
            return res;
          })
          .catch(() => cached || caches.match(url.pathname));
      })
    );
    return;
  }

  // Shell da aplicação e manifest: Network-First para refletir deploys imediatamente
  const cleanUrl = url.pathname.endsWith("/") || url.pathname.endsWith(".html")
    ? new URL(url.pathname, url.origin).href
    : ev.request.url;

  ev.respondWith(
    fetch(ev.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(cleanUrl, copy));
        }
        return res;
      })
      .catch(() => caches.match(ev.request).then((m) => m || caches.match(cleanUrl)))
  );
});
