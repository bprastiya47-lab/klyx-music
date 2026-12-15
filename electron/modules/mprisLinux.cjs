'use strict';

const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { isAllowedMediaCommand } = require('../security.cjs');

const MPRIS_BUS_NAME = 'org.mpris.MediaPlayer2.refourx';
const MPRIS_IDENTITY = 'ReFourX Music';
const MPRIS_DESKTOP_ENTRY = 'refourx';

/**
 * Resolves ~/.cache/refourx (or $XDG_CACHE_HOME/refourx) cleanly on Linux/POSIX.
 */
function resolveLinuxCacheDir(env = process.env, homeDir = os.homedir()) {
  const xdg = typeof env.XDG_CACHE_HOME === 'string' && env.XDG_CACHE_HOME.trim();
  const base = xdg || path.join(homeDir || os.tmpdir(), '.cache');
  return path.join(base, 'refourx');
}

function cleanMprisTitle(raw) {
  return String(raw || '')
    .replace(/\s*[\(\[]\s*(official\s*(music\s*|lyric\s*|audio\s*)?(video|audio|mv|visualizer|clip)|lyric\s*video|audio\s*only|music\s*video|hd|4k|uhd|hq|full\s*hd)\s*[\)\]]/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

function cleanMprisArtist(raw) {
  return String(raw || '')
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

/**
 * Builds an MPRIS2 + Waybar compatible JSON status snapshot.
 * Waybar custom modules & playerctl wrappers can directly consume `text`, `tooltip`,
 * `class`, `playbackStatus`, and `mprisMetadata`.
 */
function buildMprisNowPlayingPayload(snapshot = {}) {
  const title = cleanMprisTitle(snapshot.title);
  const artist = cleanMprisArtist(snapshot.artist);
  const activeLyricLine = String(snapshot.activeLyricLine || '').replace(/\s+/g, ' ').trim().slice(0, 140);
  const rawAlbum = String(snapshot.album || '').trim().slice(0, 160);
  const baseAlbum = !rawAlbum || /^(takt|klyx)$/i.test(rawAlbum) ? 'ReFourX Music' : rawAlbum;
  const album = activeLyricLine
    ? activeLyricLine.startsWith('♪')
      ? activeLyricLine
      : `♪ ${activeLyricLine}`
    : baseAlbum;
  const artworkUrl =
    typeof snapshot.artworkUrl === 'string' && /^https?:\/\//i.test(snapshot.artworkUrl)
      ? snapshot.artworkUrl.slice(0, 512)
      : '';
  const durationSec = Math.max(0, Math.round(Number(snapshot.durationSec ?? snapshot.duration) || 0));
  const positionSec = Math.max(0, Math.round(Number(snapshot.positionSec ?? snapshot.currentTime) || 0));
  const hasTrack = Boolean(title);
  const isPlaying = Boolean(snapshot.isPlaying && hasTrack);
  const playbackStatus = !hasTrack ? 'Stopped' : isPlaying ? 'Playing' : 'Paused';

  const displayText = hasTrack
    ? artist
      ? `${artist} — ${title}`
      : title
    : 'ReFourX Siaga';

  const mprisArtist = activeLyricLine
    ? [artist ? `${album} • ${artist}` : album]
    : artist
      ? [artist]
      : [];

  return {
    appId: 'id.my.ohternyatapedia.takt',
    busName: MPRIS_BUS_NAME,
    identity: MPRIS_IDENTITY,
    desktopEntry: MPRIS_DESKTOP_ENTRY,
    playbackStatus,
    isPlaying,
    title,
    artist,
    album,
    activeLyricLine,
    artworkUrl,
    durationSec,
    positionSec,
    // Waybar custom/media JSON fields
    text: displayText,
    alt: playbackStatus.toLowerCase(),
    class: playbackStatus.toLowerCase(),
    tooltip: hasTrack
      ? `${title}\n${artist || 'Artis tidak diketahui'} · ${album}`
      : 'ReFourX Music — Tidak ada lagu diputar',
    // Standard MPRIS2 Metadata dictionary keys (surfaces lyric on GNOME/KDE/Hyprland lockscreen widgets)
    mprisMetadata: {
      'mpris:trackid': `/org/mpris/MediaPlayer2/refourx/track/${encodeURIComponent(
        String(snapshot.trackId || 'active').slice(0, 64)
      )}`,
      'mpris:length': durationSec * 1_000_000,
      'mpris:artUrl': artworkUrl,
      'xesam:title': title,
      'xesam:artist': mprisArtist,
      'xesam:album': album,
    },
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Atomically writes the MPRIS/Waybar now-playing JSON file.
 */
function writeMprisStatusFile(payload, targetPath) {
  const statusFile = targetPath || path.join(resolveLinuxCacheDir(), 'now-playing.json');
  const dir = path.dirname(statusFile);
  fs.mkdirSync(dir, { recursive: true });
  const tmpFile = `${statusFile}.tmp-${process.pid}`;
  fs.writeFileSync(tmpFile, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  fs.renameSync(tmpFile, statusFile);
  return statusFile;
}

/**
 * Creates the Linux MPRIS2 D-Bus + Waybar JSON + Unix Control Socket bridge.
 * Gracefully falls back to JSON + Unix socket when optional `mpris-service` D-Bus module is absent.
 */
function createLinuxMprisBridge({ onMediaCommand, writeLog, statusPath, socketPath } = {}) {
  let mprisPlayer = null;
  let controlServer = null;
  let dbusActive = false;

  const cacheDir = resolveLinuxCacheDir();
  const resolvedStatusPath = statusPath || path.join(cacheDir, 'now-playing.json');
  const resolvedSocketPath = socketPath || path.join(cacheDir, 'control.sock');

  function dispatchCmd(cmd) {
    const clean = String(cmd || '').trim().toLowerCase();
    if (!isAllowedMediaCommand(clean)) return false;
    if (typeof onMediaCommand === 'function') {
      onMediaCommand(clean);
      return true;
    }
    return false;
  }

  function start() {
    if (process.platform !== 'linux') return { dbusActive: false, statusPath: resolvedStatusPath };

    // 1. Optional native MPRIS2 D-Bus service (when packaged with mpris-service)
    try {
      const MprisPlayer = require('mpris-service');
      mprisPlayer = MprisPlayer({
        name: 'refourx',
        identity: MPRIS_IDENTITY,
        desktopEntry: MPRIS_DESKTOP_ENTRY,
        supportedUriSchemes: ['https', 'http', 'refourx', 'takt'],
        supportedMimeTypes: ['audio/mpeg', 'audio/flac', 'audio/ogg', 'audio/wav', 'audio/mp4'],
        supportedInterfaces: ['player'],
      });
      mprisPlayer.canPlay = true;
      mprisPlayer.canPause = true;
      mprisPlayer.canGoNext = true;
      mprisPlayer.canGoPrevious = true;
      mprisPlayer.canSeek = true;
      mprisPlayer.on('playpause', () => dispatchCmd('toggle'));
      mprisPlayer.on('play', () => dispatchCmd('play'));
      mprisPlayer.on('pause', () => dispatchCmd('pause'));
      mprisPlayer.on('next', () => dispatchCmd('next'));
      mprisPlayer.on('previous', () => dispatchCmd('prev'));
      mprisPlayer.on('stop', () => dispatchCmd('stop'));
      mprisPlayer.on('seek', (deltaUs) => {
        if (typeof deltaUs === 'number' && Number.isFinite(deltaUs)) {
          dispatchCmd(deltaUs >= 0 ? 'next' : 'prev');
        }
      });
      dbusActive = true;
      writeLog?.('INFO', `MPRIS2 D-Bus registered as ${MPRIS_BUS_NAME}`);
    } catch {
      dbusActive = false;
      writeLog?.('INFO', `MPRIS2 D-Bus module unavailable; using Waybar JSON fallback at ${resolvedStatusPath}`);
    }

    // 2. Write initial idle status file for Waybar / custom Linux scripts
    try {
      writeMprisStatusFile(buildMprisNowPlayingPayload({}), resolvedStatusPath);
    } catch (err) {
      writeLog?.('WARN', `Failed writing initial MPRIS JSON: ${err.message}`);
    }

    // 3. Lightweight Unix socket for Waybar click actions (`echo toggle | nc -U ~/.cache/refourx/control.sock`)
    try {
      fs.mkdirSync(path.dirname(resolvedSocketPath), { recursive: true });
      if (fs.existsSync(resolvedSocketPath)) {
        fs.unlinkSync(resolvedSocketPath);
      }
      controlServer = net.createServer((socket) => {
        socket.setEncoding('utf8');
        let buf = '';
        socket.on('data', (chunk) => {
          buf += chunk;
          if (buf.length > 128) {
            socket.destroy();
            return;
          }
          const lines = buf.split(/\r?\n/);
          buf = lines.pop() || '';
          for (const line of lines) {
            dispatchCmd(line);
          }
        });
        socket.on('end', () => {
          if (buf.trim()) dispatchCmd(buf);
        });
      });
      controlServer.on('error', () => {
        // Non-fatal on restricted sandboxes
      });
      controlServer.listen(resolvedSocketPath);
    } catch {
      // Non-fatal if socket cannot be bound
    }

    return { dbusActive, statusPath: resolvedStatusPath, socketPath: resolvedSocketPath };
  }

  function updateNowPlaying(snapshot) {
    const payload = buildMprisNowPlayingPayload(snapshot);
    if (process.platform === 'linux') {
      try {
        writeMprisStatusFile(payload, resolvedStatusPath);
      } catch {
        // Never disrupt playback on filesystem errors
      }
      if (mprisPlayer && dbusActive) {
        try {
          mprisPlayer.playbackStatus = payload.playbackStatus;
          mprisPlayer.metadata = payload.mprisMetadata;
        } catch {
          // Ignore D-Bus transient errors
        }
      }
    }
    return payload;
  }

  function stop() {
    if (controlServer) {
      try {
        controlServer.close();
      } catch {
        // Ignore
      }
      controlServer = null;
    }
    try {
      if (process.platform === 'linux' && fs.existsSync(resolvedSocketPath)) {
        fs.unlinkSync(resolvedSocketPath);
      }
    } catch {
      // Ignore
    }
    if (process.platform === 'linux') {
      try {
        writeMprisStatusFile(buildMprisNowPlayingPayload({}), resolvedStatusPath);
      } catch {
        // Ignore
      }
    }
  }

  return {
    start,
    updateNowPlaying,
    stop,
    getStatusInfo: () => ({
      dbusActive,
      busName: MPRIS_BUS_NAME,
      statusPath: resolvedStatusPath,
      socketPath: resolvedSocketPath,
    }),
  };
}

module.exports = {
  MPRIS_BUS_NAME,
  MPRIS_IDENTITY,
  MPRIS_DESKTOP_ENTRY,
  resolveLinuxCacheDir,
  buildMprisNowPlayingPayload,
  writeMprisStatusFile,
  createLinuxMprisBridge,
};
