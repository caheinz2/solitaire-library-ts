// Offline service worker: precaches the whole build and serves it cache-first,
// so the game loads and plays with no connection.
//
// This is a template. The build (vite.config.ts) fills in VERSION and PRECACHE
// and writes the result to dist/sw.js. A new deploy therefore ships a
// different sw.js; the browser notices on its next check (on launch, or when
// the app returns to the foreground), installs it in the background and it
// takes over at once. The open page keeps the build it already loaded, and
// the new build is used at the next launch or the next NEW (see pwa.ts).

const VERSION = "__VERSION__";
const PRECACHE = __PRECACHE__;
const CACHE_PREFIX = "solitaire-";
const CACHE = CACHE_PREFIX + VERSION;

const scopeUrl = (path) => new URL(path, self.registration.scope).href;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // Bypass the HTTP cache so a revalidated-but-stale index.html can't be
      // stored next to the new build's assets.
      await cache.addAll(PRECACHE.map((path) => new Request(scopeUrl(path), { cache: "reload" })));
      // Safe to take over straight away: the app is one JS bundle, so a page
      // that is already running never needs anything from the old cache.
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Opening the app (with or without a #deal hash) gets the cached page.
  // Other paths are left to the network so they stay real 404s.
  if (request.mode === "navigate") {
    const scopePath = new URL(self.registration.scope).pathname;
    if (url.pathname !== scopePath && url.pathname !== `${scopePath}index.html`) return;
    event.respondWith(fromCache(scopeUrl("index.html"), request));
    return;
  }
  event.respondWith(fromCache(request, request));
});

async function fromCache(key, request) {
  const cache = await caches.open(CACHE);
  // The build's files are stored by URL alone. A server that answers with
  // Vary: Origin (Vite's preview server does; the module script request
  // carries an Origin header, the precache request doesn't) would otherwise
  // make every lookup miss and quietly send the app to the network.
  const hit = await cache.match(key, { ignoreSearch: true, ignoreVary: true });
  return hit ?? fetch(request);
}
