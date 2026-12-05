import { describe, expect, it } from 'vitest';
import {
  parseExportifyCsv,
  parseFreeTextPlaylist,
  parseImportFile,
  parseM3uPlaylist,
  parseSpotifyDataJson,
} from '../importers/parsers';
import {
  classifySpotifyHttpError,
  fetchSpotifyPlaylistItems,
  listUserOwnedSpotifyPlaylists,
  SPOTIFY_REQUIRED_SCOPES,
} from '../importers/spotifyApi';
import { MAX_IMPORT_FILE_BYTES, MAX_IMPORT_LINES } from '../importers/types';

function makeJsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

describe('Playlist Importers — Parsers & Security Limits (I2–I5)', () => {
  it('I2: parses Exportify CSV with UTF-8 BOM, nested quotes, embedded commas/newlines, ms duration, and ISRC', () => {
    const csv =
      '\uFEFFTrack URI,Track Name,Artist Name(s),Album Name,Duration (ms),ISRC\r\n' +
      'spotify:track:1,"Hello, ""World""\n(Live)","Tulus; Nadin Amizah","Manusia, Vol. 1",214560,IDABC2200001\r\n' +
      'spotify:track:2,Hati-Hati di Jalan,Tulus,Manusia,242000,IDABC2200002\r\n' +
      'spotify:track:3,,Empty Title Should Skip,NoAlbum,180000,\r\n';

    const res = parseExportifyCsv(csv, 'Malam_Tenang.csv');
    expect(res.ok).toBe(true);
    expect(res.playlists).toHaveLength(1);
    const pl = res.playlists[0];
    expect(pl.name).toBe('Malam_Tenang');
    expect(pl.originLabel).toContain('CSV Exportify');
    expect(pl.skippedCount).toBe(1);
    expect(pl.entries).toHaveLength(2);
    expect(pl.entries[0]).toMatchObject({
      title: 'Hello, "World" (Live)',
      artist: 'Tulus, Nadin Amizah',
      album: 'Manusia, Vol. 1',
      durationSec: 215,
      isrc: 'IDABC2200001',
      externalUri: 'spotify:track:1',
    });
    expect(pl.entries[1].title).toBe('Hati-Hati di Jalan');
  });

  it('I2: auto-detects semicolon (;) and tab (\\t) CSV delimiters', () => {
    const semiCsv = 'Track Name;Artist Name(s);Duration (ms)\nBertaut;Nadin Amizah;312000\n';
    const semiRes = parseExportifyCsv(semiCsv, 'semi.csv');
    expect(semiRes.ok).toBe(true);
    expect(semiRes.playlists[0].entries[0]).toMatchObject({
      title: 'Bertaut',
      artist: 'Nadin Amizah',
      durationSec: 312,
    });

    const tabCsv = 'Title\tArtist\nDan\tSheila On 7\n';
    const tabRes = parseImportFile('tracks.tsv', tabCsv);
    expect(tabRes.ok).toBe(true);
    expect(tabRes.playlists[0].entries[0]).toMatchObject({
      title: 'Dan',
      artist: 'Sheila On 7',
    });
  });

  it('I3: parses Spotify "Download your data" Playlist1.json, skips episodes/local tracks, blocks prototype pollution', () => {
    const rawJson = JSON.stringify({
      playlists: [
        {
          name: 'Lagu Favoritku',
          description: 'Koleksi santai',
          items: [
            {
              track: {
                trackName: 'Kebacut Nyaman',
                artistName: 'Migga Sadewa',
                albumName: 'Single',
                trackUri: 'spotify:track:abc',
              },
              episode: null,
              localTrack: null,
            },
            {
              track: null,
              episode: { episodeName: 'Podcast Episode 1' },
              localTrack: null,
            },
            {
              track: null,
              episode: null,
              localTrack: { uri: 'spotify:local:::file:123' },
            },
          ],
        },
        {
          name: 'Playlist Kedua',
          items: [{ track: { trackName: 'Sial', artistName: 'Mahalini' } }],
        },
      ],
    }).replace('"Lagu Favoritku"', '"Lagu Favoritku", "__proto__": {"polluted": true}');

    const res = parseSpotifyDataJson(rawJson, 'Playlist1.json');
    expect(res.ok).toBe(true);
    expect(res.playlists).toHaveLength(2);
    expect(res.playlists[0].entries).toHaveLength(1);
    expect(res.playlists[0].entries[0]).toMatchObject({
      title: 'Kebacut Nyaman',
      artist: 'Migga Sadewa',
      album: 'Single',
    });
    expect(res.playlists[0].skippedCount).toBe(2);
    expect(res.playlists[0].warnings.join(' ')).toContain('episode podcast');
    expect(res.playlists[0].warnings.join(' ')).toContain('berkas lokal');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('I4: parses M3U/M3U8 (#PLAYLIST + #EXTINF + filename fallback) and free-text including Unicode scripts', () => {
    const m3u = [
      '#EXTM3U',
      '#PLAYLIST:Malam Jawa & Global',
      '#EXTINF:245,Migga Sadewa - Kebacut Nyaman',
      '/music/kebacut.mp3',
      '/music/Yoasobi_-_Idol.flac',
      '#EXTINF:198,فيروز - سألوني الناس',
      'https://example.invalid/stream.mp3',
    ].join('\n');

    const m3uRes = parseM3uPlaylist(m3u, 'mix.m3u8');
    expect(m3uRes.ok).toBe(true);
    expect(m3uRes.playlists[0].name).toBe('Malam Jawa & Global');
    expect(m3uRes.playlists[0].entries).toHaveLength(3);
    expect(m3uRes.playlists[0].entries[0]).toMatchObject({
      artist: 'Migga Sadewa',
      title: 'Kebacut Nyaman',
      durationSec: 245,
    });
    expect(m3uRes.playlists[0].entries[2].title).toBe('سألوني الناس');

    const txt = [
      '# Komentar diabaikan',
      '',
      '1. Tulus - Hati-Hati di Jalan',
      '2) Nadin Amizah — Bertaut',
      '夜に駆ける — YOASOBI',
      'ꦄꦏ꧀ꦱꦫ ꦗꦮ - Tembang',
    ].join('\n');

    const txtRes = parseFreeTextPlaylist(txt, 'Catatan Lagu');
    expect(txtRes.ok).toBe(true);
    expect(txtRes.playlists[0].entries).toHaveLength(4);
    expect(txtRes.playlists[0].entries[0]).toMatchObject({
      artist: 'Tulus',
      title: 'Hati-Hati di Jalan',
    });
    expect(txtRes.playlists[0].entries[3].title).toBe('Tembang');
  });

  it('I5: enforces <= 5 MB file limit, <= 5,000 rows limit, <= 400 char line limit, and strips HTML/control chars', () => {
    // 1. Oversized file (> 5 MB)
    const overSize = parseExportifyCsv('Track Name,Artist\nA,B', 'huge.csv', MAX_IMPORT_FILE_BYTES + 10);
    expect(overSize.ok).toBe(false);
    expect(overSize.error).toContain('5 MB');

    // 2. HTML / script & control-char sanitization
    const xssTxt = '<script>alert(1)</script>Tulus\u0000 - <b>Hati</b>\u0007 di Jalan';
    const xssRes = parseFreeTextPlaylist(xssTxt);
    expect(xssRes.ok).toBe(true);
    expect(xssRes.playlists[0].entries[0].artist).not.toContain('<script>');
    expect(xssRes.playlists[0].entries[0].title).not.toContain('<b>');
    expect(xssRes.playlists[0].entries[0].title).not.toMatch(/[\u0000-\u001F]/);

    // 3. > 5,000 lines cap
    const manyLines = Array.from({ length: MAX_IMPORT_LINES + 50 }, (_, i) => `Artist ${i} - Song ${i}`).join('\n');
    const cappedRes = parseFreeTextPlaylist(manyLines);
    expect(cappedRes.ok).toBe(true);
    expect(cappedRes.playlists[0].entries).toHaveLength(MAX_IMPORT_LINES);
    expect(cappedRes.playlists[0].truncatedByLimit).toBe(true);

    // 4. Long line > 400 chars
    const longLine = `Artist - ${'A'.repeat(600)}`;
    const longRes = parseFreeTextPlaylist(longLine);
    expect(longRes.ok).toBe(true);
    expect(longRes.playlists[0].entries[0].title.length).toBeLessThanOrEqual(400);
    expect(longRes.playlists[0].warnings.length).toBeGreaterThan(0);
  });
});

describe('Spotify Web API 2026 Client — Stubbed Fetch Tests (I7, I20)', () => {
  it('I7: enforces minimum Spotify scopes without user-read-email or library write scopes', () => {
    expect(SPOTIFY_REQUIRED_SCOPES).toBe('playlist-read-private playlist-read-collaborative');
  });

  it('I7: paginates GET /v1/me/playlists and calls 2026 GET /v1/playlists/{id}/items (NEVER /tracks)', async () => {
    const calledUrls: string[] = [];
    const stubFetch = async (url: string): Promise<Response> => {
      calledUrls.push(url);
      if (url.endsWith('/v1/me')) {
        return makeJsonResponse({ id: 'owner-123' });
      }
      if (url.includes('/v1/me/playlists') && !url.includes('offset=50')) {
        return makeJsonResponse({
          items: [
            {
              id: 'pl-owned',
              name: 'My Roadtrip',
              collaborative: false,
              owner: { id: 'owner-123', display_name: 'Owner' },
              items: { total: 2 },
            },
            {
              id: 'pl-other',
              name: 'Someone Else Public',
              collaborative: false,
              owner: { id: 'stranger-999', display_name: 'Stranger' },
              items: null,
            },
          ],
          next: 'https://api.spotify.com/v1/me/playlists?offset=50&limit=50',
        });
      }
      if (url.includes('offset=50')) {
        return makeJsonResponse({
          items: [
            {
              id: 'pl-collab',
              name: 'Collab Jam',
              collaborative: true,
              owner: { id: 'friend-777', display_name: 'Friend' },
              items: { total: 5 },
            },
          ],
          next: null,
        });
      }
      if (url.includes('/v1/playlists/pl-owned/items') && !url.includes('offset=100')) {
        return makeJsonResponse({
          total: 2,
          items: [
            {
              is_local: false,
              item: {
                type: 'track',
                name: 'Lagu Pertama',
                artists: [{ name: 'Artis Satu' }],
                album: { name: 'Album A' },
                duration_ms: 210000,
                external_ids: { isrc: 'IDXYZ2400001' },
                uri: 'spotify:track:111',
              },
            },
            {
              is_local: true,
              item: { type: 'track', name: 'Local File' },
            },
          ],
          next: 'https://api.spotify.com/v1/playlists/pl-owned/items?offset=100&limit=100',
        });
      }
      if (url.includes('/v1/playlists/pl-owned/items?offset=100')) {
        return makeJsonResponse({
          total: 2,
          items: [
            {
              is_local: false,
              item: {
                type: 'episode',
                name: 'Podcast Skip',
              },
            },
            {
              is_local: false,
              item: {
                type: 'track',
                name: 'Lagu Kedua',
                artists: [{ name: 'Artis Dua' }],
                duration_ms: 195000,
                uri: 'spotify:track:222',
              },
            },
          ],
          next: null,
        });
      }
      return makeJsonResponse({ error: { message: 'Not found' } }, 404);
    };

    const listRes = await listUserOwnedSpotifyPlaylists({
      accessToken: 'test-token',
      fetchFn: stubFetch,
    });
    expect(listRes.ok).toBe(true);
    expect(listRes.playlists).toHaveLength(3);
    expect(listRes.playlists[0].ownedOrCollaborative).toBe(true);
    expect(listRes.playlists[1].ownedOrCollaborative).toBe(false);
    expect(listRes.playlists[1].unavailableReason).toContain('bukan milikmu');
    expect(listRes.playlists[2].ownedOrCollaborative).toBe(true);

    const itemsRes = await fetchSpotifyPlaylistItems('pl-owned', 'My Roadtrip', {
      accessToken: 'test-token',
      fetchFn: stubFetch,
    });
    expect(itemsRes.ok).toBe(true);
    expect(itemsRes.bundle?.entries).toHaveLength(2);
    expect(itemsRes.skippedLocal).toBe(1);
    expect(itemsRes.skippedEpisodes).toBe(1);
    expect(itemsRes.bundle?.entries[0].isrc).toBe('IDXYZ2400001');

    // Verify 2026 endpoint compliance: NEVER called `/tracks` or `/users/`
    expect(calledUrls.some((u) => u.includes('/playlists/pl-owned/items'))).toBe(true);
    expect(calledUrls.some((u) => u.includes('/tracks'))).toBe(false);
    expect(calledUrls.some((u) => u.includes('/users/'))).toBe(false);
  });

  it('I7: classifies 403 NOT_REGISTERED_USER, 403 OWNER_NOT_PREMIUM, 429 QUOTA_EXCEEDED + Retry-After, 401 TOKEN_EXPIRED, and missing items', async () => {
    const err403User = classifySpotifyHttpError(
      403,
      JSON.stringify({ error: { message: 'User not registered in the Developer Dashboard' } })
    );
    expect(err403User.code).toBe('NOT_REGISTERED_USER');
    expect(err403User.message).toContain('5 pengguna');

    const err403Premium = classifySpotifyHttpError(
      403,
      JSON.stringify({ error: { message: 'App owner requires active Spotify Premium subscription' } })
    );
    expect(err403Premium.code).toBe('OWNER_NOT_PREMIUM');

    const err429 = classifySpotifyHttpError(
      429,
      JSON.stringify({ error: { reason: 'QUOTA_EXCEEDED', message: 'Rate limit exceeded' } }),
      '45'
    );
    expect(err429.code).toBe('QUOTA_EXCEEDED');
    expect(err429.retryAfterSec).toBe(45);
    expect(err429.message).toContain('45 detik');

    const err401 = classifySpotifyHttpError(401, JSON.stringify({ error: { message: 'Expired' } }));
    expect(err401.code).toBe('TOKEN_EXPIRED');

    // Missing `items` field in response -> ITEMS_UNAVAILABLE
    const missingItemsRes = await fetchSpotifyPlaylistItems('pl-foreign', 'Foreign', {
      accessToken: 'test-token',
      fetchFn: async () => makeJsonResponse({ id: 'pl-foreign', name: 'Foreign' }),
    });
    expect(missingItemsRes.ok).toBe(false);
    expect(missingItemsRes.error?.code).toBe('ITEMS_UNAVAILABLE');
  });
});
