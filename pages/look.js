/* Theme, accent and background in one place. The same controls fill Settings > Appearance and the
   sidebar that slides in from the left the first time someone signs in, so they see the app change beside it. */
(() => {
  'use strict';
  const root = document.documentElement, KEY = 'orbyte_accent';
  const ACCENTS = { blue: ['Blue', '#0068d6'], violet: ['Violet', '#7a3fd1'], pink: ['Pink', '#c2185b'], orange: ['Orange', '#b85000'], green: ['Green', '#1f7a3a'], graphite: ['Graphite', '#5b5b63'] };
  const accent = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
  const useAccent = name => { if (ACCENTS[name]) root.dataset.accent = name; else delete root.dataset.accent; };
  useAccent(accent());
  const el = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html) n.innerHTML = html; return n; };
  const panels = new Set();

  // A tiny Orbyte window drawn in the theme's own colours.
  const mini = t => `<span class="lk-mini" style="--a:${t.app};--s:${t.side};--t:${t.ink};--b:${t.brand}"><i></i><b><u></u><u></u><u></u></b><em><u></u><u></u><u></u></em></span>`;
  const LOOKS = { discord: ['Dark', { app: '#1c1c1e', side: '#2c2c31', ink: '#f5f5f7', brand: '#0068d6' }], oled: ['Black', { app: '#000', side: '#121214', ink: '#f5f5f7', brand: '#0068d6' }], light: ['Light', { app: '#fff', side: '#e4e7ed', ink: '#1d1d1f', brand: '#0068d6' }], year2027: ['2027', { app: '#11182c', side: '#24345a', ink: '#eef1ff', brand: '#8e8aff' }] };

  function controls() {
    const themes = window.OrbyteThemes, box = el('div', 'lk');
    const basics = el('div', 'lk-basics'), colours = el('div', 'lk-colours'), accents = el('div', 'lk-accents');
    for (const [id, [name, look]] of Object.entries(LOOKS)) { const b = el('button', '', `${mini(look)}<span>${name}</span>`); b.type = 'button'; b.dataset.theme = id; b.onclick = () => themes.use({ id }); basics.append(b); }
    for (const p of themes.presets) { const b = el('button', '', `<i style="background:linear-gradient(${p.angle}deg,${p.colors.join(',')})"></i><span>${p.name}</span>`); b.type = 'button'; b.dataset.preset = p.name; b.onclick = () => themes.use(p); colours.append(b); }
    for (const [id, [name, colour]] of [['', ['Theme default', 'var(--text)']], ...Object.entries(ACCENTS)]) { const b = el('button'); b.type = 'button'; b.dataset.accent = id; b.title = name; b.setAttribute('aria-label', name); b.style.setProperty('--dot', colour); b.onclick = () => { try { localStorage.setItem(KEY, id); } catch {} useAccent(id); sync(); }; accents.append(b); }
    for (const [title, node] of [['Theme', basics], ['Color themes', colours], ['Accent color', accents], ['Background', window.OrbyteBackground.picker()]]) { const s = el('section', '', `<h4>${title}</h4>`); node.setAttribute('role', node.getAttribute('role') || 'group'); node.setAttribute('aria-label', title); s.append(node); box.append(s); }
    panels.add(box); return box;
  }
  function sync() {
    const themes = window.OrbyteThemes; if (!themes) return;
    const now = themes.current();
    for (const box of panels) {
      if (!box.isConnected && box.dataset.was) { panels.delete(box); continue; }
      if (box.isConnected) box.dataset.was = '1';
      for (const b of box.querySelectorAll('[data-theme]')) b.setAttribute('aria-pressed', String(b.dataset.theme === now.id));
      for (const b of box.querySelectorAll('[data-preset]')) b.setAttribute('aria-pressed', String(now.id === 'custom' && b.dataset.preset === now.name));
      for (const b of box.querySelectorAll('[data-accent]')) b.setAttribute('aria-pressed', String(b.dataset.accent === accent()));
    }
  }

  let side = null;
  function close() { const old = side; if (!old) return; side = null; old.classList.remove('open'); document.body.classList.remove('lk-open'); setTimeout(() => old.remove(), 260); }
  function open(first = false) {
    if (side) return;
    if (first) try { if (localStorage.getItem('orbyte_look_done')) return; } catch {}
    side = el('aside', 'lk-side', `<header><div><h2>${first ? 'Make it yours' : 'Appearance'}</h2><p>${first ? 'Pick a look. Everything changes as you click, and you can come back to it in Settings.' : 'Changes show up right away.'}</p></div></header><div class="lk-scroll"></div><footer><button type="button" class="btn">Done</button></footer>`);
    side.setAttribute('aria-label', 'Appearance'); side.querySelector('.lk-scroll').append(controls()); side.querySelector('footer button').onclick = () => { try { localStorage.setItem('orbyte_look_done', '1'); } catch {} close(); };
    document.body.append(side); window.lucide?.createIcons?.(); sync();
    side.offsetWidth; side.classList.add('open'); document.body.classList.add('lk-open');
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && side) close(); });
  window.addEventListener('orbyte:theme', sync);

  function settings() {
    const grid = document.getElementById('themeGrid'); if (!grid) return;
    const box = controls(); grid.before(box); grid.hidden = true;
    const beside = el('button', 'btn secondary lk-beside', 'Preview beside the app'); beside.type = 'button'; beside.onclick = () => { document.getElementById('settingsOverlay').classList.add('hidden'); open(); }; box.prepend(beside);
    const own = document.getElementById('customThemeCard'); if (own) { const d = el('details', 'lk-own', '<summary>Make your own gradient</summary>'); own.before(d); d.append(own); own.querySelector('h3')?.remove(); }
    // Replaced by Background above.
    const old = document.getElementById('wallpaperPreview')?.closest('.wallpaper-card'); if (old) old.hidden = true;
    sync();
  }
  const sheet = document.getElementById('settingsOverlay'); if (sheet) new MutationObserver(() => { if (side && !sheet.classList.contains('hidden')) close(); }).observe(sheet, { attributes: true, attributeFilter: ['class'] });
  window.OrbyteLook = { open, close };
  let tries = 0; const wait = setInterval(() => { if (window.OrbyteThemes && window.OrbyteBackground) { clearInterval(wait); settings(); } else if (++tries > 150) clearInterval(wait); }, 120);
})();
