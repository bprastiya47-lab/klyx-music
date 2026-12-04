import { describe, expect, it } from 'vitest';
import { deduplicateQueue, replaceUpcomingQueue } from '../../player/queueController';
import type { LyricsCandidate, Track } from '../../types/music';
import { normalizeLyricsQuery, scoreLrclibCandidate } from '../../utils/colorAndLyrics';
import { analyzeTrackPsychology, normalizeTrackMetadata } from '../../utils/musicPsychology';
import {
  isCompilationOrSpamTrack,
  isSameSongDuplicate,
  rankSmartQueueCandidates,
  scoreSmartQueueCandidate,
} from '../musicEngine';

function makeTrack(overrides: Partial<Track> & { id: string; title: string; artist: string }): Track {
  return {
    genre: 'Pop',
    duration: 245,
    artworkUrl: null,
    streamUrl: null,
    source: 'youtube',
    ...overrides,
  };
}

describe('v5.4 Smart Seed-Matched Queue & 3-Layer LRCLIB Lyrics Engine', () => {
  it('normalizes noisy YouTube titles like "LYODRA - Pesan Terakhir - Mario G. Klau Official" cleanly', () => {
    const q1 = normalizeLyricsQuery(
      'LYODRA - Pesan Terakhir - Mario G. Klau Official',
      'Mario G. Klau Official'
    );
    expect(q1.cleanArtist).toBe('LYODRA');
    expect(q1.cleanTitle).toBe('Pesan Terakhir');

    const q2 = normalizeLyricsQuery(
      'Hindia - Evaluasi (Official Music Video) [4K HD]',
      'Sun Eater Official'
    );
    expect(q2.cleanArtist).toBe('Hindia');
    expect(q2.cleanTitle).toBe('Evaluasi');

    const q3 = normalizeLyricsQuery(
      'Tulus - Hati-Hati di Jalan | Official Lyric Video',
      'Tulus - Topic'
    );
    expect(q3.cleanArtist).toBe('Tulus');
    expect(q3.cleanTitle).toBe('Hati-Hati di Jalan');

    const norm = normalizeTrackMetadata('Pesan Terakhir (Sped Up + Reverb)', 'Lyodra Official');
    expect(norm.canonicalKey).toBe('pesan terakhir');
  });

  it('rejects same-song covers/remixes/sped-up duplicates and long compilation videos (>10 min)', () => {
    expect(isSameSongDuplicate('LYODRA - Pesan Terakhir', 'Pesan Terakhir - Acoustic Cover')).toBe(
      true
    );
    expect(isSameSongDuplicate('Pesan Terakhir', 'Pesan Terakhir (Sped Up Remix)')).toBe(true);
    expect(isSameSongDuplicate('Pesan Terakhir', 'Pesan Terakhir (Slowed + Reverb) Lirik')).toBe(
      true
    );
    expect(isSameSongDuplicate('Pesan Terakhir', 'Sial')).toBe(false);

    expect(
      isCompilationOrSpamTrack(
        makeTrack({ id: 'long-1', title: 'Lagu Galau Indonesia', artist: 'Mix', duration: 3600 })
      )
    ).toBe(true);
    expect(
      isCompilationOrSpamTrack(
        makeTrack({
          id: 'comp-1',
          title: 'Full Album Pop Indonesia Nonstop 1 Jam No Iklan',
          artist: 'Channel',
          duration: 320,
        })
      )
    ).toBe(true);
    expect(
      isCompilationOrSpamTrack(
        makeTrack({ id: 'ok-1', title: 'Sial', artist: 'Mahalini', duration: 243 })
      )
    ).toBe(false);
  });

  it('ranks Smart Queue by language/mood/BPM similarity and caps max 2 tracks per artist', () => {
    const seed = makeTrack({
      id: 'seed-lyodra',
      title: 'LYODRA - Pesan Terakhir - Mario G. Klau Official',
      artist: 'Mario G. Klau Official',
      genre: 'Pop Indonesia',
      bpm: 78,
      duration: 262,
    });

    const psych = analyzeTrackPsychology(seed);
    expect(psych.languageProfile).toBe('id');
    expect(psych.cleanArtist).toBe('LYODRA');
    expect(psych.cleanTitle).toBe('Pesan Terakhir');

    const candidates: Track[] = [
      // Duplicate cover & sped up of seed -> MUST BE REJECTED
      makeTrack({
        id: 'dup-1',
        title: 'Pesan Terakhir (Cover Akustik)',
        artist: 'Cover Channel',
        bpm: 78,
      }),
      makeTrack({
        id: 'dup-2',
        title: 'Pesan Terakhir - Sped Up Version',
        artist: 'SpeedUp',
        bpm: 95,
      }),
      // Long compilation -> MUST BE REJECTED
      makeTrack({
        id: 'spam-1',
        title: 'Full Album Galau Indonesia 1 Jam Nonstop',
        artist: 'Playlist ID',
        duration: 3720,
      }),
      // Strong Indonesian ballad matches (Mahalini x3 -> max 2 allowed)
      makeTrack({
        id: 'id-1',
        title: 'Sial',
        artist: 'Mahalini',
        genre: 'Pop Indonesia',
        bpm: 80,
      }),
      makeTrack({
        id: 'id-2',
        title: 'Melawan Restu',
        artist: 'Mahalini',
        genre: 'Pop Indonesia',
        bpm: 76,
      }),
      makeTrack({
        id: 'id-3',
        title: 'Sisa Rasa',
        artist: 'Mahalini',
        genre: 'Pop Indonesia',
        bpm: 74,
      }),
      makeTrack({
        id: 'id-4',
        title: 'Usai',
        artist: 'Tiara Andini',
        genre: 'Pop Indonesia',
        bpm: 82,
      }),
      // Unrelated high-BPM Phonk track -> should score much lower
      makeTrack({
        id: 'phonk-1',
        title: 'METAMORPHOSIS',
        artist: 'INTERWORLD',
        genre: 'Phonk',
        bpm: 138,
      }),
    ];

    expect(scoreSmartQueueCandidate(seed, candidates[3])).toBeGreaterThan(
      scoreSmartQueueCandidate(seed, candidates[7])
    );

    const ranked = rankSmartQueueCandidates(seed, candidates, [], [], 10);
    const ids = ranked.map((t) => t.id);

    // Duplicates & spam strictly excluded
    expect(ids).not.toContain('dup-1');
    expect(ids).not.toContain('dup-2');
    expect(ids).not.toContain('spam-1');

    // Max 2 tracks from Mahalini
    const mahaliniCount = ranked.filter((t) => t.artist === 'Mahalini').length;
    expect(mahaliniCount).toBe(2);

    // Indonesian ballads ranked ahead of Phonk
    expect(ids.indexOf('id-1')).toBeLessThan(ids.indexOf('phonk-1'));
    expect(ids.indexOf('id-4')).toBeLessThan(ids.indexOf('phonk-1'));
  });

  it('deduplicates and replaces upcoming queue while preserving active track', () => {
    const t1 = makeTrack({ id: '1', title: 'Pesan Terakhir', artist: 'Lyodra' });
    const t2 = makeTrack({ id: '2', title: 'Sial', artist: 'Mahalini' });
    const t2Dup = makeTrack({ id: '3', title: 'Sial (Cover Lirik)', artist: 'Random' });
    const t4 = makeTrack({ id: '4', title: 'Usai', artist: 'Tiara Andini' });

    const dedup = deduplicateQueue({ items: [t1, t2, t2Dup, t4], currentIndex: 0 });
    expect(dedup.removedCount).toBe(1);
    expect(dedup.next.items.map((t) => t.id)).toEqual(['1', '2', '4']);

    const replaced = replaceUpcomingQueue({ items: [t1, t2], currentIndex: 0 }, [t4]);
    expect(replaced.items.map((t) => t.id)).toEqual(['1', '4']);
    expect(replaced.currentIndex).toBe(0);
  });

  it('scores LRCLIB candidates preferring syncedLyrics and close duration (±15s)', () => {
    const syncedClose: LyricsCandidate = {
      id: 101,
      trackName: 'Pesan Terakhir',
      artistName: 'Lyodra',
      duration: 260,
      syncedLyrics: '[00:12.00] Telah kucoba terus bertahan\n[00:18.00] Tentang cinta yang ku rasa',
      plainLyrics: 'Telah kucoba terus bertahan',
      sourceLayer: 2,
    };
    const plainFar: LyricsCandidate = {
      id: 102,
      trackName: 'Pesan Terakhir',
      artistName: 'Lyodra',
      duration: 340,
      syncedLyrics: null,
      plainLyrics: 'Telah kucoba terus bertahan',
      sourceLayer: 3,
    };

    expect(scoreLrclibCandidate(syncedClose, 'Pesan Terakhir', 'Lyodra', 262)).toBeGreaterThan(
      scoreLrclibCandidate(plainFar, 'Pesan Terakhir', 'Lyodra', 262)
    );
  });
});
