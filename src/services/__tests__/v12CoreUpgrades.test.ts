import { describe, expect, it } from 'vitest';
import pkg from '../../../package.json';
import { APP_VERSION } from '../../brand/brand';
import {
  computeIntroElapsedMs,
  INTRO_FAILSAFE_BUFFER_MS,
  INTRO_SKIP_UNLOCK_MS,
} from '../../brand/introState';
import { RESTORE_TIMEOUT_MS } from '../auth/authState';
import {
  classifyNativeGoogleAuthError,
  createGoogleOidcNoncePair,
} from '../auth/oauthManager';
import {
  deduplicateVoiceSearchResults,
} from '../../features/v10/voiceBot/searchDeduplicate';
import {
  getFestivalSceneConfig,
  shouldRenderFestivalLiveBackdrop,
} from '../../components/FestivalLiveBackdrop';
import {
  AUDIO_VIBE_PRESETS,
  applyAudioVibePresetToState,
  clampSmartCrossfadeSec,
  computeSleepFadeMultiplier,
  mapVibePresetToAndroidNative,
  SLEEP_GENTLE_FADE_SEC,
} from '../../player/audioVibeLab';
import { DEFAULT_DSP_PRO_STATE } from '../../player/dspPro';
import {
  buildLyricCardFilename,
  LYRIC_CARD_DIMENSIONS,
  LYRIC_CARD_WATERMARK,
  sanitizeLyricCardLines,
} from '../lyricQuoteCard';
import {
  computeBeatEnergyFromFrequencyData,
  shouldAnimateBeatVisuals,
} from '../../components/BeatReactiveVisuals';
import type { Track } from '../../types/music';

function makeTrack(partial: Partial<Track> & { id: string; title: string; artist: string }): Track {
  return {
    duration: 215,
    genre: 'Pop',
    artworkUrl: 'https://example.com/art.jpg',
    streamUrl: null,
    source: 'youtube',
    ...partial,
  };
}

describe('ReFourX v12 — Anti-Stuck Intro & Fast Auth Restore', () => {
  it('uses actual package.json version instead of hardcoded 7.0.0', () => {
    expect(APP_VERSION).toBe(pkg.version);
    expect(APP_VERSION).not.toBe('7.0.0');
  });

  it('unlocks tap-to-skip at 250ms and includes 250ms hard failsafe buffer', () => {
    expect(INTRO_SKIP_UNLOCK_MS).toBe(250);
    expect(INTRO_FAILSAFE_BUFFER_MS).toBe(250);
  });

  it('computes elapsed intro time using wall-clock max when rAF is throttled', () => {
    // Wall clock advanced 2600ms while rAF perf clock was frozen at 120ms
    const elapsed = computeIntroElapsedMs(10_000, 12_600, 500, 620);
    expect(elapsed).toBe(2600);
  });

  it('caps auth startup restore timeout at 2500ms', () => {
    expect(RESTORE_TIMEOUT_MS).toBe(2500);
  });
});

describe('ReFourX v12 — Native Android Google Sign-In (Credential Manager)', () => {
  it('generates URL-safe rawNonce and matching 64-char SHA-256 hex hashedNonce', async () => {
    const pair = await createGoogleOidcNoncePair();
    expect(pair.rawNonce.length).toBeGreaterThanOrEqual(32);
    expect(pair.rawNonce).not.toMatch(/[+/=]/);
    expect(pair.hashedNonceHex).toMatch(/^[0-9a-f]{64}$/);
  });

  it('classifies native cancellation distinctly from unavailable Play Services', () => {
    expect(classifyNativeGoogleAuthError({ code: 'CANCELLED', message: 'User cancelled' })).toBe(
      'cancelled'
    );
    expect(classifyNativeGoogleAuthError(new Error('Login dibatalkan pengguna'))).toBe('cancelled');
    expect(classifyNativeGoogleAuthError({ code: 'NO_CREDENTIAL' })).toBe('no_credential');
    expect(classifyNativeGoogleAuthError({ code: 'UNAVAILABLE' })).toBe('unavailable');
    expect(classifyNativeGoogleAuthError(new Error('Play Services missing'))).toBe('unavailable');
  });
});

describe('ReFourX v12 — Voice X Search Deduplication & Spam Filtering', () => {
  it('filters Indolirik, Boedak korporat, >10m compilations, and unsolicited covers/remixes', () => {
    const candidates: Track[] = [
      makeTrack({
        id: 'spam-1',
        title: 'Hati-Hati di Jalan (Lirik)',
        artist: 'Indolirik',
        duration: 230,
      }),
      makeTrack({
        id: 'spam-2',
        title: 'Kumpulan Lagu Galau Tulus Full Album 1 Jam',
        artist: 'Boedak korporat',
        duration: 3600,
      }),
      makeTrack({
        id: 'remix-1',
        title: 'Hati-Hati di Jalan (DJ Jedag Jedug Slowed Remix)',
        artist: 'DJ Channel',
        duration: 240,
      }),
      makeTrack({
        id: 'official-1',
        title: 'Hati-Hati di Jalan',
        artist: 'Tulus',
        duration: 242,
      }),
    ];

    const filtered = deduplicateVoiceSearchResults(candidates, {
      query: 'Hati-Hati di Jalan Tulus',
    });
    expect(filtered.length).toBeGreaterThanOrEqual(1);
    expect(filtered[0].id).toBe('official-1');
    expect(filtered.some((t) => t.id === 'spam-2')).toBe(false);
  });
});

describe('ReFourX v12 — Live Holiday Theme Backdrops', () => {
  it('defines live animations for all 7 holiday themes with 22-30s Santa Sleigh cycle for Christmas', () => {
    const christmas = getFestivalSceneConfig('christmas');
    expect(christmas.hasLiveAnimation).toBe(true);
    expect(christmas.heroCycleSec).toBeGreaterThanOrEqual(22);
    expect(christmas.heroCycleSec).toBeLessThanOrEqual(30);
    expect(christmas.elements).toContain('santa-sleigh-arc');

    for (const id of [
      'new-year',
      'islamic',
      'imlek',
      'independence-id',
      'nyepi-waisak',
      'birthday',
    ] as const) {
      const cfg = getFestivalSceneConfig(id);
      expect(cfg.hasLiveAnimation).toBe(true);
      expect(cfg.elements.length).toBeGreaterThan(0);
    }

    expect(getFestivalSceneConfig('none').hasLiveAnimation).toBe(false);
  });

  it('auto-pauses on toggle off, reduced motion, low battery unplugged, Extra Data Saver, or hidden tab', () => {
    expect(
      shouldRenderFestivalLiveBackdrop({
        themeId: 'christmas',
        liveAnimationsEnabled: true,
        reducedMotion: false,
        extraDataSaver: false,
        batteryLevel: 0.8,
        batteryCharging: false,
        documentHidden: false,
      })
    ).toBe(true);

    expect(
      shouldRenderFestivalLiveBackdrop({ themeId: 'christmas', liveAnimationsEnabled: false })
    ).toBe(false);
    expect(
      shouldRenderFestivalLiveBackdrop({ themeId: 'christmas', reducedMotion: true })
    ).toBe(false);
    expect(
      shouldRenderFestivalLiveBackdrop({ themeId: 'christmas', extraDataSaver: true })
    ).toBe(false);
    expect(
      shouldRenderFestivalLiveBackdrop({ themeId: 'christmas', documentHidden: true })
    ).toBe(false);
    expect(
      shouldRenderFestivalLiveBackdrop({
        themeId: 'christmas',
        batteryLevel: 0.15,
        batteryCharging: false,
      })
    ).toBe(false);
    // Low battery while plugged in keeps animation allowed
    expect(
      shouldRenderFestivalLiveBackdrop({
        themeId: 'christmas',
        batteryLevel: 0.15,
        batteryCharging: true,
      })
    ).toBe(true);
  });
});

describe('ReFourX v12 — Audio Vibe Lab, Smart Crossfade & 15s Sleep Fade-Out', () => {
  it('provides all 5 Audio Vibe Lab presets with exact DSP + Android native ExoPlayer mappings', () => {
    expect(AUDIO_VIBE_PRESETS.map((p) => p.id)).toEqual([
      'normal',
      'slowed-reverb',
      'nightcore',
      '8d-orbit',
      'concert-hall',
    ]);

    const slowed = applyAudioVibePresetToState(DEFAULT_DSP_PRO_STATE, 'slowed-reverb');
    expect(slowed.playbackRate).toBe(0.86);
    expect(slowed.preservePitch).toBe(false);
    expect(slowed.reverbMix).toBeGreaterThan(30);

    const nightcore = applyAudioVibePresetToState(DEFAULT_DSP_PRO_STATE, 'nightcore');
    expect(nightcore.playbackRate).toBe(1.18);
    expect(nightcore.preservePitch).toBe(false);

    const orbit8d = applyAudioVibePresetToState(DEFAULT_DSP_PRO_STATE, '8d-orbit');
    expect(orbit8d.eightDEnabled).toBe(true);
    expect(orbit8d.spatialWidth).toBeGreaterThanOrEqual(80);

    const hall = applyAudioVibePresetToState(DEFAULT_DSP_PRO_STATE, 'concert-hall');
    expect(hall.reverbRoom).toBe('hall');
    expect(hall.reverbMix).toBeGreaterThanOrEqual(50);

    const nativeSlowed = mapVibePresetToAndroidNative('slowed-reverb');
    expect(nativeSlowed.rate).toBe(0.86);
    expect(nativeSlowed.bands5).toHaveLength(5);
    expect(nativeSlowed.nativeNote).toMatch(/ExoPlayer/i);
  });

  it('clamps Smart Crossfade to 0..12s and computes smooth 15s Sleep Timer fade-out curve', () => {
    expect(clampSmartCrossfadeSec(-4)).toBe(0);
    expect(clampSmartCrossfadeSec(6.4)).toBe(6);
    expect(clampSmartCrossfadeSec(25)).toBe(12);

    expect(SLEEP_GENTLE_FADE_SEC).toBe(15);
    expect(computeSleepFadeMultiplier(20)).toBe(1);
    expect(computeSleepFadeMultiplier(15)).toBe(1);
    expect(computeSleepFadeMultiplier(7.5)).toBeCloseTo(0.5, 2);
    expect(computeSleepFadeMultiplier(0)).toBe(0);
  });
});

describe('ReFourX v12 — Multi-Ratio Lyric Quote Card & Beat-Reactive Visuals', () => {
  it('supports 9:16 Story, 1:1 Square, and 4:5 Feed dimensions with ReFourX watermark and 1-4 line clamping', () => {
    expect(LYRIC_CARD_DIMENSIONS['9:16']).toMatchObject({ width: 1080, height: 1920 });
    expect(LYRIC_CARD_DIMENSIONS['1:1']).toMatchObject({ width: 1080, height: 1080 });
    expect(LYRIC_CARD_DIMENSIONS['4:5']).toMatchObject({ width: 1080, height: 1350 });
    expect(LYRIC_CARD_WATERMARK).toBe('ReFourX');

    const lines = sanitizeLyricCardLines(['Baris 1', '  Baris 2  ', '', 'Baris 3', 'Baris 4', 'Baris 5']);
    expect(lines).toEqual(['Baris 1', 'Baris 2', 'Baris 3', 'Baris 4']);

    expect(buildLyricCardFilename({ title: 'Monokrom' }, '9:16')).toBe(
      'refourx-kartu-lirik-monokrom-9x16.png'
    );
  });

  it('pauses beat-reactive visuals when paused, hidden, reduced motion, or data saver is active', () => {
    expect(shouldAnimateBeatVisuals({ isPlaying: true })).toBe(true);
    expect(shouldAnimateBeatVisuals({ isPlaying: false })).toBe(false);
    expect(shouldAnimateBeatVisuals({ isPlaying: true, reducedMotion: true })).toBe(false);
    expect(shouldAnimateBeatVisuals({ isPlaying: true, extraDataSaver: true })).toBe(false);
    expect(shouldAnimateBeatVisuals({ isPlaying: true, documentHidden: true })).toBe(false);

    const energy = computeBeatEnergyFromFrequencyData(new Uint8Array(64).fill(180));
    expect(energy.bass).toBeGreaterThan(0.6);
    expect(energy.bars).toHaveLength(5);
    expect(energy.bars.every((b) => b >= 0.18 && b <= 1)).toBe(true);
  });
});
