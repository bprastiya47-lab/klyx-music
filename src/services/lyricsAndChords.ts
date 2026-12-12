import type { LyricsData } from '../types/music';
import { readSafeStorage, writeSafeStorage } from '../utils/safeStorage';

/**
 * TAKT v4.3 — Word-by-Word Karaoke Lyrics, Translation, Romanization,
 * Guitar Chord Transposer, Interactive SVG Fingering Diagrams & Timed Moments.
 */

export interface WordTiming {
  word: string;
  startSec: number;
  endSec: number;
}

export interface KaraokeLine {
  startSec: number;
  endSec: number;
  text: string;
  words: WordTiming[];
  chords?: string[];
  translationId?: string;
  translationEn?: string;
  romanization?: string | null;
}

export interface TimedMoment {
  id: string;
  trackId: string;
  title: string;
  artist: string;
  positionSec: number;
  note: string;
  createdAt: number;
}

export interface GuitarChordDiagram {
  name: string;
  frets: readonly number[]; // 6 strings low-E to high-E: -1 muted, 0 open, 1..N fret
  fingers: readonly number[]; // 0 = none/open, 1=index, 2=middle, 3=ring, 4=pinky
  baseFret: number;
  barre?: { fret: number; fromString: number; toString: number };
}

export interface UkuleleChordDiagram {
  name: string;
  frets: readonly number[]; // 4 strings G-C-E-A: -1 muted, 0 open, 1..N fret
  fingers: readonly number[]; // 0 = none/open, 1..4
  baseFret: number;
  barre?: { fret: number; fromString: number; toString: number };
}

export interface TrackKeyBpmInfo {
  rootKey: string;
  scale: 'major' | 'minor';
  bpm: number;
  progression: readonly string[];
  recommendedCapo: number;
}

const CHROMATIC_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const FLAT_TO_SHARP: Record<string, string> = {
  Db: 'C#',
  Eb: 'D#',
  Gb: 'F#',
  Ab: 'G#',
  Bb: 'A#',
};

function parseTimestamp(mm: string, ss: string): number {
  return Number(mm) * 60 + Number(ss);
}

/**
 * Parses standard LRC (`[mm:ss.xx] line`) AND enhanced karaoke LRC (`[mm:ss.xx] <mm:ss.xx> word`).
 * Also extracts inline chord markers like `[C]` or `[Am7]` if present.
 */
export function parseEnhancedLrc(lrc: string): KaraokeLine[] {
  if (!lrc) return [];
  const rawLines = lrc.split(/\r?\n/);
  const parsed: Array<{ startSec: number; rawBody: string }> = [];

  for (const line of rawLines) {
    const m = line.match(/^\[(\d{1,2}):(\d{2}(?:\.\d{1,3})?)\]\s*(.*)$/);
    if (!m) continue;
    const startSec = parseTimestamp(m[1], m[2]);
    const rawBody = m[3].trim();
    if (!rawBody) continue;
    parsed.push({ startSec, rawBody });
  }

  parsed.sort((a, b) => a.startSec - b.startSec);

  return parsed.map((entry, idx) => {
    const nextStart = parsed[idx + 1]?.startSec ?? entry.startSec + 4;
    const lineDuration = Math.max(0.8, Math.min(12, nextStart - entry.startSec));
    const endSec = Number((entry.startSec + lineDuration).toFixed(2));

    // Extract inline chord tags like [C] [Am7] [F#m]
    const inlineChords: string[] = [];
    const bodyWithoutChords = entry.rawBody
      .replace(/\[([A-G][#b]?(?:m|maj|min|dim|aug|sus|add)?\d?(?:\/[A-G][#b]?)?)\]/g, (_, ch: string) => {
        inlineChords.push(ch);
        return '';
      })
      .trim();

    const enhancedMatches = [...bodyWithoutChords.matchAll(/<(\d{1,2}):(\d{2}(?:\.\d{1,3})?)>\s*([^<]+)/g)];
    if (enhancedMatches.length > 0) {
      const words: WordTiming[] = enhancedMatches.map((wm, wi) => {
        const wStart = parseTimestamp(wm[1], wm[2]);
        const wEnd =
          wi + 1 < enhancedMatches.length
            ? parseTimestamp(enhancedMatches[wi + 1][1], enhancedMatches[wi + 1][2])
            : entry.startSec + lineDuration;
        return {
          word: wm[3].trim(),
          startSec: wStart,
          endSec: Math.max(wStart + 0.1, wEnd),
        };
      });
      const text = words.map((w) => w.word).join(' ');
      return {
        startSec: entry.startSec,
        endSec,
        text,
        words,
        chords: inlineChords.length > 0 ? inlineChords : undefined,
        romanization: romanizeLyricLine(text),
      };
    }

    const tokens = bodyWithoutChords.split(/\s+/).filter(Boolean);
    const step = tokens.length > 0 ? lineDuration / tokens.length : lineDuration;
    const words: WordTiming[] = tokens.map((word, wi) => ({
      word,
      startSec: Number((entry.startSec + wi * step).toFixed(2)),
      endSec: Number((entry.startSec + (wi + 1) * step).toFixed(2)),
    }));

    return {
      startSec: entry.startSec,
      endSec,
      text: bodyWithoutChords,
      words,
      chords: inlineChords.length > 0 ? inlineChords : undefined,
      romanization: romanizeLyricLine(bodyWithoutChords),
    };
  });
}

// Common musical progressions for synchronized guitar chords when LRC has no explicit chord tags
const PROGRESSION_BANK: readonly (readonly string[])[] = [
  ['C', 'G', 'Am', 'F'],
  ['G', 'D', 'Em', 'C'],
  ['Am', 'F', 'C', 'G'],
  ['D', 'A', 'Bm', 'G'],
  ['Em', 'C', 'G', 'D'],
];

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function inferChordsForLine(lineIndex: number, trackSeed: string): string[] {
  const prog = PROGRESSION_BANK[hashString(trackSeed || 'takt') % PROGRESSION_BANK.length];
  const primary = prog[lineIndex % prog.length];
  const secondary = prog[(lineIndex + 1) % prog.length];
  return lineIndex % 2 === 0 ? [primary, secondary] : [primary];
}

/**
 * Builds rich KaraokeLine[] from LyricsData (enhanced LRC, standard synced, or plain lyrics).
 */
export function buildKaraokeLinesFromLyrics(
  lyrics: LyricsData | null,
  durationSec: number,
  trackSeed = 'takt'
): KaraokeLine[] {
  if (!lyrics) return [];

  if (lyrics.syncedRaw && lyrics.syncedRaw.trim().length > 0) {
    const parsed = parseEnhancedLrc(lyrics.syncedRaw);
    if (parsed.length > 0) {
      return parsed.map((line, idx) => ({
        ...line,
        chords: line.chords && line.chords.length > 0 ? line.chords : inferChordsForLine(idx, trackSeed),
      }));
    }
  }

  if (lyrics.synced && lyrics.synced.length > 0) {
    return lyrics.synced.map((line, idx) => {
      const nextStart = lyrics.synced[idx + 1]?.time ?? Math.min(durationSec || line.time + 4, line.time + 4.2);
      const lineDuration = Math.max(0.8, Math.min(12, nextStart - line.time));
      const tokens = line.text.trim().split(/\s+/).filter(Boolean);
      const step = tokens.length > 0 ? lineDuration / tokens.length : lineDuration;
      const words: WordTiming[] = tokens.map((word, wi) => ({
        word,
        startSec: Number((line.time + wi * step).toFixed(2)),
        endSec: Number((line.time + (wi + 1) * step).toFixed(2)),
      }));
      return {
        startSec: line.time,
        endSec: Number((line.time + lineDuration).toFixed(2)),
        text: line.text,
        words,
        chords: inferChordsForLine(idx, trackSeed),
        romanization: romanizeLyricLine(line.text),
      };
    });
  }

  if (lyrics.plain && lyrics.plain.trim().length > 0) {
    const rawLines = lyrics.plain
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const totalDur = durationSec > 10 ? durationSec : rawLines.length * 4;
    const stepLine = rawLines.length > 0 ? totalDur / rawLines.length : 4;
    return rawLines.map((text, idx) => {
      const startSec = Number((idx * stepLine).toFixed(2));
      const endSec = Number(((idx + 1) * stepLine).toFixed(2));
      const tokens = text.split(/\s+/).filter(Boolean);
      const stepWord = tokens.length > 0 ? stepLine / tokens.length : stepLine;
      const words: WordTiming[] = tokens.map((word, wi) => ({
        word,
        startSec: Number((startSec + wi * stepWord).toFixed(2)),
        endSec: Number((startSec + (wi + 1) * stepWord).toFixed(2)),
      }));
      return {
        startSec,
        endSec,
        text,
        words,
        chords: inferChordsForLine(idx, trackSeed),
        romanization: romanizeLyricLine(text),
      };
    });
  }

  return [];
}

function transposeRoot(root: string, semitones: number): string {
  const normalized = FLAT_TO_SHARP[root] || root;
  const idx = CHROMATIC_SHARP.indexOf(normalized as (typeof CHROMATIC_SHARP)[number]);
  if (idx < 0) return root;
  const nextIdx = ((idx + semitones) % 12 + 12) % 12;
  return CHROMATIC_SHARP[nextIdx];
}

export function clampTransposeSemitones(semitones: number): number {
  if (!Number.isFinite(semitones)) return 0;
  return Math.max(-6, Math.min(6, Math.round(semitones)));
}

/**
 * Transposes any guitar/piano/ukulele chord (including slash chords like C#m7/G#) by semitones.
 */
export function transposeChord(chord: string, semitones: number): string {
  const clean = chord.trim();
  if (!clean || semitones === 0) return clean;
  const slashParts = clean.split('/');
  const main = slashParts[0];
  const m = main.match(/^([A-G][#b]?)(.*)$/);
  if (!m) return clean;
  const transposedMain = `${transposeRoot(m[1], semitones)}${m[2]}`;
  if (slashParts.length === 2) {
    const bm = slashParts[1].match(/^([A-G][#b]?)(.*)$/);
    if (bm) {
      return `${transposedMain}/${transposeRoot(bm[1], semitones)}${bm[2]}`;
    }
  }
  return transposedMain;
}

export function computeCapoFret(transposeSemitones: number): number {
  return (12 - (((transposeSemitones % 12) + 12) % 12)) % 12;
}

/**
 * Given sounding chords and a Capo fret (0..7), computes the easier physical open chord shapes to finger.
 */
export function computeCapoChords(chords: readonly string[], capoFret: number): string[] {
  const safeCapo = Math.max(0, Math.min(7, Math.round(capoFret || 0)));
  if (safeCapo === 0) return [...chords];
  return chords.map((ch) => transposeChord(ch, -safeCapo));
}

/**
 * Estimates deterministic root key, scale, BPM, and chord progression from track metadata & lyric cadence.
 */
export function detectTrackKeyAndBpm(
  trackSeed: string,
  lines?: ReadonlyArray<{ startSec?: number; time?: number; text?: string }>,
  durationSec = 180
): TrackKeyBpmInfo {
  const seedHash = hashString(trackSeed || 'refourx');
  const progression = PROGRESSION_BANK[seedHash % PROGRESSION_BANK.length];
  const firstChord = progression[0] || 'C';
  const isMinor = /m(?!aj)/i.test(firstChord);
  const rootKey = firstChord.replace(/m(?!aj).*$/i, '') || 'C';

  // Estimate BPM from lyric line density when available, otherwise deterministic musical range (76..138 BPM)
  let bpm = 78 + (seedHash % 58);
  if (lines && lines.length >= 6 && durationSec > 30) {
    const lineRate = lines.length / (durationSec / 60); // lines per minute
    const estimated = Math.round(Math.max(68, Math.min(156, lineRate * 5.2)));
    bpm = Math.round(estimated * 0.6 + bpm * 0.4);
  }

  const sharpKey = /[#b]/.test(firstChord);
  const recommendedCapo = sharpKey ? 1 : 0;

  return {
    rootKey,
    scale: isMinor ? 'minor' : 'major',
    bpm,
    progression,
    recommendedCapo,
  };
}

/** Basic guitar fret fingerings (-1 = muted, 0 = open, 1..N = fret) */
export const GUITAR_CHORD_FINGERINGS: Readonly<Record<string, readonly number[]>> = {
  C: [-1, 3, 2, 0, 1, 0],
  G: [3, 2, 0, 0, 0, 3],
  D: [-1, -1, 0, 2, 3, 2],
  Am: [-1, 0, 2, 2, 1, 0],
  Em: [0, 2, 2, 0, 0, 0],
  F: [1, 3, 3, 2, 1, 1],
  Dm: [-1, -1, 0, 2, 3, 1],
  E: [0, 2, 2, 1, 0, 0],
  A: [-1, 0, 2, 2, 2, 0],
  Bm: [-1, 2, 4, 4, 3, 2],
  'F#m': [2, 4, 4, 2, 2, 2],
  'C#m': [-1, 4, 6, 6, 5, 4],
  B7: [-1, 2, 1, 2, 0, 2],
  B: [-1, 2, 4, 4, 4, 2],
  'C#': [-1, 4, 6, 6, 6, 4],
  'D#': [-1, -1, 1, 3, 4, 3],
  'F#': [2, 4, 4, 3, 2, 2],
  'G#': [4, 6, 6, 5, 4, 4],
  'A#': [-1, 1, 3, 3, 3, 1],
  Cm: [-1, 3, 5, 5, 4, 3],
  Gm: [3, 5, 5, 3, 3, 3],
  Fm: [1, 3, 3, 1, 1, 1],
  'G#m': [4, 6, 6, 4, 4, 4],
  'A#m': [-1, 1, 3, 3, 2, 1],
  'D#m': [-1, -1, 1, 3, 4, 2],
  G7: [3, 2, 0, 0, 0, 1],
  C7: [-1, 3, 2, 3, 1, 0],
  D7: [-1, -1, 0, 2, 1, 2],
  E7: [0, 2, 0, 1, 0, 0],
  A7: [-1, 0, 2, 0, 2, 0],
  Am7: [-1, 0, 2, 0, 1, 0],
  Dm7: [-1, -1, 0, 2, 1, 1],
  Em7: [0, 2, 2, 0, 3, 0],
  Cmaj7: [-1, 3, 2, 0, 0, 0],
  Fmaj7: [-1, -1, 3, 2, 1, 0],
  Gmaj7: [3, 2, 0, 0, 0, 2],
  Cadd9: [-1, 3, 2, 0, 3, 3],
  Dsus4: [-1, -1, 0, 2, 3, 3],
  Asus2: [-1, 0, 2, 2, 0, 0],
};

const GUITAR_CHORD_DETAILS: Readonly<Record<string, Omit<GuitarChordDiagram, 'name'>>> = {
  C: { frets: [-1, 3, 2, 0, 1, 0], fingers: [0, 3, 2, 0, 1, 0], baseFret: 1 },
  G: { frets: [3, 2, 0, 0, 0, 3], fingers: [2, 1, 0, 0, 0, 3], baseFret: 1 },
  D: { frets: [-1, -1, 0, 2, 3, 2], fingers: [0, 0, 0, 1, 3, 2], baseFret: 1 },
  Am: { frets: [-1, 0, 2, 2, 1, 0], fingers: [0, 0, 2, 3, 1, 0], baseFret: 1 },
  Em: { frets: [0, 2, 2, 0, 0, 0], fingers: [0, 2, 3, 0, 0, 0], baseFret: 1 },
  F: { frets: [1, 3, 3, 2, 1, 1], fingers: [1, 3, 4, 2, 1, 1], baseFret: 1, barre: { fret: 1, fromString: 0, toString: 5 } },
  Dm: { frets: [-1, -1, 0, 2, 3, 1], fingers: [0, 0, 0, 2, 3, 1], baseFret: 1 },
  E: { frets: [0, 2, 2, 1, 0, 0], fingers: [0, 2, 3, 1, 0, 0], baseFret: 1 },
  A: { frets: [-1, 0, 2, 2, 2, 0], fingers: [0, 0, 1, 2, 3, 0], baseFret: 1 },
  Bm: { frets: [-1, 2, 4, 4, 3, 2], fingers: [0, 1, 3, 4, 2, 1], baseFret: 2, barre: { fret: 2, fromString: 1, toString: 5 } },
  'F#m': { frets: [2, 4, 4, 2, 2, 2], fingers: [1, 3, 4, 1, 1, 1], baseFret: 2, barre: { fret: 2, fromString: 0, toString: 5 } },
  'C#m': { frets: [-1, 4, 6, 6, 5, 4], fingers: [0, 1, 3, 4, 2, 1], baseFret: 4, barre: { fret: 4, fromString: 1, toString: 5 } },
  B7: { frets: [-1, 2, 1, 2, 0, 2], fingers: [0, 2, 1, 3, 0, 4], baseFret: 1 },
  B: { frets: [-1, 2, 4, 4, 4, 2], fingers: [0, 1, 2, 3, 4, 1], baseFret: 2, barre: { fret: 2, fromString: 1, toString: 5 } },
  'C#': { frets: [-1, 4, 6, 6, 6, 4], fingers: [0, 1, 2, 3, 4, 1], baseFret: 4, barre: { fret: 4, fromString: 1, toString: 5 } },
  'D#': { frets: [-1, -1, 1, 3, 4, 3], fingers: [0, 0, 1, 2, 4, 3], baseFret: 1 },
  'F#': { frets: [2, 4, 4, 3, 2, 2], fingers: [1, 3, 4, 2, 1, 1], baseFret: 2, barre: { fret: 2, fromString: 0, toString: 5 } },
  'G#': { frets: [4, 6, 6, 5, 4, 4], fingers: [1, 3, 4, 2, 1, 1], baseFret: 4, barre: { fret: 4, fromString: 0, toString: 5 } },
  'A#': { frets: [-1, 1, 3, 3, 3, 1], fingers: [0, 1, 2, 3, 4, 1], baseFret: 1, barre: { fret: 1, fromString: 1, toString: 5 } },
  Cm: { frets: [-1, 3, 5, 5, 4, 3], fingers: [0, 1, 3, 4, 2, 1], baseFret: 3, barre: { fret: 3, fromString: 1, toString: 5 } },
  Gm: { frets: [3, 5, 5, 3, 3, 3], fingers: [1, 3, 4, 1, 1, 1], baseFret: 3, barre: { fret: 3, fromString: 0, toString: 5 } },
  Fm: { frets: [1, 3, 3, 1, 1, 1], fingers: [1, 3, 4, 1, 1, 1], baseFret: 1, barre: { fret: 1, fromString: 0, toString: 5 } },
  'G#m': { frets: [4, 6, 6, 4, 4, 4], fingers: [1, 3, 4, 1, 1, 1], baseFret: 4, barre: { fret: 4, fromString: 0, toString: 5 } },
  'A#m': { frets: [-1, 1, 3, 3, 2, 1], fingers: [0, 1, 3, 4, 2, 1], baseFret: 1, barre: { fret: 1, fromString: 1, toString: 5 } },
  'D#m': { frets: [-1, -1, 1, 3, 4, 2], fingers: [0, 0, 1, 3, 4, 2], baseFret: 1 },
  G7: { frets: [3, 2, 0, 0, 0, 1], fingers: [3, 2, 0, 0, 0, 1], baseFret: 1 },
  C7: { frets: [-1, 3, 2, 3, 1, 0], fingers: [0, 3, 2, 4, 1, 0], baseFret: 1 },
  D7: { frets: [-1, -1, 0, 2, 1, 2], fingers: [0, 0, 0, 2, 1, 3], baseFret: 1 },
  E7: { frets: [0, 2, 0, 1, 0, 0], fingers: [0, 2, 0, 1, 0, 0], baseFret: 1 },
  A7: { frets: [-1, 0, 2, 0, 2, 0], fingers: [0, 0, 2, 0, 3, 0], baseFret: 1 },
  Am7: { frets: [-1, 0, 2, 0, 1, 0], fingers: [0, 0, 2, 0, 1, 0], baseFret: 1 },
  Dm7: { frets: [-1, -1, 0, 2, 1, 1], fingers: [0, 0, 0, 2, 1, 1], baseFret: 1 },
  Em7: { frets: [0, 2, 2, 0, 3, 0], fingers: [0, 1, 2, 0, 3, 0], baseFret: 1 },
  Cmaj7: { frets: [-1, 3, 2, 0, 0, 0], fingers: [0, 3, 2, 0, 0, 0], baseFret: 1 },
  Fmaj7: { frets: [-1, -1, 3, 2, 1, 0], fingers: [0, 0, 3, 2, 1, 0], baseFret: 1 },
  Gmaj7: { frets: [3, 2, 0, 0, 0, 2], fingers: [3, 1, 0, 0, 0, 2], baseFret: 1 },
  Cadd9: { frets: [-1, 3, 2, 0, 3, 3], fingers: [0, 2, 1, 0, 3, 4], baseFret: 1 },
  Dsus4: { frets: [-1, -1, 0, 2, 3, 3], fingers: [0, 0, 0, 1, 2, 3], baseFret: 1 },
  Asus2: { frets: [-1, 0, 2, 2, 0, 0], fingers: [0, 0, 1, 2, 0, 0], baseFret: 1 },
};

/**
 * Resolves a complete SVG guitar chord fingering diagram for any chord name (including flats & slash chords).
 */
export function getGuitarChordDiagram(chordName: string): GuitarChordDiagram {
  const clean = chordName.trim();
  const baseChord = clean.split('/')[0];
  const m = baseChord.match(/^([A-G][#b]?)(.*)$/);
  const normalizedRoot = m ? (FLAT_TO_SHARP[m[1]] || m[1]) : baseChord;
  const suffix = m ? m[2] : '';
  const lookupKey = `${normalizedRoot}${suffix}`;

  const exact = GUITAR_CHORD_DETAILS[lookupKey];
  if (exact) {
    return { name: clean, ...exact };
  }

  // Fallback to minor or major triad of the normalized root
  const isMinor = /^m(?!aj)/i.test(suffix);
  const triadKey = isMinor ? `${normalizedRoot}m` : normalizedRoot;
  const fallback = GUITAR_CHORD_DETAILS[triadKey] || GUITAR_CHORD_DETAILS.C;
  return { name: clean, ...fallback };
}

const UKULELE_CHORD_DETAILS: Readonly<Record<string, Omit<UkuleleChordDiagram, 'name'>>> = {
  C: { frets: [0, 0, 0, 3], fingers: [0, 0, 0, 3], baseFret: 1 },
  G: { frets: [0, 2, 3, 2], fingers: [0, 1, 3, 2], baseFret: 1 },
  D: { frets: [2, 2, 2, 0], fingers: [1, 2, 3, 0], baseFret: 1 },
  Am: { frets: [2, 0, 0, 0], fingers: [2, 0, 0, 0], baseFret: 1 },
  Em: { frets: [0, 4, 3, 2], fingers: [0, 3, 2, 1], baseFret: 1 },
  F: { frets: [2, 0, 1, 0], fingers: [2, 0, 1, 0], baseFret: 1 },
  Dm: { frets: [2, 2, 1, 0], fingers: [2, 3, 1, 0], baseFret: 1 },
  E: { frets: [1, 4, 0, 2], fingers: [1, 4, 0, 2], baseFret: 1 },
  A: { frets: [2, 1, 0, 0], fingers: [2, 1, 0, 0], baseFret: 1 },
  Bm: { frets: [4, 2, 2, 2], fingers: [3, 1, 1, 1], baseFret: 2, barre: { fret: 2, fromString: 1, toString: 3 } },
  'F#m': { frets: [2, 1, 2, 0], fingers: [2, 1, 3, 0], baseFret: 1 },
  'C#m': { frets: [6, 4, 4, 4], fingers: [3, 1, 1, 1], baseFret: 4, barre: { fret: 4, fromString: 1, toString: 3 } },
  B: { frets: [4, 3, 2, 2], fingers: [3, 2, 1, 1], baseFret: 2, barre: { fret: 2, fromString: 2, toString: 3 } },
  B7: { frets: [2, 3, 2, 2], fingers: [1, 2, 1, 1], baseFret: 2, barre: { fret: 2, fromString: 0, toString: 3 } },
  G7: { frets: [0, 2, 1, 2], fingers: [0, 2, 1, 3], baseFret: 1 },
  C7: { frets: [0, 0, 0, 1], fingers: [0, 0, 0, 1], baseFret: 1 },
  D7: { frets: [2, 2, 2, 3], fingers: [1, 1, 1, 2], baseFret: 1 },
  E7: { frets: [1, 2, 0, 2], fingers: [1, 2, 0, 3], baseFret: 1 },
  A7: { frets: [0, 1, 0, 0], fingers: [0, 1, 0, 0], baseFret: 1 },
  Am7: { frets: [0, 0, 0, 0], fingers: [0, 0, 0, 0], baseFret: 1 },
  Cm: { frets: [0, 3, 3, 3], fingers: [0, 1, 2, 3], baseFret: 1 },
  Gm: { frets: [0, 2, 3, 1], fingers: [0, 2, 3, 1], baseFret: 1 },
  Fm: { frets: [1, 0, 1, 3], fingers: [1, 0, 2, 4], baseFret: 1 },
  'C#': { frets: [1, 1, 1, 4], fingers: [1, 1, 1, 4], baseFret: 1, barre: { fret: 1, fromString: 0, toString: 2 } },
  'D#': { frets: [0, 3, 3, 1], fingers: [0, 2, 3, 1], baseFret: 1 },
  'F#': { frets: [3, 1, 2, 1], fingers: [3, 1, 2, 1], baseFret: 1, barre: { fret: 1, fromString: 1, toString: 3 } },
  'G#': { frets: [5, 3, 4, 3], fingers: [3, 1, 2, 1], baseFret: 3, barre: { fret: 3, fromString: 1, toString: 3 } },
  'A#': { frets: [3, 2, 1, 1], fingers: [3, 2, 1, 1], baseFret: 1, barre: { fret: 1, fromString: 2, toString: 3 } },
};

/**
 * Resolves a 4-string Ukulele (G-C-E-A) SVG fingering diagram for any chord name.
 */
export function getUkuleleChordDiagram(chordName: string): UkuleleChordDiagram {
  const clean = chordName.trim();
  const baseChord = clean.split('/')[0];
  const m = baseChord.match(/^([A-G][#b]?)(.*)$/);
  const normalizedRoot = m ? (FLAT_TO_SHARP[m[1]] || m[1]) : baseChord;
  const suffix = m ? m[2] : '';
  const lookupKey = `${normalizedRoot}${suffix}`;

  const exact = UKULELE_CHORD_DETAILS[lookupKey];
  if (exact) return { name: clean, ...exact };

  const isMinor = /^m(?!aj)/i.test(suffix);
  const triadKey = isMinor ? `${normalizedRoot}m` : normalizedRoot;
  const fallback = UKULELE_CHORD_DETAILS[triadKey] || UKULELE_CHORD_DETAILS.C;
  return { name: clean, ...fallback };
}

// ============================================================================
// ON-DEVICE ROMANIZATION (Japanese Kana, Korean Hangul, Arabic, Mandarin CJK)
// ============================================================================

const KANA_TO_ROMAJI: Record<string, string> = {
  あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o',
  か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
  さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so',
  た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to',
  な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no',
  は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'he', ほ: 'ho',
  ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo',
  や: 'ya', ゆ: 'yu', よ: 'yo',
  ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro',
  わ: 'wa', を: 'wo', ん: 'n',
  が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go',
  ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
  だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do',
  ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo',
  ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po',
  ア: 'a', イ: 'i', ウ: 'u', エ: 'e', オ: 'o',
  カ: 'ka', キ: 'ki', ク: 'ku', ケ: 'ke', コ: 'ko',
  サ: 'sa', シ: 'shi', ス: 'su', セ: 'se', ソ: 'so',
  タ: 'ta', チ: 'chi', ツ: 'tsu', テ: 'te', ト: 'to',
  ナ: 'na', ニ: 'ni', ヌ: 'nu', ネ: 'ne', ノ: 'no',
  ハ: 'ha', ヒ: 'hi', フ: 'fu', ヘ: 'he', ホ: 'ho',
  マ: 'ma', ミ: 'mi', ム: 'mu', メ: 'me', モ: 'mo',
  ヤ: 'ya', ユ: 'yu', ヨ: 'yo',
  ラ: 'ra', リ: 'ri', ル: 'ru', レ: 're', ロ: 'ro',
  ワ: 'wa', ヲ: 'wo', ン: 'n', ー: '-',
};

const HANGUL_INITIAL = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'];
const HANGUL_MEDIAL = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i'];
const HANGUL_FINAL = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't'];

const ARABIC_MAP: Record<string, string> = {
  ا: 'a', أ: 'a', إ: 'i', آ: 'aa', ب: 'b', ت: 't', ث: 'th', ج: 'j', ح: 'h', خ: 'kh',
  د: 'd', ذ: 'dh', ر: 'r', ز: 'z', س: 's', ش: 'sh', ص: 's', ض: 'd', ط: 't', ظ: 'z',
  ع: "'", غ: 'gh', ف: 'f', ق: 'q', ك: 'k', ل: 'l', م: 'm', ن: 'n', ه: 'h', و: 'w',
  ي: 'y', ى: 'a', ة: 'a', ء: "'",
};

const COMMON_CJK_PINYIN: Record<string, string> = {
  我: 'wo', 你: 'ni', 他: 'ta', 她: 'ta', 爱: 'ai', 心: 'xin', 月: 'yue', 夜: 'ye',
  光: 'guang', 梦: 'meng', 风: 'feng', 雨: 'yu', 天: 'tian', 空: 'kong', 星: 'xing',
  海: 'hai', 花: 'hua', 人: 'ren', 生: 'sheng', 的: 'de', 不: 'bu', 在: 'zai', 有: 'you',
};

/**
 * Transliterates Japanese, Korean, Arabic, or Mandarin lyrics into readable Latin romanization.
 * Returns null if the line is already Latin script.
 */
export function romanizeLyricLine(text: string): string | null {
  if (!text || !/[\u3040-\u30ff\uac00-\ud7a3\u0600-\u06ff\u4e00-\u9fff]/.test(text)) {
    return null;
  }

  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const code = ch.charCodeAt(0);

    // Korean Hangul syllable block decomposition
    if (code >= 0xac00 && code <= 0xd7a3) {
      const sIndex = code - 0xac00;
      const l = Math.floor(sIndex / 588);
      const v = Math.floor((sIndex % 588) / 28);
      const t = sIndex % 28;
      out += `${HANGUL_INITIAL[l] || ''}${HANGUL_MEDIAL[v] || ''}${HANGUL_FINAL[t] || ''}`;
      continue;
    }

    if (KANA_TO_ROMAJI[ch]) {
      out += KANA_TO_ROMAJI[ch];
      continue;
    }

    if (ARABIC_MAP[ch]) {
      out += ARABIC_MAP[ch];
      continue;
    }

    if (COMMON_CJK_PINYIN[ch]) {
      out += `${COMMON_CJK_PINYIN[ch]} `;
      continue;
    }

    out += ch;
  }

  return out.replace(/\s+/g, ' ').trim();
}

// ============================================================================
// ON-DEVICE LYRIC TRANSLATION HELPER (ID <-> EN)
// ============================================================================

const EN_TO_ID_DICT: Record<string, string> = {
  i: 'aku', me: 'aku', my: 'milikku', you: 'kamu', your: 'milikmu', we: 'kita', our: 'kita',
  they: 'mereka', love: 'cinta', heart: 'hati', night: 'malam', day: 'hari', sky: 'langit',
  stars: 'bintang', star: 'bintang', moon: 'bulan', sun: 'matahari', rain: 'hujan',
  time: 'waktu', forever: 'selamanya', never: 'tidak pernah', always: 'selalu',
  stay: 'tinggal', go: 'pergi', come: 'datang', back: 'kembali', home: 'rumah',
  feel: 'merasa', know: 'tahu', want: 'ingin', need: 'butuh', miss: 'rindu',
  dream: 'mimpi', light: 'cahaya', dark: 'gelap', eyes: 'mata', hand: 'tangan',
  world: 'dunia', life: 'hidup', song: 'lagu', music: 'musik', voice: 'suara',
  together: 'bersama', alone: 'sendiri', away: 'jauh', here: 'di sini', there: 'di sana',
  when: 'saat', where: 'di mana', why: 'mengapa', how: 'bagaimana', all: 'semua',
  only: 'hanya', still: 'masih', again: 'lagi', now: 'sekarang', tonight: 'malam ini',
  hold: 'genggam', let: 'biarkan', fall: 'jatuh', fly: 'terbang', shine: 'bersinar',
  remember: 'ingat', forget: 'lupa', wait: 'menunggu', waiting: 'menunggu',
  baby: 'sayang', darling: 'sayang', goodbye: 'selamat tinggal', hello: 'halo',
  and: 'dan', but: 'tapi', with: 'dengan', without: 'tanpa', in: 'di dalam', on: 'di atas',
  for: 'untuk', to: 'ke', from: 'dari', of: 'dari', the: '', a: '', is: 'adalah', are: 'adalah',
  was: 'dulu', will: 'akan', can: 'bisa', could: 'bisa', would: 'akan', not: 'tidak',
  dont: 'jangan', "don't": 'jangan', cant: 'tak bisa', "can't": 'tak bisa',
};

const ID_TO_EN_DICT: Record<string, string> = {
  aku: 'I', ku: 'I', kamu: 'you', kau: 'you', kita: 'we', mereka: 'they',
  cinta: 'love', hati: 'heart', malam: 'night', hari: 'day', langit: 'sky',
  bintang: 'stars', bulan: 'moon', matahari: 'sun', hujan: 'rain', waktu: 'time',
  selamanya: 'forever', selalu: 'always', tidak: 'not', tak: 'not', jangan: "don't",
  pergi: 'go', pulang: 'go home', datang: 'come', kembali: 'return', rumah: 'home',
  rasa: 'feel', tahu: 'know', ingin: 'want', rindu: 'miss', mimpi: 'dream',
  cahaya: 'light', gelap: 'dark', mata: 'eyes', tangan: 'hand', dunia: 'world',
  hidup: 'life', lagu: 'song', suara: 'voice', bersama: 'together', sendiri: 'alone',
  jauh: 'far away', sini: 'here', sana: 'there', saat: 'when', ketika: 'when',
  semua: 'all', hanya: 'only', masih: 'still', lagi: 'again', sekarang: 'now',
  jalan: 'road', langkah: 'step', tenang: 'calm', diam: 'silent', senyum: 'smile',
  tangis: 'tears', luka: 'wound', bahagia: 'happy', sedih: 'sad', hilang: 'lost',
  dan: 'and', tapi: 'but', dengan: 'with', tanpa: 'without', di: 'in', ke: 'to',
  dari: 'from', untuk: 'for', yang: 'that', ini: 'this', itu: 'that', akan: 'will',
  bisa: 'can', belum: 'not yet', sudah: 'already', pernah: 'ever',
};

export function translateLyricLine(text: string, targetLang: 'id' | 'en'): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  const dict = targetLang === 'id' ? EN_TO_ID_DICT : ID_TO_EN_DICT;
  const words = trimmed.split(/\s+/);
  let matchedCount = 0;

  const translated = words
    .map((raw) => {
      const clean = raw.toLowerCase().replace(/^[^a-z']+|[^a-z']+$/gi, '');
      if (clean && Object.prototype.hasOwnProperty.call(dict, clean)) {
        matchedCount++;
        return dict[clean];
      }
      return raw;
    })
    .filter(Boolean)
    .join(' ');

  if (matchedCount === 0) {
    return targetLang === 'id' ? `Terjemahan (ID): ${trimmed}` : `Translation (EN): ${trimmed}`;
  }
  return translated.charAt(0).toUpperCase() + translated.slice(1);
}

// ============================================================================
// TIMED MOMENTS STORAGE
// ============================================================================

const MOMENTS_KEY = 'takt_timed_moments_v1';
let memoryMoments: TimedMoment[] = [];

export function loadTimedMoments(): TimedMoment[] {
  try {
    const raw = readSafeStorage(MOMENTS_KEY);
    if (!raw) return [...memoryMoments];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as TimedMoment[]) : [];
  } catch {
    return [...memoryMoments];
  }
}

export function getTrackTimedMoments(trackId: string): TimedMoment[] {
  return loadTimedMoments()
    .filter((m) => m.trackId === trackId)
    .sort((a, b) => a.positionSec - b.positionSec);
}

export function saveTimedMoment(moment: Omit<TimedMoment, 'id' | 'createdAt'>): TimedMoment {
  const created: TimedMoment = {
    ...moment,
    note: moment.note.replace(/[<>]/g, '').trim().slice(0, 160),
    id: `tm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: Date.now(),
  };
  const next = [created, ...loadTimedMoments()].slice(0, 200);
  memoryMoments = next;
  writeSafeStorage(MOMENTS_KEY, JSON.stringify(next));
  return created;
}

export function deleteTimedMoment(id: string): void {
  const next = loadTimedMoments().filter((m) => m.id !== id);
  memoryMoments = next;
  writeSafeStorage(MOMENTS_KEY, JSON.stringify(next));
}
