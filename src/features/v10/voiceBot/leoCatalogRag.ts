import { loadListenHistory } from '../../../services/listenHistory';
import { fetchArtistUniverse, type ArtistUniverseData } from '../../../services/metadataEnricher';
import { computeWrappedSummary, loadWrappedEvents } from '../../../services/wrappedStore';
import type { SyncedLyricLine, Track } from '../../../types/music';
import type { VoiceCommandLanguage } from './intentParser';
import type { LeoPersonaStyle } from './leoMemory';
import { suggestLeoStudioClip, type LeoStudioClipSuggestion } from './leoStudioHelper';

export type LeoStatsScope = 'top_artist' | 'top_track' | 'total_tracks' | 'summary';
export type ArtistKnowledgeIntentKind = 'popular_songs' | 'similar_artists' | 'overview';

export interface SongExplanationResult {
  summary: string;
  moodTags: string[];
  quotedSnippet: string | null;
  usedLyrics: boolean;
}

export interface ArtistKnowledgeResult {
  artistName: string;
  replyText: string;
  topTrackTitles: string[];
  similarArtistNames: string[];
  recommendedTracks: Track[];
  usedCatalog: boolean;
}

interface ThemeDescriptor {
  id: string;
  tagId: string;
  tagEn: string;
  descId: string;
  descEn: string;
  keywords: RegExp;
}

const SONG_THEME_DESCRIPTORS: ThemeDescriptor[] = [
  {
    id: 'heartbreak',
    tagId: 'rindu & perpisahan',
    tagEn: 'longing & heartbreak',
    descId: 'perasaan rindu, perpisahan, dan belajar melepaskan seseorang yang pernah sangat berarti',
    descEn: 'longing, parting ways, and learning to let go of someone who meant a lot',
    keywords: /\b(?:rindu|kangen|pergi|tinggal(?:kan)?|hilang|luka|tangis|nangis|air\s*mata|mantan|patah|sakit|usai|berakhir|sendiri|sepi|goodbye|miss\s+you|leave|left|gone|cry|tears|broken|heart|alone|apart|fade|lost)\b/gi,
  },
  {
    id: 'romance',
    tagId: 'cinta & kehangatan',
    tagEn: 'love & devotion',
    descId: 'kasih sayang, kekaguman, dan rasa hangat ingin selalu bersama orang tersayang',
    descEn: 'affection, warmth, and wanting to stay close to someone special',
    keywords: /\b(?:cinta|sayang|kasih|peluk|senyum|manis|indah|hati|bersama|selamanya|berdua|hadir|sempurna|love|hold|kiss|heart|forever|together|sweet|darling|baby|yours|smile|warm)\b/gi,
  },
  {
    id: 'resilience',
    tagId: 'semangat & harapan',
    tagEn: 'hope & resilience',
    descId: 'semangat untuk bangkit, bertahan melewati fase sulit, dan melangkah maju penuh harapan',
    descEn: 'bouncing back, pushing through tough times, and moving forward with hope',
    keywords: /\b(?:bangkit|kuat|mimpi|harapan|cahaya|terang|juang|berjuang|percaya|lari|terbang|menang|esok|pagi|rise|strong|dream|hope|light|shine|fight|believe|fly|tomorrow|win|alive|free)\b/gi,
  },
  {
    id: 'nostalgia',
    tagId: 'nostalgia & suasana malam',
    tagEn: 'nostalgia & late-night vibes',
    descId: 'kenangan masa lalu, suasana malam atau hujan, dan momen tenang yang bikin flashback',
    descEn: 'memories from the past, rainy or late-night atmosphere, and quiet nostalgia',
    keywords: /\b(?:kenangan|ingat|dulu|hujan|senja|malam|bintang|bulan|langit|jalan|kota|waktu|pulang|lama|memory|memories|rain|night|stars|moon|sky|street|city|time|home|yesterday|remember)\b/gi,
  },
  {
    id: 'reflection',
    tagId: 'refleksi hidup',
    tagEn: 'self-reflection',
    descId: 'renungan tentang perjalanan hidup, menerima diri sendiri, dan berdamai dengan keadaan',
    descEn: 'reflecting on life, self-acceptance, and making peace with where you are',
    keywords: /\b(?:hidup|dunia|jiwa|tenang|damai|lelah|capek|bernapas|langkah|tujuan|makna|tuhan|doa|life|world|soul|peace|calm|tired|breathe|steps|meaning|pray|heal|grow)\b/gi,
  },
  {
    id: 'energy',
    tagId: 'enerjik & perayaan',
    tagEn: 'upbeat & celebration',
    descId: 'vibe meriah untuk bersenang-senang, melepas penat, dan menikmati momen penuh energi',
    descEn: 'high energy, letting loose, and celebrating the moment',
    keywords: /\b(?:tari|menari|pesta|goyang|irama|musik|nyanyi|bebas|seru|malam\s+ini|dance|party|groove|rhythm|tonight|move|jump|fire|electric|vibe)\b/gi,
  },
];

function cleanLyricLines(
  lyricLines?: readonly SyncedLyricLine[],
  plainLyrics?: string | null
): string[] {
  const rawLines: string[] = [];
  if (Array.isArray(lyricLines) && lyricLines.length > 0) {
    for (const item of lyricLines) {
      if (item?.text) rawLines.push(item.text);
    }
  } else if (typeof plainLyrics === 'string' && plainLyrics.trim()) {
    rawLines.push(...plainLyrics.split(/\r?\n/));
  }

  return rawLines
    .map((line) =>
      line
        .replace(/\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/g, '')
        .replace(/^\[[^\]]+\]$/, '')
        .replace(/[♪♫•]+/g, '')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((line) => line.length >= 12 && !/^(?:instrumental|intro|outro|chorus|verse|bridge|reff)$/i.test(line));
}

function pickQuotedSnippet(lines: string[]): string | null {
  if (lines.length === 0) return null;
  // Prefer a mid-song line (often near the chorus/core hook) between 18 and 95 chars
  const ideal = lines.filter((l) => l.length >= 18 && l.length <= 95);
  const pool = ideal.length > 0 ? ideal : lines;
  const pickIdx = Math.min(pool.length - 1, Math.floor(pool.length * 0.35));
  return pool[pickIdx].slice(0, 110);
}

/**
 * Extracts a clean 1-2 line lyric snippet suitable for the "Tebak Lirik" mini-game
 * (avoids lines that directly contain the full song title whenever possible).
 */
export function extractQuizSnippetFromLyrics(
  lyricLines?: readonly SyncedLyricLine[],
  plainLyrics?: string | null,
  trackTitle?: string
): string | null {
  const lines = cleanLyricLines(lyricLines, plainLyrics);
  if (lines.length === 0) return null;

  const normTitle = (trackTitle || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .trim();

  const nonSpoiler = normTitle.length >= 3
    ? lines.filter((l) => !l.toLowerCase().replace(/[^a-z0-9\s]/g, '').includes(normTitle))
    : lines;
  const pool = nonSpoiler.length > 0 ? nonSpoiler : lines;
  const idx = Math.floor(Math.random() * Math.min(pool.length, 16));
  const first = pool[idx];
  const second = pool[idx + 1];
  if (second && first.length < 48 && first.length + second.length <= 125) {
    return `${first} / ${second}`;
  }
  return first.slice(0, 125);
}

/**
 * Explains the active song's theme & vibe 100% locally using track metadata + synced/plain lyrics.
 * Zero external LLM API calls.
 */
export function explainCurrentSong(options: {
  track: Track | null;
  lyricLines?: readonly SyncedLyricLine[];
  plainLyrics?: string | null;
  lang?: VoiceCommandLanguage;
  personaStyle?: LeoPersonaStyle;
}): SongExplanationResult {
  const isEn = options.lang === 'en-US';
  const style = options.personaStyle ?? 'akrab';
  const track = options.track;

  if (!track) {
    return {
      summary: isEn
        ? 'No song is playing right now. Play any track first and ask me again to break down its theme and lyrics!'
        : 'Belum ada lagu yang lagi diputar nih. Putar satu lagu dulu, nanti Leo bedah tema dan liriknya buat kamu!',
      moodTags: [],
      quotedSnippet: null,
      usedLyrics: false,
    };
  }

  const lines = cleanLyricLines(options.lyricLines, options.plainLyrics);
  const usedLyrics = lines.length > 0;
  const corpus = `${track.title} ${track.album || ''} ${track.genre || ''} ${lines.join(' ')}`;

  const scored = SONG_THEME_DESCRIPTORS.map((desc) => {
    const matches = corpus.match(new RegExp(desc.keywords.source, 'gi'));
    return { desc, count: matches?.length ?? 0 };
  })
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count);

  const primary = scored[0]?.desc ?? SONG_THEME_DESCRIPTORS[3];
  const secondary = scored[1]?.desc ?? null;
  const moodTags = [
    isEn ? primary.tagEn : primary.tagId,
    ...(secondary ? [isEn ? secondary.tagEn : secondary.tagId] : []),
  ];
  const quotedSnippet = pickQuotedSnippet(lines);

  const metaBits: string[] = [];
  if (track.genre && !/^musik|populer|all$/i.test(track.genre)) metaBits.push(track.genre);
  if (track.album) metaBits.push(isEn ? `album "${track.album}"` : `album "${track.album}"`);
  if (track.releaseYear) metaBits.push(String(track.releaseYear));
  const metaNote = metaBits.length > 0 ? ` (${metaBits.join(' · ')})` : '';

  if (style === 'ringkas') {
    const summary = isEn
      ? `"${track.title}" by ${track.artist}${metaNote} centers on ${primary.descEn}.${quotedSnippet ? ` Key line: "${quotedSnippet}".` : ''}`
      : `"${track.title}" oleh ${track.artist}${metaNote} mengangkat tema ${primary.descId}.${quotedSnippet ? ` Penggalan kuncinya: "${quotedSnippet}".` : ''}`;
    return { summary, moodTags, quotedSnippet, usedLyrics };
  }

  if (isEn) {
    const snippetPart = quotedSnippet
      ? ` You can feel it right in the line "${quotedSnippet}".`
      : ' Synced lyrics are not loaded yet, so I read the vibe from its title and genre.';
    const warmTail = style === 'hangat' ? ' A lovely track to sit with slowly.' : '';
    const summary = `"${track.title}" by ${track.artist}${metaNote} leans into ${primary.descEn}${secondary ? ` with hints of ${secondary.tagEn}` : ''}.${snippetPart}${warmTail}`;
    return { summary, moodTags, quotedSnippet, usedLyrics };
  }

  const snippetPart = quotedSnippet
    ? ` Kerasa banget dari penggalan liriknya: "${quotedSnippet}".`
    : ' Lirik sinkronnya belum termuat, jadi Leo baca nuansanya dari judul dan karakteristik lagunya.';
  const warmTail =
    style === 'hangat'
      ? ' Enak banget dinikmati pelan-pelan sambil meresapi ceritanya ya.'
      : '';
  const summary = `Lagu "${track.title}" dari ${track.artist}${metaNote} terasa kental dengan nuansa ${primary.descId}${secondary ? `, dipadu sentuhan ${secondary.tagId}` : ''}.${snippetPart}${warmTail}`;

  return { summary, moodTags, quotedSnippet, usedLyrics };
}

/**
 * Answers artist knowledge questions ("lagu populer Sal Priadi apa aja?", "rekomendasi mirip Nadin Amizah")
 * using local catalog + ReFourX's existing internal `/api/artist/:id` endpoint (ZERO external LLM API).
 */
export async function queryArtistKnowledge(options: {
  artistQuery: string;
  intentKind?: ArtistKnowledgeIntentKind;
  localCatalog?: readonly Track[];
  lang?: VoiceCommandLanguage;
  signal?: AbortSignal;
  universeFetcher?: (
    artistName: string,
    localCatalog?: Track[],
    signal?: AbortSignal
  ) => Promise<ArtistUniverseData>;
}): Promise<ArtistKnowledgeResult> {
  const isEn = options.lang === 'en-US';
  const intentKind = options.intentKind ?? 'popular_songs';
  const cleanQuery = options.artistQuery.trim();
  const localList = options.localCatalog ? [...options.localCatalog] : [];
  const fetcher = options.universeFetcher ?? fetchArtistUniverse;

  let universe: ArtistUniverseData | null = null;
  try {
    universe = await fetcher(cleanQuery, localList, options.signal);
  } catch {
    universe = null;
  }

  const queryLower = cleanQuery.toLowerCase();
  const localMatches = localList.filter((t) =>
    t.artist.toLowerCase().includes(queryLower) || t.title.toLowerCase().includes(queryLower)
  );

  const artistName = universe?.name || cleanQuery;
  const popularTracks = (universe?.popularTracks?.length ? universe.popularTracks : localMatches).slice(0, 8);
  const topTrackTitles = popularTracks.slice(0, 4).map((t) => t.title);
  const similarArtistNames = (universe?.similarArtists || []).slice(0, 4).map((a) => a.name);

  if (intentKind === 'similar_artists') {
    if (similarArtistNames.length > 0) {
      const listStr = similarArtistNames.join(', ');
      const replyText = isEn
        ? `If you enjoy ${artistName}, try ${listStr}. I've lined up matching tracks ready to play!`
        : `Kalau kamu suka ${artistName}, coba dengerin ${listStr}. Leo juga sudah siapkan daftar putar yang senada buat kamu!`;
      return {
        artistName,
        replyText,
        topTrackTitles,
        similarArtistNames,
        recommendedTracks: popularTracks,
        usedCatalog: true,
      };
    }
    const fallbackReply = isEn
      ? `Here is a mix inspired by ${artistName}'s ${universe?.genre || 'signature'} vibe.`
      : `Leo siapkan rekomendasi lagu dengan nuansa ${universe?.genre || 'khas'} yang sejalan sama ${artistName} ya.`;
    return {
      artistName,
      replyText: fallbackReply,
      topTrackTitles,
      similarArtistNames,
      recommendedTracks: popularTracks,
      usedCatalog: popularTracks.length > 0,
    };
  }

  if (topTrackTitles.length > 0) {
    const titlesJoined = topTrackTitles.map((t) => `"${t}"`).join(', ');
    const extraSim = similarArtistNames.length > 0
      ? (isEn ? ` Similar artists: ${similarArtistNames.slice(0, 2).join(', ')}.` : ` Artis yang senada: ${similarArtistNames.slice(0, 2).join(', ')}.`)
      : '';
    const replyText = isEn
      ? `Popular tracks from ${artistName} include ${titlesJoined}.${extraSim} I've queued them up if you want to listen!`
      : `Lagu populer dari ${artistName} antara lain ${titlesJoined}.${extraSim} Daftar putarnya sudah Leo siapkan buat kamu!`;
    return {
      artistName,
      replyText,
      topTrackTitles,
      similarArtistNames,
      recommendedTracks: popularTracks,
      usedCatalog: true,
    };
  }

  return {
    artistName,
    replyText: isEn
      ? `I couldn't load ${artistName}'s catalog details right now, try checking your connection or opening their profile.`
      : `Leo belum menemukan daftar lagu ${artistName} di katalog lokal saat ini. Coba cek koneksi atau buka halaman pencarian ya.`,
    topTrackTitles: [],
    similarArtistNames,
    recommendedTracks: [],
    usedCatalog: false,
  };
}

/**
 * Answers local listening statistics queries directly from `listenHistory` & `wrappedStore`.
 */
export function answerListeningStats(
  scope: LeoStatsScope = 'summary',
  lang: VoiceCommandLanguage = 'id-ID'
): string {
  const isEn = lang === 'en-US';
  const history = loadListenHistory();
  const wrappedEvents = loadWrappedEvents();
  const wrapped = computeWrappedSummary(wrappedEvents);

  if (history.length === 0 && wrapped.totalPlays === 0) {
    return isEn
      ? 'Your listening history is just getting started. Play a few tracks and ask me again!'
      : 'Riwayat dengarmu masih baru mulai. Putar beberapa lagu dulu, nanti Leo rangkumkan statistiknya!';
  }

  const artistCounts = new Map<string, number>();
  for (const h of history) {
    const artist = h.artist?.trim();
    if (artist) artistCounts.set(artist, (artistCounts.get(artist) || 0) + 1);
  }
  const historyTopArtist = [...artistCounts.entries()].sort((a, b) => b[1] - a[1])[0];
  const topArtistName = wrapped.topArtists[0]?.artist || historyTopArtist?.[0] || '';
  const topArtistPlays = wrapped.topArtists[0]?.plays || historyTopArtist?.[1] || 0;

  const historyTopTrack = history[0];
  const topTrackTitle = wrapped.topTracks[0]?.title || historyTopTrack?.title || '';
  const topTrackArtist = wrapped.topTracks[0]?.artist || historyTopTrack?.artist || '';
  const topTrackPlays = wrapped.topTracks[0]?.plays || (historyTopTrack ? 1 : 0);

  const uniqueKeys = new Set<string>();
  for (const h of history) uniqueKeys.add(`${h.title.toLowerCase()}::${h.artist.toLowerCase()}`);
  for (const ev of wrappedEvents) uniqueKeys.add(ev.trackId);
  const totalUnique = Math.max(uniqueKeys.size, wrapped.topTracks.length);
  const totalPlays = Math.max(wrapped.totalPlays, history.length);
  const totalMins = wrapped.totalMinutes;

  if (scope === 'top_artist' && topArtistName) {
    return isEn
      ? `Your top artist so far is ${topArtistName} with ${topArtistPlays} plays.`
      : `Artis favoritmu sejauh ini adalah ${topArtistName} dengan ${topArtistPlays} kali putar.`;
  }

  if (scope === 'top_track' && topTrackTitle) {
    const byPart = topTrackArtist ? (isEn ? ` by ${topTrackArtist}` : ` dari ${topTrackArtist}`) : '';
    return isEn
      ? `Your most-played track is "${topTrackTitle}"${byPart} (${topTrackPlays} plays).`
      : `Lagu yang paling sering kamu putar adalah "${topTrackTitle}"${byPart} (${topTrackPlays} kali putar).`;
  }

  if (scope === 'total_tracks') {
    const minsNote = totalMins > 0
      ? (isEn ? ` totaling about ${totalMins} minutes` : ` dengan total sekitar ${totalMins} menit dengar`)
      : '';
    return isEn
      ? `You've played ${totalUnique} unique tracks across ${totalPlays} plays${minsNote}.`
      : `Kamu sudah memutar ${totalUnique} lagu unik dalam ${totalPlays} kali pemutaran${minsNote}.`;
  }

  const parts: string[] = [];
  if (isEn) {
    parts.push(`You've logged ${totalPlays} plays across ${totalUnique} unique tracks`);
    if (totalMins > 0) parts.push(`(~${totalMins} minutes)`);
    if (topArtistName) parts.push(`Top artist: ${topArtistName}`);
    if (topTrackTitle) parts.push(`Top track: "${topTrackTitle}"`);
    return `${parts.join('. ')}.`;
  }
  parts.push(`Total sudah ${totalPlays} kali putar dari ${totalUnique} lagu unik`);
  if (totalMins > 0) parts.push(`sekitar ${totalMins} menit dengar`);
  if (topArtistName) parts.push(`artis favoritmu ${topArtistName}`);
  if (topTrackTitle) parts.push(`dan lagu teratas "${topTrackTitle}"`);
  return `${parts.join(', ')}.`;
}

export interface ChorusTimestampAnswer {
  replyText: string;
  startSec: number;
  endSec: number;
  suggestion: LeoStudioClipSuggestion | null;
}

function formatSecClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Pinpoints the chorus/climax timestamp & visual Studio preset for the active track using
 * synced/plain lyrics and duration (100% local, zero external API).
 */
export function answerChorusTimestampQuestion(options: {
  track: Track | null;
  lyricLines?: readonly SyncedLyricLine[];
  plainLyrics?: string | null;
  lang?: VoiceCommandLanguage;
}): ChorusTimestampAnswer {
  const isEn = options.lang === 'en-US';
  const track = options.track;
  if (!track) {
    return {
      replyText: isEn
        ? 'Play a song first so Leo can pinpoint its chorus timestamp.'
        : 'Putar lagu dulu ya biar Leo bisa cek detik mulai bagian reff-nya.',
      startSec: 0,
      endSec: 0,
      suggestion: null,
    };
  }

  const suggestion = suggestLeoStudioClip({
    trackTitle: track.title,
    artist: track.artist,
    genre: track.genre,
    durationSec: track.duration || 180,
    syncedLyrics: options.lyricLines?.map((l) => ({ time: l.time, text: l.text })),
    plainLyrics: options.plainLyrics || undefined,
  });

  const startClock = formatSecClock(suggestion.startSec);
  const endClock = formatSecClock(suggestion.endSec);
  const quote = suggestion.highlightLyric ? ` ("${suggestion.highlightLyric}")` : '';
  const replyText = isEn
    ? `The chorus peak of "${track.title}" starts around ${suggestion.startSec}s (${startClock}–${endClock})${quote}. Recommended Studio preset: ${suggestion.recommendedPresetLabel}.`
    : `Bagian reff "${track.title}" mulai sekitar detik ke-${suggestion.startSec} (${startClock}–${endClock})${quote}. Cocok banget pakai preset ${suggestion.recommendedPresetLabel} di Studio!`;

  return {
    replyText,
    startSec: suggestion.startSec,
    endSec: suggestion.endSec,
    suggestion,
  };
}

/**
 * Builds a tailored search query for "vibes mirip ini tapi lebih tenang/ngebeat".
 */
export function buildSimilarVibeQuery(
  track: Pick<Track, 'title' | 'artist' | 'genre'>,
  vibeShift?: 'calmer' | 'energetic'
): string {
  const base =
    `${track.artist || ''} ${track.genre && !/^musik|populer|all$/i.test(track.genre) ? track.genre : ''}`.trim() ||
    track.title;
  if (vibeShift === 'calmer') {
    return `${base} acoustic calm mellow chill soft`.trim();
  }
  if (vibeShift === 'energetic') {
    return `${base} upbeat energetic dance pop hits`.trim();
  }
  return `${base} similar vibe`.trim();
}

/**
 * Extracts a concise 2-3 line lyric window surrounding the current playback timestamp
 * so Leo can reason about the exact stanza being sung right now.
 */
export function extractLyricContextAroundTime(
  lyricLines?: readonly SyncedLyricLine[],
  currentTimeSec = 0,
  windowLines = 2
): string | null {
  if (!Array.isArray(lyricLines) || lyricLines.length === 0) return null;
  const valid = lyricLines
    .filter((l) => typeof l.text === 'string' && l.text.trim().length >= 3)
    .map((l) => ({
      time: typeof l.time === 'number' && Number.isFinite(l.time) ? l.time : 0,
      text: l.text.replace(/\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/g, '').replace(/[♪♫]+/g, '').trim(),
    }))
    .filter((l) => l.text.length >= 3);
  if (valid.length === 0) return null;

  let activeIdx = 0;
  for (let i = 0; i < valid.length; i += 1) {
    if (valid[i].time <= currentTimeSec + 1.5) {
      activeIdx = i;
    } else {
      break;
    }
  }
  const start = Math.max(0, activeIdx - Math.max(0, windowLines - 1));
  const end = Math.min(valid.length, activeIdx + windowLines);
  const snippet = valid
    .slice(start, end)
    .map((l) => l.text)
    .join(' / ');
  return snippet.slice(0, 220) || null;
}

const EMOTIONAL_LINE_WORDS =
  /\b(?:rindu|kangen|pergi|tinggal|luka|tangis|air\s*mata|cinta|sayang|hati|jiwa|peluk|sendiri|sepi|kenangan|mimpi|harapan|hilang|bertahan|ikhlas|selamanya|pulang|patah|heart|tears|love|miss|broken|alone|forever|goodbye|soul|memories|dream|hold)\b/gi;

export interface DeepLyricQuestionResult {
  answer: string;
  sourceLabel: 'Lirik Aktif';
  quotedSnippet: string | null;
}

/**
 * Answers deep contextual lyric questions ("apa arti bait yang lagi dinyanyiin?",
 * "baris mana yang paling emosional?") using the currently active track's synced/plain lyrics.
 */
export function answerDeepLyricQuestion(options: {
  question: string;
  track: Track | null;
  lyricLines?: readonly SyncedLyricLine[];
  plainLyrics?: string | null;
  currentTimeSec?: number;
  lang?: VoiceCommandLanguage;
}): DeepLyricQuestionResult | null {
  const q = (options.question || '').trim().toLowerCase();
  if (!q) return null;

  const isEmotionalLineQ =
    /\b(?:baris\s+(?:(?:mana|apa)(?:\s+yang)?|yang)\s+paling\s+(?:emosional|sedih|ngena|menyentuh|dalem|dalam|bagus)|lirik\s+paling\s+(?:emosional|ngena|menyentuh|sedih|dalem|dalam)|most\s+emotional\s+line|deepest\s+lyric)\b/i.test(
      q
    );
  const isCurrentStanzaQ =
    /\b(?:arti|makna|maksud)\s+(?:bait|bagian|lirik|baris)\s+(?:yang\s+)?(?:lagi\s+dinyanyiin|lagi\s+dinyanyikan|sekarang|ini|barusan)\b/i.test(
      q
    ) ||
    /\b(?:meaning\s+of\s+this\s+(?:verse|stanza|line|part)|what\s+does\s+this\s+(?:line|part)\s+mean)\b/i.test(q);

  if (!isEmotionalLineQ && !isCurrentStanzaQ) return null;

  const isEn = options.lang === 'en-US';
  const track = options.track;
  if (!track) {
    return {
      answer: isEn
        ? 'Play a track first so Leo can inspect its active lyrics for you.'
        : 'Putar lagu dulu ya biar Leo bisa bedah lirik aktif yang lagi dinyanyiin.',
      sourceLabel: 'Lirik Aktif',
      quotedSnippet: null,
    };
  }

  const cleanedLines = cleanLyricLines(options.lyricLines, options.plainLyrics);
  if (cleanedLines.length === 0) {
    return {
      answer: isEn
        ? `Lyrics for "${track.title}" aren't loaded yet, so Leo can't analyze that specific line right now.`
        : `Lirik untuk "${track.title}" belum termuat nih, jadi Leo belum bisa membedah baris spesifiknya sekarang.`,
      sourceLabel: 'Lirik Aktif',
      quotedSnippet: null,
    };
  }

  if (isEmotionalLineQ) {
    let bestLine = cleanedLines[0];
    let bestScore = -1;
    for (const line of cleanedLines) {
      const matches = line.match(EMOTIONAL_LINE_WORDS);
      const lengthBonus = line.length >= 24 && line.length <= 92 ? 1.5 : 0;
      const score = (matches ? matches.length * 3 : 0) + lengthBonus;
      if (score > bestScore) {
        bestScore = score;
        bestLine = line;
      }
    }
    const matchedTheme = SONG_THEME_DESCRIPTORS.find((d) => d.keywords.test(bestLine));
    const themeDesc = matchedTheme
      ? isEn
        ? matchedTheme.descEn
        : matchedTheme.descId
      : isEn
        ? 'deep personal feeling and honest storytelling'
        : 'perasaan jujur dan emosi personal yang kuat';

    return {
      answer: isEn
        ? `One of the most emotional lines in "${track.title}" is "${bestLine}". It really captures ${themeDesc}.`
        : `Menurut Leo, baris paling ngena di "${track.title}" itu: "${bestLine}". Penggalan ini kerasa banget nuansa ${themeDesc}.`,
      sourceLabel: 'Lirik Aktif',
      quotedSnippet: bestLine,
    };
  }

  // Current stanza meaning around currentTimeSec
  const stanza =
    extractLyricContextAroundTime(options.lyricLines, options.currentTimeSec ?? 0, 2) ||
    cleanedLines.slice(0, 2).join(' / ');
  const matchedTheme = SONG_THEME_DESCRIPTORS.find((d) => d.keywords.test(stanza));
  const themeDesc = matchedTheme
    ? isEn
      ? matchedTheme.descEn
      : matchedTheme.descId
    : isEn
      ? 'an intimate moment in the story of the song'
      : 'momen emosional penting dalam alur cerita lagunya';

  return {
    answer: isEn
      ? `At this moment in "${track.title}", the stanza "${stanza}" expresses ${themeDesc}.`
      : `Di bagian "${track.title}" yang lagi jalan sekarang ("${stanza}"), liriknya menggambarkan ${themeDesc}.`,
    sourceLabel: 'Lirik Aktif',
    quotedSnippet: stanza,
  };
}

