const CACHE = 'orbyte-pwa-shell-v43';
const SHELL = ['/pwa/', '/pwa/index.html', '/pwa/styles.css', '/pwa/app.js', '/pwa/api.js', '/pwa/calls.js', '/pwa/messages.js', '/pwa/security.js', '/pwa/notifications.js', '/pwa/onboarding.js', '/pwa/channels.js', '/pwa/media.js', '/pwa/manifest.webmanifest', '/pwa/icon-192.png', '/pwa/icon-512.png', '/assets/icon.png'];
const ON_DEMAND = ['/pwa/qrcode.min.js', '/pwa/leaflet.js', '/pwa/leaflet.css'];
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL))));
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith('orbyte-pwa-shell-') && key !== CACHE) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || (!SHELL.includes(url.pathname) && !ON_DEMAND.includes(url.pathname))) return;
  event.respondWith((async () => {
    try {
      const response = await fetch(event.request);
      if (response.ok) await caches.open(CACHE).then(cache => cache.put(event.request, response.clone())).catch(() => {});
      return response;
    } catch { return (await caches.match(event.request, { ignoreSearch: true })) || Response.error(); }
  })());
});
self.addEventListener('push', event => {
  let payload={};try{payload=event.data?.json()||{};}catch{payload={};}
  const data=payload.data && typeof payload.data==='object'?payload.data:{};
  const notification=payload.notification && typeof payload.notification==='object'?payload.notification:{};
  const title=String(payload.title||notification.title||data.title||'Orbyte');
  const body=String(payload.body||notification.body||data.body||'You have a new notification.');
  const kind=String(data.kind||'notification'), key=String(data.message_id||data.notification_id||data.call_id||Date.now());
  event.waitUntil(self.registration.showNotification(title,{body,icon:'/pwa/icon-192.png',badge:'/pwa/icon-192.png',tag:`orbyte:${kind}:${key}`,data}));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();const data=event.notification.data||{};
  event.waitUntil((async()=>{
    const query=new URLSearchParams();
    for(const key of ['dm_id','channel_id','server_id','post_id','call_id','voice_channel_id','friend_request_id'])if(data[key])query.set(key,String(data[key]));
    const target=new URL('/pwa/',self.location.origin);target.search=query.toString();
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const client=windows.find(item=>{const url=new URL(item.url);return url.origin===self.location.origin && url.pathname.startsWith('/pwa/');});
    if(client){client.postMessage({type:'ORBYTE_OPEN',query:query.toString()});await client.focus();}
    else await self.clients.openWindow(target.href);
  })());
});




