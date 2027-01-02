/* Background notifications for browsers and for Orbyte installed on a phone's Home Screen.
   iPhone and iPad only allow them in the installed app, so Safari there gets the steps to install it. */
(() => {
  'use strict';
  // The app for Mac and Windows shows notifications itself.
  if (window.OrbyteWebPush || window.OrbyteDesktop) return;
  const KEY = 'orbyte.web.push.token.v1', ASKED = 'orbyte.push.asked.v1';
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), phone = document.documentElement.dataset.orbyteClient === 'mobile';
  const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const supported = () => 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;
  const native = () => { try { return !!window.Capacitor?.isNativePlatform?.(); } catch { return false; } };
  const signedIn = () => { try { return !!localStorage.getItem('orbyte_auth_token'); } catch { return false; } };
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { return null; } };
  const script = src => new Promise((done, fail) => { const s = document.createElement('script'); s.src = src; s.onload = done; s.onerror = () => fail(new Error('Could not load the notification service.')); document.head.append(s); });
  const deviceName = () => /iPhone/i.test(ua) ? 'Orbyte on iPhone' : ios ? 'Orbyte on iPad' : /Android/i.test(ua) ? 'Orbyte on Android' : /Mac/i.test(navigator.platform) ? 'Orbyte on Mac' : /Win/i.test(navigator.platform) ? 'Orbyte on Windows' : 'Orbyte web';

  async function messaging() {
    const config = await api('/api/push/web-config');
    if (!config?.configured) throw new Error('Notifications are not set up on this Orbyte server yet.');
    if (!window.firebase?.messaging) { await script('/vendor/firebase-app-compat.js'); await script('/vendor/firebase-messaging-compat.js'); }
    const app = firebase.apps.find(a => a.name === 'orbyte') || firebase.initializeApp({ apiKey: config.apiKey, authDomain: config.authDomain || undefined, projectId: config.projectId, storageBucket: config.storageBucket || undefined, messagingSenderId: config.messagingSenderId, appId: config.appId }, 'orbyte');
    return { config, service: app.messaging() };
  }
  let busy = null;
  function register() {
    return busy ||= (async () => {
      const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' }); await navigator.serviceWorker.ready;
      const { config, service } = await messaging();
      const token = await service.getToken({ vapidKey: config.vapidKey, serviceWorkerRegistration: registration });
      if (!token) throw new Error('The browser did not provide a notification token.');
      await api('/api/push/devices', { method: 'POST', body: { platform: 'web', token, device_name: deviceName() } });
      store(KEY, token); window.dispatchEvent(new CustomEvent('orbyte:web-push-ready')); return true;
    })().finally(() => { busy = null; });
  }
  async function ensureRegistered() {
    if (native() || !signedIn() || !supported() || Notification.permission !== 'granted') return false;
    try { return await register(); }
    catch (error) { console.warn('[Orbyte push]', error); window.dispatchEvent(new CustomEvent('orbyte:web-push-error', { detail: String(error?.message || error) })); return false; }
  }
  // Must run from a tap: browsers ignore the question otherwise.
  async function enable() {
    if (ios && !installed()) { guide(); return false; }
    if (!supported()) throw new Error('This browser cannot receive notifications.');
    const answer = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
    if (answer !== 'granted') throw new Error('Notifications are blocked. Allow them for Orbyte in your phone or browser settings.');
    return register();
  }
  async function unregisterCurrent() {
    const token = store(KEY); if (!token) return;
    // The token is needed: without it the server forgets every other device too.
    if (signedIn()) await api('/api/push/devices', { method: 'DELETE', body: { platform: 'web', token } }).catch(() => {});
    try { const { service } = await messaging(); await service.deleteToken(); } catch {}
    store(KEY, null);
  }
  window.OrbyteWebPush = { ensureRegistered, unregisterCurrent, enable, isWebPush: () => true };

  /* ---------- Opening the right chat ---------- */
  async function openFrom(query) {
    const q = new URLSearchParams(query), dm = q.get('open_dm'), channel = q.get('channel_id'), server = q.get('server_id');
    if (dm) await selectDm(dm); else if (channel) { if (server) await selectServer(server); await selectChannel(channel); }
  }
  navigator.serviceWorker?.addEventListener('message', e => { if (e.data?.type === 'ORBYTE_OPEN') openFrom(e.data.query).catch(() => {}); });
  window.addEventListener('focus', () => navigator.clearAppBadge?.().catch(() => {}));

  if (!phone) return;
  const start = () => {
    const el = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html) n.innerHTML = html; return n; };
    const ready = () => { try { return !!state.me && !document.querySelector('#app').classList.contains('hidden'); } catch { return false; } };
    let install = null; window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); install = e; paint(); });

    const share = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2"/></svg>', plus = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><path d="M12 8v8M8 12h8"/></svg>';
    const sheet = (title, text, body, yes, no, go) => {
      const shade = el('div', 'push-shade'), box = el('section', 'push-sheet', `<h3>${title}</h3><p>${text}</p>${body}<div><button type="button" class="btn">${yes}</button>${no ? `<button type="button" class="btn secondary">${no}</button>` : ''}</div>`);
      box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', title); shade.append(box); document.body.append(shade);
      const shut = () => shade.remove(), [a, b] = box.querySelectorAll('button'); a.onclick = () => { shut(); go?.(); }; if (b) b.onclick = shut; shade.onclick = e => { if (e.target === shade) shut(); };
    };
    const guideNow = () => sheet('Add Orbyte to your Home Screen', 'iPhone and iPad only send notifications to apps on the Home Screen.', `<ol><li>${share}<span>Tap Share in Safari</span></li><li>${plus}<span>Choose Add to Home Screen</span></li><li><img src="/pwa/icon-192.png" alt=""><span>Open Orbyte from there and turn on notifications</span></li></ol>`, 'Got it');
    guide = guideNow;
    const turnOn = async () => { try { if (await enable()) toast('Notifications are on.'); } catch (error) { toast(error.message); } paint(); };

    /* Settings > Notifications */
    const host = document.querySelector('#r409NotificationCardHost'), page = document.querySelector('#notificationsSettingsPage');
    const card = el('article', 'r409-settings-card push-card', '<h3>Push notifications</h3><p class="help"></p><div><button type="button" class="btn" data-a="on">Turn on</button><button type="button" class="btn secondary" data-a="off">Turn off on this phone</button><button type="button" class="btn secondary" data-a="test">Send a test</button><button type="button" class="btn secondary" data-a="install">Install Orbyte</button></div>');
    const act = { on: turnOn, off: async () => { await unregisterCurrent(); toast('Notifications are off on this phone.'); paint(); }, install: async () => { if (install) { install.prompt(); await install.userChoice; install = null; paint(); } else guideNow(); },
      test: async () => { try { await ensureRegistered(); await api('/api/push/test', { method: 'POST' }); toast('Sent. Lock your phone or switch apps to see it.'); } catch (error) { toast(error.message); } } };
    card.onclick = e => act[e.target.closest('[data-a]')?.dataset.a]?.();
    function paint() {
      const on = supported() && Notification.permission === 'granted' && !!store(KEY), blocked = 'Notification' in window && Notification.permission === 'denied', needs = ios && !installed();
      card.querySelector('p').textContent = needs ? 'Add Orbyte to your Home Screen to get notifications on this device.' : !supported() ? 'This browser cannot receive notifications.' : blocked ? 'Notifications are blocked. Allow them for Orbyte in your phone or browser settings.' : on ? 'Messages, mentions and calls reach you when Orbyte is closed.' : 'Get messages, mentions and calls when Orbyte is closed.';
      const show = { on: !needs && supported() && !blocked && !on, off: on, test: on, install: needs || !!install };
      for (const b of card.querySelectorAll('[data-a]')) b.hidden = !show[b.dataset.a];
      card.querySelector('[data-a=install]').textContent = needs ? 'Show me how' : 'Install Orbyte';
    }
    if (page && !native()) {
      (host || page).prepend(card); paint();
      // The older card and its in-page test did not work with Orbyte closed.
      const tidy = () => { for (const n of [document.querySelector('#enableDesktopNotifications')?.closest('.notification-settings-card'), document.querySelector('#r409TestNotification')?.closest('article')]) if (n) n.hidden = true; }; tidy(); setTimeout(tidy, 3000);
      new MutationObserver(() => { if (!page.classList.contains('hidden')) { tidy(); paint(); } }).observe(page, { attributes: true, attributeFilter: ['class'] });
    }

    /* Asked once, after signing in and after the look has been chosen */
    const ask = () => {
      if (native() || store(ASKED) || document.querySelector('.lk-side, .overlay:not(.hidden)')) return;
      if (ios && !installed()) { store(ASKED, String(Date.now())); guideNow(); }
      else if (supported() && Notification.permission === 'default') { store(ASKED, String(Date.now())); sheet('Turn on notifications?', 'Hear about messages, mentions and calls when Orbyte is closed.', '', 'Turn on', 'Not now', turnOn); }
    };
    let waited = 0; const timer = setInterval(() => {
      if (!ready()) return; if (!waited++) { ensureRegistered().then(paint); if (location.search) openFrom(location.search).catch(() => {}); }
      if (waited > 6) { ask(); if (store(ASKED) || waited > 60 || (supported() && Notification.permission !== 'default')) clearInterval(timer); }
    }, 1000);
  };
  let guide = () => {};
  if (!window.__orbyteStableAssetsReady) window.addEventListener('orbyte:assets-ready', () => setTimeout(start, 80), { once: true }); else start();
})();
