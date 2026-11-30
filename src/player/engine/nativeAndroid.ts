import type {
  EngineError,
  EngineEvents,
  EngineSnapshot,
  PlayerEngine,
  QueueItem,
  RepeatMode,
} from './types';

interface TaktPlayerCapacitorPlugin {
  load(opts: { queue: QueueItem[]; startIndex: number; startPositionMs?: number }): Promise<void>;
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
  setForegroundActive?(opts: { active: boolean }): Promise<void>;
  getSnapshot(): Promise<EngineSnapshot>;
  resolveOnly?(opts: { videoId: string; quality?: string }): Promise<{ url: string; durationMs?: number }>;
  addListener(
    eventName: 'snapshot' | 'trackChanged' | 'error',
    cb: (payload: unknown) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

function getNativePlugin(): TaktPlayerCapacitorPlugin | null {
  if (typeof window === 'undefined') return null;
  const plugins = (window as unknown as { Capacitor?: { Plugins?: Record<string, unknown> } })
    .Capacitor?.Plugins;
  const plugin = plugins?.TaktPlayer as TaktPlayerCapacitorPlugin | undefined;
  return plugin && typeof plugin.load === 'function' ? plugin : null;
}

export function isNativeAndroidPlayerAvailable(): boolean {
  return getNativePlugin() !== null;
}

export class NativeAndroidPlayerEngine implements PlayerEngine {
  readonly kind = 'native-android' as const;
  private plugin: TaktPlayerCapacitorPlugin;
  private queue: QueueItem[] = [];
  private currentSnapshot: EngineSnapshot = {
    status: 'idle',
    index: -1,
    positionMs: 0,
    durationMs: null,
    bufferedMs: 0,
    rate: 1,
  };
  private listeners: {
    snapshot: Set<EngineEvents['snapshot']>;
    trackChanged: Set<EngineEvents['trackChanged']>;
    error: Set<EngineEvents['error']>;
  } = {
    snapshot: new Set(),
    trackChanged: new Set(),
    error: new Set(),
  };
  private nativeHandles: Array<{ remove: () => Promise<void> }> = [];

  constructor(plugin?: TaktPlayerCapacitorPlugin) {
    const resolved = plugin || getNativePlugin();
    if (!resolved) {
      throw new Error('TaktPlayer Capacitor plugin is not available.');
    }
    this.plugin = resolved;
    this.bindNativeEvents();
  }

  private bindNativeEvents(): void {
    void this.plugin
      .addListener('snapshot', (payload) => {
        if (!payload || typeof payload !== 'object') return;
        const snap = payload as EngineSnapshot;
        this.currentSnapshot = snap;
        for (const cb of this.listeners.snapshot) cb(snap);
      })
      .then((h) => this.nativeHandles.push(h))
      .catch(() => {});

    void this.plugin
      .addListener('trackChanged', (payload) => {
        const idx =
          typeof (payload as { index?: unknown })?.index === 'number'
            ? (payload as { index: number }).index
            : -1;
        const item = idx >= 0 && idx < this.queue.length ? this.queue[idx] : null;
        for (const cb of this.listeners.trackChanged) cb(idx, item);
      })
      .then((h) => this.nativeHandles.push(h))
      .catch(() => {});

    void this.plugin
      .addListener('error', (payload) => {
        if (!payload || typeof payload !== 'object') return;
        const err = payload as EngineError;
        for (const cb of this.listeners.error) cb(err);
      })
      .then((h) => this.nativeHandles.push(h))
      .catch(() => {});
  }

  async load(queue: QueueItem[], startIndex: number, startPositionMs = 0): Promise<void> {
    this.queue = queue.slice();
    await this.plugin.load({ queue: this.queue, startIndex, startPositionMs });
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

  setForegroundActive(active: boolean): void {
    void this.plugin.setForegroundActive?.({ active });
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
  }
}
