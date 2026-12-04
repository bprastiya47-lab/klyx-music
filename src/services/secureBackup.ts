import { z } from 'zod';

/**
 * TAKT Encrypted Backup (AES-256-GCM + PBKDF2-SHA256 >= 600,000 iterations).
 * Protects against prototype pollution, enforces size limits, and validates versioned schema.
 */

export const BACKUP_SCHEMA_VERSION = 1;
export const PBKDF2_ITERATIONS = 600_000;
const MAX_BACKUP_BYTES = 10 * 1024 * 1024; // 10 MB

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
  const validated = BackupPayloadSchema.parse(payload);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt, iterations);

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
    iterations,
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
