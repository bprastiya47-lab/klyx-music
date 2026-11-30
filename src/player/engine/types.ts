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
  | 'UNKNOWN';

export interface EngineError {
  code: EngineErrorCode;
  message: string;
  recoverable: boolean;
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

export interface EngineSnapshot {
  status: EngineStatus;
  index: number;
  positionMs: number;
  durationMs: number | null;
  bufferedMs: number;
  rate: number;
  error?: EngineError;
}

export interface EngineEvents {
  snapshot: (snap: EngineSnapshot) => void;
  trackChanged: (index: number, item: QueueItem | null) => void;
  error: (err: EngineError) => void;
}

export interface PlayerEngine {
  readonly kind: EngineKind;
  load(queue: QueueItem[], startIndex: number, startPositionMs?: number): Promise<void>;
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
