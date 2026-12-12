import { audiusProvider } from '../sources/providers/audius';
import { archiveProvider } from '../sources/providers/archive';
import { invidiousProvider } from '../sources/providers/invidious';
import { pipedProvider } from '../sources/providers/piped';
import { serverCatalogProvider } from '../sources/providers/serverCatalog';
import { withTimeout } from '../sources/timeout';
import { DebouncedDiskWriter } from '../auth/securityResilience';
import type { Track, TrackImportReviewCandidate } from '../../types/music';
import {
  MATCH_AUTO_THRESHOLD,
  applyResolvedCandidateToTrack,
  buildImportSearchQuery,
  isTrackLazyPending,
  scoreImportCandidate,
  type MatchCandidateLike,
} from './matcher';

/**
 * Quota-Aware Lazy Match Scheduler with IndexedDB Persistence (I8, I9, I10).
 *
 * Guarantees:
 * - Client-first search (Piped, Invidious, Audius, Archive) BEFORE server catalog.
 * - Strictly caps concurrency at `<= 3` with pacing delay between requests.
 * - Stops hitting server automatically if QuotaGuard trips (HTTP 429 / quotaTripped),
 *   seamlessly continuing with client-only providers.
 * - Pause / Resume / Cancel controls.
 * - Persists job progress in IndexedDB (`klyx_import_match_jobs_v1`, with in-memory
 *   fallback) so closing and reopening the app resumes without redoing matched items.
 */

export const MAX_MATCH_CONCURRENCY = 3;
export const DEFAULT_PACING_DELAY_MS = 180;

export interface SearchProviderAdapterResult {
  candidates: MatchCandidateLike[];
  quotaTripped?: boolean;
}

export interface MatchSearchAdapters {
  searchClient: (query: string, signal?: AbortSignal) => Promise<SearchProviderAdapterResult>;
  searchServer: (query: string, signal?: AbortSignal) => Promise<SearchProviderAdapterResult>;
}

export interface MatchJobProgress {
  playlistId: string;
  status: 'idle' | 'running' | 'paused' | 'completed' | 'cancelled';
  total: number;
  processed: number;
  ready: number;
  review: number;
  unmatched: number;
  serverQuotaPaused: boolean;
  updatedAt: number;
}

export interface PersistedMatchJobState {
  playlistId: string;
  completedTrackIds: string[];
  status: MatchJobProgress['status'];
  serverQuotaPaused: boolean;
  updatedAt: number;
}

const IDB_NAME = 'klyx_import_match_jobs_v1';
const IDB_STORE = 'jobs';
const memoryFallbackStore = new Map<string, PersistedMatchJobState>();

function openJobsDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'playlistId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveMatchJobState(state: PersistedMatchJobState): Promise<void> {
  memoryFallbackStore.set(state.playlistId, state);
  const db = await openJobsDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(state);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

const debouncedJobWriter = new DebouncedDiskWriter<PersistedMatchJobState>(
  async (_key, state) => {
    await saveMatchJobState(state);
  },
  300
);

/**
 * Debounced IndexedDB state writer for large (>500 track) Spotify sync jobs,
 * preventing disk I/O thrashing during rapid batch matching.
 */
export function scheduleDebouncedMatchJobSave(state: PersistedMatchJobState): void {
  memoryFallbackStore.set(state.playlistId, state);
  debouncedJobWriter.schedule(state.playlistId, state);
}

export async function flushDebouncedMatchJobSaves(playlistId?: string): Promise<void> {
  await debouncedJobWriter.flush(playlistId);
}

export async function loadMatchJobState(
  playlistId: string
): Promise<PersistedMatchJobState | null> {
  const db = await openJobsDb();
  if (db) {
    const fromIdb = await new Promise<PersistedMatchJobState | null>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(playlistId);
        req.onsuccess = () =>
          resolve((req.result as PersistedMatchJobState | undefined) ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (fromIdb) {
      memoryFallbackStore.set(playlistId, fromIdb);
      return fromIdb;
    }
  }
  return memoryFallbackStore.get(playlistId) ?? null;
}

export async function clearMatchJobState(playlistId: string): Promise<void> {
  memoryFallbackStore.delete(playlistId);
  const db = await openJobsDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(playlistId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function toReviewCandidate(c: MatchCandidateLike, score: number): TrackImportReviewCandidate {
  return {
    id: c.id,
    videoId: c.videoId,
    title: c.title,
    artist: c.artist,
    duration: c.duration,
    artworkUrl: c.artworkUrl,
    artworkHdUrl: c.artworkHdUrl,
    streamUrl: c.streamUrl,
    source: c.source,
    providerId: c.providerId,
    score,
  };
}

/**
 * Default client-first + server-fallback adapters using KLYX's real source registry.
 */
export function createDefaultMatchAdapters(): MatchSearchAdapters {
  return {
    async searchClient(query: string, signal?: AbortSignal): Promise<SearchProviderAdapterResult> {
      const settled = await Promise.allSettled([
        withTimeout(pipedProvider.search(query, { limit: 6, signal }), 3800, 'import-piped'),
        withTimeout(invidiousProvider.search(query, { limit: 6, signal }), 3800, 'import-inv'),
        withTimeout(audiusProvider.search(query, { limit: 4, signal }), 3200, 'import-audius'),
        withTimeout(archiveProvider.search(query, { limit: 3, signal }), 3200, 'import-archive'),
      ]);

      const candidates: MatchCandidateLike[] = [];
      const seen = new Set<string>();
      for (const res of settled) {
        if (res.status !== 'fulfilled') continue;
        for (const t of res.value.tracks) {
          const key = t.videoId || t.id;
          if (seen.has(key)) continue;
          seen.add(key);
          candidates.push(t);
        }
      }
      return { candidates };
    },

    async searchServer(query: string, signal?: AbortSignal): Promise<SearchProviderAdapterResult> {
      try {
        const res = await withTimeout(
          serverCatalogProvider.search(query, { limit: 6, signal }),
          4500,
          'import-server'
        );
        return { candidates: res.tracks };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const quotaTripped = /429|quota|rate.?limit/i.test(msg);
        return { candidates: [], quotaTripped };
      }
    },
  };
}

/**
 * Resolves a single pending track on demand (used when user taps a pending track to play,
 * or inside the batch scheduler). Client-first, then server only if client didn't reach >= 0.85
 * and server quota has not tripped.
 */
export async function resolveSingleImportedTrack(
  track: Track,
  options?: {
    adapters?: MatchSearchAdapters;
    allowServer?: boolean;
    signal?: AbortSignal;
  }
): Promise<{
  updatedTrack: Track;
  quotaTripped: boolean;
  matchedBy: 'client' | 'server';
}> {
  const adapters = options?.adapters ?? createDefaultMatchAdapters();
  const allowServer = options?.allowServer !== false;
  const entry = {
    title: track.title,
    artist: track.artist,
    durationSec: track.duration > 0 ? track.duration : undefined,
    isrc: track.importMeta?.isrc,
  };
  const query = buildImportSearchQuery(entry);

  // 1. Client-first search
  const clientRes = await adapters.searchClient(query, options?.signal).catch(() => ({
    candidates: [] as MatchCandidateLike[],
  }));

  let scored = clientRes.candidates
    .map((c) => ({ candidate: c, score: scoreImportCandidate(entry, c) }))
    .sort((a, b) => b.score - a.score);

  let best = scored[0] || null;
  let matchedBy: 'client' | 'server' = 'client';
  let quotaTripped = false;

  // 2. Fallback to server ONLY if client didn't achieve auto-match (>= 0.85) and server is allowed
  if ((!best || best.score < MATCH_AUTO_THRESHOLD) && allowServer && !options?.signal?.aborted) {
    const serverRes = await adapters.searchServer(query, options?.signal).catch(() => ({
      candidates: [] as MatchCandidateLike[],
      quotaTripped: false,
    }));

    if (serverRes.quotaTripped) {
      quotaTripped = true;
    }

    if (serverRes.candidates.length > 0) {
      const seenIds = new Set(clientRes.candidates.map((c) => c.videoId || c.id));
      const merged = [...clientRes.candidates];
      for (const sc of serverRes.candidates) {
        const key = sc.videoId || sc.id;
        if (!seenIds.has(key)) {
          seenIds.add(key);
          merged.push(sc);
        }
      }
      scored = merged
        .map((c) => ({ candidate: c, score: scoreImportCandidate(entry, c) }))
        .sort((a, b) => b.score - a.score);
      const nextBest = scored[0] || null;
      if (nextBest && (!best || nextBest.score > best.score)) {
        best = nextBest;
        matchedBy = 'server';
      }
    }
  }

  const reviewCandidates = scored
    .filter((s) => s.score >= 0.45)
    .slice(0, 4)
    .map((s) => toReviewCandidate(s.candidate, s.score));

  const updatedTrack = applyResolvedCandidateToTrack(
    track,
    best?.candidate ?? null,
    best?.score ?? 0,
    matchedBy,
    reviewCandidates
  );

  return { updatedTrack, quotaTripped, matchedBy };
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export interface LazyMatchSchedulerOptions {
  playlistId: string;
  tracks: Track[];
  concurrency?: number;
  pacingDelayMs?: number;
  adapters?: MatchSearchAdapters;
  onTrackResolved?: (trackId: string, updatedTrack: Track) => void;
  onProgress?: (progress: MatchJobProgress) => void;
}

/**
 * I10: Controlled batch matcher for "Siapkan semua".
 * Enforces concurrency <= 3, pacing delay, automatic server QuotaGuard backoff,
 * pause/resume/cancel, and IndexedDB checkpoint persistence.
 */
export class LazyMatchScheduler {
  private readonly playlistId: string;
  private readonly tracks: Track[];
  private readonly concurrency: number;
  private readonly pacingDelayMs: number;
  private readonly adapters: MatchSearchAdapters;
  private readonly onTrackResolved?: (trackId: string, updatedTrack: Track) => void;
  private readonly onProgress?: (progress: MatchJobProgress) => void;

  private status: MatchJobProgress['status'] = 'idle';
  private serverQuotaPaused = false;
  private abortController: AbortController | null = null;
  private pauseWaiters: Array<() => void> = [];
  private completedIds = new Set<string>();
  private counts = { ready: 0, review: 0, unmatched: 0 };
  private runningPromise: Promise<MatchJobProgress> | null = null;

  constructor(opts: LazyMatchSchedulerOptions) {
    this.playlistId = opts.playlistId;
    this.tracks = opts.tracks;
    this.concurrency = Math.max(1, Math.min(MAX_MATCH_CONCURRENCY, opts.concurrency ?? MAX_MATCH_CONCURRENCY));
    this.pacingDelayMs = Math.max(0, opts.pacingDelayMs ?? DEFAULT_PACING_DELAY_MS);
    this.adapters = opts.adapters ?? createDefaultMatchAdapters();
    this.onTrackResolved = opts.onTrackResolved;
    this.onProgress = opts.onProgress;
  }

  getProgress(): MatchJobProgress {
    return {
      playlistId: this.playlistId,
      status: this.status,
      total: this.tracks.length,
      processed: this.completedIds.size,
      ready: this.counts.ready,
      review: this.counts.review,
      unmatched: this.counts.unmatched,
      serverQuotaPaused: this.serverQuotaPaused,
      updatedAt: Date.now(),
    };
  }

  isPaused(): boolean {
    return this.status === 'paused';
  }

  pause(): void {
    if (this.status !== 'running' && this.status !== 'idle') return;
    this.status = 'paused';
    this.emitProgress();
    void this.persist();
  }

  resume(): void {
    if (this.status !== 'paused') return;
    this.status = 'running';
    const waiters = this.pauseWaiters.splice(0, this.pauseWaiters.length);
    for (const wake of waiters) wake();
    this.emitProgress();
    void this.persist();
  }

  togglePause(): MatchJobProgress['status'] {
    if (this.status === 'paused') {
      this.resume();
    } else if (this.status === 'running') {
      this.pause();
    }
    return this.status;
  }

  cancel(): void {
    this.status = 'cancelled';
    this.abortController?.abort();
    const waiters = this.pauseWaiters.splice(0, this.pauseWaiters.length);
    for (const wake of waiters) wake();
    this.emitProgress();
    void this.persist();
  }

  private isCancelled(): boolean {
    return this.status === 'cancelled';
  }

  private async waitIfPaused(): Promise<void> {
    if (this.status !== 'paused') return;
    await new Promise<void>((resolve) => {
      this.pauseWaiters.push(resolve);
    });
  }

  private emitProgress(): void {
    this.onProgress?.(this.getProgress());
  }

  private async persist(): Promise<void> {
    await saveMatchJobState({
      playlistId: this.playlistId,
      completedTrackIds: Array.from(this.completedIds),
      status: this.status,
      serverQuotaPaused: this.serverQuotaPaused,
      updatedAt: Date.now(),
    });
  }

  start(): Promise<MatchJobProgress> {
    if (this.runningPromise) return this.runningPromise;
    this.runningPromise = this.runInternal();
    return this.runningPromise;
  }

  private async runInternal(): Promise<MatchJobProgress> {
    this.abortController = new AbortController();
    const saved = await loadMatchJobState(this.playlistId);
    if (saved) {
      for (const id of saved.completedTrackIds) {
        this.completedIds.add(id);
      }
      if (saved.serverQuotaPaused) {
        this.serverQuotaPaused = true;
      }
    }

    // Account for tracks already resolved before starting
    for (const t of this.tracks) {
      if (!isTrackLazyPending(t) || t.importMeta?.status === 'ready') {
        this.completedIds.add(t.id);
        this.counts.ready++;
      } else if (this.completedIds.has(t.id)) {
        if (t.importMeta?.status === 'review') this.counts.review++;
        else if (t.importMeta?.status === 'unmatched') this.counts.unmatched++;
      }
    }

    const queue = this.tracks.filter(
      (t) => isTrackLazyPending(t) && !this.completedIds.has(t.id)
    );

    this.status = 'running';
    this.emitProgress();

    let cursor = 0;

    const worker = async () => {
      while (true) {
        await this.waitIfPaused();
        if (this.status !== 'running' || this.abortController?.signal.aborted) {
          return;
        }
        const idx = cursor++;
        if (idx >= queue.length) return;
        const track = queue[idx];

        const { updatedTrack, quotaTripped } = await resolveSingleImportedTrack(track, {
          adapters: this.adapters,
          allowServer: !this.serverQuotaPaused,
          signal: this.abortController?.signal,
        });

        if (this.isCancelled() || this.abortController?.signal.aborted) {
          return;
        }

        if (quotaTripped && !this.serverQuotaPaused) {
          this.serverQuotaPaused = true;
        }

        this.completedIds.add(track.id);
        const st = updatedTrack.importMeta?.status;
        if (st === 'ready') this.counts.ready++;
        else if (st === 'review') this.counts.review++;
        else this.counts.unmatched++;

        this.onTrackResolved?.(track.id, updatedTrack);
        this.emitProgress();
        await this.persist();

        if (this.pacingDelayMs > 0 && idx < queue.length - 1) {
          await sleep(this.pacingDelayMs, this.abortController?.signal);
        }
      }
    };

    const workers = Array.from({ length: Math.min(this.concurrency, Math.max(1, queue.length)) }, () =>
      worker()
    );
    await Promise.all(workers);

    if (this.status === 'running') {
      this.status = 'completed';
    }
    this.emitProgress();
    await this.persist();
    return this.getProgress();
  }
}
