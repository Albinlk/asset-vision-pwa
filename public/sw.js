// Minimal service worker so the app can register one. It caches nothing and has no
// fetch handler, so auth and inventory data always come fresh from the network.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
