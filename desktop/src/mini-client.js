(() => {
  'use strict';
  if (window.__orbyteMiniClientInstalled) return;
  window.__orbyteMiniClientInstalled = true;
  const style = document.createElement('style');
  style.textContent = `
    html:has(#orbyte-mini-root), body:has(#orbyte-mini-root) {
      width: 100%; height: 100%; margin: 0; overflow: hidden; background: transparent !important;
    }
    body:has(> #orbyte-mini-root) > :not(#orbyte-mini-root) { display: none !important; }
    #orbyte-mini-root {
      --text: #f7f7fa; --muted: #c1c3ce; --line: #ffffff21; --fill: #ffffff14;
      --active: #ffffff25; --accent: #7ab8ff;
      box-sizing: border-box; width: 100%; height: 100%; overflow: hidden; color-scheme: dark;
      color: var(--text); font: 14px/1.4 -apple-system, BlinkMacSystemFont, sans-serif;
      border: 1px solid var(--line); border-radius: 22px;
      background: rgba(28, 28, 30, .82); box-shadow: inset 0 1px #ffffff28;
      -webkit-backdrop-filter: blur(26px) saturate(145%);
      backdrop-filter: blur(26px) saturate(145%);
    }
    #orbyte-mini-root * { box-sizing: border-box; }
    #orbyte-mini-root button { font: inherit; color: inherit; cursor: pointer; }
    #orbyte-mini-root :focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
    .om-app, .om-chat { height: 100%; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; }
    .om-head, .om-chatbar {
      display: flex; align-items: center; gap: 8px; padding: 10px 12px;
      min-height: 56px; border-bottom: 1px solid var(--line);
    }
    .om-brand, .om-chatbar strong { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .om-brand { font-size: 19px; font-weight: 680; }
    .om-headbtn, .om-close, .om-back, .om-open {
      border: 0; border-radius: 12px; background: var(--fill); min-width: 34px; min-height: 34px; padding: 4px 8px;
    }
    .om-headbtn:hover, .om-close:hover, .om-open:hover, .om-back:hover { background: var(--active); }
    .om-workspace { display: grid; grid-template-columns: 58px minmax(0, 1fr); min-height: 0; }
    .om-rail { overflow: auto; padding: 9px 7px; border-right: 1px solid var(--line); scrollbar-width: none; }
    .om-rail button {
      width: 42px; height: 42px; padding: 0; margin-bottom: 6px; border: 1px solid transparent;
      border-radius: 13px; display: grid; place-items: center; background: var(--fill);
    }
    .om-rail button:hover, .om-rail button.active { background: var(--active); border-color: var(--line); }
    .om-rail .om-icon { width: 100%; height: 100%; border-radius: inherit; background: transparent; }
    .om-body { min-height: 0; overflow: auto; padding: 4px 9px; }
    .om-title { margin: 10px 9px 4px; color: var(--muted); font-size: 12px; }
    .om-row {
      width: 100%; min-height: 53px; display: flex; align-items: center; gap: 10px;
      padding: 6px 9px; border: 0; border-radius: 12px; background: transparent; text-align: left;
    }
    .om-row:hover { background: var(--fill); }
    .om-icon {
      width: 36px; height: 36px; border-radius: 50%; object-fit: cover; background: var(--fill);
      flex: none; display: grid; place-items: center; font-weight: 650;
    }
    .om-copy { min-width: 0; flex: 1; }
    .om-copy strong, .om-copy small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .om-copy small { font-size: 12px; color: var(--muted); }
    .om-unread { border-radius: 12px; padding: 2px 6px; background: #0067d9; color: white; font-size: 11px; }
    .om-status, .om-empty { padding: 20px 10px; text-align: center; color: var(--muted); }
    .om-footer { display: flex; gap: 5px; padding: 7px; border-top: 1px solid var(--line); }
    .om-tab { flex: 1; min-height: 36px; border: 0; border-radius: 12px; background: transparent; }
    .om-tab:hover, .om-tab.active { background: var(--fill); }
    .om-tab.active { color: var(--accent) !important; }
    .om-messages { overflow: auto; padding: 12px; display: flex; flex-direction: column; gap: 8px; }
    .om-msg {
      align-self: flex-start; max-width: 88%; min-width: 0; padding: 7px 10px;
      background: var(--fill); border-radius: 15px; overflow-wrap: anywhere;
    }
    .om-msg.mine { align-self: flex-end; background: #0067d9; }
    .om-msg small { display: block; color: var(--muted); font-size: 11px; margin-bottom: 2px; }
    .om-text { white-space: pre-wrap; }
    .om-msg a { color: inherit; }
    .om-media { display: block; margin-top: 5px; max-width: 100%; border-radius: 9px; }
    img.om-media, video.om-media { max-height: 210px; object-fit: contain; }
    audio.om-media { width: 230px; }
    .om-emoji { width: 1.35em; height: 1.35em; object-fit: contain; vertical-align: -.28em; }
    .om-reactions { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
    .om-reactions button { padding: 1px 5px; border: 1px solid var(--line); border-radius: 8px; background: var(--fill); }
    .om-react.mine { border-color: var(--accent); }
    .om-form { position: relative; display: flex; gap: 6px; padding: 9px; border-top: 1px solid var(--line); }
    .om-form input {
      min-width: 0; flex: 1; height: 36px; padding: 0 10px; border: 1px solid var(--line);
      border-radius: 15px; color: inherit; background: var(--fill); font: inherit;
    }
    .om-form > button { border: 0; min-width: 36px; border-radius: 50%; background: #0067d9; }
    .om-form button:disabled { opacity: .6; }
    .om-picker {
      position: absolute; z-index: 1; bottom: calc(100% + 4px); right: 9px;
      width: min(250px, 85%); max-height: 180px; overflow: auto; padding: 8px;
      border: 1px solid var(--line); border-radius: 13px; background: #252732;
    }
    .om-picker button { width: 36px; height: 36px; border: 0; border-radius: 8px; background: transparent; }
    .om-picker button:hover { background: var(--fill); }
    .om-error { color: #ffb0ac; }
    .om-retry { border: 0; background: transparent; text-decoration: underline; }
    @media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
      #orbyte-mini-root { background: #20222a; }
    }
  `;
  document.head.append(style);
  const root = document.createElement('div'); root.id = 'orbyte-mini-root'; document.body.append(root);
  const state = { dms:[], servers:[], channels:[], me:null, active:null, mode:'home', messages:[], busy:false, tab:'dms', emojis:new Map(), availableEmojis:[], chatError:'' };
  const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const nameOf = dm => dm.display_name || dm.name || dm.username || dm.recipient?.display_name || dm.recipient?.username || 'Direct message';
  const avatarOf = value => value?.avatar_url || '';
  const api = (path, options={}) => {
    if(typeof window.api!=='function')return Promise.reject(new Error('Orbyte is still starting.'));
    const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),18000);
    return window.api(path,{...options,signal:controller.signal}).catch(error=>{
      if(error?.name==='AbortError')throw new Error('Orbyte did not respond in time. Check your connection and try again.');
      throw error;
    }).finally(()=>clearTimeout(timer));
  };
  const openMain = target => window.OrbyteDesktop.mini.openMain(target || null);
  function render() {
    if (state.mode==='chat' && state.active) return renderChat();
    renderHome();
  }
  function avatar(value, label) {
    const url = mediaURL(value);
    return url
      ? `<img class="om-icon" src="${escape(url)}" alt="" referrerpolicy="no-referrer">`
      : `<span class="om-icon" aria-hidden="true">${escape(label.trim()[0]?.toUpperCase() || 'O')}</span>`;
  }
  function renderHome() {
    const railScroll = root.querySelector('.om-rail')?.scrollTop || 0;
    const bodyScroll = root.querySelector('.om-body')?.scrollTop || 0;
    const isDM = state.tab === 'dms';
    const inServer = state.tab === 'channels';
    const server = state.selectedServer;
    const title = isDM ? 'Messages' : inServer ? server?.name || 'Channels' : 'Servers';
    const nav = state.servers.map(item => `<button class="${inServer && item.id === server?.id ? 'active' : ''}" data-server="${escape(item.id)}" aria-label="${escape(item.name)}" title="${escape(item.name)}">${avatar(item.icon_url, item.name || 'Server')}</button>`).join('');
    const row = (target, id, art, label, detail, end = '') => `<button class="om-row" data-${target}="${escape(id)}">${art}<span class="om-copy"><strong>${escape(label)}</strong>${detail ? `<small>${escape(detail)}</small>` : ''}</span>${end}</button>`;
    let rows;
    if (isDM) {
      rows = state.dms.map(dm => row('dm', dm.id, avatar(avatarOf(dm) || avatarOf(dm.recipient), nameOf(dm)), nameOf(dm),
        typeof dm.last_message === 'string' ? dm.last_message : dm.last_message?.content,
        Number(dm.unread_count) > 0 ? `<b class="om-unread">${Number(dm.unread_count)}</b>` : ''));
    } else if (inServer) {
      rows = state.channels.filter(channel => channel.server_id === server?.id).map(channel => {
        const voice = ['voice', 'stage'].includes(channel.type);
        return row('channel', channel.id, `<span class="om-icon" aria-hidden="true">${voice ? '◖' : '#'}</span>`, channel.name, voice ? 'Voice channel' : '');
      });
    } else {
      rows = state.servers.map(item => row('server', item.id, avatar(item.icon_url, item.name || 'Server'), item.name || 'Server', '', '<span aria-hidden="true">›</span>'));
    }
    const empty = isDM ? 'No conversations yet.' : inServer ? 'No channels available.' : 'No servers yet.';
    root.innerHTML = `<section class="om-app">
      <header class="om-head"><div class="om-brand">${escape(title)}</div>
        <button class="om-headbtn om-refresh" title="Refresh" aria-label="Refresh">↻</button>
        <button class="om-open" title="Open Orbyte" aria-label="Open Orbyte">↗</button>
        <button class="om-close" title="Close" aria-label="Close">×</button>
      </header>
      <div class="om-workspace">
        <nav class="om-rail" aria-label="Server shortcuts"><button data-tab="dms" class="${isDM ? 'active' : ''}" aria-label="Messages" title="Messages">◎</button>${nav}</nav>
        <main class="om-body">${rows.join('') || `<div class="om-empty">${empty}</div>`}</main>
      </div>
      <nav class="om-footer" aria-label="Orbyte sections">
        <button class="om-tab ${isDM ? 'active' : ''}" data-tab="dms" aria-pressed="${isDM}">Messages</button>
        <button class="om-tab ${!isDM ? 'active' : ''}" data-tab="servers" aria-pressed="${!isDM}">Servers</button>
      </nav>
    </section>`;
    root.querySelector('.om-rail').scrollTop = railScroll;
    root.querySelector('.om-body').scrollTop = bodyScroll;
    root.querySelector('.om-refresh').onclick = loadInbox;
    root.querySelector('.om-close').onclick = () => window.OrbyteDesktop.mini.close();
    root.querySelector('.om-open').onclick = () => openMain();
    root.querySelectorAll('[data-tab]').forEach(button => button.onclick = () => { state.tab = button.dataset.tab; render(); root.querySelector('.om-body').scrollTop = 0; });
    root.querySelectorAll('[data-dm]').forEach(button => button.onclick = () => openDm(button.dataset.dm));
    root.querySelectorAll('[data-server]').forEach(button => button.onclick = () => {
      state.selectedServer = state.servers.find(item => String(item.id) === button.dataset.server);
      state.tab = 'channels';
      render();
      root.querySelector('.om-body').scrollTop = 0;
    });
    root.querySelectorAll('[data-channel]').forEach(button => button.onclick = () => {
      const item = state.channels.find(channel => String(channel.id) === button.dataset.channel);
      if (['voice', 'stage'].includes(item.type)) openMain({kind:'channel', id:String(item.id)});
      else openConversation(item);
    });
  }
  function mediaURL(value) {
    if (typeof value !== 'string' || !value.trim()) return '';
    try {
      const base = /^\/?assets\//i.test(value) ? location.origin : window.ORBYTE_API_BASE || location.origin;
      const url = new URL(value, base);
      return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
    } catch { return ''; }
  }
  const emojiPattern = /<a?:([a-z0-9_]{2,32}):(emo_[a-z0-9]+)>/gi;
  function emojiImage(item, label) {
    const url = mediaURL(item?.image_url);
    return url ? `<img class="om-emoji" src="${escape(url)}" alt="${escape(label)}" title="${escape(label)}" referrerpolicy="no-referrer">` : escape(label);
  }
  function messageText(text) {
    let output = '', cursor = 0;
    for (const match of String(text).matchAll(/<a?:([a-z0-9_]{2,32}):(emo_[a-z0-9]+)>|https?:\/\/[^\s<>()]+/gi)) {
      output += escape(text.slice(cursor, match.index));
      if (match[2]) output += emojiImage(state.emojis.get(match[2]), `:${match[1]}:`);
      else {
        const url = mediaURL(match[0]);
        output += url ? mediaLink(url, match[0]) : escape(match[0]);
      }
      cursor = match.index + match[0].length;
    }
    return output + escape(text.slice(cursor));
  }
  function mediaLink(url, label, content = escape(label)) {
    return `<a href="${escape(url)}" target="_blank" rel="noopener noreferrer" title="${escape(label)}">${content}</a>`;
  }
  function renderMedia(message) {
    const attachments = Array.isArray(message.attachments) ? message.attachments : [];
    const items = new Map(attachments.map(item => [mediaURL(item.url), item]));
    for (const match of String(message.content || '').matchAll(/https?:\/\/[^\s<>()]+/gi)) {
      const url = mediaURL(match[0].replace(/[.,!?;:]+$/, ''));
      if (url && /\.(gif|png|jpe?g|webp|avif|mp4|webm|mp3|ogg|wav)$/i.test(new URL(url).pathname) && !items.has(url)) {
        items.set(url, {});
        if (items.size >= attachments.length + 3) break;
      }
    }
    return [...items].map(([url, item]) => {
      if (!url) return '';
      const name = item.file_name || 'Media';
      const type = String(item.content_type || '').toLowerCase();
      const file = new URL(url).pathname;
      const src = escape(url);
      if (type.startsWith('image/') || /\.(gif|png|jpe?g|webp|avif)$/i.test(file)) {
        return mediaLink(url, name, `<img class="om-media" src="${src}" alt="${escape(name)}" loading="lazy" referrerpolicy="no-referrer">`);
      }
      if (type.startsWith('video/') || /\.(mp4|webm)$/i.test(file)) {
        return `<video class="om-media" src="${src}" controls preload="none"></video>`;
      }
      if (type.startsWith('audio/') || /\.(mp3|ogg|wav)$/i.test(file)) {
        return `<audio class="om-media" src="${src}" controls preload="none"></audio>`;
      }
      return `<div class="om-media">${mediaLink(url, name)}</div>`;
    }).join('');
  }
  async function resolveMessageEmojis(messages) {
    const ids = new Set();
    for (const message of messages) {
      for (const value of [message.content, ...(message.reactions || []).map(reaction => reaction.emoji)]) {
        for (const match of String(value || '').matchAll(emojiPattern)) {
          if (!state.emojis.has(match[2])) ids.add(match[2]);
        }
      }
    }
    const missing = [...ids];
    for (let offset = 0; offset < missing.length; offset += 100) {
      const batch = missing.slice(offset, offset + 100);
      try {
        const data = await api('/api/emojis/resolve?ids=' + encodeURIComponent(batch.join(',')));
        batch.forEach(id => state.emojis.set(id, null));
        for (const emoji of data.emojis || []) state.emojis.set(emoji.id, emoji);
      } catch { break; }
    }
  }
  async function openConversation(item) {
    state.active = item;
    state.mode = 'chat';
    state.messages = [];
    state.chatError = '';
    state.busy = true;
    render();
    await loadMessages();
    if (state.active !== item) return;
    state.busy = false;
    render();
  }
  async function showEmojiPicker(button, choose) {
    const form = root.querySelector('.om-form');
    const previous = form?.querySelector('.om-picker');
    if (previous) { previous.remove(); return; }
    if (!form) return;
    const picker = document.createElement('div');
    picker.className = 'om-picker';
    picker.setAttribute('aria-label', 'Choose an emoji');
    form.append(picker);
    picker.textContent = 'Loading emojis…';
    try {
      const data = await api('/api/emojis');
      state.availableEmojis = Array.isArray(data.emojis) ? data.emojis : [];
      for (const item of state.availableEmojis) state.emojis.set(item.id, item);
    } catch {}
    if (!picker.isConnected) return;
    picker.replaceChildren();
    function addOption(label, value, markup) {
      const option = document.createElement('button');
      option.type = 'button';
      option.title = label;
      option.setAttribute('aria-label', label);
      option.innerHTML = markup;
      option.onclick = () => { picker.remove(); choose(value); };
      picker.append(option);
    }
    for (const emoji of ['👍', '❤️', '😂', '🎉', '👀', '🔥']) addOption(emoji, emoji, emoji);
    for (const item of state.availableEmojis) {
      const label = `:${item.name}:`;
      addOption(label, `<:${item.name}:${item.id}>`, emojiImage(item, label));
    }
    picker.querySelector('button')?.focus();
    picker.onkeydown = event => {
      if (event.key === 'Escape') { picker.remove(); button.focus(); event.stopPropagation(); }
    };
  }
  function renderChat() {
    const item = state.active, isDM = item.__dm === true;
    const oldInput = root.querySelector('.om-form input');
    const draft = oldInput?.value || '';
    const restoreFocus = oldInput && document.activeElement === oldInput;
    const oldList = root.querySelector('.om-messages');
    const oldScroll = oldList?.scrollTop || 0;
    const nearBottom = !oldList || oldList.scrollHeight - oldList.clientHeight - oldScroll < 40;
    const messages=state.messages.map(m=>{const reacts=(m.reactions||[]).map(r=>`<button class="om-react ${r.user_ids?.includes(state.me?.id)?'mine':''}" data-react="${escape(m.id)}" data-emoji="${escape(r.emoji)}">${messageText(r.emoji)} ${Number(r.count||r.user_ids?.length||0)}</button>`).join('');return `<article class="om-msg${String(m.user_id)===String(state.me?.id)?' mine':''}"><small>${escape(m.display_name||m.username||'Orbyte user')}</small>${m.content ? `<div class="om-text">${messageText(m.content)}</div>` : ''}${renderMedia(m)}${`<div class="om-reactions">${reacts}<button class="om-addreact" data-add="${escape(m.id)}" title="Add reaction">＋</button></div>`}</article>`}).join('');
    root.innerHTML=`<section class="om-chat"><header class="om-chatbar"><button class="om-back" aria-label="Back">‹</button><strong>${isDM?'@':'#'} ${escape(nameOf(item))}</strong>${isDM?'<button class="om-headbtn om-call" title="Start voice call">☎</button>':''}<button class="om-headbtn om-full" title="Open in Orbyte">↗</button></header><div class="om-messages">${state.busy?'<div class="om-status">Loading…</div>':messages||'<div class="om-status">No messages yet.</div>'}${state.chatError?`<div class="om-status om-error">${escape(state.chatError)} <button class="om-retry">Retry</button></div>`:''}</div><form class="om-form"><input aria-label="Message" maxlength="2000" placeholder="Message ${escape(nameOf(item))}"><button type="button" class="om-headbtn om-emoji-button" aria-label="Choose an emoji" title="Choose an emoji">☺</button><button type="submit" aria-label="Send">↑</button></form></section>`;
    root.querySelector('.om-back').onclick=()=>{state.mode='home';state.active=null;state.messages=[];state.busy=false;render()};root.querySelector('.om-full').onclick=()=>openMain(item.__dm?{kind:'dm',id:String(item.id)}:{kind:'channel',id:String(item.id)});root.querySelector('.om-call')?.addEventListener('click',()=>openMain({kind:'dm',id:String(item.id),call:true}));
    root.querySelector('.om-retry')?.addEventListener('click',()=>loadMessages().then(render));
    root.querySelector('.om-form').onsubmit=async e=>{e.preventDefault();const input=e.currentTarget.querySelector('input'),button=e.currentTarget.querySelector('[type=submit]'),content=input.value.trim();if(!content||state.busy)return;state.busy=true;input.disabled=true;button.disabled=true;button.textContent='…';try{const result=await api(`${isDM?'/api/dms/':'/api/channels/'}${encodeURIComponent(item.id)}/messages`,{method:'POST',body:{content}});if(state.active!==item)return;state.chatError='';if(result?.message)state.messages=[...state.messages,result.message].slice(-30);else await loadMessages()}catch(err){if(state.active!==item)return;state.chatError=err.message||'Message could not be sent.'}finally{if(state.active===item){state.busy=false;render();const current=root.querySelector('.om-form input');if(current){current.disabled=false;current.value=state.chatError?content:'';current.focus()}const send=root.querySelector('.om-form [type=submit]');if(send){send.disabled=false;send.textContent='↑'}}}};
    root.querySelectorAll('[data-react]').forEach(b=>b.onclick=()=>toggleReaction(b.dataset.react,b.dataset.emoji));
    const input = root.querySelector('.om-form input');
    input.value = draft;
    if (restoreFocus) input.focus();
    const emojiButton = root.querySelector('.om-emoji-button');
    emojiButton.onclick = () => {
      const start = input.selectionStart, end = input.selectionEnd;
      showEmojiPicker(emojiButton, emoji => {
        if (input.value.length - (end - start) + emoji.length <= input.maxLength) {
          input.setRangeText(emoji, start, end, 'end');
        }
        input.focus();
      });
    };
    root.querySelectorAll('[data-add]').forEach(button => button.onclick = () =>
      showEmojiPicker(button, emoji => toggleReaction(button.dataset.add, emoji)));
    const list = root.querySelector('.om-messages');
    list.scrollTop = nearBottom ? list.scrollHeight : oldScroll;
  }
  function showError(error){root.innerHTML=`<section class="om-app"><header class="om-head"><div class="om-brand">Orbyte</div><button class="om-headbtn" id="omOpen">Open</button></header><main class="om-body"><div class="om-status om-error">${escape(error?.status===401?'Sign in to Orbyte to see messages.':error?.message||'Could not load messages.')}</div><button class="om-open" id="omRetry">Try again</button></main></section>`;root.querySelector('#omOpen').onclick=()=>openMain();root.querySelector('#omRetry').onclick=loadInbox}
  async function loadInbox(){try{const data=await api('/api/bootstrap');state.me=data.me||null;state.dms=Array.isArray(data.dms)?data.dms:[];state.servers=Array.isArray(data.servers)?data.servers:[];state.channels=Array.isArray(data.channels)?data.channels:[];render()}catch(error){showError(error)}}
  function openDm(id) {
    const dm = state.dms.find(item => String(item.id) === String(id));
    if (dm) openConversation({...dm, __dm:true});
  }
  async function loadMessages() {
    const item = state.active;
    if (!item) return false;
    try {
      const prefix = item.__dm ? '/api/dms/' : '/api/channels/';
      const data = await api(`${prefix}${encodeURIComponent(item.id)}/messages?limit=30`);
      const next = Array.isArray(data.messages) ? data.messages : [];
      await resolveMessageEmojis(next);
      if (item !== state.active) return false;
      const changed = Boolean(state.chatError) || JSON.stringify(next) !== JSON.stringify(state.messages);
      state.messages = next;
      state.chatError = '';
      return changed;
    } catch (error) {
      if (item === state.active) state.chatError = error.message || 'Could not load messages.';
      return false;
    }
  }
  async function toggleReaction(messageId,emoji){const dm=state.active?.__dm;const current=state.messages.find(m=>String(m.id)===String(messageId))?.reactions?.find(r=>r.emoji===emoji);const mine=current?.user_ids?.includes(state.me?.id);try{await api(`${dm?'/api/dm-messages/':'/api/messages/'}${encodeURIComponent(messageId)}/reactions`,{method:mine?'DELETE':'POST',body:{emoji}});await loadMessages();render()}catch(error){showError(error)}}
  loadInbox();
  const poll = setInterval(async () => {
    if (document.hidden || state.busy || root.querySelector('.om-picker')) return;
    if ([...root.querySelectorAll('video, audio')].some(media => !media.paused)) return;
    if (state.mode !== 'chat') {
      if (!root.contains(document.activeElement)) loadInbox();
      return;
    }
    const conversation = state.active;
    const changed = await loadMessages();
    if (state.active === conversation && (changed || state.chatError)) render();
  }, 12000);
  window.addEventListener('beforeunload', () => clearInterval(poll), {once:true});
})();
