const { app, BrowserWindow, session } = require('electron');
const path = require('path');
const { spawn } = require('child_process');

// Aktifkan Windows System Media Transport Controls (SMTC) & tombol media hardware
app.commandLine.appendSwitch(
  'enable-features',
  'HardwareMediaKeyHandling,MediaSessionService'
);
// Izinkan autoplay audio & YouTube embed di desktop Electron tanpa hambatan gesture
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let mainWindow;
let serverProcess;

function startBackendServer() {
  const serverPath = path.join(__dirname, '..', 'server.ts');
  const tsxBin = path.join(
    __dirname,
    '..',
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'tsx.cmd' : 'tsx'
  );

  serverProcess = spawn(tsxBin, [serverPath], {
    env: { ...process.env, NODE_ENV: 'production', PORT: '3000' },
    shell: true,
    stdio: 'ignore'
  });
}

function stopBackendServer() {
  if (serverProcess) {
    try {
      serverProcess.kill();
    } catch {
      // Ignore
    }
    serverProcess = null;
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 640,
    title: 'TAKT',
    backgroundColor: '#0D0D0F',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'public', 'pwa-512x512.png'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  // Izinkan akses mikrofon untuk TAKT Listen (Pendeteksi Lagu)
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    if (permission === 'media') return callback(true);
    callback(false);
  });

  const loadApp = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.loadURL('http://localhost:3000').catch(() => {
      setTimeout(loadApp, 800);
    });
  };

  loadApp();

  // Pastikan audio dihentikan & dimute seketika saat jendela utama ditutup
  mainWindow.on('close', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      try {
        mainWindow.webContents.setAudioMuted(true);
      } catch {
        // Ignore
      }
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  startBackendServer();
  setTimeout(createWindow, 1200);
});

app.on('before-quit', () => {
  stopBackendServer();
});

app.on('window-all-closed', () => {
  stopBackendServer();
  if (process.platform !== 'darwin') app.quit();
});
