/**
 * TAKT v5.1 — Unified Lyrics Types, Origin Labels & Confidence Metadata (R35, R41)
 */

export type LyricOrigin =
  | 'lrclib-synced'
  | 'lrclib-plain'
  | 'youtube-caption-manual'
  | 'youtube-caption-auto'
  | 'lyrics-ovh'
  | 'whisper-auto'
  | 'pasted-aligned'
  | 'manual'
  | 'fallback-unsynced'
  | 'experimental';

export type LyricConfidence = 'high' | 'medium' | 'low';

export interface LyricWord {
  word: string;
  startSec: number;
  endSec: number;
  confidence?: number;
}

export interface LyricLine {
  time: number;
  endTime?: number;
  text: string;
  words?: LyricWord[];
  lowConfidence?: boolean;
}

export interface LyricsQuery {
  trackId?: string;
  title: string;
  artist: string;
  album?: string;
  durationSec?: number;
  videoId?: string;
  preferredLang?: string;
  enableExperimental?: boolean;
}

export interface LyricsProviderAttempt {
  providerId: string;
  label: string;
  status: 'hit' | 'miss' | 'error' | 'timeout' | 'skipped';
  reason?: string;
  latencyMs: number;
  score?: number;
}

export interface LyricsProviderPayload {
  lines: LyricLine[];
  plainText: string | null;
  syncedRaw: string | null;
  origin: LyricOrigin;
  originLabel: string;
  confidence: LyricConfidence;
  isSynced: boolean;
  isApproximate: boolean;
  instrumental?: boolean;
  language?: string;
  providerId: string;
  score?: number;
}

export interface LyricsResult extends LyricsProviderPayload {
  attempts: LyricsProviderAttempt[];
}

export interface LyricsProvider {
  id: string;
  label: string;
  timeoutMs: number;
  fetch(query: LyricsQuery, signal?: AbortSignal): Promise<LyricsProviderPayload | null>;
}

export function formatLyricOriginLabel(origin: LyricOrigin): string {
  switch (origin) {
    case 'lrclib-synced':
      return 'LRCLIB · tersinkron';
    case 'youtube-caption-manual':
      return 'Caption YouTube';
    case 'youtube-caption-auto':
      return 'Caption YouTube (otomatis)';
    case 'whisper-auto':
      return 'Transkripsi otomatis (perkiraan)';
    case 'pasted-aligned':
      return 'Tempel · selaras otomatis (perkiraan)';
    case 'manual':
      return 'Manual';
    case 'lrclib-plain':
    case 'lyrics-ovh':
    case 'fallback-unsynced':
      return 'Tidak tersinkron';
    case 'experimental':
      return 'Eksperimental (perkiraan)';
  }
}

export function isApproximateOrigin(origin: LyricOrigin): boolean {
  return (
    origin === 'youtube-caption-auto' ||
    origin === 'whisper-auto' ||
    origin === 'pasted-aligned' ||
    origin === 'fallback-unsynced' ||
    origin === 'experimental'
  );
}
