const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  globalShortcut,
  ipcMain,
  nativeImage,
  session,
  shell,
} = require('electron');
const fs = require('node:fs');
const path = require('node:path');

// Enable Windows SMTC & hardware media keys
app.commandLine.appendSwitch(
  'enable-features',
  'HardwareMediaKeyHandling,MediaSessionService'
);
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const SERVER_START_TIMEOUT_MS = 8000;
const MAX_LOG_BYTES = 2 * 1024 * 1024;

let mainWindow = null;
let tray = null;
let serverHandle = null;
let serverOrigin = '';
let isQuitting = false;
let trayOnClose = true;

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
  } catch {
    // First run or unreadable prefs: keep default trayOnClose = true
  }
}

function savePrefs() {
  try {
    fs.writeFileSync(
      getPrefsPath(),
      JSON.stringify({ trayOnClose }, null, 2),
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
  writeLog('INFO', `In-process server started at ${handle.url}`);
  return handle;
}

async function stopInProcessServer() {
  if (!serverHandle) return;
  const handle = serverHandle;
  serverHandle = null;
  serverOrigin = '';
  try {
    await handle.close();
    writeLog('INFO', 'In-process server stopped cleanly.');
  } catch (err) {
    writeLog('WARN', `Error stopping server: ${err.message}`);
  }
}

function setupTray() {
  if (tray) return;
  const iconPath = resolveIconPath();
  if (!iconPath) return;
  try {
    const icon = nativeImage.createFromPath(iconPath);
    tray = new Tray(icon.isEmpty() ? iconPath : icon);
    tray.setToolTip('TAKT Music');
    const menu = Menu.buildFromTemplate([
      { label: 'Buka TAKT', click: () => showMainWindow() },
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
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    writeLog('ERROR', `Failed to boot TAKT local server: ${reason}`);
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
    title: 'TAKT',
    backgroundColor: '#0B0F0C',
    autoHideMenuBar: true,
    icon: resolveIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  // Restrict permissions strictly to microphone on our own local origin
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    const url = webContents.getURL();
    const isOwnOrigin = Boolean(serverOrigin) && url.startsWith(serverOrigin);
    if (permission === 'media' && isOwnOrigin) {
      return callback(true);
    }
    callback(false);
  });

  // Open external links in default OS browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  // Block navigation away from our local server or error page
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const isOwn = Boolean(serverOrigin) && url.startsWith(serverOrigin);
    const isErrorPage = url.startsWith('file://') && url.endsWith('error.html');
    if (!isOwn && !isErrorPage) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) {
        shell.openExternal(url).catch(() => {});
      }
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
  app.on('second-instance', () => {
    showMainWindow();
  });

  ipcMain.on('takt:open-logs', () => {
    shell.openPath(getLogsDir()).catch(() => {});
  });

  ipcMain.on('takt:retry-app', () => {
    loadAppOrError();
  });

  ipcMain.handle('takt:get-tray-on-close', () => trayOnClose);
  ipcMain.handle('takt:set-tray-on-close', (_event, enabled) => {
    trayOnClose = Boolean(enabled);
    savePrefs();
  });

  app.whenReady().then(() => {
    loadPrefs();
    writeLog('INFO', `TAKT Desktop v${app.getVersion()} starting`);
    setupTray();
    registerMediaShortcuts();
    createWindow();
  });

  app.on('before-quit', () => {
    isQuitting = true;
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
