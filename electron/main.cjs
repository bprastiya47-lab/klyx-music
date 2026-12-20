'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app, ipcMain, session } = require('electron');
const {
  isAllowedMediaCommand,
  isAllowedWidgetAction,
  isValidIpcSender,
  isValidTaktAuthCallbackUrl,
  extractTaktAuthUrlFromArgv,
  resolveLegacyUserDataPath,
} = require('./security.cjs');
const { createWindowManager } = require('./modules/windowManager.cjs');
const { createTrayAndShortcutsManager } = require('./modules/trayAndShortcuts.cjs');
const { createLinuxMprisBridge } = require('./modules/mprisLinux.cjs');
const { registerIpcHandlers } = require('./modules/ipcHandlers.cjs');
const { getVerifiedYtdlpStatus } = require('./modules/ytdlpManager.cjs');

let brandConfig = {
  name: 'ReFourX',
  fullName: 'ReFourX Music',
  colors: { background: '#07080D' },
  internal: {
    appId: 'id.my.ohternyatapedia.takt',
    legacyUserDataDirName: 'TAKT',
    urlSchemes: ['takt', 'klyx', 'refourx'],
  },
};
try {
  brandConfig = JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', 'src', 'brand', 'brand.json'), 'utf8')
  );
} catch {
  // Fallback to defaults if brand.json is unavailable
}

// Keep legacy userData directory so upgrades preserve playlists, settings, and encrypted vault.
try {
  const legacyDir = resolveLegacyUserDataPath(
    app.getPath('appData'),
    brandConfig.internal.legacyUserDataDirName
  );
  if (legacyDir) app.setPath('userData', legacyDir);
} catch {
  // Ignore if appData is unavailable in restricted headless environments
}

// Linux first-class: Wayland native (Hyprland/Sway/KDE/GNOME), VA-API GPU decode, PipeWire/PulseAudio
if (process.platform === 'linux') {
  app.commandLine.appendSwitch('ozone-platform-hint', 'auto');
  app.commandLine.appendSwitch('enable-features', 'VaapiVideoDecodeLinuxGL,UseOzonePlatform,WebRTCPipeWireCapturer');
  app.commandLine.appendSwitch('enable-gpu-rasterization');
  app.commandLine.appendSwitch('ignore-gpu-blocklist');
  app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling');
}

app.setAppUserModelId(brandConfig.internal.appId);
app.setName(brandConfig.name);

const ERROR_PAGE_PATH = path.join(__dirname, 'error.html');
const PRELOAD_PATH = path.join(__dirname, 'preload.cjs');

let serverHandle = null;
let serverOrigin = '';
let desktopToken = '';
let isQuitting = false;
let pendingAuthCallbackUrl = null;
let rendererAuthReady = false;
let prefs = {
  trayOnClose: true,
  miniWidgetOpen: false,
  miniWidgetOpacity: 0.94,
  miniWidgetAlwaysOnTop: true,
  mediaShortcuts: null,
};

function getLogsDir() {
  const dir = path.join(app.getPath('userData'), 'logs');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function writeLog(level, message) {
  try {
    const file = path.join(getLogsDir(), 'desktop.log');
    fs.appendFileSync(file, `[${new Date().toISOString()}] [${level}] ${message}\n`, 'utf8');
  } catch {
    // Non-fatal logging fallback
  }
}

function getPrefsPath() {
  return path.join(app.getPath('userData'), 'desktop-prefs.json');
}

function loadPrefs() {
  try {
    const raw = fs.readFileSync(getPrefsPath(), 'utf8');
    const parsed = JSON.parse(raw);
    if (typeof parsed.trayOnClose === 'boolean') prefs.trayOnClose = parsed.trayOnClose;
    if (typeof parsed.miniWidgetOpen === 'boolean') prefs.miniWidgetOpen = parsed.miniWidgetOpen;
    if (typeof parsed.miniWidgetAlwaysOnTop === 'boolean') {
      prefs.miniWidgetAlwaysOnTop = parsed.miniWidgetAlwaysOnTop;
    }
    if (typeof parsed.miniWidgetOpacity === 'number' && Number.isFinite(parsed.miniWidgetOpacity)) {
      prefs.miniWidgetOpacity = Math.max(0.55, Math.min(1, parsed.miniWidgetOpacity));
    }
    if (parsed.mediaShortcuts && typeof parsed.mediaShortcuts === 'object') {
      prefs.mediaShortcuts = parsed.mediaShortcuts;
    }
  } catch {
    // Use defaults
  }
}

function savePrefs() {
  try {
    fs.writeFileSync(getPrefsPath(), JSON.stringify(prefs, null, 2), 'utf8');
  } catch (err) {
    writeLog('WARN', `Failed to save desktop prefs: ${err.message}`);
  }
}

function updatePrefs(patch) {
  prefs = { ...prefs, ...patch };
  savePrefs();
}

function resolveIconPath() {
  const candidates = [
    path.join(process.resourcesPath || '', 'build', 'icon.ico'),
    path.join(__dirname, '..', 'build', 'icon.ico'),
    path.join(__dirname, '..', 'public', 'pwa-512x512.png'),
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  return undefined;
}

async function startInProcessServer() {
  if (serverHandle) return serverHandle;
  const serverBundlePath = path.join(__dirname, 'server.cjs');
  if (!fs.existsSync(serverBundlePath)) {
    throw new Error('Bundle server lokal (electron/server.cjs) tidak ditemukan.');
  }
  const { startDesktopServer } = require(serverBundlePath);
  const staticDir = path.join(__dirname, '..', 'dist');
  const dataDir = app.getPath('userData');
  const timeoutPromise = new Promise((_, reject) => {
    setTimeout(() => reject(new Error('Server lokal melebihi batas waktu 8 detik.')), 8000);
  });
  const handle = await Promise.race([
    startDesktopServer({ staticDir, dataDir }),
    timeoutPromise,
  ]);
  serverHandle = handle;
  serverOrigin = handle.url;
  desktopToken = handle.desktopToken || '';
  writeLog('INFO', `Local server listening at ${handle.url} (staticDir=${staticDir})`);
  return handle;
}

function registerProtocolSchemes() {
  for (const scheme of brandConfig.internal.urlSchemes || ['takt', 'klyx', 'refourx']) {
    try {
      if (process.defaultApp && process.argv.length >= 2) {
        app.setAsDefaultProtocolClient(scheme, process.execPath, [path.resolve(process.argv[1])]);
      } else {
        app.setAsDefaultProtocolClient(scheme);
      }
    } catch (err) {
      writeLog('WARN', `Failed registering protocol ${scheme}://: ${err.message}`);
    }
  }
}

let windowManager = null;
let trayManager = null;
let mprisBridge = null;

function sendMediaCommand(cmd) {
  if (!isAllowedMediaCommand(cmd)) return;
  const win = windowManager?.getMainWindow();
  if (win && !win.isDestroyed()) {
    win.webContents.send('takt:media-cmd', cmd);
  }
}

function dispatchWidgetActionToMain(payload) {
  if (!payload || typeof payload !== 'object') return false;
  const action = String(payload.action || '');
  if (!isAllowedWidgetAction(action)) return false;
  const cleanPayload = {
    action,
    moodId: typeof payload.moodId === 'string' ? payload.moodId.slice(0, 64) : undefined,
    source: typeof payload.source === 'string' ? payload.source.slice(0, 48) : 'desktop-mini-widget',
    timestamp: Date.now(),
  };
  const win = windowManager?.getMainWindow();
  if (win && !win.isDestroyed()) {
    win.webContents.send('takt:widget-action', cleanPayload);
    return true;
  }
  return false;
}

function deliverAuthCallbackUrl(rawUrl) {
  if (!isValidTaktAuthCallbackUrl(rawUrl)) return;
  const win = windowManager?.getMainWindow();
  if (win && !win.isDestroyed() && rendererAuthReady) {
    win.webContents.send('takt:auth-callback', rawUrl);
    windowManager.showMainWindow();
    return;
  }
  pendingAuthCallbackUrl = rawUrl;
  windowManager?.showMainWindow();
}

function setupAutoUpdater() {
  let autoUpdater = null;
  try {
    ({ autoUpdater } = require('electron-updater'));
  } catch {
    // electron-updater optional in local dev
  }

  const sendUpdaterEvent = (payload) => {
    const win = windowManager?.getMainWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send('takt:updater-event', payload);
    }
  };

  if (autoUpdater) {
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.on('checking-for-update', () => sendUpdaterEvent({ status: 'checking' }));
    autoUpdater.on('update-available', (info) =>
      sendUpdaterEvent({ status: 'available', version: info?.version || '', releaseNotes: info?.releaseNotes || '' })
    );
    autoUpdater.on('update-not-available', () => sendUpdaterEvent({ status: 'up-to-date' }));
    autoUpdater.on('download-progress', (p) =>
      sendUpdaterEvent({ status: 'downloading', percent: Math.round(p?.percent || 0) })
    );
    autoUpdater.on('update-downloaded', (info) =>
      sendUpdaterEvent({ status: 'downloaded', version: info?.version || '' })
    );
    autoUpdater.on('error', (err) =>
      sendUpdaterEvent({ status: 'error', message: err?.message || 'Gagal memeriksa pembaruan' })
    );
  }

  ipcMain.handle('takt:check-for-updates', async (event) => {
    if (!isValidIpcSender(event, serverOrigin, ERROR_PAGE_PATH, false)) {
      throw new Error('Unauthorized IPC sender');
    }
    if (!autoUpdater || !app.isPackaged) {
      return { ok: false, reason: 'dev-or-unavailable' };
    }
    try {
      const result = await autoUpdater.checkForUpdates();
      return { ok: true, version: result?.updateInfo?.version || null };
    } catch (err) {
      return { ok: false, reason: err?.message || 'check-failed' };
    }
  });

  ipcMain.handle('takt:download-update', async (event) => {
    if (!isValidIpcSender(event, serverOrigin, ERROR_PAGE_PATH, false)) {
      throw new Error('Unauthorized IPC sender');
    }
    if (!autoUpdater || !app.isPackaged) return false;
    await autoUpdater.downloadUpdate();
    return true;
  });

  ipcMain.handle('takt:install-update', (event) => {
    if (!isValidIpcSender(event, serverOrigin, ERROR_PAGE_PATH, false)) {
      throw new Error('Unauthorized IPC sender');
    }
    if (!autoUpdater || !app.isPackaged) return false;
    isQuitting = true;
    autoUpdater.quitAndInstall();
    return true;
  });
}

// Single-instance lock: double-click or deep-link activates the running window cleanly.
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  const initialAuthUrl = extractTaktAuthUrlFromArgv(process.argv);
  if (initialAuthUrl) pendingAuthCallbackUrl = initialAuthUrl;

  app.on('second-instance', (_event, argv) => {
    windowManager?.showMainWindow();
    const cbUrl = extractTaktAuthUrlFromArgv(argv);
    if (cbUrl) deliverAuthCallbackUrl(cbUrl);
  });

  app.on('open-url', (event, rawUrl) => {
    event.preventDefault();
    deliverAuthCallbackUrl(rawUrl);
  });

  app.whenReady().then(() => {
    loadPrefs();
    registerProtocolSchemes();

    // Respect Windows / OS system network proxy settings cleanly
    session.defaultSession
      .setProxy({ mode: 'system' })
      .then(() => writeLog('INFO', 'Session network proxy aligned with OS system settings.'))
      .catch((err) => writeLog('WARN', `System proxy configuration notice: ${err?.message || err}`));

    const ytdlpStatus = getVerifiedYtdlpStatus();
    writeLog('INFO', `yt-dlp preflight check: verified=${ytdlpStatus.verified} (${ytdlpStatus.reason})`);

    trayManager = createTrayAndShortcutsManager({
      app,
      brandConfig,
      resolveIconPath,
      showMainWindow: () => windowManager?.showMainWindow(),
      toggleMiniWidget: () => {
        const mw = windowManager?.getMiniWidgetWindow();
        if (mw && !mw.isDestroyed()) {
          windowManager.closeMiniWidgetWindow();
        } else {
          windowManager?.openMiniWidgetWindow();
        }
      },
      sendMediaCommand,
      summonAssistantX: () => dispatchWidgetActionToMain({ action: 'ACTION_SUMMON_X', source: 'desktop-hotkey' }),
      requestQuit: () => {
        isQuitting = true;
      },
      writeLog,
    });

    windowManager = createWindowManager({
      app,
      brandConfig,
      errorPagePath: ERROR_PAGE_PATH,
      preloadPath: PRELOAD_PATH,
      resolveIconPath,
      getServerOrigin: () => serverOrigin,
      getDesktopToken: () => desktopToken,
      startInProcessServer,
      getPrefs: () => prefs,
      updatePrefs,
      getIsQuitting: () => isQuitting,
      hasTray: () => trayManager.hasTray(),
      onSetupThumbar: (win) => trayManager.setupThumbarButtons(win, false),
      writeLog,
    });

    mprisBridge = createLinuxMprisBridge({
      onMediaCommand: sendMediaCommand,
      writeLog,
    });

    registerIpcHandlers({
      app,
      brandConfig,
      errorPagePath: ERROR_PAGE_PATH,
      getServerOrigin: () => serverOrigin,
      getLogsDir,
      getPrefs: () => prefs,
      updatePrefs,
      windowManager,
      trayManager,
      mprisBridge,
      dispatchWidgetActionToMain,
      consumePendingAuthCallback: () => {
        const next = pendingAuthCallbackUrl;
        pendingAuthCallbackUrl = null;
        return next;
      },
      setRendererAuthReady: (ready) => {
        rendererAuthReady = Boolean(ready);
      },
    });

    setupAutoUpdater();
    trayManager.setupTray();
    trayManager.registerMediaShortcuts(prefs.mediaShortcuts);
    mprisBridge.start();
    windowManager.createMainWindow();
  });

  app.on('activate', () => {
    const win = windowManager?.getMainWindow();
    if (!win) {
      windowManager?.createMainWindow();
    } else {
      windowManager?.showMainWindow();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && (!prefs.trayOnClose || !trayManager?.hasTray())) {
      app.quit();
    }
  });

  app.on('before-quit', async () => {
    isQuitting = true;
    trayManager?.unregisterAll();
    mprisBridge?.stop();
    windowManager?.destroyMiniWidget();
    if (serverHandle) {
      try {
        await serverHandle.close();
      } catch {
        // Ignore shutdown errors
      }
      serverHandle = null;
    }
  });
}
