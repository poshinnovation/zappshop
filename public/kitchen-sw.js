// ZappShop Kitchen app: lets the kitchen screen be installed to the home screen.
// It does not cache anything: orders must always be live.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  // Pass everything straight to the network.
  e.respondWith(fetch(e.request));
});
// Tapping an order notification brings the kitchen screen to the front.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const k = list.find((c) => new URL(c.url).pathname.startsWith("/kitchen"));
      return k ? k.focus() : self.clients.openWindow("/kitchen");
    }),
  );
});
