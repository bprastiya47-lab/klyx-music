import { Capacitor, registerPlugin } from '@capacitor/core';
import { diagLog } from '../../lib/diag';
import type {
  EngineError,
  EngineEvents,
  EngineSnapshot,
  ItemFailedEvent,
  LoadQueueResult,
  NativeQueueIdsResult,
  NativeQueueStateResult,
  PermissionEvent,
  PlayerEngine,
  QueueExtendedEvent,
  QueueItem,
  RepeatMode,
  StateGuardEvent,
} from './types';

interface TaktPlayerCapacitorPlugin {
  load(opts: {
    queue: QueueItem[];
    startIndex: number;
    startPositionMs?: number;
    startMediaId?: string;
  }): Promise<LoadQueueResult | void>;
  appendQueue?(opts: { items: QueueItem[] }): Promise<LoadQueueResult | void>;
  addToEnd?(opts: { items: QueueItem[] }): Promise<LoadQueueResult | void>;
  insertAfterCurrent?(opts: { item: QueueItem }): Promise<void>;
  removeByMediaId?(opts: { mediaId: string }): Promise<void>;
  moveByMediaId?(opts: { mediaId: string; toIndex: number }): Promise<void>;
  clearKeepCurrent?(): Promise<void>;
  jumpToMediaId?(opts: { mediaId: string }): Promise<void>;
  getQueueIds?(): Promise<NativeQueueIdsResult>;
  getQueueState?(): Promise<NativeQueueStateResult>;
  setAutoRadio?(opts: { enabled: boolean }): Promise<void>;
  stopExplicit?(): Promise<void>;
  saveAudioFile?(opts: {
    id: string;
    base64: string;
    subdir: 'offline' | 'studio';
    ext: string;
  }): Promise<{ uri: string; sizeBytes: number }>;
  getOfflineFileUri?(opts: {
    id: string;
    ext: string;
  }): Promise<{ exists: boolean; uri: string | null; sizeBytes: number }>;
  deleteOfflineFile?(opts: { id: string; ext?: string }): Promise<void>;
  downloadOfflineTrack?(opts: {
    id: string;
    videoId?: string;
    streamUrl?: string;
    quality?: string;
  }): Promise<{ uri: string; sizeBytes: number; mimeType: string }>;
  hasNotificationPermission?(): Promise<{ granted: boolean }>;
  requestNotificationPermission?(): Promise<{
    granted?: boolean;
    permanentlyDenied?: boolean;
    requested?: boolean;
  }>;
  openAppSettings?(): Promise<void>;
  isIgnoringBatteryOptimizations?(): Promise<{ ignoring: boolean }>;
  requestBatteryOptimizationExemption?(): Promise<void>;
  pickGoogleAccount?(): Promise<{ email: string; accountType?: string }>;
  play(): Promise<void>;
  pause(): Promise<void>;
  seekTo(opts: { positionMs: number }): Promise<void>;
  next(): Promise<void>;
  previous(): Promise<void>;
  setRepeat(opts: { mode: RepeatMode }): Promise<void>;
  setShuffle(opts: { enabled: boolean }): Promise<void>;
  setRate(opts: { rate: number }): Promise<void>;
  setVolume(opts: { volume: number }): Promise<void>;
  setEq(opts: { bands: number[] }): Promise<void>;
  setBoostPercent?(opts: { percent: number }): Promise<{
    supported: boolean;
    percent: number;
    millibels: number;
    deferred?: boolean;
  }>;
  setSmartLoudness?(opts: { enabled: boolean }): Promise<{ ok?: boolean; enabled?: boolean }>;
  setSleepTimer?(opts: { durationMs: number; fadeOut?: boolean }): Promise<{ ok?: boolean; durationMs?: number }>;
  cancelSleepTimer?(): Promise<{ ok?: boolean }>;
  preloadNextGapless?(opts: { item: QueueItem }): Promise<{ ok?: boolean }>;
  getBoostSupport?(): Promise<{
    supported: boolean;
    maxPercent: number;
    maxMillibels: number;
    currentPercent: number;
  }>;
  setForegroundActive?(opts: { active: boolean }): Promise<void>;
  setUsbDacBitPerfect?(opts: { enabled: boolean }): Promise<{ enabled: boolean }>;
  getAudioOutputDevice?(): Promise<{
    type: 'usb-dac' | 'wired' | 'bluetooth' | 'speaker' | string;
    productName: string;
    isUsbDac: boolean;
    supportsDirectHiRes: boolean;
    maxSampleRateHz: number;
    usbDacBitPerfect?: boolean;
  }>;
  getFloatingIslandPermission?(): Promise<{ granted: boolean; running: boolean }>;
  requestFloatingIslandPermission?(): Promise<{ granted: boolean; openedSettings: boolean }>;
  setFloatingIslandConfig?(opts: {
    enabled: boolean;
    size?: 'compact' | 'standard';
    x?: number;
    y?: number;
  }): Promise<{ enabled: boolean; requiresPermission?: boolean; size?: string }>;
  updateFloatingIslandState?(opts: {
    title: string;
    artist: string;
    isPlaying: boolean;
    accentHex?: string;
  }): Promise<{ ok: boolean }>;
  enterPipMode?(): Promise<{ entered: boolean }>;
  updateLockscreenLyric?(opts: {
    activeLine: string;
    prevLine?: string;
    nextLine?: string;
    enabled?: boolean;
  }): Promise<{ ok: boolean }>;
  setLockscreenLyricsConfig?(opts: {
    lockscreenLyricsEnabled: boolean;
    androidLockscreenOverlayEnabled: boolean;
  }): Promise<{ ok: boolean }>;
  pushSyncedLyricsNative?(opts: {
    trackId: string;
    lrcLinesJson: string;
  }): Promise<{ ok: boolean }>;
  openLockscreenLyrics?(): Promise<{ opened: boolean }>;
  getSnapshot(): Promise<EngineSnapshot>;
  resolveOnly?(opts: { videoId: string; quality?: string }): Promise<{ url: string; durationMs?: number }>;
  addListener(
    eventName:
      | 'snapshot'
      | 'trackChanged'
      | 'error'
      | 'itemFailed'
      | 'queueExtended'
      | 'stateGuard'
      | 'resumed'
      | 'permission'
      | 'downloadProgress'
      | 'audioOutputDeviceChanged'
      | 'incomingAudioFile'
      | 'pipModeChanged',
    cb: (payload: unknown) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

interface CapacitorNativeBridge {
  isNativePlatform?: () => boolean;
  isPluginAvailable?: (name: string) => boolean;
  registerPlugin?: <T>(name: string) => T;
  nativePromise?: <T = unknown>(
    pluginName: string,
    methodName: string,
    options?: Record<string, unknown>
  ) => Promise<T>;
  addListener?: (
    pluginName: string,
    eventName: string,
    cb: (data: unknown) => void
  ) => { remove: () => Promise<void> } | Promise<{ remove: () => Promise<void> }>;
  Plugins?: Record<string, unknown>;
}

const RegisteredTaktPlayer = registerPlugin<TaktPlayerCapacitorPlugin>('TaktPlayer');
let cachedNativePlugin: TaktPlayerCapacitorPlugin | null = null;

function createDirectBridgePlugin(cap: CapacitorNativeBridge): TaktPlayerCapacitorPlugin {
  const invoke = <T = void>(method: string, opts: Record<string, unknown> = {}): Promise<T> => {
    if (typeof cap.nativePromise === 'function') {
      return cap.nativePromise<T>('TaktPlayer', method, opts);
    }
    return Promise.reject(new Error(`Capacitor nativePromise unavailable for KlyxPlayer.${method}`));
  };

  return {
    load: (opts) => invoke('load', opts as unknown as Record<string, unknown>),
    appendQueue: (opts) => invoke('appendQueue', opts as unknown as Record<string, unknown>),
    addToEnd: (opts) => invoke('addToEnd', opts as unknown as Record<string, unknown>),
    insertAfterCurrent: (opts) => invoke('insertAfterCurrent', opts as unknown as Record<string, unknown>),
    removeByMediaId: (opts) => invoke('removeByMediaId', opts),
    moveByMediaId: (opts) => invoke('moveByMediaId', opts),
    clearKeepCurrent: () => invoke('clearKeepCurrent'),
    jumpToMediaId: (opts) => invoke('jumpToMediaId', opts),
    getQueueIds: () => invoke<NativeQueueIdsResult>('getQueueIds'),
    getQueueState: () => invoke<NativeQueueStateResult>('getQueueState'),
    setAutoRadio: (opts) => invoke('setAutoRadio', opts),
    stopExplicit: () => invoke('stopExplicit'),
    saveAudioFile: (opts) => invoke('saveAudioFile', opts),
    getOfflineFileUri: (opts) => invoke('getOfflineFileUri', opts),
    deleteOfflineFile: (opts) => invoke('deleteOfflineFile', opts),
    downloadOfflineTrack: (opts) => invoke('downloadOfflineTrack', opts),
    hasNotificationPermission: () => invoke('hasNotificationPermission'),
    requestNotificationPermission: () => invoke('requestNotificationPermission'),
    openAppSettings: () => invoke('openAppSettings'),
    isIgnoringBatteryOptimizations: () => invoke('isIgnoringBatteryOptimizations'),
    requestBatteryOptimizationExemption: () => invoke('requestBatteryOptimizationExemption'),
    pickGoogleAccount: () => invoke<{ email: string; accountType?: string }>('pickGoogleAccount'),
    play: () => invoke('play'),
    pause: () => invoke('pause'),
    seekTo: (opts) => invoke('seekTo', opts),
    next: () => invoke('next'),
    previous: () => invoke('previous'),
    setRepeat: (opts) => invoke('setRepeat', opts),
    setShuffle: (opts) => invoke('setShuffle', opts),
    setRate: (opts) => invoke('setRate', opts),
    setVolume: (opts) => invoke('setVolume', opts),
    setEq: (opts) => invoke('setEq', opts),
    setBoostPercent: (opts) => invoke('setBoostPercent', opts),
    setSmartLoudness: (opts) => invoke('setSmartLoudness', opts),
    setSleepTimer: (opts) => invoke('setSleepTimer', opts),
    cancelSleepTimer: () => invoke('cancelSleepTimer'),
    preloadNextGapless: (opts) => invoke('preloadNextGapless', opts as unknown as Record<string, unknown>),
    getBoostSupport: () => invoke('getBoostSupport'),
    setForegroundActive: (opts) => invoke('setForegroundActive', opts),
    setUsbDacBitPerfect: (opts) => invoke('setUsbDacBitPerfect', opts),
    getAudioOutputDevice: () => invoke('getAudioOutputDevice'),
    getFloatingIslandPermission: () => invoke('getFloatingIslandPermission'),
    requestFloatingIslandPermission: () => invoke('requestFloatingIslandPermission'),
    setFloatingIslandConfig: (opts) => invoke('setFloatingIslandConfig', opts),
    updateFloatingIslandState: (opts) => invoke('updateFloatingIslandState', opts),
    enterPipMode: () => invoke('enterPipMode'),
    updateLockscreenLyric: (opts) => invoke('updateLockscreenLyric', opts),
    setLockscreenLyricsConfig: (opts) => invoke('setLockscreenLyricsConfig', opts),
    pushSyncedLyricsNative: (opts) => invoke('pushSyncedLyricsNative', opts),
    openLockscreenLyrics: () => invoke('openLockscreenLyrics'),
    getSnapshot: () => invoke<EngineSnapshot>('getSnapshot'),
    resolveOnly: (opts) => invoke('resolveOnly', opts),
    addListener: async (eventName, cb) => {
      if (typeof cap.addListener === 'function') {
        const handle = await cap.addListener('TaktPlayer', eventName, cb);
        if (handle && typeof handle.remove === 'function') {
          return handle;
        }
      }
      return { remove: async () => {} };
    },
  };
}

function getNativePlugin(): TaktPlayerCapacitorPlugin | null {
  if (typeof window === 'undefined') return null;
  if (cachedNativePlugin) return cachedNativePlugin;

  // Primary: Official Capacitor 6 bridge via @capacitor/core registerPlugin()
  try {
    if (
      Capacitor.isNativePlatform() &&
      Capacitor.getPlatform() === 'android' &&
      Capacitor.isPluginAvailable('TaktPlayer')
    ) {
      cachedNativePlugin = RegisteredTaktPlayer;
      return cachedNativePlugin;
    }
  } catch {
    // Fall through to window.Capacitor inspection for non-standard/test environments
  }

  const cap = (window as unknown as { Capacitor?: CapacitorNativeBridge }).Capacitor;
  if (!cap) return null;

  // CRITICAL WEB GUARD: On web/Vercel, Capacitor 6's `registerPlugin('TaktPlayer')`
  // creates a JS Proxy on `window.Capacitor.Plugins.TaktPlayer` whose methods exist
  // as functions but reject with "'TaktPlayer' plugin is not implemented on web".
  // Never resolve a native plugin unless we are genuinely on a native platform.
  const isNativeBridge =
    typeof cap.isNativePlatform === 'function'
      ? Boolean(cap.isNativePlatform())
      : Capacitor.isNativePlatform();
  if (!isNativeBridge) return null;

  const directProxy = cap.Plugins?.TaktPlayer as TaktPlayerCapacitorPlugin | undefined;
  if (directProxy && typeof directProxy.load === 'function') {
    cachedNativePlugin = directProxy;
    return cachedNativePlugin;
  }

  const pluginRegistered =
    typeof cap.isPluginAvailable === 'function'
      ? cap.isPluginAvailable('TaktPlayer')
      : true;

  if (!pluginRegistered) return null;

  if (typeof cap.registerPlugin === 'function') {
    const reg = cap.registerPlugin<TaktPlayerCapacitorPlugin>('TaktPlayer');
    if (reg && typeof reg.load === 'function') {
      cachedNativePlugin = reg;
      return cachedNativePlugin;
    }
  }

  if (typeof cap.nativePromise === 'function') {
    cachedNativePlugin = createDirectBridgePlugin(cap);
    return cachedNativePlugin;
  }

  return null;
}

export function resetNativeAndroidPluginCacheForTest(): void {
  cachedNativePlugin = null;
}

export function isNativeAndroidPlayerAvailable(): boolean {
  return getNativePlugin() !== null;
}

export async function downloadOfflineTrackNative(
  opts: { id: string; videoId?: string; streamUrl?: string; quality?: string },
  onProgress?: (percent: number) => void
): Promise<{ uri: string; sizeBytes: number; mimeType: string }> {
  const plugin = getNativePlugin();
  if (!plugin?.downloadOfflineTrack) {
    throw new Error('Native offline downloader unavailable.');
  }
  let handle: { remove: () => Promise<void> } | null = null;
  if (onProgress && typeof plugin.addListener === 'function') {
    try {
      handle = await plugin.addListener('downloadProgress', (payload) => {
        const p = payload as { id?: string; progress?: number } | null;
        if (p && p.id === opts.id && typeof p.progress === 'number') {
          onProgress(p.progress);
        }
      });
    } catch {
      handle = null;
    }
  }
  try {
    return await plugin.downloadOfflineTrack(opts);
  } finally {
    if (handle) {
      await handle.remove().catch(() => {});
    }
  }
}

export async function deleteOfflineFileNative(id: string): Promise<void> {
  const plugin = getNativePlugin();
  if (!plugin?.deleteOfflineFile) return;
  await plugin.deleteOfflineFile({ id, ext: 'audio' }).catch(() => {});
}

export async function pickNativeGoogleAccount(): Promise<{
  email: string;
  accountType?: string;
} | null> {
  const plugin = getNativePlugin();
  if (!plugin?.pickGoogleAccount) return null;
  try {
    const res = await plugin.pickGoogleAccount();
    if (res && typeof res.email === 'string' && res.email.includes('@')) {
      return { email: res.email, accountType: res.accountType };
    }
    return null;
  } catch {
    return null;
  }
}

export async function setUsbDacBitPerfectNative(enabled: boolean): Promise<{ enabled: boolean }> {
  const plugin = getNativePlugin();
  if (!plugin?.setUsbDacBitPerfect) {
    return { enabled: false };
  }
  try {
    return await plugin.setUsbDacBitPerfect({ enabled: Boolean(enabled) });
  } catch {
    return { enabled: false };
  }
}

export async function getAudioOutputDeviceNative(): Promise<{
  type: string;
  productName: string;
  isUsbDac: boolean;
  supportsDirectHiRes: boolean;
  maxSampleRateHz: number;
  usbDacBitPerfect?: boolean;
} | null> {
  const plugin = getNativePlugin();
  if (!plugin?.getAudioOutputDevice) return null;
  try {
    return await plugin.getAudioOutputDevice();
  } catch {
    return null;
  }
}

export async function getFloatingIslandPermissionNative(): Promise<{
  granted: boolean;
  running: boolean;
}> {
  const plugin = getNativePlugin();
  if (!plugin?.getFloatingIslandPermission) {
    return { granted: false, running: false };
  }
  try {
    return await plugin.getFloatingIslandPermission();
  } catch {
    return { granted: false, running: false };
  }
}

export async function requestFloatingIslandPermissionNative(): Promise<{
  granted: boolean;
  openedSettings: boolean;
}> {
  const plugin = getNativePlugin();
  if (!plugin?.requestFloatingIslandPermission) {
    return { granted: false, openedSettings: false };
  }
  try {
    return await plugin.requestFloatingIslandPermission();
  } catch {
    return { granted: false, openedSettings: false };
  }
}

export async function setFloatingIslandConfigNative(opts: {
  enabled: boolean;
  size?: 'compact' | 'standard';
  x?: number;
  y?: number;
}): Promise<{ enabled: boolean; requiresPermission?: boolean; size?: string }> {
  const plugin = getNativePlugin();
  if (!plugin?.setFloatingIslandConfig) {
    return { enabled: false, requiresPermission: false, size: opts.size ?? 'compact' };
  }
  try {
    return await plugin.setFloatingIslandConfig(opts);
  } catch {
    return { enabled: false, requiresPermission: false, size: opts.size ?? 'compact' };
  }
}

export async function updateFloatingIslandStateNative(opts: {
  title: string;
  artist: string;
  isPlaying: boolean;
  accentHex?: string;
}): Promise<boolean> {
  const plugin = getNativePlugin();
  if (!plugin?.updateFloatingIslandState) return false;
  try {
    const res = await plugin.updateFloatingIslandState(opts);
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function enterAndroidPipModeNative(): Promise<boolean> {
  const plugin = getNativePlugin();
  if (!plugin?.enterPipMode) return false;
  try {
    const res = await plugin.enterPipMode();
    return Boolean(res?.entered);
  } catch {
    return false;
  }
}

export async function updateLockscreenLyricNative(opts: {
  activeLine: string;
  prevLine?: string;
  nextLine?: string;
  enabled?: boolean;
}): Promise<boolean> {
  const plugin = getNativePlugin();
  if (!plugin?.updateLockscreenLyric) return false;
  try {
    const res = await plugin.updateLockscreenLyric(opts);
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function setLockscreenLyricsConfigNative(opts: {
  lockscreenLyricsEnabled: boolean;
  androidLockscreenOverlayEnabled: boolean;
}): Promise<boolean> {
  const plugin = getNativePlugin();
  if (!plugin?.setLockscreenLyricsConfig) return false;
  try {
    const res = await plugin.setLockscreenLyricsConfig(opts);
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function pushSyncedLyricsNative(opts: {
  trackId: string;
  lrcLinesJson: string;
}): Promise<boolean> {
  const plugin = getNativePlugin();
  if (!plugin?.pushSyncedLyricsNative) return false;
  try {
    const res = await plugin.pushSyncedLyricsNative(opts);
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function openLockscreenLyricsNative(): Promise<boolean> {
  const plugin = getNativePlugin();
  if (!plugin?.openLockscreenLyrics) return false;
  try {
    const res = await plugin.openLockscreenLyrics();
    return Boolean(res?.opened);
  } catch {
    return false;
  }
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export class NativeAndroidPlayerEngine implements PlayerEngine {
  readonly kind = 'native-android' as const;
  private plugin: TaktPlayerCapacitorPlugin;
  private queue: QueueItem[] = [];
  private currentSnapshot: EngineSnapshot = {
    status: 'idle',
    index: -1,
    mediaId: null,
    positionMs: 0,
    durationMs: null,
    bufferedMs: 0,
    rate: 1,
  };
  private listeners: {
    snapshot: Set<EngineEvents['snapshot']>;
    trackChanged: Set<EngineEvents['trackChanged']>;
    error: Set<EngineEvents['error']>;
    itemFailed: Set<EngineEvents['itemFailed']>;
    queueExtended: Set<EngineEvents['queueExtended']>;
    stateGuard: Set<EngineEvents['stateGuard']>;
    resumed: Set<EngineEvents['resumed']>;
    permission: Set<EngineEvents['permission']>;
  } = {
    snapshot: new Set(),
    trackChanged: new Set(),
    error: new Set(),
    itemFailed: new Set(),
    queueExtended: new Set(),
    stateGuard: new Set(),
    resumed: new Set(),
    permission: new Set(),
  };
  private nativeHandles: Array<{ remove: () => Promise<void> }> = [];

  constructor(plugin?: TaktPlayerCapacitorPlugin) {
    const resolved = plugin || getNativePlugin();
    if (!resolved) {
      throw new Error('KlyxPlayer Capacitor plugin is not available.');
    }
    this.plugin = resolved;
    this.bindNativeEvents();
  }

  private bindNativeEvents(): void {
    const bind = (
      name:
        | 'snapshot'
        | 'trackChanged'
        | 'error'
        | 'itemFailed'
        | 'queueExtended'
        | 'stateGuard'
        | 'resumed'
        | 'permission',
      handler: (payload: unknown) => void
    ) => {
      void this.plugin
        .addListener(name, handler)
        .then((h) => this.nativeHandles.push(h))
        .catch((err) => {
          diagLog('nativeAndroid', 'warn', `LISTENER_BIND_FAILED_${name.toUpperCase()}`, err instanceof Error ? err.message : String(err));
        });
    };

    bind('snapshot', (payload) => {
      if (!payload || typeof payload !== 'object') return;
      const snap = payload as EngineSnapshot;
      this.currentSnapshot = snap;
      for (const cb of this.listeners.snapshot) cb(snap);
    });

    bind('trackChanged', (payload) => {
      const p = (payload || {}) as { index?: unknown; mediaId?: unknown; reason?: unknown };
      const idx = typeof p.index === 'number' ? p.index : -1;
      const mediaId = typeof p.mediaId === 'string' && p.mediaId.length > 0 ? p.mediaId : null;
      const reason = typeof p.reason === 'string' ? p.reason : undefined;
      const item =
        (mediaId ? this.queue.find((q) => q.id === mediaId) : null) ||
        (idx >= 0 && idx < this.queue.length ? this.queue[idx] : null);
      for (const cb of this.listeners.trackChanged) cb(idx, item, mediaId, reason);
    });

    bind('error', (payload) => {
      if (!payload || typeof payload !== 'object') return;
      const err = payload as EngineError;
      for (const cb of this.listeners.error) cb(err);
    });

    bind('itemFailed', (payload) => {
      if (!payload || typeof payload !== 'object') return;
      const ev = payload as ItemFailedEvent;
      for (const cb of this.listeners.itemFailed) cb(ev);
    });

    bind('queueExtended', (payload) => {
      if (!payload || typeof payload !== 'object') return;
      const ev = payload as QueueExtendedEvent;
      if (Array.isArray(ev.addedItems) && ev.addedItems.length > 0) {
        this.queue.push(...ev.addedItems);
      }
      for (const cb of this.listeners.queueExtended) cb(ev);
    });

    bind('stateGuard', (payload) => {
      if (!payload || typeof payload !== 'object') return;
      const ev = payload as StateGuardEvent;
      for (const cb of this.listeners.stateGuard) cb(ev);
    });

    bind('resumed', () => {
      for (const cb of this.listeners.resumed) cb();
    });

    bind('permission', (payload) => {
      if (!payload || typeof payload !== 'object') return;
      const ev = payload as PermissionEvent;
      for (const cb of this.listeners.permission) cb(ev);
    });
  }

  async load(
    queue: QueueItem[],
    startIndex: number,
    startPositionMs = 0,
    startMediaId?: string
  ): Promise<LoadQueueResult | void> {
    this.queue = queue.slice();
    return this.plugin.load({
      queue: this.queue,
      startIndex,
      startPositionMs,
      startMediaId: startMediaId || this.queue[startIndex]?.id,
    });
  }

  async appendQueue(items: QueueItem[]): Promise<LoadQueueResult | void> {
    return this.addToEnd(items);
  }

  async addToEnd(items: QueueItem[]): Promise<LoadQueueResult | void> {
    if (!items || items.length === 0) return;
    this.queue.push(...items);
    if (this.plugin.addToEnd) {
      return this.plugin.addToEnd({ items });
    }
    return this.plugin.appendQueue?.({ items });
  }

  async insertAfterCurrent(item: QueueItem): Promise<void> {
    await this.plugin.insertAfterCurrent?.({ item });
  }

  async removeByMediaId(mediaId: string): Promise<void> {
    this.queue = this.queue.filter((q) => q.id !== mediaId);
    await this.plugin.removeByMediaId?.({ mediaId });
  }

  async moveByMediaId(mediaId: string, toIndex: number): Promise<void> {
    await this.plugin.moveByMediaId?.({ mediaId, toIndex });
  }

  async clearKeepCurrent(): Promise<void> {
    await this.plugin.clearKeepCurrent?.();
  }

  async jumpToMediaId(mediaId: string): Promise<void> {
    await this.plugin.jumpToMediaId?.({ mediaId });
  }

  async getQueueIds(): Promise<NativeQueueIdsResult | null> {
    if (!this.plugin.getQueueIds) return null;
    return this.plugin.getQueueIds();
  }

  async getQueueState(): Promise<NativeQueueStateResult | null> {
    if (!this.plugin.getQueueState) return null;
    return this.plugin.getQueueState();
  }

  setAutoRadio(enabled: boolean): void {
    void this.plugin.setAutoRadio?.({ enabled: Boolean(enabled) });
  }

  async stopExplicit(): Promise<void> {
    if (this.plugin.stopExplicit) {
      await this.plugin.stopExplicit();
    } else {
      await this.plugin.pause();
    }
  }

  async pauseAndRelease(): Promise<void> {
    await this.stopExplicit();
  }

  async saveAudioFile(
    id: string,
    blob: Blob,
    subdir: 'offline' | 'studio',
    ext: string
  ): Promise<{ uri: string; sizeBytes: number } | null> {
    if (!this.plugin.saveAudioFile) return null;
    const base64 = await blobToBase64(blob);
    return this.plugin.saveAudioFile({ id, base64, subdir, ext });
  }

  async getOfflineFileUri(
    id: string,
    ext = 'audio'
  ): Promise<{ exists: boolean; uri: string | null; sizeBytes: number } | null> {
    if (!this.plugin.getOfflineFileUri) return null;
    return this.plugin.getOfflineFileUri({ id, ext });
  }

  async hasNotificationPermission(): Promise<boolean> {
    if (!this.plugin.hasNotificationPermission) return true;
    const res = await this.plugin.hasNotificationPermission();
    return Boolean(res?.granted);
  }

  async requestNotificationPermission(): Promise<{
    granted?: boolean;
    permanentlyDenied?: boolean;
    requested?: boolean;
  }> {
    if (!this.plugin.requestNotificationPermission) {
      return { granted: true, permanentlyDenied: false };
    }
    return this.plugin.requestNotificationPermission();
  }

  async openAppSettings(): Promise<void> {
    await this.plugin.openAppSettings?.();
  }

  async isIgnoringBatteryOptimizations(): Promise<boolean> {
    if (!this.plugin.isIgnoringBatteryOptimizations) return true;
    const res = await this.plugin.isIgnoringBatteryOptimizations();
    return Boolean(res?.ignoring);
  }

  async requestBatteryOptimizationExemption(): Promise<void> {
    await this.plugin.requestBatteryOptimizationExemption?.();
  }

  async play(): Promise<void> {
    await this.plugin.play();
  }

  pause(): void {
    void this.plugin.pause();
  }

  seekTo(ms: number): void {
    void this.plugin.seekTo({ positionMs: Math.max(0, Math.round(ms)) });
  }

  next(): void {
    void this.plugin.next();
  }

  previous(): void {
    void this.plugin.previous();
  }

  setRepeat(mode: RepeatMode): void {
    void this.plugin.setRepeat({ mode });
  }

  setShuffle(on: boolean): void {
    void this.plugin.setShuffle({ enabled: Boolean(on) });
  }

  setRate(rate: number): void {
    void this.plugin.setRate({ rate });
  }

  setVolume(v: number): void {
    void this.plugin.setVolume({ volume: Math.max(0, Math.min(1, v)) });
  }

  applyEq(bands: number[]): void {
    void this.plugin.setEq({ bands });
  }

  async setBoostPercent(
    percent: number
  ): Promise<{ supported: boolean; percent: number; millibels: number }> {
    if (!this.plugin.setBoostPercent) {
      return { supported: false, percent: 100, millibels: 0 };
    }
    return this.plugin.setBoostPercent({ percent });
  }

  async getBoostSupport(): Promise<{
    supported: boolean;
    maxPercent: number;
    maxMillibels: number;
    currentPercent: number;
  }> {
    if (!this.plugin.getBoostSupport) {
      return { supported: false, maxPercent: 400, maxMillibels: 1200, currentPercent: 100 };
    }
    return this.plugin.getBoostSupport();
  }

  setForegroundActive(active: boolean): void {
    void this.plugin.setForegroundActive?.({ active });
  }

  setSmartLoudness(enabled: boolean): void {
    void this.plugin.setSmartLoudness?.({ enabled });
  }

  setSleepTimer(durationMs: number, fadeOut = true): void {
    void this.plugin.setSleepTimer?.({ durationMs: Math.max(0, Math.round(durationMs)), fadeOut });
  }

  cancelSleepTimer(): void {
    void this.plugin.cancelSleepTimer?.();
  }

  preloadNextGapless(item: QueueItem): void {
    void this.plugin.preloadNextGapless?.({ item });
  }

  snapshot(): EngineSnapshot {
    return this.currentSnapshot;
  }

  on<E extends keyof EngineEvents>(e: E, cb: EngineEvents[E]): () => void {
    (this.listeners[e] as Set<EngineEvents[E]>).add(cb);
    return () => {
      (this.listeners[e] as Set<EngineEvents[E]>).delete(cb);
    };
  }

  dispose(): void {
    for (const h of this.nativeHandles) {
      void h.remove();
    }
    this.nativeHandles = [];
    this.listeners.snapshot.clear();
    this.listeners.trackChanged.clear();
    this.listeners.error.clear();
    this.listeners.itemFailed.clear();
    this.listeners.queueExtended.clear();
    this.listeners.stateGuard.clear();
    this.listeners.resumed.clear();
    this.listeners.permission.clear();
  }
}
