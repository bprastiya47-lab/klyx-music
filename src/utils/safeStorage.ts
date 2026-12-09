/**
 * SSR & Private-Mode safe localStorage helpers with in-memory fallback
 * and automatic legacy `klyx_` / `takt_` -> `refourx_` key migration.
 */
const memoryFallback = new Map<string, string>();

function readRawStorage(key: string): string | null {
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

export function readMigratedStorage(primaryKey: string, legacyKeys: readonly string[] = []): string | null {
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
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage restrictions
  }
}
