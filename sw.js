const CACHE='orbyte-shell-20270102';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(req.mode==='navigate'||url.pathname.endsWith('.html')||url.pathname==='/'||url.pathname==='/mobile'||url.pathname==='/mobile.html'){
    event.respondWith((async()=>{
      try{return await fetch(req,{cache:'no-store'});}catch{
        return (await caches.match(req))||Response.error();
      }
    })());
  }
});

// Background notifications. iPhones switch push off for apps that receive a push without showing something,
// so there everything is shown; elsewhere nothing pops up while Orbyte is already in front of you.
const phone=/Android|iPhone|iPad|iPod/i.test(self.navigator.userAgent), apple=/iPhone|iPad|iPod/i.test(self.navigator.userAgent);
self.addEventListener('push',event=>{
  let payload={};try{payload=event.data?.json()||{};}catch{}
  const data=payload.data&&typeof payload.data==='object'?payload.data:{}, note=payload.notification&&typeof payload.notification==='object'?payload.notification:{};
  const pick=key=>String(payload[key]||note[key]||data[key]||'');
  const kind=String(data.kind||'notification'), place=String(data.dm_id||data.channel_id||data.call_id||data.message_id||data.notification_id||Date.now()), call=/call/.test(kind);
  event.waitUntil((async()=>{
    const open=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    if(!apple&&!call&&open.some(c=>c.visibilityState==='visible'&&c.focused))return;
    const image=pick('icon')||pick('avatar_url');
    await self.registration.showNotification(pick('title')||'Orbyte',{body:pick('body')||'You have a new notification.',icon:/^https:/.test(image)?image:'/pwa/icon-192.png',badge:'/assets/badge-96.png',tag:`orbyte:${kind}:${place}`,renotify:true,requireInteraction:call,vibrate:call?[300,150,300,150,300]:[120],timestamp:Number(data.created_at)||Date.now(),data});
    const waiting=await self.registration.getNotifications();await self.navigator.setAppBadge?.(waiting.length).catch(()=>{});
  })());
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();const data=event.notification.data||{};
  event.waitUntil((async()=>{
    self.navigator.clearAppBadge?.().catch(()=>{});
    const query=new URLSearchParams();
    if(data.dm_id)query.set('open_dm',data.dm_id);else if(data.channel_id){query.set('channel_id',data.channel_id);if(data.server_id)query.set('server_id',data.server_id);}
    const windows=(await self.clients.matchAll({type:'window',includeUncontrolled:true})).filter(c=>!/^\/(pwa|rn)\//.test(new URL(c.url).pathname));
    const client=windows.find(c=>c.focused)||windows[0];
    if(client){client.postMessage({type:'ORBYTE_OPEN',query:query.toString()});await client.focus();}
    else await self.clients.openWindow((phone?'/mobile.html':'/')+(query.size?'?'+query:''));
  })());
});
