import { apiUrl, mediaProxyUrl } from './api';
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
      console.warn('[TAKT] openAppSettings failed:', err);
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
      console.warn('[TAKT] requestBatteryOptimizationExemption failed:', err);
    });
  }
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

  if (artwork.length === 0) {
    pushUnique(toAbsoluteUrl('./pwa-512x512.png'), '512x512', 'image/png');
    pushUnique(toAbsoluteUrl('./pwa-192x192.png'), '192x192', 'image/png');
  }

  return artwork;
}

export function setMediaSessionMetadata(
  track: Track | null,
  localArtworkSrc?: string | null
): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    if (!track) {
      navigator.mediaSession.metadata = null;
      return;
    }

    const artwork = buildMediaSessionArtwork(track, localArtworkSrc);
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist,
      album: 'TAKT',
      artwork,
    });
  } catch {
    // Ignore unsupported platform quirks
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
