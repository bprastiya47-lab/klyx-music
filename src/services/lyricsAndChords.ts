/**
 * Milestone 3.1: Next-Gen Word-by-Word Karaoke Lyrics, Chord Transposer, Capo Helper & Timed Moments.
 */

export interface WordTiming {
  word: string;
  startSec: number;
  endSec: number;
}

export interface KaraokeLine {
  startSec: number;
  text: string;
  words: WordTiming[];
  chords?: string[];
  translation?: string;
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
 * Automatically interpolates word timings when enhanced word tags are absent.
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

    const enhancedMatches = [...entry.rawBody.matchAll(/<(\d{1,2}):(\d{2}(?:\.\d{1,3})?)>\s*([^<]+)/g)];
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
      return {
        startSec: entry.startSec,
        text: words.map((w) => w.word).join(' '),
        words,
      };
    }

    // Standard LRC: interpolate smoothly per word across lineDuration
    const tokens = entry.rawBody.split(/\s+/).filter(Boolean);
    const step = tokens.length > 0 ? lineDuration / tokens.length : lineDuration;
    const words: WordTiming[] = tokens.map((word, wi) => ({
      word,
      startSec: Number((entry.startSec + wi * step).toFixed(2)),
      endSec: Number((entry.startSec + (wi + 1) * step).toFixed(2)),
    }));

    return {
      startSec: entry.startSec,
      text: entry.rawBody,
      words,
    };
  });
}

function transposeRoot(root: string, semitones: number): string {
  const normalized = FLAT_TO_SHARP[root] || root;
  const idx = CHROMATIC_SHARP.indexOf(normalized as (typeof CHROMATIC_SHARP)[number]);
  if (idx < 0) return root;
  const nextIdx = ((idx + semitones) % 12 + 12) % 12;
  return CHROMATIC_SHARP[nextIdx];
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
  return ((12 - (transposeSemitones % 12)) % 12);
}

/** Basic guitar fret fingerings (-1 = muted, 0 = open, 1..5 = fret) */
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
};

const MOMENTS_KEY = 'takt_timed_moments_v1';
let memoryMoments: TimedMoment[] = [];

export function loadTimedMoments(): TimedMoment[] {
  try {
    if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') {
      return [...memoryMoments];
    }
    const raw = localStorage.getItem(MOMENTS_KEY);
    if (!raw) return [...memoryMoments];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as TimedMoment[]) : [];
  } catch {
    return [...memoryMoments];
  }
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
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
      localStorage.setItem(MOMENTS_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore
  }
  return created;
}
