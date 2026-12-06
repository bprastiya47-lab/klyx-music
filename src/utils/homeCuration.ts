import type { HomeShelf, Track } from '../types/music';
import { BUILTIN_STUDIO_TRACKS } from '../audio/builtinCatalog';
import { cleanLyricQueryTitle, computeStrictTitleOverlap } from '../services/lyricsEngine';
import {
  canonicalTitleKey,
  computeListenerCircumplexState,
  normalizeTrackMetadata,
  rankTracksByPsychology,
} from './musicPsychology';

const COMPILATION_TITLE_RE =
  /full\s*album|no\s*iklan|tanpa\s*iklan|\b\d+\s*jam\b|\b\d+\s*hours?\b|non\s*stop|nonstop|kompilasi|compilation|megamix|kumpulan\s*lagu|\btop\s*\d{1,3}\b|best\s+songs?\s+of\s+20\d{2}|biggest\s+songs?\b|\bmsmojo\b|\bwatchmojo\b|\byouquiz\b/i;

const SPAM_MP3_AGGREGATOR_RE =
  /\b(musikan\.net|stafaband|planetlagu|mp3juices?|uyeshare|metrolagu|gudanglagu|download\s+mp3\s+gratis)\b/i;

const HARD_NON_MUSIC_BROADCAST_RE =
  /\b(voa\d*|voice\s+of\s+america|bbc\s+(?:world|news|radio)|cnn\b|al\s+jazeera|reuters\b|associated\s+press|the\s+africa\s+report|africa\s+report|coups?,?\s+wars?\s+and\s+famines?|news\s*hour|breaking\s+news|live\s+news|radio\s+broadcast|talk\s*show|press\s+conference|audiobook|ceramah|khutbah|pengajian|tausiyah|kajian\s+islam|sermon|full\s+movie|film\s+lengkap|geopolitics?)\b/i;

const BROADCAST_SCHEDULE_RE =
  /\b\d{1,2}:\d{2}\s*(?:am|pm)\s*[-–—]\s*\d{1,2}:\d{2}\s*(?:am|pm)\b|\b\d{1,2}:\d{2}\s*(?:am|pm)\s*(?:edt|est|pdt|pst|cdt|cst|utc|gmt|wib|wita|wit)\b|\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2},?\s+20\d{2}\b.*\b(?:edt|est|pdt|pst|utc|gmt|am|pm)\b/i;

const SOFT_TALK_CONTENT_RE =
  /\b(interview|wawancara|documentary|dokumenter|podcast|episode\s*#?\d+|ep\.?\s*\d+|lecture|kuliah\s+umum|webinar|seminar|debate|debat\s+capres|parliament)\b/i;

const EXPLICIT_MUSIC_MARKER_RE =
  /\b(official\s+music\s+video|official\s+audio|official\s+lyric|lyric\s+video|lirik|music\s+video|remix|slowed|sped\s*up|cover|karaoke|instrumental|acoustic|akustik|koplo|dangdut|dj\b|feat\.?|ft\.?|mv\b)\b/i;

export function isArchiveWaveformArtwork(url?: string | null): boolean {
  if (!url) return false;
  return /archive\.org\/services\/img\//i.test(url);
}

/**
 * Detects non-music radio broadcasts (VOA, news, political interviews, talk shows, sermons),
 * timestamped broadcast schedules, and spam MP3 aggregator rips.
 */
export function isNonMusicBroadcastOrJunk(
  track: Partial<Pick<Track, 'title' | 'artist' | 'album' | 'channelName' | 'genre'>>
): boolean {
  const title = track.title || '';
  const artist = track.artist || '';
  const album = track.album || '';
  const channel = track.channelName || '';
  const hay = `${title} ${artist} ${album} ${channel}`;

  if (SPAM_MP3_AGGREGATOR_RE.test(hay)) return true;
  if (HARD_NON_MUSIC_BROADCAST_RE.test(hay)) return true;
  if (BROADCAST_SCHEDULE_RE.test(hay)) return true;

  if (SOFT_TALK_CONTENT_RE.test(hay) && !EXPLICIT_MUSIC_MARKER_RE.test(title)) {
    return true;
  }

  return false;
}

export const HOME_MIN_DURATION_SEC = 60;
export const HOME_MAX_DURATION_SEC = 540;

/**
 * Filter kebersihan lagu untuk Beranda KLYX (Putar Cepat, Direkomendasikan, Baru Diputar, dan Rak Katalog):
 * Menyingkirkan listicle/kompilasi (`Top 10`, `Best Songs of 2025`, `MsMojo`, `YouQuiz`, `Nonstop`, `1 Hour`),
 * trek di luar rentang 60–540 dtk (kecuali remix pendek sah >=20 dtk), pratinjau 30 detik, siaran berita/VOA,
 * rip situs spam MP3, serta rekaman Internet Archive bergambar waveform.
 */
export function isCleanHomeTrack(track: Track): boolean {
  if (!track || !track.id || !track.title) return false;
  if (track.source === 'radio' || track.source === 'studio') return true;
  if (track.isPreviewOnly) return false;
  if (track.source === 'archive') return false;
  if (isArchiveWaveformArtwork(track.artworkUrl)) return false;
  if (typeof track.duration === 'number' && track.duration > 0) {
    if (track.duration > HOME_MAX_DURATION_SEC) return false;
    const isRemixClip = track.badge === 'remix' || /\b(dj\b|remix|slowed|sped\s*up)\b/i.test(track.title);
    if (!isRemixClip && track.duration < HOME_MIN_DURATION_SEC) return false;
  }
  const metaHay = `${track.title} ${track.artist || ''} ${track.channelName || ''} ${track.album || ''}`;
  if (COMPILATION_TITLE_RE.test(metaHay)) return false;
  if (isNonMusicBroadcastOrJunk(track)) return false;
  return true;
}

function getTrackSongKey(track: Track): string {
  const cleaned = cleanLyricQueryTitle(track.title, track.artist || '');
  const norm = normalizeTrackMetadata(cleaned || track.title, track.artist);
  const key = norm.canonicalKey || canonicalTitleKey(cleaned || track.title);
  return key.replace(/\b(original|new\s+version|official)\b/gi, '').replace(/\s+/g, ' ').trim();
}

function getTrackQualityRank(track: Track): number {
  let score = 0;
  if (track.source === 'youtube') score += 40;
  else if (track.source === 'audius') score += 32;
  else if (track.source === 'jamendo') score += 26;
  else if (track.source === 'studio') score += 10;

  if (track.artworkUrl && !isArchiveWaveformArtwork(track.artworkUrl)) score += 20;
  if (track.badge === 'resmi') score += 12;
  if (!track.isPreviewOnly) score += 15;
  return score;
}

/**
 * Checks whether two tracks represent the same song (same ID, same videoId, or matching canonical song title).
 */
export function areTracksSameSong(a: Track, b: Track): boolean {
  if (a.id === b.id) return true;
  if (a.videoId && b.videoId && a.videoId === b.videoId) return true;

  const keyA = getTrackSongKey(a);
  const keyB = getTrackSongKey(b);
  if (!keyA || !keyB) return false;
  if (keyA === keyB) return true;

  // Match near-identical titles (e.g., "goyang 2 jari" vs "sandrina goyang 2 jari" or remix variants)
  if (keyA.length >= 5 && keyB.length >= 5 && (keyA.includes(keyB) || keyB.includes(keyA))) {
    return true;
  }
  if (computeStrictTitleOverlap(keyA, keyB) >= 0.72) {
    return true;
  }

  return false;
}

/**
 * Filters out non-music/junk items and collapses duplicate songs while preserving natural order
 * and upgrading to the cleaner version when a higher-quality duplicate appears.
 */
export function dedupeHomeTracks(tracks: Track[]): Track[] {
  const result: Track[] = [];
  for (const track of tracks) {
    if (!isCleanHomeTrack(track)) continue;
    const dupIdx = result.findIndex((existing) => areTracksSameSong(existing, track));
    if (dupIdx === -1) {
      result.push(track);
    } else if (getTrackQualityRank(track) > getTrackQualityRank(result[dupIdx])) {
      result[dupIdx] = track;
    }
  }
  return result;
}

export type HomeCurationCategoryId =
  | 'indo-pop'
  | 'indo-rock-2000s'
  | 'dangdut-koplo-dj'
  | 'jawa-sunda'
  | 'musik-timur'
  | 'pop-melayu-minang'
  | 'religi-sholawat'
  | 'rnb-soul'
  | 'edm-electronic'
  | 'anime-game-ost'
  | 'lofi'
  | 'global-pop'
  | 'kpop'
  | 'jpop'
  | 'reggae-ska';

export interface HomeDiscoverySeed {
  category: HomeCurationCategoryId;
  label: string;
  query: string;
  regionWeightId: number;
  regionWeightGlobal: number;
}

/**
 * Curated discovery seed pools mirrored from `scripts/playback-corpus.json`,
 * supporting region-aware weighting for Indonesia (`ID`) and balanced global diversity.
 */
export const HOME_CURATION_CATEGORY_SEEDS: Record<
  HomeCurationCategoryId,
  { label: string; regionWeightId: number; regionWeightGlobal: number; queries: readonly string[] }
> = {
  'indo-pop': {
    label: 'Pop Indonesia',
    regionWeightId: 1.0,
    regionWeightGlobal: 0.4,
    queries: [
      'tulus hati hati di jalan',
      'bernadya satu bulan',
      'hindia evaluasi',
      'feby putri runtuh',
      'perunggu 33x',
    ],
  },
  'dangdut-koplo-dj': {
    label: 'Dangdut & Koplo',
    regionWeightId: 0.96,
    regionWeightGlobal: 0.25,
    queries: [
      'rungkad happy asmara koplo',
      'nemeni gilga sahid',
      'denny caknan wirang',
      'masdddho kisinan 2',
      'rhoma irama begadang',
    ],
  },
  'jawa-sunda': {
    label: 'Jawa & Sunda',
    regionWeightId: 0.92,
    regionWeightGlobal: 0.2,
    queries: [
      'didi kempot pamer bojo',
      'ndarboy genk mendung tanpo udan',
      'doel sumbang runtah sunda',
      'darso kabogoh jauh sunda',
      'yayan jatnika mawar bodas',
    ],
  },
  'musik-timur': {
    label: 'Musik Timur',
    regionWeightId: 0.9,
    regionWeightGlobal: 0.2,
    queries: [
      'near kar na su sayang',
      'toton caribo bale pulang 2',
      'justy aldrin rumah par ale',
      'fresly nikijuluw tamang pung kisah',
      'juan reza pica pica',
    ],
  },
  'pop-melayu-minang': {
    label: 'Pop Melayu & Minang',
    regionWeightId: 0.88,
    regionWeightGlobal: 0.22,
    queries: [
      'fauzana ciinan bana',
      'ipank apakah itu cinta',
      'thomas arya bunga',
      'st12 puspa',
      'kangen band yolanda',
    ],
  },
  'indo-rock-2000s': {
    label: 'Rock & Band 2000an',
    regionWeightId: 0.84,
    regionWeightGlobal: 0.25,
    queries: [
      'peterpan ada apa denganmu',
      'ungu demi waktu',
      'nidji laskar pelangi',
      'letto ruang rindu',
      'padi sobat',
    ],
  },
  'religi-sholawat': {
    label: 'Religi & Sholawat',
    regionWeightId: 0.72,
    regionWeightGlobal: 0.25,
    queries: [
      'maher zain insha allah',
      'ai khodijah ya tarim',
      'nissa sabyan deen assalam',
      'opick tombo ati',
    ],
  },
  'rnb-soul': {
    label: 'R&B & Soul',
    regionWeightId: 0.78,
    regionWeightGlobal: 0.92,
    queries: [
      'sza kill bill',
      'frank ocean pink white',
      'daniel caesar best part',
      'niki lowkey',
    ],
  },
  'anime-game-ost': {
    label: 'Anime & Game OST',
    regionWeightId: 0.75,
    regionWeightGlobal: 0.86,
    queries: [
      'naruto shippuden blue bird ikimono gakari',
      'demon slayer gurenge lisa',
      'jujutsu kaisen kaikai kitan eve',
      'valorant die for you grabbitz',
    ],
  },
  lofi: {
    label: 'Lo-Fi & Fokus',
    regionWeightId: 0.74,
    regionWeightGlobal: 0.88,
    queries: [
      'lofi hip hop chill study beats',
      'nujabes aruarian dance',
      'synthwave night drive chill',
    ],
  },
  'global-pop': {
    label: 'Pop Global',
    regionWeightId: 0.8,
    regionWeightGlobal: 1.0,
    queries: [
      'the weeknd blinding lights',
      'bruno mars die with a smile',
      'billie eilish birds of a feather',
    ],
  },
  kpop: {
    label: 'K-Pop',
    regionWeightId: 0.78,
    regionWeightGlobal: 0.9,
    queries: ['newjeans super shy', 'rose apt bruno mars', 'iu lilac'],
  },
  jpop: {
    label: 'J-Pop',
    regionWeightId: 0.72,
    regionWeightGlobal: 0.84,
    queries: ['yoasobi idol', 'fujii kaze shinunoga e wa', 'kenshi yonezu lemon'],
  },
  'edm-electronic': {
    label: 'EDM & Electronic',
    regionWeightId: 0.7,
    regionWeightGlobal: 0.9,
    queries: ['alan walker faded', 'avicii wake me up', 'fred again delilah pull me out of this'],
  },
  'reggae-ska': {
    label: 'Reggae & Ska',
    regionWeightId: 0.7,
    regionWeightGlobal: 0.65,
    queries: [
      'steven and coconuttreez welcome to my paradise',
      'tony q rastafara tertanam',
      'bob marley three little birds',
    ],
  },
};

/**
 * Builds a deduplicated, category-diverse list of discovery seeds weighted by region.
 * For `ID`, Indonesian regional & pop categories lead the feed while still interleaving
 * R&B/Soul, Anime/Game OST, Lo-Fi, and Global Pop without repetitive clustering.
 */
export function buildRegionDiscoverySeeds(
  regionCode = 'ID',
  maxSeeds = 15
): HomeDiscoverySeed[] {
  const isIndo = regionCode.toUpperCase() === 'ID';
  const orderedCategories = (
    Object.entries(HOME_CURATION_CATEGORY_SEEDS) as Array<
      [HomeCurationCategoryId, (typeof HOME_CURATION_CATEGORY_SEEDS)[HomeCurationCategoryId]]
    >
  ).sort((a, b) => {
    const wa = isIndo ? a[1].regionWeightId : a[1].regionWeightGlobal;
    const wb = isIndo ? b[1].regionWeightId : b[1].regionWeightGlobal;
    return wb - wa;
  });

  const seeds: HomeDiscoverySeed[] = [];
  const seenQueries = new Set<string>();
  let round = 0;

  while (seeds.length < maxSeeds && round < 5) {
    let addedInRound = 0;
    for (const [category, cfg] of orderedCategories) {
      if (seeds.length >= maxSeeds) break;
      const query = cfg.queries[round];
      if (!query) continue;
      const key = query.toLowerCase().trim();
      if (seenQueries.has(key)) continue;
      seenQueries.add(key);
      seeds.push({
        category,
        label: cfg.label,
        query,
        regionWeightId: cfg.regionWeightId,
        regionWeightGlobal: cfg.regionWeightGlobal,
      });
      addedInRound++;
    }
    if (addedInRound === 0) break;
    round++;
  }

  return seeds;
}

/**
 * Prevents repetitive back-to-back artist clustering in a curated track list
 * without dropping any tracks or altering uniqueness.
 */
function spreadArtistClusters(tracks: Track[]): Track[] {
  if (tracks.length <= 2) return tracks;
  const remaining = [...tracks];
  const arranged: Track[] = [];

  const artistKeyOf = (tr: Track) =>
    (normalizeTrackMetadata(tr.title, tr.artist).cleanArtist || tr.artist || 'unknown')
      .toLowerCase()
      .trim();

  while (remaining.length > 0) {
    const prevArtist = arranged.length > 0 ? artistKeyOf(arranged[arranged.length - 1]) : null;
    const pickIdx = remaining.findIndex((tr) => artistKeyOf(tr) !== prevArtist);
    const chosen = remaining.splice(pickIdx === -1 ? 0 : pickIdx, 1)[0];
    arranged.push(chosen);
  }
  return arranged;
}

export interface CuratedHomeSections {
  cleanRecent: Track[];
  psychState: ReturnType<typeof computeListenerCircumplexState>;
  onlineShelves: HomeShelf[];
  studioShelves: HomeShelf[];
  quickPicks: Track[];
  recommendedTracks: Track[];
}

/**
 * Builds crisp, deduplicated, non-overlapping Home screen sections:
 * - `cleanRecent` ("Baru Diputar"): clean music history with zero VOA/news/archive waveform junk or duplicates.
 * - `quickPicks` ("Putar Cepat"): up to 6 unique songs blending top recent favorites + fresh catalog picks.
 * - `recommendedTracks` ("Direkomendasikan"): up to 10 fresh catalog tracks ranked by Circumplex psychology,
 *   STRICTLY excluding songs already in `Baru Diputar` and capping max 2 tracks per artist.
 */
export function buildHomeCuratedSections(
  shelves: HomeShelf[],
  recentlyPlayed: Track[],
  date = new Date()
): CuratedHomeSections {
  const cleanRecent = dedupeHomeTracks(recentlyPlayed);
  const psychState = computeListenerCircumplexState(cleanRecent, date);

  const onlineShelves: HomeShelf[] = [];
  const studioShelves: HomeShelf[] = [];
  const seenAcrossShelves: Track[] = [];
  for (const sh of shelves) {
    if (sh.isStudioShelf || sh.id === 'studio-builtin') {
      studioShelves.push(sh);
    } else {
      const cleanTracks = dedupeHomeTracks(sh.tracks).filter(
        (tr) => !seenAcrossShelves.some((prev) => areTracksSameSong(prev, tr))
      );
      if (cleanTracks.length > 0) {
        seenAcrossShelves.push(...cleanTracks);
        onlineShelves.push({ ...sh, tracks: cleanTracks });
      }
    }
  }

  // Ensure each online shelf targets 8–12 distinct real songs with cross-shelf deduplication.
  // NEVER backfill synthetic studio placeholder tracks into online Home shelves while online!
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const overflowPool: Track[] = [];
  for (const sh of shelves) {
    if (sh.isStudioShelf || sh.id === 'studio-builtin') continue;
    for (const tr of dedupeHomeTracks(sh.tracks)) {
      if (!seenAcrossShelves.some((prev) => areTracksSameSong(prev, tr))) {
        overflowPool.push(tr);
      }
    }
  }

  for (let i = 0; i < onlineShelves.length; i++) {
    const sh = onlineShelves[i];
    const filled = [...sh.tracks];
    // Fill under-populated shelves (< 8) from unused real songs in overflowPool first
    if (filled.length < 8 && overflowPool.length > 0) {
      for (let j = 0; j < overflowPool.length && filled.length < 8; ) {
        const cand = overflowPool[j];
        if (
          filled.some((t) => areTracksSameSong(t, cand)) ||
          seenAcrossShelves.some((prev) => areTracksSameSong(prev, cand))
        ) {
          overflowPool.splice(j, 1);
          continue;
        }
        filled.push(cand);
        seenAcrossShelves.push(cand);
        overflowPool.splice(j, 1);
      }
    }
    if (isOffline && filled.length < 8) {
      for (const fallback of BUILTIN_STUDIO_TRACKS) {
        if (filled.length >= 8) break;
        if (filled.some((t) => areTracksSameSong(t, fallback))) continue;
        if (seenAcrossShelves.some((prev) => areTracksSameSong(prev, fallback))) continue;
        filled.push(fallback);
        seenAcrossShelves.push(fallback);
      }
    }
    onlineShelves[i] = { ...sh, tracks: filled.slice(0, 12) };
  }

  const sourceShelves = onlineShelves.length > 0 ? onlineShelves : studioShelves;
  const catalogPool = dedupeHomeTracks(sourceShelves.flatMap((sh) => sh.tracks));

  // 1. Quick Picks: up to 3 recent favorites + fill to 6 from clean catalog (zero duplicates)
  const quickPicks: Track[] = [];
  const pushQuickPick = (tr: Track) => {
    if (quickPicks.length >= 6) return;
    if (!isCleanHomeTrack(tr)) return;
    if (quickPicks.some((existing) => areTracksSameSong(existing, tr))) return;
    quickPicks.push(tr);
  };
  for (const tr of cleanRecent.slice(0, 3)) pushQuickPick(tr);
  for (const tr of catalogPool) pushQuickPick(tr);
  for (const tr of cleanRecent.slice(3)) pushQuickPick(tr);

  // 2. Recommended: fresh catalog tracks NOT already in Baru Diputar, ranked by Circumplex state
  const freshCatalogCandidates = catalogPool.filter(
    (cand) => !cleanRecent.some((rec) => areTracksSameSong(rec, cand))
  );

  const rankedFresh = rankTracksByPsychology(freshCatalogCandidates, cleanRecent, date);

  const recommendedTracks: Track[] = [];
  const artistCounts = new Map<string, number>();

  const pushRecommended = (tr: Track, enforceArtistCap: boolean) => {
    if (recommendedTracks.length >= 12) return;
    if (recommendedTracks.some((existing) => areTracksSameSong(existing, tr))) return;
    const artistKey =
      (normalizeTrackMetadata(tr.title, tr.artist).cleanArtist || tr.artist || 'unknown')
        .toLowerCase()
        .trim();
    const count = artistCounts.get(artistKey) || 0;
    if (enforceArtistCap && count >= 2) return;
    artistCounts.set(artistKey, count + 1);
    recommendedTracks.push(tr);
  };

  for (const tr of rankedFresh) pushRecommended(tr, true);
  // Relax artist cap if we have fewer than 8 fresh recommendations
  if (recommendedTracks.length < 8) {
    for (const tr of rankedFresh) pushRecommended(tr, false);
  }
  // Only fall back to non-fresh catalog if online catalog is severely depleted (e.g. offline)
  if (recommendedTracks.length < 4) {
    const fallbackRanked = rankTracksByPsychology(catalogPool, cleanRecent, date);
    for (const tr of fallbackRanked) pushRecommended(tr, false);
  }

  const diversifiedRecommended = spreadArtistClusters(recommendedTracks);

  return {
    cleanRecent,
    psychState,
    onlineShelves,
    studioShelves,
    quickPicks,
    recommendedTracks: diversifiedRecommended,
  };
}

export interface FestivalShelfDescriptor {
  id: string;
  title: string;
  subtitle: string;
  query: string;
  seeds: string[];
  mode: 'all';
}

export function buildFestivalShelfSpec(festival: {
  shelfId: string;
  shelfTitle: string;
  shelfSubtitle: string;
  shelfSeeds: string[];
}): FestivalShelfDescriptor {
  return {
    id: festival.shelfId,
    title: festival.shelfTitle,
    subtitle: festival.shelfSubtitle,
    query: festival.shelfSeeds[0] || festival.shelfTitle,
    seeds: festival.shelfSeeds,
    mode: 'all',
  };
}
