/* RespLayer Studio offline-first static shell service worker */
const CACHE_NAME = "resplayer-studio-v2";

const SHELL_PATHS = [
  "./",
  "./open/",
  "./mobile/",
  "./playground/",
  "./settings/",
  "./site/",
  "./share/",
  "./manifest.webmanifest",
  "./favicon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
];

function resolveShellUrl(relativePath) {
  return new URL(relativePath, self.registration.scope).href;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await Promise.allSettled(
        SHELL_PATHS.map(async (relPath) => {
          const url = resolveShellUrl(relPath);
          const response = await fetch(url, { cache: "no-cache" });
          if (response && response.ok) {
            await cache.put(url, response);
          }
        })
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith("resplayer-studio-") && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

function shouldBypass(request, url) {
  if (request.method !== "GET") return true;
  if (url.protocol !== "http:" && url.protocol !== "https:") return true;
  if (url.origin !== self.location.origin) return true;
  if (url.pathname.includes("/api/")) return true;
  if (url.pathname.includes("/mobile/") && url.pathname.endsWith(".zip")) return true;
  return false;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (shouldBypass(request, url)) {
    return;
  }

  // HTML navigations: network-first so updates land quickly, offline falls back to cached shell
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        try {
          const networkResponse = await fetch(request);
          if (networkResponse && networkResponse.ok) {
            cache.put(request, networkResponse.clone());
          }
          return networkResponse;
        } catch {
          const cached =
            (await cache.match(request)) ||
            (await cache.match(resolveShellUrl("./")));
          if (cached) return cached;
          return new Response("Offline — please reconnect and refresh.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          });
        }
      })()
    );
    return;
  }

  // Static shell assets (JS, CSS, icons, SVG, manifest): cache-first with background refresh
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) {
        fetch(request)
          .then((res) => {
            if (res && res.ok) {
              cache.put(request, res.clone());
            }
          })
          .catch(() => {});
        return cached;
      }

      const networkResponse = await fetch(request);
      if (networkResponse && networkResponse.ok) {
        cache.put(request, networkResponse.clone());
      }
      return networkResponse;
    })()
  );
});
