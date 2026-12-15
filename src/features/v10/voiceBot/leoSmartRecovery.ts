import type { Track } from '../../../types/music';
import type { LeoMemoryState } from './leoMemory';
import type { ParsedVoiceIntent, VoiceCommandLanguage } from './intentParser';

export interface LeoSmartRecoveryOptions {
  language: VoiceCommandLanguage;
  libraryTracks: readonly Track[];
  followedArtists?: readonly string[];
  currentTrack?: Pick<Track, 'id' | 'title' | 'artist'> | null;
  memory?: LeoMemoryState | null;
}

export type LeoSmartRecoveryResult =
  | { kind: 'intent'; intent: ParsedVoiceIntent }
  | { kind: 'play_local_track'; track: Track; queue: Track[]; language: VoiceCommandLanguage }
  | { kind: 'chat_fallback'; text: string; language: VoiceCommandLanguage }
  | { kind: 'none' };

const COLLOQUIAL_TRAILING_FILLER_RE =
  /\s+(?:dong|dongg|ya|yah|nih|deh|aja|saja|sih|sebentar|bentar|dulu|sekarang|now|please|pls|bro|bang|kak|guys)$/i;

const COLLOQUIAL_LEADING_FILLER_RE =
  /^(?:(?:eh|uh|nah|tolong|coba|bisa|boleh|mohon|aku|gua|gw|saya|please|can\s+you|could\s+you|hey|hai|halo)\s+){1,3}/i;

/**
 * Strips casual Indonesian/English polite fillers & punctuation from song/artist queries
 * so "setel lagu Komang dong ya" searches cleanly for "Komang".
 */
export function cleanColloquialMusicQuery(raw: string): string {
  let out = (raw || '').replace(/\s+/g, ' ').trim();
  out = out.replace(/^(?:yang\s+)?(?:berjudul|judul|titled|called|named|tentang|oleh)\s+/i, '');
  out = out.replace(/^["'“”]+|["'“”]+$/g, '');
  for (let i = 0; i < 2; i++) {
    out = out.replace(COLLOQUIAL_TRAILING_FILLER_RE, '').trim();
  }
  out = out.replace(/[.?!,]+$/g, '').trim();
  return out;
}

/**
 * Normalizes colloquial Indonesian voice commands & common STT mishearings
 * into cleaner text without changing song titles or artist names.
 */
export function normalizeIndonesianColloquial(raw: string): string {
  return (raw || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b(?:stelin|stelkan|setelkan|setelin)\b/gi, 'setel')
    .replace(/\b(?:puterin|putarin|putarkan|muterin)\b/gi, 'putar')
    .replace(/\b(?:mainin|maenin)\b/gi, 'mainkan')
    .replace(/\b(?:dengerin|dengarin)\b/gi, 'dengerin')
    .replace(/\b(?:cariin|carikan)\b/gi, 'cari');
}

function normalizeTokenText(text: string): string {
  return (text || '')
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Fuzzy local catalog matcher (zero network required).
 * Scores exact title/artist hits highest, then multi-token overlaps across title + artist.
 */
export function findMatchingLocalLibraryTracks(
  query: string,
  pool: readonly Track[],
  maxResults = 8
): Track[] {
  const normQ = normalizeTokenText(cleanColloquialMusicQuery(query));
  if (normQ.length < 2 || pool.length === 0) return [];
  const qTokens = normQ.split(' ').filter((w) => w.length >= 2);
  if (qTokens.length === 0) return [];

  const seen = new Set<string>();
  const scored: Array<{ track: Track; score: number }> = [];

  for (const track of pool) {
    if (!track || !track.id || seen.has(track.id)) continue;
    seen.add(track.id);
    const titleNorm = normalizeTokenText(track.title);
    const artistNorm = normalizeTokenText(track.artist);
    const combined = `${titleNorm} ${artistNorm}`.trim();
    if (!combined) continue;

    let score = 0;
    if (titleNorm === normQ) score += 120;
    else if (artistNorm === normQ) score += 100;
    else if (titleNorm.includes(normQ)) score += 85;
    else if (artistNorm.includes(normQ)) score += 75;
    else if (combined.includes(normQ)) score += 65;

    let matchedCount = 0;
    for (const tok of qTokens) {
      if (titleNorm.includes(tok)) {
        matchedCount++;
        score += 18;
      } else if (artistNorm.includes(tok)) {
        matchedCount++;
        score += 15;
      }
    }
    const coverage = matchedCount / qTokens.length;
    if (coverage >= 1) score += 30;
    else if (coverage < 0.6 && score < 60) continue;

    if (score >= 45) {
      scored.push({ track, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, maxResults).map((s) => s.track);
}

/**
 * Resolves contextual follow-up commands using active track & Leo's conversation memory
 * (e.g. "lagu lain dari dia", "setel yang lain", "lebih keras lagi", "buka profilnya").
 */
export function resolveContextualFollowUpIntent(
  rawText: string,
  language: VoiceCommandLanguage,
  memory?: LeoMemoryState | null,
  currentTrack?: Pick<Track, 'id' | 'title' | 'artist'> | null
): ParsedVoiceIntent | null {
  const clean = rawText
    .replace(COLLOQUIAL_LEADING_FILLER_RE, '')
    .replace(COLLOQUIAL_TRAILING_FILLER_RE, '')
    .replace(/[.?!,]+$/g, '')
    .trim();
  const lower = clean.toLowerCase();
  if (!lower) return null;

  const activeArtist = currentTrack?.artist?.trim() || memory?.activeEntities?.lastArtist?.trim() || '';

  const base = {
    language,
    rawTranscript: rawText,
    cleanedCommand: clean,
    hadWakeWord: false,
  };

  // "lagu lain dari dia" / "more songs by this artist"
  if (
    activeArtist &&
    /\b(?:lagu\s+lain\s+(?:dari\s+)?(?:dia|artis\s+ini|penyanyi\s+ini|mereka)|puter(?:in)?\s+lagu\s+(?:dia|artis\s+ini)\s+yang\s+lain|more\s+(?:songs?|tracks?)\s+(?:by|from)\s+(?:them|this\s+artist|him|her))\b/i.test(
      lower
    )
  ) {
    return {
      ...base,
      type: 'play_song',
      query: `${activeArtist} hits`,
      artistQuery: activeArtist,
      isOfflineCapable: false,
    };
  }

  // "setel yang lain" / "ganti yang lain" / "play something else"
  if (
    /^(?:setel|putar|puter|ganti|kasih|cari|play)\s+(?:lagu\s+)?(?:yang\s+lain|lainnya|beda|something\s+else|another\s+(?:song|one))$/i.test(
      lower
    )
  ) {
    return {
      ...base,
      type: 'play_similar',
      isOfflineCapable: false,
    };
  }

  // "lebih keras lagi" / "naikin lagi"
  if (
    /^(?:lebih\s+(?:keras|kenceng|kencang|gede)(?:\s+lagi)?|naik(?:in|kan)?\s+lagi|louder|turn\s+up\s+more)$/i.test(
      lower
    )
  ) {
    return { ...base, type: 'volume_up', isOfflineCapable: true };
  }

  // "lebih pelan lagi" / "turunin lagi" / "kecilin lagi"
  if (
    /^(?:lebih\s+(?:pelan|kecil|rendah)(?:\s+lagi)?|(?:turun|kecil|pelan)(?:in|kan)?\s+lagi|quieter|turn\s+down\s+more)$/i.test(
      lower
    )
  ) {
    return { ...base, type: 'volume_down', isOfflineCapable: true };
  }

  // "buka profilnya" / "lihat profil artis ini"
  if (
    activeArtist &&
    /^(?:buka|lihat|tampilkan|open|show)\s+(?:halaman\s+)?(?:profil(?:nya|\s+artis\s+ini|\s+dia)?|artist\s+profile)$/i.test(
      lower
    )
  ) {
    return {
      ...base,
      type: 'open_artist',
      artistQuery: activeArtist,
      query: activeArtist,
      isOfflineCapable: false,
    };
  }

  return null;
}

const CONTEXTUAL_MOOD_HINTS: ReadonlyArray<{
  re: RegExp;
  key: 'santai' | 'semangat' | 'fokus' | 'galau' | 'tidur' | 'pesta';
  query: string;
}> = [
  {
    re: /\b(?:buat\s+tidur|pengantar\s+tidur|mau\s+tidur|ngantuk|insomnia|for\s+sleep|bedtime)\b/i,
    key: 'tidur',
    query: 'soft calm piano ambient sleep music',
  },
  {
    re: /\b(?:buat\s+(?:kerja|belajar|nugas|coding|ngoding)|biar\s+fokus|lagi\s+nugas|for\s+(?:work|study|coding))\b/i,
    key: 'fokus',
    query: 'lofi instrumental study focus deep work beats',
  },
  {
    re: /\b(?:buat\s+(?:olahraga|gym|lari|jogging|workout)|biar\s+semangat|butuh\s+semangat|for\s+workout)\b/i,
    key: 'semangat',
    query: 'energetic upbeat workout pop electronic hits',
  },
  {
    re: /\b(?:lagi\s+(?:hujan|santai|gabut|nyantai)|temen\s+ngopi|teman\s+ngopi|sore\s+santai|coffee\s+vibe)\b/i,
    key: 'santai',
    query: 'chill pop indie rnb acoustic relaxing',
  },
  {
    re: /\b(?:lagi\s+galau|pengen\s+galau|lagu\s+patah\s+hati|heartbreak\s+songs?)\b/i,
    key: 'galau',
    query: 'lagu galau sedih pop indonesia ballad',
  },
];

/**
 * Supercharged zero-API intent recovery for utterances that missed rigid regexes.
 * Eliminates robotic "belum mengerti" dead-ends by checking follow-ups, mood contexts,
 * local library/followed-artist fuzzy matches, and warm local conversational routing.
 */
export function recoverUnknownVoiceIntent(
  rawText: string,
  options: LeoSmartRecoveryOptions
): LeoSmartRecoveryResult {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return { kind: 'none' };

  const followUp = resolveContextualFollowUpIntent(
    trimmed,
    options.language,
    options.memory,
    options.currentTrack
  );
  if (followUp) {
    return { kind: 'intent', intent: followUp };
  }

  // Contextual activity/mood inference ("lagu buat nugas", "temen ngopi", "mau tidur")
  for (const hint of CONTEXTUAL_MOOD_HINTS) {
    if (hint.re.test(trimmed)) {
      return {
        kind: 'intent',
        intent: {
          type: 'play_mood',
          language: options.language,
          rawTranscript: trimmed,
          cleanedCommand: trimmed,
          hadWakeWord: false,
          moodKey: hint.key,
          moodQuery: hint.query,
          query: hint.query,
          isOfflineCapable: false,
        },
      };
    }
  }

  const candidateQuery = cleanColloquialMusicQuery(
    trimmed.replace(COLLOQUIAL_LEADING_FILLER_RE, '')
  );

  // Direct fuzzy match against followed artists (e.g., user just says "Nadin Amizah" or "Tulus")
  const normCandidate = normalizeTokenText(candidateQuery);
  if (normCandidate.length >= 3 && options.followedArtists?.length) {
    const matchedArtist = options.followedArtists.find((artist) => {
      const na = normalizeTokenText(artist);
      return na.length >= 3 && (na === normCandidate || na.includes(normCandidate) || normCandidate.includes(na));
    });
    if (matchedArtist) {
      return {
        kind: 'intent',
        intent: {
          type: 'play_song',
          language: options.language,
          rawTranscript: trimmed,
          cleanedCommand: candidateQuery,
          hadWakeWord: false,
          query: matchedArtist,
          artistQuery: matchedArtist,
          isOfflineCapable: false,
        },
      };
    }
  }

  // Direct fuzzy match against local library / recently played / shelves
  const localHits = findMatchingLocalLibraryTracks(candidateQuery, options.libraryTracks, 8);
  if (localHits.length > 0) {
    return {
      kind: 'play_local_track',
      track: localHits[0],
      queue: localHits,
      language: options.language,
    };
  }

  // Conversational fallback for questions or natural sentences (>= 2 words)
  const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
  if (wordCount >= 2 || trimmed.includes('?')) {
    return {
      kind: 'chat_fallback',
      text: trimmed,
      language: options.language,
    };
  }

  return { kind: 'none' };
}
