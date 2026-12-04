import { describe, expect, it } from 'vitest';
import {
  formatMicPermissionError,
  jaroWinklerSimilarity,
  rankLyricCandidates,
  runThreeLayerListen,
  validateAudioSample,
} from '../listenEngine';
import {
  getIosStageLabel,
  isIosSafariOrStandalone,
  prioritizeIosPlayableTracks,
  shouldForceVisibleYouTubeIframe,
  shouldSuppressTimeoutForStage,
} from '../../player/iosPlayback';
import type { Track } from '../../types/music';

describe('Tahap 4: TAKT Listen 3-Layer Engine & iPhone Playback (F1, F2)', () => {
  it('F2: validates short and silent audio samples cleanly', () => {
    expect(validateAudioSample(0.8, -20).valid).toBe(false);
    expect(validateAudioSample(5.0, -58).valid).toBe(false);
    expect(validateAudioSample(5.0, -24).valid).toBe(true);
  });

  it('F2: ranks LRCLIB candidates with Jaro-Winkler and returns top 3', () => {
    expect(jaroWinklerSimilarity('hati-hati di jalan', 'hati-hati di jalan')).toBe(1);
    const ranked = rankLyricCandidates('ku kira kita akan bersama', [
      { trackName: 'Random Song', artistName: 'Other', plainLyrics: 'unrelated words here' },
      {
        trackName: 'Hati-Hati di Jalan',
        artistName: 'Tulus',
        plainLyrics: 'Perjalanan membawamu\nKu kira kita akan bersama\nBegitu banyak yang sama',
      },
      {
        trackName: 'Kita Bersama',
        artistName: 'Indie',
        plainLyrics: 'Kita akan bersama selalu',
      },
      {
        trackName: 'Bukan Bersama',
        artistName: 'Pop',
        plainLyrics: 'Mungkin bukan kita',
      },
    ]);

    expect(ranked.length).toBe(3);
    expect(ranked[0].title).toBe('Hati-Hati di Jalan');
    expect(ranked[0].score).toBeGreaterThan(ranked[1].score);
  });

  it('F2: runs three-layer pipeline with honest diagnostics and skips unconfigured AudD', async () => {
    const result = await runThreeLayerListen({
      transcript: 'ku kira kita akan bersama',
      capabilities: {
        acoustIdServerReady: false,
        auddServerReady: false,
        speechRecognitionAvailable: false,
        chromaprintWasmAvailable: false,
      },
      fetchLrclib: async () => [
        {
          trackName: 'Hati-Hati di Jalan',
          artistName: 'Tulus',
          plainLyrics: 'Ku kira kita akan bersama',
        },
      ],
    });

    expect(result.matched).toBe(true);
    expect(result.matchedMethod).toBe('speech-lrclib');
    expect(result.diagnostics.some((d) => d.layer === 'acoustid' && d.status === 'unavailable')).toBe(true);
    expect(result.diagnostics.some((d) => d.layer === 'speech-lrclib' && d.status === 'matched')).toBe(true);
    expect(result.diagnostics.some((d) => d.layer === 'audd')).toBe(false);
  });

  it('F2: handles microphone permission denied without crashing', () => {
    const err = new DOMException('Permission denied', 'NotAllowedError');
    const formatted = formatMicPermissionError(err);
    expect(formatted.permanentlyDenied).toBe(true);
    expect(formatted.message).toContain('Izin mikrofon ditolak');
  });

  it('F1: iPhone Safari forces visible YouTube IFrame, suppresses timeout while awaiting tap, and prioritizes direct sources', () => {
    expect(isIosSafariOrStandalone('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X)')).toBe(true);
    expect(isIosSafariOrStandalone('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe(false);
    expect(shouldForceVisibleYouTubeIframe(true, true)).toBe(true);
    expect(shouldForceVisibleYouTubeIframe(false, true)).toBe(false);
    expect(shouldSuppressTimeoutForStage('awaiting-tap')).toBe(true);
    expect(shouldSuppressTimeoutForStage('loading')).toBe(false);
    expect(getIosStageLabel('awaiting-tap')).toBe('Menunggu ketukan');

    const mockTracks: Track[] = [
      { id: 'yt-1', title: 'Song YT', artist: 'A', genre: 'Pop', duration: 200, artworkUrl: null, streamUrl: null, source: 'youtube', videoId: 'dQw4w9WgXcQ' },
      { id: 'aud-1', title: 'Song Audius', artist: 'A', genre: 'Pop', duration: 200, artworkUrl: null, source: 'audius', streamUrl: 'https://api.audius.co/v1/tracks/1/stream' },
    ];
    const sorted = prioritizeIosPlayableTracks(mockTracks, true);
    expect(sorted[0].source).toBe('audius');
  });
});
