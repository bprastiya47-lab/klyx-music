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

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: {
    App?: CapacitorAppPlugin;
  };
}

declare global {
  interface Window {
    Capacitor?: CapacitorGlobal;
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

function resolveMediaSessionThumb(rawUrl: string): string {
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
): MediaImage[] {
  const artwork: MediaImage[] = [];
  const seen = new Set<string>();

  const pushUnique = (src: string, sizes: string, type?: string) => {
    if (!src || seen.has(src)) return;
    seen.add(src);
    artwork.push(type ? { src, sizes, type } : { src, sizes });
  };

  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  const hdThumb = track.artworkHdUrl ? resolveMediaSessionThumb(track.artworkHdUrl) : '';
  const stdThumb = track.artworkUrl ? resolveMediaSessionThumb(track.artworkUrl) : '';

  if (isOffline && localArtworkSrc) {
    pushUnique(localArtworkSrc, '512x512');
    pushUnique(localArtworkSrc, '192x192');
  }

  if (hdThumb) {
    pushUnique(hdThumb, '512x512');
  }
  if (stdThumb) {
    pushUnique(stdThumb, hdThumb ? '256x256' : '512x512');
    pushUnique(stdThumb, '192x192');
    pushUnique(stdThumb, '96x96');
  }

  if (!isOffline && localArtworkSrc) {
    pushUnique(localArtworkSrc, '512x512');
  }

  // Fallback to TAKT app icons only when track has no thumbnail (e.g. built-in studio tracks)
  if (artwork.length === 0) {
    pushUnique(toAbsoluteUrl('./pwa-192x192.png'), '192x192', 'image/png');
    pushUnique(toAbsoluteUrl('./pwa-512x512.png'), '512x512', 'image/png');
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
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  const ms = navigator.mediaSession;
  if (typeof ms.setPositionState !== 'function') return;

  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return;

  const safePosition = Number.isFinite(positionSeconds)
    ? Math.max(0, Math.min(positionSeconds, durationSeconds))
    : 0;
  const safeRate = Number.isFinite(playbackRate) && playbackRate > 0 ? playbackRate : 1;

  try {
    ms.setPositionState({
      duration: durationSeconds,
      playbackRate: safeRate,
      position: safePosition,
    });
  } catch {
    // Ignore invalid position state errors on partial browser implementations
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
 * Coordinates OS/App lifecycle events across Web, PWA, Capacitor (Android/iOS), and Electron:
 * - Background/Foreground (`appStateChange` & `visibilitychange`): keeps background playback
 *   controllable via OS notifications and resyncs state on return.
 * - Termination (`beforeunload`, non-persisted `pagehide`, `unload`): cleanly halts playback
 *   and clears MediaSession so audio never leaks uncontrolled after the window closes.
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

  const emitTerminateOnce = () => {
    if (terminated) return;
    terminated = true;
    callbacks.onTerminate();
  };

  const handleVisibilityChange = () => {
    emitActiveState(document.visibilityState === 'visible');
  };

  const handleBeforeUnload = () => {
    emitTerminateOnce();
  };

  const handlePageHide = (event: PageTransitionEvent) => {
    if (event.persisted) {
      // Entered BFCache rather than full destruction
      emitActiveState(false);
      return;
    }
    emitTerminateOnce();
  };

  const handleUnload = () => {
    emitTerminateOnce();
  };

  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('beforeunload', handleBeforeUnload);
  window.addEventListener('pagehide', handlePageHide);
  window.addEventListener('unload', handleUnload);

  // Native Capacitor App plugin listener (`appStateChange`) for Android APK & iOS IPA
  const capApp = window.Capacitor?.Plugins?.App;
  if (capApp && typeof capApp.addListener === 'function') {
    try {
      const maybeHandle = capApp.addListener('appStateChange', (state) => {
        if (state && typeof state.isActive === 'boolean') {
          emitActiveState(state.isActive);
        }
      });

      if (maybeHandle && typeof (maybeHandle as Promise<CapacitorPluginListenerHandle>).then === 'function') {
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
    window.removeEventListener('beforeunload', handleBeforeUnload);
    window.removeEventListener('pagehide', handlePageHide);
    window.removeEventListener('unload', handleUnload);
    try {
      capAppStateHandle?.remove?.();
    } catch {
      // Ignore
    }
    capAppStateHandle = null;
  };
}
