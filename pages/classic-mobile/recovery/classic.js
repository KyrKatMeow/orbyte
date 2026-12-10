(() => {
  'use strict';
  const API = 'https://api.orbyte.fun';
  const localHarness=['127.0.0.1','localhost'].includes(location.hostname) && new URL(API).hostname===location.hostname;
  if(location.origin!=='https://orbyte.fun' && !localHarness){
    const status=document.querySelector('#orbyte-root .boot-card span');
    if(status)status.textContent='Mobile build preview. Sign-in is available only through orbyte.fun.';
    return;
  }

  const TOKEN_KEY = 'orbyte_auth_token';
  const $ = (selector, root = document) => root.querySelector(selector);
  const root = $('#orbyte-root');
  const state = {
    token: localStorage.getItem(TOKEN_KEY) || localStorage.getItem('orbyte_token') || '',
    me: null, servers: [], channels: [], friends: [], requests: [], dms: [], messages: [],
    selectedServer: null, conversation: null, tab: 'home', authMode: 'login', busy: false,
    captcha: null, pendingAuth: null, sessionRestoreError:'', feed: null, mapFriends: [], toastTimer: 0, poller: 0,
    modal: null, search: '', theme:localStorage.getItem('orbyte.mobile.theme')||'system', layout:localStorage.getItem('orbyte.mobile.layout')||'standard', serverQuery:'', messageSubview:'', resetEmail:'',resetSent:false, messageFiles:[],thread:null,threadMessages:[],forumPosts:[],forumPost:null,forumMessages:[],calendarEvents:[],mapQuery:'', mapPlaces:[], mapSearchTimer:0, mapSuggestions:[], selectedMapPlace:null, installPrompt:null, createMode: 'create', error: '', pairing: null, pairingStatus: 'pending', pairingTimer: 0, adminLogs: [], securitySettings:null,sessions:[],backupCodes:[], clips: [], clipURLs: {}, clipLimit: 1, clipUsed: 0, clipPlus: false, pendingClip: null, clipDuration: 0, clipRecorder: null, clipChunks: [], clipStartedAt: 0, clipTimer: 0, clipStopTimer:0, boost: null, roles:[],serverAudit:[],discovery:[],discoveryQuery:'',commentPost:null,postComments:[],events:[],wrappedStats:null,wrappedLoading:false,wrappedError:'',wrappedSharing:false,wrappedShareStatus:'',wrappedBusy:'',mobileNav: ['home','messages','friends','feed','you','map']
  };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
  const enc = value => encodeURIComponent(String(value ?? ''));
  const avatar = (user, size = '') => {
    const name = user?.display_name || user?.displayName || user?.username || user?.name || '?';
    const url = user?.avatar_url || user?.avatarURL || user?.icon_url || user?.iconURL;
    return `<span class="avatar ${size}">${url ? `<img class="avatar ${size}" src="${esc(url)}" alt="" loading="lazy">` : esc(name.trim().slice(0,1).toUpperCase())}</span>`;
  };
  const toast = message => {
    const node = $('#orbyte-toast'); node.textContent = message; node.classList.add('visible');
    clearTimeout(state.toastTimer); state.toastTimer = setTimeout(() => node.classList.remove('visible'), 2800);
  };
  async function api(path, options = {}) {
    const headers = new Headers(options.headers || {});
    headers.set('Accept', 'application/json');
    if (state.token) headers.set('Authorization', `Bearer ${state.token}`);
    if (options.body !== undefined && !(options.body instanceof FormData)) {
      headers.set('Content-Type', 'application/json'); options.body = JSON.stringify(options.body);
    }
    const response = await fetch(`${API}${path}`, { ...options, headers, credentials: 'omit', cache: 'no-store' });
    const type = response.headers.get('content-type') || '';
    const data = type.includes('json') ? await response.json().catch(() => ({})) : {};
    if (!response.ok) {
      const error = new Error(data.message || data.error || `Orbyte returned HTTP ${response.status}.`);
      error.status=response.status; error.data=data;
      throw error;
    }
    return data;
  }
  const setBusy = value => { state.busy = value; render(); };
  const fallbackImage = (url, name) => url ? `<img class="avatar" src="${esc(url)}" alt="" loading="lazy">` : avatar({display_name:name});
  const icon = name => {
    const paths={
      home:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
      messages:'<path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-5.5a7.5 7.5 0 1 1 17-4Z"/><path d="M8 11h8M8 14h5"/>',
      friends:'<path d="M16 20v-1.5a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V20z"/><circle cx="9.5" cy="7" r="3.5"/><path d="M17 11a3.5 3.5 0 1 0-1-6.85M17 14.5a4 4 0 0 1 4 4V20h-3"/>',
      feed:'<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9h8M8 12h8M8 15h5"/>',
      you:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="9" r="3"/><path d="M6.5 19a5.5 5.5 0 0 1 11 0"/>',
      map:'<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15M15 6v15"/>'
    };
    return `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]||''}</svg>`;
  };
  const label = name => ({home:'Servers',messages:'Messages',friends:'Friends',feed:'Feed',you:'You',map:'Map'}[name] || name);
  const channelKind = channel => String(channel?.channel_kind||channel?.type||'text').toLowerCase();
  const button = (text, action, cls = 'secondary', attrs = '') => `<button type="button" class="${cls}" data-action="${esc(action)}" ${attrs}>${text}</button>`;
  const slider = (title, action, disabled = false) => `<button type="button" class="slide-action" data-slide="${esc(action)}" aria-label="${esc(title)}" ${disabled?'disabled':''}><i aria-hidden="true">➜</i><span>${esc(title)}</span></button><button class="text-button slider-fallback" data-action="${esc(action)}" ${disabled?'disabled':''}>Or tap to continue</button>`;

  function render() {
    document.documentElement.dataset.theme=state.theme;
    if (state.captcha) { root.innerHTML = renderCaptcha(); bind(); return; }
    if (state.token && !state.me) { root.innerHTML=renderRestoreError();bind();return; }
    if (!state.token) { root.innerHTML = renderAuth(); bind(); return; }
    const horizontalLayout=state.layout==='horizontal';
    root.innerHTML = `<div class="app-frame${horizontalLayout?' layout-horizontal':''}">
      <header class="topbar"><img src="/assets/icon.png" alt=""><div class="topbar-title">${esc(state.conversation?.name || label(state.tab==='messages'&&state.messageSubview==='friends'?'friends':state.tab))}</div><button class="icon-button" data-action="search" aria-label="Search">⌕</button>${horizontalLayout&&state.tab==='messages'?`<button class="icon-button horizontal-friends-button" data-action="toggle-message-friends" aria-label="${state.messageSubview==='friends'?'Messages':'Friends'}">${state.messageSubview==='friends'?icon('messages'):icon('friends')}</button>`:''}${!horizontalLayout?`<button class="icon-button ${state.tab==='messages'?'is-active':''}" data-action="go-messages" aria-label="Messages">${icon('messages')}</button>`:''}${['owner','admin'].includes(String(state.me?.role||'').toLowerCase())?'<button class="icon-button" data-action="admin-logs" aria-label="Admin panel">▤</button>':''}<button class="icon-button" data-action="quick" aria-label="Create">＋</button></header>
      <main class="main-area">${state.conversation ? renderConversation() : renderTab()}</main>
      ${horizontalLayout&&!state.conversation&&state.tab==='home'?renderHorizontalServerRail():''}
      ${state.conversation ? '' : renderTabs()}
      ${state.modal ? renderModal() : ''}
      ${state.busy ? '<div class="loading-bar" aria-label="Loading"></div>' : ''}
    </div>`;
    bind();
  }

  function renderAuth() {
    if (state.pendingAuth?.kind === 'mfa') return `<section class="auth-page"><div class="auth-card"><div class="brand-row"><img src="/assets/icon.png"><div><h1>Verify it’s you</h1><p>Enter the code for this sign-in</p></div></div><form data-form="mfa"><div class="field"><label>Verification code or backup code</label><input name="code" inputmode="text" autocomplete="one-time-code" placeholder="Code from email or backup code" required></div><p class="auth-error">${esc(state.error)}</p>${slider('Slide to verify','mfa')}</form>${(state.pendingAuth.methods||[]).includes('passkey')?button('Use a passkey','login-passkey','secondary','style="width:100%;margin-top:10px"'):''}</div></section>`;
    const signUp = state.authMode === 'signup';
    return `<section class="auth-page"><div class="auth-card"><div class="brand-row"><img src="/assets/icon.png"><div><h1>Orbyte</h1><p>Communities, conversation, and friends.</p></div></div>
      <div class="segmented"><button data-mode="login" class="${signUp?'':'active'}">Log in</button><button data-mode="signup" class="${signUp?'active':''}">Create account</button></div>
      <form data-form="${signUp?'signup':'login'}" novalidate>
        ${signUp ? `<div class="field"><label>Username</label><input name="username" minlength="2" maxlength="24" autocomplete="username" placeholder="yourname" required></div><div class="field"><label>Display name</label><input name="display_name" maxlength="40" placeholder="How friends see you"></div>` : `<div class="field"><label>Username tag or verified email</label><input name="identity" autocomplete="username" placeholder="Username or email" required></div>`}
        <div class="field"><label>Password</label><input name="password" type="password" autocomplete="${signUp?'new-password':'current-password'}" minlength="8" maxlength="128" required></div>
        ${signUp ? `<div class="field"><label>Birthday</label><input name="birth_date" type="date" required></div><div class="field"><label>Confirm password</label><input name="confirm_password" type="password" autocomplete="new-password" minlength="8" required></div><label class="legal-check"><input type="checkbox" name="accept_terms" required><span>I accept the <a href="/terms" target="_blank" rel="noopener">Terms of Service</a> and <a href="/guidelines" target="_blank" rel="noopener">Community Guidelines</a>. <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a></span></label>` : `<button class="text-button" type="button" data-action="forgot">Forgot your password?</button>`}
        <p class="auth-error">${esc(state.error)}</p>${slider(signUp?'Slide to create account':'Slide to sign in',signUp?'signup':'login',state.busy)}
      </form><p class="quiet" style="text-align:center;margin:18px 0 0">Your account works across Orbyte mobile, desktop, and web.</p></div></section>`;
  }
  function renderRestoreError(){return `<section class="auth-page"><div class="auth-card"><div class="brand-row"><img src="/assets/icon.png"><div><h1>Reconnect to Orbyte</h1><p>Your sign-in is saved on this device.</p></div></div><p class="auth-error">${esc(state.sessionRestoreError||'Your conversations could not be loaded.')}</p><p><a href="/?desktop=1">Open desktop Orbyte</a></p>${button('Try again','retry-session','primary','style="width:100%"')}${button('Sign in to another account','logout','text-button','style="width:100%;margin-top:8px"')}</div></section>`;}

  function renderCaptcha() {
    const c = state.captcha; const title = c.action === 'signup' ? 'Create account' : c.action === 'login' ? 'Sign in' : 'Continue';
    return `<section class="auth-page"><div class="auth-card"><div class="brand-row"><img src="/assets/icon.png"><div><h1>Quick check</h1><p>${esc(c.prompt || 'Choose the matching symbol to continue.')}</p></div></div><div class="quick-grid">${(c.choices||[]).map(choice=>`<button class="quick-tile" data-captcha-choice="${esc(choice.value)}"><strong style="font-size:24px">${symbolFor(choice)}</strong><span>${esc(choice.accessibility_label || choice.label || 'Select')}</span></button>`).join('')}</div><p class="auth-error">${esc(state.error)}</p>${button('Cancel','cancel-captcha','text-button')}</div></section>`;
  }
  function symbolFor(choice) {
    const raw = `${choice.accessibility_label||''} ${choice.value||''}`.toLowerCase();
    if (/sun/.test(raw)) return '☀'; if (/moon/.test(raw)) return '☾'; if (/star/.test(raw)) return '✦'; if (/heart/.test(raw)) return '♥'; if (/circle/.test(raw)) return '●'; if (/square/.test(raw)) return '■'; return '✧';
  }

  function renderTabs() { const tabs=state.layout==='horizontal'?['home','messages','feed','map','you']:['home','friends','map','feed','you']; return `<nav class="tabs" aria-label="Main navigation">${tabs.map(tab=>`<button class="tab ${state.tab===tab?'active':''}" data-tab="${tab}" aria-label="${label(tab)}" ${state.tab===tab?'aria-current="page"':''}><span class="tab-icon">${icon(tab)}</span><span>${label(tab)}</span></button>`).join('')}</nav>`; }
  function head(title, subtitle='', trailing='') { return `<div class="page-head"><div><h1>${esc(title)}</h1>${subtitle?`<p>${esc(subtitle)}</p>`:''}</div>${trailing}</div>`; }
  function serverRow(server) { return `<button class="server-chip ${state.selectedServer===server.id?'active':''}" data-server="${esc(server.id)}">${fallbackImage(server.icon_url,server.name)}<span>${esc(server.name)}</span></button>`; }
  function renderHorizontalServerRail() {
    return `<section class="horizontal-server-dock" data-horizontal-server-rail aria-label="Servers. Swipe up to search all servers."><div class="horizontal-server-grip"><span></span><small>Swipe up to search servers</small></div><div class="horizontal-server-row"><div class="horizontal-server-scroll">${state.servers.map(serverRow).join('')||'<span class="quiet horizontal-no-servers">Join a community to see it here</span>'}</div>${button('＋','server-entry','horizontal-rail-button','aria-label="Create or join a server"')}${button('⌕','open-server-picker','horizontal-rail-button','aria-label="Search all servers"')}</div></section>`;
  }

  function renderTab() {
    switch (state.tab) {
      case 'home': return renderHome();
      case 'messages': return state.messageSubview==='friends'?renderFriends():renderDMs();
      case 'friends': return renderFriends();
      case 'feed': return renderFeed();
      case 'map': return renderMap();
      default: return renderYou();
    }
  }
  function renderHome() {
    const server = state.servers.find(item=>item.id===state.selectedServer);
    const channels = state.channels.filter(channel=>channel.server_id===state.selectedServer && !['voice','stage','map','location'].includes(channelKind(channel)));
    return `${head('Your communities','Pick a server, then open a channel.',`${button('＋','server-entry','primary','aria-label="Create or join server"')}`)}
      ${state.layout==='horizontal'?'':`<div class="server-strip">${state.servers.map(serverRow).join('')}${button('＋','server-entry','secondary','aria-label="Add a server"')}</div>`}
      ${server ? `<section class="card"><div class="row"><div class="row-main"><div class="row-title">${esc(server.name)}</div><div class="row-sub">${esc(server.description||'Your community space')}</div></div><span class="pill">${channels.length} channels</span></div><div class="quick-grid" style="margin-top:15px">${button('Create invite','server-invite','secondary')}${button('Boost server','server-boost','secondary')}${button('Server settings','server-settings','secondary')}</div></section>
        <div class="section-title">Channels</div>${channels.length ? channels.map(channel=>`<button class="channel-row" data-channel="${esc(channel.id)}"><span class="channel-symbol">${channel.type==='forum'?'▦':'#'}</span><span class="row-main">${esc(channel.name)}</span>${channel.mention_count?`<span class="badge">${channel.mention_count}</span>`:''}</button>`).join('') : '<div class="empty-state"><strong>No text channels yet</strong>Use server settings to add a channel.</div>'}` : `<section class="card empty-state"><strong>${state.servers.length?'Choose a community':'Welcome to Orbyte'}</strong>${state.servers.length?'Tap a server above to browse its channels.':'Create a server or join a friend with an invite.'}<div class="quick-grid" style="margin-top:16px">${button('Create a server','create-server','primary')}${button('Join with invite','join-server','secondary')}${button('Discover servers','discovery','secondary')}</div></section>`}`;
  }
  function renderDMs() {
    return `${head('Messages','Private conversations and group chats.',button('＋','new-message','primary','aria-label="New message"'))}<div class="field"><input class="search-field" data-search="dms" placeholder="Search conversations" value="${esc(state.search)}"></div>
      ${state.dms.filter(dm=>`${dm.display_name||''} ${dm.username||''}`.toLowerCase().includes(state.search.toLowerCase())).map(dm=>`<button class="list-row" data-dm="${esc(dm.id)}">${fallbackImage(dm.avatar_url,dm.display_name||dm.username)}<span class="row-main"><span class="row-title">${esc(dm.display_name||dm.name||dm.username||'Conversation')}</span><span class="row-sub">${esc(dm.last_message|| (dm.is_group?'Group conversation':'Start a conversation'))}</span></span>${dm.unread_count?`<span class="badge">${dm.unread_count}</span>`:''}</button>`).join('') || '<div class="empty-state"><strong>No conversations yet</strong>Start a message from your friends list.</div>'}`;
  }
  function renderFriends() {
    return `${head('Friends','Your Orbyte circle.',button('＋ Add','add-friend','primary'))}
      ${state.requests.length?`<section class="card"><div class="section-title">Friend requests · ${state.requests.length}</div>${state.requests.map(user=>`<div class="list-row">${avatar(user)}<span class="row-main"><span class="row-title">${esc(user.display_name||user.username)}</span><span class="row-sub">@${esc(user.username)}</span></span>${button('Accept',`accept:${user.id}`,'primary')}${button('×',`decline:${user.id}`,'icon-button','aria-label="Decline"')}</div>`).join('')}</section>`:''}
      <section class="card"><div class="section-title">All friends · ${state.friends.length}</div>${state.friends.map(user=>`<div class="list-row">${avatar(user)}<span class="row-main"><span class="row-title">${esc(user.display_name||user.username)}</span><span class="row-sub">@${esc(user.username)}${user.online?' · Online':''}</span></span>${button('Message',`message-user:${user.id}`,'secondary')}</div>`).join('') || '<div class="empty-state">Add someone by username to get started.</div>'}</section>`;
  }
  function renderFeed() {
    const posts = state.feed?.posts || [];
    return `${head('Feed','Stories, posts, and the communities you follow.',button('＋','new-post','primary'))}${posts.map(post=>`<article class="card"><div class="row">${avatar(post)}<span class="row-main"><span class="row-title">${esc(post.display_name||post.username||'Orbyte user')}</span><span class="row-sub">${esc(post.created_at?new Date(Number(post.created_at)).toLocaleString():'')}</span></span></div><p style="line-height:1.5;white-space:pre-wrap">${esc(post.content||post.text||'')}</p>${post.media_url?`<img src="${esc(post.media_url)}" alt="Post image" style="width:100%;max-height:420px;object-fit:cover;border-radius:18px">`:''}<div class="row" style="margin-top:12px">${button('♡ Like',`like:${post.id}`,'secondary')}${button('Comment',`comment:${post.id}`,'secondary')}</div></article>`).join('') || `<section class="card empty-state"><strong>Your feed starts with your circle</strong>Follow friends and channels or share your first post.${button('Write a post','new-post','primary','style="margin-top:14px"')}</section>`}`;
  }
  function renderMap() {
    return `${head('Map','Share a place with friends when you choose.')}
      <section class="card"><div id="friend-map" class="map-surface" role="application" aria-label="Map of friends who share their location"></div><p class="quiet">Your location is private until you turn sharing on. Only people you choose can see it.</p>${button('Share my location','share-location','primary','style="width:100%"')}</section>
      <div class="field"><label>Find a place</label><input id="map-search" class="search-field" value="${esc(state.mapQuery)}" placeholder="Search a place or city"></div>${state.mapPlaces.map(place=>`<article class="list-row"><span class="avatar small">⌖</span><span class="row-main"><span class="row-title">${esc(place.name)}</span><span class="row-sub">${esc(place.address||place.category||'')}</span></span>${button('Open',`map-place:${place.place_id}`,'secondary')}</article>`).join('')}
      <div class="section-title">Friends on the map</div>${state.mapFriends.map(friend=>`<div class="list-row">${avatar(friend)}<span class="row-main"><span class="row-title">${esc(friend.display_name||friend.username)}</span><span class="row-sub">Sharing a place with you</span></span></div>`).join('')||'<div class="empty-state">Friends who share their location with you will appear here.</div>'}`;
  }
  function renderYou() {
    const me=state.me;
    return `${head('You','Your account and profile.')}
      <section class="card profile-hero"><div class="profile-banner" style="${me.banner_url?`background-image:url('${esc(me.banner_url)}');background-size:cover;background-position:center`:''}"></div><div class="profile-summary">${avatar(me)}<h2>${esc(me.display_name||me.username)}</h2><p>@${esc(me.username)}${me.discriminator?` · ${esc(me.discriminator)}`:''}</p>${me.bio?`<p style="margin-top:9px">${esc(me.bio)}</p>`:''}</div></section>
      <button class="wrapped-entry" data-action="wrapped"><span class="wrapped-mark">2026</span><span class="settings-copy"><strong>Your year on Orbyte</strong><small>Messages, communities and friends</small></span><span class="settings-chevron">›</span></button>
      <section class="settings-group"><div class="section-title">Profile</div><button class="settings-row" data-action="qr"><span class="settings-symbol">▦</span><span class="settings-copy"><strong>My Orbyte QR</strong><small>Let friends add you</small></span><span class="settings-chevron">›</span></button><button class="settings-row" data-action="edit-profile"><span class="settings-symbol">✎</span><span class="settings-copy"><strong>Edit profile</strong><small>Name, avatar, bio and banner</small></span><span class="settings-chevron">›</span></button></section>
      <section class="settings-group"><div class="section-title">Your Orbyte</div><button class="settings-row" data-action="notifications"><span class="settings-symbol">♧</span><span class="settings-copy"><strong>Notifications</strong><small>Connect a device</small></span><span class="settings-chevron">›</span></button><button class="settings-row" data-action="events"><span class="settings-symbol">◷</span><span class="settings-copy"><strong>Events</strong><small>Meetups and plans</small></span><span class="settings-chevron">›</span></button><button class="settings-row" data-action="clips"><span class="settings-symbol">▣</span><span class="settings-copy"><strong>Clips</strong><small>Your saved video moments</small></span><span class="settings-chevron">›</span></button><button class="settings-row" data-action="shop"><span class="settings-symbol">✧</span><span class="settings-copy"><strong>Orbs and cosmetics</strong><small>Profile items</small></span><span class="settings-chevron">›</span></button></section>
      <section class="settings-group"><div class="section-title">Settings</div><button class="settings-row" data-action="security"><span class="settings-symbol">⌑</span><span class="settings-copy"><strong>Account and security</strong><small>Passkeys, sessions and recovery</small></span><span class="settings-chevron">›</span></button><button class="settings-row" data-action="settings"><span class="settings-symbol">${icon('you')}</span><span class="settings-copy"><strong>Preferences</strong><small>Theme and app options</small></span><span class="settings-chevron">›</span></button>${['owner','admin'].includes(String(me.role||'').toLowerCase())?'<button class="settings-row" data-action="admin-logs"><span class="settings-symbol">▤</span><span class="settings-copy"><strong>Admin activity</strong><small>Logs and moderation</small></span><span class="settings-chevron">›</span></button>':''}<button class="settings-row" data-action="pwa-guide"><span class="settings-symbol">⌂</span><span class="settings-copy"><strong>Install Orbyte</strong><small>Add Orbyte to your Home Screen</small></span><span class="settings-chevron">›</span></button></section>
      <section class="settings-group">${slider('Slide to log out','logout')}</section>`;
  }
  function renderConversation() {
    if(state.conversation.kind==='forum')return renderForumChannel();
    if(state.conversation.kind==='calendar')return renderCalendarChannel();
    return `<div class="chat-page"><div class="page-head"><div><h1>${esc(state.conversation.name)}</h1><p>${esc(state.conversation.kind==='dm'?'Direct message':'# channel')}</p></div><div class="row">${button('Poll','open-poll','secondary')}${button('‹','back','icon-button','aria-label="Back"')}</div></div>
      <div class="chat-messages" id="chat-scroll">${state.messages.map(renderMessage).join('') || `<div class="empty-state"><strong>Say hello</strong>This conversation is ready for you.</div>`}</div>
      ${state.messageFiles.length?`<div class="attachment-chips">${state.messageFiles.map((file,index)=>`<button class="pill" data-action="remove-message-file:${index}">${esc(file.name)} ×</button>`).join('')}</div>`:''}<form class="composer" data-form="message"><button type="button" class="icon-button" data-action="add-message-file" aria-label="Attach files">＋</button><input id="message-files" type="file" name="files" multiple accept="image/*,video/*,audio/*,.pdf,.txt,.zip" hidden><textarea id="message-composer" name="content" rows="1" placeholder="Message ${esc(state.conversation.name)}" aria-label="Message"></textarea><button class="primary" type="submit">Send</button></form></div>`;
  }
  function renderForumChannel(){return `<div class="chat-page"><div class="page-head"><div><h1>${esc(state.conversation.name)}</h1><p>Community discussions</p></div><div class="row">${button('New post','new-forum-post','primary')}${button('‹','back','icon-button','aria-label="Back"')}</div></div><div class="chat-messages">${(state.forumPosts||[]).map(post=>`<button class="list-row" data-action="forum-post:${esc(post.id)}">${avatar(post,'small')}<span class="row-main"><span class="row-title">${esc(post.title)}</span><span class="row-sub">${esc(post.display_name||post.username||'Member')} · ${Number(post.reply_count||0)} replies · ${formatTime(post.updated_at||post.created_at)}</span></span>›</button>`).join('')||'<div class="empty-state">No discussions yet. Start one for your community.</div>'}</div></div>`;}
  function renderCalendarChannel(){return `<div class="chat-page"><div class="page-head"><div><h1>${esc(state.conversation.name)}</h1><p>Community calendar</p></div><div class="row">${button('New event','new-calendar-event','primary')}${button('‹','back','icon-button','aria-label="Back"')}</div></div><div class="chat-messages">${(state.calendarEvents||[]).map(event=>`<article class="card"><div class="row-title">${esc(event.title)}</div><p class="quiet">${esc(event.description||'')}</p><div class="row-sub">${esc(new Date(Number(event.starts_at)).toLocaleString())}${event.ends_at?` – ${esc(new Date(Number(event.ends_at)).toLocaleTimeString())}`:''}</div>${event.creator_id===state.me?.id?button('Delete event',`delete-calendar-event:${event.id}`,'danger'):''}</article>`).join('')||'<div class="empty-state">Nothing on the calendar yet.</div>'}</div></div>`;}
  function renderMessage(message){const kind=state.conversation?.kind==='dm'?'dm':'channel';const attachments=(message.attachments||[]).map(item=>{if(!item.url)return '';const url=/^https?:\/\//i.test(item.url)?item.url:`${API}${item.url.startsWith('/')?'':'/'}${item.url}`,type=String(item.content_type||item.mime_type||'').toLowerCase();if(type.startsWith('image/'))return `<a href="${esc(url)}" target="_blank" rel="noopener"><img src="${esc(url)}" alt="${esc(item.file_name||item.name||'Image attachment')}" loading="lazy" style="display:block;max-width:100%;max-height:340px;border-radius:15px;margin-top:8px"></a>`;if(type.startsWith('video/'))return `<video src="${esc(url)}" controls playsinline preload="metadata" style="display:block;width:min(100%,420px);max-height:340px;border-radius:15px;margin-top:8px"></video>`;if(type.startsWith('audio/'))return `<audio src="${esc(url)}" controls preload="none" style="display:block;width:min(100%,360px);margin-top:8px"></audio>`;return `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(item.file_name||item.name||'Attachment')}</a>`;}).join('');const reactions=(message.reactions||[]).map(reaction=>{const mine=(reaction.user_ids||[]).includes(state.me?.id);return button(`${esc(reaction.emoji)} ${Number(reaction.count||0)}`,`reaction:${message.id}:${enc(reaction.emoji)}`,mine?'primary':'pill');}).join('');return `<article class="message">${fallbackImage(message.avatar_url,message.display_name||message.username)}<div class="message-copy"><div class="message-meta"><strong>${esc(message.display_name||message.username||'Orbyte')}</strong><time>${formatTime(message.created_at)}</time></div><div class="message-text">${esc(message.content||'')}${attachments}</div>${message.poll?`<article class="card"><strong>${esc(message.poll.question||message.content||'Poll')}</strong>${(message.poll.options||[]).map(option=>`<button class="list-row poll-option" data-action="vote-poll:${esc(message.poll.id)}:${esc(option.id)}"><span class="row-main">${esc(option.label)}</span><span class="pill">${Number(option.votes||0)} · ${option.mine?'Voted':'Vote'}</span></button>`).join('')}</article>`:''}<div class="message-tools">${reactions}${button('＋','add-reaction:'+message.id,'pill')}${kind==='channel'?button('Reply in thread','thread:'+message.id,'text-button'):''}</div></div></article>`;}
  function renderModal() {
    const modal=state.modal;
    if (modal.type==='wrapped') return renderWrappedModal();
    if (modal.type==='server-entry') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>${modal.mode==='join'?'Join a server':'Create a server'}</h2>${button('Done','close','icon-button')}</div><div class="segmented"><button data-create-mode="create" class="${modal.mode==='create'?'active':''}">Create</button><button data-create-mode="join" class="${modal.mode==='join'?'active':''}">Join</button></div><form data-form="server-${modal.mode}">${modal.mode==='join'?'<div class="field"><label>Invite code</label><input name="code" autocomplete="off" placeholder="Paste invite code" required></div>':'<div class="field"><label>Server name</label><input name="name" minlength="2" maxlength="80" placeholder="A place for your people" required></div>'}<p class="auth-error">${esc(state.error)}</p>${slider(modal.mode==='join'?'Slide to join':'Slide to create',`submit-server-${modal.mode}`,state.busy)}</form></section></div>`;
    if (modal.type==='invite') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>Add a friend</h2>${button('Done','close','icon-button')}</div><form data-form="invite"><div class="field"><label>Username tag</label><input name="tag" placeholder="username" required></div><p class="auth-error">${esc(state.error)}</p>${slider('Slide to send request','send-friend')}</form></section></div>`;
    if (modal.type==='friend-confirm') return `<div class="overlay"><section class="sheet"><div class="sheet-head"><h2>Add this Orbyte account?</h2></div><div class="card"><div class="row-title">Permanent friend QR</div><p class="quiet">Send a friend request to the account that shared this QR code.</p></div>${slider('Slide to send friend request','send-friend-id')}${button('Not now','dismiss-friend-qr','text-button','style="width:100%"')}</section></div>`;
    if (modal.type==='server-invite') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>Server invite</h2>${button('Done','close','icon-button')}</div>${state.serverInviteURL?`<p class="quiet">Share this invite with a friend.</p><input class="search-field" readonly value="${esc(state.serverInviteURL)}">${button('Copy invite link','copy-invite','primary','style="width:100%;margin-top:10px"')}`:button('Create invite link','create-invite','primary','style="width:100%"')}</section></div>`;
    if (modal.type==='server-settings') {const server=state.servers.find(item=>item.id===state.selectedServer);const channels=state.channels.filter(item=>item.server_id===state.selectedServer&&!['map','location'].includes(channelKind(item)));return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>Server settings</h2>${button('Done','close','icon-button')}</div><form data-form="server-rename"><div class="field"><label>Server name</label><input name="name" value="${esc(server?.name||'')}" minlength="2" required></div>${button('Save name','rename-server','secondary')}</form><div class="section-title">Channels</div>${channels.map(channel=>`<div class="list-row"><span class="row-main"><span class="row-title"># ${esc(channel.name)}</span><span class="row-sub">${esc(channelKind(channel))}</span></span>${button('Delete',`delete-channel:${channel.id}`,'danger')}</div>`).join('')}<form data-form="channel-create"><div class="field"><label>New channel</label><input name="name" maxlength="80" placeholder="channel-name" required></div><div class="field"><label>Type</label><select name="type"><option value="text">Text</option><option value="forum">Forum</option></select></div>${button('Create channel','create-channel','primary')}</form><div class="quick-grid" style="margin-top:12px">${button('Roles','server-roles','secondary')}${button('Audit log','server-audit','secondary')}${button('Discovery listing','server-discovery','secondary')}${button('Invites','server-invite','secondary')}</div></section></div>`;}
    if (modal.type==='new-message') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>New message</h2>${button('Done','close','icon-button')}</div>${button('Create group chat','new-group-dm','secondary','style="width:100%"')}<div class="section-title">Choose a friend</div>${state.friends.map(user=>`<button class="list-row" data-user-dm="${esc(user.id)}">${avatar(user)}<span class="row-main"><span class="row-title">${esc(user.display_name||user.username)}</span><span class="row-sub">@${esc(user.username)}</span></span>›</button>`).join('')||'<div class="empty-state">Add friends before starting a conversation.</div>'}</section></div>`;
    if (modal.type==='group-dm') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>New group chat</h2>${button('Done','close','icon-button')}</div><form data-form="group-dm"><div class="field"><label>Group name (optional)</label><input name="name" maxlength="60" placeholder="Friends"></div><div class="section-title">Choose 2–9 friends</div>${state.friends.map(user=>`<label class="list-row"><input type="checkbox" name="user_ids" value="${esc(user.id)}">${avatar(user,'small')}<span class="row-main"><span class="row-title">${esc(user.display_name||user.username)}</span><span class="row-sub">@${esc(user.username)}</span></span></label>`).join('')||'<div class="empty-state">Add friends before creating a group.</div>'}${button('Create group chat','create-group-dm','primary','style="width:100%;margin-top:12px"')}</form></section></div>`;
    if (modal.type==='qr') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>My Orbyte QR</h2>${button('Done','close','icon-button')}</div><div class="qr-panel"><p class="quiet">A permanent link to your Orbyte account.</p><div id="qr-target"></div><code class="quiet">${esc(`https://orbyte.fun/add/${state.me.id}`)}</code>${button('Save QR image','save-qr','primary')}</div></section></div>`;
    if (modal.type==='notifications') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>Notifications</h2>${button('Done','close','icon-button')}</div><p class="quiet">Connect this browser with a one-time code, then allow push notifications in the Orbyte helper.</p>${state.pairing?`<article class="card"><div class="section-title">Enter this code at push.orbyte.fun</div><div style="font:800 32px Manrope;letter-spacing:.18em;text-align:center;padding:12px">${esc(state.pairing.code)}</div><p class="quiet">Expires in 10 minutes · Status: ${esc(state.pairingStatus)}</p><a class="primary full" style="display:grid;place-items:center;text-decoration:none" href="https://push.orbyte.fun/" target="_blank" rel="noopener">Open notification helper ↗</a>${button('Cancel code','cancel-pairing','secondary','style="width:100%;margin-top:10px"')}</article>`:button('Get a connection code','create-pairing','primary','style="width:100%"')}</section></div>`;
    if (modal.type==='admin-logs') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>Admin activity logs</h2>${button('Done','close','icon-button')}</div>${state.adminLogs.map(log=>`<article class="card"><div class="row-title">${esc(log.event||'Activity')}</div><div class="row-sub">${esc(log.actor_display_name||log.actor_username||'Account')} · account ${esc(log.account_username||'—')} · channel ${esc(log.channel_name||'—')} · server ${esc(log.server_name||'—')} · ${esc(log.created_at?new Date(Number(log.created_at)).toLocaleString():'')}</div><p class="quiet">${esc(typeof log.details==='object'?JSON.stringify(log.details):log.details||'')}</p></article>`).join('')||'<div class="empty-state">No activity logs loaded.</div>'}</section></div>`;
    if (modal.type==='events') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>Orbyte events</h2>${button('Done','close','icon-button')}</div>${button('Create event','new-event','primary','style="width:100%;margin-bottom:12px"')}${(state.events||[]).map(event=>`<article class="card">${event.cover_image_url?`<img src="${esc(event.cover_image_url)}" alt="" style="width:100%;max-height:180px;object-fit:cover;border-radius:16px">`:''}<div class="row-title">${esc(event.title||event.name||'Event')}</div><p class="quiet">${esc(event.description||'')}</p><div class="row-sub">${esc(event.location_name||event.location||'Online')} · ${esc(event.starts_at?new Date(Number(event.starts_at)).toLocaleString():'')} · ${Number(event.going_count||0)} going</div>${button(event.is_going?'Cancel RSVP':'I’m going',`event-going:${event.id}`,'secondary')}</article>`).join('')||'<div class="empty-state">No public events yet.</div>'}</section></div>`;
    if (modal.type==='new-event') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>Create an event</h2>${button('Done','close','icon-button')}</div><form data-form="new-event"><div class="field"><label>Event name</label><input name="title" maxlength="120" required></div><div class="field"><label>Description</label><textarea name="description" maxlength="5000" rows="4"></textarea></div><div class="field"><label>Location or meeting link</label><input name="location_name" maxlength="200" required></div><div class="field"><label>Starts</label><input name="starts_at" type="datetime-local" required></div><div class="field"><label>Ends (optional)</label><input name="ends_at" type="datetime-local"></div>${slider('Slide to publish event','publish-event')}</form></section></div>`;
    if (modal.type==='server-roles') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>Server roles</h2>${button('Done','close','icon-button')}</div><form data-form="role-create"><div class="field"><label>New role name</label><input name="name" maxlength="40" required></div><div class="field"><label>Color</label><input name="color" type="color" value="#6258e8"></div>${button('Create role','create-role','primary')}</form>${(state.roles||[]).map(role=>`<div class="list-row"><span class="avatar small" style="background:${esc(role.color||'#6258e8')}"></span><span class="row-main"><span class="row-title">${esc(role.name)}</span><span class="row-sub">${role.is_default?'Default role':`Position ${Number(role.position||0)}`}</span></span>${role.is_default?'':button('Delete',`delete-role:${role.id}`,'danger')}</div>`).join('')||'<div class="empty-state">No roles are available.</div>'}</section></div>`;
    if (modal.type==='server-audit') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>Server audit log</h2>${button('Done','close','icon-button')}</div>${(state.serverAudit||[]).map(entry=>`<article class="card"><div class="row-title">${esc(entry.action||entry.event||'Server activity')}</div><div class="row-sub">${esc(entry.actor_display_name||entry.actor_username||'Member')} · ${esc(entry.created_at?new Date(Number(entry.created_at)).toLocaleString():'')}</div><p class="quiet">${esc(typeof entry.details==='object'?JSON.stringify(entry.details):entry.details||entry.target_type||'')}</p></article>`).join('')||'<div class="empty-state">No server activity recorded.</div>'}</section></div>`;
    if (modal.type==='discovery') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>Discover communities</h2>${button('Done','close','icon-button')}</div><input class="search-field" id="discovery-search" value="${esc(state.discoveryQuery)}" placeholder="Search communities"><p class="quiet">Public listings require at least 10 members and a server age of 3 days.</p>${(state.discovery||[]).map(server=>`<article class="list-row">${fallbackImage(server.icon_url,server.name)}<span class="row-main"><span class="row-title">${esc(server.name)}</span><span class="row-sub">${Number(server.member_count||0)} members · ${esc((server.tags||[]).join(', '))}</span></span>${server.joined?'<span class="pill">Joined</span>':button('Join',`join-discovery:${server.id}`,'primary')}</article>`).join('')||'<div class="empty-state">No communities found. Try another search.</div>'}</section></div>`;
    if (modal.type==='server-discovery') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>Discovery listing</h2>${button('Done','close','icon-button')}</div><p class="quiet">${Number(state.serverDiscovery?.member_count||0)} members · ${state.serverDiscovery?.eligible?'Eligible for listing':'Not eligible yet'}</p><form data-form="server-discovery"><label class="legal-check"><input type="checkbox" name="listed" ${state.serverDiscovery?.listed?'checked':''}><span>List this community in discovery</span></label><div class="field"><label>Short description</label><textarea name="description" maxlength="300" rows="3">${esc(state.serverDiscovery?.description||'')}</textarea></div><div class="field"><label>Tags (comma separated)</label><input name="tags" maxlength="200" value="${esc((state.serverDiscovery?.tags||[]).join(', '))}"></div>${button('Save discovery settings','save-server-discovery','primary')}</form></section></div>`;
    if (modal.type==='comments') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>Comments</h2>${button('Done','close','icon-button')}</div><form data-form="post-comment"><div class="field"><label>Add a comment</label><textarea name="content" maxlength="2000" rows="3" required></textarea></div>${button('Send comment','send-comment','primary')}</form>${(state.postComments||[]).map(comment=>`<div class="list-row">${avatar(comment,'small')}<span class="row-main"><span class="row-title">${esc(comment.display_name||comment.username||'Orbyte user')}</span><span class="row-sub">${esc(comment.content||'')}</span></span></div>`).join('')||'<div class="empty-state">No comments yet. Start the conversation.</div>'}</section></div>`;
    if (modal.type==='thread') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>${esc(state.thread?.name||'Thread')}</h2>${button('Done','close','icon-button')}</div><div class="thread-messages">${(state.threadMessages||[]).map(message=>`<div class="list-row">${avatar(message,'small')}<span class="row-main"><span class="row-title">${esc(message.display_name||message.username||'Orbyte')}</span><span class="row-sub">${esc(message.content||'')}</span></span></div>`).join('')||'<div class="empty-state">No replies yet.</div>'}</div><form data-form="thread-message" class="composer"><textarea name="content" rows="2" maxlength="2000" required placeholder="Reply in thread"></textarea><button class="primary" type="submit">Send</button></form></section></div>`;
    if (modal.type==='new-forum-post') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>Start a discussion</h2>${button('Done','close','icon-button')}</div><form data-form="forum-post"><div class="field"><label>Title</label><input name="title" maxlength="100" required></div><div class="field"><label>Opening post</label><textarea name="content" rows="5" maxlength="4000" required></textarea></div>${slider('Slide to publish','publish-forum-post')}</form></section></div>`;
    if (modal.type==='forum-post') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>${esc(state.forumPost?.title||'Discussion')}</h2>${button('Done','close','icon-button')}</div><article class="card"><p style="white-space:pre-wrap">${esc(state.forumPost?.content||'')}</p><div class="row-sub">${esc(state.forumPost?.display_name||state.forumPost?.username||'Member')}</div></article>${(state.forumMessages||[]).map(message=>`<div class="list-row">${avatar(message,'small')}<span class="row-main"><span class="row-title">${esc(message.display_name||message.username||'Member')}</span><span class="row-sub">${esc(message.content)}</span></span></div>`).join('')}<form data-form="forum-reply"><div class="field"><label>Reply</label><textarea name="content" maxlength="2000" rows="3" required></textarea></div>${button('Send reply','send-forum-reply','primary')}</form></section></div>`;
    if (modal.type==='new-calendar-event') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>Schedule a channel event</h2>${button('Done','close','icon-button')}</div><form data-form="calendar-event"><div class="field"><label>Title</label><input name="title" maxlength="100" required></div><div class="field"><label>Description</label><textarea name="description" maxlength="2000" rows="3"></textarea></div><div class="field"><label>Starts</label><input name="starts_at" type="datetime-local" required></div><div class="field"><label>Ends (optional)</label><input name="ends_at" type="datetime-local"></div>${slider('Slide to schedule','save-calendar-event')}</form></section></div>`;
    if (modal.type==='settings') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>Preferences</h2>${button('Done','close','icon-button')}</div><div class="section-title">Appearance</div><div class="segmented">${['system','light','dark'].map(theme=>`<button data-theme-choice="${theme}" class="${state.theme===theme?'active':''}">${theme[0].toUpperCase()+theme.slice(1)}</button>`).join('')}</div><p class="quiet">System follows your device appearance. Your selection is saved on this device.</p><div class="section-title">Mobile layout</div><div class="segmented layout-segmented"><button data-layout-choice="standard" class="${state.layout==='standard'?'active':''}">Standard</button><button data-layout-choice="horizontal" class="${state.layout==='horizontal'?'active':''}">Horizontal</button></div><p class="quiet">Horizontal uses a dedicated Servers tab, a swipeable server dock, and Messages with Friends in the header.</p><div class="section-title">Install</div>${button('PWA install guide','pwa-guide','secondary','style="width:100%"')}</section></div>`;
    if (modal.type==='server-picker') {const query=state.serverQuery.trim().toLowerCase();const servers=state.servers.filter(server=>String(server.name||'').toLowerCase().includes(query));return `<div class="overlay" data-close><section class="sheet server-picker-sheet" data-server-picker><div class="sheet-head"><h2>Your servers</h2>${button('Done','close','icon-button')}</div><input class="search-field" data-server-search value="${esc(state.serverQuery)}" placeholder="Search servers" aria-label="Search your servers"><div class="server-picker-list">${servers.map(server=>`<button class="list-row" data-server="${esc(server.id)}">${fallbackImage(server.icon_url,server.name)}<span class="row-main"><span class="row-title">${esc(server.name)}</span><span class="row-sub">${esc(server.description||'Community')}</span></span>${server.id===state.selectedServer?'<span class="pill">Current</span>':'›'}</button>`).join('')||'<div class="empty-state">No servers match that search.</div>'}</div></section></div>`;}
    if (modal.type==='poll') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>Create a poll</h2>${button('Done','close','icon-button')}</div><form data-form="poll"><div class="field"><label>Question</label><input name="question" maxlength="300" required></div><div class="field"><label>Options (one per line)</label><textarea name="options" rows="4" placeholder="First option\nSecond option" required></textarea></div><label class="legal-check"><input name="multiple" type="checkbox"><span>Allow multiple choices</span></label>${button('Create poll','create-poll','primary')}</form></section></div>`;
    if (modal.type==='password-reset') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>${state.resetSent?'Choose a new password':'Reset your password'}</h2>${button('Done','close','icon-button')}</div>${state.resetSent?`<p class="quiet">Enter the six-digit code sent to ${esc(state.resetEmail)}.</p><form data-form="reset-confirm"><div class="field"><label>Reset code</label><input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></div><div class="field"><label>New password</label><input name="password" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></div><div class="field"><label>Confirm password</label><input name="confirm" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></div>${slider('Slide to reset password','confirm-reset')}</form>`:`<p class="quiet">We’ll send a reset code if this email has a verified Orbyte account.</p><form data-form="reset-request"><div class="field"><label>Verified email</label><input name="email" type="email" autocomplete="email" required></div>${slider('Slide to send reset code','request-reset')}</form>`}${state.error?`<p class="auth-error">${esc(state.error)}</p>`:''}</section></div>`;
    if (modal.type==='shop') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>Orbs & cosmetics</h2>${button('Done','close','icon-button')}</div><p class="quiet">Orbs balance: ${Number(state.orbs||0)}</p>${(state.cosmetics||[]).map(item=>`<article class="list-row">${item.preview_url?`<img class="avatar" src="${esc(item.preview_url)}" alt="">`:'✧'}<span class="row-main"><span class="row-title">${esc(item.name)}</span><span class="row-sub">${Number(item.price||0)} Orbs · ${esc(item.type||'cosmetic')}</span></span>${button(state.owned?.has(item.id)?'Equip':'Unlock',`cosmetic:${item.id}`,'secondary')}</article>`).join('')||'<div class="empty-state">Cosmetics are unavailable right now.</div>'}</section></div>`;
    if (modal.type==='clips') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>Your clips</h2>${button('Done','close','icon-button')}</div><p class="quiet">${state.clipUsed} of ${state.clipLimit} clips used${state.clipPlus?' · Orbyte Plus':''}. Clips can be up to 30 seconds and 30 MB.</p>${state.pendingClip?`<article class="card"><strong>Ready to save</strong><span class="row-sub">${esc(state.pendingClip.name)} · ${Math.ceil(state.clipDuration)} seconds</span><form data-form="clip-save"><div class="field"><label>Clip title</label><input name="title" maxlength="120" placeholder="A moment worth keeping"></div>${button('Save clip','save-clip','primary')}</form></article>`:''}<div class="quick-grid">${button(state.pendingClip?'Record another':'Record a 30-second clip','record-clip','secondary',!navigator.mediaDevices?.getDisplayMedia?'disabled':'')}${button('Refresh clips','refresh-clips','secondary')}</div><label class="field" style="margin-top:12px"><span class="quiet">Or choose a video file no longer than 30 seconds</span><input id="clip-file" type="file" accept="video/mp4,video/webm,video/quicktime" ${state.clipUsed>=state.clipLimit?'disabled':''}></label>${state.clips.map(clip=>`<article class="card"><video controls playsinline preload="none" src="${esc(state.clipURLs[clip.id]||'')}" style="width:100%;max-height:300px;border-radius:16px;background:#111"></video><div class="row" style="margin-top:9px"><span class="row-main"><span class="row-title">${esc(clip.title||'Orbyte clip')}</span><span class="row-sub">${Math.round(Number(clip.duration_seconds||0))}s · ${Math.ceil(Number(clip.size_bytes||0)/1024)} KB</span></span>${button('Delete',`delete-clip:${clip.id}`,'danger')}</div></article>`).join('')||'<div class="empty-state">Your saved clips will appear here.</div>'}</section></div>`;
    if (modal.type==='clips-recording') return `<div class="overlay"><section class="sheet"><div class="sheet-head"><h2>Recording a clip</h2></div><div class="empty-state"><strong>${Math.min(30,Math.floor(state.clipDuration))} / 30 seconds</strong>Keep the stream visible while Orbyte captures this moment.</div><div class="loading-bar"></div>${button('Stop and save','stop-clip-recording','primary','style="width:100%;margin-top:15px"')}</section></div>`;
    if (modal.type==='server-boost') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>Server boosts</h2>${button('Done','close','icon-button')}</div>${state.boost?`<section class="card"><div class="row-title">Level ${Number(state.boost.level||0)}</div><p class="quiet">${Number(state.boost.boost_count||0)} active boosts · ${Number(state.boost.boosts_to_next_level||0)} to next level</p></section>${state.boost.checkout_available?button('Boost this server','checkout-boost','primary','style="width:100%"'):'<p class="quiet">Boost checkout is unavailable right now.</p>'}`:'<div class="empty-state">Loading boost details…</div>'}</section></div>`;
    if (modal.type==='map-place'&&state.selectedMapPlace) {const place=state.selectedMapPlace;return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>${esc(place.name)}</h2>${button('Done','close','icon-button')}</div><p class="quiet">${esc(place.address||'')}</p>${place.image_url?`<img src="${esc(place.image_url)}" alt="" style="width:100%;max-height:240px;object-fit:cover;border-radius:20px">`:''}<div class="quick-grid">${button('Been here','map-visited','primary')}${button('Suggest to friends','map-suggest','secondary')}</div><a class="secondary full" style="display:grid;place-items:center;text-decoration:none;margin-top:10px;border-radius:14px;min-height:46px" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${place.lat},${place.lng}`)}" target="_blank" rel="noopener">Directions ↗</a></section></div>`;}
    if (modal.type==='pwa-guide') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>Install Orbyte</h2>${button('Done','close','icon-button')}</div><p class="quiet">Add Orbyte to your Home Screen for a full-screen app experience and faster access.</p>${state.installPrompt?button('Install Orbyte','install-pwa','primary','style="width:100%"'):`<article class="card"><strong>${/iPhone|iPad|iPod/i.test(navigator.userAgent)?'On iPhone or iPad':'On Android'}</strong><p class="quiet">${/iPhone|iPad|iPod/i.test(navigator.userAgent)?'Open this page in Safari, tap Share, then choose “Add to Home Screen”.':'Open your browser menu and choose “Install app” or “Add to Home screen”.'}</p></article>`}</section></div>`;
    if (modal.type==='search') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>Search Orbyte</h2>${button('Done','close','icon-button')}</div><input class="search-field" id="global-search" placeholder="Search friends and messages"><div class="quiet" style="margin-top:12px">Search people from Friends, then open a DM. Channel history loads when you enter a conversation.</div></section></div>`;
    if (modal.type==='create-server') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>Create a community</h2>${button('Done','close','icon-button')}</div><form data-form="server-create"><div class="field"><label>Name</label><input name="name" minlength="2" maxlength="80" required></div>${slider('Slide to create server','create-server')}</form></section></div>`;
    if (modal.type==='new-post') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>Share a post</h2>${button('Done','close','icon-button')}</div><form data-form="new-post"><div class="field"><label>What’s happening?</label><textarea name="content" rows="5" maxlength="2000" required></textarea></div>${slider('Slide to post','publish-post')}</form></section></div>`;
    if (modal.type==='edit-profile') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>Edit profile</h2>${button('Done','close','icon-button')}</div><form data-form="profile"><div class="field"><label>Display name</label><input name="display_name" maxlength="40" value="${esc(state.me.display_name||'')}"></div><div class="field"><label>Username</label><input name="username" minlength="2" maxlength="24" value="${esc(state.me.username||'')}"></div><div class="field"><label>About</label><textarea name="about" maxlength="500">${esc(state.me.bio||'')}</textarea></div>${slider('Slide to save profile','save-profile')}</form></section></div>`;
    if (modal.type==='security') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>Account & security</h2>${button('Done','close','icon-button')}</div><p class="quiet">Protect your account with passkeys, email verification, and recovery codes.</p>${state.backupCodes?.length?`<article class="card"><strong>Save your recovery codes</strong><p class="quiet">These are shown once. Store them somewhere private.</p><code>${state.backupCodes.map(esc).join('<br>')}</code></article>`:''}<section class="card"><div class="row-title">Email two-factor authentication</div><p class="quiet">${state.securitySettings?.email_enabled?'Enabled':'Disabled'} · ${state.securitySettings?.email_verified?`Verified ${esc(state.securitySettings.masked_email||'email')}`:'A verified email is required.'}</p><form data-form="email-2fa"><div class="field"><label>Current password</label><input name="password" type="password" autocomplete="current-password" required></div>${slider(state.securitySettings?.email_enabled?'Slide to disable':'Slide to enable',state.securitySettings?.email_enabled?'disable-email-2fa':'enable-email-2fa',!state.securitySettings?.email_verified)}</form></section><form data-form="passkey-register"><div class="field"><label>Current password</label><input name="password" type="password" autocomplete="current-password" required></div><div class="field"><label>Passkey name</label><input name="name" maxlength="80" value="This device" required></div>${slider('Slide to add a passkey','register-passkey')}</form><div class="section-title">Registered passkeys</div>${(state.passkeys||[]).map(item=>`<div class="list-row"><span class="row-main"><span class="row-title">${esc(item.name||'Passkey')}</span><span class="row-sub">Added ${esc(item.created_at?new Date(Number(item.created_at)).toLocaleDateString():'')}</span></span>${button('Remove',`remove-passkey:${item.id}`,'danger')}</div>`).join('')||'<div class="quiet">No passkeys registered on this account yet.</div>'}<div class="section-title">Active sessions</div>${(state.sessions||[]).map(session=>`<div class="list-row"><span class="row-main"><span class="row-title">${esc(session.device_name||'Orbyte device')}${session.current?' · This device':''}</span><span class="row-sub">${esc(session.created_at?new Date(Number(session.created_at)).toLocaleString():'')}</span></span>${session.current?'':button('Sign out',`end-session:${session.id}`,'danger')}</div>`).join('')||'<div class="quiet">No other sessions.</div>'}<form data-form="backup-codes"><div class="field"><label>Current password</label><input name="password" type="password" autocomplete="current-password" required></div>${slider('Slide to refresh recovery codes','refresh-backup-codes')}</form></section></div>`;
    if (modal.type==='generic') return `<div class="overlay" data-close><section class="sheet"><div class="sheet-head"><h2>${esc(modal.title)}</h2>${button('Done','close','icon-button')}</div><p class="quiet">${esc(modal.message||'This feature is available from your Orbyte account.')}</p>${modal.action?button(esc(modal.action.label),modal.action.id,'primary','style="width:100%"'):''}</section></div>`;
    return '';
  }

  function renderWrappedModal() {
    const stats=state.wrappedStats;
    const stat=(title,value,detail)=>`<article class="wrapped-stat"><small>${esc(title)}</small><strong>${esc(Number(value||0).toLocaleString())}</strong><div class="row-sub">${esc(detail)}</div></article>`;
    const friends=(stats?.best_friends||[]).map((friend,index)=>`<div class="wrapped-friend"><span class="pill">${index+1}</span>${fallbackImage(friend.avatar_url,friend.display_name||friend.username)}<span class="row-main"><span class="row-title">${esc(friend.display_name||friend.username)}</span><span class="row-sub">${Number(friend.message_count||0).toLocaleString()} messages</span></span></div>`).join('');
    const targets=(state.dms||[]).filter(dm=>!dm.is_saved_messages).slice(0,12).map(dm=>`<button class="list-row wrapped-share-target" data-action="wrapped-share-dm:${esc(dm.id)}">${fallbackImage(dm.avatar_url,dm.display_name||dm.username)}<span class="row-main"><span class="row-title">${esc(dm.display_name||dm.name||dm.username||'Direct message')}</span><span class="row-sub">${state.wrappedBusy===dm.id?'Sending…':'Share recap'}</span></span>›</button>`).join('');
    const title=stats?.user?.display_name?`${stats.user.display_name}’s year on Orbyte`:'Your year on Orbyte';
    return `<div class="overlay" data-close><section class="wrapped-sheet" role="dialog" aria-modal="true" aria-label="Orbyte Wrapped 2026"><div class="sheet-head"><span class="wrapped-eyebrow">ORBYTE · ${Number(stats?.year||2026)}</span>${button('Done','close','icon-button','aria-label="Close Wrapped"')}</div>
      ${state.wrappedLoading?'<div class="empty-state"><strong>Gathering your year…</strong>Your private recap is loading.</div>':''}
      ${!state.wrappedLoading&&state.wrappedError?`<div class="empty-state"><strong>Couldn’t load Wrapped</strong>${esc(state.wrappedError)}${button('Try again','wrapped-retry','primary','style="margin-top:14px"')}</div>`:''}
      ${!state.wrappedLoading&&!state.wrappedError&&stats?`<h1 class="wrapped-heading">${esc(title)}</h1><p class="wrapped-intro">A look at the conversations and communities that made your year.</p>
        <div class="wrapped-stat-grid">${stat('MESSAGES SENT',stats.messages_sent,'Across Orbyte in 2026')}${stat('SERVERS JOINED',stats.servers_joined,'New communities')}${stat('SERVERS CREATED',stats.servers_created,'Communities you started')}${stat('DAYS ON ORBYTE',stats.days_on_orbyte,`About ${Number(stats.months_on_orbyte||0)} months`)}</div>
        <section class="wrapped-panel"><h3>Best friends</h3>${friends||'<p class="quiet">You spent the year meeting new people. Your list is still warming up.</p>'}${stats.best_friends?.[0]?`<p class="row-sub" style="margin-top:10px">Your top chat was with ${esc(stats.best_friends[0].display_name||stats.best_friends[0].username)}.</p>`:''}</section>
        ${stats.most_active_server?`<section class="wrapped-panel"><h3>Your busiest server</h3><div class="row-title">${esc(stats.most_active_server.name)}</div><div class="row-sub">${Number(stats.most_active_server.message_count||0).toLocaleString()} messages in 2026</div></section>`:''}
        <section class="wrapped-panel"><h3>Share your recap</h3><p class="quiet">Your Wrapped is private until you choose a destination.</p>${button(state.wrappedSharing?'Choose a direct message':'Share in an Orbyte chat','wrapped-toggle-sharing','primary','style="width:100%"')}${state.wrappedSharing?(targets||'<p class="quiet">Start a direct message before sharing your recap.</p>'):''}${button('Share outside Orbyte','wrapped-copy','secondary','style="width:100%;margin-top:8px"')}${state.wrappedShareStatus?`<p class="quiet" role="status">${esc(state.wrappedShareStatus)}</p>`:''}</section>`:''}
    </section></div>`;
  }

  function formatTime(timestamp) { const n=Number(timestamp||0); return n ? new Date(n < 1e12 ? n*1000 : n).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}) : ''; }
  function bind() {
    root.querySelectorAll('[data-action]').forEach(node=>node.addEventListener('click',()=>act(node.dataset.action,node)));
    root.querySelectorAll('[data-mode]').forEach(node=>node.addEventListener('click',()=>{state.authMode=node.dataset.mode;state.error='';render();}));
    root.querySelectorAll('[data-theme-choice]').forEach(node=>node.addEventListener('click',()=>{state.theme=node.dataset.themeChoice;localStorage.setItem('orbyte.mobile.theme',state.theme);render();}));
    root.querySelectorAll('[data-layout-choice]').forEach(node=>node.addEventListener('click',()=>{state.layout=node.dataset.layoutChoice;localStorage.setItem('orbyte.mobile.layout',state.layout);render();}));
    root.querySelectorAll('[data-tab]').forEach(node=>node.addEventListener('click',()=>{state.tab=node.dataset.tab;state.messageSubview='';state.conversation=null;state.modal=null;state.search='';render();loadTab(state.tab);}));
    root.querySelectorAll('[data-server]').forEach(node=>node.addEventListener('click',async()=>{state.selectedServer=node.dataset.server;state.conversation=null;if(node.closest('[data-server-picker]'))state.modal=null;state.serverQuery='';render();try{const data=await api(`/api/servers/${enc(node.dataset.server)}/channels`);state.channels=state.channels.filter(item=>item.server_id!==node.dataset.server).concat(data.channels||[]);render();}catch(error){toast(error.message);}}));
    root.querySelectorAll('[data-channel]').forEach(node=>node.addEventListener('click',()=>{const channel=state.channels.find(item=>item.id===node.dataset.channel);if(channel)openChannel(channel);else openConversation('channel',node.dataset.channel,node.querySelector('.row-main')?.textContent?.trim()||'channel');}));
    root.querySelectorAll('[data-dm]').forEach(node=>node.addEventListener('click',()=>{const dm=state.dms.find(item=>item.id===node.dataset.dm);openConversation('dm',node.dataset.dm,dm?.display_name||dm?.name||dm?.username||'Message');}));
    root.querySelectorAll('[data-user-dm]').forEach(node=>node.addEventListener('click',()=>createDM(node.dataset.userDm)));
    root.querySelectorAll('[data-captcha-choice]').forEach(node=>node.addEventListener('click',()=>verifyCaptcha(node.dataset.captchaChoice)));
    root.querySelectorAll('[data-create-mode]').forEach(node=>node.addEventListener('click',()=>{state.modal.mode=node.dataset.createMode;state.error='';render();}));
    root.querySelectorAll('[data-close]').forEach(node=>node.addEventListener('click',event=>{if(event.target===node){state.modal=null;render();}}));
    root.querySelectorAll('[data-search]').forEach(node=>node.addEventListener('input',()=>{state.search=node.value;const position=node.selectionStart;render();const next=$('[data-search]');if(next){next.focus();next.setSelectionRange(position,position);}}));
    root.querySelectorAll('[data-server-search]').forEach(node=>node.addEventListener('input',()=>{state.serverQuery=node.value;const position=node.selectionStart;render();const next=$('[data-server-search]');if(next){next.focus();next.setSelectionRange(position,position);}}));
    const horizontalRail=$('[data-horizontal-server-rail]');
    if(horizontalRail){let touchStart=null;horizontalRail.addEventListener('touchstart',event=>{const touch=event.touches[0];touchStart={x:touch.clientX,y:touch.clientY};},{passive:true});horizontalRail.addEventListener('touchend',event=>{if(!touchStart)return;const touch=event.changedTouches[0],dx=touch.clientX-touchStart.x,dy=touch.clientY-touchStart.y;touchStart=null;if(dy<-44&&Math.abs(dy)>Math.abs(dx)){state.serverQuery='';state.modal={type:'server-picker'};render();}},{passive:true});}
    root.querySelectorAll('[data-slide]').forEach(installSlide);
    root.querySelectorAll('form[data-form]').forEach(form=>form.addEventListener('submit',event=>{event.preventDefault();submitForm(form.dataset.form,new FormData(form));}));
    const search=$('#global-search'); if(search) search.addEventListener('input',()=>{const query=search.value.trim();if(query.length>1){state.tab='friends';state.modal=null;state.search=query;render();}});
    const discoverySearch=$('#discovery-search');if(discoverySearch)discoverySearch.addEventListener('input',()=>{state.discoveryQuery=discoverySearch.value;clearTimeout(state.discoveryTimer);state.discoveryTimer=setTimeout(()=>searchDiscovery(state.discoveryQuery),350);});
    const clipFile=$('#clip-file');if(clipFile)clipFile.addEventListener('change',()=>chooseClipFile(clipFile.files?.[0]));
    const messageFiles=$('#message-files');if(messageFiles)messageFiles.addEventListener('change',()=>{state.messageFiles=[...state.messageFiles,...Array.from(messageFiles.files||[])].slice(0,4);render();});
    const mapSearch=$('#map-search');if(mapSearch)mapSearch.addEventListener('input',()=>{state.mapQuery=mapSearch.value;clearTimeout(state.mapSearchTimer);state.mapSearchTimer=setTimeout(()=>searchMapPlaces(state.mapQuery),450);});
    if(state.modal?.type==='qr') requestAnimationFrame(drawQR);
    if(state.tab==='map'&&!state.conversation) requestAnimationFrame(drawMap);
    const scroller=$('#chat-scroll'); if(scroller) scroller.scrollTop=scroller.scrollHeight;
  }
  function installSlide(control) {
    let start=0, progress=0, active=false; const action=control.dataset.slide;
    const set=value=>{progress=Math.max(0,Math.min(1,value));const travel=Math.max(0,control.getBoundingClientRect().width-58);control.style.setProperty('--progress',progress);control.style.setProperty('--x',`${progress*travel}px`);control.style.setProperty('--fill',`${50+progress*travel}px`);};
    control.addEventListener('pointerdown',event=>{if(control.disabled)return;active=true;start=event.clientX;control.setPointerCapture?.(event.pointerId);});
    control.addEventListener('pointermove',event=>{if(!active)return;const rect=control.getBoundingClientRect();set((event.clientX-start)/(rect.width-58));});
    control.addEventListener('pointerup',()=>{if(!active)return;active=false;if(progress>.82){act(action,control);set(1);}else set(0);});
    control.addEventListener('pointercancel',()=>{active=false;set(0);});
    control.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();act(action,control);}});
  }

  async function submitForm(kind, form) {
    const values=Object.fromEntries(form.entries()); state.error='';
    if(kind==='login') return startAuth({kind,identity:String(values.identity||'').trim(),password:values.password});
    if(kind==='signup') {
      if(values.password!==values.confirm_password){state.error='Passwords do not match.';render();return;}
      if(!values.accept_terms){state.error='Accept the Terms of Service and Community Guidelines to continue.';render();return;}
      return startAuth({kind,username:String(values.username||'').trim(),display_name:String(values.display_name||'').trim(),password:values.password,birth_date:values.birth_date});
    }
    if(kind==='mfa') return verifyMFA(values.code);
    if(kind==='message') return sendMessage(values.content,state.messageFiles);
    if(kind==='server-create') return startCaptcha('create_server',{kind:'create_server',name:String(values.name||'').trim()});
    if(kind==='server-join') return startCaptcha('join_server',{kind:'join_server',code:String(values.code||'').trim()});
    if(kind==='invite') return sendFriendRequest(String(values.tag||'').trim());
    if(kind==='new-post') return publishPost(String(values.content||'').trim());
    if(kind==='new-event') return publishEvent(values);
    if(kind==='group-dm') return createGroupDM(form);
    if(kind==='forum-post') return createForumPost(values);
    if(kind==='forum-reply') return sendForumReply(values.content);
    if(kind==='calendar-event') return createCalendarEvent(values);
    if(kind==='role-create') return createServerRole(values);
    if(kind==='server-discovery') return saveServerDiscovery(values);
    if(kind==='post-comment') return sendPostComment(values.content);
    if(kind==='poll') return createPoll(values);
    if(kind==='thread-message') return sendThreadMessage(values.content);
    if(kind==='reset-request'){state.resetEmail=String(values.email||'').trim().toLowerCase();if(!state.resetEmail)return toast('Enter your verified email address.');return startCaptcha('password_reset',{kind:'password_reset',email:state.resetEmail});}
    if(kind==='reset-confirm'){if(values.password!==values.confirm){state.error='The passwords do not match.';render();return;}return confirmPasswordReset(values);}
    if(kind==='profile') return saveProfile(values);
    if(kind==='passkey-register') return registerPasskey(values);
    if(kind==='server-rename') return renameServer(values.name);
    if(kind==='channel-create') return createChannel(values);
    if(kind==='clip-save') return saveClip(values);
    if(kind==='email-2fa') return setEmailTwoFactor(values.password);
    if(kind==='backup-codes') return refreshBackupCodes(values.password);
  }

  async function startAuth(auth) { state.pendingAuth=auth; await startCaptcha(auth.kind==='signup'?'signup':'login',auth); }
  async function startCaptcha(action,pending) {
    state.busy=true;state.error='';render();
    try { state.captcha=await api(`/api/captcha/challenge?action=${encodeURIComponent(action)}`,{method:'GET'});state.pendingAuth=pending; }
    catch(error){state.error=error.message;}
    finally{state.busy=false;render();}
  }
  async function verifyCaptcha(choice) {
    if(!state.captcha||!state.pendingAuth)return;state.busy=true;state.error='';render();
    try {
      const verified=await api('/api/captcha/verify',{method:'POST',body:{challenge_id:state.captcha.challenge_id,choice},headers:{}});
      const challenge=state.captcha, pending=state.pendingAuth;state.captcha=null;state.pendingAuth=null;
      if(pending.kind==='login') await finishLogin({identity:pending.identity,password:pending.password,device_id:deviceID(),captcha_token:verified.token});
      else if(pending.kind==='signup') await finishSignup({username:pending.username,display_name:pending.display_name||pending.username,password:pending.password,birth_date:pending.birth_date,accept_terms:true,terms_version:challenge.terms_version||'2026-11-30-r1',guidelines_version:challenge.guidelines_version||'2026-09-25-r2',captcha_token:verified.token});
      else if(pending.kind==='create_server') { const result=await api('/api/servers',{method:'POST',body:{name:pending.name,captcha_token:verified.token}});await hydrate();state.selectedServer=result.server_id||state.servers[0]?.id;state.tab='home';state.modal=null; }
      else if(pending.kind==='join_server') { await api('/api/invites/join',{method:'POST',body:{code:pending.code,captcha_token:verified.token}});await hydrate();state.tab='home';state.modal=null; }
      else if(pending.kind==='join_discovery') { await api(`/api/discovery/${enc(pending.server_id)}/join`,{method:'POST',body:{captcha_token:verified.token}});await hydrate();state.modal={type:'discovery'};toast('Joined the community.'); }
      else if(pending.kind==='password_reset') { await api('/api/auth/password-reset/request',{method:'POST',body:{email:pending.email,captcha_token:verified.token}});state.resetEmail=pending.email;state.resetSent=true;state.modal={type:'password-reset'}; }
    } catch(error) {state.error=error.message;state.captcha=null;}
    finally{state.busy=false;render();}
  }
  async function finishLogin(body) {
    const result=await api('/api/auth/login',{method:'POST',body:{...body,device_id:body.device_id||deviceID()}});
    if(result.two_factor_required&&result.challenge_id){state.pendingAuth={kind:'mfa',challenge_id:result.challenge_id,methods:result.methods||[]};state.me=null;return;}
    await completeAuth(result);
  }
  async function finishSignup(body) {const result=await api('/api/auth/signup',{method:'POST',body});await completeAuth(result);}
  async function verifyMFA(code) {
    if(!state.pendingAuth?.challenge_id)return;setBusy(true);
    try {const result=await api('/api/auth/2fa/verify',{method:'POST',body:{challenge_id:state.pendingAuth.challenge_id,code:String(code||'').trim(),device_id:deviceID()}});state.pendingAuth=null;await completeAuth(result);}
    catch(error){state.error=error.message;}
    finally{state.busy=false;render();}
  }
  function decodeCredentialID(value){const normalized=String(value||'').replace(/-/g,'+').replace(/_/g,'/');const padded=normalized+'='.repeat((4-normalized.length%4)%4);const binary=atob(padded);return Uint8Array.from(binary,character=>character.charCodeAt(0));}
  function encodeCredentialBytes(value){if(!value)return null;const bytes=new Uint8Array(value);let binary='';bytes.forEach(byte=>binary+=String.fromCharCode(byte));return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
  function serializeCredential(credential){if(typeof credential.toJSON==='function')return credential.toJSON();const response={clientDataJSON:encodeCredentialBytes(credential.response.clientDataJSON)};if(credential.response.attestationObject)response.attestationObject=encodeCredentialBytes(credential.response.attestationObject);if(credential.response.authenticatorData)response.authenticatorData=encodeCredentialBytes(credential.response.authenticatorData);if(credential.response.signature)response.signature=encodeCredentialBytes(credential.response.signature);if(credential.response.userHandle)response.userHandle=encodeCredentialBytes(credential.response.userHandle);if(credential.response.getTransports)response.transports=credential.response.getTransports();return{id:credential.id,rawId:encodeCredentialBytes(credential.rawId),type:credential.type,response,clientExtensionResults:credential.getClientExtensionResults?.()||{}};}
  async function loginWithPasskey(){if(!window.PublicKeyCredential||!navigator.credentials){toast('Passkeys are not available in this browser.');return;}try{const start=await api('/api/auth/2fa/passkey/options',{method:'POST',body:{challenge_id:state.pendingAuth.challenge_id}});const options=start.options;options.challenge=decodeCredentialID(options.challenge);if(options.allowCredentials)options.allowCredentials=options.allowCredentials.map(item=>({...item,id:decodeCredentialID(item.id)}));const assertion=await navigator.credentials.get({publicKey:options});const result=await api('/api/auth/2fa/passkey/verify',{method:'POST',body:{challenge_id:start.challenge_id,response:serializeCredential(assertion),device_id:deviceID()}});state.pendingAuth=null;await completeAuth(result);}catch(error){state.error=error.name==='NotAllowedError'?'Passkey sign-in was cancelled.':error.message;render();}}
  async function registerPasskey(values){if(!window.PublicKeyCredential||!navigator.credentials){toast('Passkeys are not supported by this browser.');return;}try{const start=await api('/api/account/passkeys/register/options',{method:'POST',body:{password:values.password}});const options=start.options;options.challenge=decodeCredentialID(options.challenge);options.user.id=decodeCredentialID(options.user.id);if(options.excludeCredentials)options.excludeCredentials=options.excludeCredentials.map(item=>({...item,id:decodeCredentialID(item.id)}));const credential=await navigator.credentials.create({publicKey:options});const result=await api('/api/account/passkeys/register/verify',{method:'POST',body:{challenge_id:start.challenge_id,response:serializeCredential(credential),name:values.name}});state.backupCodes=result.backup_codes||[];toast(result.warning||'Passkey added to your account.');const data=await api('/api/account/passkeys');state.passkeys=data.passkeys||[];render();}catch(error){toast(error.name==='NotAllowedError'?'Passkey setup was cancelled.':error.message);}}
  async function setEmailTwoFactor(password){const enabled=!state.securitySettings?.email_enabled;try{const result=await api(`/api/account/2fa/email/${enabled?'enable':'disable'}`,{method:'POST',body:{password}});state.backupCodes=result.backup_codes||[];const [settings,sessions]=await Promise.all([api('/api/account/2fa'),api('/api/account/sessions')]);state.securitySettings=settings;state.sessions=sessions.sessions||[];state.modal={type:'security'};toast(enabled?'Email two-factor authentication enabled.':'Email two-factor authentication disabled.');render();}catch(error){toast(error.message);}}
  async function refreshBackupCodes(password){try{const result=await api('/api/account/2fa/backup-codes/regenerate',{method:'POST',body:{password}});state.backupCodes=result.backup_codes||[];toast('New recovery codes created.');render();}catch(error){toast(error.message);}}
  async function completeAuth(result) {
    const token=result.token||result.session_token||result.access_token||result.auth_token;
    if(!token)throw new Error('Orbyte did not return a session token.');
    state.token=token;localStorage.setItem(TOKEN_KEY,token);localStorage.setItem('orbyte_token',token);state.error='';await hydrate();
  }
  function deviceID() {let id=localStorage.getItem('orbyte.web.device-id');if(!id){id=crypto.randomUUID?.()||`web-${Date.now()}-${Math.random().toString(36).slice(2)}`;localStorage.setItem('orbyte.web.device-id',id);}return id;}
  function isRestricted(payload) {
    return Boolean(payload && (payload.restricted || payload.gate === 'restricted' || payload.restriction ||
      ['ACCOUNT_BANNED','ACCOUNT_SUSPENDED','ACCOUNT_RESTRICTED','ACCOUNT_DISABLED'].includes(String(payload.code||payload.error_code||'').toUpperCase())));
  }
  function hideSignedInContent(message) {
    clearInterval(state.poller);
    Object.assign(state,{me:null,servers:[],channels:[],dms:[],friends:[],requests:[],messages:[],conversation:null,modal:null,thread:null,threadMessages:[],messageFiles:[],selectedServer:null,sessionRestoreError:message});
    render();
    throw new Error(message);
  }
  async function startupRequest(path) {
    const abort = new AbortController();
    const timer = setTimeout(()=>abort.abort(),6000);
    try { return await api(path,{signal:abort.signal}); }
    catch (error) {
      if(error.name==='AbortError') throw new Error('Orbyte took too long to check your sign-in. Please try again.');
      if(error.status===401 || error.status===403 || isRestricted(error.data)) hideSignedInContent('Orbyte could not verify this saved sign-in. Try again or open desktop Orbyte.');
      throw error;
    } finally { clearTimeout(timer); }
  }
  let pendingHydration=null;
  function hydrate() {
    if(pendingHydration)return pendingHydration;
    pendingHydration=hydrateSession().finally(()=>{pendingHydration=null;});
    return pendingHydration;
  }
  async function hydrateSession() {
    const session = state.token;
    await startupRequest('/api/account-gate').then(gate=>{
      if(!gate || !Object.keys(gate).length) throw new Error('Could not verify account access. Open desktop Orbyte to continue.');
      if(isRestricted(gate) || gate.allowed===false) hideSignedInContent('Open desktop Orbyte to view your account standing.');
      if(gate.ok===false) hideSignedInContent('Could not verify account access. Open desktop Orbyte to continue.');
    });
    let usedFullBootstrap=false;
    const fullBootstrap=()=>{usedFullBootstrap=true;return startupRequest('/api/bootstrap');};
    let data=await startupRequest('/api/bootstrap/core').catch(error=>{if(error.status===404)return fullBootstrap();throw error;});
    if(state.token!==session || !session) return;
    if(isRestricted(data)) hideSignedInContent('Open desktop Orbyte to view your account standing.');
    let user=data?.me;
    if(!user?.id) throw new Error('Could not load your account. Try again or open desktop Orbyte.');
    const legal=(body)=>body?.me?.legal?.acceptance_required;
    const age=(body)=>body?.me?.age_safety?.declaration_required;
    const blockPolicy=(body)=>{
      if(legal(body)===true) hideSignedInContent('Review and accept the current Terms and Community Guidelines in desktop Orbyte, then try again here.');
      if(age(body)===true) hideSignedInContent('Complete age setup in desktop Orbyte, then try again here.');
    };
    blockPolicy(data);
    // Compact startup responses can omit policy. Ask the full endpoint before
    // drawing any conclusion about requirements. Never treat missing as false.
    if(!usedFullBootstrap && (legal(data)!==false || age(data)!==false)){
      const full=await fullBootstrap();
      if(state.token!==session) return;
      if(isRestricted(full)) hideSignedInContent('Open desktop Orbyte to view your account standing.');
      if(String(full?.me?.id)!==String(user.id))
        hideSignedInContent('Could not confirm your saved account. Try again or open desktop Orbyte.');
      blockPolicy(full);
      user={...user,...full.me,legal:legal(full)===false?full.me.legal:user.legal,age_safety:age(full)===false?full.me.age_safety:user.age_safety};
      data={...full,...data,me:user};
    }
    if(user.legal?.acceptance_required!==false || user.age_safety?.declaration_required!==false)
      hideSignedInContent('Orbyte did not return your Terms and age status. This does not mean you need to accept anything. Try again or open desktop Orbyte.');
    state.me=user;state.sessionRestoreError='';state.servers=data.servers||[];state.channels=data.channels||[];state.friends=data.friends||[];state.requests=data.friend_requests||[];state.dms=(data.dms||[]).sort((a,b)=>(b.updated_at||0)-(a.updated_at||0));
    state.selectedServer=state.servers.some(server=>server.id===state.selectedServer)?state.selectedServer:state.servers[0]?.id||null;
    const query=new URLSearchParams(location.search);const dm=query.get('open_dm')||query.get('dm_id');const channel=query.get('channel_id');const post=query.get('open_post');const friendQR=query.get('add_friend');const requestedTab=query.get('tab')||(post?'feed':null);if(state.mobileNav.includes(requestedTab))state.tab=requestedTab;
    if(friendQR){state.pendingFriendID=friendQR;state.modal={type:'friend-confirm'};history.replaceState({},'',location.pathname);}
    render(); // Keep the shell usable while optional deep links load.
    if(dm){const found=state.dms.find(item=>item.id===dm);await openConversation('dm',dm,found?.display_name||'Message');}
    else if(channel){const found=state.channels.find(item=>item.id===channel);if(found)await openChannel(found);else await openConversation('channel',channel,'Channel');state.selectedServer=query.get('server_id')||found?.server_id||state.selectedServer;}
    else if(post){await loadTab('feed');}
    render();if(state.token)startPolling();
  }
  async function loadTab(tab) {
    try {
      if(tab==='feed') state.feed=await api('/api/feed');
      if(tab==='map'){const result=await api('/api/map/friends');state.mapFriends=result.friends||[];}
      if(tab==='messages'){const data=await api('/api/sync/cursor',{method:'POST',body:{views:[],include_social:true}});if(data.dms)state.dms=data.dms;}
    } catch(error){toast(error.message);}
    render();
  }
  async function loadWrapped() {
    state.wrappedLoading=true;state.wrappedError='';state.wrappedStats=null;state.wrappedShareStatus='';render();
    try { state.wrappedStats=await api('/api/wrapped/2026'); }
    catch(error) { state.wrappedError=error.message||'Your Wrapped could not be loaded.'; }
    finally { state.wrappedLoading=false;render(); }
  }
  function wrappedShareText() {
    const stats=state.wrappedStats;if(!stats)return 'My Orbyte Wrapped 2026';
    const best=stats.best_friends?.[0];
    return `My Orbyte Wrapped 2026\n${Number(stats.messages_sent||0).toLocaleString()} messages · ${Number(stats.servers_joined||0)} servers joined · ${Number(stats.servers_created||0)} created${best?`\nMy top chat was with ${best.display_name||best.username} (${Number(best.message_count||0).toLocaleString()} messages together)`:''}\nI’ve been on Orbyte for ${Number(stats.days_on_orbyte||0).toLocaleString()} days.`;
  }
  async function shareWrappedOutside() {
    const text=wrappedShareText();
    try {
      if(navigator.share) { await navigator.share({title:'My Orbyte Wrapped 2026',text}); state.wrappedShareStatus='Your recap was shared.'; }
      else { await navigator.clipboard.writeText(text); state.wrappedShareStatus='Your recap was copied.'; }
    } catch(error) { if(error?.name!=='AbortError')state.wrappedShareStatus='Could not open sharing on this device. Try copying the recap.'; }
    render();
  }
  async function shareWrappedToDM(id) {
    if(!id||state.wrappedBusy)return;
    state.wrappedBusy=id;state.wrappedShareStatus='';render();
    try { await api('/api/wrapped/2026/share',{method:'POST',body:{kind:'dm',target_id:id}});const dm=state.dms.find(item=>item.id===id);state.wrappedShareStatus=`Shared with ${dm?.display_name||dm?.username||'your friend'}.`; }
    catch(error) { state.wrappedShareStatus=error.message||'Could not share to this conversation.'; }
    finally { state.wrappedBusy='';render(); }
  }
  function drawMap() {
    const host=$('#friend-map');if(!host||!window.L)return;
    if(host._orbyteMap){host._orbyteMap.invalidateSize();return;}
    const points=state.mapFriends.filter(friend=>Number.isFinite(Number(friend.lat))&&Number.isFinite(Number(friend.lng)));
    const center=points.length?[Number(points[0].lat),Number(points[0].lng)]:[20,0];
    const map=L.map(host,{zoomControl:false,scrollWheelZoom:false}).setView(center,points.length?11:2);host._orbyteMap=map;
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap contributors'}).addTo(map);
    points.forEach(friend=>L.marker([Number(friend.lat),Number(friend.lng)]).addTo(map).bindPopup(esc(friend.display_name||friend.username||'Orbyte friend')));
    requestAnimationFrame(()=>map.invalidateSize());
  }
  async function searchMapPlaces(query){const clean=String(query||'').trim();if(clean.length<2){state.mapPlaces=[];render();return;}try{const data=await api(`/api/map/places/search?${new URLSearchParams({q:clean})}`);if(clean===state.mapQuery)state.mapPlaces=data.places||[];}catch(error){toast(error.message);}render();}
  async function saveMapPlace(suggested,visited){const place=state.selectedMapPlace;if(!place)return;try{await api('/api/map/suggestions',{method:'POST',body:{place_id:place.place_id,place_name:place.name,lat:place.lat,lng:place.lng,suggested,visited}});toast(visited?'Added to places you’ve visited.':'Suggested to your friends.');state.modal=null;render();}catch(error){toast(error.message);}}
  async function openConversation(kind,id,name) {
    const conversation={kind,id,name};
    state.conversation=conversation;state.messages=[];state.messageFiles=[];state.thread=null;state.threadMessages=[];render();
    const prefix=(kind==='dm'?'/api/dms/':'/api/channels/')+enc(id);
    try {
      const data=await api(prefix+'/messages?limit=50');
      if(state.conversation!==conversation)return;
      state.messages=Array.isArray(data.messages)?data.messages:[];
      render();
      // A slow read receipt must not delay painting messages.
      void api(prefix+'/read',{method:'POST',body:{}}).catch(()=>{});
    } catch(error) {
      if(state.conversation===conversation)toast(error.message);
    }
  }
  async function openChannel(channel){const kind=String(channel.channel_kind||channel.type||'text').toLowerCase(),id=channel.id,name=channel.name;if(kind==='forum'){state.conversation={kind:'forum',id,name};state.forumPosts=[];render();try{const data=await api(`/api/channels/${enc(id)}/forum-posts`);state.forumPosts=data.posts||[];}catch(error){toast(error.message);}render();return;}if(kind==='calendar'){state.conversation={kind:'calendar',id,name};const from=Date.now()-30*86400000,to=Date.now()+366*86400000;render();try{const data=await api(`/api/channels/${enc(id)}/calendar-events?from=${from}&to=${to}`);state.calendarEvents=data.events||[];}catch(error){toast(error.message);}render();return;}openConversation('channel',id,name);}
  async function openForumPost(id){try{const data=await api(`/api/forum-posts/${enc(id)}/messages`);state.forumPost=data.post;state.forumMessages=data.messages||[];state.modal={type:'forum-post'};render();}catch(error){toast(error.message);}}
  async function createForumPost(values){if(!state.conversation?.id)return;try{await api(`/api/channels/${enc(state.conversation.id)}/forum-posts`,{method:'POST',body:{title:String(values.title||'').trim(),content:String(values.content||'').trim()}});const data=await api(`/api/channels/${enc(state.conversation.id)}/forum-posts`);state.forumPosts=data.posts||[];state.modal=null;render();toast('Discussion posted.');}catch(error){toast(error.message);}}
  async function sendForumReply(content){if(!state.forumPost)return;try{await api(`/api/forum-posts/${enc(state.forumPost.id)}/messages`,{method:'POST',body:{content:String(content||'').trim()}});const data=await api(`/api/forum-posts/${enc(state.forumPost.id)}/messages`);state.forumMessages=data.messages||[];render();}catch(error){toast(error.message);}}
  async function createCalendarEvent(values){if(!state.conversation?.id)return;const starts=Date.parse(values.starts_at||''),ends=values.ends_at?Date.parse(values.ends_at):null;if(!Number.isSafeInteger(starts)||(ends!==null&&!Number.isSafeInteger(ends))){toast('Choose a valid event time.');return;}try{await api(`/api/channels/${enc(state.conversation.id)}/calendar-events`,{method:'POST',body:{title:String(values.title||'').trim(),description:String(values.description||'').trim(),starts_at:starts,ends_at:ends}});const from=Date.now()-30*86400000,to=Date.now()+366*86400000,data=await api(`/api/channels/${enc(state.conversation.id)}/calendar-events?from=${from}&to=${to}`);state.calendarEvents=data.events||[];state.modal=null;render();toast('Event scheduled.');}catch(error){toast(error.message);}}
  async function sendMessage(content,files=[]) {
    const text=String(content||'').trim();if((!text&&!files.length)||!state.conversation)return;
    const form=$('.composer textarea');if(form)form.value='';
    try {const dm=state.conversation.kind==='dm',body=files.length?new FormData():{content:text};if(files.length){body.append('content',text);files.forEach(file=>body.append('files',file,file.name));}const data=await api(dm?`/api/dms/${enc(state.conversation.id)}/messages`:`/api/channels/${enc(state.conversation.id)}/messages`,{method:'POST',body});state.messageFiles=[];if(data.message)state.messages.push(data.message);render();}
    catch(error){const composer=$('#message-composer');if(composer)composer.value=text;toast(error.message);}
  }
  async function sendFriendRequest(tag) {
    if(!tag){state.error='Enter a username tag.';render();return;}
    try{await api('/api/friends/requests',{method:'POST',body:{tag}});state.modal=null;toast('Friend request sent.');await hydrate();}
    catch(error){state.error=error.message;render();}
  }
  async function sendFriendRequestByID(userID){if(!userID)return;try{await api('/api/friends/requests',{method:'POST',body:{user_id:userID}});state.pendingFriendID=null;state.modal=null;toast('Friend request sent.');await hydrate();}catch(error){toast(error.message);}}
  async function answerFriend(id,accept) {try{await api(`/api/friends/requests/${enc(id)}/${accept?'accept':'decline'}`,{method:'POST'});await hydrate();}catch(error){toast(error.message);}}
  async function createDM(userID) {try{const result=await api('/api/dms',{method:'POST',body:{user_id:userID}});state.modal=null;await hydrate();const dm=state.dms.find(item=>item.id===result.conversation_id);await openConversation('dm',result.conversation_id,dm?.display_name||'Message');}catch(error){toast(error.message);}}
  async function createGroupDM(form){const values=new FormData(form),user_ids=values.getAll('user_ids');if(user_ids.length<2||user_ids.length>9){toast('Choose between 2 and 9 friends.');return;}try{const result=await api('/api/group-dms',{method:'POST',body:{user_ids,name:String(values.get('name')||'').trim()}});state.modal=null;await hydrate();const dm=state.dms.find(item=>item.id===result.conversation_id);await openConversation('dm',result.conversation_id,dm?.name||dm?.display_name||'Group chat');}catch(error){toast(error.message);}}
  async function publishPost(content) {if(!content)return;try{await api('/api/posts',{method:'POST',body:{content}});state.modal=null;state.feed=await api('/api/feed');toast('Post shared.');render();}catch(error){toast(error.message);}}
  async function publishEvent(values){const starts=Date.parse(values.starts_at||'');const ends=values.ends_at?Date.parse(values.ends_at):null;if(!Number.isSafeInteger(starts)||(ends!==null&&!Number.isSafeInteger(ends))){toast('Choose a valid event time.');return;}try{await api('/api/events',{method:'POST',body:{title:String(values.title||'').trim(),description:String(values.description||'').trim(),location_name:String(values.location_name||'').trim(),starts_at:starts,ends_at:ends}});const data=await api('/api/events');state.events=data.events||[];state.modal={type:'events'};toast('Event published.');render();}catch(error){toast(error.message);}}
  async function createServerRole(values){const name=String(values.name||'').trim();if(!name)return toast('Enter a role name.');try{await api(`/api/servers/${enc(state.selectedServer)}/roles`,{method:'POST',body:{name,color:values.color||'#6258e8',permissions:0}});const data=await api(`/api/servers/${enc(state.selectedServer)}/roles`);state.roles=data.roles||[];render();toast('Role created.');}catch(error){toast(error.message);}}
  async function saveServerDiscovery(values){try{await api(`/api/servers/${enc(state.selectedServer)}/discovery`,{method:'PATCH',body:{listed:values.listed==='on',description:values.description||'',tags:String(values.tags||'').split(',').map(tag=>tag.trim()).filter(Boolean)}});const data=await api(`/api/servers/${enc(state.selectedServer)}/discovery`);state.serverDiscovery=data.discovery||null;render();toast('Discovery settings saved.');}catch(error){toast(error.message);}}
  async function searchDiscovery(query){try{const data=await api(`/api/discovery?${new URLSearchParams({query:String(query||'')})}`);state.discovery=data.servers||[];}catch(error){state.discovery=[];toast(error.message);}if(state.modal?.type==='discovery')render();}
  async function sendPostComment(content){const text=String(content||'').trim();if(!text||!state.commentPost)return;try{await api(`/api/posts/${enc(state.commentPost)}/comments`,{method:'POST',body:{content:text}});const data=await api(`/api/posts/${enc(state.commentPost)}/comments`);state.postComments=data.comments||[];render();}catch(error){toast(error.message);}}
  async function createPoll(values){if(!state.conversation)return;const options=String(values.options||'').split(/\r?\n/).map(value=>value.trim()).filter(Boolean);const kind=state.conversation.kind;try{await api(kind==='dm'?`/api/dms/${enc(state.conversation.id)}/polls`:`/api/channels/${enc(state.conversation.id)}/polls`,{method:'POST',body:{question:String(values.question||'').trim(),options,multiple:values.multiple==='on'}});state.modal=null;await openConversation(kind,state.conversation.id,state.conversation.name);toast('Poll created.');}catch(error){toast(error.message);}}
  async function openThread(message){try{const data=await api(`/api/messages/${enc(message.id)}/threads`,{method:'POST',body:{name:String(message.content||'Thread').replace(/\s+/g,' ').slice(0,60)||'Thread'}});state.thread=data.thread;const rows=await api(`/api/threads/${enc(state.thread.id)}/messages`);state.threadMessages=rows.messages||[];state.modal={type:'thread'};render();}catch(error){toast(error.message);}}
  async function sendThreadMessage(content){const text=String(content||'').trim();if(!text||!state.thread)return;try{await api(`/api/threads/${enc(state.thread.id)}/messages`,{method:'POST',body:{content:text}});const rows=await api(`/api/threads/${enc(state.thread.id)}/messages`);state.threadMessages=rows.messages||[];render();}catch(error){toast(error.message);}}
  async function confirmPasswordReset(values){try{await api('/api/auth/password-reset/confirm',{method:'POST',body:{email:state.resetEmail,code:String(values.code||''),password:String(values.password||'')}});state.resetSent=false;state.modal=null;state.authMode='login';state.error='';toast('Password reset. You can sign in now.');render();}catch(error){state.error=error.message;render();}}
  async function saveProfile(values) {try{await api('/api/profile',{method:'PATCH',body:{display_name:values.display_name,username:values.username,about:values.about||'',migrate_username:String(values.username).toLowerCase()!==String(state.me.username).toLowerCase()}});state.modal=null;await hydrate();toast('Profile saved.');}catch(error){toast(error.message);}}
  async function renameServer(name){try{await api(`/api/servers/${enc(state.selectedServer)}`,{method:'PATCH',body:{name}});await hydrate();state.modal={type:'server-settings'};render();toast('Server name saved.');}catch(error){toast(error.message);}}
  async function createChannel(values){try{await api(`/api/servers/${enc(state.selectedServer)}/channels`,{method:'POST',body:{name:values.name,type:values.type,category_id:null}});const data=await api(`/api/servers/${enc(state.selectedServer)}/channels`);state.channels=state.channels.filter(item=>item.server_id!==state.selectedServer).concat(data.channels||[]);state.modal={type:'server-settings'};render();toast('Channel created.');}catch(error){toast(error.message);}}
  async function createServerInvite(){try{const data=await api(`/api/servers/${enc(state.selectedServer)}/invites`,{method:'POST',body:{channel_id:null,max_uses:null,expires_hours:168}});state.serverInviteURL=`https://orbyte.fun/invites/${enc(data.code)}`;state.modal={type:'server-invite'};render();}catch(error){toast(error.message);}}
  async function loadClips(){try{const data=await api('/api/clips');state.clips=data.clips||[];state.clipLimit=Number(data.limit||1);state.clipUsed=Number(data.used||state.clips.length);state.clipPlus=Boolean(data.plus_active);for(const clip of state.clips){if(state.clipURLs[clip.id])continue;try{const response=await fetch(`${API}${clip.media_url}`,{headers:{Authorization:`Bearer ${state.token}`},cache:'no-store'});if(response.ok)state.clipURLs[clip.id]=URL.createObjectURL(await response.blob());}catch{}}}catch(error){toast(error.message);}render();}
  async function chooseClipFile(file){if(!file)return;if(!/^video\/(webm|mp4|quicktime)$/.test(file.type)){toast('Choose a WebM, MP4, or MOV video.');return;}if(file.size>30*1024*1024){toast('Clip files must be 30 MB or smaller.');return;}const url=URL.createObjectURL(file),video=document.createElement('video');video.preload='metadata';video.src=url;video.onloadedmetadata=()=>{URL.revokeObjectURL(url);if(!Number.isFinite(video.duration)||video.duration<=0||video.duration>30.05){toast('Clips must be 30 seconds or shorter.');return;}state.pendingClip=file;state.clipDuration=Math.min(30,video.duration);render();};video.onerror=()=>{URL.revokeObjectURL(url);toast('Could not read this video file.');};}
  async function saveClip(values){if(!state.pendingClip)return;const form=new FormData();form.append('clip',state.pendingClip,state.pendingClip.name||'orbyte-clip.webm');form.append('duration_seconds',String(Math.min(30,state.clipDuration)));form.append('title',String(values.title||'').trim());try{await api('/api/clips',{method:'POST',body:form});state.pendingClip=null;state.clipDuration=0;toast('Clip saved.');await loadClips();}catch(error){toast(error.message);}}
  async function startClipRecording(){if(!navigator.mediaDevices?.getDisplayMedia||!window.MediaRecorder){toast('Screen capture is not supported here. Choose a video file instead.');return;}try{const stream=await navigator.mediaDevices.getDisplayMedia({video:true,audio:true});const preferred=['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm','video/mp4'].find(type=>MediaRecorder.isTypeSupported(type));const recorder=new MediaRecorder(stream,preferred?{mimeType:preferred}:undefined);state.clipRecorder=recorder;state.clipChunks=[];state.clipStartedAt=Date.now();recorder.ondataavailable=event=>{if(event.data?.size)state.clipChunks.push(event.data);};recorder.onstop=()=>{clearInterval(state.clipTimer);clearTimeout(state.clipStopTimer);for(const track of stream.getTracks())track.stop();const duration=Math.min(30,(Date.now()-state.clipStartedAt)/1000);const type=recorder.mimeType||state.clipChunks[0]?.type||'video/webm';const ext=type.includes('mp4')?'mp4':type.includes('quicktime')?'mov':'webm';state.pendingClip=new File([new Blob(state.clipChunks,{type})],`orbyte-clip.${ext}`,{type});state.clipDuration=duration;state.clipRecorder=null;state.modal={type:'clips'};render();};recorder.start(300);state.modal={type:'clips-recording'};state.clipDuration=0;state.clipStopTimer=setTimeout(()=>{if(recorder.state==='recording')recorder.stop();},30000);state.clipTimer=setInterval(()=>{state.clipDuration=(Date.now()-state.clipStartedAt)/1000;if(state.clipDuration>=30&&recorder.state==='recording')recorder.stop();else if(state.modal?.type==='clips-recording')render();},500);render();}catch(error){toast(error.message||'Could not start screen capture.');}}
  function drawQR() {const target=$('#qr-target');if(!target)return;const url=`https://orbyte.fun/add/${state.me.id}`;if(window.QRCode){new QRCode(target,{text:url,width:236,height:236,colorDark:'#15151d',colorLight:'#fff',correctLevel:QRCode.CorrectLevel.H});}else target.innerHTML=`<a href="${esc(url)}">${esc(url)}</a>`;}
  async function saveQR() {
    const canvas=$('#qr-target canvas');if(!canvas){toast('QR code is not ready yet.');return;}
    try{const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw new Error('Could not create the image.');const file=new File([blob],'orbyte-qr.png',{type:'image/png'});if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:'My Orbyte QR'});}else{const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download='orbyte-qr.png';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);}}
    catch(error){if(error.name!=='AbortError')toast(error.message||'Could not save the QR image.');}
  }
  async function shareLocation() {
    if(!navigator.geolocation){toast('Location sharing is not supported in this browser.');return;}
    navigator.geolocation.getCurrentPosition(async position=>{try{await api('/api/map/location',{method:'PUT',body:{lat:position.coords.latitude,lng:position.coords.longitude,hours:1,forever:false,audience:'friends',recipient_ids:[]}});toast('Location shared with your friends for one hour.');}catch(error){toast(error.message);}},error=>toast(error.message||'Could not get your location.'),{enableHighAccuracy:false,timeout:12000,maximumAge:60000});
  }
  function pollPairing(){clearInterval(state.pairingTimer);if(!state.pairing?.id)return;state.pairingTimer=setInterval(async()=>{if(!state.pairing?.id){clearInterval(state.pairingTimer);return;}try{const data=await api(`/api/push/pair/${enc(state.pairing.id)}`);state.pairingStatus=data.status||'pending';if(data.status!=='pending'){clearInterval(state.pairingTimer);render();toast(data.status==='connected'?'Browser connected for notifications.':'Notification code expired.');}}catch{}},4000);}
  let pollBusy=false;
  async function pollOnce(){
    if(pollBusy||!state.token||!state.me||document.hidden)return;
    const token=state.token, before=state.conversation;
    const sameView=()=>token===state.token && before===state.conversation && Boolean(state.me);
    pollBusy=true;
    try{
      if(before){
        if(!['dm','channel'].includes(before.kind))return;
        const path=(before.kind==='dm'?'/api/dms/':'/api/channels/')+enc(before.id)+'/messages?limit=50';
        const result=await api(path);
        if(!sameView())return;
        const next=Array.isArray(result.messages)?result.messages:[];
        if(state.messages.at(-1)?.id===next.at(-1)?.id && next.length===state.messages.length)return;
        // Don't replace a focused composer while the user is typing.
        const composer=$('#message-composer');
        if(composer && composer===document.activeElement)return;
        const draft=composer?.value||'', scroller=$('#chat-scroll'), top=scroller?.scrollTop||0;
        const nearBottom=!scroller || scroller.scrollHeight-scroller.clientHeight-top<72;
        state.messages=next;render();
        const newComposer=$('#message-composer'), newScroller=$('#chat-scroll');
        if(newComposer)newComposer.value=draft;
        if(newScroller&&!nearBottom)newScroller.scrollTop=top;
      }else{
        const data=await api('/api/sync/cursor',{method:'POST',body:{views:[],include_social:true}});
        if(!sameView())return;
        let changed=false;
        if(Array.isArray(data.dms) && (data.dms.length!==state.dms.length || data.dms.some((x,i)=>x.id!==state.dms[i]?.id || x.updated_at!==state.dms[i]?.updated_at))){
          state.dms=data.dms;changed=true;
        }
        if(Array.isArray(data.friend_requests) && (data.friend_requests.length!==state.requests.length || data.friend_requests.some((x,i)=>x.id!==state.requests[i]?.id))){
          state.requests=data.friend_requests;changed=true;
        }
        if(changed)render();
      }
    }catch(error){
      if((error.status===401||error.status===403) && token===state.token){
        // A feature error is not proof of expiry. Ask the authoritative gate.
        try {
          const gate=await startupRequest('/api/account-gate');
          if(token===state.token&&(isRestricted(gate)||gate?.allowed===false||gate?.ok===false))
            hideSignedInContent('Open desktop Orbyte to review account access.');
        } catch {}
      }
    }finally{pollBusy=false;}
  }
  function startPolling(){clearInterval(state.poller);state.poller=setInterval(pollOnce,12000);}


  async function act(action,node) {
    if(action==='go-messages'){state.tab='messages';state.conversation=null;state.modal=null;state.search='';render();return loadTab('messages');}
    if(action==='toggle-message-friends'){state.messageSubview=state.messageSubview==='friends'?'':'friends';state.search='';render();return;}
    if(action==='open-server-picker'){state.serverQuery='';state.modal={type:'server-picker'};render();return;}
    if(action==='wrapped'){state.modal={type:'wrapped'};state.wrappedSharing=false;return loadWrapped();}
    if(action==='wrapped-retry')return loadWrapped();
    if(action==='wrapped-toggle-sharing'){state.wrappedSharing=!state.wrappedSharing;render();return;}
    if(action==='wrapped-copy')return shareWrappedOutside();
    if(action.startsWith('wrapped-share-dm:'))return shareWrappedToDM(action.slice(17));
    if(action==='login'||action==='signup') {const form=$(`[data-form="${action}"]`);if(form)submitForm(action,new FormData(form));return;}
    if(action==='mfa'){const form=$('[data-form="mfa"]');if(form)submitForm('mfa',new FormData(form));return;}
    if(action==='cancel-captcha'){state.captcha=null;state.pendingAuth=null;state.error='';render();return;}
    if(action==='server-entry'){state.modal={type:'server-entry',mode:'create'};render();return;}
    if(action==='submit-server-create'||action==='submit-server-join'){const kind=action.endsWith('create')?'server-create':'server-join';const form=$(`[data-form="${kind}"]`);if(form)submitForm(kind,new FormData(form));return;}
    if(action==='create-server'){const form=$('[data-form="server-create"]');if(form){const v=Object.fromEntries(new FormData(form));return startCaptcha('create_server',{kind:'create_server',name:v.name});}state.modal={type:'create-server'};render();return;}
    if(action==='join-server'){const form=$('[data-form="server-join"]');if(form)return submitForm('server-join',new FormData(form));state.modal={type:'server-entry',mode:'join'};render();return;}
    if(action==='send-friend'){const form=$('[data-form="invite"]');if(form)return submitForm('invite',new FormData(form));state.modal={type:'invite'};render();return;}
    if(action==='send-friend-id')return sendFriendRequestByID(state.pendingFriendID);
    if(action==='dismiss-friend-qr'){state.pendingFriendID=null;state.modal=null;render();return;}
    if(action==='add-friend'){state.modal={type:'invite'};render();return;}
    if(action==='close'){state.modal=null;state.error='';render();return;}
    if(action==='retry-session'){try{await hydrate();}catch(error){state.sessionRestoreError=error.message||'Could not reconnect. Check your connection and try again.';render();}return;}
    if(action==='back'){state.conversation=null;render();return;}
    if(action==='new-message'){state.modal={type:'new-message'};render();return;}
    if(action==='new-group-dm'){state.modal={type:'group-dm'};render();return;}
    if(action==='create-group-dm'){const form=$('[data-form="group-dm"]');if(form)return createGroupDM(form);return;}
    if(action==='qr'){state.modal={type:'qr'};render();return;}
    if(action==='save-qr')return saveQR();
    if(action==='search'){state.modal={type:'search'};render();return;}
    if(action==='quick'){state.modal={type:'generic',title:'Create something',message:'Start a community, write a feed post, or add a friend.',action:{id:'quick-create-server',label:'Create a server'}};render();return;}
    if(action==='quick-create-server'){state.modal={type:'server-entry',mode:'create'};render();return;}
    if(action==='invite'){state.modal={type:'invite'};render();return;}
    if(action==='server-settings'){state.modal={type:'server-settings'};render();return;}
    if(action==='discovery'||action==='open-discovery'){state.discoveryQuery='';state.modal={type:'discovery'};await searchDiscovery('');return;}
    if(action==='server-roles'){try{const data=await api(`/api/servers/${enc(state.selectedServer)}/roles`);state.roles=data.roles||[];}catch(error){toast(error.message);state.roles=[];}state.modal={type:'server-roles'};render();return;}
    if(action==='create-role'){const form=$('[data-form="role-create"]');if(form)return submitForm('role-create',new FormData(form));return;}
    if(action.startsWith('delete-role:')){const id=action.slice(12);if(!confirm('Delete this role?'))return;try{await api(`/api/servers/${enc(state.selectedServer)}/roles/${enc(id)}`,{method:'DELETE'});const data=await api(`/api/servers/${enc(state.selectedServer)}/roles`);state.roles=data.roles||[];render();toast('Role deleted.');}catch(error){toast(error.message);}return;}
    if(action==='server-audit'){try{const data=await api(`/api/servers/${enc(state.selectedServer)}/audit-log?limit=100`);state.serverAudit=data.entries||[];}catch(error){toast(error.message);state.serverAudit=[];}state.modal={type:'server-audit'};render();return;}
    if(action==='server-discovery'){try{const data=await api(`/api/servers/${enc(state.selectedServer)}/discovery`);state.serverDiscovery=data.discovery||null;}catch(error){toast(error.message);state.serverDiscovery=null;}state.modal={type:'server-discovery'};render();return;}
    if(action==='save-server-discovery'){const form=$('[data-form="server-discovery"]');if(form)return submitForm('server-discovery',new FormData(form));return;}
    if(action==='new-post'){state.modal={type:'new-post'};render();return;}
    if(action==='new-event'){state.modal={type:'new-event'};render();return;}
    if(action==='new-forum-post'){state.modal={type:'new-forum-post'};render();return;}
    if(action==='publish-forum-post'){const form=$('[data-form="forum-post"]');if(form)return submitForm('forum-post',new FormData(form));return;}
    if(action.startsWith('forum-post:'))return openForumPost(action.slice(11));
    if(action==='send-forum-reply'){const form=$('[data-form="forum-reply"]');if(form)return submitForm('forum-reply',new FormData(form));return;}
    if(action==='new-calendar-event'){state.modal={type:'new-calendar-event'};render();return;}
    if(action==='save-calendar-event'){const form=$('[data-form="calendar-event"]');if(form)return submitForm('calendar-event',new FormData(form));return;}
    if(action.startsWith('delete-calendar-event:')){const id=action.slice(22);if(!confirm('Delete this calendar event?'))return;try{await api(`/api/calendar-events/${enc(id)}`,{method:'DELETE'});state.calendarEvents=state.calendarEvents.filter(item=>item.id!==id);render();}catch(error){toast(error.message);}return;}
    if(action==='open-poll'){state.modal={type:'poll'};render();return;}
    if(action==='publish-event'){const form=$('[data-form="new-event"]');if(form)return submitForm('new-event',new FormData(form));return;}
    if(action==='create-poll'){const form=$('[data-form="poll"]');if(form)return submitForm('poll',new FormData(form));return;}
    if(action==='add-message-file'){$('#message-files')?.click();return;}
    if(action.startsWith('remove-message-file:')){state.messageFiles.splice(Number(action.slice(20)),1);render();return;}
    if(action==='send-comment'){const form=$('[data-form="post-comment"]');if(form)return submitForm('post-comment',new FormData(form));return;}
    if(action==='publish-post'){const form=$('[data-form="new-post"]');if(form)return submitForm('new-post',new FormData(form));return;}
    if(action==='save-profile'){const form=$('[data-form="profile"]');if(form)return submitForm('profile',new FormData(form));return;}
    if(action==='edit-profile'){state.modal={type:'edit-profile'};render();return;}
    if(action==='share-location')return shareLocation();
    if(action.startsWith('map-place:')){state.selectedMapPlace=state.mapPlaces.find(place=>place.place_id===action.slice(10))||null;if(state.selectedMapPlace){state.modal={type:'map-place'};render();}return;}
    if(action==='map-visited')return saveMapPlace(false,true);
    if(action==='map-suggest')return saveMapPlace(true,false);
    if(action==='notifications'){state.modal={type:'notifications'};state.pairing=null;render();return;}
    if(action==='create-pairing'){try{state.pairing=await api('/api/push/pair',{method:'POST',body:{}});state.pairingStatus='pending';state.modal={type:'notifications'};render();pollPairing();}catch(error){toast(error.message);}return;}
    if(action==='cancel-pairing'){if(state.pairing?.id){try{await api(`/api/push/pair/${enc(state.pairing.id)}`,{method:'DELETE'});}catch(error){toast(error.message);}}state.pairing=null;render();return;}
    if(action==='enable-notifications'){try{const permission=await Notification.requestPermission();toast(permission==='granted'?'Notifications enabled.':'Notification permission was not granted.');}catch{toast('Notifications are not available here.');}state.modal=null;render();return;}
    if(action==='security'){try{const [passkeys,settings,sessions]=await Promise.all([api('/api/account/passkeys'),api('/api/account/2fa'),api('/api/account/sessions')]);state.passkeys=passkeys.passkeys||[];state.securitySettings=settings;state.sessions=sessions.sessions||[];}catch(error){toast(error.message);}state.modal={type:'security'};render();return;}
    if(action==='open-security'){location.href='/settings';return;}
    if(action==='register-passkey'){const form=$('[data-form="passkey-register"]');if(form)return submitForm('passkey-register',new FormData(form));return;}
    if(action==='save-clip'){const form=$('[data-form="clip-save"]');if(form)return submitForm('clip-save',new FormData(form));return;}
    if(action==='clips'){state.pendingClip=null;state.clipDuration=0;state.modal={type:'clips'};await loadClips();return;}
    if(action==='pwa-guide'){state.modal={type:'pwa-guide'};render();return;}
    if(action==='install-pwa'){if(!state.installPrompt)return;try{await state.installPrompt.prompt();const result=await state.installPrompt.userChoice;if(result?.outcome==='accepted')toast('Orbyte is being installed.');}catch(error){toast(error.message);}state.installPrompt=null;state.modal=null;render();return;}
    if(action==='refresh-clips')return loadClips();
    if(action==='record-clip')return startClipRecording();
    if(action==='stop-clip-recording'){if(state.clipRecorder?.state==='recording')state.clipRecorder.stop();return;}
    if(action.startsWith('delete-clip:')){const id=action.slice(12);if(!confirm('Delete this clip?'))return;try{await api(`/api/clips/${enc(id)}`,{method:'DELETE'});if(state.clipURLs[id])URL.revokeObjectURL(state.clipURLs[id]);delete state.clipURLs[id];toast('Clip deleted.');await loadClips();}catch(error){toast(error.message);}return;}
    if(action==='server-boost'){try{state.boost=await api(`/api/servers/${enc(state.selectedServer)}/boost`);state.modal={type:'server-boost'};render();}catch(error){toast(error.message);}return;}
    if(action==='checkout-boost'){try{const data=await api(`/api/servers/${enc(state.selectedServer)}/boost/checkout`,{method:'POST',body:{}});window.open(data.purchase_url,'_blank','noopener');}catch(error){toast(error.message);}return;}
    if(action==='login-passkey')return loginWithPasskey();
    if(action==='enable-email-2fa'||action==='disable-email-2fa'){const form=$('[data-form="email-2fa"]');if(form)return submitForm('email-2fa',new FormData(form));return;}
    if(action==='refresh-backup-codes'){const form=$('[data-form="backup-codes"]');if(form)return submitForm('backup-codes',new FormData(form));return;}
    if(action.startsWith('end-session:')){const id=action.slice(12);if(!confirm('Sign out this session?'))return;try{await api(`/api/account/sessions/${enc(id)}`,{method:'DELETE'});const data=await api('/api/account/sessions');state.sessions=data.sessions||[];render();toast('Session signed out.');}catch(error){toast(error.message);}return;}
    if(action==='rename-server'){const form=$('[data-form="server-rename"]');if(form)return submitForm('server-rename',new FormData(form));return;}
    if(action==='create-channel'){const form=$('[data-form="channel-create"]');if(form)return submitForm('channel-create',new FormData(form));return;}
    if(action==='server-invite'){state.serverInviteURL='';state.modal={type:'server-invite'};render();return;}
    if(action==='create-invite')return createServerInvite();
    if(action==='copy-invite'){try{await navigator.clipboard.writeText(state.serverInviteURL);toast('Invite link copied.');}catch{prompt('Copy this invite link',state.serverInviteURL);}return;}
    if(action.startsWith('remove-passkey:')){const password=prompt('Enter your current password to remove this passkey.');if(!password)return;try{await api(`/api/account/passkeys/${enc(action.slice(15))}`,{method:'DELETE',body:{password}});const data=await api('/api/account/passkeys');state.passkeys=data.passkeys||[];render();toast('Passkey removed.');}catch(error){toast(error.message);}return;}
    if(action.startsWith('delete-channel:')){if(!confirm('Delete this channel? This cannot be undone.'))return;try{await api(`/api/channels/${enc(action.slice(15))}`,{method:'DELETE'});const data=await api(`/api/servers/${enc(state.selectedServer)}/channels`);state.channels=state.channels.filter(item=>item.server_id!==state.selectedServer).concat(data.channels||[]);state.modal={type:'server-settings'};render();}catch(error){toast(error.message);}return;}
    if(action==='admin-logs'){try{const data=await api('/api/admin/activity-logs?limit=100');state.adminLogs=data.logs||[];state.modal={type:'admin-logs'};render();}catch(error){toast(error.message);}return;}
    if(action==='events'){try{const data=await api('/api/events');state.events=data.events||[];state.modal={type:'events'};render();}catch(error){toast(error.message);}return;}
    if(action==='shop'){try{const [catalog,mine]=await Promise.all([api('/api/cosmetics/catalog'),api('/api/cosmetics/me')]);state.cosmetics=catalog.catalog||[];state.orbs=mine.balance||0;state.owned=new Set((mine.owned||[]).map(item=>item.id));state.modal={type:'shop'};render();}catch(error){toast(error.message);}return;}
    if(action.startsWith('event-going:')){const id=action.slice(12),event=state.events.find(item=>item.id===id);try{await api(`/api/events/${enc(id)}/rsvp`,{method:'POST',body:{going:!event?.is_going}});const data=await api('/api/events');state.events=data.events||[];render();}catch(error){toast(error.message);}return;}
    if(action.startsWith('cosmetic:')){const item=(state.cosmetics||[]).find(value=>value.id===action.slice(9));if(!item)return;try{if(!state.owned?.has(item.id)){await api('/api/cosmetics/purchase',{method:'POST',body:{id:item.id}});state.owned.add(item.id);}await api('/api/cosmetics/equip',{method:'PUT',body:{type:item.type,id:item.id}});toast('Cosmetic updated.');}catch(error){toast(error.message);}return;}
    if(action==='settings'){state.modal={type:'settings'};render();return;}
    if(action==='forgot'){state.resetEmail='';state.resetSent=false;state.error='';state.modal={type:'password-reset'};render();return;}
    if(action==='request-reset'){const form=$('[data-form="reset-request"]');if(form)return submitForm('reset-request',new FormData(form));return;}
    if(action==='confirm-reset'){const form=$('[data-form="reset-confirm"]');if(form)return submitForm('reset-confirm',new FormData(form));return;}
    if(action==='logout'){try{await api('/api/auth/logout',{method:'POST'});}catch{}state.token='';state.me=null;state.sessionRestoreError='';localStorage.removeItem(TOKEN_KEY);localStorage.removeItem('orbyte_token');clearInterval(state.poller);state.conversation=null;render();return;}
    if(action.startsWith('accept:'))return answerFriend(action.slice(7),true);
    if(action.startsWith('decline:'))return answerFriend(action.slice(8),false);
    if(action.startsWith('message-user:')){const userID=action.slice(13);return createDM(userID);}
    if(action.startsWith('like:')){try{await api(`/api/posts/${enc(action.slice(5))}/like`,{method:'POST'});state.feed=await api('/api/feed');render();}catch(error){toast(error.message);}return;}
    if(action.startsWith('comment:')){state.commentPost=action.slice(8);try{const data=await api(`/api/posts/${enc(state.commentPost)}/comments`);state.postComments=data.comments||[];}catch(error){toast(error.message);state.postComments=[];}state.modal={type:'comments'};render();return;}
    if(action.startsWith('vote-poll:')){const [,pollID,optionID]=action.split(':');try{await api(`/api/polls/${enc(pollID)}/vote`,{method:'POST',body:{option_id:optionID}});const current=state.conversation;await openConversation(current.kind,current.id,current.name);}catch(error){toast(error.message);}return;}
    if(action.startsWith('reaction:')){const [,messageID,emojiEncoded]=action.split(':'),emoji=decodeURIComponent(emojiEncoded||''),message=state.messages.find(item=>item.id===messageID),reaction=(message?.reactions||[]).find(item=>item.emoji===emoji),mine=(reaction?.user_ids||[]).includes(state.me?.id),kind=state.conversation?.kind==='dm'?'dm-messages':'messages';try{await api(`/api/${kind}/${enc(messageID)}/reactions`,{method:mine?'DELETE':'POST',body:{emoji}});const current=state.conversation;await openConversation(current.kind,current.id,current.name);}catch(error){toast(error.message);}return;}
    if(action.startsWith('add-reaction:')){const messageID=action.slice(13),emoji=prompt('Add a reaction (emoji)','👍');if(emoji){try{await api(`/api/${state.conversation?.kind==='dm'?'dm-messages':'messages'}/${enc(messageID)}/reactions`,{method:'POST',body:{emoji}});const current=state.conversation;await openConversation(current.kind,current.id,current.name);}catch(error){toast(error.message);}}return;}
    if(action.startsWith('thread:')){const message=state.messages.find(item=>item.id===action.slice(7));if(message)await openThread(message);return;}
    if(action.startsWith('vote-poll:')){const [,pollID,optionID]=action.split(':');try{await api(`/api/polls/${enc(pollID)}/vote`,{method:'POST',body:{option_id:optionID}});const current=state.conversation;await openConversation(current.kind,current.id,current.name);}catch(error){toast(error.message);}return;}
  }

  document.addEventListener('visibilitychange',()=>{if(document.hidden&&state.clipRecorder?.state==='recording')state.clipRecorder.stop();if(!document.hidden&&state.token&&!state.me)hydrate().catch(()=>{});});
  window.addEventListener('online',()=>toast('Back online.'));window.addEventListener('offline',()=>toast('You are offline.'));
  window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();state.installPrompt=event;if(state.modal?.type==='pwa-guide')render();});
  window.addEventListener('appinstalled',()=>{state.installPrompt=null;toast('Orbyte was added to your Home Screen.');});
  if('serviceWorker'in navigator)navigator.serviceWorker.register('/classic-mobile/recovery/sw.js',{scope:'/classic-mobile/recovery/'}).catch(()=>{});
  navigator.serviceWorker?.addEventListener('message',event=>{if(event.data?.type==='ORBYTE_PUSH')toast(`${event.data.title||'Orbyte'}: ${event.data.body||'You have a new notification.'}`);});
  if(state.token)hydrate().catch(error=>{state.sessionRestoreError=error.message||'Could not reconnect. Check your connection and try again.';render();});else render();
})();
