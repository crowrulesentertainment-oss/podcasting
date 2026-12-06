const CACHE_NAME = "crowrules-podcasting-shell-v4";
const PRECACHE = [
  "./index.html",
  "./discover.html",
  "./universe.html",
  "./about.html",
  "./how-it-works.html",
  "./creator-resources.html",
  "./help.html",
  "./contact.html",
  "./listener-studio.html",
  "./creator-studio.html",
  "./guest-lounge.html",
  "./community.html",
  "./challenges.html",
  "./rankings.html",
  "./offline.html",
  "./manifest.webmanifest",
  "./assets/icons/crowrules-podcast.svg",
  "./assets/css/tokens.css",
  "./assets/css/base.css",
  "./assets/css/components.css",
  "./assets/css/shell.css",
  "./assets/css/catalog.css",
  "./assets/js/config.js",
  "./assets/js/app-shell.js",
  "./assets/js/audio-player.js",
  "./assets/js/catalog.js"
];
const OFFLINE_URL = new URL("./offline.html", self.registration.scope).href;
const HOME_URL = new URL("./index.html", self.registration.scope).href;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("crowrules-podcasting-") && key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || request.headers.has("authorization")) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.includes("/rest/v1/") || url.pathname.includes("/functions/v1/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const cachedPage = await caches.match(request);
        if (cachedPage) return cachedPage;
        if (url.href === HOME_URL) {
          const cachedHome = await caches.match(HOME_URL);
          if (cachedHome) return cachedHome;
        }
        return (await caches.match(OFFLINE_URL)) || Response.error();
      })
    );
    return;
  }

  if (url.pathname.includes("/assets/") || url.pathname.endsWith("/manifest.webmanifest")) {
    event.respondWith(
      caches.match(request).then(async (cached) => {
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }
        return response;
      })
    );
  }
});
