import { apiUrl, mediaProxyUrl } from './api';
import { diagLog } from './diag';
import type { Track } from '../types/music';

interface CapacitorPluginListenerHandle {
  remove: () => Promise<void> | void;
}

interface CapacitorAppPlugin {
  addListener?: (
    eventName: 'appStateChange' | 'pause' | 'resume',
    listenerFunc: (state: { isActive: boolean }) => void
  ) => Promise<CapacitorPluginListenerHandle> | CapacitorPluginListenerHandle;
}

interface CapacitorWindowBridge {
  isNativePlatform?: () => boolean;
  Plugins?: {
    App?: CapacitorAppPlugin;
    TaktPlayer?: {
      openAppSettings?: () => Promise<void>;
      isIgnoringBatteryOptimizations?: () => Promise<{ ignoring: boolean }>;
      requestBatteryOptimizationExemption?: () => Promise<void>;
    };
  };
}

declare global {
  interface Window {
    Capacitor?: CapacitorWindowBridge;
  }
}

export interface MediaSessionActionCallbacks {
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onPreviousTrack: () => void;
  onNextTrack: () => void;
  onSeekTo: (seconds: number) => void;
  onSeekOffset: (deltaSeconds: number) => void;
}

export interface AudioLifecycleCallbacks {
  onBackground: () => void;
  onForeground: () => void;
  onTerminate: () => void;
}

const SUPPORTED_ACTIONS: MediaSessionAction[] = [
  'play',
  'pause',
  'stop',
  'previoustrack',
  'nexttrack',
  'seekto',
  'seekbackward',
  'seekforward',
];

function toAbsoluteUrl(url: string): string {
  if (!url) return '';
  if (/^(https?:|blob:|data:)/i.test(url)) return url;
  if (typeof window !== 'undefined' && window.location?.href) {
    try {
      return new URL(url, window.location.href).href;
    } catch {
      return url;
    }
  }
  return url;
}

function resolveCoverUrl(rawUrl: string): string {
  if (!rawUrl) return '';
  if (/^(blob:|data:)/i.test(rawUrl)) return rawUrl;
  if (rawUrl.startsWith('/api/')) {
    return toAbsoluteUrl(apiUrl(rawUrl));
  }
  return toAbsoluteUrl(mediaProxyUrl(rawUrl));
}

export interface LiveDurationCandidates {
  audioDuration?: number | null;
  youtubeDuration?: number | null;
  resolvedDuration?: number | null;
}

function isValidDuration(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/**
 * Single authoritative duration resolver with strict priority:
 * audio.duration -> ytPlayer.getDuration() -> resolved.resolvedDuration -> track.duration -> 0 (unknown).
 */
export function getBestDuration(
  track: Pick<Track, 'duration'> | null | undefined,
  liveDuration?: number | LiveDurationCandidates | null
): number {
  if (typeof liveDuration === 'number') {
    if (isValidDuration(liveDuration)) return liveDuration;
  } else if (liveDuration && typeof liveDuration === 'object') {
    if (isValidDuration(liveDuration.audioDuration)) return liveDuration.audioDuration;
    if (isValidDuration(liveDuration.youtubeDuration)) return liveDuration.youtubeDuration;
    if (isValidDuration(liveDuration.resolvedDuration)) return liveDuration.resolvedDuration;
  }
  if (isValidDuration(track?.duration)) return track.duration;
  return 0;
}

/**
 * Clamps playback position (seconds) cleanly to [0, duration] when duration is known, or [0, +inf) otherwise.
 */
export function clampPlaybackPosition(positionSeconds: number, durationSeconds: number): number {
  const safePos = Number.isFinite(positionSeconds) && positionSeconds > 0 ? positionSeconds : 0;
  if (isValidDuration(durationSeconds)) {
    return Math.min(safePos, durationSeconds);
  }
  return safePos;
}

export function openAndroidAppSettings(): void {
  if (typeof window === 'undefined') return;
  if (!window.Capacitor?.isNativePlatform?.()) return;
  const plugin = window.Capacitor?.Plugins?.TaktPlayer;
  if (plugin?.openAppSettings) {
    void plugin.openAppSettings().catch((err) => {
      diagLog('mediaLifecycle', 'warn', 'OPEN_APP_SETTINGS_FAILED', err instanceof Error ? err.message : String(err));
    });
  }
}

export async function isIgnoringAndroidBatteryOptimizations(): Promise<boolean> {
  if (typeof window === 'undefined') return true;
  if (!window.Capacitor?.isNativePlatform?.()) return true;
  const plugin = window.Capacitor?.Plugins?.TaktPlayer;
  if (!plugin?.isIgnoringBatteryOptimizations) return true;
  try {
    const res = await plugin.isIgnoringBatteryOptimizations();
    return Boolean(res?.ignoring);
  } catch {
    return true;
  }
}

export function requestAndroidBatteryOptimizationExemption(): void {
  if (typeof window === 'undefined') return;
  if (!window.Capacitor?.isNativePlatform?.()) return;
  const plugin = window.Capacitor?.Plugins?.TaktPlayer;
  if (plugin?.requestBatteryOptimizationExemption) {
    void plugin.requestBatteryOptimizationExemption().catch((err) => {
      diagLog('mediaLifecycle', 'warn', 'BATTERY_EXEMPTION_FAILED', err instanceof Error ? err.message : String(err));
    });
  }
}

const MEDIA_TITLE_JUNK_RE =
  /\s*[\(\[\{]\s*(?:official\s+(?:music\s+|lyric\s+|audio\s+|visualizer\s+)?(?:video|audio|mv|m\/v|lyric\s*video|visualizer)|music\s+video|lyric\s+video|lyrics?|audio\s+only|official|hd|4k|uhd|hq|full\s+hd|1080p|720p|mv|m\/v|visualizer|clip\s+officiel|video\s+oficial)\s*[\)\]\}]\s*/gi;

const MEDIA_TITLE_TRAILING_JUNK_RE =
  /\s*(?:\||\/\/|—|–|-)\s*(?:official\s+(?:music\s+|lyric\s+|audio\s+)?(?:video|audio|mv|visualizer)|lyrics?\s*video|official\s+mv|hd|4k)\s*$/i;

const MEDIA_ARTIST_SUFFIX_RE = /\s*(?:-\s*topic|vevo|official\s+channel)\s*$/i;

export function cleanMediaDisplayTitle(rawTitle: string): string {
  const input = String(rawTitle || '').trim();
  if (!input) return 'ReFourX Music';
  let cleaned = input
    .replace(MEDIA_TITLE_JUNK_RE, ' ')
    .replace(MEDIA_TITLE_TRAILING_JUNK_RE, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-–—|:]+|[\s\-–—|:]+$/g, '')
    .trim();
  if (!cleaned) cleaned = input;
  return cleaned;
}

export function cleanMediaDisplayArtist(rawArtist: string): string {
  const input = String(rawArtist || '').trim();
  if (!input) return 'ReFourX';
  const cleaned = input
    .replace(MEDIA_ARTIST_SUFFIX_RE, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned || input;
}

export function resolveCleanAlbumLabel(track: Track): string {
  const rawAlbum = typeof track.album === 'string' ? track.album.trim() : '';
  if (!rawAlbum || /^(takt|klyx|unknown album|single)$/i.test(rawAlbum)) {
    return 'ReFourX';
  }
  return rawAlbum;
}

let lastEmittedLyricSignature: string | null = null;
let lastMetadataTrackId: string | null = null;

export function resetMediaSessionLyricCache(): void {
  lastEmittedLyricSignature = null;
  lastMetadataTrackId = null;
}

export function buildMediaSessionArtwork(
  track: Track,
  localArtworkSrc?: string | null
): MediaImage[] {
  const artwork: MediaImage[] = [];
  const seen = new Set<string>();

  const pushUnique = (src: string, sizes: string, type: string) => {
    if (!src || seen.has(src)) return;
    seen.add(src);
    artwork.push({ src, sizes, type });
  };

  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  const hdCover = track.artworkHdUrl ? resolveCoverUrl(track.artworkHdUrl) : '';
  const stdCover = track.artworkUrl ? resolveCoverUrl(track.artworkUrl) : '';
  const primaryCover = hdCover || stdCover;

  if (isOffline && localArtworkSrc) {
    pushUnique(localArtworkSrc, '512x512', 'image/jpeg');
  }

  if (primaryCover) {
    pushUnique(primaryCover, '512x512', 'image/jpeg');
  }
  if (stdCover && stdCover !== primaryCover) {
    pushUnique(stdCover, '256x256', 'image/jpeg');
  }

  if (!isOffline && localArtworkSrc) {
    pushUnique(localArtworkSrc, '512x512', 'image/jpeg');
  }

  // Always append local brand PNG fallbacks so OS lockscreens gracefully recover if remote cover fails
  pushUnique(toAbsoluteUrl('./pwa-512x512.png'), '512x512', 'image/png');
  pushUnique(toAbsoluteUrl('./pwa-192x192.png'), '192x192', 'image/png');

  return artwork;
}

export function setMediaSessionMetadata(
  track: Track | null,
  localArtworkSrc?: string | null
): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    if (!track) {
      lastMetadataTrackId = null;
      lastEmittedLyricSignature = null;
      navigator.mediaSession.metadata = null;
      return;
    }

    const title = cleanMediaDisplayTitle(track.title);
    const artist = cleanMediaDisplayArtist(track.artist);
    const album = resolveCleanAlbumLabel(track);
    const artwork = buildMediaSessionArtwork(track, localArtworkSrc);

    lastMetadataTrackId = track.id;
    lastEmittedLyricSignature = `${track.id}::${album}`;

    navigator.mediaSession.metadata = new MediaMetadata({
      title,
      artist,
      album,
      artwork,
    });
  } catch {
    // Ignore unsupported platform quirks
  }
}

export interface UpdateMediaSessionLyricOptions {
  enabled?: boolean;
}

/**
 * Event-driven lockscreen lyric updater for Web/PWA/Windows SMTC/Linux MPRIS2.
 * Mutates MediaSession metadata ONLY when the formatted lyric line (or enabled state) actually changes.
 */
export function updateMediaSessionLyricLine(
  track: Track | null,
  activeLyricLine: string | null | undefined,
  localArtworkSrc?: string | null,
  options?: UpdateMediaSessionLyricOptions
): boolean {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return false;
  if (!track) {
    if (lastEmittedLyricSignature !== null) {
      lastEmittedLyricSignature = null;
      lastMetadataTrackId = null;
    }
    return false;
  }

  const enabled = options?.enabled !== false;
  const cleanedLine = enabled
    ? String(activeLyricLine || '')
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim()
        .slice(0, 140)
    : '';

  const fallbackAlbum = resolveCleanAlbumLabel(track);
  const baseArtist = cleanMediaDisplayArtist(track.artist);
  const nextArtist = cleanedLine ? `♪ ${cleanedLine} • ${baseArtist}` : baseArtist;
  const nextAlbum = cleanedLine ? `♪ ${cleanedLine}` : fallbackAlbum;
  const signature = `${track.id}::${nextArtist}::${nextAlbum}`;

  if (lastMetadataTrackId === track.id && lastEmittedLyricSignature === signature) {
    return false;
  }

  try {
    const title = cleanMediaDisplayTitle(track.title);
    const artwork = buildMediaSessionArtwork(track, localArtworkSrc);

    lastMetadataTrackId = track.id;
    lastEmittedLyricSignature = signature;

    navigator.mediaSession.metadata = new MediaMetadata({
      title,
      artist: nextArtist,
      album: nextAlbum,
      artwork,
    });
    return true;
  } catch {
    return false;
  }
}

export function setMediaSessionPlaybackState(state: MediaSessionPlaybackState): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.playbackState = state;
  } catch {
    // Ignore
  }
}

export function updateMediaSessionPositionState(
  positionSeconds: number,
  durationSeconds: number,
  playbackRate = 1
): void {
  const hasValidDur = isValidDuration(durationSeconds);
  const safePosition = clampPlaybackPosition(positionSeconds, hasValidDur ? durationSeconds : 0);
  const safeRate = Number.isFinite(playbackRate) && playbackRate > 0 ? playbackRate : 1;

  if (!hasValidDur) return;
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  const ms = navigator.mediaSession;
  if (typeof ms.setPositionState !== 'function') return;

  try {
    ms.setPositionState({
      duration: durationSeconds,
      playbackRate: safeRate,
      position: safePosition,
    });
  } catch {
    // Ignore partial browser support errors
  }
}

export function registerMediaSessionHandlers(
  callbacks: MediaSessionActionCallbacks
): () => void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
    return () => {};
  }

  const ms = navigator.mediaSession;
  const safeSet = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
    try {
      ms.setActionHandler(action, handler);
    } catch {
      // Action unsupported on this OS/browser
    }
  };

  safeSet('play', () => callbacks.onPlay());
  safeSet('pause', () => callbacks.onPause());
  safeSet('stop', () => callbacks.onStop());
  safeSet('previoustrack', () => callbacks.onPreviousTrack());
  safeSet('nexttrack', () => callbacks.onNextTrack());
  safeSet('seekto', (details) => {
    if (typeof details.seekTime === 'number' && Number.isFinite(details.seekTime)) {
      callbacks.onSeekTo(details.seekTime);
    }
  });
  safeSet('seekbackward', (details) => {
    const offset =
      typeof details.seekOffset === 'number' && details.seekOffset > 0 ? details.seekOffset : 10;
    callbacks.onSeekOffset(-offset);
  });
  safeSet('seekforward', (details) => {
    const offset =
      typeof details.seekOffset === 'number' && details.seekOffset > 0 ? details.seekOffset : 10;
    callbacks.onSeekOffset(offset);
  });

  return () => {
    for (const action of SUPPORTED_ACTIONS) {
      safeSet(action, null);
    }
  };
}

export function clearMediaSession(): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  const ms = navigator.mediaSession;
  try {
    ms.playbackState = 'none';
    ms.metadata = null;
    if (typeof ms.setPositionState === 'function') {
      ms.setPositionState();
    }
  } catch {
    // Ignore
  }
  for (const action of SUPPORTED_ACTIONS) {
    try {
      ms.setActionHandler(action, null);
    } catch {
      // Ignore
    }
  }
}

/**
 * Coordinates OS/App lifecycle events across Android/iOS WebView, PWA, Web, and Electron.
 */
export function subscribeAudioLifecycle(callbacks: AudioLifecycleCallbacks): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  let disposed = false;
  let terminated = false;
  let lastActiveState: boolean | null = document.visibilityState === 'visible';
  let capAppStateHandle: CapacitorPluginListenerHandle | null = null;

  const emitActiveState = (isActive: boolean) => {
    if (disposed || terminated) return;
    if (lastActiveState === isActive) return;
    lastActiveState = isActive;
    if (isActive) {
      callbacks.onForeground();
    } else {
      callbacks.onBackground();
    }
  };

  const handleVisibilityChange = () => {
    emitActiveState(document.visibilityState === 'visible');
  };

  const handlePageHide = () => {
    emitActiveState(false);
  };

  const handleBlur = () => {
    if (document.visibilityState === 'hidden') {
      emitActiveState(false);
    }
  };

  const handleBeforeUnload = () => {
    if (terminated) return;
    terminated = true;
    callbacks.onTerminate();
  };

  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('pagehide', handlePageHide);
  window.addEventListener('blur', handleBlur);
  window.addEventListener('beforeunload', handleBeforeUnload);

  const capApp = window.Capacitor?.Plugins?.App;
  if (capApp && typeof capApp.addListener === 'function') {
    try {
      const maybeHandle = capApp.addListener('appStateChange', (state) => {
        if (state && typeof state.isActive === 'boolean') {
          emitActiveState(state.isActive);
        }
      });

      if (
        maybeHandle &&
        typeof (maybeHandle as Promise<CapacitorPluginListenerHandle>).then === 'function'
      ) {
        (maybeHandle as Promise<CapacitorPluginListenerHandle>)
          .then((resolved) => {
            if (disposed) {
              resolved?.remove?.();
            } else {
              capAppStateHandle = resolved;
            }
          })
          .catch(() => {});
      } else if (maybeHandle) {
        capAppStateHandle = maybeHandle as CapacitorPluginListenerHandle;
      }
    } catch {
      // Capacitor App plugin unavailable
    }
  }

  return () => {
    disposed = true;
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('pagehide', handlePageHide);
    window.removeEventListener('blur', handleBlur);
    window.removeEventListener('beforeunload', handleBeforeUnload);
    try {
      capAppStateHandle?.remove?.();
    } catch {
      // Ignore
    }
    capAppStateHandle = null;
  };
}
