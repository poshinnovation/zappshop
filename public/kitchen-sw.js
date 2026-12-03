// ZappShop app helper (kitchen + owner dashboard):
// - makes the kitchen installable to the home screen
// - shows push notifications for new orders / bill requests, even when the app is closed
// It does not cache anything: orders must always be live.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  e.respondWith(fetch(e.request));
});

self.addEventListener("push", (e) => {
  let data = {};
  try {
    data = e.data ? e.data.json() : {};
  } catch {
    data = { title: "ZappShop", body: e.data ? e.data.text() : "" };
  }
  const title = data.title || "ZappShop";
  e.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      tag: data.tag || undefined,
      renotify: true,
      requireInteraction: true,
      vibrate: [300, 120, 300, 120, 500],
      icon: "/apple-icon",
      badge: "/icon",
      data: { url: data.url || "/kitchen" },
    }),
  );
});

// Tapping a notification opens (or brings back) the right screen.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "/kitchen";
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => new URL(c.url).pathname.startsWith(url.split("?")[0]));
      return open ? open.focus() : self.clients.openWindow(url);
    }),
  );
});
