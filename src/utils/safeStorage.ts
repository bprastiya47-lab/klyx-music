/**
 * Unified, SSR & Private-Mode safe localStorage module for ReFourX.
 * Resilient to `QuotaExceededError`, blocked cookies/storage in restricted WebViews,
 * and automatic legacy `klyx_` / `takt_` -> `refourx_` key migration.
 */
const memoryFallback = new Map<string, string>();

function getNativeLocalStorage(): Storage | null {
  try {
    if (
      typeof window !== 'undefined' &&
      window.localStorage &&
      typeof window.localStorage.getItem === 'function' &&
      typeof window.localStorage.setItem === 'function'
    ) {
      return window.localStorage;
    }
    if (
      typeof localStorage !== 'undefined' &&
      localStorage !== null &&
      typeof localStorage.getItem === 'function' &&
      typeof localStorage.setItem === 'function'
    ) {
      return localStorage;
    }
  } catch {
    // Restricted WebView or browser private mode
  }
  return null;
}

function readRawStorage(key: string): string | null {
  const store = getNativeLocalStorage();
  if (store) {
    try {
      const val = store.getItem(key);
      if (val !== null) return val;
    } catch {
      // Fallback to in-memory store
    }
  }
  return memoryFallback.get(key) ?? null;
}

export function writeSafeStorage(key: string, value: string): boolean {
  memoryFallback.set(key, value);
  const store = getNativeLocalStorage();
  if (!store) return false;
  try {
    store.setItem(key, value);
    return true;
  } catch {
    // Non-fatal QuotaExceededError or private-mode restriction; value remains in memoryFallback
    return false;
  }
}

export function readMigratedStorage(
  primaryKey: string,
  legacyKeys: readonly string[] = []
): string | null {
  const direct = readRawStorage(primaryKey);
  if (direct !== null) return direct;

  const autoLegacyKeys: string[] = [...legacyKeys];
  if (primaryKey.startsWith('refourx_')) {
    const suffix = primaryKey.slice('refourx_'.length);
    const klyxKey = `klyx_${suffix}`;
    const taktKey = `takt_${suffix}`;
    if (!autoLegacyKeys.includes(klyxKey)) autoLegacyKeys.push(klyxKey);
    if (!autoLegacyKeys.includes(taktKey)) autoLegacyKeys.push(taktKey);
  }

  for (const legacyKey of autoLegacyKeys) {
    if (!legacyKey || legacyKey === primaryKey) continue;
    const legacyValue = readRawStorage(legacyKey);
    if (legacyValue !== null) {
      writeSafeStorage(primaryKey, legacyValue);
      return legacyValue;
    }
  }
  return null;
}

export function readSafeStorage(key: string): string | null {
  if (key.startsWith('refourx_')) {
    return readMigratedStorage(key);
  }
  return readRawStorage(key);
}

export function removeSafeStorage(key: string): void {
  memoryFallback.delete(key);
  const store = getNativeLocalStorage();
  if (!store) return;
  try {
    store.removeItem(key);
  } catch {
    // Ignore storage restrictions
  }
}

export function readSafeJson<T>(key: string, fallback: T): T {
  const raw = readSafeStorage(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeSafeJson(key: string, value: unknown): boolean {
  try {
    return writeSafeStorage(key, JSON.stringify(value));
  } catch {
    return false;
  }
}

export function clearSafeMemoryStorage(): void {
  memoryFallback.clear();
  const store = getNativeLocalStorage();
  if (!store) return;
  try {
    store.clear();
  } catch {
    // Ignore storage restrictions
  }
}
