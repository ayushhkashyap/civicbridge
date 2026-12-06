// CivicBridge AI service worker: makes the website installable and opens fast.
// Pages load from the network first; if the network is down, the last saved copy is shown.
// Calls to the server (complaints, login) are never cached.
const CACHE = "civicbridge-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy));
        return response;
      })
      .catch(() => caches.match(request).then((saved) => saved || caches.match("/")))
  );
});
