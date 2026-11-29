/*
 * CrowRules Podcasting service-worker retirement.
 *
 * The previous worker attempted to clone an already-consumed Response and
 * could keep stale HTML/asset references alive. This replacement deliberately
 * does not intercept fetches or cache responses. It takes control once, then
 * unregisters itself so future visits use the current GitHub Pages assets.
 */
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    await self.clients.claim();
    await self.registration.unregister();
  })());
});
