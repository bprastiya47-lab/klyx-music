'use strict';

const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { ipcMain, safeStorage, shell } = require('electron');
const {
  isSafeExternalHttpsUrl,
  isValidIpcSender,
  isValidTaktAuthCallbackUrl,
} = require('../security.cjs');
const { getVerifiedYtdlpStatus } = require('./ytdlpManager.cjs');

const VAULT_PROVIDERS = new Set([
  'google',
  'discord',
  'spotify',
  'youtube_music',
  'supabase',
  'lastfm',
  'listenbrainz',
  'pkce_pending',
]);

/**
 * Resolves the local Discord IPC socket path (Windows Named Pipe or Linux XDG_RUNTIME_DIR).
 */
function resolveDiscordIpcEndpoint(platform = process.platform, env = process.env) {
  if (platform === 'win32') {
    return '\\\\.\\pipe\\discord-ipc-0';
  }
  const runtimeDir =
    env.XDG_RUNTIME_DIR || env.TMPDIR || env.TMP || env.TEMP || os.tmpdir();
  const candidates = [
    path.join(runtimeDir, 'discord-ipc-0'),
    path.join(runtimeDir, 'app', 'com.discordapp.Discord', 'discord-ipc-0'),
    path.join(runtimeDir, 'snap.discord', 'discord-ipc-0'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return candidates[0];
}

function encodeDiscordFrame(op, payloadObj) {
  const body = Buffer.from(JSON.stringify(payloadObj), 'utf8');
  const header = Buffer.alloc(8);
  header.writeInt32LE(op, 0);
  header.writeInt32LE(body.length, 4);
  return Buffer.concat([header, body]);
}

/**
 * Registers all strictly validated Electron IPC handlers.
 */
function registerIpcHandlers({
  app,
  brandConfig,
  errorPagePath,
  getServerOrigin,
  getLogsDir,
  getPrefs,
  updatePrefs,
  windowManager,
  trayManager,
  mprisBridge,
  dispatchWidgetActionToMain,
  consumePendingAuthCallback,
  setRendererAuthReady,
}) {
  const assertSender = (event, allowErrorPage = false) => {
    if (!isValidIpcSender(event, getServerOrigin(), errorPagePath, allowErrorPage)) {
      throw new Error('Unauthorized IPC sender');
    }
  };

  // Auth deep-link readiness
  ipcMain.on('takt:auth-listener-ready', (event) => {
    if (!isValidIpcSender(event, getServerOrigin(), errorPagePath, false)) return;
    setRendererAuthReady(true);
    const pending = consumePendingAuthCallback();
    if (pending && isValidTaktAuthCallbackUrl(pending)) {
      event.sender.send('takt:auth-callback', pending);
    }
  });

  ipcMain.handle('takt:open-auth-url', async (event, rawUrl) => {
    assertSender(event, false);
    if (!isSafeExternalHttpsUrl(rawUrl)) {
      throw new Error('Invalid external auth URL');
    }
    await shell.openExternal(rawUrl);
    return true;
  });

  ipcMain.on('takt:open-logs', (event) => {
    if (!isValidIpcSender(event, getServerOrigin(), errorPagePath, true)) return;
    shell.openPath(getLogsDir()).catch(() => {});
  });

  ipcMain.on('takt:retry-app', (event) => {
    if (!isValidIpcSender(event, getServerOrigin(), errorPagePath, true)) return;
    void windowManager.loadAppOrError();
  });

  ipcMain.on('takt:enter-offline-mode', (event) => {
    if (!isValidIpcSender(event, getServerOrigin(), errorPagePath, true)) return;
    void windowManager.enterOfflineMode();
  });

  ipcMain.handle('takt:get-tray-on-close', (event) => {
    assertSender(event, false);
    return Boolean(getPrefs().trayOnClose);
  });

  ipcMain.handle('takt:set-tray-on-close', (event, enabled) => {
    assertSender(event, false);
    if (typeof enabled !== 'boolean') {
      throw new Error('Invalid argument type');
    }
    updatePrefs({ trayOnClose: enabled });
  });

  ipcMain.handle('takt:set-always-on-top', (event, enabled) => {
    assertSender(event, false);
    if (typeof enabled !== 'boolean') {
      throw new Error('Invalid argument type');
    }
    const win = windowManager.getMainWindow();
    if (win && !win.isDestroyed()) {
      win.setAlwaysOnTop(enabled, 'floating');
    }
    return enabled;
  });

  // Customizable Global Media Shortcuts
  ipcMain.handle('takt:get-media-shortcuts', (event) => {
    assertSender(event, false);
    return trayManager.getMediaShortcuts();
  });

  ipcMain.handle('takt:set-media-shortcuts', (event, shortcuts) => {
    assertSender(event, false);
    if (!shortcuts || typeof shortcuts !== 'object') {
      throw new Error('Invalid shortcuts map');
    }
    const applied = trayManager.registerMediaShortcuts(shortcuts);
    updatePrefs({ mediaShortcuts: applied });
    return applied;
  });

  // Mini-Widget + Tray + Linux MPRIS2 synchronized now-playing push
  ipcMain.handle('takt:widget-state-push', (event, snapshot) => {
    assertSender(event, false);
    if (!snapshot || typeof snapshot !== 'object') return false;
    windowManager.setLastWidgetSnapshot(snapshot);
    trayManager.updateNowPlayingTrayAndTaskbar(windowManager.getMainWindow(), snapshot);
    mprisBridge?.updateNowPlaying(snapshot);
    return true;
  });

  ipcMain.on('takt:widget-state-request', (event) => {
    if (!isValidIpcSender(event, getServerOrigin(), errorPagePath, false)) return;
    const snap = windowManager.getLastWidgetSnapshot();
    if (snap) {
      event.sender.send('takt:widget-state', snap);
    }
  });

  ipcMain.handle('takt:mini-widget-set-open', (event, open) => {
    assertSender(event, false);
    return open ? windowManager.openMiniWidgetWindow() : windowManager.closeMiniWidgetWindow();
  });

  ipcMain.handle('takt:mini-widget-get-open', (event) => {
    assertSender(event, false);
    const mw = windowManager.getMiniWidgetWindow();
    return Boolean(mw && !mw.isDestroyed());
  });

  ipcMain.handle('takt:mini-widget-set-always-on-top', (event, enabled) => {
    assertSender(event, false);
    return windowManager.setMiniWidgetAlwaysOnTop(Boolean(enabled));
  });

  ipcMain.handle('takt:mini-widget-set-opacity', (event, opacity) => {
    assertSender(event, false);
    return windowManager.setMiniWidgetOpacity(opacity);
  });

  ipcMain.handle('takt:widget-action', (event, payload) => {
    assertSender(event, false);
    if (payload && payload.action === 'ACTION_SUMMON_X') {
      const mw = windowManager.getMiniWidgetWindow();
      if (!mw || mw.isDestroyed()) {
        windowManager.showMainWindow();
      }
    }
    return dispatchWidgetActionToMain(payload);
  });

  ipcMain.handle('takt:focus-main-window', (event) => {
    assertSender(event, false);
    windowManager.showMainWindow();
    return true;
  });

  // OS-encrypted OAuth/Scrobbler Token Vault (DPAPI on Windows, Secret Service/KWallet on Linux)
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
    assertSender(event, false);
    if (
      !VAULT_PROVIDERS.has(String(provider)) ||
      typeof jsonValue !== 'string' ||
      jsonValue.length > 16_384
    ) {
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
    assertSender(event, false);
    if (!VAULT_PROVIDERS.has(String(provider))) return null;
    if (!safeStorage.isEncryptionAvailable()) return null;
    const map = readVaultMap();
    const b64 = map[provider];
    if (!b64) return null;
    return safeStorage.decryptString(Buffer.from(b64, 'base64'));
  });

  ipcMain.handle('takt:vault-delete', (event, provider) => {
    assertSender(event, false);
    if (!VAULT_PROVIDERS.has(String(provider))) return false;
    const map = readVaultMap();
    delete map[provider];
    fs.writeFileSync(getVaultFile(), JSON.stringify(map), 'utf8');
    return true;
  });

  ipcMain.handle('takt:vault-clear-all', (event) => {
    assertSender(event, false);
    try {
      const f = getVaultFile();
      if (fs.existsSync(f)) fs.unlinkSync(f);
    } catch {
      // Ignore cleanup error
    }
    return true;
  });

  // Opt-in Local Discord Rich Presence (Windows Named Pipe + Linux Unix socket)
  let discordSocket = null;
  let discordReady = false;
  const DISCORD_CLIENT_ID = process.env.TAKT_DISCORD_CLIENT_ID || '1345678901234567890';

  const ensureDiscordPipe = () => {
    if (discordSocket && !discordSocket.destroyed) return discordSocket;
    try {
      const endpoint = resolveDiscordIpcEndpoint();
      const sock = net.createConnection(endpoint);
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
    assertSender(event, false);
    if (!payload || typeof payload !== 'object') return false;
    const sock = ensureDiscordPipe();
    if (!sock || !discordReady) return false;
    // Strip any private/account data — strictly allow sanitized track title, artist, and duration
    const title = String(payload.title || '').replace(/[\r\n]/g, ' ').trim().slice(0, 120);
    const artist = String(payload.artist || '').replace(/[\r\n]/g, ' ').trim().slice(0, 120);
    const remainingSec = Math.max(0, Math.min(7200, Number(payload.remainingSec) || 0));
    const nowSec = Math.floor(Date.now() / 1000);
    try {
      sock.write(
        encodeDiscordFrame(1, {
          cmd: 'SET_ACTIVITY',
          args: {
            pid: process.pid,
            activity: {
              details: title || `Mendengarkan ${brandConfig.name}`,
              state: artist ? `oleh ${artist}` : brandConfig.fullName,
              timestamps:
                remainingSec > 0
                  ? { start: nowSec, end: nowSec + Math.round(remainingSec) }
                  : { start: nowSec },
              assets: { large_text: brandConfig.fullName },
            },
          },
          nonce: `rfx-${Date.now()}`,
        })
      );
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('takt:discord-rpc-clear', (event) => {
    assertSender(event, false);
    if (!discordSocket || !discordReady) return false;
    try {
      discordSocket.write(
        encodeDiscordFrame(1, {
          cmd: 'SET_ACTIVITY',
          args: { pid: process.pid, activity: null },
          nonce: `rfx-clear-${Date.now()}`,
        })
      );
      return true;
    } catch {
      return false;
    }
  });

  // Read-only yt-dlp SHA-256 verification status & Linux MPRIS diagnostics
  ipcMain.handle('takt:get-desktop-diagnostics', (event) => {
    assertSender(event, false);
    const ytdlp = getVerifiedYtdlpStatus();
    return {
      platform: process.platform,
      arch: process.arch,
      wayland: Boolean(process.env.WAYLAND_DISPLAY),
      mpris: mprisBridge ? mprisBridge.getStatusInfo() : null,
      ytdlpVerified: ytdlp.verified,
      ytdlpReason: ytdlp.reason,
      trayActive: trayManager.hasTray(),
      safeStorageAvailable: safeStorage.isEncryptionAvailable(),
    };
  });
}

module.exports = {
  VAULT_PROVIDERS,
  resolveDiscordIpcEndpoint,
  registerIpcHandlers,
};
