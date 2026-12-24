import type { Track } from '../types/music';

const PREVIEW_URL_PATTERNS: readonly RegExp[] = [
  /cdns-preview-[a-z0-9-]+\.dzcdn\.net/i,
  /\.dzcdn\.net\/stream\/c-/i,
  /\.dzcdn\.net\/preview/i,
  /audio-ssl\.itunes\.apple\.com/i,
  /\.mzstatic\.com\/.*(?:aac|m4a|preview)/i,
  /p\.scdn\.co\/mp3-preview/i,
  /[?&]preview=(?:1|true)\b/i,
];

const ALBUM_OR_EDITION_ARTIST_NOISE_RE =
  /^(?:various artists?|soundtrack|original soundtrack|ost|compilation|deluxe(?: edition)?|remaster(?:ed)?|single|ep|unknown artist|artis)$/i;

/**
 * Detects whether a stream URL is a 29–30 second catalog preview (Deezer, iTunes, Spotify preview)
 * rather than a full-length audio stream.
 */
export function isPreviewOnlyStreamUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  return PREVIEW_URL_PATTERNS.some((re) => re.test(trimmed));
}

/**
 * Returns true if the track only carries a 30-second catalog preview (or metadata stub)
 * and MUST resolve a full-length stream before playing.
 */
export function isTrackPreviewOnly(
  track: Pick<Track, 'isPreviewOnly' | 'streamUrl' | 'source' | 'videoId'>
): boolean {
  if (!track) return false;
  if (track.isPreviewOnly === true) return true;
  if (isPreviewOnlyStreamUrl(track.streamUrl)) return true;
  if ((track.source === 'deezer' || track.source === 'itunes') && !track.videoId) {
    return true;
  }
  return false;
}

/**
 * Sanitizes artist metadata so album titles (e.g. "MARKERS AND SUCH") or generic labels
 * never pollute the real artist field on Artist Profile or player views.
 */
export function sanitizeRealArtistName(
  rawArtist?: string | null,
  album?: string | null,
  fallbackArtist?: string | null
): string {
  const cleanCandidate = String(rawArtist || '')
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/\s*VEVO$/i, '')
    .replace(/\s*Official(?:\s+Channel|\s+Music)?$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const cleanAlbum = String(album || '').replace(/\s+/g, ' ').trim();
  const cleanFallback = String(fallbackArtist || '').replace(/\s+/g, ' ').trim();

  if (!cleanCandidate) {
    return cleanFallback || 'Unknown Artist';
  }

  const lowerCand = cleanCandidate.toLowerCase();
  const lowerAlbum = cleanAlbum.toLowerCase();
  const isAllCapsMultiWord =
    cleanCandidate.length >= 10 &&
    cleanCandidate === cleanCandidate.toUpperCase() &&
    /\s/.test(cleanCandidate) &&
    /[A-Z]/.test(cleanCandidate);

  if (
    cleanFallback &&
    ((lowerAlbum && lowerCand === lowerAlbum) ||
      ALBUM_OR_EDITION_ARTIST_NOISE_RE.test(cleanCandidate) ||
      (isAllCapsMultiWord && lowerCand !== cleanFallback.toLowerCase()))
  ) {
    return cleanFallback;
  }

  return cleanCandidate;
}

/**
 * Builds a clean search query `"<trackTitle> <realArtistName>"` for full-length stream resolution,
 * stripping noisy video tags and avoiding album-name pollution.
 */
export function buildCleanFullStreamQuery(
  title: string,
  artist: string,
  album?: string
): string {
  const cleanTitle = String(title || '')
    .replace(
      /\s*[\(\[](?:official[^)\]]*|music\s*video[^)\]]*|lyric[^)\]]*|lirik[^)\]]*|audio[^)\]]*|mv|m\/v|hd|4k|hq|visualizer[^)\]]*|remaster(?:ed)?[^)\]]*|single\s*version[^)\]]*)[\)\]]/gi,
      ''
    )
    .replace(/\s+/g, ' ')
    .trim();

  const realArtist = sanitizeRealArtistName(artist, album);
  const titleLower = cleanTitle.toLowerCase();
  const artistLower = realArtist.toLowerCase();

  if (!realArtist || artistLower === 'unknown artist' || titleLower.includes(artistLower)) {
    return cleanTitle || String(title || '').trim();
  }
  return `${cleanTitle} ${realArtist}`.trim();
}
