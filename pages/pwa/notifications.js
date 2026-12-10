import { request } from './api.js';

const TOKEN_KEY='orbyte.pwa.push-token';
const OWNER_KEY='orbyte.pwa.push-owner';
const isIOS=() => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
const installed=() => matchMedia('(display-mode: standalone)').matches || navigator.standalone===true;

function loadScript(src) {
  return new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src=src;script.onload=resolve;script.onerror=()=>reject(new Error('Could not load the notification service.'));document.head.append(script);
  });
}
export function notificationStatus(userID) {
  return { supported:'Notification' in globalThis && 'serviceWorker' in navigator, permission:globalThis.Notification?.permission || 'unsupported', registered:localStorage.getItem(OWNER_KEY)===String(userID) && !!localStorage.getItem(TOKEN_KEY), needsInstall:isIOS() && !installed() };
}
export async function enableNotifications(userID) {
  if(isIOS()&&!installed())throw new Error('Add Orbyte to your Home Screen, then open it there to enable notifications.');
  if(!('Notification' in globalThis) || !('serviceWorker' in navigator))throw new Error('Notifications are unavailable in this browser.');
  const permission=await Notification.requestPermission();
  if(permission!=='granted')throw new Error('Notification permission was not granted.');
  const config=await request('/api/push/web-config');
  if(!config.configured)throw new Error('Orbyte web notifications are not configured.');
  if(!globalThis.firebase?.initializeApp)await loadScript('/vendor/firebase-app-compat.js');
  if(!globalThis.firebase?.messaging)await loadScript('/vendor/firebase-messaging-compat.js');
  if(!globalThis.firebase?.messaging)throw new Error('Could not load the notification service.');
  const registration=await navigator.serviceWorker.register('/pwa/sw.js',{scope:'/pwa/'});
  await navigator.serviceWorker.ready;
  const app=globalThis.firebase.apps.find(item=>item.name==='orbyte-pwa') || globalThis.firebase.initializeApp({apiKey:config.apiKey,authDomain:config.authDomain||undefined,projectId:config.projectId,storageBucket:config.storageBucket||undefined,messagingSenderId:config.messagingSenderId,appId:config.appId},'orbyte-pwa');
  const token=await app.messaging().getToken({vapidKey:config.vapidKey,serviceWorkerRegistration:registration});
  if(!token)throw new Error('The browser did not provide a notification token.');
  await request('/api/push/devices',{method:'POST',body:{platform:'web',token,device_name:isIOS()?'Orbyte PWA on iPhone':'Orbyte PWA'}});
  localStorage.setItem(TOKEN_KEY,token);localStorage.setItem(OWNER_KEY,String(userID));
}
export async function disableNotifications(userID) {
  const token=localStorage.getItem(TOKEN_KEY);
  if(!token || localStorage.getItem(OWNER_KEY)!==String(userID))return;
  // Supplying the token is essential: omitting it removes other web devices too.
  await request('/api/push/devices',{method:'DELETE',body:{token,platform:'web'}});
  localStorage.removeItem(TOKEN_KEY);localStorage.removeItem(OWNER_KEY);
}
