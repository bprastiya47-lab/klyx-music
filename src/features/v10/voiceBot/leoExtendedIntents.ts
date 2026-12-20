import type { ParsedVoiceIntent, VoiceCommandLanguage } from './intentParser';
import type { ArtistKnowledgeIntentKind, LeoStatsScope } from './leoCatalogRag';
import {
  answerAudioDictionaryQuery,
  evaluateSafeMathExpression,
} from './leoMiniKnowledge';

export interface LeoExtendedIntentBase {
  language: VoiceCommandLanguage;
  rawTranscript: string;
  cleanedCommand: string;
  hadWakeWord: boolean;
}

function cleanPhrase(raw: string): string {
  return (raw || '')
    .replace(/^(?:yang|itu|ini|dong|ya|deh|sih|please|pls|of|for)\s+/i, '')
    .replace(/\s+(?:dong|ya|deh|sih|nih|please|pls|aja|saja)$/i, '')
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
    .replace(/[?.!,]+$/g, '')
    .trim();
}

function titleCase(text: string): string {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function parseRelativeSeconds(lower: string): number | null {
  const m = lower.match(
    /(?:maju(?:kan)?|loncat(?:kan)?|skip\s+forward|fast\s+forward|forward|geser\s+maju|mundur(?:kan)?|balik(?:kan)?|kembali|rewind|skip\s+back|back|geser\s+mundur)\s+(?:sekitar\s+)?(\d{1,3})\s*(detik|dtk|second|seconds|sec|s|menit|mnt|minute|minutes|min)\b/i
  );
  if (!m) return null;
  const amount = Math.max(1, Math.min(600, Number(m[1])));
  const unit = m[2].toLowerCase();
  const multiplier = unit.startsWith('m') ? 60 : 1;
  const isBackward = /\b(?:mundur|balik|kembali|rewind|back)\b/i.test(m[0]);
  return isBackward ? -(amount * multiplier) : amount * multiplier;
}

/**
 * Parses all 10 ReFourX v13 Leo intents (6 playback/navigation + 4 tool-calling intents).
 * Pure & synchronous (0ms) so commands always execute instantaneously in Layer 1.
 */
export function parseLeoExtendedIntent(
  cmd: string,
  core: string,
  base: LeoExtendedIntentBase
): ParsedVoiceIntent | null {
  const lower = cmd.toLowerCase();

  // 0a. Interactive "Tebak Lirik" mini-game ("main tebak lagu", "tebak lirik", "play lyric quiz")
  if (
    /\b(?:(?:main|mulai|ayo|yuk|play|start)\s+(?:game\s+)?(?:tebak\s+(?:lagu|lirik)|kuis\s+(?:lirik|lagu)|lyric\s+quiz|song\s+quiz)|(?:tebak\s+lirik|tebak\s+lagu|kuis\s+lirik|lyric\s+quiz))\b/i.test(
      lower
    )
  ) {
    return { ...base, type: 'lyric_quiz', isOfflineCapable: true };
  }

  // 0a-2. Chorus / peak timestamp question ("bagian reff-nya mulai detik berapa?", "klimaks lagu ini kapan?")
  if (
    /\b(?:(?:bagian\s+)?(?:reff|ref|chorus|klimaks|puncak)(?:-?nya)?\s+(?:mulai\s+)?(?:di\s+)?(?:detik|menit|kapan|berapa|starts?\s+at|when)|(?:kapan|detik\s+berapa|menit\s+berapa)\s+(?:bagian\s+)?(?:reff|ref|chorus|klimaks)|when\s+does\s+(?:the\s+)?chorus\s+start)\b/i.test(
      lower
    )
  ) {
    return { ...base, type: 'chorus_timestamp', isOfflineCapable: true };
  }

  // 0a-3. Open ReFourX Studio & auto-clip chorus ("potong bagian reff buat studio", "buka di studio", "bikin klip reff")
  if (
    /\b(?:(?:potong|ambil|clip|cut)\s+(?:bagian\s+)?(?:reff|ref|chorus|lagu(?:\s+ini)?)\s*(?:buat|untuk|ke|for|in)?\s*(?:studio|reels?|klip)?|(?:buka|masuk|open)\s+(?:lagu\s+ini\s+)?(?:di\s+|ke\s+)?(?:refourx\s+)?studio|(?:buat|bikin|create)\s+(?:klip|reels?|video)\s+(?:reff|lagu(?:\s+ini)?|studio))\b/i.test(
      lower
    )
  ) {
    return { ...base, type: 'open_studio_clip', isOfflineCapable: true };
  }

  // 0a-4. Procedural Ambience Synthesizer control ("nyalain ambience hujan", "matikan suara hujan", "nyalain suara kafe")
  if (
    /\b(?:ambience|ambient\s+sound|suara\s+(?:hujan|kafe|cafe|api\s*unggun|ombak|laut|pantai)|(?:nyala(?:in|kan)|aktif(?:in|kan)|mati(?:in|kan)|putar|setel|turn\s+(?:on|off))\s+(?:suara\s+)?(?:ambience|hujan|kafe|cafe|api\s*unggun|ombak|brown\s*noise|pink\s*noise))\b/i.test(
      lower
    )
  ) {
    const isOff = /\b(?:matikan|matiin|nonaktifkan|stop|berhenti|off|disable|tutup)\b/i.test(lower);
    let ambienceId: 'rain' | 'cafe' | 'fireplace' | 'ocean' | 'brown-noise' | 'pink-noise' | 'all' =
      isOff ? 'all' : 'rain';
    if (/\b(?:hujan|rain)\b/i.test(lower)) ambienceId = 'rain';
    else if (/\b(?:kafe|cafe|kopi|coffee)\b/i.test(lower)) ambienceId = 'cafe';
    else if (/\b(?:api\s*unggun|fireplace|perapian)\b/i.test(lower)) ambienceId = 'fireplace';
    else if (/\b(?:ombak|laut|pantai|ocean|waves?)\b/i.test(lower)) ambienceId = 'ocean';
    else if (/\b(?:brown\s*noise)\b/i.test(lower)) ambienceId = 'brown-noise';
    else if (/\b(?:pink\s*noise)\b/i.test(lower)) ambienceId = 'pink-noise';
    return {
      ...base,
      type: 'ambience_control',
      ambienceId,
      ambienceAction: isOff ? 'off' : 'on',
      isOfflineCapable: true,
    };
  }

  // 0b. Explain active song & lyrics ("lagu ini tentang apa?", "arti lirik ini apa?", "ceritain lagu ini")
  if (
    /\b(?:lagu\s+ini\s+(?:tentang|bahas|menceritakan)\s+apa|tentang\s+apa\s+lagu\s+ini|arti\s+(?:lirik|lagu)(?:\s+ini)?|makna\s+(?:lirik|lagu)(?:\s+ini)?|cerita(?:in|kan)\s+(?:tentang\s+)?lagu\s+ini|bedah\s+(?:lagu|lirik)(?:\s+ini)?|what\s+is\s+this\s+song\s+about|meaning\s+of\s+this\s+(?:song|lyric|lyrics)|explain\s+this\s+song)\b/i.test(
      lower
    )
  ) {
    return { ...base, type: 'explain_song', isOfflineCapable: true };
  }

  // 0c. Artist Knowledge & Smart Similar Recommendations ("lagu populer Sal Priadi apa aja?", "rekomendasi mirip Nadin Amizah")
  const popularSongsMatch = cmd.match(
    /^(?:apa\s+(?:aja|saja)\s+)?(?:lagu\s+(?:populer|hits?|terbaik|terkenal|top)|top\s+(?:songs?|tracks?)(?:\s+by|\s+of)?)\s+(.+?)(?:\s+apa\s*(?:aja|saja))?\s*[?!.]*$/i
  );
  if (popularSongsMatch?.[1]) {
    const artistQuery = cleanPhrase(
      popularSongsMatch[1].replace(/^(?:dari|oleh|by|of)\s+/i, '')
    );
    if (artistQuery.length >= 2) {
      return {
        ...base,
        type: 'artist_knowledge',
        artistQuery,
        query: artistQuery,
        artistKnowledgeKind: 'popular_songs' satisfies ArtistKnowledgeIntentKind,
        isOfflineCapable: false,
      };
    }
  }
  const similarArtistMatch = cmd.match(
    /^(?:(?:kasih|berikan|beri|cari(?:kan|in)?|give\s+me|recommend)\s+)?(?:rekomendasi|artis|penyanyi|musisi|lagu|musik|artists?|songs?)?\s*(?:yang\s+)?(?:mirip|serupa|senada|sejenis|similar\s+to|like)\s+(?:artis\s+|penyanyi\s+)?(.+)$/i
  );
  if (
    similarArtistMatch?.[1] &&
    !/^(?:ini|lagu\s+ini|track\s+ini|sama\s+ini|this|this\s+song|this\s+track)(?:\s+(?:tapi|namun|yang|but|with)\b.*)?$/i.test(
      cleanPhrase(similarArtistMatch[1])
    ) &&
    !/\bvibes?\s+mirip\s+(?:ini|lagu\s+ini)\b/i.test(lower) &&
    !/^(?:buat|bikin|create|make)\s+playlist/i.test(lower)
  ) {
    const artistQuery = cleanPhrase(similarArtistMatch[1]);
    if (artistQuery.length >= 2) {
      return {
        ...base,
        type: 'artist_knowledge',
        artistQuery,
        query: artistQuery,
        artistKnowledgeKind: 'similar_artists' satisfies ArtistKnowledgeIntentKind,
        isOfflineCapable: false,
      };
    }
  }

  // 1. Save offline ("simpan lagu ini offline", "unduh lagu ini", "download this song")
  if (
    /^(?:simpan|simpen|unduh|download|save)\s+(?:lagu(?:\s+ini)?|track(?:\s+ini)?|this\s+(?:song|track)|ini)?\s*(?:ke\s+)?(?:offline(?:\s+deck)?|lokal|local)$/i.test(
      core
    ) ||
    /^(?:unduh|download)\s+(?:lagu(?:\s+ini)?|track(?:\s+ini)?|this\s+(?:song|track))$/i.test(core) ||
    /\b(?:simpan\s+(?:lagu\s+ini\s+)?(?:ke\s+)?offline|simpen\s+offline|save\s+(?:this\s+song\s+)?offline|unduh\s+lagu\s+ini|download\s+(?:lagu\s+ini|this\s+song))\b/i.test(
      lower
    )
  ) {
    return { ...base, type: 'save_offline', isOfflineCapable: false };
  }

  // 2. Switch media mode ("mode video", "mode audio", "ganti sumber lagu")
  if (
    /\b(?:ganti\s+sumber(?:\s+lagu|\s+audio)?|ganti\s+versi(?:\s+lagu)?|sumber\s+lain|sumber\s+alternatif|switch\s+(?:audio\s+)?source|alternate\s+source|different\s+version)\b/i.test(
      lower
    )
  ) {
    return {
      ...base,
      type: 'switch_media_mode',
      mediaMode: 'alternate_source',
      isOfflineCapable: false,
    };
  }
  if (
    /^(?:(?:pindah|ganti|ubah|buka|nyalakan|nyalain|aktif(?:kan|in)|switch|turn\s+on)\s+(?:ke\s+)?)?(?:mode\s+video|video\s+mode|tampilan\s+video|mv\s+mode)$/i.test(
      core
    ) ||
    /\b(?:pindah\s+ke\s+mode\s+video|ganti\s+ke\s+mode\s+video|switch\s+to\s+video(?:\s+mode)?|mode\s+video\s+aja)\b/i.test(
      lower
    )
  ) {
    return {
      ...base,
      type: 'switch_media_mode',
      mediaMode: 'video',
      isOfflineCapable: false,
    };
  }
  if (
    /^(?:(?:pindah|ganti|ubah|kembali|balik|switch)\s+(?:ke\s+)?)?(?:mode\s+audio|audio\s+mode|audio\s+only|suara\s+aja|suara\s+saja)$/i.test(
      core
    ) ||
    /\b(?:pindah\s+ke\s+mode\s+audio|kembali\s+ke\s+mode\s+audio|switch\s+to\s+audio(?:\s+mode)?|audio\s+only)\b/i.test(
      lower
    )
  ) {
    return {
      ...base,
      type: 'switch_media_mode',
      mediaMode: 'audio',
      isOfflineCapable: true,
    };
  }

  // 3. Seek relative ("maju 30 detik", "mundur 15 detik", "rewind 10 seconds")
  const seekDeltaSec = parseRelativeSeconds(lower);
  if (seekDeltaSec !== null) {
    return {
      ...base,
      type: 'seek_relative',
      seekDeltaSec,
      isOfflineCapable: true,
    };
  }

  // 4. Queue next ("taruh [lagu] di antrean berikutnya", "play next [song]")
  const queueNextPatterns = [
    /^(?:taruh|taro|masukin|masukkan|tambah(?:kan|in)?|antrekan)\s+(.+?)\s+(?:di\s+|ke\s+)?(?:antrean|antrian|queue)\s+(?:berikutnya|selanjutnya|pertama|atas)$/i,
    /^(?:play\s+next|queue\s+next|putar\s+(?:berikutnya|selanjutnya)|setel\s+(?:berikutnya|selanjutnya)|antrekan\s+(?:berikutnya|selanjutnya))\s+(.+)$/i,
    /^(.+?)\s+(?:taruh|masukin)\s+(?:di\s+|ke\s+)?antrean\s+(?:berikutnya|selanjutnya)$/i,
  ];
  for (const pattern of queueNextPatterns) {
    const match = cmd.match(pattern);
    if (match?.[1]) {
      const query = cleanPhrase(match[1].replace(/^(?:lagu|track|song)\s+/i, ''));
      if (query.length >= 2) {
        return {
          ...base,
          type: 'queue_next',
          query,
          isOfflineCapable: false,
        };
      }
    }
  }

  // 5. Open artist profile ("buka profil Sal Priadi", "lihat album Afgan", "open artist Coldplay")
  const openArtistPatterns = [
    /^(?:buka|lihat|tampilkan|cek|open|show|view)\s+(?:halaman\s+)?(?:profil(?:\s+artis)?|artis|penyanyi|musisi|band|album(?:\s+dari)?|diskografi|artist(?:\s+profile)?|profile(?:\s+of)?|albums?\s+(?:by|of))\s+(.+)$/i,
    /^(?:profil|album|diskografi)\s+(?:artis\s+|penyanyi\s+)?(.+)$/i,
  ];
  for (const pattern of openArtistPatterns) {
    const match = cmd.match(pattern);
    if (match?.[1]) {
      const artistQuery = cleanPhrase(match[1]);
      if (
        artistQuery.length >= 2 &&
        !/^(?:aku|saya|gue|gw|ku|pengguna|user|akun|account|settings?|pengaturan)$/i.test(artistQuery)
      ) {
        return {
          ...base,
          type: 'open_artist',
          artistQuery,
          query: artistQuery,
          isOfflineCapable: false,
        };
      }
    }
  }

  // 6. Play radio ("putar radio", "buka radio live", "putar radio Prambors")
  const radioMatch = cmd.match(
    /^(?:putar(?:kan|in)?|puter(?:kan|in)?|setel(?:kan|in)?|buka|nyalakan|nyalain|play|open|start)\s+(?:stasiun\s+)?radio(?:\s+live|\s+fm|\s+online|\s+indonesia)?(?:\s+(.+))?$/i
  );
  if (radioMatch) {
    const stationQuery = cleanPhrase(radioMatch[1] || '');
    return {
      ...base,
      type: 'play_radio',
      query: stationQuery || undefined,
      isOfflineCapable: false,
    };
  }

  // 7. Create smart playlist ("buat playlist lagu hujan 10 lagu", "buatin playlist 8 lagu santai", "bikin playlist mirip")
  const createPlMatch = cmd.match(
    /^(?:buat(?:kan|in)?|bikin(?:kan|in)?|create|make|build)\s+(?:smart\s+)?playlist(?:\s+(?:tentang|berisi|isi|lagu|musik|untuk|buat|bertema|tema|named?|bernama))?\s+(.+)$/i
  );
  if (createPlMatch?.[1]) {
    let rawTopic = createPlMatch[1].trim();
    let trackCount = 8;
    const countMatch = rawTopic.match(/\b(\d{1,2})\s*(?:lagu|tracks?|songs?)\b/i);
    if (countMatch) {
      trackCount = Math.max(3, Math.min(20, Number(countMatch[1])));
      rawTopic = rawTopic.replace(countMatch[0], ' ').replace(/\s+/g, ' ').trim();
    }
    const topic = cleanPhrase(rawTopic.replace(/^(?:isi|berisi|dengan|with|of)\s+/i, ''));
    if (topic.length >= 2) {
      return {
        ...base,
        type: 'create_smart_playlist',
        query: topic,
        playlistName: titleCase(topic.slice(0, 42)),
        trackCount,
        isOfflineCapable: false,
      };
    }
  }

  // 8. Start focus timer ("timer fokus 25 menit", "mulai belajar 30 menit", "start focus timer 25 minutes")
  if (
    /\b(?:timer\s+fokus|fokus\s+timer|mode\s+fokus|sesi\s+fokus|sesi\s+belajar|pomodoro|focus\s+timer|study\s+timer|start\s+focus|mulai\s+(?:fokus|belajar))\b/i.test(
      lower
    )
  ) {
    const minMatch = lower.match(/(\d{1,3})\s*(?:menit|mnt|minutes?|min)\b/i);
    const hourMatch = lower.match(/(\d{1,2})\s*(?:jam|hours?|hr)\b/i);
    const focusMinutes = minMatch
      ? Math.max(5, Math.min(180, Number(minMatch[1])))
      : hourMatch
        ? Math.max(15, Math.min(180, Number(hourMatch[1]) * 60))
        : 25;
    const moodMatch = lower.match(/(?:sambil|dengan|plus|with)\s+(?:lagu\s+|musik\s+)?(.+)$/i);
    const moodQuery = moodMatch?.[1] ? cleanPhrase(moodMatch[1]) : 'lofi focus study instrumental';
    return {
      ...base,
      type: 'start_focus_timer',
      focusMinutes,
      moodQuery,
      query: moodQuery,
      isOfflineCapable: true,
    };
  }

  // 9. Local listening stats ("artis favoritku siapa?", "lagu paling sering diputar?", "total laguku?", "statistikku")
  if (
    /\b(?:artis\s+favorit(?:ku|\s+saya|\s+gue)?|penyanyi\s+favorit(?:ku|\s+saya)?|siapa\s+artis\s+favorit(?:ku)?|my\s+top\s+artist|favorite\s+artist)\b/i.test(
      lower
    )
  ) {
    return {
      ...base,
      type: 'listening_stats',
      statsScope: 'top_artist' satisfies LeoStatsScope,
      isOfflineCapable: true,
    };
  }
  if (
    /\b(?:lagu\s+(?:paling\s+sering|terbanyak|favorit(?:ku)?|teratas)(?:\s+(?:ku|aku|saya)?\s*putar|\s+diputar)?|top\s+(?:song|track)|most\s+played\s+(?:song|track))\b/i.test(
      lower
    )
  ) {
    return {
      ...base,
      type: 'listening_stats',
      statsScope: 'top_track' satisfies LeoStatsScope,
      isOfflineCapable: true,
    };
  }
  if (
    /\b(?:total\s+(?:laguku|lagu(?:\s+saya|\s+yang\s+diputar)?|pemutaran|menit\s+dengar)|berapa\s+(?:banyak\s+)?lagu\s+yang\s+(?:udah|sudah)\s+(?:aku|saya|ku)\s*putar|how\s+many\s+songs?\s+have\s+i\s+played)\b/i.test(
      lower
    )
  ) {
    return {
      ...base,
      type: 'listening_stats',
      statsScope: 'total_tracks' satisfies LeoStatsScope,
      isOfflineCapable: true,
    };
  }
  if (
    /\b(?:statistik(?:ku|\s+dengar(?:ku)?|\s+musik(?:ku)?|\s+saya)?|riwayat\s+statistik|rekap\s+dengar|my\s+listening\s+stats|listening\s+stats)\b/i.test(
      lower
    )
  ) {
    return {
      ...base,
      type: 'listening_stats',
      statsScope: 'summary' satisfies LeoStatsScope,
      isOfflineCapable: true,
    };
  }

  // 10. Mini-knowledge (safe math, tomorrow date, audio/ReFourX dictionary)
  if (evaluateSafeMathExpression(cmd) !== null) {
    return {
      ...base,
      type: 'mini_knowledge',
      rawQuestion: cmd,
      isOfflineCapable: true,
    };
  }
  if (
    /\b(?:besok\s+(?:hari|tanggal)|hari\s+apa\s+besok|tanggal\s+besok|what\s+day\s+is\s+tomorrow|tomorrow(?:'s)?\s+date)\b/i.test(
      lower
    )
  ) {
    return {
      ...base,
      type: 'mini_knowledge',
      rawQuestion: cmd,
      isOfflineCapable: true,
    };
  }
  if (
    /\b(?:apa\s+itu|apa\s+arti|arti(?:nya)?|bedanya|perbedaan|jelas(?:kan|in)|maksud(?:nya)?|what\s+is|explain|difference\s+between)\b/i.test(
      lower
    ) &&
    answerAudioDictionaryQuery(cmd, base.language) !== null
  ) {
    return {
      ...base,
      type: 'mini_knowledge',
      rawQuestion: cmd,
      isOfflineCapable: true,
    };
  }

  return null;
}
