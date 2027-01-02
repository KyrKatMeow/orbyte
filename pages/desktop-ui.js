/* Orbyte desktop redesign, layered over the classic client in index.html. Remove the desktop-ui tags to undo. */
(() => {
  'use strict';
  const root = document.documentElement;
  if (root.dataset.orbyteClient === 'mobile') return;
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
  const chatPanel = $('#app .chat-panel');
  const paint = (v = read()) => {
    // A chat's own colours win over the personal backdrop and cover the whole window.
    const chat = chatPanel?.dataset.chatBackground;
    document.body.classList.toggle('ou-chat-colour', !!chat);
    if (chat) v = { type:'chat' };
    const on = !!v && v.type !== 'theme';
    document.body.classList.toggle('ou-backdrop', on);
    const [img, dim] = [layer.firstChild, layer.lastChild];
    layer.style.display = on ? '' : 'none';
    delete img.dataset.raster; img.style.backgroundImage = ''; img.style.backgroundColor = ''; img.style.filter = ''; dim.style.opacity = 0;
    if (!on) return;
    if (v.type === 'chat') { img.style.backgroundImage = getComputedStyle(chatPanel).getPropertyValue('--chat-wallpaper'); return; }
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
  if (chatPanel) new MutationObserver(() => paint()).observe(chatPanel, { attributes:true, attributeFilter:['data-chat-background'] });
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

  /* ---------- Icons ---------- */
  const NAV = {
    accountPage:['user-round','#0068d6'], devicesPage:['lock-keyhole','#5b5b63'], notificationsSettingsPage:['bell','#c93a3f'], giftInventoryPage:['gift','#c2185b'], performancePage:['gauge','#1f7a3a'], languagePage:['languages','#0a7c86'], activityPage:['gamepad-2','#0068d6'], accountBotsPage:['bot','#7a3fd1'], profilePage:['id-card','#7a3fd1'], wrappedPage:['sparkles','#c2185b'], appearancePage:['palette','#b85000'],
    plusPage:['star','#7a3fd1'], subscriptionsPage:['credit-card','#1f7a3a'], diamondsPage:['gem','#0a7c86'], safetyPage:['shield-check','#c93a3f'],
    privacyPage:['lock','#5b5b63'], supportPage:['life-buoy','#0068d6'], developerPage:['code-xml','#3a3a40'],
    serverOverviewPage:['layout-dashboard','#0068d6'], serverChannelsPage:['hash','#5b5b63'], serverInvitesPage:['user-plus','#1f7a3a'], serverRolesPage:['tags','#7a3fd1'],
    serverMembersPage:['users','#0a7c86'], serverRequirementsPage:['shield-check','#c93a3f'], serverOnboardingPage:['door-open','#b85000'], serverResourcesPage:['book-open','#0068d6'],
    serverAuditPage:['scroll-text','#5b5b63'], orbyteServerBansPage:['ban','#c93a3f'], serverDiscoveryPage:['compass','#1f7a3a'], serverEmojisPage:['smile','#a06a00'], serverBotsPage:['bot','#7a3fd1'], serverPermissionsPage:['key-round','#c2185b'],
    tos:['file-text','#5b5b63'], guidelines:['scale','#5b5b63'], logoutBtn:['log-out','#c93a3f']
  };
  function navIcons() {
    $$('.settings-nav button').forEach(b => {
      if ($('.ou-tile', b)) return;
      const spec = NAV[b.dataset.settingsPage || b.dataset.serverPage || b.dataset.openLegal || b.id];
      if (!spec) return;
      const slot = $('.r195-setting-icon', b);
      if (slot) { if (!slot.dataset.ou) { slot.dataset.ou = '1'; slot.style.setProperty('--tile', spec[1]); slot.innerHTML = icon(spec[0]); } return; }
      $$('svg, i[data-lucide]', b).forEach(n => n.remove());
      const t = el('span', 'ou-tile', icon(spec[0])); t.style.setProperty('--tile', spec[1]); b.prepend(t);
    });
  }
  const LABELS = [
    [/^save/i,'check'], [/^(create|add|new)\b/i,'plus'], [/^cancel$/i,'x'], [/^(delete|remove)/i,'trash-2'], [/^(log ?out)/i,'log-out'], [/^log ?in/i,'log-in'],
    [/^(accept)/i,'check'], [/^(ignore|decline)/i,'x'], [/^preview/i,'eye'], [/^open shop/i,'shopping-bag'], [/^(copy)/i,'copy'], [/^(invite|add friend)/i,'user-plus'],
    [/^message$/i,'message-circle'], [/^chat background/i,'image'], [/^following$/i,'rss'], [/^add media/i,'image'], [/^post$/i,'send'],
    [/^(refresh|check)/i,'refresh-cw'], [/^(edit|rename)/i,'pencil'], [/^(upload|choose)/i,'upload'], [/^(apply)/i,'wand-sparkles'], [/^(upgrade|subscribe|explore plus)/i,'star'],
    [/^redeem/i,'gift'], [/^back/i,'arrow-left'], [/^send/i,'send'], [/^leave/i,'door-open'], [/^report/i,'flag'], [/^mute|^unmute/i,'bell-off'], [/^block/i,'ban'],
    [/^all$/i,'users'], [/^incoming/i,'user-round-plus'], [/^pending/i,'clock'], [/^messages$/i,'message-circle'], [/^members$/i,'users'], [/^mark/i,'check-check'], [/^settings|server settings/i,'settings']
  ];
  const ICONABLE = '.btn, .friend-tabs button, .quick-actions button, .server-search-tabs button, .context-menu button, .server-context-menu button, .channel-context-menu button';
  function buttonIcons() {
    $$(ICONABLE).forEach(b => {
      // Leave buttons that already carry an icon, and any whose children matter.
      if (b.children.length || b.dataset.ouDone === b.textContent) return;
      const text = b.textContent.trim().replace(/^[\p{Extended_Pictographic}\uFE0F\u200D+⌕▸▾›‹→←✓✕×]+\s*/u, '');
      const hit = text && LABELS.find(([re]) => re.test(text));
      if (!hit) return;
      b.classList.add('ou-with-icon'); b.innerHTML = icon(hit[1]); b.append(text); b.dataset.ouDone = b.textContent;
    });
    for (const [id, name] of [['createServerBtn','plus'], ['discoveryBtn','compass']]) {
      const b = $('#' + id); if (b && !$('svg, i', b)) b.innerHTML = icon(name);
    }
    $$('.channel-category-arrow').forEach(a => { if (!$('svg, i', a)) a.innerHTML = icon('chevron-down'); });
    $$('.friend-tabs button, .quick-actions button').forEach(b => b.classList.add('ou-with-icon'));
  }

  /* ---------- Rail footer, greeting, empty home ---------- */
  const rail = $('.guild-rail');
  if (rail) {
    const foot = el('div', '', `<button type="button" id="ouMe" title="Your settings" aria-label="Your settings"></button>`);
    foot.id = 'ouRailFoot'; rail.append(foot);
    $('#ouMe').onclick = () => $('#settingsBtn').click();
  }
  /* ---------- Small menus that open on hover ---------- */
  const canHover = matchMedia('(hover: hover) and (pointer: fine)');
  const hoverMenu = (zones, isOpen, open, close) => {
    let timer = 0;
    const leave = () => { if (!canHover.matches) return; clearTimeout(timer); timer = setTimeout(close, 280); };
    const stay = () => clearTimeout(timer);
    for (const zone of zones) {
      zone.addEventListener('mouseenter', () => { if (!canHover.matches) return; stay(); if (!isOpen()) open(zone); });
      zone.addEventListener('mouseleave', leave);
    }
    return { stay, leave };
  };

  // Composer: attach, GIF and poll live behind one "+" button.
  const actions = $('#composer .composer-actions-left');
  if (actions) {
    const wrap = el('div', 'ou-plus'), plus = el('button', 'ou-plus-btn', icon('plus'));
    plus.type = 'button'; plus.title = 'Add'; plus.setAttribute('aria-label', 'Add a file, GIF or poll'); plus.setAttribute('aria-expanded', 'false');
    actions.before(wrap); wrap.append(plus, actions);
    $('#sendMessageButton').before($('#emojiButton'));
    for (const [id, text] of [['#attachmentButton', 'Upload a file'], ['#gifButton', 'Add a GIF'], ['#pollButton', 'Create a poll'], ['#voiceMessageButton', 'Record a voice message']]) {
      const b = $(id); if (!b) continue;
      $('.composer-gif-label', b)?.remove(); b.append(el('span', '', text));
    }
    const set = open => { wrap.classList.toggle('open', open); plus.setAttribute('aria-expanded', String(open)); };
    hoverMenu([wrap], () => wrap.classList.contains('open'), () => set(true), () => set(false));
    plus.onclick = () => set(canHover.matches || !wrap.classList.contains('open'));
    actions.addEventListener('click', () => set(false));
    document.addEventListener('pointerdown', e => { if (!wrap.contains(e.target)) set(false); });
    wrap.addEventListener('keydown', e => { if (e.key === 'Escape') { set(false); plus.focus(); } });
  }

  // Channel header "More".
  const more = $('#channelMore');
  if (more) {
    hoverMenu([more], () => more.open, () => { more.open = true; }, () => { more.open = false; });
    $('summary', more)?.addEventListener('click', e => { if (canHover.matches && more.open && e.detail) e.preventDefault(); });
  }

  // Server menu beside the server name: notifications, folders, settings, leave.
  const title = $('#serverName');
  let serverBtn = null;
  if (title) {
    serverBtn = el('button', 'ou-server-btn hidden', icon('chevron-down'));
    serverBtn.type = 'button'; serverBtn.title = 'Server options'; serverBtn.setAttribute('aria-label', 'Server options');
    title.after(serverBtn);
    const menu = () => $('.server-context-menu.ou-from-head');
    let hover;
    const open = () => {
      const s = appState(), server = s?.servers?.find(x => x.id === s.serverId); if (!server) return;
      const r = serverBtn.getBoundingClientRect();
      openServerContextMenu(r.left - 8, r.bottom + 4, server);
      const m = $('.server-context-menu'); if (!m) return;
      m.classList.add('ou-from-head');
      m.addEventListener('mouseenter', hover.stay); m.addEventListener('mouseleave', hover.leave);
    };
    hover = hoverMenu([serverBtn], menu, open, () => menu()?.remove());
    serverBtn.onclick = e => { e.stopPropagation(); if (!menu()) open(); else if (!canHover.matches) menu().remove(); };
  }

  /* ---------- Channel and member lists: drag to hide, slim strip in their place ---------- */
  const lists = [
    { panel: $('#app .channel-panel'), handle: $('#channelResizeHandle'), off: 'ou-collapsed', peek: 'ou-peek', key: 'orbyte_sidebar_collapsed', rows: '#channelList :is(.channel, .dm-channel)', cls: 'ou-strip-left', label: 'Show channel list', arrow: 'panel-left-open' },
    { panel: $('#app .member-panel'), handle: $('#memberResizeHandle'), off: 'ou-mcollapsed', peek: 'ou-mpeek', key: 'orbyte_members_collapsed', rows: '#memberList .member', cls: 'ou-strip-right', label: 'Show member list', arrow: 'panel-right-open' }
  ].filter(l => l.panel && l.handle);
  const setHidden = (l, hide) => { document.body.classList.toggle(l.off, hide); document.body.classList.remove(l.peek); store(l.key, hide ? '1' : ''); };
  const setCollapsed = hide => { if (lists[0]) setHidden(lists[0], hide); };
  for (const l of lists) {
    setHidden(l, store(l.key) === '1');
    l.strip = el('nav', 'ou-strip ' + l.cls); l.strip.setAttribute('aria-label', l.label); $('#app').append(l.strip);
    let opening = 0, closing = 0;
    const stay = () => clearTimeout(closing);
    // A short pause before opening leaves time to click something in the strip.
    const open = () => { stay(); clearTimeout(opening); opening = setTimeout(() => { if (document.body.classList.contains(l.off) && !document.body.classList.contains('resizing-layout')) document.body.classList.add(l.peek); }, 450); };
    const leave = () => { clearTimeout(opening); clearTimeout(closing); closing = setTimeout(() => { if ($('.server-context-menu, .channel-context-menu') || l.panel.matches(':hover')) return leave(); document.body.classList.remove(l.peek); }, 300); };
    l.strip.addEventListener('mouseenter', open); l.strip.addEventListener('mouseleave', leave);
    l.panel.addEventListener('mouseenter', stay); l.panel.addEventListener('mouseleave', leave);
    l.strip.addEventListener('click', () => clearTimeout(opening));
    l.handle.title = 'Drag to resize. Drag to the edge to hide.';
    l.handle.addEventListener('dblclick', () => setHidden(l, !document.body.classList.contains(l.off)));
  }
  function strips() {
    for (const l of lists) {
      const rows = $$(l.rows);
      const info = rows.map(r => {
        const name = ($('.channel-name, .member-name, .dm-name', r)?.textContent || r.textContent).trim();
        const pic = $('.presence-wrap', r) || $('.avatar', r);
        return { r, name, face: pic ? pic.outerHTML : '', active: r.classList.contains('active'), unread: r.classList.contains('has-unread') };
      });
      const sig = info.map(i => [i.name, i.face, i.active, i.unread].join()).join('|');
      if (l.sig === sig && l.first === rows[0]) continue;
      l.sig = sig; l.first = rows[0];
      const open = el('button', 'ou-strip-open', icon(l.arrow)); open.type = 'button'; open.title = l.label; open.setAttribute('aria-label', l.label); open.onclick = () => setHidden(l, false);
      l.strip.replaceChildren(open, ...info.map(i => {
        const b = el('button', (i.active ? 'active ' : '') + (i.unread ? 'unread' : ''), i.face || '<span class="ou-abbr"></span>');
        b.type = 'button'; b.title = i.name; b.setAttribute('aria-label', i.name);
        if (!i.face) $('.ou-abbr', b).textContent = i.name.replace(/[^\p{L}\p{N}]+/gu, '').slice(0, 2) || '#';
        b.onclick = () => i.r.click(); return b;
      }));
      draw();
    }
  }

  /* ---------- Keyboard shortcuts ---------- */
  const mac = /Mac|iP(hone|ad)/.test(navigator.platform), mod = mac ? '\u2318' : 'Ctrl', alt = mac ? '\u2325' : 'Alt';
  const shut = () => $('#ouKeys')?.remove();
  const sheet = (label, body) => {
    shut();
    const o = el('div', '', `<div class="ou-keys" role="dialog" aria-modal="true" aria-label="${label}">${body}</div>`); o.id = 'ouKeys';
    o.addEventListener('pointerdown', e => { if (e.target === o) shut(); });
    document.body.append(o); return o;
  };
  const help = () => sheet('Keyboard shortcuts', '<h2>Keyboard shortcuts</h2>' + [
    [[mod, 'K'], 'Jump to a server, channel or chat'], [[mod, 'B'], 'Show or hide the channel list'], [[alt, '\u2191 \u2193'], 'Previous or next channel'],
    [[mod, 'Shift', 'E'], 'Emoji'], [[mod, 'Shift', 'U'], 'Upload a file'], [[mod, ','], 'Settings'], [[mod, '/'], 'This list'], [['Esc'], 'Close']]
    .map(([k, t]) => `<div class="ou-key-row"><span>${t}</span><span>${k.map(x => `<kbd>${x}</kbd>`).join('')}</span></div>`).join(''));
  const jump = () => {
    const s = appState();
    const items = [
      ...(s.mode === 'server' ? (s.channels || []).map(c => ['hash', c.name, 'Channel', () => selectChannel(c.id)]) : []),
      ...(s.dms || []).map(d => ['at-sign', d.display_name || d.username, 'Chat', () => selectDm(d.id)]),
      ...(s.servers || []).map(v => ['server', v.name, 'Server', () => selectServer(v.id)])];
    const o = sheet('Jump to', '<input class="field" type="text" placeholder="Where to?" aria-label="Jump to"><div class="ou-jump"></div>');
    const input = $('input', o), list = $('.ou-jump', o);
    let found = [], at = 0;
    const paint = () => { $$('button', list).forEach((b, i) => b.classList.toggle('on', i === at)); list.children[at]?.scrollIntoView({ block: 'nearest' }); };
    const pick = i => { const item = found[i]; if (item) { shut(); item[3](); } };
    const filter = () => {
      const q = input.value.trim().toLowerCase();
      found = items.filter(i => String(i[1] || '').toLowerCase().includes(q)).slice(0, 30); at = 0;
      list.replaceChildren(...found.map(([ic, name, kind], i) => {
        const b = el('button', '', `${icon(ic)}<span></span><small>${kind}</small>`); b.type = 'button';
        $('span', b).textContent = name; b.onclick = () => pick(i); return b;
      }));
      if (!found.length) list.textContent = 'Nothing found';
      paint(); draw();
    };
    input.oninput = filter;
    input.onkeydown = e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (found.length) at = (at + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % found.length; paint(); }
      else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); pick(at); }
    };
    filter(); input.focus();
  };
  const step = dir => {
    const rows = $$('#channelList :is(.channel, .dm-channel)'); if (!rows.length) return;
    const now = rows.findIndex(r => r.classList.contains('active'));
    rows[now < 0 ? 0 : (now + dir + rows.length) % rows.length].click();
  };
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { shut(); return; }
    if (!appState()?.me || $('#app').classList.contains('hidden')) return;
    const primary = mac ? e.metaKey : e.ctrlKey, key = e.key.toLowerCase();
    const typing = e.target.closest?.('input, textarea, select, [contenteditable="true"]');
    let run = null;
    if (e.altKey && !primary && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) run = () => step(e.key === 'ArrowDown' ? 1 : -1);
    else if (primary && !e.altKey && e.key === '/') run = help;
    else if (primary && !e.altKey && !e.shiftKey) run = { k: jump, b: () => setCollapsed(!document.body.classList.contains('ou-collapsed')), ',': () => $('#settingsBtn').click() }[key];
    else if (primary && !e.altKey) run = { e: () => $('#emojiButton:not(:disabled)')?.click(), u: () => $('#attachmentButton:not(:disabled)')?.click() }[key];
    else if (e.key === '?' && !typing) run = help;
    if (!run) return;
    e.preventDefault(); run();
  });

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
      b.append(el('i', 'ou-dot ' + key), el('span', '', STATUS[key])); b.onclick = e => { e.stopPropagation(); saveStatus(key); }; box.append(b);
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

    function chrome() {
    const s = appState(); if (!s?.me) return;
    document.body.classList.toggle('ou-blank', s.mode === 'home' && s.homeView === 'blank');
    // Only one entry of the home list is ever selected.
    if (s.mode === 'home' && ['plus', 'mailbox', 'blank', 'feed', 'requests'].includes(s.homeView)) {
      const friends = $$('#channelList button.channel').find(b => b.classList.contains('active') && b.textContent.trim() === 'Friends');
      friends?.classList.remove('active');
    }
    strips();
    $$('.r1863-plus-nav-icon').forEach(n => { if (!n.childElementCount) n.innerHTML = icon('star'); });
    const me = $('#ouMe');
    const source = $('#meAvatar');
    // Drawn by the client itself, so photos, initials and decorations all land in the right place.
    const faceKey = [s.me.avatar_url, s.me.display_name || s.me.username, s.me.equipped_decoration, s.me.equipped_avatar_decoration].join('|');
    if (me && me.dataset.src !== faceKey) {
      me.dataset.src = faceKey;
      let face = $(':scope > .avatar', me); if (!face) { face = el('span', 'avatar'); me.prepend(face); }
      setAvatar(face, s.me);
    }
    if (me && !$('.ou-own-dot', me)) { const d = dot(ownStatus()); d.classList.add('ou-own-dot'); me.append(d); loadStatus(); }
    const meCard = $('.me-bar.ou-me-card');
    if (meCard && !$('.ou-status-pick', meCard)) meCard.append(statusPicker());
    serverBtn?.classList.toggle('hidden', !(s.mode === 'server' && s.serverId));
    const head = $('#serverName');
    if (head && s.mode !== 'server' && /^(Friends & DMs|Direct Messages)$/.test(head.textContent)) head.textContent = 'Hi, ' + (s.me.display_name || s.me.username);
    for (const [nav, who] of [['#settingsOverlay .settings-nav', () => [s.me.display_name || s.me.username, '@' + (s.me.username || ''), source?.innerHTML]],
                              ['#serverSettingsNav', () => { const g = s.servers?.find(x => x.id === s.serverId) || {}; return [g.name || 'Server', 'Server settings', (g.name || 'S').slice(0, 1)]; }]]) {
      const n = $(nav); if (!n || $('.r195-settings-profile', n)) { if (n) { $('.ou-who', n)?.remove(); $('.ou-search', n)?.remove(); } continue; }
      let w = $('.ou-who', n);
      if (!w) {
        w = el('div', 'ou-who', '<div class="avatar"></div><div><strong></strong><small></small></div>');
        const find = el('input', 'field ou-search'); find.type = 'search'; find.placeholder = 'Search settings'; find.setAttribute('aria-label', 'Search settings');
        find.oninput = () => { const q = find.value.trim().toLowerCase(); $$(':scope > button', n).forEach(b => b.style.setProperty('display', b.textContent.toLowerCase().includes(q) ? '' : 'none', q && !b.textContent.toLowerCase().includes(q) ? 'important' : '')); $$('.settings-nav-label', n).forEach(l => l.style.display = q ? 'none' : ''); };
        n.prepend(w, find);
      }
      const [name, sub, pic] = who();
      const strong = $('strong', w), small = $('small', w), av = $('.avatar', w);
      if (strong.textContent !== name) strong.textContent = name;
      if (small.textContent !== sub) small.textContent = sub;
      if (av.dataset.src !== (pic || '')) { av.dataset.src = pic || ''; av.innerHTML = pic || ''; }
    }
  }
  function blankHome() {
    const s = appState(); if (!s) return;
    s.mode = 'home'; s.dmId = null; s.homeView = 'blank';
    $('#channelName').textContent = 'Home'; $('#channelKindIcon').innerHTML = icon('house');
    $('#messages').innerHTML = `<div class="ou-empty">${icon('message-circle')}<span>Nothing here, select a chat!</span></div>`;
    try { setComposerAccess({ show:false }); renderDmSidebar(); } catch {}
    draw();
  }
  try {
    const home = renderHome;
    renderHome = function () { if (appState()?.homeView === 'blank') return; return home.apply(this, arguments); };
    const homeBtn = $('#homeBtn'), click = homeBtn.onclick;
    homeBtn.onclick = function (e) { if (appState()?.homeView === 'blank') appState().homeView = ''; click?.call(this, e); blankHome(); };
  } catch {}

  /* ---------- Profile card: lives behind the rail avatar, opens on hover ---------- */
  const card = $('.channel-panel .me-bar');
  if (card && rail) {
    const me = $('#ouMe'), wide = matchMedia('(min-width:821px)'), panel = card.parentNode, next = card.nextSibling;
    let timer = 0;
    const show = () => {
      if (!wide.matches) return;
      clearTimeout(timer);
      const r = me.getBoundingClientRect();
      card.style.left = (r.left - 10) + 'px'; card.style.bottom = (innerHeight - r.bottom - 10) + 'px';
      card.classList.add('ou-open');
    };
    const hide = () => { clearTimeout(timer); timer = setTimeout(() => { if (!card.contains(document.activeElement) || !card.matches(':hover')) card.classList.remove('ou-open'); }, 180); };
    // The element is moved, not copied, so its own click handlers keep working.
    const place = () => {
      card.classList.remove('ou-open');
      card.classList.toggle('ou-me-card', wide.matches);
      if (wide.matches) $('#app').append(card); else panel.insertBefore(card, next);
    };
    for (const n of [me, card]) { n.addEventListener('mouseenter', show); n.addEventListener('mouseleave', hide); n.addEventListener('focusin', show); n.addEventListener('focusout', hide); }
    document.addEventListener('keydown', e => { if (e.key === 'Escape') card.classList.remove('ou-open'); });
    card.addEventListener('click', () => card.classList.remove('ou-open'));
    me.removeAttribute('title');
    wide.addEventListener('change', place); place();
  }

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

  /* ---------- Right-click menus ---------- */
  const MENUS = '.channel-context-menu, .server-context-menu, .message-more-menu, .user-context-menu';
  const tidyMenu = menu => {
    // Every row gets an icon, and long names end in dots.
    buttonIcons();
    let moving = false;
    for (const node of menu.children) {
      if (node.matches('.menu-label')) moving = /move to category/i.test(node.textContent);
      else if (node.matches('.menu-separator')) moving = false;
      if (node.tagName !== 'BUTTON') continue;
      if (/^webhooks$/i.test(node.textContent.trim())) {
        // Added late, so it lands among the categories; it belongs with the channel's own options.
        if (!$('svg, i', node)) { node.innerHTML = icon('webhook'); node.append('Webhooks'); node.dataset.ouDone = 'Webhooks'; }
        const line = $('.menu-separator', menu); if (moving && line) { line.before(node); return tidyMenu(menu); }
        continue;
      }
      if (moving && !$('svg, i', node)) {
        const name = node.textContent.trim(), chosen = name.startsWith('Selected — ');
        node.innerHTML = icon(chosen ? 'check' : 'folder'); node.append(name.replace('Selected — ', '')); node.dataset.ouDone = node.textContent;
      }
      for (const part of [...node.childNodes]) if (part.nodeType === 3 && part.data.trim()) { const text = el('span', 'ou-menu-text'); text.textContent = part.data.trim(); part.replaceWith(text); }
    }
    // Other parts of the app add rows after the menu was placed, so keep all of it in the window.
    const r = menu.getBoundingClientRect(), top = parseFloat(menu.style.top);
    if (menu.offsetHeight && r.top + menu.offsetHeight > innerHeight - 8 && !Number.isNaN(top)) menu.style.top = Math.max(8, top - (r.top + menu.offsetHeight - innerHeight + 8)) + 'px';
    draw();
  };
  new MutationObserver(records => {
    for (const r of records) for (const menu of r.addedNodes) {
      if (menu.nodeType !== 1 || !menu.matches(MENUS)) continue;
      const rows = new MutationObserver(() => tidyMenu(menu)); rows.observe(menu, { childList: true });
      requestAnimationFrame(() => menu.isConnected && tidyMenu(menu));
    }
  }).observe(document.body, { childList: true });

  /* ---------- Chat: pictures that load above the view must not push it down ---------- */
  const feed = $('#messages');
  if (feed && 'ResizeObserver' in window) {
    const heights = new WeakMap();
    const sizes = new ResizeObserver(entries => {
      const top = feed.getBoundingClientRect().top; let shift = 0;
      for (const { target } of entries) {
        if (!target.isConnected) continue;
        const now = target.offsetHeight, was = heights.get(target); heights.set(target, now);
        if (was === undefined || was === now) continue;
        if (target.getBoundingClientRect().top + was <= top) shift += now - was;
      }
      if (shift) feed.scrollTop += shift;
    });
    const watchRow = row => { if (row.matches?.('.message')) sizes.observe(row); };
    [...feed.children].forEach(watchRow);
    new MutationObserver(records => records.forEach(r => { r.addedNodes.forEach(watchRow); r.removedNodes.forEach(n => { if (n.nodeType === 1 && !n.isConnected) { sizes.unobserve(n); heights.delete(n); } }); })).observe(feed, { childList: true });
  }

  /* ---------- Profile editor: every section is on one page, so let each prepare itself ---------- */
  document.addEventListener('click', e => {
    if (!e.target.closest?.('[data-settings-page="profilePage"], #settingsBtn')) return;
    setTimeout(() => { $('#r125EditorNav [data-r125-panel="background"]')?.click(); $('#r125EditorNav [data-r125-panel="identity"]')?.click(); }, 120);
  });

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

  // Windows grow out of whatever was clicked to open them.
  let origin = null;
  document.addEventListener('pointerdown', e => { const t = e.target.closest?.('button, summary, [role="button"], .avatar, .member, a'); if (t) origin = { box: t.getBoundingClientRect(), at: Date.now() }; }, true);
  const grow = overlay => {
    const win = overlay.firstElementChild;
    if (!win || !origin || Date.now() - origin.at > 700 || still.matches) return;
    const r = win.getBoundingClientRect(); if (!r.width || r.width >= innerWidth - 4) return;
    const dx = origin.box.left + origin.box.width / 2 - (r.left + r.width / 2), dy = origin.box.top + origin.box.height / 2 - (r.top + r.height / 2);
    win.animate([{ opacity: 0, transform: `translate(${dx}px, ${dy}px) scale(.16)`, borderRadius: '60px' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2,.85,.25,1)' });
  };
  for (const overlay of $$('.overlay')) {
    let was = overlay.classList.contains('hidden');
    new MutationObserver(() => { const hidden = overlay.classList.contains('hidden'); if (was && !hidden) grow(overlay); was = hidden; }).observe(overlay, { attributes: true, attributeFilter: ['class'] });
  }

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


  /* ---------- One observer keeps all of the above applied ---------- */
  let queued = false, lastView = '', landed = false, opened = false, promptQueued = false;
  function tick() {
    queued = false; loadStatus();
    navIcons(); buttonIcons(); chrome();
    const s = appState(), app = $('#app');
    if (s?.me && !app.classList.contains('hidden')) {
      // The first signed-in view is the quiet home screen, unless a link led somewhere.
      if (!landed && s.mode === 'home' && !s.homeView && location.pathname === '/index.html' && !location.search && $('#messages .friend-tabs')) { landed = true; blankHome(); }
      const view = `${s.mode}|${s.serverId}|${s.channelId}|${s.dmId}|${s.homeView}`;
      if (view !== lastView) {
        const serverChanged = view.split('|')[1] !== lastView.split('|')[1] || view.split('|')[0] !== lastView.split('|')[0];
        lastView = view;
        for (const n of [$('#messages'), serverChanged && $('#channelList')]) if (n) { n.classList.remove('ou-enter'); void n.offsetWidth; n.classList.add('ou-enter'); }
      }
      if (!promptQueued) { promptQueued = true; setTimeout(() => { promptQueued = false; prompt(); }, 600); }
      if (!opened) { opened = true; app.classList.add('ou-boot'); setTimeout(() => app.classList.remove('ou-boot'), 1000); }
    }
    quietIcons(); if (document.querySelector('i[data-lucide]')) draw();
  }
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(tick); } };
  new MutationObserver(records => {
    // Ignore changes that happen only inside message bodies.
    if (records.every(r => r.target.closest?.('.message'))) return;
    queue();
  }).observe(document.body, { childList:true, subtree:true, attributes:true, attributeFilter:['class'] });
  queue();
})();
