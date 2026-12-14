/**
 * Leo Voice Profile & Gender Selector (100% Local — Zero External API)
 *
 * Defaults to a natural male voice ("male") so Leo sounds masculine across
 * Android Native TextToSpeech and Web/Desktop SpeechSynthesis, with a calibrated
 * masculine pitch fallback when a device only has a female voice pack installed.
 */

import { readSafeStorage, writeSafeStorage } from '../../../utils/safeStorage';
import type { VoiceCommandLanguage } from './intentParser';

export type LeoVoiceGender = 'male' | 'female' | 'system';

const LEO_VOICE_GENDER_KEY = 'refourx_v13_leo_voice_gender_v1';

export interface VoiceCandidateLike {
  name: string;
  lang: string;
  default?: boolean;
  localService?: boolean;
}

const MALE_VOICE_HINTS = [
  'id-id-x-ide',
  'id-id-x-dfz',
  'en-us-x-iom',
  'en-us-x-iol',
  'en-us-x-iob',
  'en-us-x-tpd',
  'en-gb-x-rjs',
  'en-gb-x-gbd',
  'en-au-x-aub',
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
  return normalizeGender(readSafeStorage(LEO_VOICE_GENDER_KEY));
}

export function saveLeoVoiceGender(gender: LeoVoiceGender): LeoVoiceGender {
  const normalized = normalizeGender(gender);
  writeSafeStorage(LEO_VOICE_GENDER_KEY, normalized);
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

    let score = 0;
    if (vLang === targetLang) score += 12;
    if (lowerName.includes('natural') || lowerName.includes('neural') || lowerName.includes('online')) {
      score += 6;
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

export function resolveLeoVoicePitch(
  gender: LeoVoiceGender,
  matchedGender: boolean,
  basePitch = 1.0
): number {
  if (gender === 'system') return basePitch;
  if (gender === 'male') {
    return matchedGender
      ? Number(Math.max(0.86, Math.min(0.98, basePitch * 0.94)).toFixed(2))
      : Number(Math.max(0.72, Math.min(0.82, basePitch * 0.78)).toFixed(2));
  }
  return matchedGender
    ? Number(Math.max(1.0, Math.min(1.1, basePitch * 1.03)).toFixed(2))
    : Number(Math.max(1.08, Math.min(1.18, basePitch * 1.12)).toFixed(2));
}

export function getLeoVoiceSampleText(lang: VoiceCommandLanguage): string {
  return lang === 'en-US'
    ? "Hey! I'm Leo, your ReFourX music companion. Call me anytime."
    : 'Halo! Aku Leo, asisten musik ReFourX. Panggil aku kapan aja ya.';
}
