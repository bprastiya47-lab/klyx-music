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
  };
}

interface TaktAndroidMediaBridge {
  syncState?: (title: string, artist: string, coverUrl: string, playing: boolean) => void;
  syncTiming?: (positionMs: number, durationMs: number) => void;
  hasNotificationPermission?: () => boolean;
  requestNotificationPermission?: () => void;
  requestMicPermission?: () => void;
  openAppSettings?: () => void;
  isIgnoringBatteryOptimizations?: () => boolean;
  requestBatteryOptimizationExemption?: () => void;
}

declare global {
  interface Window {
    Capacitor?: CapacitorWindowBridge;
    TaktAndroidMedia?: TaktAndroidMediaBridge;
    __taktNativeMediaCmd?: (cmd: string) => void;
    __taktPermissionResult?: (kind: string, granted: boolean, permanentlyDenied?: boolean) => void;
  }
}

export interface AndroidMediaCommandCallbacks {
  onPrev: () => void;
  onNext: () => void;
  onToggle: () => void;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onSeekTo?: (seconds: number) => void;
  onDuck?: () => void;
  onUnduck?: () => void;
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

function resolveAndroidCoverUrl(track: Track): string {
  const raw = track.artworkHdUrl || track.artworkUrl || '';
  if (!raw) return '';
  if (/^(blob:|data:)/i.test(raw)) return '';
  const resolved = raw.startsWith('/api/') ? apiUrl(raw) : mediaProxyUrl(raw);
  const abs = toAbsoluteUrl(resolved);
  return /^https?:\/\//i.test(abs) ? abs : '';
}

/**
 * Pushes current track metadata & playback state to Android's native TaktAudioService
 * via the WebView JavascriptInterface (`window.TaktAndroidMedia.syncState`).
 */
export function syncAndroidNativeMedia(track: Track | null, isPlaying: boolean): void {
  if (typeof window === 'undefined') return;
  const bridge = window.TaktAndroidMedia;
  if (!bridge || typeof bridge.syncState !== 'function') return;

  try {
    const title = track?.title || 'TAKT Music';
    const artist = track?.artist || 'Unknown Artist';
    const coverUrl = track ? resolveAndroidCoverUrl(track) : '';
    bridge.syncState(title, artist, coverUrl, Boolean(isPlaying));
  } catch {
    // Ignore native WebView bridge errors
  }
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

let hasWarnedMissingSyncTiming = false;

export function resetMissingSyncTimingWarningForTest(): void {
  hasWarnedMissingSyncTiming = false;
}

export function syncAndroidNativeTiming(positionSeconds: number, durationSeconds: number): void {
  if (typeof window === 'undefined') return;
  const bridge = window.TaktAndroidMedia;
  if (!bridge) return;
  if (typeof bridge.syncTiming !== 'function') {
    if (!hasWarnedMissingSyncTiming) {
      hasWarnedMissingSyncTiming = true;
      console.warn(
        '[TAKT] window.TaktAndroidMedia terdeteksi tetapi method syncTiming(positionMs, durationMs) belum tersedia di APK native.'
      );
    }
    return;
  }

  const hasValidDur = isValidDuration(durationSeconds);
  const safePos = clampPlaybackPosition(positionSeconds, hasValidDur ? durationSeconds : 0);
  const posMs = Math.round(safePos * 1000);
  const durMs = hasValidDur ? Math.round(durationSeconds * 1000) : -1;

  try {
    bridge.syncTiming(posMs, durMs);
  } catch {
    // Ignore native WebView bridge errors
  }
}

/**
 * Registers the global `window.__taktNativeMediaCmd` receiver invoked by Android's
 * `MainActivity.sendMediaCommand` when the user taps Previous, Play/Pause, Next, Seek, or Stop
 * in the native media notification or lock screen.
 * `seek:<posMs>` receives milliseconds from Android MediaSessionCompat.Callback.onSeekTo(long posMs).
 */
export function registerAndroidMediaCommandBridge(
  callbacks: AndroidMediaCommandCallbacks
): () => void {
  if (typeof window === 'undefined') return () => {};

  const handler = (cmd: string) => {
    if (cmd.startsWith('seek:')) {
      const posMs = Number.parseFloat(cmd.slice(5));
      if (Number.isFinite(posMs) && posMs >= 0) {
        callbacks.onSeekTo?.(posMs / 1000);
      }
      return;
    }

    switch (cmd) {
      case 'prev':
        callbacks.onPrev();
        break;
      case 'next':
        callbacks.onNext();
        break;
      case 'toggle':
        callbacks.onToggle();
        break;
      case 'play':
        callbacks.onPlay();
        break;
      case 'pause':
        callbacks.onPause();
        break;
      case 'stop':
        callbacks.onStop();
        break;
      case 'duck':
        callbacks.onDuck?.();
        break;
      case 'unduck':
        callbacks.onUnduck?.();
        break;
      default:
        break;
    }
  };

  window.__taktNativeMediaCmd = handler;

  return () => {
    if (window.__taktNativeMediaCmd === handler) {
      delete window.__taktNativeMediaCmd;
    }
  };
}

// --- Android Runtime Permission Bridge (POST_NOTIFICATIONS, RECORD_AUDIO, Battery Exemption) ---

type PermissionResultListener = (
  kind: string,
  granted: boolean,
  permanentlyDenied: boolean
) => void;

const permissionListeners = new Set<PermissionResultListener>();

function ensureGlobalPermissionReceiver(): void {
  if (typeof window === 'undefined') return;
  if (!window.__taktPermissionResult) {
    window.__taktPermissionResult = (
      kind: string,
      granted: boolean,
      permanentlyDenied = false
    ) => {
      for (const listener of Array.from(permissionListeners)) {
        try {
          listener(kind, Boolean(granted), Boolean(permanentlyDenied));
        } catch {
          // Ignore individual listener errors
        }
      }
    };
  }
}

export function isAndroidNativeBridgeAvailable(): boolean {
  return typeof window !== 'undefined' && Boolean(window.TaktAndroidMedia);
}

export function hasAndroidNotificationPermission(): boolean {
  if (typeof window === 'undefined') return true;
  const bridge = window.TaktAndroidMedia;
  if (!bridge || typeof bridge.hasNotificationPermission !== 'function') return true;
  try {
    return Boolean(bridge.hasNotificationPermission());
  } catch {
    return true;
  }
}

export function subscribeAndroidPermissionResult(
  listener: PermissionResultListener
): () => void {
  ensureGlobalPermissionReceiver();
  permissionListeners.add(listener);
  return () => {
    permissionListeners.delete(listener);
  };
}

export function requestAndroidPermission(
  kind: 'mic' | 'notifications',
  timeoutMs = 20_000
): Promise<{ granted: boolean; permanentlyDenied: boolean }> {
  if (typeof window === 'undefined') {
    return Promise.resolve({ granted: true, permanentlyDenied: false });
  }
  const bridge = window.TaktAndroidMedia;
  const fn =
    kind === 'mic'
      ? bridge?.requestMicPermission
      : bridge?.requestNotificationPermission;

  if (!bridge || typeof fn !== 'function') {
    return Promise.resolve({ granted: true, permanentlyDenied: false });
  }

  ensureGlobalPermissionReceiver();

  return new Promise((resolve) => {
    let settled = false;
    const finish = (granted: boolean, permanentlyDenied: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      permissionListeners.delete(onResult);
      resolve({ granted, permanentlyDenied });
    };

    const onResult: PermissionResultListener = (resKind, granted, permanentlyDenied) => {
      if (resKind === kind) {
        finish(granted, permanentlyDenied);
      }
    };

    permissionListeners.add(onResult);
    const timer = window.setTimeout(() => {
      finish(false, false);
    }, timeoutMs);

    try {
      fn.call(bridge);
    } catch {
      finish(false, false);
    }
  });
}

export function openAndroidAppSettings(): void {
  if (typeof window === 'undefined') return;
  try {
    window.TaktAndroidMedia?.openAppSettings?.();
  } catch {
    // Ignore
  }
}

export function isIgnoringAndroidBatteryOptimizations(): boolean {
  if (typeof window === 'undefined') return true;
  const bridge = window.TaktAndroidMedia;
  if (!bridge || typeof bridge.isIgnoringBatteryOptimizations !== 'function') return true;
  try {
    return Boolean(bridge.isIgnoringBatteryOptimizations());
  } catch {
    return true;
  }
}

export function requestAndroidBatteryOptimizationExemption(): void {
  if (typeof window === 'undefined') return;
  try {
    window.TaktAndroidMedia?.requestBatteryOptimizationExemption?.();
  } catch {
    // Ignore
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

  // Fallback to TAKT app icons only when track has no cover thumbnail (e.g. built-in studio tracks)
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

  // Always push timing to Android native TaktAudioService (sends durationMs = -1 when unknown)
  syncAndroidNativeTiming(safePosition, hasValidDur ? durationSeconds : -1);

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
 * Coordinates OS/App lifecycle events across Android/iOS WebView, PWA, Web, and Electron:
 * - Background (`visibilitychange`, `pagehide`, `blur`, Capacitor `appStateChange` with `isActive: false`):
 *   NEVER pauses or destroys audio — keeps playback alive in the background controlled via OS notification.
 * - Foreground (`visibilitychange` visible, `focus`, Capacitor `appStateChange` with `isActive: true`):
 *   Reconciles UI state with any lock-screen or notification bar controls.
 * - Destruction (`beforeunload` ONLY):
 *   Cleanly stops and releases all audio channels and clears the OS MediaSession.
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
    // Never pause/destroy audio on visibilitychange — only notify background/foreground sync
    emitActiveState(document.visibilityState === 'visible');
  };

  const handlePageHide = () => {
    // On Android/iOS WebView, pressing Home or switching apps fires `pagehide`.
    // Never pause or kill audio here — keep background playback running smoothly.
    emitActiveState(false);
  };

  const handleBlur = () => {
    // Never pause or kill audio on window blur — only sync MediaSession state cleanly.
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

  // Optional Capacitor global App plugin listener (`appStateChange`) — zero npm package dependency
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
