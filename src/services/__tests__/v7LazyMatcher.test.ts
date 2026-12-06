import { beforeEach, describe, expect, it } from 'vitest';
import { isSafePlaylistImportUrl } from '../../lib/proxySecurity';
import {
  MATCH_AUTO_THRESHOLD,
  MATCH_REVIEW_THRESHOLD,
  buildLazyPlaylistTracks,
  classifyMatchScore,
  computePlaylistImportSummary,
  dedupeImportedEntries,
  formatImportSummaryText,
  mergeImportedPlaylistIntoLibrary,
  scoreImportCandidate,
  type MatchCandidateLike,
} from '../importers/matcher';
import {
  LazyMatchScheduler,
  MAX_MATCH_CONCURRENCY,
  clearMatchJobState,
  loadMatchJobState,
  type MatchSearchAdapters,
} from '../importers/matchScheduler';
import type { ImportedTrackEntry } from '../importers/types';
import type { CustomPlaylist, Track } from '../../types/music';

function makeCandidate(overrides: Partial<MatchCandidateLike> = {}): MatchCandidateLike {
  return {
    id: 'yt-abc12345678',
    videoId: 'abc12345678',
    title: 'Hati-Hati di Jalan',
    artist: 'Tulus',
    duration: 242,
    artworkUrl: null,
    streamUrl: null,
    source: 'youtube',
    providerId: 'piped',
    ...overrides,
  };
}

describe('Lazy Import Matcher, Quota Budget & Re-Import Merge (I8–I11)', () => {
  beforeEach(async () => {
    await clearMatchJobState('pl-sched-1');
    await clearMatchJobState('pl-quota-1');
    await clearMatchJobState('pl-resume-1');
  });

  it('I9: scores candidates accurately across >=0.85 ready, 0.60–0.85 review, <0.60 unmatched, plus ISRC bonus', () => {
    const entry = {
      title: 'Hati-Hati di Jalan (Official Audio)',
      artist: 'Tulus',
      durationSec: 242,
      isrc: 'IDABC2200002',
    };

    const exact = scoreImportCandidate(entry, makeCandidate());
    expect(exact).toBeGreaterThanOrEqual(MATCH_AUTO_THRESHOLD);
    expect(classifyMatchScore(exact)).toBe('ready');

    // Ambiguous / different artist + duration offset -> lands in review or lower
    const reviewCand = scoreImportCandidate(
      { title: 'Hati-Hati di Jalan', artist: 'Tulus', durationSec: 242 },
      makeCandidate({
        title: 'Hati-Hati di Jalan (Piano Version)',
        artist: 'Acoustic Cover Channel',
        duration: 205,
      })
    );
    expect(reviewCand).toBeGreaterThanOrEqual(MATCH_REVIEW_THRESHOLD);
    expect(reviewCand).toBeLessThan(MATCH_AUTO_THRESHOLD);
    expect(classifyMatchScore(reviewCand)).toBe('review');

    // Completely different track -> unmatched
    const mismatch = scoreImportCandidate(
      entry,
      makeCandidate({ title: 'Bohemian Rhapsody', artist: 'Queen', duration: 354 })
    );
    expect(mismatch).toBeLessThan(MATCH_REVIEW_THRESHOLD);
    expect(classifyMatchScore(mismatch)).toBe('unmatched');

    // ISRC exact match boosts a noisy/remixed candidate over the auto threshold
    const baseNoIsrc = scoreImportCandidate(
      { title: 'Hati Hati', artist: 'Tulus', durationSec: 242 },
      makeCandidate({ title: 'Hati-Hati di Jalan Live', artist: 'Tulus', duration: 242 })
    );
    const boostedIsrc = scoreImportCandidate(
      { title: 'Hati Hati', artist: 'Tulus', durationSec: 242, isrc: 'IDABC2200002' },
      makeCandidate({
        title: 'Hati-Hati di Jalan Live',
        artist: 'Tulus',
        duration: 242,
        isrc: 'IDABC2200002',
      })
    );
    expect(boostedIsrc).toBeGreaterThan(baseNoIsrc);
    expect(boostedIsrc).toBeGreaterThanOrEqual(MATCH_AUTO_THRESHOLD);
  });

  it('I8 (Perf & Zero Server Calls): creates a 500-track lazy playlist synchronously in < 100ms with ZERO network calls', () => {
    const entries: ImportedTrackEntry[] = Array.from({ length: 500 }, (_, i) => ({
      title: `Track Title ${i + 1}`,
      artist: `Artist ${(i % 40) + 1}`,
      durationSec: 180 + (i % 90),
      sourceIndex: i,
    }));

    const t0 = performance.now();
    const tracks = buildLazyPlaylistTracks(entries, 'Diimpor dari Spotify (berkas CSV Exportify)');
    const elapsedMs = performance.now() - t0;

    expect(tracks).toHaveLength(500);
    expect(elapsedMs).toBeLessThan(100);
    expect(tracks[0].importMeta?.status).toBe('pending');
    expect(tracks[499].title).toBe('Track Title 500');
  });

  it('I10: scheduler enforces concurrency <= 3, uses client-first, and stops server calls after QuotaGuard trips', async () => {
    const entries: ImportedTrackEntry[] = Array.from({ length: 10 }, (_, i) => ({
      title: `Song ${i + 1}`,
      artist: `Singer ${i + 1}`,
      durationSec: 200,
      sourceIndex: i,
    }));
    const tracks = buildLazyPlaylistTracks(entries, 'CSV');

    let inFlight = 0;
    let maxInFlight = 0;
    let serverCalls = 0;

    const adapters: MatchSearchAdapters = {
      async searchClient(query) {
        inFlight++;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((r) => setTimeout(r, 12));
        inFlight--;
        // Make even tracks miss on client so server gets tried first, odd tracks match directly on client
        const match = query.match(/Song (\d+)/);
        const num = match ? Number(match[1]) : 1;
        if (num % 2 === 1) {
          return {
            candidates: [
              makeCandidate({
                id: `c-${num}`,
                videoId: `vid0000000${num}`.slice(-11),
                title: `Song ${num}`,
                artist: `Singer ${num}`,
                duration: 200,
              }),
            ],
          };
        }
        return { candidates: [] };
      },
      async searchServer() {
        serverCalls++;
        // Trip server quota on the very first server call!
        return { candidates: [], quotaTripped: true };
      },
    };

    const resolvedMap = new Map<string, Track>();
    const scheduler = new LazyMatchScheduler({
      playlistId: 'pl-quota-1',
      tracks,
      concurrency: 10, // Requesting 10 MUST still clamp to MAX_MATCH_CONCURRENCY (3)
      pacingDelayMs: 5,
      adapters,
      onTrackResolved: (id, updated) => resolvedMap.set(id, updated),
    });

    const finalProgress = await scheduler.start();
    expect(maxInFlight).toBeLessThanOrEqual(MAX_MATCH_CONCURRENCY);
    expect(finalProgress.status).toBe('completed');
    expect(finalProgress.processed).toBe(10);
    expect(finalProgress.serverQuotaPaused).toBe(true);
    // Server calls stopped promptly after quotaTripped (at most MAX_MATCH_CONCURRENCY in-flight race)
    expect(serverCalls).toBeLessThanOrEqual(MAX_MATCH_CONCURRENCY);
    expect(finalProgress.ready).toBe(5); // 5 odd tracks matched on client
  });

  it('I10: supports pause, resume, cancel, and persists checkpoint to skip already-matched items on restart', async () => {
    const entries: ImportedTrackEntry[] = Array.from({ length: 6 }, (_, i) => ({
      title: `Track ${i + 1}`,
      artist: 'Artist A',
      durationSec: 210,
      sourceIndex: i,
    }));
    const tracks = buildLazyPlaylistTracks(entries, 'CSV');
    const searchedQueries: string[] = [];

    const makeAdapters = (): MatchSearchAdapters => ({
      async searchClient(query) {
        searchedQueries.push(query);
        await new Promise((r) => setTimeout(r, 8));
        const m = query.match(/Track (\d+)/);
        const n = m ? m[1] : '1';
        return {
          candidates: [
            makeCandidate({
              id: `c-${n}`,
              videoId: `vid0000000${n}`.slice(-11),
              title: `Track ${n}`,
              artist: 'Artist A',
              duration: 210,
            }),
          ],
        };
      },
      async searchServer() {
        return { candidates: [] };
      },
    });

    // Run 1: cancel after 2 tracks finish
    const updatedTracks = [...tracks];
    const sched1 = new LazyMatchScheduler({
      playlistId: 'pl-resume-1',
      tracks: updatedTracks,
      concurrency: 1,
      pacingDelayMs: 2,
      adapters: makeAdapters(),
      onTrackResolved: (id, up) => {
        const idx = updatedTracks.findIndex((t) => t.id === id);
        if (idx >= 0) updatedTracks[idx] = up;
        if (searchedQueries.length >= 2) {
          sched1.cancel();
        }
      },
    });
    const prog1 = await sched1.start();
    expect(prog1.status).toBe('cancelled');
    expect(prog1.processed).toBe(2);

    const saved = await loadMatchJobState('pl-resume-1');
    expect(saved?.completedTrackIds).toHaveLength(2);

    // Run 2 (simulated app restart): ONLY remaining 4 tracks should be searched!
    searchedQueries.length = 0;
    const sched2 = new LazyMatchScheduler({
      playlistId: 'pl-resume-1',
      tracks: updatedTracks,
      concurrency: 2,
      pacingDelayMs: 0,
      adapters: makeAdapters(),
      onTrackResolved: (id, up) => {
        const idx = updatedTracks.findIndex((t) => t.id === id);
        if (idx >= 0) updatedTracks[idx] = up;
      },
    });
    const prog2 = await sched2.start();
    expect(prog2.status).toBe('completed');
    expect(searchedQueries).toHaveLength(4);
    expect(prog2.ready).toBe(6);
  });

  it('I11: preserves order, deduplicates title+artist, merges re-imports without duplicating, and formats summary', () => {
    const entries: ImportedTrackEntry[] = [
      { title: 'Hati-Hati di Jalan', artist: 'Tulus', sourceIndex: 0 },
      { title: 'Bertaut', artist: 'Nadin Amizah', sourceIndex: 1 },
      { title: 'Hati-Hati di Jalan', artist: 'tulus', sourceIndex: 2 }, // duplicate
      { title: 'Dan', artist: 'Sheila On 7', sourceIndex: 3 },
    ];

    const deduped = dedupeImportedEntries(entries);
    expect(deduped.duplicateCount).toBe(1);
    expect(deduped.unique.map((e) => e.title)).toEqual([
      'Hati-Hati di Jalan',
      'Bertaut',
      'Dan',
    ]);

    const initialTracks = buildLazyPlaylistTracks(
      deduped.unique,
      'Diimpor dari Spotify (berkas CSV Exportify)'
    );
    const existing: CustomPlaylist[] = [
      {
        id: 'liked',
        name: 'Disukai',
        description: '',
        tracks: [],
        createdAt: 1,
        updatedAt: 1,
        isSystemLiked: true,
      },
    ];

    // First import creates new playlist
    const first = mergeImportedPlaylistIntoLibrary(existing, {
      name: 'Malam Santai',
      tracks: initialTracks,
      importOrigin: 'Diimpor dari Spotify (berkas CSV Exportify)',
    });
    expect(first.mergedExisting).toBe(false);
    expect(first.playlists).toHaveLength(2);
    expect(first.targetPlaylist.tracks).toHaveLength(3);

    // Re-import same playlist with 1 new track + 2 existing -> merges without duplicating playlist or tracks
    const secondTracks = buildLazyPlaylistTracks(
      [
        { title: 'Bertaut', artist: 'Nadin Amizah', sourceIndex: 0 },
        { title: 'Sial', artist: 'Mahalini', sourceIndex: 1 },
      ],
      'Diimpor dari Spotify (berkas CSV Exportify)'
    );
    const second = mergeImportedPlaylistIntoLibrary(first.playlists, {
      name: 'Malam Santai',
      tracks: secondTracks,
      importOrigin: 'Diimpor dari Spotify (berkas CSV Exportify)',
    });
    expect(second.mergedExisting).toBe(true);
    expect(second.playlists).toHaveLength(2); // NO duplicate playlist!
    expect(second.addedCount).toBe(1);
    expect(second.skippedDuplicates).toBe(1);
    expect(second.targetPlaylist.tracks.map((t) => t.title)).toEqual([
      'Hati-Hati di Jalan',
      'Bertaut',
      'Dan',
      'Sial',
    ]);

    const summary = computePlaylistImportSummary([
      { ...initialTracks[0], videoId: 'v1', importMeta: { status: 'ready' } },
      { ...initialTracks[1], importMeta: { status: 'review' } },
      { ...initialTracks[2], importMeta: { status: 'unmatched' } },
    ]);
    expect(formatImportSummaryText(summary)).toBe(
      '1 siap · 1 perlu tinjau · 1 tidak ditemukan'
    );
  });

  it('supports public Spotify playlist/album URLs (including /intl-id/) and 1-click re-sync via sourceUrl', () => {
    const plParsed = isSafePlaylistImportUrl(
      'https://open.spotify.com/intl-id/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc123'
    );
    expect(plParsed?.kind).toBe('spotify');
    expect(plParsed?.spotifyType).toBe('playlist');
    expect(plParsed?.spotifyId).toBe('37i9dQZF1DXcBWIGoYBM5M');

    const albumParsed = isSafePlaylistImportUrl(
      'https://open.spotify.com/album/4yP0hdKOZPNshxUOjY0cZj'
    );
    expect(albumParsed?.kind).toBe('spotify');
    expect(albumParsed?.spotifyType).toBe('album');

    const sourceUrl = 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M';
    const batch1 = buildLazyPlaylistTracks(
      [
        {
          title: 'Die With A Smile',
          artist: 'Lady Gaga & Bruno Mars',
          artworkUrl: 'https://i.scdn.co/image/cover1',
          sourceIndex: 0,
        },
      ],
      'Diimpor dari Spotify (tautan publik)'
    );
    expect(batch1[0].artworkUrl).toBe('https://i.scdn.co/image/cover1');

    const first = mergeImportedPlaylistIntoLibrary([], {
      name: 'Today Top Hits',
      tracks: batch1,
      importOrigin: 'Diimpor dari Spotify (tautan publik)',
      sourceUrl,
      lastSyncedAt: 1_700_000_000_000,
    });
    expect(first.targetPlaylist.sourceUrl).toBe(sourceUrl);
    expect(first.targetPlaylist.lastSyncedAt).toBe(1_700_000_000_000);

    // Even if user renames the playlist locally, re-sync matches by sourceUrl & appends only new tracks
    const renamed = [{ ...first.targetPlaylist, name: 'Favoritku' }];
    const batch2 = buildLazyPlaylistTracks(
      [
        { title: 'Die With A Smile', artist: 'Lady Gaga & Bruno Mars', sourceIndex: 0 },
        { title: 'BIRDS OF A FEATHER', artist: 'Billie Eilish', sourceIndex: 1 },
      ],
      'Diimpor dari Spotify (tautan publik)'
    );
    const resynced = mergeImportedPlaylistIntoLibrary(renamed, {
      name: 'Today Top Hits',
      tracks: batch2,
      importOrigin: 'Diimpor dari Spotify (tautan publik)',
      sourceUrl,
      lastSyncedAt: 1_700_000_999_000,
    });
    expect(resynced.mergedExisting).toBe(true);
    expect(resynced.addedCount).toBe(1);
    expect(resynced.targetPlaylist.name).toBe('Favoritku');
    expect(resynced.targetPlaylist.lastSyncedAt).toBe(1_700_000_999_000);
    expect(resynced.targetPlaylist.tracks).toHaveLength(2);
  });
});
