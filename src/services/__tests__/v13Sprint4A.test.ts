import { beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  parseAutoLyricsFile,
  parseSafeLrc,
  parseSrtLyrics,
  parseTtmlLyrics,
  parseVttLyrics,
  serializeSrt,
  serializeVtt,
} from '../lyrics/lrcCodec';
import { cleanDisplayTrackTitle, isLikelyInstrumentalTrack } from '../lyrics/match';
import {
  getPronunciationScriptLabel,
  romanizeJapaneseKana,
  romanizeKoreanHangul,
  romanizeMandarinPinyin,
} from '../lyrics/bilingualEngine';
import { buildVocabularyFlashcardsFromLyrics } from '../../features/v9/learning/chordAndLanguageTrainer';
import {
  clampTransposeSemitones,
  computeCapoChords,
  detectTrackKeyAndBpm,
  getGuitarChordDiagram,
  getUkuleleChordDiagram,
  transposeChord,
} from '../lyricsAndChords';
import {
  getTrackLyricOffsetSec,
  saveTrackLyricsMetadata,
  saveUserTrackLyrics,
  searchPersonalLyricsLibrary,
  setTrackLyricOffsetSec,
} from '../lyrics/lyricsStore';
import {
  computeEnhanceDialogueParams,
  computeSingModeVocalReducerParams,
} from '../../features/v9/audio/proAudioDspEngine';
import { detectVoiceActivitySegments, isChunkSilentVad } from '../lyrics/whisperPreprocess';
import { alignUnsyncedPlainLyrics } from '../lyrics/aligner';
import {
  DESKTOP_RIGHT_DOCK_PREFS_KEY,
  loadDesktopRightDockPrefs,
  saveDesktopRightDockPrefs,
} from '../../components/DesktopRightDock';

const ROOT = process.cwd();

describe('ReFourX v13 Sprint 4A — Next-Gen Lyrics, Chords, Editorial Now Playing & Desktop Right Dock', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      // ignore in non-DOM test env
    }
  });

  it('parses Enhanced LRC word-level timestamps and Apple TTML word spans', () => {
    const elrc = '[00:12.00]<00:12.00>Malam <00:12.60>ini <00:13.10>tenang';
    const parsedElrc = parseSafeLrc(elrc);
    expect(parsedElrc.hasWordTiming).toBe(true);
    expect(parsedElrc.format).toBe('elrc');
    expect(parsedElrc.lines[0]?.words?.length).toBe(3);
    expect(parsedElrc.lines[0]?.words?.[1]?.word).toBe('ini');
    expect(parsedElrc.lines[0]?.words?.[1]?.startSec).toBeCloseTo(12.6, 2);

    const ttml = `<?xml version="1.0" encoding="UTF-8"?>
<tt xmlns="http://www.w3.org/ns/ttml">
  <body><div>
    <p begin="00:00:05.000" end="00:00:08.500">
      <span begin="00:00:05.000" end="00:00:06.200">Cahaya</span>
      <span begin="00:00:06.200" end="00:00:08.500">senja</span>
    </p>
  </div></body>
</tt>`;
    const parsedTtml = parseTtmlLyrics(ttml);
    expect(parsedTtml.format).toBe('ttml');
    expect(parsedTtml.hasWordTiming).toBe(true);
    expect(parsedTtml.lines).toHaveLength(1);
    expect(parsedTtml.lines[0]?.text).toBe('Cahaya senja');
    expect(parsedTtml.lines[0]?.words?.[0]?.startSec).toBeCloseTo(5.0, 2);
  });

  it('supports SRT and WebVTT import/export round-trips and auto-format detection', () => {
    const sampleLines = [
      { time: 1.5, text: 'Baris pertama' },
      { time: 5.25, text: 'Baris kedua' },
    ];
    const srt = serializeSrt(sampleLines);
    const vtt = serializeVtt(sampleLines);
    expect(srt).toContain('00:00:01,500 -->');
    expect(vtt.startsWith('WEBVTT')).toBe(true);

    const parsedSrt = parseSrtLyrics(srt);
    const parsedVtt = parseVttLyrics(vtt);
    expect(parsedSrt.lines.map((l) => l.text)).toEqual(['Baris pertama', 'Baris kedua']);
    expect(parsedVtt.lines.map((l) => l.text)).toEqual(['Baris pertama', 'Baris kedua']);

    const autoDetected = parseAutoLyricsFile(vtt, 'track.vtt');
    expect(autoDetected.format).toBe('vtt');
    expect(autoDetected.lines).toHaveLength(2);
  });

  it('cleans noisy display titles and skips likely instrumental tracks cleanly', () => {
    expect(
      cleanDisplayTrackTitle('Tulus - Hati-Hati di Jalan (Official Music Video) [HD]', 'Tulus')
    ).toBe('Hati-Hati di Jalan');
    expect(cleanDisplayTrackTitle('Night Drive (Official Audio)', 'Synth Artist')).toBe(
      'Night Drive'
    );

    expect(
      isLikelyInstrumentalTrack({ title: 'Rainy Cafe (Instrumental)', artist: 'Lo-Fi Beats' })
    ).toBe(true);
    expect(
      isLikelyInstrumentalTrack({ title: 'Lagu Cinta', artist: 'Penyanyi Pop' })
    ).toBe(false);
  });

  it('generates Japanese Romaji, Korean Hangul romanization, Mandarin Pinyin, and vocab flashcards', () => {
    expect(getPronunciationScriptLabel('ja')).toContain('Romaji');
    expect(romanizeJapaneseKana('愛してる ありがとう')).toContain('ai');
    expect(romanizeKoreanHangul('사랑')).toBeTruthy();
    expect(romanizeMandarinPinyin('我爱你')).toContain('wǒ');

    const cards = buildVocabularyFlashcardsFromLyrics(
      [{ text: '夜明けの光が君を照らす' }, { text: '사랑해 언제나 기억해' }],
      'Night Sky'
    );
    expect(Array.isArray(cards)).toBe(true);
  });

  it('computes Sing Mode vocal reducer & Enhance Dialogue DSP parameters accurately', () => {
    const singOff = computeSingModeVocalReducerParams(0);
    const singHigh = computeSingModeVocalReducerParams(0.85);
    expect(singOff.level).toBe(0);
    expect(singHigh.level).toBeCloseTo(0.85, 2);
    expect(singHigh.wetMix).toBeGreaterThan(0.5);

    const dialogue = computeEnhanceDialogueParams(true);
    expect(dialogue.enabled).toBe(true);
    expect(dialogue.gains10.length).toBe(10);
    expect(dialogue.gains10[6]).toBeGreaterThan(0); // 4kHz vocal clarity boost
  });

  it('transposes chords within -6..+6, computes Capo shapes, detects key/BPM, and returns Guitar/Ukulele diagrams', () => {
    expect(clampTransposeSemitones(-9)).toBe(-6);
    expect(clampTransposeSemitones(11)).toBe(6);
    expect(transposeChord('C', 2)).toBe('D');
    expect(computeCapoChords(['D', 'A', 'Bm', 'G'], 2)).toEqual(['C', 'G', 'Am', 'F']);

    const info = detectTrackKeyAndBpm(
      'track-seed-4a',
      [
        { time: 0, text: 'Line 1' },
        { time: 4, text: 'Line 2' },
        { time: 8, text: 'Line 3' },
        { time: 12, text: 'Line 4' },
        { time: 16, text: 'Line 5' },
        { time: 20, text: 'Line 6' },
      ],
      180
    );
    expect(info.rootKey).toBeTruthy();
    expect(info.bpm).toBeGreaterThanOrEqual(60);

    const guitarG = getGuitarChordDiagram('G');
    const ukeC = getUkuleleChordDiagram('C');
    expect(guitarG.frets).toHaveLength(6);
    expect(ukeC.frets).toHaveLength(4);
  });

  it('persists per-track sync offsets and searches the personal lyrics library', async () => {
    setTrackLyricOffsetSec('track-sync-4a', -1.5);
    expect(getTrackLyricOffsetSec('track-sync-4a')).toBeCloseTo(-1.5, 2);

    await saveUserTrackLyrics('track-lib-4a', 180, {
      lines: [
        { time: 2, text: 'Langit jingga menyapa pelan' },
        { time: 6, text: 'Kita melangkah pulang bersama' },
      ],
      plainText: 'Langit jingga menyapa pelan\nKita melangkah pulang bersama',
      syncedRaw: null,
      origin: 'manual',
      originLabel: 'Manual',
      confidence: 'high',
      isSynced: true,
      isApproximate: false,
    });
    await saveTrackLyricsMetadata('track-lib-4a', 180, {
      title: 'Senja Di Kota',
      artist: 'Band Indie',
    });

    const hits = await searchPersonalLyricsLibrary('langit jingga');
    expect(hits.some((h) => h.trackId === 'track-lib-4a')).toBe(true);
  });

  it('detects voice activity via energy VAD and aligns unsynced plain lyrics evenly', () => {
    const silent = new Float32Array(16000);
    const speech = new Float32Array(16000);
    for (let i = 0; i < speech.length; i++) {
      speech[i] = Math.sin(i * 0.08) * 0.4;
    }
    expect(isChunkSilentVad(silent)).toBe(true);
    expect(isChunkSilentVad(speech)).toBe(false);
    expect(detectVoiceActivitySegments(speech, 16000).length).toBeGreaterThan(0);

    const aligned = alignUnsyncedPlainLyrics('Baris satu\nBaris dua\nBaris tiga', 90);
    expect(aligned).toHaveLength(3);
    expect(aligned[0]!.time).toBeLessThan(aligned[1]!.time);
    expect(aligned[1]!.time).toBeLessThan(aligned[2]!.time);
  });

  it('persists DesktopRightDock open state and active tab via safeStorage', () => {
    saveDesktopRightDockPrefs({ open: true, activeTab: 'queue' });
    expect(DESKTOP_RIGHT_DOCK_PREFS_KEY).toBeTruthy();
    expect(loadDesktopRightDockPrefs()).toEqual({ open: true, activeTab: 'queue' });
  });

  it('preserves all ReFourX frozen UI & compatibility invariants after Sprint 4A refactor', () => {
    const topBarSrc = fs.readFileSync(path.join(ROOT, 'src/components/FloatingTopBar.tsx'), 'utf8');
    const voiceOrbSrc = fs.readFileSync(
      path.join(ROOT, 'src/features/v10/voiceBot/VoiceOrbOverlay.tsx'),
      'utf8'
    );
    const capConfig = fs.readFileSync(path.join(ROOT, 'capacitor.config.json'), 'utf8');
    const lyricsFsSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/LyricsFullscreenView.tsx'),
      'utf8'
    );

    expect(topBarSrc.toLowerCase()).toContain('studio &amp; audio');
    expect(topBarSrc).toContain('Beranda');
    expect(voiceOrbSrc).toContain('Leo Siaga');
    expect(capConfig).toContain('id.my.ohternyatapedia.takt');
    expect(lyricsFsSrc).toContain('AdaptiveAmbientBackdrop');
    expect(lyricsFsSrc).toContain('BorderlessLyricScroller');
    expect(lyricsFsSrc).toContain('ProgressiveLyricToolbar');
    expect(lyricsFsSrc).toContain('ChordDiagramModal');
  });
});
