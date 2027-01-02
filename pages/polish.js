/* First steps, and the small details that every page shares. Used by desktop and mobile. */
(() => {
  'use strict';
  const start = () => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const icon = name => { const i = el('i', 'lucide-ui-icon'); i.dataset.lucide = name; i.setAttribute('aria-hidden', 'true'); return i; };
  const st = () => { try { return state; } catch { return null; } };
  const later = fn => { let on = 0; return () => { if (on) return; on = 1; requestAnimationFrame(() => { on = 0; try { fn(); } catch {} }); }; };

  /* ---------- First steps: what to do while there is nobody to talk to ---------- */
  const STEPS = [
    ['user-plus', 'Add a friend', 'You need their username', () => $('#addFriendOverlay')?.classList.remove('hidden')],
    ['server', 'Create or join a server', 'Channels for a group, a class or a game', () => ($('#createServerBtn') || $('#discoveryBtn'))?.click()],
    ['compass', 'Browse servers', 'See which ones are open to everyone', () => $('#discoveryBtn')?.click()],
  ];
  function steps() {
    const s = st(); if (!s?.me) return;
    for (const box of $$('.friends-empty,.mobile-friends-list>.mobile-empty-state')) {
      if ((s.friends || []).length || !/^No friends/.test(box.dataset.source || box.textContent.trim()) && !box.querySelector('.friends-empty-icon')) continue;
      box.replaceChildren(); box.className = 'pl-steps';
      const list = (s.servers || []).length ? [STEPS[0], STEPS[2]] : STEPS;
      for (const [name, title, text, run] of list) { const b = el('button'), copy = el('span'); b.type = 'button'; copy.append(el('strong', '', title), el('small', '', text)); b.append(icon(name), copy, icon('chevron-right')); b.onclick = run; box.append(b); }
      window.lucide?.createIcons?.();
    }
    invite(s);
  }

  /* ---------- An empty channel in your own server: bring someone in ---------- */
  function invite(s) {
    const server = (s.servers || []).find(x => x.id === s.serverId), list = $('#messages'), old = $('.pl-invite');
    const alone = s.mode === 'server' && server && (server.owner_id === s.me.id || server.member_role === 'owner') && !(s.messages || []).length && (s.members || []).length === 1;
    const host = alone && list && [...list.children].find(n => /welcome|channel-start/.test(n.className));
    if (!host) { old?.remove(); return; }
    if (old && host.contains(old)) return; old?.remove();
    const b = el('button', 'btn pl-invite'); b.type = 'button'; b.append(icon('link'), el('span', '', 'Copy invite link'));
    b.onclick = async () => {
      b.disabled = true;
      try {
        const r = await api(`/api/servers/${encodeURIComponent(server.id)}/invites`, { method: 'POST', body: { channel_id: s.channelId || null, custom_code: '', expires_hours: 168, max_uses: null } }), code = r?.code || r?.invite?.code;
        if (!code) throw new Error('Could not create an invite');
        const url = `${location.origin}/i/${encodeURIComponent(code)}`;
        try { await navigator.clipboard.writeText(url); toast('Link copied. It works for 7 days.'); } catch { await uiDialog?.({ title: 'Invite link', message: url, confirmText: 'Done' }); }
      } catch (error) { toast(error.message || 'Could not create an invite'); }
      b.disabled = false;
    };
    host.append(b); window.lucide?.createIcons?.();
  }

  /* ---------- Settings: show which page is open, and no title twice ---------- */
  function pages() {
    for (const [overlay, key] of [['#settingsOverlay', 'settingsPage'], ['#serverSettingsOverlay', 'serverPage']]) {
      const root = $(overlay); if (!root || root.classList.contains('hidden')) continue;
      const page = $$('.settings-page', root).find(p => !p.classList.contains('hidden') && !p.hidden);
      for (const b of $$('.settings-nav button', root)) { const id = b.dataset[key]; if (!id) continue; const on = !!page && id === page.id; if ((b.getAttribute('aria-current') === 'page') !== on) on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); }
    }
  }
  const tick = later(() => { steps(); pages(); });
  for (const id of ['#messages', '#channelList', '#memberList', '#mobileDmList']) { const n = $(id); if (n) new MutationObserver(tick).observe(n, { childList: true, subtree: id !== '#memberList' }); }
  for (const id of ['#settingsOverlay', '#serverSettingsOverlay']) { const n = $(id); if (n) new MutationObserver(tick).observe(n, { attributes: true, attributeFilter: ['class', 'hidden'], subtree: true }); }
  tick();
  };
  if (document.documentElement.dataset.orbyteClient === 'mobile' && !window.__orbyteStableAssetsReady) window.addEventListener('orbyte:assets-ready', () => setTimeout(start, 60), { once: true });
  else start();
})();
