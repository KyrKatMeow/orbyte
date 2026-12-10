const CACHE = 'orbyte-classic-recovery-canary-v2';
const PUSH_SETTINGS_CACHE = 'orbyte.classic.push-settings.v1';
const APP = '/classic-mobile/recovery/';
const ASSETS = [APP, ...['classic.js','classic.css','device-theme.css','leaflet.css','leaflet.js','qrcode.min.js'].map(file=>APP+file)];
const makeURL = path => new URL(path, self.location.origin).href;
const PUSH_CONSENT = makeURL(APP + '.local-push-consent');

self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(async cache => { await cache.addAll(ASSETS.map(asset=>new Request(makeURL(asset),{cache:'reload'}))); await self.skipWaiting(); })));
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith('orbyte-classic-recovery-canary-') && key !== CACHE) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || !ASSETS.includes(url.pathname)) return;
  event.respondWith(fetch(request,request.mode==='navigate'?{cache:'reload'}:{}).catch(async () => {
    // Match only the public shell and assets, never a request containing login codes.
    return (await (await caches.open(CACHE)).match(makeURL(url.pathname))) || Response.error();
  }));
});

self.addEventListener('message', event => {
  const source = event.source?.url && new URL(event.source.url);
  const data = event.data;
  if (!source || source.origin !== self.location.origin || !source.pathname.startsWith(APP) ||
      data?.type !== 'orbyte-classic-push-consent' || typeof data.enabled !== 'boolean') return;
  event.waitUntil((async () => {
    try {
      const storage = await caches.open(PUSH_SETTINGS_CACHE);
      if (data.enabled) await storage.put(PUSH_CONSENT, new Response('enabled'));
      else await storage.delete(PUSH_CONSENT);
      event.ports[0]?.postMessage({ok:true});
    } catch { event.ports[0]?.postMessage({ok:false}); }
  })());
});

self.addEventListener('push', event => {
  event.waitUntil((async () => {
    const storage = await caches.open(PUSH_SETTINGS_CACHE);
    if (!await storage.match(PUSH_CONSENT)) return;
    // Firebase is used to get a registration token in the page. Handle the
    // raw push here, without the Firebase auto-display or untrusted payload
    // content, to avoid showing private messages or following supplied URLs.
    await self.registration.showNotification('Orbyte', {
      body:'You have a new notification.',
      icon:makeURL('/classic-mobile/recovery/icon-192.png'),
      badge:makeURL('/classic-mobile/recovery/icon-192.png'),
    });
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type:'window', includeUncontrolled:true});
    const client = windows.find(windowClient => {
      const url = new URL(windowClient.url);
      return url.origin === self.location.origin && url.pathname.startsWith(APP);
    });
    if (client) await client.focus();
    else await self.clients.openWindow(makeURL(APP));
  })());
});
