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

export interface LeoMemoryState {
  version: 1;
  personaStyle: LeoPersonaStyle;
  nickname: string | null;
  favoriteArtists: string[];
  favoriteGenres: string[];
  activeEntities: LeoActiveEntities;
  activeGame: LeoActiveGame | null;
  recentTurns: LeoConversationTurn[];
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
}

const MAX_FAVORITES = 10;
const MAX_TURNS = 12;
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
  }

  return resolved.replace(/\s+/g, ' ').trim();
}
