'use strict';
const { contextBridge, ipcRenderer, webFrame } = require('electron');

if (process.isMainFrame) {
  const listRunningApps = () => ipcRenderer.invoke('orbyte:apps');
  contextBridge.exposeInMainWorld('OrbyteDesktop', {
    isDesktop: true,
    platform: process.platform,
    notify: item => ipcRenderer.send('orbyte:notify', item),
    focus: () => ipcRenderer.send('orbyte:focus'),
    badge: count => ipcRenderer.send('orbyte:badge', count),
    looksChanged: () => ipcRenderer.send('orbyte:look'),
    updates: { check: () => ipcRenderer.invoke('orbyte:update:check') },
    mini: {
      openMain: target => ipcRenderer.invoke('orbyte:mini:open-main', target || null),
      close: () => ipcRenderer.invoke('orbyte:mini:close')
    }
  });
  // The name the web client's activity settings look for.
  contextBridge.exposeInMainWorld('orbyteActivity', { platform: process.platform === 'darwin' ? 'Mac' : 'Windows', listRunningApps });

  // Runs in the page before its own scripts, so the page sees working notifications from the start.
  contextBridge.executeInMainWorld({
    func: () => {
      const app = window.OrbyteDesktop;
      if (window.ServiceWorkerRegistration) {
        ServiceWorkerRegistration.prototype.showNotification = async (title, options = {}) => {
          app.notify({ title: String(title), body: String(options.body || ''), url: String(options.data?.url || '/') });
        };
      }
      // Closing the picker is a "no", not a fault. Browsers report it as NotAllowedError, and the page expects that.
      const media = navigator.mediaDevices, share = media?.getDisplayMedia?.bind(media);
      if (share) media.getDisplayMedia = options => share(options).catch(error => { throw error.name === 'AbortError' ? new DOMException('Permission denied', 'NotAllowedError') : error; });
      const Native = window.Notification;
      if (Native) {
        window.Notification = class Notification extends Native {
          constructor(...args) { super(...args); this.addEventListener('click', () => app.focus()); }
        };
      }
    }
  });
}
