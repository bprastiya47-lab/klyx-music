import type { EngineErrorCode } from './engine/types';
import type { Track } from '../types/music';
import {
  isInstanceAllowed,
  recordInstanceFailure,
  recordInstanceSuccess,
} from '../services/sources/instanceHealth';
import { isTrackBlocked } from '../features/v10/songBlocker/blockerEngine';

export const PLAYBACK_BUDGETS = {
  TIER_TIMEOUT_MS: 4_000,
  LONG_MIX_TIER_TIMEOUT_MS: 6_500,
  INSTANCE_TIMEOUT_MS: 2_500,
  START_TO_SOUND_MS: 8_000,
  OFFER_RETRY_MS: 12_000,
  ABSOLUTE_WATCHDOG_MS: 25_000,
  PROOF_OF_SOUND_DELTA_SEC: 0.5,
  STANDARD_MAX_DURATION_SEC: 900, // 15 minutes
  EXTENDED_MAX_DURATION_SEC: 14_400, // 4 hours for long-mix-nonstop / podcast-music
} as const;

const EXTENDED_DURATION_HINT_RE =
  /\b(long-mix-nonstop|podcast-music|nonstop|non\s*stop|full\s*album|\d+\s*jam|\d+\s*hours?|dj\s*set|boiler\s*room|tiny\s*desk|podcast|24\/7|radio\s*beats)\b/i;

export function isExtendedDurationCategoryOrQuery(categoryOrQuery?: string): boolean {
  if (!categoryOrQuery) return false;
  return EXTENDED_DURATION_HINT_RE.test(categoryOrQuery);
}

/**
 * Returns maximum allowed track duration in seconds:
 * - Standard tracks: 900s (15 min)
 * - `long-mix-nonstop` & `podcast-music` (1–2h mixes / full albums / podcasts): 14,400s (4 hours)
 */
export function getMaxAllowedDurationSec(categoryOrQuery?: string): number {
  return isExtendedDurationCategoryOrQuery(categoryOrQuery)
    ? PLAYBACK_BUDGETS.EXTENDED_MAX_DURATION_SEC
    : PLAYBACK_BUDGETS.STANDARD_MAX_DURATION_SEC;
}

export function isDurationWithinGuard(
  durationSec: number | undefined | null,
  categoryOrQuery?: string
): boolean {
  if (durationSec === undefined || durationSec === null || !Number.isFinite(durationSec)) {
    return true;
  }
  if (durationSec === 0 && isExtendedDurationCategoryOrQuery(categoryOrQuery)) {
    // 24/7 live radio / lofi streams often report duration 0
    return true;
  }
  return durationSec <= getMaxAllowedDurationSec(categoryOrQuery);
}

export interface ResolveTier {
  id: string;
  label: string;
  endpointUrl?: string;
  timeoutMs?: number;
  extendedDuration?: boolean;
  resolve: (signal: AbortSignal) => Promise<string | null>;
}

export interface TierAttemptLog {
  tierId: string;
  ok: boolean;
  durationMs: number;
  skipped?: boolean;
  reason?: EngineErrorCode;
}

export interface FallbackChainResult {
  requestId: number;
  stale: boolean;
  url: string | null;
  tierId: string | null;
  blocked?: boolean;
  reason?: EngineErrorCode;
  userMessage?: string;
  attempts: TierAttemptLog[];
}

export function isBlockedInFallbackChain(track: Track | null | undefined): boolean {
  return Boolean(track && isTrackBlocked(track));
}

export function classifyResolveError(err: unknown): EngineErrorCode {
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  if (msg.includes('geo') || msg.includes('country') || msg.includes('wilayah')) {
    return 'GEO_BLOCKED';
  }
  if (msg.includes('age') || msg.includes('sign in') || msg.includes('umur')) {
    return 'AGE_RESTRICTED';
  }
  if (msg.includes('404') || msg.includes('removed') || msg.includes('unavailable') || msg.includes('deleted')) {
    return 'REMOVED';
  }
  if (msg.includes('403') || msg.includes('410') || msg.includes('proxy_403')) {
    return 'PROXY_403';
  }
  if (msg.includes('abort') || msg.includes('timeout')) {
    return 'TIMEOUT';
  }
  if (msg.includes('extractor') || msg.includes('yt-dlp') || msg.includes('newpipe')) {
    return 'EXTRACTOR_BROKEN';
  }
  if (msg.includes('network') || msg.includes('fetch') || msg.includes('econn')) {
    return 'NETWORK';
  }
  return 'UNKNOWN';
}

export function userMessageForErrorCode(code: EngineErrorCode): string {
  switch (code) {
    case 'GEO_BLOCKED':
      return 'Lagu tidak tersedia di wilayahmu. Coba putar versi lain.';
    case 'AGE_RESTRICTED':
      return 'Lagu ini dibatasi usia oleh sumber aslinya. Coba versi lain.';
    case 'REMOVED':
      return 'Lagu sudah dihapus dari sumbernya. Coba cari versi lain.';
    case 'PROXY_403':
      return 'Tautan audio kedaluwarsa atau ditolak server sumber. Coba lagi atau pilih versi lain.';
    case 'TIMEOUT':
      return 'Koneksi ke sumber terlalu lambat. Periksa internet lalu coba lagi.';
    case 'NETWORK':
      return 'Tidak dapat terhubung ke jaringan. Periksa koneksi internetmu.';
    case 'EXTRACTOR_BROKEN':
      return 'Sumber utama sedang gangguan. Coba putar versi lain.';
    default:
      return 'Lagu tidak bisa diputar saat ini. Coba versi lain.';
  }
}

export class StaleRequestGuard {
  private latestId = 0;

  next(): number {
    this.latestId += 1;
    return this.latestId;
  }

  isCurrent(id: number): boolean {
    return id === this.latestId;
  }

  current(): number {
    return this.latestId;
  }
}

export async function runTieredFallbackChain(
  tiers: ResolveTier[],
  guard: StaleRequestGuard,
  externalSignal?: AbortSignal,
  track?: Track | null
): Promise<FallbackChainResult> {
  const requestId = guard.next();
  const attempts: TierAttemptLog[] = [];
  let lastReason: EngineErrorCode = 'UNKNOWN';

  // v10 Song Blocker & Auto-Duplicate guard: immediately skip blocked tracks without hitting network tiers
  if (track && isTrackBlocked(track)) {
    return {
      requestId,
      stale: false,
      url: null,
      tierId: null,
      blocked: true,
      reason: 'REMOVED',
      userMessage: 'Lagu ini ada di daftar blokir — otomatis dilewati.',
      attempts,
    };
  }

  for (const tier of tiers) {
    if (!guard.isCurrent(requestId) || externalSignal?.aborted) {
      return {
        requestId,
        stale: true,
        url: null,
        tierId: null,
        reason: 'TIMEOUT',
        attempts,
      };
    }

    // Circuit-breaker fast-skip: bypass OPEN endpoints immediately without waiting for timeout
    if (tier.endpointUrl && !isInstanceAllowed(tier.endpointUrl)) {
      attempts.push({
        tierId: tier.id,
        ok: false,
        durationMs: 0,
        skipped: true,
        reason: 'EXTRACTOR_BROKEN',
      });
      continue;
    }

    const tierController = new AbortController();
    const defaultBudget = tier.extendedDuration
      ? PLAYBACK_BUDGETS.LONG_MIX_TIER_TIMEOUT_MS
      : PLAYBACK_BUDGETS.TIER_TIMEOUT_MS;
    const timeoutMs = tier.timeoutMs ?? defaultBudget;
    const onExternalAbort = () => tierController.abort();
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });
    const timer = setTimeout(() => tierController.abort(), timeoutMs);
    const start = Date.now();

    try {
      const url = await tier.resolve(tierController.signal);
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);

      if (!guard.isCurrent(requestId)) {
        return { requestId, stale: true, url: null, tierId: null, attempts };
      }

      const elapsed = Date.now() - start;
      if (url && url.trim().length > 0) {
        if (tier.endpointUrl) {
          recordInstanceSuccess(tier.endpointUrl, elapsed);
        }
        attempts.push({ tierId: tier.id, ok: true, durationMs: elapsed });
        return {
          requestId,
          stale: false,
          url: url.trim(),
          tierId: tier.id,
          attempts,
        };
      }

      if (tier.endpointUrl) {
        recordInstanceFailure(tier.endpointUrl);
      }
      attempts.push({
        tierId: tier.id,
        ok: false,
        durationMs: elapsed,
        reason: 'UNKNOWN',
      });
    } catch (err) {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
      const reason = tierController.signal.aborted ? 'TIMEOUT' : classifyResolveError(err);
      lastReason = reason;
      if (tier.endpointUrl) {
        recordInstanceFailure(tier.endpointUrl);
      }
      attempts.push({
        tierId: tier.id,
        ok: false,
        durationMs: Date.now() - start,
        reason,
      });
    }
  }

  return {
    requestId,
    stale: !guard.isCurrent(requestId),
    url: null,
    tierId: null,
    reason: lastReason,
    userMessage: userMessageForErrorCode(lastReason),
    attempts,
  };
}

/**
 * Verifies proof-of-sound: playback is only considered successful when
 * isPlaying() is true AND playback position advances by >= 0.5 seconds.
 */
export function hasProofOfSound(
  startPosSec: number,
  currentPosSec: number,
  isPlaying: boolean
): boolean {
  if (!isPlaying) return false;
  if (!Number.isFinite(startPosSec) || !Number.isFinite(currentPosSec)) return false;
  return currentPosSec - startPosSec >= PLAYBACK_BUDGETS.PROOF_OF_SOUND_DELTA_SEC;
}
