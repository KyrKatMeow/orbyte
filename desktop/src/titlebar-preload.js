'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('bar', {
  platform: process.platform,
  onState: callback => ipcRenderer.on('bar:state', (_event, state) => callback(state)),
  update: () => ipcRenderer.send('bar:update')
});
