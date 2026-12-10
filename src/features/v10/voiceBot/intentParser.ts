import { detectCurhatInput, type CurhatCategory } from './curhatEngine';

export type VoiceCommandLanguage = 'id-ID' | 'en-US';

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
  | 'curhat'
  | 'wake_only'
  | 'unknown';

export interface ParsedVoiceIntent {
  type: VoiceIntentType;
  language: VoiceCommandLanguage;
  rawTranscript: string;
  cleanedCommand: string;
  hadWakeWord: boolean;
  query?: string;
  playlistName?: string;
  targetPlaylistName?: string;
  sleepMinutes?: number | 'end-of-track' | null;
  lyricsAction?: 'open' | 'close' | 'toggle';
  volumePercent?: number;
  playbackRate?: number;
  moodKey?: 'santai' | 'semangat' | 'fokus' | 'galau' | 'tidur' | 'pesta';
  moodQuery?: string;
  curhatCategory?: CurhatCategory;
  isOfflineCapable: boolean;
}

const WAKE_FILLER_PREFIX = '(?:(?:eh|uh|nah|bang|bro|tolong|coba|yo)\\s+){0,2}';
const WAKE_GREETING_WORD = '(?:halo|hallo|helo|hello|hey|hei|hai|hi|ok|oke|okay|yo)';
const WAKE_PHONETIC_X = '(?:(?:x|eks)|ex|exs|ek|iks|ix|axe|ax|es|10)';
const WAKE_MERGED_GLITCH = '(?:hayek|haiek|haiex|halox|hellox|heyx|heix|okx|okex)';
const WAKE_DIRECT_CMD_LOOKAHEAD =
  '(?=(?:next|lanjut|berikutnya|lewati|skip|prev|previous|sebelumnya|lagu|lagunya|ulang|pause|berhenti|jeda|stop|play|putar|putarkan|puter|puterin|setel|setelin|stel|stelin|denger|dengerin|mau|pengen|ganti|volume|mute|bisukan|favorit|suka|like|blokir|block|ini|what|cari|carikan|cariin|search|find|kasih|atur|nyalain|nyalakan|buka|tutup|tambah|tambahin|tambahkan|siapa|show|open|add|set|song|listen|tolong|please|apa|gimana|cerita|curhat|jokes?)\\b)';

const WAKE_WORD_PREFIX_RE = new RegExp(
  `^\\s*${WAKE_FILLER_PREFIX}(?:${WAKE_GREETING_WORD}\\s*[,:]?\\s*${WAKE_PHONETIC_X}\\b|${WAKE_MERGED_GLITCH}\\b|(?:x|eks)\\s*[,:]\\s*|(?:x|eks)\\s+${WAKE_DIRECT_CMD_LOOKAHEAD})`,
  'i'
);

const STANDALONE_WAKE_RE = new RegExp(
  `^\\s*${WAKE_FILLER_PREFIX}(?:${WAKE_GREETING_WORD}\\s*[,:]?\\s*${WAKE_PHONETIC_X}|${WAKE_MERGED_GLITCH}|(?:x|eks))\\s*[!.,?]*$`,
  'i'
);

const INDONESIAN_HINT_RE =
  /\b(halo|hai|lanjut|berikutnya|lewati|sebelumnya|lagu|ulang|berhenti|jeda|putar|naik|turun|besarkan|kecilkan|bisukan|favoritkan|suka|blokir|ini|apa|cari|carikan|berjudul|santai|semangat|fokus|galau|tidur|pesta)\b/i;

const ENGLISH_HINT_RE =
  /\b(hello|hey|hi|next|skip|previous|prev|back|restart|repeat|pause|stop|play|resume|volume|louder|quieter|mute|unmute|like|favorite|block|what|who|are|you|song|playing|search|find|titled|playlist|chill|focus|energetic|workout|sad|sleep|party|joke|jokes|funny|bored|morning|afternoon|evening|night|advice|recommend|coffee|tea|thanks|thank)\b/i;

const MOOD_PRESET_MAP: Record<
  string,
  { key: 'santai' | 'semangat' | 'fokus' | 'galau' | 'tidur' | 'pesta'; query: string }
> = {
  santai: { key: 'santai', query: 'chill pop indie rnb acoustic relaxing' },
  chill: { key: 'santai', query: 'chill pop indie rnb acoustic relaxing' },
  relax: { key: 'santai', query: 'chill pop indie rnb acoustic relaxing' },
  semangat: { key: 'semangat', query: 'energetic upbeat workout pop electronic hits' },
  energetic: { key: 'semangat', query: 'energetic upbeat workout pop electronic hits' },
  workout: { key: 'semangat', query: 'energetic upbeat workout pop electronic hits' },
  olahraga: { key: 'semangat', query: 'energetic upbeat workout pop electronic hits' },
  fokus: { key: 'fokus', query: 'lofi instrumental study focus deep work beats' },
  focus: { key: 'fokus', query: 'lofi instrumental study focus deep work beats' },
  study: { key: 'fokus', query: 'lofi instrumental study focus deep work beats' },
  galau: { key: 'galau', query: 'lagu galau sedih pop indonesia ballad' },
  sad: { key: 'galau', query: 'sad acoustic emotional pop ballads' },
  tidur: { key: 'tidur', query: 'soft calm piano ambient sleep music' },
  sleep: { key: 'tidur', query: 'soft calm piano ambient sleep music' },
  pesta: { key: 'pesta', query: 'party club dance remix hits' },
  party: { key: 'pesta', query: 'party club dance remix hits' },
};

export function hasWakeWord(transcript: string): boolean {
  const clean = (transcript || '').trim();
  if (!clean) return false;
  return STANDALONE_WAKE_RE.test(clean) || WAKE_WORD_PREFIX_RE.test(clean);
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
  return (raw || '')
    .replace(/^(?:berjudul|judul|titled|called|named|tentang|oleh)\s+/i, '')
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .replace(/[.?!]+$/, '')
    .trim();
}

function stripPoliteFillers(lower: string): string {
  return lower
    .replace(/^(?:tolong|coba|bisa|boleh|mohon|please|can\s+you|could\s+you)\s+/i, '')
    .replace(/\s+(?:dong|ya|yah|nih|deh|aja|saja|sih|sebentar|dulu|sekarang|now|please|pls|bro|bang|kak|guys)$/i, '')
    .replace(/\s+(?:dong|ya|yah|nih|deh|aja|saja|sih|sebentar|dulu)$/i, '')
    .replace(/[.?!,]+$/g, '')
    .trim();
}

/**
 * Deterministic bilingual Indonesian + English intent parser for hands-free assistant "X".
 * Supports instant offline playback/blocker controls and online search/playlist/mood requests.
 */
export function parseVoiceIntent(rawTranscript: string): ParsedVoiceIntent {
  const trimmed = (rawTranscript || '').trim();
  const language = detectCommandLanguage(trimmed);
  const { hadWakeWord, rest } = stripWakeWord(trimmed);
  const cmd = rest.replace(/\s+/g, ' ').trim();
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
    /^(?:blokir(?:\s+lagu(?:\s+ini)?)?|block(?:\s+this)?\s+song|block\s+track|jangan\s+putar\s+lagu\s+ini|jangan\s+putar\s+lagi)$/i.test(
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

  // 2b. What's next in queue ("lagu selanjutnya apa", "antrean berikutnya apa", "what's next")
  if (
    /\b(?:lagu\s+(?:selanjutnya|berikutnya)\s+apa|apa\s+lagu\s+(?:selanjutnya|berikutnya)|antrean\s+(?:berikutnya|selanjutnya)|what'?s\s+next|what\s+is\s+next|next\s+up\s+in\s+queue)\b/i.test(
      lower
    )
  ) {
    return { ...base, type: 'whats_next', isOfflineCapable: true };
  }

  // 2c. Real local clock / date query ("jam berapa sekarang", "hari ini hari apa", "what time is it")
  if (
    /\b(?:jam\s+berapa(?:\s+sekarang)?|sekarang\s+jam\s+berapa|hari\s+ini\s+hari\s+apa|tanggal\s+berapa(?:\s+hari\s+ini)?|what\s+time\s+is\s+it|what'?s\s+the\s+time|what\s+day\s+is\s+(?:it|today)|what'?s\s+the\s+date)\b/i.test(
      lower
    )
  ) {
    return { ...base, type: 'tell_time', isOfflineCapable: true };
  }

  // 3. Favorite / Like current song
  if (
    /^(?:favorit(?:kan)?(?:\s+lagu(?:\s+ini)?)?|suka(?:i)?(?:\s+lagu(?:\s+ini)?)?|like(?:\s+this\s+song)?|favorite(?:\s+this\s+song)?|tambah(?:kan)?\s+ke\s+favorit|simpan\s+(?:ke\s+)?favorit)$/i.test(
      core
    ) ||
    /\b(?:suka\s+banget\s+(?:sama\s+)?lagu\s+ini|masukin\s+favorit|tambahin\s+ke\s+favorit)\b/i.test(lower)
  ) {
    return { ...base, type: 'like', isOfflineCapable: true };
  }

  // 4. Volume controls (exact percent, mute, up, down)
  if (
    /\b(?:mute|unmute|bisukan|matikan\s+suara|senyap|nyalakan\s+suara)\b/i.test(lower)
  ) {
    return { ...base, type: 'volume_mute', isOfflineCapable: true };
  }
  const volSetMatch = lower.match(
    /\b(?:volume|suara)\s+(?:ke\s+|di\s+|jadi\s+|to\s+)?(?:(\d{1,3})\s*(?:%|persen|percent)?|(setengah|half|penuh|maksimal|max|full))\b/i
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
    /\b(?:volume\s+(?:naik|up|tinggi|tambah|besar|gedein)|naik(?:in|kan)\s+(?:volume|suara)|besar(?:in|kan)\s+(?:volume|suara)|gede(?:in|kan)\s+(?:volume|suara)|keras(?:in|kan)(?:\s+suara)?|kenceng(?:in|kan)(?:\s+(?:volume|suara))?|kencang(?:in|kan)(?:\s+(?:volume|suara))?|lebih\s+keras|louder|turn\s+(?:it\s+)?up)\b/i.test(
      lower
    )
  ) {
    return { ...base, type: 'volume_up', isOfflineCapable: true };
  }
  if (
    /\b(?:volume\s+(?:turun|down|rendah|kurang|kecil|kecilin)|turun(?:in|kan)\s+(?:volume|suara)|kecil(?:in|kan)\s+(?:volume|suara)|pelan(?:in|kan)(?:\s+(?:volume|suara))?|agak\s+pelan\s+suara|quieter|softer|turn\s+(?:it\s+)?down)\b/i.test(
      lower
    )
  ) {
    return { ...base, type: 'volume_down', isOfflineCapable: true };
  }

  // 4b. Playback speed control ("kecepatan 1.25", "speed 1.5", "kecepatan normal")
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
    /\b(?:(?:nyalain|nyalakan|aktifkan|matikan|toggle)?\s*(?:mode\s+)?(?:shuffle|acak(?:\s+lagu)?)|acak\s+antrean)\b/i.test(
      lower
    )
  ) {
    return { ...base, type: 'toggle_shuffle', isOfflineCapable: true };
  }
  if (
    /\b(?:(?:nyalain|nyalakan|aktifkan|matikan|ganti)?\s*(?:mode\s+)?(?:repeat|loop(?:\s+lagu)?)|ulang\s+terus(?:\s+lagu\s+ini)?)\b/i.test(
      lower
    )
  ) {
    return { ...base, type: 'cycle_repeat', isOfflineCapable: true };
  }

  // 5. Repeat / Restart current song
  if (
    /^(?:ulang(?:i|in)?(?:\s+lagu(?:\s+ini)?)?(?:\s+dari\s+awal)?|putar\s+(?:ulang|lagi)(?:\s+dari\s+awal)?|dari\s+awal|repeat(?:\s+song)?|restart(?:\s+song)?|play\s+again)$/i.test(
      core
    )
  ) {
    return { ...base, type: 'repeat_track', isOfflineCapable: true };
  }

  // 6. Next / Skip track (supports natural phrasing like "ganti lagu dong", "skip lagu ini", "next aja")
  if (
    /^(?:next(?:\s+song|\s+track)?|lanjut(?:\s+lagu)?|berikutnya|lagu\s+berikutnya|lagu\s+selanjutnya|selanjutnya|lewati(?:\s+lagu(?:\s+ini)?)?|skip(?:\s+(?:this\s+)?(?:song|track)|(?:\s+lagu(?:\s+ini)?))?|ganti\s+lagu|ganti\s+ke\s+lagu\s+(?:berikutnya|selanjutnya))$/i.test(
      core
    )
  ) {
    return { ...base, type: 'next', isOfflineCapable: true };
  }

  // 7. Previous track
  if (
    /^(?:prev|previous(?:\s+song|\s+track)?|sebelumnya|lagu\s+sebelumnya|back|kembali(?:\s+ke\s+lagu\s+sebelumnya)?|putar\s+sebelumnya|balik\s+ke\s+lagu\s+(?:tadi|sebelumnya))$/i.test(
      core
    )
  ) {
    return { ...base, type: 'prev', isOfflineCapable: true };
  }

  // 8. Pause / Stop (supports "berhenti dulu", "matiin lagunya", "pause sebentar")
  if (
    /^(?:pause(?:\s+(?:the\s+)?(?:music|song|track))?|berhenti(?:\s+musik|\s+lagu)?|jeda(?:\s+musik|\s+lagu)?|stop(?:\s+(?:the\s+)?(?:music|song|track))?|henti(?:kan)?(?:\s+musik|\s+lagu)?|mati(?:in|kan)\s+(?:musik(?:nya)?|lagu(?:nya)?)|diam(?:\s+dulu)?)$/i.test(
      core
    )
  ) {
    return { ...base, type: 'pause', isOfflineCapable: true };
  }

  // 8b. Sleep timer ("setel sleep timer 30 menit", "matikan sleep timer", "sleep timer 15 minutes")
  if (/\b(?:sleep\s*timer|timer\s*tidur|pengatur\s+waktu\s+tidur|matikan\s+musik\s+(?:dalam|setelah))\b/i.test(lower)) {
    if (/\b(?:matikan|hapus|batal(?:kan)?|off|cancel|stop|disable)\s+(?:sleep\s*timer|timer\s*tidur)\b/i.test(lower)) {
      return { ...base, type: 'sleep_timer', sleepMinutes: null, isOfflineCapable: true };
    }
    if (/\b(?:akhir\s+lagu|setelah\s+lagu\s+ini|end\s+of\s+(?:song|track))\b/i.test(lower)) {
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

  // 8c. Lyrics mode ("nyalain mode lirik", "buka lirik", "tutup lirik", "show lyrics")
  if (
    /\b(?:(?:nyalain|nyalakan|buka|tampilkan|lihat|hidupkan|aktifkan|show|open|turn\s+on)\s+(?:mode\s+)?(?:lirik|lyrics)|(?:tutup|matikan|sembunyikan|close|hide)\s+(?:mode\s+)?(?:lirik|lyrics)|mode\s+lirik)\b/i.test(
      lower
    )
  ) {
    const isClose = /\b(?:tutup|matikan|sembunyikan|close|hide)\b/i.test(lower);
    return {
      ...base,
      type: 'lyrics_mode',
      lyricsAction: isClose ? 'close' : 'open',
      isOfflineCapable: true,
    };
  }

  // 8d. Add current song to playlist ("tambahin lagu ini ke playlist [nama]", "add this song to playlist [nama]")
  const addToPlMatch = cmd.match(
    /(?:tambah(?:in|kan)?|masukin|masukkan|simpan|add|save)\s+(?:lagu(?:\s+ini)?|this\s+(?:song|track))?\s*(?:ke|to)\s+(?:playlist\s+)?(.+)$/i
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

  // 8e. Play similar songs ("putar lagu mirip ini", "cari lagu serupa", "play similar songs")
  if (
    /\b(?:lagu\s+(?:yang\s+)?(?:mirip|serupa|sejenis)(?:\s+(?:ini|sama\s+ini))?|putar\s+(?:yang\s+)?mirip|play\s+similar(?:\s+songs?|\s+tracks?|\s+to\s+this)?|songs?\s+like\s+this)\b/i.test(
      lower
    )
  ) {
    return { ...base, type: 'play_similar', isOfflineCapable: false };
  }

  // 8f. Tempo / vibe adjustment ("kasih lagu yang lebih pelan", "lebih kenceng", "lebih semangat")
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

  // 9. Mood playback (online)
  const moodMatch = cmd.match(
    /(?:putar(?:\s+lagu)?|play)\s+(?:lagu\s+)?(?:mood\s+)?(santai|semangat|fokus|galau|tidur|pesta|olahraga|chill|relax|energetic|workout|focus|study|sad|sleep|party)(?:\s+mood)?$/i
  );
  if (moodMatch) {
    const token = moodMatch[1].toLowerCase();
    const spec = MOOD_PRESET_MAP[token] || MOOD_PRESET_MAP.santai;
    return {
      ...base,
      type: 'play_mood',
      moodKey: spec.key,
      moodQuery: spec.query,
      query: spec.query,
      isOfflineCapable: false,
    };
  }

  // 10. Playlist playback (online / local playlists)
  const playlistMatch = cmd.match(/^(?:putar|play|buka|open)\s+playlist\s+(.+)$/i);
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

  // 11. Natural Indonesian & English song search & auto-play commands
  const playSongPatterns = [
    /^(?:tolong\s+)?(?:carikan|cariin|cari)\s+lagu\s+(?:yang\s+)?(?:berjudul|judul)?\s*(.+)$/i,
    /^(?:tolong\s+)?(?:putar(?:kan|in)?|puter(?:kan|in)?|setel(?:kan|in)?|stel(?:kan|in)?|nyalain|nyalakan|ganti(?:\s+ke)?)\s+lagu\s+(?:berjudul\s+)?(.+)$/i,
    /^(?:tolong\s+)?(?:mau|pengen|ingin)?\s*denger(?:in|kan)?\s+(?:lagu\s+)?(.+)$/i,
    /^(?:tolong\s+)?(?:putar(?:kan|in)?|puter(?:kan|in)?|setel(?:kan|in)?|stel(?:kan|in)?)\s+(.+)$/i,
    /^(?:lagu|lagunya)\s+(?:berjudul\s+|judul\s+)?(.+)$/i,
    /^(?:please\s+)?find\s+(?:a\s+|the\s+)?song\s+(?:titled|called|named)\s+(.+)$/i,
    /^(?:please\s+)?find\s+song\s+(.+)$/i,
    /^(?:please\s+)?play\s+(?:the\s+|a\s+)?song\s+(?:titled\s+|called\s+|named\s+)?(.+)$/i,
    /^(?:please\s+)?(?:play|listen\s+to)\s+(.+)$/i,
    /^song\s+(.+)$/i,
  ];
  for (const re of playSongPatterns) {
    const m = cmd.match(re);
    if (m) {
      const q = cleanTargetQuery(m[1]);
      if (
        q &&
        !/^(?:musik|music|lagu|song|it|ini|itu|apa|sekarang|now|berikutnya|selanjutnya|sebelumnya|yang|saja|aja|dong)$/i.test(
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

  // 12. General search ("cari [judul/artis]", "search [query]")
  const searchMatch = cmd.match(/^(?:cari|carikan|search(?:\s+for)?|find)\s+(.+)$/i);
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

  // 13. Plain Play / Resume (offline, supports "lanjutin lagunya", "nyalain musiknya", "mulai lagi")
  if (
    /^(?:play|putar|lanjut(?:kan|in)?(?:\s+(?:lagi|lagu(?:nya)?|musik(?:nya)?))?|resume(?:\s+(?:music|song))?|mulai(?:\s+(?:lagi|lagu(?:nya)?|musik(?:nya)?))?|putar\s+lagu|play\s+music|nyala(?:in|kan)\s+(?:lagu(?:nya)?|musik(?:nya)?))$/i.test(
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
