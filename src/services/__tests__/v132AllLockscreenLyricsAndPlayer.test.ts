import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { updateMediaSessionLyricLine } from '../../lib/mediaLifecycle';
import type { Track } from '../../types/music';

const require = createRequire(import.meta.url);
const mprisLinux = require('../../../electron/modules/mprisLinux.cjs') as {
  buildMprisNowPlayingPayload: (snapshot: Record<string, unknown>) => {
    title: string;
    artist: string;
    album: string;
    mprisMetadata: Record<string, unknown>;
  };
};

function makeTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: 'rfx-lockscreen-1',
    videoId: 'vid-ls-1',
    title: 'Bertaut (Official Music Video)',
    artist: 'Nadin Amizah - Topic',
    album: 'Selamat Ulang Tahun',
    genre: 'Indie',
    duration: 315,
    artworkUrl: 'https://i.ytimg.com/vi/abc/hqdefault.jpg',
    streamUrl: null,
    source: 'youtube',
    ...overrides,
  };
}

describe('ReFourX v13.2 — All-Platform Lockscreen Synced Lyrics & Media Player', () => {
  let activeMeta: { title: string; artist: string; album: string; artwork: unknown[] } | null = null;

  beforeEach(() => {
    activeMeta = null;
    class MockMediaMetadata {
      title: string;
      artist: string;
      album: string;
      artwork: unknown[];
      constructor(init: { title: string; artist: string; album: string; artwork: unknown[] }) {
        this.title = init.title;
        this.artist = init.artist;
        this.album = init.album;
        this.artwork = init.artwork;
      }
    }
    vi.stubGlobal('MediaMetadata', MockMediaMetadata);
    Object.defineProperty(navigator, 'mediaSession', {
      configurable: true,
      value: {
        get metadata() {
          return activeMeta;
        },
        set metadata(val) {
          activeMeta = val;
        },
        setActionHandler: vi.fn(),
        setPositionState: vi.fn(),
        playbackState: 'playing',
      },
    });
  });

  it('surfaces live lyric line in BOTH artist and album for Windows SMTC, macOS, iOS Safari, and PWA lockscreens', () => {
    const track = makeTrack();
    const updated = updateMediaSessionLyricLine(
      track,
      'Bun hidup berjalan seperti bajingan',
      null,
      { enabled: true }
    );
    expect(updated).toBe(true);
    expect(activeMeta?.title).toBe('Bertaut');
    expect(activeMeta?.artist).toBe('♪ Bun hidup berjalan seperti bajingan • Nadin Amizah');
    expect(activeMeta?.album).toBe('♪ Bun hidup berjalan seperti bajingan');

    // Disabling lockscreen lyrics cleanly restores original artist & album
    const restored = updateMediaSessionLyricLine(
      track,
      'Bun hidup berjalan seperti bajingan',
      null,
      { enabled: false }
    );
    expect(restored).toBe(true);
    expect(activeMeta?.artist).toBe('Nadin Amizah');
    expect(activeMeta?.album).toBe('Selamat Ulang Tahun');
  });

  it('surfaces live lyric in Linux MPRIS2 xesam:artist and xesam:album while preserving clean artist when idle', () => {
    const withLyric = mprisLinux.buildMprisNowPlayingPayload({
      trackId: 'rfx-1',
      title: 'Bertaut',
      artist: 'Nadin Amizah',
      album: 'Selamat Ulang Tahun',
      isPlaying: true,
      activeLyricLine: 'Seperti landak yang tak punya teman',
    });
    expect(withLyric.mprisMetadata['xesam:album']).toBe('♪ Seperti landak yang tak punya teman');
    expect(withLyric.mprisMetadata['xesam:artist']).toEqual([
      '♪ Seperti landak yang tak punya teman • Nadin Amizah',
    ]);

    const noLyric = mprisLinux.buildMprisNowPlayingPayload({
      trackId: 'rfx-1',
      title: 'Bertaut',
      artist: 'Nadin Amizah',
      album: 'Selamat Ulang Tahun',
      isPlaying: true,
      activeLyricLine: '',
    });
    expect(noLyric.mprisMetadata['xesam:artist']).toEqual(['Nadin Amizah']);
    expect(noLyric.mprisMetadata['xesam:album']).toBe('Selamat Ulang Tahun');
  });

  it('keeps Android Media3, full lockscreen overlay, iOS Swift, and Electron tray lockscreen controls synced', () => {
    const root = process.cwd();

    const playbackSvc = fs.readFileSync(
      path.join(root, 'native/android/TaktPlaybackService.java'),
      'utf8'
    );
    expect(playbackSvc).toContain('.setArtist(formattedArtist)');
    expect(playbackSvc).toContain('.setAlbumTitle(formattedAlbum)');
    expect(playbackSvc).toContain('.setSubtitle(');
    expect(playbackSvc).toContain('.setDescription(');
    expect(playbackSvc).not.toContain('.setDisplaySubtitle(');
    expect(playbackSvc).toContain('public void seekToPositionMs(long positionMs)');
    expect(playbackSvc).toContain('public void seekByDeltaMs(long deltaMs)');

    const lockActivity = fs.readFileSync(
      path.join(root, 'native/android/ReFourXLockscreenLyricsActivity.java'),
      'utf8'
    );
    expect(lockActivity).toContain('SeekBar');
    expect(lockActivity).toContain('seekToPositionMs(');
    expect(lockActivity).toContain('seekByDeltaMs(');
    expect(lockActivity).toContain('Mundur 10 detik');
    expect(lockActivity).toContain('Maju 10 detik');

    const iosSwift = fs.readFileSync(
      path.join(root, 'ios/App/App/KlyxAudioEnginePlugin.swift'),
      'utf8'
    );
    expect(iosSwift).toContain('MPMediaItemPropertyArtist: formattedArtist');
    expect(iosSwift).toContain('center.skipBackwardCommand.isEnabled = true');
    expect(iosSwift).toContain('center.skipForwardCommand.isEnabled = true');

    const appTsx = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
    expect(appTsx).not.toContain('Ketuk Putar atau panggil Bot X');
    expect(appTsx).toContain('Ketuk Putar atau panggil Leo');

    const trayCjs = fs.readFileSync(
      path.join(root, 'electron/modules/trayAndShortcuts.cjs'),
      'utf8'
    );
    expect(trayCjs).toContain('Panggil Asisten Leo');
    expect(trayCjs).not.toContain('Panggil Asisten X');

    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as {
      version: string;
    };
    expect(pkg.version).toBe('15.0.0');
  });
});
