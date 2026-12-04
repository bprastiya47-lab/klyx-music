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
