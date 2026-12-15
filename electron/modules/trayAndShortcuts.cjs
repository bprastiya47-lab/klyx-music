'use strict';

const { Menu, Tray, globalShortcut, nativeImage } = require('electron');

const DEFAULT_MEDIA_SHORTCUTS = Object.freeze({
  toggle: 'MediaPlayPause',
  next: 'MediaNextTrack',
  prev: 'MediaPreviousTrack',
  stop: 'MediaStop',
  summonX: 'CommandOrControl+Shift+X',
});

/**
 * Validates a customizable Electron globalShortcut accelerator string.
 */
function isSafeShortcutAccelerator(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64) return false;
  return /^[A-Za-z0-9+]+$/.test(trimmed);
}

/**
 * Manages System Tray (Windows 11 + Linux StatusNotifierItem), Windows Taskbar Thumbnail
 * Toolbar buttons, and customizable global media shortcuts.
 */
function createTrayAndShortcutsManager({
  app,
  brandConfig,
  resolveIconPath,
  showMainWindow,
  toggleMiniWidget,
  sendMediaCommand,
  summonAssistantX,
  requestQuit,
  writeLog,
}) {
  let tray = null;
  let lastTrackLabel = '';
  let activeShortcuts = { ...DEFAULT_MEDIA_SHORTCUTS };

  function buildTrayContextMenu(isPlaying = false) {
    const nowPlayingItem = lastTrackLabel
      ? [{ label: `♪ ${lastTrackLabel}`, enabled: false }, { type: 'separator' }]
      : [];

    return Menu.buildFromTemplate([
      ...nowPlayingItem,
      { label: `Tampilkan ${brandConfig.name}`, click: () => showMainWindow() },
      { label: 'Mini-Widget Melayang', click: () => toggleMiniWidget() },
      { label: `Panggil Asisten Leo (${activeShortcuts.summonX})`, click: () => summonAssistantX() },
      { type: 'separator' },
      { label: isPlaying ? 'Jeda' : 'Putar / Jeda', click: () => sendMediaCommand('toggle') },
      { label: 'Lagu Berikutnya', click: () => sendMediaCommand('next') },
      { label: 'Lagu Sebelumnya', click: () => sendMediaCommand('prev') },
      { type: 'separator' },
      {
        label: 'Keluar',
        click: () => {
          requestQuit();
          app.quit();
        },
      },
    ]);
  }

  function setupTray() {
    if (tray) return tray;
    const iconPath = resolveIconPath();
    if (!iconPath) return null;
    try {
      const icon = nativeImage.createFromPath(iconPath);
      tray = new Tray(icon.isEmpty() ? iconPath : icon);
      tray.setToolTip(brandConfig.fullName);
      tray.setContextMenu(buildTrayContextMenu(false));
      tray.on('double-click', () => showMainWindow());
      tray.on('click', () => {
        if (process.platform === 'linux') {
          showMainWindow();
        }
      });
    } catch (err) {
      writeLog?.('WARN', `Failed to initialize tray: ${err.message}`);
    }
    return tray;
  }

  function setupThumbarButtons(win, isPlaying = false) {
    if (process.platform !== 'win32' || !win || win.isDestroyed()) return;
    const iconPath = resolveIconPath();
    if (!iconPath) return;
    try {
      const icon = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
      win.setThumbarButtons([
        { tooltip: 'Lagu Sebelumnya', icon, click: () => sendMediaCommand('prev') },
        { tooltip: isPlaying ? 'Jeda' : 'Putar', icon, click: () => sendMediaCommand('toggle') },
        { tooltip: 'Lagu Berikutnya', icon, click: () => sendMediaCommand('next') },
      ]);
    } catch (err) {
      writeLog?.('WARN', `setThumbarButtons failed: ${err.message}`);
    }
  }

  function updateNowPlayingTrayAndTaskbar(win, snapshot) {
    const title = String(snapshot?.title || '').trim();
    const artist = String(snapshot?.artist || '').trim();
    const activeLyric = String(snapshot?.activeLyricLine || '').trim();
    const isPlaying = Boolean(snapshot?.isPlaying && title);
    const label = title ? (artist ? `${title} — ${artist}` : title) : '';
    const tooltip = label
      ? activeLyric && isPlaying
        ? `${brandConfig.name} · ♪ ${activeLyric} — ${title}`.slice(0, 127)
        : `${brandConfig.name} · ${isPlaying ? 'Memutar' : 'Dijeda'}: ${label}`.slice(0, 127)
      : brandConfig.fullName;

    const changed = label !== lastTrackLabel;
    lastTrackLabel = label.slice(0, 54);

    if (tray) {
      try {
        tray.setToolTip(tooltip);
        if (changed) {
          tray.setContextMenu(buildTrayContextMenu(isPlaying));
        }
      } catch {
        // Ignore transient tray updates
      }
    }
    if (process.platform === 'win32' && win && !win.isDestroyed()) {
      setupThumbarButtons(win, isPlaying);
    }
  }

  function registerMediaShortcuts(customOverrides = null) {
    try {
      globalShortcut.unregisterAll();
    } catch {
      // Ignore if not yet ready
    }

    const next = { ...DEFAULT_MEDIA_SHORTCUTS };
    if (customOverrides && typeof customOverrides === 'object') {
      for (const key of Object.keys(DEFAULT_MEDIA_SHORTCUTS)) {
        if (isSafeShortcutAccelerator(customOverrides[key])) {
          next[key] = customOverrides[key].trim();
        }
      }
    }
    activeShortcuts = next;

    const pairs = [
      [next.toggle, () => sendMediaCommand('toggle')],
      [next.next, () => sendMediaCommand('next')],
      [next.prev, () => sendMediaCommand('prev')],
      [next.stop, () => sendMediaCommand('stop')],
      [next.summonX, () => summonAssistantX()],
    ];

    for (const [accel, handler] of pairs) {
      try {
        globalShortcut.register(accel, handler);
      } catch (err) {
        writeLog?.('WARN', `Could not register shortcut ${accel}: ${err.message}`);
      }
    }
    return { ...activeShortcuts };
  }

  function getMediaShortcuts() {
    return { ...activeShortcuts };
  }

  function unregisterAll() {
    try {
      globalShortcut.unregisterAll();
    } catch {
      // Ignore
    }
  }

  function hasTray() {
    return Boolean(tray);
  }

  return {
    setupTray,
    setupThumbarButtons,
    updateNowPlayingTrayAndTaskbar,
    registerMediaShortcuts,
    getMediaShortcuts,
    unregisterAll,
    hasTray,
  };
}

module.exports = {
  DEFAULT_MEDIA_SHORTCUTS,
  isSafeShortcutAccelerator,
  createTrayAndShortcutsManager,
};
