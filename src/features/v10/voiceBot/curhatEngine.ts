import type { Track } from '../../../types/music';
import type { VoiceCommandLanguage } from './intentParser';
import {
  CURHAT_PROFILES,
  FOLLOWUP_POOLS_EN,
  FOLLOWUP_POOLS_ID,
  SEVERE_DISTRESS_PATTERNS,
  WAKE_GREETINGS_EN,
  WAKE_GREETINGS_ID,
  getCrisisSupportReferral,
  type CurhatCategory,
  type CurhatSupportReferral,
  type CurhatSupportResource,
} from './curhatDataset';

export type { CurhatCategory, CurhatSupportReferral, CurhatSupportResource };

const lastWakeGreetingIdx: Record<VoiceCommandLanguage, number> = {
  'id-ID': -1,
  'en-US': -1,
};

/**
 * Returns a natural, varied wake-up greeting when the user calls "Hai X" / "Hello X".
 */
export function pickWakeGreeting(lang: VoiceCommandLanguage = 'id-ID'): string {
  const pool = lang === 'en-US' ? WAKE_GREETINGS_EN : WAKE_GREETINGS_ID;
  const nextIdx = (lastWakeGreetingIdx[lang] + 1) % pool.length;
  lastWakeGreetingIdx[lang] = nextIdx;
  return pool[nextIdx] || pool[0];
}

export interface CurhatDetectionResult {
  isCurhat: boolean;
  category: CurhatCategory;
  confidence: number;
  language: VoiceCommandLanguage;
  isSevereDistress?: boolean;
}

export interface CurhatReply {
  category: CurhatCategory;
  language: VoiceCommandLanguage;
  moodLabel: string;
  accentHex: string;
  replyText: string;
  ttsText: string;
  therapyQueries: string[];
  therapyQueueTitle: string;
  quickChips: [string, string, string];
  isSevereDistress?: boolean;
  supportReferral?: CurhatSupportReferral;
}

const CURHAT_LANGUAGE_ID_RE =
  /\b(aku|gue|gw|kamu|dia|lagi|banget|dong|sih|nih|kok|udah|nggak|gak|ga|capek|galau|sedih|putus|pacar|mantan|rindu|kangen|semangat|curhat|cerita|sepi|kesepian|capai|lelah|bosan|bosen|gabut|temenin|makasih|sayang|cinta|hati|siapa|apa|kabar|menurut|mending|ngapain|makan|minum|kopi|teh|lucu|receh|bercanda|hujan|hari|malam|pagi|sore|saran|tips|hidup|mati|diri|putus\s+asa)\b/i;

const CURHAT_LANGUAGE_EN_RE =
  /\b(i'm|im|feeling|feel|broke|heartbroken|tired|stressed|overwhelmed|lonely|alone|motivation|crush|love|bored|talk|vent|friend|today|sad|anxious|happy|thank|thanks|who|are|you|joke|jokes|funny|laugh|what|should|morning|afternoon|evening|night|advice|recommend|coffee|tea|doing|hey|hi|hello|sup|wassup|good|nice|cool|awesome|tell|about|name|why|how|maybe|eat|food|movie|game|weather|die|myself|suicide|hopeless)\b/i;

const lastVariantIndex: Partial<Record<CurhatCategory, number>> = {};

export function detectCurhatLanguage(
  text: string,
  fallback?: VoiceCommandLanguage
): VoiceCommandLanguage {
  const clean = (text || '').trim();
  if (!clean) return fallback || 'id-ID';
  const idHits = clean.match(new RegExp(CURHAT_LANGUAGE_ID_RE.source, 'gi'))?.length ?? 0;
  const enHits = clean.match(new RegExp(CURHAT_LANGUAGE_EN_RE.source, 'gi'))?.length ?? 0;
  if (enHits > idHits) return 'en-US';
  if (idHits > enHits) return 'id-ID';
  return fallback || 'id-ID';
}

export function detectSevereDistress(rawText: string): boolean {
  const clean = (rawText || '').replace(/\s+/g, ' ').trim();
  if (!clean) return false;
  return SEVERE_DISTRESS_PATTERNS.some((re) => re.test(clean));
}

/**
 * Classifies free-form Indonesian/English emotional sharing or friendly chat 100% locally.
 * Prioritizes severe-distress detection so empathetic care & professional referral always trigger safely.
 */
export function detectCurhatInput(
  rawText: string,
  fallbackLang?: VoiceCommandLanguage
): CurhatDetectionResult {
  const clean = (rawText || '').replace(/\s+/g, ' ').trim();
  const language = detectCurhatLanguage(clean, fallbackLang);
  if (!clean) {
    return {
      isCurhat: false,
      category: 'casual_chat',
      confidence: 0,
      language,
      isSevereDistress: false,
    };
  }

  if (detectSevereDistress(clean)) {
    return {
      isCurhat: true,
      category: 'severe_distress',
      confidence: 1,
      language,
      isSevereDistress: true,
    };
  }

  let bestCategory: CurhatCategory = 'casual_chat';
  let bestScore = 0;

  for (const profile of CURHAT_PROFILES) {
    if (profile.id === 'severe_distress') continue;
    let score = 0;
    for (const re of profile.patterns) {
      const matches = clean.match(new RegExp(re.source, 'gi'));
      if (matches && matches.length > 0) {
        score += matches.length * profile.weight;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCategory = profile.id;
    }
  }

  if (bestScore > 0) {
    return {
      isCurhat: true,
      category: bestCategory,
      confidence: Math.min(1, 0.55 + bestScore * 0.12),
      language,
      isSevereDistress: false,
    };
  }

  const alnumChars = clean.replace(/[^a-z0-9]/gi, '');
  if (alnumChars.length >= 2) {
    return {
      isCurhat: true,
      category: 'casual_chat',
      confidence: 0.56,
      language,
      isSevereDistress: false,
    };
  }

  return {
    isCurhat: false,
    category: 'casual_chat',
    confidence: 0,
    language,
    isSevereDistress: false,
  };
}

function toNaturalTtsText(replyText: string): string {
  return replyText
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, '')
    .replace(/[—–]/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface CurhatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  category?: CurhatCategory;
  moodLabel?: string;
  accentHex?: string;
  track?: {
    id: string;
    title: string;
    artist: string;
  };
}

export const MAX_CURHAT_HISTORY_TURNS = 10;

export function appendCurhatTurn(
  history: readonly CurhatTurn[],
  turn: Omit<CurhatTurn, 'id' | 'timestamp'> & { id?: string; timestamp?: number }
): CurhatTurn[] {
  const nextTurn: CurhatTurn = {
    id: turn.id || `turn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    role: turn.role,
    text: turn.text,
    timestamp: turn.timestamp ?? Date.now(),
    category: turn.category,
    moodLabel: turn.moodLabel,
    accentHex: turn.accentHex,
    track: turn.track,
  };
  return [...history, nextTurn].slice(-MAX_CURHAT_HISTORY_TURNS);
}

/**
 * Recommends relevant tracks directly from the active catalog (home shelves, recent plays, playlists,
 * or local library) matching the detected emotional category while excluding blocked tracks.
 */
export function recommendCurhatTracksFromCatalog<
  T extends Pick<Track, 'id' | 'title' | 'artist'> & {
    album?: string;
    genre?: string;
    channelName?: string;
    duration?: number;
  }
>(
  category: CurhatCategory,
  catalogTracks: readonly T[],
  options: {
    maxResults?: number;
    isBlocked?: (track: T) => boolean;
  } = {}
): T[] {
  const maxResults = Math.max(1, options.maxResults ?? 5);
  const profile =
    CURHAT_PROFILES.find((p) => p.id === category) ||
    CURHAT_PROFILES[CURHAT_PROFILES.length - 1];

  const keywords = profile.catalogKeywords;
  const seenIds = new Set<string>();
  const seenTitles = new Set<string>();
  const scored: Array<{ track: T; score: number }> = [];

  for (const track of catalogTracks) {
    if (!track || !track.id || !track.title) continue;
    if (seenIds.has(track.id)) continue;
    if (options.isBlocked && options.isBlocked(track)) continue;

    const normTitle = track.title.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
    if (normTitle && seenTitles.has(normTitle)) continue;

    const haystack = `${track.title} ${track.artist || ''} ${track.album || ''} ${track.genre || ''} ${track.channelName || ''}`.toLowerCase();
    let score = 0;
    for (const kw of keywords) {
      if (haystack.includes(kw.toLowerCase())) {
        score += kw.includes(' ') ? 3 : 2;
      }
    }
    if (typeof track.duration === 'number' && track.duration >= 90 && track.duration <= 420) {
      score += 1;
    }

    seenIds.add(track.id);
    if (normTitle) seenTitles.add(normTitle);
    scored.push({ track, score });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, maxResults).map((s) => s.track);
}

const FOLLOWUP_STILL_HEAVY_RE =
  /\b(?:iya\s+nih|masih\s+kepikiran|masih\s+sedih|masih\s+capek|masih\s+berat|belum\s+bisa|susah\s+banget|terus\s+gimana|aku\s+bingung|rasanya\s+sama|still\s+hurts|still\s+thinking|still\s+tired|so\s+hard|what\s+should\s+i\s+do|keep\s+thinking)\b/i;

const FOLLOWUP_WANT_UPBEAT_RE =
  /\b(?:lebih\s+semangat|biar\s+semangat|ganti\s+yang\s+semangat|upbeat|biar\s+happy|biar\s+seneng|biar\s+makin\s+kuat|feel\s+stronger|more\s+upbeat|cheer\s+up)\b/i;

const FOLLOWUP_WANT_CALM_RE =
  /\b(?:lebih\s+tenang|biar\s+tenang|lebih\s+adem|lebih\s+pelan|biar\s+tidur|help\s+me\s+sleep|something\s+calm|wind\s+down|more\s+calming)\b/i;

const FOLLOWUP_TALK_MORE_RE =
  /\b(?:cerita\s+lagi|cerita\s+lebih\s+banyak|dengerin\s+lagi|ngobrol\s+lagi|talk\s+a\s+bit\s+more|tell\s+you\s+more|gush\s+a\s+little)\b/i;

/**
 * Generates a warm, supportive close-friend reply + 5-song therapy query bundle + 3 quick chips,
 * plus empathetic non-preachy professional help referral whenever severe distress is detected.
 */
export function generateCurhatReply(
  userText: string,
  preferredLang?: VoiceCommandLanguage,
  forcedCategory?: CurhatCategory
): CurhatReply {
  const detected = detectCurhatInput(userText, preferredLang);
  const isSevereDistress = Boolean(detected.isSevereDistress || forcedCategory === 'severe_distress');
  const category: CurhatCategory = isSevereDistress
    ? 'severe_distress'
    : forcedCategory || detected.category;
  const language = preferredLang || detected.language;
  const isEn = language === 'en-US';

  const profile =
    CURHAT_PROFILES.find((p) => p.id === category) ||
    CURHAT_PROFILES[CURHAT_PROFILES.length - 1];

  const pool = isEn ? profile.repliesEn : profile.repliesId;
  const prevIdx = lastVariantIndex[category] ?? -1;
  const nextIdx = (prevIdx + 1) % pool.length;
  lastVariantIndex[category] = nextIdx;

  let replyText = pool[nextIdx] || pool[0];

  if (!isSevereDistress) {
    if (
      /^(?:(?:tes|test|testing|cek|check)(?:\s+(?:sound|mic|1\s*2\s*3|satu\s+dua\s+tiga))?|1\s*2\s*3|satu\s+dua\s+tiga|halo\s+halo)[\s!?.]*$/i.test(
        userText.trim()
      )
    ) {
      replyText = isEn
        ? 'Loud and clear! X is ready — tell me a song to play or ask anything.'
        : 'Masuk, suaramu jelas banget! X siap — mau putar lagu apa sekarang?';
    } else if (
      /\b(?:ngaco|plenger|salah\s+lagu|bukan\s+itu|bukan\s+gitu|gak\s+nyambung|ga\s+nyambung|nggak\s+nyambung|kok\s+gitu|apa\s+sih|maksudnya\s+apa|wrong\s+song|not\s+that|makes\s+no\s+sense)\b/i.test(
        userText
      )
    ) {
      replyText = isEn
        ? 'My bad! Tell me the exact song title like "play Starboy" or a quick control like "skip" or "pause" and I will get it right.'
        : 'Maaf kalau X kurang tepat barusan! Coba sebut langsung judulnya, misalnya "putar lagu Kartonyono Medot Janji", atau perintah seperti "lanjut" dan "jeda".';
    } else if (
      category === 'greeting' &&
      /\b(?:siapa\s+kamu|kamu\s+siapa|nama\s+kamu|kamu\s+bisa\s+apa|who\s+are\s+you|what'?s\s+your\s+name|what\s+is\s+your\s+name|what\s+can\s+you\s+do)\b/i.test(
        userText
      )
    ) {
      const identityPool = isEn
        ? [
            'I am X, your ReFourX music companion! Ask me to play songs, skip, change speed, set a sleep timer, or just chat anytime.',
            'Hey! My name is X — your personal music buddy inside ReFourX. I can play tracks, match your mood, or hang out and talk whenever you want!',
          ]
        : [
            'Kenalin, aku X — asisten suara di ReFourX! Kamu bisa suruh aku putar lagu, atur volume atau kecepatan, setel sleep timer, sampai ngobrol santai kapan aja.',
            'Aku X, teman musik kamu di ReFourX! Tinggal bilang aja mau putar lagu apa, ganti mood, atau sekadar ngobrol santai.',
          ];
      replyText = identityPool[nextIdx % identityPool.length];
    } else if (
      category === 'greeting' &&
      /\b(?:makasih|terima\s+kasih|thank\s+you|thanks)\b/i.test(userText)
    ) {
      replyText = isEn
        ? 'Anytime! Just call me whenever you want another song or a quick chat.'
        : 'Sama-sama! Panggil X lagi aja kapan pun mau putar lagu atau ngobrol ya.';
    } else if (category === 'light_advice') {
      const choiceMatch = userText.match(
        /(?:mending|pilih|enaknya|menurut\s+kamu|should\s+i\s+(?:pick|choose|have|get|drink|eat))?\s*([a-z0-9\s]{2,24}?)\s+(?:atau|or)\s+([a-z0-9\s]{2,24}?)[?!.,]*$/i
      );
      if (choiceMatch) {
        const optA = choiceMatch[1].replace(/^(?:yang|antara|between)\s+/i, '').trim();
        const optB = choiceMatch[2].replace(/\s+(?:ya|dong|nih|sih|enaknya|right\s+now)$/i, '').trim();
        if (optA.length >= 2 && optB.length >= 2) {
          const picked = (userText.length + nextIdx) % 2 === 0 ? optA : optB;
          const other = picked === optA ? optB : optA;
          replyText = isEn
            ? `Tough call, but I would go with ${picked} right now! You can always save ${other} for later. What do you think?`
            : `Kalau kata X sih pilih ${picked} dulu sekarang biar makin pas, nanti ${other} bisa nyusul belakangan. Setuju nggak?`;
        }
      }
    }
  }

  return {
    category,
    language,
    moodLabel: isEn ? profile.moodLabelEn : profile.moodLabelId,
    accentHex: profile.accentHex,
    replyText,
    ttsText: toNaturalTtsText(replyText),
    therapyQueries: isEn ? [...profile.therapyQueriesEn] : [...profile.therapyQueriesId],
    therapyQueueTitle: isEn ? profile.therapyQueueTitleEn : profile.therapyQueueTitleId,
    quickChips: isEn
      ? ([...profile.quickChipsEn] as [string, string, string])
      : ([...profile.quickChipsId] as [string, string, string]),
    isSevereDistress,
    supportReferral: isSevereDistress ? getCrisisSupportReferral(language) : undefined,
  };
}

/**
 * Multi-turn 10-turn context-aware reply generator (100% on-device, zero API).
 */
export function generateContextualCurhatReply(
  userText: string,
  history: readonly CurhatTurn[],
  preferredLang?: VoiceCommandLanguage,
  forcedCategory?: CurhatCategory
): CurhatReply {
  const detected = detectCurhatInput(userText, preferredLang);
  const language = preferredLang || detected.language;
  const isEn = language === 'en-US';

  // Always prioritize empathetic crisis support if severe distress is detected at any turn
  if (detected.isSevereDistress || forcedCategory === 'severe_distress') {
    return generateCurhatReply(userText, language, 'severe_distress');
  }

  const recentAssistant = [...history]
    .reverse()
    .find((t) => t.role === 'assistant' && t.category);
  const priorCategory = recentAssistant?.category;
  const isFollowUpTurn = history.length >= 2 && Boolean(priorCategory);

  if (isFollowUpTurn && FOLLOWUP_WANT_UPBEAT_RE.test(userText)) {
    const base = generateCurhatReply(userText, language, 'motivation');
    const replyText = isEn
      ? 'Got it — switching gears right now! Let us lift the room with something brighter and stronger so your energy comes back.'
      : 'Siap, kita ubah suasananya sekarang! X langsung ganti antrean ke lagu yang lebih cerah dan bertenaga biar mood kamu naik pelan-pelan.';
    return {
      ...base,
      replyText,
      ttsText: toNaturalTtsText(replyText),
      quickChips: isEn
        ? ['Play even faster!', 'Set sleep timer 30m', 'Show lyrics mode']
        : ['Putar lebih kenceng lagi!', 'Setel sleep timer 30 menit', 'Nyalain mode lirik'],
    };
  }

  if (isFollowUpTurn && FOLLOWUP_WANT_CALM_RE.test(userText)) {
    const base = generateCurhatReply(userText, language, 'burnout');
    const replyText = isEn
      ? 'Okay, slowing everything down for you. Close your eyes for a bit while I queue softer, calmer acoustic tracks.'
      : 'Oke, kita pelanin ritmenya ya. Sandaran santai aja dulu, X langsung siapin lagu yang lebih adem dan lembut biar kepalamu tenang.';
    return {
      ...base,
      replyText,
      ttsText: toNaturalTtsText(replyText),
      quickChips: isEn
        ? ['Set sleep timer 30 minutes', 'Something warmer', 'I am feeling better']
        : ['Setel sleep timer 30 menit', 'Lagu lebih hangat lagi', 'Makasih X, udah agak lega'],
    };
  }

  if (isFollowUpTurn && (FOLLOWUP_STILL_HEAVY_RE.test(userText) || FOLLOWUP_TALK_MORE_RE.test(userText))) {
    const targetCategory =
      forcedCategory || (detected.confidence >= 0.65 ? detected.category : priorCategory || 'casual_chat');
    const base = generateCurhatReply(userText, language, targetCategory);
    const pool = isEn ? FOLLOWUP_POOLS_EN[targetCategory] : FOLLOWUP_POOLS_ID[targetCategory];
    const replyText = pool[history.length % pool.length] || base.replyText;

    return {
      ...base,
      replyText,
      ttsText: toNaturalTtsText(replyText),
      quickChips: isEn
        ? ['Switch to more upbeat', 'Play something calmer', 'Set sleep timer 30m']
        : ['Ganti yang lebih semangat', 'Kasih lagu lebih tenang', 'Setel sleep timer 30 menit'],
    };
  }

  const resolvedCategory =
    forcedCategory ||
    (detected.confidence > 0 ? detected.category : priorCategory || 'casual_chat');
  return generateCurhatReply(userText, language, resolvedCategory);
}
