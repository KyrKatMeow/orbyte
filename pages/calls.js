/* Call screen and voice settings, shared by the desktop and mobile clients.
   The connection itself (rooms, peers, signals) lives in index.html and mobile.html; this file draws it. */
(() => {
  'use strict';
  const start = () => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const el = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html) n.innerHTML = html; return n; };
  const icon = name => `<i data-lucide="${name}" class="lucide-ui-icon" aria-hidden="true"></i>`;
  const draw = () => window.lucide?.createIcons?.();
  const phone = document.documentElement.dataset.orbyteClient === 'mobile';
  const overlay = $('#callOverlay'), grid = $('#callParticipants');
  if (!overlay || !grid) return;

  /* ---------- Choices, kept on this device ---------- */
  const KEY = 'orbyte_voice_v1';
  const prefs = { input: '', output: '', camera: '', inVol: 100, outVol: 100, profile: 'isolation', echo: true, noise: true, gain: true, people: {} };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch {} };
  const say18 = text => { try { return OrbyteI18n.translate(text) || text; } catch { return text; } };
  const canRoute = 'setSinkId' in HTMLMediaElement.prototype;

  const audioWanted = () => {
    const custom = prefs.profile === 'custom', on = prefs.profile === 'isolation';
    return {
      ...(prefs.input && { deviceId: { ideal: prefs.input } }),
      echoCancellation: custom ? prefs.echo : on, noiseSuppression: custom ? prefs.noise : on, autoGainControl: custom ? prefs.gain : on
    };
  };
  const videoWanted = () => ({ ...(prefs.camera && { deviceId: { ideal: prefs.camera } }), width: { ideal: 1280 }, height: { ideal: 720 } });

  window.callVideoWanted = videoWanted;

  let context = null;
  const audio = () => {
    context ||= new (window.AudioContext || window.webkitAudioContext)();
    if (context.state === 'suspended') context.resume().catch(() => {});
    return context;
  };
  // Microphone volume. The track others hear comes from a gain node, and stopping it stops the microphone.
  const shaped = new WeakMap();
  const shape = raw => {
    if (prefs.inVol === 100) return raw;
    const ctx = audio(), from = ctx.createMediaStreamSource(new MediaStream([raw])), gain = ctx.createGain(), to = ctx.createMediaStreamDestination();
    gain.gain.value = prefs.inVol / 100; from.connect(gain).connect(to);
    const track = to.stream.getAudioTracks()[0], stop = track.stop.bind(track);
    track.stop = () => { raw.stop(); from.disconnect(); gain.disconnect(); stop(); };
    shaped.set(track, gain);
    return track;
  };
  const microphone = async video => {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser does not support microphone calls');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: audioWanted(), video: video ? videoWanted() : false });
    return new MediaStream([shape(stream.getAudioTracks()[0]), ...stream.getVideoTracks()]);
  };
  window.prepareCallMedia = (video = false) => microphone(video).catch(error => {
    throw new Error({ NotAllowedError: 'Allow microphone access for Orbyte in your browser settings, then try again.', NotFoundError: 'No microphone was found.', NotReadableError: 'Another app is using the microphone.' }[error?.name] || error?.message || 'Could not start the microphone.');
  });

  // Applies a new microphone choice to a call that is already running.
  async function refreshMicrophone() {
    const call = activeCall; if (!call) return;
    const live = shaped.get(call.audioTrack);
    if (live && refreshMicrophone.only === 'volume') { live.gain.value = prefs.inVol / 100; return; }
    const track = (await microphone(false)).getAudioTracks()[0];
    if (activeCall !== call) { track.stop(); return; }
    const old = call.audioTrack; track.enabled = !call.muted; call.audioTrack = track;
    for (const peer of call.peers.values()) await peer.pc.getSenders().find(s => s.track?.kind === 'audio')?.replaceTrack(track);
    old?.stop(); rebuildLocalCallStream();
  }
  async function refreshCamera() {
    const call = activeCall; if (!call?.cameraTrack) return;
    await toggleCallCamera(); await toggleCallCamera();
  }
  const route = (node, person) => {
    node.volume = Math.min(1, prefs.outVol / 100 * ((prefs.people[person] ?? 100) / 100));
    if (canRoute && (node.sinkId || '') !== prefs.output) node.setSinkId(prefs.output).catch(() => {});
  };
  const routeAll = () => { for (const [id, peer] of activeCall?.peers || []) if (peer.audioEl) route(peer.audioEl, id); };

  const devices = async () => {
    const all = await navigator.mediaDevices?.enumerateDevices?.().catch(() => []) || [];
    const of = kind => all.filter(d => d.kind === kind && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications');
    return { input: of('audioinput'), output: of('audiooutput'), camera: of('videoinput') };
  };
  const NAMES = { input: 'Microphone', output: 'Speaker', camera: 'Camera' };
  const choose = async (kind, id) => {
    prefs[kind] = id; save();
    try {
      if (kind === 'output') routeAll();
      else if (kind === 'input') { refreshMicrophone.only = ''; await refreshMicrophone(); }
      else await refreshCamera();
    } catch (error) { toast(error.message); }
  };

  /* ---------- Who is talking ---------- */
  const meters = new Map();
  const level = analyser => {
    const data = new Uint8Array(analyser.fftSize); analyser.getByteTimeDomainData(data);
    let sum = 0; for (const v of data) sum += (v - 128) ** 2;
    return Math.sqrt(sum / data.length) / 128;
  };
  const listen = stream => {
    const ctx = audio(), source = ctx.createMediaStreamSource(stream), analyser = ctx.createAnalyser();
    analyser.fftSize = 512; source.connect(analyser);
    return { analyser, close: () => source.disconnect() };
  };
  let ears = 0;
  function hear() {
    const call = activeCall;
    if (!call) { clearInterval(ears); ears = 0; for (const m of meters.values()) m.close(); meters.clear(); return; }
    if (document.hidden) return;
    for (const tile of grid.children) {
      const id = tile.dataset.userId; if (!id) continue;
      const own = id === String(call.selfId), track = own ? call.audioTrack : call.peers.get(id)?.remoteStream?.getAudioTracks()[0];
      let m = meters.get(id);
      if (m && m.track !== track) { m.close(); meters.delete(id); m = null; }
      if (!m && track?.readyState === 'live') try { m = { ...listen(new MediaStream([track])), track, quiet: 9 }; meters.set(id, m); } catch {}
      if (!m) continue;
      const loud = level(m.analyser) > .018 && !call.participants.get(id)?.muted && !(own && call.muted);
      m.quiet = loud ? 0 : m.quiet + 1;
      tile.classList.toggle('speaking', m.quiet < 4);
    }
  }

  /* ---------- Where the call sits ---------- */
  // stage: fills the chat. dock: above a direct chat. mini: tucked away while you look at something else.
  let wantsStage = true, focused = '', timer = 0, ping = 0;
  const chat = $('.chat-panel');
  const st = () => { try { return state; } catch { return null; } };
  const callName = () => activeCall?.kind === 'voice' ? st()?.channels?.find(c => String(c.id) === String(activeCall.targetId))?.name || activeCall.title : activeCall?.title || 'Call';
  function place() {
    const call = activeCall; if (!call) return;
    const s = st(), here = call.kind === 'dm' && s?.mode === 'dm' && String(s.dmId) === String(call.targetId);
    const mode = phone ? (wantsStage ? 'stage' : 'mini') : wantsStage ? 'stage' : here ? 'dock' : 'mini';
    const home = phone ? document.body : chat;
    if (overlay.parentElement !== home) { home.append(overlay); for (const v of $$('video', grid)) v.play().catch(() => {}); }
    overlay.dataset.mode = mode;
    chat?.classList.toggle('call-docked', mode === 'dock');
    document.body.classList.toggle('call-staged', mode === 'stage');
    const b = $('#callMinimizeBtn'), up = mode !== 'stage';
    b.title = up ? 'Open call' : 'Return to chat'; b.setAttribute('aria-label', b.title); setLucideIcon(b, up ? 'maximize-2' : 'chevron-down');
    fit();
  }
  const go = stage => { wantsStage = stage; place(); };
  $('#callMinimizeBtn').onclick = () => go(overlay.dataset.mode !== 'stage');
  $('#callFullscreenBtn').onclick = () => document.fullscreenElement ? document.exitFullscreen() : overlay.requestFullscreen?.().catch(() => {});
  if (phone || !overlay.requestFullscreen) $('#callFullscreenBtn').classList.add('hidden');
  document.addEventListener('fullscreenchange', () => { const on = !!document.fullscreenElement, b = $('#callFullscreenBtn'); b.title = on ? 'Exit full screen' : 'Full screen'; b.setAttribute('aria-label', b.title); setLucideIcon(b, on ? 'minimize' : 'maximize'); fit(); });
  overlay.addEventListener('click', e => { if (overlay.dataset.mode === 'mini' && !e.target.closest('button')) go(true); });

  const around = (name, after) => { const old = window[name]; if (typeof old !== 'function') return; window[name] = async function (...args) { const out = old.apply(this, args); after(...args); const value = await out; place(); return value; }; };
  around('selectChannel', id => { if (activeCall?.kind === 'voice' && String(activeCall.targetId) === String(id)) wantsStage = true; else if (activeCall && !['voice', 'stage'].includes(st()?.channels?.find(c => c.id === id)?.type)) wantsStage = false; });
  around('selectDm', () => { wantsStage = false; });
  around('selectServer', () => { if (activeCall) wantsStage = false; });
  around('joinVoiceChannel', () => { wantsStage = true; });
  $('#homeBtn')?.addEventListener('click', () => { if (activeCall) go(false); });

  /* ---------- Tiles ---------- */
  const COLOURS = ['#3d4a6b', '#4b3f66', '#63394f', '#66452f', '#37543f', '#2f5358', '#4a4a52'];
  const colourFor = id => { let n = 0; for (const c of String(id)) n = n * 31 + c.charCodeAt(0) >>> 0; return COLOURS[n % COLOURS.length]; };
  // The largest 16:9 tiles that fit, whatever the number of people.
  function fit() {
    if (!activeCall) return;
    const tiles = $$('.call-tile', grid), box = grid.getBoundingClientRect(); if (!tiles.length || !box.width) return;
    const video = tiles.some(t => t.classList.contains('has-video')), big = $('.call-tile.focus', grid);
    grid.classList.toggle('faces', !video && overlay.dataset.mode !== 'stage');
    grid.classList.toggle('focusing', !!big);
    if (big) { grid.style.removeProperty('--tile'); return; }
    const gap = 8, n = tiles.length; let best = 0;
    for (let cols = 1; cols <= n; cols++) {
      const rows = Math.ceil(n / cols), w = Math.min((box.width - gap * (cols - 1)) / cols, ((box.height - gap * (rows - 1)) / rows) * 16 / 9);
      best = Math.max(best, w);
    }
    grid.style.setProperty('--tile', Math.floor(best) - 1 + 'px');
  }
  new ResizeObserver(fit).observe(grid);

  window.renderCallParticipants = function () {
    const call = activeCall;
    if (!call) { grid.innerHTML = ''; return; }
    const people = [...call.participants.values()], ids = new Set(people.map(p => String(p.user_id)));
    // Tiles are kept and updated: rebuilding them would restart every picture.
    for (const node of [...grid.children]) if (!ids.has(node.dataset.userId)) node.remove();
    for (const person of people) {
      const id = String(person.user_id), own = id === String(call.selfId), peer = call.peers.get(person.user_id);
      const arrived = !!peer?.remoteStream?.getVideoTracks().some(t => t.readyState === 'live');
      const video = own ? !!currentCallVideoTrack() : !!(person.camera || person.screen) && arrived;
      let tile = [...grid.children].find(n => n.dataset.userId === id);
      if (!tile) {
        tile = el('article', 'call-tile'); tile.dataset.userId = id; tile.tabIndex = 0;
        tile.style.setProperty('--face', colourFor(id));
        const media = el('video'); media.autoplay = true; media.playsInline = true; media.muted = true;
        media.addEventListener('loadedmetadata', fit);
        tile.append(media, el('div', 'call-avatar'), el('div', 'call-tile-meta'));
        tile.onclick = () => { if (overlay.dataset.mode === 'mini') return; focused = focused === id ? '-' : id; renderCallParticipants(); };
        tile.onkeydown = e => { if (e.key === 'Enter') tile.onclick(); };
        tile.oncontextmenu = e => { e.preventDefault(); personMenu(id, e.clientX, e.clientY); };
        grid.append(tile);
      }
      const [media, avatar, meta] = tile.children, source = video ? (own ? call.stream : peer.remoteStream) : null;
      if (media.srcObject !== source) media.srcObject = source;
      if (video && media.paused) media.play().catch(() => {});
      tile.classList.toggle('has-video', video); tile.classList.toggle('is-screen', !!person.screen); tile.classList.toggle('is-self-camera', own && !person.screen);
      const face = `${person.avatar_url || ''}|${person.display_name || ''}`;
      if (avatar.dataset.face !== face) { avatar.dataset.face = face; setAvatar(avatar, person); }
      const label = [person.display_name || 'User', person.muted, person.screen].join('|');
      if (meta.dataset.label !== label) {
        meta.dataset.label = label;
        const name = el('span', 'call-name'); name.textContent = person.display_name || 'User'; name.dataset.i18nSkip = '';
        meta.replaceChildren(...[person.muted && el('span', 'call-off', icon('mic-off')), name, person.screen && el('span', 'call-live', 'LIVE')].filter(Boolean));
        meta.firstChild.title = person.muted ? 'Muted' : ''; draw();
      }
    }
    // A shared screen takes the big spot by itself; clicking a tile chooses another.
    const sharing = people.find(p => p.screen && String(p.user_id) !== String(call.selfId)), big = focused === '-' ? '' : ids.has(focused) ? focused : sharing ? String(sharing.user_id) : '';
    if (!sharing && focused === '-') focused = '';
    for (const tile of $$('.call-tile', grid)) tile.classList.toggle('focus', tile.dataset.userId === big && people.length > 1);
    if (call.kind === 'dm' && people.length === 1) {
      const dm = st()?.dms?.find(d => String(d.id) === String(call.targetId)) || { display_name: call.title };
      const ghost = el('article', 'call-tile ringing'); ghost.dataset.userId = ''; ghost.style.setProperty('--face', colourFor(dm.user_id || call.targetId));
      const avatar = el('div', 'call-avatar'), meta = el('div', 'call-tile-meta'), name = el('span', 'call-name'); setAvatar(avatar, dm); name.textContent = dm.display_name || 'User'; meta.append(name);
      ghost.append(el('video'), avatar, meta); grid.append(ghost);
    }
    if (!ears) ears = setInterval(hear, 120);
    routeAll(); place(); paintPanel();
  };

  const clock = () => {
    const call = activeCall; if (!call) { clearInterval(timer); timer = 0; return; }
    const title = $('#callTitle'), name = callName(), t = Math.floor((Date.now() - call.startedAt) / 1000), status = $('#callStatus');
    if (title.textContent !== name) title.textContent = name;
    if (call.participants.size > 1) status.textContent = `${t >= 3600 ? Math.floor(t / 3600) + ':' + String(Math.floor(t / 60) % 60).padStart(2, '0') : Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
    if (t % 4 === 0) measure();
  };
  async function measure() {
    for (const peer of activeCall?.peers.values() || []) {
      const stats = await peer.pc.getStats().catch(() => null); if (!stats) continue;
      for (const s of stats.values()) if (s.type === 'candidate-pair' && s.nominated && s.currentRoundTripTime != null) { ping = Math.round(s.currentRoundTripTime * 1000); paintPanel(); return; }
    }
  }

  const BUTTONS = [
    ['#callMuteBtn', c => c.muted, 'Unmute', 'Mute', 'mic-off', 'mic', 'off'], ['#callDeafenBtn', c => c.deafened, 'Undeafen', 'Deafen', 'headphone-off', 'headphones', 'off'],
    ['#callCameraBtn', c => !!c.cameraTrack, 'Turn off camera', 'Turn on camera', 'video', 'video-off', 'on'], ['#callScreenBtn', c => !!c.screenTrack, 'Stop sharing', 'Share your screen', 'monitor-x', 'monitor-up', 'on']];
  const paintButton = (b, [, test, yes, no, iconYes, iconNo, cls]) => {
    const on = test(activeCall); b.classList.toggle(cls, on); b.title = on ? yes : no; b.setAttribute('aria-label', b.title); b.setAttribute('aria-pressed', String(on));
    const name = on ? iconYes : iconNo; if (b.dataset.icon !== name) { b.dataset.icon = name; setLucideIcon(b, name); }
  };
  window.updateCallControls = function () {
    const call = activeCall; if (!call) return;
    for (const spec of BUTTONS) paintButton($(spec[0]), spec);
    const end = $('#callEndBtn'), unlock = $('#callAudioUnlockBtn');
    end.title = 'Disconnect'; end.setAttribute('aria-label', end.title);
    unlock.classList.toggle('hidden', !call.needsAudioUnlock); unlock.title = 'Turn on sound'; unlock.setAttribute('aria-label', unlock.title);
    if (!timer) { timer = setInterval(clock, 1000); wantsStage = call.kind === 'voice' || phone; focused = ''; ping = 0; clock(); }
    routeAll(); paintPanel();
  };
  if (!navigator.mediaDevices?.getDisplayMedia) $('#callScreenBtn').classList.add('hidden');

  /* ---------- "Voice connected" in the sidebar ---------- */
  const panel = el('section', 'call-panel hidden', `<button type="button" class="call-panel-main" title="Open call"><strong>${icon('signal')}<span>Voice connected</span></strong><small data-i18n-skip></small></button><button type="button" class="call-panel-end" title="Disconnect" aria-label="Disconnect">${icon('phone-off')}</button><div>${['#callMuteBtn', '#callDeafenBtn', '#callCameraBtn', '#callScreenBtn'].map(id => `<button type="button" data-for="${id}"></button>`).join('')}</div>`);
  panel.setAttribute('aria-label', 'Current call');
  if (!phone) $('.channel-panel')?.append(panel);
  $('.call-panel-main', panel).onclick = () => go(true);
  $('.call-panel-end', panel).onclick = () => endActiveCall(true);
  for (const b of $$('[data-for]', panel)) b.onclick = () => $(b.dataset.for).click();
  function paintPanel() {
    const call = activeCall; panel.classList.toggle('hidden', !call); if (!call) return;
    const waiting = call.participants.size < 2 && call.kind === 'dm', strong = $('strong span', panel), sub = $('small', panel);
    strong.textContent = waiting ? 'Calling…' : 'Voice connected';
    const server = call.kind === 'voice' && st()?.servers?.find(x => x.id === (st().channels?.find(c => String(c.id) === String(call.targetId))?.server_id))?.name;
    sub.textContent = [callName(), server].filter(Boolean).join(' / ');
    $('.call-panel-main', panel).title = ping ? `${ping} ms` : 'Open call'; panel.classList.toggle('slow', ping > 250);
    for (const b of $$('[data-for]', panel)) paintButton(b, BUTTONS.find(s => s[0] === b.dataset.for));
  }
  // The call ended.
  new MutationObserver(() => {
    if (!overlay.classList.contains('hidden') || activeCall) return;
    shut(); paintPanel(); clearInterval(timer); timer = 0; hear();
    chat?.classList.remove('call-docked'); document.body.classList.remove('call-staged');
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }).observe(overlay, { attributes: true, attributeFilter: ['class'] });

  // Controls step aside while nothing moves over a video.
  let rest = 0;
  const wake = () => { overlay.classList.remove('resting'); clearTimeout(rest); rest = setTimeout(() => { if (overlay.dataset.mode === 'stage' && $('.has-video', grid) && !menu) overlay.classList.add('resting'); }, 3500); };
  for (const type of ['pointermove', 'pointerdown', 'focusin']) overlay.addEventListener(type, wake);

  /* ---------- Menus ---------- */
  let menu = null;
  function shut() { menu?.remove(); menu = null; }
  const pop = (x, y, fill) => {
    shut(); menu = el('div', 'call-menu'); menu.setAttribute('role', 'menu'); fill(menu);
    (document.fullscreenElement || document.body).append(menu); draw();
    const r = menu.getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px'; menu.style.top = Math.max(8, y + r.height > innerHeight - 8 ? y - r.height : y) + 'px';
  };
  document.addEventListener('pointerdown', e => { if (menu && !menu.contains(e.target) && !e.target.closest('[data-call-menu]')) shut(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') shut(); });
  const slider = (label, value, max, change) => {
    const row = el('label', 'voice-range', `<span>${label}</span><input type="range" min="0" max="${max}" value="${value}">`), input = $('input', row);
    const paint = () => input.style.setProperty('--fill', input.value / max * 100 + '%'); paint();
    input.oninput = () => { paint(); change(Number(input.value)); };
    return row;
  };
  const deviceGroup = (root, kind, list) => {
    const head = el('h4', '', NAMES[kind]); root.append(head);
    for (const d of [{ deviceId: '', label: 'System default' }, ...list]) {
      const b = el('button', '', `<span></span>${icon('check')}`); b.type = 'button'; b.setAttribute('role', 'menuitemradio'); b.setAttribute('aria-checked', String(prefs[kind] === d.deviceId));
      $('span', b).textContent = d.label || NAMES[kind]; b.onclick = () => { shut(); choose(kind, d.deviceId); }; root.append(b);
    }
  };
  const volumes = {
    in: v => { prefs.inVol = v; save(); refreshMicrophone.only = 'volume'; clearTimeout(volumes.wait); volumes.wait = setTimeout(() => refreshMicrophone().catch(error => toast(error.message)), 150); },
    out: v => { prefs.outVol = v; save(); routeAll(); }
  };
  for (const b of $$('[data-call-menu]', overlay)) b.onclick = async () => {
    if (menu) return shut();
    const list = await devices(), r = b.getBoundingClientRect();
    pop(r.left - 120, r.top - 8, m => {
      if (b.dataset.callMenu === 'audio') {
        deviceGroup(m, 'input', list.input); if (canRoute && list.output.length) deviceGroup(m, 'output', list.output);
        m.append(slider('Microphone volume', prefs.inVol, 200, volumes.in), slider('Speaker volume', prefs.outVol, 100, volumes.out));
      } else deviceGroup(m, 'camera', list.camera);
      const more = el('button', 'call-menu-link', `${icon('settings')}<span>Voice settings</span>`); more.type = 'button'; more.onclick = () => { shut(); if (phone) go(false); openSettingsPage('voicePage'); }; m.append(more);
    });
    menu.style.top = Math.max(8, r.top - 8 - menu.offsetHeight) + 'px';
  };
  function personMenu(id, x, y) {
    const own = id === String(activeCall?.selfId), person = activeCall?.participants.get(id); if (!person) return;
    pop(x, y, m => {
      const b = el('button', '', `<span>Profile</span>${icon('user-round')}`); b.type = 'button'; b.onclick = () => { shut(); showProfile(own ? state.me : id); }; m.append(b);
      if (!own) m.append(slider('Volume', prefs.people[id] ?? 100, 100, v => { prefs.people[id] = v; save(); routeAll(); }));
    });
  }

  /* ---------- Shortcuts ---------- */
  document.addEventListener('keydown', e => {
    if (!activeCall || !(e.metaKey || e.ctrlKey) || !e.shiftKey || e.altKey) return;
    const run = { m: toggleCallMute, d: toggleCallDeafen }[e.key.toLowerCase()]; if (run) { e.preventDefault(); run(); }
  });

  /* ---------- Settings: Voice & Video ---------- */
  const page = $('#voicePage'); if (!page) return;
  page.innerHTML = `<h3>Voice &amp; Video</h3><p class="help">Choose your devices and check that they work.</p>
    <div class="voice-two"><div><label for="voiceInput">Microphone</label><select id="voiceInput" class="field" data-i18n-skip></select><div data-slot="in"></div></div>
    <div><label for="voiceOutput">Speaker</label><select id="voiceOutput" class="field" data-i18n-skip></select><div data-slot="out"></div></div></div>
    <div class="voice-test"><button type="button" class="btn" id="voiceMicTest">Test microphone</button><div class="voice-meter" role="meter" aria-label="Microphone level" aria-valuemin="0" aria-valuemax="100">${'<i></i>'.repeat(40)}</div></div>
    <div class="voice-test"><button type="button" class="btn secondary" id="voiceOutTest">Test speaker</button><p class="help" id="voiceHint">Say something and you will hear yourself. Use headphones to avoid an echo.</p></div>
    <hr><h4>Input profile</h4><div class="voice-profiles" role="radiogroup" aria-label="Input profile">
      ${[['isolation', 'Voice isolation', 'Removes echo and background noise and evens out your volume.'], ['studio', 'Studio', 'Your microphone as it is, with no processing.'], ['custom', 'Custom', 'Choose each option yourself.']].map(([id, t, d]) => `<button type="button" role="radio" data-profile="${id}"><span><strong>${t}</strong><small>${d}</small></span></button>`).join('')}</div>
    <div class="voice-custom">${[['echo', 'Echo cancellation'], ['noise', 'Noise suppression'], ['gain', 'Automatic volume']].map(([k, t]) => `<label><span>${t}</span><input type="checkbox" role="switch" data-option="${k}"></label>`).join('')}</div>
    <hr><h4>Camera</h4><select id="voiceCamera" class="field" aria-label="Camera" data-i18n-skip></select><div class="voice-camera"><video autoplay playsinline muted></video><button type="button" class="btn secondary" id="voiceCamTest">Test camera</button></div>`;
  $('[data-slot=in]', page).append(slider('Microphone volume', prefs.inVol, 200, v => { volumes.in(v); if (test?.gain) test.gain.gain.value = v / 100; }));
  $('[data-slot=out]', page).append(slider('Speaker volume', prefs.outVol, 100, v => { volumes.out(v); if (test) test.out.volume = v / 100; }));

  let test = null, camera = null, run = 0;
  const bars = $$('.voice-meter i', page), meter = $('.voice-meter', page), hint = $('#voiceHint', page);
  const say = text => { hint.textContent = text; };
  const stopTest = () => {
    run++; if (test) { test.stream.getTracks().forEach(t => t.stop()); test.out.srcObject = null; cancelAnimationFrame(test.frame); test.source.disconnect(); test.gain.disconnect(); test = null; }
    bars.forEach(b => b.className = ''); $('#voiceMicTest').textContent = 'Test microphone'; $('#voiceMicTest').classList.remove('danger');
  };
  const stopCamera = () => { camera?.getTracks().forEach(t => t.stop()); camera = null; const v = $('.voice-camera video', page); v.srcObject = null; v.parentNode.classList.remove('on'); $('#voiceCamTest').textContent = 'Test camera'; };
  const trouble = (error, thing) => ({ NotAllowedError: `Allow ${thing} access for Orbyte in your browser settings, then try again.`, NotFoundError: `No ${thing} was found.`, NotReadableError: `Another app is using the ${thing}.` })[error?.name] || error?.message || 'Something went wrong. Try again.';
  async function fillDevices() {
    const list = await devices();
    for (const [kind, id] of [['input', '#voiceInput'], ['output', '#voiceOutput'], ['camera', '#voiceCamera']]) {
      const select = $(id, page);
      select.replaceChildren(new Option(say18('System default'), ''), ...list[kind].map((d, i) => new Option(d.label || `${NAMES[kind]} ${i + 1}`, d.deviceId)));
      select.value = [...select.options].some(o => o.value === prefs[kind]) ? prefs[kind] : '';
      select.disabled = kind === 'output' && !canRoute;
    }
  }
  const paintProfile = () => { for (const b of $$('[data-profile]', page)) b.setAttribute('aria-checked', String(b.dataset.profile === prefs.profile)); $('.voice-custom', page).hidden = prefs.profile !== 'custom'; for (const c of $$('[data-option]', page)) c.checked = prefs[c.dataset.option]; };
  async function startTest() {
    const mine = ++run; audio();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: audioWanted() });
      if (mine !== run) { stream.getTracks().forEach(t => t.stop()); return; }
      const ctx = audio(), source = ctx.createMediaStreamSource(stream), gain = ctx.createGain(), analyser = ctx.createAnalyser(), to = ctx.createMediaStreamDestination(), out = new Audio();
      gain.gain.value = prefs.inVol / 100; analyser.fftSize = 1024; source.connect(gain); gain.connect(analyser); gain.connect(to);
      out.srcObject = to.stream; out.volume = prefs.outVol / 100; if (canRoute && prefs.output) await out.setSinkId(prefs.output).catch(() => {}); out.play().catch(() => {});
      test = { stream, source, gain, out, frame: 0 }; let shown = 0;
      const tick = () => {
        // Speech spans a wide range, so the bars follow decibels, not raw amplitude.
        const now = Math.max(0, Math.min(1, (20 * Math.log10(level(analyser) + 1e-5) + 60) / 55)); shown = now > shown ? now : shown * .9;
        const lit = Math.round(shown * bars.length); bars.forEach((b, i) => b.className = i < lit ? i > 34 ? 'hot' : 'lit' : ''); meter.setAttribute('aria-valuenow', Math.round(shown * 100));
        if (test) test.frame = requestAnimationFrame(tick);
      };
      tick(); $('#voiceMicTest').textContent = 'Stop test'; $('#voiceMicTest').classList.add('danger'); say('Say something and you will hear yourself. Use headphones to avoid an echo.'); fillDevices();
    } catch (error) { say(trouble(error, 'microphone')); }
  }
  $('#voiceMicTest', page).onclick = () => test ? stopTest() : startTest();
  $('#voiceOutTest', page).onclick = async () => {
    const ctx = audio(), to = ctx.createMediaStreamDestination(), out = new Audio(); out.srcObject = to.stream; out.volume = prefs.outVol / 100;
    if (canRoute && prefs.output) await out.setSinkId(prefs.output).catch(() => {});
    out.play().catch(() => {});
    [523.25, 659.25, 783.99].forEach((hz, i) => { const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + .1 + i * .22; o.frequency.value = hz; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.3, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + .5); o.connect(g).connect(to); o.start(t); o.stop(t + .55); });
    setTimeout(() => { out.srcObject = null; }, 1500); say('You should hear three notes. If not, pick another speaker or turn the volume up.');
  };
  $('#voiceCamTest', page).onclick = async () => {
    if (camera) return stopCamera();
    try { camera = await navigator.mediaDevices.getUserMedia({ video: videoWanted() }); if (page.classList.contains('hidden')) return stopCamera(); const v = $('.voice-camera video', page); v.srcObject = camera; v.parentNode.classList.add('on'); $('#voiceCamTest').textContent = 'Stop test'; fillDevices(); }
    catch (error) { toast(trouble(error, 'camera')); }
  };
  for (const [kind, id] of [['input', '#voiceInput'], ['output', '#voiceOutput'], ['camera', '#voiceCamera']]) $(id, page).onchange = async e => {
    const testing = !!test, filming = !!camera; await choose(kind, e.target.value);
    if (testing && kind === 'input') { stopTest(); startTest(); } else if (testing && kind === 'output' && canRoute) test?.out.setSinkId(prefs.output).catch(() => {});
    if (filming && kind === 'camera') { stopCamera(); $('#voiceCamTest').click(); }
  };
  const changed = () => { save(); paintProfile(); if (test) { stopTest(); startTest(); } refreshMicrophone.only = ''; refreshMicrophone().catch(error => toast(error.message)); };
  for (const b of $$('[data-profile]', page)) b.onclick = () => { prefs.profile = b.dataset.profile; changed(); };
  for (const c of $$('[data-option]', page)) c.onchange = () => { prefs[c.dataset.option] = c.checked; changed(); };
  navigator.mediaDevices?.addEventListener?.('devicechange', () => { if (!page.classList.contains('hidden')) fillDevices(); });
  // Microphone and camera switch off as soon as the page is left.
  new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { fillDevices(); paintProfile(); } else { stopTest(); stopCamera(); } }).observe(page);
  window.addEventListener('orbyte-language-changed', fillDevices);
  paintProfile(); draw();
  window.OrbyteVoice = { prefs, open: () => openSettingsPage('voicePage') };
  };
  // On phones the client's code arrives in parts; wait for the last one.
  if (document.documentElement.dataset.orbyteClient === 'mobile' && !window.__orbyteStableAssetsReady) window.addEventListener('orbyte:assets-ready', start, { once: true });
  else start();
})();
