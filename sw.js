/* CrowRules Podcasting PWA service worker.
 * Network-first keeps the live GitHub Pages app and versioned assets current.
 * Only same-origin GET requests are cached; Supabase/auth/media requests are
 * cross-origin and are deliberately left to the browser.
 */
const CACHE_PREFIX = "crowrules-podcasting-pwa-";
const CACHE_NAME = CACHE_PREFIX + "v1";
const BASE_PATH = new URL("./", self.registration.scope).pathname;
const OFFLINE_URL = BASE_PATH + "offline.html";
const PRECACHE = [
  BASE_PATH,
  OFFLINE_URL,
  BASE_PATH + "manifest.webmanifest",
  BASE_PATH + "assets/icons/app-icon-192.svg",
  BASE_PATH + "assets/icons/app-icon-512.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(PRECACHE);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/podcasting/") === false) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(request, response.clone());
        }
        return response;
      } catch {
        return (await caches.match(request)) || (await caches.match(OFFLINE_URL));
      }
    })());
    return;
  }

  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (response && response.ok && response.type === "basic") {
        const cache = await caches.open(CACHE_NAME);
        cache.put(request, response.clone());
      }
      return response;
    } catch {
      return await caches.match(request) || Response.error();
    }
  })());
});
