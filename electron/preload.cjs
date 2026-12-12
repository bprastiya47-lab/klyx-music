'use strict';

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

const ALLOWED_INVOKE = new Set([
  'takt:open-auth-url',
  'takt:get-tray-on-close',
  'takt:set-tray-on-close',
  'takt:set-always-on-top',
  'takt:get-media-shortcuts',
  'takt:set-media-shortcuts',
  'takt:vault-set',
  'takt:vault-get',
  'takt:vault-delete',
  'takt:vault-clear-all',
  'takt:discord-rpc-set',
  'takt:discord-rpc-clear',
  'takt:check-for-updates',
  'takt:download-update',
  'takt:install-update',
  'takt:widget-state-push',
  'takt:mini-widget-set-open',
  'takt:mini-widget-get-open',
  'takt:mini-widget-set-always-on-top',
  'takt:mini-widget-set-opacity',
  'takt:widget-action',
  'takt:focus-main-window',
  'takt:get-desktop-diagnostics',
]);

const ALLOWED_SEND = new Set([
  'takt:open-logs',
  'takt:retry-app',
  'takt:enter-offline-mode',
  'takt:widget-state-request',
  'takt:auth-listener-ready',
]);

const ALLOWED_ON = new Set([
  'takt:widget-state',
  'takt:widget-action',
  'takt:mini-widget-visibility',
  'takt:updater-event',
  'takt:auth-callback',
  'takt:media-cmd',
]);

function safeInvoke(channel, ...args) {
  if (!ALLOWED_INVOKE.has(channel)) {
    return Promise.reject(new Error(`Blocked IPC invoke channel: ${channel}`));
  }
  return ipcRenderer.invoke(channel, ...args);
}

function safeSend(channel, ...args) {
  if (!ALLOWED_SEND.has(channel)) return;
  ipcRenderer.send(channel, ...args);
}

function safeOn(channel, handler) {
  if (!ALLOWED_ON.has(channel)) return () => {};
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('taktDesktop', {
  platform: process.platform,
  version: process.env.TAKT_APP_VERSION || '12.1.0',
  apiBase: '',
  openLogs: () => safeSend('takt:open-logs'),
  retryApp: () => safeSend('takt:retry-app'),
  enterOfflineMode: () => safeSend('takt:enter-offline-mode'),
  getTrayOnClose: () => safeInvoke('takt:get-tray-on-close'),
  setTrayOnClose: (enabled) => safeInvoke('takt:set-tray-on-close', Boolean(enabled)),
  setAlwaysOnTop: (enabled) => safeInvoke('takt:set-always-on-top', Boolean(enabled)),
  getMediaShortcuts: () => safeInvoke('takt:get-media-shortcuts'),
  setMediaShortcuts: (shortcuts) => safeInvoke('takt:set-media-shortcuts', shortcuts),
  vaultSet: (provider, jsonValue) => safeInvoke('takt:vault-set', String(provider), String(jsonValue)),
  vaultGet: (provider) => safeInvoke('takt:vault-get', String(provider)),
  vaultDelete: (provider) => safeInvoke('takt:vault-delete', String(provider)),
  vaultClearAll: () => safeInvoke('takt:vault-clear-all'),
  openAuthUrl: (url) => safeInvoke('takt:open-auth-url', String(url)),
  setDiscordPresence: (payload) => safeInvoke('takt:discord-rpc-set', payload),
  clearDiscordPresence: () => safeInvoke('takt:discord-rpc-clear'),
  checkForUpdates: () => safeInvoke('takt:check-for-updates'),
  downloadUpdate: () => safeInvoke('takt:download-update'),
  installUpdate: () => safeInvoke('takt:install-update'),
  pushWidgetState: (snapshot) => safeInvoke('takt:widget-state-push', snapshot),
  setMiniWidgetOpen: (open) => safeInvoke('takt:mini-widget-set-open', Boolean(open)),
  getMiniWidgetOpen: () => safeInvoke('takt:mini-widget-get-open'),
  setMiniWidgetAlwaysOnTop: (enabled) => safeInvoke('takt:mini-widget-set-always-on-top', Boolean(enabled)),
  setMiniWidgetOpacity: (opacity) => safeInvoke('takt:mini-widget-set-opacity', Number(opacity)),
  sendWidgetAction: (payload) => safeInvoke('takt:widget-action', payload),
  focusMainWindow: () => safeInvoke('takt:focus-main-window'),
  getDesktopDiagnostics: () => safeInvoke('takt:get-desktop-diagnostics'),
  onWidgetState: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, snapshot) => {
      if (snapshot && typeof snapshot === 'object') {
        callback(snapshot);
      }
    };
    const cleanup = safeOn('takt:widget-state', handler);
    safeSend('takt:widget-state-request');
    return cleanup;
  },
  onWidgetAction: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => {
      if (payload && typeof payload === 'object' && ALLOWED_WIDGET_ACTIONS.has(String(payload.action || ''))) {
        callback(payload);
      }
    };
    return safeOn('takt:widget-action', handler);
  },
  onMiniWidgetVisibilityChange: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, isOpen) => {
      callback(Boolean(isOpen));
    };
    return safeOn('takt:mini-widget-visibility', handler);
  },
  onUpdaterEvent: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => {
      if (payload && typeof payload === 'object') {
        callback(payload);
      }
    };
    return safeOn('takt:updater-event', handler);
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
    const cleanup = safeOn('takt:auth-callback', handler);
    safeSend('takt:auth-listener-ready');
    return cleanup;
  },
  onMediaCommand: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, cmd) => {
      const normalized = String(cmd || '');
      if (ALLOWED_MEDIA_COMMANDS.has(normalized)) {
        callback(normalized);
      }
    };
    return safeOn('takt:media-cmd', handler);
  },
});
