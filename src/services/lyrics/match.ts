/**
 * TAKT v5.1 — Pure Lyrics Query Cleaner & Candidate Scorer (R33, R34)
 *
 * Shared by both client providers and server `/api/lyrics/v2`.
 * Zero side effects, zero network calls, fully deterministic.
 */

export interface CleanedLyricsVariant {
  title: string;
  artist: string;
  tag: 'exact-clean' | 'remix-stripped' | 'artist-split' | 'title-only';
}

export interface MatchQueryInput {
  title: string;
  artist: string;
  album?: string;
  durationSec?: number;
}

export interface LrclibCandidateLike {
  id?: number;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
  instrumental?: boolean;
}

export const MIN_LYRICS_MATCH_SCORE = 42;
export const STRICT_TITLE_SIMILARITY_MIN = 0.6;

const BRACKET_NOISE_RE =
  /\s*[\(\[\{【（][^)\]}】）]*[\)\]\}】）]/g;

const UNCLOSED_TRAILING_BRACKET_NOISE_RE =
  /\s*[\(\[\{【（]\s*(?:official|video|klip|mv\b|lirik|lyrics|audio|live|hd\b|4k\b|feat\.?|ft\.?|cover|remix|rmx|full|version|versi|ost\b|prod\.?).*$/i;

const TRAILING_PIPE_BY_NOISE_RE =
  /\s*[\|•·]\s*(?:by\b|official|music|musik|video|audio|lirik|lyrics|dc\s*musik|live|remix|rmx|cover|viral|tiktok|full\s*bass|bass\s*beton|style\s*enaff|channel|vevo|topic|dj\b).*$/i;

const TRAILING_BY_REMIXER_RE =
  /\s+\bby\s+[a-z0-9._\-\s]{2,40}$/i;

const FEAT_INLINE_RE = /\s+(?:feat\.?|ft\.?|featuring|with)\s+[^-\(\[\|]+/gi;

const REMIX_PREFIX_SUFFIX_RE =
  /(?:^\s*dj\s+|\b(?:dj|remix|rmx|style\s*enaff|enaff|bass\s*beton|slowed(?:\s*\+\s*reverb)?|reverb|sped\s*up|speed\s*up|nightcore|full\s*bass|bass\s*glerr|jedag\s*jedug|jj|koplo|dangdut\s*koplo|viral\s*tiktok|tiktok\s*viral|tik\s*tok|official\s+music\s+video|official\s+lyric\s+video|official\s+video\s+klip|official\s+video|official\s+klip|official\s+mv|official\s+audio|video\s+klip|lyric\s+video|music\s+video|lirik\s+lagu|cover|live|acoustic|akustik|mashup|bootleg|edit|breakbeat|funkot|fvnky)\b)/gi;

const EMOJI_RE =
  /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{200D}]/gu;

const CHANNEL_SUFFIX_RE =
  /\s*(?:-\s*topic|official(?:\s+music)?(?:\s+video)?|music(?:\s+channel)?|vevo|records|entertainment|production|tv|channel)$/i;

/**
 * Strips diacritics, normalizes basic Latin ligatures/romanization, removes quotes/emoji,
 * and collapses whitespace into a lowercase comparable form.
 */
export function normalizeTextForMatch(input: string | null | undefined): string {
  if (!input) return '';
  return input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/œ/gi, 'oe')
    .replace(/æ/gi, 'ae')
    .replace(/ß/gi, 'ss')
    .replace(/[’‘`´'"“”«»]/g, '')
    .replace(EMOJI_RE, ' ')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function stripOuterQuotesAndEmoji(raw: string): string {
  return raw
    .replace(EMOJI_RE, ' ')
    .replace(/[“”„‟"«»]/g, ' ')
    .replace(/^\s*['’`]+|['’`]+\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanPrimaryArtist(rawArtist: string): string {
  const base = stripOuterQuotesAndEmoji(rawArtist || '')
    .replace(CHANNEL_SUFFIX_RE, '')
    .replace(/\s*[\(\[].*?[\)\]]\s*/g, ' ')
    .trim();
  if (!base) return '';
  const first = base.split(/\s*(?:,|&|\+|\/|\bx\b|\bfeat\.?\b|\bft\.?\b|\bfeaturing\b|\bwith\b|\bdan\b)\s*/i)[0];
  return (first || base).trim();
}

export function splitArtists(rawArtist: string): string[] {
  const cleaned = stripOuterQuotesAndEmoji(rawArtist || '').replace(CHANNEL_SUFFIX_RE, '').trim();
  if (!cleaned) return [];
  const parts = cleaned
    .split(/\s*(?:,|&|\+|\/|\bx\b|\bfeat\.?\b|\bft\.?\b|\bfeaturing\b|\bwith\b)\s*/i)
    .map((p) => normalizeTextForMatch(p))
    .filter((p) => p.length >= 2);
  return Array.from(new Set(parts));
}

function cleanBaseTitle(rawTitle: string): string {
  let t = stripOuterQuotesAndEmoji(rawTitle || '');
  // Repeatedly strip bracketed noise blocks `[...]` / `(...)`
  for (let i = 0; i < 4; i++) {
    const next = t.replace(BRACKET_NOISE_RE, ' ').trim();
    if (next === t) break;
    t = next;
  }
  // Strip unclosed truncated YouTube bracket noise e.g. "KARTONYONO MEDOT JANJI (Official Video Klip..."
  t = t
    .replace(UNCLOSED_TRAILING_BRACKET_NOISE_RE, '')
    .replace(TRAILING_PIPE_BY_NOISE_RE, '')
    .replace(/\s*\|\s*.*$/, '')
    .replace(TRAILING_BY_REMIXER_RE, '')
    .replace(FEAT_INLINE_RE, '')
    .replace(/\s+[-–—]\s*$/, '')
    .replace(/\s*\.{2,}$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  return t;
}

export function stripRemixWords(title: string): string {
  return title
    .replace(REMIX_PREFIX_SUFFIX_RE, ' ')
    .replace(/\s*[-–—|+]+\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const DISPLAY_TAG_NOISE_RE =
  /\s*[\(\[\{【（]\s*(?:official(?:\s+(?:music|lyric|lyrics|audio|video|mv|visualizer|hd|4k|klip))*\s*(?:video|audio|mv|klip|visualizer)?|music\s+video|lyric\s+video|lyrics?\s+video|video\s+klip|audio\s+only|full\s+audio|full\s+video|visualizer|hd|4k|uhd|hq|mv|m\/v|lirik(?:\s+lagu)?)\s*[\)\]\}】）]/gi;

const INSTRUMENTAL_TRACK_RE =
  /(?:[\(\[\-–—\|]\s*|\b)(?:instrumental|minus\s*one|backing\s*track|no\s*vocals?|vocal\s*free|karaoke\s*(?:version|ver\.?|track|instrumental)|type\s*beat|lo-?fi\s*beats?\s*(?:to\s*study|instrumental)|piano\s*solo\s*instrumental)(?:\s*[\)\]]|\b)/i;

/**
 * Cleans raw YouTube/streaming tags from display titles on Now Playing & Fullscreen Lyrics
 * (e.g., "Tulus - Hati-Hati di Jalan (Official Music Video)" -> "Hati-Hati di Jalan").
 */
export function cleanDisplayTrackTitle(rawTitle: string, rawArtist = ''): string {
  const original = (rawTitle || '').trim();
  if (!original) return '';

  let cleaned = original
    .replace(DISPLAY_TAG_NOISE_RE, ' ')
    .replace(UNCLOSED_TRAILING_BRACKET_NOISE_RE, '')
    .replace(/\s*\|\s*(?:official|music|video|audio|lirik|lyrics|vevo|topic).*$/i, '')
    .replace(/\s+[-–—]\s*(?:official\s*(?:music\s*)?(?:video|audio|mv|lyric\s*video|visualizer))$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Remove duplicate leading "Artist - " prefix when artist matches rawArtist
  const primaryArtist = cleanPrimaryArtist(rawArtist);
  if (primaryArtist) {
    const dashSplit = cleaned.split(/\s+[-–—]\s+/);
    if (dashSplit.length >= 2) {
      const leftNorm = normalizeTextForMatch(dashSplit[0]);
      const artistNorm = normalizeTextForMatch(primaryArtist);
      const rightPart = dashSplit.slice(1).join(' - ').trim();
      if (
        rightPart.length >= 2 &&
        leftNorm &&
        artistNorm &&
        (leftNorm === artistNorm || leftNorm.includes(artistNorm) || artistNorm.includes(leftNorm))
      ) {
        cleaned = rightPart;
      }
    }
  }

  return cleaned || original;
}

/**
 * Detects instrumental / karaoke / backing tracks so lyrics search & Whisper transcription
 * are skipped automatically instead of returning wrong or hallucinated lyrics.
 */
export function isLikelyInstrumentalTrack(input: {
  title: string;
  artist?: string;
  album?: string;
}): boolean {
  const combined = `${input.title || ''} ${input.album || ''}`.trim();
  if (!combined) return false;
  return INSTRUMENTAL_TRACK_RE.test(combined);
}

/**
 * Strips all DJ/remix/pipe/bracket/video noise from a raw track title and returns
 * a clean searchable title string (e.g. "DJ I WILL BE FINE - WIRO | BY FIRA RMX" -> "I WILL BE FINE").
 */
export function cleanLyricQueryTitle(rawTitle: string, rawArtist = ''): string {
  const variants = cleanTitleVariants(rawTitle, rawArtist);
  return variants[0]?.title || stripRemixWords(cleanBaseTitle(rawTitle)) || cleanBaseTitle(rawTitle);
}

/**
 * Strict word-level Jaccard similarity gate (>= 0.6 required) between a cleaned query title
 * and a candidate lyrics track title. Prevents unrelated lyrics (e.g. "Sa Su Kasih Hati")
 * from ever attaching to "I Will Be Fine".
 */
export function computeStrictTitleOverlap(
  queryTitle: string,
  candidateTitle: string
): number {
  const cleanQ = stripRemixWords(cleanBaseTitle(queryTitle)) || cleanBaseTitle(queryTitle);
  const cleanC = stripRemixWords(cleanBaseTitle(candidateTitle)) || cleanBaseTitle(candidateTitle);
  const nq = normalizeTextForMatch(cleanQ);
  const nc = normalizeTextForMatch(cleanC);
  if (!nq || !nc) return 0;
  if (nq === nc) return 1;

  const setQ = new Set(nq.split(' ').filter(Boolean));
  const setC = new Set(nc.split(' ').filter(Boolean));
  if (setQ.size === 0 || setC.size === 0) return 0;

  let inter = 0;
  for (const tok of setQ) {
    if (setC.has(tok)) inter++;
  }
  const union = setQ.size + setC.size - inter;
  return union > 0 ? inter / union : 0;
}

/**
 * R34: Builds up to 4 deterministic, stable query variants from noisy titles/artists
 * without discarding legitimate original candidates.
 */
export function cleanTitleVariants(rawTitle: string, rawArtist: string): CleanedLyricsVariant[] {
  const variants: CleanedLyricsVariant[] = [];
  const seen = new Set<string>();

  const push = (title: string, artist: string, tag: CleanedLyricsVariant['tag']) => {
    const cleanT = title.replace(/\s+/g, ' ').trim();
    const cleanA = artist.replace(/\s+/g, ' ').trim();
    if (cleanT.length < 2) return;
    const key = `${normalizeTextForMatch(cleanT)}::${normalizeTextForMatch(cleanA)}`;
    if (!key.startsWith('::') && !seen.has(key) && variants.length < 4) {
      seen.add(key);
      variants.push({ title: cleanT, artist: cleanA, tag });
    }
  };

  const baseTitle = cleanBaseTitle(rawTitle);
  const primaryArtist = cleanPrimaryArtist(rawArtist);
  const isDjPrefixed = /^\s*dj\b/i.test(baseTitle);

  // Check if title embeds "Artist - Song" or "DJ Song - Remixer"
  let embeddedArtist = '';
  let embeddedTitle = '';
  const dashSplit = baseTitle.split(/\s+[-–—]\s+/);
  if (dashSplit.length >= 2) {
    const left = dashSplit[0].trim();
    const right = dashSplit.slice(1).join(' - ').trim();
    if (left.length >= 2 && right.length >= 2) {
      const normLeft = normalizeTextForMatch(left);
      const normRight = normalizeTextForMatch(right);
      const normPrimary = normalizeTextForMatch(primaryArtist);
      const leftClean = stripRemixWords(left);
      const rightClean = stripRemixWords(right);

      if (isDjPrefixed && leftClean.length >= 2) {
        // DJ-prefixed YouTube titles follow "DJ <Song Title> - <Remixer/Producer>"
        // e.g. "DJ I WILL BE FINE - WIRO | BY FIRA RMX" -> title "I WILL BE FINE", artist "WIRO"
        embeddedTitle = leftClean;
        embeddedArtist = rightClean || cleanPrimaryArtist(right);
      } else if (
        (normPrimary && (normLeft === normPrimary || normLeft.includes(normPrimary) || normPrimary.includes(normLeft))) ||
        !normPrimary ||
        /(musik|music|official|channel|records|dj|remix|rmx|tv|entertainment|studio)/i.test(rawArtist)
      ) {
        // Heuristic: if right is a single short remixer/producer token and left is a multi-word phrase
        // while artist is a remix channel, prefer left as title unless left matches primary artist
        const leftWords = normLeft.split(' ').filter(Boolean).length;
        const rightWords = normRight.split(' ').filter(Boolean).length;
        if (
          /(dj|remix|rmx)/i.test(rawArtist) &&
          leftWords >= 3 &&
          rightWords === 1 &&
          normLeft !== normPrimary
        ) {
          embeddedTitle = leftClean || left;
          embeddedArtist = rightClean || right;
        } else {
          embeddedArtist = cleanPrimaryArtist(left);
          embeddedTitle = right;
        }
      }
    }
  }

  // Variant 1: Clean exact title + primary artist (or extracted Artist - Song)
  if (embeddedTitle && embeddedArtist) {
    const cleanEmbeddedTitle = stripRemixWords(embeddedTitle) || embeddedTitle;
    push(cleanEmbeddedTitle, embeddedArtist, 'exact-clean');
    if (isDjPrefixed) {
      push(cleanEmbeddedTitle, '', 'remix-stripped');
      push(`${cleanEmbeddedTitle} ${embeddedArtist}`.trim(), '', 'artist-split');
    } else {
      push(baseTitle, primaryArtist, 'artist-split');
    }
  } else {
    push(baseTitle, primaryArtist, 'exact-clean');
  }

  // Variant 2: Strip DJ / Remix / Slowed / Koplo / Live modifiers
  const sourceForRemixStrip = embeddedTitle || baseTitle;
  const remixStripped = stripRemixWords(sourceForRemixStrip);
  if (remixStripped.length >= 2) {
    push(remixStripped, embeddedArtist || primaryArtist, 'remix-stripped');
  }

  // Variant 3: If multiple artists exist in rawArtist, try first artist cleanly with stripped title,
  // or if embeddedArtist differs from primaryArtist try primaryArtist
  if (embeddedTitle && primaryArtist && normalizeTextForMatch(primaryArtist) !== normalizeTextForMatch(embeddedArtist)) {
    push(embeddedTitle, primaryArtist, 'artist-split');
  }

  // Variant 4: Title-only rescue (crucial when uploader channel != actual singer)
  push(remixStripped.length >= 2 ? remixStripped : sourceForRemixStrip, '', 'title-only');
  if (variants.length < 4 && baseTitle !== remixStripped) {
    push(baseTitle, '', 'title-only');
  }

  return variants.slice(0, 4);
}

function tokenSimilarity(a: string, b: string): number {
  const na = normalizeTextForMatch(a);
  const nb = normalizeTextForMatch(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;

  const setA = new Set(na.split(' ').filter(Boolean));
  const setB = new Set(nb.split(' ').filter(Boolean));
  if (setA.size === 0 || setB.size === 0) return 0;

  let inter = 0;
  for (const t of setA) {
    if (setB.has(t)) inter++;
  }
  const jaccard = inter / (setA.size + setB.size - inter);

  // Dice coefficient on bigrams for minor spelling / spacing differences
  const bigrams = (s: string) => {
    const out: string[] = [];
    const compact = s.replace(/\s+/g, '');
    for (let i = 0; i < compact.length - 1; i++) out.push(compact.slice(i, i + 2));
    return out;
  };
  const bgA = bigrams(na);
  const bgB = bigrams(nb);
  let dice = 0;
  if (bgA.length > 0 && bgB.length > 0) {
    const counts = new Map<string, number>();
    for (const g of bgA) counts.set(g, (counts.get(g) || 0) + 1);
    let hits = 0;
    for (const g of bgB) {
      const c = counts.get(g) || 0;
      if (c > 0) {
        hits++;
        counts.set(g, c - 1);
      }
    }
    dice = (2 * hits) / (bgA.length + bgB.length);
  }

  // Containment boost when one clean title contains the other cleanly
  const contains = na.includes(nb) || nb.includes(na) ? 0.85 : 0;
  return Math.max(jaccard, dice, contains * Math.min(na.length, nb.length) / Math.max(na.length, nb.length));
}

function artistSimilarity(queryArtist: string, candidateArtist: string): number {
  const qNorm = normalizeTextForMatch(queryArtist);
  const cNorm = normalizeTextForMatch(candidateArtist);
  if (!qNorm || !cNorm) return 0;
  if (qNorm === cNorm) return 1;

  const qParts = splitArtists(queryArtist);
  const cParts = splitArtists(candidateArtist);
  let best = tokenSimilarity(qNorm, cNorm);

  for (const qp of qParts) {
    for (const cp of cParts) {
      if (qp === cp) return 0.96;
      const sim = tokenSimilarity(qp, cp);
      if (sim > best) best = sim;
    }
  }
  return best;
}

/**
 * R33: Scores a lyrics candidate against title, artist (supporting multi-artist),
 * optional album, duration delta (±3s sweet spot), and syncedLyrics preference.
 */
export function scoreCandidate(
  query: MatchQueryInput,
  candidate: LrclibCandidateLike
): number {
  const hasSynced = Boolean(candidate.syncedLyrics && candidate.syncedLyrics.trim().length >= 16);
  const hasPlain = Boolean(candidate.plainLyrics && candidate.plainLyrics.trim().length >= 16);
  if (!hasSynced && !hasPlain && !candidate.instrumental) return -100;

  const cleanedVariants = cleanTitleVariants(query.title, query.artist);
  const primaryCleanedTitle = cleanedVariants[0]?.title || stripRemixWords(cleanBaseTitle(query.title)) || cleanBaseTitle(query.title);
  const qTitleClean = stripRemixWords(cleanBaseTitle(query.title)) || cleanBaseTitle(query.title);
  const cTitleClean = cleanBaseTitle(candidate.trackName || '');

  // Strict Title Similarity Gate (>= 0.6 Jaccard word overlap):
  // Never attach unrelated lyrics (e.g. "Sa Su Kasih Hati") to "I Will Be Fine".
  const strictOverlap = Math.max(
    computeStrictTitleOverlap(primaryCleanedTitle, cTitleClean),
    computeStrictTitleOverlap(qTitleClean, cTitleClean)
  );
  if (strictOverlap < STRICT_TITLE_SIMILARITY_MIN) {
    return -100;
  }

  const titleSim = Math.max(
    strictOverlap,
    tokenSimilarity(primaryCleanedTitle, cTitleClean),
    tokenSimilarity(qTitleClean, stripRemixWords(cTitleClean) || cTitleClean)
  );

  let score = titleSim * 48;

  const qArtistTrim = (query.artist || '').trim();
  const cArtistTrim = (candidate.artistName || '').trim();
  if (qArtistTrim && cArtistTrim) {
    const aSim = artistSimilarity(qArtistTrim, cArtistTrim);
    score += aSim * 30;
    if (aSim < 0.15) score -= 12;
  } else if (!qArtistTrim) {
    // Title-only rescue query: rely more on title + duration, slight neutral offset
    score += 4;
  }

  // Album bonus
  if (query.album && candidate.albumName) {
    const albSim = tokenSimilarity(query.album, candidate.albumName);
    if (albSim >= 0.7) score += 6;
  }

  // Duration closeness (±4s sweet-spot bonus, strong penalty for > 30s mismatch)
  if (
    typeof query.durationSec === 'number' &&
    query.durationSec > 10 &&
    typeof candidate.duration === 'number' &&
    candidate.duration > 10
  ) {
    const diff = Math.abs(candidate.duration - query.durationSec);
    if (diff <= 4) score += 22;
    else if (diff <= 8) score += 14;
    else if (diff <= 15) score += 5;
    else if (diff <= 30) score -= 4;
    else score -= 24;
  }

  // Prefer synced lyrics over plain lyrics
  if (hasSynced) score += 18;
  else if (hasPlain) score += 6;
  else if (candidate.instrumental) score += 2;

  return Math.round(score * 10) / 10;
}

export interface ScoredCandidate<T extends LrclibCandidateLike> {
  candidate: T;
  score: number;
}

/**
 * Picks the highest-scoring candidate above MIN_LYRICS_MATCH_SCORE with a stable tie-breaker:
 * 1) higher score, 2) has syncedLyrics, 3) smaller duration delta, 4) smaller numeric id.
 */
export function pickBestLrclibCandidate<T extends LrclibCandidateLike>(
  query: MatchQueryInput,
  candidates: readonly T[],
  minScore = MIN_LYRICS_MATCH_SCORE
): ScoredCandidate<T> | null {
  const scored = candidates
    .map((candidate) => ({ candidate, score: scoreCandidate(query, candidate) }))
    .filter((item) => item.score >= minScore);

  if (scored.length === 0) return null;

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const aSync = a.candidate.syncedLyrics ? 1 : 0;
    const bSync = b.candidate.syncedLyrics ? 1 : 0;
    if (bSync !== aSync) return bSync - aSync;
    if (typeof query.durationSec === 'number' && query.durationSec > 0) {
      const aDiff = Math.abs((a.candidate.duration ?? 9999) - query.durationSec);
      const bDiff = Math.abs((b.candidate.duration ?? 9999) - query.durationSec);
      if (aDiff !== bDiff) return aDiff - bDiff;
    }
    return (a.candidate.id ?? Number.MAX_SAFE_INTEGER) - (b.candidate.id ?? Number.MAX_SAFE_INTEGER);
  });

  return scored[0];
}
