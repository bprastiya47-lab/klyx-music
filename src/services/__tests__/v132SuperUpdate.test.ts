import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  buildArtistShareUrl,
  fetchFollowedArtistsFeed,
  loadCachedFollowedArtistsFeed,
  parseArtistDeepLinkParams,
} from '../followedArtistsFeed';
import { toggleFollowArtist } from '../metadataEnricher';
import {
  evaluateLeoRadioDjTurn,
  loadLeoRadioDjEnabled,
  saveLeoRadioDjEnabled,
} from '../../features/v10/voiceBot/leoRadioDj';
import { suggestLeoStudioClip } from '../../features/v10/voiceBot/leoStudioHelper';
import { updateOfflineTrackMeta } from '../../db/offlineStore';
import { WHATS_NEW_V13_HIGHLIGHTS } from '../../utils/demoAndRelease';
import type { Track } from '../../types/music';

const ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return readFileSync(resolve(ROOT, relPath), 'utf8');
}

const SAMPLE_TRACK_A: Track = {
  id: 'trk-a',
  title: 'Gala Bunga Matahari',
  artist: 'Sal Priadi',
  genre: 'Indie Pop',
  duration: 215,
  artworkUrl: null,
  streamUrl: null,
  source: 'youtube',
};

const SAMPLE_TRACK_B: Track = {
  id: 'trk-b',
  title: 'Bertaut',
  artist: 'Nadin Amizah',
  genre: 'Acoustic Ballad',
  duration: 245,
  artworkUrl: null,
  streamUrl: null,
  source: 'youtube',
};

describe('ReFourX v13.2 Super Polish, Performance & Ecosystem Update', () => {
  beforeEach(() => {
    try {
      window.localStorage.clear();
    } catch {
      // Ignore in non-DOM test environments
    }
  });

  describe('Sprint 1 — Followed Artists Feed, Deep-Links & Dynamic 13.2.0 Versioning', () => {
    it('fetches & caches followed artists release radar with 6h TTL and hides cleanly when empty', async () => {
      const empty = await fetchFollowedArtistsFeed({ isOnline: true });
      expect(empty.artists).toEqual([]);
      expect(empty.releases).toEqual([]);

      toggleFollowArtist('Sal Priadi');
      toggleFollowArtist('Nadin Amizah');

      const mockFetch = vi.fn(async (url: RequestInfo | URL) => {
        const str = String(url);
        if (str.includes('Sal%20Priadi')) {
          return new Response(
            JSON.stringify({
              name: 'Sal Priadi',
              avatarUrl: 'https://example.com/sal.jpg',
              albums: [
                {
                  id: 'alb-sal-1',
                  title: 'Markers and Such Pens Flashdisks',
                  year: 2024,
                  recordType: 'album',
                  coverUrl: 'https://example.com/alb1.jpg',
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({
            name: 'Nadin Amizah',
            avatarUrl: 'https://example.com/nadin.jpg',
            albums: [
              {
                id: 'alb-nadin-1',
                title: 'Untuk Dunia, Cinta, dan Kotornya',
                year: 2023,
                recordType: 'album',
                coverUrl: 'https://example.com/alb2.jpg',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as unknown as typeof fetch;

      const fresh = await fetchFollowedArtistsFeed({ isOnline: true, fetcher: mockFetch });
      expect(fresh.artists.length).toBe(2);
      expect(fresh.releases.length).toBe(2);
      expect(fresh.releases[0].artist).toBe('Sal Priadi');
      expect(mockFetch).toHaveBeenCalledTimes(2);

      // Cached hit within 6h TTL avoids redundant network calls
      const cached = loadCachedFollowedArtistsFeed();
      expect(cached?.artists.length).toBe(2);
      const second = await fetchFollowedArtistsFeed({ isOnline: true, fetcher: mockFetch });
      expect(second.releases.length).toBe(2);
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it('builds and parses shareable ?artist= and ?album= deep-link URLs', () => {
      const artistUrl = buildArtistShareUrl('Sal Priadi');
      expect(artistUrl).toBe('https://refourx.vercel.app/?artist=Sal+Priadi');

      const albumUrl = buildArtistShareUrl('Sal Priadi', 'alb-123');
      expect(albumUrl).toBe('https://refourx.vercel.app/?artist=Sal+Priadi&album=alb-123');

      expect(parseArtistDeepLinkParams('?artist=Nadin%20Amizah&album=alb-99')).toEqual({
        artistName: 'Nadin Amizah',
        albumId: 'alb-99',
      });
      expect(parseArtistDeepLinkParams('?v=dQw4w9WgXcQ')).toEqual({
        artistName: null,
        albumId: null,
      });
    });

    it('keeps package.json >= 13.2.0, syncs dynamic BASE_VER in build-installers.yml, and refreshes WHATS_NEW_V13_HIGHLIGHTS', () => {
      const pkg = JSON.parse(readRepoFile('package.json')) as { version: string };
      expect(pkg.version).toMatch(/^(?:13\.(?:[2-9]|[1-9]\d+)|(?:1[4-9]|[2-9]\d)\.\d+)\.\d+$/);

      const ci = readRepoFile('.github/workflows/build-installers.yml');
      expect(ci).toContain('BASE_VER=$(node -p "require(\'./package.json\').version")');
      expect(ci).toContain('ReFourX-${BASE_VER}.apk');
      expect(ci).not.toContain('TAKT_VERSION_NAME: "13.0.');
      expect(ci).not.toContain('PKG_VERSION="13.0.');

      const combinedHighlights = WHATS_NEW_V13_HIGHLIGHTS.map((h) => `${h.title} ${h.description}`).join(' ');
      expect(combinedHighlights).toContain('Leo');
      expect(combinedHighlights).toContain('Liquid Glass');
      expect(combinedHighlights).toContain('Radar Rilis');
      expect(combinedHighlights).toContain('Gapless');
      expect(combinedHighlights).toContain('Offline Deck Pro');
    });
  });

  describe('Sprint 2 — Audio Engine v13.2 (LoudnessEnhancer, Native Sleep Timer & Gapless)', () => {
    it('wires LoudnessEnhancer Smart Loudness, Native Sleep Timer (5s fade), and Gapless Preload in Android & Web DSP', () => {
      const playbackJava = readRepoFile('native/android/TaktPlaybackService.java');
      expect(playbackJava).toContain('LoudnessEnhancer');
      expect(playbackJava).toContain('setSmartLoudnessEnabled');
      expect(playbackJava).toContain('setNativeSleepTimer');
      expect(playbackJava).toContain('NATIVE_SLEEP_FADE_MS = 5_000L');
      expect(playbackJava).toContain('preloadNextGaplessItem');

      const pluginJava = readRepoFile('native/android/TaktPlayerPlugin.java');
      expect(pluginJava).toContain('public void setSmartLoudness(');
      expect(pluginJava).toContain('public void setSleepTimer(');
      expect(pluginJava).toContain('public void cancelSleepTimer(');
      expect(pluginJava).toContain('public void preloadNextGapless(');

      const audioGraph = readRepoFile('src/hooks/player/useAudioGraph.ts');
      expect(audioGraph).toContain('computeSmartLevelingGain');
      expect(audioGraph).toContain('setSmartLoudness');

      const dspTab = readRepoFile('src/components/settings/AudioDspTab.tsx');
      expect(dspTab).toContain('Normalisasi Volume Cerdas (Smart Leveling -14 LUFS)');
    });
  });

  describe('Sprint 3 — Leo Radio DJ, Studio Clip Copilot & Offline Deck Pro', () => {
    it('defaults Leo Mode Radio DJ to OFF and enforces interval/cooldown rules when enabled', () => {
      expect(loadLeoRadioDjEnabled()).toBe(false);
      expect(saveLeoRadioDjEnabled(true)).toBe(true);
      expect(loadLeoRadioDjEnabled()).toBe(true);

      const now = new Date(2026, 11, 14, 20, 30, 0);

      // Disabled -> never speaks
      expect(
        evaluateLeoRadioDjTurn({
          enabled: false,
          track: SAMPLE_TRACK_A,
          prevTrack: SAMPLE_TRACK_B,
          tracksSinceLastIntro: 4,
          lastSpokenAtMs: 0,
          now,
        }).shouldSpeak
      ).toBe(false);

      // Cooldown active -> skips
      expect(
        evaluateLeoRadioDjTurn({
          enabled: true,
          track: SAMPLE_TRACK_A,
          prevTrack: SAMPLE_TRACK_B,
          tracksSinceLastIntro: 4,
          lastSpokenAtMs: now.getTime() - 20_000,
          now,
        }).shouldSpeak
      ).toBe(false);

      // Interval hit after cooldown -> speaks natural 1-sentence intro mentioning track & artist
      const hit = evaluateLeoRadioDjTurn({
        enabled: true,
        track: SAMPLE_TRACK_A,
        prevTrack: SAMPLE_TRACK_B,
        tracksSinceLastIntro: 3,
        lastSpokenAtMs: 0,
        now,
        listenerName: 'Bayu',
        language: 'id-ID',
      });
      expect(hit.shouldSpeak).toBe(true);
      expect(hit.script).toContain('Gala Bunga Matahari');
      expect(hit.script).toContain('Sal Priadi');
      expect(hit.script).toContain('malam ini');
    });

    it('analyzes synced lyrics to suggest best chorus clip window & 3 copyable captions locally', () => {
      const suggestion = suggestLeoStudioClip({
        trackTitle: 'Gala Bunga Matahari',
        artist: 'Sal Priadi',
        durationSec: 200,
        syncedLyrics: [
          { time: 10, text: 'Mungkinkah mungkinkah mungkinkah kau mampir hari ini' },
          { time: 72, text: 'Bila tidak mirip kau bunga matahari di hati malam ini' },
          { time: 78, text: 'Rindu pulang menemuimu dalam kenangan cinta kita' },
          { time: 84, text: 'Bila tidak mirip kau bunga matahari di hati malam ini' },
          { time: 92, text: 'Selamanya kamu tetap hidup di langit senja' },
        ],
      });

      expect(suggestion.startSec).toBeGreaterThanOrEqual(60);
      expect(suggestion.startSec).toBeLessThanOrEqual(110);
      expect(suggestion.endSec - suggestion.startSec).toBe(suggestion.clipLength);
      expect(suggestion.captions).toHaveLength(3);
      expect(suggestion.captions[0]).toContain('Gala Bunga Matahari');
    });

    it('exports updateOfflineTrackMeta for Offline Deck Pro metadata editing', () => {
      expect(typeof updateOfflineTrackMeta).toBe('function');
      const studioSrc = readRepoFile('src/components/KlyxStudioModal.tsx');
      expect(studioSrc).toContain('Saran Leo (Momen Terbaik)');
      expect(studioSrc).toContain('suggestLeoStudioClip');
    });
  });

  describe('Sprint 4 — Lazy-Loading Startup Optimization in App.tsx', () => {
    it('lazy-loads SearchView, LyricsFullscreenView, OnboardingMiniModal, WhatsNewV13Modal, and SourceStatusView', () => {
      const appSrc = readRepoFile('src/App.tsx');
      expect(appSrc).toContain("const SearchView = lazy(");
      expect(appSrc).toContain("const LyricsFullscreenView = lazy(");
      expect(appSrc).toContain("const OnboardingMiniModal = lazy(");
      expect(appSrc).toContain("const WhatsNewV13Modal = lazy(");
      expect(appSrc).toContain("const SourceStatusView = lazy(");
      expect(appSrc).not.toContain("import { SearchView } from './components/SearchView'");
      expect(appSrc).not.toContain("import { LyricsFullscreenView } from './components/LyricsFullscreenView'");
    });
  });
});
