export type TrackVariantBadge = 'Resmi' | 'Cover' | 'Remix' | 'Live' | 'Unggahan';

const REMIX_REGEX =
  /\b(remix|rmx|dj\b|koplo|jedag\s*jedug|slowed|reverb|sped\s*up|nightcore|mashup|bootleg|edit|mix|breakbeat|funkot|house\s*mix)\b/i;
const COVER_REGEX =
  /\b(cover|acoustic\s*cover|akustik\s*cover|fingerstyle|piano\s*cover|guitar\s*cover|karaoke|instrumental\s*cover)\b/i;
const LIVE_REGEX =
  /\b(live\b|live\s*session|live\s*performance|concert|konser|unplugged|tiny\s*desk|colors\s*show|festival)\b/i;
const OFFICIAL_REGEX =
  /\b(official\s*(music\s*)?video|official\s*audio|official\s*lyric|official\s*mv|vevo)\b|\s-\s*topic$/i;

/**
 * Classifies a track into a transparent Indonesian UI badge without filtering
 * out unofficial uploads (covers, remixes, DJ, koplo, live recordings).
 */
export function classifyTrackBadge(title: string, artistOrChannel = ''): TrackVariantBadge {
  const combined = `${title} ${artistOrChannel}`.trim();
  if (REMIX_REGEX.test(combined)) return 'Remix';
  if (COVER_REGEX.test(combined)) return 'Cover';
  if (LIVE_REGEX.test(combined)) return 'Live';
  if (OFFICIAL_REGEX.test(title) || OFFICIAL_REGEX.test(artistOrChannel)) return 'Resmi';
  return 'Unggahan';
}

/**
 * Generates expanded search queries when initial results are sparse,
 * specifically surfacing DJ/remix/koplo/cover/live variants.
 */
export function buildExpandedVariantQueries(query: string): string[] {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const lower = trimmed.toLowerCase();
  const candidates = [
    trimmed,
    lower.includes('remix') || lower.includes('dj') ? null : `${trimmed} remix`,
    lower.includes('cover') ? null : `${trimmed} cover`,
    lower.includes('koplo') ? null : `${trimmed} koplo`,
    lower.includes('live') ? null : `${trimmed} live`,
  ].filter((q): q is string => Boolean(q));
  return Array.from(new Set(candidates));
}
