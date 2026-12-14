import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { Track } from '../../types/music';
import {
  AESTHETIC_COLOR_GRADES,
  AESTHETIC_LYRIC_STYLES,
  analyzeRegionLuma,
  buildCanvasGradeFilter,
  computeAudioFadeCurve,
  computeSmartCropRect,
  computeSmartLegibilityScrim,
  createDefaultAestheticUserVideoConfig,
  getAestheticAspectDimensions,
  snapClipStartToNearestLyricLine,
  snapPositionToCenter,
} from '../studio/aestheticUserVideoEngine';
import {
  computeAvSyncFrameTimestampUs,
  estimateStudioExportStats,
  ObjectUrlRegistry,
  pickBestSocialExportMime,
  recordRecentStudioExport,
  resolveExportResolutionFallback,
  safeCloseMediaFrame,
  SOCIAL_READY_VIDEO_MIME_ORDER,
} from '../studio/webCodecsPipeline';
import {
  canRedoStudioHistory,
  canUndoStudioHistory,
  createStudioHistory,
  loadStudioDraft,
  pushStudioHistory,
  redoStudioHistory,
  saveStudioDraft,
  STUDIO_HISTORY_LIMIT,
  undoStudioHistory,
} from '../studio/studioDraftStore';
import {
  clampMultiSongPosterTracks,
  MULTI_SONG_POSTER_MAX_TRACKS,
  MULTI_SONG_POSTER_MIN_TRACKS,
  trackToPosterItem,
} from '../studio/multiSongPosterEngine';
import {
  AESTHETIC_USER_VIDEO_PRESET,
  EDITORIAL_STUDIO_PRESETS,
  VIRAL_EXTRA_TEMPLATES,
} from '../studioViralPresets';
import {
  EDITORIAL_QUOTE_TEMPLATES,
  LYRIC_CARD_EXTENDED_MAX_LINES,
  LYRIC_CARD_MAX_LINES,
  sanitizeLyricCardLines,
} from '../lyricQuoteCard';
import {
  buildBeatSyncAutoCutPlan,
  detectSpectralFluxPeaks,
} from '../../features/v9/studio/beatSyncAutoCut';
import {
  CAM_NATURAL_FILM_FILTERS,
  CAM_TIMER_OPTIONS,
  computeMicVuLevel,
  FACE_TRACKER_THROTTLE_MS,
  interpolateFacePose,
  stopAllCameraTracks,
} from '../cam/camProControls';

const makeTrack = (id: string, title: string, artist = 'ReFourX Artist'): Track => ({
  id,
  title,
  artist,
  album: 'Editorial Sessions',
  genre: 'Indie',
  duration: 210,
  artworkUrl: null,
  streamUrl: null,
  source: 'local',
});

describe('Sprint 4B — Aesthetic Video + Lirik, Smart Legibility Mask & Editorial Presets', () => {
  it('exposes Aesthetic Video + Lirik preset with 4 natural film grades and 5 editorial lyric styles', () => {
    expect(AESTHETIC_USER_VIDEO_PRESET.id).toBe('aesthetic-user-video');
    expect(AESTHETIC_USER_VIDEO_PRESET.label).toContain('Aesthetic Video');
    expect(EDITORIAL_STUDIO_PRESETS.length).toBeGreaterThanOrEqual(4);
    expect(VIRAL_EXTRA_TEMPLATES.length).toBe(10); // Backwards-compatible contract

    expect(AESTHETIC_COLOR_GRADES).toHaveLength(4);
    expect(AESTHETIC_LYRIC_STYLES).toHaveLength(5);

    const cfg = createDefaultAestheticUserVideoConfig();
    expect(cfg.aspect).toBe('9:16');
    expect(cfg.grade.muteOriginalAudio).toBe(true);
    expect(buildCanvasGradeFilter(cfg.grade)).toContain('contrast(');
  });

  it('computes Smart Crop accurately for 9:16, 4:5, 1:1, and 16:9', () => {
    // 16:9 landscape footage cropped into 9:16 vertical Reels
    const crop916 = computeSmartCropRect(1920, 1080, 1080, 1920);
    expect(crop916.sh).toBe(1080);
    expect(crop916.sw).toBeCloseTo(607.5, 1);
    expect(crop916.sx).toBeGreaterThan(600);

    expect(getAestheticAspectDimensions('4:5')).toEqual({ width: 1080, height: 1350 });
    expect(getAestheticAspectDimensions('1:1')).toEqual({ width: 1080, height: 1080 });
  });

  it('computes Smart Legibility Mask higher scrim opacity on bright frames than dark frames', () => {
    const brightRgba = new Uint8ClampedArray(8 * 8 * 4).fill(245);
    const darkRgba = new Uint8ClampedArray(8 * 8 * 4);
    for (let i = 0; i < darkRgba.length; i += 4) {
      darkRgba[i] = 14;
      darkRgba[i + 1] = 16;
      darkRgba[i + 2] = 18;
      darkRgba[i + 3] = 255;
    }

    const region = { x: 0, y: 0, width: 8, height: 8 };
    const brightLuma = analyzeRegionLuma(brightRgba, 8, 8, region);
    const darkLuma = analyzeRegionLuma(darkRgba, 8, 8, region);
    expect(brightLuma).toBeGreaterThan(0.85);
    expect(darkLuma).toBeLessThan(0.15);

    const brightScrim = computeSmartLegibilityScrim(brightLuma);
    const darkScrim = computeSmartLegibilityScrim(darkLuma);
    expect(brightScrim.scrimOpacity).toBeGreaterThan(darkScrim.scrimOpacity);
    expect(brightScrim.scrimOpacity).toBeGreaterThanOrEqual(0.5);
  });

  it('snaps lyric position to center and snaps clip start to nearest lyric line with fade curve', () => {
    const snapped = snapPositionToCenter(0.515, 0.49, 0.04);
    expect(snapped.posX).toBe(0.5);
    expect(snapped.posY).toBe(0.5);
    expect(snapped.snappedX).toBe(true);
    expect(snapped.snappedY).toBe(true);

    const nearest = snapClipStartToNearestLyricLine(32.4, [
      { time: 10.0, text: 'A' },
      { time: 24.5, text: 'B' },
      { time: 31.8, text: 'C' },
      { time: 45.2, text: 'D' },
    ]);
    expect(nearest).toBe(31.8);

    expect(computeAudioFadeCurve(0, 15, 1.0, 1.5)).toBe(0);
    expect(computeAudioFadeCurve(0.5, 15, 1.0, 1.5)).toBeGreaterThan(0.5);
    expect(computeAudioFadeCurve(7.5, 15, 1.0, 1.5)).toBe(1);
    expect(computeAudioFadeCurve(14.25, 15, 1.0, 1.5)).toBeGreaterThan(0.5);
  });
});

describe('Sprint 4B — Multi-Song Poster (1–5 Tracks) & Editorial Lyric Quote Cards', () => {
  it('enforces 1–5 unique tracks in Multi-Song Poster layout', () => {
    expect(MULTI_SONG_POSTER_MIN_TRACKS).toBe(1);
    expect(MULTI_SONG_POSTER_MAX_TRACKS).toBe(5);

    const items = [1, 2, 3, 4, 5, 6, 7].map((n) =>
      trackToPosterItem(makeTrack(`tr-${n}`, `Lagu ${n}`))
    );
    const withDuplicate = [items[0], items[0], ...items.slice(1)];
    const clamped = clampMultiSongPosterTracks(withDuplicate);
    expect(clamped).toHaveLength(5);
    expect(new Set(clamped.map((t) => t.id)).size).toBe(5);
  });

  it('supports 4 clean editorial quote card templates and 1–5 lyric lines while preserving default cap', () => {
    expect(EDITORIAL_QUOTE_TEMPLATES).toHaveLength(4);
    expect(LYRIC_CARD_MAX_LINES).toBe(4);
    expect(LYRIC_CARD_EXTENDED_MAX_LINES).toBe(5);

    const sixLines = ['Satu', 'Dua', 'Tiga', 'Empat', 'Lima', 'Enam'];
    expect(sanitizeLyricCardLines(sixLines)).toHaveLength(4);
    expect(sanitizeLyricCardLines(sixLines, 5)).toHaveLength(5);
  });
});

describe('Sprint 4B — Studio 20-Step Undo/Redo, Auto-Save, WebCodecs Safety & ObjectUrlRegistry', () => {
  it('maintains bounded 20-step Undo/Redo stack accurately', () => {
    expect(STUDIO_HISTORY_LIMIT).toBe(20);
    let stack = createStudioHistory({ step: 0 });
    expect(canUndoStudioHistory(stack)).toBe(false);
    expect(canRedoStudioHistory(stack)).toBe(false);

    for (let i = 1; i <= 25; i++) {
      stack = pushStudioHistory(stack, { step: i });
    }
    expect(stack.present.step).toBe(25);
    expect(stack.past.length).toBeLessThanOrEqual(STUDIO_HISTORY_LIMIT);
    expect(canUndoStudioHistory(stack)).toBe(true);

    stack = undoStudioHistory(stack);
    expect(stack.present.step).toBe(24);
    expect(canRedoStudioHistory(stack)).toBe(true);

    stack = redoStudioHistory(stack);
    expect(stack.present.step).toBe(25);
  });

  it('auto-saves and reloads Studio draft safely', async () => {
    await saveStudioDraft('test-track-draft', { gradeId: 'kodak-portra', intensity: 0.9 });
    const loaded = await loadStudioDraft<{ gradeId: string; intensity: number }>('test-track-draft');
    expect(loaded?.payload.gradeId).toBe('kodak-portra');
    expect(loaded?.payload.intensity).toBe(0.9);
  });

  it('closes WebCodecs frames safely, prioritizes MP4, enforces A/V sync guard, and revokes Object URLs', () => {
    const closeSpy = vi.fn();
    expect(safeCloseMediaFrame({ close: closeSpy })).toBe(true);
    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(safeCloseMediaFrame(null)).toBe(false);

    expect(SOCIAL_READY_VIDEO_MIME_ORDER[0]).toContain('video/mp4');
    expect(pickBestSocialExportMime((m: string) => m.startsWith('video/mp4'))).toContain('video/mp4');

    const lowMem = resolveExportResolutionFallback(1080, 1920, 60, 2, 2);
    expect(lowMem.fps).toBe(30);
    expect(lowMem.width).toBeLessThanOrEqual(720);

    const est = estimateStudioExportStats({
      width: 1080,
      height: 1920,
      fps: 30,
      durationSec: 30,
    });
    expect(est.estimatedMb).toBeGreaterThan(1);
    expect(est.estimatedSeconds).toBeGreaterThan(0);

    // >30s drift guard clamps gently within ±1 frame
    const nominalUs = 35_000_000;
    const syncedUs = computeAvSyncFrameTimestampUs(1050, 30, 35_250);
    expect(syncedUs).toBeGreaterThan(nominalUs);
    expect(syncedUs - nominalUs).toBeLessThanOrEqual(34_000);

    const recent = recordRecentStudioExport({
      title: 'Senja',
      artist: 'ReFourX',
      presetName: 'Aesthetic Video + Lirik',
      mimeType: 'video/mp4',
      sizeBytes: 12_400_000,
      durationSec: 20,
      aspect: '9:16',
    });
    expect(recent[0].presetName).toBe('Aesthetic Video + Lirik');

    // ObjectUrlRegistry MUST invoke URL.revokeObjectURL on revoke & revokeAll
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:refourx-test-1');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const registry = new ObjectUrlRegistry();
    const url = registry.create(new Blob(['hello']));
    expect(url).toBe('blob:refourx-test-1');
    expect(registry.activeCount).toBe(1);
    registry.revokeAll();
    expect(registry.activeCount).toBe(0);
    expect(revokeSpy).toHaveBeenCalledWith('blob:refourx-test-1');
    createSpy.mockRestore();
    revokeSpy.mockRestore();
  });
});

describe('Sprint 4B — Spectral Flux Beat-Sync, ReFourX Cam Pro & Frozen Invariants', () => {
  it('detects spectral flux peaks and scales cut sensitivity by subtle/medium/bold intensity', () => {
    const sr = 8000;
    const pcm = new Float32Array(sr * 4);
    for (let t = 0.5; t < 3.8; t += 0.8) {
      const start = Math.floor(t * sr);
      for (let j = 0; j < 240 && start + j < pcm.length; j++) {
        pcm[start + j] = Math.sin(j * 0.4) * 0.95;
      }
    }
    const peaks = detectSpectralFluxPeaks(pcm, sr, 4, 'bold');
    expect(peaks.length).toBeGreaterThanOrEqual(2);

    const planBold = buildBeatSyncAutoCutPlan({
      clipDurationSec: 12,
      sceneCount: 3,
      bpm: 120,
      pcmSamples: pcm,
      sampleRate: sr,
      intensity: 'bold',
    });
    const planSubtle = buildBeatSyncAutoCutPlan({
      clipDurationSec: 12,
      sceneCount: 3,
      bpm: 120,
      pcmSamples: pcm,
      sampleRate: sr,
      intensity: 'subtle',
    });
    expect(planBold.cutTimesSec.length).toBeGreaterThanOrEqual(planSubtle.cutTimesSec.length);
  });

  it('provides 6 natural film filters, 15fps->60fps face pose lerp, mic VU meter, and strict track stop', () => {
    expect(CAM_NATURAL_FILM_FILTERS).toHaveLength(6);
    expect(CAM_TIMER_OPTIONS).toEqual([0, 3, 5, 10]);
    expect(FACE_TRACKER_THROTTLE_MS).toBeGreaterThanOrEqual(60);

    const midPose = interpolateFacePose(
      { x: 0.4, y: 0.4, scale: 0.2, yawDeg: -10, pitchDeg: 0, rollDeg: -4 },
      { x: 0.6, y: 0.6, scale: 0.3, yawDeg: 10, pitchDeg: 6, rollDeg: 4 },
      0.5
    );
    expect(midPose.x).toBeCloseTo(0.5, 4);
    expect(midPose.yawDeg).toBeCloseTo(0, 4);

    // Silence (all 128 bytes) -> 0 VU; loud oscillation -> > 0.5 VU
    expect(computeMicVuLevel(new Uint8Array(64).fill(128))).toBe(0);
    const loud = new Uint8Array(64);
    for (let i = 0; i < loud.length; i++) loud[i] = i % 2 === 0 ? 220 : 36;
    expect(computeMicVuLevel(loud)).toBeGreaterThan(0.5);

    const stopA = vi.fn();
    const stopB = vi.fn();
    const fakeStream = {
      getTracks: () => [{ stop: stopA }, { stop: stopB }],
    } as unknown as MediaStream;
    expect(stopAllCameraTracks(fakeStream)).toBe(2);
    expect(stopA).toHaveBeenCalledTimes(1);
    expect(stopB).toHaveBeenCalledTimes(1);
  });

  it('preserves frozen UI & compatibility invariants (Beranda, X Siaga, STUDIO & AUDIO, takt appId)', () => {
    const navSrc = fs.readFileSync(path.resolve('src/components/FloatingTopBar.tsx'), 'utf8');
    const voiceSrc = fs.readFileSync(
      path.resolve('src/features/v10/voiceBot/VoiceOrbOverlay.tsx'),
      'utf8'
    );
    const capCfg = fs.readFileSync(path.resolve('capacitor.config.json'), 'utf8');
    expect(navSrc).toContain('Beranda');
    expect(navSrc.toLowerCase()).toContain('studio &amp; audio');
    expect(voiceSrc).toContain('Leo Siaga');
    expect(capCfg).toContain('id.my.ohternyatapedia.takt');
  });
});
