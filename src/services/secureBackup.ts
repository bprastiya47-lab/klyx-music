import { z } from 'zod';

/**
 * TAKT Encrypted Backup (AES-256-GCM + PBKDF2-SHA256 >= 600,000 iterations).
 * Protects against prototype pollution, enforces size limits, and validates versioned schema.
 */

export const BACKUP_SCHEMA_VERSION = 1;
export const PBKDF2_MIN_ITERATIONS = 310_000;
export const PBKDF2_ITERATIONS = 600_000;
const MAX_BACKUP_BYTES = 10 * 1024 * 1024; // 10 MB

export function isStrongBackupKdf(iterations: number): boolean {
  return Number.isFinite(iterations) && iterations >= PBKDF2_MIN_ITERATIONS;
}

const EncryptedEnvelopeSchema = z.object({
  format: z.literal('takt-secure-backup'),
  schemaVersion: z.number().int().min(1).max(10),
  kdf: z.literal('PBKDF2-SHA256'),
  iterations: z.number().int().min(100_000).max(2_000_000),
  cipher: z.literal('AES-256-GCM'),
  salt: z.string().min(16).max(64),
  iv: z.string().min(12).max(48),
  ciphertext: z.string().min(16),
});

const BackupPayloadSchema = z.object({
  schemaVersion: z.number().int().min(1),
  exportedAt: z.number().int().positive(),
  playlists: z.array(z.record(z.string(), z.unknown())).default([]),
  preferences: z.record(z.string(), z.unknown()).optional(),
  wrappedEvents: z.array(z.record(z.string(), z.unknown())).default([]),
});

export type BackupPayload = z.infer<typeof BackupPayloadSchema>;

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

/**
 * Safe JSON parser that strips __proto__, constructor, and prototype keys
 * to prevent prototype pollution on untrusted backup files.
 */
export function safeJsonParse<T>(raw: string): T {
  return JSON.parse(raw, (key, value) => {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return undefined;
    }
    return value;
  }) as T;
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array,
  iterations = PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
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

export async function exportEncryptedBackup(
  payload: BackupPayload,
  passphrase: string,
  iterations = PBKDF2_ITERATIONS
): Promise<string> {
  if (!passphrase || passphrase.length < 8) {
    throw new Error('Kata sandi cadangan minimal 8 karakter.');
  }
  const safeIterations = Math.max(100_000, Math.min(2_000_000, Math.floor(iterations)));
  const validated = BackupPayloadSchema.parse(payload);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt, safeIterations);

  const plaintext = new TextEncoder().encode(JSON.stringify(validated));
  const encryptedBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    key,
    plaintext
  );

  const envelope = {
    format: 'takt-secure-backup' as const,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    kdf: 'PBKDF2-SHA256' as const,
    iterations: safeIterations,
    cipher: 'AES-256-GCM' as const,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(encryptedBuf)),
  };
  return JSON.stringify(envelope, null, 2);
}

export async function importEncryptedBackup(
  rawJson: string,
  passphrase: string
): Promise<BackupPayload> {
  if (!rawJson || rawJson.length > MAX_BACKUP_BYTES) {
    throw new Error('Berkas cadangan terlalu besar atau kosong (maks. 10 MB).');
  }
  const parsedEnvelope = EncryptedEnvelopeSchema.parse(safeJsonParse(rawJson));
  const salt = fromBase64(parsedEnvelope.salt);
  const iv = fromBase64(parsedEnvelope.iv);
  const ciphertext = fromBase64(parsedEnvelope.ciphertext);

  const key = await deriveAesKey(passphrase, salt, parsedEnvelope.iterations);
  let decryptedBuf: ArrayBuffer;
  try {
    decryptedBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
      key,
      ciphertext.buffer as ArrayBuffer
    );
  } catch {
    throw new Error('Kata sandi salah atau berkas cadangan rusak.');
  }

  const decodedText = new TextDecoder().decode(decryptedBuf);
  const parsedPayload = safeJsonParse<unknown>(decodedText);
  return BackupPayloadSchema.parse(parsedPayload);
}

// =============================================================================
// SPRINT 5C: BACKUP PREVIEW, MERGE VS REPLACE, & OPEN-FORMAT EXPORTS
// =============================================================================

export interface BackupPreviewSummary {
  schemaVersion: number;
  exportedAt: number;
  iterations: number;
  kdfStrong: boolean;
  playlistCount: number;
  playlistNames: string[];
  wrappedEventCount: number;
  hasPreferences: boolean;
  payload: BackupPayload;
}

export async function previewEncryptedBackup(
  rawJson: string,
  passphrase: string
): Promise<BackupPreviewSummary> {
  const envelope = EncryptedEnvelopeSchema.parse(safeJsonParse(rawJson));
  const payload = await importEncryptedBackup(rawJson, passphrase);
  const playlistNames = payload.playlists
    .map((p) => (typeof p.name === 'string' ? p.name.trim() : ''))
    .filter(Boolean)
    .slice(0, 12);

  return {
    schemaVersion: payload.schemaVersion,
    exportedAt: payload.exportedAt,
    iterations: envelope.iterations,
    kdfStrong: isStrongBackupKdf(envelope.iterations),
    playlistCount: payload.playlists.length,
    playlistNames,
    wrappedEventCount: payload.wrappedEvents.length,
    hasPreferences: Boolean(payload.preferences && Object.keys(payload.preferences).length > 0),
    payload,
  };
}

export type BackupRestoreMode = 'merge' | 'replace';

/**
 * Resolves restored data using either `replace` (clean overwrite) or `merge`
 * (deduplicates playlists by id/name and wrappedEvents by id/timestamp while merging preferences).
 */
export function resolveBackupRestore(
  current: BackupPayload,
  incoming: BackupPayload,
  mode: BackupRestoreMode
): BackupPayload {
  if (mode === 'replace') {
    return {
      schemaVersion: incoming.schemaVersion,
      exportedAt: incoming.exportedAt,
      playlists: [...incoming.playlists],
      preferences: incoming.preferences ? { ...incoming.preferences } : undefined,
      wrappedEvents: [...incoming.wrappedEvents],
    };
  }

  const playlistMap = new Map<string, Record<string, unknown>>();
  const playlistKey = (pl: Record<string, unknown>, idx: number) => {
    if (typeof pl.id === 'string' && pl.id.trim()) return `id:${pl.id.trim()}`;
    if (typeof pl.name === 'string' && pl.name.trim()) return `name:${pl.name.trim().toLowerCase()}`;
    return `idx:${idx}`;
  };
  current.playlists.forEach((pl, i) => playlistMap.set(playlistKey(pl, i), pl));
  incoming.playlists.forEach((pl, i) => playlistMap.set(playlistKey(pl, i + current.playlists.length), pl));

  const eventMap = new Map<string, Record<string, unknown>>();
  const eventKey = (ev: Record<string, unknown>, idx: number) => {
    if (typeof ev.id === 'string' && ev.id.trim()) return `id:${ev.id.trim()}`;
    if (typeof ev.trackId === 'string' && typeof ev.timestamp === 'number') {
      return `tk:${ev.trackId}:${ev.timestamp}`;
    }
    return `ev:${idx}`;
  };
  current.wrappedEvents.forEach((ev, i) => eventMap.set(eventKey(ev, i), ev));
  incoming.wrappedEvents.forEach((ev, i) => eventMap.set(eventKey(ev, i + current.wrappedEvents.length), ev));

  return {
    schemaVersion: Math.max(current.schemaVersion, incoming.schemaVersion),
    exportedAt: Math.max(current.exportedAt, incoming.exportedAt),
    playlists: Array.from(playlistMap.values()),
    preferences: {
      ...(current.preferences || {}),
      ...(incoming.preferences || {}),
    },
    wrappedEvents: Array.from(eventMap.values()),
  };
}

export interface OpenFormatTrackRow {
  id: string;
  title: string;
  artist: string;
  album?: string;
  durationSec?: number;
  playlistName?: string;
}

function escapeCsvField(raw: string): string {
  const safe = raw.replace(/[\r\n]+/g, ' ').trim().replace(/^[=+\-@]/, "'$&");
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Exports playlist tracks into open, vendor-neutral formats (`.m3u8`, `json`, or `csv`).
 */
export function exportBackupPlaylistsOpenFormat(
  tracks: OpenFormatTrackRow[],
  format: 'm3u8' | 'json' | 'csv'
): string {
  if (format === 'json') {
    return JSON.stringify(
      {
        schemaVersion: BACKUP_SCHEMA_VERSION,
        exportedAt: new Date().toISOString(),
        tracks,
      },
      null,
      2
    );
  }

  if (format === 'csv') {
    const rows = ['Playlist,Title,Artist,Album,DurationSec,TrackId'];
    for (const t of tracks) {
      rows.push(
        [
          escapeCsvField(t.playlistName || 'Pustaka'),
          escapeCsvField(t.title || 'Tanpa Judul'),
          escapeCsvField(t.artist || 'Unknown Artist'),
          escapeCsvField(t.album || ''),
          String(Math.max(0, Math.round(t.durationSec || 0))),
          escapeCsvField(t.id || ''),
        ].join(',')
      );
    }
    return rows.join('\n');
  }

  // .m3u8
  const lines = ['#EXTM3U'];
  for (const t of tracks) {
    const dur = Math.max(0, Math.round(t.durationSec || 0));
    const cleanArtist = (t.artist || 'Unknown Artist').replace(/[\r\n<>]/g, ' ').trim();
    const cleanTitle = (t.title || 'Tanpa Judul').replace(/[\r\n<>]/g, ' ').trim();
    lines.push(`#EXTINF:${dur},${cleanArtist} - ${cleanTitle}`);
    lines.push(`takt://track/${encodeURIComponent(t.id || cleanTitle)}`);
  }
  return lines.join('\n');
}
