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
  | 'volume_mute'
  | 'like'
  | 'block'
  | 'identify_current'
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
  moodKey?: 'santai' | 'semangat' | 'fokus' | 'galau' | 'tidur' | 'pesta';
  moodQuery?: string;
  curhatCategory?: CurhatCategory;
  isOfflineCapable: boolean;
}

const WAKE_WORD_PREFIX_RE =
  /^\s*(?:(?:halo|hallo|helo|hello|hey|hei|hai|ok|oke|okay|yo)\s*[,:]?\s*(?:x|eks|ex)\b|(?:x|eks)\s*[,:]\s*|(?:x|eks)\s+(?=(?:next|lanjut|berikutnya|lewati|skip|prev|previous|sebelumnya|lagu|lagunya|ulang|pause|berhenti|jeda|stop|play|putar|putarkan|puter|puterin|setel|setelin|stel|stelin|denger|dengerin|mau|pengen|ganti|volume|mute|bisukan|favorit|suka|like|blokir|block|ini|what|cari|carikan|cariin|search|find|kasih|atur|nyalain|nyalakan|buka|tutup|tambah|tambahin|tambahkan|siapa|show|open|add|set|song|listen|tolong|please|apa|gimana|cerita|curhat|jokes?)\b))/i;

const STANDALONE_WAKE_RE =
  /^\s*(?:(?:halo|hallo|helo|hello|hey|hei|hai|ok|oke|okay|yo)\s*[,:]?\s*(?:x|eks|ex)|(?:x|eks))\s*[!.,?]*$/i;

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
      lower
    ) ||
    /\b(?:blokir\s+lagu|block\s+this\s+song)\b/i.test(lower)
  ) {
    return { ...base, type: 'block', isOfflineCapable: true };
  }

  // 2. Identify currently playing song
  if (
    /\b(?:ini\s+lagu\s+apa|lagu\s+apa\s+ini|judul\s+lagu\s+ini|siapa\s+penyanyi(?:nya)?|what\s+song\s+is\s+this|what'?s\s+playing|what\s+is\s+playing|who\s+sings\s+this)\b/i.test(
      lower
    )
  ) {
    return { ...base, type: 'identify_current', isOfflineCapable: true };
  }

  // 3. Favorite / Like current song
  if (
    /^(?:favorit(?:kan)?(?:\s+lagu(?:\s+ini)?)?|suka(?:i)?(?:\s+lagu(?:\s+ini)?)?|like(?:\s+this\s+song)?|favorite(?:\s+this\s+song)?|tambah(?:kan)?\s+ke\s+favorit)$/i.test(
      lower
    )
  ) {
    return { ...base, type: 'like', isOfflineCapable: true };
  }

  // 4. Volume controls
  if (
    /\b(?:mute|unmute|bisukan|matikan\s+suara|senyap)\b/i.test(lower)
  ) {
    return { ...base, type: 'volume_mute', isOfflineCapable: true };
  }
  if (
    /\b(?:volume\s+(?:naik|up|tinggi|tambah|besar)|naikkan\s+volume|besarkan\s+(?:volume|suara)|keraskan(?:\s+suara)?|louder|turn\s+(?:it\s+)?up)\b/i.test(
      lower
    )
  ) {
    return { ...base, type: 'volume_up', isOfflineCapable: true };
  }
  if (
    /\b(?:volume\s+(?:turun|down|rendah|kurang|kecil)|turunkan\s+volume|kecilkan\s+(?:volume|suara)|pelankan(?:\s+suara)?|quieter|softer|turn\s+(?:it\s+)?down)\b/i.test(
      lower
    )
  ) {
    return { ...base, type: 'volume_down', isOfflineCapable: true };
  }

  // 5. Repeat / Restart current song
  if (
    /^(?:ulang(?:\s+lagu(?:\s+ini)?)?|ulangi(?:\s+lagu)?|dari\s+awal|repeat(?:\s+song)?|restart(?:\s+song)?|play\s+again)$/i.test(
      lower
    )
  ) {
    return { ...base, type: 'repeat_track', isOfflineCapable: true };
  }

  // 6. Next / Skip track
  if (
    /^(?:next(?:\s+song|\s+track)?|lanjut(?:\s+lagu)?|berikutnya|lagu\s+berikutnya|lagu\s+selanjutnya|selanjutnya|lewati(?:\s+lagu(?:\s+ini)?)?|skip(?:\s+song|\s+track)?)$/i.test(
      lower
    )
  ) {
    return { ...base, type: 'next', isOfflineCapable: true };
  }

  // 7. Previous track
  if (
    /^(?:prev|previous(?:\s+song|\s+track)?|sebelumnya|lagu\s+sebelumnya|back|kembali|putar\s+sebelumnya)$/i.test(
      lower
    )
  ) {
    return { ...base, type: 'prev', isOfflineCapable: true };
  }

  // 8. Pause / Stop
  if (/^(?:pause|berhenti|jeda|stop|hentikan(?:\s+musik|\s+lagu)?)$/i.test(lower)) {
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

  // 13. Plain Play / Resume (offline)
  if (/^(?:play|putar|lanjutkan|resume|mulai|putar\s+lagu|play\s+music)$/i.test(lower)) {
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
