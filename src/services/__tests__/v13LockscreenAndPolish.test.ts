import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import type { Track } from '../../types/music';
import {
  buildMediaSessionArtwork,
  cleanMediaDisplayArtist,
  cleanMediaDisplayTitle,
  resetMediaSessionLyricCache,
  setMediaSessionMetadata,
  updateMediaSessionLyricLine,
} from '../../lib/mediaLifecycle';
import {
  buildSpeedDialGrid,
  cleanDisplayTitle,
} from '../../utils/homeCuration';
import {
  DEFAULT_PREFERENCES,
  loadAppPreferences,
  PREFS_STORAGE_KEY,
} from '../../utils/appPreferences';

const require = createRequire(import.meta.url);
const mprisLinux = require('../../../electron/modules/mprisLinux.cjs') as {
  buildMprisNowPlayingPayload: (snapshot?: Record<string, unknown>) => {
    title: string;
    artist: string;
    album: string;
    activeLyricLine: string;
    tooltip: string;
    mprisMetadata: Record<string, unknown>;
  };
};

function makeTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: overrides.id ?? 'yt-abc12345678',
    title: overrides.title ?? 'Hati-Hati di Jalan (Official Music Video) [4K]',
    artist: overrides.artist ?? 'Tulus - Topic',
    album: overrides.album ?? '',
    genre: overrides.genre ?? 'Pop',
    duration: overrides.duration ?? 242,
    source: overrides.source ?? 'youtube',
    artworkUrl: overrides.artworkUrl ?? 'https://i.ytimg.com/vi/abc12345678/hqdefault.jpg',
    streamUrl: overrides.streamUrl ?? null,
    videoId: overrides.videoId,
    ...overrides,
  };
}

describe('v13.0.1 Patch 2 — Lockscreen Metadata, Synced Lyrics, HomeView Polish & CI', () => {
  const originalMediaSession = (navigator as unknown as { mediaSession?: unknown }).mediaSession;
  const originalMediaMetadata = (globalThis as unknown as { MediaMetadata?: unknown }).MediaMetadata;
  const originalLocalStorage = (globalThis as unknown as { localStorage?: Storage }).localStorage;
  let assignedMetadataHistory: Array<Record<string, unknown> | null> = [];
  let memoryStorage: Map<string, string>;

  beforeEach(() => {
    assignedMetadataHistory = [];
    memoryStorage = new Map<string, string>();
    const mockLocalStorage: Storage = {
      get length() {
        return memoryStorage.size;
      },
      clear: () => memoryStorage.clear(),
      getItem: (key: string) => (memoryStorage.has(key) ? memoryStorage.get(key)! : null),
      key: (index: number) => Array.from(memoryStorage.keys())[index] ?? null,
      removeItem: (key: string) => {
        memoryStorage.delete(key);
      },
      setItem: (key: string, value: string) => {
        memoryStorage.set(key, String(value));
      },
    };
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      writable: true,
      value: mockLocalStorage,
    });
    resetMediaSessionLyricCache();

    class MockMediaMetadata {
      title: string;
      artist: string;
      album: string;
      artwork: MediaImage[];
      constructor(init: MediaMetadataInit = {}) {
        this.title = init.title ?? '';
        this.artist = init.artist ?? '';
        this.album = init.album ?? '';
        this.artwork = Array.isArray(init.artwork) ? [...init.artwork] : [];
      }
    }

    (globalThis as unknown as { MediaMetadata: unknown }).MediaMetadata = MockMediaMetadata;

    let currentMeta: Record<string, unknown> | null = null;
    const mockSession = {
      get metadata() {
        return currentMeta;
      },
      set metadata(val: Record<string, unknown> | null) {
        currentMeta = val;
        assignedMetadataHistory.push(val);
      },
      playbackState: 'none',
      setActionHandler: vi.fn(),
      setPositionState: vi.fn(),
    };

    Object.defineProperty(navigator, 'mediaSession', {
      configurable: true,
      writable: true,
      value: mockSession,
    });
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'mediaSession', {
      configurable: true,
      writable: true,
      value: originalMediaSession,
    });
    (globalThis as unknown as { MediaMetadata: unknown }).MediaMetadata = originalMediaMetadata;
    localStorage.clear();
    if (originalLocalStorage !== undefined) {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        writable: true,
        value: originalLocalStorage,
      });
    }
  });

  it('setMediaSessionMetadata never emits TAKT, cleans raw video/audio tags, and appends local PNG artwork fallbacks', () => {
    const track = makeTrack({
      title: 'Sial (Official Lyric Video) [HD]',
      artist: 'Mahalini - Topic',
      album: undefined,
    });

    setMediaSessionMetadata(track);

    expect(assignedMetadataHistory.length).toBe(1);
    const meta = assignedMetadataHistory[0] as {
      title: string;
      artist: string;
      album: string;
      artwork: MediaImage[];
    };
    expect(meta.title).toBe('Sial');
    expect(meta.artist).toBe('Mahalini');
    expect(meta.album).toBe('ReFourX');
    expect(meta.album).not.toContain('TAKT');

    const artwork = buildMediaSessionArtwork(track);
    expect(artwork.some((a) => a.src.includes('hqdefault.jpg'))).toBe(true);
    expect(artwork.some((a) => a.src.includes('pwa-512x512.png'))).toBe(true);
    expect(artwork.some((a) => a.src.includes('pwa-192x192.png'))).toBe(true);
  });

  it('setMediaSessionMetadata preserves real album names and replaces legacy TAKT/KLYX album strings', () => {
    const withRealAlbum = makeTrack({ album: 'Manusia' });
    setMediaSessionMetadata(withRealAlbum);
    expect((assignedMetadataHistory[0] as { album: string }).album).toBe('Manusia');

    const withLegacyAlbum = makeTrack({ id: 'yt-legacy', album: 'TAKT' });
    setMediaSessionMetadata(withLegacyAlbum);
    expect((assignedMetadataHistory[1] as { album: string }).album).toBe('ReFourX');
  });

  it('updateMediaSessionLyricLine is strictly event-driven (dedupes identical lines) and respects lockscreenLyricsEnabled', () => {
    const track = makeTrack({ id: 'yt-lyric1', album: 'Monokrom' });
    setMediaSessionMetadata(track);
    expect(assignedMetadataHistory.length).toBe(1);

    // 1. First lyric line emits update with musical note prefix
    const updated1 = updateMediaSessionLyricLine(track, 'Kukira kita akan bersama', null, {
      enabled: true,
    });
    expect(updated1).toBe(true);
    expect(assignedMetadataHistory.length).toBe(2);
    expect((assignedMetadataHistory[1] as { album: string }).album).toBe(
      '♪ Kukira kita akan bersama'
    );

    // 2. Repeating the exact same active line must NOT trigger redundant MediaSession mutations
    const updatedDuplicate = updateMediaSessionLyricLine(track, 'Kukira kita akan bersama', null, {
      enabled: true,
    });
    expect(updatedDuplicate).toBe(false);
    expect(assignedMetadataHistory.length).toBe(2);

    // 3. Advancing to a new line triggers exactly 1 update
    const updated2 = updateMediaSessionLyricLine(track, 'Begitu banyak yang sama', null, {
      enabled: true,
    });
    expect(updated2).toBe(true);
    expect(assignedMetadataHistory.length).toBe(3);
    expect((assignedMetadataHistory[2] as { album: string }).album).toBe(
      '♪ Begitu banyak yang sama'
    );

    // 4. Disabling lockscreenLyricsEnabled restores real album name once, and subsequent disabled calls no-op
    const updatedDisabled = updateMediaSessionLyricLine(track, 'Baris baru lagi', null, {
      enabled: false,
    });
    expect(updatedDisabled).toBe(true);
    expect((assignedMetadataHistory[3] as { album: string }).album).toBe('Monokrom');

    const updatedDisabledAgain = updateMediaSessionLyricLine(track, 'Baris lain lagi', null, {
      enabled: false,
    });
    expect(updatedDisabledAgain).toBe(false);
    expect(assignedMetadataHistory.length).toBe(4);
  });

  it('persists lockscreenLyricsEnabled (default true) and androidLockscreenOverlayEnabled (default false) preferences', () => {
    expect(DEFAULT_PREFERENCES.lockscreenLyricsEnabled).toBe(true);
    expect(DEFAULT_PREFERENCES.androidLockscreenOverlayEnabled).toBe(false);

    localStorage.setItem(
      PREFS_STORAGE_KEY,
      JSON.stringify({
        lockscreenLyricsEnabled: false,
        androidLockscreenOverlayEnabled: true,
      })
    );
    const loaded = loadAppPreferences();
    expect(loaded.lockscreenLyricsEnabled).toBe(false);
    expect(loaded.androidLockscreenOverlayEnabled).toBe(true);
  });

  it('cleans titles and deduplicates identical songs in HomeView Speed Dial 3x3 grid', () => {
    expect(cleanDisplayTitle('Evaluasi (Official Music Video) [HD]')).toBe('Evaluasi');
    expect(cleanDisplayTitle('Satu Bulan (Official Lyric Video)')).toBe('Satu Bulan');
    expect(cleanMediaDisplayTitle('Komang (Official Audio)')).toBe('Komang');
    expect(cleanMediaDisplayArtist('Raim Laode - Topic')).toBe('Raim Laode');

    const dupA = makeTrack({
      id: 'yt-komang-1',
      videoId: 'vid-1',
      title: 'Komang (Official Music Video)',
      artist: 'Raim Laode',
      source: 'youtube',
    });
    const dupB = makeTrack({
      id: 'aud-komang-2',
      videoId: 'vid-2',
      title: 'Komang [Official Audio]',
      artist: 'Raim Laode - Topic',
      source: 'audius',
    });
    const other = makeTrack({
      id: 'yt-evaluasi-1',
      videoId: 'vid-3',
      title: 'Evaluasi (Official Video)',
      artist: 'Hindia',
      source: 'youtube',
    });

    const grid = buildSpeedDialGrid([dupA, dupB], [dupB, other], { 'yt-komang-1': 5 }, 9);
    expect(grid.length).toBe(2);
    expect(grid.map((t) => cleanDisplayTitle(t.title))).toEqual(['Komang', 'Evaluasi']);
  });

  it('forwards synced activeLyricLine cleanly to Linux MPRIS2 / Waybar payload', () => {
    const payload = mprisLinux.buildMprisNowPlayingPayload({
      trackId: 'yt-123',
      title: 'Runtuh (Official Video)',
      artist: 'Feby Putri',
      album: 'Riuh',
      isPlaying: true,
      activeLyricLine: 'Tak perlu khawatir ku hanya terluka',
    });
    expect(payload.title).toBe('Runtuh');
    expect(payload.album).toBe('♪ Tak perlu khawatir ku hanya terluka');
    expect(payload.mprisMetadata['xesam:album']).toBe('♪ Tak perlu khawatir ku hanya terluka');
    expect(payload.tooltip).toContain('♪ Tak perlu khawatir ku hanya terluka');
  });

  it('keeps native Android, iOS, and CI v13 workflow clean of legacy TAKT/KLYX display strings and 12.1 versions', () => {
    const root = process.cwd();
    const playbackSvc = fs.readFileSync(
      path.join(root, 'native/android/TaktPlaybackService.java'),
      'utf8'
    );
    expect(playbackSvc).toContain('Kontrol pemutaran musik ReFourX di notifikasi dan layar kunci');
    expect(playbackSvc).not.toContain('Kontrol pemutaran musik TAKT');
    expect(playbackSvc).toContain('updateLockscreenLyric(');
    expect(playbackSvc).toContain('setArtworkData(');

    const mainAct = fs.readFileSync(path.join(root, 'native/android/MainActivity.java'), 'utf8');
    expect(mainAct).toContain('"ReFourX Media"');
    expect(mainAct).toContain('"Bagikan Media ReFourX"');
    expect(mainAct).not.toContain('"KLYX Media"');
    expect(mainAct).not.toContain('"Bagikan Media KLYX"');

    const lockActivity = fs.readFileSync(
      path.join(root, 'native/android/ReFourXLockscreenLyricsActivity.java'),
      'utf8'
    );
    expect(lockActivity).toContain('setShowWhenLocked(true)');

    const iosPlugin = fs.readFileSync(
      path.join(root, 'ios/App/App/KlyxAudioEnginePlugin.swift'),
      'utf8'
    );
    expect(iosPlugin).toContain('func updateLockscreenLyric');

    const ciWorkflow = fs.readFileSync(
      path.join(root, '.github/workflows/build-installers.yml'),
      'utf8'
    );
    expect(ciWorkflow).not.toContain('12.1.');
    expect(ciWorkflow).toContain('13.0.');
    expect(ciWorkflow).toContain('npm run build:brand');
  });
});
