const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  globalShortcut,
  ipcMain,
  nativeImage,
  safeStorage,
  session,
  shell,
} = require('electron');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const {
  isSameOrigin,
  isExactErrorPageUrl,
  isSafeExternalHttpsUrl,
  isValidIpcSender,
  isAllowedMediaCommand,
  isAllowedWidgetAction,
  isValidTaktAuthCallbackUrl,
  extractTaktAuthUrlFromArgv,
  resolveLegacyUserDataPath,
  isAllowedMediaPermission,
} = require('./security.cjs');

// K6: Preserve legacy TAKT userData folder before ready so renaming productName to KLYX
// keeps existing playlists, preferences, and DPAPI token vault intact.
try {
  const legacyUserData = resolveLegacyUserDataPath(app.getPath('appData'), 'TAKT');
  if (legacyUserData) {
    app.setPath('userData', legacyUserData);
  }
} catch {
  // Fall back to Electron default path if appData cannot be queried
}

// Enforce OS-level Chromium sandbox globally
app.enableSandbox();

// Enable Windows SMTC & hardware media keys
app.commandLine.appendSwitch(
  'enable-features',
  'HardwareMediaKeyHandling,MediaSessionService'
);
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const SERVER_START_TIMEOUT_MS = 8000;
const MAX_LOG_BYTES = 2 * 1024 * 1024;
const ERROR_PAGE_PATH = path.join(__dirname, 'error.html');

function loadBrandConfig() {
  const fallback = {
    name: 'ReFourX',
    fullName: 'ReFourX Music',
    colors: { background: '#0B0F0C' },
  };
  try {
    const brandPath = path.join(__dirname, '..', 'src', 'brand', 'brand.json');
    if (fs.existsSync(brandPath)) {
      const parsed = JSON.parse(fs.readFileSync(brandPath, 'utf8'));
      return {
        name: parsed?.name || fallback.name,
        fullName: parsed?.fullName || fallback.fullName,
        colors: { background: parsed?.colors?.background || fallback.colors.background },
      };
    }
  } catch {
    // Fall back cleanly if brand.json is unavailable in packaged builds
  }
  return fallback;
}

const BRAND_CONFIG = loadBrandConfig();

let mainWindow = null;
let miniWidgetWindow = null;
let tray = null;
let serverHandle = null;
let serverOrigin = '';
let desktopToken = '';
let isQuitting = false;
let trayOnClose = true;
let miniWidgetOpen = false;
let miniWidgetOpacity = 0.94;
let lastWidgetSnapshot = null;
let webRequestHookInstalled = false;
let pendingAuthCallbackUrl = extractTaktAuthUrlFromArgv(process.argv);
let rendererAuthReady = false;

function dispatchAuthCallback(rawUrl) {
  if (!isValidTaktAuthCallbackUrl(rawUrl)) return;
  showMainWindow();
  if (mainWindow && !mainWindow.isDestroyed() && rendererAuthReady) {
    mainWindow.webContents.send('takt:auth-callback', rawUrl);
    pendingAuthCallbackUrl = null;
  } else {
    pendingAuthCallbackUrl = rawUrl;
  }
}

function registerAuthProtocolClients() {
  for (const scheme of ['takt', 'klyx', 'refourx']) {
    try {
      if (process.defaultApp && process.argv.length >= 2) {
        app.setAsDefaultProtocolClient(scheme, process.execPath, [path.resolve(process.argv[1])]);
      } else {
        app.setAsDefaultProtocolClient(scheme);
      }
    } catch (err) {
      writeLog('WARN', `Failed to register ${scheme}:// protocol client: ${err.message}`);
    }
  }
}

function getLogsDir() {
  const dir = path.join(app.getPath('userData'), 'logs');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getPrefsPath() {
  return path.join(app.getPath('userData'), 'desktop-prefs.json');
}

function loadPrefs() {
  try {
    const raw = fs.readFileSync(getPrefsPath(), 'utf8');
    const parsed = JSON.parse(raw);
    if (typeof parsed.trayOnClose === 'boolean') {
      trayOnClose = parsed.trayOnClose;
    }
    if (typeof parsed.miniWidgetOpen === 'boolean') {
      miniWidgetOpen = parsed.miniWidgetOpen;
    }
    if (typeof parsed.miniWidgetOpacity === 'number' && Number.isFinite(parsed.miniWidgetOpacity)) {
      miniWidgetOpacity = Math.max(0.55, Math.min(1, parsed.miniWidgetOpacity));
    }
  } catch {
    // First run or unreadable prefs: keep defaults
  }
}

function savePrefs() {
  try {
    fs.writeFileSync(
      getPrefsPath(),
      JSON.stringify({ trayOnClose, miniWidgetOpen, miniWidgetOpacity }, null, 2),
      'utf8'
    );
  } catch (err) {
    writeLog('WARN', `Failed to save desktop prefs: ${err.message}`);
  }
}

function writeLog(level, message) {
  try {
    const logsDir = getLogsDir();
    const logFile = path.join(logsDir, 'main.log');
    if (fs.existsSync(logFile) && fs.statSync(logFile).size > MAX_LOG_BYTES) {
      const backup = path.join(logsDir, 'main.prev.log');
      try {
        if (fs.existsSync(backup)) fs.unlinkSync(backup);
        fs.renameSync(logFile, backup);
      } catch {
        // Ignore log rotation race
      }
    }
    const line = `[${new Date().toISOString()}] [${level}] ${message}\n`;
    fs.appendFileSync(logFile, line, 'utf8');
  } catch {
    // Logging must never crash the main process
  }
}

function sendMediaCommand(cmd) {
  if (!isAllowedMediaCommand(cmd)) return;
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('takt:media-cmd', cmd);
}

function resolveIconPath() {
  const icoPath = path.join(__dirname, '..', 'build', 'icon.ico');
  if (fs.existsSync(icoPath)) return icoPath;
  const pngPath = path.join(__dirname, '..', 'public', 'pwa-512x512.png');
  if (fs.existsSync(pngPath)) return pngPath;
  return undefined;
}

async function startInProcessServer() {
  if (serverHandle) {
    return serverHandle;
  }

  const serverBundlePath = path.join(__dirname, 'server.cjs');
  if (!fs.existsSync(serverBundlePath)) {
    throw new Error(
      'Berkas electron/server.cjs tidak ditemukan. Jalankan npm run build:server terlebih dahulu.'
    );
  }

  const distDir = path.join(__dirname, '..', 'dist');
  const { startDesktopServer } = require(serverBundlePath);

  const timeoutPromise = new Promise((_, reject) => {
    setTimeout(
      () => reject(new Error('Server lokal melewati batas waktu 8 detik.')),
      SERVER_START_TIMEOUT_MS
    );
  });

  const handle = await Promise.race([
    startDesktopServer({
      host: '127.0.0.1',
      port: 0,
      staticDir: distDir,
      dataDir: app.getPath('userData'),
    }),
    timeoutPromise,
  ]);

  serverHandle = handle;
  serverOrigin = new URL(handle.url).origin;
  desktopToken = handle.desktopToken || '';

  if (!webRequestHookInstalled) {
    webRequestHookInstalled = true;
    session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
      const headers = { ...details.requestHeaders };
      if (desktopToken && serverOrigin && isSameOrigin(details.url, serverOrigin)) {
        headers['X-Takt-Desktop-Token'] = desktopToken;
      }
      callback({ requestHeaders: headers });
    });
  }

  writeLog('INFO', `In-process server started at ${handle.url}`);
  return handle;
}

async function stopInProcessServer() {
  if (!serverHandle) return;
  const handle = serverHandle;
  serverHandle = null;
  serverOrigin = '';
  desktopToken = '';
  try {
    await handle.close();
    writeLog('INFO', 'In-process server stopped cleanly.');
  } catch (err) {
    writeLog('WARN', `Error stopping server: ${err.message}`);
  }
}

function notifyMiniWidgetVisibility(isOpen) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('takt:mini-widget-visibility', Boolean(isOpen));
  }
}

function dispatchWidgetActionToMain(payload) {
  if (!payload || typeof payload !== 'object') return false;
  const action = String(payload.action || '').trim();
  if (!isAllowedWidgetAction(action)) return false;
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  const cleanPayload = {
    action,
    moodId: typeof payload.moodId === 'string' ? payload.moodId.slice(0, 32) : undefined,
    source: typeof payload.source === 'string' ? payload.source.slice(0, 32) : 'electron_mini_widget',
    timestamp: Date.now(),
  };
  mainWindow.webContents.send('takt:widget-action', cleanPayload);
  return true;
}

function summonAssistantXFromShortcut() {
  // Keep user's current active application focused (do not steal OS focus).
  // If floating mini-widget is already open, surface it non-intrusively via showInactive().
  if (miniWidgetWindow && !miniWidgetWindow.isDestroyed() && miniWidgetWindow.isVisible()) {
    if (typeof miniWidgetWindow.showInactive === 'function') {
      miniWidgetWindow.showInactive();
    }
  }
  dispatchWidgetActionToMain({
    action: 'ACTION_SUMMON_X',
    source: 'global_shortcut',
  });
}

function openMiniWidgetWindow() {
  if (!serverOrigin) return false;
  if (miniWidgetWindow && !miniWidgetWindow.isDestroyed()) {
    miniWidgetWindow.show();
    miniWidgetWindow.focus();
    miniWidgetOpen = true;
    savePrefs();
    notifyMiniWidgetVisibility(true);
    return true;
  }

  miniWidgetWindow = new BrowserWindow({
    width: 372,
    height: 158,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    skipTaskbar: true,
    hasShadow: true,
    show: false,
    title: `${BRAND_CONFIG.name} Mini-Widget`,
    icon: resolveIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webviewTag: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  miniWidgetWindow.setAlwaysOnTop(true, 'floating');
  try {
    miniWidgetWindow.setOpacity(miniWidgetOpacity);
  } catch {
    // Opacity optional on some compositors
  }

  miniWidgetWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  miniWidgetWindow.webContents.on('will-attach-webview', (event) => event.preventDefault());
  const guardMiniNav = (event, url) => {
    if (!isSameOrigin(url, serverOrigin)) {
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
    if (!isQuitting) {
      miniWidgetOpen = false;
      savePrefs();
      notifyMiniWidgetVisibility(false);
    }
  });

  miniWidgetOpen = true;
  savePrefs();
  notifyMiniWidgetVisibility(true);
  miniWidgetWindow.loadURL(`${serverOrigin}/?mode=mini-widget`).catch((err) => {
    writeLog('WARN', `Failed loading mini-widget URL: ${err.message}`);
  });
  return true;
}

function closeMiniWidgetWindow() {
  miniWidgetOpen = false;
  savePrefs();
  if (miniWidgetWindow && !miniWidgetWindow.isDestroyed()) {
    miniWidgetWindow.close();
  }
  miniWidgetWindow = null;
  notifyMiniWidgetVisibility(false);
  return true;
}

function setupTray() {
  if (tray) return;
  const iconPath = resolveIconPath();
  if (!iconPath) return;
  try {
    const icon = nativeImage.createFromPath(iconPath);
    tray = new Tray(icon.isEmpty() ? iconPath : icon);
    tray.setToolTip(BRAND_CONFIG.fullName);
    const menu = Menu.buildFromTemplate([
      { label: `Buka ${BRAND_CONFIG.name}`, click: () => showMainWindow() },
      {
        label: 'Mini-Widget Melayang',
        click: () => {
          if (miniWidgetWindow && !miniWidgetWindow.isDestroyed()) {
            closeMiniWidgetWindow();
          } else {
            openMiniWidgetWindow();
          }
        },
      },
      { label: 'Panggil Asisten X (Ctrl+Shift+X)', click: () => summonAssistantXFromShortcut() },
      { type: 'separator' },
      { label: 'Putar / Jeda', click: () => sendMediaCommand('toggle') },
      { label: 'Lagu Berikutnya', click: () => sendMediaCommand('next') },
      { label: 'Lagu Sebelumnya', click: () => sendMediaCommand('prev') },
      { type: 'separator' },
      {
        label: 'Keluar',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(menu);
    tray.on('double-click', () => showMainWindow());
  } catch (err) {
    writeLog('WARN', `Failed to initialize tray: ${err.message}`);
  }
}

function setupThumbarButtons(win) {
  if (process.platform !== 'win32') return;
  const iconPath = resolveIconPath();
  if (!iconPath) return;
  try {
    const icon = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
    win.setThumbarButtons([
      { tooltip: 'Sebelumnya', icon, click: () => sendMediaCommand('prev') },
      { tooltip: 'Putar / Jeda', icon, click: () => sendMediaCommand('toggle') },
      { tooltip: 'Berikutnya', icon, click: () => sendMediaCommand('next') },
    ]);
  } catch (err) {
    writeLog('WARN', `setThumbarButtons failed: ${err.message}`);
  }
}

function registerMediaShortcuts() {
  const shortcuts = [
    ['MediaPlayPause', 'toggle'],
    ['MediaNextTrack', 'next'],
    ['MediaPreviousTrack', 'prev'],
    ['MediaStop', 'stop'],
  ];
  for (const [accel, cmd] of shortcuts) {
    try {
      globalShortcut.register(accel, () => sendMediaCommand(cmd));
    } catch (err) {
      writeLog('WARN', `Could not register shortcut ${accel}: ${err.message}`);
    }
  }
  // Global Assistant X wake shortcut (Ctrl+Shift+X on Windows/Linux, Cmd+Shift+X on macOS)
  try {
    globalShortcut.register('CommandOrControl+Shift+X', () => summonAssistantXFromShortcut());
  } catch (err) {
    writeLog('WARN', `Could not register CommandOrControl+Shift+X shortcut: ${err.message}`);
  }
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

async function loadAppOrError() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    const handle = await startInProcessServer();
    await mainWindow.loadURL(handle.url);
    if (miniWidgetOpen) {
      openMiniWidgetWindow();
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    writeLog('ERROR', `Failed to boot ${BRAND_CONFIG.name} local server: ${reason}`);
    const errorPage = path.join(__dirname, 'error.html');
    await mainWindow.loadFile(errorPage, { query: { reason } });
  }
}

function createWindow() {
  process.env.TAKT_APP_VERSION = app.getVersion();

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 640,
    title: BRAND_CONFIG.name,
    show: false,
    backgroundColor: BRAND_CONFIG.colors.background,
    autoHideMenuBar: true,
    icon: resolveIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webviewTag: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      backgroundThrottling: false,
    },
  });

  // K12: Prevent white flash by showing the dark window only once first paint is ready
  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
  });

  // K30: Restrict camera/microphone permissions strictly to exact own local origin
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    const url = webContents.getURL();
    callback(isAllowedMediaPermission(permission, url, serverOrigin));
  });

  session.defaultSession.setPermissionCheckHandler((webContents, permission, requestingOrigin) => {
    const originToCheck = requestingOrigin || (webContents ? webContents.getURL() : '');
    return isAllowedMediaPermission(permission, originToCheck, serverOrigin);
  });

  // Open safe external https:// links in default OS browser; never allow popups
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalHttpsUrl(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  // Reject webview attachment completely
  mainWindow.webContents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });

  const guardNavigation = (event, url) => {
    const isOwn = isSameOrigin(url, serverOrigin);
    const isErrorPage = isExactErrorPageUrl(url, ERROR_PAGE_PATH);
    if (!isOwn && !isErrorPage) {
      event.preventDefault();
      if (isSafeExternalHttpsUrl(url)) {
        shell.openExternal(url).catch(() => {});
      }
    }
  };

  // Block navigation & redirects away from our local server or exact error page
  mainWindow.webContents.on('will-navigate', guardNavigation);
  mainWindow.webContents.on('will-redirect', guardNavigation);
  mainWindow.webContents.on('will-frame-navigate', (details) => {
    const url = details && details.url ? details.url : '';
    const isOwn = isSameOrigin(url, serverOrigin);
    const isYtEmbed = /^https:\/\/(www\.youtube\.com|www\.youtube-nocookie\.com)\//i.test(url);
    if (!isOwn && !isYtEmbed && details && typeof details.preventDefault === 'function') {
      details.preventDefault();
    }
  });

  setupThumbarButtons(mainWindow);

  mainWindow.on('close', (event) => {
    if (!isQuitting && trayOnClose && tray) {
      event.preventDefault();
      mainWindow.hide();
      return;
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      try {
        mainWindow.webContents.setAudioMuted(true);
      } catch {
        // Ignore if webContents is already tearing down
      }
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  loadAppOrError();
}

// Single-instance lock (prevents duplicate windows & port conflicts)
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    showMainWindow();
    const callbackUrl = extractTaktAuthUrlFromArgv(commandLine);
    if (callbackUrl) {
      dispatchAuthCallback(callbackUrl);
    }
  });

  app.on('open-url', (event, url) => {
    event.preventDefault();
    if (isValidTaktAuthCallbackUrl(url)) {
      dispatchAuthCallback(url);
    }
  });

  ipcMain.on('takt:auth-listener-ready', (event) => {
    if (!isValidIpcSender(event, serverOrigin, ERROR_PAGE_PATH, false)) return;
    rendererAuthReady = true;
    if (pendingAuthCallbackUrl && isValidTaktAuthCallbackUrl(pendingAuthCallbackUrl)) {
      const toSend = pendingAuthCallbackUrl;
      pendingAuthCallbackUrl = null;
      event.sender.send('takt:auth-callback', toSend);
    }
  });

  ipcMain.handle('takt:open-auth-url', async (event, rawUrl) => {
    if (!isValidIpcSender(event, serverOrigin, ERROR_PAGE_PATH, false)) {
      throw new Error('Unauthorized IPC sender');
    }
    if (!isSafeExternalHttpsUrl(rawUrl)) {
      throw new Error('Invalid external auth URL');
    }
    await shell.openExternal(rawUrl);
    return true;
  });

  ipcMain.on('takt:open-logs', (event) => {
    if (!isValidIpcSender(event, serverOrigin, ERROR_PAGE_PATH, true)) return;
    shell.openPath(getLogsDir()).catch(() => {});
  });

  ipcMain.on('takt:retry-app', (event) => {
    if (!isValidIpcSender(event, serverOrigin, ERROR_PAGE_PATH, true)) return;
    loadAppOrError();
  });

  ipcMain.handle('takt:get-tray-on-close', (event) => {
    if (!isValidIpcSender(event, serverOrigin, ERROR_PAGE_PATH, false)) {
      throw new Error('Unauthorized IPC sender');
    }
    return trayOnClose;
  });
  ipcMain.handle('takt:set-tray-on-close', (event, enabled) => {
    if (!isValidIpcSender(event, serverOrigin, ERROR_PAGE_PATH, false)) {
      throw new Error('Unauthorized IPC sender');
    }
    if (typeof enabled !== 'boolean') {
      throw new Error('Invalid argument type');
    }
    trayOnClose = enabled;
    savePrefs();
  });

  ipcMain.handle('takt:set-always-on-top', (event, enabled) => {
    if (!isValidIpcSender(event, serverOrigin, ERROR_PAGE_PATH, false)) {
      throw new Error('Unauthorized IPC sender');
    }
    if (typeof enabled !== 'boolean') {
      throw new Error('Invalid argument type');
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setAlwaysOnTop(enabled, 'floating');
    }
    return enabled;
  });

  // v10 Session 2: Event-driven Desktop Floating Mini-Widget IPC
  ipcMain.handle('takt:widget-state-push', (event, snapshot) => {
    if (!isValidIpcSender(event, serverOrigin, ERROR_PAGE_PATH, false)) {
      throw new Error('Unauthorized IPC sender');
    }
    if (!snapshot || typeof snapshot !== 'object') return false;
    lastWidgetSnapshot = snapshot;
    if (miniWidgetWindow && !miniWidgetWindow.isDestroyed()) {
      miniWidgetWindow.webContents.send('takt:widget-state', snapshot);
    }
    return true;
  });

  ipcMain.on('takt:widget-state-request', (event) => {
    if (!isValidIpcSender(event, serverOrigin, ERROR_PAGE_PATH, false)) return;
    if (lastWidgetSnapshot) {
      event.sender.send('takt:widget-state', lastWidgetSnapshot);
    }
  });

  ipcMain.handle('takt:mini-widget-set-open', (event, open) => {
    if (!isValidIpcSender(event, serverOrigin, ERROR_PAGE_PATH, false)) {
      throw new Error('Unauthorized IPC sender');
    }
    return open ? openMiniWidgetWindow() : closeMiniWidgetWindow();
  });

  ipcMain.handle('takt:mini-widget-get-open', (event) => {
    if (!isValidIpcSender(event, serverOrigin, ERROR_PAGE_PATH, false)) {
      throw new Error('Unauthorized IPC sender');
    }
    return Boolean(miniWidgetWindow && !miniWidgetWindow.isDestroyed());
  });

  ipcMain.handle('takt:mini-widget-set-opacity', (event, opacity) => {
    if (!isValidIpcSender(event, serverOrigin, ERROR_PAGE_PATH, false)) {
      throw new Error('Unauthorized IPC sender');
    }
    const clamped = Math.max(0.55, Math.min(1, Number(opacity) || 0.94));
    miniWidgetOpacity = clamped;
    savePrefs();
    if (miniWidgetWindow && !miniWidgetWindow.isDestroyed()) {
      try {
        miniWidgetWindow.setOpacity(clamped);
      } catch {
        // Ignore on unsupported window managers
      }
    }
    return clamped;
  });

  ipcMain.handle('takt:widget-action', (event, payload) => {
    if (!isValidIpcSender(event, serverOrigin, ERROR_PAGE_PATH, false)) {
      throw new Error('Unauthorized IPC sender');
    }
    if (payload && payload.action === 'ACTION_SUMMON_X') {
      if (!miniWidgetWindow || miniWidgetWindow.isDestroyed()) {
        showMainWindow();
      }
    }
    return dispatchWidgetActionToMain(payload);
  });

  ipcMain.handle('takt:focus-main-window', (event) => {
    if (!isValidIpcSender(event, serverOrigin, ERROR_PAGE_PATH, false)) {
      throw new Error('Unauthorized IPC sender');
    }
    showMainWindow();
    return true;
  });

  // S15: Windows DPAPI encrypted OAuth token vault via electron.safeStorage
  const VAULT_PROVIDERS = new Set([
    'google',
    'spotify',
    'youtube_music',
    'supabase',
    'lastfm',
    'pkce_pending',
  ]);
  const getVaultFile = () => path.join(app.getPath('userData'), 'takt-vault.bin.json');
  const readVaultMap = () => {
    const out = Object.create(null);
    try {
      const parsed = JSON.parse(fs.readFileSync(getVaultFile(), 'utf8'));
      if (parsed && typeof parsed === 'object') {
        for (const k of VAULT_PROVIDERS) {
          if (typeof parsed[k] === 'string') out[k] = parsed[k];
        }
      }
    } catch {
      // Fresh vault
    }
    return out;
  };

  ipcMain.handle('takt:vault-set', (event, provider, jsonValue) => {
    if (!isValidIpcSender(event, serverOrigin, ERROR_PAGE_PATH, false)) {
      throw new Error('Unauthorized IPC sender');
    }
    if (!VAULT_PROVIDERS.has(String(provider)) || typeof jsonValue !== 'string' || jsonValue.length > 16_384) {
      throw new Error('Invalid vault arguments');
    }
    if (!safeStorage.isEncryptionAvailable()) return false;
    const enc = safeStorage.encryptString(jsonValue).toString('base64');
    const map = readVaultMap();
    map[provider] = enc;
    fs.writeFileSync(getVaultFile(), JSON.stringify(map), 'utf8');
    return true;
  });

  ipcMain.handle('takt:vault-get', (event, provider) => {
    if (!isValidIpcSender(event, serverOrigin, ERROR_PAGE_PATH, false)) {
      throw new Error('Unauthorized IPC sender');
    }
    if (!VAULT_PROVIDERS.has(String(provider))) return null;
    if (!safeStorage.isEncryptionAvailable()) return null;
    const map = readVaultMap();
    const b64 = map[provider];
    if (!b64) return null;
    return safeStorage.decryptString(Buffer.from(b64, 'base64'));
  });

  ipcMain.handle('takt:vault-delete', (event, provider) => {
    if (!isValidIpcSender(event, serverOrigin, ERROR_PAGE_PATH, false)) {
      throw new Error('Unauthorized IPC sender');
    }
    if (!VAULT_PROVIDERS.has(String(provider))) return false;
    const map = readVaultMap();
    delete map[provider];
    fs.writeFileSync(getVaultFile(), JSON.stringify(map), 'utf8');
    return true;
  });

  ipcMain.handle('takt:vault-clear-all', (event) => {
    if (!isValidIpcSender(event, serverOrigin, ERROR_PAGE_PATH, false)) {
      throw new Error('Unauthorized IPC sender');
    }
    try {
      const f = getVaultFile();
      if (fs.existsSync(f)) fs.unlinkSync(f);
    } catch {
      // Ignore cleanup error
    }
    return true;
  });

  // Sprint 3: Optional Local Discord Rich Presence via Windows Named Pipe (\\.\pipe\discord-ipc-0)
  let discordSocket = null;
  let discordReady = false;
  const DISCORD_CLIENT_ID = process.env.TAKT_DISCORD_CLIENT_ID || '1345678901234567890';

  const encodeDiscordFrame = (op, payloadObj) => {
    const body = Buffer.from(JSON.stringify(payloadObj), 'utf8');
    const header = Buffer.alloc(8);
    header.writeInt32LE(op, 0);
    header.writeInt32LE(body.length, 4);
    return Buffer.concat([header, body]);
  };

  const ensureDiscordPipe = () => {
    if (process.platform !== 'win32') return null;
    if (discordSocket && !discordSocket.destroyed) return discordSocket;
    try {
      const sock = net.createConnection('\\\\.\\pipe\\discord-ipc-0');
      discordSocket = sock;
      discordReady = false;
      sock.on('connect', () => {
        discordReady = true;
        try {
          sock.write(encodeDiscordFrame(0, { v: 1, client_id: DISCORD_CLIENT_ID }));
        } catch {
          // Ignore write errors
        }
      });
      sock.on('error', () => {
        discordReady = false;
        try {
          sock.destroy();
        } catch {
          // Ignore
        }
        discordSocket = null;
      });
      sock.on('close', () => {
        discordReady = false;
        discordSocket = null;
      });
      return sock;
    } catch {
      return null;
    }
  };

  ipcMain.handle('takt:discord-rpc-set', (event, payload) => {
    if (!isValidIpcSender(event, serverOrigin, ERROR_PAGE_PATH, false)) {
      throw new Error('Unauthorized IPC sender');
    }
    if (!payload || typeof payload !== 'object') return false;
    const sock = ensureDiscordPipe();
    if (!sock || !discordReady) return false;
    const title = String(payload.title || '').slice(0, 120);
    const artist = String(payload.artist || '').slice(0, 120);
    const remainingSec = Math.max(0, Math.min(7200, Number(payload.remainingSec) || 0));
    const nowSec = Math.floor(Date.now() / 1000);
    try {
      sock.write(
        encodeDiscordFrame(1, {
          cmd: 'SET_ACTIVITY',
          args: {
            pid: process.pid,
            activity: {
              details: title || `Mendengarkan ${BRAND_CONFIG.name}`,
              state: artist ? `oleh ${artist}` : BRAND_CONFIG.fullName,
              timestamps: remainingSec > 0 ? { start: nowSec, end: nowSec + Math.round(remainingSec) } : { start: nowSec },
              assets: { large_text: BRAND_CONFIG.fullName },
            },
          },
          nonce: `takt-${Date.now()}`,
        })
      );
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('takt:discord-rpc-clear', (event) => {
    if (!isValidIpcSender(event, serverOrigin, ERROR_PAGE_PATH, false)) {
      throw new Error('Unauthorized IPC sender');
    }
    if (!discordSocket || !discordReady) return false;
    try {
      discordSocket.write(
        encodeDiscordFrame(1, {
          cmd: 'SET_ACTIVITY',
          args: { pid: process.pid, activity: null },
          nonce: `takt-clear-${Date.now()}`,
        })
      );
      return true;
    } catch {
      return false;
    }
  });

  // Task 6: Electron Auto-Updater (GitHub Releases delta updates via electron-updater)
  let autoUpdater = null;
  try {
    ({ autoUpdater } = require('electron-updater'));
  } catch {
    autoUpdater = null;
  }

  function sendUpdaterEvent(payload) {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.webContents.send('takt:updater-event', payload);
  }

  function setupAutoUpdater() {
    if (!autoUpdater || !app.isPackaged) return;
    try {
      autoUpdater.autoDownload = true;
      autoUpdater.autoInstallOnAppQuit = true;
      autoUpdater.allowPrerelease = false;

      autoUpdater.on('update-available', (info) => {
        const version = String(info?.version || '').slice(0, 32);
        writeLog('INFO', `Update available: v${version}`);
        sendUpdaterEvent({ status: 'available', version });
      });

      autoUpdater.on('download-progress', (progress) => {
        const percent = Math.max(0, Math.min(100, Math.round(Number(progress?.percent) || 0)));
        sendUpdaterEvent({ status: 'downloading', percent });
      });

      autoUpdater.on('update-downloaded', (info) => {
        const version = String(info?.version || '').slice(0, 32);
        writeLog('INFO', `Update downloaded: v${version}`);
        sendUpdaterEvent({ status: 'downloaded', version });
      });

      autoUpdater.on('error', (err) => {
        writeLog('WARN', `Auto-updater error: ${err instanceof Error ? err.message : String(err)}`);
        sendUpdaterEvent({ status: 'error' });
      });

      const runBgCheck = () => {
        const checkPromise =
          typeof autoUpdater.checkForUpdatesAndNotify === 'function'
            ? autoUpdater.checkForUpdatesAndNotify()
            : autoUpdater.checkForUpdates();
        Promise.resolve(checkPromise).catch((err) => {
          writeLog('WARN', `Update check skipped: ${err instanceof Error ? err.message : String(err)}`);
        });
      };

      setTimeout(runBgCheck, 6000);
      setInterval(runBgCheck, 30 * 60 * 1000);
    } catch (err) {
      writeLog('WARN', `Failed to initialize auto-updater: ${err.message}`);
    }
  }

  ipcMain.handle('takt:check-for-updates', async (event) => {
    if (!isValidIpcSender(event, serverOrigin, ERROR_PAGE_PATH, false)) {
      throw new Error('Unauthorized IPC sender');
    }
    if (!autoUpdater || !app.isPackaged) {
      return { supported: false };
    }
    try {
      const res = await autoUpdater.checkForUpdates();
      return { supported: true, version: res?.updateInfo?.version || null };
    } catch {
      return { supported: true, version: null };
    }
  });

  ipcMain.handle('takt:download-update', async (event) => {
    if (!isValidIpcSender(event, serverOrigin, ERROR_PAGE_PATH, false)) {
      throw new Error('Unauthorized IPC sender');
    }
    if (!autoUpdater || !app.isPackaged) return false;
    try {
      await autoUpdater.downloadUpdate();
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('takt:install-update', (event) => {
    if (!isValidIpcSender(event, serverOrigin, ERROR_PAGE_PATH, false)) {
      throw new Error('Unauthorized IPC sender');
    }
    if (!autoUpdater || !app.isPackaged) return false;
    isQuitting = true;
    autoUpdater.quitAndInstall(false, true);
    return true;
  });

  app.whenReady().then(async () => {
    loadPrefs();
    writeLog('INFO', `${BRAND_CONFIG.name} Desktop v${app.getVersion()} starting`);
    if (process.argv.includes('--smoke-test')) {
      try {
        const handle = await startInProcessServer();
        const healthRes = await fetch(`${handle.url}/api/health`);
        const unauthRes = await fetch(`${handle.url}/api/desktop/resolve-ytdlp?videoId=dQw4w9WgXcQ`);
        const hasCsp = Boolean(healthRes.headers.get('content-security-policy'));
        const ok = healthRes.status === 200 && unauthRes.status === 401 && hasCsp;
        await stopInProcessServer();
        app.exit(ok ? 0 : 1);
      } catch {
        app.exit(1);
      }
      return;
    }
    registerAuthProtocolClients();
    setupTray();
    registerMediaShortcuts();
    createWindow();
    setupAutoUpdater();
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (miniWidgetWindow && !miniWidgetWindow.isDestroyed()) {
      miniWidgetWindow.destroy();
      miniWidgetWindow = null;
    }
    globalShortcut.unregisterAll();
    stopInProcessServer();
  });

  app.on('window-all-closed', () => {
    if (isQuitting || !trayOnClose) {
      stopInProcessServer();
      if (process.platform !== 'darwin') {
        app.quit();
      }
    }
  });
}
