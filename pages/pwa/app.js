import { request, saveSession, session } from './api.js';
import { CallService } from './calls.js';
import { conversationPath, messagePath, messagePayload, mergeMessages, protectedMediaURL } from './messages.js';
import { registerPasskey, useLoginPasskey } from './security.js';
import { enableNotifications, disableNotifications, notificationStatus } from './notifications.js';
import { onboardingAnswers } from './onboarding.js';
import { channelKind, calendarEventBody, eventDate } from './channels.js';
import { safeImageURL } from './media.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const id = value => encodeURIComponent(value);
const avatar = item => { const url=safeImageURL(item?.avatar_url||item?.icon_url);return `<span class="avatar">${url ? `<img src="${escape(url)}" alt="" loading="lazy">` : escape((item?.display_name || item?.name || item?.username || '?').slice(0, 1).toUpperCase())}</span>`; };
const button = (label, action, style = 'plain') => `<button type="button" class="button ${style}" data-action="${action}">${label}</button>`;
const PWA_THEME_KEY = 'orbyte.pwa.theme';
const applyPwaTheme = name => { const selected = name === '2027' ? '2027' : ''; document.documentElement.dataset.pwaTheme = selected; try { localStorage.setItem(PWA_THEME_KEY, selected); } catch {} };
try { applyPwaTheme(localStorage.getItem(PWA_THEME_KEY)); } catch {}
const messageCursor = messages => (messages||[]).reduce((cursor,message)=>Math.max(cursor,Number(message.created_at||0),Number(message.edited_at||0)),0);
const startupCachePrefix = 'orbyte.pwa.startup.v1.';
const lazyScripts = new Map();
function loadPwaScript(src) {
  if (lazyScripts.has(src)) return lazyScripts.get(src);
  const pending = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => { lazyScripts.delete(src); reject(new Error('A feature could not be loaded.')); };
    document.head.append(script);
  });
  lazyScripts.set(src, pending);
  return pending;
}
function loadPwaStylesheet(href, marker) {
  if (document.querySelector(`link[data-pwa-style="${marker}"]`)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet'; link.href = href; link.dataset.pwaStyle = marker;
    link.onload = () => resolve();
    link.onerror = () => { link.remove(); reject(new Error('Map styles could not be loaded.')); };
    document.head.append(link);
  });
}
function messagesMatch(left, right) {
  if (left === right) return true;
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
  const sameItems=(a,b,keys)=>{if((a?.length||0)!==(b?.length||0))return false;for(let i=0;i<(a?.length||0);i++)for(const key of keys)if(a[i]?.[key]!==b[i]?.[key])return false;return true;};
  for (let index = 0; index < left.length; index++) {
    const a=left[index],b=right[index];
    if (a.id!==b.id || a.content!==b.content || a.created_at!==b.created_at || a.edited_at!==b.edited_at || a.deleted_at!==b.deleted_at ||
        !sameItems(a.attachments,b.attachments,['id','url','file_name','file_size','content_type']) ||
        !sameItems(a.reactions,b.reactions,['emoji','count','me'])) return false;
  }
  return true;
}

class OrbyteApp extends HTMLElement {
  constructor() {
    super();
    this.state = { page: 'loading', mode: 'login', tab: 'servers', me: null, servers: [], channels: [], dms: [], friends: [], requests: [], messageRequests: [], selectedServer: null, conversation: null, messages: [], feed: [], error: '', busy: false, captcha: null, pending: null };
    this.installEvent = null;
    this.calls = new CallService();
    this.refreshTimer = null;
    this.refreshBusy = false;
    this.lastRefreshAt = 0;
    this.refreshFailures = 0;
    this.messageSyncAfter = 0;
    this.messageRefreshCycle = 0;
    this.clipCapture = null;
    this.clipChunks = [];
    this.clipURLs = [];
    this.lastUserActivity = Date.now();
    this.draft = ''; this.files = []; this.reply = null; this.editing = null; this.loadingOlder = false; this.mediaURL = null;
    this.calls.addEventListener('change', () => this.renderCallOverlay());
    this.onClick = this.onClick.bind(this);
    this.onSubmit = this.onSubmit.bind(this);
  }
  connectedCallback() {
    this.addEventListener('click', this.onClick);
    this.addEventListener('submit', this.onSubmit);
    this.addEventListener('pointerdown', () => { this.lastUserActivity=Date.now(); }, { passive: true });
    this.addEventListener('keydown', () => { this.lastUserActivity=Date.now(); });
    this.addEventListener('input', event => { this.lastUserActivity=Date.now(); if (event.target.matches('.composer textarea')) this.draft=event.target.value; });
    this.addEventListener('change', event => { if (event.target.matches('[name="files"]')) { this.files=Array.from(event.target.files); if(this.files.length>4) {this.files=[];this.toast('You can attach up to four files.');} this.render(); } });
    this.addEventListener('change', event => { if (event.target.matches('[name="clip-file"]')) this.uploadSelectedClip(event.target.files?.[0]).catch(error=>this.setClipError(error.message)); });
    this.addEventListener('change', event => { const move=event.target.closest('[data-folder-move]'); if(move)this.moveServerToFolder(move.dataset.folderMove,move.value); });
    this.addEventListener('change', event => { if(event.target.matches('#report-reason'))this.updateReportSubcategories(event.target.value); });
    this.addEventListener('change', event => { if(event.target.matches('#map-audience')){this.state.mapAudience=event.target.value;this.render();} });
    this.addEventListener('input', event => { if(event.target.matches('[data-member-search]')){const query=event.target.value.trim().toLowerCase();for(const row of this.querySelectorAll('[data-member-identity]'))row.hidden=!row.dataset.memberIdentity.includes(query);}if(event.target.matches('[data-permission-search]')){const query=event.target.value.trim().toLowerCase();for(const row of this.querySelectorAll('[data-permission-search-row]'))row.hidden=!row.dataset.permissionSearchRow.includes(query);} });
    this.addEventListener('change', event => { const toggle=event.target.closest('[data-member-role]');if(toggle)this.setMemberRole(toggle); });
    this.addEventListener('change', event => { const select=event.target.closest('[data-permission-bit]');if(select)this.updatePermissionDraft(select); });
    window.addEventListener('beforeinstallprompt', event => {
      event.preventDefault();
      this.installEvent = event;
      if (this.state.page === 'install') this.renderInstall();
    });
    window.addEventListener('appinstalled', () => {
      this.installEvent = null;
      localStorage.setItem('orbyte.pwa.install-dismissed', '1');
      if (this.state.page === 'install') {
        this.state.installComplete = true;
        this.renderInstall();
      }
    });
    document.addEventListener('visibilitychange', () => { if(document.hidden){clearTimeout(this.refreshTimer);this.refreshTimer=null;}else this.scheduleRefresh(1000); });
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js', { scope: '/pwa/' }).catch(console.error);
    navigator.serviceWorker?.addEventListener('message', event => {if(event.data?.type==='ORBYTE_OPEN'){const query=new URLSearchParams(event.data.query||'');history.replaceState({},'',`${location.pathname}?${query}`);if(this.state.me)this.openDeepLink(query).catch(error=>this.toast(error.message));}});
    this.start();
  }
  async start() {
    const gift=new URLSearchParams(location.search).get('gift');if(gift&&/^[A-Za-z0-9_-]{1,128}$/.test(gift))this.state.plusGiftCode=gift;
    if (session.token) {
      const restored=this.restoreStartupSnapshot();
      if(restored){this.state.staleStartupCache=true;this.state.page='app';this.loadServerFolders();if(!this.state.servers.some(server=>server.id===this.state.selectedServer))this.state.selectedServer=this.state.servers[0]?.id||null;this.render();}
      try { await this.bootstrap({onboarding:!restored}); this.offerInstall(); return; }
      catch (error) {
        if (error.status === 401) session.token = '';
        else if(restored){this.state.staleStartupCache=true;this.state.error=error.message;this.render();this.retryBootstrapFromCache();return;}
        else { this.state.page = 'restore'; this.state.error = error.message; this.state.errorID=error.errorID||''; this.render(); return; }
      }
    }
    if(this.state.plusGiftCode){await this.loadPlusGift(this.state.plusGiftCode);return;}
    this.state.page = 'auth'; this.render();
  }
  offerInstall() {
    if (this.state.page==='app' && !localStorage.getItem('orbyte.pwa.install-dismissed') && !matchMedia('(display-mode: standalone)').matches && !navigator.standalone) {
      this.state.previousPage='app'; this.state.page='install'; this.render();
    }
  }
  retryBootstrapFromCache() {
    clearTimeout(this.bootstrapRetryTimer);
    this.bootstrapRetryTimer=setTimeout(()=>{
      if(!session.token||!this.state.staleStartupCache)return;
      this.bootstrap({onboarding:false}).catch(error=>{this.state.error=error.message;this.render();this.retryBootstrapFromCache();});
    },3000);
  }
  async bootstrap({ onboarding = true } = {}) {
    let data;
    const retryDelays=[0,1000,2500,5000];
    let lastError=null;
    for(let attempt=0;attempt<retryDelays.length;attempt++){
      if(attempt){const retryAfter=Math.max(0,Number(lastError?.retryAfterSeconds||0)*1000);await new Promise(resolve=>setTimeout(resolve,Math.max(retryDelays[attempt],Math.min(10000,retryAfter))));}
      try{
        try{data=await request('/api/bootstrap/core');}
        catch(error){if(error.status===404)data=await request('/api/bootstrap');else throw error;}
        break;
      }catch(error){
        lastError=error;
        const status=Number(error?.status||0),transient=status===0||status===408||status===425||status===429||status>=500||error?.name==='TimeoutError';
        if(!transient||attempt===retryDelays.length-1)throw error;
      }
    }
    Object.assign(this.state, { me: data.me, servers: data.servers || [], channels: data.channels || [], categories: data.categories || [], dms: data.dms || [], friends: data.friends || [], requests: data.friend_requests || [], sentRequests: data.sent_friend_requests || [], blockedUsers:data.blocked_users||[], messageRequests: data.message_requests || [], page: 'app', error: '', staleStartupCache:false });
    this.loadServerFolders();
    if (!this.state.servers.some(server => server.id === this.state.selectedServer)) this.state.selectedServer = this.state.servers[0]?.id || null;
    if (!this.state.me) throw new Error('Your account could not be loaded.');
    this.storeCurrentAccount();
    this.queueStartupSnapshot(data);
    this.state.accountAddMode=false;this.state.previousAccountToken='';
    this.calls.monitor();
    this.startRefresh();
    let linkError='';
    try { if(this.state.plusGiftCode)await this.loadPlusGift(this.state.plusGiftCode);else await this.openDeepLink(new URLSearchParams(location.search)); }
    catch(error) {linkError=error.message;history.replaceState({},'',location.pathname);}
    if (this.isBetaHost() && !localStorage.getItem(this.betaConsentKey())) {
      this.state.betaReturnPage = this.state.page;
      this.state.page = 'beta-consent';
    }
    this.render();
    if(linkError)this.toast(linkError);
    if(onboarding && this.state.page === 'app' && !this.state.conversation) await this.showServerOnboarding(this.state.selectedServer);
    this.loadSurveyPrompt().catch(()=>{});
  }
  async finishAuthentication(result) {
    const s=this.state;
    saveSession(result);s.pending=null;s.errorID='';s.error='';s.page='loading';this.render();
    try { await this.bootstrap(); this.offerInstall(); }
    catch(error) {s.page='restore';s.error=error.message;s.errorID=error.errorID||'';this.render();}
  }
  render() {
    const s = this.state;
    try {
    if (s.page === 'loading') { this.innerHTML = '<div class="boot" role="status">Opening Orbyte…</div>'; return; }
    if (s.page === 'restore') { this.innerHTML = `<main class="screen"><div class="screen-content"><h1>Couldn’t open Orbyte</h1><p class="hint">${escape(s.error)}</p>${s.errorID?`<p class="hint">Reference ${escape(s.errorID)} · include this if you contact Orbyte support.</p>`:''}${button('Try again','retry','full')}${button('Sign out','forget','plain')}</div></main>`; return; }
    if (s.page === 'install') { this.renderInstall(); return; }
    if (s.page === 'qr') { this.renderQR(); return; }
    if (s.page === 'wallet-guide') { this.renderWalletGuide(); return; }
    if (s.page === 'clips') { this.renderClips(); return; }
    if (s.page === 'message-report') { this.renderMessageReport(); return; }
    if (s.page === 'reminders') { this.renderReminders(); return; }
    if (s.page === 'saved-settings') { this.renderSavedSettings(); return; }
    if (s.page === 'mailbox') { this.renderMailbox(); return; }
    if (s.page === 'account-switch') { this.renderAccountSwitcher(); return; }
    if (s.page === 'survey') { this.renderSurvey(); return; }
    if (s.page === 'survey-thanks') { this.renderSurveyThanks(); return; }
    if (s.page === 'user-profile') { this.renderUserProfile(); return; }
    if (s.page === 'safety') { this.renderSafety(); return; }
    if (s.page === 'support') { this.renderSupport(); return; }
    if (s.page === 'support-new') { this.renderSupportNew(); return; }
    if (s.page === 'support-detail') { this.renderSupportDetail(); return; }
    if (s.page === 'support-article') { this.renderSupportArticle(); return; }
    if (s.page === 'group-create') { this.renderGroupCreate(); return; }
    if (s.page === 'map-places') { this.renderMapPlaces(); return; }
    if (s.page === 'map-place') { this.renderMapPlace(); return; }
    if (s.page === 'rewards') { this.renderRewards(); return; }
    if (s.page === 'plus-gift') { this.renderPlusGift(); return; }
    if (s.page === 'admin-logs') { this.renderAdminLogs(); return; }
    if (s.page === 'server-search') { this.renderServerSearch(); return; }
    if (s.page === 'beta-consent') { this.renderBetaConsent(); return; }
    if (s.page === 'server-entry') { this.renderServerEntry(); return; }
    if (s.page === 'friend-qr') { this.renderFriendQR(); return; }
    if (s.page === 'profile-edit') { this.renderProfileEdit(); return; }
    if (s.page === 'wrapped') { this.renderWrapped(); return; }
    if (s.page === 'security') { this.renderSecurity(); this.enhanceSecurity(); return; }
    if (s.page === 'password-reset') { this.renderPasswordReset(); return; }
    if (s.page === 'discovery') { this.renderDiscovery(); return; }
    if (s.page === 'discovery-detail') { this.renderDiscoveryDetail(); return; }
    if (s.page === 'notifications') { this.renderNotifications(); return; }
    if (s.page === 'server-onboarding') { this.renderServerOnboarding(); return; }
    if (s.page === 'forum') { this.renderForum(); return; }
    if (s.page === 'forum-post') { this.renderForumPost(); return; }
    if (s.page === 'calendar') { this.renderCalendar(); return; }
    if (s.page === 'story') { this.renderStory(); return; }
    if (s.page === 'post-detail') { this.renderPostDetail(); return; }
    if (s.page === 'feed-sources') { this.renderFeedSources(); return; }
    if (s.page === 'server-settings') { this.renderServerSettings(); return; }
    if (s.page === 'channel-permissions') { this.renderChannelPermissions(); return; }
    if (s.page === 'channel-permission-edit') { this.renderChannelPermissionEdit(); return; }
    if (s.page === 'folder-create') { this.renderFolderCreate(); return; }
    if (s.page === 'poll-create') { this.renderPollCreate(); return; }
    if (s.page === 'thread-create') { this.renderThreadCreate(); return; }
    if (s.page === 'threads-list') { this.renderThreadsList(); return; }
    if (s.page === 'thread') { this.renderThread(); return; }
    if (s.page === 'auth') { this.renderAuth(); if(s.accountAddMode)this.querySelector('.screen-content')?.insertAdjacentHTML('beforeend',button('Cancel adding account','account-add-cancel','secondary full')); return; }
    this.renderApp();
    if(session.token)this.scheduleRefresh(5000);
    } finally {
      const viewKey = [s.page, s.page === 'app' ? s.tab : '', s.tab === 'servers' ? s.selectedServer || '' : '', s.conversation?.kind || '', s.conversation?.id || ''].join(':');
      if (viewKey !== this._motionViewKey) {
        this._motionViewKey = viewKey;
        const view = this.querySelector('.shell, .screen');
        if (view) {
          view.classList.remove('view-entering');
          void view.offsetWidth;
          view.classList.add('view-entering');
          clearTimeout(this._motionTimer);
          this._motionTimer = setTimeout(() => view.classList.remove('view-entering'), 520);
        }
      }
      if (this.isBetaHost() && !this.querySelector('.beta-banner')) this.insertAdjacentHTML('afterbegin', '<div class="beta-banner" role="status">BETA · This Orbyte client may be unstable</div>');
      this.renderCallOverlay();
    }
  }
  renderInstall() {
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const android = /Android/i.test(ua);
    const safari = ios && /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
    const installed = !!this.state.installComplete || matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    const steps = ios
      ? `<ol class="install-steps"><li>Open this page in <strong>Safari</strong>${safari ? '' : ' (use Share → Open in Safari if your browser offers it)'}.</li><li>Tap <strong>Share</strong> (the square with an arrow).</li><li>Scroll and choose <strong>Add to Home Screen</strong>, then tap Add.</li></ol>`
      : android
        ? `<ol class="install-steps"><li>Open this page in <strong>Chrome</strong> or another browser that supports app installation.</li><li>Tap the browser menu <strong>⋮</strong>, then choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li><li>Confirm. Orbyte will open from your Home Screen.</li></ol>`
        : `<ol class="install-steps"><li>Open Orbyte on your phone in a browser that supports installing web apps.</li><li>Use the browser’s <strong>Install</strong> or <strong>Add to Home Screen</strong> menu item.</li><li>Confirm to add Orbyte to your Home Screen.</li></ol>`;
    this.innerHTML = `<main class="screen"><div class="screen-content"><div class="install-icon" aria-hidden="true">⌂</div><p class="eyebrow">Orbyte for your Home Screen</p><h1 class="large-title">${installed ? 'Orbyte is installed' : 'Add Orbyte to your Home Screen'}</h1><p class="hint">${installed ? 'You can open Orbyte from your Home Screen.' : 'Get a full-screen app experience on iPhone, iPad, and Android.'}</p>${installed ? '' : steps}${this.installEvent && !installed ? button('Install Orbyte','install-now','full') : ''}${button(installed ? 'Continue to Orbyte' : 'Continue in browser','install-close','secondary full')}</div></main>`;
  }
  isBetaHost() { return /^beta(?:\.|$)/i.test(location.hostname); }
  betaConsentKey() { return `orbyte.beta-consent.${this.state.me?.id || 'unknown'}`; }
  renderBetaConsent() {
    this.innerHTML = `<main class="screen beta-consent-screen"><div class="screen-content"><div class="brand"><img src="./icon-192.png" alt=""><div><h1>Orbyte beta</h1><p>Early access</p></div></div><h1 class="large-title">Join Orbyte beta tester program?</h1><p class="beta-consent-copy">You are about to enter a beta version of Orbyte that was not tested properly, you may and will encounter bugs. Use this version to get new features early, if you want stability, use release versions instead</p><p class="hint">Your choice is saved for this account on this device.</p><button class="button full" data-action="beta-accept">Join beta</button><button class="button secondary full" data-action="beta-stable">Use stable version</button></div></main>`;
  }
  renderQR() {
    const url = `https://orbyte.fun/pwa/?add_friend=${encodeURIComponent(this.state.me.id)}`;
    this.innerHTML = `<div class="shell"><header class="toolbar">${button('‹ Back','qr-close')}<h1>My Orbyte QR</h1></header><main class="content"><div class="content-inner"><h2 class="large-title">Add me on Orbyte</h2><p class="hint">This permanent QR opens a friend request in Orbyte.</p><div class="qr-code" id="qr-code" aria-label="Your Orbyte QR code"></div><p class="qr-link">${escape(url)}</p>${button('Save QR image','qr-save','full')}${button('Share link','qr-share','secondary full')}${button('Wallet guide','wallet-guide','plain full')}</div></main></div>`;
    const host=this.querySelector('#qr-code');
    host.textContent='Loading QR code…';
    loadPwaScript('./qrcode.min.js').then(()=>{if(!host.isConnected)return;if(window.QRCode){host.textContent='';new window.QRCode(host,{text:url,width:240,height:240,correctLevel:window.QRCode.CorrectLevel.M});}else host.textContent='QR code could not be loaded. Share the link below instead.';}).catch(()=>{if(host.isConnected)host.textContent='QR code could not be loaded. Share the link below instead.';});
  }
  renderFriendQR() {
    this.innerHTML=`<div class="shell"><header class="toolbar"><h1>Friend request</h1></header><main class="content"><div class="content-inner"><h2 class="large-title">Add this account?</h2><p class="hint">Send a friend request to the account that shared this QR code.</p><p class="hint">Account ID: ${escape(this.state.pendingFriendID)}</p>${button('Send friend request','qr-add','full')}${button('Not now','qr-dismiss','secondary full')}</div></main></div>`;
  }
  renderWalletGuide() {
    const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','wallet-guide-close')}<h1>Wallet guide</h1></header><main class="content"><div class="content-inner"><h2 class="large-title">Keep your QR handy</h2><p class="hint">Your permanent add link works from Photos, a saved image, or another screen.</p><section class="card wallet-step"><h3>${ios?'Save to Photos':'Save the QR image'}</h3><p>${ios?'Tap Save QR image, then choose Save Image or Save to Photos in the share sheet. Open it from Photos when someone wants to add you.':'Tap Save QR image to download it, or use Share link to send your add link directly.'}</p></section><section class="card wallet-step"><h3>About Apple Wallet</h3><p>Wallet accepts signed passes issued by the app owner. Orbyte does not currently issue a Wallet pass, so the QR image cannot be added as a native Wallet card yet. Use Photos for now.</p></section><section class="card wallet-step"><h3>About Google Wallet</h3><p>Google Wallet also requires an issuer-created pass. Orbyte does not currently issue one. Keep the downloaded QR image in Photos or Files instead.</p></section>${button('Back to my QR','wallet-guide-close','secondary full')}</div></main></div>`;
  }
  renderMessageReport() {
    const message=this.state.messages.find(item=>item.id===this.state.reportMessageID);
    const categories=['Child safety','Hate speech','Spam','Hacks, cheats or phishing','Revealing private information','Scamming','Something else'];
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','report-close')}<h1>Report message</h1></header><main class="content"><div class="content-inner"><h2 class="large-title">Tell us what happened</h2><p class="hint">Orbyte’s Trust & Safety team will review this message and your reason.</p><article class="card feed-post"><strong>${escape(message?.display_name||message?.username||'Member')}</strong><p>${escape(message?.content||'Attachment or media message')}</p></article><form data-form="message-report"><div class="card channel-create"><label for="report-reason">Category</label><select id="report-reason" name="reason">${categories.map(item=>`<option>${escape(item)}</option>`).join('')}</select><label for="report-subcategory">What happened?</label><select id="report-subcategory" name="subcategory" required></select><label for="report-details">Additional details (optional)</label><textarea id="report-details" name="details" rows="4" maxlength="2000"></textarea></div><p class="error" role="alert">${escape(this.state.reportError||'')}</p><button class="button full">Submit report</button></form></div></main></div>`;
    this.updateReportSubcategories('Something else');
  }
  updateReportSubcategories(reason) {
    const choices={
      'Child safety':['This message may involve a minor or child safety concern','This message contains or promotes CSAM'],
      'Hate speech':['This message contains hateful content targeting protected traits'],
      'Spam':['Repeated or unwanted spam','Automating an account or abusing the Orbyte API'],
      'Hacks, cheats or phishing':['This message promotes malware, phishing, hacking or cheating'],
      'Revealing private information':['This message reveals private information or promotes doxxing'],
      'Scamming':['This message is scamming users','This message is promoting a scam'],
      'Something else':['Something else']
    };
    const select=this.querySelector('#report-subcategory');if(!select)return;
    select.innerHTML=(choices[reason]||choices['Something else']).map(item=>`<option>${escape(item)}</option>`).join('');
  }
  async loadReminders() {
    this.state.page='reminders';this.state.remindersLoading=true;this.state.remindersError='';this.render();
    try {const result=await request('/api/reminders');this.state.personalReminders=result.reminders||[];}
    catch(error){this.state.remindersError=error.message;}
    finally {this.state.remindersLoading=false;if(this.state.page==='reminders')this.render();}
  }
  renderReminders() {
    const s=this.state;
    const localDate=new Date(Date.now()+3600000-Date.now()%60000);const dateValue=new Date(localDate.getTime()-localDate.getTimezoneOffset()*60000).toISOString().slice(0,16);
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','reminders-close')}<h1>Reminders</h1></header><main class="content"><div class="content-inner"><h2 class="large-title">Your reminders</h2><p class="hint">Reminders are delivered to Saved Messages.</p><form data-form="reminder-create"><div class="card channel-create"><label for="reminder-text">Reminder</label><textarea id="reminder-text" name="text" rows="3" maxlength="1000" required placeholder="What should Orbyte remind you about?">${escape(s.reminderDraft||'')}</textarea><label for="reminder-time">When</label><input id="reminder-time" name="remind_at" type="datetime-local" min="${dateValue}" value="${dateValue}" required><button class="button full">Set reminder</button></div></form>${s.remindersLoading?'<p class="empty">Loading reminders…</p>':s.remindersError?`<p class="error">${escape(s.remindersError)}</p>`:`<div class="card">${(s.personalReminders||[]).map(reminder=>`<div class="row reminder-row"><span class="detail"><strong>${escape(reminder.text)}</strong><small>${escape(new Date(Number(reminder.remind_at)).toLocaleString())} · ${escape(reminder.status)}</small></span>${reminder.status==='pending'?`<button class="button plain" data-reminder-delete="${escape(reminder.id)}">Cancel</button>`:''}</div>`).join('')||'<p class="empty">No reminders yet.</p>'}</div>`}</div></main></div>`;
  }
  renderSavedSettings() {
    const s=this.state,settings=s.savedMessageSettings||{display_name:'Saved Messages',avatar_url:'/assets/icon.png'};
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','saved-settings-close')}<h1>Saved Messages</h1></header><main class="content"><div class="content-inner"><h2 class="large-title">Your private chat</h2><p class="hint">Messages and reminders here are private to your account.</p>${s.savedSettingsError?`<p class="error">${escape(s.savedSettingsError)}</p>`:''}${s.savedSettingsLoading?'<p class="empty">Loading your private chat…</p>':`<form data-form="saved-settings"><div class="card channel-create"><label for="saved-name">Saved Messages name</label><input id="saved-name" name="display_name" value="${escape(settings.display_name||'Saved Messages')}" maxlength="40" required><label for="saved-avatar">Change avatar · image up to 2 MB</label><input id="saved-avatar" name="avatar" type="file" accept="image/png,image/jpeg,image/webp,image/gif"></div><button class="button secondary full">Save</button></form>${button('Open Saved Messages','saved-open','full')}${button('Your reminders','reminders-open','plain full')}<h3>Private by design</h3><p class="hint">Only you can see your Saved Messages and reminders.</p>`}</div></main></div>`;
  }
  async loadMailbox() {
    const s=this.state;s.tab='email';s.mailboxLoading=true;this.render();
    try{s.mailbox=await request('/api/mailbox');s.mailboxError='';}
    catch(error){s.mailboxError=error.message;}
    finally{s.mailboxLoading=false;if(s.tab==='email')this.render();}
  }
  renderMailbox() {
    const s=this.state;
    if(s.page==='mail-compose'){
      this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','mailbox-close')}<h1>New email</h1></header><main class="content"><div class="content-inner"><p class="hint">Sending from ${escape(s.mailbox?.alias||'your Orbyte address')}</p><form data-form="mail-send"><div class="card channel-create"><label for="mail-to">To</label><input id="mail-to" name="to" type="email" autocomplete="email" value="${escape(s.mailTo||'')}" required><label for="mail-subject">Subject</label><input id="mail-subject" name="subject" maxlength="180" value="${escape(s.mailSubject||'')}" required><label for="mail-body">Message</label><textarea id="mail-body" name="body" rows="8" maxlength="12000" required>${escape(s.mailBody||'')}</textarea></div><p class="hint">Official emails are only kyrri@orbyte.fun and noreply@orbyte.fun. All other Orbyte addresses are user-created.</p><button class="button full" ${s.mailBusy?'disabled':''}>${s.mailBusy?'Sending…':'Send email'}</button>${s.mailError?`<p class="error">${escape(s.mailError)}</p>`:''}</form></div></main></div>`;return;
    }
    if(s.page==='mail-alias'){
      this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','mailbox-close')}<h1>Create email</h1></header><main class="content"><div class="content-inner"><h2 class="large-title">Choose your address</h2><p class="hint">Choose a unique address for your Orbyte inbox. User-created addresses are not official Orbyte support or security email.</p><form data-form="mail-alias"><div class="card channel-create"><label for="mail-alias-name">Email address</label><div class="row"><input id="mail-alias-name" name="address" minlength="2" maxlength="64" autocapitalize="none" autocomplete="off" value="${escape(s.mailAliasDraft||'')}" required placeholder="yourname"><strong>@orbyte.fun</strong></div></div><p class="hint">2–64 letters, numbers, dots, underscores or hyphens. Official addresses such as kyrri@orbyte.fun and noreply@orbyte.fun are reserved.</p>${s.mailError?`<p class="error">${escape(s.mailError)}</p>`:''}<button class="button full" ${s.mailBusy?'disabled':''}>${s.mailBusy?'Creating…':'Create address'}</button></form></div></main></div>`;return;
    }
    if(s.page==='mail-detail'){
      const m=s.mailMessage;this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','mailbox-close')}<h1>Email</h1></header><main class="content"><div class="content-inner"><h2 class="large-title">${escape(m?.subject||'Email')}</h2><p class="hint">From ${escape(m?.sender_address||'')} · To ${escape(m?.recipient_address||'')}</p><article class="card" style="white-space:pre-wrap">${escape(m?.body||'')}</article></div></main></div>`;return;
    }
    s.page='app';this.renderApp();
  }
  renderAccountSwitcher() {
    const s=this.state,accounts=s.savedAccounts||[];
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','account-switch-close')}<h1>Switch account</h1></header><main class="content"><div class="content-inner"><h2 class="large-title">Your accounts</h2><p class="hint">Saved sessions stay in this browser on this device.</p><div class="card">${accounts.map(account=>`<div class="row">${avatar(account)}<span class="detail"><strong>${escape(account.display_name||account.username||'Orbyte account')}</strong><small>@${escape(account.username||'')}</small>${account.id===s.me?.id?'<small class="hint">Current account</small>':''}</span>${account.id!==s.me?.id?`<button class="button plain" data-account-switch="${escape(account.id)}">Switch</button>`:''}<button class="button plain" data-account-forget="${escape(account.id)}">Remove</button></div>`).join('')||'<p class="empty">No saved accounts.</p>'}</div>${button('Add another account','account-add','full')}</div></main></div>`;
  }
  savedAccounts() { try {const value=JSON.parse(localStorage.getItem('orbyte.pwa.accounts')||'[]');return Array.isArray(value)?value.filter(item=>item&&item.id&&item.token):[];} catch{return [];} }
  startupSnapshotKey() {
    const account=this.savedAccounts().find(item=>item.token===session.token);
    return account?`${startupCachePrefix}${account.id}`:'';
  }
  restoreStartupSnapshot() {
    try {
      const key=this.startupSnapshotKey();if(!key)return false;
      const snapshot=JSON.parse(localStorage.getItem(key)||'null');
      if(!snapshot||Date.now()-Number(snapshot.saved_at||0)>7*86400000||!snapshot.me?.id)return false;
      Object.assign(this.state,snapshot.data,{page:'app',error:'',staleStartupCache:true});
      return true;
    } catch { return false; }
  }
  queueStartupSnapshot() {
    clearTimeout(this.startupSnapshotTimer);
    const key=this.startupSnapshotKey();if(!key)return;
    this.startupSnapshotTimer=setTimeout(()=>{
      const current=this.state;
      if(!session.token||current.me?.id!==key.slice(startupCachePrefix.length))return;
      const snapshotData={me:current.me,servers:current.servers||[],channels:current.channels||[],categories:current.categories||[],dms:current.dms||[],friends:current.friends||[],requests:current.requests||[],sentRequests:current.sentRequests||[],blockedUsers:current.blockedUsers||[],messageRequests:current.messageRequests||[]};
      try{localStorage.setItem(key,JSON.stringify({saved_at:Date.now(),data:snapshotData}));}catch{}
    },10000);
  }
  storeCurrentAccount() {
    const me=this.state.me,token=session.token;if(!me||!token)return;
    const accounts=this.savedAccounts().filter(item=>item.id!==me.id);accounts.unshift({id:me.id,username:me.username||'',display_name:me.display_name||me.username||'Orbyte account',avatar_url:me.avatar_url||'',token});
    localStorage.setItem('orbyte.pwa.accounts',JSON.stringify(accounts.slice(0,8)));this.state.savedAccounts=accounts.slice(0,8);
  }
  async switchSavedAccount(accountID) {
    const s=this.state,account=this.savedAccounts().find(item=>item.id===accountID);if(!account)return;
    const previousToken=session.token,snapshot={...s};session.token=account.token;s.page='loading';s.conversation=null;this.render();
    try {await this.bootstrap({onboarding:false});s.conversation=null;s.tab='servers';this.render();}
    catch(error){session.token=previousToken;Object.assign(s,snapshot);s.page='account-switch';this.render();this.toast(error.message);}
  }
  async loadSavedSettings() {
    const s=this.state;s.page='saved-settings';s.savedSettingsLoading=true;s.savedSettingsError='';this.render();
    try {const result=await request('/api/saved-messages');s.savedMessageSettings={display_name:result.display_name||'Saved Messages',avatar_url:result.avatar_url||'/assets/icon.png'};}
    catch(error){s.savedSettingsError=error.message;}
    finally{s.savedSettingsLoading=false;if(s.page==='saved-settings')this.render();}
  }
  async loadSurveyPrompt() {
    if(!this.state.me||this.state.me.account_status==='restricted')return;
    try {const result=await request('/api/surveys/prompt');this.state.availableSurvey=result.survey||null;if(this.state.page==='app'&&this.state.tab==='you')this.render();}
    catch(error){console.warn('Survey prompt could not be loaded',error);}
  }
  async loadFriendSuggestions() {
    try {const result=await request('/api/friends/suggestions');this.state.friendSuggestions=result.suggestions||result.users||[];if(this.state.page==='app'&&this.state.tab==='friends')this.render();}
    catch(error){this.state.friendSuggestionError=error.message;}
  }
  async dismissSurvey() {
    const s=this.state,survey=s.availableSurvey;
    if(survey)await request(`/api/surveys/${id(survey.id)}/dismiss`,{method:'POST',body:{days:7}});
    s.page='app';s.surveyError='';this.render();
  }
  renderSurvey() {
    const s=this.state,survey=s.availableSurvey;if(!survey){s.page='app';this.render();return;}
    const questions=(survey.questions||[]).map(question=>{const name=`answer:${escape(question.id)}`,required=question.required?'required':'';let control='';
      if(question.type==='short_text')control=`<input name="${name}" maxlength="1000" ${required}>`;
      else if(question.type==='long_text')control=`<textarea name="${name}" rows="4" maxlength="6000" ${required}></textarea>`;
      else if(question.type==='single_choice')control=(question.options||[]).map(option=>`<label class="onboarding-choice"><input type="radio" name="${name}" value="${escape(option)}" ${required}><span>${escape(option)}</span></label>`).join('');
      else if(question.type==='multiple_choice')control=(question.options||[]).map(option=>`<label class="onboarding-choice"><input type="checkbox" name="${name}" value="${escape(option)}"><span>${escape(option)}</span></label>`).join('');
      else if(question.type==='rating'){const min=Number(question.scale_min||1),max=Number(question.scale_max||5);control=`<select name="${name}" ${required}><option value="">Choose a rating</option>${Array.from({length:max-min+1},(_,i)=>min+i).map(value=>`<option value="${value}">${value}${value===min&&question.scale_min_label?` · ${escape(question.scale_min_label)}`:value===max&&question.scale_max_label?` · ${escape(question.scale_max_label)}`:''}</option>`).join('')}</select>`;}
      return `<fieldset class="card onboarding-card"><legend>${escape(question.question)}${question.required?' <span aria-label="required">*</span>':''}</legend>${control}</fieldset>`;
    }).join('');
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('Not now','survey-dismiss')}<h1>${escape(survey.prompt_title||'Share feedback')}</h1></header><main class="content"><div class="content-inner"><h2 class="large-title">${escape(survey.title)}</h2>${survey.description?`<p class="hint">${escape(survey.description)}</p>`:''}<p class="survey-privacy">${escape(survey.prompt_body||'Your responses are linked to your Orbyte account and can be viewed by Orbyte administrators with survey access.')}</p><form data-form="survey-response">${questions}<p class="error" role="alert">${escape(s.surveyError||'')}</p><button class="button full" ${s.surveySaving?'disabled':''}>${s.surveySaving?'Sending…':'Send feedback'}</button></form></div></main></div>`;
  }
  renderSurveyThanks() {
    this.innerHTML=`<main class="screen"><div class="screen-content"><div class="install-icon" aria-hidden="true">✓</div><h1 class="large-title">Thanks for helping improve Orbyte</h1><p class="hint">Your response has been saved.</p>${button('Done','survey-done','full')}</div></main>`;
  }
  async loadSafety() {
    const s=this.state;s.page='safety';s.safetyLoading=true;s.safetyError='';this.render();
    try {s.safetyData=await request('/api/safety');}
    catch(error){s.safetyError=error.message;}
    finally{s.safetyLoading=false;if(s.page==='safety')this.render();}
  }
  renderSafety() {
    const s=this.state,data=s.safetyData||{},account=data.account_safety||{},violations=data.violations||[],appeals=data.appeals||[];
    const level=Math.max(0,Math.min(4,Number(account.standing_level||0))),label=['All good','Limited','Very limited','At risk','Suspended'][level];
    const sections=[['Active violations',violations.filter(item=>item.bucket==='active'||(!item.bucket&&!['expired','overturned','reversed'].includes(item.status)))],['Expired violations',violations.filter(item=>item.bucket==='expired'||['expired','overturned','reversed'].includes(item.status))]];
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','safety-close')}<h1>Account standing</h1>${button('↻','safety-refresh')}</header><main class="content"><div class="content-inner">${s.safetyLoading?'<p class="empty">Loading account standing…</p>':s.safetyError?`<p class="error">${escape(s.safetyError)}</p>${button('Try again','safety-refresh','secondary full')}`:`<section class="card standing-card"><h2>Your account is ${escape(label.toLowerCase())}.</h2><p>${level===0?'Your account is in good standing.':'Active violations may affect what you can do until they expire.'}</p><div class="standing-steps">${['All good','Limited','Very limited','At risk','Suspended'].map((name,index)=>`<span class="${index===level?'current':''}">${name}</span>`).join('')}</div><small>Standing score · ${Number(account.standing_score||0)}</small></section>${sections.map(([title,items])=>`<h3>${title} · ${items.length}</h3><div class="card">${items.map(item=>{const appeal=item.appeal||appeals.find(a=>a.violation_id===item.id),canAppeal=!appeal&&!['expired','overturned','reversed'].includes(item.status);return `<article class="standing-violation"><strong>${escape(item.violation_type||'Account violation')}</strong><span class="hint">${escape(item.severity||item.action||'Notice')} · ${escape(item.status||'active')}</span><p>${escape(item.reason||'No additional details were provided.')}</p>${item.expires_at?`<small>Expires ${escape(new Date(Number(item.expires_at)).toLocaleString())}</small>`:''}${appeal?`<p class="hint">Appeal · ${escape(appeal.status)}${appeal.resolution?` — ${escape(appeal.resolution)}`:''}</p>`:canAppeal?`<form data-form="appeal" data-violation-id="${escape(item.id)}"><label>Appeal this decision (at least 20 characters)</label><textarea name="reason" minlength="20" maxlength="1500" required rows="3"></textarea><button class="button secondary">Continue to verification</button></form>`:''}</article>`;}).join('')||'<p class="empty">Nothing to show.</p>'}</div>`).join('')}<h3>Appeals</h3><div class="card">${appeals.map(appeal=>`<div class="row"><span class="detail"><strong>${escape(appeal.violation_type||'Appeal')} · ${escape(appeal.status)}</strong><small>${escape(appeal.resolution||new Date(Number(appeal.created_at||0)).toLocaleDateString())}</small></span></div>`).join('')||'<p class="empty">No appeals submitted.</p>'}</div><h3>Your reports</h3><div class="card">${(data.reports||[]).map(report=>`<div class="row"><span class="detail"><strong>${escape(report.target_type)} report · ${escape(report.status)}</strong><small>${escape(report.reason||'')}</small></span></div>`).join('')||'<p class="empty">No reports to show.</p>'}</div>`}</div></main></div>`;
  }
  async loadSupport() {
    const s=this.state;s.page='support';s.supportLoading=true;s.supportError='';s.supportSection=s.supportSection||'requests';this.render();
    const [sessionInfo,requests,articles]=await Promise.allSettled([request('/api/support/session'),request('/api/support/requests?scope=mine'),request('/api/public/support/articles?limit=60')]);
    s.supportActive=sessionInfo.status==='fulfilled'&&!!sessionInfo.value.support_active;
    s.supportRequests=requests.status==='fulfilled'?requests.value.requests||[]:[];
    s.supportArticles=articles.status==='fulfilled'?articles.value.articles||[]:[];
    if(requests.status==='rejected'&&articles.status==='rejected')s.supportError=requests.reason.message||articles.reason.message;
    s.supportLoading=false;if(s.page==='support')this.render();
  }
  renderSupport() {
    const s=this.state,articles=s.supportArticles||[],requests=s.supportRequests||[];
    const content=s.supportSection==='articles'?`<form data-form="support-search"><div class="card"><div class="row"><input name="query" aria-label="Search help articles" placeholder="Search help articles" value="${escape(s.supportQuery||'')}" maxlength="100"><button class="button plain">Search</button></div></div></form><div class="card">${articles.map(article=>`<button class="list-button" data-support-article="${escape(article.slug||article.id)}"><span class="detail"><strong>${escape(article.title)}</strong><small>${escape(article.summary||article.category||'Help article')}</small></span><span class="chevron">›</span></button>`).join('')||'<p class="empty">No published articles found.</p>'}</div>`:`${button('＋ New request','support-new','full')}<div class="card">${requests.map(item=>`<button class="list-button" data-support-request="${escape(item.id)}"><span class="detail"><strong>${escape(item.subject)}</strong><small>${escape(item.category)} · ${escape(item.status)} · ${item.updated_at?escape(new Date(Number(item.updated_at)).toLocaleDateString()):''}</small>${item.preview?`<small>${escape(item.preview)}</small>`:''}</span><span class="chevron">›</span></button>`).join('')||'<p class="empty">No support requests yet.</p>'}</div>`;
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','support-close')}<h1>Help & Support</h1>${button('↻','support-refresh')}</header><main class="content"><div class="content-inner"><div class="support-segments"><button class="${s.supportSection==='requests'?'active':''}" data-support-section="requests">My requests</button><button class="${s.supportSection==='articles'?'active':''}" data-support-section="articles">Help articles</button></div>${s.supportLoading?'<p class="empty">Loading support…</p>':s.supportError?`<p class="error">${escape(s.supportError)}</p>${button('Try again','support-refresh','secondary full')}`:content}${s.supportActive?'<p class="hint">Staff queue tools are available to authorized support staff.</p>':''}</div></main></div>`;
  }
  renderSupportNew() {
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','support-back')}<h1>New request</h1></header><main class="content"><div class="content-inner"><h2 class="large-title">How can we help?</h2><form data-form="support-create"><div class="card channel-create"><label for="support-subject">Subject</label><input id="support-subject" name="subject" minlength="3" maxlength="120" required><label for="support-category">Category</label><select id="support-category" name="category"><option value="account">Account</option><option value="technical">Technical</option><option value="billing">Billing</option><option value="safety">Safety</option><option value="other">Other</option></select><label for="support-message">Describe what you need</label><textarea id="support-message" name="message" minlength="1" maxlength="4000" rows="7" required></textarea><p class="hint">Replies will appear in this conversation. Please don’t include passwords or verification codes.</p><p class="error" role="alert">${escape(this.state.supportFormError||'')}</p><button class="button full" ${this.state.supportSaving?'disabled':''}>${this.state.supportSaving?'Sending…':'Send request'}</button></div></form></div></main></div>`;
  }
  async loadSupportRequest(requestID) {
    const s=this.state;s.page='support-detail';s.supportDetailLoading=true;s.supportDetailError='';s.supportDetail=null;this.render();
    try {s.supportDetail=await request(`/api/support/requests/${id(requestID)}`);}
    catch(error){s.supportDetailError=error.message;}
    finally{s.supportDetailLoading=false;if(s.page==='support-detail')this.render();}
  }
  renderSupportDetail() {
    const s=this.state,data=s.supportDetail||{},item=data.request,messages=data.messages||[];
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','support-back')}<h1>${escape(item?.subject||'Support request')}</h1></header><main class="content"><div class="content-inner">${s.supportDetailLoading?'<p class="empty">Loading conversation…</p>':s.supportDetailError?`<p class="error">${escape(s.supportDetailError)}</p>`:`<div class="support-request-meta"><span>${escape(item?.category||'')}</span><span>${escape(item?.status||'')}</span></div><div class="support-messages">${messages.map(message=>`<article class="card support-message ${message.is_staff?'staff':''}"><strong>${escape(message.author_display_name||message.author_username||'Orbyte Support')}</strong><small>${escape(new Date(Number(message.created_at||0)).toLocaleString())}</small><p>${escape(message.message)}</p></article>`).join('')||'<p class="empty">No messages yet.</p>'}</div>${item?.status!=='closed'?`<form data-form="support-reply"><div class="card channel-create"><label for="support-reply">Reply</label><textarea id="support-reply" name="message" rows="4" maxlength="4000" required></textarea><button class="button full" ${s.supportSaving?'disabled':''}>${s.supportSaving?'Sending…':'Send reply'}</button></div></form>`:'<p class="hint">This request is closed.</p>'}`}</div></main></div>`;
  }
  async loadSupportArticle(key) {
    const s=this.state;s.page='support-article';s.supportArticleLoading=true;s.supportArticleError='';s.supportArticle=null;this.render();
    try {const result=await request(`/api/public/support/articles/${id(key)}`);s.supportArticle=result.article;}
    catch(error){s.supportArticleError=error.message;}
    finally{s.supportArticleLoading=false;if(s.page==='support-article')this.render();}
  }
  renderSupportArticle() {
    const s=this.state,article=s.supportArticle;
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','support-back')}<h1>Help article</h1></header><main class="content"><div class="content-inner">${s.supportArticleLoading?'<p class="empty">Loading article…</p>':s.supportArticleError?`<p class="error">${escape(s.supportArticleError)}</p>`:`<article class="card support-article"><p class="eyebrow">${escape(article?.category||'Orbyte Help')}</p><h2 class="large-title">${escape(article?.title||'')}</h2>${article?.summary?`<p class="hint">${escape(article.summary)}</p>`:''}<div class="support-article-body">${escape(article?.markdown||'')}</div><small>Updated ${article?.updated_at?escape(new Date(Number(article.updated_at)).toLocaleDateString()):'recently'}</small></article>${button('Back to help articles','support-articles','secondary full')}`}</div></main></div>`;
  }
  renderGroupCreate() {
    const s=this.state;
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','group-create-close')}<h1>New group</h1></header><main class="content"><div class="content-inner"><h2 class="large-title">Start a group chat</h2><p class="hint">Choose 2–9 friends. You can rename the group after creating it.</p><form data-form="group-create"><div class="card channel-create"><label for="group-name">Group name (optional)</label><input id="group-name" name="name" maxlength="60" placeholder="Name this group"><fieldset><legend>Friends</legend>${(s.friends||[]).map(friend=>`<label class="onboarding-choice"><input type="checkbox" name="user_id" value="${escape(friend.user_id)}"><span>${avatar(friend)} ${escape(friend.display_name||friend.username)}</span></label>`).join('')||'<p class="empty">Add friends before making a group.</p>'}</fieldset><p class="error" role="alert">${escape(s.groupCreateError||'')}</p><button class="button full" ${s.groupCreating?'disabled':''}>${s.groupCreating?'Creating…':'Create group'}</button></div></form></div></main></div>`;
  }
  async loadRewards() {
    const s=this.state;
    s.page='rewards';s.rewardsLoading=true;s.rewardsError='';s.rewardsSection=s.rewardsSection||'overview';this.renderRewards();
    const results=await Promise.allSettled([
      request('/api/diamonds'),request('/api/cosmetics/catalog'),request('/api/cosmetics/me'),request('/api/quests'),request('/api/plus'),request('/api/plus-gifts/inventory')
    ]);
    if(s.page!=='rewards')return;
    s.rewardsWallet=results[0].status==='fulfilled'?results[0].value:null;
    s.rewardsCatalog=results[1].status==='fulfilled'?results[1].value.catalog||[]:[];
    s.rewardsCosmetics=results[2].status==='fulfilled'?results[2].value:null;
    s.rewardsQuests=results[3].status==='fulfilled'?results[3].value:null;
    s.rewardsPlus=results[4].status==='fulfilled'?results[4].value:null;
    s.rewardsGifts=results[5].status==='fulfilled'?results[5].value.gifts||[]:[];
    const failure=results.find(result=>result.status==='rejected');
    if(failure)s.rewardsError=failure.reason?.message||'Some rewards could not be loaded.';
    s.rewardsLoading=false;this.renderRewards();
  }
  renderRewards() {
    const s=this.state,section=s.rewardsSection||'overview',wallet=s.rewardsWallet||{},plus=s.rewardsPlus||{},subscription=plus.billing?.subscription,cosmetics=s.rewardsCosmetics||{},owned=new Set((cosmetics.owned||[]).map(item=>item.id)),loadout=cosmetics.loadout||{};
    const balance=Number(wallet.balance??cosmetics.balance??plus.diamond_balance??0).toLocaleString();
    const tabs=[['overview','Overview'],['shop','Shop'],['quests','Quests'],['plus','Plus'],['gifts','Gifts']];
    let content='';
    if(section==='overview')content=`<div class="card rewards-balance"><span>Diamond balance</span><strong>◆ ${balance}</strong><small>Use Diamonds for profile designs and Plus gifts.</small></div><div class="card">${wallet.daily_available?button('Claim today’s free Diamond','rewards-daily','secondary full'):'<p class="hint">Your daily Diamond has been claimed. Come back tomorrow.</p>'}${button('Browse the design shop','rewards-section-shop','plain full')}${button('View your quests','rewards-section-quests','plain full')}</div><div class="card rewards-plus-summary"><h3>Orbyte Plus</h3><p>${plus.plus?.active?'Your Plus membership is active.':'Support Orbyte and unlock extra benefits.'}</p>${button('See Plus benefits','rewards-section-plus','secondary full')}</div>`;
    else if(section==='shop') {
      const designs=(s.rewardsCatalog||[]).map(item=>{const isOwned=owned.has(item.id),active=loadout[`${item.type}_id`]===item.id;return `<article class="card reward-item">${item.image_url?`<img src="${escape(safeImageURL(item.image_url))}" alt="" loading="lazy">`:''}<div class="detail"><strong>${escape(item.name)}</strong><small>${escape(String(item.type||'design').replaceAll('_',' '))} · ${escape(item.creator_name||'Orbyte')}</small><p>${escape(item.description||'Profile design')}</p><small>${Number(item.price||0)} Diamonds</small></div>${isOwned?`<button class="button plain" data-cosmetic-equip="${escape(item.id)}" data-cosmetic-type="${escape(item.type)}" ${active?'disabled':''}>${active?'Equipped':'Equip'}</button>`:`<button class="button secondary" data-cosmetic-buy="${escape(item.id)}" data-cosmetic-name="${escape(item.name)}" data-cosmetic-price="${Number(item.price||0)}">${Number(item.price||0)?'Buy':'Unlock'}</button>`}</article>`;}).join('');
      const simpleItems=(wallet.catalog||[]).map(item=>{const has=(wallet.owned||[]).some(value=>value.id===item.id&&value.type===item.type);return `<article class="card reward-item">${item.image_url?`<img src="${escape(safeImageURL(item.image_url))}" alt="" loading="lazy">`:''}<div class="detail"><strong>${escape(item.name)}</strong><small>${escape(item.type==='decoration'?'Avatar frame':'Profile badge')}</small><small>${Number(item.price||0)} Diamonds</small></div>${has?(item.type==='decoration'?`<button class="button plain" data-diamond-equip="${escape(item.id)}" ${wallet.equipped_decoration===item.id?'disabled':''}>${wallet.equipped_decoration===item.id?'Equipped':'Equip frame'}</button>`:'<span class="hint">Owned</span>'):`<button class="button secondary" data-diamond-buy="${escape(item.id)}" data-diamond-type="${escape(item.type)}" data-diamond-name="${escape(item.name)}">Buy</button>`}</article>`;}).join('');
      content=`<h2 class="large-title">Profile designs</h2><p class="hint">Unlock a design with Diamonds, then equip it on your profile.</p>${designs||'<p class="empty">No creator designs are available right now.</p>'}<h2 class="large-title">Classic frames</h2>${simpleItems||'<p class="hint">No classic items are available right now.</p>'}`;
    } else if(section==='quests')content=`<h2 class="large-title">Quests</h2><p class="hint">Complete activities around Orbyte to earn Diamonds. Progress updates as the server records your activity.</p>${(s.rewardsQuests?.quests||[]).map(quest=>{const target=Math.max(1,Number(quest.target||1)),progress=Math.min(target,Number(quest.progress||0)),percent=Math.round(progress/target*100);return `<article class="card quest-card"><div class="row"><strong>${escape(quest.title)}</strong><span class="quest-reward">◆ ${Number(quest.reward||0)}</span></div><p>${escape(quest.description||'')}</p><div class="quest-progress"><span style="width:${percent}%"></span></div><small>${progress.toLocaleString()} / ${target.toLocaleString()} · ${Number(quest.completions||0)} completed${quest.repeat?' · repeatable':''}</small></article>`;}).join('')||'<p class="empty">No quests are available.</p>'}`;
    else if(section==='plus')content=`<h2 class="large-title">Orbyte Plus</h2><div class="card rewards-plus-summary"><strong>${plus.plus?.active?'Plus is active':'A little extra for Orbyte'}</strong><p>${escape(plus.headline||'Enjoy Orbyte? Support Orbyte and get extra benefits!')}</p>${plus.plus?.expires_at?`<small>Membership status: ${escape(new Date(Number(plus.plus.expires_at)).toLocaleDateString())}</small>`:''}${subscription?.active?`<p class="hint">${subscription.cancel_at_period_end?'Renewal is turned off. Your benefits continue through the current billing period.':'Your Plus membership renews automatically.'}</p>${button(subscription.cancel_at_period_end?'Resume renewal':'Cancel renewal',subscription.cancel_at_period_end?'plus-subscription-resume':'plus-subscription-cancel',subscription.cancel_at_period_end?'secondary full':'plain full')}`:''}</div><div class="card">${(plus.perks||[]).map(perk=>`<div class="row"><span>✓</span><span>${escape(perk)}</span></div>`).join('')||'<p class="hint">Plus benefits are loading from your account.</p>'}</div>${plus.diamond_week?.available?button(`Get 7 days for ${Number(plus.diamond_week.cost||0)} Diamonds`,'plus-diamond-week','secondary full'):''}${plus.plus?.active?'<p class="hint">Changes to a paid subscription take effect at the end of its billing period.</p>':`<p class="hint">Checkout opens on Whop. You review the plan and price there before payment.</p>${button('Continue to monthly checkout','plus-checkout-monthly','full')}${button('Continue to yearly checkout','plus-checkout-yearly','secondary full')}`}`;
    else content=`<h2 class="large-title">Plus gifts</h2><p class="hint">Gifts you have created are listed here.</p><div class="card">${(s.rewardsGifts||[]).map(gift=>`<div class="row reward-gift"><span class="detail"><strong>${escape(gift.duration_label||'Plus gift')}</strong><small>${gift.available?'Ready to share':gift.redeemed?'Redeemed':'Revoked'}${gift.message?` · ${escape(gift.message)}`:''}</small><small>${escape(gift.url)}</small></span>${gift.available?`<button class="button plain" data-gift-copy="${escape(gift.url)}">Copy</button><button class="button plain" data-gift-edit-code="${escape(gift.code)}" data-gift-message="${escape(gift.message||'')}">Edit note</button><button class="button plain" data-gift-revoke="${escape(gift.code)}">Revoke</button>`:''}</div>`).join('')||'<p class="empty">No Plus gifts yet.</p>'}</div>${wallet.plus_week?.gift_available?button(`Create a 7-day Plus gift · ${Number(wallet.plus_week.cost||0)} Diamonds`,'plus-diamond-week-gift','secondary full'):''}<p class="hint">Create a gift to copy and share its private redemption link.</p><h3>Gift Diamonds</h3><form data-form="diamond-gift"><div class="card channel-create"><label for="diamond-recipient">Friend username</label><input id="diamond-recipient" name="username" autocomplete="off" required><label for="diamond-amount">Amount</label><input id="diamond-amount" name="amount" type="number" min="1" max="10000" required><label for="diamond-note">Note (optional)</label><input id="diamond-note" name="note" maxlength="160"><button class="button full">Send gift</button></div></form>`;
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','rewards-close')}<h1>Orbyte Rewards</h1>${button('↻','rewards-refresh')}</header><main class="content"><div class="content-inner"><div class="rewards-balance-mini">◆ ${balance} Diamonds</div><div class="support-segments rewards-tabs">${tabs.map(([key,label])=>`<button class="${section===key?'active':''}" data-rewards-section="${key}">${label}</button>`).join('')}</div>${s.rewardsLoading?'<p class="empty">Loading your rewards…</p>':''}${s.rewardsError?`<p class="error" role="alert">${escape(s.rewardsError)}</p>`:''}${s.rewardsLoading?'':content}</div></main></div>`;
  }
  async loadPlusGift(code) {const s=this.state;if(!/^[A-Za-z0-9_-]{1,128}$/.test(String(code||'')))throw new Error('This Plus gift link is invalid.');s.plusGiftCode=String(code);s.plusGiftLoading=true;s.plusGiftError='';s.plusGift=null;s.page='plus-gift';this.render();try{const result=await request(s.me?`/api/plus-gifts/${id(code)}`:`/api/plus-gifts/${id(code)}/preview`);s.plusGift=result.gift;}catch(error){s.plusGiftError=error.message;}finally{s.plusGiftLoading=false;if(s.page==='plus-gift')this.render();}}
  renderPlusGift() {const s=this.state,gift=s.plusGift;this.innerHTML=`<main class="screen"><div class="screen-content"><button class="button plain" data-action="gift-close">‹ Back to Orbyte</button><div class="card plus-gift-card"><div class="gift-mark">✦</div><p class="eyebrow">A gift from ${escape(gift?.giver?.name||'someone on Orbyte')}</p><h1 class="large-title">${escape(gift?.duration_label||'Orbyte Plus')}</h1><p class="hint">${gift?.message?escape(gift.message):'A little extra time to enjoy Orbyte.'}</p>${s.plusGiftLoading?'<p class="empty">Checking this gift…</p>':s.plusGiftError?`<p class="error" role="alert">${escape(s.plusGiftError)}</p>${button('Try again','gift-retry','secondary full')}`:gift?.available?s.me?button('Redeem Plus gift','gift-redeem','full'):button('Sign in to redeem','gift-login','full'):gift?.redeemed_by_you?'<p class="hint">You already redeemed this gift.</p>':'<p class="hint">This gift is no longer available.</p>'}</div>${!s.me?'<p class="hint">Sign in or create an account to redeem this gift.</p>':''}</div></main>`;}
  async loadAdminLogs({before=0,append=false,event=this.state.adminLogEvent||''}={}) {const s=this.state;if(!['owner','admin'].includes(s.me?.role))throw new Error('Administrator access required.');s.page='admin-logs';s.adminLogsLoading=true;s.adminLogsError='';s.adminLogEvent=event;this.renderAdminLogs();if(s.me?.role==='owner'&&s.christmasPlusStatus===undefined&&!s.christmasPlusLoading)this.loadChristmasPlusStatus();try{const params=new URLSearchParams({limit:'100'});if(before)params.set('before',String(before));if(event.trim())params.set('event',event.trim().slice(0,80));const result=await request(`/api/admin/activity-logs?${params}`);if(s.page!=='admin-logs')return;s.adminLogs=append?[...(s.adminLogs||[]),...(result.logs||[])]:result.logs||[];s.adminLogsNextBefore=result.next_before||null;}catch(error){s.adminLogsError=error.message;}finally{s.adminLogsLoading=false;if(s.page==='admin-logs')this.renderAdminLogs();}}
  async loadChristmasPlusStatus(){const s=this.state;s.christmasPlusLoading=true;s.christmasPlusError='';this.renderAdminLogs();try{s.christmasPlusStatus=await request('/api/admin/plus-christmas-2026');}catch(error){s.christmasPlusError=error.message;}finally{s.christmasPlusLoading=false;if(s.page==='admin-logs')this.renderAdminLogs();}}
  async runChristmasPlusCampaign(){const s=this.state,status=s.christmasPlusStatus||{},count=Number(status.credit_remaining_count||status.eligible_count||0),emails=Number(status.started?status.email_pending_count:status.email_eligible_count)||0;if(!confirm(`${status.started?'Retry delivery of the Christmas Plus email':'Add 30 days of Plus credits'} for ${status.started?Number(status.credit_granted_count||0):count} accounts and email ${emails} verified accounts? This campaign can only grant the credits once.`))return;s.christmasPlusLoading=true;s.christmasPlusError='';this.renderAdminLogs();try{const result=await request('/api/admin/plus-christmas-2026',{method:'POST',body:{confirmation:'ORBYTE_CHRISTMAS_2026'}});s.christmasPlusStatus=result.status;this.toast('The Plus credits are recorded. Email delivery has started.');}catch(error){s.christmasPlusError=error.message;}finally{s.christmasPlusLoading=false;if(s.page==='admin-logs')this.renderAdminLogs();}}
  renderAdminLogs() {const s=this.state,logs=s.adminLogs||[],gift=s.christmasPlusStatus;const holidayGift=s.me?.role==='owner'?`<section class="christmas-campaign card"><div class="campaign-heading"><div><p class="eyebrow">Seasonal campaign</p><h3>One month of Plus</h3></div><span class="campaign-mark" aria-hidden="true">✦</span></div><p class="hint">Add 30 days of Plus time credits for each active account, including current members. Send a note to verified email addresses.</p>${s.christmasPlusLoading?'<p class="hint">Loading campaign status…</p>':gift?`<div class="campaign-counts"><span><strong>${Number(gift.started?gift.credit_granted_count:gift.credit_remaining_count).toLocaleString()}</strong>${gift.started?'credited':'accounts to receive credits'}</span><span><strong>${Number(gift.started?gift.email_pending_count:gift.email_eligible_count).toLocaleString()}</strong>${gift.started?'emails pending':'verified email addresses'}</span></div>${gift.started?`<p class="hint">Credits are recorded. ${Number(gift.email_sent_count||0).toLocaleString()} emails have been accepted by the mail provider.</p>`:''}`:'<p class="hint">Campaign status is not available.</p>'}${s.christmasPlusError?`<p class="error" role="alert">${escape(s.christmasPlusError)}</p>`:''}<div class="campaign-actions">${gift&&(Number(gift.credit_remaining_count||0)>0||Number(gift.email_pending_count||0)>0)?`<button class="button" data-action="christmas-plus-run" ${s.christmasPlusLoading?'disabled':''}>${gift.started?'Retry pending email':'Grant credits and send email'}</button>`:''}<button class="button plain" data-action="christmas-plus-refresh" ${s.christmasPlusLoading?'disabled':''}>Refresh</button></div></section>`:'';this.innerHTML=`<div class="shell admin-shell"><header class="toolbar">${button('‹ Back','admin-logs-close')}<h1>Administration</h1>${button('↻','admin-logs-reload')}</header><main class="content"><div class="content-inner">${holidayGift}<p class="eyebrow admin-eyebrow">Audit</p><h2 class="large-title">Activity</h2><p class="hint">A record of account, message, server, and administrator actions.</p><div class="admin-summary card"><strong>${logs.length.toLocaleString()}</strong><span>events loaded${s.adminLogEvent?` · filtered by ${escape(s.adminLogEvent)}`:''}</span></div><form data-form="admin-log-filter"><div class="card admin-filter"><label for="admin-log-event">Filter by event</label><div class="row"><input id="admin-log-event" name="event" maxlength="80" value="${escape(s.adminLogEvent||'')}" placeholder="For example, account ban"><button class="button plain">Apply</button></div></div></form>${s.adminLogsError?`<p class="error" role="alert">${escape(s.adminLogsError)}</p>`:''}${s.adminLogsLoading&&!logs.length?'<p class="empty">Loading activity…</p>':''}<div class="admin-log-list">${logs.map(log=>{let details='';try{details=JSON.stringify(log.details||{},null,2)}catch{}return `<article class="card admin-log-item"><div class="admin-log-heading"><strong>${escape(log.event||'Activity')}</strong><time>${escape(new Date(Number(log.created_at||0)).toLocaleString())}</time></div><p>${escape(log.actor_display_name||log.actor_username||'System')}${log.account_username?` <span aria-hidden="true">→</span> @${escape(log.account_username)}`:''}</p>${log.server_name?`<small>Server · ${escape(log.server_name)}</small>`:''}${log.channel_name?`<small>Channel · ${escape(log.channel_name)}</small>`:''}${details&&details!=='{}'?`<details><summary>View event details</summary><pre>${escape(details)}</pre></details>`:''}</article>`}).join('')||(!s.adminLogsLoading?'<p class="empty">No activity matches this filter.</p>':'')}</div>${s.adminLogsNextBefore?button(s.adminLogsLoading?'Loading…':'Load older activity','admin-logs-more','secondary full'):''}</div></main></div>`;}
  renderMapPlaces() {
    const s=this.state;
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','map-places-close')}<h1>Places</h1></header><main class="content"><div class="content-inner"><h2 class="large-title">Find a place</h2><p class="hint">Search OpenStreetMap and see places your Orbyte friends have suggested nearby.</p><form data-form="map-place-search"><div class="card"><div class="row"><input name="query" aria-label="Search places" placeholder="Search a city or place" maxlength="120" value="${escape(s.mapPlaceQuery||'')}" required><button class="button plain">Search</button></div></div></form>${s.mapPlaceSearchLoading?'<p class="empty">Searching places…</p>':s.mapPlaceSearchError?`<p class="error">${escape(s.mapPlaceSearchError)}</p>`:`<div class="card">${(s.mapPlaceResults||[]).map(place=>`<button class="list-button" data-map-place="${escape(place.place_id)}">${place.image_url?`<img class="map-place-thumb" src="${escape(safeImageURL(place.image_url))}" alt="" loading="lazy">`:'<span class="avatar">⌖</span>'}<span class="detail"><strong>${escape(place.name)}</strong><small>${escape(place.address||[place.category,place.type].filter(Boolean).join(' · '))}</small></span><span class="chevron">›</span></button>`).join('')||'<p class="empty">Search for a place to get started.</p>'}</div>`}</div></main></div>`;
  }
  async searchMapPlaces(query) {
    const s=this.state;s.mapPlaceQuery=query;s.mapPlaceSearchLoading=true;s.mapPlaceSearchError='';s.mapPlaceResults=[];this.renderMapPlaces();
    try {const result=await request(`/api/map/places/search?${new URLSearchParams({q:query})}`);s.mapPlaceResults=result.places||[];}
    catch(error){s.mapPlaceSearchError=error.message;}
    finally{s.mapPlaceSearchLoading=false;if(s.page==='map-places')this.renderMapPlaces();}
  }
  async loadMapPlace(place) {
    const s=this.state;s.selectedMapPlace=place;s.mapPlacePhotos=[];s.mapPlaceNearbySuggestion=null;s.mapPlaceDetailError='';s.page='map-place';this.renderMapPlace();
    const [photos,suggestions]=await Promise.allSettled([request(`/api/map/places/${id(place.place_id)}/photos`),request(`/api/map/suggestions?${new URLSearchParams({lat:String(place.lat),lng:String(place.lng)})}`)]);
    s.mapPlacePhotos=photos.status==='fulfilled'?photos.value.photos||[]:[];
    s.mapPlaceNearbySuggestion=suggestions.status==='fulfilled'?(suggestions.value.suggestions||[]).find(item=>item.place_id===place.place_id)||null:null;
    if(photos.status==='rejected'&&suggestions.status==='rejected')s.mapPlaceDetailError=photos.reason.message;
    if(s.page==='map-place')this.renderMapPlace();
  }
  renderMapPlace() {
    const s=this.state,place=s.selectedMapPlace;if(!place){s.page='map-places';this.renderMapPlaces();return;}
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','map-place-close')}<h1>${escape(place.name)}</h1></header><main class="content"><div class="content-inner"><h2 class="large-title">${escape(place.name)}</h2><p class="hint">${escape(place.address||'Place on OpenStreetMap')}</p>${place.image_url?`<img class="map-place-hero" src="${escape(safeImageURL(place.image_url))}" alt="${escape(place.name)}">`:''}<div class="card"><div class="row"><span>${Number(s.mapPlaceNearbySuggestion?.suggested_count||0)} suggestions nearby</span><span>${Number(s.mapPlaceNearbySuggestion?.friends_visited||0)} friends been here</span></div></div>${s.mapPlaceDetailError?`<p class="error">${escape(s.mapPlaceDetailError)}</p>`:''}${button('Suggest this place','map-place-suggest','secondary full')}${button('I’ve been here','map-place-visited','plain full')}<h3>Community photos</h3><div class="map-place-photos">${(s.mapPlacePhotos||[]).map(photo=>`<a href="${escape(safeImageURL(photo.photo_url))}" target="_blank" rel="noopener"><img src="${escape(safeImageURL(photo.photo_url))}" alt="Photo shared by ${escape(photo.display_name||'an Orbyte user')}" loading="lazy"></a>`).join('')||'<p class="empty">No photos here yet.</p>'}</div><form data-form="map-place-photo"><div class="card channel-create"><label for="map-place-photo">Add a photo · JPG, PNG or WebP · up to 8 MB</label><input id="map-place-photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp" required><button class="button full">Upload photo</button></div></form></div></main></div>`;
  }
  async loadSupportArticles(query='') {
    const s=this.state;s.supportQuery=query;s.supportLoading=true;s.supportError='';this.render();
    try {const result=await request(`/api/public/support/articles?${new URLSearchParams({limit:'60',q:query})}`);s.supportArticles=result.articles||[];s.supportSection='articles';}
    catch(error){s.supportError=error.message;this.toast(error.message);}
    finally{s.supportLoading=false;if(s.page==='support')this.render();}
  }
  renderUserProfile() {
    const user=this.state.viewedProfile;if(!user){this.state.page='app';this.render();return;}
    const color1=/^#[\da-f]{6}$/i.test(user.banner_color_1||'')?user.banner_color_1:'#5965f2',color2=/^#[\da-f]{6}$/i.test(user.banner_color_2||'')?user.banner_color_2:'#202438';
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','user-profile-close')}<h1>Profile</h1></header><main class="content"><div class="content-inner"><section class="card profile-card"><div class="profile-banner" style="background:linear-gradient(${Math.max(0,Math.min(360,Number(user.profile_gradient_angle||135)))}deg,${color1},${color2})"></div>${avatar(user)}<h2>${escape(user.display_name||user.username)}</h2><p class="hint">@${escape(user.username)}${user.discriminator?` · ${escape(user.discriminator)}`:''}</p>${user.about?`<p>${escape(user.about)}</p>`:''}${user.presence_status?`<p class="hint">${escape(user.presence_status)}</p>`:''}${user.profile_links?.length?`<div class="profile-links">${user.profile_links.map(link=>`<a href="${escape(link.url)}" target="_blank" rel="noopener noreferrer">${escape(link.display_text||link.label||link.url)}</a>`).join('')}</div>`:''}${user.mutual_servers?.length?`<h3>Mutual servers</h3><p class="hint">${user.mutual_servers.map(server=>escape(server.name)).join(' · ')}</p>`:''}</section><div class="card">${button('Message','user-profile-message','full')}${button(this.state.viewedProfileBlocked?'Unblock':'Block','user-profile-block','secondary full')}${button('Report profile','user-profile-report','plain full')}</div></div></main></div>`;
  }
  async loadUserProfile(userID) {
    const s=this.state;if(!userID)return;
    s.page='user-profile';s.viewedProfileLoading=true;s.viewedProfileError='';s.viewedProfileBlocked=(s.blockedUsers||[]).some(item=>item.user_id===userID);s.viewedProfile=null;this.render();
    try {const result=await request(`/api/users/${id(userID)}/profile`);s.viewedProfile=result.user||result.profile||result;}
    catch(error){s.viewedProfileError=error.message;this.toast(error.message);s.page='app';this.render();return;}
    finally {s.viewedProfileLoading=false;if(s.page==='user-profile'){if(!s.viewedProfile&&s.viewedProfileError)this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','user-profile-close')}<h1>Profile</h1></header><main class="content"><p class="error">${escape(s.viewedProfileError)}</p></main></div>`;else this.render();}}
  }
  renderNotifications() {
    const status=notificationStatus(this.state.me.id);
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','notifications-close')}<h1>Notifications</h1></header><main class="content"><div class="content-inner"><h2 class="large-title">Notifications</h2><p class="hint">Get Orbyte alerts on this device when the app is closed.</p><div class="card"><div class="row">${status.registered?'Connected to this account':'Not connected'}</div><div class="row hint">Browser permission: ${escape(status.permission)}</div></div>${status.needsInstall?`<p class="hint">On iPhone or iPad, add Orbyte to your Home Screen and open it there first.</p>${button('Installation instructions','install','secondary full')}`:!status.supported?'<p class="hint">This browser does not support web notifications.</p>':status.registered?button('Disconnect this device','notifications-disable','secondary full'):button('Enable notifications','notifications-enable','full')}</div></main></div>`;
  }
  renderDiscovery() {
    const s=this.state;
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','discovery-close')}<h1>Explore servers</h1></header><main class="content"><div class="content-inner"><h2 class="large-title">Explore servers</h2><form data-form="discovery-search"><div class="card"><div class="row"><input name="query" aria-label="Search servers" placeholder="Search public servers" maxlength="80" value="${escape(s.discoveryQuery||'')}"><button class="button plain">Search</button></div></div></form>${s.discoveryLoading?'<p class="empty">Loading servers…</p>':s.discoveryError?`<p class="error">${escape(s.discoveryError)}</p>${button('Try again','discovery-open','secondary')}`:`<div class="card">${(s.discovery||[]).map(server=>`<button class="list-button" data-discover-server="${escape(server.id)}">${avatar(server)}<span class="detail"><strong>${escape(server.name)}${server.verified?' ✓':''}</strong><small>${escape(server.description||`${Number(server.member_count||0)} members`)}</small></span><span class="chevron">›</span></button>`).join('')||'<p class="empty">No servers found.</p>'}</div>`}</div></main></div>`;
  }
  renderDiscoveryDetail() {
    const server=this.state.discoverySelected;
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','discovery-back')}<h1>Server</h1></header><main class="content"><div class="content-inner"><div class="discovery-hero">${avatar(server)}<h2>${escape(server.name)}${server.verified?' ✓':''}</h2><p class="hint">${Number(server.member_count||0).toLocaleString()} members</p><p>${escape(server.description||'A public Orbyte server.')}</p></div><p class="error" role="alert">${escape(this.state.error)}</p>${button(server.joined?'Open server':'Join server','discovery-join','full')}</div></main></div>`;
  }
  renderServerOnboarding() {
    const s = this.state, info = s.onboardingInfo, server = s.servers.find(item => item.id === s.onboardingServerID);
    if (!info || !server) { s.page = 'app'; this.render(); return; }
    this.innerHTML = `<div class="shell"><header class="toolbar"><h1>Welcome</h1></header><main class="content"><div class="content-inner"><section class="onboarding-intro"><p class="eyebrow">${escape(server.name)}</p><h2 class="large-title">${escape(info.welcome_title || 'Welcome!')}</h2>${info.welcome_message ? `<p>${escape(info.welcome_message)}</p>` : ''}</section>${info.rules_text ? `<section class="card onboarding-card"><h3>Server rules</h3><p class="onboarding-rules">${escape(info.rules_text)}</p></section>` : ''}<form data-form="server-onboarding">${(info.questions || []).map(question => `<fieldset class="card onboarding-card" data-question="${escape(question.id)}"><legend>${escape(question.prompt)}${question.required ? ' <span aria-label="required">*</span>' : ''}</legend>${(question.options || []).map(option => `<label class="onboarding-choice"><input type="checkbox" name="question:${escape(question.id)}" value="${escape(option.id)}"><span>${escape([option.emoji, option.label].filter(Boolean).join(' '))}</span></label>`).join('')}</fieldset>`).join('')}<p class="error onboarding-error" role="alert">${escape(s.onboardingError || '')}</p><button class="button full" ${s.onboardingSaving ? 'disabled' : ''}>${s.onboardingSaving ? 'Saving choices…' : 'Continue'}</button></form></div></main></div>`;
  }
  renderForum() {
    const s=this.state,c=s.activeChannel,access=s.channelAccess||{};
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','channel-close')}<h1>${escape(c.name)}</h1></header><main class="content"><div class="content-inner"><h2 class="large-title">Discussions</h2>${s.channelError?`<p class="error">${escape(s.channelError)}</p>${button('Try again','channel-reload','secondary')}`:`${access.send_messages?`<details class="card channel-create"><summary>New discussion</summary><form data-form="forum-create"><label for="forum-title">Title</label><input id="forum-title" name="title" maxlength="100" minlength="2" required><label for="forum-content">Message</label><textarea id="forum-content" name="content" rows="5" maxlength="4000" required></textarea><button class="button full">Post discussion</button></form></details>`:''}<div class="card">${(s.forumPosts||[]).map(post=>`<button class="list-button forum-row" data-forum-post="${escape(post.id)}"><span class="detail"><strong>${escape(post.title)}</strong><small>${escape(post.display_name||post.username)} · ${Number(post.reply_count||0)} replies</small><span class="forum-excerpt">${escape(post.content||'')}</span></span><span class="chevron">›</span></button>`).join('')||'<p class="empty">No discussions yet.</p>'}</div>`}</div></main></div>`;
  }
  renderForumPost() {
    const s=this.state,post=s.forumPost,access=s.channelAccess||{};
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','forum-back')}<h1>${escape(s.activeChannel?.name||'Discussion')}</h1></header><main class="content"><div class="content-inner">${s.channelError?`<p class="error">${escape(s.channelError)}</p>${button('Try again','forum-reload','secondary')}`:post?`<article class="card forum-detail"><h2>${escape(post.title)}</h2><p class="hint">${escape(post.display_name||post.username||'Member')}</p><p>${escape(post.content||'')}</p>${post.author_id===s.me?.id||access.manage_channels?button('Delete discussion','forum-delete','danger'):''}</article><h3>Replies</h3><div class="card">${(s.forumReplies||[]).map(reply=>`<div class="row forum-reply"><div><strong>${escape(reply.display_name||reply.username||'Member')}</strong><p>${escape(reply.content)}</p></div></div>`).join('')||'<p class="empty">No replies yet.</p>'}</div>${!post.locked&&access.send_messages?`<form data-form="forum-reply"><div class="card"><div class="row"><textarea name="content" aria-label="Reply" maxlength="2000" rows="3" required placeholder="Write a reply"></textarea></div></div><button class="button full">Reply</button></form>`:post.locked?'<p class="hint">This discussion is locked.</p>':''}`:'<p class="empty">Loading discussion…</p>'}</div></main></div>`;
  }
  renderCalendar() {
    const s=this.state,c=s.activeChannel;
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','channel-close')}<h1>${escape(c.name)}</h1></header><main class="content"><div class="content-inner"><h2 class="large-title">Calendar</h2>${s.channelError?`<p class="error">${escape(s.channelError)}</p>${button('Try again','channel-reload','secondary')}`:`${s.calendarCanCreate?`<details class="card channel-create"><summary>New event</summary><form data-form="calendar-create"><label for="event-title">Title</label><input id="event-title" name="title" maxlength="100" minlength="2" required><label for="event-start">Starts</label><input id="event-start" name="starts_at" type="datetime-local" required><label for="event-end">Ends (optional)</label><input id="event-end" name="ends_at" type="datetime-local"><label for="event-description">Description</label><textarea id="event-description" name="description" maxlength="2000" rows="4"></textarea><button class="button full">Create event</button></form></details>`:''}<div class="card">${(s.calendarEvents||[]).map(item=>`<article class="calendar-event"><p class="eyebrow">${escape(eventDate(item.starts_at).toLocaleString())}</p><h3>${escape(item.title)}</h3>${item.description?`<p>${escape(item.description)}</p>`:''}${item.ends_at?`<p class="hint">Ends ${escape(eventDate(item.ends_at).toLocaleString())}</p>`:''}${item.creator_id===s.me?.id?`<button class="button plain" data-event-delete="${escape(item.id)}">Delete</button>`:''}</article>`).join('')||'<p class="empty">No events in this period.</p>'}</div>`}</div></main></div>`;
  }
  feedMedia(item) {
    const url=safeImageURL(item.media_url);
    if(!url)return '';
    return String(item.media_type||'').startsWith('video')?`<video class="feed-media" src="${escape(url)}" controls playsinline preload="metadata"></video>`:`<img class="feed-media" src="${escape(url)}" alt="${escape(item.caption||'Post image')}" loading="lazy">`;
  }
  renderStory() {
    const s=this.state,story=s.activeStory;
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','story-close')}<h1>Story</h1></header><main class="content"><div class="content-inner">${story?`<div class="story-view"><div class="row">${avatar(story)}<strong>${escape(story.display_name||story.username||'Member')}</strong></div>${this.feedMedia(story)}${story.caption?`<p>${escape(story.caption)}</p>`:''}${story.user_id===s.me?.id?button('Delete story','story-delete','danger'):''}</div>`:'<p class="empty">This story is unavailable.</p>'}</div></main></div>`;
  }
  renderPostDetail() {
    const s=this.state,post=s.activePost;
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','post-close')}<h1>Post</h1></header><main class="content"><div class="content-inner">${s.postError?`<p class="error">${escape(s.postError)}</p>${button('Try again','post-reload','secondary')}`:post?`<article class="card feed-post"><div class="row">${avatar(post)}<strong>${escape(post.display_name||post.username||'Member')}</strong></div>${post.content?`<p>${escape(post.content)}</p>`:''}${this.feedMedia(post)}<div class="feed-actions">${button(`${s.postEngagement?.viewer_liked?'♥':'♡'} ${Number(s.postEngagement?.like_count||0)}`,'post-like','plain')}${post.user_id===s.me?.id?button('Delete post','post-delete','plain'):''}</div></article><h3>Comments · ${Number(s.postEngagement?.comment_count||0)}</h3><div class="card">${(s.postComments||[]).map(comment=>`<div class="row forum-reply">${avatar(comment)}<div><strong>${escape(comment.display_name||comment.username||'Member')}</strong><p>${escape(comment.content)}</p></div></div>`).join('')||'<p class="empty">No comments yet.</p>'}</div><form data-form="post-comment"><div class="card"><div class="row"><textarea name="content" aria-label="Comment" placeholder="Write a comment" rows="3" maxlength="500" required></textarea></div></div><button class="button full">Comment</button></form>`:'<p class="empty">Loading post…</p>'}</div></main></div>`;
  }
  renderFeedSources() {
    const s=this.state;
    const rows=(items,type)=>items.map(item=>`<div class="row"><div class="detail"><strong>${escape(item.name)}</strong>${type==='channel'?`<small class="hint">${escape(item.server_name||'Server')}</small>`:''}</div><button class="button plain" data-follow-type="${type}" data-follow-id="${escape(item.id)}">${item.followed?'Following':'Follow'}</button></div>`).join('');
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','feed-sources-close')}<h1>Feed sources</h1></header><main class="content"><div class="content-inner"><h2 class="large-title">Choose what appears</h2><p class="hint">Follow servers and channels to see their public updates in your feed.</p>${s.sourcesError?`<p class="error">${escape(s.sourcesError)}</p>${button('Try again','feed-sources-open','secondary')}`:`<h3>Servers</h3><div class="card">${rows(s.feedSources?.servers||[],'server')||'<p class="empty">No servers available.</p>'}</div><h3>Channels</h3><div class="card">${rows(s.feedSources?.channels||[],'channel')||'<p class="empty">No channels available.</p>'}</div>`}</div></main></div>`;
  }
  renderServerSettings() {
    const s=this.state,server=s.servers.find(item=>item.id===s.serverSettingsID),caps=s.serverCapabilities||{};
    if(!server){s.page='app';this.render();return;}
    const owner=server.owner_id===s.me?.id,manage=owner||caps.can_manage_server,channels=owner||caps.can_manage_channels,invite=owner||caps.can_create_invite;
    const serverChannels=s.channels.filter(item=>item.server_id===server.id&&!['map','location'].includes(String(item.channel_kind||item.type||item.kind||'').toLowerCase()));
    const serverCategories=(s.categories||[]).filter(item=>item.server_id===server.id);
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','server-settings-close')}<h1>Server settings</h1></header><main class="content"><div class="content-inner"><div class="row server-settings-hero">${avatar(server)}<div><h2>${escape(server.name)}</h2><p class="hint">${owner?'You own this server':'You are a member'}</p></div></div>${s.serverSettingsError?`<p class="error">${escape(s.serverSettingsError)}</p>${button('Try again','server-settings-reload','secondary')}`:''}<h3>Notifications</h3><form data-form="server-notifications"><div class="card"><div class="row"><label for="server-level">Notify me about</label><select id="server-level" name="level"><option value="mentions" ${server.notification_level==='mentions'?'selected':''}>Mentions</option><option value="all" ${server.notification_level==='all'?'selected':''}>All messages</option><option value="mute" ${server.notification_level==='mute'?'selected':''}>Muted</option></select></div></div><button class="button secondary full">Save notification preference</button></form>${manage?`<h3>Server name</h3><form data-form="server-name"><div class="card"><div class="row"><label for="server-name">Name</label><input id="server-name" name="name" value="${escape(server.name)}" minlength="2" maxlength="64" required></div></div><button class="button secondary full">Save name</button></form>`:''}<h3>Channels</h3><div class="card">${serverChannels.map(channel=>`<div class="row"><span class="detail">${escape(channel.name)}</span><small class="hint">${escape(channelKind(channel))}</small></div>`).join('')||'<p class="empty">No channels yet.</p>'}</div>${channels?`<details class="card channel-create"><summary>Create channel</summary><form data-form="channel-create"><label for="channel-name">Name</label><input id="channel-name" name="name" maxlength="80" required><label for="channel-type">Type</label><select id="channel-type" name="type"><option value="text">Text</option><option value="voice">Voice</option><option value="forum">Forum</option><option value="calendar">Calendar</option><option value="stage">Stage</option></select><button class="button full">Create channel</button></form></details>`:''}<h3>Invites</h3>${invite?`<details class="card channel-create"><summary>Create invite</summary><form data-form="invite-create"><label for="invite-channel">Open channel</label><select id="invite-channel" name="channel_id"><option value="">Server home</option>${serverChannels.map(channel=>`<option value="${escape(channel.id)}">${escape(channel.name)}</option>`).join('')}</select><label for="invite-expiry">Expires after</label><select id="invite-expiry" name="expires_hours"><option value="168">7 days</option><option value="24">1 day</option><option value="1">1 hour</option><option value="">Never</option></select><label for="invite-uses">Maximum uses (optional)</label><input id="invite-uses" name="max_uses" type="number" min="1" max="100000"><button class="button full">Create invite link</button></form></details>`:''}${s.newInvite?`<div class="card"><div class="row"><span class="detail">${escape(`${location.origin}/i/${encodeURIComponent(s.newInvite)}`)}</span><button class="button plain" data-invite-share="${escape(s.newInvite)}">Share</button></div></div>`:''}${manage?`<div class="card">${(s.serverInvites||[]).map(item=>{const active=!item.revoked_at&&(!item.expires_at||Number(item.expires_at)>Date.now())&&(!item.max_uses||Number(item.uses)<Number(item.max_uses));return `<div class="row"><span class="detail"><strong>${escape(item.code)}</strong><small class="hint">${active?'Active':'Inactive'} · ${Number(item.uses||0)} uses</small></span>${active?`<button class="button plain" data-invite-share="${escape(item.code)}">Share</button><button class="button plain" data-invite-revoke="${escape(item.code)}">Revoke</button>`:''}</div>`;}).join('')||'<p class="empty">No invites yet.</p>'}</div>`:''}<h3>Boosts</h3><div class="card"><div class="row"><span class="detail">Level ${Number(s.serverBoost?.level||0)} · ${Number(s.serverBoost?.boost_count||0)} active boosts</span></div></div>${s.serverBoost?.checkout_available?button('Boost this server','server-boost','secondary full'):''}${s.boostCheckoutURL?`<a class="button full external-link" href="${escape(s.boostCheckoutURL)}" target="_blank" rel="noopener">Open secure checkout</a>`:''}${!owner?`<h3>Membership</h3>${button('Leave server','server-leave','danger full')}`:''}</div></main></div>`;
    const manageMembers=owner||!!caps.can_kick_members||!!caps.can_manage_roles;
    const manageRoles=owner||!!caps.can_manage_roles;
    this.enhanceServerSettings(server,serverChannels,serverCategories,channels,owner,manageMembers,manageRoles);
  }
  renderChannelPermissions() {
    const s=this.state,channel=s.permissionChannel,snapshot=s.permissionSnapshot||{},bits=s.permissionBits||{};
    if(!channel){s.page='server-settings';this.render();return;}
    const allowed=new Set(['VIEW_CHANNEL','SEND_MESSAGES','MANAGE_CHANNELS','MENTION_EVERYONE','CREATE_CALENDAR_EVENTS','MANAGE_WEBHOOKS']);
    const options=Object.entries(bits).filter(([name,bit])=>allowed.has(name)&&Number(bit)>0).sort((a,b)=>Number(a[1])-Number(b[1]));
    const count=value=>{let n=Number(value)||0,total=0;while(n){total+=n&1;n>>=1;}return total;};
    const row=(item,type)=>{const overwrite=(snapshot.overwrites||[]).find(value=>value.target_type===type&&value.target_id===item.id);const name=type==='role'?item.name:(item.display_name||item.username||'Member');const subtitle=type==='role'?(item.is_default?'Default role':`Role · position ${Number(item.position||0)}`):`@${item.username||'member'}`;return `<button class="list-button permission-target" type="button" data-permission-target="${type}:${escape(item.id)}"><span class="detail"><strong>${escape(name)}</strong><small>${escape(subtitle)}</small></span>${overwrite&&(Number(overwrite.allow_permissions)||Number(overwrite.deny_permissions))?`<small>${count(overwrite.allow_permissions)} allow · ${count(overwrite.deny_permissions)} deny</small>`:'<small class="hint">Inherits</small>'}<span class="chevron">›</span></button>`;};
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','channel-permissions-close')}<h1>Channel access</h1>${button('↻','channel-permissions-reload')}</header><main class="content"><div class="content-inner"><h2 class="large-title">${escape(channel.name)}</h2>${s.permissionError?`<p class="error" role="alert">${escape(s.permissionError)}</p>${button('Try again','channel-permissions-reload','secondary full')}`:''}${s.permissionLoading?'<p class="empty">Loading access rules…</p>':!snapshot.can_manage_overwrites?'<div class="card permission-notice"><strong>Manage Channels permission required</strong><p class="hint">You can view channel access, but your role cannot change overrides.</p></div>':options.length===0?'<p class="empty">No editable channel permissions were returned.</p>':`<p class="hint">Choose a role or member, then set each permission to inherit, allow, or deny. The server checks hierarchy and permission limits when saving.</p><label class="permission-search"><span aria-hidden="true">⌕</span><input type="search" data-permission-search placeholder="Find a role or member" autocomplete="off"></label><h3>Roles</h3><div class="card">${(s.permissionRoles||[]).filter(item=>!this.permissionQuery||item.name.toLowerCase().includes(this.permissionQuery)).map(item=>row(item,'role')).join('')||'<p class="empty">No roles found.</p>'}</div><h3>Members</h3><div class="card">${(s.permissionMembers||[]).filter(item=>!this.permissionQuery||`${item.display_name||''} ${item.username||''}`.toLowerCase().includes(this.permissionQuery)).map(item=>row(item,'member')).join('')||'<p class="empty">No members found.</p>'}</div>`}</div></main></div>`;
    const search=this.querySelector('[data-permission-search]');if(search){search.value=this.permissionQuery||'';search.addEventListener('input',()=>{this.permissionQuery=search.value.trim().toLowerCase();for(const target of this.querySelectorAll('[data-permission-target]')){const text=target.textContent.toLowerCase();target.hidden=!!this.permissionQuery&&!text.includes(this.permissionQuery);}});}
  }
  renderChannelPermissionEdit() {
    const s=this.state,target=s.permissionTarget,snapshot=s.permissionSnapshot||{},bits=s.permissionBits||{};
    if(!target){s.page='channel-permissions';this.render();return;}
    const allowed=new Set(['VIEW_CHANNEL','SEND_MESSAGES','MANAGE_CHANNELS','MENTION_EVERYONE','CREATE_CALENDAR_EVENTS','MANAGE_WEBHOOKS']);
    const options=Object.entries(bits).filter(([name,bit])=>allowed.has(name)&&Number(bit)>0).sort((a,b)=>Number(a[1])-Number(b[1]));
    const controls=options.map(([name,bit])=>{const mask=Number(bit),mode=(s.permissionDraft.allow&mask)?'allow':(s.permissionDraft.deny&mask)?'deny':'inherit',canAllow=Boolean(Number(snapshot.effective_permissions||0)&mask);return `<div class="permission-setting"><span><strong>${escape(name.replaceAll('_',' ').toLowerCase().replace(/\b\w/g,c=>c.toUpperCase()))}</strong><small>${escape(name)}</small></span><select name="permission:${mask}" data-permission-bit="${mask}" aria-label="${escape(name)}" ${!canAllow?'data-no-allow="true"':''}><option value="inherit" ${mode==='inherit'?'selected':''}>Inherit</option><option value="allow" ${mode==='allow'?'selected':''} ${!canAllow?'disabled':''}>Allow${!canAllow?' · unavailable':''}</option><option value="deny" ${mode==='deny'?'selected':''}>Deny</option></select></div>`;}).join('');
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','channel-permission-edit-close')}<h1>Permission override</h1></header><main class="content"><div class="content-inner"><p class="eyebrow">${target.type==='role'?'Role':'Member'}</p><h2 class="large-title">${escape(target.name)}</h2>${s.permissionSaveError?`<p class="error" role="alert">${escape(s.permissionSaveError)}</p>`:''}<form data-form="channel-permission-edit"><div class="card permission-settings">${controls||'<p class="empty">No editable permissions are available.</p>'}</div><p class="hint">Allow is available only for permissions your account currently has.</p><button class="button full" ${s.permissionSaving?'disabled':''}>${s.permissionSaving?'Saving…':'Save access rules'}</button></form></div></main></div>`;
  }
  updatePermissionDraft(select) {
    const bit=Number(select.name.split(':')[1]);if(!Number.isInteger(bit)||bit<=0)return;
    const draft=this.state.permissionDraft;if(!draft)return;
    draft.allow&=~bit;draft.deny&=~bit;
    if(select.value==='allow')draft.allow|=bit;else if(select.value==='deny')draft.deny|=bit;
  }
  async loadChannelPermissions(channelID) {
    const s=this.state,channel=s.channels.find(item=>item.id===channelID);if(!channel)return;
    s.permissionChannel=channel;s.permissionLoading=true;s.permissionError='';s.permissionSaveError='';s.permissionQuery='';s.permissionSnapshot=null;s.permissionBits={};s.permissionRoles=[];s.permissionMembers=[];s.page='channel-permissions';this.render();
    const serverID=channel.server_id;
    const [snapshot,roles,members]=await Promise.all([
      request(`/api/channels/${id(channelID)}/permissions`),
      request(`/api/servers/${id(serverID)}/roles`).catch(()=>({roles:[]})),
      request(`/api/servers/${id(serverID)}/members`).catch(()=>({members:[]}))
    ]).catch(error=>{s.permissionError=error.message;return [null,null,null];});
    if(s.permissionChannel?.id!==channelID)return;
    s.permissionSnapshot=snapshot;s.permissionBits=snapshot?.permissions||{};s.permissionRoles=(roles?.roles||[]).slice().sort((a,b)=>Number(b.position||0)-Number(a.position||0));s.permissionMembers=(members?.members||[]).slice().sort((a,b)=>(a.display_name||a.username||'').localeCompare(b.display_name||b.username||''));s.permissionLoading=false;
    if(s.page==='channel-permissions')this.render();
  }
  enhanceServerSettings(server,serverChannels,serverCategories,canManageChannels,isOwner,canManageMembers,canManageRoles) {
    const inner=this.querySelector('.content-inner');if(!inner)return;
    const categoryOptions=(selected='')=>`<option value="" ${!selected?'selected':''}>No category</option>${serverCategories.map(category=>`<option value="${escape(category.id)}" ${category.id===selected?'selected':''}>${escape(category.name)}</option>`).join('')}`;
    const createForm=inner.querySelector('form[data-form="channel-create"]');
    if(createForm){const type=createForm.querySelector('select[name="type"]');type?.insertAdjacentHTML('beforebegin',`<label for="channel-category">Category</label><select id="channel-category" name="category_id">${categoryOptions()}</select>`);}
    const inviteHeading=Array.from(inner.querySelectorAll('h3')).find(item=>item.textContent==='Invites');
    if(isOwner||this.state.serverCapabilities?.can_manage_server){
      const requirements=this.state.serverRequirements||{min_account_age_days:0,require_verified_email:false};
      const section=document.createElement('section');section.className='server-requirements';
      section.innerHTML=`<h3>Joining requirements</h3><form data-form="server-requirements"><div class="card channel-create"><label for="server-min-age">Minimum account age</label><select id="server-min-age" name="min_account_age_days">${[0,1,3,7,14,30,90,180,365].map(days=>`<option value="${days}" ${Number(requirements.min_account_age_days)===days?'selected':''}>${days===0?'No minimum':`${days} days`}</option>`).join('')}</select><label class="legal"><input type="checkbox" name="require_verified_email" ${requirements.require_verified_email?'checked':''}><span>Require a verified email address</span></label><p class="hint">These rules apply to new members. Existing members are not removed.</p><button class="button secondary full">Save joining requirements</button></div></form>`;
      if(inviteHeading)inner.insertBefore(section,inviteHeading);else inner.append(section);
    }
    if(canManageChannels){
      const tools=document.createElement('section');tools.className='server-admin-tools';
      tools.innerHTML=`<h3>Channel and category management</h3>${serverCategories.length?`<div class="card">${serverCategories.map(category=>`<details class="channel-create"><summary>Category · ${escape(category.name)}</summary><form data-form="category-edit"><input type="hidden" name="id" value="${escape(category.id)}"><label>Category name</label><input name="name" value="${escape(category.name)}" maxlength="64" required><button class="button secondary full">Save category</button></form><button class="button danger full" type="button" data-category-delete="${escape(category.id)}">Delete category</button></details>`).join('')}</div>`:''}<details class="card channel-create"><summary>Create category</summary><form data-form="category-create"><label for="category-name">Category name</label><input id="category-name" name="name" maxlength="64" required><button class="button full">Create category</button></form></details><div class="card">${serverChannels.map(channel=>`<details class="channel-create"><summary>${escape(channelKind(channel))} · ${escape(channel.name)}</summary><form data-form="channel-edit"><input type="hidden" name="id" value="${escape(channel.id)}"><label>Channel name</label><input name="name" value="${escape(channel.name)}" maxlength="80" required><label>Category</label><select name="category_id">${categoryOptions(channel.category_id)}</select><label class="legal"><input type="checkbox" name="age_restricted" ${channel.age_restricted?'checked':''}><span>Age restricted</span></label><button class="button secondary full">Save channel</button></form><button class="button secondary full" type="button" data-channel-permissions="${escape(channel.id)}">Channel permissions</button><button class="button danger full" type="button" data-channel-delete="${escape(channel.id)}">Delete channel</button></details>`).join('')||'<p class="empty">No channels yet.</p>'}</div>`;
      if(inviteHeading)inner.insertBefore(tools,inviteHeading);else inner.append(tools);
    }
    if(canManageMembers){
      const members=document.createElement('section');members.className='server-members-admin';
      const assignableRoles=(this.state.serverRoles||[]).filter(role=>!role.is_default);
      const rows=(this.state.serverMembers||[]).filter(member=>member.id!==this.state.me?.id).map(member=>`<div class="row" data-member-identity="${escape(`${member.display_name||member.username} ${member.username||''}`.toLowerCase())}">${avatar(member)}<span class="detail"><strong>${escape(member.display_name||member.username)}</strong><small>@${escape(member.username||'member')}</small>${(member.server_roles||[]).map(role=>`<small class="role-chip">${escape(role.name)}</small>`).join('')}</span>${canManageRoles?`<details class="member-role-menu"><summary>Roles</summary>${assignableRoles.map(role=>`<label class="legal"><input type="checkbox" data-member-role data-member-id="${escape(member.id)}" data-role-id="${escape(role.id)}" ${member.server_roles?.some(assigned=>assigned.id===role.id)?'checked':''}><span>${escape(role.name)}</span></label>`).join('')||'<small>No assignable roles.</small>'}</details>`:''}${member.can_kick?`<button class="button plain" type="button" data-member-kick="${escape(member.id)}">Kick</button><button class="button danger" type="button" data-member-ban="${escape(member.id)}">Ban</button>`:''}</div>`).join('');
      members.innerHTML=`<h3>Members</h3>${this.state.serverMemberError?`<p class="error">${escape(this.state.serverMemberError)}</p>`:`<div class="card"><div class="row"><input type="search" data-member-search placeholder="Find members" aria-label="Find members"></div>${rows||'<p class="empty">No manageable members found.</p>'}</div>`}`;
      if(inviteHeading)inner.insertBefore(members,inviteHeading);else inner.append(members);
    }
    const permissionEntries=Object.entries(this.state.serverPermissionBits||{}).sort((a,b)=>Number(a[1])-Number(b[1]));
    const rolePermissionCount=role=>permissionEntries.filter(([,bit])=>(Number(role.permissions||0)&Number(bit))!==0).length;
    const permissionControls=permissions=>permissionEntries.map(([key,bit])=>`<label class="legal"><input type="checkbox" name="permission" value="${Number(bit)}" ${Number(permissions||0)&Number(bit)?'checked':''}><span>${escape(key.split('_').map(part=>part.charAt(0).toUpperCase()+part.slice(1)).join(' '))}</span></label>`).join('');
    const roleColor=value=>/^#?[\da-f]{6}$/i.test(value||'')?(String(value).startsWith('#')?value:`#${value}`):'#99aab5';
    const roleSection=document.createElement('section');roleSection.className='server-role-admin';
    const roleCards=(this.state.serverRoles||[]).map(role=>`<details class="card channel-create"><summary>${escape(role.name)} · ${rolePermissionCount(role)} permissions${role.is_default?' · default':''}</summary>${canManageRoles?`<form data-form="role-edit"><input type="hidden" name="id" value="${escape(role.id)}"><label>Role name</label><input name="name" value="${escape(role.name)}" maxlength="64" ${role.is_default?'readonly':''} required><label>Color</label><input name="color" type="color" value="${roleColor(role.color)}" ${role.is_default?'disabled':''}><fieldset><legend>Permissions</legend>${permissionControls(role.permissions)||'<p class="hint">The server returned no permission bits.</p>'}</fieldset><button class="button secondary full">Save role</button></form>${!role.is_default?`<button class="button danger full" type="button" data-role-delete="${escape(role.id)}">Delete role</button>`:''}`:`<p class="hint">${rolePermissionCount(role)} permissions</p>`}</details>`).join('');
    roleSection.innerHTML=`<h3>Roles</h3>${roleCards||'<p class="empty">No roles were returned.</p>'}${canManageRoles?`<details class="card channel-create"><summary>Create role</summary><form data-form="role-create"><label>Role name</label><input name="name" maxlength="64" required><label>Color</label><input name="color" type="color" value="#6258e8"><fieldset><legend>Permissions</legend>${permissionControls(0)||'<p class="hint">The server returned no permission bits.</p>'}</fieldset><button class="button full">Create role</button></form></details>`:''}`;
    if(canManageRoles){roleSection.querySelectorAll('details.channel-create').forEach((card,index)=>{const role=this.state.serverRoles?.[index];if(!role||role.is_default)return;const controls=document.createElement('div');controls.className='role-order';controls.innerHTML=`<button class="button plain" type="button" data-role-move="${escape(role.id)}" data-direction="-1" ${index===0?'disabled':''}>Move up</button><button class="button plain" type="button" data-role-move="${escape(role.id)}" data-direction="1" ${index>=this.state.serverRoles.length-2?'disabled':''}>Move down</button>`;card.querySelector('summary')?.after(controls);});}
    if(inviteHeading)inner.insertBefore(roleSection,inviteHeading);else inner.append(roleSection);
    if(isOwner){const remove=document.createElement('div');remove.className='server-delete';remove.innerHTML=button('Delete this server','server-delete','danger full');inner.append(remove);}
  }
  renderFolderCreate() {
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','folder-create-close')}<h1>New folder</h1></header><main class="content"><div class="content-inner"><h2 class="large-title">Organize servers</h2><form data-form="folder-create"><div class="card"><div class="row"><label for="folder-name">Name</label><input id="folder-name" name="name" maxlength="40" required placeholder="Friends, games, work…"></div></div><button class="button full">Create folder</button></form></div></main></div>`;
  }
  folderMarkup() {
    const s=this.state;
    if(!s.serverFolders?.length)return '';
    return `<section class="folder-groups" aria-label="Server folders">${s.serverFolders.map(folder=>`<details class="folder-group" ${s.expandedFolders?.includes(folder.id)?'open':''}><summary>▰ ${escape(folder.name)} <span>${folder.server_ids.length}</span></summary><div class="folder-servers">${s.servers.filter(server=>folder.server_ids.includes(server.id)).map(server=>`<div class="folder-server"><button data-server="${escape(server.id)}" class="${s.selectedServer===server.id?'selected':''}">${avatar(server)}<span>${escape(server.name)}</span></button><select aria-label="Move ${escape(server.name)} to folder" data-folder-move="${escape(server.id)}"><option value="">No folder</option>${s.serverFolders.map(item=>`<option value="${escape(item.id)}" ${item.id===folder.id?'selected':''}>${escape(item.name)}</option>`).join('')}</select></div>`).join('')||'<p class="empty">This folder is empty.</p>'}</div><button class="button plain" data-folder-delete="${escape(folder.id)}">Delete folder</button></details>`).join('')}</section>`;
  }
  loadServerFolders() {
    const key=`orbyte.pwa.server-folders.${this.state.me?.id||''}`;
    try {const folders=JSON.parse(localStorage.getItem(key)||'[]');this.state.serverFolders=Array.isArray(folders)?folders.filter(folder=>folder&&typeof folder.id==='string'&&typeof folder.name==='string'&&Array.isArray(folder.server_ids)):[];}
    catch {this.state.serverFolders=[];}
    this.state.expandedFolders=this.state.expandedFolders||[];
  }
  saveServerFolders() {
    const key=`orbyte.pwa.server-folders.${this.state.me?.id||''}`;
    localStorage.setItem(key,JSON.stringify(this.state.serverFolders||[]));
  }
  moveServerToFolder(serverID,folderID) {
    const s=this.state;
    for(const folder of s.serverFolders||[])folder.server_ids=folder.server_ids.filter(id=>id!==serverID);
    if(folderID){const folder=s.serverFolders.find(item=>item.id===folderID);if(folder&&!folder.server_ids.includes(serverID))folder.server_ids.push(serverID);}
    this.saveServerFolders();this.render();
  }
  renderPollCreate() {
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','poll-close')}<h1>Create poll</h1></header><main class="content"><div class="content-inner"><h2 class="large-title">Ask a question</h2><form data-form="poll-create"><div class="card"><div class="row"><label for="poll-question">Question</label><input id="poll-question" name="question" maxlength="180" minlength="2" required></div></div><h3>Options</h3><div class="card" id="poll-options">${Array.from({length:this.pollOptionCount||2},(_,index)=>`<div class="row"><label for="poll-option-${index}">Option ${index+1}</label><input id="poll-option-${index}" name="option" maxlength="80" ${index<2?'required':''}></div>`).join('')}</div>${(this.pollOptionCount||2)<10?button('Add option','poll-add','plain'):''}<label class="legal"><input type="checkbox" name="multiple"><span>Allow more than one choice</span></label><p class="error" role="alert">${escape(this.state.error||'')}</p><button class="button full">Create poll</button></form></div></main></div>`;
  }
  renderThreadCreate() {
    const parent=this.state.messages.find(item=>item.id===this.state.threadParentID);
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','thread-create-close')}<h1>New thread</h1></header><main class="content"><div class="content-inner"><h2 class="large-title">Start a thread</h2><p class="hint">${escape(parent?.content||'')}</p><form data-form="thread-create"><div class="card"><div class="row"><label for="thread-name">Title</label><input id="thread-name" name="name" maxlength="80" value="${escape((parent?.content||'Thread').replace(/\s+/g,' ').slice(0,60))}" required></div></div><p class="error" role="alert">${escape(this.state.error||'')}</p><button class="button full">Create thread</button></form></div></main></div>`;
  }
  renderThreadsList() {
    const s=this.state;
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','threads-close')}<h1>Threads</h1></header><main class="content"><div class="content-inner"><h2 class="large-title">Threads</h2>${s.threadError?`<p class="error">${escape(s.threadError)}</p>${button('Try again','threads-reload','secondary')}`:`<div class="card">${(s.threads||[]).map(thread=>`<button class="list-button" data-thread-id="${escape(thread.id)}"><span class="detail"><strong>${escape(thread.name)}</strong><small>${Number(thread.message_count||0)} ${Number(thread.message_count||0)===1?'reply':'replies'}</small></span><span class="chevron">›</span></button>`).join('')||'<p class="empty">No threads yet. Start one from a message.</p>'}</div>`}</div></main></div>`;
  }
  renderThread() {
    const s=this.state,t=s.thread;
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','thread-close')}<h1>${escape(t?.name||'Thread')}</h1>${button('Refresh','thread-refresh','plain')}</header><main class="content chat"><div class="content-inner messages">${s.threadError?`<p class="error">${escape(s.threadError)}</p>`:t?`<div class="card forum-detail"><strong>${escape(t.parent_display_name||t.parent_username||'Member')}</strong><p>${escape(t.parent_content||'')}</p></div>${s.threadHasMore?button('Load older replies','thread-older','plain'):''}${(s.threadMessages||[]).map(item=>`<article class="message ${item.user_id===s.me?.id?'mine':''}"><small>${escape(item.display_name||item.username||'Member')}</small><span>${escape(item.content)}</span>${item.user_id===s.me?.id?`<div class="message-actions"><button data-thread-delete="${escape(item.id)}">Delete</button></div>`:''}</article>`).join('')||'<p class="empty">No replies yet.</p>'}`:'<p class="empty">Opening thread…</p>'}</div>${t?`<form class="composer" data-form="thread-reply"><textarea name="content" aria-label="Thread reply" rows="1" maxlength="2000" placeholder="Reply in thread" required></textarea><button class="button" aria-label="Send thread reply">↑</button></form>`:''}</main></div>`;
  }
  feedHTML() {
    const s=this.state;
    return `<h2 class="large-title">Feed</h2>${button('Feed sources','feed-sources-open','plain')}${s.feedError?`<p class="error">${escape(s.feedError)}</p>${button('Try again','feed-refresh','secondary')}`:''}<div class="story-rail">${(s.stories||[]).map(story=>`<button data-story="${escape(story.id)}">${avatar(story)}<span>${escape(story.display_name||story.username||'Story')}</span></button>`).join('')||'<span class="hint">No stories yet</span>'}</div><details class="card channel-create"><summary>Create a post</summary><form data-form="feed-post"><label for="feed-content">What’s on your mind?</label><textarea id="feed-content" name="content" rows="4" maxlength="2000"></textarea><label for="feed-file">Photo or video (optional)</label><input id="feed-file" type="file" name="file" accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime"><label for="feed-visibility">Who can see this?</label><select id="feed-visibility" name="visibility"><option value="everyone">Everyone</option><option value="friends">Friends</option><option value="selected">Selected people</option></select><label for="feed-audience">Selected usernames or IDs, separated by commas</label><input id="feed-audience" name="audience" placeholder="Only used for Selected people"><button class="button full">Post</button></form></details><details class="card channel-create"><summary>Add a story</summary><form data-form="feed-story"><label for="story-caption">Caption</label><input id="story-caption" name="caption" maxlength="240"><label for="story-file">Photo or video</label><input id="story-file" type="file" name="file" accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime" required><label for="story-expiry">Keep story for</label><select id="story-expiry" name="expires_in"><option value="86400">24 hours</option><option value="3600">1 hour</option><option value="21600">6 hours</option><option value="43200">12 hours</option><option value="259200">3 days</option><option value="604800">7 days</option><option value="1209600">14 days</option><option value="0">Until I delete it</option></select><button class="button full">Share story</button></form></details>${s.feed.map(post=>`<article class="card feed-post"><div class="row">${avatar(post)}<div><strong>${escape(post.display_name||post.username||'Member')}</strong><small>${post.created_at?escape(eventDate(post.created_at).toLocaleString()):''}</small></div></div>${post.content?`<p>${escape(post.content)}</p>`:''}${this.feedMedia(post)}<div class="feed-actions"><button class="button plain" data-feed-post="${escape(post.id)}">View comments</button>${post.user_id===s.me?.id?`<button class="button plain" data-feed-delete="${escape(post.id)}">Delete</button>`:''}</div></article>`).join('')||'<p class="empty">No posts to show yet.</p>'}${(s.channelMessages||[]).length?`<h3>From channels you follow</h3>${s.channelMessages.map(message=>`<article class="card feed-post"><small class="hint">${escape(message.server_name)} · #${escape(message.channel_name)}</small><p>${escape(message.content)}</p><button class="button plain" data-feed-channel="${escape(message.channel_id)}">Open channel</button></article>`).join('')}`:''}${(s.serverSummaries||[]).length?`<h3>Server recaps</h3>${s.serverSummaries.map(item=>`<article class="card feed-post"><strong>${escape(item.server_name)}</strong><p>${escape(item.summary)}</p></article>`).join('')}`:''}`;
  }
  renderPasswordReset() {
    const s=this.state;
    this.innerHTML=`<main class="screen"><div class="screen-content">${button('‹ Back','reset-close')}<h1 class="large-title">${s.resetSent?'Choose a new password':'Reset password'}</h1>${s.resetSent?`<p class="hint">If the address belongs to a verified account, a code has been sent to ${escape(s.resetEmail)}.</p><form data-form="reset-confirm"><div class="card"><div class="row"><label for="reset-code">Code</label><input id="reset-code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" required></div><div class="row"><label for="new-password">New password</label><input id="new-password" name="password" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></div><div class="row"><label for="new-confirm">Confirm</label><input id="new-confirm" name="confirm" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></div></div><button class="button full">Reset password</button></form>`:`<p class="hint">We’ll send a reset code if this email belongs to a verified account.</p><form data-form="reset-request"><div class="card"><div class="row"><label for="reset-email">Email</label><input id="reset-email" name="email" type="email" autocomplete="email" required></div></div><button class="button full">Continue</button></form>`}<p class="error" role="alert">${escape(s.error)}</p></div></main>`;
  }
  renderSecurity() {
    const s=this.state,settings=s.security;
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','security-close')}<h1>Account & security</h1></header><main class="content"><div class="content-inner">${s.securityLoading?'<p class="empty">Loading account security…</p>':s.securityError?`<p class="error">${escape(s.securityError)}</p>${button('Try again','security-open','secondary')}`:settings?`<h2 class="large-title">Security</h2>${s.backupCodes?.length?`<div class="card"><div class="row"><div><strong>Save your recovery codes</strong><p class="hint">These are shown once. Store them somewhere private.</p><code>${s.backupCodes.map(escape).join('<br>')}</code></div></div></div>`:''}<h3>Email verification</h3><div class="card"><div class="row"><span>${settings.email_enabled?'Two-factor authentication enabled':'Two-factor authentication disabled'}</span></div><div class="row"><span class="hint">${settings.email_verified?`Verified email: ${escape(settings.masked_email)}`:'A verified email is required to enable email verification.'}</span></div></div><form data-form="security-email"><div class="card"><div class="row"><label for="twofa-password">Password</label><input id="twofa-password" name="password" type="password" autocomplete="current-password" required></div></div><button class="button secondary full" ${!settings.email_enabled&&!settings.email_verified?'disabled':''}>${settings.email_enabled?'Disable email verification':'Enable email verification'}</button></form><h3>Passkeys</h3><div class="card">${(s.passkeys||[]).map(key=>`<div class="row"><span class="detail">${escape(key.name||'Passkey')}</span><button class="button plain" data-remove-passkey="${escape(key.id)}">Remove</button></div>`).join('')||'<div class="row hint">No passkeys registered.</div>'}</div><form data-form="passkey-add"><div class="card"><div class="row"><label for="passkey-name">Name</label><input id="passkey-name" name="name" value="This device" maxlength="80" required></div><div class="row"><label for="passkey-password">Password</label><input id="passkey-password" name="password" type="password" autocomplete="current-password" required></div></div><button class="button secondary full">Add passkey</button></form>${s.removePasskey?`<form data-form="passkey-remove"><p>Enter your password to remove this passkey.</p><div class="card"><div class="row"><label for="remove-key-password">Password</label><input id="remove-key-password" name="password" type="password" autocomplete="current-password" required></div></div><button class="button danger">Remove passkey</button>${button('Cancel','remove-passkey-cancel')}</form>`:''}<h3>Recovery codes</h3><p class="hint">${Number(settings.backup_codes_remaining||0)} codes remaining. Creating new codes invalidates the old ones.</p><form data-form="backup-codes"><div class="card"><div class="row"><label for="backup-password">Password</label><input id="backup-password" name="password" type="password" autocomplete="current-password" required></div></div><button class="button secondary full">Create new recovery codes</button></form><h3>Active sessions</h3><div class="card">${(s.sessions||[]).map(item=>`<div class="row"><span class="detail">${escape(item.device_name||'Orbyte device')}${item.current?' · This device':''}</span>${item.current?'':`<button class="button plain" data-end-session="${escape(item.id)}">Sign out</button>`}</div>`).join('')||'<div class="row hint">No sessions available.</div>'}</div>`:''}</div></main></div>`;
  }
  enhanceSecurity() {
    const s=this.state,inner=this.querySelector('.content-inner');if(!inner||s.securityLoading||s.securityError||!s.security)return;
    const section=document.createElement('section');section.className='security-maintenance';
    section.innerHTML=`<h3>Change password</h3><form data-form="password-change"><div class="card channel-create"><label for="current-password">Current password</label><input id="current-password" name="current_password" type="password" autocomplete="current-password" required><label for="replacement-password">New password</label><input id="replacement-password" name="new_password" type="password" autocomplete="new-password" minlength="8" maxlength="128" required><label for="confirm-password">Confirm new password</label><input id="confirm-password" name="confirm_password" type="password" autocomplete="new-password" minlength="8" maxlength="128" required><button class="button secondary full">Update password</button></div></form><h3>Verified email</h3>${s.emailChangePending?`<p class="hint">Enter the verification code sent to ${escape(s.emailChangeAddress||'your new email address')}.</p><form data-form="email-change-verify"><div class="card channel-create"><label for="email-change-code">Verification code</label><input id="email-change-code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" required><button class="button secondary full">Verify email</button></div></form>${button('Use another email','email-change-reset','plain')}`:`<form data-form="email-change-start"><div class="card channel-create"><label for="replacement-email">New email address</label><input id="replacement-email" name="email" type="email" autocomplete="email" required><button class="button secondary full">Send verification code</button></div></form>`}${button('Sign out all other devices','security-logout-others','danger full')}`;
    inner.append(section);
  }
  renderProfileEdit() {
    const me=this.state.me,links=this.state.profileLinks||[],types=['roblox','youtube','spotify','medal','steam','twitch','github','tiktok','instagram','x','reddit','website','custom'];
    const typeOptions=selected=>types.map(type=>`<option value="${type}" ${selected===type?'selected':''}>${type==='x'?'X':type[0].toUpperCase()+type.slice(1)}</option>`).join('');
    const linkForm=(link=null)=>`<form class="card channel-create profile-link-form" data-form="${link?'profile-link-edit':'profile-link-create'}" ${link?`data-link-id="${escape(link.id)}"`:''}><label>Type</label><select name="type">${typeOptions(link?.type||'website')}</select><label>URL (HTTPS)</label><input name="url" type="url" maxlength="700" value="${escape(link?.url||'')}" required placeholder="https://"><label>Text shown on profile</label><input name="display_text" maxlength="80" value="${escape(link?.display_text||'')}"><label>Custom label (optional)</label><input name="label" maxlength="32" value="${escape(link?.type==='custom'?link.label:'')}"><label class="legal"><input type="checkbox" name="visible" ${link?.visible===false?'':'checked'}><span>Show this link on my profile</span></label><div class="profile-link-actions">${link?`<button type="button" class="button plain" data-action="profile-link-move" data-link-id="${escape(link.id)}" data-direction="-1">Move up</button><button type="button" class="button plain" data-action="profile-link-move" data-link-id="${escape(link.id)}" data-direction="1">Move down</button><button type="button" class="button danger" data-action="profile-link-delete" data-link-id="${escape(link.id)}">Delete</button>`:''}<button class="button">${link?'Save link':'Add link'}</button></div></form>`;
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('Cancel','profile-close')}<h1>Edit profile</h1></header><main class="content"><div class="content-inner"><form data-form="profile"><h3>Identity</h3><div class="card channel-create"><label for="profile-username">Username</label><input id="profile-username" name="username" value="${escape(me.username||'')}" minlength="2" maxlength="24" autocomplete="username" required><label for="profile-name">Display name</label><input id="profile-name" name="display_name" value="${escape(me.display_name||'')}" maxlength="32" required><label for="profile-about">About me</label><textarea id="profile-about" name="about" maxlength="600" rows="5">${escape(me.about||me.bio||'')}</textarea><p class="hint">Your bio can have up to 190 visible characters.</p></div><h3>Profile images</h3><div class="card channel-create"><label for="profile-avatar">Avatar · PNG, JPEG, WebP or GIF · up to 4 MB</label><input id="profile-avatar" name="avatar" type="file" accept="image/png,image/jpeg,image/webp,image/gif"><label for="profile-banner">Banner · PNG, JPEG, WebP or GIF · up to 8 MB</label><input id="profile-banner" name="banner" type="file" accept="image/png,image/jpeg,image/webp,image/gif"></div><h3>Profile appearance</h3><div class="card channel-create"><label for="profile-color-1">Banner color</label><input id="profile-color-1" name="banner_color_1" type="color" value="${escape(me.banner_color_1||'#5865f2')}"><label for="profile-color-2">Gradient color</label><input id="profile-color-2" name="banner_color_2" type="color" value="${escape(me.banner_color_2||'#3b3f8f')}"><label for="profile-gradient">Gradient angle</label><input id="profile-gradient" name="profile_gradient_angle" type="range" min="0" max="360" value="${Number(me.profile_gradient_angle||135)}"><label class="legal"><input type="checkbox" name="profile_theme_enabled" ${(me.profile_theme_enabled===undefined||me.profile_theme_enabled===null||!(me.profile_theme_enabled===false||Number(me.profile_theme_enabled)===0))?'checked':''}><span>Use my profile theme</span></label></div><p class="error" role="alert">${escape(this.state.error)}</p><button class="button full">Save profile</button></form><h3>Profile links · ${links.length}/10</h3><p class="hint">Only visible links appear on your profile. Link hosts are checked by Orbyte.</p><div class="profile-link-list">${links.map(link=>linkForm(link)).join('')}</div>${links.length<10?linkForm():''}${this.state.profileLinksError?`<p class="error">${escape(this.state.profileLinksError)}</p>`:''}</div></main></div>`;
  }
  async loadProfileEditor() {
    const s=this.state;s.error='';s.profileLinksError='';s.page='profile-edit';s.profileLinksLoading=true;this.render();
    try {const result=await request('/api/profile/links');s.profileLinks=result.links||[];}
    catch(error){s.profileLinks=[];s.profileLinksError=error.message;}
    finally{s.profileLinksLoading=false;if(s.page==='profile-edit')this.render();}
  }
  renderWrapped() {
    const s=this.state, w=s.wrapped;
    const claim=s.wrappedClaim;
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','wrapped-close')}<h1>Wrapped 2026</h1></header><main class="content"><div class="content-inner"><section class="card wrapped-2027-card"><div class="wrapped-2027-kicker">A LITTLE NEW YEAR GIFT</div><h2>Step into 2027</h2><p class="hint">A new 2027 theme is ready in Appearance. Wrapped also has a free Starlight avatar frame and First Light nameplate for the first 100 people to claim them.</p><div class="wrapped-2027-preview"><img src="/assets/cosmetics/wrapped-2027-frame.svg" alt="Starlight avatar frame"><img src="/assets/cosmetics/wrapped-2027-nameplate.svg" alt="First Light 2027 nameplate"></div><p class="hint">${claim?.claimed?`You claimed spot ${claim.slot} of 100. Both cosmetics are in your collection and equipped.`:claim?`${claim.remaining} of 100 claims remain.`:'Checking availability…'}</p>${claim?.claimed?'':button(claim?.remaining===0?'All 100 claimed':'Claim the free 2027 set','wrapped-2027-claim','full')}${s.wrappedClaimError?`<p class="error" role="alert">${escape(s.wrappedClaimError)}</p>`:''}</section><h2 class="large-title">Your year on Orbyte</h2>${s.wrappedLoading?'<p class="empty">Gathering your year…</p>':s.wrappedError?`<p class="error">${escape(s.wrappedError)}</p>${button('Try again','wrapped-open','secondary')}`:w?`<p class="hint">A look back at your conversations and communities.</p><div class="wrapped-grid">${[['Messages sent',w.messages_sent],['Servers joined',w.servers_joined],['Servers created',w.servers_created],['Days on Orbyte',w.days_on_orbyte]].map(([label,value])=>`<div class="card wrapped-stat"><span>${escape(label)}</span><strong>${Number(value||0).toLocaleString()}</strong></div>`).join('')}</div><h3>Best friends</h3><div class="card">${(w.best_friends||[]).map(friend=>`<div class="row">${avatar(friend)}<span>${escape(friend.display_name||friend.username)}<small class="hint"> · ${Number(friend.message_count||0).toLocaleString()} messages</small></span></div>`).join('')||'<p class="empty">Your list is still warming up.</p>'}</div>${w.most_active_server?`<h3>Most active server</h3><div class="card"><div class="row">${escape(w.most_active_server.name)} · ${Number(w.most_active_server.message_count||0).toLocaleString()} messages</div></div>`:''}<p class="hint">Your recap is private until you share it.</p>${button('Share outside Orbyte','wrapped-share','secondary full')}<h3>Share in a conversation</h3><div class="card">${s.dms.filter(dm=>!dm.is_saved_messages).map(dm=>`<button class="list-button" data-wrapped-dm="${escape(dm.id)}">${avatar(dm)}<span class="detail">${escape(dm.display_name||dm.name||dm.username||'Conversation')}</span><span class="chevron">›</span></button>`).join('')||'<p class="empty">Start a conversation to share your recap.</p>'}</div>`:''}</div></main></div>`;
  }
  renderServerEntry() {
    const join=this.state.serverMode==='join';
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('Cancel','server-cancel')}<h1>${join?'Join a server':'Create a server'}</h1></header><main class="content"><div class="content-inner"><h2 class="large-title">${join?'Join a server':'Create a server'}</h2><div class="segmented"><button data-server-mode="create" class="${join?'':'active'}">Create</button><button data-server-mode="join" class="${join?'active':''}">Join</button></div><form data-form="${join?'server-join':'server-create'}"><div class="card"><div class="row"><label for="server-value">${join?'Invite code':'Server name'}</label><input id="server-value" name="value" maxlength="${join?'200':'80'}" required></div></div><p class="error" role="alert">${escape(this.state.error)}</p><button class="button full">${join?'Join':'Create'}</button></form></div></main></div>`;
  }
  renderAuth() {
    const s = this.state;
    if (s.captcha) {
      this.innerHTML = `<main class="screen"><div class="screen-content"><h1 class="large-title">Quick check</h1><p class="hint">${escape(s.captcha.prompt || 'Choose the matching symbol.')}</p><div class="choices">${(s.captcha.choices || []).map(choice => `<button type="button" data-captcha="${escape(choice.value)}">${escape(choice.label || choice.value)}<small>${escape(choice.accessibility_label || '')}</small></button>`).join('')}</div><p class="error" role="alert">${escape(s.error)}</p>${button('Cancel','cancel-captcha')}</div></main>`; return;
    }
    if (s.pending?.kind === 'mfa') {
      this.innerHTML = `<main class="screen"><div class="screen-content"><h1 class="large-title">Verify it’s you</h1><p class="hint">Enter your verification or backup code.</p><form data-form="mfa"><div class="card"><div class="row"><input name="code" aria-label="Verification code" autocomplete="one-time-code" required></div></div><p class="error" role="alert">${escape(s.error)}</p><button class="button full" ${s.busy?'disabled':''}>Continue</button></form>${(s.pending.methods||[]).includes('passkey')?button('Use a passkey','login-passkey','secondary full'):''}</div></main>`; return;
    }
    const signup = s.mode === 'signup';
    this.innerHTML = `<main class="screen"><div class="screen-content"><div class="brand"><img src="/assets/icon.png" alt=""><div><h1>Orbyte</h1><p>Communities, conversation, and friends.</p></div></div><div class="segmented"><button data-mode="login" class="${signup?'':'active'}">Log in</button><button data-mode="signup" class="${signup?'active':''}">Create account</button></div><form data-form="${signup?'signup':'login'}"><div class="card">${signup?'<div class="row"><label for="username">Username</label><input id="username" name="username" autocomplete="username" required minlength="2" maxlength="24"></div>':'<div class="row"><label for="identity">Account</label><input id="identity" name="identity" autocomplete="username" placeholder="Username or email" required></div>'}<div class="row"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="${signup?'new-password':'current-password'}" minlength="8" required></div>${signup?'<div class="row"><label for="confirm">Confirm</label><input id="confirm" name="confirm" type="password" autocomplete="new-password" required></div><div class="row"><label for="birthday">Birthday</label><input id="birthday" name="birth_date" type="date" required></div>':''}</div>${signup?'<label class="legal"><input type="checkbox" name="terms" required><span>I accept the <a href="/terms" target="_blank">Terms of Service</a> and <a href="/guidelines" target="_blank">Community Guidelines</a>. See the <a href="/privacy" target="_blank">Privacy Policy</a>.</span></label>':''}<p class="error" role="alert">${escape(s.error)}</p><button class="button full" ${s.busy?'disabled':''}>${signup?'Create account':'Log in'}</button></form>${signup?'':button('Forgot your password?','reset-open')}${button('Install Orbyte','install')}</div></main>`;
  }
  renderApp() {
    const s = this.state;
    if (s.conversation) { this.renderConversation(); return; }
    const names = { servers:'Servers', messages:'Messages', email:'Email', friends:'Friends', map:'Map', feed:'Feed', you:'You' };
    let body = '';
    if (s.tab === 'servers') {
      const channels = s.channels.filter(channel => channel.server_id === s.selectedServer && !['map','location'].includes(String(channel.channel_kind || channel.type || '').toLowerCase()));
      body = `<h2 class="large-title">Servers</h2>${this.folderMarkup()}<div class="server-row">${s.servers.filter(server=>!s.serverFolders?.some(folder=>folder.server_ids.includes(server.id))).map(server => `<button data-server="${escape(server.id)}" class="${s.selectedServer===server.id?'selected':''}">${avatar(server)}<span>${escape(server.name)}</span></button>`).join('')}<button data-action="server-entry"><span class="avatar">＋</span><span>Add</span></button><button data-action="folder-create"><span class="avatar">▰</span><span>Folder</span></button><button data-action="discovery-open"><span class="avatar">⌕</span><span>Explore</span></button></div><div class="row server-heading"><h3>${escape(s.servers.find(x => x.id === s.selectedServer)?.name || 'Your servers')}</h3>${s.selectedServer?button('Search','server-search-open','plain'):''}</div><div class="card">${channels.map(channel => `<button class="list-button" data-channel="${escape(channel.id)}"><span>${({voice:'◖',forum:'▤',calendar:'▦',stage:'♫'}[channelKind(channel)]||'#')}</span><span class="detail">${escape(channel.name)}</span><span class="chevron">›</span></button>`).join('') || '<p class="empty">Your channels will appear here.</p>'}</div>`;
    } else if (s.tab === 'messages') {
      body = `<h2 class="large-title">Messages</h2>${button('Open Saved Messages','saved-open','secondary full')}${button('New group DM','group-create-open','plain full')}${s.messageRequests?.length?`<h3>Message requests · ${s.messageRequests.length}</h3><div class="card">${s.messageRequests.map(item=>`<div class="row">${avatar(item)}<span class="detail"><strong>${escape(item.display_name||item.username)}</strong><small>${escape(item.last_message||'Wants to message you')}</small></span><button class="button plain" data-message-request-accept="${escape(item.id)}">Accept</button><button class="button plain" data-message-request-decline="${escape(item.id)}">Decline</button></div>`).join('')}</div>`:''}<div class="card">${s.dms.map(dm => `<button class="list-button" data-dm="${escape(dm.id)}">${avatar(dm)}<span class="detail">${escape(dm.display_name || dm.name || dm.username || 'Conversation')}<small>${escape(dm.last_message || 'Conversation')}</small></span><span class="chevron">›</span></button>`).join('') || '<p class="empty">Your conversations will appear here.</p>'}</div>`;
    } else if (s.tab === 'email') {
      body = `<h2 class="large-title">Email</h2>${s.mailbox?.alias?`<p class="hint">Your address: <strong>${escape(s.mailbox.alias)}</strong></p>`:'<p class="hint">Create an @orbyte.fun address from Account settings to send mail.</p>'}${!localStorage.getItem('orbyte.mail.notice.dismissed')?`<div class="card"><strong>Introducing Orbyte email</strong><p class="hint">Official email comes only from kyrri@orbyte.fun and noreply@orbyte.fun. All other addresses are created by Orbyte users.</p><button class="button plain" data-action="mail-notice-dismiss">Got it</button></div>`:''}<div class="segmented"><button class="${s.mailboxTab!=='sent'?'active':''}" data-mailbox-tab="inbox">Inbox</button><button class="${s.mailboxTab==='sent'?'active':''}" data-mailbox-tab="sent">Sent</button></div>${s.mailboxError?`<p class="error">${escape(s.mailboxError)}</p>`:''}${s.mailboxLoading?'<p class="empty">Loading email…</p>':(s.mailbox?.[s.mailboxTab==='sent'?'sent':'inbox']||[]).map(item=>`<button class="list-button" data-mail-open="${escape(item.id)}"><span class="detail"><strong>${escape(s.mailboxTab==='sent'?item.recipient_address:item.sender_address)}</strong><small>${escape(item.subject)}</small><small>${escape(item.preview||'')}</small></span><time>${escape(new Date(Number(item.created_at)).toLocaleDateString())}</time></button>`).join('')||'<p class="empty">No email here yet.</p>'}${s.mailbox?.inbound_configured===false?'<p class="hint">External incoming mail setup is pending. Orbyte-to-Orbyte email is available now.</p>':''}${s.mailbox?.alias?button('Compose email','mail-compose','full'):button('Create your @orbyte.fun address','mail-alias','full')}`;
    } else if (s.tab === 'friends') {
      body = `<h2 class="large-title">Friends</h2><form data-form="friend"><div class="card"><div class="row"><input name="tag" placeholder="Add by username" aria-label="Username" required><button class="button plain">Add</button></div></div></form>${s.requests.length?`<h3>Requests</h3><div class="card">${s.requests.map(person=>`<div class="row">${avatar(person)}<span class="detail">${escape(person.display_name||person.username)}</span><button class="button plain" data-friend-accept="${escape(person.id)}">Accept</button><button class="button plain" data-friend-decline="${escape(person.id)}">Decline</button></div>`).join('')}</div>`:''}${s.sentRequests?.length?`<h3>Sent requests</h3><div class="card">${s.sentRequests.map(person=>`<div class="row">${avatar(person)}<span class="detail">${escape(person.display_name||person.username)}<small>Request pending</small></span></div>`).join('')}</div>`:''}<h3>People you may know</h3><div class="card">${(s.friendSuggestions||[]).map(person=>`<div class="row">${avatar(person)}<span class="suggestion-profile"><span class="detail">${escape(person.display_name||person.username)}<small>@${escape(person.username||'')}</small></span></span><button class="button plain" data-suggestion-add="${escape(person.id||person.user_id)}">Add</button></div>`).join('')||`<p class="empty">${escape(s.friendSuggestionError||'No suggestions right now.')}</p>`}</div><h3>Your friends</h3><div class="card">${s.friends.map(friend => `<button class="list-button" data-user-profile="${escape(friend.user_id)}">${avatar(friend)}<span class="detail">${escape(friend.display_name || friend.username)}<small>@${escape(friend.username)}</small></span><span class="chevron">›</span></button>`).join('') || '<p class="empty">Your friends will appear here.</p>'}</div>`;
    } else if (s.tab === 'map') {
      body = `<h2 class="large-title">Map</h2>${s.mapError?`<p class="error">${escape(s.mapError)}</p>${button('Try again','map-refresh','secondary')}`:`<div id="friend-map" class="friend-map" aria-label="Map of friends who share their location"></div><p class="hint">Map tiles are provided by OpenStreetMap. Your location is shared only when you choose to share it.</p><div class="card"><div class="row"><span>${s.mapLocation?.sharing?'Your location is shared':'Your location is not shared'}</span></div>${s.mapLocation?.sharing?`<div class="row hint">${s.mapLocation.expires_at?`Until ${escape(new Date(Number(s.mapLocation.expires_at)).toLocaleString())}`:'Until you stop sharing'} · ${s.mapLocation.audience==='selected'?'Selected friends':'All friends'}</div>`:''}</div><form data-form="map-share"><div class="card channel-create"><label for="map-audience">Share with</label><select id="map-audience" name="audience"><option value="friends" ${s.mapAudience!=='selected'?'selected':''}>All friends</option><option value="selected" ${s.mapAudience==='selected'?'selected':''}>Specific friends</option></select>${s.mapAudience==='selected'?`<fieldset><legend>Choose who can see your location</legend>${(s.friends||[]).map(friend=>{const fid=friend.user_id||friend.id;return `<label class="onboarding-choice"><input type="checkbox" name="recipient_id" value="${escape(fid)}" ${(s.mapRecipientIDs||[]).includes(fid)?'checked':''}>${avatar(friend)}<span>${escape(friend.display_name||friend.username)}</span></label>`}).join('')||'<p class="empty">Add friends before sharing with specific people.</p>'}</fieldset>`:''}<label for="map-hours">Share for</label><select id="map-hours" name="hours"><option value="1">1 hour</option><option value="2" selected>2 hours</option><option value="4">4 hours</option><option value="8">8 hours</option><option value="forever">Until I stop sharing</option></select></div><p class="hint">This shares your current location only with the audience you selected. Update it again if you move.</p><button class="button full">${s.mapLocation?.sharing?'Update sharing':'Share current location'}</button></form>${s.mapLocation?.sharing?button('Stop sharing','map-stop','secondary full'):''}<h3>Friends sharing with you</h3><div class="card">${(s.mapFriends||[]).map(friend=>`<div class="row">${avatar(friend)}<span>${escape(friend.display_name||friend.username)}</span></div>`).join('')||'<p class="empty">No friends are sharing right now.</p>'}</div>`}`;
    } else if (s.tab === 'feed') {
      body = this.feedHTML();
    } else {
      const installed=!!s.installComplete||matchMedia('(display-mode: standalone)').matches||navigator.standalone;
      body = `<h2 class="large-title">Account</h2><section class="account-profile card"><div class="row">${avatar(s.me)}<div class="detail"><strong>${escape(s.me?.display_name || s.me?.username)}</strong><p class="hint">@${escape(s.me?.username)}</p></div></div></section><section class="account-section"><h3>Your profile</h3><div class="card"><button class="list-button" data-action="profile-edit">Edit profile <span class="chevron">›</span></button><button class="list-button" data-action="clips-open">Clips <span class="chevron">›</span></button><button class="list-button" data-action="qr">My QR code <span class="chevron">›</span></button><button class="list-button" data-action="account-switch-open">Switch accounts <span class="chevron">›</span></button></div></section><section class="account-section"><h3>Orbyte</h3><div class="card"><button class="list-button" data-action="rewards-open">Plus and rewards <span class="chevron">›</span></button><button class="list-button" data-action="wrapped-open">Wrapped 2026 · 2027 gift <span class="chevron">›</span></button>${s.availableSurvey?`<button class="list-button" data-action="survey-open">${escape(s.availableSurvey.prompt_title||'Share feedback')} <span class="chevron">›</span></button>`:''}</div></section><section class="account-section"><h3>Preferences and safety</h3><div class="card"><button class="list-button" data-action="theme-2027">${document.documentElement.dataset.pwaTheme==='2027'?'Turn off 2027 theme':'Use 2027 theme'} <span class="chevron">›</span></button><button class="list-button" data-action="notifications-open">Notifications <span class="chevron">›</span></button><button class="list-button" data-action="security-open">Account and security <span class="chevron">›</span></button><button class="list-button" data-action="mail-alias">Create email <span class="chevron">›</span></button><button class="list-button" data-action="safety-open">Safety and account standing <span class="chevron">›</span></button><button class="list-button" data-action="saved-settings">Saved messages and reminders <span class="chevron">›</span></button>${installed?'':`<button class="list-button" data-action="install">Install Orbyte <span class="chevron">›</span></button>`}</div></section><section class="account-section"><h3>Help</h3><div class="card"><button class="list-button" data-action="support-open">Help and support <span class="chevron">›</span></button></div></section>${["owner","admin"].includes(s.me?.role)?`<section class="account-section"><h3>Administration</h3><div class="card"><button class="list-button" data-action="admin-logs-open">Activity logs <span class="chevron">›</span></button></div></section>`:''}<button class="button secondary full account-signout" data-action="logout">Sign out</button>`;
    }
    if(s.tab==='map')body=`${button('Search places','map-places-open','secondary full')}${body}`;
    this.innerHTML = `<div class="shell"><header class="toolbar"><h1>${names[s.tab]}</h1>${s.tab==='servers'&&s.selectedServer?button('Settings','server-settings','plain'):''}</header><main class="content"><div class="content-inner">${body}</div></main><nav class="tabbar" aria-label="Main navigation">${Object.entries(names).map(([key,name]) => `<button data-tab="${key}" class="${s.tab===key?'active':''}" ${s.tab===key?'aria-current="page"':''}><span>${{servers:'▦',messages:'◉',email:'✉',friends:'♧',map:'⌖',feed:'▤',you:'●'}[key]}</span>${name}</button>`).join('')}</nav></div>`;
    if(s.tab==='friends'&&!s.friendSuggestions&&!s.friendSuggestionLoading){s.friendSuggestionLoading=true;this.loadFriendSuggestions().finally(()=>{s.friendSuggestionLoading=false;});}
    if(s.tab==='map'&&!s.mapError)this.drawMap();
  }
  renderClips() {
    const s=this.state;
    const clips=s.clips||[],used=Number(s.clipsUsed||0),limit=Number(s.clipsLimit||1);
    const recorder=this.clipCapture?`<div class="card"><strong>Screen capture is on</strong><p class="hint">Orbyte keeps only the most recent 30 seconds. Choose a window or screen in the browser’s share prompt.</p>${button('Save last 30 seconds','clip-save','full')}${button('Stop sharing','clip-stop','plain full')}</div>`:`<div class="card"><h3>Clip a live stream</h3><p class="hint">Start sharing a stream window, then save up to its last 30 seconds. Capture starts only after you choose a window.</p>${button('Start screen capture','clip-start','secondary full')}</div>`;
    const cards=clips.map(clip=>`<article class="card"><div class="row"><strong>${escape(clip.title||'Stream clip')}</strong><span class="hint">${Math.min(30,Number(clip.duration_seconds||0)).toFixed(1)} sec</span></div><p class="hint">${escape(new Date(Number(clip.created_at||Date.now())).toLocaleString())}</p><div data-clip-player="${escape(clip.id)}"><button type="button" class="button secondary full" data-clip-play="${escape(clip.id)}">Play clip</button></div><button type="button" class="button plain full" data-clip-delete="${escape(clip.id)}">Delete clip</button></article>`).join('');
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','clips-close')}<h1>Your clips</h1>${button('↻','clips-reload','plain')}</header><main class="content"><div class="content-inner"><h2 class="large-title">Clips</h2><p class="hint">${used} of ${limit} saved clip${limit===1?'':'s'} · ${s.clipsPlus?'Orbyte Plus':'Free plan'} · up to 30 seconds each</p><p class="error" role="alert">${escape(s.clipsError||'')}</p><p class="hint">${escape(s.clipsStatus||'')}</p>${recorder}<div class="card"><h3>Upload a clip</h3><p class="hint">Choose a video up to 30 seconds (30 MB max).</p>${button('Choose video','clip-upload-open','secondary full')}<input type="file" name="clip-file" accept="video/webm,video/mp4,video/quicktime" hidden></div><h3>Saved clips</h3>${cards||'<div class="card"><p class="empty">Your saved clips will appear here.</p></div>'}</div></main></div>`;
  }
  async loadClips() {
    const s=this.state;s.clipsLoading=true;s.clipsError='';s.clipsStatus='Loading your clips…';this.renderClips();
    try {const result=await request('/api/clips');s.clips=result.clips||[];s.clipsLimit=Number(result.limit||1);s.clipsUsed=Number(result.used??s.clips.length);s.clipsPlus=!!result.plus_active;s.clipsStatus='';}
    catch(error){s.clipsError=error.message;s.clipsStatus='';}
    finally{s.clipsLoading=false;if(s.page==='clips')this.renderClips();}
  }
  setClipError(message) { this.state.clipsError=message;this.state.clipsStatus='';if(this.state.page==='clips')this.renderClips(); }
  async uploadSelectedClip(file) {
    if(!file)return;
    const s=this.state;
    if(Number(s.clipsUsed||0)>=Number(s.clipsLimit||1))throw new Error('You have reached your saved clip limit. Delete a clip or upgrade to Orbyte Plus.');
    if(file.size>30*1024*1024)throw new Error('Clips must be 30 MB or smaller.');
    if(!['video/webm','video/mp4','video/quicktime'].includes(file.type))throw new Error('Choose a WebM, MP4, or QuickTime video.');
    const probe=document.createElement('video');probe.preload='metadata';probe.src=URL.createObjectURL(file);
    try {await new Promise((resolve,reject)=>{probe.onloadedmetadata=resolve;probe.onerror=()=>reject(new Error('Could not read the selected video.'));});if(!Number.isFinite(probe.duration)||probe.duration<=0||probe.duration>30.05)throw new Error('Choose a video that is 30 seconds or shorter.');}
    finally {URL.revokeObjectURL(probe.src);}
    s.clipsStatus='Uploading clip…';s.clipsError='';this.renderClips();
    const body=new FormData();body.set('clip',file);body.set('duration_seconds',String(Math.min(30,probe.duration)));body.set('title',file.name.replace(/\.[^.]+$/,'').slice(0,120));
    try {await request('/api/clips',{method:'POST',body});s.clipsStatus='Clip saved.';await this.loadClips();}
    catch(error){this.setClipError(error.message);}
  }
  async startClipCapture() {
    if(Number(this.state.clipsUsed||0)>=Number(this.state.clipsLimit||1))throw new Error('You have reached your saved clip limit. Delete a clip or upgrade to Orbyte Plus.');
    if(!navigator.mediaDevices?.getDisplayMedia||!window.MediaRecorder)throw new Error('This browser does not support screen capture. You can upload a clip instead.');
    const stream=await navigator.mediaDevices.getDisplayMedia({video:true,audio:true});
    const mimeType=['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(type=>MediaRecorder.isTypeSupported(type))||'';
    const recorder=new MediaRecorder(stream,mimeType?{mimeType}:undefined);this.clipChunks=[];this.clipStartedAt=Date.now();
    recorder.ondataavailable=event=>{if(!event.data?.size)return;this.clipChunks.push({blob:event.data,at:Date.now()});const cutoff=Date.now()-31000;while(this.clipChunks.length>2&&this.clipChunks[1].at<cutoff)this.clipChunks.splice(1,1);};
    recorder.onstop=()=>{stream.getTracks().forEach(track=>track.stop());this.clipCapture=null;this.clipChunks=[];if(this.state.page==='clips')this.renderClips();};
    stream.getVideoTracks()[0]?.addEventListener('ended',()=>{if(recorder.state!=='inactive')recorder.stop();});
    recorder.start(1000);this.clipCapture={recorder,stream};this.state.clipsError='';this.state.clipsStatus='';this.renderClips();
  }
  async saveCapturedClip() {
    const chunks=this.clipChunks.slice(),capture=this.clipCapture;if(!capture||chunks.length<2)throw new Error('Wait a few seconds so Orbyte can build a clip.');
    if(Number(this.state.clipsUsed||0)>=Number(this.state.clipsLimit||1))throw new Error('You have reached your saved clip limit. Delete a clip or upgrade to Orbyte Plus.');
    const now=Date.now(),recent=chunks.filter((item,index)=>index===0||item.at>=now-30000),blob=new Blob(recent.map(item=>item.blob),{type:capture.recorder.mimeType||'video/webm'});
    if(blob.size>30*1024*1024)throw new Error('This capture is larger than 30 MB. Try a shorter clip or a lower resolution.');
    const duration=Math.min(30,Math.max(1,(now-Math.max(this.clipStartedAt,now-30000))/1000));
    const file=new File([blob],`orbyte-clip-${Date.now()}.webm`,{type:blob.type||'video/webm'});const body=new FormData();body.set('clip',file);body.set('duration_seconds',String(duration));body.set('title','Stream clip');
    this.state.clipsStatus='Saving the last 30 seconds…';this.state.clipsError='';this.renderClips();
    try {await request('/api/clips',{method:'POST',body});this.state.clipsStatus='Clip saved.';await this.loadClips();}
    catch(error){this.setClipError(error.message);}
  }
  stopClipCapture() {if(this.clipCapture?.recorder?.state!=='inactive')this.clipCapture?.recorder?.stop();else this.clipCapture?.stream?.getTracks().forEach(track=>track.stop());this.clipCapture=null;this.clipChunks=[];}
  backgroundPath(conversation) {
    return `/api/${conversation.kind === 'dm' ? 'dms' : 'channels'}/${id(conversation.id)}/background`;
  }
  applyConversationBackground(conversation) {
    if (this.state.conversation !== conversation) return;
    const shell = this.querySelector('.pwa-chat-background');
    if (!shell) return;
    const background = conversation.background;
    shell.classList.toggle('has-conversation-background', !!(background && !background.hidden && (background.preset || background.custom_url)));
    if (background && !background.hidden && ['aurora', 'dusk', 'tide'].includes(background.preset)) {
      shell.dataset.chatBackground = background.preset;
    } else delete shell.dataset.chatBackground;
    const wallpaper = background && !background.hidden ? safeImageURL(background.custom_url) : '';
    if (wallpaper) {
      shell.dataset.chatBackgroundImage = 'true';
      shell.style.setProperty('--chat-background-image', `url("${wallpaper.replace(/["\\]/g, '\\$&')}")`);
    } else {
      delete shell.dataset.chatBackgroundImage;
      shell.style.removeProperty('--chat-background-image');
    }
    const action = shell.querySelector('[data-action="chat-background"]');
    if (action) action.hidden = !background;
  }
  async openConversationBackground() {
    const conversation = this.state.conversation;
    if (!conversation?.background) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'chat-background-dialog';
    dialog.setAttribute('aria-label', 'Chat background');
    dialog.innerHTML = '<h2>Chat background</h2><div class="background-options"></div><output role="status"></output><footer></footer>';
    const options = dialog.querySelector('.background-options'), footer = dialog.querySelector('footer');
    const status = dialog.querySelector('output');
    const makeButton = (label, action) => {
      const control = document.createElement('button');
      control.type = 'button';
      control.className = 'button secondary';
      control.textContent = label;
      control.onclick = action;
      return control;
    };
    const save = async change => {
      dialog.querySelectorAll('button').forEach(button => { button.disabled = true; });
      try {
        conversation.background = await request(this.backgroundPath(conversation), {method:'PATCH', body:change});
        this.applyConversationBackground(conversation);
        dialog.close();
      } catch (error) {
        status.textContent = error.message;
        dialog.querySelectorAll('button').forEach(button => { button.disabled = false; });
      }
    };
    if (conversation.background.can_edit) {
      for (const [preset, name] of [['aurora', 'Aurora'], ['dusk', 'Dusk'], ['tide', 'Tide'], [null, 'Default']]) {
        const control = makeButton(name, () => save({preset}));
        control.setAttribute('aria-pressed', String(conversation.background.preset === preset));
        const swatch = document.createElement('span');
        swatch.className = 'chat-background-swatch';
        if (preset) swatch.dataset.chatBackground = preset;
        control.prepend(swatch);
        options.append(control);
      }
    }
    const hidden = conversation.background.hidden;
    footer.append(makeButton(hidden ? 'Show for me' : 'Hide for me', () => save({hidden:!hidden})),
      makeButton('Close', () => dialog.close()));
    dialog.addEventListener('close', () => dialog.remove(), {once:true});
    document.body.append(dialog);
    dialog.showModal();
  }
  renderConversation() {
    const s = this.state, c = s.conversation, dm=c?.kind==='dm'?s.dms.find(item=>item.id===c.id):null;
    this.innerHTML = `<div class="shell pwa-chat-background"><header class="toolbar">${button('‹ Back','back')}<h1>${escape(c.name)}</h1>${dm?.is_group&&dm.owner_id===s.me?.id?button('Rename','group-rename','plain'):''}${c.kind==='dm'&&!dm?.is_group?button('Call','start-call'):''}${button('Poll','poll-open')}<button type="button" class="button plain" data-action="chat-background" aria-label="Chat background" title="Chat background" hidden>Background</button>${c.kind==='channel'?button('Threads','threads-open'):''}</header><main class="content chat"><div class="messages" aria-live="polite">${c.hasMore?button(this.loadingOlder?'Loading…':'Load older messages','load-older'):''}${s.messages.map(message => this.messageHTML(message)).join('') || '<p class="empty">No messages yet.</p>'}</div>${this.reply?`<div class="reply-bar">Replying to ${escape(this.reply.display_name||this.reply.username||'a message')}${button('Cancel','cancel-reply')}</div>`:''}${this.files.length?`<div class="reply-bar">${this.files.map(file=>escape(file.name)).join(', ')} ${button('Remove files','clear-files')}</div>`:''}<form class="composer" data-form="message"><label class="attach-button" aria-label="Attach files">＋<input type="file" name="files" multiple hidden></label><textarea name="content" aria-label="Message" placeholder="Message · start with @silent to skip notifications" title="Start a message with @silent to send without notifications" rows="1" maxlength="2000">${escape(this.draft)}</textarea><button class="button" aria-label="Send message">↑</button></form>${this.editing?`<div class="message-modal" role="dialog" aria-modal="true" aria-label="Edit message"><form class="message-modal-card" data-form="edit-message"><h2>Edit message</h2><textarea name="content" maxlength="2000" rows="5" aria-label="Message text">${escape(this.editing.content||'')}</textarea><div>${button('Cancel','cancel-edit')}<button class="button">Save</button></div></form></div>`:''}</main></div>`;
    this.applyConversationBackground(c);
    const target=s.highlightMessageID?this.querySelector(`#message-${CSS.escape(s.highlightMessageID)}`):null;
    const messages = this.querySelector('.messages');
    if(target){target.scrollIntoView({block:'center',behavior:'smooth'});s.highlightMessageID=null;}
    else messages.scrollTop = messages.scrollHeight;
  }
  renderServerSearch() {
    const s=this.state,server=s.servers.find(item=>item.id===s.selectedServer),kind=s.serverSearchKind||'messages';
    const channels=s.channels.filter(item=>item.server_id===s.selectedServer&&!['voice','stage','map','location'].includes(String(item.channel_kind||item.type||'').toLowerCase()));
    const body=kind==='messages'?(s.serverSearchResults||[]).map(item=>`<button class="list-button search-result" data-search-message="${escape(item.id)}">${avatar(item)}<span class="detail"><strong>${escape(item.display_name||item.username||'Member')} · #${escape(item.channel_name||'channel')}</strong><small>${escape(item.content||'Attachment or media message')}</small><small>${escape(new Date(Number(item.created_at)).toLocaleString())}</small></span><span class="chevron">›</span></button>`).join(''):(s.serverSearchResults||[]).map(item=>`<button class="list-button search-result" data-user-profile="${escape(item.id)}">${avatar(item)}<span class="detail"><strong>${escape(item.display_name||item.username)}</strong><small>@${escape(item.username)}${item.discriminator?`#${escape(item.discriminator)}`:''}${item.role_names?` · ${escape(item.role_names)}`:''}</small></span><span class="chevron">›</span></button>`).join('');
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','server-search-close')}<h1>Search ${escape(server?.name||'server')}</h1></header><main class="content"><div class="content-inner"><div class="segmented"><button type="button" data-search-kind="messages" class="${kind==='messages'?'active':''}">Messages</button><button type="button" data-search-kind="members" class="${kind==='members'?'active':''}">Members</button></div><form data-form="server-search"><div class="card channel-create"><label for="server-search-query">${kind==='messages'?'Search messages':'Find a member'}</label><input id="server-search-query" name="query" type="search" value="${escape(s.serverSearchQuery||'')}" minlength="${kind==='messages'?2:1}" maxlength="100" placeholder="${kind==='messages'?'At least 2 characters':'Name or username'}" required>${kind==='messages'?`<label for="server-search-channel">Channel</label><select id="server-search-channel" name="channel_id"><option value="">All channels</option>${channels.map(item=>`<option value="${escape(item.id)}" ${s.serverSearchChannel===item.id?'selected':''}># ${escape(item.name)}</option>`).join('')}</select>`:''}<button class="button full" ${s.serverSearchLoading?'disabled':''}>${s.serverSearchLoading?'Searching…':'Search'}</button></div></form>${s.serverSearchError?`<p class="error" role="alert">${escape(s.serverSearchError)}</p>`:''}${s.serverSearchLoading?'<p class="empty">Searching this server…</p>':s.serverSearchDone?`<div class="card">${body||`<p class="empty">No ${kind} found.</p>`}</div>`:'<p class="hint">Search only includes channels and members you can access.</p>'}</div></main></div>`;
    if(!s.serverSearchQuery)this.querySelector('#server-search-query')?.focus({preventScroll:true});
  }
  async searchServer(query, channelID='') {
    const s=this.state,serverID=s.selectedServer,kind=s.serverSearchKind||'messages';
    if(!serverID)throw new Error('Choose a server first.');
    if(query.trim().length<(kind==='messages'?2:1))throw new Error(kind==='messages'?'Enter at least 2 characters.':'Enter a name or username.');
    s.serverSearchQuery=query.trim();s.serverSearchChannel=channelID;s.serverSearchLoading=true;s.serverSearchError='';s.serverSearchDone=false;s.page='server-search';this.renderServerSearch();
    try {const params=new URLSearchParams({server_id:serverID,q:s.serverSearchQuery});if(kind==='messages'&&channelID)params.set('channel_id',channelID);const result=await request(`/api/search/${kind}?${params}`);if(s.page!=='server-search'||s.selectedServer!==serverID)return;s.serverSearchResults=result.results||[];s.serverSearchDone=true;}
    catch(error){s.serverSearchError=error.message;s.serverSearchResults=[];s.serverSearchDone=true;}
    finally{s.serverSearchLoading=false;if(s.page==='server-search')this.renderServerSearch();}
  }
  async openSearchMessage(messageID) {
    const s=this.state,message=(s.serverSearchResults||[]).find(item=>item.id===messageID);
    if(!message)throw new Error('That search result is no longer available.');
    const channel=s.channels.find(item=>item.id===message.channel_id)||{id:message.channel_id,name:message.channel_name||'Channel',server_id:message.server_id};
    const before=Number(message.created_at)+1;
    const data=await request(`/api/channels/${id(channel.id)}/messages?limit=50&before_ts=${encodeURIComponent(before)}`);
    if(!(data.messages||[]).some(item=>item.id===message.id))throw new Error('That message could not be loaded. It may have been deleted or you may no longer have access.');
    s.selectedServer=channel.server_id||s.selectedServer;s.tab='servers';s.highlightMessageID=message.id;s.conversation={kind:'channel',id:channel.id,name:channel.name||message.channel_name||'Channel',hasMore:!!data.has_more};s.messages=data.messages||[];s.reply=null;s.editing=null;s.files=[];s.page='app';this.render();
    request(`/api/channels/${id(channel.id)}/read`,{method:'POST'}).catch(()=>{});
  }
  messageHTML(message) {
    const mine=message.user_id===this.state.me?.id || message.author_id===this.state.me?.id;
    const attachments=(message.attachments||[]).map(attachment=>`<button type="button" class="attachment" data-attachment="${escape(attachment.id)}">📎 ${escape(attachment.file_name || 'Attachment')}</button>`).join('');
    const reactions=(message.reactions||[]).map(reaction=>`<button type="button" class="reaction" data-react="${escape(message.id)}" data-emoji="${escape(reaction.emoji)}">${escape(reaction.emoji)} ${Number(reaction.count||0)}</button>`).join('');
    const poll=message.poll?`<div class="poll"><strong>${escape(message.poll.question)}</strong>${(message.poll.options||[]).map(option=>`<button type="button" data-poll-vote="${escape(message.poll.id)}" data-poll-option="${escape(option.id)}" class="poll-choice ${option.mine?'selected':''}"><span>${escape(option.label)}</span><span>${Number(option.votes||0)}</span></button>`).join('')}<small>${message.poll.multiple?'Choose more than one option':'Choose one option'}</small></div>`:'';
    return `<article id="message-${escape(message.id)}" class="message ${mine?'mine':''} ${this.state.highlightMessageID===message.id?'search-highlight':''}"><small>${escape(message.display_name||message.username||'')}${message.edited_at?' · edited':''}</small>${message.reply?`<div class="reply-preview">${escape(message.reply.display_name||'Reply')}: ${escape(message.reply.content||'')}</div>`:''}<span>${message.poll&&message.content===message.poll.question?'':escape(message.content||'')}</span>${attachments}${poll}<div class="message-actions">${reactions}${this.state.conversation?.kind==='channel'?`<button type="button" data-message-thread="${escape(message.id)}">${message.thread_id?'Open thread':'Start thread'}</button>`:''}<button type="button" data-reply="${escape(message.id)}">Reply</button><button type="button" data-react="${escape(message.id)}" data-emoji="👍" aria-label="React with thumbs up">👍</button><button type="button" data-report="${escape(message.id)}">Report</button><button type="button" data-remind="${escape(message.id)}">Remind me</button>${mine?`<button type="button" data-edit="${escape(message.id)}">Edit</button><button type="button" data-delete="${escape(message.id)}">Delete</button>`:''}</div></article>`;
  }
  renderCallOverlay() {
    this.querySelector('.call-overlay')?.remove();
    if (!this.state.me || ['auth','loading','restore'].includes(this.state.page)) return;
    const call=this.calls.current, incoming=this.calls.incoming;
    if (!call && !incoming) return;
    const panel=document.createElement('section'); panel.className='call-overlay'; panel.setAttribute('role','dialog'); panel.setAttribute('aria-label',call?'Orbyte call':'Incoming call');
    if (call) {
      panel.innerHTML=`<div class="call-panel"><div class="call-symbol">☎</div><h2>${escape(call.title)}</h2><p aria-live="polite">${escape(call.status)}</p><p>${escape((call.participants || []).map(p=>p.display_name || p.username || 'Member').join(', '))}</p>${call.audioBlocked?button('Enable audio','call-audio-unlock','secondary'):''}<div class="call-actions">${button(call.muted?'Unmute':'Mute','call-mute','secondary')}${button(call.deafened?'Enable sound':'Mute sound','call-sound','secondary')}${button('End call','call-end','danger')}</div></div>`;
    } else {
      panel.innerHTML=`<div class="call-panel"><div class="call-symbol">☎</div><h2>${escape(incoming.display_name || 'Incoming call')}</h2><p>is calling you on Orbyte</p><div class="call-actions">${button('Decline','call-reject','danger')}${button('Answer','call-accept','primary')}</div></div>`;
    }
    this.append(panel);
  }
  toast(message) { const el = document.createElement('div'); el.className='toast'; el.setAttribute('role','status'); el.textContent=message; this.append(el); setTimeout(() => el.remove(), 3000); }
  async onClick(event) {
    const target = event.target.closest('button'); if (!target) return;
    const s=this.state;
    try {
      if (target.dataset.action === 'chat-background') await this.openConversationBackground();
      else if (target.dataset.action === 'beta-accept') {
        localStorage.setItem(this.betaConsentKey(), String(Date.now()));
        s.page=s.betaReturnPage||'app'; s.betaReturnPage=null; this.render();
        if(s.page==='app' && !s.conversation) await this.showServerOnboarding(s.selectedServer);
        this.offerInstall();
      }
      else if (target.dataset.action === 'beta-stable') { location.href='https://orbyte.fun/pwa/'; }
      else if (target.dataset.action === 'folder-create') { s.page='folder-create';this.render(); }
      else if (target.dataset.action === 'server-search-open') {s.serverSearchKind='messages';s.serverSearchQuery='';s.serverSearchChannel='';s.serverSearchResults=[];s.serverSearchDone=false;s.serverSearchError='';s.page='server-search';this.renderServerSearch();}
      else if (target.dataset.action === 'server-search-close') {s.page='app';this.render();}
      else if (target.dataset.action === 'folder-create-close') { s.page='app';this.render(); }
      else if (target.dataset.folderDelete) { const folder=s.serverFolders.find(item=>item.id===target.dataset.folderDelete);if(!folder)return;if(!confirm(`Delete the "${folder.name}" folder? Its servers will stay in your account.`))return;s.serverFolders=s.serverFolders.filter(item=>item.id!==folder.id);s.expandedFolders=(s.expandedFolders||[]).filter(folderID=>folderID!==folder.id);this.saveServerFolders();this.render(); }
      else if (target.dataset.mode) { s.mode=target.dataset.mode; s.error=''; this.render(); }
      else if (target.dataset.serverMode) { s.serverMode=target.dataset.serverMode; s.error='';this.render(); }
      else if (target.dataset.tab) { s.tab=target.dataset.tab; if(s.tab==='feed')await this.loadFeed();else if(s.tab==='map')await this.loadMap();else if(s.tab==='email')await this.loadMailbox();else this.render(); }
      else if (target.dataset.mailboxTab) { s.mailboxTab=target.dataset.mailboxTab;this.render(); }
      else if (target.dataset.mailOpen) { s.mailBusy=true;s.mailError='';try{const result=await request(`/api/mailbox/messages/${id(target.dataset.mailOpen)}`);s.mailMessage=result.message;s.page='mail-detail';this.renderMailbox();}catch(error){this.toast(error.message);}finally{s.mailBusy=false;} }
      else if (target.dataset.action==='mail-compose') { s.page='mail-compose';s.mailError='';this.renderMailbox(); }
      else if (target.dataset.action==='mail-alias') { if(s.mailbox?.alias){s.page='app';s.tab='email';await this.loadMailbox();}else{s.page='mail-alias';s.mailError='';this.renderMailbox();} }
      else if (target.dataset.action==='mailbox-close') { if(s.page==='mail-compose'||s.page==='mail-alias'||s.page==='mail-detail'){s.page='app';s.tab='email';this.render();}else{s.page='app';this.render();} }
      else if (target.dataset.action==='mail-notice-dismiss') {localStorage.setItem('orbyte.mail.notice.dismissed','1');this.render();}
      else if (target.dataset.server) { s.selectedServer=target.dataset.server; const data=await request(`/api/servers/${id(s.selectedServer)}/channels`); s.channels=s.channels.filter(c=>c.server_id!==s.selectedServer).concat(data.channels || []);s.categories=s.categories.filter(c=>c.server_id!==s.selectedServer).concat(data.categories||[]);this.render(); await this.showServerOnboarding(s.selectedServer); }
      else if (target.dataset.searchKind) {s.serverSearchKind=target.dataset.searchKind;s.serverSearchResults=[];s.serverSearchDone=false;this.renderServerSearch();}
      else if (target.dataset.searchMessage) await this.openSearchMessage(target.dataset.searchMessage);
      else if (target.dataset.channel) { const c=s.channels.find(x=>x.id===target.dataset.channel); if(c)await this.openChannel(c); }
      else if (target.dataset.report) { s.reportMessageID=target.dataset.report;s.reportError='';s.page='message-report';this.render(); }
      else if (target.dataset.remind) { const message=s.messages.find(item=>item.id===target.dataset.remind);s.reminderSourceMessageID=message?.id||null;s.reminderSourceKind=s.conversation?.kind||null;s.reminderDraft=message?.content?.slice(0,500)||'';await this.loadReminders();this.querySelector('#reminder-text')?.focus(); }
      else if (target.dataset.reminderDelete) { if(!confirm('Cancel this reminder?'))return;await request(`/api/reminders/${id(target.dataset.reminderDelete)}`,{method:'DELETE'});await this.loadReminders();this.toast('Reminder cancelled.'); }
      else if (target.dataset.memberKick) { const member=s.serverMembers?.find(item=>item.id===target.dataset.memberKick);if(!member||!confirm(`Remove ${member.display_name||member.username} from this server?`))return;await request(`/api/servers/${id(s.serverSettingsID)}/members/${id(member.id)}`,{method:'DELETE'});await this.refreshServerSettingsMembers();this.toast('Member removed.'); }
      else if (target.dataset.memberBan) { const member=s.serverMembers?.find(item=>item.id===target.dataset.memberBan);if(!member||!confirm(`Ban ${member.display_name||member.username} from this server?`))return;await request(`/api/servers/${id(s.serverSettingsID)}/bans`,{method:'POST',body:{user_id:member.id,reason:''}});await this.refreshServerSettingsMembers();this.toast('Member banned.'); }
      else if (target.dataset.channelPermissions) await this.loadChannelPermissions(target.dataset.channelPermissions);
      else if (target.dataset.permissionTarget) {const [type,targetID]=target.dataset.permissionTarget.split(':',2);const source=type==='role'?s.permissionRoles:s.permissionMembers;const item=source?.find(value=>value.id===targetID);if(!item)return;const overwrite=s.permissionSnapshot?.overwrites?.find(value=>value.target_type===type&&value.target_id===targetID);s.permissionTarget={type,id:targetID,name:type==='role'?item.name:(item.display_name||item.username)};s.permissionDraft={allow:Number(overwrite?.allow_permissions||0),deny:Number(overwrite?.deny_permissions||0)};s.page='channel-permission-edit';this.render();}
      else if (target.dataset.roleMove) await this.moveServerRole(target.dataset.roleMove,Number(target.dataset.direction||0));
      else if (target.dataset.roleDelete) { const role=s.serverRoles?.find(item=>item.id===target.dataset.roleDelete);if(!role||role.is_default||!confirm(`Delete the ${role.name} role? Members will lose it and its permissions.`))return;await request(`/api/servers/${id(s.serverSettingsID)}/roles/${id(role.id)}`,{method:'DELETE'});await this.refreshServerSettingsRoles();await this.refreshServerSettingsMembers();this.toast('Role deleted.'); }
      else if (target.dataset.channelDelete) { if(!confirm('Delete this channel and its messages? This cannot be undone.'))return;await request(`/api/channels/${id(target.dataset.channelDelete)}`,{method:'DELETE'});await this.refreshServerSettingsChannels();this.toast('Channel deleted.'); }
      else if (target.dataset.categoryDelete) { if(!confirm('Delete this category? Channels will remain in the server.'))return;await request(`/api/categories/${id(target.dataset.categoryDelete)}`,{method:'DELETE'});await this.refreshServerSettingsChannels();this.toast('Category deleted.'); }
      else if (target.dataset.action === 'server-delete') { if(!confirm('Delete this server permanently? This also removes its channels and cannot be undone.'))return;if(!confirm('Confirm permanent deletion of this server.'))return;await request(`/api/servers/${id(s.serverSettingsID)}`,{method:'DELETE'});s.servers=s.servers.filter(item=>item.id!==s.serverSettingsID);s.channels=s.channels.filter(item=>item.server_id!==s.serverSettingsID);s.categories=s.categories.filter(item=>item.server_id!==s.serverSettingsID);s.serverSettingsID=null;s.selectedServer=s.servers[0]?.id||null;s.page='app';this.render();this.toast('Server deleted.');}
      else if (target.dataset.forumPost) await this.openForumPost(target.dataset.forumPost);
      else if (target.dataset.story) {const story=s.stories?.find(item=>item.id===target.dataset.story);if(story){s.activeStory=story;s.page='story';this.render();if(!story.viewed){request(`/api/stories/${id(story.id)}/view`,{method:'POST'}).then(()=>{story.viewed=true;}).catch(()=>{});}}}
      else if (target.dataset.feedPost) await this.openPost(target.dataset.feedPost);
      else if (target.dataset.followType && target.dataset.followId) {const type=target.dataset.followType,targetID=target.dataset.followId;if(!['server','channel'].includes(type))return;const item=s.feedSources?.[`${type}s`]?.find(source=>source.id===targetID);if(!item)return;await request(`/api/feed/follows/${type}/${id(targetID)}`,{method:item.followed?'DELETE':'PUT'});item.followed=!item.followed;this.render();this.loadFeed().catch(()=>{});}
      else if (target.dataset.feedDelete) {if(!confirm('Delete this post?'))return;await request(`/api/posts/${id(target.dataset.feedDelete)}`,{method:'DELETE'});s.feed=s.feed.filter(item=>item.id!==target.dataset.feedDelete);this.render();}
      else if (target.dataset.inviteShare) {const url=`${location.origin}/i/${encodeURIComponent(target.dataset.inviteShare)}`;if(navigator.share)await navigator.share({title:'Join my Orbyte server',url});else{await navigator.clipboard.writeText(url);this.toast('Invite link copied.');}}
      else if (target.dataset.inviteRevoke) {if(!confirm('Revoke this invite?'))return;await request(`/api/servers/${id(s.serverSettingsID)}/invites/${id(target.dataset.inviteRevoke)}`,{method:'DELETE'});await this.loadServerSettings(s.serverSettingsID);}
      else if (target.dataset.feedChannel) {const channel=s.channels.find(item=>item.id===target.dataset.feedChannel);if(channel){s.tab='servers';s.selectedServer=channel.server_id;await this.openChannel(channel);}else this.toast('This channel is unavailable.');}
      else if (target.dataset.eventDelete) {if(!confirm('Delete this event?'))return;await request(`/api/calendar-events/${id(target.dataset.eventDelete)}`,{method:'DELETE'});await this.loadCalendar();this.toast('Event deleted.');}
      else if (target.dataset.dm) { const dm=s.dms.find(x=>x.id===target.dataset.dm); await this.openConversation('dm',dm.id,dm.display_name||dm.name||'Message',{is_group:!!dm.is_group,owner_id:dm.owner_id}); }
      else if (target.dataset.friend) { const result=await request('/api/dms',{method:'POST',body:{user_id:target.dataset.friend}}); await this.bootstrap(); const dm=s.dms.find(x=>x.id===result.conversation_id); await this.openConversation('dm',result.conversation_id,dm?.display_name||'Message'); }
      else if (target.dataset.userProfile) await this.loadUserProfile(target.dataset.userProfile);
      else if (target.dataset.suggestionAdd) {await request('/api/friends/requests',{method:'POST',body:{user_id:target.dataset.suggestionAdd}});await this.loadFriendSuggestions();this.toast('Friend request sent.');}
      else if (target.dataset.supportRequest) await this.loadSupportRequest(target.dataset.supportRequest);
      else if (target.dataset.supportArticle) await this.loadSupportArticle(target.dataset.supportArticle);
      else if (target.dataset.supportSection) {s.supportSection=target.dataset.supportSection;this.render();}
      else if (target.dataset.mapPlace) {const place=s.mapPlaceResults?.find(item=>item.place_id===target.dataset.mapPlace);if(place)await this.loadMapPlace(place);}
      else if (target.dataset.friendAccept || target.dataset.friendDecline) { const accept=!!target.dataset.friendAccept;const requestID=target.dataset.friendAccept||target.dataset.friendDecline;await request(`/api/friends/requests/${id(requestID)}/${accept?'accept':'decline'}`,{method:'POST'});await this.bootstrap(); }
      else if (target.dataset.messageRequestAccept || target.dataset.messageRequestDecline) {const accept=!!target.dataset.messageRequestAccept,requestID=target.dataset.messageRequestAccept||target.dataset.messageRequestDecline;await request(`/api/message-requests/${id(requestID)}/${accept?'accept':'decline'}`,{method:'POST'});s.messageRequests=(s.messageRequests||[]).filter(item=>item.id!==requestID);if(accept){await this.bootstrap({onboarding:false});s.tab='messages';const dm=s.dms.find(item=>item.id===requestID);this.render();if(dm)await this.openConversation('dm',dm.id,dm.display_name||dm.name||'Message');}else this.render();this.toast(accept?'Message request accepted.':'Message request declined.');}
      else if (target.dataset.reply) { this.reply=s.messages.find(m=>m.id===target.dataset.reply);this.render();this.querySelector('.composer textarea')?.focus(); }
      else if (target.dataset.edit) { this.editing=s.messages.find(m=>m.id===target.dataset.edit);this.render();this.querySelector('[data-form="edit-message"] textarea')?.focus(); }
      else if (target.dataset.action === 'report-close') {s.reportMessageID=null;s.reportError='';s.page='app';this.render();}
      else if (target.dataset.action === 'reminders-open') await this.loadReminders();
      else if (target.dataset.action === 'saved-open') {await request('/api/saved-messages');await this.bootstrap({onboarding:false});const dm=s.dms.find(item=>item.is_saved_messages);if(dm)await this.openConversation('dm',dm.id,dm.display_name||'Saved Messages');else throw new Error('Saved Messages could not be opened.');}
      else if (target.dataset.action === 'saved-settings') await this.loadSavedSettings();
      else if (target.dataset.action === 'saved-settings-close') {s.page='app';this.render();}
      else if (target.dataset.action === 'reminders-close') {s.page='app';s.reminderSourceMessageID=null;s.reminderSourceKind=null;s.reminderDraft='';this.render();}
      else if (target.dataset.delete) { if(!confirm('Delete this message?'))return;const c=s.conversation;await request(messagePath(c,target.dataset.delete),{method:'DELETE'});if(s.conversation===c){s.messages=s.messages.filter(m=>m.id!==target.dataset.delete);this.render();} }
      else if (target.dataset.react) { const c=s.conversation,message=s.messages.find(m=>m.id===target.dataset.react),emoji=target.dataset.emoji,existing=(message?.reactions||[]).find(r=>r.emoji===emoji),mine=(existing?.user_ids||[]).includes(s.me?.id);await request(`${messagePath(c,target.dataset.react)}/reactions`,{method:mine?'DELETE':'POST',body:{emoji}});if(s.conversation===c && message){const reactions=message.reactions||[];if(existing){existing.user_ids=mine?(existing.user_ids||[]).filter(user=>user!==s.me.id):[...(existing.user_ids||[]),s.me.id];existing.count=Math.max(0,Number(existing.count||0)+(mine?-1:1));message.reactions=reactions.filter(r=>r.count>0);}else message.reactions=[...reactions,{emoji,count:1,user_ids:[s.me.id]}];this.render();} }
      else if (target.dataset.attachment) { const attachment=s.messages.flatMap(m=>m.attachments||[]).find(a=>a.id===target.dataset.attachment);if(attachment)await this.openAttachment(attachment); }
      else if (target.dataset.pollVote && target.dataset.pollOption) {await request(`/api/polls/${id(target.dataset.pollVote)}/vote`,{method:'POST',body:{option_id:target.dataset.pollOption}});await this.reloadMessages();}
      else if (target.dataset.messageThread) {const message=s.messages.find(item=>item.id===target.dataset.messageThread);if(!message)return;s.threadFromList=false;if(message.thread_id)await this.openThread(message.thread_id);else{s.threadParentID=message.id;s.error='';s.page='thread-create';this.render();}}
      else if (target.dataset.threadId) {s.threadFromList=true;await this.openThread(target.dataset.threadId);}
      else if (target.dataset.threadDelete) {if(!confirm('Delete this reply?'))return;await request(`/api/thread-messages/${id(target.dataset.threadDelete)}`,{method:'DELETE'});s.threadMessages=s.threadMessages.filter(item=>item.id!==target.dataset.threadDelete);if(s.thread)s.thread.message_count=Math.max(0,Number(s.thread.message_count||0)-1);this.render();}
      else if (target.dataset.wrappedDm) { await request('/api/wrapped/2026/share',{method:'POST',body:{kind:'dm',target_id:target.dataset.wrappedDm}});this.toast('Your recap was shared.'); }
      else if (target.dataset.discoverServer) {s.discoverySelected=s.discovery.find(server=>server.id===target.dataset.discoverServer);if(s.discoverySelected){s.page='discovery-detail';s.error='';this.render();}}
      else if (target.dataset.removePasskey) {s.removePasskey=target.dataset.removePasskey;this.render();}
      else if (target.dataset.endSession) {if(!confirm('Sign out this device?'))return;await request(`/api/account/sessions/${id(target.dataset.endSession)}`,{method:'DELETE'});await this.loadSecurity();this.toast('Session signed out.');}
      else if (target.dataset.action === 'email-change-reset') {s.emailChangePending=false;s.emailChangeAddress='';this.render();}
      else if (target.dataset.action === 'security-logout-others') {if(!confirm('Sign out every other Orbyte session?'))return;const result=await request('/api/account/sessions/logout-others',{method:'POST'});await this.loadSecurity();this.toast(`Signed out ${Number(result.logged_out||0)} other session${Number(result.logged_out)===1?'':'s'}.`);}
      else if (target.dataset.captcha) await this.verifyCaptcha(target.dataset.captcha);
      else if (target.dataset.action === 'install') { s.previousPage=s.page; s.page='install'; this.render(); }
      else if (target.dataset.action === 'server-entry') { s.serverMode='create';s.page='server-entry';s.error='';this.render(); }
      else if (target.dataset.action === 'server-cancel') { s.page='app';s.error='';this.render(); }
      else if (target.dataset.action === 'channel-close') {s.activeChannel=null;s.page='app';this.render();}
      else if (target.dataset.action === 'channel-permissions-close') {s.page='server-settings';this.render();}
      else if (target.dataset.action === 'channel-permission-edit-close') {s.page='channel-permissions';this.render();}
      else if (target.dataset.action === 'channel-permissions-reload') await this.loadChannelPermissions(s.permissionChannel?.id);
      else if (target.dataset.action === 'channel-reload') {if(s.page==='forum')await this.loadForum();else if(s.page==='calendar')await this.loadCalendar();}
      else if (target.dataset.action === 'forum-back') {s.forumPost=null;s.page='forum';this.render();}
      else if (target.dataset.action === 'forum-reload') await this.openForumPost(s.forumPostID);
      else if (target.dataset.action === 'forum-delete') {if(!confirm('Delete this discussion and its replies?'))return;await request(`/api/forum-posts/${id(s.forumPostID)}`,{method:'DELETE'});s.forumPost=null;s.forumPostID=null;s.page='forum';await this.loadForum();this.toast('Discussion deleted.');}
      else if (target.dataset.action === 'feed-refresh') await this.loadFeed();
      else if (target.dataset.action === 'feed-sources-open') await this.loadFeedSources();
      else if (target.dataset.action === 'feed-sources-close') {s.page='app';this.render();}
      else if (target.dataset.action === 'server-settings') await this.loadServerSettings(s.selectedServer);
      else if (target.dataset.action === 'server-settings-reload') await this.loadServerSettings(s.serverSettingsID);
      else if (target.dataset.action === 'server-settings-close') {s.page='app';s.newInvite=null;s.boostCheckoutURL=null;this.render();}
      else if (target.dataset.action === 'server-leave') {if(!confirm('Leave this server? You can rejoin with a valid invite.'))return;await request(`/api/servers/${id(s.serverSettingsID)}/members/@me`,{method:'DELETE'});s.selectedServer=null;await this.bootstrap();this.toast('You left the server.');}
      else if (target.dataset.action === 'server-boost') {const result=await request(`/api/servers/${id(s.serverSettingsID)}/boost/checkout`,{method:'POST',body:{}});const url=new URL(result.purchase_url);if(url.protocol!=='https:')throw new Error('Checkout address is invalid.');s.boostCheckoutURL=url.href;this.render();}
      else if (target.dataset.action === 'poll-open') {s.error='';this.pollOptionCount=2;s.page='poll-create';this.render();}
      else if (target.dataset.action === 'poll-add') {const count=this.pollOptionCount||2;if(count>=10)return;const row=document.createElement('div');row.className='row';row.innerHTML=`<label for="poll-option-${count}">Option ${count+1}</label><input id="poll-option-${count}" name="option" maxlength="80">`;this.querySelector('#poll-options')?.append(row);this.pollOptionCount=count+1;if(this.pollOptionCount>=10)target.remove();}
      else if (target.dataset.action === 'poll-close') {s.error='';s.page='app';this.render();}
      else if (target.dataset.action === 'threads-open') {s.threadFromList=true;await this.loadThreads();}
      else if (target.dataset.action === 'threads-reload') await this.loadThreads();
      else if (target.dataset.action === 'threads-close') {s.page='app';this.render();}
      else if (target.dataset.action === 'thread-create-close') {s.page='app';this.render();}
      else if (target.dataset.action === 'thread-close') {s.page=s.threadFromList?'threads-list':'app';this.render();}
      else if (target.dataset.action === 'thread-refresh') await this.loadThreadMessages(s.thread?.id);
      else if (target.dataset.action === 'thread-older') await this.loadOlderThreadMessages();
      else if (target.dataset.action === 'story-close') {s.activeStory=null;s.page='app';this.render();}
      else if (target.dataset.action === 'story-delete') {if(!confirm('Delete this story?'))return;await request(`/api/stories/${id(s.activeStory.id)}`,{method:'DELETE'});s.stories=s.stories.filter(item=>item.id!==s.activeStory.id);s.activeStory=null;s.page='app';this.render();}
      else if (target.dataset.action === 'post-close') {s.activePost=null;s.page='app';this.render();}
      else if (target.dataset.action === 'post-reload') await this.openPost(s.activePost.id);
      else if (target.dataset.action === 'post-like') {s.postEngagement=await request(`/api/posts/${id(s.activePost.id)}/like`,{method:'POST'});this.render();}
      else if (target.dataset.action === 'post-delete') {if(!confirm('Delete this post?'))return;await request(`/api/posts/${id(s.activePost.id)}`,{method:'DELETE'});s.feed=s.feed.filter(item=>item.id!==s.activePost.id);s.activePost=null;s.page='app';this.render();}
      else if (target.dataset.action === 'discovery-open') {s.discoveryQuery='';await this.loadDiscovery('');}
      else if (target.dataset.action === 'discovery-close') {s.page='app';this.render();}
      else if (target.dataset.action === 'discovery-back') {s.page='discovery';this.render();}
      else if (target.dataset.action === 'discovery-join') {const server=s.discoverySelected;if(server.joined){s.selectedServer=server.id;s.page='app';s.tab='servers';this.render();await this.showServerOnboarding(server.id);}else{s.pending={kind:'join_discovery',serverID:server.id,returnPage:'discovery-detail'};s.captcha=await request('/api/captcha/challenge?action=join_server');s.page='auth';this.render();}}
      else if (target.dataset.action === 'install-close') { localStorage.setItem('orbyte.pwa.install-dismissed','1'); s.page=s.previousPage||'auth'; this.render(); }
      else if (target.dataset.action === 'install-now' && this.installEvent) {
        const prompt = this.installEvent; this.installEvent = null;
        await prompt.prompt();
        const choice = await prompt.userChoice;
        if (choice?.outcome === 'accepted') {
          localStorage.setItem('orbyte.pwa.install-dismissed','1');
          s.installComplete = true;
        }
        this.renderInstall();
      }
      else if (target.dataset.action === 'qr') { s.page='qr';this.render(); }
      else if (target.dataset.action === 'clips-open') {s.clipsError='';s.clipsStatus='';s.page='clips';await this.loadClips();}
      else if (target.dataset.action === 'clips-close') {this.stopClipCapture();this.clipURLs.forEach(url=>URL.revokeObjectURL(url));this.clipURLs=[];s.page='app';this.render();}
      else if (target.dataset.action === 'clips-reload') await this.loadClips();
      else if (target.dataset.action === 'clip-start') await this.startClipCapture();
      else if (target.dataset.action === 'clip-upload-open') this.querySelector('[name="clip-file"]')?.click();
      else if (target.dataset.action === 'clip-stop') {this.stopClipCapture();this.renderClips();}
      else if (target.dataset.action === 'clip-save') await this.saveCapturedClip();
      else if (target.dataset.clipPlay) {
        const clip=s.clips?.find(item=>String(item.id)===target.dataset.clipPlay),host=this.querySelector(`[data-clip-player="${CSS.escape(target.dataset.clipPlay)}"]`);if(!clip||!host)return;
        const mediaPath=clip.media_url||`/api/clips/${id(clip.id)}/media`,url=new URL(mediaPath,location.origin);if(url.origin!==location.origin)throw new Error('Clip media address is invalid.');
        target.disabled=true;target.textContent='Loading…';const response=await fetch(url.href,{headers:{Authorization:`Bearer ${session.token}`},cache:'no-store'});if(!response.ok)throw new Error('Could not load this clip.');const mediaURL=URL.createObjectURL(await response.blob());this.clipURLs.push(mediaURL);host.innerHTML=`<video controls playsinline preload="metadata" src="${escape(mediaURL)}" style="width:100%;border-radius:14px"></video>`;
      }
      else if (target.dataset.clipDelete) {if(!confirm('Delete this clip? This cannot be undone.'))return;await request(`/api/clips/${id(target.dataset.clipDelete)}`,{method:'DELETE'});s.clips=(s.clips||[]).filter(clip=>String(clip.id)!==target.dataset.clipDelete);s.clipsUsed=Math.max(0,Number(s.clipsUsed||0)-1);this.renderClips();this.toast('Clip deleted.');}
      else if (target.dataset.action === 'admin-logs-open' || target.dataset.action === 'admin-logs-reload') await this.loadAdminLogs();
      else if (target.dataset.action === 'christmas-plus-run') await this.runChristmasPlusCampaign();
      else if (target.dataset.action === 'christmas-plus-refresh') await this.loadChristmasPlusStatus();
      else if (target.dataset.action === 'admin-logs-close') {s.adminLogs=null;s.page='app';s.tab='you';this.render();}
      else if (target.dataset.action === 'admin-logs-more') {if(s.adminLogsNextBefore)await this.loadAdminLogs({before:s.adminLogsNextBefore,append:true});}
      else if (target.dataset.action === 'gift-close') {s.plusGiftCode=null;s.plusGift=null;s.page=s.me?'app':'auth';this.render();}
      else if (target.dataset.action === 'gift-retry') await this.loadPlusGift(s.plusGiftCode);
      else if (target.dataset.action === 'gift-login') {s.page='auth';s.mode='login';this.render();}
      else if (target.dataset.action === 'gift-redeem') {if(!s.plusGiftCode||!confirm(`Redeem ${s.plusGift?.duration_label||'this Orbyte Plus gift'} on your account?`))return;await request(`/api/plus-gifts/${id(s.plusGiftCode)}`,{method:'POST',body:{}});await this.loadPlusGift(s.plusGiftCode);this.toast('Plus gift redeemed.');}
      else if (target.dataset.action === 'rewards-open' || target.dataset.action === 'rewards-refresh') await this.loadRewards();
      else if (target.dataset.action === 'rewards-close') {s.page='app';s.tab='you';this.render();}
      else if (target.dataset.rewardsSection) {s.rewardsSection=target.dataset.rewardsSection;this.renderRewards();}
      else if (target.dataset.action?.startsWith('rewards-section-')) {s.rewardsSection=target.dataset.action.slice('rewards-section-'.length);this.renderRewards();}
      else if (target.dataset.action === 'rewards-daily') {await request('/api/diamonds/daily',{method:'POST',body:{}});await this.loadRewards();this.toast('Your free Diamond is ready.');}
      else if (target.dataset.cosmeticBuy) {const price=Number(target.dataset.cosmeticPrice||0),name=target.dataset.cosmeticName||'this design';if(!confirm(`${price?`Spend ${price} Diamonds to unlock`:'Unlock'} ${name}?`))return;await request('/api/cosmetics/purchase',{method:'POST',body:{id:target.dataset.cosmeticBuy}});await this.loadRewards();this.toast('Design added to your collection.');}
      else if (target.dataset.cosmeticEquip) {await request('/api/cosmetics/equip',{method:'PUT',body:{type:target.dataset.cosmeticType,id:target.dataset.cosmeticEquip}});await this.loadRewards();this.toast('Profile design equipped.');}
      else if (target.dataset.diamondBuy) {if(!confirm(`Spend 5 Diamonds to buy ${target.dataset.diamondName||'this item'}?`))return;await request('/api/diamonds/purchase',{method:'POST',body:{type:target.dataset.diamondType,id:target.dataset.diamondBuy}});await this.loadRewards();this.toast('Shop item purchased.');}
      else if (target.dataset.diamondEquip) {await request('/api/diamonds/decoration',{method:'PUT',body:{id:target.dataset.diamondEquip}});await this.loadRewards();this.toast('Avatar frame equipped.');}
      else if (target.dataset.action === 'plus-diamond-week') {const cost=Number(s.rewardsPlus?.diamond_week?.cost||s.rewardsWallet?.plus_week?.cost||0);if(!confirm(`Spend ${cost} Diamonds for 7 days of Orbyte Plus?`))return;await request('/api/plus/diamond-week',{method:'POST',body:{}});await this.loadRewards();this.toast('Orbyte Plus is active for 7 days.');}
      else if (target.dataset.action === 'plus-subscription-cancel') {if(!confirm('Turn off automatic renewal? Your Plus benefits stay active through the current billing period.'))return;await request('/api/plus/subscription/cancel',{method:'POST',body:{}});await this.loadRewards();this.toast('Automatic renewal is off.');}
      else if (target.dataset.action === 'plus-subscription-resume') {if(!confirm('Resume automatic renewal for Orbyte Plus?'))return;await request('/api/plus/subscription/resume',{method:'POST',body:{}});await this.loadRewards();this.toast('Automatic renewal is on.');}
      else if (target.dataset.action === 'plus-diamond-week-gift') {const cost=Number(s.rewardsWallet?.plus_week?.cost||10);if(!confirm(`Spend ${cost} Diamonds to create a 7-day Plus gift link? Anyone with the link can redeem it once.`))return;const result=await request('/api/plus/diamond-week/gift',{method:'POST',body:{}});await this.loadRewards();if(result.gift?.url){await navigator.clipboard.writeText(result.gift.url).catch(()=>{});this.toast('Plus gift created. Link copied.');}else this.toast('Plus gift created.');}
      else if (['plus-checkout-monthly','plus-checkout-yearly'].includes(target.dataset.action)) {const plan=target.dataset.action.endsWith('yearly')?'yearly':'monthly';if(!confirm(`Continue to the ${plan} Orbyte Plus checkout? You can review the final price before paying.`))return;const result=await request('/api/plus/checkout',{method:'POST',body:{plan}});const url=new URL(result.checkout_url);if(url.protocol!=='https:'||!(url.hostname==='whop.com'||url.hostname.endsWith('.whop.com')))throw new Error('Checkout address is invalid.');location.assign(url.href);}
      else if (target.dataset.giftCopy) {await navigator.clipboard.writeText(target.dataset.giftCopy);this.toast('Gift link copied.');}
      else if (target.dataset.giftEditCode) {const message=prompt('Gift note (up to 500 characters)',target.dataset.giftMessage||'');if(message===null)return;await request(`/api/plus-gifts/${id(target.dataset.giftEditCode)}`,{method:'PATCH',body:{message}});await this.loadRewards();this.toast('Gift note saved.');}
      else if (target.dataset.giftRevoke) {if(!confirm('Revoke this unused Plus gift? Its link will stop working.'))return;await request(`/api/plus-gifts/${id(target.dataset.giftRevoke)}`,{method:'DELETE'});await this.loadRewards();this.toast('Gift revoked.');}
      else if (target.dataset.action === 'profile-edit') await this.loadProfileEditor();
      else if (target.dataset.action === 'profile-close') {s.error='';s.page='app';this.render();}
      else if (target.dataset.action === 'profile-link-delete') {const linkID=target.dataset.linkId;if(!linkID||!confirm('Delete this profile link?'))return;await request(`/api/profile/links/${id(linkID)}`,{method:'DELETE'});const result=await request('/api/profile/links');s.profileLinks=result.links||[];this.render();this.toast('Profile link deleted.');}
      else if (target.dataset.action === 'profile-link-move') {const links=(s.profileLinks||[]).slice().sort((a,b)=>Number(a.position||0)-Number(b.position||0)),from=links.findIndex(link=>link.id===target.dataset.linkId),to=from+Number(target.dataset.direction||0);if(from<0||to<0||to>=links.length)return;const [link]=links.splice(from,1);links.splice(to,0,link);await request('/api/profile/links/reorder',{method:'POST',body:{ids:links.map(item=>item.id)}});s.profileLinks=links.map((item,position)=>({...item,position}));this.render();}
      else if (target.dataset.action === 'security-open') await this.loadSecurity();
      else if (target.dataset.action === 'security-close') {s.backupCodes=[];s.removePasskey=null;s.page='app';this.render();}
      else if (target.dataset.action === 'notifications-open') {s.page='notifications';this.render();}
      else if (target.dataset.action === 'notifications-close') {s.page='app';this.render();}
      else if (target.dataset.action === 'notifications-enable') {target.disabled=true;try{await enableNotifications(s.me.id);this.render();this.toast('Notifications enabled.');}finally{target.disabled=false;}}
      else if (target.dataset.action === 'notifications-disable') {target.disabled=true;try{await disableNotifications(s.me.id);this.render();this.toast('This device is disconnected.');}finally{target.disabled=false;}}
      else if (target.dataset.action === 'map-refresh') await this.loadMap();
      else if (target.dataset.action === 'map-stop') {await request('/api/map/location',{method:'DELETE'});await this.loadMap();this.toast('Location sharing stopped.');}
      else if (target.dataset.action === 'remove-passkey-cancel') {s.removePasskey=null;this.render();}
      else if (target.dataset.action === 'reset-open') {s.resetEmail='';s.resetSent=false;s.error='';s.page='password-reset';this.render();}
      else if (target.dataset.action === 'reset-close') {s.error='';s.page='auth';this.render();}
      else if (target.dataset.action === 'login-passkey') {const result=await useLoginPasskey(s.pending.challenge_id);await this.finishAuthentication(result);}
      else if (target.dataset.action === 'theme-2027') {applyPwaTheme(document.documentElement.dataset.pwaTheme==='2027'?'':'2027');this.render();}
      else if (target.dataset.action === 'wrapped-open') {s.page='wrapped';s.wrappedLoading=true;s.wrappedError='';s.wrappedClaimError='';this.render();try{const results=await Promise.allSettled([request('/api/wrapped/2026'),request('/api/wrapped/2027/claim')]);if(results[0].status==='fulfilled')s.wrapped=results[0].value;else s.wrappedError=results[0].reason.message;if(results[1].status==='fulfilled')s.wrappedClaim=results[1].value;else s.wrappedClaimError=results[1].reason.message;}finally{s.wrappedLoading=false;if(s.page==='wrapped')this.render();}}
      else if (target.dataset.action === 'wrapped-2027-claim') {target.disabled=true;s.wrappedClaimError='';try{s.wrappedClaim=await request('/api/wrapped/2027/claim',{method:'POST'});this.toast(`Claimed both cosmetics · spot ${s.wrappedClaim.slot} of 100`);}catch(error){s.wrappedClaimError=error.message;try{s.wrappedClaim=await request('/api/wrapped/2027/claim');}catch{}}finally{if(s.page==='wrapped')this.render();}}
      else if (target.dataset.action === 'wrapped-close') {s.page='app';this.render();}
      else if (target.dataset.action === 'wrapped-share') {const w=s.wrapped;const text=`My Orbyte Wrapped 2026: ${Number(w.messages_sent||0).toLocaleString()} messages, ${Number(w.servers_joined||0).toLocaleString()} servers joined, and ${Number(w.days_on_orbyte||0).toLocaleString()} days on Orbyte.`;if(navigator.share)await navigator.share({title:'Orbyte Wrapped 2026',text});else{await navigator.clipboard.writeText(text);this.toast('Recap copied.');}}
      else if (target.dataset.wrappedDm) {const dm=s.dms.find(item=>item.id===target.dataset.wrappedDm),w=s.wrapped;if(!dm||!w)throw new Error('That conversation is no longer available.');const content=`My Orbyte Wrapped 2026: ${Number(w.messages_sent||0).toLocaleString()} messages, ${Number(w.servers_joined||0).toLocaleString()} servers joined, and ${Number(w.days_on_orbyte||0).toLocaleString()} days on Orbyte.`;await request(conversationPath({kind:'dm',id:dm.id}),{method:'POST',body:messagePayload(content,[],null)});await this.openConversation('dm',dm.id,dm.display_name||dm.name||dm.username||'Conversation');this.toast('Wrapped shared in your conversation.');}
      else if (target.dataset.action === 'survey-open') {if(!s.availableSurvey)await this.loadSurveyPrompt();if(s.availableSurvey){s.surveyError='';s.surveySaving=false;s.page='survey';this.render();}}
      else if (target.dataset.action === 'survey-dismiss') await this.dismissSurvey();
      else if (target.dataset.action === 'survey-done') {s.surveyThanks=false;s.page='app';s.tab='you';this.render();}
      else if (target.dataset.action === 'safety-open') await this.loadSafety();
      else if (target.dataset.action === 'safety-close') {s.page='app';this.render();}
      else if (target.dataset.action === 'safety-refresh') await this.loadSafety();
      else if (target.dataset.action === 'support-open') await this.loadSupport();
      else if (target.dataset.action === 'support-close') {s.page='app';this.render();}
      else if (target.dataset.action === 'support-refresh') await this.loadSupport();
      else if (target.dataset.action === 'support-new') {s.page='support-new';s.supportFormError='';this.render();}
      else if (target.dataset.action === 'support-back') {s.page='support';this.render();}
      else if (target.dataset.action === 'support-articles') {s.supportSection='articles';this.render();}
      else if (target.dataset.action === 'group-create-open') {s.groupCreateError='';s.page='group-create';this.render();}
      else if (target.dataset.action === 'group-create-close') {s.groupCreateError='';s.page='app';this.render();}
      else if (target.dataset.action === 'map-places-open') {s.page='map-places';s.mapPlaceSearchError='';this.renderMapPlaces();}
      else if (target.dataset.action === 'map-places-close') {s.page='app';s.tab='map';this.render();}
      else if (target.dataset.action === 'map-place-close') {s.page='map-places';this.renderMapPlaces();}
      else if (target.dataset.action === 'map-place-suggest' || target.dataset.action === 'map-place-visited') {const place=s.selectedMapPlace;if(!place)throw new Error('Choose a place first.');const suggested=target.dataset.action==='map-place-suggest';await request('/api/map/suggestions',{method:'POST',body:{place_id:place.place_id,place_name:place.name,lat:place.lat,lng:place.lng,suggested,visited:!suggested}});await this.loadMapPlace(place);this.toast(suggested?'Place suggested to the community.':'Your visit was shared.');}
      else if (target.dataset.action === 'group-rename') {const dm=s.dms.find(item=>item.id===s.conversation?.id);if(!dm?.is_group||dm.owner_id!==s.me?.id)throw new Error('Only the group owner can rename this chat.');const name=prompt('Group name',dm.name||'');if(name===null)return;await request(`/api/dms/${id(dm.id)}`,{method:'PATCH',body:{name:name.trim()}});await this.bootstrap({onboarding:false});const updated=s.dms.find(item=>item.id===dm.id);if(s.conversation?.id===dm.id)s.conversation.name=updated?.display_name||updated?.name||name.trim()||'Group chat';this.render();}
      else if (target.dataset.action === 'qr-close') { s.page='app';this.render(); }
      else if (target.dataset.action === 'user-profile-close') {s.viewedProfile=null;s.page='app';this.render();}
      else if (target.dataset.action === 'user-profile-message') {const user=s.viewedProfile;if(!user)throw new Error('This profile is unavailable.');const result=await request('/api/dms',{method:'POST',body:{user_id:user.id}});await this.bootstrap({onboarding:false});const dm=s.dms.find(item=>item.id===result.conversation_id);if(dm)await this.openConversation('dm',dm.id,dm.display_name||user.display_name||user.username);}
      else if (target.dataset.action === 'user-profile-block') {const user=s.viewedProfile;if(!user)throw new Error('This profile is unavailable.');if(s.viewedProfileBlocked){await request(`/api/blocks/${id(user.id)}`,{method:'DELETE'});s.viewedProfileBlocked=false;s.blockedUsers=(s.blockedUsers||[]).filter(item=>item.user_id!==user.id);this.toast('User unblocked.');}else{if(!confirm(`Block ${user.display_name||user.username}?`))return;await request(`/api/blocks/${id(user.id)}`,{method:'PUT'});s.viewedProfileBlocked=true;s.blockedUsers=[...(s.blockedUsers||[]),{user_id:user.id}];this.toast('User blocked.');}this.render();}
      else if (target.dataset.action === 'user-profile-report') {const user=s.viewedProfile;if(!user)throw new Error('This profile is unavailable.');if(!confirm(`Report ${user.display_name||user.username} to Orbyte Trust & Safety?`))return;await request('/api/reports',{method:'POST',body:{target_type:'user',target_id:user.id,reason:'Something else',subcategory:'Profile report',details:''}});this.toast('Report sent to Orbyte Trust & Safety.');}
      else if (target.dataset.action === 'wallet-guide') {s.page='wallet-guide';this.render();}
      else if (target.dataset.action === 'wallet-guide-close') {s.page='qr';this.render();}
      else if (target.dataset.action === 'qr-add') { await request('/api/friends/requests',{method:'POST',body:{user_id:s.pendingFriendID}});s.pendingFriendID=null;history.replaceState({},'',location.pathname);s.page='app';s.tab='friends';this.render();this.toast('Friend request sent.'); }
      else if (target.dataset.action === 'qr-dismiss') { s.pendingFriendID=null;history.replaceState({},'',location.pathname);s.page='app';this.render(); }
      else if (target.dataset.action === 'qr-share') { const url=`https://orbyte.fun/pwa/?add_friend=${encodeURIComponent(s.me.id)}`; if(navigator.share) await navigator.share({title:'Add me on Orbyte',url}); else { await navigator.clipboard.writeText(url);this.toast('Link copied.'); } }
      else if (target.dataset.action === 'qr-save') {
        const host=this.querySelector('#qr-code'),canvas=host?.querySelector('canvas'),image=host?.querySelector('img');
        let blob;
        if (canvas) {
          if (canvas.toBlob) blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
          if (!blob) { const data=canvas.toDataURL('image/png'); blob=await (await fetch(data)).blob(); }
        } else if (image?.src) {
          if (image.src.startsWith('data:')) blob=await (await fetch(image.src)).blob();
          else { const response=await fetch(image.src); if(!response.ok)throw new Error('Could not load the QR image.'); blob=await response.blob(); }
        }
        if(!blob) throw new Error('The QR image is not available yet.');
        const file=new File([blob],'orbyte-qr.png',{type:'image/png'});
        if(navigator.canShare?.({files:[file]}) && navigator.share) await navigator.share({files:[file],title:'My Orbyte QR'});
        else {const url=URL.createObjectURL(blob);const link=document.createElement('a');link.download=file.name;link.href=url;link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}
      }
      else if (target.dataset.action === 'start-call') { const dm=s.dms.find(item=>item.id===s.conversation?.id); if (!dm) throw new Error('This conversation is unavailable.'); await this.calls.startDM(dm); }
      else if (target.dataset.action === 'call-accept') await this.calls.accept();
      else if (target.dataset.action === 'call-reject') await this.calls.reject();
      else if (target.dataset.action === 'call-mute') await this.calls.toggleMute();
      else if (target.dataset.action === 'call-sound') this.calls.toggleAudio();
      else if (target.dataset.action === 'call-audio-unlock') await this.calls.unlockAudio();
      else if (target.dataset.action === 'call-end') await this.calls.end();
      else if (target.dataset.action === 'load-older') await this.loadOlder();
      else if (target.dataset.action === 'cancel-reply') {this.reply=null;this.render();}
      else if (target.dataset.action === 'clear-files') {this.files=[];this.render();}
      else if (target.dataset.action === 'cancel-edit') {this.editing=null;this.render();}
      else if (target.dataset.action === 'cancel-captcha') { s.page=s.pending?.returnPage||'auth';s.captcha=null;s.pending=null;s.error='';this.render(); }
      else if (target.dataset.action === 'back') { s.conversation=null;this.draft='';this.files=[];this.reply=null;this.editing=null;this.render(); }
      else if (target.dataset.action === 'retry') { s.page='loading';this.render();await this.start(); }
      else if (target.dataset.action === 'forget') { session.token='';s.page='auth';this.render(); }
      else if (target.dataset.action === 'account-switch-open') {this.storeCurrentAccount();s.savedAccounts=this.savedAccounts();s.page='account-switch';this.render();}
      else if (target.dataset.action === 'account-switch-close') {s.page='app';this.render();}
      else if (target.dataset.accountSwitch) await this.switchSavedAccount(target.dataset.accountSwitch);
      else if (target.dataset.accountForget) {if(target.dataset.accountForget===s.me?.id){this.toast('Sign out before removing the current account.');return;}s.savedAccounts=this.savedAccounts().filter(item=>item.id!==target.dataset.accountForget);localStorage.setItem('orbyte.pwa.accounts',JSON.stringify(s.savedAccounts));this.render();this.toast('Saved account removed from this browser.');}
      else if (target.dataset.action === 'account-add') {s.previousAccountToken=session.token;this.storeCurrentAccount();s.accountAddMode=true;session.token='';s.mode='login';s.error='';s.page='auth';this.render();}
      else if (target.dataset.action === 'account-add-cancel') {session.token=s.previousAccountToken||'';s.previousAccountToken='';s.accountAddMode=false;s.page='app';this.render();}
      else if (target.dataset.action === 'logout') { if(notificationStatus(s.me.id).registered)await disableNotifications(s.me.id);this.calls.stopMonitor();clearInterval(this.refreshTimer);this.refreshTimer=null;await this.calls.end();await request('/api/auth/logout',{method:'POST'}).catch(()=>{});s.savedAccounts=this.savedAccounts().filter(item=>item.id!==s.me?.id);localStorage.setItem('orbyte.pwa.accounts',JSON.stringify(s.savedAccounts));session.token='';s.me=null;s.backupCodes=[];s.security=null;s.passkeys=[];s.sessions=[];s.page='auth';this.render(); }
    } catch (error) { if(error.name!=='AbortError' && error.name!=='NotAllowedError')this.toast(error.message);else this.toast('The request was cancelled.'); }
  }
  async onSubmit(event) {
    event.preventDefault(); const form=event.target, values=Object.fromEntries(new FormData(form)), s=this.state;
    try {
      if(form.dataset.form==='mail-alias'){
        s.mailAliasDraft=String(values.address||'').trim();s.mailBusy=true;s.mailError='';this.renderMailbox();
        try{const result=await request('/api/mailbox/alias',{method:'POST',body:{address:String(values.address||'').trim()}});s.mailbox={...(s.mailbox||{}),alias:result.alias};s.mailAliasDraft='';s.page='app';s.tab='email';await this.loadMailbox();this.toast(`Created ${result.alias}`);}
        catch(error){s.mailError=error.message;s.mailBusy=false;this.renderMailbox();}return;
      }
      if(form.dataset.form==='mail-send'){
        const to=String(values.to||'').trim(),subject=String(values.subject||'').trim(),body=String(values.body||'').trim();s.mailTo=to;s.mailSubject=subject;s.mailBody=body;s.mailBusy=true;s.mailError='';this.renderMailbox();
        try{await request('/api/mailbox/messages',{method:'POST',body:{to,subject,body}});s.mailTo='';s.mailSubject='';s.mailBody='';s.page='app';s.tab='email';await this.loadMailbox();this.toast('Email sent.');}
        catch(error){s.mailError=error.message;s.mailBusy=false;this.renderMailbox();}return;
      }
      if (form.dataset.form === 'survey-response') {
        const survey=s.availableSurvey;if(!survey)throw new Error('This survey is no longer available.');
        const data=new FormData(form),answers={};
        for(const question of survey.questions||[]){const key=`answer:${question.id}`;answers[question.id]=question.type==='multiple_choice'?data.getAll(key):data.get(key)||'';}
        s.surveySaving=true;s.surveyError='';this.renderSurvey();
        try {await request(`/api/surveys/${id(survey.id)}/responses`,{method:'POST',body:{answers}});s.availableSurvey=null;s.surveySaving=false;s.surveyThanks=true;s.page='survey-thanks';this.render();}
        catch(error){s.surveySaving=false;s.surveyError=error.message;this.renderSurvey();}
      } else if (form.dataset.form === 'group-create') {
        const data=new FormData(form),userIDs=data.getAll('user_id').map(String);if(userIDs.length<2||userIDs.length>9)throw new Error('Choose between 2 and 9 friends.');
        s.groupCreating=true;s.groupCreateError='';this.renderGroupCreate();
        try {const result=await request('/api/group-dms',{method:'POST',body:{user_ids:userIDs,name:String(values.name||'').trim()}});s.groupCreating=false;await this.bootstrap({onboarding:false});s.tab='messages';const dm=s.dms.find(item=>item.id===result.conversation_id);if(dm)await this.openConversation('dm',dm.id,dm.display_name||dm.name||'Group chat',{is_group:true,owner_id:dm.owner_id});else throw new Error('Group chat was created but could not be opened.');}
        catch(error){s.groupCreating=false;s.groupCreateError=error.message;this.renderGroupCreate();}
      } else if (form.dataset.form === 'support-create') {
        const subject=String(values.subject||'').trim(),message=String(values.message||'').trim();if(subject.length<3||!message)throw new Error('Add a subject and describe what you need help with.');
        s.supportSaving=true;s.supportFormError='';this.renderSupportNew();
        try {const result=await request('/api/support/requests',{method:'POST',body:{subject,category:values.category||'other',message}});s.supportRequests=[result.request,...(s.supportRequests||[])];s.supportSaving=false;await this.loadSupportRequest(result.request.id);}
        catch(error){s.supportSaving=false;s.supportFormError=error.message;this.renderSupportNew();}
      } else if (form.dataset.form === 'support-reply') {
        const requestID=s.supportDetail?.request?.id,message=String(values.message||'').trim();if(!requestID||!message)throw new Error('Write a reply first.');
        s.supportSaving=true;this.renderSupportDetail();
        await request(`/api/support/requests/${id(requestID)}/messages`,{method:'POST',body:{message}});s.supportSaving=false;await this.loadSupportRequest(requestID);
      } else if (form.dataset.form === 'support-search') {
        await this.loadSupportArticles(String(values.query||'').trim());
      } else if (form.dataset.form === 'admin-log-filter') {
        await this.loadAdminLogs({event:String(values.event||'').trim()});
      } else if (form.dataset.form === 'server-search') {
        await this.searchServer(String(values.query||''),String(values.channel_id||''));
      } else if (form.dataset.form === 'appeal') {
        const reason=String(values.reason||'').trim();if(reason.length<20)throw new Error('Please explain your appeal in at least 20 characters.');
        s.pending={kind:'appeal',violationID:form.dataset.violationId,reason,returnPage:'safety'};s.captcha=await request('/api/captcha/challenge?action=appeal');s.page='auth';this.render();
      } else if (form.dataset.form === 'folder-create') {
        const name=String(values.name||'').trim();if(!name)throw new Error('Enter a folder name.');
        s.serverFolders=[...(s.serverFolders||[]),{id:crypto.randomUUID(),name,server_ids:[]}];s.expandedFolders=[...(s.expandedFolders||[]),s.serverFolders.at(-1).id];this.saveServerFolders();s.page='app';this.render();this.toast('Folder created.');
      } else if (form.dataset.form === 'server-onboarding') {
        const info=s.onboardingInfo, serverID=s.onboardingServerID;
        if(!info||!serverID)throw new Error('Server setup is unavailable.');
        const selected=Array.from(new FormData(form).entries()).filter(([name])=>name.startsWith('question:')).map(([,value])=>value);
        const answers=onboardingAnswers(info,selected);
        const submit=form.querySelector('button');if(submit)submit.disabled=true;
        const result=await request(`/api/servers/${id(serverID)}/onboarding/complete`,{method:'POST',body:{answers}});
        if(!result.completed)throw new Error('Server setup could not be completed. Please try again.');
        s.onboardingInfo=null;s.onboardingServerID=null;s.onboardingError='';
        await this.bootstrap({onboarding:false});s.selectedServer=serverID;s.tab='servers';
        const recommended=(result.recommended_channel_ids||[]).find(channelID=>s.channels.some(channel=>channel.id===channelID && channel.server_id===serverID));
        this.render();
        if(recommended){const channel=s.channels.find(item=>item.id===recommended);if(channelKind(channel)!=='voice'&&channelKind(channel)!=='stage')await this.openChannel(channel);}
        this.toast('Server setup complete.');
      } else if (form.dataset.form === 'login' || form.dataset.form === 'signup') {
        if (form.dataset.form === 'signup' && values.password !== values.confirm) throw new Error('Passwords do not match.');
        s.pending={kind:form.dataset.form, ...values}; s.error='';s.busy=true;
        s.captcha=await request(`/api/captcha/challenge?action=${id(s.pending.kind)}`); s.busy=false;this.render();
      } else if (form.dataset.form === 'server-create' || form.dataset.form === 'server-join') {
        const kind=form.dataset.form==='server-create'?'create_server':'join_server';
        s.pending={kind,value:values.value.trim(),returnPage:'server-entry'};s.error='';
        s.captcha=await request(`/api/captcha/challenge?action=${id(kind)}`);s.page='auth';this.render();
      } else if (form.dataset.form === 'reset-request') {
        s.resetEmail=String(values.email).trim().toLowerCase();s.pending={kind:'password_reset',email:s.resetEmail,returnPage:'password-reset'};s.error='';
        s.captcha=await request('/api/captcha/challenge?action=password_reset');s.page='auth';this.render();
      } else if (form.dataset.form === 'reset-confirm') {
        if(values.password!==values.confirm)throw new Error('Passwords do not match.');
        await request('/api/auth/password-reset/confirm',{method:'POST',body:{email:s.resetEmail,code:values.code,password:values.password}});s.resetSent=false;s.error='';s.page='auth';s.mode='login';this.render();this.toast('Password reset. You can sign in now.');
      } else if (form.dataset.form === 'discovery-search') {
        await this.loadDiscovery(String(values.query||'').trim());
      } else if (form.dataset.form === 'forum-create') {
        const c=s.activeChannel;await request(`/api/channels/${id(c.id)}/forum-posts`,{method:'POST',body:{title:String(values.title||'').trim(),content:String(values.content||'').trim()}});await this.loadForum();this.toast('Discussion posted.');
      } else if (form.dataset.form === 'forum-reply') {
        await request(`/api/forum-posts/${id(s.forumPostID)}/messages`,{method:'POST',body:{content:String(values.content||'').trim()}});await this.openForumPost(s.forumPostID);
      } else if (form.dataset.form === 'calendar-create') {
        const c=s.activeChannel,body=calendarEventBody(values);await request(`/api/channels/${id(c.id)}/calendar-events`,{method:'POST',body});await this.loadCalendar();this.toast('Event created.');
      } else if (form.dataset.form === 'feed-post') {
        const data=new FormData(form),file=data.get('file'),content=String(data.get('content')||'').trim(),visibility=String(data.get('visibility')||'');
        if(!content&&!file?.size)throw new Error('Add text or media to your post.');
        if(file?.size>25*1024*1024)throw new Error('Post media must be 25 MB or smaller.');
        if(visibility==='selected'){const audience=String(data.get('audience')||'').split(',').map(value=>value.trim()).filter(Boolean);if(!audience.length)throw new Error('Add at least one selected person.');data.set('allowed_users',JSON.stringify(audience));}
        data.delete('audience');await request('/api/posts',{method:'POST',body:data});await this.loadFeed();this.toast('Post shared.');
      } else if (form.dataset.form === 'feed-story') {
        const data=new FormData(form),file=data.get('file');if(!file?.size)throw new Error('Choose a photo or video.');if(file.size>25*1024*1024)throw new Error('Story media must be 25 MB or smaller.');if(!/^(image|video)\//.test(file.type))throw new Error('Choose an image or video.');
        await request('/api/stories',{method:'POST',body:data});await this.loadFeed();this.toast('Story shared.');
      } else if (form.dataset.form === 'post-comment') {
        await request(`/api/posts/${id(s.activePost.id)}/comments`,{method:'POST',body:{content:String(values.content||'').trim()}});await this.openPost(s.activePost.id);
      } else if (form.dataset.form === 'server-notifications') {
        const level=String(values.level);await request(`/api/servers/${id(s.serverSettingsID)}/notifications`,{method:'PATCH',body:{level}});const server=s.servers.find(item=>item.id===s.serverSettingsID);if(server)server.notification_level=level;this.render();this.toast('Notification preference saved.');
      } else if (form.dataset.form === 'server-requirements') {
        const minAccountAgeDays=Number(values.min_account_age_days);if(![0,1,3,7,14,30,90,180,365].includes(minAccountAgeDays))throw new Error('Choose a supported minimum account age.');
        const result=await request(`/api/servers/${id(s.serverSettingsID)}/requirements`,{method:'PATCH',body:{min_account_age_days:minAccountAgeDays,require_verified_email:values.require_verified_email==='on'}});s.serverRequirements=result.requirements||{min_account_age_days:minAccountAgeDays,require_verified_email:values.require_verified_email==='on'};this.render();this.toast('Joining requirements saved.');
      } else if (form.dataset.form === 'server-name') {
        const name=String(values.name||'').trim();await request(`/api/servers/${id(s.serverSettingsID)}`,{method:'PATCH',body:{name}});const server=s.servers.find(item=>item.id===s.serverSettingsID);if(server)server.name=name;this.render();this.toast('Server name saved.');
      } else if (form.dataset.form === 'role-create') {
        const name=String(values.name||'').trim(),data=new FormData(form),permissions=data.getAll('permission').reduce((bits,value)=>bits|Number(value),0);if(!name)throw new Error('Enter a role name.');
        await request(`/api/servers/${id(s.serverSettingsID)}/roles`,{method:'POST',body:{name,color:values.color||'#6258e8',permissions}});await this.refreshServerSettingsRoles();this.toast('Role created.');
      } else if (form.dataset.form === 'role-edit') {
        const role=s.serverRoles?.find(item=>item.id===values.id);if(!role)throw new Error('This role is no longer available.');
        const data=new FormData(form),permissions=data.getAll('permission').reduce((bits,value)=>bits|Number(value),0),name=role.is_default?role.name:String(values.name||'').trim(),color=role.is_default?(role.color||'#99aab5'):(values.color||'#99aab5');if(!name)throw new Error('Enter a role name.');
        await request(`/api/servers/${id(s.serverSettingsID)}/roles/${id(role.id)}`,{method:'PATCH',body:{name,color,permissions,position:role.position}});await this.refreshServerSettingsRoles();await this.refreshServerSettingsMembers();this.toast('Role saved.');
      } else if (form.dataset.form === 'channel-permission-edit') {
        const target=s.permissionTarget,channel=s.permissionChannel;if(!target||!channel)throw new Error('The channel or permission target is no longer available.');
        const data=new FormData(form);let allow=0,deny=0;for(const [key,value] of data.entries()){if(!key.startsWith('permission:'))continue;const bit=Number(key.slice(11));if(value==='allow')allow|=bit;else if(value==='deny')deny|=bit;}
        s.permissionSaving=true;s.permissionSaveError='';this.renderChannelPermissionEdit();
        await request(`/api/channels/${id(channel.id)}/permissions`,{method:'POST',body:{target_type:target.type,target_id:target.id,allow_permissions:allow,deny_permissions:deny}});
        s.permissionSaving=false;s.permissionTarget=null;s.page='channel-permissions';this.toast('Channel access saved.');await this.loadChannelPermissions(channel.id);
      } else if (form.dataset.form === 'category-create') {
        const name=String(values.name||'').trim();if(!name)throw new Error('Enter a category name.');await request(`/api/servers/${id(s.serverSettingsID)}/categories`,{method:'POST',body:{name}});await this.refreshServerSettingsChannels();this.toast('Category created.');
      } else if (form.dataset.form === 'category-edit') {
        const categoryID=String(values.id||''),name=String(values.name||'').trim();if(!categoryID||!name)throw new Error('Enter a category name.');await request(`/api/categories/${id(categoryID)}`,{method:'PATCH',body:{name}});await this.refreshServerSettingsChannels();this.toast('Category saved.');
      } else if (form.dataset.form === 'channel-edit') {
        const channelID=String(values.id||''),name=String(values.name||'').trim();if(!channelID||!name)throw new Error('Enter a channel name.');await request(`/api/channels/${id(channelID)}`,{method:'PATCH',body:{name,category_id:values.category_id||null,age_restricted:values.age_restricted==='on'}});await this.refreshServerSettingsChannels();this.toast('Channel saved.');
      } else if (form.dataset.form === 'channel-create') {
        const serverID=s.serverSettingsID;await request(`/api/servers/${id(serverID)}/channels`,{method:'POST',body:{name:String(values.name||'').trim(),type:values.type,category_id:values.category_id||null}});await this.refreshServerSettingsChannels();this.toast('Channel created.');
      } else if (form.dataset.form === 'invite-create') {
        const serverID=s.serverSettingsID,body={channel_id:values.channel_id||null,max_uses:values.max_uses?Number(values.max_uses):null,expires_hours:values.expires_hours?Number(values.expires_hours):null};const result=await request(`/api/servers/${id(serverID)}/invites`,{method:'POST',body});s.newInvite=result.code;const caps=s.serverCapabilities||{};if(caps.can_manage_server||s.servers.find(item=>item.id===serverID)?.owner_id===s.me?.id){const list=await request(`/api/servers/${id(serverID)}/invites`);s.serverInvites=list.invites||[];}this.render();this.toast('Invite created.');
      } else if (form.dataset.form === 'poll-create') {
        const c=s.conversation,question=String(values.question||'').trim(),options=new FormData(form).getAll('option').map(value=>String(value).trim()).filter(Boolean);
        if(options.length<2)throw new Error('Add at least two options.');
        await request(`/api/${c.kind==='dm'?'dms':'channels'}/${id(c.id)}/polls`,{method:'POST',body:{question,options,multiple:values.multiple==='on'}});s.page='app';s.error='';await this.reloadMessages();this.toast('Poll created.');
      } else if (form.dataset.form === 'thread-create') {
        const parentID=s.threadParentID;const result=await request(`/api/messages/${id(parentID)}/threads`,{method:'POST',body:{name:String(values.name||'').trim()}});const message=s.messages.find(item=>item.id===parentID);if(message){message.thread_id=result.thread.id;message.thread_name=result.thread.name;message.thread_count=0;}await this.openThread(result.thread.id);
      } else if (form.dataset.form === 'thread-reply') {
        const threadID=s.thread?.id,content=String(values.content||'').trim();if(!content)return;const result=await request(`/api/threads/${id(threadID)}/messages`,{method:'POST',body:{content}});if(s.thread?.id===threadID){s.threadMessages.push(result.message);s.thread.message_count=Number(s.thread.message_count||0)+1;this.render();}
      } else if (form.dataset.form === 'map-share') {
        if(!navigator.geolocation)throw new Error('Location is unavailable in this browser.');
        const forever=values.hours==='forever',hours=forever?2:Number(values.hours),audience=values.audience==='selected'?'selected':'friends',recipientIDs=new FormData(form).getAll('recipient_id').map(String);if(!forever&&![1,2,4,8].includes(hours))throw new Error('Choose a sharing duration.');if(audience==='selected'&&!recipientIDs.length)throw new Error('Choose at least one friend.');
        const position=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:false,timeout:12000,maximumAge:60000}));
        await request('/api/map/location',{method:'PUT',body:{lat:position.coords.latitude,lng:position.coords.longitude,hours,forever,audience,recipient_ids:audience==='selected'?recipientIDs:[]}});s.mapRecipientIDs=recipientIDs;s.mapAudience=audience;await this.loadMap();this.toast(forever?'Location shared until you stop sharing.':`Location shared for ${hours} ${hours===1?'hour':'hours'}.`);
      } else if (form.dataset.form === 'map-place-search') {
        const query=String(values.query||'').trim();if(query.length<2)throw new Error('Enter at least two characters to search.');await this.searchMapPlaces(query);
      } else if (form.dataset.form === 'map-place-photo') {
        const place=s.selectedMapPlace,file=values.photo;if(!place||!file?.size)throw new Error('Choose a photo first.');if(file.size>8*1024*1024)throw new Error('Photos must be 8 MB or smaller.');if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Choose a JPG, PNG or WebP photo.');await request(`/api/map/places/${id(place.place_id)}/photos`,{method:'POST',body:file});await this.loadMapPlace(place);this.toast('Photo added.');
      } else if (form.dataset.form === 'mfa') {
        const result=await request('/api/auth/2fa/verify',{method:'POST',body:{challenge_id:s.pending.challenge_id,code:values.code,device_id:session.device}}); await this.finishAuthentication(result);
      } else if (form.dataset.form === 'message') {
        const c=s.conversation,raw=this.draft,match=raw.match(/^\s*@silent(?:\s+|$)/i),content=match?raw.slice(match[0].length).trimStart():raw,files=this.files,reply=this.reply;if(match&&!content.trim()&&!files.length)throw new Error('Add a message after @silent.');const body=messagePayload(content,files,reply?.id);if(match){if(body instanceof FormData)body.append('silent','true');else body.silent=true;}const send=form.querySelector('button[type="submit"],button:not([type])');if(send)send.disabled=true;const result=await request(conversationPath(c),{method:'POST',body});if(s.conversation!==c)return;if(this.draft===raw)this.draft='';if(this.files===files)this.files=[];if(this.reply===reply)this.reply=null;if(result.message && !s.messages.some(m=>m.id===result.message.id))s.messages.push(result.message);this.render();this.reloadMessages().catch(()=>this.toast('Message sent. The conversation will refresh when connected.'));
      } else if (form.dataset.form === 'message-report') {
        const message=s.messages.find(item=>item.id===s.reportMessageID);if(!message)throw new Error('This message is no longer available.');
        await request('/api/reports',{method:'POST',body:{target_type:'message',target_id:message.id,reason:String(values.reason||'Something else'),subcategory:String(values.subcategory||'Something else').trim(),details:String(values.details||'').trim()}});
        s.page='app';s.reportMessageID=null;s.reportError='';this.render();this.toast('Report sent to Orbyte Trust & Safety.');
      } else if (form.dataset.form === 'reminder-create') {
        const text=String(values.text||'').trim(),remindAt=new Date(values.remind_at).getTime();if(!text)throw new Error('Enter reminder text.');if(!Number.isFinite(remindAt)||remindAt<=Date.now())throw new Error('Choose a time in the future.');
        await request('/api/reminders',{method:'POST',body:{text,remind_at:remindAt,source_kind:s.reminderSourceKind,source_message_id:s.reminderSourceMessageID}});
        s.reminderDraft='';s.reminderSourceMessageID=null;s.reminderSourceKind=null;await this.loadReminders();this.toast('Reminder set.');
      } else if (form.dataset.form === 'edit-message') {
        const c=s.conversation,editing=this.editing;const result=await request(messagePath(c,editing.id),{method:'PATCH',body:{content:values.content}});if(s.conversation===c){s.messages=s.messages.map(m=>m.id===editing.id?{...m,...result.message,content:values.content,edited_at:result.edited_at||Date.now()}:m);this.editing=null;this.render();}
      } else if (form.dataset.form === 'profile') {
        const avatarFile=values.avatar,bannerFile=values.banner;for(const [kind,file,limit] of [['avatar',avatarFile,4*1024*1024],['banner',bannerFile,8*1024*1024]])if(file?.size){if(file.size>limit)throw new Error(`${kind==='avatar'?'Avatar':'Banner'} image is too large.`);if(!/^image\/(png|jpeg|webp|gif)$/i.test(file.type))throw new Error('Use a PNG, JPEG, WebP or GIF image.');}
        const username=String(values.username||'').trim();if(username.length<2||username.length>24)throw new Error('Username must be 2–24 characters.');
        const result=await request('/api/profile',{method:'PATCH',body:{username,migrate_username:username.toLowerCase()!==String(s.me.username||'').toLowerCase(),display_name:String(values.display_name||'').trim(),about:String(values.about||''),banner_color_1:values.banner_color_1,banner_color_2:values.banner_color_2,profile_gradient_angle:Number(values.profile_gradient_angle),profile_theme_enabled:values.profile_theme_enabled==='on'}});
        if(result.user)s.me=result.user;
        for(const [kind,file] of [['avatar',avatarFile],['banner',bannerFile]])if(file?.size)await request(`/api/profile/media?kind=${kind}`,{method:'POST',body:file});
        await this.bootstrap({onboarding:false});s.page='app';s.tab='you';this.render();this.toast('Profile saved.');
      } else if (['profile-link-create','profile-link-edit'].includes(form.dataset.form)) {
        const data=new FormData(form),body={type:String(values.type||''),url:String(values.url||'').trim(),display_text:String(values.display_text||'').trim(),label:String(values.label||'').trim(),visible:data.has('visible')?1:0};
        const linkID=form.dataset.linkId;
        await request(form.dataset.form==='profile-link-create'?'/api/profile/links':`/api/profile/links/${id(linkID)}`,{method:form.dataset.form==='profile-link-create'?'POST':'PATCH',body});
        const result=await request('/api/profile/links');s.profileLinks=result.links||[];this.render();this.toast(form.dataset.form==='profile-link-create'?'Profile link added.':'Profile link saved.');
      } else if (form.dataset.form === 'saved-settings') {
        const name=String(values.display_name||'').trim(),file=values.avatar;if(!name||name.length>40)throw new Error('Enter a Saved Messages name up to 40 characters.');
        if(file?.size){if(file.size>2*1024*1024)throw new Error('Saved Messages avatars must be 2 MB or smaller.');if(!/^image\/(png|jpeg|webp|gif)$/i.test(file.type))throw new Error('Use a PNG, JPEG, WebP or GIF image.');}
        let result=await request('/api/saved-messages',{method:'PATCH',body:{display_name:name}});if(file?.size)result=await request('/api/saved-messages/avatar',{method:'POST',body:file});s.savedMessageSettings={display_name:result.display_name||name,avatar_url:result.avatar_url||s.savedMessageSettings?.avatar_url};this.render();this.toast('Saved Messages updated.');
      } else if (form.dataset.form === 'security-email') {
        const enable=!s.security.email_enabled;if(!enable&&!confirm('Disable email two-factor authentication?'))return;
        const result=await request(`/api/account/2fa/email/${enable?'enable':'disable'}`,{method:'POST',body:{password:values.password}});s.backupCodes=result.backup_codes||[];await this.loadSecurity();this.toast(enable?'Email verification enabled.':'Email verification disabled.');
      } else if (form.dataset.form === 'password-change') {
        if(values.new_password!==values.confirm_password)throw new Error('The new passwords do not match.');
        await request('/api/account/password',{method:'POST',body:{current_password:values.current_password,new_password:values.new_password}});form.reset();this.toast('Password changed.');
      } else if (form.dataset.form === 'email-change-start') {
        const email=String(values.email||'').trim().toLowerCase();await request('/api/email/start',{method:'POST',body:{email}});s.emailChangePending=true;s.emailChangeAddress=email;this.render();this.toast('Verification code sent.');
      } else if (form.dataset.form === 'email-change-verify') {
        await request('/api/email/verify',{method:'POST',body:{code:String(values.code||'').trim()}});s.emailChangePending=false;s.emailChangeAddress='';await this.bootstrap({onboarding:false});s.tab='you';await this.loadSecurity();this.toast('Email verified.');
      } else if (form.dataset.form === 'passkey-add') {
        const result=await registerPasskey(values.password,values.name);s.backupCodes=result.backup_codes||[];await this.loadSecurity();this.toast(result.warning||'Passkey added.');
      } else if (form.dataset.form === 'passkey-remove') {
        if(!confirm('Remove this passkey?'))return;await request(`/api/account/passkeys/${id(s.removePasskey)}`,{method:'DELETE',body:{password:values.password}});s.removePasskey=null;await this.loadSecurity();this.toast('Passkey removed.');
      } else if (form.dataset.form === 'backup-codes') {
        if(!confirm('Create new recovery codes? Your old codes will stop working.'))return;const result=await request('/api/account/2fa/backup-codes/regenerate',{method:'POST',body:{password:values.password}});s.backupCodes=result.backup_codes||[];await this.loadSecurity();
      } else if (form.dataset.form === 'friend') { await request('/api/friends/requests',{method:'POST',body:{tag:values.tag}}); form.reset();this.toast('Friend request sent.'); }
      else if (form.dataset.form === 'diamond-gift') {const username=String(values.username||'').trim(),amount=Math.floor(Number(values.amount||0)),note=String(values.note||'').trim();if(!username||!Number.isInteger(amount)||amount<1||amount>10000)throw new Error('Enter a username and a gift amount from 1 to 10,000 Diamonds.');if(!confirm(`Send ${amount} Diamonds to @${username}? This transfer cannot be undone.`))return;await request('/api/diamonds/gift',{method:'POST',body:{username,amount,note}});await this.loadRewards();this.toast(`Sent ${amount} Diamonds to @${username}.`);}
    } catch (error) { s.busy=false;s.supportSaving=false;s.error=error.message;if(form.dataset.form==='channel-permission-edit'){s.permissionSaving=false;s.permissionSaveError=error.message;this.renderChannelPermissionEdit();}else if(s.page==='server-onboarding'){s.onboardingError=error.message;const message=this.querySelector('.onboarding-error');if(message)message.textContent=error.message;const send=form.querySelector('button');if(send)send.disabled=false;}else if(['poll-create','thread-create'].includes(s.page)){const message=this.querySelector('.error');if(message)message.textContent=error.message;}else if(['auth','server-entry','password-reset'].includes(s.page))this.render();else {const send=form.querySelector('button[type="submit"],button:not([type])');if(send)send.disabled=false;this.toast(error.name==='NotAllowedError'?'Passkey request cancelled.':error.message);} }
  }
  async verifyCaptcha(choice) {
    const s=this.state, challenge=s.captcha, pending=s.pending;
    try {
      const verification=await request('/api/captcha/verify',{method:'POST',body:{challenge_id:challenge.challenge_id,choice}});
      if(pending.kind==='password_reset') {await request('/api/auth/password-reset/request',{method:'POST',body:{email:pending.email,captcha_token:verification.token}});s.captcha=null;s.pending=null;s.resetSent=true;s.page='password-reset';s.error='';this.render();return;}
      if(pending.kind==='appeal') {await request(`/api/violations/${id(pending.violationID)}/appeals`,{method:'POST',body:{reason:pending.reason,captcha_token:verification.token}});s.captcha=null;s.pending=null;s.page='safety';await this.loadSafety();this.toast('Appeal submitted.');return;}
      if(pending.kind==='join_discovery') {const result=await request(`/api/discovery/${id(pending.serverID)}/join`,{method:'POST',body:{captcha_token:verification.token}});s.captcha=null;s.pending=null;await this.bootstrap({onboarding:false});s.selectedServer=result.server_id||pending.serverID;s.tab='servers';const server=s.servers.find(item=>item.id===s.selectedServer);if(server&&result.onboarding_required)server.onboarding_required=true;this.render();await this.showServerOnboarding(s.selectedServer);return;}
      if (pending.kind==='create_server' || pending.kind==='join_server') {
        const created=pending.kind==='create_server' ? await request('/api/servers',{method:'POST',body:{name:pending.value,captcha_token:verification.token}}) : await request('/api/invites/join',{method:'POST',body:{code:pending.value,captcha_token:verification.token}});
        s.captcha=null;s.pending=null;await this.bootstrap({onboarding:false});s.selectedServer=created.server_id||s.selectedServer;s.tab='servers';const server=s.servers.find(item=>item.id===s.selectedServer);if(server&&created.onboarding_required)server.onboarding_required=true;this.render();await this.showServerOnboarding(s.selectedServer);return;
      }
      let body;
      if(pending.kind==='signup') {
        if(!challenge.terms_version || !challenge.guidelines_version) throw new Error('The current policy versions could not be loaded. Please try again.');
        body={username:pending.username,display_name:pending.display_name||pending.username,password:pending.password,birth_date:pending.birth_date,accept_terms:true,terms_version:challenge.terms_version,guidelines_version:challenge.guidelines_version,captcha_token:verification.token};
      } else body={identity:pending.identity,password:pending.password,device_id:session.device,captcha_token:verification.token};
      const result=await request(`/api/auth/${pending.kind}`,{method:'POST',body});s.captcha=null;
      if(result.two_factor_required && result.challenge_id) { s.pending={kind:'mfa',challenge_id:result.challenge_id,methods:result.methods||[]};this.render();return; }
      await this.finishAuthentication(result);
    } catch(error) {s.page=pending?.returnPage||'auth';s.captcha=null;s.pending=null;s.error=error.message;s.errorID=error.errorID||'';this.render();}
  }
  async openConversation(kind, conversationID, name, metadata = {}) {
    const data=await request(`/api/${kind==='dm'?'dms':'channels'}/${id(conversationID)}/messages?limit=50`);
    this.draft='';this.files=[];this.reply=null;this.editing=null;this.state.conversation={kind,id:conversationID,name,hasMore:!!data.has_more,...metadata};this.state.messages=data.messages||[];this.messageSyncAfter=messageCursor(this.state.messages);this.messageRefreshCycle=0;this.render();
    const conversation = this.state.conversation;
    request(this.backgroundPath(conversation)).then(background => {
      conversation.background = background;
      this.applyConversationBackground(conversation);
    }).catch(() => {});
    request(`/api/${kind==='dm'?'dms':'channels'}/${id(conversationID)}/read`,{method:'POST'}).catch(()=>{});
  }
  async openChannel(channel) {
    const kind=channelKind(channel);
    if(kind==='voice'){await this.calls.startVoice(channel);return;}
    if(kind==='stage'){this.toast('Stage channels are not available here yet.');return;}
    if(kind==='forum'){this.state.activeChannel=channel;this.state.channelError='';this.state.forumPosts=[];this.state.page='forum';this.render();await this.loadForum();return;}
    if(kind==='calendar'){this.state.activeChannel=channel;this.state.channelError='';this.state.calendarEvents=[];this.state.page='calendar';this.render();await this.loadCalendar();return;}
    await this.openConversation('channel',channel.id,channel.name);
  }
  async loadForum() {
    const s=this.state,c=s.activeChannel;
    try {const [posts,permissions]=await Promise.all([request(`/api/channels/${id(c.id)}/forum-posts`),request(`/api/channels/${id(c.id)}/permissions`)]);if(s.activeChannel!==c)return;s.forumPosts=posts.posts||[];s.channelAccess=permissions.access||{};s.channelError='';}
    catch(error){s.channelError=error.message;}
    if(s.page==='forum'&&s.activeChannel===c)this.render();
  }
  async openForumPost(postID) {
    const s=this.state,c=s.activeChannel;s.forumPostID=postID;s.forumPost=null;s.channelError='';s.page='forum-post';this.render();
    try {const result=await request(`/api/forum-posts/${id(postID)}/messages`);if(s.activeChannel!==c||s.forumPostID!==postID)return;s.forumPost={...s.forumPosts?.find(item=>item.id===postID),...result.post};s.forumReplies=result.messages||[];}
    catch(error){s.channelError=error.message;}
    if(s.page==='forum-post'&&s.forumPostID===postID)this.render();
  }
  async loadCalendar() {
    const s=this.state,c=s.activeChannel,from=Date.now()-30*86400000,to=Date.now()+366*86400000;
    try {const result=await request(`/api/channels/${id(c.id)}/calendar-events?from=${from}&to=${to}`);if(s.activeChannel!==c)return;s.calendarEvents=result.events||[];s.calendarCanCreate=!!result.can_create;s.channelError='';}
    catch(error){s.channelError=error.message;}
    if(s.page==='calendar'&&s.activeChannel===c)this.render();
  }
  async loadFeed() {
    const s=this.state;
    try {const result=await request('/api/feed');s.feed=result.posts||[];s.stories=result.stories||[];s.channelMessages=result.channel_messages||[];s.serverSummaries=result.server_summaries||[];s.feedError='';}
    catch(error){s.feedError=error.message;}
    if(s.page==='app'&&s.tab==='feed'&&!s.conversation)this.render();
  }
  async loadFeedSources() {
    const s=this.state;s.page='feed-sources';s.sourcesError='';this.render();
    try {s.feedSources=await request('/api/feed/sources');}
    catch(error){s.sourcesError=error.message;}
    if(s.page==='feed-sources')this.render();
  }
  async loadServerSettings(serverID) {
    const s=this.state;if(!serverID)return;
    s.serverSettingsID=serverID;s.serverSettingsError='';s.serverCapabilities=null;s.serverRoles=[];s.serverPermissionBits={};s.serverInvites=[];s.serverBoost=null;s.serverMembers=[];s.serverMemberError='';s.serverRequirements=null;s.newInvite=null;s.boostCheckoutURL=null;s.page='server-settings';this.render();
    try {
      const roles=await request(`/api/servers/${id(serverID)}/roles`);if(s.serverSettingsID!==serverID)return;
      s.serverCapabilities=roles.capabilities||{};s.serverRoles=roles.roles||[];s.serverPermissionBits=roles.permissions||{};
      const owner=s.servers.find(item=>item.id===serverID)?.owner_id===s.me?.id;
      const canManageMembers=owner||s.serverCapabilities.can_kick_members||s.serverCapabilities.can_manage_roles;
      const [boost,invites,members,requirements]=await Promise.all([
        request(`/api/servers/${id(serverID)}/boost`).catch(()=>null),
        owner||s.serverCapabilities.can_manage_server?request(`/api/servers/${id(serverID)}/invites`).catch(()=>null):Promise.resolve(null),
        canManageMembers?request(`/api/servers/${id(serverID)}/members`).catch(error=>({error:error.message})):Promise.resolve(null),
        owner||s.serverCapabilities.can_manage_server?request(`/api/servers/${id(serverID)}/requirements`).catch(()=>null):Promise.resolve(null)
      ]);
      if(s.serverSettingsID!==serverID)return;
      s.serverBoost=boost;s.serverInvites=invites?.invites||[];s.serverMembers=members?.members||[];s.serverMemberError=members?.error||'';s.serverRequirements=requirements?.requirements||{min_account_age_days:0,require_verified_email:false};
    }catch(error){s.serverSettingsError=error.message;}
    if(s.page==='server-settings'&&s.serverSettingsID===serverID)this.render();
  }
  async refreshServerSettingsChannels() {
    const serverID=this.state.serverSettingsID;if(!serverID)return;
    const data=await request(`/api/servers/${id(serverID)}/channels`);
    this.state.channels=this.state.channels.filter(channel=>channel.server_id!==serverID).concat(data.channels||[]);
    this.state.categories=this.state.categories.filter(category=>category.server_id!==serverID).concat(data.categories||[]);
    if(this.state.page==='server-settings')this.render();
  }
  async refreshServerSettingsMembers() {
    const serverID=this.state.serverSettingsID;if(!serverID)return;
    const result=await request(`/api/servers/${id(serverID)}/members`);
    this.state.serverMembers=result.members||[];this.state.serverMemberError='';
    if(this.state.page==='server-settings')this.render();
  }
  async refreshServerSettingsRoles() {
    const serverID=this.state.serverSettingsID;if(!serverID)return;
    const result=await request(`/api/servers/${id(serverID)}/roles`);
    this.state.serverRoles=result.roles||[];this.state.serverPermissionBits=result.permissions||{};this.state.serverCapabilities=result.capabilities||this.state.serverCapabilities;
    if(this.state.page==='server-settings')this.render();
  }
  async moveServerRole(roleID,direction) {
    const s=this.state,serverID=s.serverSettingsID,previous=(s.serverRoles||[]).filter(role=>!role.is_default).slice().sort((a,b)=>Number(b.position||0)-Number(a.position||0));
    const from=previous.findIndex(role=>role.id===roleID),to=from+Math.sign(direction);if(!serverID||from<0||to<0||to>=previous.length)return;
    const ordered=previous.slice(),[moved]=ordered.splice(from,1);ordered.splice(to,0,moved);
    const updated=[];
    const savePosition=async(role,position)=>request(`/api/servers/${id(serverID)}/roles/${id(role.id)}`,{method:'PATCH',body:{name:role.name,color:role.color,color_2:role.color_2,gradient_angle:role.gradient_angle,icon_url:role.icon_url,permissions:Number(role.permissions||0),position}});
    try{
      for(let index=0;index<ordered.length;index++){const role=ordered[index],position=ordered.length-index;if(position===Number(role.position))continue;await savePosition(role,position);updated.push(role);}
      await this.refreshServerSettingsRoles();this.toast('Role order saved.');
    }catch(error){for(const role of updated)await savePosition(role,Number(role.position||1)).catch(()=>{});await this.refreshServerSettingsRoles().catch(()=>{});this.toast(error.message);}
  }
  async setMemberRole(toggle) {
    const s=this.state,serverID=s.serverSettingsID,memberID=toggle.dataset.memberId,roleID=toggle.dataset.roleId;
    if(!serverID||!memberID||!roleID)return;
    const method=toggle.checked?'PUT':'DELETE';toggle.disabled=true;
    try {
      await request(`/api/servers/${id(serverID)}/members/${id(memberID)}/roles/${id(roleID)}`,{method});
      const member=s.serverMembers?.find(item=>item.id===memberID),role=s.serverRoles?.find(item=>item.id===roleID);
      if(member&&role){member.server_roles=member.server_roles||[];member.server_roles=toggle.checked?[...member.server_roles.filter(item=>item.id!==roleID),role]:member.server_roles.filter(item=>item.id!==roleID);}
      this.toast(toggle.checked?'Role assigned.':'Role removed.');
    }catch(error){toggle.checked=!toggle.checked;this.toast(error.message);}
    finally{toggle.disabled=false;}
  }
  async openPost(postID) {
    const s=this.state,post=s.feed.find(item=>item.id===postID);if(!post)return;
    s.activePost=post;s.postError='';s.postComments=[];s.postEngagement=null;s.page='post-detail';this.render();
    try {const result=await request(`/api/posts/${id(postID)}/comments`);if(s.activePost?.id!==postID)return;s.postComments=result.comments||[];s.postEngagement={like_count:result.like_count,comment_count:result.comment_count,viewer_liked:result.viewer_liked};}
    catch(error){s.postError=error.message;}
    if(s.page==='post-detail'&&s.activePost?.id===postID)this.render();
  }
  async loadThreads() {
    const s=this.state,c=s.conversation;if(!c||c.kind!=='channel')return;
    s.page='threads-list';s.threadError='';this.render();
    try {const result=await request(`/api/channels/${id(c.id)}/threads`);if(s.conversation===c){s.threads=result.threads||[];s.threadError='';}}
    catch(error){s.threadError=error.message;}
    if(s.page==='threads-list')this.render();
  }
  async openThread(threadID) {
    const s=this.state;s.threadID=threadID;s.thread=null;s.threadMessages=[];s.threadError='';s.page='thread';this.render();
    await this.loadThreadMessages(threadID);
  }
  async loadThreadMessages(threadID) {
    const s=this.state;if(!threadID)return;
    try {const result=await request(`/api/threads/${id(threadID)}/messages`);if(s.threadID!==threadID)return;s.thread=result.thread;s.threadMessages=result.messages||[];s.threadHasMore=s.threadMessages.length===100;s.threadError='';}
    catch(error){s.threadError=error.message;}
    if(s.page==='thread'&&s.threadID===threadID)this.render();
  }
  async loadOlderThreadMessages() {
    const s=this.state,threadID=s.threadID,oldest=s.threadMessages?.[0];if(!threadID||!oldest)return;
    try {const result=await request(`/api/threads/${id(threadID)}/messages?before=${encodeURIComponent(oldest.created_at)}`);if(s.threadID!==threadID)return;s.threadMessages=mergeMessages(result.messages||[],s.threadMessages);s.threadHasMore=(result.messages||[]).length===100;s.threadError='';this.render();}
    catch(error){s.threadError=error.message;this.toast(error.message);}
  }
  async showServerOnboarding(serverID) {
    const s=this.state,server=s.servers.find(item=>item.id===serverID);
    if(!server?.onboarding_required || s.page!=='app')return;
    try {
      const {onboarding}=await request(`/api/servers/${id(serverID)}/onboarding`);
      if(s.selectedServer!==serverID || s.page!=='app')return;
      if(!onboarding?.enabled || onboarding.completed){server.onboarding_required=false;return;}
      s.onboardingServerID=serverID;s.onboardingInfo=onboarding;s.onboardingError='';s.page='server-onboarding';this.render();
    }catch(error){this.toast(`Could not load server setup: ${error.message}`);}
  }
  async openDeepLink(query) {
    const s=this.state;const valid=value=>value && /^[A-Za-z0-9_-]{1,128}$/.test(value);
    const gift=query.get('gift');if(valid(gift)){history.replaceState({},'',location.pathname);await this.loadPlusGift(gift);return;}
    const friend=query.get('add_friend');if(valid(friend)){s.pendingFriendID=friend;s.page='friend-qr';this.render();return;}
    const dm=query.get('dm_id')||query.get('open_dm'),channel=query.get('channel_id'),server=query.get('server_id');
    if(valid(dm)) {const match=s.dms.find(item=>item.id===dm);s.page='app';s.tab='messages';await this.openConversation('dm',dm,match?.display_name||match?.name||'Message');}
    else if(valid(channel)) {const match=s.channels.find(item=>item.id===channel);if(valid(server))s.selectedServer=server;else if(match?.server_id)s.selectedServer=match.server_id;s.page='app';s.tab='servers';if(match)await this.openChannel(match);else await this.openConversation('channel',channel,'Channel');}
    else if(query.has('friend_request_id')) {s.page='app';s.tab='friends';this.render();}
    else if(query.has('post_id')) {s.page='app';s.tab='feed';await this.loadFeed();const postID=query.get('post_id');if(valid(postID)&&s.feed.some(item=>item.id===postID))await this.openPost(postID);}
    else if(query.has('call_id')) {s.page='app';this.render();}
    else return;
    history.replaceState({},'',location.pathname);
  }
  async loadSecurity() {
    const s=this.state;s.page='security';s.securityLoading=true;s.securityError='';this.render();
    try {const [settings,keys,sessions]=await Promise.all([request('/api/account/2fa'),request('/api/account/passkeys'),request('/api/account/sessions')]);s.security=settings;s.passkeys=keys.passkeys||[];s.sessions=sessions.sessions||[];}
    catch(error){if(s.backupCodes?.length && s.security){s.securityError='';this.toast('Your codes are ready. Account status could not be refreshed.');}else s.securityError=error.message;}
    finally{s.securityLoading=false;if(s.page==='security')this.render();}
  }
  async loadDiscovery(query) {
    const s=this.state;s.page='discovery';s.discoveryQuery=query;s.discoveryLoading=true;s.discoveryError='';this.render();
    try {const result=await request(`/api/discovery?${new URLSearchParams({query})}`);s.discovery=result.servers||[];}
    catch(error){s.discoveryError=error.message;}
    finally{s.discoveryLoading=false;if(s.page==='discovery')this.render();}
  }
  async loadMap() {
    const s=this.state;try{const [friends,location]=await Promise.all([request('/api/map/friends'),request('/api/map/location')]);s.mapFriends=friends.friends||[];s.mapLocation=location;s.mapAudience=location.audience||'friends';s.mapRecipientIDs=location.recipient_ids||[];s.mapError='';}catch(error){s.mapError=error.message;}if(s.tab==='map'&&s.page==='app')this.render();
  }
  drawMap() {
    const host=this.querySelector('#friend-map');if(!host)return;
    loadPwaStylesheet('./leaflet.css','leaflet').then(()=>loadPwaScript('./leaflet.js')).then(()=>{if(!host.isConnected||!window.L)return;this.drawLoadedMap(host);}).catch(()=>{if(host.isConnected)host.textContent='Map tools could not be loaded. Try again.';});
  }
  drawLoadedMap(host) {
    const points=(this.state.mapFriends||[]).filter(friend=>friend.lat!=null&&friend.lng!=null&&Number.isFinite(Number(friend.lat))&&Number.isFinite(Number(friend.lng)));
    const map=window.L.map(host,{scrollWheelZoom:false}).setView(points.length?[Number(points[0].lat),Number(points[0].lng)]:[20,0],points.length?10:2);
    window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap contributors'}).addTo(map);
    for(const friend of points){const name=document.createElement('span');name.textContent=friend.display_name||friend.username||'Friend';window.L.circleMarker([Number(friend.lat),Number(friend.lng)],{radius:8,color:'#007aff',fillOpacity:.8}).addTo(map).bindPopup(name);}
    requestAnimationFrame(()=>map.invalidateSize());
  }
  async reloadMessages() {
    const c=this.state.conversation;if(!c)return;const data=await request(`${conversationPath(c)}?limit=50`);if(this.state.conversation!==c)return;
    const retained=this.state.messages.filter(m=>Number(m.created_at)<Number(data.messages?.[0]?.created_at||0));this.state.messages=mergeMessages(retained,data.messages||[]);this.messageSyncAfter=messageCursor(this.state.messages);c.hasMore=c.hasMore||!!data.has_more;this.render();
  }
  async loadOlder() {
    const c=this.state.conversation,oldest=this.state.messages[0];if(!c||!oldest||this.loadingOlder)return;
    this.loadingOlder=true;try {const data=await request(`${conversationPath(c)}?limit=50&before_ts=${encodeURIComponent(oldest.created_at)}`);if(this.state.conversation!==c)return;const scroll=this.querySelector('.messages'),oldHeight=scroll?.scrollHeight||0,oldTop=scroll?.scrollTop||0;this.state.messages=mergeMessages(data.messages||[],this.state.messages);c.hasMore=!!data.has_more;this.render();const next=this.querySelector('.messages');if(next)next.scrollTop=oldTop+next.scrollHeight-oldHeight;}finally{this.loadingOlder=false;}
  }
  async openAttachment(attachment) {
    const url=protectedMediaURL(attachment.url);const response=await fetch(url,{headers:{Authorization:`Bearer ${session.token}`},cache:'no-store'});if(!response.ok)throw new Error('Could not open this attachment.');
    const blob=await response.blob();if(this.mediaURL)URL.revokeObjectURL(this.mediaURL);this.mediaURL=URL.createObjectURL(blob);
    const link=document.createElement('a');link.href=this.mediaURL;link.download=attachment.file_name||'attachment';link.target='_blank';link.rel='noopener';link.click();
  }
  startRefresh() {
    this.scheduleRefresh(5000);
  }
  scheduleRefresh(delay) {
    clearTimeout(this.refreshTimer);
    if(!session.token||document.hidden)return;
    this.refreshTimer=setTimeout(()=>this.refreshOnce(),Math.max(1000,delay));
  }
  async refreshOnce() {
      const s=this.state;
      if (!session.token || document.hidden) {this.refreshTimer=null;return;}
      if(s.page!=='app') {this.scheduleRefresh(180000);return;}
      if (this.refreshBusy) {this.scheduleRefresh(10000);return;}
      const current=s.conversation;
      let nextDelay=current?30000:(Date.now()-this.lastUserActivity<60000?90000:300000);
      this.refreshBusy=true;
      this.lastRefreshAt=Date.now();
      try {
        if (current) {
          // Prefer the backend's small message delta response. A full window
          // every fourth refresh also reconciles deletions and missed updates.
          const fullRefresh=++this.messageRefreshCycle%4===0||!this.messageSyncAfter;
          const messageURL=`/api/${current.kind==='dm'?'dms':'channels'}/${id(current.id)}/messages`;
          const result=await request(fullRefresh?`${messageURL}?limit=50`:`${messageURL}?after=${encodeURIComponent(this.messageSyncAfter)}`);
          this.refreshFailures=0;
          const latest=result.messages||[];
          if (s.conversation!==current || s.page!=='app') return;
          if(this.editing || this.loadingOlder)return;
          const merged=fullRefresh
            ?mergeMessages(s.messages.filter(m=>Number(m.created_at)<Number(latest[0]?.created_at||0)),latest)
            :[...new Map([...s.messages,...latest].map(message=>[message.id,message])).values()].sort((a,b)=>Number(a.created_at)-Number(b.created_at)||String(a.id).localeCompare(String(b.id)));
          this.messageSyncAfter=Math.max(this.messageSyncAfter,messageCursor(latest));
          if(messagesMatch(merged,s.messages))return;
          const input=this.querySelector('.composer textarea'), focused=document.activeElement===input;
          const scroll=this.querySelector('.messages'), nearBottom=scroll && scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<80, oldTop=scroll?.scrollTop||0;
          s.messages=merged;this.render();
          const next=this.querySelector('.composer textarea'), nextScroll=this.querySelector('.messages');
          if(next && focused)next.focus();if(nextScroll&&!nearBottom)nextScroll.scrollTop=oldTop;
        } else {
          const result=await request('/api/sync/cursor',{method:'POST',body:{views:[],include_social:true}});
          this.refreshFailures=0;
          if(s.conversation || s.page!=='app')return;
          const changed=JSON.stringify(s.dms)!==JSON.stringify(result.dms||s.dms)||JSON.stringify(s.requests)!==JSON.stringify(result.friend_requests||s.requests)||JSON.stringify(s.messageRequests)!==JSON.stringify(result.message_requests||s.messageRequests);
          if(result.dms)s.dms=result.dms;if(result.friend_requests)s.requests=result.friend_requests;if(result.friends)s.friends=result.friends;if(result.message_requests)s.messageRequests=result.message_requests;
          if(changed && ['servers','messages'].includes(s.tab))this.render();
        }
        this.refreshFailures=0;
      } catch { this.refreshFailures=Math.min(8,this.refreshFailures+1); /* Retry with backoff while keeping the current view. */ }
      finally {
        if(this.refreshFailures>0)nextDelay=Math.min(300000,Math.max(nextDelay,30000)*(2**Math.min(this.refreshFailures-1,4)));
        this.refreshBusy=false;
        if(session.token&&!document.hidden)this.scheduleRefresh(nextDelay);
      }
  }
}
customElements.define('orbyte-app', OrbyteApp);




