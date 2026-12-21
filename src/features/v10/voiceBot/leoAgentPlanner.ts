import { z } from 'zod';
import type { Track } from '../../../types/music';
import type { VoiceCommandLanguage } from './intentParser';
import { detectSevereDistress } from './curhatEngine';
import { buildSimilarVibeQuery } from './leoCatalogRag';

export type PlannedLeoAction =
  | {
      type: 'play_mood';
      mood: 'fokus' | 'energi' | 'santai' | 'semangat' | 'galau' | 'tidur';
      label: string;
    }
  | {
      type: 'play_song';
      query: string;
      label: string;
    }
  | {
      type: 'ambience_control';
      sound: 'rain' | 'brown-noise' | 'cafe' | 'fireplace' | 'ocean' | 'all';
      enabled: boolean;
      label: string;
    }
  | {
      type: 'pomodoro_control';
      minutes: number;
      label: string;
    }
  | {
      type: 'eq_control';
      preset: string;
      label: string;
    }
  | {
      type: 'volume_set';
      percent: number;
      label: string;
    }
  | {
      type: 'sleep_timer';
      minutes: number;
      label: string;
    }
  | {
      type: 'open_driving_mode';
      label: string;
    }
  | {
      type: 'smart_curate';
      mode: 'similar_calmer' | 'similar_energetic' | 'opposite_vibe' | 'similar_default';
      count: number;
      query: string;
      excludeTerms: string[];
      label: string;
    };

export type LeoAgentScenario = 'focus' | 'workout' | 'sleep' | 'driving' | 'smart_curate';

export interface LeoAgentPlan {
  scenario: LeoAgentScenario;
  confidence: number;
  actions: PlannedLeoAction[];
  replyText: string;
  traceLabels: string[];
  sourceLabel: 'Rencana Aksi';
  canUndo: boolean;
}

export interface LeoAgentPlannerContext {
  lang?: VoiceCommandLanguage;
  currentTrack?: Pick<Track, 'title' | 'artist' | 'genre'> | null;
  dislikedTerms?: string[];
  favoriteArtists?: string[];
  nickname?: string | null;
  now?: Date;
}

export interface LeoUndoSnapshot {
  id: string;
  timestamp: number;
  summary: string;
  volume: number;
  eqPresetName?: string | null;
  eqEnabled?: boolean;
  activeAmbienceIds: string[];
  sleepTimerMinutes: number | null;
  drivingModeOpen?: boolean;
}

const MAX_UNDO_HISTORY = 5;
const leoUndoHistory: LeoUndoSnapshot[] = [];

export function pushLeoUndoSnapshot(snapshot: Omit<LeoUndoSnapshot, 'id' | 'timestamp'>): LeoUndoSnapshot {
  const entry: LeoUndoSnapshot = {
    ...snapshot,
    id: `leo-undo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: Date.now(),
  };
  leoUndoHistory.push(entry);
  while (leoUndoHistory.length > MAX_UNDO_HISTORY) {
    leoUndoHistory.shift();
  }
  return entry;
}

export function popLeoUndoSnapshot(): LeoUndoSnapshot | null {
  return leoUndoHistory.pop() ?? null;
}

export function peekLeoUndoSnapshot(): LeoUndoSnapshot | null {
  return leoUndoHistory.length > 0 ? leoUndoHistory[leoUndoHistory.length - 1] : null;
}

export function clearLeoUndoHistory(): void {
  leoUndoHistory.length = 0;
}

export function getLeoUndoHistoryCount(): number {
  return leoUndoHistory.length;
}

const UNDO_COMMAND_RE =
  /\b(?:eh\s+ga\s*jadi|eh\s+gak\s*jadi|ga\s*jadi\s+deh|gak\s*jadi\s+deh|nggak\s*jadi|batalin\s+(?:yang\s+)?tadi|balikin\s+(?:kayak|seperti)\s+tadi|balikkan\s+(?:kayak|seperti)\s+tadi|kembalikan\s+(?:kayak|seperti)\s+tadi|undo(?:\s+leo)?|urungkan(?:\s+aksi)?|cancel\s+last\s+action|revert\s+(?:that|changes))\b/i;

export function isLeoUndoCommand(input: string): boolean {
  const clean = (input || '').trim();
  if (!clean) return false;
  return UNDO_COMMAND_RE.test(clean);
}

const SlmActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('play_mood'),
    mood: z.enum(['fokus', 'energi', 'santai', 'semangat', 'galau', 'tidur']),
  }),
  z.object({
    type: z.literal('play_song'),
    query: z.string().trim().min(1).max(120),
  }),
  z.object({
    type: z.literal('ambience_control'),
    sound: z.enum(['rain', 'brown-noise', 'cafe', 'fireplace', 'ocean', 'all']),
    enabled: z.boolean().optional().default(true),
  }),
  z.object({
    type: z.literal('pomodoro_control'),
    minutes: z.number().int().min(5).max(120),
  }),
  z.object({
    type: z.literal('eq_control'),
    preset: z.string().trim().min(1).max(40),
  }),
  z.object({
    type: z.literal('volume_set'),
    percent: z.number().int().min(0).max(100),
  }),
  z.object({
    type: z.literal('sleep_timer'),
    minutes: z.number().int().min(5).max(180),
  }),
  z.object({
    type: z.literal('open_driving_mode'),
  }),
]);

function labelForAction(action: z.infer<typeof SlmActionSchema>): PlannedLeoAction {
  switch (action.type) {
    case 'play_mood':
      return { type: 'play_mood', mood: action.mood, label: `Lagu ${action.mood[0].toUpperCase()}${action.mood.slice(1)}` };
    case 'play_song':
      return { type: 'play_song', query: action.query, label: `Putar ${action.query}` };
    case 'ambience_control': {
      const soundMap: Record<string, string> = {
        rain: 'Ambience Hujan',
        'brown-noise': 'Brown Noise',
        cafe: 'Ambience Kafe',
        fireplace: 'Api Unggun',
        ocean: 'Ombak Laut',
        all: 'Ambience',
      };
      const base = soundMap[action.sound] || 'Ambience';
      return {
        type: 'ambience_control',
        sound: action.sound,
        enabled: action.enabled,
        label: action.enabled ? base : `Matikan ${base}`,
      };
    }
    case 'pomodoro_control':
      return { type: 'pomodoro_control', minutes: action.minutes, label: `Pomodoro ${action.minutes}m` };
    case 'eq_control':
      return { type: 'eq_control', preset: action.preset, label: `EQ ${action.preset}` };
    case 'volume_set':
      return { type: 'volume_set', percent: action.percent, label: `Volume ${action.percent}%` };
    case 'sleep_timer':
      return { type: 'sleep_timer', minutes: action.minutes, label: `Sleep Timer ${action.minutes}m` };
    case 'open_driving_mode':
      return { type: 'open_driving_mode', label: 'Mode Berkendara' };
  }
}

export interface ExtractedSlmActionResult {
  cleanText: string;
  action: PlannedLeoAction | null;
  rejectedInvalidTag: boolean;
}

/**
 * Extracts & strictly Zod-validates at most one `[[ACTION: {...}]]` tag from SLM output,
 * stripping all action tags from `cleanText` so raw JSON never leaks to the chat UI.
 */
export function extractSlmActionPlan(rawText: string): ExtractedSlmActionResult {
  const source = rawText || '';
  const tagRegex = /\[\[ACTION:\s*(\{[\s\S]*?\})\s*\]\]/gi;
  const matches = [...source.matchAll(tagRegex)];
  const cleanText = source
    .replace(tagRegex, ' ')
    .replace(/\[\[ACTION:[\s\S]*$/i, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (matches.length === 0) {
    return { cleanText, action: null, rejectedInvalidTag: false };
  }

  const firstJson = matches[0][1];
  try {
    const parsedJson = JSON.parse(firstJson) as unknown;
    const validated = SlmActionSchema.safeParse(parsedJson);
    if (!validated.success) {
      return { cleanText, action: null, rejectedInvalidTag: true };
    }
    return {
      cleanText,
      action: labelForAction(validated.data),
      rejectedInvalidTag: false,
    };
  } catch {
    return { cleanText, action: null, rejectedInvalidTag: true };
  }
}

function parseMinutesFromPrompt(text: string, fallback: number): number {
  const hourMatch = text.match(/\b(\d+(?:[.,]5)?)\s*(?:jam|hours?|hrs?)\b/i);
  if (hourMatch) {
    const hours = Number.parseFloat(hourMatch[1].replace(',', '.'));
    if (Number.isFinite(hours) && hours > 0) {
      return Math.min(90, Math.max(15, Math.round(hours * 50)));
    }
  }
  const minMatch = text.match(/\b(\d{1,3})\s*(?:menit|mnt|min|minutes?)\b/i);
  if (minMatch) {
    const mins = Number.parseInt(minMatch[1], 10);
    if (Number.isFinite(mins) && mins >= 5) {
      return Math.min(120, mins);
    }
  }
  return fallback;
}

function parseTrackCount(text: string, fallback = 5): number {
  const m = text.match(/\b(\d{1,2})\s*(?:lagu|tracks?|songs?)\b/i);
  if (!m) return fallback;
  const n = Number.parseInt(m[1], 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(3, Math.min(15, n));
}

function buildOppositeVibeQuery(currentTrack?: Pick<Track, 'title' | 'artist' | 'genre'> | null): {
  query: string;
  targetMood: 'energi' | 'santai';
} {
  const haystack = `${currentTrack?.genre || ''} ${currentTrack?.title || ''} ${currentTrack?.artist || ''}`.toLowerCase();
  const isCalmTrack = /\b(acoustic|akustik|ballad|galau|lofi|lo-fi|chill|sleep|tidur|folk|ambient|santai|slow|sad|piano)\b/i.test(
    haystack
  );
  if (isCalmTrack) {
    return {
      query: 'upbeat energetic pop dance workout feel good hits',
      targetMood: 'energi',
    };
  }
  return {
    query: 'acoustic chill lofi mellow calm indie slow',
    targetMood: 'santai',
  };
}

/**
 * Filters candidate tracks against both the user's blocked-track list and disliked terms from Leo memory.
 */
export function filterAgentCuratedTracks<T extends Pick<Track, 'title' | 'artist' | 'genre'>>(
  tracks: T[],
  options?: {
    isBlocked?: (track: T) => boolean;
    dislikedTerms?: string[];
  }
): T[] {
  const dislikes = (options?.dislikedTerms ?? [])
    .map((d) => d.trim().toLowerCase())
    .filter((d) => d.length >= 2);
  return tracks.filter((track) => {
    if (options?.isBlocked?.(track)) return false;
    if (dislikes.length === 0) return true;
    const hay = `${track.title} ${track.artist} ${track.genre || ''}`.toLowerCase();
    return !dislikes.some((term) => hay.includes(term));
  });
}

/**
 * 0ms deterministic Agentic Local Planner.
 * Maps complex natural-language user goals into chained multi-step plans (`PlannedLeoAction[]`)
 * + a warm, concise Indonesian/English explanation.
 * Strictly bails out (`null`) for `severe_distress` so crisis handling stays 100% isolated.
 */
export function planLeoAgentActions(
  input: string,
  context: LeoAgentPlannerContext = {}
): LeoAgentPlan | null {
  const raw = (input || '').trim();
  if (!raw || raw.length < 5) return null;

  // Hard safety invariant: NEVER run agentic plans on severe distress inputs
  if (detectSevereDistress(raw)) {
    return null;
  }

  const lower = raw.toLowerCase();
  const lang = context.lang ?? 'id-ID';
  const nick = context.nickname ? `, ${context.nickname}` : '';
  const dislikedTerms = (context.dislikedTerms ?? []).filter(Boolean);

  // 1. Smart Curation (similar calmer / similar energetic / opposite vibe)
  const isOppositeVibe =
    /\b(?:kebalikan|berlawanan|opposite|sebaliknya|ubah\s+total|ganti\s+suasana\s+kebalikan|kontras)\b/i.test(lower) &&
    /\b(?:lagu|suasana|mood|vibe|musik|track|sekarang|ini)\b/i.test(lower);
  const isSimilarCalmer =
    /\b(?:mirip|serupa|sejenis|similar|like\s+this)\b/i.test(lower) &&
    /\b(?:lebih\s+(?:tenang|pelan|santai|chill|kalem|adem|lembut|akustik|slow)|calmer|softer|slower|chiller)\b/i.test(lower);
  const isSimilarEnergetic =
    /\b(?:mirip|serupa|sejenis|similar|like\s+this)\b/i.test(lower) &&
    /\b(?:lebih\s+(?:semangat|cepat|ngebeat|energik|kencang|upbeat|seru|hype)|faster|more\s+upbeat|energetic)\b/i.test(lower);

  if (isOppositeVibe || isSimilarCalmer || isSimilarEnergetic) {
    const count = parseTrackCount(lower, 5);
    let mode: 'similar_calmer' | 'similar_energetic' | 'opposite_vibe' = 'similar_calmer';
    let query = '';
    let label = '';
    let replyText = '';

    if (isOppositeVibe) {
      mode = 'opposite_vibe';
      const opp = buildOppositeVibeQuery(context.currentTrack);
      query = opp.query;
      label = opp.targetMood === 'energi' ? `Kurasi ${count} Lagu Upbeat` : `Kurasi ${count} Lagu Tenang`;
      replyText =
        lang === 'en-US'
          ? `Switching gears${nick}! I'm queuing ${count} tracks with the opposite vibe${opp.targetMood === 'energi' ? ' (more upbeat)' : ' (calmer & mellow)'}.`
          : `Siap balik suasana${nick}! Leo rakitin ${count} lagu dengan vibe kebalikan dari yang sekarang biar terasa lebih ${opp.targetMood === 'energi' ? 'segar dan upbeat' : 'tenang dan santai'}.`;
    } else if (isSimilarCalmer) {
      mode = 'similar_calmer';
      query = context.currentTrack
        ? buildSimilarVibeQuery(context.currentTrack, 'calmer')
        : 'acoustic calm mellow chill soft indie';
      label = `Kurasi ${count} Lagu Lebih Tenang`;
      replyText =
        lang === 'en-US'
          ? `On it${nick}! Curating ${count} similar tracks with a calmer, softer groove${dislikedTerms.length > 0 ? ' while skipping styles you dislike' : ''}.`
          : `Oke${nick}, Leo cariin ${count} lagu mirip yang sekarang tapi versi lebih tenang dan adem${dislikedTerms.length > 0 ? ', sekaligus menyaring genre yang kurang kamu suka' : ''}.`;
    } else {
      mode = 'similar_energetic';
      query = context.currentTrack
        ? buildSimilarVibeQuery(context.currentTrack, 'energetic')
        : 'upbeat energetic dance pop hits';
      label = `Kurasi ${count} Lagu Lebih Semangat`;
      replyText =
        lang === 'en-US'
          ? `Got it${nick}! Building a ${count}-track queue with a similar feel but higher energy.`
          : `Siap${nick}! Leo siapin ${count} lagu mirip yang sekarang tapi dengan tempo lebih semangat dan ngebeat.`;
    }

    const actions: PlannedLeoAction[] = [
      {
        type: 'smart_curate',
        mode,
        count,
        query,
        excludeTerms: dislikedTerms,
        label,
      },
    ];
    return {
      scenario: 'smart_curate',
      confidence: 0.92,
      actions,
      replyText,
      traceLabels: actions.map((a) => a.label),
      sourceLabel: 'Rencana Aksi',
      canUndo: true,
    };
  }

  // Score multi-step lifestyle scenarios so natural sentences route accurately without colliding with simple 1-word commands
  let focusScore = 0;
  if (/\b(?:fokus|focus|konsentrasi|deep\s*work)\b/i.test(lower)) focusScore += 2;
  if (/\b(?:ujian|exam|ulangan|uts|uas|skripsi|nugas|tugas|belajar|study|ngoding|coding|programming|deadline|kerja\s+keras|lembur)\b/i.test(lower)) focusScore += 2;
  if (/\b(?:bantuin|bantu|temenin|temani|harus|butuh|mau|lagi|besok|mode|stres|pusing|jam|menit)\b/i.test(lower)) focusScore += 1;

  let workoutScore = 0;
  if (/\b(?:olahraga|workout|gym|fitness|cardio|lari|jogging|running|sepeda|gowes|angkat\s+beban|push\s*up)\b/i.test(lower)) workoutScore += 3;
  if (/\b(?:ngebeat|upbeat|semangat|energi|pump|hype|kenceng|kencang|bass)\b/i.test(lower)) workoutScore += 1;
  if (/\b(?:mau|lagi|butuh|siapin|gas|sore|pagi)\b/i.test(lower)) workoutScore += 1;

  let sleepScore = 0;
  if (/\b(?:insomnia|susah\s+tidur|sulit\s+tidur|gabisa\s+tidur|gak\s+bisa\s+tidur|ga\s+bisa\s+tidur|pengantar\s+tidur|can'?t\s+sleep|help\s+me\s+sleep)\b/i.test(lower)) sleepScore += 4;
  if (/\b(?:mau\s+tidur|hendak\s+tidur|siap\s+tidur|bobo|rebahan\s+tidur|tidur\s+nyenyak)\b/i.test(lower)) sleepScore += 3;
  if (/\b(?:tenang|pelan|hujan|timer|matikan\s+otomatis|ngantuk|malam)\b/i.test(lower)) sleepScore += 1;

  let drivingScore = 0;
  if (/\b(?:nyetir|menyetir|berkendara|driving|road\s*trip|bawa\s+mobil|perjalanan\s+jauh|tol|mudik)\b/i.test(lower)) drivingScore += 3;
  if (/\b(?:malam|jauh|biar\s+gak\s+ngantuk|anti\s+ngantuk|temenin|butuh|mau|siapin)\b/i.test(lower)) drivingScore += 1;

  const ranked: Array<{ scenario: Exclude<LeoAgentScenario, 'smart_curate'>; score: number }> = [
    { scenario: 'focus' as const, score: focusScore },
    { scenario: 'workout' as const, score: workoutScore },
    { scenario: 'sleep' as const, score: sleepScore },
    { scenario: 'driving' as const, score: drivingScore },
  ];
  ranked.sort((a, b) => b.score - a.score);

  const winner = ranked[0];
  if (!winner || winner.score < 3) {
    return null;
  }

  if (winner.scenario === 'focus') {
    const minutes = parseMinutesFromPrompt(lower, /\b(?:1\s*jam|sejam|lama|skripsi|ujian)\b/i.test(lower) ? 50 : 25);
    const useBrownNoise = /\b(?:ngoding|coding|programming|brown|noise|berisik|deep\s*work)\b/i.test(lower);
    const sound: 'rain' | 'brown-noise' = useBrownNoise ? 'brown-noise' : 'rain';
    const actions: PlannedLeoAction[] = [
      { type: 'play_mood', mood: 'fokus', label: 'Lagu Fokus' },
      {
        type: 'ambience_control',
        sound,
        enabled: true,
        label: sound === 'brown-noise' ? 'Brown Noise' : 'Ambience Hujan',
      },
      { type: 'pomodoro_control', minutes, label: `Pomodoro ${minutes}m` },
      { type: 'eq_control', preset: 'Acoustic', label: 'EQ Acoustic' },
    ];
    const replyText =
      lang === 'en-US'
        ? `Deep focus mode is live${nick}! I queued focus tracks, turned on ${sound === 'brown-noise' ? 'brown noise' : 'gentle rain'}, set a ${minutes}-minute Pomodoro, and switched EQ to Acoustic.`
        : `Siap${nick}, tarik napas dulu ya. Leo udah nyalain lagu fokus, ${sound === 'brown-noise' ? 'brown noise' : 'ambience hujan lembut'}, Pomodoro ${minutes} menit, dan EQ Acoustic biar pikiranmu lebih tenang dan tajam.`;
    return {
      scenario: 'focus',
      confidence: Math.min(0.96, 0.72 + winner.score * 0.05),
      actions,
      replyText,
      traceLabels: actions.map((a) => a.label),
      sourceLabel: 'Rencana Aksi',
      canUndo: true,
    };
  }

  if (winner.scenario === 'workout') {
    const actions: PlannedLeoAction[] = [
      { type: 'play_mood', mood: 'energi', label: 'Lagu Energi' },
      { type: 'eq_control', preset: 'Bass Boost', label: 'EQ Bass Boost' },
      { type: 'ambience_control', sound: 'all', enabled: false, label: 'Matikan Ambience' },
    ];
    const replyText =
      lang === 'en-US'
        ? `Let's move${nick}! I've queued high-energy beats, enabled Bass Boost EQ, and cleared background ambience.`
        : `Gaspol${nick}! Leo langsung setel lagu energi ngebeat, aktifin EQ Bass Boost, dan matiin suara ambience biar ritme olahragamu makin mantap.`;
    return {
      scenario: 'workout',
      confidence: Math.min(0.95, 0.72 + winner.score * 0.05),
      actions,
      replyText,
      traceLabels: actions.map((a) => a.label),
      sourceLabel: 'Rencana Aksi',
      canUndo: true,
    };
  }

  if (winner.scenario === 'sleep') {
    const minutes = parseMinutesFromPrompt(lower, 30);
    const actions: PlannedLeoAction[] = [
      { type: 'play_mood', mood: 'santai', label: 'Lagu Santai' },
      { type: 'ambience_control', sound: 'rain', enabled: true, label: 'Ambience Hujan' },
      { type: 'volume_set', percent: 35, label: 'Volume 35%' },
      { type: 'sleep_timer', minutes, label: `Sleep Timer ${minutes}m` },
    ];
    const replyText =
      lang === 'en-US'
        ? `Wind down gently${nick}. I've queued calm tracks with soft rain ambience, lowered volume to 35%, and set a ${minutes}-minute sleep timer.`
        : `Istirahat pelan-pelan ya${nick}. Leo udah nyiapin lagu santai ditemani hujan lembut, volume diturunin ke 35%, plus sleep timer ${minutes} menit supaya kamu bisa tidur tenang.`;
    return {
      scenario: 'sleep',
      confidence: Math.min(0.96, 0.74 + winner.score * 0.05),
      actions,
      replyText,
      traceLabels: actions.map((a) => a.label),
      sourceLabel: 'Rencana Aksi',
      canUndo: true,
    };
  }

  // driving
  const actions: PlannedLeoAction[] = [
    { type: 'play_mood', mood: 'semangat', label: 'Lagu Semangat' },
    { type: 'eq_control', preset: 'Vocal Clarity', label: 'EQ Vocal Clarity' },
    { type: 'open_driving_mode', label: 'Mode Berkendara' },
  ];
  const replyText =
    lang === 'en-US'
      ? `Safe drive${nick}! I queued upbeat road tracks, tuned EQ to Vocal Clarity, and opened Driving Mode.`
      : `Hati-hati di jalan${nick}! Leo udah putarin lagu semangat anti ngantuk, pasang EQ Vocal Clarity, dan buka Mode Berkendara biar tetap fokus.`;
  return {
    scenario: 'driving',
    confidence: Math.min(0.95, 0.74 + winner.score * 0.05),
    actions,
    replyText,
    traceLabels: actions.map((a) => a.label),
    sourceLabel: 'Rencana Aksi',
    canUndo: true,
  };
}
