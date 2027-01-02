/* Discover: a page for finding servers, shared by desktop and mobile. On desktop it opens beside the
   server list; on phones it fills the screen. Topics come from the tags that servers choose themselves. */
(() => {
  'use strict';
  const start = () => {
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const icon = name => { const i = el('i', 'lucide-ui-icon'); i.dataset.lucide = name; i.setAttribute('aria-hidden', 'true'); return i; };
  const phone = document.documentElement.dataset.orbyteClient === 'mobile';
  const page = $('#discoveryOverlay'), opener = $('#discoveryBtn'), search = $('#discoverySearch'), list = $('#discoveryResults'), topics = $('#discoveryTopics'), head = $('#discoveryHeading');
  if (!page || !opener || !list) return;
  const say = text => { try { return OrbyteI18n.translate(text) || text; } catch { return text; } };
  const draw = () => window.lucide?.createIcons?.();
  const isOpen = () => !page.classList.contains('hidden');

  let servers = [], topic = '', order = 'members', turn = 0, timer = 0, loaded = 0, asked = '';
  const topicsOf = s => [...new Set((Array.isArray(s.tags) ? s.tags : []).map(t => String(t).trim().toLowerCase()).filter(Boolean))];
  const SHADES = ['#33415f', '#433a5c', '#593a4b', '#5b4231', '#35503e', '#2d4f56', '#45464d'];
  const shade = id => { let n = 0; for (const c of String(id)) n = n * 31 + c.charCodeAt(0) >>> 0; return SHADES[n % SHADES.length]; };
  const url = v => { const u = v ? mediaUrl(v) : ''; return /^(https?:|blob:|data:image\/|\/)/i.test(u) ? u : ''; };
  const initials = s => String(s.name || '?').trim().split(/\s+/).map(w => [...w][0]).join('').slice(0, 2).toUpperCase();
  const picture = (cls, src, fallback) => { const box = el('span', cls); if (src) { const img = el('img'); img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; img.src = src; img.onerror = () => { img.remove(); if (fallback) box.textContent = fallback; }; box.append(img); } else if (fallback) box.textContent = fallback; return box; };
  const count = n => Number(n || 0).toLocaleString();

  /* ---------- One server ---------- */
  function card(s, lead) {
    const box = el('article', 'dc-card' + (lead ? ' dc-lead' : '')), art = url(s.banner_url), face = url(s.icon_url); box.style.setProperty('--shade', shade(s.id));
    // Without a banner the cover is the server's own icon, cropped large.
    const cover = picture('dc-cover' + (art ? '' : ' dc-crop'), art || face, art || face ? '' : initials(s)); cover.setAttribute('aria-hidden', 'true');
    const icon_ = picture('dc-icon', face, initials(s)); icon_.setAttribute('aria-hidden', 'true');
    const body = el('div', 'dc-body'), name = el('h3', '', s.name || 'Server'), about = el('p', 'dc-about', s.description || ''), foot = el('div', 'dc-foot'), meta = el('span', 'dc-meta');
    name.dataset.i18nSkip = about.dataset.i18nSkip = '';
    const members = Number(s.member_count || 0), online = Number(s.online_count || 0);
    meta.append(el('span', '', members === 1 ? '1 member' : `${count(members)} members`)); if (online) meta.append(el('span', 'dc-online', `${count(online)} online`));
    const tags = el('div', 'dc-tags'); tags.dataset.i18nSkip = '';
    for (const t of topicsOf(s).slice(0, lead ? 5 : 3)) { const b = el('button', '', t); b.type = 'button'; b.onclick = () => pick(t); tags.append(b); }
    const go = el('button', 'btn dc-go'); go.type = 'button';
    const paint = () => { go.textContent = s.joined ? 'View' : 'Join'; go.classList.toggle('secondary', !!s.joined); go.setAttribute('aria-label', `${say(s.joined ? 'View' : 'Join')}: ${s.name}`); }; paint();
    go.onclick = async () => {
      if (s.joined) { close(); await selectServer(s.id); return; }
      go.disabled = true;
      try { await join(s); s.joined = true; paint(); }
      catch (error) { if (error?.message) toast(error.message); }
      go.disabled = false;
    };
    foot.append(meta, go); body.append(icon_, name); if (s.description) body.append(about); if (tags.childElementCount) body.append(tags); body.append(foot); box.append(cover, body); return box;
  }
  async function join(s) {
    const captcha_token = await requestCaptcha('join_server', `Join ${s.name}`);
    await api(`/api/discovery/${encodeURIComponent(s.id)}/join`, { method: 'POST', body: { captcha_token } });
    await refreshSocial(); toast(`Joined ${s.name}`); announceSync('discovery-join');
  }

  /* ---------- Topics and results ---------- */
  function pick(t) { topic = topic === t ? '' : t; paint(); page.scrollTo?.({ top: 0 }); list.parentElement.scrollTo({ top: 0 }); }
  function paintTopics() {
    const tally = new Map(); for (const s of servers) for (const t of topicsOf(s)) tally.set(t, (tally.get(t) || 0) + 1);
    const top = [...tally].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 14); if (topic && !top.some(([t]) => t === topic)) topic = '';
    topics.replaceChildren(...[['', servers.length], ...top].map(([t, n]) => { const b = el('button'), label = el('span', '', t || 'All servers'); if (t) label.dataset.i18nSkip = ''; b.type = 'button'; b.append(label, el('small', '', count(n))); b.setAttribute('aria-pressed', String(t === topic)); b.onclick = () => { topic = t; paint(); list.parentElement.scrollTo({ top: 0 }); }; return b; }));
    topics.parentElement.hidden = !top.length;
  }
  const note = (title, text, action, run) => { const box = el('div', 'dc-note'); box.append(el('h3', '', title), el('p', '', text)); if (action) { const b = el('button', 'btn secondary', action); b.type = 'button'; b.onclick = run; box.append(b); } return box; };
  function paint() {
    paintTopics();
    const shown = servers.filter(s => !topic || topicsOf(s).includes(topic)).sort((a, b) => order === 'name' ? String(a.name).localeCompare(String(b.name)) : Number(b.member_count || 0) - Number(a.member_count || 0));
    head.textContent = topic || (asked ? 'Results' : 'All servers'); topic ? head.dataset.i18nSkip = '' : delete head.dataset.i18nSkip;
    page.classList.remove('dc-busy');
    if (!shown.length) { list.replaceChildren(asked ? note('No servers found', 'Try a shorter or different word.', 'Clear search', () => { search.value = ''; load(''); search.focus(); }) : note('No servers here yet', 'A server shows up here once it has five members and its owner turns on Discovery.')); return; }
    // The biggest server leads, and only when there is enough below it to browse.
    const lead = !topic && !asked && order === 'members' && shown.length > 3 && shown[0].description ? shown[0] : null;
    list.replaceChildren(...shown.map(s => card(s, s === lead))); draw();
  }
  function wait() { page.classList.add('dc-busy'); list.replaceChildren(...Array.from({ length: 6 }, () => { const s = el('div', 'dc-card dc-ghost'); s.append(el('span', 'dc-cover'), el('div', 'dc-body')); s.setAttribute('aria-hidden', 'true'); return s; })); }
  async function load(query, quiet) {
    const mine = ++turn; asked = query; if (!quiet) wait();
    try { const data = await api(`/api/discovery?query=${encodeURIComponent(query)}`); if (mine !== turn) return; servers = data.servers || []; loaded = query ? 0 : Date.now(); paint(); }
    catch (error) { if (mine !== turn || quiet) return; page.classList.remove('dc-busy'); list.replaceChildren(note('Could not load servers', error.message || 'Check your connection and try again.', 'Try again', () => load(query))); }
  }
  window.loadDiscovery = (query = '') => load(query);

  /* ---------- Opening and closing ---------- */
  const fit = () => { if (!phone && isOpen()) { const rail = $('.guild-rail')?.getBoundingClientRect(); page.style.left = Math.max(0, Math.round(rail?.right || 0)) + 'px'; } };
  function open() {
    if (isOpen()) return close();
    page.classList.remove('hidden'); opener.classList.add('active'); opener.setAttribute('aria-pressed', 'true'); fit(); draw(); search.value = ''; topic = '';
    // A list seen in the last minute is shown at once and refreshed behind it.
    if (loaded && Date.now() - loaded < 60000) { asked = ''; paint(); load('', true); } else load('');
    if (!phone) search.focus({ preventScroll: true });
  }
  function close() { page.classList.add('hidden'); }
  new MutationObserver(() => { document.body.classList.toggle('dc-open', isOpen()); if (!isOpen()) { opener.classList.remove('active'); opener.setAttribute('aria-pressed', 'false'); turn++; clearTimeout(timer); } }).observe(page, { attributes: true, attributeFilter: ['class'] });
  addEventListener('resize', fit);
  opener.onclick = open; opener.setAttribute('aria-label', 'Discover servers');
  for (const b of page.querySelectorAll('[data-close]')) b.onclick = close;
  search.oninput = () => { clearTimeout(timer); timer = setTimeout(() => load(search.value.trim()), 250); };
  search.onkeydown = e => { if (e.key === 'Enter') { clearTimeout(timer); load(search.value.trim()); } };
  $('#discoveryOrder').onchange = e => { order = e.target.value; paint(); };
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && isOpen() && !$('.orbyte-captcha-overlay')) { if (search.value) { search.value = ''; load(''); } else close(); } });
  // Choosing a server or Home in the list beside it leaves this page.
  $('.guild-rail')?.addEventListener('click', e => { const b = e.target.closest('button'); if (b && b !== opener && isOpen()) close(); });
  };
  if (document.documentElement.dataset.orbyteClient === 'mobile' && !window.__orbyteStableAssetsReady) window.addEventListener('orbyte:assets-ready', () => setTimeout(start, 40), { once: true });
  else start();
})();
