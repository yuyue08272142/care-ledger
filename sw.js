const prefix = "care-ledger-";
const cacheName = prefix + "v3";
const files = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./style.css",
  "./app.js",
  "./ledger.js",
  "./export.js",
  "./landscape.js",

  "./vendor/exceljs.min.js",
  "./icon-180.png",
  "./icon-192.png",
  "./icon-512.png",
];
const urls = new Set(
  files.map((path) => new URL(path, self.registration.scope).href),
);
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      await cache.addAll(
        files.map((path) => new Request(path, { cache: "reload" })),
      );
    })(),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== cacheName)
          await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  // Home Screen bookmarks can have a query string. Cache only the static app shell.
  if (request.mode === "navigate") url.search = "";
  if (!urls.has(url.href)) return;
  event.respondWith(
    caches
      .open(cacheName)
      .then(async (cache) => (await cache.match(url.href)) || fetch(request)),
  );
});
