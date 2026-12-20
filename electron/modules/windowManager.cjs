'use strict';

const { BrowserWindow, session, shell } = require('electron');
const path = require('node:path');
const {
  isSameOrigin,
  isExactErrorPageUrl,
  isSafeExternalHttpsUrl,
  isAllowedMediaPermission,
} = require('../security.cjs');

/**
 * Manages Electron Main Window and Floating Always-on-Top Mini-Widget Window.
 */
function createWindowManager({
  app,
  brandConfig,
  errorPagePath,
  preloadPath,
  resolveIconPath,
  getServerOrigin,
  getDesktopToken,
  startInProcessServer,
  getPrefs,
  updatePrefs,
  getIsQuitting,
  hasTray,
  onSetupThumbar,
  writeLog,
}) {
  let mainWindow = null;
  let miniWidgetWindow = null;
  let lastWidgetSnapshot = null;
  let apiTokenHookInstalled = false;

  function installSameOriginDesktopTokenHook() {
    if (apiTokenHookInstalled) return;
    apiTokenHookInstalled = true;
    session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
      const requestHeaders = { ...details.requestHeaders };
      try {
        const origin = getServerOrigin();
        const token = getDesktopToken?.();
        if (origin && token && isSameOrigin(details.url, origin)) {
          const parsed = new URL(details.url);
          if (parsed.pathname.startsWith('/api/')) {
            requestHeaders['x-takt-desktop-token'] = token;
          }
        }
      } catch {
        // Never leak token on malformed URLs
      }
      callback({ requestHeaders });
    });
  }

  function getMainWindow() {
    return mainWindow;
  }

  function getMiniWidgetWindow() {
    return miniWidgetWindow;
  }

  function getLastWidgetSnapshot() {
    return lastWidgetSnapshot;
  }

  function setLastWidgetSnapshot(snapshot) {
    lastWidgetSnapshot = snapshot;
    if (miniWidgetWindow && !miniWidgetWindow.isDestroyed()) {
      miniWidgetWindow.webContents.send('takt:widget-state', snapshot);
    }
  }

  function showMainWindow() {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }

  function notifyMiniWidgetVisibility(isOpen) {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('takt:mini-widget-visibility', Boolean(isOpen));
    }
  }

  function openMiniWidgetWindow() {
    const serverOrigin = getServerOrigin();
    if (!serverOrigin) return false;
    const prefs = getPrefs();

    if (miniWidgetWindow && !miniWidgetWindow.isDestroyed()) {
      miniWidgetWindow.show();
      miniWidgetWindow.focus();
      updatePrefs({ miniWidgetOpen: true });
      notifyMiniWidgetVisibility(true);
      return true;
    }

    const alwaysOnTop = prefs.miniWidgetAlwaysOnTop !== false;

    miniWidgetWindow = new BrowserWindow({
      width: 372,
      height: 162,
      frame: false,
      transparent: true,
      alwaysOnTop,
      resizable: false,
      maximizable: false,
      minimizable: false,
      skipTaskbar: true,
      hasShadow: true,
      show: false,
      title: `${brandConfig.name} Mini-Widget`,
      icon: resolveIconPath(),
      webPreferences: {
        preload: preloadPath,
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        webviewTag: false,
        webSecurity: true,
        allowRunningInsecureContent: false,
      },
    });

    miniWidgetWindow.setAlwaysOnTop(alwaysOnTop, 'floating');
    try {
      miniWidgetWindow.setOpacity(prefs.miniWidgetOpacity);
    } catch {
      // Optional on compositors without window opacity support
    }

    miniWidgetWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    miniWidgetWindow.webContents.on('will-attach-webview', (event) => event.preventDefault());
    const guardMiniNav = (event, url) => {
      if (!isSameOrigin(url, getServerOrigin())) {
        event.preventDefault();
      }
    };
    miniWidgetWindow.webContents.on('will-navigate', guardMiniNav);
    miniWidgetWindow.webContents.on('will-redirect', guardMiniNav);

    miniWidgetWindow.once('ready-to-show', () => {
      if (miniWidgetWindow && !miniWidgetWindow.isDestroyed()) {
        miniWidgetWindow.show();
        if (lastWidgetSnapshot) {
          miniWidgetWindow.webContents.send('takt:widget-state', lastWidgetSnapshot);
        }
      }
    });

    miniWidgetWindow.on('closed', () => {
      miniWidgetWindow = null;
      if (!getIsQuitting()) {
        updatePrefs({ miniWidgetOpen: false });
        notifyMiniWidgetVisibility(false);
      }
    });

    updatePrefs({ miniWidgetOpen: true });
    notifyMiniWidgetVisibility(true);
    miniWidgetWindow.loadURL(`${serverOrigin}/?mode=mini-widget`).catch((err) => {
      writeLog?.('WARN', `Failed loading mini-widget URL: ${err.message}`);
    });
    return true;
  }

  function closeMiniWidgetWindow() {
    updatePrefs({ miniWidgetOpen: false });
    if (miniWidgetWindow && !miniWidgetWindow.isDestroyed()) {
      miniWidgetWindow.close();
    }
    miniWidgetWindow = null;
    notifyMiniWidgetVisibility(false);
    return true;
  }

  function setMiniWidgetAlwaysOnTop(enabled) {
    const next = Boolean(enabled);
    updatePrefs({ miniWidgetAlwaysOnTop: next });
    if (miniWidgetWindow && !miniWidgetWindow.isDestroyed()) {
      miniWidgetWindow.setAlwaysOnTop(next, 'floating');
    }
    return next;
  }

  function setMiniWidgetOpacity(opacity) {
    const clamped = Math.max(0.55, Math.min(1, Number(opacity) || 0.94));
    updatePrefs({ miniWidgetOpacity: clamped });
    if (miniWidgetWindow && !miniWidgetWindow.isDestroyed()) {
      try {
        miniWidgetWindow.setOpacity(clamped);
      } catch {
        // Ignore on unsupported window managers
      }
    }
    return clamped;
  }

  function classifyErrorCode(err) {
    const msg = err instanceof Error ? err.message : String(err || '');
    if (/batas waktu|timeout/i.test(msg)) return 'RFX-SRV-TIMEOUT';
    if (/server\.cjs|tidak ditemukan|ENOENT/i.test(msg)) return 'RFX-SRV-MISSING';
    if (/EADDRINUSE|EACCES/i.test(msg)) return 'RFX-SRV-PORT';
    return 'RFX-SRV-BOOT';
  }

  async function loadAppOrError(options = {}) {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    try {
      const handle = await startInProcessServer();
      const targetUrl = options.offlineMode ? `${handle.url}/?tab=offline&offline=1` : handle.url;
      await mainWindow.loadURL(targetUrl);
      if (getPrefs().miniWidgetOpen) {
        openMiniWidgetWindow();
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      const code = classifyErrorCode(err);
      writeLog?.('ERROR', `Failed to boot ${brandConfig.name} local server [${code}]: ${reason}`);
      await mainWindow.loadFile(errorPagePath, { query: { code, reason } });
    }
  }

  async function enterOfflineMode() {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    const serverOrigin = getServerOrigin();
    if (serverOrigin) {
      await mainWindow.loadURL(`${serverOrigin}/?tab=offline&offline=1`);
      return true;
    }
    // Fallback: try booting server cleanly into offline tab; if server fails, load static dist/index.html
    try {
      const handle = await startInProcessServer();
      await mainWindow.loadURL(`${handle.url}/?tab=offline&offline=1`);
      return true;
    } catch {
      const distIndex = path.join(__dirname, '..', '..', 'dist', 'index.html');
      try {
        await mainWindow.loadFile(distIndex, { query: { tab: 'offline', offline: '1' } });
        return true;
      } catch {
        return false;
      }
    }
  }

  function createMainWindow() {
    process.env.TAKT_APP_VERSION = app.getVersion();

    mainWindow = new BrowserWindow({
      width: 1280,
      height: 820,
      minWidth: 900,
      minHeight: 640,
      title: brandConfig.name,
      show: false,
      backgroundColor: brandConfig.colors.background,
      autoHideMenuBar: true,
      icon: resolveIconPath(),
      webPreferences: {
        preload: preloadPath,
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        webviewTag: false,
        webSecurity: true,
        allowRunningInsecureContent: false,
        backgroundThrottling: false,
      },
    });

    mainWindow.once('ready-to-show', () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.show();
      }
    });

    installSameOriginDesktopTokenHook();

    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
      const url = webContents.getURL();
      callback(isAllowedMediaPermission(permission, url, getServerOrigin()));
    });

    session.defaultSession.setPermissionCheckHandler((webContents, permission, requestingOrigin) => {
      const originToCheck = requestingOrigin || (webContents ? webContents.getURL() : '');
      return isAllowedMediaPermission(permission, originToCheck, getServerOrigin());
    });

    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (isSafeExternalHttpsUrl(url)) {
        shell.openExternal(url).catch(() => {});
      }
      return { action: 'deny' };
    });

    mainWindow.webContents.on('will-attach-webview', (event) => {
      event.preventDefault();
    });

    const guardNavigation = (event, url) => {
      const serverOrigin = getServerOrigin();
      const isOwn = isSameOrigin(url, serverOrigin);
      const isErrorPage = isExactErrorPageUrl(url, errorPagePath);
      if (!isOwn && !isErrorPage) {
        event.preventDefault();
        if (isSafeExternalHttpsUrl(url)) {
          shell.openExternal(url).catch(() => {});
        }
      }
    };

    mainWindow.webContents.on('will-navigate', guardNavigation);
    mainWindow.webContents.on('will-redirect', guardNavigation);
    mainWindow.webContents.on('will-frame-navigate', (details) => {
      const url = details && details.url ? details.url : '';
      const isOwn = isSameOrigin(url, getServerOrigin());
      const isYtEmbed = /^https:\/\/(www\.youtube\.com|www\.youtube-nocookie\.com)\//i.test(url);
      if (!isOwn && !isYtEmbed && details && typeof details.preventDefault === 'function') {
        details.preventDefault();
      }
    });

    mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
      writeLog?.(
        'ERROR',
        `Renderer network/load failure [code=${errorCode}] (${errorDescription}) url=${validatedURL || 'unknown'}`
      );
    });

    onSetupThumbar?.(mainWindow);

    mainWindow.on('close', (event) => {
      if (!getIsQuitting() && getPrefs().trayOnClose && hasTray()) {
        event.preventDefault();
        mainWindow.hide();
        return;
      }
      if (mainWindow && !mainWindow.isDestroyed()) {
        try {
          mainWindow.webContents.setAudioMuted(true);
        } catch {
          // Ignore teardown race
        }
      }
    });

    mainWindow.on('closed', () => {
      mainWindow = null;
    });

    void loadAppOrError();
    return mainWindow;
  }

  function destroyMiniWidget() {
    if (miniWidgetWindow && !miniWidgetWindow.isDestroyed()) {
      miniWidgetWindow.destroy();
      miniWidgetWindow = null;
    }
  }

  return {
    createMainWindow,
    loadAppOrError,
    enterOfflineMode,
    showMainWindow,
    openMiniWidgetWindow,
    closeMiniWidgetWindow,
    setMiniWidgetAlwaysOnTop,
    setMiniWidgetOpacity,
    destroyMiniWidget,
    getMainWindow,
    getMiniWidgetWindow,
    getLastWidgetSnapshot,
    setLastWidgetSnapshot,
  };
}

module.exports = {
  createWindowManager,
};
