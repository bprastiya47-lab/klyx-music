import type { HomeShelf, Track } from '../types/music';
import {
  canonicalTitleKey,
  computeListenerCircumplexState,
  normalizeTrackMetadata,
  rankTracksByPsychology,
} from './musicPsychology';

const COMPILATION_TITLE_RE =
  /full\s*album|no\s*iklan|tanpa\s*iklan|\b\d+\s*jam\b|\b\d+\s*hours?\b|non\s*stop|nonstop|kompilasi|compilation|megamix|kumpulan\s*lagu/i;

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

/**
 * Filter kebersihan lagu untuk Beranda KLYX (Putar Cepat, Direkomendasikan, Baru Diputar, dan Rak Katalog):
 * Menyingkirkan kompilasi panjang (>15 menit), pratinjau 30 detik, siaran berita/VOA/wawancara,
 * rip situs spam MP3, serta rekaman Internet Archive bergambar waveform.
 */
export function isCleanHomeTrack(track: Track): boolean {
  if (!track || !track.id || !track.title) return false;
  if (track.source === 'radio' || track.source === 'studio') return true;
  if (track.isPreviewOnly) return false;
  if (track.source === 'archive') return false;
  if (isArchiveWaveformArtwork(track.artworkUrl)) return false;
  if (typeof track.duration === 'number' && track.duration > 900) return false;
  if (COMPILATION_TITLE_RE.test(track.title)) return false;
  if (isNonMusicBroadcastOrJunk(track)) return false;
  return true;
}

function getTrackSongKey(track: Track): string {
  const norm = normalizeTrackMetadata(track.title, track.artist);
  const key = norm.canonicalKey || canonicalTitleKey(track.title);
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

  // Match near-identical titles (e.g., "goyang 2 jari" vs "sandrina goyang 2 jari")
  if (keyA.length >= 5 && keyB.length >= 5 && (keyA.includes(keyB) || keyB.includes(keyA))) {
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
  for (const sh of shelves) {
    if (sh.isStudioShelf || sh.id === 'studio-builtin') {
      studioShelves.push(sh);
    } else {
      const cleanTracks = dedupeHomeTracks(sh.tracks);
      if (cleanTracks.length > 0) {
        onlineShelves.push({ ...sh, tracks: cleanTracks });
      }
    }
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
    if (recommendedTracks.length >= 10) return;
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
  // Relax artist cap only if we have fewer than 6 fresh recommendations
  if (recommendedTracks.length < 6) {
    for (const tr of rankedFresh) pushRecommended(tr, false);
  }
  // Only fall back to non-fresh catalog if online catalog is severely depleted (e.g. offline)
  if (recommendedTracks.length < 4) {
    const fallbackRanked = rankTracksByPsychology(catalogPool, cleanRecent, date);
    for (const tr of fallbackRanked) pushRecommended(tr, false);
  }

  return {
    cleanRecent,
    psychState,
    onlineShelves,
    studioShelves,
    quickPicks,
    recommendedTracks,
  };
}
