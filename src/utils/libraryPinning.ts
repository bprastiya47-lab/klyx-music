import { readSafeStorage, writeSafeStorage } from './safeStorage';

export type LibraryPinKind = 'playlist' | 'album' | 'artist';

export interface LibraryPinnedItem {
  id: string;
  kind: LibraryPinKind;
  title: string;
  subtitle?: string;
  artworkUrl?: string | null;
  pinnedAt: number;
}

/** Backward/UI alias matching PlaylistsView imports. */
export type PinnedLibraryItem = LibraryPinnedItem;

export const LIBRARY_PIN_STORAGE_KEY = 'refourx_library_pins_v1';
export const MAX_LIBRARY_PINS = 6;

const PIN_KINDS = new Set<string>(['playlist', 'album', 'artist']);

function isPinKind(value: unknown): value is LibraryPinKind {
  return typeof value === 'string' && PIN_KINDS.has(value);
}

export function loadLibraryPins(): LibraryPinnedItem[] {
  try {
    const raw = readSafeStorage(LIBRARY_PIN_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is LibraryPinnedItem =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          isPinKind(item.kind) &&
          typeof item.title === 'string'
      )
      .slice(0, MAX_LIBRARY_PINS);
  } catch {
    return [];
  }
}

export function saveLibraryPins(pins: readonly LibraryPinnedItem[]): LibraryPinnedItem[] {
  const clean = pins.slice(0, MAX_LIBRARY_PINS);
  writeSafeStorage(LIBRARY_PIN_STORAGE_KEY, JSON.stringify(clean));
  return clean;
}

/**
 * Checks whether an item is pinned.
 * Supports both `(kind, id, pins?)` and `(id, kind?)` calling conventions.
 */
export function isLibraryItemPinned(
  arg1: string,
  arg2?: string,
  pins?: readonly LibraryPinnedItem[]
): boolean {
  const list = pins ?? loadLibraryPins();
  if (isPinKind(arg1) && typeof arg2 === 'string') {
    return list.some((p) => p.kind === arg1 && p.id === arg2);
  }
  const id = arg1;
  const kind = isPinKind(arg2) ? arg2 : undefined;
  return list.some((p) => p.id === id && (!kind || p.kind === kind));
}

export function toggleLibraryPin(item: Omit<LibraryPinnedItem, 'pinnedAt'>): {
  pinned: boolean;
  pins: LibraryPinnedItem[];
  items: LibraryPinnedItem[];
  limitReached: boolean;
} {
  const existing = loadLibraryPins();
  const idx = existing.findIndex((p) => p.id === item.id && p.kind === item.kind);
  if (idx >= 0) {
    const next = saveLibraryPins(existing.filter((_, i) => i !== idx));
    return { pinned: false, pins: next, items: next, limitReached: false };
  }
  if (existing.length >= MAX_LIBRARY_PINS) {
    return { pinned: false, pins: existing, items: existing, limitReached: true };
  }
  const next = saveLibraryPins([{ ...item, pinnedAt: Date.now() }, ...existing]);
  return { pinned: true, pins: next, items: next, limitReached: false };
}

/**
 * Removes a pinned library item by `(kind, id)` or `(id, kind?)`.
 */
export function removeLibraryPin(arg1: string, arg2?: string): LibraryPinnedItem[] {
  let id = arg1;
  let kind: LibraryPinKind | undefined = isPinKind(arg2) ? arg2 : undefined;
  if (isPinKind(arg1) && typeof arg2 === 'string') {
    kind = arg1;
    id = arg2;
  }
  const next = loadLibraryPins().filter((p) => !(p.id === id && (!kind || p.kind === kind)));
  return saveLibraryPins(next);
}
