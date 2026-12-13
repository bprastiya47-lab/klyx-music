import { useEffect, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { readSafeStorage, writeSafeStorage } from '../../../utils/safeStorage';

export const WIDGET_ACTION_TYPES = [
  'ACTION_PREV',
  'ACTION_PLAY_PAUSE',
  'ACTION_NEXT',
  'ACTION_LIKE',
  'ACTION_SUMMON_X',
  'ACTION_PLAY_MOOD',
] as const;

export type WidgetActionType = (typeof WIDGET_ACTION_TYPES)[number];

export type WidgetQuickMoodId = 'favorites' | 'santai' | 'fokus';

export type WidgetActionSource =
  | 'android_widget'
  | 'ios_widget'
  | 'desktop_widget'
  | 'global_shortcut'
  | 'web_preview';

export interface WidgetQuickMoodItem {
  id: WidgetQuickMoodId | 'summon_x';
  label: string;
  subtitle: string;
  query?: string;
}

export const DEFAULT_WIDGET_MOODS: readonly WidgetQuickMoodItem[] = [
  {
    id: 'favorites',
    label: 'Lagu Favorit',
    subtitle: 'Putar koleksi sukai',
  },
  {
    id: 'santai',
    label: 'Mix Santai',
    subtitle: 'Chill & akustik',
    query: 'chill acoustic indie relaxing mix',
  },
  {
    id: 'fokus',
    label: 'Mode Fokus',
    subtitle: 'Lo-fi & instrumental',
    query: 'lofi deep focus study instrumental beats',
  },
  {
    id: 'summon_x',
    label: 'Panggil Bot X',
    subtitle: 'Perintah suara instan',
  },
] as const;

export interface WidgetSnapshot {
  trackId: string | null;
  title: string;
  artist: string;
  album?: string;
  artworkUrl: string | null;
  artworkThumbnailBase64: string | null;
  isPlaying: boolean;
  isLiked: boolean;
  activeLyricLine: string;
  prevLyricLine: string;
  nextLyricLine: string;
  accentHex: string;
  auraRgb: string;
  moodPresets: readonly WidgetQuickMoodItem[];
  voiceListening: boolean;
  updatedAt: number;
}

export interface WidgetActionPayload {
  action: WidgetActionType;
  moodId?: WidgetQuickMoodId;
  source: WidgetActionSource;
  timestamp: number;
}

export interface WidgetUserPrefs {
  desktopMiniWidgetEnabled: boolean;
  desktopMiniWidgetShowLyrics: boolean;
  desktopMiniWidgetOpacity: number;
  desktopMiniWidgetCorner: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';
  syncLyricsToNativeWidgets: boolean;
}

export const WIDGET_PREFS_STORAGE_KEY = 'takt_v10_widget_prefs_v1';
export const WIDGET_SNAPSHOT_STORAGE_KEY = 'takt_v10_widget_snapshot_v1';

export const DEFAULT_WIDGET_PREFS: WidgetUserPrefs = {
  desktopMiniWidgetEnabled: false,
  desktopMiniWidgetShowLyrics: true,
  desktopMiniWidgetOpacity: 0.94,
  desktopMiniWidgetCorner: 'bottom-right',
  syncLyricsToNativeWidgets: true,
};

export const INITIAL_WIDGET_SNAPSHOT: WidgetSnapshot = {
  trackId: null,
  title: 'ReFourX Music',
  artist: 'Ketuk Putar atau panggil Bot X',
  artworkUrl: null,
  artworkThumbnailBase64: null,
  isPlaying: false,
  isLiked: false,
  activeLyricLine: 'Ucapkan "Halo X" untuk mulai memutar lagu',
  prevLyricLine: '',
  nextLyricLine: 'Lirik sinkron tampil otomatis saat lagu diputar',
  accentHex: '#C4F135',
  auraRgb: '196, 241, 53',
  moodPresets: DEFAULT_WIDGET_MOODS,
  voiceListening: false,
  updatedAt: 0,
};

const VALID_ACTION_SET = new Set<string>(WIDGET_ACTION_TYPES);
const VALID_MOOD_SET = new Set<string>(['favorites', 'santai', 'fokus']);

export function isValidWidgetAction(action: unknown): action is WidgetActionType {
  return typeof action === 'string' && VALID_ACTION_SET.has(action);
}

export function isValidWidgetMoodId(moodId: unknown): moodId is WidgetQuickMoodId {
  return typeof moodId === 'string' && VALID_MOOD_SET.has(moodId);
}

/**
 * Parses deep-link intents from Android/iOS widgets (`refourx://widget?action=...&mood=...`,
 * `klyx://widget/...`, or `takt://widget/...`) into a strictly allowlisted WidgetActionPayload.
 */
export function parseWidgetDeepLink(
  rawUrl: string,
  defaultSource: WidgetActionSource = 'android_widget'
): WidgetActionPayload | null {
  if (!rawUrl || typeof rawUrl !== 'string' || rawUrl.length > 1024) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    const scheme = parsed.protocol.replace(/:$/, '').toLowerCase();
    if (scheme !== 'refourx' && scheme !== 'klyx' && scheme !== 'takt') {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (host !== 'widget' && host !== 'voice') {
      return null;
    }
    if (host === 'voice') {
      return {
        action: 'ACTION_SUMMON_X',
        source: defaultSource,
        timestamp: Date.now(),
      };
    }
    const rawAction =
      parsed.searchParams.get('action') ||
      parsed.pathname.replace(/^\/+/, '').toUpperCase();
    if (!isValidWidgetAction(rawAction)) return null;
    const rawMood = parsed.searchParams.get('mood') || undefined;
    return {
      action: rawAction,
      moodId: isValidWidgetMoodId(rawMood) ? rawMood : undefined,
      source: defaultSource,
      timestamp: Date.now(),
    };
  } catch {
    return null;
  }
}

export interface SyncedLyricLineLike {
  time: number;
  text: string;
}

export interface ActiveLyricWindow {
  index: number;
  prevLine: string;
  activeLine: string;
  nextLine: string;
}

/**
 * Extracts the active synchronized lyric stanza window (prev / active / next) for a playback timestamp.
 * Used for event-driven stanza updates so widgets refresh ONLY when `index` advances.
 */
export function extractActiveLyricWindow(
  synced: readonly SyncedLyricLineLike[] | undefined | null,
  currentTimeSec: number,
  offsetMs = 0
): ActiveLyricWindow {
  if (!synced || synced.length === 0) {
    return { index: -1, prevLine: '', activeLine: '', nextLine: '' };
  }
  const adjustedSec = Math.max(0, currentTimeSec + offsetMs / 1000);
  let activeIdx = -1;
  for (let i = 0; i < synced.length; i++) {
    if (synced[i].time <= adjustedSec + 0.12) {
      activeIdx = i;
    } else {
      break;
    }
  }
  if (activeIdx < 0) {
    return {
      index: 0,
      prevLine: '',
      activeLine: synced[0]?.text?.trim() || '',
      nextLine: synced[1]?.text?.trim() || '',
    };
  }
  return {
    index: activeIdx,
    prevLine: activeIdx > 0 ? synced[activeIdx - 1]?.text?.trim() || '' : '',
    activeLine: synced[activeIdx]?.text?.trim() || '',
    nextLine: activeIdx + 1 < synced.length ? synced[activeIdx + 1]?.text?.trim() || '' : '',
  };
}

/**
 * Computes a deterministic signature of all visible widget fields so identical state never triggers
 * redundant SharedPreferences writes, AppWidgetManager broadcasts, or Electron IPC traffic.
 */
export function computeWidgetSnapshotSignature(
  snap: Omit<WidgetSnapshot, 'updatedAt'>
): string {
  return [
    snap.trackId || '',
    snap.title,
    snap.artist,
    snap.album || '',
    snap.artworkUrl || '',
    snap.artworkThumbnailBase64 ? `b64:${snap.artworkThumbnailBase64.length}` : '',
    snap.isPlaying ? '1' : '0',
    snap.isLiked ? '1' : '0',
    snap.activeLyricLine,
    snap.prevLyricLine,
    snap.nextLyricLine,
    snap.accentHex,
    snap.auraRgb,
    snap.voiceListening ? '1' : '0',
  ].join('|');
}

// ---------------------------------------------------------------------------
// Artwork Downscaler Cache (128x128 JPEG ~6-12KB per track, prevents Binder OOM)
// ---------------------------------------------------------------------------

const thumbnailCache = new Map<string, string | null>();
const thumbnailInFlight = new Map<string, Promise<string | null>>();

export async function downscaleArtworkToThumbnailBase64(
  artworkUrl: string | null | undefined,
  maxSizePx = 128
): Promise<string | null> {
  const cleanUrl = (artworkUrl || '').trim();
  if (!cleanUrl) return null;
  if (thumbnailCache.has(cleanUrl)) {
    return thumbnailCache.get(cleanUrl) ?? null;
  }
  const existingFlight = thumbnailInFlight.get(cleanUrl);
  if (existingFlight) return existingFlight;

  if (typeof window === 'undefined' || typeof document === 'undefined' || typeof Image === 'undefined') {
    return null;
  }

  const job = new Promise<string | null>((resolve) => {
    let settled = false;
    const finish = (result: string | null) => {
      if (settled) return;
      settled = true;
      if (thumbnailCache.size > 40) {
        const oldest = thumbnailCache.keys().next().value;
        if (oldest) thumbnailCache.delete(oldest);
      }
      thumbnailCache.set(cleanUrl, result);
      thumbnailInFlight.delete(cleanUrl);
      resolve(result);
    };

    const timer = window.setTimeout(() => finish(null), 3500);
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.referrerPolicy = 'no-referrer';
      img.onload = () => {
        window.clearTimeout(timer);
        try {
          const canvas = document.createElement('canvas');
          const size = Math.max(48, Math.min(192, maxSizePx));
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            finish(null);
            return;
          }
          const srcW = img.naturalWidth || img.width || size;
          const srcH = img.naturalHeight || img.height || size;
          const crop = Math.min(srcW, srcH);
          const sx = (srcW - crop) / 2;
          const sy = (srcH - crop) / 2;
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, sx, sy, crop, crop, 0, 0, size, size);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
          const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : null;
          // Keep well under Android RemoteViews Binder safety ceiling (< 45 KB)
          finish(base64 && base64.length <= 45_000 ? base64 : null);
        } catch {
          finish(null);
        }
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        finish(null);
      };
      img.src = cleanUrl;
    } catch {
      window.clearTimeout(timer);
      finish(null);
    }
  });

  thumbnailInFlight.set(cleanUrl, job);
  return job;
}

// ---------------------------------------------------------------------------
// Native Capacitor & Electron Bridge Interfaces
// ---------------------------------------------------------------------------

interface NativeWidgetPluginLike {
  updateWidgetState?: (payload: Record<string, unknown>) => Promise<{ ok?: boolean }>;
  consumePendingWidgetAction?: () => Promise<{
    hasAction?: boolean;
    action?: string;
    moodId?: string;
  }>;
  addListener?: (
    eventName: string,
    listenerFunc: (data: { action?: string; moodId?: string; source?: string }) => void
  ) => Promise<{ remove: () => Promise<void> }>;
}

const AndroidWidgetBridgePlugin = registerPlugin<NativeWidgetPluginLike>('TaktPlayer');
const IosWidgetBridgePlugin = registerPlugin<NativeWidgetPluginLike>('KlyxAudioEngine');

export interface ElectronWidgetDesktopBridge {
  pushWidgetState?: (snapshot: WidgetSnapshot) => Promise<boolean> | void;
  setMiniWidgetOpen?: (open: boolean) => Promise<boolean>;
  getMiniWidgetOpen?: () => Promise<boolean>;
  setMiniWidgetOpacity?: (opacity: number) => Promise<number>;
  sendWidgetAction?: (payload: { action: WidgetActionType; moodId?: WidgetQuickMoodId }) => Promise<boolean> | void;
  onWidgetState?: (cb: (snapshot: WidgetSnapshot) => void) => () => void;
  onWidgetAction?: (cb: (payload: WidgetActionPayload) => void) => () => void;
  onMiniWidgetVisibilityChange?: (cb: (visible: boolean) => void) => () => void;
  focusMainWindow?: () => Promise<boolean> | void;
}

export function getElectronWidgetBridge(): ElectronWidgetDesktopBridge | null {
  if (typeof window === 'undefined') return null;
  const desktop = (window as unknown as { taktDesktop?: ElectronWidgetDesktopBridge }).taktDesktop;
  return desktop || null;
}

export function isElectronDesktopRuntime(): boolean {
  const bridge = getElectronWidgetBridge();
  return Boolean(bridge && typeof bridge.setMiniWidgetOpen === 'function');
}

// ---------------------------------------------------------------------------
// Reactive Snapshot, Prefs & Action Bus
// ---------------------------------------------------------------------------

let currentSnapshot: WidgetSnapshot = loadPersistedSnapshot();
let lastPushedSignature = '';
let cachedPrefs: WidgetUserPrefs | null = null;
const snapshotListeners = new Set<() => void>();
const prefsListeners = new Set<() => void>();
const actionListeners = new Set<(payload: WidgetActionPayload) => void>();

function loadPersistedSnapshot(): WidgetSnapshot {
  try {
    const raw = readSafeStorage(WIDGET_SNAPSHOT_STORAGE_KEY);
    if (!raw) return INITIAL_WIDGET_SNAPSHOT;
    const parsed = JSON.parse(raw) as Partial<WidgetSnapshot>;
    return {
      ...INITIAL_WIDGET_SNAPSHOT,
      ...parsed,
      moodPresets: DEFAULT_WIDGET_MOODS,
    };
  } catch {
    return INITIAL_WIDGET_SNAPSHOT;
  }
}

export function loadWidgetPrefs(): WidgetUserPrefs {
  if (cachedPrefs) return cachedPrefs;
  try {
    const raw = readSafeStorage(WIDGET_PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WidgetUserPrefs>;
      cachedPrefs = {
        desktopMiniWidgetEnabled: Boolean(parsed.desktopMiniWidgetEnabled),
        desktopMiniWidgetShowLyrics:
          typeof parsed.desktopMiniWidgetShowLyrics === 'boolean'
            ? parsed.desktopMiniWidgetShowLyrics
            : true,
        desktopMiniWidgetOpacity:
          typeof parsed.desktopMiniWidgetOpacity === 'number' &&
          Number.isFinite(parsed.desktopMiniWidgetOpacity)
            ? Math.max(0.65, Math.min(1, parsed.desktopMiniWidgetOpacity))
            : 0.94,
        desktopMiniWidgetCorner:
          parsed.desktopMiniWidgetCorner === 'bottom-left' ||
          parsed.desktopMiniWidgetCorner === 'top-right' ||
          parsed.desktopMiniWidgetCorner === 'top-left'
            ? parsed.desktopMiniWidgetCorner
            : 'bottom-right',
        syncLyricsToNativeWidgets:
          typeof parsed.syncLyricsToNativeWidgets === 'boolean'
            ? parsed.syncLyricsToNativeWidgets
            : true,
      };
      return cachedPrefs;
    }
  } catch {
    // Use defaults
  }
  cachedPrefs = { ...DEFAULT_WIDGET_PREFS };
  return cachedPrefs;
}

export function saveWidgetPrefs(patch: Partial<WidgetUserPrefs>): WidgetUserPrefs {
  const prev = loadWidgetPrefs();
  const next: WidgetUserPrefs = {
    ...prev,
    ...patch,
    desktopMiniWidgetOpacity:
      typeof patch.desktopMiniWidgetOpacity === 'number' &&
      Number.isFinite(patch.desktopMiniWidgetOpacity)
        ? Math.max(0.65, Math.min(1, patch.desktopMiniWidgetOpacity))
        : prev.desktopMiniWidgetOpacity,
  };
  cachedPrefs = next;
  writeSafeStorage(WIDGET_PREFS_STORAGE_KEY, JSON.stringify(next));
  prefsListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignore listener error
    }
  });
  return next;
}

export function getCurrentWidgetSnapshot(): WidgetSnapshot {
  return currentSnapshot;
}

export function subscribeWidgetSnapshot(listener: () => void): () => void {
  snapshotListeners.add(listener);
  return () => {
    snapshotListeners.delete(listener);
  };
}

export function subscribeWidgetActions(
  listener: (payload: WidgetActionPayload) => void
): () => void {
  actionListeners.add(listener);
  return () => {
    actionListeners.delete(listener);
  };
}

export function useWidgetSnapshot(): WidgetSnapshot {
  const [snap, setSnap] = useState<WidgetSnapshot>(() => getCurrentWidgetSnapshot());
  useEffect(() => {
    setSnap(getCurrentWidgetSnapshot());
    return subscribeWidgetSnapshot(() => {
      setSnap(getCurrentWidgetSnapshot());
    });
  }, []);
  return snap;
}

export function useWidgetPrefs(): [WidgetUserPrefs, (patch: Partial<WidgetUserPrefs>) => void] {
  const [prefs, setPrefs] = useState<WidgetUserPrefs>(() => loadWidgetPrefs());
  useEffect(() => {
    setPrefs(loadWidgetPrefs());
    const onChange = () => setPrefs(loadWidgetPrefs());
    prefsListeners.add(onChange);
    return () => {
      prefsListeners.delete(onChange);
    };
  }, []);
  return [prefs, (patch) => void saveWidgetPrefs(patch)];
}

/**
 * Event-driven snapshot push:
 * Only emits to Android SharedPreferences/Widgets, iOS App Groups/WidgetKit, and Electron IPC
 * when the semantic snapshot signature actually changes (zero polling overhead).
 */
export async function syncWidgetSnapshotEventDriven(
  draft: Omit<WidgetSnapshot, 'updatedAt'>
): Promise<boolean> {
  const nextSignature = computeWidgetSnapshotSignature(draft);
  if (nextSignature === lastPushedSignature) {
    return false;
  }
  lastPushedSignature = nextSignature;

  const fullSnapshot: WidgetSnapshot = {
    ...draft,
    updatedAt: Date.now(),
  };
  currentSnapshot = fullSnapshot;

  // Persist compact copy (without base64 blob) for instant reload & Web floating preview
  try {
    writeSafeStorage(
      WIDGET_SNAPSHOT_STORAGE_KEY,
      JSON.stringify({ ...fullSnapshot, artworkThumbnailBase64: null })
    );
  } catch {
    // Ignore storage error
  }

  snapshotListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignore UI subscriber error
    }
  });

  // 1. Electron Desktop IPC push
  const desktop = getElectronWidgetBridge();
  if (desktop?.pushWidgetState) {
    try {
      await desktop.pushWidgetState(fullSnapshot);
    } catch {
      // Non-fatal in non-Electron environments
    }
  }

  // 2. Native Android / iOS Capacitor plugin push
  if (Capacitor.isNativePlatform()) {
    const platform = Capacitor.getPlatform();
    const nativePayload = {
      trackId: fullSnapshot.trackId || '',
      title: fullSnapshot.title,
      artist: fullSnapshot.artist,
      artworkUrl: fullSnapshot.artworkUrl || '',
      artworkThumbnailBase64: fullSnapshot.artworkThumbnailBase64 || '',
      isPlaying: fullSnapshot.isPlaying,
      isLiked: fullSnapshot.isLiked,
      activeLyricLine: fullSnapshot.activeLyricLine,
      prevLyricLine: fullSnapshot.prevLyricLine,
      nextLyricLine: fullSnapshot.nextLyricLine,
      accentHex: fullSnapshot.accentHex,
      auraRgb: fullSnapshot.auraRgb,
      voiceListening: fullSnapshot.voiceListening,
      updatedAt: fullSnapshot.updatedAt,
    };

    if (platform === 'android' && typeof AndroidWidgetBridgePlugin.updateWidgetState === 'function') {
      AndroidWidgetBridgePlugin.updateWidgetState(nativePayload).catch(() => {});
    } else if (platform === 'ios' && typeof IosWidgetBridgePlugin.updateWidgetState === 'function') {
      IosWidgetBridgePlugin.updateWidgetState(nativePayload).catch(() => {});
    }
  }

  return true;
}

/**
 * Validates and dispatches an inbound widget action to all registered app handlers.
 */
export function dispatchWidgetAction(payload: WidgetActionPayload): boolean {
  if (!payload || !isValidWidgetAction(payload.action)) return false;
  const cleanPayload: WidgetActionPayload = {
    action: payload.action,
    moodId: isValidWidgetMoodId(payload.moodId) ? payload.moodId : undefined,
    source: payload.source || 'web_preview',
    timestamp: Number.isFinite(payload.timestamp) ? payload.timestamp : Date.now(),
  };
  actionListeners.forEach((fn) => {
    try {
      fn(cleanPayload);
    } catch {
      // Never allow one subscriber to block other action handlers
    }
  });
  return true;
}

/**
 * Attaches inbound native widget action listeners across Android, iOS, Electron IPC, and DOM events.
 * Also drains any pending action queued while the app was cold-started from a home screen widget.
 */
export function initNativeWidgetActionListeners(): () => void {
  const cleanups: Array<() => void> = [];

  // Electron IPC inbound widget action (from Floating Mini-Widget or global Ctrl+Shift+X)
  const desktop = getElectronWidgetBridge();
  if (desktop?.onWidgetAction) {
    const off = desktop.onWidgetAction((payload) => {
      dispatchWidgetAction(payload);
    });
    cleanups.push(off);
  }

  // Custom DOM event bridge (useful for Web preview / diagnostics)
  if (typeof window !== 'undefined') {
    const onDomWidgetAction = (ev: Event) => {
      const detail = (ev as CustomEvent<WidgetActionPayload>).detail;
      if (detail) dispatchWidgetAction(detail);
    };
    window.addEventListener('refourx:widget-action', onDomWidgetAction);
    cleanups.push(() => window.removeEventListener('refourx:widget-action', onDomWidgetAction));
  }

  // Native Android & iOS Capacitor plugin listeners + cold-start pending action drain
  if (Capacitor.isNativePlatform()) {
    const platform = Capacitor.getPlatform();
    const plugin = platform === 'ios' ? IosWidgetBridgePlugin : AndroidWidgetBridgePlugin;
    const source: WidgetActionSource = platform === 'ios' ? 'ios_widget' : 'android_widget';

    if (typeof plugin.addListener === 'function') {
      let handleRef: { remove: () => Promise<void> } | null = null;
      let disposed = false;
      void plugin
        .addListener('widgetAction', (data) => {
          if (data?.action && isValidWidgetAction(data.action)) {
            dispatchWidgetAction({
              action: data.action,
              moodId: isValidWidgetMoodId(data.moodId) ? data.moodId : undefined,
              source,
              timestamp: Date.now(),
            });
          }
        })
        .then((handle) => {
          if (disposed) {
            void handle.remove();
          } else {
            handleRef = handle;
          }
        })
        .catch(() => {});

      cleanups.push(() => {
        disposed = true;
        if (handleRef) void handleRef.remove();
      });
    }

    const drainPending = () => {
      if (typeof plugin.consumePendingWidgetAction === 'function') {
        void plugin
          .consumePendingWidgetAction()
          .then((res) => {
            if (res?.action && isValidWidgetAction(res.action)) {
              dispatchWidgetAction({
                action: res.action,
                moodId: isValidWidgetMoodId(res.moodId) ? res.moodId : undefined,
                source,
                timestamp: Date.now(),
              });
            }
          })
          .catch(() => {});
      }
    };

    drainPending();
    if (typeof document !== 'undefined') {
      const onVis = () => {
        if (document.visibilityState === 'visible') drainPending();
      };
      document.addEventListener('visibilitychange', onVis);
      cleanups.push(() => document.removeEventListener('visibilitychange', onVis));
    }
  }

  return () => {
    cleanups.forEach((fn) => {
      try {
        fn();
      } catch {
        // Ignore teardown errors
      }
    });
  };
}

/**
 * Resets internal widget bridge caches between isolated unit tests.
 */
export function resetWidgetBridgeForTests(): void {
  currentSnapshot = INITIAL_WIDGET_SNAPSHOT;
  lastPushedSignature = '';
  cachedPrefs = null;
  thumbnailCache.clear();
  thumbnailInFlight.clear();
  snapshotListeners.clear();
  prefsListeners.clear();
  actionListeners.clear();
}
