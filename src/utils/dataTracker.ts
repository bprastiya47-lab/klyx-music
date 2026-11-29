import type { DataUsageStats } from '../types/music';

const CACHE_PREFIX = 'takt_api_cache_v1:';
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes strict caching
const EXTRA_SAVER_KEY = 'takt_extra_data_saver_v1';

type Listener = (stats: DataUsageStats) => void;

class SessionDataTracker {
  private stats: DataUsageStats = {
    apiBytes: 0,
    artworkBytes: 0,
    streamBytes: 0,
    offlineDownloadBytes: 0,
    savedByLocalBytes: 0,
  };
  private listeners = new Set<Listener>();
  private countedArtworkUrls = new Set<string>();

  public getStats(): DataUsageStats {
    return { ...this.stats };
  }

  public getTotalBytes(): number {
    return (
      this.stats.apiBytes +
      this.stats.artworkBytes +
      this.stats.streamBytes +
      this.stats.offlineDownloadBytes
    );
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.getStats());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit() {
    const snapshot = this.getStats();
    this.listeners.forEach((fn) => fn(snapshot));
  }

  public addApiBytes(bytes: number) {
    if (bytes <= 0) return;
    this.stats.apiBytes += bytes;
    this.emit();
  }

  public addArtworkLoad(url: string, estimatedBytes = 14500) {
    if (!url || this.countedArtworkUrls.has(url)) return;
    this.countedArtworkUrls.add(url);
    // Try measuring actual transferSize from Performance API when available
    let measured = estimatedBytes;
    try {
      const entries = performance.getEntriesByName(url) as PerformanceResourceTiming[];
      const latest = entries[entries.length - 1];
      if (latest && latest.transferSize > 0) {
        measured = latest.transferSize;
      }
    } catch {
      // Fallback to compressed 150x150 JPEG estimate (~14.5 KB)
    }
    this.stats.artworkBytes += measured;
    this.emit();
  }

  public addStreamBytes(bytes: number) {
    if (bytes <= 0) return;
    this.stats.streamBytes += bytes;
    this.emit();
  }

  public addOfflineDownloadBytes(bytes: number) {
    if (bytes <= 0) return;
    this.stats.offlineDownloadBytes += bytes;
    this.emit();
  }

  public addSavedByLocalBytes(bytes: number) {
    if (bytes <= 0) return;
    this.stats.savedByLocalBytes += bytes;
    this.emit();
  }

  public resetSession() {
    this.stats = {
      apiBytes: 0,
      artworkBytes: 0,
      streamBytes: 0,
      offlineDownloadBytes: 0,
      savedByLocalBytes: 0,
    };
    this.countedArtworkUrls.clear();
    this.emit();
  }
}

export const dataTracker = new SessionDataTracker();

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  }
  const mb = kb / 1024;
  if (mb < 1024) {
    return `${mb.toFixed(mb < 10 ? 2 : 1)} MB`;
  }
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

// 30-Minute Smart API Cache in localStorage
interface CachedEntry<T> {
  timestamp: number;
  data: T;
}

export function getCachedApiResponse<T>(key: string): { data: T; ageMs: number } | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedEntry<T>;
    const ageMs = Date.now() - parsed.timestamp;
    if (ageMs > CACHE_TTL_MS) {
      localStorage.removeItem(CACHE_PREFIX + key);
      return null;
    }
    return { data: parsed.data, ageMs };
  } catch {
    return null;
  }
}

export function setCachedApiResponse<T>(key: string, data: T): void {
  try {
    const entry: CachedEntry<T> = { timestamp: Date.now(), data };
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(entry));
  } catch {
    // Quota full: clear stale TAKT API cache entries and retry once
    clearApiCache();
    try {
      const entry: CachedEntry<T> = { timestamp: Date.now(), data };
      localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(entry));
    } catch {
      // Ignore storage error
    }
  }
}

export function clearApiCache(): number {
  let removed = 0;
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(CACHE_PREFIX)) keys.push(k);
    }
    keys.forEach((k) => {
      localStorage.removeItem(k);
      removed += 1;
    });
  } catch {
    // Ignore
  }
  return removed;
}

export function loadExtraDataSaver(): boolean {
  try {
    return localStorage.getItem(EXTRA_SAVER_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveExtraDataSaver(enabled: boolean): void {
  try {
    localStorage.setItem(EXTRA_SAVER_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore
  }
}
