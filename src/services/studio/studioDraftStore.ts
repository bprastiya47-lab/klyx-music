import { readSafeJson, writeSafeJson } from '../../utils/safeStorage';

export const STUDIO_HISTORY_LIMIT = 20;

export interface StudioHistoryStack<T> {
  past: T[];
  present: T;
  future: T[];
}

export function createStudioHistory<T>(initialState: T): StudioHistoryStack<T> {
  return {
    past: [],
    present: initialState,
    future: [],
  };
}

export function pushStudioHistory<T>(
  stack: StudioHistoryStack<T>,
  nextState: T,
  maxSteps = STUDIO_HISTORY_LIMIT
): StudioHistoryStack<T> {
  const limit = Math.max(1, maxSteps);
  const nextPast = [...stack.past, stack.present];
  const trimmedPast =
    nextPast.length > limit ? nextPast.slice(nextPast.length - limit) : nextPast;
  return {
    past: trimmedPast,
    present: nextState,
    future: [],
  };
}

export function undoStudioHistory<T>(stack: StudioHistoryStack<T>): StudioHistoryStack<T> {
  if (stack.past.length === 0) return stack;
  const previous = stack.past[stack.past.length - 1];
  const nextPast = stack.past.slice(0, stack.past.length - 1);
  return {
    past: nextPast,
    present: previous,
    future: [stack.present, ...stack.future].slice(0, STUDIO_HISTORY_LIMIT),
  };
}

export function redoStudioHistory<T>(stack: StudioHistoryStack<T>): StudioHistoryStack<T> {
  if (stack.future.length === 0) return stack;
  const [nextPresent, ...restFuture] = stack.future;
  return {
    past: [...stack.past, stack.present].slice(-STUDIO_HISTORY_LIMIT),
    present: nextPresent,
    future: restFuture,
  };
}

export function canUndoStudioHistory<T>(stack: StudioHistoryStack<T>): boolean {
  return stack.past.length > 0;
}

export function canRedoStudioHistory<T>(stack: StudioHistoryStack<T>): boolean {
  return stack.future.length > 0;
}

// ============================================================================
// INDEXEDDB STUDIO DRAFT AUTO-SAVE (WITH SAFESTORAGE FALLBACK)
// ============================================================================

const DRAFT_DB_NAME = 'refourx_studio_drafts_v13';
const DRAFT_STORE_NAME = 'drafts';
const FALLBACK_KEY_PREFIX = 'rfx_studio_draft_fallback_';

export interface StoredStudioDraft<T = Record<string, unknown>> {
  id: string;
  trackId?: string;
  updatedAt: number;
  payload: T;
}

const memoryDraftFallback = new Map<string, StoredStudioDraft>();

function openDraftDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DRAFT_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(DRAFT_STORE_NAME)) {
          db.createObjectStore(DRAFT_STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveStudioDraft<T extends Record<string, unknown>>(
  draftId: string,
  payload: T,
  trackId?: string
): Promise<StoredStudioDraft<T>> {
  const record: StoredStudioDraft<T> = {
    id: draftId,
    trackId,
    updatedAt: Date.now(),
    payload,
  };
  memoryDraftFallback.set(draftId, record);

  const db = await openDraftDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(DRAFT_STORE_NAME, 'readwrite');
        tx.objectStore(DRAFT_STORE_NAME).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  } else {
    writeSafeJson(`${FALLBACK_KEY_PREFIX}${draftId}`, record);
  }
  return record;
}

export async function loadStudioDraft<T extends Record<string, unknown>>(
  draftId: string
): Promise<StoredStudioDraft<T> | null> {
  const db = await openDraftDb();
  if (db) {
    const idbRes = await new Promise<StoredStudioDraft<T> | null>((resolve) => {
      try {
        const tx = db.transaction(DRAFT_STORE_NAME, 'readonly');
        const req = tx.objectStore(DRAFT_STORE_NAME).get(draftId);
        req.onsuccess = () => resolve((req.result as StoredStudioDraft<T>) ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (idbRes) return idbRes;
  }

  const mem = memoryDraftFallback.get(draftId) as StoredStudioDraft<T> | undefined;
  if (mem) return mem;
  return readSafeJson<StoredStudioDraft<T> | null>(`${FALLBACK_KEY_PREFIX}${draftId}`, null);
}

export async function deleteStudioDraft(draftId: string): Promise<void> {
  memoryDraftFallback.delete(draftId);
  const db = await openDraftDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(DRAFT_STORE_NAME, 'readwrite');
        tx.objectStore(DRAFT_STORE_NAME).delete(draftId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}
