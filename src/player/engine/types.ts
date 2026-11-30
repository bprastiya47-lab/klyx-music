export type EngineKind = 'native-android' | 'web';

export type EngineStatus =
  | 'idle'
  | 'loading'
  | 'buffering'
  | 'playing'
  | 'paused'
  | 'ended'
  | 'error';

export type RepeatMode = 'off' | 'one' | 'all';

export type EngineErrorCode =
  | 'GEO_BLOCKED'
  | 'AGE_RESTRICTED'
  | 'REMOVED'
  | 'NETWORK'
  | 'EXTRACTOR_BROKEN'
  | 'PROXY_403'
  | 'TIMEOUT'
  | 'UNSUPPORTED_FORMAT'
  | 'UNKNOWN';

export interface EngineError {
  code: EngineErrorCode;
  kind?: string;
  message: string;
  recoverable: boolean;
}

export interface ItemFailedEvent {
  mediaId: string;
  kind: string;
  code: EngineErrorCode;
  message: string;
}

export interface QueueExtendedEvent {
  addedMediaIds: string[];
  addedItems?: QueueItem[];
}

export interface StateGuardEvent {
  from: string;
  to: string;
  reason: string;
}

export interface PermissionEvent {
  kind: 'notifications' | string;
  granted: boolean;
  permanentlyDenied: boolean;
}

export interface QueueItem {
  id: string;
  title: string;
  artist: string;
  artworkUrl?: string | null;
  videoId?: string | null;
  streamUrl?: string | null;
  localFileUri?: string | null;
  durationSec?: number | null;
  quality?: 'low' | 'normal' | 'high';
}

export interface RejectedQueueItem {
  mediaId: string;
  reason: string;
}

export interface LoadQueueResult {
  acceptedCount: number;
  startIndex: number;
  rejected: RejectedQueueItem[];
}

export interface NativeQueueIdsResult {
  ids: string[];
  currentMediaId: string | null;
  index: number;
}

export interface NativeQueueStateResult extends NativeQueueIdsResult {
  items: QueueItem[];
  snapshot: EngineSnapshot;
  consecutiveFailures: number;
}

export interface EngineSnapshot {
  status: EngineStatus;
  index: number;
  mediaId?: string | null;
  positionMs: number;
  durationMs: number | null;
  bufferedMs: number;
  rate: number;
  error?: EngineError;
}

export interface EngineEvents {
  snapshot: (snap: EngineSnapshot) => void;
  trackChanged: (index: number, item: QueueItem | null, mediaId?: string | null, reason?: string) => void;
  error: (err: EngineError) => void;
  itemFailed: (ev: ItemFailedEvent) => void;
  queueExtended: (ev: QueueExtendedEvent) => void;
  stateGuard: (ev: StateGuardEvent) => void;
  resumed: () => void;
  permission: (ev: PermissionEvent) => void;
}

export interface PlayerEngine {
  readonly kind: EngineKind;
  load(queue: QueueItem[], startIndex: number, startPositionMs?: number, startMediaId?: string): Promise<LoadQueueResult | void>;
  play(): Promise<void>;
  pause(): void;
  seekTo(ms: number): void;
  next(): void;
  previous(): void;
  setRepeat(mode: RepeatMode): void;
  setShuffle(on: boolean): void;
  setRate(rate: number): void;
  setVolume(v: number): void;
  applyEq(bands: number[]): void;
  snapshot(): EngineSnapshot;
  on<E extends keyof EngineEvents>(e: E, cb: EngineEvents[E]): () => void;
  dispose?(): void;
}
