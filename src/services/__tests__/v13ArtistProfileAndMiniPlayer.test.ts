import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerApiRoutes } from '../../../server/core';
import type { Track } from '../../types/music';
import {
  extractPrimaryArtistName,
  fetchAlbumDetails,
  fetchArtistUniverse,
  getFollowedArtists,
  isArtistFollowed,
  toggleFollowArtist,
} from '../metadataEnricher';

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

describe('ReFourX v13 — Desktop Mini-Player Grid & Spotify-Style Artist/Album Profiles', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('1. Backend /api/artist/:id & /api/album/:id', () => {
    it('resolves Sal Priadi by exact name match with Top 15, categorized discography, proxied HD images, and similar artists', async () => {
      const realFetch = globalThis.fetch;
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = typeof input === 'string' ? input : input.toString();
          if (url.startsWith('https://api.deezer.com/search/artist?q=')) {
            return new Response(
              JSON.stringify({
                data: [
                  {
                    id: 99999,
                    name: 'Sal Priadi Cover Band',
                    nb_fan: 500,
                    picture_xl: 'https://e-cdns-images.dzcdn.net/images/artist/cover.jpg',
                  },
                  {
                    id: 14191455,
                    name: 'Sal Priadi',
                    nb_fan: 685000,
                    nb_album: 18,
                    picture_xl: 'https://e-cdns-images.dzcdn.net/images/artist/sal-priadi-xl.jpg',
                  },
                ],
              }),
              { status: 200, headers: { 'content-type': 'application/json' } }
            );
          }
          if (url === 'https://api.deezer.com/artist/14191455') {
            return new Response(
              JSON.stringify({
                id: 14191455,
                name: 'Sal Priadi',
                nb_fan: 685000,
                nb_album: 18,
                picture_xl: 'https://e-cdns-images.dzcdn.net/images/artist/sal-priadi-xl.jpg',
              }),
              { status: 200, headers: { 'content-type': 'application/json' } }
            );
          }
          if (url.startsWith('https://api.deezer.com/artist/14191455/top')) {
            return new Response(
              JSON.stringify({
                data: Array.from({ length: 15 }, (_, idx) => ({
                  id: 5000 + idx,
                  title: idx === 0 ? 'Gala Bunga Matahari' : `Lagu Sal ${idx + 1}`,
                  duration: 215,
                  preview: 'https://cdns-preview.dzcdn.net/sal.mp3',
                  artist: { name: 'Sal Priadi' },
                  album: {
                    title: 'MARKERS AND SUCH PENS FLASHDISKS',
                    cover_xl: 'https://e-cdns-images.dzcdn.net/images/cover/markers.jpg',
                  },
                })),
              }),
              { status: 200, headers: { 'content-type': 'application/json' } }
            );
          }
          if (url.startsWith('https://api.deezer.com/artist/14191455/albums')) {
            return new Response(
              JSON.stringify({
                data: [
                  {
                    id: 777001,
                    title: 'MARKERS AND SUCH PENS FLASHDISKS',
                    release_date: '2024-04-30',
                    record_type: 'album',
                    nb_tracks: 15,
                    cover_xl: 'https://e-cdns-images.dzcdn.net/images/cover/markers.jpg',
                  },
                  {
                    id: 777002,
                    title: 'Dari Planet Lain',
                    release_date: '2024-03-08',
                    record_type: 'single',
                    nb_tracks: 1,
                    cover_xl: 'https://e-cdns-images.dzcdn.net/images/cover/planet.jpg',
                  },
                  {
                    id: 777003,
                    title: 'Serta Mulia',
                    release_date: '2021-07-02',
                    record_type: 'ep',
                    nb_tracks: 4,
                    cover_xl: 'https://e-cdns-images.dzcdn.net/images/cover/sertamulia.jpg',
                  },
                ],
              }),
              { status: 200, headers: { 'content-type': 'application/json' } }
            );
          }
          if (url.startsWith('https://api.deezer.com/artist/14191455/related')) {
            return new Response(
              JSON.stringify({
                data: [
                  {
                    id: 111,
                    name: 'Nadin Amizah',
                    nb_fan: 920000,
                    picture_medium: 'https://e-cdns-images.dzcdn.net/images/artist/nadin.jpg',
                  },
                  {
                    id: 112,
                    name: 'Hindia',
                    nb_fan: 740000,
                    picture_medium: 'https://e-cdns-images.dzcdn.net/images/artist/hindia.jpg',
                  },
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
        const res = await realFetch(`${srv.baseUrl}/api/artist/${encodeURIComponent('Sal Priadi')}`);
        expect(res.status).toBe(200);
        const body = (await res.json()) as {
          name: string;
          fans: number;
          imageUrl?: string;
          topTracks: Array<{ title: string }>;
          albums: Array<{ id: string; title: string; recordType: string; trackCount?: number }>;
          similarArtists: Array<{ name: string; imageUrl?: string; fans?: number }>;
        };

        expect(body.name).toBe('Sal Priadi');
        expect(body.fans).toBe(685000);
        expect(body.imageUrl).toContain('/api/media-proxy?kind=image&url=');
        expect(body.topTracks).toHaveLength(15);
        expect(body.topTracks[0].title).toBe('Gala Bunga Matahari');
        expect(body.albums.map((a) => ({ title: a.title, type: a.recordType }))).toEqual([
          { title: 'MARKERS AND SUCH PENS FLASHDISKS', type: 'album' },
          { title: 'Dari Planet Lain', type: 'single' },
          { title: 'Serta Mulia', type: 'ep' },
        ]);
        expect(body.similarArtists[0]).toMatchObject({
          name: 'Nadin Amizah',
          fans: 920000,
        });
        expect(body.similarArtists[0].imageUrl).toContain('/api/media-proxy?kind=image&url=');
      } finally {
        await srv.close();
      }
    });

    it('merges Deezer (only 2 tracks) with iTunes in parallel for Indonesian artists like Afgan without duplicates or false artist matches', async () => {
      const realFetch = globalThis.fetch;
      const afganItunesSongs = [
        'Terima Kasih Cinta (Remastered 2024)',
        'Sadis (Official Video)',
        'Panah Asmara',
        'Bukan Cinta Biasa',
        'Bawalah Cintaku',
        'Jodoh Pasti Bertemu',
        'Dia Dia Dia',
        'Knock Me Out',
        'Kunci Hati',
        'Sudah',
        'Cinta 2 Hati',
        'Katakan Tidak',
        'Pesan Cinta',
        'Lenggang Puspita',
        'Ku Mohon',
        'Entah',
        'Wajahmu Mengalihkan Duniaku',
      ];

      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = typeof input === 'string' ? input : input.toString();
          if (url.startsWith('https://api.deezer.com/search/artist?q=')) {
            expect(url).toContain('limit=6');
            return new Response(
              JSON.stringify({
                data: [
                  { id: 1001, name: 'Afgan Tribute', nb_fan: 500 },
                  { id: 1002, name: 'Afgan', nb_fan: 2000 },
                  {
                    id: 245001,
                    name: 'Afgan',
                    nb_fan: 410000,
                    picture_xl: 'https://e-cdns-images.dzcdn.net/images/artist/afgan-xl.jpg',
                  },
                ],
              }),
              { status: 200, headers: { 'content-type': 'application/json' } }
            );
          }
          if (url === 'https://api.deezer.com/artist/245001') {
            return new Response(
              JSON.stringify({
                id: 245001,
                name: 'Afgan',
                nb_fan: 410000,
                picture_xl: 'https://e-cdns-images.dzcdn.net/images/artist/afgan-xl.jpg',
              }),
              { status: 200, headers: { 'content-type': 'application/json' } }
            );
          }
          if (url.startsWith('https://api.deezer.com/artist/245001/top')) {
            expect(url).toContain('limit=25');
            return new Response(
              JSON.stringify({
                data: [
                  {
                    id: 7101,
                    title: 'Terima Kasih Cinta',
                    duration: 240,
                    preview: 'https://cdns-preview.dzcdn.net/afgan1.mp3',
                    artist: { name: 'Afgan' },
                    album: {
                      title: 'Confession No. 1',
                      cover_xl: 'https://e-cdns-images.dzcdn.net/images/cover/confession.jpg',
                    },
                  },
                  {
                    id: 7102,
                    title: 'Sadis',
                    duration: 235,
                    preview: 'https://cdns-preview.dzcdn.net/afgan2.mp3',
                    artist: { name: 'Afgan' },
                    album: {
                      title: 'Confession No. 1',
                      cover_xl: 'https://e-cdns-images.dzcdn.net/images/cover/confession.jpg',
                    },
                  },
                ],
              }),
              { status: 200, headers: { 'content-type': 'application/json' } }
            );
          }
          if (url.startsWith('https://api.deezer.com/artist/245001/albums')) {
            return new Response(
              JSON.stringify({
                data: [
                  {
                    id: 88001,
                    title: 'Confession No. 1',
                    release_date: '2008-01-20',
                    record_type: 'album',
                    nb_tracks: 13,
                    cover_xl: 'https://e-cdns-images.dzcdn.net/images/cover/confession.jpg',
                  },
                ],
              }),
              { status: 200, headers: { 'content-type': 'application/json' } }
            );
          }
          if (url.startsWith('https://api.deezer.com/artist/245001/related')) {
            return new Response(
              JSON.stringify({
                data: [
                  {
                    id: 501,
                    name: 'Raisa',
                    nb_fan: 550000,
                    picture_medium: 'https://e-cdns-images.dzcdn.net/images/artist/raisa.jpg',
                  },
                ],
              }),
              { status: 200, headers: { 'content-type': 'application/json' } }
            );
          }
          if (url.startsWith('https://itunes.apple.com/search?') && url.includes('entity=song')) {
            return new Response(
              JSON.stringify({
                results: [
                  {
                    trackId: 999999,
                    artistName: 'Afghanistan Traditional Ensemble',
                    trackName: 'Kabul Folk Song',
                    collectionName: 'World Folk',
                    trackTimeMillis: 200000,
                    artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/folk/100x100bb.jpg',
                  },
                  ...afganItunesSongs.map((title, idx) => ({
                    trackId: 30000 + idx,
                    collectionId: 40000 + Math.floor(idx / 5),
                    artistName: idx === 4 ? 'Afgan & Raisa' : 'Afgan',
                    trackName: title,
                    collectionName: 'Wallflower',
                    primaryGenreName: 'Pop',
                    trackTimeMillis: 215000,
                    artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/afgan/100x100bb.jpg',
                    previewUrl: 'https://audio-ssl.itunes.apple.com/afgan.m4a',
                  })),
                ],
              }),
              { status: 200, headers: { 'content-type': 'application/json' } }
            );
          }
          if (url.startsWith('https://itunes.apple.com/search?') && url.includes('entity=album')) {
            return new Response(
              JSON.stringify({
                results: [
                  {
                    collectionId: 50001,
                    artistName: 'Afgan',
                    collectionName: 'Confession No. 1',
                    collectionType: 'Album',
                    releaseDate: '2008-01-20T08:00:00Z',
                    trackCount: 13,
                    artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/c1/100x100bb.jpg',
                  },
                  {
                    collectionId: 50002,
                    artistName: 'Afgan',
                    collectionName: 'Wallflower',
                    collectionType: 'Album',
                    releaseDate: '2021-04-09T08:00:00Z',
                    trackCount: 10,
                    artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/wf/100x100bb.jpg',
                  },
                  {
                    collectionId: 50003,
                    artistName: 'Afgan',
                    collectionName: 'Sonder',
                    collectionType: 'Album',
                    releaseDate: '2024-06-21T08:00:00Z',
                    trackCount: 5,
                    artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/sonder/100x100bb.jpg',
                  },
                  {
                    collectionId: 50004,
                    artistName: 'Afgan',
                    collectionName: 'Escape - Single',
                    collectionType: 'Album',
                    releaseDate: '2025-01-10T08:00:00Z',
                    trackCount: 1,
                    artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/escape/100x100bb.jpg',
                  },
                ],
              }),
              { status: 200, headers: { 'content-type': 'application/json' } }
            );
          }
          return realFetch(input, init);
        })
      );

      const app = createTestApiApp();
      const srv = await startTestHttpServer(app);
      try {
        const res = await realFetch(`${srv.baseUrl}/api/artist/${encodeURIComponent('Afgan')}`);
        expect(res.status).toBe(200);
        const body = (await res.json()) as {
          id: string;
          name: string;
          fans: number;
          topTracks: Array<{ title: string; artist: string }>;
          albums: Array<{ title: string; year: number | null; recordType: string }>;
          similarArtists: Array<{ name: string }>;
        };

        // Picked highest-fan exact match Afgan (245001)
        expect(body.id).toBe('deezer-245001');
        expect(body.name).toBe('Afgan');
        expect(body.fans).toBe(410000);

        // Merged 2 Deezer tracks + 15 unique iTunes tracks = 17 tracks (no duplicate Terima Kasih Cinta / Sadis, no Afghanistan false positive)
        expect(body.topTracks.length).toBe(17);
        expect(body.topTracks[0].title).toBe('Terima Kasih Cinta');
        expect(body.topTracks[1].title).toBe('Sadis');
        expect(body.topTracks.some((t) => /kabul folk/i.test(t.title))).toBe(false);
        expect(
          body.topTracks.filter((t) => t.title.toLowerCase().includes('terima kasih cinta'))
        ).toHaveLength(1);
        expect(body.topTracks.filter((t) => t.title.toLowerCase().includes('sadis'))).toHaveLength(1);

        // Merged & deduplicated discography sorted newest -> oldest with accurate recordType
        expect(body.albums.map((a) => ({ title: a.title, year: a.year, type: a.recordType }))).toEqual([
          { title: 'Escape - Single', year: 2025, type: 'single' },
          { title: 'Sonder', year: 2024, type: 'ep' },
          { title: 'Wallflower', year: 2021, type: 'album' },
          { title: 'Confession No. 1', year: 2008, type: 'album' },
        ]);
        expect(body.similarArtists[0].name).toBe('Raisa');
      } finally {
        await srv.close();
      }
    });

    it('serves GET /api/album/:id for deezer-alb-<id> and itunes-alb-<id> with ordered trackNumber and rejects invalid ids', async () => {
      const realFetch = globalThis.fetch;
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = typeof input === 'string' ? input : input.toString();
          if (url === 'https://api.deezer.com/album/777001') {
            return new Response(
              JSON.stringify({
                id: 777001,
                title: 'MARKERS AND SUCH PENS FLASHDISKS',
                release_date: '2024-04-30',
                record_type: 'album',
                nb_tracks: 15,
                duration: 670,
                cover_xl: 'https://e-cdns-images.dzcdn.net/images/cover/markers.jpg',
                artist: { name: 'Sal Priadi' },
              }),
              { status: 200, headers: { 'content-type': 'application/json' } }
            );
          }
          if (url.startsWith('https://api.deezer.com/album/777001/tracks')) {
            return new Response(
              JSON.stringify({
                data: [
                  {
                    id: 9001,
                    title: 'Kita usahakan rumah itu',
                    duration: 210,
                    track_position: 1,
                    preview: 'https://cdns-preview.dzcdn.net/t1.mp3',
                    artist: { name: 'Sal Priadi' },
                  },
                  {
                    id: 9002,
                    title: 'Dari planet lain',
                    duration: 195,
                    track_position: 2,
                    preview: 'https://cdns-preview.dzcdn.net/t2.mp3',
                    artist: { name: 'Sal Priadi' },
                  },
                  {
                    id: 9003,
                    title: 'Gala bunga matahari',
                    duration: 265,
                    track_position: 3,
                    preview: 'https://cdns-preview.dzcdn.net/t3.mp3',
                    artist: { name: 'Sal Priadi' },
                  },
                ],
              }),
              { status: 200, headers: { 'content-type': 'application/json' } }
            );
          }
          if (url === 'https://itunes.apple.com/lookup?id=174000123&entity=song') {
            return new Response(
              JSON.stringify({
                results: [
                  {
                    wrapperType: 'collection',
                    collectionId: 174000123,
                    collectionName: 'Berhati',
                    artistName: 'Sal Priadi',
                    releaseDate: '2020-02-20T08:00:00Z',
                    trackCount: 2,
                    artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/berhati/100x100bb.jpg',
                  },
                  {
                    wrapperType: 'track',
                    trackId: 8801,
                    trackName: 'Amin Paling Serius',
                    artistName: 'Sal Priadi & Nadin Amizah',
                    trackNumber: 2,
                    trackTimeMillis: 245000,
                    previewUrl: 'https://audio-ssl.itunes.apple.com/p2.m4a',
                  },
                  {
                    wrapperType: 'track',
                    trackId: 8802,
                    trackName: 'Nyala',
                    artistName: 'Sal Priadi',
                    trackNumber: 1,
                    trackTimeMillis: 200000,
                    previewUrl: 'https://audio-ssl.itunes.apple.com/p1.m4a',
                  },
                ],
              }),
              { status: 200, headers: { 'content-type': 'application/json' } }
            );
          }
          return realFetch(input, init);
        })
      );

      const app = createTestApiApp();
      const srv = await startTestHttpServer(app);
      try {
        // 1) Deezer album
        const dzRes = await realFetch(`${srv.baseUrl}/api/album/deezer-alb-777001`);
        expect(dzRes.status).toBe(200);
        const dzEtag = dzRes.headers.get('etag');
        expect(dzEtag).toMatch(/^W\/"[a-f0-9-]+"$/);
        const dzBody = (await dzRes.json()) as {
          id: string;
          title: string;
          artist: string;
          year: number | null;
          recordType: string;
          totalTracks: number;
          totalDurationSec: number;
          artworkUrl?: string;
          tracks: Array<{ title: string; trackNumber: number }>;
        };
        expect(dzBody.id).toBe('deezer-alb-777001');
        expect(dzBody.title).toBe('MARKERS AND SUCH PENS FLASHDISKS');
        expect(dzBody.artist).toBe('Sal Priadi');
        expect(dzBody.year).toBe(2024);
        expect(dzBody.recordType).toBe('album');
        expect(dzBody.totalTracks).toBe(3);
        expect(dzBody.totalDurationSec).toBe(670);
        expect(dzBody.artworkUrl).toContain('/api/media-proxy?kind=image&url=');
        expect(dzBody.tracks.map((t) => [t.trackNumber, t.title])).toEqual([
          [1, 'Kita usahakan rumah itu'],
          [2, 'Dari planet lain'],
          [3, 'Gala bunga matahari'],
        ]);

        // ETag 304 check
        const dz304 = await realFetch(`${srv.baseUrl}/api/album/deezer-alb-777001`, {
          headers: { 'If-None-Match': dzEtag! },
        });
        expect(dz304.status).toBe(304);

        // 2) iTunes album sorted by trackNumber
        const itRes = await realFetch(`${srv.baseUrl}/api/album/itunes-alb-174000123`);
        expect(itRes.status).toBe(200);
        const itBody = (await itRes.json()) as {
          title: string;
          tracks: Array<{ title: string; trackNumber: number }>;
        };
        expect(itBody.title).toBe('Berhati');
        expect(itBody.tracks.map((t) => [t.trackNumber, t.title])).toEqual([
          [1, 'Nyala'],
          [2, 'Amin Paling Serius'],
        ]);

        // 3) Invalid ID returns 400
        const badRes = await realFetch(`${srv.baseUrl}/api/album/bad_id_format`);
        expect(badRes.status).toBe(400);
      } finally {
        await srv.close();
      }
    });
  });

  describe('2. Frontend metadataEnricher Service & Follow Persistence', () => {
    it('extractPrimaryArtistName cleans topic/official suffixes and featured collaborators', () => {
      expect(extractPrimaryArtistName('Sal Priadi - Topic')).toBe('Sal Priadi');
      expect(extractPrimaryArtistName('Sal Priadi Official')).toBe('Sal Priadi');
      expect(extractPrimaryArtistName('Sal Priadi feat. Nadin Amizah')).toBe('Sal Priadi');
      expect(extractPrimaryArtistName('Sal Priadi, Hindia & Pamungkas')).toBe('Sal Priadi');
    });

    it('persists followed artists via safeStorage helpers', () => {
      const artist = 'Sal Priadi';
      if (isArtistFollowed(artist)) {
        toggleFollowArtist(artist);
      }
      expect(isArtistFollowed(artist)).toBe(false);
      expect(toggleFollowArtist(artist)).toBe(true);
      expect(isArtistFollowed(artist)).toBe(true);
      expect(getFollowedArtists().some((n) => n.toLowerCase() === 'sal priadi')).toBe(true);
      expect(toggleFollowArtist(artist)).toBe(false);
      expect(isArtistFollowed(artist)).toBe(false);
    });

    it('fetchArtistUniverse calls /api/artist first, deduplicates local tracks, and preserves isPreviewOnly for full-length upgrade', async () => {
      const localTrack: Track = {
        id: 'yt-local-1',
        title: 'Gala Bunga Matahari',
        artist: 'Sal Priadi',
        genre: 'Pop',
        duration: 215,
        source: 'youtube',
        artworkUrl: 'https://example.com/gala.jpg',
        streamUrl: 'https://example.com/gala.mp3',
      };

      const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url.includes('/api/artist/')) {
          return new Response(
            JSON.stringify({
              id: 'deezer-14191455',
              name: 'Sal Priadi',
              fans: 685000,
              imageUrl: '/api/media-proxy?kind=image&url=https%3A%2F%2Fdzcdn.net%2Fsal.jpg',
              topTracks: [
                {
                  id: 'dz-1',
                  sourceId: '1',
                  title: 'Gala Bunga Matahari',
                  artist: 'Sal Priadi',
                  album: 'MARKERS AND SUCH PENS FLASHDISKS',
                  duration: 215,
                  artworkUrl: '/api/media-proxy?kind=image&url=https%3A%2F%2Fdzcdn.net%2Fcov.jpg',
                  previewUrl: 'https://cdns-preview.dzcdn.net/gala.mp3',
                  source: 'deezer',
                  isPreviewOnly: true,
                },
                {
                  id: 'dz-2',
                  sourceId: '2',
                  title: 'Dari Planet Lain',
                  artist: 'Sal Priadi',
                  album: 'MARKERS AND SUCH PENS FLASHDISKS',
                  duration: 195,
                  artworkUrl: '/api/media-proxy?kind=image&url=https%3A%2F%2Fdzcdn.net%2Fcov.jpg',
                  previewUrl: 'https://cdns-preview.dzcdn.net/planet.mp3',
                  source: 'deezer',
                  isPreviewOnly: true,
                },
              ],
              albums: [
                {
                  id: 'deezer-alb-777001',
                  title: 'MARKERS AND SUCH PENS FLASHDISKS',
                  releaseDate: '2024-04-30',
                  recordType: 'album',
                  trackCount: 15,
                },
              ],
              similarArtists: [
                {
                  id: 'deezer-111',
                  name: 'Nadin Amizah',
                  fans: 920000,
                  imageUrl: '/api/media-proxy?kind=image&url=https%3A%2F%2Fdzcdn.net%2Fnadin.jpg',
                },
              ],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify({}), { status: 404 });
      });
      vi.stubGlobal('fetch', fetchMock);

      const data = await fetchArtistUniverse('Sal Priadi', [localTrack]);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(data.name).toBe('Sal Priadi');
      expect(data.fans).toBe(685000);
      // Deduplicated popular tracks in backend popularity order with isPreviewOnly preserved
      expect(data.popularTracks).toHaveLength(2);
      expect(data.popularTracks[0].title).toBe('Gala Bunga Matahari');
      expect(data.popularTracks[0].isPreviewOnly).toBe(true);
      expect(data.popularTracks[1].title).toBe('Dari Planet Lain');
      expect(data.popularTracks[1].isPreviewOnly).toBe(true);
      expect(data.albums[0].recordType).toBe('album');
      expect(data.similarArtists[0].name).toBe('Nadin Amizah');
    });

    it('fetchAlbumDetails calls /api/album/:id and maps ordered tracks', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL) => {
          const url = typeof input === 'string' ? input : input.toString();
          if (url.includes('/api/album/deezer-alb-777001')) {
            return new Response(
              JSON.stringify({
                id: 'deezer-alb-777001',
                title: 'MARKERS AND SUCH PENS FLASHDISKS',
                artist: 'Sal Priadi',
                releaseDate: '2024-04-30',
                year: '2024',
                recordType: 'album',
                totalTracks: 2,
                totalDurationSec: 405,
                tracks: [
                  {
                    id: 'dz-1',
                    sourceId: '1',
                    title: 'Kita usahakan rumah itu',
                    artist: 'Sal Priadi',
                    duration: 210,
                    trackNumber: 1,
                    source: 'deezer',
                    isPreviewOnly: true,
                  },
                  {
                    id: 'dz-2',
                    sourceId: '2',
                    title: 'Dari planet lain',
                    artist: 'Sal Priadi',
                    duration: 195,
                    trackNumber: 2,
                    source: 'deezer',
                    isPreviewOnly: true,
                  },
                ],
              }),
              { status: 200, headers: { 'content-type': 'application/json' } }
            );
          }
          return new Response(JSON.stringify({}), { status: 404 });
        })
      );

      const album = await fetchAlbumDetails('deezer-alb-777001');
      expect(album).not.toBeNull();
      expect(album?.title).toBe('MARKERS AND SUCH PENS FLASHDISKS');
      expect(album?.tracks).toHaveLength(2);
      expect(album?.tracks[0].trackNumber).toBe(1);
      expect(album?.tracks[1].trackNumber).toBe(2);
      expect(album?.tracks[0].isPreviewOnly).toBe(true);
    });

    it('contains zero legacy TAKT brand copy in metadataEnricher.ts', () => {
      const src = fs.readFileSync(path.resolve('src/services/metadataEnricher.ts'), 'utf8');
      expect(src).not.toMatch(/\bTAKT\b/);
    });
  });

  describe('3. Desktop Mini-Player Grid & Inline Artist Profile Layout Contracts', () => {
    it('enforces anti-overlap 3-column CSS Grid, responsive width, shrink-0 controls, and 2xl volume slider in DynamicIslandPlayer.tsx', () => {
      const src = fs.readFileSync(path.resolve('src/components/DynamicIslandPlayer.tsx'), 'utf8');
      expect(src).toContain('w-[min(920px,calc(100vw-260px))]');
      expect(src).toContain("rightDockOpen ? 'xl:min-w-[600px]' : 'lg:min-w-[600px]'");
      expect(src).toContain('grid-cols-[minmax(140px,1fr)_auto_minmax(150px,1fr)] lg:grid-cols-[minmax(170px,1fr)_auto_minmax(190px,1fr)]');
      expect(src).toContain('hidden 2xl:flex');
      expect(src).toContain('rfx-liquid-glass');
      expect(src).toContain('shrink-0');
      expect(src).not.toContain('w-[540px]');
      expect(src).not.toContain('w-[30%]');
    });

    it('renders ArtistProfileView inline with blurred ambient backdrop, object-top uncropped avatar, discography tabs, and album tracklist detail view', () => {
      const artistSrc = fs.readFileSync(path.resolve('src/components/ArtistProfileView.tsx'), 'utf8');
      const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
      expect(artistSrc).not.toContain('fixed inset-0');
      expect(artistSrc).toContain('object-cover object-[50%_20%] blur-2xl scale-110 opacity-35');
      expect(artistSrc).toContain('w-28 h-28 sm:w-40 sm:h-40 rounded-full object-cover object-top');
      expect(artistSrc).not.toContain('object-cover object-center scale-[1.03]');
      expect(artistSrc).toContain('Kembali ke Profil Artis');
      expect(artistSrc).toContain('Single & EP');
      expect(artistSrc).toContain('Penggemar Juga Menyukai');
      expect(artistSrc).toContain('onPlayTrack(tr, detailTracks)');
      expect(appSrc).toContain('sidebarCollapsed={sidebarCollapsed}');
      expect(appSrc).toContain('<ArtistProfileView');
    });

    it('hides duplicate search input and category tabs on desktop in SearchView and unifies Cari Lirik, Listen, and 5 categories in FloatingTopBar', () => {
      const searchSrc = fs.readFileSync(path.resolve('src/components/SearchView.tsx'), 'utf8');
      const topBarSrc = fs.readFileSync(path.resolve('src/components/FloatingTopBar.tsx'), 'utf8');
      const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');

      // Duplicate search bar & source tabs in SearchView are mobile-only (md:hidden)
      expect(searchSrc).toContain('md:hidden flex gap-2 overflow-x-auto no-scrollbar pb-1');
      expect(searchSrc).toContain('md:hidden flex items-center gap-2');
      expect(searchSrc).toContain("(sourceTab === 'all' || sourceTab === 'music')");

      // FloatingTopBar unifies desktop search + Cari Lirik + Listen + 5 categories
      expect(topBarSrc).toContain("label: 'Indie/SoundCloud'");
      expect(topBarSrc).toContain('Cari Lirik');
      expect(topBarSrc).toContain('ReFourX Listen');
      // Sidebar STUDIO & AUDIO remains untouched
      expect(topBarSrc).toContain('Studio &amp; Audio');

      // App.tsx syncs sourceTab & lyricMode between FloatingTopBar and SearchView
      expect(appSrc).toContain('sourceTab={activeTopCategory}');
      expect(appSrc).toContain('onSourceTabChange={setActiveTopCategory}');
      expect(appSrc).toContain('lyricMode={searchLyricMode}');
    });
  });
});
