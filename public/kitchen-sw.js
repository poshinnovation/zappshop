// ZappShop app helper (kitchen + owner dashboard):
// - makes the kitchen installable to the home screen
// - shows push notifications for new orders / bill requests, even when the app is closed
// - lets the dashboard open without internet (Quick Bill keeps working; bills upload later)
// Only the app's own pages and files are kept. Live data (orders, bills) comes from the
// database and is never cached here: when online, pages always come fresh from the network.
const CACHE = "zappshop-app-v1";
const START = ["/dashboard", "/dashboard/billing", "/dashboard/orders", "/kitchen"];

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(START.map((u) => c.add(u).catch(() => {})))));
});
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("zappshop-app-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  ),
);

const isStatic = (url) => url.pathname.startsWith("/_next/static/") || /\.(?:woff2?|png|jpg|jpeg|svg|webp|ico)$/.test(url.pathname);

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  // Other sites (database, payments, maps) and our API: straight to the network.
  if (req.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  // Build files never change (their names change instead): cache first.
  if (isStatic(url)) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) caches.open(CACHE).then((c) => c.put(req, res.clone()));
        return res;
      })),
    );
    return;
  }

  // App pages: network first, the last saved copy when offline.
  if (url.pathname.startsWith("/dashboard") || url.pathname.startsWith("/kitchen") || url.pathname === "/login") {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && res.type === "basic") caches.open(CACHE).then((c) => c.put(req, res.clone()));
          return res;
        })
        .catch(async () => {
          const hit = await caches.match(req);
          if (hit) return hit;
          if (req.mode === "navigate") return (await caches.match("/dashboard/billing")) || (await caches.match("/dashboard")) || Response.error();
          return Response.error();
        }),
    );
  }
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
