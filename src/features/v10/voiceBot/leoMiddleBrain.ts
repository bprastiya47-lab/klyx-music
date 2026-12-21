import { readSafeStorage, writeSafeStorage } from '../../../utils/safeStorage';
import {
  classifyCurhatTopic,
  generateContextualCurhatReply,
  toNaturalTtsText,
  type CurhatReply,
  type CurhatTurn,
} from './curhatEngine';
import type { VoiceCommandLanguage } from './intentParser';
import {
  buildLeoConversationContext,
  loadLeoMemory,
  type LeoActiveGame,
  type LeoMemoryState,
  type LeoTrackHint,
} from './leoMemory';
import { extractQuizSnippetFromLyrics } from './leoCatalogRag';
import { extractSlmActionPlan, type PlannedLeoAction } from './leoAgentPlanner';
import {
  cancelOnDeviceSlmGeneration,
  clearLeoLocalModelCache,
  downloadLeoLocalModel,
  getLeoLocalModelState,
  loadLeoSlmModelTier,
  runOnDeviceSlm,
  subscribeLeoLocalModelState,
  unloadLeoLocalModel,
  type LeoLocalModelStatus,
  type LeoLocalSlmModelTier,
} from './leoSlmClient';
import type { SyncedLyricLine, Track } from '../../../types/music';

export {
  answerAudioDictionaryQuery,
  answerMiniKnowledgeQuestion,
  answerTimeOrDateQuery,
  evaluateSafeMathExpression,
  evaluateUnitConversion,
  type MiniKnowledgeAnswer,
} from './leoMiniKnowledge';
export {
  cancelOnDeviceSlmGeneration,
  clearLeoLocalModelCache,
  downloadLeoLocalModel,
  getLeoLocalModelState,
  subscribeLeoLocalModelState,
  unloadLeoLocalModel,
  type LeoLocalModelStatus,
};

export type LeoBrainMode = 'smart-local' | 'on-device-slm';

export interface LeoRoutingEnvironment {
  isOnline?: boolean;
  batterySaver?: boolean;
  extraDataSaver?: boolean;
  deviceMemoryGb?: number;
  localModelReady?: boolean;
}

export interface LeoMiddleBrainRouteResult {
  reply: CurhatReply;
  source: LeoBrainMode;
  sourceLabel?: string;
  modelTier?: LeoLocalSlmModelTier;
  extractedAction?: PlannedLeoAction | null;
  fallbackReason?: string;
}

export interface LyricQuizCandidate {
  track: Pick<Track, 'title' | 'artist'> & { genre?: string; releaseYear?: number };
  lyricLines?: readonly SyncedLyricLine[];
  plainLyrics?: string | null;
}

export interface LyricQuizEvaluation {
  status: 'correct' | 'wrong' | 'hint' | 'give_up';
  nextGame: LeoActiveGame | null;
  replyText: string;
  score: number;
}

const BRAIN_MODE_STORAGE_KEY = 'refourx_v13_leo_brain_mode_v1';
const brainModeListeners = new Set<(mode: LeoBrainMode) => void>();

export function loadLeoBrainMode(): LeoBrainMode {
  const raw = readSafeStorage(BRAIN_MODE_STORAGE_KEY);
  return raw === 'on-device-slm' ? 'on-device-slm' : 'smart-local';
}

export function saveLeoBrainMode(mode: LeoBrainMode): LeoBrainMode {
  const normalized: LeoBrainMode = mode === 'on-device-slm' ? 'on-device-slm' : 'smart-local';
  writeSafeStorage(BRAIN_MODE_STORAGE_KEY, normalized);
  for (const listener of brainModeListeners) {
    try { listener(normalized); } catch { /* ignore */ }
  }
  return normalized;
}

export function subscribeLeoBrainMode(listener: (mode: LeoBrainMode) => void): () => void {
  brainModeListeners.add(listener);
  listener(loadLeoBrainMode());
  return () => { brainModeListeners.delete(listener); };
}

export function getLeoBrainBadgeLabel(mode: LeoBrainMode): string {
  return mode === 'on-device-slm' ? 'Leo · AI Lokal' : 'Leo · Pintar Lokal';
}

/**
 * Pure deterministic 100% API-free routing guard.
 * Severe distress ALWAYS stays on local safety referral; on-device SLM automatically
 * falls back to `smart-local` on low RAM (<4 GB), battery/data saver, or uncached offline state.
 */
export function resolveEffectiveLeoBrainMode(
  requestedMode: LeoBrainMode,
  userText: string,
  env: LeoRoutingEnvironment = {}
): { effectiveMode: LeoBrainMode; fallbackReason?: string } {
  if (classifyCurhatTopic(userText) === 'severe_distress') {
    return { effectiveMode: 'smart-local', fallbackReason: 'severe_distress_safety_guard' };
  }
  if (requestedMode !== 'on-device-slm') {
    return { effectiveMode: 'smart-local' };
  }
  if (env.batterySaver) {
    return { effectiveMode: 'smart-local', fallbackReason: 'battery_saver' };
  }
  if (env.extraDataSaver) {
    return { effectiveMode: 'smart-local', fallbackReason: 'data_saver' };
  }
  const navMem = typeof navigator !== 'undefined'
    ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory
    : undefined;
  const deviceMemoryGb = typeof env.deviceMemoryGb === 'number'
    ? env.deviceMemoryGb
    : typeof navMem === 'number' ? navMem : 4;
  if (deviceMemoryGb < 4) {
    return { effectiveMode: 'smart-local', fallbackReason: 'low_device_memory' };
  }
  const localModelReady = env.localModelReady ?? getLeoLocalModelState().downloaded;
  if (!localModelReady) {
    return {
      effectiveMode: 'smart-local',
      fallbackReason: env.isOnline === false ? 'offline_model_not_ready' : 'local_model_not_downloaded',
    };
  }
  return { effectiveMode: 'on-device-slm' };
}

// ---------------------------------------------------------------------------
// Multi-Intent Clause Splitter (handles sequential connectors & comma chains)
// ---------------------------------------------------------------------------

const STRONG_SEQ_SPLIT_RE =
  /\s*(?:;\s*|(?:,\s*)?(?:lalu|terus|trus|kemudian|habis\s+itu|abis\s+itu|abis\s+gitu|setelah\s+itu|sekalian|dan\s+juga|and\s+then|after\s+that|then)\s+)\s*/i;

const ACTION_CLAUSE_START_RE =
  /^(?:tolong\s+|coba\s+)?(?:putar(?:kan|in)?|puter(?:kan|in)?|setel(?:kan|in)?|stel(?:kan|in)?|play|pause|jeda|berhenti|stop|next|lanjut|skip|lewati|prev|sebelumnya|ulang|volume|suara|naik(?:in|kan)?|turun(?:in|kan)?|kecil(?:in|kan)?|besar(?:in|kan)?|gede(?:in|kan)?|pelan(?:in|kan)?|kenceng(?:in|kan)?|kencang(?:in|kan)?|mute|unmute|bisukan|suka(?:i|in)?|favorit(?:kan|in)?|like|love|blokir(?:in)?|block|nyala(?:in|kan)|aktif(?:in|kan)|mati(?:in|kan)|pasang(?:in|kan)?|potong(?:in|kan)?|buka|tutup|lihat|cek|open|close|turn|set|atur|sleep|timer|fokus|pomodoro|bass|eq|equalizer|booster|boost|ambience|mode|shuffle|acak|repeat|loop|cari(?:kan|in)?|search|tambah(?:in|kan)?|masukin|masukkan|taruh|taro|simpan|simpen|unduh|download|save|maju(?:kan)?|mundur(?:kan)?|rewind|forward|ganti|switch|buat(?:kan|in)?|bikin(?:kan|in)?|create|make|radio|gas(?:in)?|main)\b/i;

/**
 * Splits a casual multi-intent sentence into ordered clauses, including comma-separated
 * action chains like "kecilin volume ke 35%, nyalain bass boost, terus buatin playlist 8 lagu santai".
 */
export function splitLeoMultiIntentClauses(command: string): string[] {
  const clean = (command || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];

  const seqParts = clean
    .split(STRONG_SEQ_SPLIT_RE)
    .map((p) => p.replace(/^[\s,]+|[\s,]+$/g, '').trim())
    .filter(Boolean);

  const expanded: string[] = [];
  for (const part of seqParts) {
    const commaParts = part
      .split(/\s*,\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (
      commaParts.length >= 2 &&
      commaParts.every((seg) => ACTION_CLAUSE_START_RE.test(seg))
    ) {
      expanded.push(...commaParts);
    } else {
      expanded.push(part);
    }
  }

  return expanded.slice(0, 5);
}

// ---------------------------------------------------------------------------
// Interactive Mini-Game: "Tebak Lirik" (0 bundled copyrighted lyrics)
// ---------------------------------------------------------------------------

function normalizeGuess(text: string): string {
  return text
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/^(?:judulnya|lagunya|jawabannya|itu\s+lagu|it's|its|is\s+it|song\s+is)\s+/i, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isLyricQuizStopIntent(text: string): boolean {
  return /\b(?:nyerah|menyerah|skip\s*(?:soal|tebak|game)?|lewat(?:i)?|give\s+up|stop\s*(?:main|game|kuis|tebak)|berhenti\s*(?:main|game|kuis)|selesai\s*main|kasih\s+tau\s+jawabannya)\b/i.test(
    text
  );
}

export function isLyricQuizHintIntent(text: string): boolean {
  return /\b(?:petunjuk|clue|hint|bantu(?:an)?|kasih\s+clue|kasih\s+petunjuk)\b/i.test(text);
}

export function startLyricQuiz(options: {
  candidates: readonly LyricQuizCandidate[];
  currentScore?: number;
  lang?: VoiceCommandLanguage;
}): { game: LeoActiveGame; promptText: string } | null {
  const isEn = options.lang === 'en-US';
  const score = Math.max(0, options.currentScore ?? 0);
  if (options.candidates.length === 0) return null;

  const withSnippets: Array<{ candidate: LyricQuizCandidate; clue: string; fromLyrics: boolean }> = [];
  for (const candidate of options.candidates) {
    if (!candidate.track?.title?.trim()) continue;
    const snippet = extractQuizSnippetFromLyrics(
      candidate.lyricLines,
      candidate.plainLyrics,
      candidate.track.title
    );
    if (snippet) {
      withSnippets.push({ candidate, clue: snippet, fromLyrics: true });
    }
  }

  let chosen: { candidate: LyricQuizCandidate; clue: string; fromLyrics: boolean } | null = null;
  if (withSnippets.length > 0) {
    chosen = withSnippets[Math.floor(Math.random() * withSnippets.length)];
  } else {
    const validMeta = options.candidates.filter((c) => Boolean(c.track?.title?.trim()));
    if (validMeta.length === 0) return null;
    const pick = validMeta[Math.floor(Math.random() * validMeta.length)];
    const maskedTitle = pick.track.title
      .trim()
      .split(/\s+/)
      .map((w) => (w.length <= 2 ? w : `${w[0]}${'_'.repeat(Math.min(4, w.length - 1))}`))
      .join(' ');
    const clue = isEn
      ? `Artist: ${pick.track.artist} · Masked title: ${maskedTitle}`
      : `Penyanyi: ${pick.track.artist} · Pola judul: ${maskedTitle}`;
    chosen = { candidate: pick, clue, fromLyrics: false };
  }

  const game: LeoActiveGame = {
    type: 'lyric_quiz',
    answerTitle: chosen.candidate.track.title.trim(),
    answerArtist: chosen.candidate.track.artist?.trim() || 'Artis',
    lyricClue: chosen.clue,
    score,
  };

  const promptText = chosen.fromLyrics
    ? isEn
      ? `Lyric Quiz (Score: ${score})! Guess the song from this line: "${game.lyricClue}". Type the title, ask for a hint, or say "give up".`
      : `Tebak Lirik (Skor: ${score})! Tebak judul lagu dari penggalan ini: "${game.lyricClue}". Ketik judulnya, minta "petunjuk", atau bilang "nyerah".`
    : isEn
      ? `Song Quiz (Score: ${score})! Clue: ${game.lyricClue}. What song is this?`
      : `Tebak Lagu (Skor: ${score})! Petunjuk: ${game.lyricClue}. Lagu apa hayo?`;

  return { game, promptText };
}

export function evaluateLyricQuizGuess(
  guessText: string,
  activeGame: LeoActiveGame,
  lang: VoiceCommandLanguage = 'id-ID'
): LyricQuizEvaluation {
  const isEn = lang === 'en-US';

  if (isLyricQuizStopIntent(guessText)) {
    const replyText = isEn
      ? `The answer was "${activeGame.answerTitle}" by ${activeGame.answerArtist}! Final score: ${activeGame.score}. Say "play lyric quiz" anytime to play again.`
      : `Jawabannya adalah "${activeGame.answerTitle}" dari ${activeGame.answerArtist}! Skor akhirmu: ${activeGame.score}. Bilang "main tebak lirik" lagi kapan pun mau ronde baru ya.`;
    return { status: 'give_up', nextGame: null, replyText, score: activeGame.score };
  }

  if (isLyricQuizHintIntent(guessText)) {
    const initial = activeGame.answerTitle.charAt(0).toUpperCase();
    const wordCount = activeGame.answerTitle.trim().split(/\s+/).length;
    const replyText = isEn
      ? `Hint: sung by ${activeGame.answerArtist}, starts with "${initial}" (${wordCount} word${wordCount > 1 ? 's' : ''}). Give it a shot!`
      : `Petunjuk: dinyanyikan ${activeGame.answerArtist}, diawali huruf "${initial}" (${wordCount} kata). Coba tebak lagi!`;
    return { status: 'hint', nextGame: activeGame, replyText, score: activeGame.score };
  }

  const normGuess = normalizeGuess(guessText);
  const normTitle = normalizeGuess(activeGame.answerTitle);
  const titleWords = normTitle.split(' ').filter((w) => w.length >= 2);
  const guessWords = new Set(normGuess.split(' ').filter((w) => w.length >= 2));

  const matchedWords = titleWords.filter((w) => guessWords.has(w)).length;
  const ratio = titleWords.length > 0 ? matchedWords / titleWords.length : 0;
  const isMatch =
    normGuess.length >= 2 &&
    (normGuess === normTitle ||
      normGuess.includes(normTitle) ||
      (normTitle.includes(normGuess) && normGuess.length >= Math.max(4, Math.floor(normTitle.length * 0.55))) ||
      (titleWords.length >= 2 && ratio >= 0.6));

  if (isMatch) {
    const nextScore = activeGame.score + 1;
    const replyText = isEn
      ? `Spot on! It's "${activeGame.answerTitle}" by ${activeGame.answerArtist}. Your score is now ${nextScore}! Say "play lyric quiz" for the next round.`
      : `Benar banget! Jawabannya "${activeGame.answerTitle}" oleh ${activeGame.answerArtist}. Skormu sekarang ${nextScore}! Bilang "main tebak lirik" untuk ronde selanjutnya.`;
    return { status: 'correct', nextGame: null, replyText, score: nextScore };
  }

  const initial = activeGame.answerTitle.charAt(0).toUpperCase();
  const replyText = isEn
    ? `Not quite! Hint: artist is ${activeGame.answerArtist} and the title starts with "${initial}". Try again or say "give up".`
    : `Belum tepat nih! Clue: penyanyinya ${activeGame.answerArtist} dan judulnya diawali huruf "${initial}". Coba tebak lagi atau bilang "nyerah".`;
  return { status: 'wrong', nextGame: activeGame, replyText, score: activeGame.score };
}

/**
 * Unified 100% API-Free Conversation Router (Smart Local NLU <-> Opt-in On-Device Qwen2.5/SmolLM2 SLM).
 */
export async function routeLeoMiddleBrain(options: {
  text: string;
  lang?: VoiceCommandLanguage;
  history?: readonly CurhatTurn[];
  currentTrack?: LeoTrackHint | null;
  memory?: LeoMemoryState;
  listenerName?: string | null;
  requestedMode?: LeoBrainMode;
  env?: LeoRoutingEnvironment;
  activeLyricSnippet?: string | null;
  topArtists?: string[];
  knowledgeContext?: string | null;
  onToken?: (chunk: string, accumulated: string) => void;
}): Promise<LeoMiddleBrainRouteResult> {
  const lang = options.lang ?? 'id-ID';
  const memory = options.memory ?? loadLeoMemory();
  const leoContext = buildLeoConversationContext(memory, options.currentTrack, options.listenerName);
  const requestedMode = options.requestedMode ?? loadLeoBrainMode();

  const localReply = generateContextualCurhatReply(
    options.text,
    options.history ?? [],
    lang,
    undefined,
    leoContext
  );
  if (localReply.isSevereDistress || localReply.category === 'severe_distress') {
    return {
      reply: localReply,
      source: 'smart-local',
      sourceLabel: 'Pintar Lokal',
      fallbackReason: 'severe_distress_safety_guard',
    };
  }

  const routing = resolveEffectiveLeoBrainMode(requestedMode, options.text, options.env);
  if (routing.effectiveMode === 'on-device-slm' && typeof Worker !== 'undefined') {
    try {
      const modelTier = loadLeoSlmModelTier();
      const hour = new Date().getHours();
      const daypart =
        hour >= 5 && hour < 11
          ? 'pagi'
          : hour >= 11 && hour < 15
            ? 'siang'
            : hour >= 15 && hour < 19
              ? 'sore'
              : 'malam';
      const rawSlmText = await runOnDeviceSlm(options.text, memory, options.currentTrack, lang, {
        modelTier,
        activeLyricSnippet: options.activeLyricSnippet,
        topArtists: options.topArtists,
        userFacts: (memory.userFacts || []).map((f) => f.text),
        daypart,
        knowledgeContext: options.knowledgeContext,
        onToken: options.onToken,
        preserveActionTag: true,
      });
      const extracted = extractSlmActionPlan(rawSlmText);
      const finalText = extracted.cleanText || localReply.replyText;
      const slmSourceLabel = modelTier.startsWith('qwen25') ? 'Qwen2.5 Lokal' : 'SmolLM2 Lokal';
      return {
        reply: { ...localReply, replyText: finalText, ttsText: toNaturalTtsText(finalText) },
        source: 'on-device-slm',
        sourceLabel: slmSourceLabel,
        modelTier,
        extractedAction: extracted.action,
      };
    } catch {
      return {
        reply: localReply,
        source: 'smart-local',
        sourceLabel: 'Pintar Lokal',
        fallbackReason: 'slm_runtime_error',
      };
    }
  }

  return {
    reply: localReply,
    source: 'smart-local',
    sourceLabel: 'Pintar Lokal',
    fallbackReason: routing.fallbackReason,
  };
}
