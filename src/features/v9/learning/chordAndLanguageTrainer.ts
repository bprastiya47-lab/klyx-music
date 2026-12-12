import {
  autoSyncPastedLyricsWithRmsOnsets,
  cleanPastedLyricsLines,
} from '../../../services/lyrics/aligner';
import {
  detectLyricScript,
  lookupLyricWordMeaning,
  romanizeLyricLine,
  type BilingualTargetLang,
  type DetectedLyricScript,
} from '../../../services/lyrics/bilingualEngine';
import { translateLyricLine } from '../../../services/lyricsAndChords';
import { formatLrcTimestamp } from '../../../services/lyrics/lrcCodec';
import type { LyricLine } from '../../../services/lyrics/types';

/**
 * KLYX v9 Learning — Paste-to-Auto-Sync Lyrics Engine, Side-by-Side Bilingual Layout,
 * Speed Trainer (0.6x–1.25x), Interactive Piano Chord Fingering Diagram Generator,
 * and BPM Auto-Scroll Calculator (Features 21–25).
 */

export const V9_SPEED_TRAINER_PRESETS = [0.6, 0.75, 0.85, 1, 1.1, 1.25] as const;
export type SpeedTrainerPreset = (typeof V9_SPEED_TRAINER_PRESETS)[number];

// ============================================================================
// FEATURE 21: 1-CLICK PASTE-TO-AUTO-SYNC LYRICS ENGINE (RMS VOCAL ONSET)
// ============================================================================

export interface PasteAutoSyncResult {
  lines: LyricLine[];
  lrcText: string;
  usedAudioEnergy: boolean;
  detectedOnsetCount: number;
}

function serializeLinesToLrc(lines: readonly LyricLine[]): string {
  return lines.map((l) => `[${formatLrcTimestamp(l.time)}] ${l.text}`).join('\n');
}

/**
 * Synchronizes raw pasted lyrics in 1 click using RMS vocal onset energy peaks from PCM audio,
 * or syllable-weighted phrase cadence when raw PCM buffer is unavailable (e.g. cross-origin stream).
 */
export function syncPastedLyricsFromPcmOrCadence(
  rawPastedText: string,
  options: {
    pcmMono?: Float32Array | null;
    sampleRate?: number;
    durationSec: number;
    startSec?: number;
  }
): PasteAutoSyncResult {
  const cleanLines = cleanPastedLyricsLines(rawPastedText);
  if (cleanLines.length === 0) {
    return { lines: [], lrcText: '', usedAudioEnergy: false, detectedOnsetCount: 0 };
  }

  const startSec = Math.max(0, options.startSec ?? 0);
  const endSec = Math.max(startSec + 4, options.durationSec || 180);

  if (options.pcmMono && options.pcmMono.length > 0 && (options.sampleRate ?? 0) > 0) {
    const rmsRes = autoSyncPastedLyricsWithRmsOnsets(
      rawPastedText,
      options.pcmMono,
      options.sampleRate!,
      { startSec, endSec }
    );
    return {
      lines: rmsRes.lines,
      lrcText: serializeLinesToLrc(rmsRes.lines),
      usedAudioEnergy: rmsRes.usedAudioEnergy,
      detectedOnsetCount: rmsRes.detectedOnsetsCount,
    };
  }

  // Syllable/character-weighted musical cadence distribution (leaves natural vocal intro & outro breath)
  const introLead = Math.min(6, (endSec - startSec) * 0.04);
  const usableWindow = Math.max(4, endSec - startSec - introLead - 2);
  const weights = cleanLines.map((ln) => Math.max(4, ln.length));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);

  let cursor = startSec + introLead;
  const lines: LyricLine[] = cleanLines.map((text, idx) => {
    const span = (weights[idx] / Math.max(1, totalWeight)) * usableWindow;
    const t0 = Number(cursor.toFixed(2));
    const t1 = Number((cursor + span).toFixed(2));
    cursor += span;
    return {
      time: t0,
      endTime: t1,
      text,
      lowConfidence: true,
    };
  });

  return {
    lines,
    lrcText: serializeLinesToLrc(lines),
    usedAudioEnergy: false,
    detectedOnsetCount: 0,
  };
}

/**
 * Decodes active audio URL into mono Float32Array PCM in the browser when CORS permits,
 * then runs 1-click RMS vocal onset lyric alignment.
 */
export async function oneClickPasteAutoSyncFromUrl(
  rawPastedText: string,
  options: {
    audioUrl?: string | null;
    durationSec: number;
    startSec?: number;
  }
): Promise<PasteAutoSyncResult> {
  if (options.audioUrl && typeof window !== 'undefined') {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      let tempCtx: AudioContext | null = null;
      try {
        const res = await fetch(options.audioUrl);
        if (res.ok) {
          const arr = await res.arrayBuffer();
          tempCtx = new AudioCtx();
          const audioBuf = await tempCtx.decodeAudioData(arr);
          const ch0 = audioBuf.getChannelData(0);
          const mono = new Float32Array(ch0.length);
          if (audioBuf.numberOfChannels > 1) {
            const ch1 = audioBuf.getChannelData(1);
            for (let i = 0; i < ch0.length; i++) {
              mono[i] = (ch0[i] + ch1[i]) * 0.5;
            }
          } else {
            mono.set(ch0);
          }
          return syncPastedLyricsFromPcmOrCadence(rawPastedText, {
            pcmMono: mono,
            sampleRate: audioBuf.sampleRate,
            durationSec: audioBuf.duration || options.durationSec,
            startSec: options.startSec,
          });
        }
      } catch {
        // Fall through cleanly to syllable-cadence sync when stream blocks raw fetch/decode
      } finally {
        if (tempCtx) {
          void tempCtx.close().catch(() => {});
        }
      }
    }
  }

  return syncPastedLyricsFromPcmOrCadence(rawPastedText, {
    durationSec: options.durationSec,
    startSec: options.startSec,
  });
}

// ============================================================================
// FEATURE 22: SIDE-BY-SIDE BILINGUAL + ROMANIZATION FORMATTER
// ============================================================================

export interface SideBySideBilingualItem {
  index: number;
  timeSec: number;
  original: string;
  romanized: string | null;
  translation: string;
}

export function buildSideBySideBilingualLines(
  lines: ReadonlyArray<{ time: number; text: string }>,
  targetLang: BilingualTargetLang = 'id'
): SideBySideBilingualItem[] {
  return lines.map((line, index) => ({
    index,
    timeSec: line.time,
    original: line.text,
    romanized: romanizeLyricLine(line.text),
    translation: translateLyricLine(line.text, targetLang),
  }));
}

// ============================================================================
// FEATURE 24: INTERACTIVE PIANO CHORD DIAGRAM GENERATOR & BPM AUTO-SCROLL
// ============================================================================

const NOTE_SEMITONES: Record<string, number> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
};

const SEMITONE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export interface PianoChordDiagram {
  chordName: string;
  rootNote: string;
  activeSemitones: number[]; // indices 0..23 across a 2-octave keyboard (C3..B4)
  noteLabels: string[];
}

export function getPianoChordDiagram(rawChordName: string): PianoChordDiagram {
  const cleaned = (rawChordName || 'C').trim();
  const [mainPart, slashBass] = cleaned.split('/');
  const m = mainPart.match(/^([A-G](?:#|b)?)(.*)$/);
  if (!m) {
    return {
      chordName: cleaned || 'C',
      rootNote: 'C',
      activeSemitones: [0, 4, 7],
      noteLabels: ['C', 'E', 'G'],
    };
  }

  const rootStr = m[1];
  const quality = (m[2] || '').trim();
  const rootSemi = NOTE_SEMITONES[rootStr] ?? 0;

  let intervals: number[];
  if (/^maj7/i.test(quality)) {
    intervals = [0, 4, 7, 11];
  } else if (/^(m7|min7)/i.test(quality)) {
    intervals = [0, 3, 7, 10];
  } else if (/^dim7/i.test(quality)) {
    intervals = [0, 3, 6, 9];
  } else if (/^dim/i.test(quality)) {
    intervals = [0, 3, 6];
  } else if (/^aug/i.test(quality)) {
    intervals = [0, 4, 8];
  } else if (/^sus2/i.test(quality)) {
    intervals = [0, 2, 7];
  } else if (/^sus4|sus/i.test(quality)) {
    intervals = [0, 5, 7];
  } else if (/^(m6|min6)/i.test(quality)) {
    intervals = [0, 3, 7, 9];
  } else if (/^6/.test(quality)) {
    intervals = [0, 4, 7, 9];
  } else if (/^add9/i.test(quality)) {
    intervals = [0, 4, 7, 14];
  } else if (/^9/.test(quality)) {
    intervals = [0, 4, 7, 10, 14];
  } else if (/^7/.test(quality)) {
    intervals = [0, 4, 7, 10];
  } else if (/^(m|min)(?!aj)/i.test(quality)) {
    intervals = [0, 3, 7];
  } else {
    intervals = [0, 4, 7];
  }

  const semitones = intervals.map((iv) => (rootSemi + iv) % 24);
  if (slashBass && NOTE_SEMITONES[slashBass] !== undefined) {
    const bassSemi = NOTE_SEMITONES[slashBass];
    if (!semitones.includes(bassSemi)) {
      semitones.unshift(bassSemi);
    }
  }

  const uniqueSorted = Array.from(new Set(semitones)).sort((a, b) => a - b);
  const noteLabels = Array.from(
    new Set(uniqueSorted.map((s) => SEMITONE_NAMES[s % 12]))
  );

  return {
    chordName: cleaned,
    rootNote: SEMITONE_NAMES[rootSemi % 12],
    activeSemitones: uniqueSorted,
    noteLabels,
  };
}

/**
 * Computes smooth auto-scroll velocity in pixels/sec synchronized to track BPM & duration
 * for hands-free guitar/piano chord playing when lyrics lack line-level LRC timestamps.
 */
export function computeBpmAutoScrollPxPerSec(
  bpm: number,
  scrollableHeightPx: number,
  durationSec: number
): number {
  const safeBpm = Math.max(50, Math.min(220, Number(bpm) || 110));
  const safeHeight = Math.max(120, scrollableHeightPx);
  const safeDur = Math.max(30, durationSec || 180);
  const baseSpeed = safeHeight / safeDur;
  const tempoFactor = safeBpm / 110;
  return Number(Math.max(8, Math.min(95, baseSpeed * tempoFactor)).toFixed(2));
}

// ============================================================================
// LIGHTWEIGHT VOCABULARY FLASHCARDS FROM BILINGUAL LYRICS
// ============================================================================

export interface LyricVocabFlashcardDraft {
  id: string;
  word: string;
  pronunciation: string | null;
  meaning: string;
  exampleLine: string;
  trackTitle: string;
  script: DetectedLyricScript;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'your', 'just',
  'dan', 'yang', 'dari', 'untuk', 'dengan', 'pada', 'juga', 'atau', 'bila',
]);

/**
 * Extracts up to `maxCards` lightweight vocabulary study flashcards directly from song lyrics,
 * prioritizing non-Latin scripts (Japanese/Korean/Mandarin) and rich content words.
 */
export function buildVocabularyFlashcardsFromLyrics(
  lines: ReadonlyArray<{ text: string }>,
  trackTitle: string,
  targetLang: BilingualTargetLang = 'id',
  maxCards = 12
): LyricVocabFlashcardDraft[] {
  const seen = new Set<string>();
  const cards: LyricVocabFlashcardDraft[] = [];

  for (const line of lines) {
    const text = (line.text || '').trim();
    if (!text) continue;
    const tokens = text
      .split(/[\s,.;:!?()\[\]"'「」『』、。]+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2);

    for (const token of tokens) {
      const lower = token.toLowerCase();
      if (seen.has(lower) || STOP_WORDS.has(lower)) continue;
      const script = detectLyricScript(token);
      if (script === 'latin' && token.length < 4) continue;

      const lookup = lookupLyricWordMeaning(token, targetLang);
      seen.add(lower);
      cards.push({
        id: `fc-${cards.length + 1}-${lower.slice(0, 12)}`,
        word: lookup.word || token,
        pronunciation: lookup.phonetic,
        meaning: lookup.meaning,
        exampleLine: text,
        trackTitle,
        script: lookup.script,
      });
      if (cards.length >= maxCards) return cards;
    }
  }

  return cards;
}
