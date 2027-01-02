/* Accent colour picker for the Orbyte glass look. Stored per browser. */
(() => {
  'use strict';
  const KEY = 'orbyte_accent';
  const ACCENTS = { blue:'#0068d6', violet:'#7a3fd1', pink:'#c2185b', orange:'#b85000', green:'#1f7a3a', graphite:'#5b5b63' };
  const root = document.documentElement;
  const read = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
  const apply = name => { if (ACCENTS[name]) root.dataset.accent = name; else delete root.dataset.accent; };
  apply(read());

  const grid = document.getElementById('themeGrid');
  if (!grid) return;
  const row = document.createElement('div');
  row.className = 'og-accents';
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', 'Accent color');
  row.innerHTML = '<span>Accent color</span>';
  const buttons = Object.entries(ACCENTS).map(([name, color]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.style.setProperty('--dot', color);
    b.title = name[0].toUpperCase() + name.slice(1);
    b.setAttribute('aria-label', b.title);
    b.onclick = () => {
      // Choosing the active colour again returns to the theme's own accent.
      const next = read() === name ? '' : name;
      try { localStorage.setItem(KEY, next); } catch {}
      apply(next);
      sync();
    };
    row.appendChild(b);
    return [name, b];
  });
  const sync = () => buttons.forEach(([name, b]) => b.setAttribute('aria-pressed', String(read() === name)));
  sync();
  grid.before(row);
})();
