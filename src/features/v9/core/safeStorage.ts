/**
 * Universal key-value storage wrapper that uses browser `localStorage` when available
 * and falls back seamlessly to an in-memory Map in Node/Vitest or restricted WebViews.
 */

const memoryStore = new Map<string, string>();

function hasBrowserLocalStorage(): boolean {
  try {
    return (
      typeof localStorage !== 'undefined' &&
      localStorage !== null &&
      typeof localStorage.getItem === 'function' &&
      typeof localStorage.setItem === 'function'
    );
  } catch {
    return false;
  }
}

export function readSafeStorage(key: string): string | null {
  if (hasBrowserLocalStorage()) {
    try {
      const val = localStorage.getItem(key);
      if (val !== null) return val;
    } catch {
      // Fallback to memory
    }
  }
  return memoryStore.get(key) ?? null;
}

export function writeSafeStorage(key: string, value: string): void {
  memoryStore.set(key, value);
  if (hasBrowserLocalStorage()) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Non-fatal quota error
    }
  }
}

export function removeSafeStorage(key: string): void {
  memoryStore.delete(key);
  if (hasBrowserLocalStorage()) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore
    }
  }
}

export function clearSafeMemoryStorage(): void {
  memoryStore.clear();
  if (hasBrowserLocalStorage()) {
    try {
      localStorage.clear();
    } catch {
      // Ignore
    }
  }
}
