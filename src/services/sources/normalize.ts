import type { SearchFilterMode, Track, TrackBadge } from '../../types/music';

const NOISE_WORDS_RE =
  /\b(official|music|video|audio|lyric|lyrics|lirik|mv|hd|4k|full|topic|vevo|visualizer|clip|hq|version|ver|song|lagu|terbaru|vietsub|engsub|indosub|sub\s*indo|bass|jedag|jedug|slowed|reverb|fyp|viral|tiktok|remastered)\b/gi;

const VERSION_TAG_EXTRACT_RE = /\b(remix|koplo|acoustic|akustik|live)\b/gi;

const BRACKET_NOISE_RE = /[\(\[\{]([^\)\]\}]*)[\)\]\}]/g;

const INLINE_NOISE_PHRASES_RE =
  /\b(official\s+music\s+video|official\s+lyric\s+video|official\s+video|official\s+audio|lyric\s+video|lyrics?\s*\+\s*vietsub|vietsub|full\s+bass|jedag\s+jedug|slowed\s*[\+&]?\s*reverb|sped\s*up|hd\s+audio|4k\s+uhd)\b/gi;

/**
 * Strips noisy YouTube/TikTok suffixes (`[Official Video]`, `(Full Bass)`, `Jedag Jedug`,
 * `Slowed + Reverb`, `Lyrics + Vietsub`) while preserving meaningful version tags
 * (`Remix`, `Koplo`, `Acoustic`, `Live`) and all Unicode scripts (Hangul, Kanji, Arabic, Cyrillic).
 */
export function stripNoiseSuffixes(rawTitle: string): string {
  const normalized = (rawTitle || '').normalize('NFC');
  const preservedTags = new Set<string>();

  const withoutBrackets = normalized.replace(BRACKET_NOISE_RE, (_match, inner: string) => {
    const tagMatches = inner.match(VERSION_TAG_EXTRACT_RE);
    if (tagMatches) {
      for (const tag of tagMatches) {
        const lower = tag.toLowerCase();
        preservedTags.add(lower === 'akustik' ? 'acoustic' : lower);
      }
    }
    return ' ';
  });

  let cleaned = withoutBrackets
    .replace(INLINE_NOISE_PHRASES_RE, ' ')
    .replace(/[\u300c\u300d\u300e\u300f]/g, ' ')
    .replace(/\s*[-–—|]+\s*$/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  for (const tag of preservedTags) {
    if (!new RegExp(`\\b${tag}\\b`, 'i').test(cleaned)) {
      cleaned = `${cleaned} ${tag}`.trim();
    }
  }

  return cleaned;
}

const PROVIDER_PRIORITY_MAP: Record<string, number> = {
  spotify: 105,
  'youtube-api': 100,
  'invidious-browser': 92,
  'piped-browser': 90,
  'yt-page': 84,
  'piped-server': 80,
  'invidious-server': 78,
  audius: 72,
  jamendo: 68,
  archive: 62,
  deezer: 40,
  itunes: 38,
  studio: 10,
};

export function getProviderPriority(providerId?: string, source?: Track['source']): number {
  if (providerId && PROVIDER_PRIORITY_MAP[providerId] !== undefined) {
    return PROVIDER_PRIORITY_MAP[providerId];
  }
  if (source === 'spotify') return 105;
  if (source === 'youtube') return 82;
  if (source === 'audius') return 72;
  if (source === 'jamendo') return 68;
  if (source === 'archive') return 62;
  if (source === 'deezer') return 40;
  if (source === 'itunes') return 38;
  return 10;
}

/**
 * Normalizes title + artist into a unicode-safe deduplication key
 * (preserves Latin, CJK/Kanji/Kana, Hangul, Arabic, Devanagari, Cyrillic, combining marks).
 */
export function normalizeTrackKey(title: string, artist: string): string {
  const strippedTitle = stripNoiseSuffixes(title || '');
  const cleanTitle = strippedTitle
    .normalize('NFC')
    .toLowerCase()
    .replace(NOISE_WORDS_RE, ' ')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const cleanArtist = (artist || '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/\s*-\s*topic$/i, '')
    .replace(NOISE_WORDS_RE, ' ')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 3)
    .join(' ');

  // Fallback to raw unicode letters if aggressive noise stripping emptied the title
  const safeTitle =
    cleanTitle ||
    (title || '')
      .normalize('NFC')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  return `${safeTitle}::${cleanArtist}`.slice(0, 80);
}

/**
 * Classifies a track into an honest user-facing badge without ever hiding unofficial uploads.
 */
export function classifyTrackBadge(
  title: string,
  artist: string,
  channelName?: string
): TrackBadge {
  const combined = `${title} ${artist} ${channelName || ''}`.toLowerCase();
  const titleLower = (title || '').toLowerCase();

  if (/\b(remix|mashup|bootleg|slowed|reverb|nightcore|sped\s*up|dj\s|club\s*mix|edit\b|vip\s*mix)\b/i.test(titleLower)) {
    return 'remix';
  }
  if (/\b(cover|covered\s+by|rendition|piano\s+cover|guitar\s+cover|violin\s+cover)\b/i.test(titleLower)) {
    return 'cover';
  }
  if (/\b(live|concert|konser|festival|unplugged|session|tiny\s+desk|stage|fancam)\b/i.test(titleLower)) {
    return 'live';
  }
  if (/\b(lirik|lyrics?|karaoke|sing\s*along|terjemahan)\b/i.test(titleLower)) {
    return 'lirik';
  }
  if (
    /\b(official|vevo|topic|records|music\s+video|official\s+audio)\b/i.test(combined) ||
    /-\s*topic$/i.test(channelName || '')
  ) {
    return 'resmi';
  }
  return 'fans';
}

/**
 * Deduplicates tracks across multiple providers:
 * 1. Exact videoId match first.
 * 2. Normalized title+artist match second (keeps distinct covers/remixes/live versions separate!).
 * Prefers full-length playable tracks over 30s metadata previews, then higher-priority providers.
 */
export function dedupeAndMergeTracks(lists: Track[][]): Track[] {
  const flat: Track[] = [];
  for (const list of lists) {
    for (const track of list) {
      if (!track || !track.id || !track.title) continue;
      flat.push({
        ...track,
        badge: track.badge || classifyTrackBadge(track.title, track.artist, track.channelName),
      });
    }
  }

  // Sort by playability (full track > preview-only), then provider priority
  flat.sort((a, b) => {
    const aFull = a.isPreviewOnly ? 0 : 1;
    const bFull = b.isPreviewOnly ? 0 : 1;
    if (aFull !== bFull) return bFull - aFull;
    return getProviderPriority(b.providerId, b.source) - getProviderPriority(a.providerId, a.source);
  });

  const byVideoId = new Map<string, Track>();
  const byNormKey = new Map<string, Track>();
  const result: Track[] = [];

  for (const track of flat) {
    if (track.videoId && byVideoId.has(track.videoId)) {
      // Enrich existing track if it lacked artwork
      const existing = byVideoId.get(track.videoId)!;
      if (!existing.artworkUrl && track.artworkUrl) existing.artworkUrl = track.artworkUrl;
      if (!existing.artworkHdUrl && track.artworkHdUrl) existing.artworkHdUrl = track.artworkHdUrl;
      continue;
    }

    // Include badge flavor in dedupe key so official + cover + remix + live of the same song all survive!
    const flavor =
      track.badge === 'remix' || track.badge === 'cover' || track.badge === 'live'
        ? track.badge
        : 'base';
    const normKey = `${normalizeTrackKey(track.title, track.artist)}::${flavor}`;

    if (normKey.length >= 4 && byNormKey.has(normKey)) {
      const existing = byNormKey.get(normKey)!;
      // If existing is a Spotify catalog entry, attach playable videoId/streamUrl from full-length match
      // so playback starts instantaneously while keeping Spotify's official title, artist, album, and square cover art!
      if (existing.source === 'spotify' && !track.isPreviewOnly) {
        if (!existing.videoId && track.videoId) {
          existing.videoId = track.videoId;
          byVideoId.set(track.videoId, existing);
        }
        if (!existing.streamUrl && track.streamUrl) {
          existing.streamUrl = track.streamUrl;
        }
      }
      // Enrich cover art / album from Spotify/Deezer/iTunes without replacing playable track
      const isSquareMetadataArt =
        (track.source === 'spotify' || track.source === 'deezer' || track.source === 'itunes') &&
        Boolean(track.artworkUrl);
      const existingIsYtThumb = Boolean(
        existing.artworkUrl && /ytimg\.com|ggpht\.com/i.test(existing.artworkUrl)
      );
      if ((!existing.artworkUrl || (existingIsYtThumb && isSquareMetadataArt)) && track.artworkUrl) {
        existing.artworkUrl = track.artworkUrl;
      }
      if (
        (!existing.artworkHdUrl || (existingIsYtThumb && isSquareMetadataArt)) &&
        track.artworkHdUrl
      ) {
        existing.artworkHdUrl = track.artworkHdUrl;
      }
      if (!existing.album && track.album) existing.album = track.album;
      continue;
    }

    if (track.videoId) byVideoId.set(track.videoId, track);
    if (normKey.length >= 4) byNormKey.set(normKey, track);
    result.push(track);
  }

  return result;
}

/**
 * Filters tracks strictly only when the user chooses a specific category chip (never filters 'all').
 */
export function filterTracksByMode(tracks: Track[], mode: SearchFilterMode): Track[] {
  if (mode === 'all' || mode === 'trending') return tracks;
  const filtered = tracks.filter((t) => {
    const badge = t.badge || classifyTrackBadge(t.title, t.artist, t.channelName);
    const hay = `${t.title} ${t.artist} ${t.genre}`.toLowerCase();
    switch (mode) {
      case 'official':
        return badge === 'resmi';
      case 'cover':
        return badge === 'cover' || /\bcover\b/i.test(hay);
      case 'remix':
        return badge === 'remix' || /\b(remix|slowed|reverb|mashup|nightcore|dj|bootleg)\b/i.test(hay);
      case 'live':
        return badge === 'live' || /\b(live|concert|konser|session)\b/i.test(hay);
      case 'acoustic':
        return /\b(acoustic|akustik|unplugged|gitar|guitar|piano)\b/i.test(hay);
      case 'lyrics':
        return badge === 'lirik' || /\b(lirik|lyrics?)\b/i.test(hay);
      case 'instrumental':
        return /\b(instrumental|karaoke|lofi|lo-fi|beats|ambient|minus\s*one)\b/i.test(hay);
      default:
        return true;
    }
  });
  // If chip filter yields at least 1 match, show filtered; otherwise return full list so UI isn't blank
  return filtered.length > 0 ? filtered : tracks;
}

/**
 * Builds secondary low-priority search queries to surface unofficial uploads (covers, remixes, lyrics, live)
 * without polluting primary query results. Works cleanly with non-Latin scripts.
 */
export function buildUnofficialQueryVariants(rawQuery: string, mode: SearchFilterMode): string[] {
  const clean = rawQuery.trim();
  if (!clean) return [];
  const lower = clean.toLowerCase();

  if (mode === 'cover') return [`${clean} cover`];
  if (mode === 'remix') return [`${clean} remix slowed`];
  if (mode === 'live') return [`${clean} live session`];
  if (mode === 'acoustic') return [`${clean} acoustic unplugged`];
  if (mode === 'lyrics') return [`${clean} lirik lyrics`];
  if (mode === 'instrumental') return [`${clean} instrumental karaoke`];

  if (mode === 'all') {
    const variants: string[] = [];
    if (!/\b(cover|remix|live|lirik|lyrics)\b/i.test(lower)) {
      variants.push(`${clean} cover`);
      variants.push(`${clean} remix`);
    }
    return variants;
  }

  return [];
}

/**
 * Generates up to 4 deterministic fallback query variations for DJ / remix / TikTok / noisy titles
 * without any single-title hardcoding (R21).
 */
export function buildFallbackQueryVariations(rawQuery: string): string[] {
  const original = (rawQuery || '').trim();
  if (!original) return [];

  const seen = new Set<string>([original.toLowerCase()]);
  const out: string[] = [];
  const push = (q: string) => {
    const clean = q.replace(/\s+/g, ' ').trim();
    const key = clean.toLowerCase();
    if (!clean || clean.length < 2 || seen.has(key) || out.length >= 4) return;
    seen.add(key);
    out.push(clean);
  };

  // 1. Strip bracketed tags, punctuation, and stray years/digits
  const depunct = original
    .replace(/[\(\[\{][^\)\]\}]*[\)\]\}]/g, ' ')
    .replace(/\b20\d{2}\b/g, ' ')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  push(depunct);

  // 2. Strip leading/standalone "DJ" / viral noise words to recover the base melody title
  const strippedDj = depunct
    .replace(/\b(dj|remix|full\s*bass|jedag\s*jedug|slowed|reverb|viral|tiktok|tik\s*tok|sound|terbaru|fyp|jj)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (strippedDj.length >= 2) {
    push(strippedDj);
    // 3. Explicit remix variant on clean base
    push(`${strippedDj} dj remix`);
    // 4. Slowed / TikTok sound variant on clean base
    push(`${strippedDj} slowed sound`);
  } else {
    push(`${depunct} remix`);
    push(`${depunct} slowed`);
  }

  return out.slice(0, 4);
}

