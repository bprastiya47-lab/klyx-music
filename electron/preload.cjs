const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('taktDesktop', {
  platform: process.platform,
  version: process.env.TAKT_APP_VERSION || '1.0.0',
  apiBase: '',
  openLogs: () => ipcRenderer.send('takt:open-logs'),
  retryApp: () => ipcRenderer.send('takt:retry-app'),
  getTrayOnClose: () => ipcRenderer.invoke('takt:get-tray-on-close'),
  setTrayOnClose: (enabled) => ipcRenderer.invoke('takt:set-tray-on-close', Boolean(enabled)),
  onMediaCommand: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, cmd) => callback(String(cmd));
    ipcRenderer.on('takt:media-cmd', handler);
    return () => ipcRenderer.removeListener('takt:media-cmd', handler);
  },
});
