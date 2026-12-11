// web/receive/sw.js — makes the page installable (12/11) and opens it when
// offline. It keeps only the page itself: never the relay (another origin)
// and never anything outside this folder. Network first, so an update is
// never hidden behind an old copy; the copy is for when there is no network.
// Its cache is named after the BUILD it was registered with (sw.js?v=…), and
// older caches are removed when it takes over.
const BUILD = new URL(self.location.href).searchParams.get("v") || "dev";
const CACHE = `airboard-r-${BUILD}`;
const SCOPE = new URL("./", self.location.href).href;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith("airboard-r-") && name !== CACHE) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || !req.url.startsWith(SCOPE)) return; // the relay, the site's other pages: untouched
  e.respondWith(
    (async () => {
      try {
        // The page is always asked again (revalidated), so a new build shows at once.
        const res = await (req.mode === "navigate" ? fetch(req.url, { cache: "no-cache", credentials: "same-origin" }) : fetch(req));
        if (res.ok && res.type === "basic") {
          const cache = await caches.open(CACHE);
          // The page without its query (?relay=…) and the parts as they are.
          await cache.put(req.mode === "navigate" ? SCOPE : req, res.clone());
        }
        return res;
      } catch {
        const cache = await caches.open(CACHE);
        return (await cache.match(req.mode === "navigate" ? SCOPE : req)) || Response.error();
      }
    })(),
  );
});
