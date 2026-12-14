import { answerListeningStats, type LeoStatsScope } from './leoCatalogRag';
import type { VoiceLanguage } from './intentParser';

export type { LeoStatsScope };
export { answerListeningStats as answerListeningStatsQuery };

export interface MiniKnowledgeAnswer {
  category: 'calculator' | 'time' | 'dictionary' | 'stats';
  answer: string;
}

// ---------------------------------------------------------------------------
// 1. Safe Recursive-Descent Math Evaluator (ZERO eval / ZERO Function)
// ---------------------------------------------------------------------------

interface MathToken {
  type: 'number' | 'op' | 'lparen' | 'rparen';
  value: string;
}

function normalizeMathPhrase(raw: string): string {
  let s = raw
    .toLowerCase()
    .replace(/[?!]/g, ' ')
    .replace(/^(?:berapa(?:kah)?|hitung(?:kan)?|coba\s+hitung|hasil(?:\s+dari)?|kalkulator|what\s+is|calculate|compute)\s+/i, '')
    .trim();

  // Percentage phrase: "15% dari 240000" / "15 persen dari 240.000" / "15% of 240000"
  s = s.replace(
    /(\d+(?:[.,]\d+)?)\s*(?:%|persen|percent)\s*(?:dari|of)\s*(\d[\d.,]*)/gi,
    (_m, pct: string, base: string) => `(${pct} / 100) * ${base}`
  );
  // Standalone percentage number: "15%" -> "(15 / 100)"
  s = s.replace(/(\d+(?:[.,]\d+)?)\s*(?:%|persen|percent)\b/gi, '($1 / 100)');

  // Indonesian & English word operators
  s = s
    .replace(/\b(?:ditambah|tambah|plus)\b/gi, '+')
    .replace(/\b(?:dikurangi|dikurang|kurang|minus)\b/gi, '-')
    .replace(/\b(?:dikali(?:kan)?|kali|times|multiplied\s+by)\b/gi, '*')
    .replace(/\b(?:dibagi|bagi|divided\s+by)\b/gi, '/')
    .replace(/\b(?:modulo|mod|sisa\s+bagi)\b/gi, '%');

  // Remove thousand separators like 240.000 or 1,250,000 before decimal normalization
  s = s.replace(/\b(\d{1,3}(?:\.\d{3})+)\b/g, (m) => m.replace(/\./g, ''));
  s = s.replace(/\b(\d{1,3}(?:,\d{3})+)\b/g, (m) => m.replace(/,/g, ''));
  // Indonesian decimal comma (e.g. "2,5") -> "2.5"
  s = s.replace(/(\d),(\d)/g, '$1.$2');
  // Multiply shorthand "x" / "×" / "÷" between numbers or parens
  s = s.replace(/[×]/g, '*').replace(/[÷]/g, '/');
  s = s.replace(/(\d|\))\s*x\s*(\d|\()/gi, '$1 * $2');

  return s.trim();
}

function tokenizeMath(expr: string): MathToken[] | null {
  if (!expr || expr.length > 160) return null;
  const tokens: MathToken[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let start = i;
      let dotCount = 0;
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        if (expr[i] === '.') dotCount += 1;
        if (dotCount > 1) return null;
        i += 1;
      }
      const numStr = expr.slice(start, i);
      if (numStr === '.') return null;
      tokens.push({ type: 'number', value: numStr });
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '%') {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen', value: ch });
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen', value: ch });
      i += 1;
      continue;
    }
    return null;
  }
  return tokens;
}

export function evaluateSafeMathExpression(rawInput: string): { value: number; formatted: string } | null {
  const normalized = normalizeMathPhrase(rawInput);
  const tokens = tokenizeMath(normalized);
  if (!tokens || tokens.length === 0) return null;

  // Must contain at least one operator so plain numbers aren't hijacked
  const hasOperator = tokens.some((t) => t.type === 'op');
  if (!hasOperator) return null;

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseExpression = (): number | null => {
    let left = parseTerm();
    if (left === null) return null;
    while (peek()?.type === 'op' && (peek()!.value === '+' || peek()!.value === '-')) {
      const op = consume().value;
      const right = parseTerm();
      if (right === null) return null;
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number | null => {
    let left = parseUnary();
    if (left === null) return null;
    while (
      peek()?.type === 'op' &&
      (peek()!.value === '*' || peek()!.value === '/' || peek()!.value === '%')
    ) {
      const op = consume().value;
      const right = parseUnary();
      if (right === null) return null;
      if ((op === '/' || op === '%') && right === 0) return null;
      if (op === '*') left *= right;
      else if (op === '/') left /= right;
      else left %= right;
    }
    return left;
  };

  const parseUnary = (): number | null => {
    const tok = peek();
    if (tok?.type === 'op' && (tok.value === '+' || tok.value === '-')) {
      consume();
      const val = parseUnary();
      if (val === null) return null;
      return tok.value === '-' ? -val : val;
    }
    return parsePrimary();
  };

  const parsePrimary = (): number | null => {
    const tok = peek();
    if (!tok) return null;
    if (tok.type === 'number') {
      consume();
      const n = Number(tok.value);
      return Number.isFinite(n) ? n : null;
    }
    if (tok.type === 'lparen') {
      consume();
      const inner = parseExpression();
      if (inner === null || peek()?.type !== 'rparen') return null;
      consume();
      return inner;
    }
    return null;
  };

  const value = parseExpression();
  if (value === null || pos !== tokens.length || !Number.isFinite(value)) return null;

  const rounded = Math.abs(value - Math.round(value)) < 1e-9 ? Math.round(value) : Number(value.toFixed(4));
  const formatted = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 4 }).format(rounded);
  return { value: rounded, formatted };
}

// ---------------------------------------------------------------------------
// 2. Local Time & Date Answers
// ---------------------------------------------------------------------------

const DAYS_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const MONTHS_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
const DAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function answerTimeOrDateQuery(
  raw: string,
  lang: VoiceLanguage = 'id-ID',
  now: Date = new Date()
): string | null {
  const lower = raw.toLowerCase();
  const isEn = lang === 'en-US';

  if (/\b(?:jam\s+berapa|pukul\s+berapa|waktu\s+sekarang|what\s+time|current\s+time)\b/i.test(lower)) {
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    return isEn
      ? `It's ${hh}:${mm} local time right now.`
      : `Sekarang pukul ${hh}.${mm} waktu lokal.`;
  }

  if (/\b(?:besok\s+(?:hari|tanggal)|hari\s+apa\s+besok|tanggal\s+besok|what\s+day\s+is\s+tomorrow|tomorrow(?:'s)?\s+date)\b/i.test(lower)) {
    const tomorrow = new Date(now.getTime() + 86_400_000);
    if (isEn) {
      return `Tomorrow is ${DAYS_EN[tomorrow.getDay()]}, ${MONTHS_EN[tomorrow.getMonth()]} ${tomorrow.getDate()}, ${tomorrow.getFullYear()}.`;
    }
    return `Besok hari ${DAYS_ID[tomorrow.getDay()]}, ${tomorrow.getDate()} ${MONTHS_ID[tomorrow.getMonth()]} ${tomorrow.getFullYear()}.`;
  }

  if (/\b(?:tanggal\s+berapa|hari\s+apa(?:\s+hari\s+ini|\s+sekarang)?|hari\s+ini\s+(?:hari|tanggal)|today(?:'s)?\s+date|what\s+day\s+is\s+it)\b/i.test(lower)) {
    if (isEn) {
      return `Today is ${DAYS_EN[now.getDay()]}, ${MONTHS_EN[now.getMonth()]} ${now.getDate()}, ${now.getFullYear()}.`;
    }
    return `Hari ini ${DAYS_ID[now.getDay()]}, ${now.getDate()} ${MONTHS_ID[now.getMonth()]} ${now.getFullYear()}.`;
  }

  return null;
}

// ---------------------------------------------------------------------------
// 3. Mini Audio & ReFourX Dictionary
// ---------------------------------------------------------------------------

interface DictionaryEntry {
  pattern: RegExp;
  id: string;
  en: string;
}

const AUDIO_DICTIONARY: DictionaryEntry[] = [
  {
    pattern: /\b(?:flac\s*(?:vs|versus|atau|dan|sama)?\s*mp3|bedanya\s+flac|apa\s+itu\s+flac|lossless)\b/i,
    id: 'FLAC itu format lossless tanpa kompresi buang detail, ukuran lebih besar tapi suara utuh seperti master studio. MP3 itu lossy yang memangkas frekuensi halus supaya hemat kuota dan ruang penyimpanan.',
    en: 'FLAC is lossless audio that preserves full studio detail with larger file sizes, while MP3 is lossy compression that trims subtle frequencies to save data and storage.',
  },
  {
    pattern: /\b(?:bpm|beats?\s+per\s+minute|tempo\s+lagu)\b/i,
    id: 'BPM (Beats Per Minute) adalah ukuran cepat-lambatnya tempo lagu dalam jumlah ketukan per menit. Lagu santai biasanya 70–95 BPM, sedangkan lagu upbeat atau olahraga 120–140 BPM.',
    en: 'BPM (Beats Per Minute) measures a song\'s tempo. Chill tracks usually sit around 70–95 BPM, while upbeat workout tracks range from 120–140 BPM.',
  },
  {
    pattern: /\b(?:equalizer|\beq\b|frekuensi\s+hz|apa\s+itu\s+hz|hertz)\b/i,
    id: 'Equalizer mengatur keseimbangan frekuensi suara dalam satuan Hz: 32–250 Hz untuk bass/tendangan drum, 500 Hz–2 kHz untuk vokal dan instrumen tengah, dan 4–16 kHz untuk kejernihan treble.',
    en: 'An Equalizer shapes sound frequencies measured in Hz: 32–250 Hz controls bass punch, 500 Hz–2 kHz shapes vocals and mids, and 4–16 kHz adds treble sparkle.',
  },
  {
    pattern: /\b(?:bass\s*boost(?:er)?|sub\s*bass)\b/i,
    id: 'Bass Boost mengangkat frekuensi rendah di bawah 120 Hz secara terkendali dengan limiter agar dentuman bass lebih terasa tanpa bikin suara pecah.',
    en: 'Bass Boost enhances low frequencies under 120 Hz with limiter protection so bass hits harder without distorting.',
  },
  {
    pattern: /\b(?:auto\s*mix|crossfade|gapless)\b/i,
    id: 'AutoMix di ReFourX menggabungkan transisi halus S-Curve Crossfade dan Gapless Playback supaya perpindahan antar lagu mengalir mulus tanpa jeda sunyi yang kasar.',
    en: 'AutoMix in ReFourX blends S-Curve crossfade and gapless playback so transitions between tracks flow smoothly without jarring silence.',
  },
  {
    pattern: /\b(?:chord|kunci\s+gitar|capo)\b/i,
    id: 'Chord adalah susunan nada harmonis pengiring lagu. Di kartu Lirik & Chord ReFourX kamu bisa transpose nada, atur Capo, dan ketuk chord untuk melihat diagram jari gitar atau piano.',
    en: 'Chords are harmonic note groupings that accompany a song. In ReFourX Lyrics & Chords you can transpose keys, adjust Capo, and tap chords for guitar or piano fingerings.',
  },
  {
    pattern: /\b(?:offline\s*deck|simpan\s+offline|mode\s+offline)\b/i,
    id: 'Offline Deck menyimpan lagu pilihanmu secara lokal di perangkat supaya bisa diputar instan tanpa kuota internet, termasuk saat di pesawat atau sinyal lemah.',
    en: 'Offline Deck stores your chosen tracks locally on your device for instant zero-data playback even without an internet connection.',
  },
  {
    pattern: /\b(?:lockscreen\s*lyrics|lirik\s+lockscreen|lirik\s+layar\s+kunci)\b/i,
    id: 'Lockscreen Lyrics menampilkan baris lirik tersinkronisasi langsung di layar kunci Android maupun kontrol media desktop supaya kamu bisa nyanyi bareng tanpa membuka layar penuh.',
    en: 'Lockscreen Lyrics syncs live lyric lines directly to your Android lock screen and desktop media controls so you can sing along without unlocking.',
  },
  {
    pattern: /\b(?:liquid\s*glass|kaca\s+cair)\b/i,
    id: 'Liquid Glass adalah material antarmuka kaca transparan berlapis di ReFourX v13 dengan gelembung refraksi yang mengikuti jari atau kursor, dan otomatis ringan saat mode hemat baterai aktif.',
    en: 'Liquid Glass is ReFourX v13\'s layered translucent glass surface with a pointer-tracking refraction bubble that gracefully simplifies in battery saver mode.',
  },
];

export function answerAudioDictionaryQuery(
  raw: string,
  lang: VoiceLanguage = 'id-ID'
): string | null {
  for (const entry of AUDIO_DICTIONARY) {
    if (entry.pattern.test(raw)) {
      return lang === 'en-US' ? entry.en : entry.id;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// 4. Unified Layer-1 Mini-Knowledge Entrypoint (stats live in leoCatalogRag.ts)
// ---------------------------------------------------------------------------

export function answerMiniKnowledgeQuestion(
  rawQuestion: string,
  lang: VoiceLanguage = 'id-ID',
  now: Date = new Date()
): MiniKnowledgeAnswer | null {
  const trimmed = rawQuestion.trim();
  if (!trimmed) return null;

  const math = evaluateSafeMathExpression(trimmed);
  if (math) {
    return {
      category: 'calculator',
      answer: lang === 'en-US'
        ? `The result is ${math.formatted}.`
        : `Hasilnya ${math.formatted}.`,
    };
  }

  const timeAnswer = answerTimeOrDateQuery(trimmed, lang, now);
  if (timeAnswer) {
    return { category: 'time', answer: timeAnswer };
  }

  const dictAnswer = answerAudioDictionaryQuery(trimmed, lang);
  if (dictAnswer) {
    return { category: 'dictionary', answer: dictAnswer };
  }

  return null;
}
