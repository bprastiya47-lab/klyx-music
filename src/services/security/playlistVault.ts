/**
 * TAKT v4.5 Playlist Vault — Real PBKDF2 (SHA-256, 100,000 iterations) PIN Lock.
 * Protects private playlists on-device without ever storing the plaintext PIN.
 */
import { readSafeStorage, writeSafeStorage } from '../../utils/safeStorage';

const VAULT_STORAGE_KEY = 'takt_playlist_pin_vault_v1';

export const PLAYLIST_PIN_PBKDF2_ITERATIONS = 310_000;
const LEGACY_PIN_PBKDF2_ITERATIONS = 100_000;

interface VaultLockRecord {
  playlistId: string;
  saltHex: string;
  hashHex: string;
  iterations?: number;
  lockedAt: number;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(Math.floor(hex.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function derivePinHashHex(
  pin: string,
  salt: Uint8Array,
  iterations = PLAYLIST_PIN_PBKDF2_ITERATIONS
): Promise<string> {
  const cleanPin = pin.trim();
  const safeIterations = Math.max(LEGACY_PIN_PBKDF2_ITERATIONS, Math.floor(iterations));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(cleanPin),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt.buffer as ArrayBuffer,
      iterations: safeIterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

function readVaultRecords(): Record<string, VaultLockRecord> {
  try {
    const raw = readSafeStorage(VAULT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, VaultLockRecord>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeVaultRecords(map: Record<string, VaultLockRecord>): void {
  writeSafeStorage(VAULT_STORAGE_KEY, JSON.stringify(map));
}

export function isPlaylistPinLocked(playlistId: string): boolean {
  return Boolean(readVaultRecords()[playlistId]);
}

export async function lockPlaylistWithPin(playlistId: string, pin: string): Promise<boolean> {
  if (!/^\d{4,8}$/.test(pin.trim())) return false;
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hashHex = await derivePinHashHex(pin, salt, PLAYLIST_PIN_PBKDF2_ITERATIONS);
  const map = readVaultRecords();
  map[playlistId] = {
    playlistId,
    saltHex: bytesToHex(salt),
    hashHex,
    iterations: PLAYLIST_PIN_PBKDF2_ITERATIONS,
    lockedAt: Date.now(),
  };
  writeVaultRecords(map);
  return true;
}

export async function verifyPlaylistPin(playlistId: string, pin: string): Promise<boolean> {
  const rec = readVaultRecords()[playlistId];
  if (!rec) return true;
  const iterations = rec.iterations ?? LEGACY_PIN_PBKDF2_ITERATIONS;
  const computed = await derivePinHashHex(pin, hexToBytes(rec.saltHex), iterations);
  return constantTimeEqualHex(computed, rec.hashHex);
}

export async function removePlaylistPinLock(playlistId: string, pin: string): Promise<boolean> {
  const ok = await verifyPlaylistPin(playlistId, pin);
  if (!ok) return false;
  const map = readVaultRecords();
  delete map[playlistId];
  writeVaultRecords(map);
  return true;
}
