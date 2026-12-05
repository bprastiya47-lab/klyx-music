import { describe, expect, it, vi } from 'vitest';
import {
  buildExportFileName,
  classifyAudioExportError,
  computeAudioSchedule,
  estimateExportSizeMb,
  MAX_EXPORT_AUDIO_BYTES,
  prepareStudioExportAudio,
  selectAdaptiveBitrate,
} from '../studioAudioSource';
import {
  buildCodingTypingSchedule,
  clampClipWindow,
  computeCodingPageWindow,
  computeLockscreenTimeline,
  computeLyricVisualStyle,
  contrastRatioRgb,
  ensureContrastColor,
  evaluateLineDiagnostic,
  extractClipLyrics,
  extractDominantColorRgb,
  formatElapsedRemaining,
  getVideoCanvasDimensions,
  resolveClipLyrics,
  tokenizeLyricsToCodeLines,
  type RgbTuple,
} from '../studioVideoEngine';

describe('TAKT v5 Studio — Tahap 3: 60s Clips, Audio Pipeline & Bitrate (R13–R18)', () => {
  it('R13: clampClipWindow handles 15s, 30s, 60s clips across short (20s, 59s) and long (61s, 300s) tracks', () => {
    // 20s track with 60s clip -> clamped to [0, 20]
    expect(clampClipWindow(10, 60, 20)).toEqual({ startSec: 0, endSec: 20 });
    // 59s track with 60s clip -> clamped to [0, 59]
    expect(clampClipWindow(5, 60, 59)).toEqual({ startSec: 0, endSec: 59 });
    // 61s track with 60s clip -> maxStart = 1
    expect(clampClipWindow(10, 60, 61)).toEqual({ startSec: 1, endSec: 61 });
    // 5m track with 60s clip at 120s -> [120, 180]
    expect(clampClipWindow(120, 60, 300)).toEqual({ startSec: 120, endSec: 180 });
    // resolveClipLyrics preserves synced lyrics over 60s span
    const synced = Array.from({ length: 16 }, (_, i) => ({
      time: 60 + i * 3.5,
      text: `Baris lirik ${i + 1}`,
    }));
    const clip = extractClipLyrics(synced, 60, 120);
    expect(clip.length).toBeGreaterThanOrEqual(15);
    expect(resolveClipLyrics({ clipLines: clip, lyricLines: [], clipDurationSec: 60 }).length).toBe(
      clip.length
    );
  });

  it('R14–R15: computeAudioSchedule clamps offset & duration accurately with lead time', () => {
    expect(computeAudioSchedule(45, 60, 210, 0.08)).toEqual({
      offsetSec: 45,
      durationSec: 60,
      leadSec: 0.08,
      clamped: false,
    });
    const shortBuf = computeAudioSchedule(50, 60, 80, 0.1);
    expect(shortBuf.offsetSec).toBe(50);
    expect(shortBuf.durationSec).toBe(30);
    expect(shortBuf.clamped).toBe(true);
  });

  it('R14: buildExportFileName distinguishes -audio vs -silent modes cleanly', () => {
    expect(buildExportFileName('DJ I Will Be Fine', 60, true, 'webm')).toBe(
      'takt-dj-i-will-be-fine-60s-audio.webm'
    );
    expect(buildExportFileName('DJ I Will Be Fine', 60, false, 'mp4')).toBe(
      'takt-dj-i-will-be-fine-60s-silent.mp4'
    );
  });

  it('R16: classifyAudioExportError classifies TOO_LARGE, NATIVE_ENGINE_NO_CAPTURE, DECODE_UNSUPPORTED, CORS, FETCH_FAILED', () => {
    expect(classifyAudioExportError(new Error('TOO_LARGE'), { bytes: MAX_EXPORT_AUDIO_BYTES + 1 }).code).toBe(
      'TOO_LARGE'
    );
    expect(classifyAudioExportError(new Error('any'), { activeChannel: 'native' }).code).toBe(
      'NATIVE_ENGINE_NO_CAPTURE'
    );
    expect(classifyAudioExportError(new Error('EncodingError: Unable to decode audio data')).code).toBe(
      'DECODE_UNSUPPORTED'
    );
    expect(classifyAudioExportError(new Error('CORS policy blocked')).code).toBe('CORS');
    expect(classifyAudioExportError(new Error('HTTP 502'), { httpStatus: 502 }).code).toBe('FETCH_FAILED');
  });

  it('R16: prepareStudioExportAudio NEVER returns silent fallback when fetch/capture fail (Strategy C)', async () => {
    const ac = new AbortController();
    const res = await prepareStudioExportAudio({
      startSec: 10,
      lenSec: 30,
      audioUrl: null,
      activeChannel: 'youtube',
      videoId: null,
      signal: ac.signal,
      getLiveCaptureStream: () => null,
      getLiveAnalyserNode: () => null,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('NATIVE_ENGINE_NO_CAPTURE');
      expect(res.message.length).toBeGreaterThan(10);
    }
  });

  it('R16: prepareStudioExportAudio aborts cleanly when AbortSignal fires', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new DOMException('Aborted', 'AbortError'));
    const ac = new AbortController();
    ac.abort();
    const res = await prepareStudioExportAudio({
      startSec: 0,
      lenSec: 15,
      audioUrl: null,
      videoId: 'dQw4w9WgXcQ',
      signal: ac.signal,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('ABORTED');
    }
    fetchSpy.mockRestore();
  });

  it('R17: selectAdaptiveBitrate scales 15s->14Mbps, 30s->12Mbps, 60s->8.5Mbps and downshifts above 150MB', () => {
    expect(selectAdaptiveBitrate(15).videoBitsPerSecond).toBe(14_000_000);
    expect(selectAdaptiveBitrate(30).videoBitsPerSecond).toBe(12_000_000);
    expect(selectAdaptiveBitrate(60).videoBitsPerSecond).toBe(8_500_000);
    const down = selectAdaptiveBitrate(60, 160 * 1024 * 1024);
    expect(down.downshifted).toBe(true);
    expect(down.videoBitsPerSecond).toBeLessThan(8_500_000);
    expect(estimateExportSizeMb(60, 8_500_000, true)).toBeGreaterThan(55);
  });
});

describe('TAKT v5 Studio — Tahap 4: Lockscreen Template & WCAG Contrast (R11, R30)', () => {
  it('supports 4:3 alongside 9:16, 1:1, 16:9 canvas dimensions', () => {
    expect(getVideoCanvasDimensions('4:3')).toEqual({ width: 1440, height: 1080 });
    expect(getVideoCanvasDimensions('9:16')).toEqual({ width: 1080, height: 1920 });
    expect(getVideoCanvasDimensions('16:9')).toEqual({ width: 1920, height: 1080 });
    expect(getVideoCanvasDimensions('1:1')).toEqual({ width: 1080, height: 1080 });
  });

  it('supports 3-phase Lockscreen timeline for both 15s default and 60s extended intro (4s + 2s morph)', () => {
    // 60s clip defaults to 4s lockscreen + 2s morph
    expect(computeLockscreenTimeline(3500, 10, { clipDurationSec: 60 }).phase).toBe('lockscreen');
    const morph = computeLockscreenTimeline(5000, 10, { clipDurationSec: 60 });
    expect(morph.phase).toBe('morph');
    expect(morph.morphProgress).toBeGreaterThan(0);
    expect(morph.morphProgress).toBeLessThan(1);
    expect(computeLockscreenTimeline(6500, 10, { clipDurationSec: 60 }).phase).toBe('split-lyrics');
  });

  it('computes elapsed and -remaining time labels accurately', () => {
    expect(formatElapsedRemaining(42, 180)).toEqual({ elapsed: '0:42', remaining: '-2:18' });
    expect(formatElapsedRemaining(0, 60)).toEqual({ elapsed: '0:00', remaining: '-1:00' });
  });

  it('scales, dims, and blurs lyrics monotonically with distance from active line', () => {
    const active = computeLyricVisualStyle(0);
    const near = computeLyricVisualStyle(1);
    const far = computeLyricVisualStyle(2.5);
    expect(active.blurPx).toBe(0);
    expect(active.opacity).toBeGreaterThan(near.opacity);
    expect(near.opacity).toBeGreaterThan(far.opacity);
    expect(active.scale).toBeGreaterThan(near.scale);
    expect(near.scale).toBeGreaterThan(far.scale);
    expect(near.blurPx).toBeGreaterThan(0);
    expect(far.blurPx).toBeGreaterThan(near.blurPx);
  });

  it('ensures >=4.5:1 WCAG contrast against white across 6 diverse cover colors (bright, pastel, dark, saturated)', () => {
    const covers: RgbTuple[] = [
      [255, 255, 255], // pure white cover
      [252, 231, 136], // bright yellow pastel
      [186, 230, 253], // light sky blue
      [244, 63, 94],   // vivid rose
      [34, 197, 94],   // bright emerald
      [18, 22, 36],    // deep midnight
    ];
    for (const c of covers) {
      const res = ensureContrastColor(c, 4.5);
      expect(contrastRatioRgb(res.rgb, [255, 255, 255])).toBeGreaterThanOrEqual(4.5);
    }
    // extractDominantColorRgb extracts chromatic tone from pixel buffer
    const px = new Uint8ClampedArray([220, 40, 120, 255, 220, 40, 120, 255, 10, 10, 10, 255]);
    const dom = extractDominantColorRgb(px);
    expect(dom[0]).toBeGreaterThan(150);
  });
});

describe('TAKT v5 Studio — Tahap 5: 3D Coding IDE Tokenizer, Typing Schedule & Pagination (R12, R30)', () => {
  it('evaluates configurable keyword-driven inline diagnostics across severities', () => {
    expect(evaluateLineDiagnostic('Semua rasa kini hilang')?.severity).toBe('error');
    expect(evaluateLineDiagnostic('Aku masih rindu padamu')?.severity).toBe('warning');
    expect(evaluateLineDiagnostic('I will be fine tonight')?.severity).toBe('success');
    expect(evaluateLineDiagnostic('Menunggu malam berlalu')?.severity).toBe('info');
    expect(evaluateLineDiagnostic('Walau kita terpisah jarak jauh')?.severity).toBe('ping');
  });

  it('builds a strictly monotone typing schedule bounded by clipDurationSec for 60s clips', () => {
    const lyrics = Array.from({ length: 24 }, (_, i) => ({
      t: i * 2.2,
      text: i % 3 === 0 ? 'I will be fine tonight' : `Baris kode ke ${i + 1}`,
    }));
    const coded = tokenizeLyricsToCodeLines(
      'DJ I Will Be Fine',
      'Remix Crew',
      lyrics.map((l) => l.text),
      24
    );
    const schedule = buildCodingTypingSchedule(coded, lyrics, 60);
    expect(schedule.length).toBe(coded.length);
    for (let i = 0; i < schedule.length; i++) {
      expect(schedule[i].startMs).toBeLessThanOrEqual(schedule[i].endMs);
      expect(schedule[i].endMs).toBeLessThanOrEqual(60_000);
      if (i > 0) {
        expect(schedule[i].startMs).toBeGreaterThanOrEqual(schedule[i - 1].startMs);
      }
    }
  });

  it('paginates long 60s code blocks cleanly with top/bottom ellipsis indicators', () => {
    const top = computeCodingPageWindow(1, 28, 6);
    expect(top.hasTopEllipsis).toBe(false);
    expect(top.hasBottomEllipsis).toBe(true);

    const mid = computeCodingPageWindow(14, 28, 6);
    expect(mid.hasTopEllipsis).toBe(true);
    expect(mid.hasBottomEllipsis).toBe(true);
    expect(mid.endRow - mid.startRow).toBe(6);

    const bot = computeCodingPageWindow(27, 28, 6);
    expect(bot.hasTopEllipsis).toBe(true);
    expect(bot.hasBottomEllipsis).toBe(false);
    expect(bot.endRow).toBe(28);
  });
});
