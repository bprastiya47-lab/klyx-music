const { contextBridge, ipcRenderer } = require('electron');

const ALLOWED_MEDIA_COMMANDS = new Set(['toggle', 'play', 'pause', 'next', 'prev', 'stop']);
const ALLOWED_WIDGET_ACTIONS = new Set([
  'ACTION_PREV',
  'ACTION_PLAY_PAUSE',
  'ACTION_NEXT',
  'ACTION_LIKE',
  'ACTION_SUMMON_X',
  'ACTION_PLAY_MOOD',
]);

contextBridge.exposeInMainWorld('taktDesktop', {
  platform: process.platform,
  version: process.env.TAKT_APP_VERSION || '3.0.0',
  apiBase: '',
  openLogs: () => ipcRenderer.send('takt:open-logs'),
  retryApp: () => ipcRenderer.send('takt:retry-app'),
  getTrayOnClose: () => ipcRenderer.invoke('takt:get-tray-on-close'),
  setTrayOnClose: (enabled) => ipcRenderer.invoke('takt:set-tray-on-close', Boolean(enabled)),
  setAlwaysOnTop: (enabled) => ipcRenderer.invoke('takt:set-always-on-top', Boolean(enabled)),
  vaultSet: (provider, jsonValue) => ipcRenderer.invoke('takt:vault-set', String(provider), String(jsonValue)),
  vaultGet: (provider) => ipcRenderer.invoke('takt:vault-get', String(provider)),
  vaultDelete: (provider) => ipcRenderer.invoke('takt:vault-delete', String(provider)),
  vaultClearAll: () => ipcRenderer.invoke('takt:vault-clear-all'),
  openAuthUrl: (url) => ipcRenderer.invoke('takt:open-auth-url', String(url)),
  setDiscordPresence: (payload) => ipcRenderer.invoke('takt:discord-rpc-set', payload),
  clearDiscordPresence: () => ipcRenderer.invoke('takt:discord-rpc-clear'),
  checkForUpdates: () => ipcRenderer.invoke('takt:check-for-updates'),
  downloadUpdate: () => ipcRenderer.invoke('takt:download-update'),
  installUpdate: () => ipcRenderer.invoke('takt:install-update'),
  pushWidgetState: (snapshot) => ipcRenderer.invoke('takt:widget-state-push', snapshot),
  setMiniWidgetOpen: (open) => ipcRenderer.invoke('takt:mini-widget-set-open', Boolean(open)),
  getMiniWidgetOpen: () => ipcRenderer.invoke('takt:mini-widget-get-open'),
  setMiniWidgetOpacity: (opacity) => ipcRenderer.invoke('takt:mini-widget-set-opacity', Number(opacity)),
  sendWidgetAction: (payload) => ipcRenderer.invoke('takt:widget-action', payload),
  focusMainWindow: () => ipcRenderer.invoke('takt:focus-main-window'),
  onWidgetState: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, snapshot) => {
      if (snapshot && typeof snapshot === 'object') {
        callback(snapshot);
      }
    };
    ipcRenderer.on('takt:widget-state', handler);
    ipcRenderer.send('takt:widget-state-request');
    return () => ipcRenderer.removeListener('takt:widget-state', handler);
  },
  onWidgetAction: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => {
      if (payload && typeof payload === 'object' && ALLOWED_WIDGET_ACTIONS.has(String(payload.action || ''))) {
        callback(payload);
      }
    };
    ipcRenderer.on('takt:widget-action', handler);
    return () => ipcRenderer.removeListener('takt:widget-action', handler);
  },
  onMiniWidgetVisibilityChange: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, isOpen) => {
      callback(Boolean(isOpen));
    };
    ipcRenderer.on('takt:mini-widget-visibility', handler);
    return () => ipcRenderer.removeListener('takt:mini-widget-visibility', handler);
  },
  onUpdaterEvent: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => {
      if (payload && typeof payload === 'object') {
        callback(payload);
      }
    };
    ipcRenderer.on('takt:updater-event', handler);
    return () => ipcRenderer.removeListener('takt:updater-event', handler);
  },
  onAuthCallback: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, rawUrl) => {
      const urlStr = String(rawUrl || '');
      if (
        urlStr.length > 4096 ||
        (!urlStr.startsWith('takt://auth') &&
          !urlStr.startsWith('klyx://auth') &&
          !urlStr.startsWith('refourx://auth'))
      ) {
        return;
      }
      callback(urlStr);
    };
    ipcRenderer.on('takt:auth-callback', handler);
    ipcRenderer.send('takt:auth-listener-ready');
    return () => ipcRenderer.removeListener('takt:auth-callback', handler);
  },
  onMediaCommand: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, cmd) => {
      const normalized = String(cmd || '');
      if (ALLOWED_MEDIA_COMMANDS.has(normalized)) {
        callback(normalized);
      }
    };
    ipcRenderer.on('takt:media-cmd', handler);
    return () => ipcRenderer.removeListener('takt:media-cmd', handler);
  },
});
