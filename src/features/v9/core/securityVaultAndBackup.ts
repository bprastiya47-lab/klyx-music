import { z } from 'zod';
import { safeJsonParse } from '../../../services/secureBackup';
import { readSafeStorage, removeSafeStorage, writeSafeStorage } from './safeStorage';

/**
 * KLYX v9 Core — Security Vault (PIN + Biometric Lock for Private Chats & Playlists),
 * Active Session & Device Manager, and Encrypted `.klyx` Single-File Backup & Restore
 * (Features 4, 5, 6).
 *
 * Security invariants:
 * - Plaintext PIN is NEVER stored; only PBKDF2-SHA256 (120,000 iterations) salted digest.
 * - `.klyx` backup archive uses AES-256-GCM + PBKDF2-SHA256 (600,000 iterations by default)
 *   and bundles playlists, custom synced lyrics, 10-band EQ/DSP profiles, and listening history.
 */

const VAULT_LOCK_STORAGE_KEY = 'takt_privacy_vault_v9';
const DEVICE_SESSIONS_STORAGE_KEY = 'takt_active_sessions_v9';

export const KLYX_ARCHIVE_FORMAT = 'klyx-encrypted-archive-v9' as const;
export const KLYX_ARCHIVE_PBKDF2_ITERATIONS = 600_000;
const PIN_PBKDF2_ITERATIONS = 120_000;
const MAX_KLYX_ARCHIVE_BYTES = 15 * 1024 * 1024; // 15 MB

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function constantTimeEquals(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

// ============================================================================
// FEATURE 5A: PIN & BIOMETRIC PRIVACY VAULT LOCK (CHAT & PRIVATE PLAYLISTS)
// ============================================================================

export interface PrivacyVaultConfig {
  pinSaltB64: string;
  pinHashB64: string;
  iterations: number;
  biometricEnabled: boolean;
  biometricCredentialId?: string | null;
  lockPrivateChats: boolean;
  lockedPlaylistIds: string[];
  autoLockMinutes: number;
  updatedAt: number;
}

let inMemoryUnlockedUntilMs = 0;

async function derivePinHash(
  pin: string,
  salt: Uint8Array,
  iterations = PIN_PBKDF2_ITERATIONS
): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt.buffer as ArrayBuffer,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return new Uint8Array(bits);
}

export function loadPrivacyVaultConfig(): PrivacyVaultConfig | null {
  try {
    const raw = readSafeStorage(VAULT_LOCK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = safeJsonParse<PrivacyVaultConfig>(raw);
    if (!parsed || typeof parsed.pinHashB64 !== 'string' || typeof parsed.pinSaltB64 !== 'string') {
      return null;
    }
    return {
      ...parsed,
      lockedPlaylistIds: Array.isArray(parsed.lockedPlaylistIds) ? parsed.lockedPlaylistIds : [],
      autoLockMinutes: typeof parsed.autoLockMinutes === 'number' ? parsed.autoLockMinutes : 10,
    };
  } catch {
    return null;
  }
}

export function isPrivacyVaultConfigured(): boolean {
  return loadPrivacyVaultConfig() !== null;
}

export function isPrivacyVaultUnlocked(nowMs = Date.now()): boolean {
  const cfg = loadPrivacyVaultConfig();
  if (!cfg) return true;
  return nowMs < inMemoryUnlockedUntilMs;
}

export function lockPrivacyVaultNow(): void {
  inMemoryUnlockedUntilMs = 0;
}

export async function setupPrivacyVaultPin(
  pin: string,
  options?: {
    lockPrivateChats?: boolean;
    lockedPlaylistIds?: string[];
    biometricEnabled?: boolean;
    autoLockMinutes?: number;
    iterations?: number;
  }
): Promise<PrivacyVaultConfig> {
  const trimmed = pin.trim();
  if (!/^\d{4,8}$/.test(trimmed)) {
    throw new Error('PIN Brankas harus terdiri dari 4 hingga 8 angka.');
  }
  const existing = loadPrivacyVaultConfig();
  const iterations = options?.iterations ?? PIN_PBKDF2_ITERATIONS;
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const digest = await derivePinHash(trimmed, salt, iterations);

  const next: PrivacyVaultConfig = {
    pinSaltB64: toBase64(salt),
    pinHashB64: toBase64(digest),
    iterations,
    biometricEnabled: options?.biometricEnabled ?? existing?.biometricEnabled ?? false,
    biometricCredentialId: existing?.biometricCredentialId ?? null,
    lockPrivateChats: options?.lockPrivateChats ?? existing?.lockPrivateChats ?? true,
    lockedPlaylistIds: options?.lockedPlaylistIds ?? existing?.lockedPlaylistIds ?? [],
    autoLockMinutes: options?.autoLockMinutes ?? existing?.autoLockMinutes ?? 10,
    updatedAt: Date.now(),
  };

  writeSafeStorage(VAULT_LOCK_STORAGE_KEY, JSON.stringify(next));
  inMemoryUnlockedUntilMs = Date.now() + next.autoLockMinutes * 60_000;
  return next;
}

export async function unlockPrivacyVaultWithPin(pin: string): Promise<boolean> {
  const cfg = loadPrivacyVaultConfig();
  if (!cfg) return true;
  const salt = fromBase64(cfg.pinSaltB64);
  const expected = fromBase64(cfg.pinHashB64);
  const actual = await derivePinHash(pin.trim(), salt, cfg.iterations || PIN_PBKDF2_ITERATIONS);
  if (!constantTimeEquals(actual, expected)) {
    return false;
  }
  inMemoryUnlockedUntilMs = Date.now() + Math.max(1, cfg.autoLockMinutes) * 60_000;
  return true;
}

export async function isBiometricUnlockSupported(): Promise<boolean> {
  if (typeof window === 'undefined' || typeof PublicKeyCredential === 'undefined') return false;
  try {
    if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
    return false;
  } catch {
    return false;
  }
}

export async function enrollVaultBiometricPasskey(): Promise<boolean> {
  const cfg = loadPrivacyVaultConfig();
  if (!cfg) {
    throw new Error('Atur PIN Brankas terlebih dahulu sebelum mengaktifkan Biometrik.');
  }
  if (!(await isBiometricUnlockSupported()) || !navigator.credentials?.create) {
    return false;
  }
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const userId = crypto.getRandomValues(new Uint8Array(16));
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { name: 'KLYX Privacy Vault' },
      user: { id: userId, name: 'klyx-local-user', displayName: 'Pendengar KLYX' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
      },
      timeout: 30_000,
    },
  })) as PublicKeyCredential | null;

  if (!cred) return false;
  const updated: PrivacyVaultConfig = {
    ...cfg,
    biometricEnabled: true,
    biometricCredentialId: toBase64(new Uint8Array(cred.rawId)),
    updatedAt: Date.now(),
  };
  writeSafeStorage(VAULT_LOCK_STORAGE_KEY, JSON.stringify(updated));
  return true;
}

export async function unlockPrivacyVaultWithBiometric(): Promise<boolean> {
  const cfg = loadPrivacyVaultConfig();
  if (!cfg || !cfg.biometricEnabled || !navigator.credentials?.get) return false;
  try {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const allowCredentials = cfg.biometricCredentialId
      ? [{ type: 'public-key' as const, id: fromBase64(cfg.biometricCredentialId).buffer as ArrayBuffer }]
      : undefined;
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials,
        userVerification: 'required',
        timeout: 30_000,
      },
    });
    if (!assertion) return false;
    inMemoryUnlockedUntilMs = Date.now() + Math.max(1, cfg.autoLockMinutes) * 60_000;
    return true;
  } catch {
    return false;
  }
}

export function togglePlaylistVaultLock(playlistId: string): PrivacyVaultConfig | null {
  const cfg = loadPrivacyVaultConfig();
  if (!cfg) return null;
  const exists = cfg.lockedPlaylistIds.includes(playlistId);
  const nextIds = exists
    ? cfg.lockedPlaylistIds.filter((id) => id !== playlistId)
    : [...cfg.lockedPlaylistIds, playlistId];
  const updated: PrivacyVaultConfig = {
    ...cfg,
    lockedPlaylistIds: nextIds,
    updatedAt: Date.now(),
  };
  writeSafeStorage(VAULT_LOCK_STORAGE_KEY, JSON.stringify(updated));
  return updated;
}

export function setPrivateChatVaultLock(locked: boolean): PrivacyVaultConfig | null {
  const cfg = loadPrivacyVaultConfig();
  if (!cfg) return null;
  const updated: PrivacyVaultConfig = {
    ...cfg,
    lockPrivateChats: locked,
    updatedAt: Date.now(),
  };
  writeSafeStorage(VAULT_LOCK_STORAGE_KEY, JSON.stringify(updated));
  return updated;
}

export function clearPrivacyVault(): void {
  removeSafeStorage(VAULT_LOCK_STORAGE_KEY);
  inMemoryUnlockedUntilMs = 0;
}

export function isPlaylistProtectedAndLocked(playlistId: string, nowMs = Date.now()): boolean {
  const cfg = loadPrivacyVaultConfig();
  if (!cfg || !cfg.lockedPlaylistIds.includes(playlistId)) return false;
  return !isPrivacyVaultUnlocked(nowMs);
}

export function isPrivateChatProtectedAndLocked(nowMs = Date.now()): boolean {
  const cfg = loadPrivacyVaultConfig();
  if (!cfg || !cfg.lockPrivateChats) return false;
  return !isPrivacyVaultUnlocked(nowMs);
}

// ============================================================================
// FEATURE 5B: ACTIVE SESSION & DEVICE MANAGER
// ============================================================================

export interface ActiveDeviceSession {
  sessionId: string;
  deviceName: string;
  platform: 'Android' | 'iOS' | 'Windows Desktop' | 'Web / PWA';
  lastActiveAt: number;
  createdAt: number;
  isCurrentDevice: boolean;
  revokedAt?: number | null;
}

const CURRENT_SESSION_ID_KEY = 'takt_current_device_session_id_v9';

function detectPlatformLabel(): ActiveDeviceSession['platform'] {
  if (typeof navigator === 'undefined') return 'Web / PWA';
  const ua = navigator.userAgent || '';
  if (/Electron/i.test(ua)) return 'Windows Desktop';
  if (/Android/i.test(ua)) return 'Android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
  return 'Web / PWA';
}

export function getOrCreateCurrentDeviceSessionId(): string {
  try {
    const existing = readSafeStorage(CURRENT_SESSION_ID_KEY);
    if (existing && existing.length >= 8) return existing;
    const bytes = crypto.getRandomValues(new Uint8Array(12));
    const id = `klyx-sess-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
    writeSafeStorage(CURRENT_SESSION_ID_KEY, id);
    return id;
  } catch {
    return 'klyx-sess-local';
  }
}

export function registerOrHeartbeatDeviceSession(customDeviceName?: string): ActiveDeviceSession[] {
  const currentId = getOrCreateCurrentDeviceSessionId();
  const platform = detectPlatformLabel();
  const now = Date.now();
  const existing = listActiveDeviceSessions({ includeRevoked: true });
  const found = existing.find((s) => s.sessionId === currentId);

  const updatedCurrent: ActiveDeviceSession = found
    ? {
        ...found,
        deviceName: customDeviceName || found.deviceName,
        platform,
        lastActiveAt: now,
        isCurrentDevice: true,
        revokedAt: null,
      }
    : {
        sessionId: currentId,
        deviceName: customDeviceName || `KLYX ${platform}`,
        platform,
        createdAt: now,
        lastActiveAt: now,
        isCurrentDevice: true,
        revokedAt: null,
      };

  const merged = [
    updatedCurrent,
    ...existing
      .filter((s) => s.sessionId !== currentId)
      .map((s) => ({ ...s, isCurrentDevice: false })),
  ].slice(0, 12);

  try {
    writeSafeStorage(DEVICE_SESSIONS_STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // Non-fatal quota error
  }
  return merged.filter((s) => !s.revokedAt);
}

export function listActiveDeviceSessions(opts?: { includeRevoked?: boolean }): ActiveDeviceSession[] {
  const currentId = getOrCreateCurrentDeviceSessionId();
  try {
    const raw = readSafeStorage(DEVICE_SESSIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = safeJsonParse<ActiveDeviceSession[]>(raw);
    if (!Array.isArray(parsed)) return [];
    const normalized = parsed
      .filter((s) => s && typeof s.sessionId === 'string')
      .map((s) => ({
        ...s,
        isCurrentDevice: s.sessionId === currentId,
      }));
    return opts?.includeRevoked ? normalized : normalized.filter((s) => !s.revokedAt);
  } catch {
    return [];
  }
}

export function revokeDeviceSession(sessionId: string): ActiveDeviceSession[] {
  const all = listActiveDeviceSessions({ includeRevoked: true });
  const now = Date.now();
  const updated = all.map((s) =>
    s.sessionId === sessionId ? { ...s, revokedAt: now } : s
  );
  try {
    writeSafeStorage(DEVICE_SESSIONS_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Non-fatal
  }
  return updated.filter((s) => !s.revokedAt);
}

export function revokeAllOtherDeviceSessions(): ActiveDeviceSession[] {
  const currentId = getOrCreateCurrentDeviceSessionId();
  const all = listActiveDeviceSessions({ includeRevoked: true });
  const now = Date.now();
  const updated = all.map((s) =>
    s.sessionId === currentId ? s : { ...s, revokedAt: now }
  );
  try {
    writeSafeStorage(DEVICE_SESSIONS_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Non-fatal
  }
  return updated.filter((s) => !s.revokedAt);
}

// ============================================================================
// FEATURE 6: ENCRYPTED `.klyx` SINGLE-FILE FULL BACKUP & RESTORE
// ============================================================================

const KlyxEncryptedEnvelopeSchema = z.object({
  format: z.enum([KLYX_ARCHIVE_FORMAT, 'takt-secure-backup']),
  schemaVersion: z.number().int().min(1).max(20),
  kdf: z.literal('PBKDF2-SHA256'),
  iterations: z.number().int().min(100_000).max(2_000_000),
  cipher: z.literal('AES-256-GCM'),
  salt: z.string().min(16).max(64),
  iv: z.string().min(12).max(48),
  ciphertext: z.string().min(16),
});

const KlyxArchivePayloadSchema = z.object({
  schemaVersion: z.number().int().min(1),
  exportedAt: z.number().int().positive(),
  playlists: z.array(z.record(z.string(), z.unknown())).default([]),
  trashedPlaylists: z.array(z.record(z.string(), z.unknown())).default([]),
  customLyrics: z.record(z.string(), z.unknown()).default({}),
  eqSettings: z.record(z.string(), z.unknown()).default({}),
  bluetoothEqProfiles: z.record(z.string(), z.unknown()).default({}),
  listenHistory: z.array(z.record(z.string(), z.unknown())).default([]),
  wrappedEvents: z.array(z.record(z.string(), z.unknown())).default([]),
  vocabFlashcards: z.array(z.record(z.string(), z.unknown())).default([]),
  longTrackBookmarks: z.record(z.string(), z.unknown()).default({}),
  preferences: z.record(z.string(), z.unknown()).default({}),
});

export type KlyxFullArchivePayload = z.infer<typeof KlyxArchivePayloadSchema>;

async function deriveArchiveAesKey(
  passphrase: string,
  salt: Uint8Array,
  iterations = KLYX_ARCHIVE_PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt.buffer as ArrayBuffer,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function exportEncryptedKlyxArchive(
  payload: Partial<KlyxFullArchivePayload>,
  passphrase: string,
  iterations = KLYX_ARCHIVE_PBKDF2_ITERATIONS
): Promise<string> {
  if (!passphrase || passphrase.trim().length < 8) {
    throw new Error('Kata sandi berkas .klyx minimal 8 karakter.');
  }
  const normalized = KlyxArchivePayloadSchema.parse({
    schemaVersion: 9,
    exportedAt: Date.now(),
    ...payload,
  });

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveArchiveAesKey(passphrase, salt, iterations);
  const plaintext = new TextEncoder().encode(JSON.stringify(normalized));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    key,
    plaintext
  );

  return JSON.stringify(
    {
      format: KLYX_ARCHIVE_FORMAT,
      schemaVersion: 9,
      kdf: 'PBKDF2-SHA256',
      iterations,
      cipher: 'AES-256-GCM',
      salt: toBase64(salt),
      iv: toBase64(iv),
      ciphertext: toBase64(new Uint8Array(encrypted)),
    },
    null,
    2
  );
}

export async function importEncryptedKlyxArchive(
  rawKlyxJson: string,
  passphrase: string
): Promise<KlyxFullArchivePayload> {
  if (!rawKlyxJson || rawKlyxJson.length > MAX_KLYX_ARCHIVE_BYTES) {
    throw new Error('Berkas .klyx kosong atau melebihi batas maksimum 15 MB.');
  }
  const envelope = KlyxEncryptedEnvelopeSchema.parse(safeJsonParse(rawKlyxJson));
  const salt = fromBase64(envelope.salt);
  const iv = fromBase64(envelope.iv);
  const ciphertext = fromBase64(envelope.ciphertext);
  const key = await deriveArchiveAesKey(passphrase, salt, envelope.iterations);

  let decrypted: ArrayBuffer;
  try {
    decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
      key,
      ciphertext.buffer as ArrayBuffer
    );
  } catch {
    throw new Error('Kata sandi salah atau berkas .klyx rusak.');
  }

  const decoded = new TextDecoder().decode(decrypted);
  return KlyxArchivePayloadSchema.parse(safeJsonParse<unknown>(decoded));
}

/**
 * Collects live local state (playlists, trash, custom lyrics, EQ, Bluetooth EQ, history,
 * Wrapped events, flashcards, bookmarks, preferences) for 1-click `.klyx` export.
 */
export function collectLocalKlyxArchiveSnapshot(): KlyxFullArchivePayload {
  const readJson = <T>(key: string, fallback: T): T => {
    try {
    const raw = readSafeStorage(key);
      if (!raw) return fallback;
      return safeJsonParse<T>(raw);
    } catch {
      return fallback;
    }
  };

  return {
    schemaVersion: 9,
    exportedAt: Date.now(),
    playlists: readJson('refourx_custom_playlists_v1', []),
    trashedPlaylists: readJson('refourx_playlist_trash_v9', []),
    customLyrics: readJson('refourx_user_lyrics_backup_v9', {}),
    eqSettings: readJson('refourx_eq_settings_v1', {}),
    bluetoothEqProfiles: readJson('refourx_device_eq_profiles_v1', {}),
    listenHistory: readJson('refourx_listen_history_v1', []),
    wrappedEvents: readJson('refourx_wrapped_events_v1', []),
    vocabFlashcards: readJson('refourx_vocab_flashcards_v1', []),
    longTrackBookmarks: readJson('refourx_long_track_bookmarks_v9', {}),
    preferences: readJson('refourx_app_preferences_v1', {}),
  };
}

export function applyImportedKlyxArchiveToStorage(archive: KlyxFullArchivePayload): void {
  if (archive.playlists.length > 0) {
    writeSafeStorage('refourx_custom_playlists_v1', JSON.stringify(archive.playlists));
  }
  if (archive.trashedPlaylists.length > 0) {
    writeSafeStorage('refourx_playlist_trash_v9', JSON.stringify(archive.trashedPlaylists));
  }
  if (Object.keys(archive.customLyrics).length > 0) {
    writeSafeStorage('refourx_user_lyrics_backup_v9', JSON.stringify(archive.customLyrics));
  }
  if (Object.keys(archive.eqSettings).length > 0) {
    writeSafeStorage('refourx_eq_settings_v1', JSON.stringify(archive.eqSettings));
  }
  if (Object.keys(archive.bluetoothEqProfiles).length > 0) {
    writeSafeStorage('refourx_device_eq_profiles_v1', JSON.stringify(archive.bluetoothEqProfiles));
  }
  if (archive.listenHistory.length > 0) {
    writeSafeStorage('refourx_listen_history_v1', JSON.stringify(archive.listenHistory));
  }
  if (archive.wrappedEvents.length > 0) {
    writeSafeStorage('refourx_wrapped_events_v1', JSON.stringify(archive.wrappedEvents));
  }
  if (archive.vocabFlashcards.length > 0) {
    writeSafeStorage('refourx_vocab_flashcards_v1', JSON.stringify(archive.vocabFlashcards));
  }
  if (Object.keys(archive.longTrackBookmarks).length > 0) {
    writeSafeStorage('refourx_long_track_bookmarks_v9', JSON.stringify(archive.longTrackBookmarks));
  }
  if (Object.keys(archive.preferences).length > 0) {
    writeSafeStorage('refourx_app_preferences_v1', JSON.stringify(archive.preferences));
  }
}
