import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Track } from '../../types/music';
import {
  buildFallbackQueryVariations,
  classifyTrackBadge,
  filterTracksByMode,
} from '../sources/normalize';
import {
  clearNegativeResolveCache,
  getNegativeResolveFailure,
  markTrackResolveFailed,
  NEGATIVE_RESOLVE_TTL_MS,
} from '../sources/resolveCache';
import {
  formatSanitizedTrackDiagnostic,
  MAX_MULTI_CANDIDATE_ATTEMPTS,
  resolveWithMultiCandidateFallback,
} from '../sources/registry';
import { pipedProvider } from '../sources/providers/piped';

function makeTrack(id: string, title = 'DJ I Will Be Fine', videoId = id): Track {
  return {
    id,
    videoId,
    title,
    artist: 'DJ Remix Viral',
    genre: 'Remix',
    duration: 32,
    artworkUrl: null,
    streamUrl: null,
    source: 'youtube',
    badge: 'remix',
    providerId: 'piped-browser',
  };
}

describe('TAKT v5 Catalog & Fallback — Tahap 6 (R20–R24)', () => {
  afterEach(() => {
    clearNegativeResolveCache();
    vi.restoreAllMocks();
  });

  it('R21: buildFallbackQueryVariations generates <= 4 deterministic generic variations for DJ/Remix/TikTok queries', () => {
    const vars = buildFallbackQueryVariations('DJ I Will Be Fine (Viral TikTok 2025)!!');
    expect(vars.length).toBeGreaterThanOrEqual(3);
    expect(vars.length).toBeLessThanOrEqual(4);
    expect(vars.some((v) => v.toLowerCase() === 'i will be fine')).toBe(true);
    expect(vars.some((v) => v.toLowerCase().includes('dj remix'))).toBe(true);
    expect(vars.some((v) => v.toLowerCase().includes('slowed'))).toBe(true);
  });

  it('R21: DJ / Remix / TikTok tracks (including short 25-44s clips) are NOT dropped and retain remix badge', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          items: [
            {
              url: '/watch?v=djFine00001',
              title: 'DJ I Will Be Fine Slowed Viral TikTok',
              uploaderName: 'Remix Channel',
              duration: 28,
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const res = await pipedProvider.search('dj i will be fine', { limit: 10, mode: 'all' });
    expect(res.tracks.length).toBe(1);
    expect(res.tracks[0].duration).toBe(28);
    expect(res.tracks[0].badge).toBe('remix');
    expect(classifyTrackBadge('DJ I Will Be Fine', 'Remix Channel')).toBe('remix');
    expect(filterTracksByMode(res.tracks, 'all').length).toBe(1);
    fetchSpy.mockRestore();
  });

  it('R21: resolveWithMultiCandidateFallback tries up to 8 candidates before failing and succeeds on candidate #5', async () => {
    const candidates = Array.from({ length: 10 }, (_, i) =>
      makeTrack(`yt-cand-${i + 1}`, `DJ I Will Be Fine #${i + 1}`, `vid${i + 1}`)
    );
    const attempted: string[] = [];

    const result = await resolveWithMultiCandidateFallback(candidates, {
      query: 'dj i will be fine',
      resolver: async (track) => {
        attempted.push(track.id);
        if (attempted.length < 5) {
          throw new Error('HTTP 403 expired stream');
        }
        return {
          engine: 'html-audio',
          playableUrl: 'https://example.invalid/audio.mp4',
          providerId: 'piped-browser',
          providerLabel: 'Piped Langsung',
          resolvedDuration: 185,
        };
      },
    });

    expect(result.track?.id).toBe('yt-cand-5');
    expect(result.diagnostic.succeeded).toBe(true);
    expect(result.diagnostic.steps.length).toBe(5);
    expect(attempted).toEqual(['yt-cand-1', 'yt-cand-2', 'yt-cand-3', 'yt-cand-4', 'yt-cand-5']);
  });

  it('R21: exhausts at most MAX_MULTI_CANDIDATE_ATTEMPTS (8) when all candidates fail', async () => {
    const candidates = Array.from({ length: 12 }, (_, i) =>
      makeTrack(`yt-fail-${i + 1}`, `Track Fail #${i + 1}`, `fvid${i + 1}`)
    );
    let calls = 0;
    const result = await resolveWithMultiCandidateFallback(candidates, {
      query: 'dj campuran viral',
      resolver: async () => {
        calls += 1;
        throw new Error('GEO_BLOCKED');
      },
    });

    expect(MAX_MULTI_CANDIDATE_ATTEMPTS).toBe(8);
    expect(calls).toBe(8);
    expect(result.track).toBeNull();
    expect(result.diagnostic.succeeded).toBe(false);
    expect(result.diagnostic.steps.length).toBe(8);
  });

  it('R21: negative resolve cache is capped <= 60s and NEVER blocks sibling candidates', async () => {
    const now = Date.now();
    markTrackResolveFailed('yt-bad-1', 'HTTP_403', 300_000); // attempt > 60s
    const entry = getNegativeResolveFailure('yt-bad-1', now);
    expect(entry).not.toBeNull();
    expect(entry!.expiresAt - now).toBeLessThanOrEqual(NEGATIVE_RESOLVE_TTL_MS + 50);
    // Expires cleanly after 60s
    expect(getNegativeResolveFailure('yt-bad-1', now + NEGATIVE_RESOLVE_TTL_MS + 100)).toBeNull();

    // Sibling candidate is NOT blocked and gets tried first!
    markTrackResolveFailed('yt-bad-1', 'HTTP_403');
    const cands = [makeTrack('yt-bad-1', 'DJ Bad'), makeTrack('yt-good-2', 'DJ Good')];
    const order: string[] = [];
    const res = await resolveWithMultiCandidateFallback(cands, {
      resolver: async (t) => {
        order.push(t.id);
        return {
          engine: 'html-audio',
          playableUrl: 'https://example.invalid/ok.mp3',
          providerId: 'audius',
          providerLabel: 'Audius',
        };
      },
    });
    expect(order[0]).toBe('yt-good-2');
    expect(res.track?.id).toBe('yt-good-2');
  });

  it('R21: excludeIds ("Putar versi lain") skips previously failed IDs in session', async () => {
    const cands = [makeTrack('yt-old-1', 'Old', 'v1'), makeTrack('yt-new-2', 'New', 'v2')];
    const res = await resolveWithMultiCandidateFallback(cands, {
      excludeIds: ['yt-old-1', 'v1'],
      resolver: async (t) => ({
        engine: 'html-audio',
        playableUrl: 'https://example.invalid/new.mp3',
        providerId: 'piped-browser',
        providerLabel: 'Piped',
      }),
    });
    expect(res.track?.id).toBe('yt-new-2');
    expect(res.diagnostic.steps[0].status).toBe('skipped-excluded');
  });

  it('R22: formatSanitizedTrackDiagnostic strips tokens, API keys, and signed URLs completely', () => {
    const text = formatSanitizedTrackDiagnostic({
      query: 'dj i will be fine?token=secret123',
      primaryTrackId: 'yt-1',
      createdAt: '2026-12-04T00:00:00.000Z',
      totalMs: 1234,
      succeeded: false,
      winningCandidateId: null,
      winningProvider: null,
      steps: [
        {
          candidateIndex: 0,
          candidateId: 'yt-1',
          title: 'DJ I Will Be Fine',
          provider: 'server-resolve',
          status: 'fail',
          reason: 'Fetch https://cdn.example.com/audio?sig=supersecret&apikey=anon_xyz failed',
          durationMs: 420,
        },
      ],
    });
    expect(text).not.toContain('secret123');
    expect(text).not.toContain('supersecret');
    expect(text).not.toContain('anon_xyz');
    expect(text).not.toContain('https://cdn.example.com');
    expect(text).toContain('ReFourX Diagnostik Lagu');
  });

  it('R23: playback-corpus.json contains >= 20 DJ/Remix/TikTok queries including required titles', () => {
    const corpusPath = path.resolve(process.cwd(), 'scripts/playback-corpus.json');
    const corpus = JSON.parse(fs.readFileSync(corpusPath, 'utf8')) as Array<{
      category: string;
      query: string;
    }>;
    const djEntries = corpus.filter((c) => c.category === 'dj-remix-tiktok');
    expect(djEntries.length).toBeGreaterThanOrEqual(20);
    const queries = new Set(corpus.map((c) => c.query.toLowerCase()));
    expect(queries.has('dj i will be fine')).toBe(true);
    expect(queries.has('i will be fine dj slowed')).toBe(true);
    expect(queries.has('dj campuran viral')).toBe(true);
  });
});
