/**
 * ReFourX v13.5 — Optional Cloudflare R2 Storage Adapter (10 GB Free, Rp0 Egress)
 *
 * Pure Node `node:crypto` S3-compatible AWS Signature Version 4 presigner (zero extra dependencies).
 * Designed to offload large user media (Song Clip Story, Avatar HD, encrypted `.klyx` backups)
 * while staying 100% optional: when R2 env vars are blank, callers gracefully stay on local/Supabase.
 *
 * Security Invariants (docs/READ_ME_FIRST.md §5):
 * - Strict MIME whitelist per asset scope (blocks HTML, SVG, scripts, executables).
 * - Strict file size cap per asset scope.
 * - Anti-traversal object key sanitization (blocks `..`, `\`, null bytes, encoded slashes, scheme injections).
 * - Zero secret leakage in errors, return payloads, or health endpoints.
 */

import crypto from 'node:crypto';

export type R2AssetScope = 'story-clip' | 'avatar' | 'backup-klyx';

export interface R2StorageConfig {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  publicBaseUrl: string | null;
}

export interface R2ScopePolicy {
  prefix: string;
  maxBytes: number;
  allowedMimeTypes: readonly string[];
  allowedExtensions: readonly string[];
}

export const R2_SCOPE_POLICIES: Record<R2AssetScope, R2ScopePolicy> = {
  'story-clip': {
    prefix: 'stories',
    maxBytes: 25 * 1024 * 1024, // 25 MB
    allowedMimeTypes: [
      'audio/mpeg',
      'audio/mp4',
      'audio/aac',
      'audio/webm',
      'audio/ogg',
      'video/mp4',
      'video/webm',
      'image/jpeg',
      'image/png',
      'image/webp',
    ],
    allowedExtensions: ['mp3', 'm4a', 'aac', 'ogg', 'mp4', 'webm', 'jpg', 'jpeg', 'png', 'webp'],
  },
  avatar: {
    prefix: 'avatars',
    maxBytes: 4 * 1024 * 1024, // 4 MB
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'],
    allowedExtensions: ['jpg', 'jpeg', 'png', 'webp', 'avif'],
  },
  'backup-klyx': {
    prefix: 'backups',
    maxBytes: 20 * 1024 * 1024, // 20 MB
    allowedMimeTypes: [
      'application/octet-stream',
      'application/json',
      'application/x-klyx-backup',
    ],
    allowedExtensions: ['klyx', 'json', 'bin'],
  },
};

export interface R2UploadValidationInput {
  scope: R2AssetScope;
  userId: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}

export interface R2UploadValidationResult {
  ok: boolean;
  error?: string;
  code?:
    | 'INVALID_SCOPE'
    | 'INVALID_USER_ID'
    | 'INVALID_MIME'
    | 'FILE_TOO_LARGE'
    | 'INVALID_SIZE'
    | 'INVALID_KEY';
  normalizedMime?: string;
  objectKey?: string;
  maxBytes?: number;
}

export interface R2PresignedUploadResult {
  uploadUrl: string;
  method: 'PUT';
  objectKey: string;
  publicUrl: string | null;
  expiresInSec: number;
  requiredHeaders: {
    'Content-Type': string;
  };
  maxBytes: number;
}

export interface R2PresignedReadResult {
  readUrl: string;
  method: 'GET';
  objectKey: string;
  expiresInSec: number;
  isPublicUrl: boolean;
}

const ACCOUNT_ID_RE = /^[a-z0-9-]{8,64}$/i;
const BUCKET_NAME_RE = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;
const USER_ID_RE = /^[a-zA-Z0-9_-]{3,64}$/;
const SAFE_SEGMENT_RE = /^[a-zA-Z0-9._-]{1,96}$/;
const DISALLOWED_MIME_RE = /(?:html|svg|javascript|ecmascript|xml|x-sh|x-msdownload|x-executable)/i;

function normalizePublicBaseUrl(raw?: string): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

/**
 * Reads optional Cloudflare R2 credentials from environment variables.
 * Returns `null` safely if R2 is not configured (local/guest/default Supabase mode).
 */
export function getR2Config(
  env: Record<string, string | undefined> = process.env
): R2StorageConfig | null {
  const accountId = (env.R2_ACCOUNT_ID || '').trim();
  const accessKeyId = (env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (env.R2_SECRET_ACCESS_KEY || '').trim();
  const bucketName = (env.R2_BUCKET_NAME || '').trim();

  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName) {
    return null;
  }
  if (!ACCOUNT_ID_RE.test(accountId) || !BUCKET_NAME_RE.test(bucketName)) {
    return null;
  }

  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
    publicBaseUrl: normalizePublicBaseUrl(env.R2_PUBLIC_BASE_URL),
  };
}

export function isR2Configured(
  env: Record<string, string | undefined> = process.env
): boolean {
  return getR2Config(env) !== null;
}

/**
 * Strict anti-traversal object key validator & sanitizer.
 * Blocks `..`, backslashes, null/control chars, encoded slashes, scheme prefixes, and non-scoped roots.
 */
export function sanitizeR2ObjectKey(rawKey: string): string | null {
  if (typeof rawKey !== 'string') return null;
  const trimmed = rawKey.trim();
  if (!trimmed || trimmed.length > 256) return null;
  if (/[\0-\x1f\x7f\\]/.test(trimmed)) return null;
  if (/%2e|%2f|%5c/i.test(trimmed)) return null;
  if (/^[a-z]+:\/\//i.test(trimmed)) return null;
  if (trimmed.startsWith('/') || trimmed.endsWith('/') || trimmed.includes('//')) return null;

  const segments = trimmed.split('/');
  if (segments.length < 3 || segments.length > 6) return null;

  const allowedRoots = new Set(['stories', 'avatars', 'backups']);
  if (!allowedRoots.has(segments[0])) return null;

  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..' || seg.includes('..')) return null;
    if (!SAFE_SEGMENT_RE.test(seg)) return null;
  }

  return segments.join('/');
}

function sanitizeExtension(fileName: string, allowedExtensions: readonly string[]): string | null {
  const base = (fileName || '').trim().split(/[\\/]/).pop() || '';
  if (!base || base.includes('..')) return null;
  const dotIdx = base.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === base.length - 1) return null;
  const ext = base.slice(dotIdx + 1).toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!allowedExtensions.includes(ext)) return null;
  return ext;
}

/**
 * Validates scope, MIME whitelist, byte size limits, and synthesizes a safe collision-resistant object key.
 */
export function validateR2UploadRequest(
  input: R2UploadValidationInput,
  nowMs = Date.now(),
  randomHex = crypto.randomBytes(8).toString('hex')
): R2UploadValidationResult {
  const policy = R2_SCOPE_POLICIES[input.scope];
  if (!policy) {
    return { ok: false, code: 'INVALID_SCOPE', error: 'Scope aset R2 tidak dikenali.' };
  }

  const cleanUserId = (input.userId || '').trim();
  if (!USER_ID_RE.test(cleanUserId)) {
    return { ok: false, code: 'INVALID_USER_ID', error: 'Identitas pengguna tidak valid.' };
  }

  const normalizedMime = String(input.contentType || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (
    !normalizedMime ||
    DISALLOWED_MIME_RE.test(normalizedMime) ||
    !policy.allowedMimeTypes.includes(normalizedMime)
  ) {
    return {
      ok: false,
      code: 'INVALID_MIME',
      error: `Tipe MIME "${normalizedMime || 'kosong'}" tidak diizinkan untuk ${input.scope}.`,
    };
  }

  if (
    typeof input.sizeBytes !== 'number' ||
    !Number.isFinite(input.sizeBytes) ||
    input.sizeBytes <= 0
  ) {
    return { ok: false, code: 'INVALID_SIZE', error: 'Ukuran berkas harus lebih dari 0 byte.' };
  }
  if (input.sizeBytes > policy.maxBytes) {
    return {
      ok: false,
      code: 'FILE_TOO_LARGE',
      error: `Ukuran berkas melebihi batas maksimum ${Math.round(policy.maxBytes / (1024 * 1024))} MB.`,
      maxBytes: policy.maxBytes,
    };
  }

  const safeExt = sanitizeExtension(input.fileName, policy.allowedExtensions);
  if (!safeExt) {
    return {
      ok: false,
      code: 'INVALID_KEY',
      error: 'Nama atau ekstensi berkas tidak sesuai dengan tipe aset yang diizinkan.',
    };
  }

  const safeToken = randomHex.replace(/[^a-f0-9]/gi, '').slice(0, 16) || '00000000';
  const candidateKey = `${policy.prefix}/${cleanUserId}/${Math.floor(nowMs)}-${safeToken}.${safeExt}`;
  const objectKey = sanitizeR2ObjectKey(candidateKey);
  if (!objectKey) {
    return { ok: false, code: 'INVALID_KEY', error: 'Gagal menyusun path objek yang aman.' };
  }

  return {
    ok: true,
    normalizedMime,
    objectKey,
    maxBytes: policy.maxBytes,
  };
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function rfc3986Encode(str: string): string {
  return encodeURIComponent(str).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function encodeObjectPath(bucketName: string, objectKey: string): string {
  const encodedBucket = rfc3986Encode(bucketName);
  const encodedKey = objectKey
    .split('/')
    .map((seg) => rfc3986Encode(seg))
    .join('/');
  return `/${encodedBucket}/${encodedKey}`;
}

function formatAmzDate(date: Date): { amzDate: string; dateStamp: string } {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return {
    amzDate: iso, // YYYYMMDDTHHMMSSZ
    dateStamp: iso.slice(0, 8), // YYYYMMDD
  };
}

/**
 * Pure AWS Signature Version 4 presigner for Cloudflare R2 (`region = "auto"`, `service = "s3"`).
 */
function signR2PresignedUrl(params: {
  config: R2StorageConfig;
  method: 'PUT' | 'GET';
  objectKey: string;
  expiresInSec: number;
  now?: Date;
}): string {
  const { config, method, objectKey } = params;
  const expiresInSec = Math.max(60, Math.min(3600, Math.floor(params.expiresInSec)));
  const now = params.now ?? new Date();
  const { amzDate, dateStamp } = formatAmzDate(now);

  const host = `${config.accountId}.r2.cloudflarestorage.com`;
  const region = 'auto';
  const service = 's3';
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const canonicalUri = encodeObjectPath(config.bucketName, objectKey);

  const queryParams: Array<[string, string]> = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${config.accessKeyId}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expiresInSec)],
    ['X-Amz-SignedHeaders', 'host'],
  ];

  const canonicalQueryString = queryParams
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([k, v]) => `${rfc3986Encode(k)}=${rfc3986Encode(v)}`)
    .join('&');

  const canonicalHeaders = `host:${host}\n`;
  const signedHeaders = 'host';
  const payloadHash = 'UNSIGNED-PAYLOAD';

  const canonicalRequest = [
    method,
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${config.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = hmacSha256(kSigning, stringToSign).toString('hex');

  return `https://${host}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`;
}

export function createR2PresignedUploadUrl(
  input: R2UploadValidationInput & { expiresInSec?: number; now?: Date },
  env: Record<string, string | undefined> = process.env
): { ok: true; data: R2PresignedUploadResult } | { ok: false; code: string; error: string } {
  const config = getR2Config(env);
  if (!config) {
    return {
      ok: false,
      code: 'R2_NOT_CONFIGURED',
      error: 'Cloudflare R2 belum dikonfigurasi. Aplikasi tetap aman menggunakan mode lokal/Supabase.',
    };
  }

  const now = input.now ?? new Date();
  const validation = validateR2UploadRequest(input, now.getTime());
  if (!validation.ok || !validation.objectKey || !validation.normalizedMime || !validation.maxBytes) {
    return {
      ok: false,
      code: validation.code || 'INVALID_REQUEST',
      error: validation.error || 'Permintaan unggah R2 tidak valid.',
    };
  }

  const expiresInSec = Math.max(60, Math.min(900, Math.floor(input.expiresInSec ?? 300)));
  const uploadUrl = signR2PresignedUrl({
    config,
    method: 'PUT',
    objectKey: validation.objectKey,
    expiresInSec,
    now,
  });

  const publicUrl = config.publicBaseUrl
    ? `${config.publicBaseUrl}/${validation.objectKey}`
    : null;

  return {
    ok: true,
    data: {
      uploadUrl,
      method: 'PUT',
      objectKey: validation.objectKey,
      publicUrl,
      expiresInSec,
      requiredHeaders: {
        'Content-Type': validation.normalizedMime,
      },
      maxBytes: validation.maxBytes,
    },
  };
}

export function createR2PresignedReadUrl(
  input: {
    objectKey: string;
    preferPublicUrl?: boolean;
    expiresInSec?: number;
    now?: Date;
  },
  env: Record<string, string | undefined> = process.env
): { ok: true; data: R2PresignedReadResult } | { ok: false; code: string; error: string } {
  const config = getR2Config(env);
  if (!config) {
    return {
      ok: false,
      code: 'R2_NOT_CONFIGURED',
      error: 'Cloudflare R2 belum dikonfigurasi.',
    };
  }

  const safeKey = sanitizeR2ObjectKey(input.objectKey);
  if (!safeKey) {
    return {
      ok: false,
      code: 'INVALID_KEY',
      error: 'Object key R2 ditolak oleh validasi keamanan anti-traversal.',
    };
  }

  const isPrivateBackup = safeKey.startsWith('backups/');
  if (input.preferPublicUrl && !isPrivateBackup && config.publicBaseUrl) {
    return {
      ok: true,
      data: {
        readUrl: `${config.publicBaseUrl}/${safeKey}`,
        method: 'GET',
        objectKey: safeKey,
        expiresInSec: 0,
        isPublicUrl: true,
      },
    };
  }

  const expiresInSec = Math.max(60, Math.min(3600, Math.floor(input.expiresInSec ?? 900)));
  const readUrl = signR2PresignedUrl({
    config,
    method: 'GET',
    objectKey: safeKey,
    expiresInSec,
    now: input.now ?? new Date(),
  });

  return {
    ok: true,
    data: {
      readUrl,
      method: 'GET',
      objectKey: safeKey,
      expiresInSec,
      isPublicUrl: false,
    },
  };
}
