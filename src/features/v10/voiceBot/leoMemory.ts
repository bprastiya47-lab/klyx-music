import { readSafeJson, removeSafeStorage, writeSafeJson } from '../../../utils/safeStorage';

export const LEO_MEMORY_STORAGE_KEY = 'refourx_v13_leo_memory_v1';

export type LeoPersonaStyle = 'akrab' | 'ringkas' | 'hangat';
export type LeoTimeSlot = 'pagi' | 'siang' | 'sore' | 'malam' | 'larut';

export interface LeoTimeSlotPattern {
  topMoods: string[];
  topArtists: string[];
  plays: number;
}

export interface LeoConversationTurn {
  role: 'user' | 'leo';
  text: string;
  topic?: string;
  timestamp: number;
}

export interface LeoActiveEntities {
  lastArtist?: string;
  lastTrackTitle?: string;
  lastPlaylistName?: string;
  lastMood?: string;
}

export interface LeoActiveGame {
  type: 'lyric_quiz';
  answerTitle: string;
  answerArtist: string;
  lyricClue: string;
  score: number;
}

export type LeoUserFactCategory = 'identity' | 'preference' | 'dislike' | 'life_context';

export interface LeoUserFact {
  id: string;
  category: LeoUserFactCategory;
  text: string;
  updatedAt: number;
}

export interface LeoMemoryState {
  version: 1;
  personaStyle: LeoPersonaStyle;
  nickname: string | null;
  favoriteArtists: string[];
  favoriteGenres: string[];
  activeEntities: LeoActiveEntities;
  activeGame: LeoActiveGame | null;
  recentTurns: LeoConversationTurn[];
  userFacts: LeoUserFact[];
  timeSlotPatterns: Record<LeoTimeSlot, LeoTimeSlotPattern>;
  skippedArtists: Record<string, number>;
  repeatedArtists: Record<string, number>;
  consecutiveSkipCount: number;
  preferredEqPreset: string | null;
  preferredAmbience: string | null;
  updatedAt: number;
}

export interface LeoTrackHint {
  title?: string | null;
  artist?: string | null;
}

export interface LeoConversationContext {
  personaStyle: LeoPersonaStyle;
  nickname: string | null;
  activeTrackTitle: string | null;
  activeTrackArtist: string | null;
  lastArtist: string | null;
  lastMood: string | null;
  lastTopic: string | null;
  localHour: number;
  recentLeoReplies: string[];
  recentUserTurns: string[];
  userFacts?: LeoUserFact[];
}

const MAX_FAVORITES = 10;
const MAX_TURNS = 12;
const MAX_USER_FACTS = 20;
const MAX_TRACKED_ARTIST_COUNTS = 20;
const LEO_TIME_SLOTS: readonly LeoTimeSlot[] = ['pagi', 'siang', 'sore', 'malam', 'larut'];

export function resolveLeoTimeSlot(now: Date = new Date()): LeoTimeSlot {
  const hour = now.getHours();
  if (hour >= 5 && hour < 11) return 'pagi';
  if (hour >= 11 && hour < 15) return 'siang';
  if (hour >= 15 && hour < 19) return 'sore';
  if (hour >= 19 && hour < 23) return 'malam';
  return 'larut';
}

function createEmptyTimeSlotPatterns(): Record<LeoTimeSlot, LeoTimeSlotPattern> {
  return {
    pagi: { topMoods: [], topArtists: [], plays: 0 },
    siang: { topMoods: [], topArtists: [], plays: 0 },
    sore: { topMoods: [], topArtists: [], plays: 0 },
    malam: { topMoods: [], topArtists: [], plays: 0 },
    larut: { topMoods: [], topArtists: [], plays: 0 },
  };
}

function sanitizeCountMap(input: unknown): Record<string, number> {
  if (!input || typeof input !== 'object') return {};
  const entries = Object.entries(input as Record<string, unknown>)
    .map(([k, v]) => [k.trim().slice(0, 80), typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(9999, Math.floor(v))) : 0] as const)
    .filter(([k, v]) => k.length > 0 && v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_TRACKED_ARTIST_COUNTS);
  return Object.fromEntries(entries);
}

function sanitizeTimeSlotPatterns(input: unknown): Record<LeoTimeSlot, LeoTimeSlotPattern> {
  const base = createEmptyTimeSlotPatterns();
  if (!input || typeof input !== 'object') return base;
  const raw = input as Record<string, unknown>;
  for (const slot of LEO_TIME_SLOTS) {
    const slotObj = raw[slot];
    if (!slotObj || typeof slotObj !== 'object') continue;
    const obj = slotObj as Record<string, unknown>;
    base[slot] = {
      topMoods: sanitizeStringList(obj.topMoods, 6),
      topArtists: sanitizeStringList(obj.topArtists, 6),
      plays: typeof obj.plays === 'number' && Number.isFinite(obj.plays) ? Math.max(0, Math.floor(obj.plays)) : 0,
    };
  }
  return base;
}

export function createDefaultLeoMemory(): LeoMemoryState {
  return {
    version: 1,
    personaStyle: 'akrab',
    nickname: null,
    favoriteArtists: [],
    favoriteGenres: [],
    activeEntities: {},
    activeGame: null,
    recentTurns: [],
    userFacts: [],
    timeSlotPatterns: createEmptyTimeSlotPatterns(),
    skippedArtists: {},
    repeatedArtists: {},
    consecutiveSkipCount: 0,
    preferredEqPreset: null,
    preferredAmbience: null,
    updatedAt: Date.now(),
  };
}

function sanitizeStringList(input: unknown, maxLen: number): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of input) {
    if (typeof item !== 'string') continue;
    const cleaned = item.trim().slice(0, 80);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= maxLen) break;
  }
  return out;
}

function sanitizeActiveGame(input: unknown): LeoActiveGame | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Record<string, unknown>;
  if (raw.type !== 'lyric_quiz') return null;
  const answerTitle = typeof raw.answerTitle === 'string' ? raw.answerTitle.trim().slice(0, 120) : '';
  const answerArtist = typeof raw.answerArtist === 'string' ? raw.answerArtist.trim().slice(0, 80) : '';
  const lyricClue = typeof raw.lyricClue === 'string' ? raw.lyricClue.trim().slice(0, 260) : '';
  if (!answerTitle || !lyricClue) return null;
  const score = typeof raw.score === 'number' && Number.isFinite(raw.score)
    ? Math.max(0, Math.min(999, Math.floor(raw.score)))
    : 0;
  return { type: 'lyric_quiz', answerTitle, answerArtist, lyricClue, score };
}

function sanitizeTurns(input: unknown): LeoConversationTurn[] {
  if (!Array.isArray(input)) return [];
  const out: LeoConversationTurn[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const obj = raw as Record<string, unknown>;
    const role = obj.role === 'leo' ? 'leo' : obj.role === 'user' ? 'user' : null;
    const text = typeof obj.text === 'string' ? obj.text.trim().slice(0, 420) : '';
    if (!role || !text) continue;
    const tsRaw = typeof obj.timestamp === 'number'
      ? obj.timestamp
      : typeof obj.timestampMs === 'number'
        ? obj.timestampMs
        : Date.now();
    const topicRaw = typeof obj.topic === 'string'
      ? obj.topic
      : typeof obj.intent === 'string'
        ? obj.intent
        : undefined;
    out.push({
      role,
      text,
      topic: topicRaw ? topicRaw.slice(0, 48) : undefined,
      timestamp: Number.isFinite(tsRaw) ? tsRaw : Date.now(),
    });
  }
  return out.slice(-MAX_TURNS);
}

function sanitizeUserFacts(input: unknown): LeoUserFact[] {
  if (!Array.isArray(input)) return [];
  const validCategories = new Set<LeoUserFactCategory>(['identity', 'preference', 'dislike', 'life_context']);
  const seen = new Set<string>();
  const out: LeoUserFact[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const obj = raw as Record<string, unknown>;
    const cat = typeof obj.category === 'string' && validCategories.has(obj.category as LeoUserFactCategory)
      ? (obj.category as LeoUserFactCategory)
      : null;
    const text = typeof obj.text === 'string' ? obj.text.trim().slice(0, 120) : '';
    if (!cat || !text) continue;
    const dedupeKey = `${cat}:${text.toLowerCase()}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    const id =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim().slice(0, 64)
        : `fact-${cat}-${text.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}`;
    const updatedAt =
      typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : Date.now();
    out.push({ id, category: cat, text, updatedAt });
  }
  return out.slice(-MAX_USER_FACTS);
}

export function loadLeoMemory(): LeoMemoryState {
  const raw = readSafeJson<Partial<LeoMemoryState> | null>(LEO_MEMORY_STORAGE_KEY, null);
  if (!raw || typeof raw !== 'object') return createDefaultLeoMemory();
  const personaStyle: LeoPersonaStyle =
    raw.personaStyle === 'ringkas' || raw.personaStyle === 'hangat' || raw.personaStyle === 'akrab'
      ? raw.personaStyle
      : 'akrab';
  const nickname =
    typeof raw.nickname === 'string' && raw.nickname.trim().length > 0
      ? raw.nickname.trim().slice(0, 40)
      : null;
  const rawEntities =
    raw.activeEntities && typeof raw.activeEntities === 'object' ? raw.activeEntities : {};
  const activeEntities: LeoActiveEntities = {};
  const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
  activeEntities.lastArtist = str(rawEntities.lastArtist, 80);
  activeEntities.lastTrackTitle = str(rawEntities.lastTrackTitle, 120);
  activeEntities.lastPlaylistName = str(rawEntities.lastPlaylistName, 80);
  activeEntities.lastMood = str(rawEntities.lastMood, 40);
  return {
    version: 1,
    personaStyle,
    nickname,
    favoriteArtists: sanitizeStringList(raw.favoriteArtists, MAX_FAVORITES),
    favoriteGenres: sanitizeStringList(raw.favoriteGenres, MAX_FAVORITES),
    activeEntities,
    activeGame: sanitizeActiveGame(raw.activeGame),
    recentTurns: sanitizeTurns(raw.recentTurns),
    userFacts: sanitizeUserFacts(raw.userFacts),
    timeSlotPatterns: sanitizeTimeSlotPatterns(raw.timeSlotPatterns),
    skippedArtists: sanitizeCountMap(raw.skippedArtists),
    repeatedArtists: sanitizeCountMap(raw.repeatedArtists),
    consecutiveSkipCount:
      typeof raw.consecutiveSkipCount === 'number' && Number.isFinite(raw.consecutiveSkipCount)
        ? Math.max(0, Math.min(50, Math.floor(raw.consecutiveSkipCount)))
        : 0,
    preferredEqPreset: str(raw.preferredEqPreset, 40) ?? null,
    preferredAmbience: str(raw.preferredAmbience, 32) ?? null,
    updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(),
  };
}

export function saveLeoMemory(state: LeoMemoryState): LeoMemoryState {
  const next: LeoMemoryState = {
    version: 1,
    personaStyle: state.personaStyle,
    nickname: state.nickname ? state.nickname.trim().slice(0, 40) : null,
    favoriteArtists: sanitizeStringList(state.favoriteArtists, MAX_FAVORITES),
    favoriteGenres: sanitizeStringList(state.favoriteGenres, MAX_FAVORITES),
    activeEntities: { ...state.activeEntities },
    activeGame: sanitizeActiveGame(state.activeGame),
    recentTurns: state.recentTurns.slice(-MAX_TURNS),
    userFacts: sanitizeUserFacts(state.userFacts),
    timeSlotPatterns: sanitizeTimeSlotPatterns(state.timeSlotPatterns),
    skippedArtists: sanitizeCountMap(state.skippedArtists),
    repeatedArtists: sanitizeCountMap(state.repeatedArtists),
    consecutiveSkipCount: Math.max(0, Math.min(50, Math.floor(state.consecutiveSkipCount || 0))),
    preferredEqPreset: state.preferredEqPreset ? state.preferredEqPreset.trim().slice(0, 40) : null,
    preferredAmbience: state.preferredAmbience ? state.preferredAmbience.trim().slice(0, 32) : null,
    updatedAt: Date.now(),
  };
  writeSafeJson(LEO_MEMORY_STORAGE_KEY, next);
  return next;
}

export function resetLeoMemory(keepPersona = true): LeoMemoryState {
  const current = keepPersona ? loadLeoMemory().personaStyle : 'akrab';
  removeSafeStorage(LEO_MEMORY_STORAGE_KEY);
  const fresh: LeoMemoryState = {
    ...createDefaultLeoMemory(),
    personaStyle: current,
  };
  writeSafeJson(LEO_MEMORY_STORAGE_KEY, fresh);
  return fresh;
}

export function updateLeoPersonaStyle(style: LeoPersonaStyle): LeoMemoryState {
  const state = loadLeoMemory();
  return saveLeoMemory({ ...state, personaStyle: style });
}

export function updateLeoNickname(nickname: string | null): LeoMemoryState {
  const state = loadLeoMemory();
  return saveLeoMemory({
    ...state,
    nickname: nickname && nickname.trim() ? nickname.trim().slice(0, 40) : null,
  });
}

export function recordFavoriteArtist(artist: string): LeoMemoryState {
  const cleaned = artist.trim();
  if (!cleaned) return loadLeoMemory();
  const state = loadLeoMemory();
  const filtered = state.favoriteArtists.filter((a) => a.toLowerCase() !== cleaned.toLowerCase());
  return saveLeoMemory({
    ...state,
    favoriteArtists: [cleaned, ...filtered].slice(0, MAX_FAVORITES),
    activeEntities: {
      ...state.activeEntities,
      lastArtist: cleaned,
    },
  });
}

export function recordFavoriteGenre(genre: string): LeoMemoryState {
  const cleaned = genre.trim();
  if (!cleaned) return loadLeoMemory();
  const state = loadLeoMemory();
  const filtered = state.favoriteGenres.filter((g) => g.toLowerCase() !== cleaned.toLowerCase());
  return saveLeoMemory({
    ...state,
    favoriteGenres: [cleaned, ...filtered].slice(0, MAX_FAVORITES),
  });
}

export function recordLeoTrackSkip(artist?: string | null): LeoMemoryState {
  const state = loadLeoMemory();
  const skippedArtists = { ...state.skippedArtists };
  const cleanArtist = artist?.trim().slice(0, 80);
  if (cleanArtist) {
    skippedArtists[cleanArtist] = (skippedArtists[cleanArtist] || 0) + 1;
  }
  return saveLeoMemory({
    ...state,
    skippedArtists,
    consecutiveSkipCount: Math.min(50, (state.consecutiveSkipCount || 0) + 1),
  });
}

export function recordLeoTrackRepeat(
  artist?: string | null,
  mood?: string | null,
  now: Date = new Date()
): LeoMemoryState {
  const state = loadLeoMemory();
  const repeatedArtists = { ...state.repeatedArtists };
  const cleanArtist = artist?.trim().slice(0, 80);
  if (cleanArtist) {
    repeatedArtists[cleanArtist] = (repeatedArtists[cleanArtist] || 0) + 1;
  }
  const slot = resolveLeoTimeSlot(now);
  const prevSlot = state.timeSlotPatterns[slot];
  const nextMoods = mood?.trim()
    ? [mood.trim(), ...prevSlot.topMoods.filter((m) => m.toLowerCase() !== mood.trim().toLowerCase())].slice(0, 6)
    : prevSlot.topMoods;
  const nextArtists = cleanArtist
    ? [cleanArtist, ...prevSlot.topArtists.filter((a) => a.toLowerCase() !== cleanArtist.toLowerCase())].slice(0, 6)
    : prevSlot.topArtists;
  return saveLeoMemory({
    ...state,
    repeatedArtists,
    consecutiveSkipCount: 0,
    timeSlotPatterns: {
      ...state.timeSlotPatterns,
      [slot]: {
        topMoods: nextMoods,
        topArtists: nextArtists,
        plays: prevSlot.plays + 1,
      },
    },
  });
}

export function recordLeoPlaybackPattern(
  artist?: string | null,
  mood?: string | null,
  now: Date = new Date()
): LeoMemoryState {
  const state = loadLeoMemory();
  const slot = resolveLeoTimeSlot(now);
  const prevSlot = state.timeSlotPatterns[slot];
  const cleanArtist = artist?.trim().slice(0, 80);
  const cleanMood = mood?.trim().slice(0, 40);
  const nextMoods = cleanMood
    ? [cleanMood, ...prevSlot.topMoods.filter((m) => m.toLowerCase() !== cleanMood.toLowerCase())].slice(0, 6)
    : prevSlot.topMoods;
  const nextArtists = cleanArtist
    ? [cleanArtist, ...prevSlot.topArtists.filter((a) => a.toLowerCase() !== cleanArtist.toLowerCase())].slice(0, 6)
    : prevSlot.topArtists;
  return saveLeoMemory({
    ...state,
    consecutiveSkipCount: 0,
    timeSlotPatterns: {
      ...state.timeSlotPatterns,
      [slot]: {
        topMoods: nextMoods,
        topArtists: nextArtists,
        plays: prevSlot.plays + 1,
      },
    },
  });
}

export function recordLeoAudioPreference(prefs: {
  eqPreset?: string | null;
  ambience?: string | null;
}): LeoMemoryState {
  const state = loadLeoMemory();
  return saveLeoMemory({
    ...state,
    preferredEqPreset: prefs.eqPreset !== undefined ? (prefs.eqPreset ? prefs.eqPreset.trim().slice(0, 40) : null) : state.preferredEqPreset,
    preferredAmbience: prefs.ambience !== undefined ? (prefs.ambience ? prefs.ambience.trim().slice(0, 32) : null) : state.preferredAmbience,
  });
}

export function getTimeSlotFavoriteMood(
  memory: LeoMemoryState,
  now: Date = new Date()
): string | null {
  const slot = resolveLeoTimeSlot(now);
  return memory.timeSlotPatterns[slot]?.topMoods[0] ?? null;
}

export function updateLeoEntities(partial: Partial<LeoActiveEntities>): LeoMemoryState {
  const state = loadLeoMemory();
  const merged: LeoActiveEntities = { ...state.activeEntities };
  if (partial.lastArtist?.trim()) merged.lastArtist = partial.lastArtist.trim().slice(0, 80);
  if (partial.lastTrackTitle?.trim()) merged.lastTrackTitle = partial.lastTrackTitle.trim().slice(0, 120);
  if (partial.lastPlaylistName?.trim()) merged.lastPlaylistName = partial.lastPlaylistName.trim().slice(0, 80);
  if (partial.lastMood?.trim()) merged.lastMood = partial.lastMood.trim().slice(0, 40);
  return saveLeoMemory({ ...state, activeEntities: merged });
}

export function setLeoActiveGame(game: LeoActiveGame | null): LeoMemoryState {
  const state = loadLeoMemory();
  return saveLeoMemory({ ...state, activeGame: game });
}

export function clearLeoActiveGame(): LeoMemoryState {
  return setLeoActiveGame(null);
}

export function recordLeoTurn(
  role: 'user' | 'leo',
  text: string,
  topic?: string
): LeoMemoryState {
  const cleaned = text.trim();
  if (!cleaned) return loadLeoMemory();
  const state = loadLeoMemory();
  const nextTurns: LeoConversationTurn[] = [
    ...state.recentTurns,
    {
      role,
      text: cleaned.slice(0, 420),
      topic: topic ? topic.slice(0, 48) : undefined,
      timestamp: Date.now(),
    },
  ].slice(-MAX_TURNS);
  return saveLeoMemory({ ...state, recentTurns: nextTurns });
}

export function extractNicknameFromText(text: string): string | null {
  const patterns = [
    /\b(?:panggil\s+(?:aku|gue|gw|saya)|namaku|nama\s+(?:aku|gue|gw|saya)\s+(?:itu\s+)?)\s+([a-zA-Z\u00C0-\u024F]{2,24})\b/i,
    /\b(?:call\s+me|my\s+name\s+is)\s+([a-zA-Z\u00C0-\u024F]{2,24})\b/i,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) {
      const candidate = match[1].trim();
      if (!/^(leo|x|bro|bang|kak|aku|kamu|dia|saja|aja|dong|yah|ya)$/i.test(candidate)) {
        return candidate.charAt(0).toUpperCase() + candidate.slice(1);
      }
    }
  }
  return null;
}

function resolveEffectiveNickname(memoryNickname: string | null, listenerName?: string | null): string | null {
  if (memoryNickname && memoryNickname.trim()) return memoryNickname.trim();
  const fallback = listenerName?.trim();
  if (!fallback || /^(pendengar|tamu|guest|user|listener)$/i.test(fallback)) return null;
  return fallback.slice(0, 40);
}

export function extractUserFactsFromMessage(
  text: string
): Array<{ category: LeoUserFactCategory; text: string }> {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (clean.length < 6) return [];
  const extracted: Array<{ category: LeoUserFactCategory; text: string }> = [];
  const pushUnique = (category: LeoUserFactCategory, factText: string) => {
    const trimmed = factText.replace(/[.!?,;:\s]+$/, '').trim().slice(0, 100);
    if (trimmed.length < 3) return;
    if (extracted.some((f) => f.category === category && f.text.toLowerCase() === trimmed.toLowerCase())) {
      return;
    }
    extracted.push({ category, text: trimmed });
  };

  // Dislikes (high priority so recommendation filters respect them)
  const dislikePatterns = [
    /\b(?:aku|gue|gw|saya)\s+(?:gak|ga|nggak|tidak|kurang)\s+suka\s+(?:musik|lagu|genre|artis)?\s*([^.!?,;\n]{2,50})/i,
    /\b(?:aku|gue|gw|saya)\s+benci\s+(?:musik|lagu|genre)?\s*([^.!?,;\n]{2,50})/i,
    /\bi\s+(?:don'?t\s+like|hate|dislike)\s+([^.!?,;\n]{2,50})/i,
  ];
  for (const re of dislikePatterns) {
    const m = clean.match(re);
    if (m?.[1]) {
      const target = m[1].replace(/\b(?:banget|sekali|sih|deh|dong|ya|itu|ini)\b/gi, '').trim();
      if (target.length >= 2 && !/^(kamu|leo|itu|ini|dia)$/i.test(target)) {
        pushUnique('dislike', `Kurang suka ${target}`);
      }
    }
  }

  // Preferences (check only when NOT preceded by negation)
  const prefPatterns = [
    /(?<!\b(?:gak|ga|nggak|tidak|kurang|don'?t)\s)\b(?:aku|gue|gw|saya)\s+(?:suka(?:\s+banget)?|seneng|gemar|doyan)\s+(?:dengerin\s+|musik\s+|lagu\s+)?([^.!?,;\n]{2,55})/i,
    /\b(?:favoritku|lagu\s+favoritku|genre\s+favoritku|my\s+favorite\s+(?:genre|music|artist)\s+is)\s+([^.!?,;\n]{2,55})/i,
  ];
  for (const re of prefPatterns) {
    const m = clean.match(re);
    if (m?.[1]) {
      const target = m[1].replace(/\b(?:banget|sekali|sih|deh|dong|ya|aja)\b/gi, '').trim();
      if (target.length >= 2 && !/^(kamu|leo|itu|ini|dia|tidur|makan)$/i.test(target)) {
        pushUnique('preference', `Suka ${target}`);
      }
    }
  }

  // Life context (upcoming exams, thesis, coding, deadlines, interviews)
  const lifePatterns = [
    /\b((?:besok|minggu\s+depan|nanti|hari\s+ini)\s+(?:(?:aku|gue|gw|saya)\s+)?(?:ada\s+)?(?:ujian|presentasi|sidang|wawancara|interview|meeting|deadline)[^.!?,;\n]{0,45})/i,
    /\b(lagi\s+(?:ngerjain|nulis|kejar|garap)\s+(?:skripsi|tugas\s+akhir|proyek|project|deadline|tesis)[^.!?,;\n]{0,40})/i,
  ];
  for (const re of lifePatterns) {
    const m = clean.match(re);
    if (m?.[1]) {
      pushUnique('life_context', m[1].trim());
    }
  }

  // Identity (profession / role)
  const identityMatch = clean.match(
    /\b(?:aku|gue|gw|saya)\s+(?:seorang\s+)?(mahasiswa|pelajar|anak\s+kuliah|programmer|developer|engineer|desainer|designer|musisi|dokter|guru|freelancer)[^.!?,;\n]{0,25}/i
  );
  if (identityMatch?.[0]) {
    pushUnique('identity', identityMatch[0].replace(/^(?:aku|gue|gw|saya)\s+/i, '').trim());
  }

  return extracted;
}

export function addLeoUserFacts(
  facts: Array<{ category: LeoUserFactCategory; text: string }>
): LeoMemoryState {
  if (!facts || facts.length === 0) return loadLeoMemory();
  const state = loadLeoMemory();
  const merged = [...state.userFacts];
  const now = Date.now();
  for (const f of facts) {
    const text = f.text.trim().slice(0, 120);
    if (!text) continue;
    const existingIdx = merged.findIndex(
      (item) => item.category === f.category && item.text.toLowerCase() === text.toLowerCase()
    );
    if (existingIdx >= 0) {
      merged[existingIdx] = { ...merged[existingIdx], updatedAt: now };
    } else {
      merged.push({
        id: `fact-${f.category}-${now}-${Math.random().toString(36).slice(2, 6)}`,
        category: f.category,
        text,
        updatedAt: now,
      });
    }
  }
  return saveLeoMemory({ ...state, userFacts: merged.slice(-MAX_USER_FACTS) });
}

export function removeLeoUserFact(id: string): LeoMemoryState {
  const state = loadLeoMemory();
  return saveLeoMemory({
    ...state,
    userFacts: state.userFacts.filter((f) => f.id !== id),
  });
}

export function clearLeoUserFacts(): LeoMemoryState {
  const state = loadLeoMemory();
  return saveLeoMemory({ ...state, userFacts: [] });
}

export function getLeoDislikedTerms(memory?: LeoMemoryState | null): string[] {
  const state = memory ?? loadLeoMemory();
  const terms: string[] = [];
  for (const fact of state.userFacts || []) {
    if (fact.category !== 'dislike') continue;
    const cleaned = fact.text
      .replace(/^(?:kurang\s+suka|tidak\s+suka|gak\s+suka|ga\s+suka|benci|dislike)\s+/i, '')
      .trim();
    if (cleaned.length >= 2) terms.push(cleaned);
  }
  return terms;
}

export function buildLeoConversationContext(
  memory: LeoMemoryState,
  currentTrack?: LeoTrackHint | null,
  nowOrListenerName?: Date | string | null,
  maybeNow?: Date
): LeoConversationContext {
  const listenerName = typeof nowOrListenerName === 'string' ? nowOrListenerName : null;
  const now = nowOrListenerName instanceof Date ? nowOrListenerName : (maybeNow ?? new Date());
  const recentLeoReplies = memory.recentTurns
    .filter((turn) => turn.role === 'leo')
    .slice(-4)
    .map((turn) => turn.text);
  const recentUserTurns = memory.recentTurns
    .filter((turn) => turn.role === 'user')
    .slice(-4)
    .map((turn) => turn.text);
  const lastTopic = [...memory.recentTurns].reverse().find((t) => Boolean(t.topic))?.topic ?? null;
  return {
    personaStyle: memory.personaStyle,
    nickname: resolveEffectiveNickname(memory.nickname, listenerName),
    activeTrackTitle: currentTrack?.title?.trim() || memory.activeEntities.lastTrackTitle || null,
    activeTrackArtist: currentTrack?.artist?.trim() || memory.activeEntities.lastArtist || null,
    lastArtist: memory.activeEntities.lastArtist || currentTrack?.artist?.trim() || null,
    lastMood: memory.activeEntities.lastMood || null,
    lastTopic,
    localHour: now.getHours(),
    recentLeoReplies,
    recentUserTurns,
    userFacts: memory.userFacts ?? [],
  };
}

/**
 * Resolves anaphoric pronoun references ("dia", "artis itu", "lagu ini", "lagu populernya", "yang tadi")
 * across turns using Leo's local memory and active track metadata.
 * Carefully avoids rewriting emotional/curhat sentences like "dia ninggalin aku".
 */
export function resolvePronounReferences(
  text: string,
  memory: LeoMemoryState,
  currentTrack?: LeoTrackHint | null
): string {
  const trimmed = text.trim();
  if (!trimmed) return trimmed;

  const activeArtist =
    currentTrack?.artist?.trim() || memory.activeEntities.lastArtist?.trim() || '';
  const rememberedArtist =
    memory.activeEntities.lastArtist?.trim() || currentTrack?.artist?.trim() || '';
  const activeTitle =
    currentTrack?.title?.trim() || memory.activeEntities.lastTrackTitle?.trim() || '';
  const rememberedTrack = memory.activeEntities.lastTrackTitle?.trim() || activeTitle;

  let resolved = trimmed;

  // "artis ini" / "penyanyi ini" / "band ini" -> currently playing artist first
  if (activeArtist) {
    resolved = resolved.replace(/\b(?:artis|penyanyi|musisi|band)\s+ini\b/gi, activeArtist);
    resolved = resolved.replace(/\bthis\s+(?:artist|singer|band)\b/gi, activeArtist);
  }

  // "artis itu" / "penyanyi itu" / "band itu" -> last mentioned artist first
  if (rememberedArtist) {
    resolved = resolved.replace(/\b(?:artis|penyanyi|musisi|band)\s+(?:itu|tadi|tersebut)\b/gi, rememberedArtist);
    resolved = resolved.replace(/\bthat\s+(?:artist|singer|band)\b/gi, rememberedArtist);
  }

  const targetArtist = rememberedArtist || activeArtist;
  if (targetArtist) {
    // "lagu populernya" / "lagu hitsnya" / "lagu terbaiknya" / "lagu barunya"
    resolved = resolved.replace(
      /\b(lagu|musik|track)\s+(populer|hits?|terbaik|terbaru|baru|top|favorit)nya\b/gi,
      `$1 $2 ${targetArtist}`
    );
    // "lagunya" / "lagu dia" / "karya dia" when tied to a music verb
    resolved = resolved.replace(
      /\b(putar|setel|play|cari|carikan|antrekan|taruh|tambah(?:kan)?|dengar(?:in|kan)?)\s+(?:lagu(?:nya)?\s+dia|lagunya|karya\s+dia|musik(?:nya)?\s+dia|their\s+songs?|his\s+songs?|her\s+songs?)\b/gi,
      `$1 lagu ${targetArtist}`
    );
    // "profilnya" / "profil dia" / "albumnya" / "album dia" / "halaman dia"
    resolved = resolved.replace(
      /\b(profil|album|halaman|diskografi|profile|albums?)(?:nya|\s+(?:dia|mereka|beliau|him|her|them))\b/gi,
      `$1 ${targetArtist}`
    );
    // "buka dia" / "lihat dia"
    resolved = resolved.replace(
      /\b(buka|lihat|tampilkan|cek)\s+(?:profil\s+)?dia\b/gi,
      `buka profil ${targetArtist}`
    );
    // "lagu lain dari dia" / "more from them"
    resolved = resolved.replace(
      /\b(dari|by|from)\s+(?:dia|mereka|artis\s+itu|him|her|them)\b/gi,
      `$1 ${targetArtist}`
    );
    // "mirip dia" / "mirip artis itu"
    resolved = resolved.replace(
      /\b(mirip|seperti|kayak|similar\s+to)\s+(?:dia|mereka|artis\s+itu)\b/gi,
      `$1 ${targetArtist}`
    );
  }

  // "yang tadi" with a playback/queue verb -> remembered track or artist
  const earlierTarget = rememberedTrack
    ? (rememberedArtist ? `${rememberedTrack} ${rememberedArtist}` : rememberedTrack)
    : rememberedArtist;
  if (earlierTarget) {
    resolved = resolved.replace(
      /\b(putar(?:kan|in)?|setel(?:kan|in)?|play|antrekan|taruh|cari(?:kan)?)\s+(?:lagu\s+)?yang\s+tadi\b/gi,
      `$1 lagu ${earlierTarget}`
    );
  }

  // "lagu mirip ini" / "lagu seperti lagu ini" -> inject title + artist when asking for similar songs
  if (activeTitle) {
    const trackLabel = activeArtist ? `${activeTitle} ${activeArtist}` : activeTitle;
    resolved = resolved.replace(
      /\b(mirip|seperti|kayak|similar\s+to|like)\s+(?:lagu\s+ini|track\s+ini|ini|this\s+song|this\s+track)\b/gi,
      `$1 ${trackLabel}`
    );
    // "yang versi akustik" / "versi akustiknya" -> explicit acoustic search for current track
    if (/^\s*(?:putar(?:kan|in)?\s+)?(?:yang\s+)?versi\s+(?:akustik|acoustic|live|slowed)(?:nya)?\s*$/i.test(resolved)) {
      const variantMatch = resolved.match(/(akustik|acoustic|live|slowed)/i);
      const variant = variantMatch ? variantMatch[1] : 'akustik';
      resolved = `putar lagu ${trackLabel} ${variant}`;
    }
  }

  return resolved.replace(/\s+/g, ' ').trim();
}

export type LeoSelectionReference =
  | { kind: 'pick_index'; index: number }
  | { kind: 'queue_all' }
  | { kind: 'acoustic_variant'; query: string };

/**
 * Resolves follow-up list & variant references like:
 * - "yang nomor 2 aja" / "putar yang pertama" / "pilih nomor 3"
 * - "masukin semua ke antrean" / "antrekan semua"
 * - "yang versi akustik"
 */
export function resolveLeoSelectionReference(
  text: string,
  currentTrack?: LeoTrackHint | null
): LeoSelectionReference | null {
  const clean = (text || '').trim().toLowerCase();
  if (!clean) return null;

  if (/\b(?:masukin|masukkan|tambah(?:in|kan)?|antrekan|taruh)\s+semua(?:\s+(?:lagu|itu|tadi))?\s*(?:ke\s+antrean|ke\s+queue)?\b/i.test(clean) || /\bqueue\s+all\b/i.test(clean)) {
    return { kind: 'queue_all' };
  }

  const ordinalMap: Record<string, number> = {
    pertama: 0,
    kesatu: 0,
    satu: 0,
    first: 0,
    kedua: 1,
    dua: 1,
    second: 1,
    ketiga: 2,
    tiga: 2,
    third: 2,
    keempat: 3,
    empat: 3,
    fourth: 3,
    kelima: 4,
    lima: 4,
    fifth: 4,
  };

  const numMatch = clean.match(
    /^(?:putar(?:kan|in)?\s+|setel(?:kan|in)?\s+|pilih\s+|play\s+)?(?:lagu\s+)?(?:yang\s+)?(?:nomor|no\.?|urutan|#)\s*(\d{1,2})(?:\s+(?:aja|saja|dong|ya))?$/i
  );
  if (numMatch?.[1]) {
    const idx = Number.parseInt(numMatch[1], 10) - 1;
    if (idx >= 0 && idx < 20) return { kind: 'pick_index', index: idx };
  }

  const ordMatch = clean.match(
    /^(?:putar(?:kan|in)?\s+|setel(?:kan|in)?\s+|pilih\s+|play\s+)?(?:lagu\s+)?(?:yang\s+)?(pertama|kesatu|kedua|ketiga|keempat|kelima|first|second|third|fourth|fifth)(?:\s+(?:aja|saja|dong|ya))?$/i
  );
  if (ordMatch?.[1] && ordMatch[1] in ordinalMap) {
    return { kind: 'pick_index', index: ordinalMap[ordMatch[1]] };
  }

  const acousticMatch = clean.match(
    /^(?:putar(?:kan|in)?\s+|cari(?:in|kan)?\s+|ganti\s+(?:ke\s+)?)?(?:yang\s+)?versi\s+(akustik|acoustic|live|slowed|sped\s+up)(?:nya)?(?:\s+(?:aja|saja|dong|ya))?$/i
  );
  if (acousticMatch?.[1] && currentTrack?.title) {
    const base = currentTrack.artist
      ? `${currentTrack.title} ${currentTrack.artist}`
      : currentTrack.title;
    return { kind: 'acoustic_variant', query: `${base} ${acousticMatch[1]}` };
  }

  return null;
}
