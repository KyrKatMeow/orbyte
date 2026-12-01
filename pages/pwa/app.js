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

class OrbyteApp extends HTMLElement {
  constructor() {
    super();
    this.state = { page: 'loading', mode: 'login', tab: 'servers', me: null, servers: [], channels: [], dms: [], friends: [], requests: [], messageRequests: [], selectedServer: null, conversation: null, messages: [], feed: [], error: '', busy: false, captcha: null, pending: null };
    this.installEvent = null;
    this.calls = new CallService();
    this.refreshTimer = null;
    this.draft = ''; this.files = []; this.reply = null; this.editing = null; this.loadingOlder = false; this.mediaURL = null;
    this.calls.addEventListener('change', () => this.renderCallOverlay());
    this.onClick = this.onClick.bind(this);
    this.onSubmit = this.onSubmit.bind(this);
  }
  connectedCallback() {
    this.addEventListener('click', this.onClick);
    this.addEventListener('submit', this.onSubmit);
    this.addEventListener('input', event => { if (event.target.matches('.composer textarea')) this.draft=event.target.value; });
    this.addEventListener('change', event => { if (event.target.matches('[name="files"]')) { this.files=Array.from(event.target.files); if(this.files.length>4) {this.files=[];this.toast('You can attach up to four files.');} this.render(); } });
    this.addEventListener('change', event => { const move=event.target.closest('[data-folder-move]'); if(move)this.moveServerToFolder(move.dataset.folderMove,move.value); });
    this.addEventListener('change', event => { if(event.target.matches('#report-reason'))this.updateReportSubcategories(event.target.value); });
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
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js', { scope: '/pwa/' }).catch(console.error);
    navigator.serviceWorker?.addEventListener('message', event => {if(event.data?.type==='ORBYTE_OPEN'){const query=new URLSearchParams(event.data.query||'');history.replaceState({},'',`${location.pathname}?${query}`);if(this.state.me)this.openDeepLink(query).catch(error=>this.toast(error.message));}});
    this.start();
  }
  async start() {
    if (session.token) {
      try { await this.bootstrap(); this.offerInstall(); return; }
      catch (error) {
        if (error.status === 401) session.token = '';
        else { this.state.page = 'restore'; this.state.error = error.message; this.render(); return; }
      }
    }
    this.state.page = 'auth'; this.render();
  }
  offerInstall() {
    if (this.state.page==='app' && !localStorage.getItem('orbyte.pwa.install-dismissed') && !matchMedia('(display-mode: standalone)').matches && !navigator.standalone) {
      this.state.previousPage='app'; this.state.page='install'; this.render();
    }
  }
  async bootstrap({ onboarding = true } = {}) {
    const data = await request('/api/bootstrap/core');
    Object.assign(this.state, { me: data.me, servers: data.servers || [], channels: data.channels || [], categories: data.categories || [], dms: data.dms || [], friends: data.friends || [], requests: data.friend_requests || [], sentRequests: data.sent_friend_requests || [], messageRequests: data.message_requests || [], page: 'app', error: '' });
    this.loadServerFolders();
    if (!this.state.servers.some(server => server.id === this.state.selectedServer)) this.state.selectedServer = this.state.servers[0]?.id || null;
    if (!this.state.me) throw new Error('Your account could not be loaded.');
    this.storeCurrentAccount();
    this.state.accountAddMode=false;this.state.previousAccountToken='';
    this.calls.monitor();
    this.startRefresh();
    let linkError='';
    try { await this.openDeepLink(new URLSearchParams(location.search)); }
    catch(error) {linkError=error.message;history.replaceState({},'',location.pathname);}
    if (this.isBetaHost() && !localStorage.getItem(this.betaConsentKey())) {
      this.state.betaReturnPage = this.state.page;
      this.state.page = 'beta-consent';
    }
    this.render();
    if(linkError)this.toast(linkError);
    this.loadFeed().catch(()=>{});
    if(onboarding && this.state.page === 'app' && !this.state.conversation) await this.showServerOnboarding(this.state.selectedServer);
  }
  render() {
    const s = this.state;
    try {
    if (s.page === 'loading') { this.innerHTML = '<div class="boot" role="status">Opening Orbyte…</div>'; return; }
    if (s.page === 'restore') { this.innerHTML = `<main class="screen"><div class="screen-content"><h1>Couldn’t open Orbyte</h1><p class="hint">${escape(s.error)}</p>${button('Try again','retry','full')}${button('Sign out','forget','plain')}</div></main>`; return; }
    if (s.page === 'install') { this.renderInstall(); return; }
    if (s.page === 'qr') { this.renderQR(); return; }
    if (s.page === 'wallet-guide') { this.renderWalletGuide(); return; }
    if (s.page === 'message-report') { this.renderMessageReport(); return; }
    if (s.page === 'reminders') { this.renderReminders(); return; }
    if (s.page === 'saved-settings') { this.renderSavedSettings(); return; }
    if (s.page === 'account-switch') { this.renderAccountSwitcher(); return; }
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
    } finally {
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
    if (window.QRCode) new window.QRCode(host,{text:url,width:240,height:240,correctLevel:window.QRCode.CorrectLevel.M});
    else host.textContent='QR code could not be loaded. Share the link below instead.';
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
  renderAccountSwitcher() {
    const s=this.state,accounts=s.savedAccounts||[];
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','account-switch-close')}<h1>Switch account</h1></header><main class="content"><div class="content-inner"><h2 class="large-title">Your accounts</h2><p class="hint">Saved sessions stay in this browser on this device.</p><div class="card">${accounts.map(account=>`<div class="row">${avatar(account)}<span class="detail"><strong>${escape(account.display_name||account.username||'Orbyte account')}</strong><small>@${escape(account.username||'')}</small>${account.id===s.me?.id?'<small class="hint">Current account</small>':''}</span>${account.id!==s.me?.id?`<button class="button plain" data-account-switch="${escape(account.id)}">Switch</button>`:''}<button class="button plain" data-account-forget="${escape(account.id)}">Remove</button></div>`).join('')||'<p class="empty">No saved accounts.</p>'}</div>${button('Add another account','account-add','full')}</div></main></div>`;
  }
  savedAccounts() { try {const value=JSON.parse(localStorage.getItem('orbyte.pwa.accounts')||'[]');return Array.isArray(value)?value.filter(item=>item&&item.id&&item.token):[];} catch{return [];} }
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
    const serverChannels=s.channels.filter(item=>item.server_id===server.id);
    const serverCategories=(s.categories||[]).filter(item=>item.server_id===server.id);
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','server-settings-close')}<h1>Server settings</h1></header><main class="content"><div class="content-inner"><div class="row server-settings-hero">${avatar(server)}<div><h2>${escape(server.name)}</h2><p class="hint">${owner?'You own this server':'You are a member'}</p></div></div>${s.serverSettingsError?`<p class="error">${escape(s.serverSettingsError)}</p>${button('Try again','server-settings-reload','secondary')}`:''}<h3>Notifications</h3><form data-form="server-notifications"><div class="card"><div class="row"><label for="server-level">Notify me about</label><select id="server-level" name="level"><option value="mentions" ${server.notification_level==='mentions'?'selected':''}>Mentions</option><option value="all" ${server.notification_level==='all'?'selected':''}>All messages</option><option value="mute" ${server.notification_level==='mute'?'selected':''}>Muted</option></select></div></div><button class="button secondary full">Save notification preference</button></form>${manage?`<h3>Server name</h3><form data-form="server-name"><div class="card"><div class="row"><label for="server-name">Name</label><input id="server-name" name="name" value="${escape(server.name)}" minlength="2" maxlength="64" required></div></div><button class="button secondary full">Save name</button></form>`:''}<h3>Channels</h3><div class="card">${serverChannels.map(channel=>`<div class="row"><span class="detail">${escape(channel.name)}</span><small class="hint">${escape(channelKind(channel))}</small></div>`).join('')||'<p class="empty">No channels yet.</p>'}</div>${channels?`<details class="card channel-create"><summary>Create channel</summary><form data-form="channel-create"><label for="channel-name">Name</label><input id="channel-name" name="name" maxlength="80" required><label for="channel-type">Type</label><select id="channel-type" name="type"><option value="text">Text</option><option value="voice">Voice</option><option value="forum">Forum</option><option value="calendar">Calendar</option><option value="stage">Stage</option></select><button class="button full">Create channel</button></form></details>`:''}<h3>Invites</h3>${invite?`<details class="card channel-create"><summary>Create invite</summary><form data-form="invite-create"><label for="invite-channel">Open channel</label><select id="invite-channel" name="channel_id"><option value="">Server home</option>${serverChannels.map(channel=>`<option value="${escape(channel.id)}">${escape(channel.name)}</option>`).join('')}</select><label for="invite-expiry">Expires after</label><select id="invite-expiry" name="expires_hours"><option value="168">7 days</option><option value="24">1 day</option><option value="1">1 hour</option><option value="">Never</option></select><label for="invite-uses">Maximum uses (optional)</label><input id="invite-uses" name="max_uses" type="number" min="1" max="100000"><button class="button full">Create invite link</button></form></details>`:''}${s.newInvite?`<div class="card"><div class="row"><span class="detail">${escape(`https://orbyte.fun/invites/${s.newInvite}`)}</span><button class="button plain" data-invite-share="${escape(s.newInvite)}">Share</button></div></div>`:''}${manage?`<div class="card">${(s.serverInvites||[]).map(item=>{const active=!item.revoked_at&&(!item.expires_at||Number(item.expires_at)>Date.now())&&(!item.max_uses||Number(item.uses)<Number(item.max_uses));return `<div class="row"><span class="detail"><strong>${escape(item.code)}</strong><small class="hint">${active?'Active':'Inactive'} · ${Number(item.uses||0)} uses</small></span>${active?`<button class="button plain" data-invite-share="${escape(item.code)}">Share</button><button class="button plain" data-invite-revoke="${escape(item.code)}">Revoke</button>`:''}</div>`;}).join('')||'<p class="empty">No invites yet.</p>'}</div>`:''}<h3>Boosts</h3><div class="card"><div class="row"><span class="detail">Level ${Number(s.serverBoost?.level||0)} · ${Number(s.serverBoost?.boost_count||0)} active boosts</span></div></div>${s.serverBoost?.checkout_available?button('Boost this server','server-boost','secondary full'):''}${s.boostCheckoutURL?`<a class="button full external-link" href="${escape(s.boostCheckoutURL)}" target="_blank" rel="noopener">Open secure checkout</a>`:''}${!owner?`<h3>Membership</h3>${button('Leave server','server-leave','danger full')}`:''}</div></main></div>`;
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
    const me=this.state.me;
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('Cancel','profile-close')}<h1>Edit profile</h1></header><main class="content"><div class="content-inner"><form data-form="profile"><h3>Identity</h3><div class="card channel-create"><label for="profile-username">Username</label><input id="profile-username" name="username" value="${escape(me.username||'')}" minlength="2" maxlength="24" autocomplete="username" required><label for="profile-name">Display name</label><input id="profile-name" name="display_name" value="${escape(me.display_name||'')}" maxlength="32" required><label for="profile-about">About me</label><textarea id="profile-about" name="about" maxlength="600" rows="5">${escape(me.about||me.bio||'')}</textarea><p class="hint">Your bio can have up to 190 visible characters.</p></div><h3>Profile images</h3><div class="card channel-create"><label for="profile-avatar">Avatar · PNG, JPEG, WebP or GIF · up to 4 MB</label><input id="profile-avatar" name="avatar" type="file" accept="image/png,image/jpeg,image/webp,image/gif"><label for="profile-banner">Banner · PNG, JPEG, WebP or GIF · up to 8 MB</label><input id="profile-banner" name="banner" type="file" accept="image/png,image/jpeg,image/webp,image/gif"></div><h3>Profile appearance</h3><div class="card channel-create"><label for="profile-color-1">Banner color</label><input id="profile-color-1" name="banner_color_1" type="color" value="${escape(me.banner_color_1||'#5865f2')}"><label for="profile-color-2">Gradient color</label><input id="profile-color-2" name="banner_color_2" type="color" value="${escape(me.banner_color_2||'#3b3f8f')}"><label for="profile-gradient">Gradient angle</label><input id="profile-gradient" name="profile_gradient_angle" type="range" min="0" max="360" value="${Number(me.profile_gradient_angle||135)}"><label class="legal"><input type="checkbox" name="profile_theme_enabled" ${(me.profile_theme_enabled===undefined||me.profile_theme_enabled===null||!(me.profile_theme_enabled===false||Number(me.profile_theme_enabled)===0))?'checked':''}><span>Use my profile theme</span></label></div><p class="error" role="alert">${escape(this.state.error)}</p><button class="button full">Save profile</button></form></div></main></div>`;
  }
  renderWrapped() {
    const s=this.state, w=s.wrapped;
    this.innerHTML=`<div class="shell"><header class="toolbar">${button('‹ Back','wrapped-close')}<h1>Wrapped 2026</h1></header><main class="content"><div class="content-inner"><h2 class="large-title">Your year on Orbyte</h2>${s.wrappedLoading?'<p class="empty">Gathering your year…</p>':s.wrappedError?`<p class="error">${escape(s.wrappedError)}</p>${button('Try again','wrapped-open','secondary')}`:w?`<p class="hint">A look back at your conversations and communities.</p><div class="wrapped-grid">${[['Messages sent',w.messages_sent],['Servers joined',w.servers_joined],['Servers created',w.servers_created],['Days on Orbyte',w.days_on_orbyte]].map(([label,value])=>`<div class="card wrapped-stat"><span>${escape(label)}</span><strong>${Number(value||0).toLocaleString()}</strong></div>`).join('')}</div><h3>Best friends</h3><div class="card">${(w.best_friends||[]).map(friend=>`<div class="row">${avatar(friend)}<span>${escape(friend.display_name||friend.username)}<small class="hint"> · ${Number(friend.message_count||0).toLocaleString()} messages</small></span></div>`).join('')||'<p class="empty">Your list is still warming up.</p>'}</div>${w.most_active_server?`<h3>Most active server</h3><div class="card"><div class="row">${escape(w.most_active_server.name)} · ${Number(w.most_active_server.message_count||0).toLocaleString()} messages</div></div>`:''}<p class="hint">Your recap is private until you share it.</p>${button('Share outside Orbyte','wrapped-share','secondary full')}<h3>Share in a conversation</h3><div class="card">${s.dms.filter(dm=>!dm.is_saved_messages).map(dm=>`<button class="list-button" data-wrapped-dm="${escape(dm.id)}">${avatar(dm)}<span class="detail">${escape(dm.display_name||dm.name||dm.username||'Conversation')}</span><span class="chevron">›</span></button>`).join('')||'<p class="empty">Start a conversation to share your recap.</p>'}</div>`:''}</div></main></div>`;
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
    this.innerHTML = `<main class="screen"><div class="screen-content"><div class="brand"><img src="/assets/icon.png" alt=""><div><h1>Orbyte</h1><p>Communities, conversation, and friends.</p></div></div><div class="segmented"><button data-mode="login" class="${signup?'':'active'}">Log in</button><button data-mode="signup" class="${signup?'active':''}">Create account</button></div><form data-form="${signup?'signup':'login'}"><div class="card">${signup?'<div class="row"><label for="username">Username</label><input id="username" name="username" autocomplete="username" required minlength="2" maxlength="24"></div><div class="row"><label for="display">Display name</label><input id="display" name="display_name" maxlength="40"></div>':'<div class="row"><label for="identity">Account</label><input id="identity" name="identity" autocomplete="username" placeholder="Username or email" required></div>'}<div class="row"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="${signup?'new-password':'current-password'}" minlength="8" required></div>${signup?'<div class="row"><label for="confirm">Confirm</label><input id="confirm" name="confirm" type="password" autocomplete="new-password" required></div><div class="row"><label for="birthday">Birthday</label><input id="birthday" name="birth_date" type="date" required></div>':''}</div>${signup?'<label class="legal"><input type="checkbox" name="terms" required><span>I accept the <a href="/terms" target="_blank">Terms of Service</a> and <a href="/guidelines" target="_blank">Community Guidelines</a>. See the <a href="/privacy" target="_blank">Privacy Policy</a>.</span></label>':''}<p class="error" role="alert">${escape(s.error)}</p><button class="button full" ${s.busy?'disabled':''}>${signup?'Create account':'Log in'}</button></form>${signup?'':button('Forgot your password?','reset-open')}${button('Install Orbyte','install')}</div></main>`;
  }
  renderApp() {
    const s = this.state;
    if (s.conversation) { this.renderConversation(); return; }
    const names = { servers:'Servers', messages:'Messages', friends:'Friends', map:'Map', feed:'Feed', you:'You' };
    let body = '';
    if (s.tab === 'servers') {
      const channels = s.channels.filter(channel => channel.server_id === s.selectedServer && !['map','location'].includes(String(channel.channel_kind || channel.type || '').toLowerCase()));
      body = `<h2 class="large-title">Servers</h2>${this.folderMarkup()}<div class="server-row">${s.servers.filter(server=>!s.serverFolders?.some(folder=>folder.server_ids.includes(server.id))).map(server => `<button data-server="${escape(server.id)}" class="${s.selectedServer===server.id?'selected':''}">${avatar(server)}<span>${escape(server.name)}</span></button>`).join('')}<button data-action="server-entry"><span class="avatar">＋</span><span>Add</span></button><button data-action="folder-create"><span class="avatar">▰</span><span>Folder</span></button><button data-action="discovery-open"><span class="avatar">⌕</span><span>Explore</span></button></div><h3>${escape(s.servers.find(x => x.id === s.selectedServer)?.name || 'Your servers')}</h3><div class="card">${channels.map(channel => `<button class="list-button" data-channel="${escape(channel.id)}"><span>${({voice:'◖',forum:'▤',calendar:'▦',stage:'♫'}[channelKind(channel)]||'#')}</span><span class="detail">${escape(channel.name)}</span><span class="chevron">›</span></button>`).join('') || '<p class="empty">Your channels will appear here.</p>'}</div>`;
    } else if (s.tab === 'messages') {
      body = `<h2 class="large-title">Messages</h2>${button('Open Saved Messages','saved-open','secondary full')}${s.messageRequests?.length?`<h3>Message requests · ${s.messageRequests.length}</h3><div class="card">${s.messageRequests.map(item=>`<div class="row">${avatar(item)}<span class="detail"><strong>${escape(item.display_name||item.username)}</strong><small>${escape(item.last_message||'Wants to message you')}</small></span><button class="button plain" data-message-request-accept="${escape(item.id)}">Accept</button><button class="button plain" data-message-request-decline="${escape(item.id)}">Decline</button></div>`).join('')}</div>`:''}<div class="card">${s.dms.map(dm => `<button class="list-button" data-dm="${escape(dm.id)}">${avatar(dm)}<span class="detail">${escape(dm.display_name || dm.name || dm.username || 'Conversation')}<small>${escape(dm.last_message || 'Conversation')}</small></span><span class="chevron">›</span></button>`).join('') || '<p class="empty">Your conversations will appear here.</p>'}</div>`;
    } else if (s.tab === 'friends') {
      body = `<h2 class="large-title">Friends</h2><form data-form="friend"><div class="card"><div class="row"><input name="tag" placeholder="Add by username" aria-label="Username" required><button class="button plain">Add</button></div></div></form>${s.requests.length?`<h3>Requests</h3><div class="card">${s.requests.map(person=>`<div class="row">${avatar(person)}<span class="detail">${escape(person.display_name||person.username)}</span><button class="button plain" data-friend-accept="${escape(person.id)}">Accept</button><button class="button plain" data-friend-decline="${escape(person.id)}">Decline</button></div>`).join('')}</div>`:''}<div class="card">${s.friends.map(friend => `<button class="list-button" data-friend="${escape(friend.user_id)}">${avatar(friend)}<span class="detail">${escape(friend.display_name || friend.username)}<small>@${escape(friend.username)}</small></span><span class="chevron">›</span></button>`).join('') || '<p class="empty">Your friends will appear here.</p>'}</div>`;
    } else if (s.tab === 'map') {
      body = `<h2 class="large-title">Map</h2>${s.mapError?`<p class="error">${escape(s.mapError)}</p>${button('Try again','map-refresh','secondary')}`:`<div id="friend-map" class="friend-map" aria-label="Map of friends who share their location"></div><p class="hint">Map tiles are provided by OpenStreetMap. Your location is shared only when you choose to share it.</p><div class="card"><div class="row"><span>${s.mapLocation?.sharing?'Your location is shared':'Your location is not shared'}</span></div>${s.mapLocation?.sharing?`<div class="row hint">${s.mapLocation.expires_at?`Until ${escape(new Date(Number(s.mapLocation.expires_at)).toLocaleString())}`:'Until you stop sharing'}</div>`:''}</div><form data-form="map-share"><div class="card"><div class="row"><label for="map-hours">Share for</label><select id="map-hours" name="hours"><option value="1">1 hour</option><option value="2">2 hours</option><option value="4">4 hours</option><option value="8">8 hours</option></select></div></div><p class="hint">This shares your current location with your friends. Update it again if you move.</p><button class="button full">Share current location</button></form>${s.mapLocation?.sharing?button('Stop sharing','map-stop','secondary full'):''}<h3>Friends sharing with you</h3><div class="card">${(s.mapFriends||[]).map(friend=>`<div class="row">${avatar(friend)}<span>${escape(friend.display_name||friend.username)}</span></div>`).join('')||'<p class="empty">No friends are sharing right now.</p>'}</div>`}`;
    } else if (s.tab === 'feed') {
      body = this.feedHTML();
    } else {
      body = `<h2 class="large-title">You</h2><div class="card"><div class="row">${avatar(s.me)}<div><strong>${escape(s.me?.display_name || s.me?.username)}</strong><p class="hint">@${escape(s.me?.username)}</p></div></div></div><div class="card"><button class="list-button" data-action="profile-edit">Edit profile <span class="chevron">›</span></button><button class="list-button" data-action="security-open">Account & security <span class="chevron">›</span></button><button class="list-button" data-action="notifications-open">Notifications <span class="chevron">›</span></button><button class="list-button" data-action="saved-settings">Saved Messages & Reminders <span class="chevron">›</span></button><button class="list-button" data-action="wrapped-open">Wrapped 2026 <span class="chevron">›</span></button><button class="list-button" data-action="qr">My QR code <span class="chevron">›</span></button><button class="list-button" data-action="install">Install Orbyte <span class="chevron">›</span></button><button class="list-button" data-action="logout">Sign out</button></div>`;
    }
    this.innerHTML = `<div class="shell"><header class="toolbar"><h1>${names[s.tab]}</h1>${s.tab==='servers'&&s.selectedServer?button('Settings','server-settings','plain'):''}</header><main class="content"><div class="content-inner">${body}</div></main><nav class="tabbar" aria-label="Main navigation">${Object.entries(names).map(([key,name]) => `<button data-tab="${key}" class="${s.tab===key?'active':''}" ${s.tab===key?'aria-current="page"':''}><span>${{servers:'▦',messages:'◉',friends:'♧',map:'⌖',feed:'▤',you:'●'}[key]}</span>${name}</button>`).join('')}</nav></div>`;
    if(s.tab==='you')this.querySelector('.content-inner .card:last-child')?.insertAdjacentHTML('beforeend','<button class="list-button" data-action="account-switch-open">Switch account <span class="chevron">›</span></button>');
    if(s.tab==='map'&&!s.mapError)this.drawMap();
  }
  renderConversation() {
    const s = this.state, c = s.conversation;
    this.innerHTML = `<div class="shell"><header class="toolbar">${button('‹ Back','back')}<h1>${escape(c.name)}</h1>${c.kind==='dm'?button('Call','start-call'):''}${button('Poll','poll-open')}${c.kind==='channel'?button('Threads','threads-open'):''}</header><main class="content chat"><div class="messages" aria-live="polite">${c.hasMore?button(this.loadingOlder?'Loading…':'Load older messages','load-older'):''}${s.messages.map(message => this.messageHTML(message)).join('') || '<p class="empty">No messages yet.</p>'}</div>${this.reply?`<div class="reply-bar">Replying to ${escape(this.reply.display_name||this.reply.username||'a message')}${button('Cancel','cancel-reply')}</div>`:''}${this.files.length?`<div class="reply-bar">${this.files.map(file=>escape(file.name)).join(', ')} ${button('Remove files','clear-files')}</div>`:''}<form class="composer" data-form="message"><label class="attach-button" aria-label="Attach files">＋<input type="file" name="files" multiple hidden></label><textarea name="content" aria-label="Message" placeholder="Message" rows="1" maxlength="2000">${escape(this.draft)}</textarea><button class="button" aria-label="Send message">↑</button></form>${this.editing?`<div class="message-modal" role="dialog" aria-modal="true" aria-label="Edit message"><form class="message-modal-card" data-form="edit-message"><h2>Edit message</h2><textarea name="content" maxlength="2000" rows="5" aria-label="Message text">${escape(this.editing.content||'')}</textarea><div>${button('Cancel','cancel-edit')}<button class="button">Save</button></div></form></div>`:''}</main></div>`;
    const messages = this.querySelector('.messages'); messages.scrollTop = messages.scrollHeight;
  }
  messageHTML(message) {
    const mine=message.user_id===this.state.me?.id || message.author_id===this.state.me?.id;
    const attachments=(message.attachments||[]).map(attachment=>`<button type="button" class="attachment" data-attachment="${escape(attachment.id)}">📎 ${escape(attachment.file_name || 'Attachment')}</button>`).join('');
    const reactions=(message.reactions||[]).map(reaction=>`<button type="button" class="reaction" data-react="${escape(message.id)}" data-emoji="${escape(reaction.emoji)}">${escape(reaction.emoji)} ${Number(reaction.count||0)}</button>`).join('');
    const poll=message.poll?`<div class="poll"><strong>${escape(message.poll.question)}</strong>${(message.poll.options||[]).map(option=>`<button type="button" data-poll-vote="${escape(message.poll.id)}" data-poll-option="${escape(option.id)}" class="poll-choice ${option.mine?'selected':''}"><span>${escape(option.label)}</span><span>${Number(option.votes||0)}</span></button>`).join('')}<small>${message.poll.multiple?'Choose more than one option':'Choose one option'}</small></div>`:'';
    return `<article class="message ${mine?'mine':''}"><small>${escape(message.display_name||message.username||'')}${message.edited_at?' · edited':''}</small>${message.reply?`<div class="reply-preview">${escape(message.reply.display_name||'Reply')}: ${escape(message.reply.content||'')}</div>`:''}<span>${message.poll&&message.content===message.poll.question?'':escape(message.content||'')}</span>${attachments}${poll}<div class="message-actions">${reactions}${this.state.conversation?.kind==='channel'?`<button type="button" data-message-thread="${escape(message.id)}">${message.thread_id?'Open thread':'Start thread'}</button>`:''}<button type="button" data-reply="${escape(message.id)}">Reply</button><button type="button" data-react="${escape(message.id)}" data-emoji="👍" aria-label="React with thumbs up">👍</button><button type="button" data-report="${escape(message.id)}">Report</button><button type="button" data-remind="${escape(message.id)}">Remind me</button>${mine?`<button type="button" data-edit="${escape(message.id)}">Edit</button><button type="button" data-delete="${escape(message.id)}">Delete</button>`:''}</div></article>`;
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
      if (target.dataset.action === 'beta-accept') {
        localStorage.setItem(this.betaConsentKey(), String(Date.now()));
        s.page=s.betaReturnPage||'app'; s.betaReturnPage=null; this.render();
        if(s.page==='app' && !s.conversation) await this.showServerOnboarding(s.selectedServer);
        this.offerInstall();
      }
      else if (target.dataset.action === 'beta-stable') { location.href='https://orbyte.fun/pwa/'; }
      else if (target.dataset.action === 'folder-create') { s.page='folder-create';this.render(); }
      else if (target.dataset.action === 'folder-create-close') { s.page='app';this.render(); }
      else if (target.dataset.folderDelete) { const folder=s.serverFolders.find(item=>item.id===target.dataset.folderDelete);if(!folder)return;if(!confirm(`Delete the "${folder.name}" folder? Its servers will stay in your account.`))return;s.serverFolders=s.serverFolders.filter(item=>item.id!==folder.id);s.expandedFolders=(s.expandedFolders||[]).filter(folderID=>folderID!==folder.id);this.saveServerFolders();this.render(); }
      else if (target.dataset.mode) { s.mode=target.dataset.mode; s.error=''; this.render(); }
      else if (target.dataset.serverMode) { s.serverMode=target.dataset.serverMode; s.error='';this.render(); }
      else if (target.dataset.tab) { s.tab=target.dataset.tab; if(s.tab==='feed')await this.loadFeed();else if(s.tab==='map')await this.loadMap();else this.render(); }
      else if (target.dataset.server) { s.selectedServer=target.dataset.server; const data=await request(`/api/servers/${id(s.selectedServer)}/channels`); s.channels=s.channels.filter(c=>c.server_id!==s.selectedServer).concat(data.channels || []);s.categories=s.categories.filter(c=>c.server_id!==s.selectedServer).concat(data.categories||[]);this.render(); await this.showServerOnboarding(s.selectedServer); }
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
      else if (target.dataset.inviteShare) {const url=`https://orbyte.fun/invites/${encodeURIComponent(target.dataset.inviteShare)}`;if(navigator.share)await navigator.share({title:'Join my Orbyte server',url});else{await navigator.clipboard.writeText(url);this.toast('Invite link copied.');}}
      else if (target.dataset.inviteRevoke) {if(!confirm('Revoke this invite?'))return;await request(`/api/servers/${id(s.serverSettingsID)}/invites/${id(target.dataset.inviteRevoke)}`,{method:'DELETE'});await this.loadServerSettings(s.serverSettingsID);}
      else if (target.dataset.feedChannel) {const channel=s.channels.find(item=>item.id===target.dataset.feedChannel);if(channel){s.tab='servers';s.selectedServer=channel.server_id;await this.openChannel(channel);}else this.toast('This channel is unavailable.');}
      else if (target.dataset.eventDelete) {if(!confirm('Delete this event?'))return;await request(`/api/calendar-events/${id(target.dataset.eventDelete)}`,{method:'DELETE'});await this.loadCalendar();this.toast('Event deleted.');}
      else if (target.dataset.dm) { const dm=s.dms.find(x=>x.id===target.dataset.dm); await this.openConversation('dm',dm.id,dm.display_name||dm.name||'Message'); }
      else if (target.dataset.friend) { const result=await request('/api/dms',{method:'POST',body:{user_id:target.dataset.friend}}); await this.bootstrap(); const dm=s.dms.find(x=>x.id===result.conversation_id); await this.openConversation('dm',result.conversation_id,dm?.display_name||'Message'); }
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
      else if (target.dataset.action === 'profile-edit') {s.error='';s.page='profile-edit';this.render();}
      else if (target.dataset.action === 'profile-close') {s.error='';s.page='app';this.render();}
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
      else if (target.dataset.action === 'login-passkey') {const result=await useLoginPasskey(s.pending.challenge_id);saveSession(result);s.pending=null;await this.bootstrap();this.offerInstall();}
      else if (target.dataset.action === 'wrapped-open') {s.page='wrapped';s.wrappedLoading=true;s.wrappedError='';this.render();try{s.wrapped=await request('/api/wrapped/2026');}catch(error){s.wrappedError=error.message;}finally{s.wrappedLoading=false;if(s.page==='wrapped')this.render();}}
      else if (target.dataset.action === 'wrapped-close') {s.page='app';this.render();}
      else if (target.dataset.action === 'wrapped-share') {const w=s.wrapped;const text=`My Orbyte Wrapped 2026: ${Number(w.messages_sent||0).toLocaleString()} messages, ${Number(w.servers_joined||0).toLocaleString()} servers joined, and ${Number(w.days_on_orbyte||0).toLocaleString()} days on Orbyte.`;if(navigator.share)await navigator.share({title:'Orbyte Wrapped 2026',text});else{await navigator.clipboard.writeText(text);this.toast('Recap copied.');}}
      else if (target.dataset.action === 'qr-close') { s.page='app';this.render(); }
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
      if (form.dataset.form === 'folder-create') {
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
        const hours=Number(values.hours);if(![1,2,4,8].includes(hours))throw new Error('Choose a sharing duration.');
        const position=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:false,timeout:12000,maximumAge:60000}));
        await request('/api/map/location',{method:'PUT',body:{lat:position.coords.latitude,lng:position.coords.longitude,hours,forever:false,audience:'friends',recipient_ids:[]}});await this.loadMap();this.toast(`Location shared for ${hours} ${hours===1?'hour':'hours'}.`);
      } else if (form.dataset.form === 'mfa') {
        const result=await request('/api/auth/2fa/verify',{method:'POST',body:{challenge_id:s.pending.challenge_id,code:values.code,device_id:session.device}}); saveSession(result);s.pending=null;await this.bootstrap();this.offerInstall();
      } else if (form.dataset.form === 'message') {
        const c=s.conversation,content=this.draft,files=this.files,reply=this.reply;const body=messagePayload(content,files,reply?.id);const send=form.querySelector('button[type="submit"],button:not([type])');if(send)send.disabled=true;const result=await request(conversationPath(c),{method:'POST',body});if(s.conversation!==c)return;if(this.draft===content)this.draft='';if(this.files===files)this.files=[];if(this.reply===reply)this.reply=null;if(result.message && !s.messages.some(m=>m.id===result.message.id))s.messages.push(result.message);this.render();this.reloadMessages().catch(()=>this.toast('Message sent. The conversation will refresh when connected.'));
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
    } catch (error) { s.busy=false;s.error=error.message;if(form.dataset.form==='channel-permission-edit'){s.permissionSaving=false;s.permissionSaveError=error.message;this.renderChannelPermissionEdit();}else if(s.page==='server-onboarding'){s.onboardingError=error.message;const message=this.querySelector('.onboarding-error');if(message)message.textContent=error.message;const send=form.querySelector('button');if(send)send.disabled=false;}else if(['poll-create','thread-create'].includes(s.page)){const message=this.querySelector('.error');if(message)message.textContent=error.message;}else if(['auth','server-entry','password-reset'].includes(s.page))this.render();else {const send=form.querySelector('button[type="submit"],button:not([type])');if(send)send.disabled=false;this.toast(error.name==='NotAllowedError'?'Passkey request cancelled.':error.message);} }
  }
  async verifyCaptcha(choice) {
    const s=this.state, challenge=s.captcha, pending=s.pending;
    try {
      const verification=await request('/api/captcha/verify',{method:'POST',body:{challenge_id:challenge.challenge_id,choice}});
      if(pending.kind==='password_reset') {await request('/api/auth/password-reset/request',{method:'POST',body:{email:pending.email,captcha_token:verification.token}});s.captcha=null;s.pending=null;s.resetSent=true;s.page='password-reset';s.error='';this.render();return;}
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
      saveSession(result);s.pending=null;await this.bootstrap();
      this.offerInstall();
    } catch(error) {s.page=pending?.returnPage||'auth';s.captcha=null;s.pending=null;s.error=error.message;this.render();}
  }
  async openConversation(kind, conversationID, name) {
    const data=await request(`/api/${kind==='dm'?'dms':'channels'}/${id(conversationID)}/messages?limit=50`);
    this.draft='';this.files=[];this.reply=null;this.editing=null;this.state.conversation={kind,id:conversationID,name,hasMore:!!data.has_more};this.state.messages=data.messages||[];this.render();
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
    const s=this.state;try{const [friends,location]=await Promise.all([request('/api/map/friends'),request('/api/map/location')]);s.mapFriends=friends.friends||[];s.mapLocation=location;s.mapError='';}catch(error){s.mapError=error.message;}if(s.tab==='map'&&s.page==='app')this.render();
  }
  drawMap() {
    const host=this.querySelector('#friend-map');if(!host||!window.L)return;
    const points=(this.state.mapFriends||[]).filter(friend=>friend.lat!=null&&friend.lng!=null&&Number.isFinite(Number(friend.lat))&&Number.isFinite(Number(friend.lng)));
    const map=window.L.map(host,{scrollWheelZoom:false}).setView(points.length?[Number(points[0].lat),Number(points[0].lng)]:[20,0],points.length?10:2);
    window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap contributors'}).addTo(map);
    for(const friend of points){const name=document.createElement('span');name.textContent=friend.display_name||friend.username||'Friend';window.L.circleMarker([Number(friend.lat),Number(friend.lng)],{radius:8,color:'#007aff',fillOpacity:.8}).addTo(map).bindPopup(name);}
    requestAnimationFrame(()=>map.invalidateSize());
  }
  async reloadMessages() {
    const c=this.state.conversation;if(!c)return;const data=await request(`${conversationPath(c)}?limit=50`);if(this.state.conversation!==c)return;
    const retained=this.state.messages.filter(m=>Number(m.created_at)<Number(data.messages?.[0]?.created_at||0));this.state.messages=mergeMessages(retained,data.messages||[]);c.hasMore=c.hasMore||!!data.has_more;this.render();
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
    if (this.refreshTimer) return;
    this.refreshTimer=setInterval(async()=>{
      const s=this.state;
      if (!session.token || document.hidden || s.page!=='app') return;
      const current=s.conversation;
      try {
        if (current) {
          const result=await request(`/api/${current.kind==='dm'?'dms':'channels'}/${id(current.id)}/messages?limit=50`);
          const latest=result.messages||[], existingLatest=latest.length?s.messages.slice(-latest.length):[];
          if (s.conversation!==current || s.page!=='app' || JSON.stringify(existingLatest)===JSON.stringify(latest)) return;
          if(this.editing || this.loadingOlder)return;
          const input=this.querySelector('.composer textarea'), focused=document.activeElement===input;
          const scroll=this.querySelector('.messages'), nearBottom=scroll && scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<80, oldTop=scroll?.scrollTop||0;
          const retained=s.messages.filter(m=>Number(m.created_at)<Number(result.messages?.[0]?.created_at||0));s.messages=mergeMessages(retained,result.messages||[]);this.render();
          const next=this.querySelector('.composer textarea'), nextScroll=this.querySelector('.messages');
          if(next && focused)next.focus();if(nextScroll&&!nearBottom)nextScroll.scrollTop=oldTop;
        } else {
          const result=await request('/api/sync/cursor',{method:'POST',body:{views:[],include_social:true}});
          if(s.conversation || s.page!=='app')return;
          const changed=JSON.stringify(s.dms)!==JSON.stringify(result.dms||s.dms)||JSON.stringify(s.requests)!==JSON.stringify(result.friend_requests||s.requests)||JSON.stringify(s.messageRequests)!==JSON.stringify(result.message_requests||s.messageRequests);
          if(result.dms)s.dms=result.dms;if(result.friend_requests)s.requests=result.friend_requests;if(result.friends)s.friends=result.friends;if(result.message_requests)s.messageRequests=result.message_requests;
          if(changed && ['servers','messages'].includes(s.tab))this.render();
        }
      } catch { /* Keep the current view and retry on the next interval. */ }
    },12000);
  }
}
customElements.define('orbyte-app', OrbyteApp);




