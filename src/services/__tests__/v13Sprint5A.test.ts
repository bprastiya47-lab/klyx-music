import express from 'express';
import http from 'node:http';
import os from 'node:os';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_JSON_PAYLOAD_BYTES, registerApiRoutes } from '../../../server/core';
import { startDesktopServer } from '../../../server/desktop';
import {
  applyHttpRangeHeaders,
  parseHttpByteRange,
  STREAM_HIGH_WATER_MARK_BYTES,
} from '../../../server/mediaPolicy';
import {
  buildSignedProxyPath,
  getActiveSigningSecrets,
  signProxyToken,
  verifyProxyToken,
} from '../../../server/proxyToken';
import {
  computeWeakEtag,
  fetchTextWithSafeRedirects,
  hedgeParallel,
  isBlockedSsrfHost,
  SingleflightCoalescer,
  validateSafeUpstreamUrl,
} from '../../../server/routes/shared';
import {
  getYtdlpQueueStats,
  YTDLP_MAX_CONCURRENT,
  YTDLP_ZOMBIE_KILL_MS,
} from '../../../server/ytdlpResolver';
import type { Track } from '../../types/music';
import {
  computeUnwantedVariantPenalty,
  scoreImportCandidate,
} from '../importers/matcher';
import { LazyMatchScheduler } from '../importers/matchScheduler';
import {
  parseCsvPlaylist,
  parseM3u8Playlist,
  parsePublicPlaylistUrl,
} from '../importers/parsers';
import {
  fetchSpotifyPlaylistItems,
  listUserOwnedSpotifyPlaylists,
  parseRetryAfterMs,
} from '../importers/spotifyApi';
import {
  CIRCUIT_COOLDOWN_MS,
  getDisabledInstances,
  getInstanceCircuitState,
  isGeoBlockError,
  isInstanceAllowed,
  recordInstanceFailure,
  recordInstanceGeoBlock,
  resetInstanceHealthForTest,
} from '../sources/instanceHealth';
import {
  CURATED_RADIO_STATIONS,
  INDONESIAN_RADIO_STATIONS,
  parseCustomPodcastRss,
  validateCustomPodcastRssUrl,
} from '../sources/providers/radioAndPodcast';
import { filterTracksByResultCategory } from '../sources/registry';
import { coalesceResolve } from '../sources/resolveCache';

function createTestApiApp() {
  const app = express();
  registerApiRoutes(app);
  return app;
}

function startTestHttpServer(app: ReturnType<typeof createTestApiApp>): Promise<{
  baseUrl: string;
  close: () => Promise<void>;
}> {
  return new Promise((resolve, reject) => {
    const server = http.createServer(app);
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Invalid test server address'));
        return;
      }
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () =>
          new Promise<void>((res) => {
            server.close(() => res());
          }),
      });
    });
  });
}

describe('ReFourX v13 Sprint 5A — Backend API, Stream Resolver & Multi-Source Importers', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    resetInstanceHealthForTest();
    for (const key of Object.keys(process.env)) {
      if (!(key in originalEnv)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, originalEnv);
  });

  describe('1. Singleflight Deduplication & Parallel Hedging', () => {
    it('deduplicates concurrent calls for the same key into a single upstream invocation', async () => {
      const coalescer = new SingleflightCoalescer();
      let calls = 0;

      const task = () =>
        coalescer.run('resolve:dQw4w9WgXcQ', async () => {
          calls += 1;
          await new Promise((r) => setTimeout(r, 25));
          return { url: 'https://cdn.example.com/audio.webm', bitrate: 128 };
        });

      const results = await Promise.all([task(), task(), task(), task()]);
      expect(calls).toBe(1);
      expect(results).toHaveLength(4);
      expect(results.every((r) => r.url === 'https://cdn.example.com/audio.webm')).toBe(true);
      expect(coalescer.size).toBe(0);
    });

    it('hedges staggered parallel providers and returns the fastest healthy result', async () => {
      const abortedNames: string[] = [];
      const winner = await hedgeParallel<string>(
        [
          (signal) =>
            new Promise<string>((resolve, reject) => {
              const timer = setTimeout(() => resolve('slow-ok'), 400);
              signal.addEventListener(
                'abort',
                () => {
                  clearTimeout(timer);
                  abortedNames.push('slow-primary');
                  reject(new Error('aborted'));
                },
                { once: true }
              );
            }),
          async () => {
            await new Promise((r) => setTimeout(r, 15));
            return 'fast-ok';
          },
        ],
        { staggerMs: 20, perTaskTimeoutMs: 500, overallTimeoutMs: 1000 }
      );

      expect(winner).toBe('fast-ok');
      expect(abortedNames).toContain('slow-primary');
    });

    it('coalesces concurrent client stream resolves via resolveCache.coalesceResolve', async () => {
      let runs = 0;
      const run = () =>
        coalesceResolve('yt:abc12345678:high', async () => {
          runs += 1;
          await new Promise((r) => setTimeout(r, 15));
          return 'https://stream.example.com/ok.m4a';
        });

      const [a, b, c] = await Promise.all([run(), run(), run()]);
      expect(runs).toBe(1);
      expect(a).toBe('https://stream.example.com/ok.m4a');
      expect(b).toBe(a);
      expect(c).toBe(a);
    });
  });

  describe('2. Strict SSRF Guard (IPv4, IPv6, Cloud Metadata & Redirect Hops)', () => {
    it('blocks private IPv4, obfuscated IPv4, IPv6 loopback/ULA/link-local, IPv4-mapped IPv6, and cloud metadata', () => {
      const blockedHosts = [
        'localhost',
        '127.0.0.1',
        '10.0.0.5',
        '172.16.10.2',
        '192.168.1.1',
        '169.254.169.254',
        '0177.0.0.1',
        '2130706433',
        '::1',
        '[::1]',
        'fe80::1',
        'fc00::1',
        'fd12:3456::1',
        '::ffff:127.0.0.1',
        '::ffff:169.254.169.254',
        '::ffff:7f00:1',
        '::ffff:a9fe:a9fe',
        'metadata.google.internal',
      ];
      for (const host of blockedHosts) {
        expect(isBlockedSsrfHost(host), `expected ${host} to be blocked`).toBe(true);
      }

      expect(isBlockedSsrfHost('api.deezer.com')).toBe(false);
      expect(isBlockedSsrfHost('itunes.apple.com')).toBe(false);
      expect(validateSafeUpstreamUrl('http://169.254.169.254/latest/meta-data/')).toBeNull();
      expect(validateSafeUpstreamUrl('https://[::ffff:127.0.0.1]/admin')).toBeNull();
      expect(validateSafeUpstreamUrl('file:///etc/passwd')).toBeNull();
      expect(validateSafeUpstreamUrl('https://api.deezer.com/artist/27')?.hostname).toBe('api.deezer.com');
    });

    it('rejects HTTP redirects that jump to private or metadata endpoints', async () => {
      const mockFetch = vi.fn().mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { location: 'http://169.254.169.254/latest/meta-data/' },
        })
      );
      vi.stubGlobal('fetch', mockFetch);

      await expect(
        fetchTextWithSafeRedirects('https://public-podcast.example.com/feed.xml', {
          maxBytes: 1024 * 64,
          timeoutMs: 3000,
        })
      ).rejects.toThrow(/SSRF_BLOCKED_REDIRECT/);
    });
  });

  describe('3. HTTP Range (206 Partial Content), Backpressure & HMAC Key Rotation', () => {
    it('parses valid HTTP byte ranges and rejects unsatisfiable ranges', () => {
      expect(parseHttpByteRange('bytes=0-1023', 4096)).toEqual({
        valid: true,
        start: 0,
        end: 1023,
        normalizedHeader: 'bytes=0-1023',
      });
      expect(parseHttpByteRange('bytes=1000-', 2000)).toEqual({
        valid: true,
        start: 1000,
        end: 1999,
        normalizedHeader: 'bytes=1000-1999',
      });
      expect(parseHttpByteRange('bytes=-256', 1000)).toEqual({
        valid: true,
        start: 744,
        end: 999,
        normalizedHeader: 'bytes=744-999',
      });
      expect(parseHttpByteRange('bytes=5000-6000', 1000)).toEqual({
        valid: false,
        unsatisfiable: true,
      });
      expect(parseHttpByteRange('items=0-5', 1000)).toEqual({ valid: false });
      expect(STREAM_HIGH_WATER_MARK_BYTES).toBe(64 * 1024);

      const headerBag: Record<string, string> = {};
      let statusCode = 0;
      applyHttpRangeHeaders(
        {
          status: (code: number) => {
            statusCode = code;
          },
          setHeader: (k: string, v: string) => {
            headerBag[k] = v;
          },
        } as unknown as Parameters<typeof applyHttpRangeHeaders>[0],
        206,
        {
          acceptRanges: 'bytes',
          contentRange: 'bytes 0-1023/4096',
          contentLength: '1024',
        }
      );
      expect(statusCode).toBe(206);
      expect(headerBag['accept-ranges']).toBe('bytes');
      expect(headerBag['content-range']).toBe('bytes 0-1023/4096');
      expect(headerBag['content-length']).toBe('1024');
    });

    it('supports zero-downtime HMAC proxy token key rotation across primary and previous secrets', () => {
      process.env.PROXY_SIGNING_SECRET = 'old-secret-v1-32-chars-minimum-value';
      delete process.env.PROXY_SIGNING_SECRET_PREVIOUS;
      delete process.env.PROXY_SIGNING_SECRET_PREV;
      delete process.env.PROXY_SIGNING_SECRET_FALLBACKS;

      const payload1 = {
        videoId: 'dQw4w9WgXcQ',
        host: 'rr1---sn-abc.googlevideo.com',
        kind: 'audio' as const,
        exp: Math.floor(Date.now() / 1000) + 600,
      };
      const oldToken = signProxyToken(payload1);
      expect(oldToken).toBeTruthy();

      // Rotate primary key while keeping old key in PROXY_SIGNING_SECRET_PREVIOUS
      process.env.PROXY_SIGNING_SECRET = 'new-secret-v2-32-chars-minimum-value';
      process.env.PROXY_SIGNING_SECRET_PREVIOUS = 'old-secret-v1-32-chars-minimum-value';

      expect(getActiveSigningSecrets()).toHaveLength(2);

      const verifyOld = verifyProxyToken(oldToken!, payload1);
      expect(verifyOld.valid).toBe(true);
      expect(verifyOld.keySlot).toBe('previous');

      const payload2 = {
        videoId: 'abc12345678',
        host: 'rr1---sn-abc.googlevideo.com',
        kind: 'audio' as const,
        exp: Math.floor(Date.now() / 1000) + 600,
      };
      const newToken = signProxyToken(payload2);
      const verifyNew = verifyProxyToken(newToken!, payload2);
      expect(verifyNew.valid).toBe(true);
      expect(verifyNew.keySlot).toBe('primary');
    });

    it('serves 206 Partial Content with Content-Range on /api/media-proxy', async () => {
      process.env.PROXY_SIGNING_SECRET = 'range-test-secret-32-chars-minimum-ok';
      const upstreamUrl = 'https://rr1---sn-test.googlevideo.com/videoplayback?expire=9999999999';
      const signedPath = buildSignedProxyPath(upstreamUrl, {
        videoId: 'dQw4w9WgXcQ',
        kind: 'audio',
        ttlSec: 600,
      });
      expect(signedPath).toBeTruthy();

      const realFetch = globalThis.fetch;
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          const target = typeof input === 'string' ? input : input.toString();
          if (target === upstreamUrl) {
            const headersObj = init?.headers as Record<string, string> | undefined;
            expect(headersObj?.Range).toBe('bytes=0-3');
            return new Response(new Uint8Array([0x49, 0x44, 0x33, 0x04]), {
              status: 206,
              headers: {
                'content-type': 'audio/mpeg',
                'content-length': '4',
                'content-range': 'bytes 0-3/16',
                'accept-ranges': 'bytes',
              },
            });
          }
          return realFetch(input, init);
        })
      );

      const app = createTestApiApp();
      const srv = await startTestHttpServer(app);
      try {
        const res = await realFetch(`${srv.baseUrl}${signedPath}`, {
          headers: { Range: 'bytes=0-3' },
        });
        expect(res.status).toBe(206);
        expect(res.headers.get('accept-ranges')).toBe('bytes');
        expect(res.headers.get('content-range')).toBe('bytes 0-3/16');
        const bytes = new Uint8Array(await res.arrayBuffer());
        expect(Array.from(bytes)).toEqual([0x49, 0x44, 0x33, 0x04]);
      } finally {
        await srv.close();
      }
    });
  });

  describe('4. Express 5 Hardening, /api/artist/:id, ETag, Compression & Desktop Server', () => {
    it('keeps /api/health lightweight without leaking secret env values and caps JSON payload at 100KB', async () => {
      process.env.PROXY_SIGNING_SECRET = 'super-secret-do-not-leak-999';
      process.env.ACOUSTID_API_KEY = 'secret-acoustid-token-777';
      expect(MAX_JSON_PAYLOAD_BYTES).toBe(100 * 1024);

      const app = createTestApiApp();
      const srv = await startTestHttpServer(app);
      try {
        const healthRes = await fetch(`${srv.baseUrl}/api/health`);
        expect(healthRes.status).toBe(200);
        const healthText = await healthRes.text();
        expect(healthText).not.toContain('super-secret-do-not-leak-999');
        expect(healthText).not.toContain('secret-acoustid-token-777');
        const healthJson = JSON.parse(healthText) as { ok: boolean; status: string };
        expect(healthJson.ok).toBe(true);
        expect(healthJson.status).toBe('healthy');

        const hugePayload = JSON.stringify({ data: 'x'.repeat(110 * 1024) });
        const limitRes = await fetch(`${srv.baseUrl}/api/import-playlist`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: hugePayload,
        });
        expect(limitRes.status).toBe(413);
      } finally {
        await srv.close();
      }
    });

    it('serves /api/artist/:id with chronological albums, ETag 304, and Brotli/Gzip compression', async () => {
      const realFetch = globalThis.fetch;
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = typeof input === 'string' ? input : input.toString();
          if (url === 'https://api.deezer.com/artist/27') {
            return new Response(
              JSON.stringify({
                id: 27,
                name: 'Daft Punk',
                nb_fan: 4500000,
                nb_album: 12,
                picture_xl: 'https://e-cdns-images.dzcdn.net/images/artist/daft.jpg',
              }),
              { status: 200, headers: { 'content-type': 'application/json' } }
            );
          }
          if (url.startsWith('https://api.deezer.com/artist/27/top')) {
            return new Response(
              JSON.stringify({
                data: Array.from({ length: 12 }, (_, idx) => ({
                  id: 1000 + idx,
                  title: `Get Lucky Part ${idx + 1} — Extended Studio Remaster`,
                  duration: 248,
                  preview: 'https://cdns-preview.dzcdn.net/preview.mp3',
                  artist: { name: 'Daft Punk' },
                  album: {
                    title: 'Random Access Memories',
                    cover_xl: 'https://e-cdns-images.dzcdn.net/images/cover/ram.jpg',
                  },
                })),
              }),
              { status: 200, headers: { 'content-type': 'application/json' } }
            );
          }
          if (url.startsWith('https://api.deezer.com/artist/27/albums')) {
            return new Response(
              JSON.stringify({
                data: [
                  { id: 1, title: 'Homework', release_date: '1997-01-20', record_type: 'album' },
                  { id: 2, title: 'Random Access Memories', release_date: '2013-05-17', record_type: 'album' },
                  { id: 3, title: 'Discovery', release_date: '2001-03-12', record_type: 'album' },
                ],
              }),
              { status: 200, headers: { 'content-type': 'application/json' } }
            );
          }
          if (url.startsWith('https://api.deezer.com/artist/27/related')) {
            return new Response(
              JSON.stringify({
                data: [
                  { id: 28, name: 'Justice', nb_fan: 900000 },
                  { id: 29, name: 'Kavinsky', nb_fan: 700000 },
                ],
              }),
              { status: 200, headers: { 'content-type': 'application/json' } }
            );
          }
          if (url.startsWith('https://itunes.apple.com/')) {
            return new Response(JSON.stringify({ results: [] }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            });
          }
          return realFetch(input, init);
        })
      );

      const app = createTestApiApp();
      const srv = await startTestHttpServer(app);
      try {
        const res1 = await realFetch(`${srv.baseUrl}/api/artist/27`, {
          headers: { 'Accept-Encoding': 'gzip' },
        });
        expect(res1.status).toBe(200);
        const etag = res1.headers.get('etag');
        expect(etag).toMatch(/^W\/"[a-f0-9-]+"$/);
        expect(res1.headers.get('content-encoding')).toBe('gzip');

        const body = (await res1.json()) as {
          name: string;
          topTracks: Array<{ title: string }>;
          albums: Array<{ title: string; releaseDate: string }>;
          similarArtists: Array<{ name: string }>;
        };
        expect(body.name).toBe('Daft Punk');
        expect(body.topTracks.length).toBeGreaterThanOrEqual(10);
        // Albums must be sorted newest-first chronologically
        expect(body.albums.map((a) => a.title)).toEqual([
          'Random Access Memories',
          'Discovery',
          'Homework',
        ]);
        expect(body.similarArtists.map((a) => a.name)).toEqual(['Justice', 'Kavinsky']);

        const res304 = await realFetch(`${srv.baseUrl}/api/artist/27`, {
          headers: { 'If-None-Match': etag! },
        });
        expect(res304.status).toBe(304);
        expect(computeWeakEtag('hello')).toMatch(/^W\/"[a-f0-9-]+"$/);
      } finally {
        await srv.close();
      }
    });

    it('forces Desktop server onto 127.0.0.1 and falls back to a dynamic port if default port is busy', async () => {
      const blocker = http.createServer((_req, res) => res.end('busy'));
      await new Promise<void>((resolve) => blocker.listen(0, '127.0.0.1', () => resolve()));
      const addr = blocker.address();
      const busyPort = typeof addr === 'object' && addr ? addr.port : 0;

      try {
        const handle = await startDesktopServer({
          host: '0.0.0.0', // Must be overridden to 127.0.0.1
          port: busyPort, // Busy -> must auto-fallback to another free port
          staticDir: os.tmpdir(),
        });
        try {
          expect(handle.host).toBe('127.0.0.1');
          expect(handle.port).not.toBe(busyPort);
          expect(handle.port).toBeGreaterThan(0);
          expect(handle.url).toBe(`http://127.0.0.1:${handle.port}`);
        } finally {
          await handle.close();
        }
      } finally {
        await new Promise<void>((resolve) => blocker.close(() => resolve()));
      }
    });

    it('exposes yt-dlp concurrency cap (2) and 15-second zombie watchdog metadata', () => {
      expect(YTDLP_MAX_CONCURRENT).toBe(2);
      expect(YTDLP_ZOMBIE_KILL_MS).toBe(15_000);
      const stats = getYtdlpQueueStats();
      expect(stats.maxConcurrent).toBe(2);
      expect(stats.zombieKillMs).toBe(15_000);
      expect(stats.active).toBe(0);
    });
  });

  describe('5. Multi-Source Circuit Breaker, Category Filters, Indonesian Radio & Custom Podcast RSS', () => {
    it('opens 5-minute circuit breaker after 3 failures or immediate geo-block', () => {
      const urlA = 'https://piped-a.example.com';
      const urlB = 'https://piped-b.example.com';
      const t0 = 1_700_000_000_000;

      expect(CIRCUIT_COOLDOWN_MS).toBe(5 * 60 * 1000);
      recordInstanceFailure(urlA, t0);
      recordInstanceFailure(urlA, t0 + 100);
      expect(isInstanceAllowed(urlA, t0 + 200)).toBe(true);
      recordInstanceFailure(urlA, t0 + 300);
      expect(getInstanceCircuitState(urlA, t0 + 400)).toBe('OPEN');
      expect(isInstanceAllowed(urlA, t0 + 400)).toBe(false);
      // Half-open recovery after 5 minutes
      expect(getInstanceCircuitState(urlA, t0 + 300 + CIRCUIT_COOLDOWN_MS + 1)).toBe('HALF_OPEN');

      // Geo-block opens immediately
      expect(isGeoBlockError('HTTP 451 Unavailable For Legal Reasons in your region')).toBe(true);
      recordInstanceGeoBlock(urlB, t0);
      expect(getDisabledInstances([urlA, urlB], t0 + 400)).toEqual([urlA, urlB]);
    });

    it('filters search results cleanly by category (song, artist, album, playlist, podcast, radio)', () => {
      const sampleTracks: Track[] = [
        {
          id: 't1',
          title: 'Hati-Hati di Jalan',
          artist: 'Tulus',
          album: 'Manusia',
          genre: 'Pop Indonesia',
          duration: 242,
          artworkUrl: '',
          streamUrl: '',
          source: 'youtube',
          providerId: 'piped',
        },
        {
          id: 't2',
          title: 'Episode 42 — Obrolan Teknologi & Musik',
          artist: 'Podcast Indo',
          album: 'Tech Talk',
          genre: 'Podcast',
          duration: 2400,
          artworkUrl: '',
          streamUrl: '',
          source: 'archive',
          providerId: 'podcast',
        },
        {
          id: 't3',
          title: 'Prambors FM 102.2 Jakarta Live Stream',
          artist: 'Prambors Radio',
          album: 'Radio',
          genre: 'Radio Pop',
          duration: 0,
          artworkUrl: '',
          streamUrl: '',
          source: 'radio',
          providerId: 'radio',
        },
        {
          id: 't4',
          title: 'Best Of Tulus Nonstop Compilation Mix',
          artist: 'Tulus',
          album: '',
          genre: 'Pop',
          duration: 3200,
          artworkUrl: '',
          streamUrl: '',
          source: 'youtube',
          providerId: 'piped',
        },
      ];

      expect(filterTracksByResultCategory(sampleTracks, 'song').map((t) => t.id)).toEqual(['t1']);
      expect(filterTracksByResultCategory(sampleTracks, 'artist', 'tulus').map((t) => t.id)).toEqual(['t1', 't4']);
      expect(filterTracksByResultCategory(sampleTracks, 'album').map((t) => t.id)).toEqual(['t1', 't2', 't3']);
      expect(filterTracksByResultCategory(sampleTracks, 'playlist').map((t) => t.id)).toEqual(['t2', 't4']);
      expect(filterTracksByResultCategory(sampleTracks, 'podcast').map((t) => t.id)).toEqual(['t2']);
      expect(filterTracksByResultCategory(sampleTracks, 'radio').map((t) => t.id)).toEqual(['t3']);
    });

    it('includes Indonesian curated radio stations and parses custom Podcast RSS feeds safely', () => {
      const names = INDONESIAN_RADIO_STATIONS.map((s) => s.name);
      expect(names.some((n) => /RRI Pro 1/i.test(n))).toBe(true);
      expect(names.some((n) => /Prambors FM/i.test(n))).toBe(true);
      expect(names.some((n) => /Hard Rock FM/i.test(n))).toBe(true);
      expect(names.some((n) => /Delta FM/i.test(n))).toBe(true);
      expect(CURATED_RADIO_STATIONS.length).toBeGreaterThanOrEqual(INDONESIAN_RADIO_STATIONS.length + 5);

      expect(validateCustomPodcastRssUrl('http://127.0.0.1/feed.xml')).toBeNull();
      expect(validateCustomPodcastRssUrl('http://169.254.169.254/rss')).toBeNull();
      expect(validateCustomPodcastRssUrl('https://feeds.example.com/podcast.xml')).toBe(
        'https://feeds.example.com/podcast.xml'
      );

      const sampleRss = `<?xml version="1.0" encoding="UTF-8"?>
        <rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">
          <channel>
            <title>Suara Malam Jakarta</title>
            <itunes:author>ReFourX Radio</itunes:author>
            <itunes:image href="https://cdn.example.com/show.jpg" />
            <item>
              <title>Episode 1: Senja di Kemang</title>
              <enclosure url="https://cdn.example.com/ep1.mp3" type="audio/mpeg" />
              <itunes:duration>32:15</itunes:duration>
              <pubDate>Mon, 01 Dec 2026 10:00:00 GMT</pubDate>
            </item>
          </channel>
        </rss>`;

      const parsed = parseCustomPodcastRss(sampleRss, 'https://feeds.example.com/podcast.xml');
      expect(parsed.show.title).toBe('Suara Malam Jakarta');
      expect(parsed.show.author).toBe('ReFourX Radio');
      expect(parsed.episodes).toHaveLength(1);
      expect(parsed.episodes[0].audioUrl).toBe('https://cdn.example.com/ep1.mp3');
      expect(parsed.episodes[0].durationSec).toBe(32 * 60 + 15);
    });
  });

  describe('6. Multi-Source Playlist Importers, Variant Penalties, Pause/Resume & Spotify 429 Retry-After', () => {
    it('parses public Apple Music, YouTube Music, Deezer, and Spotify playlist URLs plus M3U8 & CSV files', () => {
      expect(
        parsePublicPlaylistUrl('https://music.apple.com/id/playlist/senja-pop/pl.u-1234567890')
      ).toMatchObject({ platform: 'apple_music', resourceType: 'playlist', id: 'pl.u-1234567890' });

      expect(
        parsePublicPlaylistUrl('https://music.youtube.com/playlist?list=PL_Refourx_98765')
      ).toMatchObject({ platform: 'youtube_music', resourceType: 'playlist', id: 'PL_Refourx_98765' });

      expect(
        parsePublicPlaylistUrl('https://www.deezer.com/en/playlist/908622995')
      ).toMatchObject({ platform: 'deezer', resourceType: 'playlist', id: '908622995' });

      expect(
        parsePublicPlaylistUrl('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc')
      ).toMatchObject({ platform: 'spotify', resourceType: 'playlist', id: '37i9dQZF1DXcBWIGoYBM5M' });

      expect(parsePublicPlaylistUrl('https://evil.example.com/playlist/123')).toBeNull();

      const m3u8 = `#EXTM3U\n#EXTINF:242,Tulus - Hati-Hati di Jalan\n/music/tulus.flac\n#EXTINF:215,Hindia - Evaluasi\n/music/hindia.mp3\n`;
      const m3uParsed = parseM3u8Playlist(m3u8, 'Favorit.m3u8');
      expect(m3uParsed.ok).toBe(true);
      expect(m3uParsed.playlists[0]?.entries).toHaveLength(2);
      expect(m3uParsed.playlists[0]?.entries[0]).toMatchObject({ artist: 'Tulus', title: 'Hati-Hati di Jalan' });

      const csv = `Track Name,Artist Name(s),Album Name,Duration (ms)\n"Evaluasi","Hindia","Menari Dengan Bayangan",194000\n`;
      const csvParsed = parseCsvPlaylist(csv, 'Export.csv');
      expect(csvParsed.ok).toBe(true);
      expect(csvParsed.playlists[0]?.entries).toHaveLength(1);
      expect(csvParsed.playlists[0]?.entries[0]).toMatchObject({ title: 'Evaluasi', artist: 'Hindia' });
    });

    it('penalizes reaction, tutorial, karaoke, and amateur cover videos so official audio wins', () => {
      const target = {
        title: 'Hati-Hati di Jalan',
        artist: 'Tulus',
        durationSec: 242,
        sourceIndex: 0,
      };

      const officialScore = scoreImportCandidate(target, {
        id: 'off1',
        title: 'Tulus - Hati-Hati di Jalan (Official Audio)',
        artist: 'Tulus',
        duration: 242,
        artworkUrl: '',
        streamUrl: '',
        source: 'youtube',
      });
      const reactionScore = scoreImportCandidate(target, {
        id: 'rea1',
        title: 'FIRST TIME HEARING Tulus - Hati-Hati di Jalan REACTION!',
        artist: 'ReactChannel',
        duration: 600,
        artworkUrl: '',
        streamUrl: '',
        source: 'youtube',
      });
      const tutorialScore = scoreImportCandidate(target, {
        id: 'tut1',
        title: 'Hati-Hati di Jalan - Tulus (Tutorial Gitar Chord Lengkap)',
        artist: 'Tulus',
        duration: 245,
        artworkUrl: '',
        streamUrl: '',
        source: 'youtube',
      });
      const karaokeScore = scoreImportCandidate(target, {
        id: 'kar1',
        title: 'Hati-Hati di Jalan - Tulus (Karaoke Instrumental)',
        artist: 'Tulus',
        duration: 242,
        artworkUrl: '',
        streamUrl: '',
        source: 'youtube',
      });

      expect(computeUnwantedVariantPenalty('Hati-Hati di Jalan', 'Tutorial Gitar Chord')).toBeGreaterThanOrEqual(0.25);
      expect(officialScore).toBeGreaterThan(0.85);
      expect(officialScore).toBeGreaterThan(reactionScore);
      expect(officialScore).toBeGreaterThan(tutorialScore);
      expect(officialScore).toBeGreaterThan(karaokeScore);
    });

    it('supports pause and resume cleanly inside LazyMatchScheduler without losing pending items', async () => {
      const tracks: Track[] = [0, 1, 2].map((idx) => ({
        id: `imp-${idx}`,
        title: `Track ${idx}`,
        artist: 'Artist Demo',
        album: 'Demo',
        genre: 'Pop',
        duration: 200,
        artworkUrl: '',
        streamUrl: '',
        source: 'youtube',
        importStatus: 'pending',
        importMeta: {
          status: 'pending',
          sourceKind: 'm3u',
          sourceIndex: idx,
          originalTitle: `Track ${idx}`,
          originalArtist: 'Artist Demo',
          originalDurationSec: 200,
        },
      }));

      const resolvedIds: string[] = [];
      let pauseTriggered = false;
      const scheduler = new LazyMatchScheduler({
        playlistId: 'pl-pause-test',
        tracks,
        concurrency: 1,
        pacingDelayMs: 5,
        adapters: {
          searchClient: async (query: string) => {
            await new Promise((r) => setTimeout(r, 15));
            return {
              candidates: [
                {
                  id: `vid-${query}`,
                  title: query.split(' - ')[1] || query,
                  artist: 'Artist Demo',
                  duration: 200,
                  artworkUrl: '',
                  streamUrl: '',
                  source: 'youtube',
                },
              ],
            };
          },
          searchServer: async () => ({ candidates: [] }),
        },
        onTrackResolved: (trackId: string) => {
          resolvedIds.push(trackId);
          if (!pauseTriggered && resolvedIds.length === 1) {
            pauseTriggered = true;
            scheduler.pause();
            expect(scheduler.isPaused()).toBe(true);
            setTimeout(() => {
              scheduler.resume();
              expect(scheduler.isPaused()).toBe(false);
            }, 30);
          }
        },
      });

      const finalProgress = await scheduler.start();
      expect(finalProgress.status).toBe('completed');
      expect(resolvedIds).toHaveLength(3);
    });

    it('honors HTTP 429 Retry-After headers in Spotify importer before succeeding on retry', async () => {
      expect(parseRetryAfterMs('3')).toBe(3000);
      const futureDate = new Date(Date.now() + 5000).toUTCString();
      const parsedDateMs = parseRetryAfterMs(futureDate);
      expect(parsedDateMs).not.toBeNull();
      expect(parsedDateMs!).toBeGreaterThanOrEqual(1000);

      const sleptMs: number[] = [];
      let playlistCalls = 0;
      const mockFetch = vi.fn(async (url: string) => {
        if (url.includes('/me/playlists')) {
          playlistCalls += 1;
          if (playlistCalls === 1) {
            return new Response(JSON.stringify({ error: { message: 'Rate limited' } }), {
              status: 429,
              headers: { 'Retry-After': '2' },
            });
          }
          return new Response(
            JSON.stringify({
              items: [
                {
                  id: 'sp123',
                  name: 'Night Drive',
                  collaborative: false,
                  owner: { id: 'u1', display_name: 'Me' },
                  items: { total: 1 },
                },
              ],
              next: null,
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          );
        }
        if (url.endsWith('/me')) {
          return new Response(JSON.stringify({ id: 'u1' }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ items: [], total: 0, next: null }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      });

      const listRes = await listUserOwnedSpotifyPlaylists({
        accessToken: 'fake-token',
        fetchFn: mockFetch,
        sleepFn: async (ms) => {
          sleptMs.push(ms);
        },
      });
      expect(listRes.ok).toBe(true);
      expect(listRes.playlists).toHaveLength(1);
      expect(sleptMs).toEqual([2000]);

      let itemCalls = 0;
      const itemSlept: number[] = [];
      const itemsRes = await fetchSpotifyPlaylistItems('sp123', 'Night Drive', {
        accessToken: 'fake-token',
        sleepFn: async (ms) => {
          itemSlept.push(ms);
        },
        fetchFn: async () => {
          itemCalls += 1;
          if (itemCalls === 1) {
            return new Response('Too Many Requests', {
              status: 429,
              headers: { 'Retry-After': '1' },
            });
          }
          return new Response(
            JSON.stringify({
              total: 1,
              next: null,
              items: [
                {
                  is_local: false,
                  item: {
                    type: 'track',
                    name: 'Evaluasi',
                    duration_ms: 194000,
                    artists: [{ name: 'Hindia' }],
                    album: { name: 'Menari Dengan Bayangan', images: [] },
                  },
                },
              ],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          );
        },
      });
      expect(itemsRes.ok).toBe(true);
      expect(itemsRes.fetchedCount).toBe(1);
      expect(itemSlept).toEqual([1000]);
    });
  });
});
