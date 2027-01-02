'use strict';
const { app, BrowserWindow, WebContentsView, Menu, Notification, Tray, desktopCapturer, ipcMain, nativeImage, nativeTheme, net, screen, session, shell, systemPreferences } = require('electron');
const { autoUpdater } = require('electron-updater');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs');
const path = require('node:path');
const { pathFromLink, safePath, isExternal, barColors, parseMacApps, parseWindowsApps, isNewer } = require('./links');

const mac = process.platform === 'darwin', windows = process.platform === 'win32';
const beta = require('../package.json').orbyteBeta === true;
const name = beta ? 'Orbyte Beta' : 'Orbyte';
const DOWNLOADS = 'https://download.orbyte.fun/';
// ORBYTE_URL points a development copy at a local server. Installed copies ignore it.
const HOME = (!app.isPackaged && process.env.ORBYTE_URL) || (beta ? 'https://beta.orbytechat.pages.dev/' : 'https://orbyte.fun/');
const ORIGIN = new URL(HOME).origin;
const BAR = 32;
const run = promisify(execFile);
const file = (...parts) => path.join(__dirname, ...parts);

let win, view, mini, tray, quitting = false, online = true, retry = 0;
let bar = { colors: { background: '#1c1c1e', text: '#c7c7cc' }, update: '', name };
let updateReady = false, updatePage = false;

app.setName(name);
if (windows) app.setAppUserModelId(beta ? 'fun.orbyte.desktop.beta' : 'fun.orbyte.desktop');

/* Settings kept on this computer: window position, and whether closing keeps Orbyte running. */
const settingsFile = () => path.join(app.getPath('userData'), 'window.json');
let settings = {};
const loadSettings = () => { try { settings = JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) || {}; } catch { settings = {}; } };
function saveSettings(change) {
  Object.assign(settings, change);
  try { fs.mkdirSync(path.dirname(settingsFile()), { recursive: true }); fs.writeFileSync(settingsFile(), JSON.stringify(settings)); }
  catch (error) { console.warn('Could not save settings:', error.message); }
}

/** True only for the Orbyte page itself, never for frames or other sites. */
function trusted(event) {
  const from = event.senderFrame;
  return Boolean(from) && !from.parent && from.origin === ORIGIN;
}

/* ---------- Main window: a thin title bar, with the web client in its own view below it ---------- */
function startBounds() {
  const saved = settings.bounds;
  const size = { width: 1280, height: 820 };
  if (!saved || ![saved.x, saved.y, saved.width, saved.height].every(Number.isFinite)) return size;
  const area = screen.getDisplayMatching(saved).workArea;
  const visible = saved.x < area.x + area.width - 80 && saved.x + saved.width > area.x + 80 && saved.y >= area.y - 10 && saved.y < area.y + area.height - 80;
  return visible ? saved : { width: Math.min(saved.width, area.width), height: Math.min(saved.height, area.height) };
}

function createWindow({ hidden = false } = {}) {
  win = new BrowserWindow({
    ...startBounds(), minWidth: 940, minHeight: 560, show: false, title: name,
    backgroundColor: bar.colors.background, titleBarStyle: 'hidden', trafficLightPosition: { x: 12, y: 9 },
    titleBarOverlay: windows ? { color: bar.colors.background, symbolColor: bar.colors.text, height: BAR } : undefined,
    icon: mac ? undefined : file('assets', 'icon.png'),
    webPreferences: { preload: file('titlebar-preload.js'), sandbox: true }
  });
  view = new WebContentsView({ webPreferences: { preload: file('preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: true } });
  view.setBackgroundColor(bar.colors.background);
  win.contentView.addChildView(view);

  let full = false;
  const layout = () => {
    if (!win || win.isDestroyed()) return;
    const [width, height] = win.getContentSize(), top = full || win.isFullScreen() ? 0 : BAR;
    view.setBounds({ x: 0, y: top, width, height: height - top });
  };
  for (const event of ['resize', 'enter-full-screen', 'leave-full-screen', 'maximize', 'unmaximize']) win.on(event, layout);
  layout();

  const remember = () => { if (!win.isDestroyed() && !win.isMinimized() && !win.isFullScreen()) saveSettings({ bounds: win.getNormalBounds(), maximized: win.isMaximized() }); };
  win.on('close', event => {
    remember();
    if (quitting || (!mac && settings.keepRunning === false)) return;
    event.preventDefault();
    if (win.isFullScreen()) { win.once('leave-full-screen', () => win.hide()); win.setFullScreen(false); } else win.hide();
  });
  win.on('closed', () => { win = view = null; });
  win.on('focus', () => view?.webContents.focus());
  win.webContents.on('did-finish-load', sendBar);
  win.loadFile(file('titlebar.html'));
  let first = true;
  const appear = () => {
    if (!first || !win || win.isDestroyed()) return;
    first = false;
    if (hidden) return;
    if (settings.maximized) win.maximize();
    win.show();
  };
  win.once('ready-to-show', appear);
  setTimeout(appear, 4000); // in case the system never reports the first paint
  win.on('show', matchBar);

  const page = view.webContents;
  page.on('enter-html-full-screen', () => { full = true; layout(); });
  page.on('leave-html-full-screen', () => { full = false; layout(); });
  guard(page);
  page.on('dom-ready', () => { if (sameSite(page.getURL())) page.insertCSS('.public-home, #authBackHome { visibility: hidden !important; }'); });
  page.on('did-finish-load', () => { if (sameSite(page.getURL())) runFile(page, 'page.js'); });
  page.on('did-navigate', (_event, url, code) => { if (sameSite(url)) { if (code >= 500) goOffline(); else online = true; } });
  page.on('did-fail-load', (_event, code, _text, url, main) => { if (main && code !== -3 && sameSite(url)) goOffline(); });
  page.on('render-process-gone', (_event, details) => { if (details.reason !== 'clean-exit' && !quitting) setTimeout(() => !page.isDestroyed() && page.reload(), 500); });
  page.on('context-menu', editMenu);
  page.loadURL(new URL(pendingPath || '/', HOME).href);
  pendingPath = null;
}

const sameSite = url => { try { return new URL(url).origin === ORIGIN; } catch { return false; } };
const runFile = (page, script) => page.executeJavaScript(fs.readFileSync(file(script), 'utf8')).catch(error => console.warn(`Could not run ${script}:`, error.message));

/** Other sites never load inside the app. They open in the person's browser. */
function guard(page) {
  const leave = url => { if (isExternal(url)) shell.openExternal(url); };
  page.setWindowOpenHandler(({ url }) => { leave(url); return { action: 'deny' }; });
  page.on('will-navigate', event => { if (!sameSite(event.url)) { event.preventDefault(); leave(event.url); } });
  page.on('will-redirect', event => { if (event.isMainFrame && !sameSite(event.url)) { event.preventDefault(); leave(event.url); } });
  page.on('will-attach-webview', event => event.preventDefault());
}

function goOffline() {
  if (!view) return;
  online = false;
  const page = view.webContents;
  page.loadFile(file('offline.html'));
  clearTimeout(retry);
  const attempt = async () => {
    if (!view || page.isDestroyed() || online) return;
    try { const reply = await net.fetch(HOME, { method: 'HEAD', cache: 'no-store' }); if (reply.status < 500) { page.loadURL(HOME); return; } } catch { /* still offline */ }
    retry = setTimeout(attempt, 5000);
  };
  retry = setTimeout(attempt, 5000);
}

function showWindow() {
  mini?.hide();
  if (!win || win.isDestroyed()) createWindow();
  else { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
}

let pendingPath = null;
/** Opens a page of the web client without reloading it when its router can do that. */
function openPath(target) {
  if (!target) return;
  if (!app.isReady() || !view) { pendingPath = target; if (app.isReady()) showWindow(); return; }
  showWindow();
  const page = view.webContents;
  const routed = /^\/(?:dms|channels|users)\/|^\/(?:friends|settings|feed)\/?$/.test(target);
  if (routed && sameSite(page.getURL()) && !page.isLoading()) {
    page.executeJavaScript(`history.pushState({}, '', ${JSON.stringify(target)}); dispatchEvent(new PopStateEvent('popstate', { state: {} }));`).catch(() => {});
  } else page.loadURL(new URL(target, HOME).href);
}

function sendBar() {
  if (!win || win.isDestroyed()) return;
  win.webContents.send('bar:state', bar);
  win.setBackgroundColor(bar.colors.background);
  if (windows) win.setTitleBarOverlay({ color: bar.colors.background, symbolColor: bar.colors.text, height: BAR });
}

/** Gives the title bar the colour at the top left corner of the page, so the two read as one surface. */
let matching = [];
function matchBar() {
  matching.forEach(clearTimeout);
  matching = [60, 700, 2000].map(delay => setTimeout(async () => {
    if (!view || !win?.isVisible()) return;
    try {
      const image = await view.webContents.capturePage({ x: 4, y: 1, width: 2, height: 2 });
      const colors = barColors(image.toBitmap());
      if (colors && colors.background !== bar.colors.background) { bar = { ...bar, colors }; sendBar(); }
    } catch { /* the page is between two loads */ }
  }, delay));
}

/* ---------- Menus ---------- */
function editMenu(_event, params) {
  const items = [];
  if (params.isEditable && params.misspelledWord) {
    for (const word of params.dictionarySuggestions.slice(0, 4)) items.push({ label: word, click: () => view.webContents.replaceMisspelling(word) });
    items.push({ label: 'Add to dictionary', click: () => session.defaultSession.addWordToSpellCheckerDictionary(params.misspelledWord) }, { type: 'separator' });
  }
  if (params.isEditable) items.push({ role: 'undo' }, { type: 'separator' }, { role: 'cut', enabled: params.editFlags.canCut }, { role: 'copy', enabled: params.editFlags.canCopy }, { role: 'paste', enabled: params.editFlags.canPaste }, { role: 'selectAll' });
  else if (params.selectionText.trim()) items.push({ role: 'copy' });
  if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
}

function appMenu() {
  const pageAction = action => () => view && action(view.webContents);
  const zoom = step => pageAction(page => page.setZoomLevel(step === 0 ? 0 : Math.max(-3, Math.min(4, page.getZoomLevel() + step))));
  const reload = { label: 'Reload', accelerator: 'CmdOrCtrl+R', click: pageAction(page => page.loadURL(sameSite(page.getURL()) ? page.getURL() : HOME)) };
  const template = [
    ...(mac ? [{ label: name, submenu: [{ role: 'about' }, { label: 'Check for updates', click: () => checkForUpdates(true) }, { type: 'separator' }, { label: 'Settings', accelerator: 'Cmd+,', click: () => openPath('/settings') }, { type: 'separator' }, { role: 'services' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] }] : []),
    { role: 'editMenu' },
    { label: 'View', submenu: [reload, { type: 'separator' }, { label: 'Actual size', accelerator: 'CmdOrCtrl+0', click: zoom(0) }, { label: 'Zoom in', accelerator: 'CmdOrCtrl+Plus', click: zoom(.5) }, { label: 'Zoom in', accelerator: 'CmdOrCtrl+=', visible: false, click: zoom(.5) }, { label: 'Zoom out', accelerator: 'CmdOrCtrl+-', click: zoom(-.5) }, { type: 'separator' }, { role: 'togglefullscreen' }, ...(app.isPackaged ? [] : [{ label: 'Developer tools', accelerator: 'CmdOrCtrl+Alt+I', click: pageAction(page => page.toggleDevTools()) }])] },
    mac ? { role: 'windowMenu' } : { label: 'Window', submenu: [{ role: 'minimize' }, { label: 'Close', accelerator: 'Ctrl+W', click: () => win?.close() }, { label: 'Quit', accelerator: 'Ctrl+Q', click: () => app.quit() }] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createTray() {
  const image = nativeImage.createFromPath(file('assets', mac ? 'orbyteTemplate.png' : 'tray.png'));
  tray = new Tray(image);
  tray.setToolTip(name);
  const menu = () => Menu.buildFromTemplate([
    { label: `Open ${name}`, click: showWindow },
    ...(mac ? [{ label: 'Open messages', click: toggleMini }] : []),
    { type: 'separator' },
    { label: 'Open at login', type: 'checkbox', checked: app.getLoginItemSettings({ args: ['--hidden'] }).openAtLogin, click: item => app.setLoginItemSettings({ openAtLogin: item.checked, args: ['--hidden'] }) },
    ...(mac ? [] : [{ label: 'Keep running when closed', type: 'checkbox', checked: settings.keepRunning !== false, click: item => saveSettings({ keepRunning: item.checked }) }]),
    { label: 'Check for updates', click: () => checkForUpdates(true) },
    { type: 'separator' },
    { label: `Quit ${name}`, click: () => app.quit() }
  ]);
  tray.on('click', () => mac ? toggleMini() : showWindow());
  tray.on('right-click', () => tray.popUpContextMenu(menu()));
}

/* ---------- Mac: a small messages window under the menu bar icon. It loads the first time it is opened. ---------- */
function toggleMini() {
  if (mini?.isVisible()) { mini.hide(); return; }
  if (!mini) {
    mini = new BrowserWindow({
      width: 400, height: 520, show: false, type: mac ? 'panel' : undefined, frame: false, transparent: true, vibrancy: mac ? 'hud' : undefined, visualEffectState: 'active',
      resizable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true,
      webPreferences: { preload: file('preload.js'), sandbox: true }
    });
    guard(mini.webContents);
    mini.webContents.on('did-finish-load', () => runFile(mini.webContents, 'mini-client.js'));
    mini.webContents.on('did-fail-load', (_event, code, _text, _url, main) => { if (main && code !== -3) { const old = mini; mini = null; old.destroy(); showWindow(); } });
    mini.on('blur', () => mini?.hide());
    mini.on('closed', () => { mini = null; });
    mini.loadURL(HOME);
  }
  const icon = tray.getBounds(), area = screen.getDisplayMatching(icon).workArea;
  mini.setPosition(Math.round(Math.max(area.x + 8, Math.min(icon.x + icon.width / 2 - 200, area.x + area.width - 408))), area.y + 4);
  mini.show();
}

/* ---------- Screen sharing ---------- */
function installScreenSharing() {
  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
    const refuse = () => { try { callback({}); } catch { /* Electron reports the refusal to the page */ } };
    if (request.securityOrigin && !sameSite(request.securityOrigin)) { refuse(); return; }
    let done = false;
    const sheet = new BrowserWindow({
      parent: win, modal: true, width: 720, height: 540, resizable: false, minimizable: false, maximizable: false, show: false,
      title: 'Share your screen', backgroundColor: '#1c1c1e', autoHideMenuBar: true, webPreferences: { preload: file('picker-preload.js'), sandbox: true }
    });
    sheet.removeMenu?.();
    const from = sheet.webContents;
    let sources = [];
    const finish = (source, sound) => {
      if (done) return;
      done = true;
      if (source) callback({ video: source, ...(sound && windows && request.audioRequested ? { audio: 'loopback' } : {}) }); else refuse();
      if (!sheet.isDestroyed()) sheet.destroy();
    };
    from.ipc.handle('picker:sources', async () => {
      try { sources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 440, height: 248 } }); } catch { sources = []; }
      const own = win?.getMediaSourceId();
      return { sound: windows && request.audioRequested, sources: sources.filter(source => source.id !== own && source.id !== sheet.getMediaSourceId()).map(source => ({ id: source.id, name: source.name, image: source.thumbnail.toDataURL() })) };
    });
    from.ipc.on('picker:choose', (_event, choice) => finish(sources.find(source => source.id === choice?.id) || null, choice?.sound === true));
    sheet.on('closed', () => finish(null));
    sheet.once('ready-to-show', () => sheet.show());
    sheet.loadFile(file('picker.html'));
  }, { useSystemPicker: true });
}

/* ---------- Permissions: only Orbyte's own page, and only what it uses ---------- */
function installPermissions() {
  const allowed = new Set(['media', 'notifications', 'fullscreen', 'clipboard-sanitized-write', 'clipboard-read', 'geolocation', 'display-capture', 'speaker-selection', 'persistent-storage']);
  session.defaultSession.setPermissionCheckHandler((_page, permission, origin) => allowed.has(permission) && sameSite(origin));
  session.defaultSession.setPermissionRequestHandler(async (_page, permission, callback, details) => {
    if (!allowed.has(permission) || !sameSite(details.requestingUrl)) { callback(false); return; }
    if (mac && permission === 'media') {
      for (const [type, device] of [['audio', 'microphone'], ['video', 'camera']]) if (details.mediaTypes?.includes(type) && !await systemPreferences.askForMediaAccess(device)) { callback(false); return; }
    }
    callback(true);
  });
}

/* ---------- Running apps, for "Playing …" on a profile. Only runs when the page asks. ---------- */
const MAC_APPS = `ObjC.import('AppKit'); JSON.stringify($.NSWorkspace.sharedWorkspace.runningApplications.js.filter(a => a.activationPolicy === 0).map(a => ({ id: ObjC.unwrap(a.bundleIdentifier) || '', name: ObjC.unwrap(a.localizedName) || '', path: ObjC.unwrap(a.bundleURL.path) || '' })))`;
const WINDOWS_APPS = `[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-Process | Where-Object { $_.MainWindowTitle } | Select-Object ProcessName,Description,Path | ConvertTo-Json -Compress`;
let apps = [], appsAt = 0;
async function runningApps() {
  if (Date.now() - appsAt < 10000) return apps;
  const options = { timeout: 8000, maxBuffer: 4 * 1024 * 1024, windowsHide: true };
  try {
    if (mac) apps = parseMacApps((await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', MAC_APPS], options)).stdout);
    else if (windows) apps = parseWindowsApps((await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WINDOWS_APPS], options)).stdout);
  } catch (error) { console.warn('Could not list apps:', error.message); throw new Error('Orbyte could not read the list of open apps.'); }
  appsAt = Date.now();
  return apps;
}

/* ---------- Messages from the page ---------- */
const alive = new Set();
function notify(item) {
  const note = new Notification({ title: String(item?.title || name).slice(0, 120), body: String(item?.body || '').slice(0, 400), icon: mac ? undefined : file('assets', 'icon.png') });
  const target = safePath(item?.url, ORIGIN);
  alive.add(note); // keeps the click handler until the notification is gone
  const drop = () => alive.delete(note);
  note.on('click', () => { drop(); if (target === '/') showWindow(); else openPath(target); });
  note.on('close', drop);
  setTimeout(drop, 30 * 60 * 1000).unref?.();
  note.show();
}
function setBadge(value) {
  const count = Math.max(0, Math.min(999, Math.floor(Number(value)) || 0));
  if (mac) app.setBadgeCount(count);
  else if (windows && win && !win.isDestroyed()) win.setOverlayIcon(count ? nativeImage.createFromPath(file('assets', 'unread.png')) : null, count ? `${count} unread` : '');
  tray?.setToolTip(count ? `${name}, ${count} unread` : name);
}
function installMessages() {
  const on = (channel, action) => ipcMain.on(channel, (event, value) => { if (trusted(event)) action(value); });
  const handle = (channel, action) => ipcMain.handle(channel, (event, value) => { if (!trusted(event)) throw new Error('Not allowed'); return action(value); });
  on('orbyte:notify', notify);
  on('orbyte:focus', showWindow);
  on('orbyte:badge', setBadge);
  on('orbyte:look', matchBar);
  handle('orbyte:apps', runningApps);
  handle('orbyte:update:check', () => checkForUpdates(false));
  handle('orbyte:mini:close', () => { mini?.hide(); });
  handle('orbyte:mini:open-main', target => {
    if (target && typeof target.id === 'string') openPath(pathFromLink(`orbyte://${target.kind === 'dm' ? 'dm' : 'channel'}/${target.id}`)); else showWindow();
  });
  ipcMain.on('bar:update', event => {
    if (event.sender !== win?.webContents) return;
    if (updateReady) { quitting = true; autoUpdater.quitAndInstall(); } else if (updatePage) shell.openExternal(DOWNLOADS);
  });
}

/* ---------- Updates. Windows installs them itself. macOS only allows that for signed apps, so unsigned ones link to the download page. ---------- */
let canInstall = windows;
async function installUpdates() {
  if (!app.isPackaged || beta) return;
  if (mac) {
    try { const bundle = app.getPath('exe').split('/Contents/MacOS/')[0]; const { stderr } = await run('/usr/bin/codesign', ['-dv', '--verbose=4', bundle]); canInstall = /Authority=Developer ID Application:/.test(stderr); } catch { canInstall = false; }
  }
  autoUpdater.autoDownload = canInstall;
  autoUpdater.autoInstallOnAppQuit = canInstall;
  autoUpdater.on('update-available', info => { if (!canInstall && isNewer(info.version, app.getVersion())) { updatePage = true; bar = { ...bar, update: `Get version ${info.version}` }; sendBar(); } });
  autoUpdater.on('update-downloaded', () => { updateReady = true; bar = { ...bar, update: 'Restart to update' }; sendBar(); });
  autoUpdater.on('error', error => console.warn('Update check failed:', error.message));
  checkForUpdates(false);
  setInterval(() => checkForUpdates(false), 4 * 60 * 60 * 1000);
}
async function checkForUpdates(tell) {
  const say = body => { if (tell && Notification.isSupported()) new Notification({ title: name, body }).show(); };
  if (!app.isPackaged || beta) { say('This copy does not check for updates.'); return; }
  try {
    const result = await autoUpdater.checkForUpdates();
    const version = result?.updateInfo?.version;
    say(version && isNewer(version, app.getVersion()) ? (canInstall ? `Version ${version} is downloading.` : `Version ${version} is out. Get it from the button at the top of the window.`) : 'You have the latest version.');
  } catch { say('Could not check for updates. Try again later.'); }
}

/* ---------- Build check: `Orbyte --self-test=/path/result.json` writes what works on this system and quits ---------- */
async function selfTest(target) {
  const result = { version: app.getVersion(), platform: `${process.platform} ${process.arch}`, packaged: app.isPackaged };
  const save = () => fs.writeFileSync(target, JSON.stringify(result, null, 2));
  const progress = setInterval(save, 1000);
  setTimeout(() => { result.timedOut = true; save(); app.exit(1); }, 90000);
  const until = async (test, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (await test()) return true; await new Promise(done => setTimeout(done, 250)); } return false; };
  result.window = await until(() => win?.isVisible(), 20000);
  result.titleBar = await win.webContents.executeJavaScript('document.querySelector("#name").textContent').catch(error => error.message);
  result.page = await until(() => view.webContents.getURL().startsWith(HOME) && !view.webContents.isLoading(), 40000);
  result.url = view.webContents.getURL();
  result.bridge = await view.webContents.executeJavaScript('typeof OrbyteDesktop + " " + typeof orbyteActivity').catch(error => error.message);
  result.signIn = result.page && await until(() => view.webContents.executeJavaScript('!document.querySelector("#authScreen .auth-card")?.classList.contains("hidden")').catch(() => false), 15000);
  result.tray = Boolean(tray);
  try { result.apps = (await runningApps()).map(item => item.name); } catch (error) { result.appsError = error.message; }
  // macOS would stop here to ask for permission to record the screen.
  if (!mac) try { result.screens = (await desktopCapturer.getSources({ types: ['screen'] })).length; } catch (error) { result.screensError = error.message; }
  if (result.window) await view.webContents.capturePage().then(image => fs.writeFileSync(`${target}.png`, image.toPNG())).catch(() => {});
  clearInterval(progress);
  save();
  app.exit(0);
}

/* ---------- Start ---------- */
const linkFrom = args => args.find(arg => /^orbyte:\/\//i.test(arg));
if (!app.requestSingleInstanceLock()) app.quit();
else {
  if (app.isPackaged && !beta) app.setAsDefaultProtocolClient('orbyte');
  app.on('second-instance', (_event, args) => { const target = pathFromLink(linkFrom(args)); if (target) openPath(target); else showWindow(); });
  app.on('open-url', (event, url) => { event.preventDefault(); openPath(pathFromLink(url)); });
  app.on('before-quit', () => { quitting = true; });
  app.on('activate', showWindow);
  app.on('window-all-closed', () => { if (!mac) app.quit(); });
  app.whenReady().then(() => {
    nativeTheme.themeSource = 'system';
    loadSettings();
    installPermissions(); installScreenSharing(); installMessages(); appMenu();
    pendingPath ||= pathFromLink(linkFrom(process.argv));
    createWindow({ hidden: process.argv.includes('--hidden') || (mac && app.getLoginItemSettings().wasOpenedAtLogin) });
    try { createTray(); } catch (error) { console.warn('Could not add the tray icon:', error.message); }
    const check = process.argv.find(arg => arg.startsWith('--self-test='));
    if (check) selfTest(check.slice(12)); else installUpdates();
  });
}
