const VERSION = "sports-oms-shell-v1";
const SHELL = ["/", "/manifest.webmanifest", "/icon.svg", "/icon-192.png", "/icon-512.png", "/offline.html"];
self.addEventListener("install", event => {
  event.waitUntil(caches.open(VERSION).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("sports-oms-") && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (req.mode === "navigate") {
    event.respondWith(fetch(req).then(response => {
      if (response.ok) caches.open(VERSION).then(cache => cache.put("/", response.clone()));
      return response;
    }).catch(() => caches.match(req).then(hit => hit || caches.match("/").then(root => root || caches.match("/offline.html")))));
    return;
  }
  if (url.pathname.startsWith("/assets/") || url.pathname.match(/\.(css|js|svg|png|woff2?)$/)) {
    event.respondWith(caches.match(req).then(hit => hit || fetch(req).then(response => {
      if (response.ok) caches.open(VERSION).then(cache => cache.put(req, response.clone()));
      return response;
    })));
  }
});
