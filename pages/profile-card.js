/* Small profile card, shared by desktop (beside what you clicked) and mobile (a sheet from the bottom).
   Clicking the picture or the name in it opens the full profile. */
(() => {
  'use strict';
  const start = () => {
  if (typeof showProfile !== 'function') return;
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const icon = name => { const i = el('i', 'lucide-ui-icon'); i.dataset.lucide = name; i.setAttribute('aria-hidden', 'true'); return i; };
  const phone = document.documentElement.dataset.orbyteClient === 'mobile';
  const idOf = u => String((typeof u === 'object' ? u?.user_id || u?.id : u) || '');
  const url = v => { try { return v ? mediaUrl(v) : ''; } catch { return String(v || ''); } };
  const isMe = id => id === String(state.me?.id || '');
  const openFull = window.showProfile;
  // Other features wrap showProfile after this file; going through it again keeps them working.
  let whole = false;
  const full = who => { close(); whole = true; try { return window.showProfile(who); } finally { whole = false; } };
  const known = id => {
    if (isMe(id)) return state.me;
    for (const pool of [state.members, state.friends, state.dms, state.messages, state.friendRequests, state.sentFriendRequests, state.blockedUsers]) { const hit = (pool || []).find(x => idOf(x) === id); if (hit) return hit; }
    return null;
  };
  // Lists hold conversations and messages too, whose own ids, texts and colours do not belong to the person.
  const FIELDS = ['username', 'discriminator', 'display_name', 'avatar_url', 'about', 'badges', 'banner_color_1', 'banner_color_2', 'banner_image_url', 'profile_banner_url', 'banner_url', 'profile_gradient_angle', 'profile_theme_enabled', 'equipped_decoration', 'equipped_decoration_url', 'role', 'account_role', 'is_bot', 'is_ai', 'plus', 'server_tag', 'server_tag_badge', 'presence_status', 'custom_status', 'profile_status_text', 'roles', 'name_style', 'activity'];
  const person = (raw, id) => { const u = { id, user_id: id }; if (raw && typeof raw === 'object') for (const [k, v] of Object.entries(raw)) if (FIELDS.includes(k) || /decoration|name_style|banner|plus_/.test(k)) u[k] = v; return u; };

  let card = null, turn = 0;
  const cache = new Map();
  function close() {
    turn++; const old = card; card = null; if (!old) return;
    old.classList.add('closing'); setTimeout(() => old.remove(), phone ? 220 : 120);
  }

  const colour = (v, fallback) => /^#[0-9a-f]{6}$/i.test(String(v || '')) ? v : fallback;
  function paint(u, social) {
    const id = idOf(u), me = isMe(id), body = el('div', 'pc-body');
    card.replaceChildren();
    const themed = u.profile_theme_enabled == null || Number(u.profile_theme_enabled) !== 0;
    card.classList.toggle('themed', themed && !!(u.banner_color_1 || u.banner_color_2));
    card.style.setProperty('--p1', colour(u.banner_color_1, '#3d4a6b')); card.style.setProperty('--p2', colour(u.banner_color_2 || u.banner_color_1, '#2b2f3d'));
    const banner = el('div', 'pc-banner'), image = url(u.banner_image_url || u.profile_banner_url || u.banner_url);
    if (image) { const img = el('img'); img.alt = ''; img.src = image; img.onerror = () => img.remove(); banner.append(img); }
    const tools = el('div', 'pc-tools');
    if (!me) {
      const friend = u.relationship?.is_friend || (state.friends || []).some(f => idOf(f) === id), asked = u.relationship?.request_sent || (state.sentFriendRequests || []).some(f => idOf(f) === id);
      const b = el('button'); b.type = 'button'; b.title = friend ? 'Friends' : asked ? 'Friend request sent' : 'Add friend'; b.setAttribute('aria-label', b.title); b.append(icon(friend ? 'user-round-check' : asked ? 'clock' : 'user-round-plus')); b.disabled = friend || asked;
      b.onclick = async () => { b.disabled = true; try { await api('/api/friends/requests', { method: 'POST', body: { user_id: id } }); b.title = 'Friend request sent'; b.replaceChildren(icon('check')); window.lucide?.createIcons(); cache.delete(id); } catch (error) { b.disabled = false; toast(error.message); } };
      tools.append(b);
    }
    const more = el('button'); more.type = 'button'; more.title = 'Full profile'; more.setAttribute('aria-label', more.title); more.append(icon('maximize-2')); more.onclick = () => full(u); tools.append(more);

    const face = el('button', 'pc-face'); face.type = 'button'; face.setAttribute('aria-label', `Open ${u.display_name || u.username || 'this'} profile`);
    const avatar = el('span', 'avatar pc-avatar'); try { setAvatar(avatar, u); } catch { avatar.textContent = (u.display_name || u.username || '?')[0]; }
    let status = 'offline'; try { status = me ? localStorage.getItem('orbyte_presence_preference_v1') || 'online' : presenceStatus(u); } catch {}
    const dot = el('span', 'ou-dot pc-dot ' + status); if (me) dot.classList.add('ou-own-dot'); dot.title = { online: 'Online', idle: 'Idle', dnd: 'Do not disturb', invisible: 'Invisible' }[status] || 'Offline';
    face.append(avatar, dot); face.onclick = () => full(u);
    const head = el('div', 'pc-head'); head.append(face);
    const note = String(u.profile_status_text || u.custom_status || '').trim(); if (note) { const bubble = el('div', 'pc-bubble', note); bubble.dataset.i18nSkip = ''; head.append(bubble); }

    const name = el('button', 'pc-name'); name.type = 'button'; name.dataset.i18nSkip = ''; const label = el('strong', '', u.display_name || u.username || 'User'); name.append(label); name.onclick = () => full(u);
    try { window.orbyteR127ApplyNameStyle?.(label, u); } catch {}
    const line = el('div', 'pc-line'); line.dataset.i18nSkip = ''; let handle = '@' + (u.username || 'user'); try { handle = formatOrbyteUsername(u); } catch {} line.append(el('span', '', handle)); if (u.pronouns) line.append(el('span', 'pc-pro', u.pronouns));
    if (u.is_bot) line.append(el('span', 'bot-badge', 'BOT'));
    if (u.server_tag) line.append(el('span', 'pc-tag', [u.server_tag_badge, u.server_tag].filter(Boolean).join(' ')));
    body.append(head, name, line);
    try { const badges = renderBadges(u); if (badges?.childElementCount) { badges.classList.add('pc-badges'); body.append(badges); } } catch {}

    const friends = social?.mutual_friends || [], servers = social?.mutual_servers || [];
    if (!me && (friends.length || servers.length)) {
      const row = el('button', 'pc-mutual'); row.type = 'button'; row.onclick = () => full(u);
      const faces = el('span', 'pc-faces'); for (const f of friends.slice(0, 3)) { const a = el('span', 'avatar'); try { setAvatar(a, f); } catch {} faces.append(a); } if (friends.length) row.append(faces);
      if (friends.length) row.append(el('span', '', friends.length === 1 ? '1 mutual friend' : `${friends.length} mutual friends`));
      if (servers.length) row.append(el('span', '', servers.length === 1 ? '1 mutual server' : `${servers.length} mutual servers`));
      body.append(row);
    }
    const about = String(u.about || '').trim(); if (about) { const p = el('div', 'pc-about'); p.dataset.i18nSkip = ''; if (window.orbyteRichTextHtml) p.innerHTML = window.orbyteRichTextHtml(about); else p.textContent = about; body.append(p); }
    const game = u.activity?.name || u.activity?.activity_name || (typeof u.activity === 'string' ? u.activity : ''); if (game) { const a = el('div', 'pc-activity'); a.append(icon('gamepad-2'), el('span', '', game)); a.lastChild.dataset.i18nSkip = ''; body.append(a); }
    const member = (state.members || []).find(m => idOf(m) === id), roles = state.mode === 'server' ? (u.roles || member?.roles || []).filter(r => r && typeof r === 'object' && r.name && r.name !== '@everyone') : [];
    if (roles.length) { const list = el('div', 'pc-roles'); list.dataset.i18nSkip = ''; for (const r of roles.slice(0, 4)) { const chip = el('span'); const c = el('i'); c.style.background = r.color || '#99aab5'; chip.append(c, r.name); list.append(chip); } if (roles.length > 4) list.append(el('span', '', `+${roles.length - 4}`)); body.append(list); }

    if (me) {
      const row = el('div', 'pc-actions'), edit = el('button', 'btn', 'Edit profile'); edit.type = 'button'; edit.onclick = () => { close(); openSettingsPage('profilePage'); }; row.append(edit); body.append(row);
    } else if (!['usr_orbyte_system'].includes(id)) {
      const form = el('form', 'pc-send'), input = el('input'); input.type = 'text'; input.maxLength = 2000; input.autocomplete = 'off'; input.enterKeyHint = 'send'; input.placeholder = `Message ${u.display_name || u.username || ''}`.trim(); input.setAttribute('aria-label', input.placeholder);
      const go = el('button'); go.type = 'submit'; go.title = 'Send'; go.setAttribute('aria-label', 'Send'); go.append(icon('send')); form.append(input, go);
      form.onsubmit = async e => {
        e.preventDefault(); const text = input.value.trim(); go.disabled = true;
        try {
          const made = await api('/api/dms', { method: 'POST', body: { user_id: id } }), dm = made.conversation_id;
          if (text) await api(`/api/dms/${encodeURIComponent(dm)}/messages`, { method: 'POST', body: { content: text } });
          close(); await refreshSocial?.();
          if (!state.dms.some(d => d.id === dm)) state.dms.unshift({ id: dm, user_id: id, username: u.username, discriminator: u.discriminator, display_name: u.display_name, avatar_url: u.avatar_url || '', message_count: 0, unread_count: 0, updated_at: Date.now(), last_message: '' });
          await selectDm(dm);
        } catch (error) { go.disabled = false; toast(error.message); }
      };
      body.append(form);
    }
    card.append(banner, tools, body); window.lucide?.createIcons?.(); decorate(id, avatar);
  }
  async function decorate(id, avatar) {
    const shop = window.OrbyteProfileFeatures, holder = card; if (!shop?.loadLoadouts) return;
    await shop.loadLoadouts([id]).catch(() => {}); if (holder !== card) return;
    shop.applyProfileEffect(card, id); shop.applyAvatarProduct(avatar, id);
  }
  function settle(at) {
    if (phone || !card) return;
    const w = card.offsetWidth, h = card.offsetHeight, gap = 12;
    let x = at.right + gap; if (x + w > innerWidth - gap) x = at.left - w - gap; if (x < gap) x = Math.max(gap, Math.min(at.left, innerWidth - w - gap));
    card.style.left = x + 'px'; card.style.top = Math.max(gap + 24, Math.min(at.top, innerHeight - h - gap - 16)) + 'px';
  }
  async function open(who, at) {
    const id = idOf(who); if (!id) return openFull.call(window, who);
    close(); const mine = ++turn, kept = cache.get(id), seed = person(typeof who === 'object' ? { ...known(id), ...who } : known(id), id);
    card = el('section', 'profile-mini'); card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', 'Profile');
    const u = kept ? { ...seed, ...kept.user } : seed; paint(u, kept?.social); document.body.append(card); settle(at);
    if (phone) { const shade = el('div', 'pc-shade'); shade.onclick = close; document.body.append(shade); const mineCard = card; new MutationObserver((_, o) => { if (!mineCard.isConnected || mineCard.classList.contains('closing')) { shade.remove(); o.disconnect(); } }).observe(document.body, { childList: true, subtree: false, attributes: false }); const gone = setInterval(() => { if (card !== mineCard) { shade.remove(); clearInterval(gone); } }, 120); drag(card); }
    if (kept && Date.now() - kept.at < 30000) return;
    const query = state.mode === 'server' && state.serverId ? `?server_id=${encodeURIComponent(state.serverId)}` : '';
    const [profile, social] = await Promise.all([api(`/api/users/${encodeURIComponent(id)}/profile${query}`).catch(() => null), isMe(id) ? null : api(`/api/users/${encodeURIComponent(id)}/social`).catch(() => null)]);
    if (!profile) return; cache.set(id, { user: profile.user, social, at: Date.now() }); if (cache.size > 60) cache.delete(cache.keys().next().value);
    // Leave the card alone while someone is writing in it.
    if (mine !== turn || !card || $('.pc-send input', card)?.value) return;
    const typing = document.activeElement === $('.pc-send input', card); paint({ ...seed, ...profile.user, id, user_id: id }, social); if (typing) $('.pc-send input', card)?.focus(); settle(at);
  }
  // Swipe the sheet down to close it.
  function drag(sheet) {
    let from = null;
    sheet.addEventListener('touchstart', e => { from = sheet.scrollTop <= 0 && !e.target.closest('input') ? e.touches[0].clientY : null; }, { passive: true });
    sheet.addEventListener('touchmove', e => { if (from == null) return; const d = e.touches[0].clientY - from; sheet.style.transform = d > 0 ? `translateY(${d}px)` : ''; }, { passive: true });
    sheet.addEventListener('touchend', e => { if (from == null) return; const d = e.changedTouches[0].clientY - from; sheet.style.transform = ''; if (d > 90) close(); });
  }

  // Anything a person taps opens the small card. Menus that say "View profile", and links, open the full one.
  let tap = null;
  document.addEventListener('pointerdown', e => { tap = { at: Date.now(), target: e.target }; if (card && !card.contains(e.target) && !phone) { const was = card; setTimeout(() => { if (card === was) close(); }); } }, true);
  const wantsFull = t => !t || t.closest('.profile-mini, .context-menu, .server-context-menu, .channel-context-menu, .message-more-menu, .popover, [role="menu"], .settings-nav, #profileOverlay');
  const boxOf = t => (t.closest('.avatar, .message-author, .member, .mention, .dm-channel, button, .settings-item') || t).getBoundingClientRect();
  window.showProfile = function (who) {
    const recent = tap && Date.now() - tap.at < 1200 ? tap.target : null;
    if (whole) return openFull.call(window, who);
    if (wantsFull(recent) || !recent.isConnected && !phone) { close(); return openFull.call(window, who); }
    return open(who, boxOf(recent));
  };
  try { showProfile = window.showProfile; } catch {}
  document.addEventListener('click', e => {
    const t = e.target; if (t.closest('#profileOverlay, .context-menu, .server-context-menu, .channel-context-menu, .message-more-menu, .profile-mini')) return;
    let who = null, from = null;
    const member = t.closest('#memberList [data-user-id]'), row = t.closest('.message[data-message-id]'), face = row && t.closest('.message-author, .message-avatar, .avatar');
    if (member) { who = member.dataset.userId; from = member; }
    else if (face && !t.closest('.message-content, .reply-preview')) { const m = (state.messages || []).find(x => String(x.id) === row.dataset.messageId); if (m?.user_id && !m.system) { who = m; from = face; } }
    else if (!phone && t.closest('.me-bar') && !t.closest('button')) { who = state.me; from = t.closest('.me-bar'); }
    if (!who) return;
    e.preventDefault(); e.stopPropagation(); open(who, from.getBoundingClientRect());
  }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && card) { e.stopPropagation(); close(); } }, true);
  for (const name of ['selectChannel', 'selectDm', 'selectServer']) { const old = window[name]; if (typeof old === 'function') window[name] = function () { close(); return old.apply(this, arguments); }; }
  window.OrbyteProfileCard = { open, close, full };
  };
  if (document.documentElement.dataset.orbyteClient === 'mobile' && !window.__orbyteStableAssetsReady) window.addEventListener('orbyte:assets-ready', () => setTimeout(start, 60), { once: true });
  else start();
})();
