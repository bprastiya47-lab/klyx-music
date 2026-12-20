import { Capacitor, registerPlugin } from '@capacitor/core';
import { checkAndRequestPersistentStorage } from '../storagePersistence';

/**
 * TAKT v5 S15: Zero-LocalStorage Cross-Platform Encrypted Token Vault.
 * - Windows Electron: `electron.safeStorage` (DPAPI) via validated IPC; falls back to WebCrypto+IDB with warning if DPAPI unavailable.
 * - Android APK: native `TaktVault` Capacitor plugin (AndroidKeyStore AES-256-GCM + private SharedPreferences).
 * - Web/PWA/iOS: IndexedDB + non-extractable WebCrypto AES-256-GCM CryptoKey (stored via structured clone).
 * - NEVER writes raw tokens or keys to localStorage or sessionStorage.
 */

export type TokenProvider =
  | 'google'
  | 'discord'
  | 'spotify'
  | 'youtube_music'
  | 'supabase'
  | 'lastfm'
  | 'pkce_pending';

export type VaultBackendKind =
  | 'electron-dpapi'
  | 'android-keystore'
  | 'web-idb-crypto'
  | 'memory';

export interface StoredOAuthToken {
  accessToken: string;
  refreshToken?: string;
  expiresAtMs: number;
  scope?: string;
}

export interface VaultBackend {
  readonly kind: VaultBackendKind;
  readonly persistent: boolean;
  set(provider: TokenProvider, jsonValue: string): Promise<boolean>;
  get(provider: TokenProvider): Promise<string | null>;
  delete(provider: TokenProvider): Promise<void>;
  clearAll(): Promise<void>;
}

export interface VaultDiagnostics {
  backend: VaultBackendKind;
  persistent: boolean;
  warning: string | null;
}

interface DesktopVaultBridge {
  vaultSet?: (provider: string, jsonValue: string) => Promise<boolean>;
  vaultGet?: (provider: string) => Promise<string | null>;
  vaultDelete?: (provider: string) => Promise<boolean>;
  vaultClearAll?: () => Promise<boolean>;
}

interface NativeAndroidVaultPlugin {
  set(options: { provider: string; json: string }): Promise<{ ok: boolean }>;
  get(options: { provider: string }): Promise<{ json: string | null }>;
  delete(options: { provider: string }): Promise<{ ok: boolean }>;
  clearAll(): Promise<{ ok: boolean }>;
}

const ALL_PROVIDERS: TokenProvider[] = [
  'google',
  'discord',
  'spotify',
  'youtube_music',
  'supabase',
  'lastfm',
  'pkce_pending',
];

const memoryVault = new Map<TokenProvider, string>();
let activeVaultKind: VaultBackendKind = 'memory';
let activeVaultWarning: string | null = null;
let persistenceRequested = false;

const IDB_NAME = 'takt_secure_vault_v1';
const IDB_VERSION = 1;
const STORE_KEYS = 'keys';
const STORE_ENTRIES = 'entries';
const MASTER_KEY_ID = 'aes_gcm_master_v1';

let nativeVaultPlugin: NativeAndroidVaultPlugin | null = null;

function getNativeAndroidVault(): NativeAndroidVaultPlugin | null {
  if (!Capacitor.isNativePlatform()) return null;
  if (!nativeVaultPlugin) {
    nativeVaultPlugin = registerPlugin<NativeAndroidVaultPlugin>('TaktVault');
  }
  return nativeVaultPlugin;
}

function getDesktopVault(): DesktopVaultBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as unknown as { taktDesktop?: DesktopVaultBridge }).taktDesktop;
  return bridge && typeof bridge.vaultSet === 'function' ? bridge : null;
}

function canUseWebIdbCrypto(): boolean {
  return (
    typeof indexedDB !== 'undefined' &&
    typeof crypto !== 'undefined' &&
    Boolean(crypto.subtle) &&
    typeof crypto.subtle.generateKey === 'function'
  );
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_KEYS)) {
        db.createObjectStore(STORE_KEYS);
      }
      if (!db.objectStoreNames.contains(STORE_ENTRIES)) {
        db.createObjectStore(STORE_ENTRIES);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
  });
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  const db = await openVaultDb();
  try {
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => reject(req.error || new Error('IndexedDB read failed'));
    });
  } finally {
    db.close();
  }
}

async function idbPut<T>(storeName: string, key: string, value: T): Promise<void> {
  const db = await openVaultDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB write failed'));
    });
  } finally {
    db.close();
  }
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  const db = await openVaultDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB delete failed'));
    });
  } finally {
    db.close();
  }
}

async function idbClear(storeName: string): Promise<void> {
  const db = await openVaultDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB clear failed'));
    });
  } finally {
    db.close();
  }
}

async function getOrCreateWebMasterKey(): Promise<CryptoKey> {
  const existing = await idbGet<CryptoKey>(STORE_KEYS, MASTER_KEY_ID);
  if (existing) return existing;
  // Non-extractable AES-256-GCM key persisted via IndexedDB structured clone
  const created = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  await idbPut(STORE_KEYS, MASTER_KEY_ID, created);
  return created;
}

interface EncryptedRecord {
  iv: Uint8Array;
  ciphertext: ArrayBuffer;
  v: 1;
}

export const webIdbCryptoBackend: VaultBackend = {
  kind: 'web-idb-crypto',
  persistent: true,
  async set(provider, jsonValue) {
    if (!canUseWebIdbCrypto()) return false;
    if (!persistenceRequested) {
      persistenceRequested = true;
      void checkAndRequestPersistentStorage();
    }
    const key = await getOrCreateWebMasterKey();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(jsonValue);
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
    await idbPut<EncryptedRecord>(STORE_ENTRIES, provider, { iv, ciphertext, v: 1 });
    return true;
  },
  async get(provider) {
    if (!canUseWebIdbCrypto()) return null;
    const rec = await idbGet<EncryptedRecord>(STORE_ENTRIES, provider);
    if (!rec?.iv || !rec?.ciphertext) return null;
    try {
      const key = await getOrCreateWebMasterKey();
      const iv = rec.iv instanceof Uint8Array ? rec.iv : new Uint8Array(rec.iv);
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: new Uint8Array(iv) },
        key,
        rec.ciphertext
      );
      return new TextDecoder().decode(plain);
    } catch {
      await idbDelete(STORE_ENTRIES, provider).catch(() => {});
      return null;
    }
  },
  async delete(provider) {
    if (!canUseWebIdbCrypto()) return;
    await idbDelete(STORE_ENTRIES, provider).catch(() => {});
  },
  async clearAll() {
    if (!canUseWebIdbCrypto()) return;
    await idbClear(STORE_ENTRIES).catch(() => {});
  },
};

const electronDpapiBackend: VaultBackend = {
  kind: 'electron-dpapi',
  persistent: true,
  async set(provider, jsonValue) {
    const desktop = getDesktopVault();
    if (!desktop?.vaultSet) return false;
    const ok = await desktop.vaultSet(provider, jsonValue);
    return Boolean(ok);
  },
  async get(provider) {
    const desktop = getDesktopVault();
    if (!desktop?.vaultGet) return null;
    return (await desktop.vaultGet(provider)) ?? null;
  },
  async delete(provider) {
    const desktop = getDesktopVault();
    if (desktop?.vaultDelete) {
      await desktop.vaultDelete(provider);
    }
  },
  async clearAll() {
    const desktop = getDesktopVault();
    if (desktop?.vaultClearAll) {
      await desktop.vaultClearAll();
      return;
    }
    if (desktop?.vaultDelete) {
      await Promise.allSettled(ALL_PROVIDERS.map((p) => desktop.vaultDelete!(p)));
    }
  },
};

const androidKeystoreBackend: VaultBackend = {
  kind: 'android-keystore',
  persistent: true,
  async set(provider, jsonValue) {
    const plugin = getNativeAndroidVault();
    if (!plugin) return false;
    const res = await plugin.set({ provider, json: jsonValue });
    return Boolean(res?.ok);
  },
  async get(provider) {
    const plugin = getNativeAndroidVault();
    if (!plugin) return null;
    const res = await plugin.get({ provider });
    return typeof res?.json === 'string' ? res.json : null;
  },
  async delete(provider) {
    const plugin = getNativeAndroidVault();
    if (plugin) {
      await plugin.delete({ provider });
    }
  },
  async clearAll() {
    const plugin = getNativeAndroidVault();
    if (plugin) {
      await plugin.clearAll();
    }
  },
};

const memoryBackend: VaultBackend = {
  kind: 'memory',
  persistent: false,
  async set(provider, jsonValue) {
    memoryVault.set(provider, jsonValue);
    return true;
  },
  async get(provider) {
    return memoryVault.get(provider) ?? null;
  },
  async delete(provider) {
    memoryVault.delete(provider);
  },
  async clearAll() {
    memoryVault.clear();
  },
};

export function resolvePrimaryBackend(): VaultBackend {
  if (getDesktopVault()) return electronDpapiBackend;
  if (getNativeAndroidVault()) return androidKeystoreBackend;
  if (canUseWebIdbCrypto()) return webIdbCryptoBackend;
  return memoryBackend;
}

export async function saveRawVaultEntry(
  provider: TokenProvider,
  jsonValue: string
): Promise<VaultBackendKind> {
  memoryVault.set(provider, jsonValue);
  const primary = resolvePrimaryBackend();

  if (primary.kind === 'electron-dpapi') {
    try {
      const ok = await primary.set(provider, jsonValue);
      if (ok) {
        activeVaultKind = 'electron-dpapi';
        activeVaultWarning = null;
        return 'electron-dpapi';
      }
      // safeStorage.isEncryptionAvailable() returned false -> fall back to encrypted Web IDB with warning
      if (canUseWebIdbCrypto()) {
        await webIdbCryptoBackend.set(provider, jsonValue);
        activeVaultKind = 'web-idb-crypto';
        activeVaultWarning =
          'Enkripsi OS (safeStorage) tidak tersedia; sesi disimpan di brankas IndexedDB terenkripsi.';
        return 'web-idb-crypto';
      }
      activeVaultKind = 'memory';
      activeVaultWarning =
        'Enkripsi OS tidak tersedia; sesi tidak akan diingat setelah aplikasi ditutup.';
      return 'memory';
    } catch {
      if (canUseWebIdbCrypto()) {
        try {
          await webIdbCryptoBackend.set(provider, jsonValue);
          activeVaultKind = 'web-idb-crypto';
          activeVaultWarning =
            'Brankas DPAPI gagal; beralih ke brankas IndexedDB terenkripsi.';
          return 'web-idb-crypto';
        } catch {
          // Fall through to memory warning
        }
      }
      activeVaultKind = 'memory';
      activeVaultWarning = 'Gagal menulis brankas; sesi hanya disimpan sementara di memori.';
      return 'memory';
    }
  }

  if (primary.kind === 'android-keystore') {
    try {
      const ok = await primary.set(provider, jsonValue);
      if (ok) {
        activeVaultKind = 'android-keystore';
        activeVaultWarning = null;
        return 'android-keystore';
      }
    } catch {
      // Fall back to WebCrypto IDB inside WebView with warning
    }
    if (canUseWebIdbCrypto()) {
      try {
        await webIdbCryptoBackend.set(provider, jsonValue);
        activeVaultKind = 'web-idb-crypto';
        activeVaultWarning =
          'Android Keystore tidak merespons; menggunakan brankas IndexedDB terenkripsi.';
        return 'web-idb-crypto';
      } catch {
        // Fall through
      }
    }
    activeVaultKind = 'memory';
    activeVaultWarning = 'Penyimpanan aman gagal; sesi tidak akan diingat setelah aplikasi ditutup.';
    return 'memory';
  }

  if (primary.kind === 'web-idb-crypto') {
    try {
      await primary.set(provider, jsonValue);
      activeVaultKind = 'web-idb-crypto';
      activeVaultWarning = null;
      return 'web-idb-crypto';
    } catch {
      activeVaultKind = 'memory';
      activeVaultWarning =
        'IndexedDB tidak tersedia (mode privat); sesi tidak akan diingat setelah browser ditutup.';
      return 'memory';
    }
  }

  activeVaultKind = 'memory';
  activeVaultWarning =
    'Penyimpanan persisten tidak tersedia; sesi tidak akan diingat setelah aplikasi ditutup.';
  return 'memory';
}

export async function getRawVaultEntry(provider: TokenProvider): Promise<string | null> {
  const mem = memoryVault.get(provider);
  if (mem !== undefined) return mem;

  const primary = resolvePrimaryBackend();
  try {
    const raw = await primary.get(provider);
    if (raw) {
      activeVaultKind = primary.kind;
      memoryVault.set(provider, raw);
      return raw;
    }
  } catch {
    // Try secondary WebCrypto IDB when Electron/Android fell back
  }

  if (primary.kind !== 'web-idb-crypto' && canUseWebIdbCrypto()) {
    try {
      const fallbackRaw = await webIdbCryptoBackend.get(provider);
      if (fallbackRaw) {
        activeVaultKind = 'web-idb-crypto';
        memoryVault.set(provider, fallbackRaw);
        return fallbackRaw;
      }
    } catch {
      return null;
    }
  }

  return null;
}

export async function deleteRawVaultEntry(provider: TokenProvider): Promise<void> {
  memoryVault.delete(provider);
  const primary = resolvePrimaryBackend();
  await Promise.allSettled([
    primary.delete(provider),
    primary.kind !== 'web-idb-crypto' && canUseWebIdbCrypto()
      ? webIdbCryptoBackend.delete(provider)
      : Promise.resolve(),
  ]);
}

export async function saveOAuthToken(
  provider: TokenProvider,
  token: StoredOAuthToken
): Promise<VaultBackendKind> {
  return saveRawVaultEntry(provider, JSON.stringify(token));
}

export async function getOAuthToken(provider: TokenProvider): Promise<StoredOAuthToken | null> {
  const raw = await getRawVaultEntry(provider);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as StoredOAuthToken;
    if (!parsed || typeof parsed.accessToken !== 'string') return null;
    if (parsed.expiresAtMs > Date.now()) return parsed;
    if (!parsed.refreshToken) {
      await deleteRawVaultEntry(provider);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function deleteOAuthToken(provider: TokenProvider): Promise<void> {
  await deleteRawVaultEntry(provider);
}

/**
 * Restores persisted Supabase token from the encrypted vault at startup and triggers
 * an automatic silent refresh when the access token is expired or within `refreshMarginMs`
 * of expiration — ensuring sessions stay alive before `EntryGateScreen` renders.
 */
export async function restoreAndRefreshSupabaseToken(
  refreshFn: () => Promise<{ accessToken: string; refreshToken?: string; expiresAtMs: number } | null>,
  refreshMarginMs = 60_000
): Promise<{
  token: StoredOAuthToken | null;
  refreshed: boolean;
  offlinePreserved: boolean;
}> {
  const stored = await getOAuthToken('supabase').catch(() => null);
  if (!stored) {
    return { token: null, refreshed: false, offlinePreserved: false };
  }

  const needsRefresh = stored.expiresAtMs <= Date.now() + refreshMarginMs;
  if (!needsRefresh) {
    return { token: stored, refreshed: false, offlinePreserved: false };
  }

  if (!stored.refreshToken) {
    if (stored.expiresAtMs > Date.now()) {
      return { token: stored, refreshed: false, offlinePreserved: false };
    }
    return { token: null, refreshed: false, offlinePreserved: false };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { token: stored, refreshed: false, offlinePreserved: true };
  }

  try {
    const next = await refreshFn();
    if (next?.accessToken) {
      await saveOAuthToken('supabase', next);
      return { token: next, refreshed: true, offlinePreserved: false };
    }
  } catch {
    // Preserve stored refreshable token on transient network failures
    return { token: stored, refreshed: false, offlinePreserved: true };
  }

  return { token: stored, refreshed: false, offlinePreserved: false };
}

export async function clearAllVaultTokens(): Promise<void> {
  memoryVault.clear();
  const primary = resolvePrimaryBackend();
  await Promise.allSettled([
    primary.clearAll(),
    primary.kind !== 'web-idb-crypto' && canUseWebIdbCrypto()
      ? webIdbCryptoBackend.clearAll()
      : Promise.resolve(),
  ]);
}

export function clearMemoryVault(): void {
  memoryVault.clear();
}

export function getVaultDiagnostics(): VaultDiagnostics {
  const primary = resolvePrimaryBackend();
  const backend = activeVaultKind === 'memory' && primary.kind !== 'memory' && !activeVaultWarning
    ? primary.kind
    : activeVaultKind;
  return {
    backend,
    persistent: backend !== 'memory',
    warning: activeVaultWarning,
  };
}

// ============================================================================
// PORTABLE WEB CRYPTO AES-256-GCM HELPERS (Sprint 5C)
// ============================================================================

export interface AesGcmVaultEnvelope {
  alg: 'AES-256-GCM';
  ivBase64: string;
  ciphertextBase64: string;
}

function encodeBase64Bytes(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function decodeBase64Bytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function generateVaultAesGcmKey(extractable = false): Promise<CryptoKey> {
  return crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    extractable,
    ['encrypt', 'decrypt']
  );
}

export async function encryptVaultPayloadAesGcm(
  plaintext: string,
  key: CryptoKey
): Promise<AesGcmVaultEnvelope> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    key,
    new TextEncoder().encode(plaintext)
  );
  return {
    alg: 'AES-256-GCM',
    ivBase64: encodeBase64Bytes(iv),
    ciphertextBase64: encodeBase64Bytes(new Uint8Array(encrypted)),
  };
}

export async function decryptVaultPayloadAesGcm(
  envelope: AesGcmVaultEnvelope,
  key: CryptoKey
): Promise<string> {
  if (!envelope || envelope.alg !== 'AES-256-GCM') {
    throw new Error('Amplop enkripsi token tidak valid.');
  }
  const iv = decodeBase64Bytes(envelope.ivBase64);
  const ciphertext = decodeBase64Bytes(envelope.ciphertextBase64);
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    key,
    ciphertext.buffer as ArrayBuffer
  );
  return new TextDecoder().decode(decrypted);
}

