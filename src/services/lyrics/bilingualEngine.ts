import { useEffect, useMemo, useState } from 'react';
import { translateLyricLine } from '../lyricsAndChords';
import { readSafeStorage, writeSafeStorage } from '../../utils/safeStorage';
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
  /** Optional alias for romanized/phonetic reading (Romaji / Hangul / Pinyin) */
  pronunciation?: string | null;
  translation: string | null;
  script: DetectedLyricScript;
}

export function getPronunciationScriptLabel(script: DetectedLyricScript): string {
  switch (script) {
    case 'ja':
      return 'Romaji';
    case 'ko':
      return 'Hangul Romanization';
    case 'zh':
      return 'Pinyin';
    case 'ar':
      return 'Transliterasi';
    default:
      return 'Cara Baca';
  }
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

const JAPANESE_KANJI_READINGS: Record<string, string> = {
  愛: 'ai', 恋: 'koi', 心: 'kokoro', 夢: 'yume', 星: 'hoshi', 夜: 'yoru', 空: 'sora',
  海: 'umi', 風: 'kaze', 雨: 'ame', 花: 'hana', 光: 'hikari', 涙: 'namida', 声: 'koe',
  君: 'kimi', 僕: 'boku', 私: 'watashi', 人: 'hito', 時: 'toki', 今: 'ima', 明日: 'ashita',
  世界: 'sekai', 未来: 'mirai', 記憶: 'kioku', 笑顔: 'egao', 言葉: 'kotoba', 永遠: 'eien',
  一人: 'hitori', 二人: 'futari', 好き: 'suki', 大好き: 'daisuki',
};

const MANDARIN_PINYIN_MAP: Record<string, string> = {
  我: 'wǒ', 你: 'nǐ', 他: 'tā', 她: 'tā', 们: 'men', 的: 'de', 是: 'shì', 不: 'bù',
  在: 'zài', 有: 'yǒu', 爱: 'ài', 心: 'xīn', 梦: 'mèng', 夜: 'yè', 星: 'xīng', 月: 'yuè',
  光: 'guāng', 风: 'fēng', 雨: 'yǔ', 花: 'huā', 海: 'hǎi', 天: 'tiān', 空: 'kōng', 云: 'yún',
  想: 'xiǎng', 念: 'niàn', 等: 'děng', 待: 'dài', 说: 'shuō', 再: 'zài', 见: 'jiàn', 来: 'lái',
  去: 'qù', 回: 'huí', 忆: 'yì', 笑: 'xiào', 泪: 'lèi', 痛: 'tòng', 歌: 'gē', 声: 'shēng',
  人: 'rén', 生: 'shēng', 世: 'shì', 界: 'jiè', 时: 'shí', 间: 'jiān', 永: 'yǒng', 远: 'yuǎn',
  一: 'yī', 起: 'qǐ', 走: 'zǒu', 吧: 'ba', 了: 'le', 吗: 'ma', 好: 'hǎo', 美: 'měi',
  丽: 'lì', 黑: 'hēi', 白: 'bái', 蓝: 'lán', 红: 'hóng', 听: 'tīng', 看: 'kàn', 忘: 'wàng',
  记: 'jì', 给: 'gěi', 会: 'huì', 要: 'yào', 能: 'néng', 就: 'jiù', 都: 'dōu', 和: 'hé',
  这: 'zhè', 那: 'nà', 什: 'shén', 么: 'me', 为: 'wèi', 谁: 'shuí', 眼: 'yǎn', 睛: 'jīng',
  手: 'shǒu', 抱: 'bào', 暖: 'nuǎn', 冷: 'lěng', 晚: 'wǎn', 安: 'ān', 晴: 'qíng', 阳: 'yáng',
  孤: 'gū', 单: 'dān', 幸: 'xìng', 福: 'fú', 快: 'kuài', 乐: 'lè', 伤: 'shāng', 离: 'lí',
  别: 'bié', 陪: 'péi', 伴: 'bàn', 愿: 'yuàn', 意: 'yì', 错: 'cuò', 过: 'guò', 懂: 'dǒng',
};

export function romanizeMandarinPinyin(text: string): string {
  const parts: string[] = [];
  for (const ch of text) {
    if (MANDARIN_PINYIN_MAP[ch]) {
      parts.push(MANDARIN_PINYIN_MAP[ch]);
    } else if (/[\u4e00-\u9fff]/.test(ch)) {
      parts.push(ch);
    } else if (ch.trim()) {
      parts.push(ch);
    }
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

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
  let prepped = text;
  // Replace multi-char & single-char common lyric kanji with Hepburn readings
  for (const [kanji, reading] of Object.entries(JAPANESE_KANJI_READINGS)) {
    if (prepped.includes(kanji)) {
      prepped = prepped.split(kanji).join(` ${reading} `);
    }
  }
  const hira = katakanaToHiragana(prepped);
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
  if (script === 'zh') return romanizeMandarinPinyin(trimmed);
  return null;
}

// ============================================================================
// Language Learning via Songs — Word Dictionary, Flashcard Deck & A-B Loop
// ============================================================================

export const LANGUAGE_PRACTICE_SPEEDS = [0.75, 0.85, 1] as const;
export type LanguagePracticeSpeed = (typeof LANGUAGE_PRACTICE_SPEEDS)[number];

export interface VocabFlashcard {
  id: string;
  word: string;
  phonetic: string | null;
  meaning: string;
  exampleLine: string;
  trackTitle: string;
  script: DetectedLyricScript;
  savedAt: number;
  reviewCount: number;
}

const VOCAB_DECK_STORAGE_KEY = 'klyx_vocab_flashcard_deck_v1';
let memoryVocabDeck: VocabFlashcard[] = [];

const MULTILINGUAL_WORD_GLOSSARY: Record<string, { id: string; en: string; phonetic?: string }> = {
  // English -> ID/EN
  love: { id: 'cinta / mencintai', en: 'affection / to love' },
  night: { id: 'malam', en: 'evening / darkness' },
  star: { id: 'bintang', en: 'celestial star' },
  stars: { id: 'bintang-bintang', en: 'stars' },
  heart: { id: 'hati / jantung', en: 'heart / emotion' },
  dream: { id: 'mimpi / impian', en: 'dream / vision' },
  forever: { id: 'selamanya', en: 'for all time' },
  remember: { id: 'mengingat', en: 'to recall' },
  tonight: { id: 'malam ini', en: 'this night' },
  light: { id: 'cahaya', en: 'light / glow' },
  rain: { id: 'hujan', en: 'rain' },
  smile: { id: 'senyuman', en: 'smile' },
  world: { id: 'dunia', en: 'world' },
  time: { id: 'waktu', en: 'time' },
  stay: { id: 'tinggal / tetap di sini', en: 'to remain' },
  // Japanese
  愛: { id: 'cinta', en: 'love', phonetic: 'ai' },
  あい: { id: 'cinta', en: 'love', phonetic: 'ai' },
  夢: { id: 'mimpi', en: 'dream', phonetic: 'yume' },
  ゆめ: { id: 'mimpi', en: 'dream', phonetic: 'yume' },
  心: { id: 'hati', en: 'heart', phonetic: 'kokoro' },
  こころ: { id: 'hati', en: 'heart', phonetic: 'kokoro' },
  星: { id: 'bintang', en: 'star', phonetic: 'hoshi' },
  ほし: { id: 'bintang', en: 'star', phonetic: 'hoshi' },
  夜: { id: 'malam', en: 'night', phonetic: 'yoru' },
  よる: { id: 'malam', en: 'night', phonetic: 'yoru' },
  ありがとう: { id: 'terima kasih', en: 'thank you', phonetic: 'arigatou' },
  さよなら: { id: 'selamat tinggal', en: 'goodbye', phonetic: 'sayonara' },
  // Korean
  사랑: { id: 'cinta', en: 'love', phonetic: 'sarang' },
  사랑해: { id: 'aku mencintaimu', en: 'I love you', phonetic: 'saranghae' },
  마음: { id: 'hati / perasaan', en: 'heart / mind', phonetic: 'maeum' },
  별: { id: 'bintang', en: 'star', phonetic: 'byeol' },
  밤: { id: 'malam', en: 'night', phonetic: 'bam' },
  꿈: { id: 'mimpi', en: 'dream', phonetic: 'kkum' },
  기억: { id: 'kenangan / ingatan', en: 'memory', phonetic: 'gieok' },
  // Mandarin Simplified (distinct from shared CJK Kanji above)
  爱: { id: 'cinta', en: 'love', phonetic: 'ài' },
  梦: { id: 'mimpi', en: 'dream', phonetic: 'mèng' },
  月: { id: 'bulan', en: 'moon', phonetic: 'yuè' },
  // Spanish
  amor: { id: 'cinta', en: 'love' },
  corazón: { id: 'hati', en: 'heart' },
  noche: { id: 'malam', en: 'night' },
  siempre: { id: 'selamanya', en: 'always' },
  // Arabic
  حب: { id: 'cinta', en: 'love', phonetic: 'hubb' },
  قلب: { id: 'hati', en: 'heart', phonetic: 'qalb' },
  ليل: { id: 'malam', en: 'night', phonetic: 'layl' },
};

export interface WordMeaningLookup {
  word: string;
  phonetic: string | null;
  meaning: string;
  script: DetectedLyricScript;
}

export function lookupLyricWordMeaning(
  rawWord: string,
  targetLang: BilingualTargetLang = 'id'
): WordMeaningLookup {
  const cleaned = rawWord.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').trim();
  const key = cleaned.toLowerCase();
  const script = detectLyricScript(cleaned);
  const direct = MULTILINGUAL_WORD_GLOSSARY[cleaned] || MULTILINGUAL_WORD_GLOSSARY[key];
  const phonetic = direct?.phonetic ?? romanizeLyricLine(cleaned);
  if (direct) {
    return {
      word: cleaned || rawWord,
      phonetic,
      meaning: direct[targetLang],
      script,
    };
  }
  const translated = translateLyricLine(cleaned, targetLang);
  const meaning =
    translated && translated.toLowerCase() !== key
      ? translated
      : targetLang === 'id'
        ? `Kosakata "${cleaned}" — simpan ke Dek Flashcard untuk ditinjau`
        : `Vocabulary "${cleaned}" — save to Flashcard Deck to review`;
  return {
    word: cleaned || rawWord,
    phonetic,
    meaning,
    script,
  };
}

export function loadVocabDeck(): VocabFlashcard[] {
  try {
    const raw = readSafeStorage(VOCAB_DECK_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as VocabFlashcard[];
      if (Array.isArray(parsed)) {
        memoryVocabDeck = parsed;
        return [...parsed];
      }
    }
  } catch {
    // Fall through to memory deck
  }
  return [...memoryVocabDeck];
}

function persistVocabDeck(deck: VocabFlashcard[]): VocabFlashcard[] {
  const trimmed = deck.slice(0, 200);
  memoryVocabDeck = [...trimmed];
  writeSafeStorage(VOCAB_DECK_STORAGE_KEY, JSON.stringify(trimmed));
  return trimmed;
}

export function saveVocabFlashcard(input: {
  word: string;
  phonetic: string | null;
  meaning: string;
  exampleLine: string;
  trackTitle: string;
  script?: DetectedLyricScript;
}): VocabFlashcard[] {
  const deck = loadVocabDeck();
  const cleanWord = input.word.trim();
  if (!cleanWord) return deck;
  const existingIdx = deck.findIndex(
    (c) => c.word.toLowerCase() === cleanWord.toLowerCase()
  );
  if (existingIdx >= 0) {
    deck[existingIdx] = {
      ...deck[existingIdx],
      meaning: input.meaning,
      phonetic: input.phonetic ?? deck[existingIdx].phonetic,
      exampleLine: input.exampleLine || deck[existingIdx].exampleLine,
    };
  } else {
    deck.unshift({
      id: `voc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      word: cleanWord,
      phonetic: input.phonetic,
      meaning: input.meaning,
      exampleLine: input.exampleLine,
      trackTitle: input.trackTitle,
      script: input.script ?? detectLyricScript(cleanWord),
      savedAt: Date.now(),
      reviewCount: 0,
    });
  }
  return persistVocabDeck(deck);
}

export function deleteVocabFlashcard(id: string): VocabFlashcard[] {
  const next = loadVocabDeck().filter((c) => c.id !== id);
  return persistVocabDeck(next);
}

export function markVocabReviewed(id: string): VocabFlashcard[] {
  const next = loadVocabDeck().map((c) =>
    c.id === id ? { ...c, reviewCount: c.reviewCount + 1 } : c
  );
  return persistVocabDeck(next);
}

/**
 * Computes A-B Verse Loop timestamps (`startSec`, `endSec`) around the active lyric line
 * (spanning 2 consecutive lines or minimum 4 seconds for natural pronunciation practice).
 */
export function computeVerseLoopBounds(
  lines: ReadonlyArray<{ time?: number; startSec?: number }>,
  activeIndex: number,
  durationSec: number
): { startSec: number; endSec: number } | null {
  if (!lines.length || activeIndex < 0 || activeIndex >= lines.length) return null;
  const lineStart = (idx: number) => {
    const item = lines[idx];
    return typeof item?.time === 'number' ? item.time : (item?.startSec ?? 0);
  };
  const startSec = Math.max(0, lineStart(activeIndex));
  const nextLineTime =
    activeIndex + 2 < lines.length
      ? lineStart(activeIndex + 2)
      : activeIndex + 1 < lines.length
        ? lineStart(activeIndex + 1) + 3.5
        : Math.max(startSec + 5, durationSec || startSec + 6);
  const endSec = Math.min(
    durationSec > 0 ? durationSec : nextLineTime,
    Math.max(startSec + 4, nextLineTime)
  );
  return {
    startSec: Number(startSec.toFixed(2)),
    endSec: Number(endSec.toFixed(2)),
  };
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
