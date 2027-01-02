'use strict';
// Pure helpers, kept apart from Electron so they can be tested with plain Node.

const ID = /^[A-Za-z0-9_-]{1,128}$/;

/** orbyte://dm/ID, channel/ID, user/ID, post/ID, invite/CODE -> a path on the web client, or null. */
function pathFromLink(link) {
  let url;
  try { url = new URL(String(link)); } catch { return null; }
  if (url.protocol !== 'orbyte:') return null;
  const [kind, id, ...rest] = `${url.hostname}${url.pathname}`.split('/').filter(Boolean);
  if (!kind) return '/';
  if (rest.length || (id && !ID.test(id))) return null;
  if (!id) return { friends: '/friends', settings: '/settings' }[kind] || null;
  return { dm: `/dms/${id}`, channel: `/channels/${id}`, user: `/users/${id}`, post: `/#post-${id}`, invite: `/i/${id}`, i: `/i/${id}` }[kind] || null;
}

/** A same-site path from a notification, or "/" if it points anywhere else. */
function safePath(value, origin) {
  try {
    const url = new URL(String(value || '/'), origin);
    return url.origin === origin ? url.pathname + url.search + url.hash : '/';
  } catch { return '/'; }
}

/** Only these may leave the app, and they open in the person's own browser or mail app. */
function isExternal(value) {
  try { return ['https:', 'http:', 'mailto:'].includes(new URL(String(value)).protocol); } catch { return false; }
}

/** Title bar colours from a BGRA pixel. Null while the page has not painted yet. */
function barColors(pixels) {
  if (!pixels || pixels.length < 4 || pixels[3] < 250) return null;
  const [blue, green, red] = pixels;
  const light = (red * 299 + green * 587 + blue * 114) / 1000 > 140;
  return { background: '#' + [red, green, blue].map(part => part.toString(16).padStart(2, '0')).join(''), text: light ? '#3a3a3c' : '#c7c7cc' };
}

function parseMacApps(stdout) {
  const list = JSON.parse(stdout);
  return (Array.isArray(list) ? list : []).filter(app => app && app.id && app.name).slice(0, 100)
    .map(app => ({ id: String(app.id), name: String(app.name), path: String(app.path || ''), process: String(app.process || '') }));
}

function parseWindowsApps(stdout) {
  const text = String(stdout).replace(/^\uFEFF/, '').trim();
  if (!text) return [];
  const raw = JSON.parse(text), seen = new Set(), apps = [];
  for (const item of Array.isArray(raw) ? raw : [raw]) {
    const exe = String(item?.ProcessName || '');
    if (!exe || seen.has(exe.toLowerCase())) continue;
    seen.add(exe.toLowerCase());
    apps.push({ id: exe, name: String(item.Description || exe).trim() || exe, path: String(item.Path || ''), process: exe });
  }
  return apps.slice(0, 100);
}

/** 1.10.0 is newer than 1.9.2. */
function isNewer(candidate, current) {
  const parts = value => String(value).split('-')[0].split('.').map(Number);
  const a = parts(candidate), b = parts(current);
  for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  return false;
}

module.exports = { pathFromLink, safePath, isExternal, barColors, parseMacApps, parseWindowsApps, isNewer };
