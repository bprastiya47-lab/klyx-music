/**
 * Leo Voice Profile, Neural Voice Priority & Natural TTS Preprocessor (100% Local — Zero External API)
 *
 * Calibrated for a light, relaxed, clear, non-robotic voice across Android Native TextToSpeech
 * and Web/Desktop SpeechSynthesis (never drops pitch below 0.92 to avoid metallic distortion).
 */

import { readSafeStorage, writeSafeStorage } from '../../../utils/safeStorage';
import type { VoiceCommandLanguage } from './intentParser';

export type LeoVoiceGender = 'male' | 'female' | 'system';

const LEO_VOICE_GENDER_STORAGE_ID = 'refourx_v13_leo_voice_gender_v1';

export interface VoiceCandidateLike {
  name: string;
  lang: string;
  default?: boolean;
  localService?: boolean;
}

const MALE_VOICE_HINTS = [
  'id-id-x-dfz',
  'id-id-x-ide',
  'en-us-x-iom',
  'en-us-x-iol',
  'en-us-x-iob',
  'en-us-x-tpd',
  'en-gb-x-rjs',
  'en-gb-x-gbd',
  'en-au-x-aub',
  'microsoft ardi',
  'ardi',
  'andika',
  'budi',
  'dimas',
  'pria',
  'laki',
  'cowok',
  'guy',
  'david',
  'mark',
  'daniel',
  'andrew',
  'ryan',
  'matthew',
  'christopher',
  'alex',
  'aaron',
  'james',
  'george',
  'arthur',
  'brian',
  'eric',
  'roger',
  'steffan',
  'tony',
  'male',
];

const FEMALE_VOICE_HINTS = [
  'id-id-x-idc',
  'id-id-x-idd',
  'en-us-x-sfg',
  'en-us-x-tpf',
  'en-us-x-iog',
  'en-gb-x-gba',
  'en-gb-x-gbc',
  'en-gb-x-fis',
  'gadis',
  'damayanti',
  'wanita',
  'perempuan',
  'cewek',
  'zira',
  'aria',
  'jenny',
  'samantha',
  'victoria',
  'karen',
  'moira',
  'tessa',
  'susan',
  'hazel',
  'sara',
  'michelle',
  'ava',
  'emma',
  'female',
];

const HIGH_QUALITY_NEURAL_HINTS = [
  'natural',
  'neural',
  'wavenet',
  'online',
  'google bahasa indonesia',
  'microsoft ardi',
  'microsoft gadis',
  'id-id-x-dfz',
  'id-id-x-ide',
  'en-us-x-iom',
  'en-us-x-tpd',
];

function normalizeGender(raw: string | null | undefined): LeoVoiceGender {
  if (raw === 'female' || raw === 'system' || raw === 'male') return raw;
  return 'male';
}

function matchesHint(lowerName: string, hints: readonly string[]): boolean {
  for (const hint of hints) {
    if (hint === 'male' || hint === 'female') {
      const re = new RegExp(`\\b${hint}\\b`, 'i');
      if (re.test(lowerName)) return true;
    } else if (lowerName.includes(hint)) {
      return true;
    }
  }
  return false;
}

export function loadLeoVoiceGender(): LeoVoiceGender {
  return normalizeGender(readSafeStorage(LEO_VOICE_GENDER_STORAGE_ID));
}

export function saveLeoVoiceGender(gender: LeoVoiceGender): LeoVoiceGender {
  const normalized = normalizeGender(gender);
  writeSafeStorage(LEO_VOICE_GENDER_STORAGE_ID, normalized);
  return normalized;
}

export function selectPreferredLeoVoice<T extends VoiceCandidateLike>(
  voices: readonly T[],
  lang: VoiceCommandLanguage,
  gender: LeoVoiceGender = loadLeoVoiceGender()
): { voice: T | null; matchedGender: boolean } {
  if (!voices || voices.length === 0) {
    return { voice: null, matchedGender: false };
  }

  const targetLang = lang.toLowerCase();
  const prefix = targetLang.slice(0, 2);
  const pool = voices.filter((v) => {
    const vLang = String(v.lang || '').toLowerCase();
    return vLang === targetLang || vLang.startsWith(`${prefix}-`) || vLang === prefix;
  });

  if (pool.length === 0) {
    return { voice: null, matchedGender: false };
  }

  if (gender === 'system') {
    const exact = pool.find((v) => v.lang.toLowerCase() === targetLang) || pool[0];
    return { voice: exact, matchedGender: true };
  }

  const wantMale = gender === 'male';
  let best: T = pool[0];
  let bestScore = -Infinity;
  let bestMatchedTarget = false;

  for (const v of pool) {
    const lowerName = String(v.name || '').toLowerCase();
    const vLang = String(v.lang || '').toLowerCase();
    const isFemale = matchesHint(lowerName, FEMALE_VOICE_HINTS);
    const isMale = !isFemale && matchesHint(lowerName, MALE_VOICE_HINTS);
    const isHighQualityNeural = matchesHint(lowerName, HIGH_QUALITY_NEURAL_HINTS);

    let score = 0;
    if (vLang === targetLang) score += 12;
    // Strongly prioritize Neural / Natural / Online High-Quality voices for human-like intonation
    if (isHighQualityNeural) {
      score += 35;
    }
    if (v.localService) score += 3;

    let matchedTarget = false;
    if (wantMale) {
      if (isMale) {
        score += 60;
        matchedTarget = true;
      } else if (isFemale) {
        score -= 40;
      }
    } else {
      if (isFemale) {
        score += 60;
        matchedTarget = true;
      } else if (isMale) {
        score -= 40;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      best = v;
      bestMatchedTarget = matchedTarget;
    }
  }

  return { voice: best, matchedGender: bestMatchedTarget };
}

/**
 * Calibrates pitch gently for a light, clear, non-robotic voice:
 * - male (matched): 1.01 (light, bright, relaxed)
 * - male (fallback on female-only engine): 0.94 (strictly >= 0.92 to avoid metallic distortion)
 * - female: 1.03 (matched) / 1.06 (fallback)
 * - system: 1.00 (pure unmodified system pitch)
 */
export function resolveLeoVoicePitch(
  gender: LeoVoiceGender,
  matchedGender: boolean,
  basePitch = 1.0
): number {
  if (gender === 'system') return 1.0;
  const safeBase = Number.isFinite(basePitch) ? basePitch : 1.0;
  // Blend subtle mode offset (e.g. night mode 0.98) without distorting clarity
  const modeOffset = (safeBase - 1.0) * 0.5;
  if (gender === 'male') {
    const target = matchedGender ? 1.01 + modeOffset : 0.94 + modeOffset;
    return Number(Math.max(0.92, Math.min(1.06, target)).toFixed(2));
  }
  const target = matchedGender ? 1.03 + modeOffset : 1.06 + modeOffset;
  return Number(Math.max(0.98, Math.min(1.1, target)).toFixed(2));
}

/**
 * Cleans and humanizes text before sending to Android Native TTS or Web SpeechSynthesis:
 * - Strips emojis, markdown symbols, and stiff separators (·, |, —) into natural comma pauses.
 * - Expands technical abbreviations (EQ, BPM, %, &, v13) into natural spoken words.
 * - Adds gentle comma breath pauses inside overly long clauses so TTS sounds relaxed.
 */
export function prepareNaturalTtsText(
  rawText: string,
  lang: VoiceCommandLanguage = 'id-ID'
): string {
  const input = (rawText || '').trim();
  if (!input) return '';

  const isEn = lang === 'en-US';

  let text = input
    // Strip Unicode emojis & pictographs so TTS never reads raw emoji labels
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0E}\u{FE0F}\u{200D}]/gu, ' ')
    // Strip markdown formatting symbols
    .replace(/[*_`~#]+/g, '')
    // Replace stiff visual separators with natural breathing commas
    .replace(/\s*[·•|—–]\s*/g, ', ')
    // Normalize version tags (e.g. v13 / v13.2 -> versi 13 / version 13)
    .replace(/\bv(\d+(?:\.\d+)*)\b/gi, isEn ? 'version $1' : 'versi $1')
    // Naturalize common audio/music abbreviations
    .replace(/\bEQ\b/g, 'equalizer')
    .replace(/\bBPM\b/g, 'B P M')
    .replace(/\bTWS\b/g, 'T W S')
    .replace(/(\d+(?:[.,]\d+)?)\s*%/g, isEn ? '$1 percent' : '$1 persen')
    .replace(/\s*&\s*/g, isEn ? ' and ' : ' dan ')
    // Clean repeated punctuation & excess spaces
    .replace(/\s*,\s*,+/g, ', ')
    .replace(/\s+([,.;!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

  // Gently insert a natural comma pause in very long unbroken clauses (> 85 chars)
  if (text.length > 85) {
    text = text
      .split(/([.!?]+\s+)/)
      .map((segment) => {
        if (segment.length <= 85 || /[,;:]/.test(segment)) return segment;
        return segment.replace(
          /\s+(karena|supaya|sehingga|tetapi|tapi|lalu|terus|kalo|kalau|because|however|while)\s+/i,
          ', $1 '
        );
      })
      .join('');
  }

  return text.replace(/^[,\s]+|[,\s]+$/g, '').replace(/\s+/g, ' ').trim();
}

export function getLeoVoiceSampleText(lang: VoiceCommandLanguage): string {
  return lang === 'en-US'
    ? "Hey! I'm Leo, your ReFourX music companion. Call me anytime, I'm ready to help."
    : 'Halo! Aku Leo, teman musikmu di ReFourX. Santai aja, panggil aku kapan pun kamu butuh lagu.';
}
