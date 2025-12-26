const CACHE_NAME = "turnero-v2";
const ASSETS = [
    "./",
    "./index.html",
    "./styles.css",
    "./app.js",
    "./manifest.json",
];

// Instala y cachea
self.addEventListener("install", (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
    );
    self.skipWaiting();
});

// Activa y limpia caches viejos
self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(keys.map((k) => (k !== CACHE_NAME ? caches.delete(k) : null)))
        )
    );
    self.clients.claim();
});

// Estrategia:
// - HTML: network-first (para ver updates)
// - CSS/JS: cache-first
// - Otros: network-first
self.addEventListener("fetch", (event) => {
    const req = event.request;
    const url = new URL(req.url);

    // Solo manejamos tu mismo origen (no fonts, no externos)
    if (url.origin !== self.location.origin) return;

    if (req.mode === "navigate") {
        event.respondWith(
            fetch(req).then((res) => {
                const copy = res.clone();
                caches.open(CACHE_NAME).then((cache) => cache.put("./index.html", copy));
                return res;
            }).catch(() => caches.match("./index.html"))
        );
        return;
    }

    if (url.pathname.endsWith(".js") || url.pathname.endsWith(".css")) {
        event.respondWith(
            caches.match(req).then((cached) => cached || fetch(req).then((res) => {
                const copy = res.clone();
                caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
                return res;
            }))
        );
        return;
    }

    event.respondWith(
        fetch(req).catch(() => caches.match(req))
    );
});
