import { Capacitor } from '@capacitor/core';
import {
  MediaSession as CapgoMediaSession,
  type MediaImage as CapgoMediaImage,
  type MediaSessionAction as CapgoMediaSessionAction,
  type MediaSessionPlaybackState as CapgoPlaybackState,
} from '@capgo/capacitor-media-session';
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

const SUPPORTED_ACTIONS: CapgoMediaSessionAction[] = [
  'play',
  'pause',
  'stop',
  'previoustrack',
  'nexttrack',
  'seekto',
  'seekbackward',
  'seekforward',
];

function shouldUseCapgoNativeMediaSession(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('MediaSession');
  } catch {
    return false;
  }
}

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

export function buildMediaSessionArtwork(
  track: Track,
  localArtworkSrc?: string | null
): CapgoMediaImage[] {
  const artwork: CapgoMediaImage[] = [];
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

function setBrowserMediaSessionMetadata(
  track: Track | null,
  artwork: CapgoMediaImage[]
): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    if (!track) {
      navigator.mediaSession.metadata = null;
      return;
    }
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

export function setMediaSessionMetadata(
  track: Track | null,
  localArtworkSrc?: string | null
): void {
  const artwork = track ? buildMediaSessionArtwork(track, localArtworkSrc) : [];

  if (shouldUseCapgoNativeMediaSession()) {
    if (!track) {
      CapgoMediaSession.setMetadata({
        title: '',
        artist: '',
        album: 'TAKT',
        artwork: [],
      }).catch(() => {});
      return;
    }

    CapgoMediaSession.setMetadata({
      title: track.title,
      artist: track.artist,
      album: 'TAKT',
      artwork,
    }).catch(() => {
      setBrowserMediaSessionMetadata(track, artwork);
    });
    return;
  }

  setBrowserMediaSessionMetadata(track, artwork);
}

function setBrowserPlaybackState(state: CapgoPlaybackState): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.playbackState = state;
  } catch {
    // Ignore
  }
}

export function setMediaSessionPlaybackState(state: CapgoPlaybackState): void {
  if (shouldUseCapgoNativeMediaSession()) {
    CapgoMediaSession.setPlaybackState({ playbackState: state }).catch(() => {
      setBrowserPlaybackState(state);
    });
    return;
  }

  setBrowserPlaybackState(state);
}

function setBrowserPositionState(
  duration: number,
  playbackRate: number,
  position: number
): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  const ms = navigator.mediaSession;
  if (typeof ms.setPositionState !== 'function') return;
  try {
    ms.setPositionState({ duration, playbackRate, position });
  } catch {
    // Ignore partial browser support errors
  }
}

export function updateMediaSessionPositionState(
  positionSeconds: number,
  durationSeconds: number,
  playbackRate = 1
): void {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return;

  const safePosition = Number.isFinite(positionSeconds)
    ? Math.max(0, Math.min(positionSeconds, durationSeconds))
    : 0;
  const safeRate = Number.isFinite(playbackRate) && playbackRate > 0 ? playbackRate : 1;

  if (shouldUseCapgoNativeMediaSession()) {
    CapgoMediaSession.setPositionState({
      duration: durationSeconds,
      playbackRate: safeRate,
      position: safePosition,
    }).catch(() => {
      setBrowserPositionState(durationSeconds, safeRate, safePosition);
    });
    return;
  }

  setBrowserPositionState(durationSeconds, safeRate, safePosition);
}

function registerBrowserActionHandlers(callbacks: MediaSessionActionCallbacks): () => void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
    return () => {};
  }

  const ms = navigator.mediaSession;
  const safeSet = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
    try {
      ms.setActionHandler(action, handler);
    } catch {
      // Action unsupported on this browser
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

export function registerMediaSessionHandlers(
  callbacks: MediaSessionActionCallbacks
): () => void {
  if (shouldUseCapgoNativeMediaSession()) {
    const safeNativeSet = (
      action: CapgoMediaSessionAction,
      handler: ((details: { action: CapgoMediaSessionAction; seekTime?: number | null }) => void) | null
    ) => {
      CapgoMediaSession.setActionHandler({ action }, handler).catch(() => {});
    };

    safeNativeSet('play', () => callbacks.onPlay());
    safeNativeSet('pause', () => callbacks.onPause());
    safeNativeSet('stop', () => callbacks.onStop());
    safeNativeSet('previoustrack', () => callbacks.onPreviousTrack());
    safeNativeSet('nexttrack', () => callbacks.onNextTrack());
    safeNativeSet('seekto', (details) => {
      if (typeof details?.seekTime === 'number' && Number.isFinite(details.seekTime)) {
        callbacks.onSeekTo(details.seekTime);
      }
    });
    safeNativeSet('seekbackward', () => callbacks.onSeekOffset(-10));
    safeNativeSet('seekforward', () => callbacks.onSeekOffset(10));

    return () => {
      for (const action of SUPPORTED_ACTIONS) {
        safeNativeSet(action, null);
      }
    };
  }

  return registerBrowserActionHandlers(callbacks);
}

export function clearMediaSession(): void {
  if (shouldUseCapgoNativeMediaSession()) {
    CapgoMediaSession.setPlaybackState({ playbackState: 'none' }).catch(() => {});
    for (const action of SUPPORTED_ACTIONS) {
      CapgoMediaSession.setActionHandler({ action }, null).catch(() => {});
    }
    return;
  }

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
 * Coordinates OS/App lifecycle events across Android/iOS Capacitor, Web, PWA, and Electron:
 * - Background (`visibilitychange`, `pagehide`, Capacitor `appStateChange` with `isActive: false`):
 *   NEVER pauses or destroys audio — keeps playback alive in the background controlled via OS notification.
 * - Foreground (`visibilitychange` visible, Capacitor `appStateChange` with `isActive: true`):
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
    // On Android WebView, pressing Home or switching apps fires `pagehide` (often with persisted=false).
    // Never pause or kill audio here — keep background playback running smoothly.
    emitActiveState(false);
  };

  const handleBeforeUnload = () => {
    if (terminated) return;
    terminated = true;
    callbacks.onTerminate();
  };

  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('pagehide', handlePageHide);
  window.addEventListener('beforeunload', handleBeforeUnload);

  // Native Capacitor App plugin listener (`appStateChange`) for Android APK & iOS IPA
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
    window.removeEventListener('beforeunload', handleBeforeUnload);
    try {
      capAppStateHandle?.remove?.();
    } catch {
      // Ignore
    }
    capAppStateHandle = null;
  };
}
