/* Orbyte mobile web: the desktop redesign carried over to the classic mobile client. */
(() => {
  'use strict';
  let tries = 0;
  // The client's code arrives in staged bundles; start once the last one has run.
  const ready = () => typeof renderProfileCard === 'function' && typeof selectDm === 'function' && typeof friendCard === 'function'
    && window.__orbyteStableAssetsReady === true;
  const start = () => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const store = (k, v, s = localStorage) => { try { if (v === undefined) return s.getItem(k); s.setItem(k, v); } catch { return null; } return v; };
  const el = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html) n.innerHTML = html; return n; };
  const icon = name => `<i data-lucide="${name}" class="ou-i" aria-hidden="true"></i>`;
  // lucide.createIcons() redraws every icon on the page each time. Observers in the client answer
  // that by calling it again, so icons were rebuilt about ten times a second, forever. Draw only
  // what is new or has changed.
  const quietIcons = () => {
    const lib = window.lucide; if (!lib?.icons || !lib.createElement || lib.createIcons?.ou) return;
    const pascal = name => name.replace(/(^|-)([a-z0-9])/g, (_, a, c) => c.toUpperCase());
    lib.createIcons = (options = {}) => {
      const key = options.nameAttr || 'data-lucide', scope = options.root || document;
      for (const n of scope.querySelectorAll(`[${key}]`)) {
        const name = n.getAttribute(key), isSvg = n.tagName.toLowerCase() === 'svg';
        if (!name || isSvg && n.classList.contains('lucide-' + name)) continue;
        const shape = (options.icons || lib.icons)[pascal(name)] || lib.icons[pascal(name)]; if (!shape) continue;
        const svg = lib.createElement(shape);
        for (const a of n.attributes) if (!isSvg || !/^(width|height|viewBox|fill|stroke)/.test(a.name)) svg.setAttribute(a.name, a.value);
        for (const [k, v] of Object.entries(options.attrs || {})) if (k !== 'class') svg.setAttribute(k, v);
        const kept = [...n.classList].filter(c => c !== 'lucide' && !(isSvg && c.startsWith('lucide-') && c !== 'lucide-ui-icon'));
        svg.setAttribute('class', ['lucide', 'lucide-' + name, ...kept, ...String(options.attrs?.class || '').split(' ')].filter(Boolean).join(' '));
        svg.setAttribute('aria-hidden', n.getAttribute('aria-hidden') || 'true');
        n.replaceWith(svg);
      }
    };
    lib.createIcons.ou = true;
  };
  const draw = () => { quietIcons(); window.lucide?.createIcons?.(); };
  const appState = () => { try { return state; } catch { return null; } };

  /* ---------- Backdrop ---------- */
  const KEY = 'orbyte_backdrop';
  const SOLIDS = { graphite:['Graphite','#17181c'], navy:['Navy','#111a2e'], forest:['Forest','#102019'], wine:['Wine','#26111a'], clay:['Clay','#2a1a12'], paper:['Paper','#e9e4da'] };
  // Irregular smoke with film grain: displaced shapes, not smooth colour stops.
  const smoke = (base, a, b, c, seed) => 'url("data:image/svg+xml,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">` +
    `<filter id="s" x="-40%" y="-40%" width="180%" height="180%"><feTurbulence type="fractalNoise" baseFrequency=".0022 .004" numOctaves="3" seed="${seed}"/><feDisplacementMap in="SourceGraphic" scale="520" xChannelSelector="R" yChannelSelector="G"/><feGaussianBlur stdDeviation="34"/></filter>` +
    `<filter id="g"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter>` +
    `<rect width="1600" height="1000" fill="${base}"/><g filter="url(#s)"><ellipse cx="260" cy="820" rx="620" ry="190" fill="${a}" opacity=".9" transform="rotate(-24 260 820)"/>` +
    `<ellipse cx="1330" cy="200" rx="470" ry="130" fill="${b}" opacity=".72" transform="rotate(31 1330 200)"/><ellipse cx="930" cy="640" rx="520" ry="90" fill="${c}" opacity=".85" transform="rotate(-38 930 640)"/></g>` +
    `<rect width="1600" height="1000" filter="url(#g)" opacity=".13"/></svg>`) + '")';
  const GRADIENTS = {
    ember:['Ember', ['#17110f','#b4441b','#e0a050','#5c1d14',7]], lagoon:['Lagoon', ['#0b1315','#0f625b','#86bfa8','#143c50',12]],
    moss:['Moss', ['#11140f','#44622c','#c2ae5c','#1f3828',3]], ink:['Ink', ['#0e1016','#25447f','#93aacb','#151d38',21]],
    linen:['Linen', ['#ebe5da','#d5a985','#9fb09a','#f7f2e8',5]]
  };
  // The smoke filters are costly to redraw, so each gradient is rendered once to a bitmap.
  const rasters = new Map();
  const raster = (node, params) => {
    const key = params.join();
    if (!rasters.has(key)) rasters.set(key, new Promise(done => {
      const url = smoke(...params).slice(5, -2), img = new Image();
      img.onload = () => {
        try {
          const c = document.createElement('canvas'); c.width = 1280; c.height = 800;
          c.getContext('2d').drawImage(img, 0, 0, 1280, 800);
          done(`url("${c.toDataURL('image/jpeg', .9)}")`);
        } catch { done(`url("${url}")`); }
      };
      img.onerror = () => done('none');
      img.width = 1600; img.height = 1000; img.src = url;
    }));
    node.dataset.raster = key;
    rasters.get(key).then(bg => { if (node.dataset.raster === key) node.style.backgroundImage = bg; });
  };
  const read = () => { try { return JSON.parse(store(KEY) || 'null'); } catch { return null; } };
  const layer = el('div'); layer.id = 'ouBackdrop'; layer.innerHTML = '<i></i><b></b>'; document.body.prepend(layer);
  const paint = (v = read()) => {
    const on = !!v && v.type !== 'theme';
    document.body.classList.toggle('ou-backdrop', on);
    const [img, dim] = [layer.firstChild, layer.lastChild];
    layer.style.display = on ? '' : 'none';
    delete img.dataset.raster; img.style.backgroundImage = ''; img.style.backgroundColor = ''; img.style.filter = ''; dim.style.opacity = 0;
    if (!on) return;
    if (v.type === 'solid') img.style.backgroundColor = (SOLIDS[v.id] || SOLIDS.graphite)[1];
    if (v.type === 'gradient') raster(img, (GRADIENTS[v.id] || GRADIENTS.ember)[1]);
    if (v.type === 'image') { img.style.backgroundImage = `url("${v.data}")`; img.style.filter = `blur(${v.blur || 0}px)`; dim.style.opacity = (v.dim ?? 25) / 100; }
  };
  const save = v => {
    try { localStorage.setItem(KEY, JSON.stringify(v)); }
    catch { window.toast?.('That image is too large to save on this device.'); return; }
    try { localStorage.removeItem('orbyte_wallpaper_v1'); applyWallpaper({}); } catch {}
    paint(v); $$('.ou-picker').forEach(p => p.refresh());
  };
  const shrink = async file => {
    const bmp = await createImageBitmap(file), k = Math.min(1, 1920 / bmp.width, 1200 / bmp.height);
    const c = el('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', .82);
  };
  function picker() {
    const box = el('div', 'ou-picker');
    let tab = read()?.type; if (!['solid','gradient','image'].includes(tab)) tab = 'gradient';
    box.refresh = () => {
      const v = read() || {};
      box.innerHTML = `<div class="ou-seg" role="tablist">${[['gradient','blend','Gradient'],['solid','paint-bucket','Solid'],['image','image','Image']].map(([id,i,t]) => `<button type="button" role="tab" data-tab="${id}" aria-selected="${tab===id}">${icon(i)}${t}</button>`).join('')}</div>`;
      $$('[data-tab]', box).forEach(b => b.onclick = () => { tab = b.dataset.tab; box.refresh(); });
      if (tab === 'image') {
        const row = el('div', 'ou-drop', `<button type="button" class="btn ou-with-icon">${icon('upload')}Choose image</button><input type="file" accept="image/png,image/jpeg,image/webp" hidden><span class="help">Stays on this device.</span>`);
        const input = $('input', row);
        $('button', row).onclick = () => input.click();
        input.onchange = async () => { const f = input.files[0]; if (!f) return; try { save({ type:'image', data:await shrink(f), blur:0, dim:25 }); } catch { window.toast?.('Could not read that image.'); } };
        box.append(row);
        if (v.type === 'image') for (const [k, label, max] of [['blur','Blur',24],['dim','Dim',75]]) {
          const r = el('label', 'ou-range', `<span>${label}</span><input type="range" min="0" max="${max}" value="${v[k] ?? 0}">`);
          $('input', r).oninput = e => { v[k] = Number(e.target.value); paint(v); };
          $('input', r).onchange = () => save(v);
          box.append(r);
        }
      } else {
        const grid = el('div', 'ou-swatches');
        for (const [id, item] of Object.entries(tab === 'solid' ? SOLIDS : GRADIENTS)) {
          const b = el('button', '', `<i></i><span>${item[0]}</span>`); b.type = 'button';
          b.setAttribute('aria-pressed', v.type === tab && v.id === id);
          if (tab === 'solid') b.firstChild.style.backgroundColor = item[1]; else raster(b.firstChild, item[1]);
          b.onclick = () => save({ type:tab, id });
          grid.append(b);
        }
        box.append(grid);
      }
      const none = el('button', 'btn secondary ou-with-icon', `${icon('rotate-ccw')}Use theme colour`); none.type = 'button'; none.style.justifySelf = 'start';
      none.onclick = () => save({ type:'theme' });
      box.append(none); draw();
    };
    box.refresh();
    return box;
  }
  paint();
  const appearance = $('#themeGrid');
  if (appearance) {
    const card = el('div', 'wallpaper-card', '<h3 style="margin-top:0">Background</h3>'); card.id = 'ouBackgroundCard';
    card.append(picker()); appearance.after(card);
  }
  // Asked once per browser session until the person makes a choice.
  function prompt() {
    const app = $('#app');
    if (read() || store('orbyte_bg_prompted', undefined, sessionStorage) || store('orbyte_wallpaper_v1')?.includes('"source":"') || app.classList.contains('hidden')) return;
    if ($$('.overlay').some(o => !o.classList.contains('hidden'))) return;
    store('orbyte_bg_prompted', '1', sessionStorage);
    const o = el('div', 'overlay ou-prompt', '<section class="modal" role="dialog" aria-modal="true" aria-label="Choose your background"><h2>Make it yours</h2><p>Pick a background. You can change it later in Settings, Appearance.</p></section>');
    const m = o.firstChild; m.append(picker());
    const foot = el('footer', '', `<button type="button" class="btn secondary">Not now</button><button type="button" class="btn ou-with-icon">${icon('check')}Done</button>`);
    $$('button', foot).forEach(b => b.onclick = () => o.remove());
    m.append(foot); document.body.append(o); draw();
  }

  /* ---------- Status ---------- */
  const PREF = 'orbyte_presence_preference_v1';
  const STATUS = { online: 'Online', idle: 'Idle', dnd: 'Do not disturb', invisible: 'Invisible', offline: 'Offline' };
  const ownStatus = () => STATUS[store(PREF)] ? store(PREF) : 'online';
  const dot = status => { const d = el('span', 'ou-dot ' + status); d.title = STATUS[status] || 'Offline'; d.setAttribute('role', 'img'); d.setAttribute('aria-label', d.title); return d; };
  function showOwnStatus() {
    const now = ownStatus(), s = appState();
    for (const d of $$('.ou-own-dot')) { d.className = 'ou-dot ou-own-dot ' + now; d.title = STATUS[now]; d.setAttribute('aria-label', STATUS[now]); }
    for (const b of $$('.ou-status-pick button')) b.setAttribute('aria-checked', String(b.dataset.status === now));
    if (s?.me && s.presence) s.presence[s.me.id] = now === 'invisible' ? 'offline' : now;
  }
  let statusTurn = 0;
  const saveStatus = async status => {
    const before = ownStatus(), turn = ++statusTurn;
    store(PREF, status); showOwnStatus();
    try { await api('/api/presence/status', { method: 'PUT', body: { status } }); }
    catch (error) { if (turn === statusTurn) { store(PREF, before); showOwnStatus(); } toast('Could not change your status, so it was put back.'); console.warn(error); }
  };
  // The client reads the saved status itself and stores it under PREF; only the dots need to follow.
  let statusShown = '';
  const loadStatus = () => { const now = ownStatus(); if (now !== statusShown) { statusShown = now; showOwnStatus(); } };
  const statusPicker = () => {
    const box = el('div', 'ou-status-pick'); box.setAttribute('role', 'radiogroup'); box.setAttribute('aria-label', 'Status');
    for (const key of ['online', 'idle', 'dnd', 'invisible']) {
      const b = el('button', ''); b.type = 'button'; b.dataset.status = key; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(ownStatus() === key));
      b.append(el('span', 'ou-dot ' + key), el('span', '', STATUS[key])); b.onclick = e => { e.stopPropagation(); saveStatus(key); }; box.append(b);
    }
    return box;
  };
  // Do not disturb also silences this app's own notification pop-ups.
  try {
    const notify = showIncomingNotification;
    showIncomingNotification = function () { if (ownStatus() !== 'dnd') return notify.apply(this, arguments); };
  } catch {}

  /* ---------- Profiles: additions to the client's own profile screen ---------- */
  let viewing = '';
  try {
    const open = showProfile;
    showProfile = function (user) { viewing = String((typeof user === 'object' ? user?.user_id || user?.id : user) || ''); return open.apply(this, arguments); };
    window.showProfile = showProfile;
    const decorate = () => {
      const card = $('#profileCard.orbyte-r40-profile'), me = appState()?.me;
      if (!card || !me || !viewing) return;
      const actions = $('.orbyte-r40-actions', card);
      if (!actions || actions.dataset.ou) return;
      actions.dataset.ou = '1';
      const own = viewing === String(me.id);
      const avatar = $('.orbyte-r40-avatar', card);
      if (avatar) { const d = dot(own ? ownStatus() : presenceStatus({ id: viewing, user_id: viewing })); if (own) d.classList.add('ou-own-dot'); avatar.append(d); }
      const row = $('.orbyte-r40-name-row', card), badges = $('.orbyte-r40-badges', card);
      if (row && badges?.childElementCount) row.append(badges);
      if (own) {
        loadStatus();
        const box = el('section', 'ou-status-box', '<h4>Status</h4>'); box.append(statusPicker()); actions.after(box);
        return;
      }
      const item = state.sentFriendRequests.find(x => String(x.user_id) === viewing);
      if (!item) return;
      const b = el('button', 'orbyte-r40-btn secondary', 'Cancel request'); b.type = 'button';
      b.onclick = async () => { b.hidden = true; if (!await cancelRequest(item)) b.hidden = false; };
      actions.insertBefore(b, actions.lastElementChild);
    };
    const card = $('#profileCard');
    if (card) new MutationObserver(decorate).observe(card, { childList:true, subtree:true });
  } catch (error) { console.warn(error); }

  /* ---------- Pop-ups ---------- */
  const SHEETS = { addFriendForm:'user-plus', uiDialogForm:'message-square', reportOverlay:'flag', appealOverlay:'scale', serverWizardOverlay:'server' };
  for (const [id, name] of Object.entries(SHEETS)) {
    const n = document.getElementById(id); if (!n) continue;
    const sheet = n.matches('.modal') ? n : $('.modal', n); if (!sheet) continue;
    sheet.classList.add('ou-sheet');
    const head = $('.modal-head', sheet);
    if (head) head.prepend(el('span', 'ou-badge', icon(name)));
  }
  const friend = $('#addFriendForm .modal-body');
  if (friend) {
    const mine = el('div', 'ou-mytag', `<span><small>Your tag</small><strong></strong></span><button type="button" class="btn secondary small ou-with-icon">${icon('copy')}Copy</button>`);
    $('.modal-actions', friend).before(mine);
    const tag = () => { const s = appState(); return s?.me ? formatOrbyteUsername(s.me) : ''; };
    new MutationObserver(() => { $('strong', mine).textContent = tag(); $('#friendTag').focus(); }).observe($('#addFriendOverlay'), { attributes:true, attributeFilter:['class'] });
    $('button', mine).onclick = () => navigator.clipboard?.writeText(tag()).then(() => window.toast?.('Tag copied'), () => window.toast?.('Could not copy the tag'));
  }

  /* ---------- Morphing feedback: icon to spinner to check or cross ---------- */
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const wait = ms => new Promise(done => setTimeout(done, ms));
  const MARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" pathLength="100"/><path class="ok" d="M7.5 12.5l3 3 6-6.5" pathLength="100"/><path class="no" d="M8.5 8.5l7 7M15.5 8.5l-7 7" pathLength="100"/></svg>';
  let armed = null;
  const arm = (holder, sheet) => { armed = { holder, sheet, at: Date.now() }; };
  document.addEventListener('submit', e => {
    const sheet = e.target.closest('.ou-sheet') || $('.ou-sheet', e.target);
    const badge = sheet && $('.ou-badge', sheet);
    if (badge) arm(badge, sheet);
  }, true);
  document.addEventListener('click', e => {
    const b = e.target.closest?.('.ou-actions button');
    const holder = b && $('svg, i[data-lucide]', b);
    // Opening a chat should stay instant, so Message is left alone.
    if (holder && b.textContent.trim() !== 'Message' && !b.classList.contains('ou-instant')) { const slot = el('span', 'ou-slot'); holder.replaceWith(slot); slot.append(holder); arm(slot, null); }
  }, true);
  const request = api;
  api = async function (path, options) {
    const method = String(options?.method || 'GET').toUpperCase();
    const now = armed;
    if (method === 'GET' || !now || Date.now() - now.at > 1500 || path === '/api/sync' || path === '/api/presence/status') return request.apply(this, arguments);
    armed = null;
    const { holder, sheet } = now, before = [...holder.childNodes], started = Date.now();
    const mark = el('span', 'ou-morph loading', MARK); mark.setAttribute('role', 'status'); mark.setAttribute('aria-label', 'Working');
    holder.replaceChildren(mark);
    // Played from script: the client's performance and motion rules switch CSS animations off.
    const art = $('svg', mark), ring = $('circle', mark);
    const turn = art.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], { duration: 750, iterations: Infinity });
    mark.animate([{ opacity: 0, transform: 'scale(.3)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' });
    const restore = () => { if (mark.isConnected) holder.replaceChildren(...before); };
    const finish = async ok => {
      // A very fast answer would otherwise make the spinner flash.
      await wait(Math.max(0, 750 - (Date.now() - started)));
      mark.className = 'ou-morph ' + (ok ? 'ok' : 'no'); mark.setAttribute('aria-label', ok ? 'Done' : 'Failed');
      // Let the circle close while it comes to rest, then draw the mark inside it.
      turn.cancel();
      art.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], { duration: 420, easing: 'ease-out' });
      ring.animate([{ strokeDasharray: '28 72' }, { strokeDasharray: '100 0' }], { duration: 420, easing: 'ease-out' });
      const line = $(ok ? 'path.ok' : 'path.no', mark);
      line.animate([{ strokeDashoffset: 100, opacity: 0 }, { strokeDashoffset: 99, opacity: 1, offset: .01 }, { strokeDashoffset: 0, opacity: 1 }], { duration: 380, delay: 300, easing: 'ease-in-out', fill: 'backwards' });
      mark.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 300, delay: 560, easing: 'ease-out' });
      await wait(ok ? 1150 : 950);
    };
    try {
      const result = await request.apply(this, arguments);
      await finish(true);
      if (sheet && !still.matches) await sheet.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.86)' }], { duration: 200, easing: 'ease-in' }).finished.catch(() => {});
      setTimeout(restore, 60);
      return result;
    } catch (error) {
      await finish(false);
      setTimeout(restore, 1400);
      throw error;
    }
  };

  /* ---------- Loading placeholders while a chat is fetched for the first time ---------- */
  const bars = count => `<div class="ou-skel ou-skel-chat" aria-busy="true" aria-label="Loading">${'<div><i></i><span><b></b><b></b></span></div>'.repeat(count)}</div>`;
  try {
    const send = api;
    let waiting = '';
    // Background refreshes redraw the empty chat, so keep the placeholders until the answer is in.
    new MutationObserver(() => {
      const list = $('#messages');
      if (waiting && state.viewKey === waiting && !state.messages.length && !$('.ou-skel', list)) list.innerHTML = bars(6);
    }).observe($('#messages'), { childList:true });
    api = async function (path, options) {
      const s = appState();
      const mine = String(options?.method || 'GET') === 'GET' && s && /\/messages(\?|$)/.test(path) &&
        path.includes(`/${encodeURIComponent((s.mode === 'dm' ? s.dmId : s.channelId) || '-')}/`) && !s.messages.length;
      const list = $('#messages');
      if (mine) { waiting = s.viewKey || ''; list.innerHTML = bars(6); }
      try { return await send.apply(this, arguments); }
      finally {
        if (mine) waiting = '';
        // The client draws the answer itself; this only clears placeholders it left behind.
        if (mine) setTimeout(() => { if ($('.ou-skel', list)) { try { renderMessages(false); } catch {} if ($('.ou-skel', list)) list.innerHTML = '<div class="empty">Messages could not be loaded. Select the chat again to retry.</div>'; } }, 120);
      }
    };
  } catch (error) { console.warn(error); }

  /* ---------- Friend requests answer at once and are undone if the server says no ---------- */
  let cancelRequest = async () => false;
  try {
    let tab = 'all';
    const friends = renderFriends;
    renderFriends = function (name = 'all') { tab = name; return friends.apply(this, arguments); };
    const repaint = () => { if ($('#messages .friend-tabs')) renderFriends(tab); };
    const drop = async (listName, item, send, failed) => {
      const index = state[listName].findIndex(x => x.id === item.id);
      state[listName] = state[listName].filter(x => x.id !== item.id); repaint();
      try { await send(); }
      catch (error) {
        if (index >= 0 && !state[listName].some(x => x.id === item.id)) state[listName].splice(index, 0, item);
        repaint(); toast(`${failed} ${error.message}`); return false;
      }
      try { await refreshSocial(); repaint(); } catch (error) { console.warn(error); }
      return true;
    };
    cancelRequest = request => drop('sentFriendRequests', request, () => api(`/api/friends/requests/${encodeURIComponent(request.id)}`, { method: 'DELETE' }), 'Could not cancel the request.');
    const card = friendCard;
    friendCard = function (u, isRequest, isPending) {
      const row = card.apply(this, arguments), actions = $('.friend-card-actions', row);
      if (actions && isPending) {
        const b = el('button', 'btn secondary small'); b.type = 'button'; b.textContent = 'Cancel request';
        b.onclick = e => { e.stopPropagation(); cancelRequest(u); }; actions.append(b);
      } else if (actions && isRequest) {
        $$('button', actions).forEach((b, i) => {
          const action = i ? 'decline' : 'accept';
          b.onclick = e => { e.stopPropagation(); drop('friendRequests', u, () => api(`/api/friends/requests/${encodeURIComponent(u.id)}/${action}`, { method: 'POST' }), `Could not ${action} the request.`); };
        });
      }
      return row;
    };
  } catch (error) { console.warn(error); }

  // The mobile pages draw their own friend rows.
  try {
    const answer = async (row, listName, item, path, method, failed) => {
      row.style.display = 'none';
      try { await api(path, { method }); }
      catch (error) { row.style.display = ''; toast(`${failed} ${error.message}`); return; }
      state[listName] = state[listName].filter(x => x.id !== item.id);
      try { await refreshSocial(); } catch (error) { console.warn(error); }
      $('.mobile-friends-tab.active')?.click();
    };
    const wire = (row, item) => {
      for (const action of ['accept', 'decline']) {
        const b = $(`[aria-label="${action === 'accept' ? 'Accept' : 'Decline'} friend request"]`, row);
        if (b) b.onclick = () => answer(row, 'friendRequests', item, `/api/friends/requests/${encodeURIComponent(item.id)}/${action}`, 'POST', `Could not ${action} the request.`);
      }
    };
    const decorate = () => {
      const s = appState(); if (!s) return;
      $$('.mobile-friend-request-notification').forEach((row, i) => { if (!row.dataset.ou && s.friendRequests[i]) { row.dataset.ou = '1'; wire(row, s.friendRequests[i]); } });
      const tab = $('.mobile-friends-tab.active')?.textContent || '';
      const pending = tab.startsWith('Pending'), incoming = tab.startsWith('Incoming');
      if (!pending && !incoming) return;
      $$('.mobile-friends-list .mobile-friend-row').forEach((row, i) => {
        const item = (pending ? s.sentFriendRequests : s.friendRequests)[i];
        if (!item || row.dataset.ou) return;
        row.dataset.ou = '1';
        if (incoming) { wire(row, item); return; }
        const b = el('button', 'btn secondary small ou-cancel', 'Cancel'); b.type = 'button'; b.setAttribute('aria-label', 'Cancel friend request');
        b.onclick = e => { e.stopPropagation(); answer(row, 'sentFriendRequests', item, `/api/friends/requests/${encodeURIComponent(item.id)}`, 'DELETE', 'Could not cancel the request.'); };
        $('.mobile-friend-actions', row)?.append(b);
      });
    };
    new MutationObserver(decorate).observe(document.body, { childList:true, subtree:true });
  } catch (error) { console.warn(error); }

  /* ---------- Desktop parity: rail, home list, headers, You page, settings ---------- */
  const nav = tab => $(`#mobileBottomNav [data-mobile-tab="${tab}"]`);
  const go = tab => nav(tab)?.click();
  const safely = (name, fn) => { try { fn(); } catch (error) { console.warn('[Orbyte mobile]', name, error); } };

  // A stray escaped newline in the page markup showed as text once the backdrop was see-through.
  for (const n of [...document.body.childNodes]) if (n.nodeType === 3 && /^[\s\\n]+$/.test(n.textContent) && n.textContent.includes('\\n')) n.remove();

  safely('rail', () => {
    const rail = $('.guild-rail');
    const home = el('button', 'guild', '<img src="/assets/icon.png" alt=""><b></b>'); home.type = 'button'; home.id = 'ouHome'; home.title = 'Home'; home.setAttribute('aria-label', 'Home: friends and messages');
    home.onclick = () => go('messages');
    rail.prepend(home, el('div', 'ou-rail-line'));
    const foot = el('div', '', `<button type="button" id="ouBell" aria-label="Notifications">${icon('bell')}<b></b></button><button type="button" id="ouMe" aria-label="Your profile and status"><span class="avatar"></span></button>`);
    foot.id = 'ouRailFoot'; rail.append(foot);
    $('#ouBell').onclick = () => go('notifications');
    $('#ouMe').onclick = () => go('you');
    const d = dot(ownStatus()); d.classList.add('ou-own-dot'); $('#ouMe').append(d);
    // The rail now stays on every tab, so picking a server has to bring its list forward.
    $('#guildList').addEventListener('click', e => { if (e.target.closest('[data-server-id]') && !document.body.classList.contains('mobile-tab-servers')) go('servers'); });
  });

  safely('home list', () => {
    const head = $('#mobileMessagesPage .mobile-page-header');
    const list = el('nav', ''); list.id = 'ouHomeNav'; list.setAttribute('aria-label', 'Home');
    for (const [id, name, text] of [['mobileFriendsBtn', 'users', 'Friends'], ['mobileFeedBtn', 'newspaper', 'Feed'], ['mobileMessageRequestsBtn', 'inbox', 'Message Requests']]) {
      if (!$('#' + id)) continue;
      const b = el('button', '', icon(name)); b.type = 'button'; b.dataset.for = id; b.append(el('span', '', text));
      b.onclick = () => $('#' + id).click(); list.append(b);
    }
    head.after(list);
    const fresh = $('#mobileNewMessageBtn'); if (fresh) { fresh.setAttribute('aria-label', 'New message'); head.append(fresh); }
  });

  safely('chat header', () => {
    const more = $('#mobileServerMore'); if (more) more.innerHTML = icon('chevron-down');
    // The client writes the same plus icon into this button several times a second, which made it blink.
    const plus = $('#mobileComposerPlusButton'), html = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
    if (plus) Object.defineProperty(plus, 'innerHTML', { configurable: true, get() { return html.get.call(this); }, set(v) { if (!(String(v).includes('data-lucide="plus"') && $('svg.lucide-plus', this))) html.set.call(this, v); } });
    const emoji = $('#emojiButton'), sendBtn = $('#sendMessageButton'); if (emoji && sendBtn) sendBtn.before(emoji);
    const b = el('button', 'head-btn', icon('users')); b.type = 'button'; b.id = 'ouMembers'; b.setAttribute('aria-label', 'Member list'); b.setAttribute('aria-expanded', 'false');
    $('.chat-head').append(b);
    const close = () => { document.body.classList.remove('ou-members'); $('#ouScrim')?.remove(); b.setAttribute('aria-expanded', 'false'); };
    b.onclick = () => {
      if (document.body.classList.contains('ou-members')) { close(); return; }
      const scrim = el('div'); scrim.id = 'ouScrim'; scrim.onclick = close;
      $('#app').append(scrim); document.body.classList.add('ou-members'); b.setAttribute('aria-expanded', 'true');
    };
    $('.member-panel')?.addEventListener('click', e => { if (e.target.closest('.member')) close(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    $('#mobileChannelsBtn')?.addEventListener('click', close);
  });

  // The You page is redrawn by the client; dress each new copy as the desktop profile card.
  const youCard = () => {
    const wrap = $('#mobileYouScroll'), hero = $('#mobileYouHero'), me = appState()?.me;
    if (!wrap || !hero || !me || hero.closest('.ou-card')) return;
    const card = el('div', 'ou-card');
    if (Number(me.profile_theme_enabled ?? 1) !== 0) { card.style.setProperty('--ou-p1', me.banner_color_1 || '#4e65f6'); card.style.setProperty('--ou-p2', me.banner_color_2 || '#3b3f8f'); card.style.setProperty('--ou-angle', (Number(me.profile_gradient_angle) || 135) + 'deg'); }
    else { card.style.setProperty('--ou-p1', 'var(--bg-2)'); card.style.setProperty('--ou-p2', 'var(--bg-2)'); }
    hero.before(card); card.append(...$$(':scope > *', wrap).filter(n => n !== card && n.id !== 'orbyteMobilePresenceButton'));
    const name = $('#mobileYouName'), handle = $('#mobileYouHandle'), badges = $('#mobileYouBadges');
    if (name) {
      const id = el('section', 'mobile-you-card ou-id'), row = el('div', 'ou-name-row');
      row.append(name); if (badges) row.append(badges); id.append(row); if (handle) id.append(handle); hero.after(id);
      const box = el('section', 'ou-status-box', '<h4>Status</h4>'); box.append(statusPicker()); id.after(box); loadStatus();
    }
    const d = dot(ownStatus()); d.classList.add('ou-own-dot'); $('.mobile-you-avatar-wrap', card)?.append(d);
  };

  const TILES = {
    accountPage:['user-round','#0068d6'], profilePage:['id-card','#7a3fd1'], wrappedPage:['sparkles','#c2185b'], appearancePage:['palette','#b85000'], performancePage:['gauge','#1f7a3a'],
    notificationsSettingsPage:['bell','#c93a3f'], languagePage:['languages','#0a7c86'], activityPage:['gamepad-2','#0068d6'], plusPage:['star','#7a3fd1'], giftInventoryPage:['gift','#c2185b'],
    subscriptionsPage:['credit-card','#1f7a3a'], diamondsPage:['gem','#0a7c86'], safetyPage:['shield-check','#c93a3f'], privacyPage:['lock','#5b5b63'], supportPage:['life-buoy','#0068d6'], developerPage:['code-xml','#5b5b63'],
    serverOverviewPage:['layout-dashboard','#0068d6'], serverChannelsPage:['hash','#5b5b63'], serverInvitesPage:['user-plus','#1f7a3a'], serverRolesPage:['tags','#7a3fd1'],
    serverMembersPage:['users','#0a7c86'], serverRequirementsPage:['shield-check','#c93a3f'], serverOnboardingPage:['door-open','#b85000'], serverResourcesPage:['book-open','#0068d6'],
    serverAuditPage:['scroll-text','#5b5b63'], orbyteServerBansPage:['ban','#c93a3f'], serverDiscoveryPage:['compass','#1f7a3a'], serverEmojisPage:['smile','#a06a00'], serverBotsPage:['bot','#7a3fd1'], serverPermissionsPage:['key-round','#c2185b'],
    tos:['file-text','#5b5b63'], guidelines:['scale','#5b5b63'], logoutBtn:['log-out','#c93a3f']
  };
  const settingsRows = () => {
    for (const b of $$('.settings-nav button')) {
      const spec = TILES[b.dataset.settingsPage || b.dataset.serverPage || b.dataset.openLegal || b.id];
      let spot = $('.mobile-settings-icon', b);
      if (!spot && spec) {
        // Rows added after the client decorated its menu.
        const text = b.textContent.trim(); spot = el('span', 'mobile-settings-icon');
        const label = el('span', 'mobile-settings-label'); label.textContent = text;
        b.replaceChildren(spot, label, el('span', 'mobile-settings-chevron', icon('chevron-right')));
      }
      if (!spot || spot.dataset.ou) continue;
      spot.dataset.ou = '1'; if (!spec) { if ($('.lucide-circle', spot)) spot.innerHTML = icon('settings-2'); continue; }
      spot.style.setProperty('--tile', spec[1]); spot.innerHTML = icon(spec[0]);
    }
    const n = $('#settingsOverlay .settings-nav'), me = appState()?.me; if (!n || !me) return;
    let who = $('.ou-who', n);
    if (!who) {
      who = el('div', 'ou-who', '<div class="avatar"></div><div><strong></strong><small></small></div>');
      const find = el('input', 'ou-search'); find.type = 'search'; find.placeholder = 'Search settings'; find.setAttribute('aria-label', 'Search settings');
      find.oninput = () => {
        const q = find.value.trim().toLowerCase();
        $$(':scope > button', n).forEach(b => b.style.setProperty('display', b.textContent.toLowerCase().includes(q) ? '' : 'none', q ? 'important' : ''));
        $$('.mobile-settings-group-label', n).forEach(l => { l.style.display = q ? 'none' : ''; });
      };
      n.prepend(who, find);
    }
    const label = me.display_name || me.username || 'You';
    if (who.dataset.src !== label + (me.avatar_url || '')) { who.dataset.src = label + (me.avatar_url || ''); $('strong', who).textContent = label; $('small', who).textContent = '@' + (me.username || ''); setAvatar($('.avatar', who), me); }
  };

  safely('accent', () => {
    const KEY2 = 'orbyte_accent', COLORS = { blue:'#0068d6', violet:'#7a3fd1', pink:'#c2185b', orange:'#b85000', green:'#1f7a3a', graphite:'#5b5b63' }, root = document.documentElement;
    const now = () => store(KEY2) || '', apply = v => { if (COLORS[v]) root.dataset.accent = v; else delete root.dataset.accent; };
    apply(now());
    const grid = $('#themeGrid'); if (!grid || $('.og-accents')) return;
    const row = el('div', 'og-accents', '<span>Accent color</span>'); row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Accent color');
    const sync = () => $$('button', row).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.name === now())));
    for (const [name, color] of Object.entries(COLORS)) {
      const b = el('button'); b.type = 'button'; b.dataset.name = name; b.style.setProperty('--dot', color); b.setAttribute('aria-label', name[0].toUpperCase() + name.slice(1));
      b.onclick = () => { store(KEY2, now() === name ? '' : name); apply(now()); sync(); }; row.append(b);
    }
    sync(); grid.before(row);
  });

  const set = (node, key, value) => { if (node && node[key] !== value) node[key] = value; };
  const parity = () => {
    const s = appState(); if (!s?.me) return;
    const count = tab => { const b = $('.mobile-nav-badge', nav(tab) || document.createElement('i')); return b && !b.classList.contains('hidden') ? b.textContent.trim() : ''; };
    set($('#ouBell b'), 'textContent', count('notifications')); set($('#ouHome b'), 'textContent', count('messages'));
    const face = $('#ouMe > .avatar'), key = (s.me.avatar_url || '') + (s.me.display_name || s.me.username || '') + (s.me.equipped_decoration || '');
    if (face && face.dataset.src !== key) { face.dataset.src = key; setAvatar(face, s.me); loadStatus(); }
    const title = $('#mobileMessagesTitle'), friends = Boolean($('#mobileDmList.mobile-friends-page'));
    if (title?.textContent === 'Messages') title.textContent = 'Hi, ' + (s.me.display_name || s.me.username);
    $('#ouHomeNav [data-for="mobileFriendsBtn"]')?.classList.toggle('active', friends);
    $('#ouHomeNav [data-for="mobileMessageRequestsBtn"]')?.classList.toggle('active', /request/i.test(title?.textContent || ''));
    const members = $('#ouMembers'); if (members) members.classList.toggle('hidden', s.mode !== 'server');
    youCard(); settingsRows();
  };

  let queued = false, asked = false;
  const tick = () => {
    queued = false; loadStatus();
    safely('refresh', parity);
    const s = appState(), app = $('#app');
    if (s?.me && app && !app.classList.contains('hidden') && !asked) { asked = true; setTimeout(() => { asked = false; prompt(); }, 900); }
    quietIcons(); if (document.querySelector('i[data-lucide]')) draw();
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(tick); } };
  new MutationObserver(records => { if (!records.every(r => r.target.closest?.('.message'))) queue(); }).observe(document.body, { childList:true, subtree:true, attributes:true, attributeFilter:['class'] });
  queue();
  };
  const wait = () => { if (ready()) start(); else if (++tries < 300) setTimeout(wait, 100); };
  wait();
})();
