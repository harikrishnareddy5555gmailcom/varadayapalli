// Lightweight, safe Service Worker cache for Village Connect Hub
// - Cache-first for immutable Vite hashed assets (/assets/*)
// - Stale-while-revalidate for Cloudinary images (fast Feed/Memories repeat views)
// - NEVER caches Supabase API/Auth/Realtime/Functions or non-GET requests

const STATIC_CACHE = 'vc-static-v1';
const IMAGE_CACHE = 'vc-images-v1';
const MAX_IMAGE_ENTRIES = 200;

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== STATIC_CACHE && key !== IMAGE_CACHE)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

async function trimCache(cacheName, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length <= maxEntries) return;
    const toDelete = keys.slice(0, keys.length - maxEntries);
    await Promise.all(toDelete.map((req) => cache.delete(req)));
  } catch {
    // Non-fatal
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Never cache Supabase, OTA manifests, or API/auth traffic
  if (
    url.hostname.includes('supabase.co') ||
    url.pathname.startsWith('/ota/') ||
    url.pathname.startsWith('/rest/') ||
    url.pathname.startsWith('/auth/') ||
    url.pathname.startsWith('/functions/')
  ) {
    return;
  }

  // 1. Same-origin immutable hashed assets -> Cache-first
  if (url.origin === self.location.origin && url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response && response.status === 200) {
          cache.put(request, response.clone()).catch(() => {});
        }
        return response;
      })
    );
    return;
  }

  // 2. Cloudinary images -> Stale-while-revalidate (skip videos to save storage)
  if (
    url.hostname === 'res.cloudinary.com' &&
    request.destination === 'image'
  ) {
    event.respondWith(
      caches.open(IMAGE_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((response) => {
            if (response && response.status === 200) {
              cache.put(request, response.clone())
                .then(() => trimCache(IMAGE_CACHE, MAX_IMAGE_ENTRIES))
                .catch(() => {});
            }
            return response;
          })
          .catch(() => cached);

        return cached || networkPromise;
      })
    );
  }
});
