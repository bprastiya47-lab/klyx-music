/**
 * SSR & Private-Mode safe localStorage helpers with in-memory fallback.
 */
const memoryFallback = new Map<string, string>();

export function readSafeStorage(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    // Fallback to memory store in restricted WebViews/private mode
  }
  return memoryFallback.get(key) ?? null;
}

export function writeSafeStorage(key: string, value: string): void {
  memoryFallback.set(key, value);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore quota or privacy restrictions
  }
}

export function removeSafeStorage(key: string): void {
  memoryFallback.delete(key);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage restrictions
  }
}
