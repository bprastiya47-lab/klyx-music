import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomPlaylist, OfflineTrackMeta, Track } from '../../types/music';
import {
  BUILTIN_SMART_PLAYLIST_PRESETS,
  buildPlayHistoryMetricMap,
  deleteCustomSmartPlaylist,
  evaluateSmartPlaylist,
  extractTrackReleaseYear,
  loadCustomSmartPlaylists,
  saveCustomSmartPlaylist,
  summarizeSmartPlaylistRules,
} from '../smartPlaylists';
import {
  applySmartFilterToTracks,
  buildHomeCuratedSections,
  buildSpeedDialGrid,
  loadTasteExclusions,
  resolveExcludedTasteTrackIds,
  saveTasteExclusions,
  togglePlaylistTasteExclusion,
  toggleTrackTasteExclusion,
} from '../../utils/homeCuration';
import { buildTunedRadioQueue } from '../../features/v9/discovery/smartDiscoveryEngine';
import {
  buildJellyfinAuthHeaders,
  buildSubsonicEndpointUrl,
  buildWebDavAuthHeaders,
  searchSelfHostedTracks,
  testPrivateSourceConnection,
  validatePrivateSourceUrl,
} from '../privateSource';
import {
  canStartOfflineDownload,
  DYNAMIC_CACHE_LIMIT_BYTES,
  estimatePlaylistDownloadBytes,
  OfflineDownloadQueue,
  pruneOfflineCacheLru,
  shouldPreferOfflinePlayback,
  verifyOfflineTrackIntegrity,
} from '../offlineCache';

const DAY_MS = 24 * 60 * 60 * 1000;

function makeTrack(overrides: Partial<Track> & { id: string; title: string; artist: string }): Track {
  return {
    genre: 'Pop Indonesia',
    duration: 210,
    artworkUrl: null,
    streamUrl: `https://example.com/audio/${overrides.id}.m4a`,
    source: 'youtube',
    ...overrides,
  };
}

function makeOfflineMeta(
  overrides: Partial<OfflineTrackMeta> & { id: string; title: string; artist: string }
): OfflineTrackMeta {
  return {
    genre: 'Pop',
    duration: 210,
    artworkUrl: null,
    streamUrl: `https://example.com/audio/${overrides.id}.m4a`,
    source: 'youtube',
    savedAt: Date.now(),
    byteSize: 4096,
    hasArtworkBlob: false,
    cacheMode: 'full-audio',
    ...overrides,
  };
}

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => {
      map.clear();
    },
    get length() {
      return map.size;
    },
    key: (idx: number) => Array.from(map.keys())[idx] ?? null,
  };
}

beforeEach(() => {
  vi.stubGlobal('localStorage', createMemoryStorage());
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Sprint 5B — Smart Dynamic Playlists', () => {
  const now = Date.UTC(2026, 5, 15, 12, 0, 0);

  const tracks: Track[] = [
    makeTrack({ id: 't-old', title: 'Kenangan Lama', artist: 'Dewa 19', album: 'Pandawa Lima (1997)', releaseYear: 1997, duration: 280 }),
    makeTrack({ id: 't-fav', title: 'Komang', artist: 'Raim Laode', releaseYear: 2023, duration: 222 }),
    makeTrack({ id: 't-inst', title: 'Rainy Study Beats (Instrumental)', artist: 'Lo-Fi Lab', genre: 'Lo-Fi Instrumental', releaseYear: 2025, duration: 185 }),
    makeTrack({ id: 't-off', title: 'Sial', artist: 'Mahalini', releaseYear: 2023, duration: 243 }),
    makeTrack({ id: 't-short', title: 'Intro Interlude', artist: 'Hindia', releaseYear: 2024, duration: 55 }),
  ];

  const events = [
    { trackId: 't-old', timestamp: now - 45 * DAY_MS },
    { trackId: 't-fav', timestamp: now - 2 * DAY_MS },
    { trackId: 't-fav', timestamp: now - 1 * DAY_MS },
    { trackId: 't-fav', timestamp: now - 3 * 3600 * 1000 },
  ];

  it('evaluates all 4 built-in presets accurately', () => {
    expect(BUILTIN_SMART_PLAYLIST_PRESETS).toHaveLength(4);
    const playHistory = buildPlayHistoryMetricMap(events, [], now);
    const offlineIds = new Set(['t-off', 't-inst']);

    const unplayedPreset = BUILTIN_SMART_PLAYLIST_PRESETS.find((p) => p.id === 'smart-unplayed-30d')!;
    const unplayed = evaluateSmartPlaylist(unplayedPreset, {
      libraryTracks: tracks,
      playHistory,
      offlineIds,
      nowMs: now,
    });
    expect(unplayed.map((t) => t.id)).toContain('t-old');
    expect(unplayed.map((t) => t.id)).not.toContain('t-fav');

    const weeklyPreset = BUILTIN_SMART_PLAYLIST_PRESETS.find((p) => p.id === 'smart-weekly-favorites')!;
    const weekly = evaluateSmartPlaylist(weeklyPreset, {
      libraryTracks: tracks,
      playHistory,
      offlineIds,
      nowMs: now,
    });
    expect(weekly.map((t) => t.id)).toEqual(['t-fav']);

    const focusPreset = BUILTIN_SMART_PLAYLIST_PRESETS.find((p) => p.id === 'smart-focus-no-vocal')!;
    const focus = evaluateSmartPlaylist(focusPreset, {
      libraryTracks: tracks,
      playHistory,
      offlineIds,
      nowMs: now,
    });
    expect(focus.map((t) => t.id)).toEqual(['t-inst']);

    const offlinePreset = BUILTIN_SMART_PLAYLIST_PRESETS.find((p) => p.id === 'smart-offline-ready')!;
    const offline = evaluateSmartPlaylist(offlinePreset, {
      libraryTracks: tracks,
      playHistory,
      offlineIds,
      nowMs: now,
    });
    expect(offline.map((t) => t.id).sort()).toEqual(['t-inst', 't-off']);
  });

  it('supports custom rule filters (release year, excludeArtists, min/max duration) and persistence', () => {
    expect(extractTrackReleaseYear(tracks[0])).toBe(1997);

    const saved = saveCustomSmartPlaylist({
      name: 'Pop Modern Tanpa Mahalini',
      description: '2020-2026 durasi 3-5 menit',
      accentColor: '#C4F135',
      rules: {
        releaseYearMin: 2020,
        releaseYearMax: 2026,
        excludeArtists: ['Mahalini'],
        minDurationSec: 180,
        maxDurationSec: 300,
        sortBy: 'newest-release',
        limit: 20,
      },
    });

    expect(loadCustomSmartPlaylists()).toHaveLength(1);
    const summary = summarizeSmartPlaylistRules(saved.rules);
    expect(summary).toContain('2020');
    expect(summary).toContain('Mahalini');

    const result = evaluateSmartPlaylist(saved, { libraryTracks: tracks, nowMs: now });
    expect(result.map((t) => t.id)).toEqual(['t-inst', 't-fav']);

    deleteCustomSmartPlaylist(saved.id);
    expect(loadCustomSmartPlaylists()).toHaveLength(0);
  });
});

describe('Sprint 5B — Taste Exclusion, Smart Filters, Speed Dial 3x3 & Radio Tuner', () => {
  const now = Date.now();
  const sleepTrack = makeTrack({ id: 'sleep-1', title: 'Hujan Deras Tidur', artist: 'Rain Ambience', genre: 'Sleep Ambient' });
  const popTrack = makeTrack({ id: 'pop-1', title: 'Sial', artist: 'Mahalini', genre: 'Pop Indonesia', releaseYear: 2025 });
  const workoutTrack = makeTrack({ id: 'run-1', title: 'Lari Pagi EDM', artist: 'DJ Kinetic', genre: 'Workout Electronic', duration: 195 });
  const focusTrack = makeTrack({ id: 'foc-1', title: 'Deep Focus Piano', artist: 'Study Room', genre: 'Lo-Fi Study' });

  const playlists: CustomPlaylist[] = [
    {
      id: 'pl-sleep',
      name: 'Suara Hujan Tidur',
      description: 'Untuk tidur malam',
      tracks: [sleepTrack],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'pl-main',
      name: 'Favorit Harian',
      description: 'Pop utama',
      tracks: [popTrack, workoutTrack, focusTrack],
      createdAt: now,
      updatedAt: now,
    },
  ];

  it('excludes playlist/track from taste profile and home recommendation seeds', () => {
    saveTasteExclusions({ excludedTrackIds: [], excludedPlaylistIds: [] });
    togglePlaylistTasteExclusion('pl-sleep');
    toggleTrackTasteExclusion('foc-1');

    const state = loadTasteExclusions();
    expect(state.excludedPlaylistIds).toContain('pl-sleep');
    expect(state.excludedTrackIds).toContain('foc-1');

    const excludedIds = resolveExcludedTasteTrackIds(state, playlists);
    expect(excludedIds.has('sleep-1')).toBe(true);
    expect(excludedIds.has('foc-1')).toBe(true);
    expect(excludedIds.has('pop-1')).toBe(false);

    const curated = buildHomeCuratedSections(
      [{ id: 's1', title: 'Untukmu', subtitle: 'Kurasi', tracks: [sleepTrack, popTrack, workoutTrack, focusTrack] }],
      [popTrack],
      new Date(),
      { excludedFromTasteIds: excludedIds, playlists }
    );
    expect(curated.recommendedTracks.map((t) => t.id)).not.toContain('sleep-1');
    expect(curated.recommendedTracks.map((t) => t.id)).not.toContain('foc-1');
  });

  it('applies Smart Filters and builds a deduplicated Speed Dial 3x3 grid (max 9)', () => {
    const all = [sleepTrack, popTrack, workoutTrack, focusTrack];
    expect(applySmartFilterToTracks(all, 'mood-energi').map((t) => t.id)).toContain('run-1');
    expect(applySmartFilterToTracks(all, 'mood-fokus').map((t) => t.id)).toContain('foc-1');
    expect(applySmartFilterToTracks(all, 'source-offline', new Set(['pop-1'])).map((t) => t.id)).toEqual(['pop-1']);

    const manyTracks = Array.from({ length: 14 }, (_, i) =>
      makeTrack({ id: `sd-${i}`, title: `Track ${i}`, artist: `Artist ${i}` })
    );
    const grid = buildSpeedDialGrid(manyTracks.slice(0, 4), manyTracks);
    expect(grid).toHaveLength(9);
    expect(new Set(grid.map((t) => t.id)).size).toBe(9);
  });

  it('tunes Radio Queue between Familiar/Exploration and Energy levels while respecting exclusions', () => {
    const familiarPool = [
      makeTrack({ id: 'f1', title: 'Chill Acoustic', artist: 'Nadin', genre: 'Indie Acoustic' }),
      makeTrack({ id: 'f2', title: 'Hype Dance', artist: 'Weird Genius', genre: 'EDM Workout' }),
      makeTrack({ id: 'f3', title: 'Sleep Noise', artist: 'White Noise', genre: 'Sleep' }),
    ];
    const discoveryPool = [
      makeTrack({ id: 'd1', title: 'New Synthwave', artist: 'Midnight Run', genre: 'Electronic Rock' }),
      makeTrack({ id: 'd2', title: 'Quiet Rain Piano', artist: 'Mellow Keys', genre: 'Lo-Fi Chill' }),
      makeTrack({ id: 'd3', title: 'Power Gym Beat', artist: 'Pulse Crew', genre: 'Workout Hip-Hop' }),
    ];

    const exploreHighEnergy = buildTunedRadioQueue(
      { familiarityRatio: 20, energyLevel: 88, limit: 4 },
      { familiarPool, discoveryPool, excludedFromTasteIds: new Set(['f3']) }
    );
    expect(exploreHighEnergy.tracks.map((t) => t.id)).not.toContain('f3');
    expect(exploreHighEnergy.discoveryCount).toBeGreaterThanOrEqual(exploreHighEnergy.familiarCount);
    expect(exploreHighEnergy.summaryLabel).toContain('Energi Tinggi');

    const familiarChill = buildTunedRadioQueue(
      { familiarityRatio: 90, energyLevel: 20, limit: 4 },
      { familiarPool, discoveryPool, excludedFromTasteIds: new Set(['f3']) }
    );
    expect(familiarChill.familiarCount).toBeGreaterThanOrEqual(familiarChill.discoveryCount);
    expect(familiarChill.summaryLabel).toContain('Santai');
  });
});

describe('Sprint 5B — Multi-Cloud & Self-Hosted Bridge (Navidrome / Subsonic / Jellyfin / WebDAV)', () => {
  it('enforces strict HTTPS and rejects private/loopback hosts or embedded credentials', () => {
    expect(validatePrivateSourceUrl('https://navidrome.myhome.example').valid).toBe(true);
    expect(validatePrivateSourceUrl('http://navidrome.myhome.example').valid).toBe(false);
    expect(validatePrivateSourceUrl('https://127.0.0.1:4533').valid).toBe(false);
    expect(validatePrivateSourceUrl('https://192.168.1.20/music').valid).toBe(false);
    expect(validatePrivateSourceUrl('https://admin:secret@navidrome.myhome.example').valid).toBe(false);
  });

  it('builds salted MD5 Subsonic/Navidrome auth without plaintext password in URL', () => {
    const url = buildSubsonicEndpointUrl(
      'https://musik.example.org',
      'ping.view',
      { username: 'dina', token: 'super-secret-pass' },
      {},
      'fixedsalt123'
    );
    expect(url).toBeTruthy();
    expect(url!).not.toContain('super-secret-pass');
    expect(url!).toContain('/rest/ping.view?');
    expect(url!).toContain('u=dina');
    expect(url!).toContain('s=fixedsalt123');
    expect(url!).toMatch(/t=[0-9a-f]{32}/);
    expect(url!).toContain('f=json');
  });

  it('builds Jellyfin & WebDAV auth headers and tests live connections cleanly', async () => {
    const jfHeaders = buildJellyfinAuthHeaders('jf-api-key-123');
    expect(jfHeaders['X-Emby-Token']).toBe('jf-api-key-123');
    expect(jfHeaders.Authorization).toContain('Token="jf-api-key-123"');

    const davBasic = buildWebDavAuthHeaders('user1', 'pass1');
    expect(davBasic.Authorization.startsWith('Basic ')).toBe(true);
    const davBearer = buildWebDavAuthHeaders('', 'tok-abc');
    expect(davBearer.Authorization).toBe('Bearer tok-abc');

    const fetchMock = vi.fn().mockImplementation(async (input: string) => {
      if (input.includes('ping.view')) {
        return new Response(
          JSON.stringify({ 'subsonic-response': { status: 'ok', version: '1.16.1', type: 'navidrome' } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (input.includes('search3.view')) {
        return new Response(
          JSON.stringify({
            'subsonic-response': {
              status: 'ok',
              searchResult3: {
                song: [{ id: 'song-42', title: 'Flac Master', artist: 'Tulus', album: 'Manusia', duration: 240, year: 2022 }],
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (input.includes('/System/Info')) {
        return new Response(JSON.stringify({ Version: '10.9.11', ServerName: 'HomeJelly' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('<d:multistatus/>', { status: 207 });
    });

    const navPing = await testPrivateSourceConnection(
      { enabled: true, provider: 'navidrome', baseUrl: 'https://musik.example.org', username: 'dina', token: 'pw' },
      fetchMock
    );
    expect(navPing.ok).toBe(true);
    expect(navPing.message.toLowerCase()).toContain('navidrome');

    const navTracks = await searchSelfHostedTracks(
      { enabled: true, provider: 'navidrome', baseUrl: 'https://musik.example.org', username: 'dina', token: 'pw' },
      'Tulus',
      20,
      fetchMock
    );
    expect(navTracks).toHaveLength(1);
    expect(navTracks[0].title).toBe('Flac Master');
    expect(navTracks[0].releaseYear).toBe(2022);

    const jfPing = await testPrivateSourceConnection(
      { enabled: true, provider: 'jellyfin', baseUrl: 'https://jf.example.org', token: 'jf-key' },
      fetchMock
    );
    expect(jfPing.ok).toBe(true);
    expect(jfPing.message).toContain('HomeJelly');

    const davPing = await testPrivateSourceConnection(
      { enabled: true, provider: 'webdav', baseUrl: 'https://dav.example.org/music', username: 'u', token: 'p' },
      fetchMock
    );
    expect(davPing.ok).toBe(true);
  });
});

describe('Sprint 5B — Smart Offline Manager (LRU 60d, Wi-Fi Only, Parallel Queue & Integrity)', () => {
  const now = Date.UTC(2026, 5, 15, 12, 0, 0);

  it('prunes unpinned >60d tracks and enforces Dynamic Cache Limit while protecting pinned items', async () => {
    const metas: OfflineTrackMeta[] = [
      makeOfflineMeta({
        id: 'pinned-old',
        title: 'Pinned Classic',
        artist: 'Sheila',
        savedAt: now - 90 * DAY_MS,
        lastPlayedAt: now - 90 * DAY_MS,
        pinned: true,
        byteSize: 600 * 1024 * 1024,
      }),
      makeOfflineMeta({
        id: 'stale-unpinned',
        title: 'Forgotten Song',
        artist: 'Old Band',
        savedAt: now - 75 * DAY_MS,
        lastPlayedAt: now - 75 * DAY_MS,
        pinned: false,
        byteSize: 200 * 1024 * 1024,
      }),
      makeOfflineMeta({
        id: 'recent-older',
        title: 'Played 20d Ago',
        artist: 'Artist A',
        savedAt: now - 25 * DAY_MS,
        lastPlayedAt: now - 20 * DAY_MS,
        pinned: false,
        byteSize: 500 * 1024 * 1024,
      }),
      makeOfflineMeta({
        id: 'recent-fresh',
        title: 'Played Today',
        artist: 'Artist B',
        savedAt: now - 5 * DAY_MS,
        lastPlayedAt: now - 1 * DAY_MS,
        pinned: false,
        byteSize: 400 * 1024 * 1024,
      }),
    ];

    const deleted: string[] = [];
    const plan = await pruneOfflineCacheLru({
      tracks: metas,
      maxBytes: DYNAMIC_CACHE_LIMIT_BYTES['1gb'],
      maxAgeDays: 60,
      nowMs: now,
      deleteTrack: async (id) => {
        deleted.push(id);
      },
    });

    expect(plan.evictedIds).toContain('stale-unpinned');
    expect(plan.evictedIds).toContain('recent-older');
    expect(plan.evictedIds).not.toContain('pinned-old');
    expect(plan.evictedIds).not.toContain('recent-fresh');
    expect(deleted).toEqual(plan.evictedIds);
  });

  it('evaluates Auto Online/Offline Switch, Wi-Fi-only guard, playlist MB estimate & integrity check', async () => {
    expect(shouldPreferOfflinePlayback({ autoOfflineSwitch: true }, { onLine: false })).toBe(true);
    expect(
      shouldPreferOfflinePlayback(
        { autoOfflineSwitch: true },
        { onLine: true, connection: { type: 'cellular', effectiveType: '4g' } }
      )
    ).toBe(true);
    expect(
      shouldPreferOfflinePlayback(
        { autoOfflineSwitch: true },
        { onLine: true, connection: { type: 'wifi', effectiveType: '4g' } }
      )
    ).toBe(false);

    const blockedCell = canStartOfflineDownload(
      { wifiOnlyDownloads: true },
      { onLine: true, connection: { type: 'cellular' } }
    );
    expect(blockedCell.allowed).toBe(false);

    const allowedWifi = canStartOfflineDownload(
      { wifiOnlyDownloads: true },
      { onLine: true, connection: { type: 'wifi' } }
    );
    expect(allowedWifi.allowed).toBe(true);

    const sampleTracks = [
      makeTrack({ id: 'a', title: 'A', artist: 'X', duration: 200 }),
      makeTrack({ id: 'b', title: 'B', artist: 'Y', duration: 200 }),
    ];
    const est = estimatePlaylistDownloadBytes(sampleTracks, 'normal', new Set(['a']));
    expect(est.pendingCount).toBe(1);
    expect(est.estimatedMb).toBeGreaterThan(2);

    const meta = makeOfflineMeta({
      id: 'chk-1',
      title: 'Test',
      artist: 'Tester',
      savedAt: now,
      byteSize: 4096,
      cacheMode: 'full-audio',
    });
    const corruptHtml = new Blob(['<!DOCTYPE html><html><body>403 Forbidden</body></html>'.repeat(40)], {
      type: 'text/html',
    });
    expect((await verifyOfflineTrackIntegrity(meta, corruptHtml)).ok).toBe(false);
    expect((await verifyOfflineTrackIntegrity(meta, new Blob([new Uint8Array(100)]))).ok).toBe(false);
    expect((await verifyOfflineTrackIntegrity(meta, new Blob([new Uint8Array(4096)]))).ok).toBe(true);
  });

  it('runs OfflineDownloadQueue with max 2 concurrent workers plus pause/resume/cancel', async () => {
    let activeNow = 0;
    let peakActive = 0;
    const resolvers = new Map<string, (ok: boolean) => void>();

    const queue = new OfflineDownloadQueue({
      worker: (track, signal) => {
        activeNow += 1;
        peakActive = Math.max(peakActive, activeNow);
        return new Promise<boolean>((resolve) => {
          signal.addEventListener('abort', () => {
            activeNow -= 1;
            resolve(false);
          });
          resolvers.set(track.id, (ok) => {
            activeNow -= 1;
            resolve(ok);
          });
        });
      },
    });

    const p1 = queue.enqueue(makeTrack({ id: 'q1', title: 'Q1', artist: 'A' }));
    const p2 = queue.enqueue(makeTrack({ id: 'q2', title: 'Q2', artist: 'A' }));
    const p3 = queue.enqueue(makeTrack({ id: 'q3', title: 'Q3', artist: 'A' }));

    expect(peakActive).toBe(2);
    expect(queue.getSnapshot().activeCount).toBe(2);
    expect(queue.getSnapshot().queuedCount).toBe(1);

    queue.pause();
    expect(queue.isPaused()).toBe(true);
    resolvers.get('q1')?.(true);
    await p1;
    expect(queue.getSnapshot().activeCount).toBe(1);
    expect(queue.getSnapshot().queuedCount).toBe(1);

    queue.cancel('q2');
    expect(await p2).toBe(false);

    queue.resume();
    expect(queue.getSnapshot().activeCount).toBe(1);
    resolvers.get('q3')?.(true);
    expect(await p3).toBe(true);
    expect(peakActive).toBe(2);
  });
});
