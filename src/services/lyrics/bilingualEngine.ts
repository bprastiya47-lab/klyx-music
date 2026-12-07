import { useEffect, useMemo, useState } from 'react';
import { translateLyricLine } from '../lyricsAndChords';
import type { LyricLine } from './types';

/**
 * KLYX Bilingual & Romanized Lyrics Engine:
 * - Detects Japanese (Hiragana/Katakana/Kanji), Korean (Hangul), Arabic, and Latin scripts.
 * - Generates instant on-device phonetic romanization (Hepburn Romaji, Korean Revised Romanization,
 *   and Arabic transliteration) with zero external network dependencies.
 * - Produces line-by-line bilingual translations with optional custom translator & local cache.
 */

export type DetectedLyricScript = 'ja' | 'ko' | 'ar' | 'zh' | 'latin';
export type BilingualTargetLang = 'id' | 'en';

export interface BilingualLyricLine {
  time: number;
  original: string;
  romanized: string | null;
  translation: string | null;
  script: DetectedLyricScript;
}

export interface BilingualOptions {
  enabled?: boolean;
  showRomanization?: boolean;
  showTranslation?: boolean;
  targetLang?: BilingualTargetLang;
  customTranslator?: (line: string, lang: BilingualTargetLang) => Promise<string | null> | string | null;
}

const HIRAGANA_DIGRAPHS: Record<string, string> = {
  きゃ: 'kya', きゅ: 'kyu', きょ: 'kyo',
  しゃ: 'sha', しゅ: 'shu', しょ: 'sho',
  ちゃ: 'cha', ちゅ: 'chu', ちょ: 'cho',
  にゃ: 'nya', にゅ: 'nyu', にょ: 'nyo',
  ひゃ: 'hya', ひゅ: 'hyu', ひょ: 'hyo',
  みゃ: 'mya', みゅ: 'myu', みょ: 'myo',
  りゃ: 'rya', りゅ: 'ryu', りょ: 'ryo',
  ぎゃ: 'gya', ぎゅ: 'gyu', ぎょ: 'gyo',
  じゃ: 'ja', じゅ: 'ju', じょ: 'jo',
  びゃ: 'bya', びゅ: 'byu', びょ: 'byo',
  ぴゃ: 'pya', ぴゅ: 'pyu', ぴょ: 'pyo',
};

const HIRAGANA_MONOGRAPHS: Record<string, string> = {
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
  ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o',
  ー: '-',
};

const HANGUL_INITIALS = [
  'g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss',
  '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h',
];
const HANGUL_MEDIALS = [
  'a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae',
  'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i',
];
const HANGUL_FINALS = [
  '', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'l',
  'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't',
];

const ARABIC_MAP: Record<string, string> = {
  ا: 'a', أ: 'a', إ: 'i', آ: 'aa', ب: 'b', ت: 't', ث: 'th', ج: 'j',
  ح: 'h', خ: 'kh', د: 'd', ذ: 'dh', ر: 'r', ز: 'z', س: 's', ش: 'sh',
  ص: 's', ض: 'd', ط: 't', ظ: 'z', ع: "'", غ: 'gh', ف: 'f', ق: 'q',
  ك: 'k', ل: 'l', م: 'm', ن: 'n', ه: 'h', و: 'w', ي: 'y', ى: 'a', ة: 'h',
};

export function detectLyricScript(text: string): DetectedLyricScript {
  if (/[\u3040-\u309f\u30a0-\u30ff]/.test(text)) return 'ja';
  if (/[\uac00-\ud7af\u1100-\u11ff]/.test(text)) return 'ko';
  if (/[\u0600-\u06ff]/.test(text)) return 'ar';
  if (/[\u4e00-\u9fff]/.test(text)) return 'zh';
  return 'latin';
}

function katakanaToHiragana(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code >= 0x30a1 && code <= 0x30f6) {
      out += String.fromCharCode(code - 0x60);
    } else {
      out += input[i];
    }
  }
  return out;
}

export function romanizeJapaneseKana(text: string): string {
  const hira = katakanaToHiragana(text);
  let out = '';
  let geminate = false;
  for (let i = 0; i < hira.length; i++) {
    const ch = hira[i];
    if (ch === 'っ') {
      geminate = true;
      continue;
    }
    const pair = hira.slice(i, i + 2);
    let mapped = HIRAGANA_DIGRAPHS[pair];
    if (mapped) {
      i += 1;
    } else {
      mapped = HIRAGANA_MONOGRAPHS[ch];
    }
    if (mapped) {
      if (geminate && /^[a-z]/i.test(mapped)) {
        out += mapped[0];
      }
      geminate = false;
      out += mapped;
    } else {
      geminate = false;
      out += ch;
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

export function romanizeKoreanHangul(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0xac00 && code <= 0xd7a3) {
      const idx = code - 0xac00;
      const initial = Math.floor(idx / 588);
      const medial = Math.floor((idx % 588) / 28);
      const final = idx % 28;
      out += `${HANGUL_INITIALS[initial]}${HANGUL_MEDIALS[medial]}${HANGUL_FINALS[final]}`;
    } else {
      out += text[i];
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

export function romanizeArabicText(text: string): string {
  let out = '';
  for (const ch of text) {
    out += ARABIC_MAP[ch] ?? ch;
  }
  return out.replace(/\s+/g, ' ').trim();
}

/**
 * Produces automatic phonetic romanization for non-Latin lyric lines (JP/KR/AR).
 * Returns `null` when the line is already Latin script.
 */
export function romanizeLyricLine(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const script = detectLyricScript(trimmed);
  if (script === 'ja') return romanizeJapaneseKana(trimmed);
  if (script === 'ko') return romanizeKoreanHangul(trimmed);
  if (script === 'ar') return romanizeArabicText(trimmed);
  return null;
}

const bilingualLineCache = new Map<string, string | null>();

export async function buildBilingualLyricLines(
  lines: ReadonlyArray<Pick<LyricLine, 'time' | 'text'>>,
  options: BilingualOptions = {}
): Promise<BilingualLyricLine[]> {
  const showRomanization = options.showRomanization !== false;
  const showTranslation = options.showTranslation !== false;
  const targetLang: BilingualTargetLang = options.targetLang || 'id';

  const result: BilingualLyricLine[] = [];
  for (const line of lines) {
    const original = (line.text || '').trim();
    const script = detectLyricScript(original);
    const romanized = showRomanization ? romanizeLyricLine(original) : null;

    let translation: string | null = null;
    if (showTranslation && original) {
      const cacheKey = `${targetLang}::${original}`;
      if (bilingualLineCache.has(cacheKey)) {
        translation = bilingualLineCache.get(cacheKey) ?? null;
      } else {
        let translated: string | null = null;
        if (options.customTranslator) {
          translated = await options.customTranslator(original, targetLang);
        } else {
          const fallback = translateLyricLine(original, targetLang);
          translated = fallback && fallback !== original ? fallback : null;
        }
        bilingualLineCache.set(cacheKey, translated);
        translation = translated;
      }
    }

    result.push({
      time: line.time,
      original,
      romanized,
      translation,
      script,
    });
  }
  return result;
}

/**
 * Modular React hook exposing line-by-line bilingual translations and automatic romanization.
 */
export function useBilingualLyrics(
  lines: ReadonlyArray<Pick<LyricLine, 'time' | 'text'>>,
  options: BilingualOptions = {}
): {
  lines: BilingualLyricLine[];
  hasNonLatinScript: boolean;
  isProcessing: boolean;
} {
  const enabled = options.enabled !== false;
  const showRomanization = options.showRomanization !== false;
  const showTranslation = options.showTranslation !== false;
  const targetLang = options.targetLang || 'id';
  const [bilingualLines, setBilingualLines] = useState<BilingualLyricLine[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);

  const hasNonLatinScript = useMemo(
    () => lines.some((l) => detectLyricScript(l.text || '') !== 'latin'),
    [lines]
  );

  useEffect(() => {
    if (!enabled || lines.length === 0) {
      setBilingualLines([]);
      setIsProcessing(false);
      return;
    }
    let cancelled = false;
    setIsProcessing(true);
    void buildBilingualLyricLines(lines, {
      showRomanization,
      showTranslation,
      targetLang,
      customTranslator: options.customTranslator,
    }).then((next) => {
      if (!cancelled) {
        setBilingualLines(next);
        setIsProcessing(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, lines, options.customTranslator, showRomanization, showTranslation, targetLang]);

  return { lines: bilingualLines, hasNonLatinScript, isProcessing };
}
