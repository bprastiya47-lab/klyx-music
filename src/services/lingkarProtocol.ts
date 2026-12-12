import { z } from 'zod';

/**
 * TAKT Lingkar (Berdua & Keluarga) P2P Protocol + Async Share/Blend Engine.
 * Security invariants:
 * - Room codes have >= 128-bit cryptographic entropy.
 * - Every peer message is strictly schema-validated (type, length, enum).
 * - Plain text ONLY (HTML tags rejected/stripped; never rendered as HTML).
 * - Peer messages NEVER carry direct stream URLs (ONLY validated videoId or catalogId resolved locally).
 * - Role-based command authorization (admin / member / child) & per-peer rate limiting.
 */

export type LingkarRole = 'admin' | 'member' | 'child';

const SafePlainText = z
  .string()
  .trim()
  .max(200)
  .refine((s) => !/[<>]/.test(s), { message: 'HTML tidak diizinkan dalam pesan Lingkar.' });

const SafeTrackRefSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9:_-]{2,64}$/),
  videoId: z.string().regex(/^[A-Za-z0-9_-]{6,20}$/).optional(),
  title: SafePlainText.min(1),
  artist: SafePlainText.min(1),
  duration: z.number().int().min(1).max(7200).optional(),
});

export const LingkarMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('playback-sync'),
    track: SafeTrackRefSchema,
    positionSec: z.number().min(0).max(7200),
    playing: z.boolean(),
    sentAtMs: z.number().int().positive(),
  }),
  z.object({
    type: z.literal('queue-add'),
    track: SafeTrackRefSchema,
    addedBy: SafePlainText.min(1).max(32),
    badgeColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  }),
  z.object({
    type: z.literal('send-song'),
    track: SafeTrackRefSchema,
    note: SafePlainText.max(160),
    sentAtMs: z.number().int().positive(),
  }),
  z.object({
    type: z.literal('clock-ping'),
    t0: z.number().int().positive(),
  }),
  z.object({
    type: z.literal('clock-pong'),
    t0: z.number().int().positive(),
    t1: z.number().int().positive(),
  }),
  z.object({
    type: z.literal('kick-peer'),
    targetPeerId: z.string().regex(/^[a-zA-Z0-9_-]{4,64}$/),
  }),
]);

export type LingkarMessage = z.infer<typeof LingkarMessageSchema>;

/**
 * Generates a 128-bit cryptographic room code (22 base64url chars = 132 bits).
 */
export function generateLingkarRoomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Validates raw P2P message JSON, enforces size limit (<= 4 KB) & role permissions.
 */
export function validatePeerMessage(
  raw: string,
  senderRole: LingkarRole
): { ok: true; message: LingkarMessage } | { ok: false; reason: string } {
  if (!raw || raw.length > 4096) {
    return { ok: false, reason: 'Pesan terlalu besar (> 4 KB).' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, reason: 'Format JSON pesan tidak valid.' };
  }
  const checked = LingkarMessageSchema.safeParse(parsed);
  if (!checked.success) {
    return { ok: false, reason: 'Skema pesan Lingkar tidak valid atau memuat konten terlarang.' };
  }

  const msg = checked.data;
  // Authorization check: only admin can kick or force playback-sync
  if (msg.type === 'kick-peer' && senderRole !== 'admin') {
    return { ok: false, reason: 'Hanya admin ruang yang dapat mengeluarkan anggota.' };
  }
  if (msg.type === 'playback-sync' && senderRole === 'child') {
    return { ok: false, reason: 'Peran anak tidak dapat mengambil alih kontrol pemutaran.' };
  }

  return { ok: true, message: msg };
}

/**
 * NTP-style clock offset estimation for smooth Dengar Bareng sync.
 */
export function estimateClockOffsetMs(t0: number, t1: number, t2: number): number {
  const rtt = Math.max(0, t2 - t0);
  return Math.round(t1 - (t0 + rtt / 2));
}

/**
 * Computes Blend compatibility score (0..100%) from two listeners' artist/genre/track sets.
 */
export function computeBlendScore(
  a: { artists: string[]; genres: string[]; trackIds: string[] },
  b: { artists: string[]; genres: string[]; trackIds: string[] }
): number {
  const jaccard = (x: string[], y: string[]) => {
    const sx = new Set(x.map((v) => v.toLowerCase().trim()).filter(Boolean));
    const sy = new Set(y.map((v) => v.toLowerCase().trim()).filter(Boolean));
    if (sx.size === 0 || sy.size === 0) return 0;
    let inter = 0;
    for (const v of sx) if (sy.has(v)) inter += 1;
    const union = sx.size + sy.size - inter;
    return union > 0 ? inter / union : 0;
  };

  const score =
    jaccard(a.artists, b.artists) * 0.5 +
    jaccard(a.genres, b.genres) * 0.3 +
    jaccard(a.trackIds, b.trackIds) * 0.2;
  return Math.min(100, Math.round(score * 100));
}

// =============================================================================
// SPRINT 5C: HMAC-SHA256 CONTROL MESSAGE SIGNING & PER-PEER RATE LIMITER
// =============================================================================

export interface SignedLingkarEnvelope {
  payload: string; // canonical JSON string of LingkarMessage
  issuedAtMs: number;
  nonce: string;
  sigHex: string; // HMAC-SHA256 hex digest
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function constantTimeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function computeHmacSha256Hex(secret: string, input: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(input));
  return bytesToHex(new Uint8Array(sig));
}

/**
 * Signs a Lingkar control message with HMAC-SHA256 using the room secret / session key.
 */
export async function signLingkarControlMessage(
  message: LingkarMessage,
  roomSecret: string,
  issuedAtMs = Date.now()
): Promise<SignedLingkarEnvelope> {
  const payload = JSON.stringify(message);
  const nonceBytes = crypto.getRandomValues(new Uint8Array(8));
  const nonce = bytesToHex(nonceBytes);
  const signingInput = `${issuedAtMs}.${nonce}.${payload}`;
  const sigHex = await computeHmacSha256Hex(roomSecret, signingInput);
  return { payload, issuedAtMs, nonce, sigHex };
}

/**
 * Verifies HMAC-SHA256 signature, replay freshness window, schema validity, and role authorization.
 */
export async function verifyLingkarControlMessage(
  envelope: SignedLingkarEnvelope,
  roomSecret: string,
  senderRole: LingkarRole,
  options: { nowMs?: number; maxAgeMs?: number } = {}
): Promise<{ ok: true; message: LingkarMessage } | { ok: false; reason: string }> {
  if (
    !envelope ||
    typeof envelope.payload !== 'string' ||
    typeof envelope.sigHex !== 'string' ||
    typeof envelope.nonce !== 'string' ||
    !Number.isFinite(envelope.issuedAtMs)
  ) {
    return { ok: false, reason: 'Amplop pesan kontrol Lingkar tidak valid.' };
  }

  const nowMs = options.nowMs ?? Date.now();
  const maxAgeMs = options.maxAgeMs ?? 30_000;
  if (Math.abs(nowMs - envelope.issuedAtMs) > maxAgeMs) {
    return { ok: false, reason: 'Pesan kontrol Lingkar kedaluwarsa.' };
  }

  const signingInput = `${envelope.issuedAtMs}.${envelope.nonce}.${envelope.payload}`;
  const expectedSig = await computeHmacSha256Hex(roomSecret, signingInput);
  if (!constantTimeHexEqual(envelope.sigHex.toLowerCase(), expectedSig.toLowerCase())) {
    return { ok: false, reason: 'Tanda tangan pesan kontrol Lingkar tidak cocok.' };
  }

  return validatePeerMessage(envelope.payload, senderRole);
}

/**
 * Sliding-window per-peer rate limiter preventing spam or sync flooding in Lingkar rooms.
 */
export class LingkarPeerRateLimiter {
  private readonly maxEvents: number;
  private readonly windowMs: number;
  private readonly buckets = new Map<string, number[]>();

  constructor(maxEvents = 20, windowMs = 10_000) {
    this.maxEvents = Math.max(1, maxEvents);
    this.windowMs = Math.max(250, windowMs);
  }

  allow(peerId: string, nowMs = Date.now()): { allowed: boolean; remaining: number; retryAfterMs: number } {
    const key = peerId.trim() || 'anonymous';
    const cutoff = nowMs - this.windowMs;
    const prev = this.buckets.get(key) || [];
    const active = prev.filter((ts) => ts > cutoff);

    if (active.length >= this.maxEvents) {
      const oldest = active[0];
      const retryAfterMs = Math.max(0, oldest + this.windowMs - nowMs);
      this.buckets.set(key, active);
      return { allowed: false, remaining: 0, retryAfterMs };
    }

    active.push(nowMs);
    this.buckets.set(key, active);
    return {
      allowed: true,
      remaining: Math.max(0, this.maxEvents - active.length),
      retryAfterMs: 0,
    };
  }

  reset(peerId?: string): void {
    if (peerId) {
      this.buckets.delete(peerId);
    } else {
      this.buckets.clear();
    }
  }
}

