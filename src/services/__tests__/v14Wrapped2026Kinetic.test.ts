import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeWrappedStats2026,
  DEFAULT_WRAPPED_STATS_2026,
  resolveAutoWrappedModel,
  WRAPPED_VISUAL_MODELS,
} from '../../utils/wrappedStats';
import { WRAPPED_UPDATED_EVENT, type ListenEvent } from '../wrappedStore';
import type { Track } from '../../types/music';

const ROOT = path.resolve(__dirname, '../../..');

describe('ReFourX Wrapped 2026 — Kinetic 5-Slide Deck & Dynamic Statistics', () => {
  it('returns rich valid 2026 fallback stats when listening history is empty', () => {
    const stats = computeWrappedStats2026([], []);
    expect(stats.totalMinutes).toBe(42810);
    expect(stats.percentile).toBe('Top 1%');
    expect(stats.streakDays).toBe(48);
    expect(stats.peakHour).toBe('23:00 (Larut Malam)');
    expect(stats.topArtists.length).toBe(5);
    expect(stats.topArtists[0]?.name).toBe('DJ NEGORO');
    expect(stats.topArtists[0]?.plays).toBe(314);
    expect(stats.topTracks.length).toBe(5);
    expect(stats.topTracks[0]?.title).toBe('Kenangan Lagu');
    expect(stats.topGenre).toBe('Indie Folk & Pop Nusantara');
    expect(stats.genreDistribution.reduce((acc, g) => acc + g.percent, 0)).toBe(100);
    expect(stats.moodProfile.title).toBe('MIDNIGHT INDUSTRIAL');
    expect(stats.sonicPersona.badge).toBe('PENJELAJAH LARUT');
    expect(stats.sonicPersona.title).toBe('The Night Voyager');
    expect(stats).toEqual(DEFAULT_WRAPPED_STATS_2026);
  });

  it('dynamically computes real Wrapped 2026 metrics from localStorage events with zero provider leaks', () => {
    const baseTime = new Date('2026-10-12T23:15:00').getTime();
    const events: ListenEvent[] = [
      {
        id: 'ev-1',
        trackId: 'tr-1',
        title: 'Evaluasi',
        artist: 'Hindia',
        genre: 'YouTube Audio',
        mood: 'Galau',
        playedMs: 210_000,
        durationMs: 210_000,
        timestamp: baseTime,
      },
      {
        id: 'ev-2',
        trackId: 'tr-1',
        title: 'Evaluasi',
        artist: 'Hindia',
        genre: 'Piped',
        mood: 'Galau',
        playedMs: 210_000,
        durationMs: 210_000,
        timestamp: baseTime - 86_400_000,
      },
      {
        id: 'ev-3',
        trackId: 'tr-2',
        title: 'Hati-Hati di Jalan',
        artist: 'Tulus',
        genre: 'Indo Pop',
        mood: 'Santai',
        playedMs: 240_000,
        durationMs: 240_000,
        timestamp: baseTime - 2 * 86_400_000,
      },
      {
        id: 'ev-4',
        trackId: 'tr-3',
        title: 'Secukupnya',
        artist: 'Hindia',
        genre: 'Indie Folk',
        mood: 'Fokus',
        playedMs: 220_000,
        durationMs: 220_000,
        timestamp: baseTime - 3 * 86_400_000,
      },
    ];

    const recentTracks: Track[] = [
      {
        id: 'tr-1',
        title: 'Evaluasi',
        artist: 'Hindia',
        album: 'Menari Dengan Bayangan',
        duration: 210,
        artworkUrl: 'https://example.com/hindia.jpg',
        streamUrl: 'https://example.com/hindia.mp3',
        source: 'youtube',
        genre: 'Indie Pop',
      },
    ];

    const stats = computeWrappedStats2026(events, recentTracks);
    expect(stats.totalMinutes).toBeGreaterThanOrEqual(14);
    expect(stats.streakDays).toBeGreaterThanOrEqual(4);
    expect(stats.peakHour).toContain('23:00');
    expect(stats.topArtists[0]?.name).toBe('Hindia');
    expect(stats.topArtists[0]?.plays).toBe(3);
    expect(stats.topTracks[0]?.title).toBe('Evaluasi');
    expect(stats.topTracks[0]?.coverUrl).toBe('https://example.com/hindia.jpg');

    const moodSum =
      stats.moodProfile.scores.fokus +
      stats.moodProfile.scores.santai +
      stats.moodProfile.scores.galau +
      stats.moodProfile.scores.energi;
    expect(moodSum).toBe(100);

    for (const g of stats.genreDistribution) {
      expect(g.name).not.toMatch(/youtube|piped|invidious|unknown/i);
    }
  });

  it('uses exact 5-slide ReFourX Wrapped 2026 color blocking and kinetic Framer Motion primitives', () => {
    const deckSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/wrapped/Wrapped2026KineticDeck.tsx'),
      'utf8'
    );
    expect(deckSrc).toContain('#C4F135');
    expect(deckSrc).toContain('#F3F2EC');
    expect(deckSrc).toContain('#0B0F0C');
    expect(deckSrc).toContain('#FF4F17');
    expect(deckSrc).toContain('#0F2418');
    expect(deckSrc).toContain("from 'motion/react'");
    expect(deckSrc).toContain('rfx-riso-grain');
    expect(deckSrc).toContain('rfx-vinyl-spin');

    const modalSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/WrappedStoryModal.tsx'),
      'utf8'
    );
    expect(modalSrc).toContain('Wrapped2026KineticDeck');
    expect(modalSrc).toContain('computeWrappedStats2026');
    expect(modalSrc).toContain('renderWrapped2026PosterCard916');
    expect(modalSrc).toContain('WRAPPED_UPDATED_EVENT');
  });

  it('syncs immediately from even 1 real play or recentTracks without falling back to sample data, and provides 4 auto-selected visual models', () => {
    const singleTrack: Track[] = [
      {
        id: 't-tulus',
        title: 'Hati-Hati di Jalan',
        artist: 'Tulus',
        album: 'Manusia',
        duration: 262,
        artworkUrl: 'https://example.com/tulus.jpg',
        streamUrl: 'https://example.com/tulus.mp3',
        source: 'youtube',
        genre: 'Indo Pop',
      },
    ];

    // Even with zero recorded 30s events, recentTracks are immediately reflected (no fake DJ NEGORO)
    const fromRecent = computeWrappedStats2026([], singleTrack);
    expect(fromRecent.isSampleFallback).toBe(false);
    expect(fromRecent.sourceLabel).toBe('recent-tracks');
    expect(fromRecent.topTracks[0]?.title).toBe('Hati-Hati di Jalan');
    expect(fromRecent.topArtists[0]?.name).toBe('Tulus');
    expect(fromRecent.totalMinutes).toBe(4);

    // Even 1 qualifying play (e.g. 5 minutes) syncs 1:1 with Statistik & Profil
    const oneEvent: ListenEvent[] = [
      {
        id: 'ev-one',
        trackId: 't-tulus',
        title: 'Hati-Hati di Jalan',
        artist: 'Tulus',
        genre: 'Indo Pop',
        mood: 'Galau',
        playedMs: 300_000,
        durationMs: 262_000,
        timestamp: new Date('2026-12-20T21:10:00').getTime(),
      },
    ];
    const fromOnePlay = computeWrappedStats2026(oneEvent, singleTrack);
    expect(fromOnePlay.isSampleFallback).toBe(false);
    expect(fromOnePlay.sourceLabel).toBe('live-events');
    expect(fromOnePlay.totalMinutes).toBe(5);
    expect(fromOnePlay.totalPlays).toBe(1);
    expect(fromOnePlay.topTracks[0]?.title).toBe('Hati-Hati di Jalan');

    // 4 distinct visual models + automatic mood-based selection
    expect(WRAPPED_VISUAL_MODELS.length).toBe(4);
    expect(resolveAutoWrappedModel('energi', 14)).toBe('cyber-vinyl');
    expect(resolveAutoWrappedModel('galau', 20)).toBe('editorial-zine');
    expect(resolveAutoWrappedModel('santai', 11)).toBe('aurora-aura');
    expect(resolveAutoWrappedModel('fokus', 23)).toBe('kinetic-swiss');
    expect(WRAPPED_UPDATED_EVENT).toBe('rfx-wrapped-updated');
  });
});
