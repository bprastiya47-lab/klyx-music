import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { alignPastedLyricsToWords } from '../lyrics/aligner';
import {
  parseJson3Captions,
  parseSrtCaptions,
  parseVttCaptions,
  selectBestCaptionTrack,
} from '../lyrics/captions';
import {
  MAX_LRC_IMPORT_BYTES,
  mergeLyricLines,
  parseSafeLrc,
  recordTapTimestamp,
  serializeLrc,
  shiftAllLyrics,
  splitLyricLine,
} from '../lyrics/lrcCodec';
import {
  buildLyricsCacheKey,
  clearAllCachedLyrics,
  getEffectiveTrackLyrics,
  resetTrackLyricsToSource,
  saveAutoTrackLyrics,
  saveUserTrackLyrics,
} from '../lyrics/lyricsStore';
import {
  cleanTitleVariants,
  MIN_LYRICS_MATCH_SCORE,
  pickBestLrclibCandidate,
  scoreCandidate,
} from '../lyrics/match';
import { resolveLyrics } from '../lyrics/providers';
import { formatLyricOriginLabel, type LyricsProvider } from '../lyrics/types';
import {
  classifyTranscriptionError,
  extractClipMono16k,
  filterWhisperHallucinations,
  groupWordsIntoLines,
  mapToWhisperLanguage,
  recommendWhisperModel,
  resampleMonoLinear,
  sliceAudioIntoChunks,
} from '../lyrics/whisperPreprocess';
import { resolveClipLyricsWithOrigin } from '../studioVideoEngine';

describe('TAKT v5.1 — Lyrics for All Songs (R33–R42)', () => {
  beforeEach(async () => {
    await clearAllCachedLyrics();
  });

  // =========================================================================
  // R33 & R34: Title cleaner & scored LRCLIB matching
  // =========================================================================
  it('R34: cleanTitleVariants strips noise, handles remix/DJ, punctuation, emoji, and caps at 4 stable variants', () => {
    const v1 = cleanTitleVariants(
      '🎵 "DJ I Will Be Fine" (Official Video) [Lirik Full Bass] feat. Guest',
      'Channel Musik Official'
    );
    expect(v1.length).toBeGreaterThanOrEqual(2);
    expect(v1.length).toBeLessThanOrEqual(4);
    expect(v1.some((v) => v.title.toLowerCase() === 'i will be fine')).toBe(true);
    // Deterministic stable order across repeated calls
    expect(cleanTitleVariants(
      '🎵 "DJ I Will Be Fine" (Official Video) [Lirik Full Bass] feat. Guest',
      'Channel Musik Official'
    )).toEqual(v1);

    const v2 = cleanTitleVariants('Denny Caknan - Kartonyono Medot Janji (Official Music Video)', 'DC Musik Official');
    expect(v2[0].title).toBe('Kartonyono Medot Janji');
    expect(v2[0].artist).toBe('Denny Caknan');
  });

  it('R33: scoreCandidate & pickBestLrclibCandidate favor ±3s duration, multi-artist match, syncedLyrics, and reject below threshold', () => {
    const exact = {
      id: 101,
      trackName: 'Komang',
      artistName: 'Raim Laode',
      albumName: 'Komang',
      duration: 222,
      syncedLyrics: '[00:10.00] Dari kejauhan tergambar cerita tentang kita',
    };
    const wrongDuration = {
      id: 102,
      trackName: 'Komang',
      artistName: 'Raim Laode',
      duration: 310,
      syncedLyrics: '[00:10.00] Dari kejauhan tergambar cerita tentang kita',
    };
    const unrelated = {
      id: 103,
      trackName: 'Completely Different Song',
      artistName: 'Unknown Band',
      duration: 222,
      syncedLyrics: '[00:10.00] Nothing matches here at all',
    };

    const sExact = scoreCandidate({ title: 'Komang', artist: 'Raim Laode & Friends', durationSec: 223 }, exact);
    const sWrongDur = scoreCandidate({ title: 'Komang', artist: 'Raim Laode & Friends', durationSec: 223 }, wrongDuration);
    const sUnrelated = scoreCandidate({ title: 'Komang', artist: 'Raim Laode', durationSec: 223 }, unrelated);

    expect(sExact).toBeGreaterThan(sWrongDur);
    expect(sExact).toBeGreaterThanOrEqual(MIN_LYRICS_MATCH_SCORE);
    expect(sUnrelated).toBeLessThan(MIN_LYRICS_MATCH_SCORE);

    const best = pickBestLrclibCandidate(
      { title: 'Komang', artist: 'Raim Laode & Friends', durationSec: 223 },
      [wrongDuration, unrelated, exact]
    );
    expect(best?.candidate.id).toBe(101);

    // Rejects all candidates below threshold
    const none = pickBestLrclibCandidate(
      { title: 'Komang', artist: 'Raim Laode', durationSec: 223 },
      [unrelated]
    );
    expect(none).toBeNull();
  });

  // =========================================================================
  // R35: Multi-provider ladder, timeout budgets, diagnostics
  // =========================================================================
  it('R35: resolveLyrics respects provider order, timeout budget, preserves plain fallback until synced hit, and returns attempts', async () => {
    const slowProvider: LyricsProvider = {
      id: 'slow',
      label: 'Slow',
      timeoutMs: 30,
      fetch: () => new Promise((resolve) => setTimeout(() => resolve(null), 150)),
    };
    const plainProvider: LyricsProvider = {
      id: 'plain',
      label: 'Plain Only',
      timeoutMs: 200,
      fetch: async () => ({
        lines: [],
        plainText: 'Baris satu teks polos\nBaris dua teks polos',
        syncedRaw: null,
        origin: 'lyrics-ovh',
        originLabel: formatLyricOriginLabel('lyrics-ovh'),
        confidence: 'medium',
        isSynced: false,
        isApproximate: false,
        providerId: 'plain',
      }),
    };
    const captionProvider: LyricsProvider = {
      id: 'captions',
      label: 'Caption YouTube',
      timeoutMs: 200,
      fetch: async () => ({
        lines: [
          { time: 1.2, text: 'Wes tak cubo kanggo nglalekno' },
          { time: 4.5, text: 'Nanging iseh ono roso tresno iki' },
        ],
        plainText: 'Wes tak cubo kanggo nglalekno\nNanging iseh ono roso tresno iki',
        syncedRaw: null,
        origin: 'youtube-caption-manual',
        originLabel: formatLyricOriginLabel('youtube-caption-manual'),
        confidence: 'medium',
        isSynced: true,
        isApproximate: false,
        providerId: 'captions',
      }),
    };

    const { result, attempts } = await resolveLyrics(
      { title: 'Kebacut Nyaman', artist: 'Migga Sadewa' },
      { providers: [slowProvider, plainProvider, captionProvider] }
    );

    expect(result?.origin).toBe('youtube-caption-manual');
    expect(result?.isSynced).toBe(true);
    expect(attempts.map((a) => a.status)).toEqual(['timeout', 'hit', 'hit']);
  });

  // =========================================================================
  // R36: YouTube captions parser (VTT / SRT / JSON3) + priority selector
  // =========================================================================
  it('R36: parses VTT, SRT, and JSON3 captions, strips tags/noise, deduplicates rolling auto-captions, and prioritizes manual tracks', () => {
    const vttFixture = [
      'WEBVTT',
      '',
      '00:00:01.000 --> 00:00:03.000',
      '♪ [Music] ♪',
      '',
      '00:00:04.200 --> 00:00:06.800',
      '<c>Wes tak cubo</c> <00:00:05.100>kanggo nglalekno',
      '',
      '00:00:06.900 --> 00:00:09.500',
      'Wes tak cubo kanggo nglalekno nanging iseh ono roso',
      '',
      '00:00:10.000 --> 00:00:12.000',
      '<script>alert(1)</script>Aku iso ngopo',
    ].join('\n');

    const autoLines = parseVttCaptions(vttFixture, true);
    expect(autoLines.length).toBe(3);
    expect(autoLines[0].text).toBe('Wes tak cubo kanggo nglalekno');
    // Rolling duplicate prefix stripped cleanly
    expect(autoLines[1].text).toBe('nanging iseh ono roso');
    expect(autoLines[1].lowConfidence).toBe(true);
    // HTML tags stripped cleanly (no <script> tag remains)
    expect(autoLines[2].text).not.toContain('<script>');
    expect(autoLines[2].text).toContain('Aku iso ngopo');

    const srtFixture = `1\n00:00:02,500 --> 00:00:05,000\nBaris pertama SRT\n\n2\n00:00:05,500 --> 00:00:08,000\nBaris kedua SRT\n`;
    const srtLines = parseSrtCaptions(srtFixture, false);
    expect(srtLines).toHaveLength(2);
    expect(srtLines[0].time).toBe(2.5);

    const json3Fixture = JSON.stringify({
      events: [
        { tStartMs: 1200, dDurationMs: 2000, segs: [{ utf8: '[Music]' }] },
        { tStartMs: 3500, dDurationMs: 2500, segs: [{ utf8: 'Ternyata ' }, { utf8: 'LDR pait tenan' }] },
      ],
    });
    const j3 = parseJson3Captions(json3Fixture, false);
    expect(j3).toHaveLength(1);
    expect(j3[0].time).toBe(3.5);
    expect(j3[0].text).toBe('Ternyata LDR pait tenan');

    // Track priority: manual Indonesian beats auto Indonesian and manual English
    const chosen = selectBestCaptionTrack([
      { url: 'https://example.com/auto-id.vtt', languageCode: 'id', autoGenerated: true },
      { url: 'https://example.com/man-en.vtt', languageCode: 'en', autoGenerated: false },
      { url: 'https://example.com/man-id.vtt', languageCode: 'id', autoGenerated: false },
    ]);
    expect(chosen?.url).toBe('https://example.com/man-id.vtt');
  });

  // =========================================================================
  // R37: On-device Whisper preprocessing, hallucination filter, error classification
  // =========================================================================
  it('R37: resamples PCM to 16kHz, slices 30s chunks, groups words into lines, filters hallucinations, and classifies errors', () => {
    // 48kHz -> 16kHz exact length ratio (1/3)
    const pcm48 = new Float32Array(48000);
    for (let i = 0; i < pcm48.length; i++) pcm48[i] = Math.sin((2 * Math.PI * 440 * i) / 48000) * 0.25;
    const pcm16 = resampleMonoLinear(pcm48, 48000, 16000);
    expect(pcm16.length).toBe(16000);

    // Extract ONLY 2s clip window (1s..3s) from 4s stereo audio & normalize
    const left = new Float32Array(48000 * 4).fill(0.1);
    const right = new Float32Array(48000 * 4).fill(0.1);
    const clip = extractClipMono16k({
      left,
      right,
      sampleRate: 48000,
      startSec: 1,
      endSec: 3,
      centerChannelIsolation: true,
    });
    expect(clip.length).toBe(32000);
    expect(Math.max(...Array.from(clip.slice(0, 100)))).toBeGreaterThan(0.8);

    // 60s PCM sliced into 30s chunks with 2s overlap
    const chunks = sliceAudioIntoChunks(new Float32Array(16000 * 60), 30, 2);
    expect(chunks.length).toBe(3);
    expect(chunks[0].offsetSec).toBe(0);
    expect(chunks[1].offsetSec).toBe(28);

    // Word grouping on >0.6s pause + hallucination filtering
    const grouped = groupWordsIntoLines([
      { word: 'Jujur', startSec: 0.2, endSec: 0.6, confidence: 0.9 },
      { word: 'aku', startSec: 0.65, endSec: 0.9, confidence: 0.85 },
      { word: 'wegah', startSec: 0.95, endSec: 1.3, confidence: 0.8 },
      { word: 'kelangan', startSec: 2.2, endSec: 2.8, confidence: 0.4 },
    ]);
    expect(grouped).toHaveLength(2);
    expect(grouped[0].text).toBe('Jujur aku wegah');
    expect(grouped[1].lowConfidence).toBe(true);

    const filtered = filterWhisperHallucinations([
      { time: 1, text: 'Terima kasih telah menonton' },
      { time: 3, text: 'ya ya ya ya ya' },
      { time: 5, text: 'Aku iseh sayang aku' },
      { time: 7, text: 'Aku iseh sayang aku' },
    ]);
    expect(filtered).toHaveLength(1);
    expect(filtered[0].text).toBe('Aku iseh sayang aku');

    expect(mapToWhisperLanguage('jv')).toBe('jw');
    expect(mapToWhisperLanguage('id')).toBe('id');
    expect(recommendWhisperModel({ deviceMemoryGb: 2, hasWebGpu: false })).toBe('tiny');
    expect(recommendWhisperModel({ deviceMemoryGb: 4, hasWebGpu: false })).toBe('base');
    expect(recommendWhisperModel({ deviceMemoryGb: 8, hasWebGpu: true })).toBe('small');

    expect(classifyTranscriptionError(new Error('MODEL_DOWNLOAD_DECLINED')).code).toBe('MODEL_DOWNLOAD_DECLINED');
    expect(classifyTranscriptionError(new Error('NO_WEBGPU')).code).toBe('NO_WEBGPU_USING_WASM');
    expect(classifyTranscriptionError(new Error('WebAssembly Out of Memory')).code).toBe('OUT_OF_MEMORY');
    expect(classifyTranscriptionError(new Error('AUDIO_UNAVAILABLE')).code).toBe('AUDIO_UNAVAILABLE');
  });

  // =========================================================================
  // R38: Paste lyrics + Needleman-Wunsch DP forced alignment
  // =========================================================================
  it('R38: aligns pasted lyrics to ASR words under perfect, misheard, missing-line, and extra-line scenarios', () => {
    const asrWords = [
      { word: 'wes', startSec: 10.0, endSec: 10.4 },
      { word: 'tak', startSec: 10.5, endSec: 10.8 },
      { word: 'coba', startSec: 10.9, endSec: 11.4 }, // misheard "cubo"
      { word: 'kanggo', startSec: 11.5, endSec: 12.0 },
      { word: 'nglalekno', startSec: 12.1, endSec: 12.8 },
      { word: 'extraNoiseWord', startSec: 13.0, endSec: 13.3 }, // extra ASR word
      { word: 'jujur', startSec: 16.0, endSec: 16.4 },
      { word: 'aku', startSec: 16.5, endSec: 16.9 },
      { word: 'wegah', startSec: 17.0, endSec: 17.6 },
    ];

    const pasted = [
      'Wes tak cubo kanggo nglalekno',
      'Baris tengah yang tidak terdengar ASR', // missing from ASR -> interpolated
      'Jujur aku wegah',
    ].join('\n');

    const aligned = alignPastedLyricsToWords(pasted, asrWords, { startSec: 10, endSec: 20 });
    expect(aligned).toHaveLength(3);
    expect(aligned[0].time).toBeCloseTo(10.0, 1);
    // Missing middle line interpolated strictly between line 0 and line 2
    expect(aligned[1].time).toBeGreaterThan(aligned[0].time);
    expect(aligned[1].time).toBeLessThan(aligned[2].time);
    expect(aligned[1].lowConfidence).toBe(true);
    expect(aligned[2].time).toBeCloseTo(16.0, 1);
  });

  // =========================================================================
  // R39: Safe LRC codec + editor transforms + monotonic tap-to-sync
  // =========================================================================
  it('R39: parses LRC with [offset:], multi-timestamps, 2/3-digit ms, size limit <=256KB, no HTML, and supports editor/tap ops', () => {
    const lrc = [
      '[offset:500]',
      '[00:10.50][00:40.250] <b>Reff utama</b>',
      '[00:15.00] Baris kedua',
    ].join('\n');

    const parsed = parseSafeLrc(lrc);
    expect(parsed.error).toBeUndefined();
    expect(parsed.offsetMs).toBe(500);
    expect(parsed.lines).toHaveLength(3);
    expect(parsed.lines[0].time).toBe(10);
    expect(parsed.lines[0].text).toBe('Reff utama');
    expect(parsed.lines[2].time).toBe(39.75);

    // Rejects > 256 KB
    const oversized = parseSafeLrc('a'.repeat(MAX_LRC_IMPORT_BYTES + 10));
    expect(oversized.error).toBeTruthy();
    expect(oversized.lines).toHaveLength(0);

    // Roundtrip serialize & editor ops
    const shifted = shiftAllLyrics(parsed.lines, 0.5);
    expect(shifted[0].time).toBe(10.5);
    const split = splitLyricLine(shifted, 0);
    expect(split).toHaveLength(4);
    const merged = mergeLyricLines(split, 0);
    expect(merged).toHaveLength(3);
    const serialized = serializeLrc(merged, { title: 'Test', artist: 'Artis' });
    expect(serialized).toContain('[ti:Test]');
    expect(serialized).toContain('[00:10.50] Reff utama');

    // Tap-to-sync strictly monotonic and bounded
    let tapped = recordTapTimestamp(
      [
        { time: 10, text: 'Baris 1' },
        { time: 12, text: 'Baris 2' },
      ],
      0,
      14.2,
      { minSec: 10, maxSec: 25 }
    );
    expect(tapped[0].time).toBe(14.2);
    expect(tapped[1].time).toBeGreaterThan(tapped[0].time);
    tapped = recordTapTimestamp(tapped, 1, 99, { minSec: 10, maxSec: 25 });
    expect(tapped[1].time).toBe(25);
  });

  // =========================================================================
  // R40 & R41: IndexedDB local store precedence + non-silent origin labels
  // =========================================================================
  it('R40 & R41: lyricsStore gives user edits precedence over auto source, supports resetToSource, and resolveClipLyricsWithOrigin always labels fallback', async () => {
    const keyA = buildLyricsCacheKey('yt-abc12345678', 213);
    const keyB = buildLyricsCacheKey('yt-abc12345678', 214);
    expect(keyA.key).toBe(keyB.key);

    await saveAutoTrackLyrics('yt-abc12345678', 213, {
      lines: [{ time: 5, text: 'Lirik otomatis' }],
      plainText: 'Lirik otomatis',
      syncedRaw: null,
      origin: 'lrclib-synced',
      originLabel: formatLyricOriginLabel('lrclib-synced'),
      confidence: 'high',
      isSynced: true,
      isApproximate: false,
    });

    await saveUserTrackLyrics('yt-abc12345678', 213, {
      lines: [{ time: 5.1, text: 'Lirik suntingan pengguna' }],
      plainText: 'Lirik suntingan pengguna',
      syncedRaw: null,
      origin: 'manual',
      originLabel: formatLyricOriginLabel('manual'),
      confidence: 'high',
      isSynced: true,
      isApproximate: false,
    });

    // Subsequent auto save must NOT overwrite user edit
    await saveAutoTrackLyrics('yt-abc12345678', 213, {
      lines: [{ time: 5, text: 'Lirik otomatis baru' }],
      plainText: 'Lirik otomatis baru',
      syncedRaw: null,
      origin: 'youtube-caption-auto',
      originLabel: formatLyricOriginLabel('youtube-caption-auto'),
      confidence: 'low',
      isSynced: true,
      isApproximate: true,
    });

    const eff = await getEffectiveTrackLyrics('yt-abc12345678', 213);
    expect(eff?.isUserEdited).toBe(true);
    expect(eff?.snapshot.lines[0].text).toBe('Lirik suntingan pengguna');

    // Reset reverts cleanly to autoSource
    const restored = await resetTrackLyricsToSource('yt-abc12345678', 213);
    expect(restored?.lines[0].text).toBe('Lirik otomatis baru');
    expect(restored?.originLabel).toBe('Caption YouTube (otomatis)');

    // R41: Fallback distribution is NEVER silent — explicitly labeled "Tidak tersinkron"
    const fb = resolveClipLyricsWithOrigin({
      clipLines: [],
      lyricLines: ['Baris polos satu', 'Baris polos dua'],
      clipDurationSec: 30,
    });
    expect(fb.usedFallback).toBe(true);
    expect(fb.origin).toBe('fallback-unsynced');
    expect(fb.originLabel).toBe('Tidak tersinkron');
  });
});
