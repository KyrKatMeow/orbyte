const CACHE_NAME = 'orbyte-rn-shell-v2';
const APP_ROOT = '/rn/';
const PRECACHE_URLS = [
  '/rn/',
  '/rn/index.html',
  '/rn/manifest.webmanifest',
  '/rn/pwa-icon-180.png',
  '/rn/pwa-icon-192.png',
  '/rn/pwa-icon-512.png',
  '/rn/favicon.ico',
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(PRECACHE_URLS);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('orbyte-rn-shell-') && key !== CACHE_NAME) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(APP_ROOT)) return;
  if (url.pathname === '/rn/sw.js') return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok && response.headers.get('content-type')?.includes('text/html')) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put('/rn/index.html', response.clone());
          await cache.put('/rn/', response.clone());
        }
        return response;
      } catch {
        return (await caches.match('/rn/index.html')) || (await caches.match('/rn/')) || Response.error();
      }
    })());
    return;
  }

  const isAppAsset = url.pathname.startsWith('/rn/_expo/') || url.pathname.startsWith('/rn/assets/') || PRECACHE_URLS.includes(url.pathname);
  if (!isAppAsset) return;
  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok) await caches.open(CACHE_NAME).then(cache => cache.put(request, response.clone()));
    return response;
  })());
});
