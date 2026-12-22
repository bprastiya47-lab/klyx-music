import { detectCurhatInput, type CurhatCategory } from './curhatEngine';
import type { ArtistKnowledgeIntentKind, LeoStatsScope } from './leoCatalogRag';
import { parseLeoExtendedIntent } from './leoExtendedIntents';
import { splitLeoMultiIntentClauses } from './leoMiddleBrain';
import { cleanColloquialMusicQuery } from './leoSmartRecovery';

export type VoiceCommandLanguage = 'id-ID' | 'en-US';
export type VoiceLanguage = VoiceCommandLanguage;
export type VoiceMediaMode = 'audio' | 'video' | 'alternate_source';

export type VoiceIntentType =
  | 'next'
  | 'prev'
  | 'repeat_track'
  | 'pause'
  | 'play'
  | 'volume_up'
  | 'volume_down'
  | 'volume_set'
  | 'volume_mute'
  | 'set_speed'
  | 'toggle_shuffle'
  | 'cycle_repeat'
  | 'like'
  | 'block'
  | 'identify_current'
  | 'whats_next'
  | 'tell_time'
  | 'play_song'
  | 'search'
  | 'play_playlist'
  | 'play_mood'
  | 'tempo_slower'
  | 'tempo_faster'
  | 'sleep_timer'
  | 'lyrics_mode'
  | 'add_to_playlist'
  | 'play_similar'
  | 'eq_control'
  | 'booster_control'
  | 'driving_mode'
  | 'open_artist'
  | 'seek_relative'
  | 'queue_next'
  | 'save_offline'
  | 'switch_media_mode'
  | 'play_radio'
  | 'create_smart_playlist'
  | 'start_focus_timer'
  | 'listening_stats'
  | 'mini_knowledge'
  | 'explain_song'
  | 'artist_knowledge'
  | 'lyric_quiz'
  | 'ambience_control'
  | 'open_studio_clip'
  | 'chorus_timestamp'
  | 'compound'
  | 'curhat'
  | 'wake_only'
  | 'unknown';

export type VoiceEqAction = 'open' | 'close' | 'bass_boost_on' | 'bass_boost_off' | 'preset';
export type VoiceBoosterAction = 'open' | 'on' | 'off' | 'set_percent';

export interface ParsedVoiceIntent {
  type: VoiceIntentType;
  language: VoiceCommandLanguage;
  rawTranscript: string;
  cleanedCommand: string;
  hadWakeWord: boolean;
  query?: string;
  artistQuery?: string;
  artistKnowledgeKind?: ArtistKnowledgeIntentKind;
  seekDeltaSec?: number;
  mediaMode?: VoiceMediaMode;
  trackCount?: number;
  focusMinutes?: number;
  statsScope?: LeoStatsScope;
  rawQuestion?: string;
  playlistName?: string;
  targetPlaylistName?: string;
  sleepMinutes?: number | 'end-of-track' | null;
  lyricsAction?: 'open' | 'close' | 'toggle';
  volumePercent?: number;
  playbackRate?: number;
  moodKey?: 'santai' | 'semangat' | 'fokus' | 'galau' | 'tidur' | 'pesta';
  moodQuery?: string;
  eqAction?: VoiceEqAction;
  eqPresetName?: string;
  boosterAction?: VoiceBoosterAction;
  boosterPercent?: number;
  drivingAction?: 'open' | 'close';
  ambienceId?: 'rain' | 'cafe' | 'fireplace' | 'ocean' | 'brown-noise' | 'pink-noise' | 'all';
  ambienceAction?: 'on' | 'off';
  vibeShift?: 'calmer' | 'energetic';
  chainedIntents?: ParsedVoiceIntent[];
  curhatCategory?: CurhatCategory;
  isOfflineCapable: boolean;
}

const WAKE_FILLER_PREFIX = '(?:(?:eh|uh|nah|bang|bro|tolong|coba|yo)\\s+){0,2}';
const WAKE_GREETING_WORD = '(?:halo|hallo|helo|hello|hey|hei|hai|hi|ok|oke|okay|elo|alo|bang|bro|yo)';
const WAKE_PHONETIC_LEO = '(?:leo|lio|lewo|leyo|liyo|liu|lelo|leow|leon|lion)';
const WAKE_BARE_ANYWHERE_LEO = '(?:leo|lio|lewo|leyo|liyo|lelo|leow)';
const WAKE_GREETED_LEO_FUZZY = '(?:leo|lio|lewo|leyo|liyo|liu|lelo|leow|cleo|rio|riyo|neo|theo|deo|leon|lion)';
const WAKE_PHONETIC_X = '(?:(?:x|eks)|ex|exs|ek|iks|ix|axe|ax|es|10)';
const WAKE_MERGED_GLITCH =
  '(?:haloleo|haileo|heyleo|heylo|hileo|okleo|okeleo|helloleo|heloleo|halolio|hellolio|helolio|heylio|halolo|halorio|hellorio|haloneo|helloneo|hayek|haiek|haiex|halox|hellox|heyx|heix|okx|okex)';
const WAKE_DIRECT_CMD_LOOKAHEAD =
  '(?=(?:next|lanjut|berikutnya|lewati|skip|prev|previous|sebelumnya|lagu|lagunya|musik|ulang|pause|berhenti|jeda|stop|play|putar|putarkan|putarin|puter|puterin|setel|setelin|setelkan|stel|stelin|mainin|mainkan|denger|dengerin|mau|pengen|pingin|ingin|ganti|gas|gasin|volume|suara|kecil|kecilin|kecilkan|besar|besarin|besarkan|gede|gedein|pelanin|kencengin|kencangin|naik|naikin|turun|turunin|mute|bisukan|favorit|favoritin|suka|sukai|like|love|blokir|blokirin|block|ini|what|cari|carikan|cariin|search|find|kasih|atur|pasang|potong|nyalain|nyalakan|aktifin|aktifkan|matiin|matikan|buka|tutup|lihat|cek|tambah|tambahin|tambahkan|taruh|taro|simpan|simpen|unduh|download|save|maju|mundur|rewind|forward|buat|buatkan|buatin|bikin|bikinin|create|fokus|pomodoro|statistik|berapa|hitung|siapa|show|open|add|set|song|listen|tolong|coba|bisa|boleh|please|apa|gimana|cerita|ceritain|arti|makna|bedah|curhat|jokes?|bass|eq|equalizer|booster|boost|ambience|studio|reff|chorus|mode|sleep|timer|radio|main|tebak|kuis)\\b)';

const WAKE_WORD_PREFIX_RE = new RegExp(
  `^\\s*${WAKE_FILLER_PREFIX}(?:${WAKE_GREETING_WORD}\\s*[,:]?\\s*(?:${WAKE_GREETED_LEO_FUZZY}|${WAKE_PHONETIC_X})\\b|${WAKE_MERGED_GLITCH}\\b|(?:${WAKE_PHONETIC_LEO}|x|eks)\\s*[,:]\\s*|(?:${WAKE_PHONETIC_LEO})\\s+|(?:x|eks)\\s+${WAKE_DIRECT_CMD_LOOKAHEAD})`,
  'i'
);

const STANDALONE_WAKE_RE = new RegExp(
  `^\\s*${WAKE_FILLER_PREFIX}(?:${WAKE_GREETING_WORD}\\s*[,:]?\\s*(?:${WAKE_GREETED_LEO_FUZZY}|${WAKE_PHONETIC_X})|${WAKE_MERGED_GLITCH}|(?:${WAKE_PHONETIC_LEO}|x|eks))\\s*[!.,?]*$`,
  'i'
);

const WAKE_GREETED_ANYWHERE_RE = new RegExp(
  `(?:^|\\b)(?:${WAKE_GREETING_WORD}\\s*[,:]?\\s*(?:${WAKE_GREETED_LEO_FUZZY}|${WAKE_PHONETIC_X})\\b|${WAKE_MERGED_GLITCH}\\b)`,
  'i'
);

const WAKE_BARE_ANYWHERE_RE = new RegExp(
  `(?:^|\\b)${WAKE_BARE_ANYWHERE_LEO}\\b`,
  'i'
);

const EXPLICIT_QUERY_PREFIX_BEFORE_BARE_LEO_RE =
  /^\s*(?:tolong\s+|coba\s+)?(?:putar|putarkan|putarin|puter|puterin|setel|setelin|stel|stelin|play|cari|carikan|cariin|search|find|siapa|apa|cerita|ceritain|bedah|profil|biodata|tentang)\b/i;

const INDONESIAN_HINT_RE =
  /\b(halo|hai|lanjut|berikutnya|lewati|sebelumnya|lagu|ulang|berhenti|jeda|putar|naik|turun|besarkan|kecilkan|bisukan|favoritkan|suka|blokir|ini|apa|cari|carikan|berjudul|santai|semangat|fokus|galau|tidur|pesta|berkendara|nyetir|nyalain|matiin|gasin|kecilin|gedein|pelanin|kencengin|lalu|terus)\b/i;

const ENGLISH_HINT_RE =
  /\b(hello|hey|hi|next|skip|previous|prev|back|restart|repeat|pause|stop|play|resume|volume|louder|quieter|mute|unmute|like|favorite|block|what|who|are|you|song|playing|search|find|titled|playlist|chill|focus|energetic|workout|sad|sleep|party|joke|jokes|funny|bored|morning|afternoon|evening|night|advice|recommend|coffee|tea|thanks|thank|driving|equalizer|booster|then)\b/i;

const MOOD_PRESET_MAP: Record<
  string,
  { key: 'santai' | 'semangat' | 'fokus' | 'galau' | 'tidur' | 'pesta'; query: string }
> = {
  santai: { key: 'santai', query: 'chill pop indie rnb acoustic relaxing' },
  chill: { key: 'santai', query: 'chill pop indie rnb acoustic relaxing' },
  relax: { key: 'santai', query: 'chill pop indie rnb acoustic relaxing' },
  adem: { key: 'santai', query: 'chill pop indie rnb acoustic relaxing' },
  kalem: { key: 'santai', query: 'chill pop indie rnb acoustic relaxing' },
  semangat: { key: 'semangat', query: 'energetic upbeat workout pop electronic hits' },
  energetic: { key: 'semangat', query: 'energetic upbeat workout pop electronic hits' },
  workout: { key: 'semangat', query: 'energetic upbeat workout pop electronic hits' },
  olahraga: { key: 'semangat', query: 'energetic upbeat workout pop electronic hits' },
  hype: { key: 'semangat', query: 'energetic upbeat workout pop electronic hits' },
  fokus: { key: 'fokus', query: 'lofi instrumental study focus deep work beats' },
  focus: { key: 'fokus', query: 'lofi instrumental study focus deep work beats' },
  study: { key: 'fokus', query: 'lofi instrumental study focus deep work beats' },
  belajar: { key: 'fokus', query: 'lofi instrumental study focus deep work beats' },
  kerja: { key: 'fokus', query: 'lofi instrumental study focus deep work beats' },
  galau: { key: 'galau', query: 'lagu galau sedih pop indonesia ballad' },
  sedih: { key: 'galau', query: 'lagu galau sedih pop indonesia ballad' },
  sad: { key: 'galau', query: 'sad acoustic emotional pop ballads' },
  tidur: { key: 'tidur', query: 'soft calm piano ambient sleep music' },
  sleep: { key: 'tidur', query: 'soft calm piano ambient sleep music' },
  rebahan: { key: 'tidur', query: 'soft calm piano ambient sleep music' },
  pesta: { key: 'pesta', query: 'party club dance remix hits' },
  party: { key: 'pesta', query: 'party club dance remix hits' },
};

const EQ_PRESET_ALIASES: Record<string, string> = {
  flat: 'Flat',
  normal: 'Flat',
  default: 'Flat',
  standar: 'Flat',
  bass: 'Bass Boost',
  'bass boost': 'Bass Boost',
  'extra bass': 'Bass Boost',
  pop: 'Pop',
  rock: 'Rock',
  jazz: 'Jazz',
  vokal: 'Vocal',
  vocal: 'Vocal',
  akustik: 'Acoustic',
  acoustic: 'Acoustic',
  klasik: 'Classical',
  classical: 'Classical',
  elektronik: 'Electronic',
  electronic: 'Electronic',
  edm: 'Electronic',
  'hip hop': 'Hip-Hop',
  hiphop: 'Hip-Hop',
  rnb: 'R&B',
  'r&b': 'R&B',
  podcast: 'Vocal',
};

const SOFT_CONJUNCTION_SPLIT_RE = /\s+(?:dan|sama|and)\s+/i;

export function hasWakeWord(transcript: string): boolean {
  return stripWakeWord(transcript).hadWakeWord;
}

export function stripWakeWord(transcript: string): { hadWakeWord: boolean; rest: string } {
  const clean = (transcript || '').trim();
  if (!clean) return { hadWakeWord: false, rest: '' };
  if (STANDALONE_WAKE_RE.test(clean)) {
    return { hadWakeWord: true, rest: '' };
  }
  if (WAKE_WORD_PREFIX_RE.test(clean)) {
    const rest = clean
      .replace(WAKE_WORD_PREFIX_RE, '')
      .replace(/^[\s,.:;!?-]+/, '')
      .trim();
    return { hadWakeWord: true, rest };
  }
  const greetedAnywhereMatch = WAKE_GREETED_ANYWHERE_RE.exec(clean);
  if (greetedAnywhereMatch && typeof greetedAnywhereMatch.index === 'number') {
    const rest = clean
      .slice(greetedAnywhereMatch.index + greetedAnywhereMatch[0].length)
      .replace(/^[\s,.:;!?-]+/, '')
      .trim();
    return { hadWakeWord: true, rest };
  }
  const bareAnywhereMatch = WAKE_BARE_ANYWHERE_RE.exec(clean);
  if (bareAnywhereMatch && typeof bareAnywhereMatch.index === 'number') {
    const beforeWake = clean.slice(0, bareAnywhereMatch.index).trim();
    if (!beforeWake || !EXPLICIT_QUERY_PREFIX_BEFORE_BARE_LEO_RE.test(beforeWake)) {
      const rest = clean
        .slice(bareAnywhereMatch.index + bareAnywhereMatch[0].length)
        .replace(/^[\s,.:;!?-]+/, '')
        .trim();
      return { hadWakeWord: true, rest };
    }
  }
  return { hadWakeWord: false, rest: clean };
}

export const MAX_VOICE_STT_ALTERNATIVES = 5;

/**
 * Scans up to 5 STT transcript alternatives:
 * - In `standby` mode, returns the first alternative matching the fuzzy wake-word.
 * - In `active` mode, prefers the first alternative producing a concrete non-unknown intent
 *   (prioritizing explicit music/playback commands over generic casual_chat fallback).
 */
export function selectBestVoiceAlternative(
  alternatives: ReadonlyArray<string | null | undefined>,
  mode: 'standby' | 'active'
): { transcript: string; intent: ParsedVoiceIntent } | null {
  const cleaned: string[] = [];
  for (const raw of alternatives) {
    if (cleaned.length >= MAX_VOICE_STT_ALTERNATIVES) break;
    const text = (raw || '').trim();
    if (text) cleaned.push(text);
  }
  if (cleaned.length === 0) return null;

  if (mode === 'standby') {
    for (const candidate of cleaned) {
      if (hasWakeWord(candidate)) {
        return { transcript: candidate, intent: parseVoiceIntent(candidate) };
      }
    }
    return null;
  }

  const parsedPairs = cleaned.map((transcript) => ({
    transcript,
    intent: parseVoiceIntent(transcript),
  }));

  const explicitIntent = parsedPairs.find(
    ({ intent }) =>
      intent.type !== 'unknown' &&
      !(intent.type === 'curhat' && intent.curhatCategory === 'casual_chat')
  );
  if (explicitIntent) return explicitIntent;

  const anyKnown = parsedPairs.find(({ intent }) => intent.type !== 'unknown');
  if (anyKnown) return anyKnown;

  return parsedPairs[0];
}

export function detectCommandLanguage(transcript: string): VoiceCommandLanguage {
  const text = (transcript || '').trim();
  if (!text) return 'id-ID';
  const idMatches = text.match(new RegExp(INDONESIAN_HINT_RE.source, 'gi'))?.length ?? 0;
  const enMatches = text.match(new RegExp(ENGLISH_HINT_RE.source, 'gi'))?.length ?? 0;
  if (enMatches > idMatches) return 'en-US';
  return 'id-ID';
}

function cleanTargetQuery(raw: string): string {
  return cleanColloquialMusicQuery(raw);
}

function stripPoliteFillers(lower: string): string {
  return lower
    .replace(/^(?:tolong|coba|bisa|boleh|mohon|please|can\s+you|could\s+you|eh|nah|yuk)\s+/i, '')
    .replace(
      /\s+(?:dong|ya|yah|nih|deh|aja|saja|sih|sebentar|bentar|dulu|sekarang|now|please|pls|bro|bang|kak|guys|dongg)$/i,
      ''
    )
    .replace(/\s+(?:dong|ya|yah|nih|deh|aja|saja|sih|sebentar|bentar|dulu)$/i, '')
    .replace(/[.?!,]+$/g, '')
    .trim();
}

function isConcreteActionIntent(intent: ParsedVoiceIntent): boolean {
  return (
    intent.type !== 'unknown' &&
    intent.type !== 'wake_only' &&
    intent.type !== 'curhat' &&
    intent.type !== 'compound'
  );
}

/**
 * Splits a multi-action utterance into ordered clauses without breaking song titles
 * like "Hujan dan Rindu" or "Rock and Roll".
 */
export function splitCompoundVoiceCommand(command: string): string[] {
  const clean = (command || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];

  // 1. Explicit sequential connectors & comma-separated action chains via Leo Middle Brain
  const strongParts = splitLeoMultiIntentClauses(clean);

  if (strongParts.length >= 2) {
    const refined: string[] = [];
    for (const part of strongParts) {
      const subParts = splitBySoftConjunctionIfActionable(part);
      refined.push(...subParts);
    }
    return refined.slice(0, 5);
  }

  // 2. Soft conjunctions ("dan", "and", "sama") only when BOTH halves are concrete commands
  return splitBySoftConjunctionIfActionable(clean).slice(0, 4);
}

function splitBySoftConjunctionIfActionable(clause: string): string[] {
  const parts = clause
    .split(SOFT_CONJUNCTION_SPLIT_RE)
    .map((p) => p.replace(/^[\s,]+|[\s,]+$/g, '').trim())
    .filter(Boolean);

  if (parts.length < 2) return [clause];

  // Avoid splitting when the clause starts with a song search verb and the right half isn't an explicit command
  const parsed = parts.map((p) => parseSingleVoiceIntent(p, false));
  const allActionable = parsed.every((p) => isConcreteActionIntent(p));
  if (!allActionable) return [clause];

  // Guard against "putar lagu A dan B" where right half only matched generic play_song/search without an explicit verb
  const explicitCommandStartRe =
    /^(?:tolong\s+|coba\s+)?(?:putar|putarkan|puter|puterin|setel|setelin|stel|stelin|play|pause|jeda|berhenti|stop|next|lanjut|skip|lewati|prev|sebelumnya|ulang|volume|suara|naik|naikin|naikkan|turun|turunin|turunkan|kecil|kecilin|kecilkan|besar|besarin|besarkan|gede|gedein|pelan|pelanin|kenceng|kencengin|kencangin|mute|unmute|bisukan|suka|sukai|favorit|favoritin|like|love|blokir|blokirin|block|nyalain|nyalakan|aktifin|aktifkan|matiin|matikan|pasang|pasangkan|potong|potongin|buka|tutup|lihat|cek|open|close|turn|set|atur|sleep|timer|fokus|pomodoro|bass|eq|equalizer|booster|boost|ambience|mode|shuffle|acak|repeat|loop|cari|carikan|search|tambah|tambahin|masukin|taruh|taro|simpan|simpen|unduh|download|save|maju|mundur|rewind|forward|ganti|switch|buat|buatkan|bikin|bikinin|create|radio|gas|gasin)\b/i;

  for (let i = 1; i < parts.length; i++) {
    if (!explicitCommandStartRe.test(parts[i])) {
      return [clause];
    }
  }

  return parts;
}

/**
 * Parses a single clause (non-compound) into a concrete ParsedVoiceIntent.
 */
function parseSingleVoiceIntent(
  rawTranscript: string,
  allowWakeStrip = true,
  inherited?: { language?: VoiceCommandLanguage; hadWakeWord?: boolean }
): ParsedVoiceIntent {
  const trimmed = (rawTranscript || '').trim();
  const language = inherited?.language ?? detectCommandLanguage(trimmed);
  const stripped = allowWakeStrip
    ? stripWakeWord(trimmed)
    : { hadWakeWord: inherited?.hadWakeWord ?? false, rest: trimmed };
  const hadWakeWord = inherited?.hadWakeWord ?? stripped.hadWakeWord;
  const cmd = stripped.rest.replace(/\s+/g, ' ').trim();
  const lower = cmd.toLowerCase();
  const core = stripPoliteFillers(lower);

  const base = {
    language,
    rawTranscript: trimmed,
    cleanedCommand: cmd,
    hadWakeWord,
  };

  if (!cmd) {
    return {
      ...base,
      type: hadWakeWord ? 'wake_only' : 'unknown',
      isOfflineCapable: true,
    };
  }

  // 1. Block current song + duplicates & skip
  if (
    /^(?:blokir(?:\s+lagu(?:\s+ini)?)?|block(?:\s+this)?\s+song|block\s+track|jangan\s+putar\s+lagu\s+ini|jangan\s+putar\s+lagi|skip\s+dan\s+blokir)$/i.test(
      core
    ) ||
    /\b(?:blokir\s+lagu|block\s+this\s+song|jangan\s+putar\s+lagu\s+ini)\b/i.test(lower)
  ) {
    return { ...base, type: 'block', isOfflineCapable: true };
  }

  // 2. Identify currently playing song
  if (
    /\b(?:ini\s+lagu\s+apa|lagu\s+apa\s+ini|judul\s+lagu(?:\s+ini)?|lagu\s+yang\s+lagi\s+diputar|siapa\s+penyanyi(?:nya)?|what\s+song\s+is\s+this|what'?s\s+playing|what\s+is\s+playing|who\s+sings\s+this)\b/i.test(
      lower
    )
  ) {
    return { ...base, type: 'identify_current', isOfflineCapable: true };
  }

  // 2b. What's next in queue
  if (
    /\b(?:lagu\s+(?:selanjutnya|berikutnya)\s+apa|apa\s+lagu\s+(?:selanjutnya|berikutnya)|antrean\s+(?:berikutnya|selanjutnya)|what'?s\s+next|what\s+is\s+next|next\s+up\s+in\s+queue)\b/i.test(
      lower
    ) &&
    !/^(?:taruh|taro|masukin|masukkan|tambah(?:kan|in)?|antrekan|play\s+next|queue\s+next)\b/i.test(core) &&
    !/\b(?:taruh|masukin)\s+(?:di\s+|ke\s+)?antrean\s+(?:berikutnya|selanjutnya)\b/i.test(lower)
  ) {
    return { ...base, type: 'whats_next', isOfflineCapable: true };
  }

  // 2c. Real local clock / date query
  if (
    /\b(?:jam\s+berapa(?:\s+sekarang)?|sekarang\s+jam\s+berapa|hari\s+ini\s+hari\s+apa|tanggal\s+berapa(?:\s+hari\s+ini)?|what\s+time\s+is\s+it|what'?s\s+the\s+time|what\s+day\s+is\s+(?:it|today)|what'?s\s+the\s+date)\b/i.test(
      lower
    )
  ) {
    return { ...base, type: 'tell_time', isOfflineCapable: true };
  }

  // 2d. ReFourX v13 Leo extended intents (6 playback/nav + 4 tool-calling intents)
  const leoExtended = parseLeoExtendedIntent(cmd, core, base);
  if (leoExtended) {
    return leoExtended;
  }

  // 3. Favorite / Like current song (including daily Indonesian slang)
  if (
    /^(?:favorit(?:kan|in)?(?:\s+lagu(?:\s+ini)?)?|suka(?:i|in)?(?:\s+lagu(?:\s+ini)?)?|like(?:\s+(?:this\s+)?(?:song|track))?|love(?:\s+(?:this\s+)?(?:song|track)|(?:\s+lagu(?:\s+ini)?))?|favorite(?:\s+this\s+song)?|tambah(?:kan|in)?\s+ke\s+favorit|simpan\s+(?:ke\s+)?favorit|simpen\s+(?:ke\s+)?favorit|masukin\s+(?:ke\s+)?favorit)$/i.test(
      core
    ) ||
    /\b(?:suka\s+banget\s+(?:sama\s+)?lagu\s+ini|masukin\s+favorit|tambahin\s+ke\s+favorit|favoritin\s+lagu\s+ini|love\s+lagu\s+ini)\b/i.test(
      lower
    )
  ) {
    return { ...base, type: 'like', isOfflineCapable: true };
  }

  // 3b. Driving Mode ("buka mode berkendara", "mode nyetir", "driving mode", "tutup mode berkendara")
  if (
    /\b(?:mode\s+(?:berkendara|nyetir|setir|mobil|mengemudi)|driving\s+mode|car\s+mode)\b/i.test(
      lower
    )
  ) {
    const isClose = /\b(?:tutup|matikan|matiin|keluar|off|close|exit|disable|stop)\b/i.test(lower);
    return {
      ...base,
      type: 'driving_mode',
      drivingAction: isClose ? 'close' : 'open',
      isOfflineCapable: true,
    };
  }

  // 3c. Volume Booster Control ("booster 200 persen", "nyalain volume booster", "matikan booster", "buka booster")
  if (/\b(?:volume\s+booster|booster(?:\s+suara|\s+volume)?|penguat\s+suara)\b/i.test(lower)) {
    if (/\b(?:matikan|matiin|nonaktifkan|off|disable|normal|reset)\b/i.test(lower)) {
      return {
        ...base,
        type: 'booster_control',
        boosterAction: 'off',
        boosterPercent: 100,
        isOfflineCapable: true,
      };
    }
    const pctMatch = lower.match(/(\d{2,3})\s*(?:%|persen|percent)?/);
    if (pctMatch) {
      const pct = Math.max(100, Math.min(400, Number(pctMatch[1])));
      return {
        ...base,
        type: 'booster_control',
        boosterAction: 'set_percent',
        boosterPercent: pct,
        isOfflineCapable: true,
      };
    }
    if (/\b(?:buka|tampilkan|lihat|open|show)\b/i.test(lower)) {
      return {
        ...base,
        type: 'booster_control',
        boosterAction: 'open',
        isOfflineCapable: true,
      };
    }
    return {
      ...base,
      type: 'booster_control',
      boosterAction: 'on',
      boosterPercent: 175,
      isOfflineCapable: true,
    };
  }

  // 3d. EQ & Bass Boost Control ("nyalain bass boost", "matikan bass boost", "setel eq rock", "buka equalizer")
  if (/\b(?:bass\s*boost|extra\s+bass|ngebass|nge-?bass)\b/i.test(lower)) {
    const isOff = /\b(?:matikan|matiin|nonaktifkan|kurangi|kurangin|off|disable|stop)\b/i.test(lower);
    return {
      ...base,
      type: 'eq_control',
      eqAction: isOff ? 'bass_boost_off' : 'bass_boost_on',
      eqPresetName: isOff ? 'Flat' : 'Bass Boost',
      isOfflineCapable: true,
    };
  }
  if (/\b(?:equalizer|ekualiser|ekualizer|\beq\b)\b/i.test(lower)) {
    const isClose = /\b(?:tutup|close|sembunyikan|hide)\b/i.test(lower);
    if (isClose) {
      return {
        ...base,
        type: 'eq_control',
        eqAction: 'close',
        isOfflineCapable: true,
      };
    }
    for (const [alias, presetName] of Object.entries(EQ_PRESET_ALIASES)) {
      const aliasRe = new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      if (aliasRe.test(lower)) {
        return {
          ...base,
          type: 'eq_control',
          eqAction: 'preset',
          eqPresetName: presetName,
          isOfflineCapable: true,
        };
      }
    }
    return {
      ...base,
      type: 'eq_control',
      eqAction: 'open',
      isOfflineCapable: true,
    };
  }
  // Colloquial tone shaping ("bikin suaranya lebih adem/hangat/lembut/jernih")
  if (
    /\b(?:suara(?:nya)?|audio(?:nya)?)\s+(?:jadi\s+|bikin\s+)?(?:lebih\s+)?(?:adem|hangat|warm|lembut|soft|chill|jernih|bening|jelas|vokal|clear)\b/i.test(
      lower
    )
  ) {
    const isVocal = /\b(?:jernih|bening|jelas|vokal|clear)\b/i.test(lower);
    return {
      ...base,
      type: 'eq_control',
      eqAction: 'preset',
      eqPresetName: isVocal ? 'Vocal' : 'Acoustic',
      isOfflineCapable: true,
    };
  }

  // 4. Volume controls (exact percent, mute, up, down — supports casual Indonesian slang)
  if (/\b(?:mute|unmute|bisukan|matikan\s+suara|matiin\s+suara|senyap|nyalakan\s+suara|nyalain\s+suara)\b/i.test(lower)) {
    return { ...base, type: 'volume_mute', isOfflineCapable: true };
  }
  const volSetMatch = lower.match(
    /\b(?:(?:volume|suara)\s+(?:ke\s+|di\s+|jadi\s+|to\s+|at\s+)?|(?:kecil(?:in|kan)|besar(?:in|kan)|gede(?:in|kan)|atur|set|ubah|bikin|turun(?:in|kan)|naik(?:in|kan))\s+(?:volume|suara)\s+(?:ke\s+|di\s+|jadi\s+|to\s+)?)(?:(\d{1,3})\s*(?:%|persen|percent)?|(setengah|half|penuh|maksimal|max|full))\b/i
  );
  if (volSetMatch) {
    let pct = 50;
    if (volSetMatch[1]) {
      pct = Math.max(0, Math.min(100, Number(volSetMatch[1])));
    } else if (/penuh|maksimal|max|full/i.test(volSetMatch[2] || '')) {
      pct = 100;
    }
    return { ...base, type: 'volume_set', volumePercent: pct, isOfflineCapable: true };
  }
  if (
    /\b(?:volume\s+(?:naik|up|tinggi|tambah|besar|gedein|kenceng|kencang)|naik(?:in|kan)(?:\s+(?:volume|suara|dikit|sedikit))?|besar(?:in|kan)(?:\s+(?:volume|suara|dikit|sedikit))?|gede(?:in|kan)(?:\s+(?:volume|suara|dikit|sedikit))?|keras(?:in|kan)(?:\s+(?:suara|dikit|sedikit))?|kenceng(?:in|kan)(?:\s+(?:volume|suara|dikit|sedikit))?|kencang(?:in|kan)(?:\s+(?:volume|suara|dikit|sedikit))?|lebih\s+keras|louder|turn\s+(?:it\s+)?up)\b/i.test(
      lower
    )
  ) {
    return { ...base, type: 'volume_up', isOfflineCapable: true };
  }
  if (
    /\b(?:volume\s+(?:turun|down|rendah|kurang|kecil|kecilin|pelan)|turun(?:in|kan)(?:\s+(?:volume|suara|dikit|sedikit))?|kecil(?:in|kan)(?:\s+(?:volume|suara|dikit|sedikit))?|pelan(?:in|kan)(?:\s+(?:volume|suara|dikit|sedikit))?|agak\s+pelan\s+suara|quieter|softer|turn\s+(?:it\s+)?down)\b/i.test(
      lower
    )
  ) {
    return { ...base, type: 'volume_down', isOfflineCapable: true };
  }

  // 4b. Playback speed control
  const speedMatch = lower.match(
    /\b(?:kecepatan|speed|playback\s+speed|kecepatan\s+putar)\s+(?:ke\s+|jadi\s+|to\s+)?(?:(normal|standar|biasa|1x)|(0\.\d{1,2}|1(?:\.\d{1,2})?)x?)\b/i
  );
  if (speedMatch) {
    const rate = speedMatch[1]
      ? 1
      : Math.max(0.75, Math.min(1.5, Number(speedMatch[2] || '1')));
    return {
      ...base,
      type: 'set_speed',
      playbackRate: Number.isFinite(rate) ? rate : 1,
      isOfflineCapable: true,
    };
  }

  // 4c. Shuffle & Repeat mode toggles
  if (
    /\b(?:(?:nyalain|nyalakan|aktifkan|aktifin|matikan|matiin|toggle)?\s*(?:mode\s+)?(?:shuffle|acak(?:\s+lagu)?)|acak\s+antrean)\b/i.test(
      lower
    )
  ) {
    return { ...base, type: 'toggle_shuffle', isOfflineCapable: true };
  }
  if (
    /\b(?:(?:nyalain|nyalakan|aktifkan|aktifin|matikan|matiin|ganti)?\s*(?:mode\s+)?(?:repeat|loop(?:\s+lagu)?)|ulang\s+terus(?:\s+lagu\s+ini)?)\b/i.test(
      lower
    )
  ) {
    return { ...base, type: 'cycle_repeat', isOfflineCapable: true };
  }

  // 5. Repeat / Restart current song
  if (
    /^(?:ulang(?:i|in)?(?:\s+lagu(?:\s+ini)?)?(?:\s+dari\s+awal)?|putar\s+(?:ulang|lagi)(?:\s+dari\s+awal)?|puter\s+(?:ulang|lagi)(?:\s+dari\s+awal)?|dari\s+awal|repeat(?:\s+song)?|restart(?:\s+song)?|play\s+again)$/i.test(
      core
    )
  ) {
    return { ...base, type: 'repeat_track', isOfflineCapable: true };
  }

  // 6. Next / Skip track (supports Indonesian slang: "skip aja", "ganti dong", "geser lagu", "gasin lagu berikutnya")
  if (
    /^(?:next(?:\s+song|\s+track)?|lanjut(?:\s+lagu)?|berikutnya|lagu\s+berikutnya|lagu\s+selanjutnya|selanjutnya|lewati(?:\s+lagu(?:\s+ini)?)?|skip(?:\s+(?:this\s+)?(?:song|track)|(?:\s+lagu(?:\s+ini)?))?|ganti(?:\s+lagu)?|(?:ganti|gas(?:in)?|lanjut(?:in|kan)?|pindah)\s+(?:ke\s+)?lagu\s+(?:berikutnya|selanjutnya)|geser\s+lagu)$/i.test(
      core
    )
  ) {
    return { ...base, type: 'next', isOfflineCapable: true };
  }

  // 7. Previous track
  if (
    /^(?:prev|previous(?:\s+song|\s+track)?|sebelumnya|lagu\s+sebelumnya|back|kembali(?:\s+ke\s+lagu\s+sebelumnya)?|putar\s+sebelumnya|balik(?:in)?\s+(?:ke\s+)?lagu\s+(?:tadi|sebelumnya))$/i.test(
      core
    )
  ) {
    return { ...base, type: 'prev', isOfflineCapable: true };
  }

  // 8. Pause / Stop (supports Indonesian slang: "stopin", "berhentiin", "matiin lagunya", "jeda bentar")
  if (
    /^(?:pause(?:\s+(?:the\s+)?(?:music|song|track))?|berhenti(?:in)?(?:\s+musik|\s+lagu)?|jeda(?:\s+musik|\s+lagu)?|stop(?:in)?(?:\s+(?:the\s+)?(?:music|song|track))?|henti(?:kan)?(?:\s+musik|\s+lagu)?|mati(?:in|kan)\s+(?:musik(?:nya)?|lagu(?:nya)?)|diam(?:\s+dulu)?)$/i.test(
      core
    )
  ) {
    return { ...base, type: 'pause', isOfflineCapable: true };
  }

  // 8b. Sleep timer ("setel sleep timer 30 menit", "matiin musik 20 menit lagi", "matikan sleep timer")
  if (
    /\b(?:sleep\s*timer|timer\s*tidur|pengatur\s+waktu\s+tidur|(?:mati(?:in|kan)|berhenti(?:kan)?)\s+(?:musik|lagu)(?:nya)?\s+(?:dalam|setelah|\d{1,3}\s*(?:menit|mnt|min)))\b/i.test(
      lower
    )
  ) {
    if (
      /\b(?:matikan|matiin|hapus|batal(?:kan|in)?|off|cancel|stop|disable)\s+(?:sleep\s*timer|timer\s*tidur)\b/i.test(
        lower
      )
    ) {
      return { ...base, type: 'sleep_timer', sleepMinutes: null, isOfflineCapable: true };
    }
    if (/\b(?:akhir\s+lagu|setelah\s+lagu\s+ini|habis\s+lagu\s+ini|end\s+of\s+(?:song|track))\b/i.test(lower)) {
      return { ...base, type: 'sleep_timer', sleepMinutes: 'end-of-track', isOfflineCapable: true };
    }
    const minMatch = lower.match(/(\d{1,3})\s*(?:menit|mnt|min|mins|minutes?)?/i);
    const parsedMin = minMatch ? Number(minMatch[1]) : 30;
    return {
      ...base,
      type: 'sleep_timer',
      sleepMinutes: Number.isFinite(parsedMin) && parsedMin > 0 ? parsedMin : 30,
      isOfflineCapable: true,
    };
  }

  // 8c. Lyrics mode
  if (
    /\b(?:(?:nyalain|nyalakan|buka|tampilkan|lihat|hidupkan|aktifkan|aktifin|show|open|turn\s+on)\s+(?:mode\s+)?(?:lirik|lyrics)|(?:tutup|matikan|matiin|sembunyikan|close|hide)\s+(?:mode\s+)?(?:lirik|lyrics)|mode\s+lirik)\b/i.test(
      lower
    )
  ) {
    const isClose = /\b(?:tutup|matikan|matiin|sembunyikan|close|hide)\b/i.test(lower);
    return {
      ...base,
      type: 'lyrics_mode',
      lyricsAction: isClose ? 'close' : 'open',
      isOfflineCapable: true,
    };
  }

  // 8d. Add current song to playlist
  const addToPlMatch = cmd.match(
    /(?:tambah(?:in|kan)?|masukin|masukkan|simpan|simpen|add|save)\s+(?:lagu(?:\s+ini)?|this\s+(?:song|track))?\s*(?:ke|to)\s+(?:playlist\s+)?(.+)$/i
  );
  if (addToPlMatch && /\bplaylist\b/i.test(cmd)) {
    const targetPlaylistName = cleanTargetQuery(
      addToPlMatch[1].replace(/^playlist\s+/i, '')
    );
    if (targetPlaylistName) {
      return {
        ...base,
        type: 'add_to_playlist',
        targetPlaylistName,
        playlistName: targetPlaylistName,
        isOfflineCapable: true,
      };
    }
  }

  // 8e. Play similar songs (including vibe shift: "vibes mirip ini tapi lebih tenang/ngebeat")
  if (
    /\b(?:(?:lagu|musik|vibes?)\s+(?:yang\s+)?(?:mirip|serupa|sejenis)(?:\s+(?:ini|sama\s+ini|lagu\s+ini))?|putar\s+(?:yang\s+)?mirip|cari(?:kan|in)?\s+(?:lagu\s+)?(?:vibes?\s+)?mirip\s+(?:ini|lagu\s+ini)|play\s+similar(?:\s+songs?|\s+tracks?|\s+to\s+this)?|songs?\s+like\s+this)\b/i.test(
      lower
    )
  ) {
    const vibeShift: 'calmer' | 'energetic' | undefined =
      /\b(?:lebih\s+)?(?:tenang|kalem|pelan|santai|adem|lembut|calm|calmer|chill|softer|slower)\b/i.test(
        lower
      )
        ? 'calmer'
        : /\b(?:lebih\s+)?(?:ngebeat|upbeat|semangat|cepat|kenceng|kencang|hype|energetic|faster)\b/i.test(
              lower
            )
          ? 'energetic'
          : undefined;
    return { ...base, type: 'play_similar', vibeShift, isOfflineCapable: false };
  }

  // 8f. Explicit Mood playback (supports contextual suffixes like "putar lagu santai buat hujan")
  const moodMatch = core.match(
    /^(?:putar(?:kan|in)?|puter(?:kan|in)?|setel(?:kan|in)?|stel(?:kan|in)?|gas(?:in)?|kasih|play)\s+(?:(?:lagu|musik|music)\s+)?(?:(?:buat|untuk|mood|vibe)\s+)?(santai|semangat|fokus|galau|sedih|tidur|rebahan|pesta|olahraga|belajar|kerja|adem|kalem|hype|chill|relax|energetic|workout|focus|study|sad|sleep|party)(?:\s+(?:mood|vibes?|dong|aja|(?:buat|untuk|pas|saat|sambil)\s+(?:hujan|rain|malam|pagi|sore|kerja|belajar|tidur|rebahan|nyetir|jalan)))?$/i
  );
  if (moodMatch) {
    const token = moodMatch[1].toLowerCase();
    const spec = MOOD_PRESET_MAP[token] || MOOD_PRESET_MAP.santai;
    const rainTail = /\b(?:hujan|rain)\b/i.test(core) ? ' rain cozy' : '';
    const moodQuery = `${spec.query}${rainTail}`.trim();
    return {
      ...base,
      type: 'play_mood',
      moodKey: spec.key,
      moodQuery,
      query: moodQuery,
      isOfflineCapable: false,
    };
  }

  // 9. Tempo / vibe adjustment ("lagu yang lebih pelan dong", "play something slower", "lebih kenceng")
  if (
    /\b(?:(?:lagu|musik|ganti|kasih|putar|cari)\s+(?:yang\s+)?(?:lebih\s+)?(?:pelan|kalem|tenang|lembut|santai|slow|slower|calmer|softer)|lebih\s+pelan|lebih\s+tenang|slow\s+it\s+down|something\s+(?:more\s+)?(?:slower|calmer|softer|chill))\b/i.test(
      lower
    ) &&
    !/\bvolume\b/i.test(lower)
  ) {
    return {
      ...base,
      type: 'tempo_slower',
      moodKey: 'santai',
      moodQuery: 'acoustic calm soft slow chill ballad',
      isOfflineCapable: false,
    };
  }
  if (
    /\b(?:(?:lagu|musik|ganti|kasih|putar|cari)\s+(?:yang\s+)?(?:lebih\s+)?(?:kenceng|kencang|cepat|semangat|upbeat|ngebeat|faster|energetic|hype)|lebih\s+kenceng|lebih\s+kencang|lebih\s+semangat|something\s+(?:more\s+)?(?:faster|upbeat|energetic|hype))\b/i.test(
      lower
    ) &&
    !/\bvolume\b/i.test(lower)
  ) {
    return {
      ...base,
      type: 'tempo_faster',
      moodKey: 'semangat',
      moodQuery: 'energetic upbeat pop dance workout hits',
      isOfflineCapable: false,
    };
  }

  // 10. Playlist playback
  const playlistMatch = cmd.match(/^(?:putar(?:kan|in)?|puter(?:kan|in)?|setel(?:in)?|play|buka|open)\s+playlist\s+(.+)$/i);
  if (playlistMatch) {
    const playlistName = cleanTargetQuery(playlistMatch[1]);
    if (playlistName) {
      return {
        ...base,
        type: 'play_playlist',
        playlistName,
        query: playlistName,
        isOfflineCapable: false,
      };
    }
  }

  // 11. Natural Indonesian & English song search & auto-play commands (including daily slang)
  const playPrefix = '(?:(?:tolong|coba|bisa|boleh|mohon|aku|gua|gw|saya|eh|nah)\\s+){0,3}';
  const playSongPatterns = [
    new RegExp(`^${playPrefix}(?:carikan|cariin|cari)\\s+(?:lagu|musik)\\s+(?:yang\\s+)?(?:berjudul|judul)?\\s*(.+)$`, 'i'),
    new RegExp(`^${playPrefix}(?:putar(?:kan|in)?|puter(?:kan|in)?|setel(?:kan|in)?|stel(?:kan|in)?|main(?:in|kan)|play(?:in)?|gas(?:in)?|kasih|nyalain|nyalakan|ganti(?:\\s+ke)?)\\s+(?:lagu|lagunya|musik)\\s+(?:yang\\s+)?(?:berjudul\\s+|judul\\s+)?(.+)$`, 'i'),
    new RegExp(`^${playPrefix}(?:mau|pengen|pingin|ingin)?\\s*denger(?:in|kan)?\\s+(?:lagu\\s+|lagunya\\s+|musik\\s+)?(.+)$`, 'i'),
    new RegExp(`^${playPrefix}(?:putar(?:kan|in)?|puter(?:kan|in)?|setel(?:kan|in)?|stel(?:kan|in)?|main(?:in|kan)|playin|gasin)\\s+(.+)$`, 'i'),
    /^(?:lagu|lagunya|musik)\s+(?:yang\s+)?(?:berjudul\s+|judul\s+)?(.+)$/i,
    /^(?:please\s+|can\s+you\s+)?find\s+(?:a\s+|the\s+)?song\s+(?:titled|called|named)\s+(.+)$/i,
    /^(?:please\s+|can\s+you\s+)?find\s+song\s+(.+)$/i,
    /^(?:please\s+|can\s+you\s+)?play\s+(?:the\s+|a\s+)?(?:song|track|music)\s+(?:titled\s+|called\s+|named\s+)?(.+)$/i,
    /^(?:please\s+|can\s+you\s+)?(?:play|listen\s+to)\s+(.+)$/i,
    /^song\s+(.+)$/i,
  ];
  for (const re of playSongPatterns) {
    const m = cmd.match(re);
    if (m) {
      const q = cleanTargetQuery(m[1]);
      if (
        q &&
        !/^(?:musik|music|lagu|song|it|ini|itu|apa|sekarang|now|berikutnya|selanjutnya|sebelumnya|yang|saja|aja|dong|lagi)$/i.test(
          q
        )
      ) {
        return {
          ...base,
          type: 'play_song',
          query: q,
          isOfflineCapable: false,
        };
      }
    }
  }

  // 12. General search
  const searchMatch = cmd.match(/^(?:cari|carikan|cariin|search(?:\s+for)?|find)\s+(.+)$/i);
  if (searchMatch) {
    const q = cleanTargetQuery(searchMatch[1]);
    if (q) {
      return {
        ...base,
        type: 'search',
        query: q,
        isOfflineCapable: false,
      };
    }
  }

  // 13. Plain Play / Resume (offline, supports Indonesian slang: "gas", "gasin", "playin", "nyalain lagunya")
  if (
    /^(?:play|playin|putar|puter|gas|gasin|lanjut(?:kan|in)?(?:\s+(?:lagi|lagu(?:nya)?|musik(?:nya)?))?|resume(?:\s+(?:music|song))?|mulai(?:\s+(?:lagi|lagu(?:nya)?|musik(?:nya)?))?|putar\s+lagu|play\s+music|nyala(?:in|kan)\s+(?:lagu(?:nya)?|musik(?:nya)?))$/i.test(
      core
    )
  ) {
    return { ...base, type: 'play', isOfflineCapable: true };
  }

  // 14. 100% Local Empathetic Curhat & Friendly Companion Chat (ID & EN)
  const curhat = detectCurhatInput(cmd, language);
  if (curhat.isCurhat) {
    return {
      ...base,
      language: curhat.language,
      type: 'curhat',
      curhatCategory: curhat.category,
      query: cmd,
      isOfflineCapable: true,
    };
  }

  return {
    ...base,
    type: 'unknown',
    isOfflineCapable: true,
  };
}

/**
 * Parses a potentially compound utterance into an ordered array of executable intents.
 */
export function parseCompoundVoiceIntents(rawTranscript: string): ParsedVoiceIntent[] {
  const trimmed = (rawTranscript || '').trim();
  const language = detectCommandLanguage(trimmed);
  const { hadWakeWord, rest } = stripWakeWord(trimmed);
  const cmd = rest.replace(/\s+/g, ' ').trim();
  if (!cmd) {
    return [parseSingleVoiceIntent(trimmed, true)];
  }

  const clauses = splitCompoundVoiceCommand(cmd);
  if (clauses.length >= 2) {
    const subIntents = clauses.map((clause) =>
      parseSingleVoiceIntent(clause, false, { language, hadWakeWord })
    );
    const actionableCount = subIntents.filter((it) => isConcreteActionIntent(it)).length;
    if (actionableCount >= 2 && actionableCount === subIntents.length) {
      return subIntents;
    }
  }

  return [parseSingleVoiceIntent(trimmed, true)];
}

/**
 * Deterministic bilingual Indonesian + English intent parser for hands-free assistant "Leo"
 * (with backward-compatible secondary alias "Halo X").
 * Supports instant offline playback/audio/blocker controls, multi-intent chaining,
 * Indonesian daily slang, catalog RAG, lyric quiz, and online search/playlist/mood requests.
 */
export function parseVoiceIntent(rawTranscript: string): ParsedVoiceIntent {
  const trimmed = (rawTranscript || '').trim();
  const language = detectCommandLanguage(trimmed);
  const { hadWakeWord, rest } = stripWakeWord(trimmed);
  const cmd = rest.replace(/\s+/g, ' ').trim();

  if (!cmd) {
    return {
      type: hadWakeWord ? 'wake_only' : 'unknown',
      language,
      rawTranscript: trimmed,
      cleanedCommand: cmd,
      hadWakeWord,
      isOfflineCapable: true,
    };
  }

  const compoundList = parseCompoundVoiceIntents(trimmed);
  if (compoundList.length >= 2) {
    return {
      type: 'compound',
      language,
      rawTranscript: trimmed,
      cleanedCommand: cmd,
      hadWakeWord,
      chainedIntents: compoundList,
      isOfflineCapable: compoundList.every((it) => it.isOfflineCapable),
    };
  }

  return compoundList[0];
}
