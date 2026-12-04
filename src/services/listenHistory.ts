/**
 * Local TAKT Listen History (Shazam-style recognition log, stored 100% on-device).
 */

export interface ListenHistoryEntry {
  id: string;
  title: string;
  artist: string;
  album?: string;
  method: 'acoustid' | 'lrclib' | 'audd' | 'catalog';
  recognizedAt: number;
  videoId?: string;
}

const STORAGE_KEY = 'takt_listen_history_v1';
const MAX_HISTORY = 50;
let memoryHistory: ListenHistoryEntry[] = [];

export function loadListenHistory(): ListenHistoryEntry[] {
  try {
    if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') {
      return [...memoryHistory];
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [...memoryHistory];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as ListenHistoryEntry[]) : [];
  } catch {
    return [...memoryHistory];
  }
}

export function addListenHistoryEntry(entry: Omit<ListenHistoryEntry, 'id' | 'recognizedAt'>): ListenHistoryEntry[] {
  const existing = loadListenHistory();
  const deduped = existing.filter(
    (item) =>
      !(
        item.title.toLowerCase() === entry.title.toLowerCase() &&
        item.artist.toLowerCase() === entry.artist.toLowerCase()
      )
  );
  const next: ListenHistoryEntry[] = [
    {
      ...entry,
      id: `lh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      recognizedAt: Date.now(),
    },
    ...deduped,
  ].slice(0, MAX_HISTORY);

  memoryHistory = next;
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore quota errors
  }
  return next;
}

export function clearListenHistory(): void {
  memoryHistory = [];
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.removeItem === 'function') {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
}
