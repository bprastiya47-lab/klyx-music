/**
 * ReFourX v10.5 — Voice Search Anti-Duplicate & Official Track Ranker
 * Simpan di: src/features/v10/voiceBot/searchDeduplicator.ts
 *
 * Menangani:
 * 1. Normalisasi judul & artis kanonik (termasuk channel re-upload lirik seperti "Judul - Artis | Lirik Lagu").
 * 2. Penyaringan otomatis video kompilasi/medley (> 10 menit / "Top Songs" / "Full Album").
 * 3. Penyaringan versi DJ, remix, cover, karaoke, pop punk, versi arab, sped up, dll. (kecuali diminta user).
 * 4. Aturan ketat "1 Judul Inti = Maksimal 1 Lagu" di antrean X, dengan prioritas versi resmi artis asli.
 */

export interface DedupTrackLike {
  id?: string;
  title: string;
  artist?: string;
  channel?: string;
  duration?: number | string;
  durationSec?: number;
  isrc?: string;
  source?: string;
}

const NOISE_STRIP_REGEX =
  /\b(official\s*(music\s*)?(video|audio|lyric\s*video|visualizer|mv)|m\/v|mv|lirik(\s*lagu)?|lyrics?|hd|4k|uhd|full\s*(album|version|song|audio)?|terbaru(\s*\d{4})?|viral(\s*tiktok)?|tiktok|trending|audio\s*only|remastered(\s*\d{4})?|explicit|clean\s*version)\b/gi;

const NOISE_TEST_REGEX =
  /\b(official\s*(music\s*)?(video|audio|lyric\s*video|visualizer)|lirik(\s*lagu)?|lyrics?|viral|tiktok|terbaru)\b/i;

const COMPILATION_REGEX =
  /\b(top\s*songs?|full\s*album|kompilasi|compilation|medley|nonstop|non-stop|best\s*of|kumpulan\s*lagu|lagu\s*terbaik|all\s*songs|playlist\s*lagu|megamix)\b/i;

const REUPLOAD_CHANNEL_REGEX =
  /\b(lirik|lyric|indo\s*lirik|indolirik|boedak\s*korporat|korporat|channel|fvnky|funkot|remix|dj\b|karaoke|music\s*box|entertainment|tv\b|media|vibes|aesthetic|daily|archive|clips|shorts|covers?)\b/i;

const VARIANT_KEYWORDS: Array<{ key: string; pattern: RegExp }> = [
  { key: 'dj', pattern: /\bdj\b/i },
  { key: 'remix', pattern: /\b(remix|rmx|fvnky|funkot|breakbeat|jedag\s*jedug|bass\s*beton|bootleg|mashup)\b/i },
  { key: 'cover', pattern: /\b(cover|piano\s*cover|guitar\s*cover|fingerstyle|violin\s*cover)\b/i },
  { key: 'karaoke', pattern: /\b(karaoke|minus\s*one|no\s*vocal|instrumental)\b/i },
  { key: 'sped up', pattern: /\b(sped\s*up|speed\s*up|nightcore)\b/i },
  { key: 'slowed', pattern: /\b(slowed|reverb|8d\s*audio|8d|bass\s*boosted)\b/i },
  { key: 'live', pattern: /\b(live\s*(at|from|in|session|performance|version|concert)|fancam|konser)\b/i },
  { key: 'akustik', pattern: /\b(akustik|acoustic|unplugged)\b/i },
  { key: 'koplo', pattern: /\b(koplo|dangdut|campursari|kendang|reggae|ska)\b/i },
  { key: 'pop punk', pattern: /\b(pop\s*punk|punk\s*rock|metal\s*version|rock\s*version)\b/i },
  { key: 'arab', pattern: /\b(versi\s*arab|arabic(\s*version)?|arab(\s*version)?|sholawat\s*version)\b/i },
  { key: 'parodi', pattern: /\b(parodi|parody|reaction|tutorial|chord)\b/i },
  { key: 'lofi', pattern: /\b(lo-?fi)\b/i },
];

export function parseDurationSeconds(duration?: number | string, durationSec?: number): number {
  if (typeof durationSec === 'number' && Number.isFinite(durationSec) && durationSec > 0) {
    return durationSec > 36000 ? Math.round(durationSec / 1000) : durationSec;
  }
  if (typeof duration === 'number' && Number.isFinite(duration) && duration > 0) {
    return duration > 36000 ? Math.round(duration / 1000) : duration;
  }
  if (typeof duration === 'string') {
    const trimmed = duration.trim();
    if (/^\d+$/.test(trimmed)) {
      const n = Number(trimmed);
      return n > 36000 ? Math.round(n / 1000) : n;
    }
    const parts = trimmed.split(':').map((p) => Number(p));
    if (parts.length === 2 && parts.every((n) => Number.isFinite(n))) {
      return parts[0] * 60 + parts[1];
    }
    if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
      return parts[0] * 3600 + parts[1] * 60 + parts[2];
    }
  }
  return 0;
}

function stripVariantTokens(text: string): string {
  let out = text;
  for (const v of VARIANT_KEYWORDS) {
    out = out.replace(new RegExp(v.pattern.source, 'gi'), ' ');
  }
  return out;
}

export function normalizeTextForDedup(raw: string): string {
  let cleaned = (raw || '')
    .replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}/g, ' ')
    .replace(/\|.*$/g, ' ')
    .replace(/\b(feat\.?|ft\.?|featuring|with|x)\s+[^-|()[\]]+/gi, ' ')
    .replace(NOISE_STRIP_REGEX, ' ');

  cleaned = stripVariantTokens(cleaned);

  return cleaned
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function normalizeArtistName(raw: string): string {
  return (raw || '')
    .replace(/\s*-\s*topic$/i, '')
    .replace(/\b(official|vevo|music|records|entertainment|channel)\b/gi, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export interface CanonicalIdentity {
  canonicalTitle: string;
  canonicalArtist: string;
  titleKey: string;
  fullKey: string;
}

export function extractCanonicalIdentity(
  track: DedupTrackLike,
  hintQuery = ''
): CanonicalIdentity {
  const rawTitle = (track.title || '').trim();
  const rawArtist = (track.artist || track.channel || '').trim();
  const normChannel = normalizeArtistName(rawArtist);
  const isLikelyReuploadChannel = REUPLOAD_CHANNEL_REGEX.test(rawArtist);

  let titlePart = rawTitle;
  let artistPart = rawArtist;

  // Pisahkan pola "Judul - Artis | Lirik", "Artis - Judul", atau "Judul -Artis"
  const beforePipe = rawTitle.split('|')[0].trim();
  const dashSplit = beforePipe.split(/\s+[-–—]\s*|\s*[-–—]\s+/);

  if (dashSplit.length >= 2) {
    const leftRaw = dashSplit[0].trim();
    const rightRaw = dashSplit.slice(1).join(' ').trim();
    const leftNorm = normalizeArtistName(leftRaw);
    const rightNorm = normalizeArtistName(rightRaw);

    if (normChannel && !isLikelyReuploadChannel && leftNorm === normChannel) {
      artistPart = leftRaw;
      titlePart = rightRaw;
    } else if (normChannel && !isLikelyReuploadChannel && rightNorm === normChannel) {
      titlePart = leftRaw;
      artistPart = rightRaw;
    } else if (isLikelyReuploadChannel) {
      // Pada channel lirik/re-upload, cek apakah bagian kiri adalah artis (misal dari hintQuery)
      const qNorm = normalizeTextForDedup(hintQuery);
      if (leftNorm && qNorm.startsWith(leftNorm) && rightNorm.length > 0) {
        artistPart = leftRaw;
        titlePart = rightRaw;
      } else {
        // Pola paling umum di Indonesia: "Satu Bulan - Bernadya | Lirik Lagu"
        titlePart = leftRaw;
        artistPart = rightRaw;
      }
    } else {
      // Default standar metadata: "Artis - Judul"
      artistPart = leftRaw;
      titlePart = rightRaw;
    }
  }

  let canonicalTitle = normalizeTextForDedup(titlePart) || normalizeTextForDedup(rawTitle);
  const canonicalArtist = normalizeArtistName(artistPart);

  // Hapus nama artis yang menempel tanpa tanda hubung di akhir/awal judul (misal "satu bulan bernadya")
  if (canonicalArtist && canonicalArtist.length >= 3 && canonicalTitle !== canonicalArtist) {
    const escapedArtist = canonicalArtist.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const stripped = canonicalTitle
      .replace(new RegExp(`(^|\\s)${escapedArtist}(\\s|$)`, 'g'), ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (stripped.length >= 2) {
      canonicalTitle = stripped;
    }
  }

  const titleKey = canonicalTitle;
  const fullKey = canonicalArtist ? `${canonicalArtist}::${canonicalTitle}` : canonicalTitle;

  return { canonicalTitle, canonicalArtist, titleKey, fullKey };
}

function tokenJaccardSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const setA = new Set(a.split(' ').filter(Boolean));
  const setB = new Set(b.split(' ').filter(Boolean));
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function isSameTitleBucket(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length >= 5 && b.length >= 5 && (a.includes(b) || b.includes(a))) {
    const ratio = Math.min(a.length, b.length) / Math.max(a.length, b.length);
    if (ratio >= 0.72) return true;
  }
  return tokenJaccardSimilarity(a, b) >= 0.82;
}

function scoreTrackForVoiceSearch(
  track: DedupTrackLike,
  identity: CanonicalIdentity,
  query: string
): number {
  let score = 0;
  const rawTitle = track.title || '';
  const rawArtist = track.artist || track.channel || '';
  const artistLower = rawArtist.toLowerCase();
  const queryNorm = normalizeTextForDedup(query);
  const durationSec = parseDurationSeconds(track.duration, track.durationSec);

  // 1. Prioritas versi resmi artis / Topic / Vevo / ISRC valid
  if (artistLower.endsWith('- topic') || artistLower.includes('vevo')) score += 50;
  if (track.isrc) score += 30;
  if (
    identity.canonicalArtist &&
    !REUPLOAD_CHANNEL_REGEX.test(rawArtist) &&
    normalizeArtistName(rawArtist).includes(identity.canonicalArtist)
  ) {
    score += 35;
  }

  // 2. Penalti kuat untuk channel re-upload lirik / pihak ketiga
  if (REUPLOAD_CHANNEL_REGEX.test(rawArtist)) score -= 50;
  if (NOISE_TEST_REGEX.test(rawTitle)) score -= 22;
  if (rawTitle.includes('|')) score -= 12;

  // 3. Durasi standar single/lagu (1.5 - 6.5 menit)
  if (durationSec >= 90 && durationSec <= 390) {
    score += 20;
  } else if (durationSec > 390 && durationSec <= 600) {
    score += 5;
  } else if (durationSec > 0 && durationSec < 60) {
    score -= 25;
  }

  // 4. Relevansi langsung dengan permintaan pengguna (agar lagu yang diminta selalu #1)
  if (queryNorm) {
    if (identity.canonicalTitle && queryNorm.includes(identity.canonicalTitle)) {
      score += 40;
    } else if (identity.canonicalTitle && tokenJaccardSimilarity(identity.canonicalTitle, queryNorm) >= 0.5) {
      score += 25;
    }
    if (identity.canonicalArtist && queryNorm.includes(identity.canonicalArtist)) {
      score += 20;
    }
  }

  return score;
}

export interface DeduplicateVoiceSearchOptions<T extends DedupTrackLike> {
  /** Kueri asli dari perintah suara / curhat pengguna */
  query?: string;
  /** Maksimal jumlah lagu unik di antrean (default: 6) */
  maxResults?: number;
  /** Batas durasi maksimal dalam detik untuk menolak kompilasi/medley (default: 600 = 10 menit) */
  maxDurationSec?: number;
  /** Callback filter lagu/artis terblokir dari blockerEngine.ts */
  isBlocked?: (track: T) => boolean;
}

/**
 * Menyaring dan mengurutkan hasil pencarian suara X agar:
 * - Bebas kompilasi/medley > 10 menit & "Top Songs"
 * - Bebas versi DJ/remix/cover/karaoke/pop punk/versi arab kecuali diminta user
 * - Bebas lagu/artis terblokir
 * - Maksimal 1 lagu per judul inti, memilih versi resmi terbaik di urutan teratas
 */
export function deduplicateVoiceSearchResults<T extends DedupTrackLike>(
  tracks: T[],
  options: DeduplicateVoiceSearchOptions<T> = {}
): T[] {
  const {
    query = '',
    maxResults = 6,
    maxDurationSec = 600,
    isBlocked,
  } = options;

  const requestedVariants = new Set(
    VARIANT_KEYWORDS.filter((v) => v.pattern.test(query)).map((v) => v.key)
  );

  const buckets: Array<{
    titleKey: string;
    track: T;
    score: number;
  }> = [];

  const seenIds = new Set<string>();
  const seenIsrcs = new Set<string>();

  for (const track of tracks) {
    if (!track || !track.title) continue;
    if (isBlocked && isBlocked(track)) continue;

    if (track.id && seenIds.has(track.id)) continue;
    if (track.isrc && seenIsrcs.has(track.isrc.toUpperCase())) continue;

    const combinedText = `${track.title} ${track.artist || ''} ${track.channel || ''}`;

    // 1. Tolak kompilasi / top songs / video > maxDurationSec (default 10 menit)
    const durationSec = parseDurationSeconds(track.duration, track.durationSec);
    if ((durationSec > 0 && durationSec > maxDurationSec) || COMPILATION_REGEX.test(combinedText)) {
      continue;
    }

    // 2. Tolak versi turunan (DJ, remix, cover, pop punk, arab, dll.) kecuali diminta user
    const hasUnwantedVariant = VARIANT_KEYWORDS.some(
      (v) => !requestedVariants.has(v.key) && v.pattern.test(combinedText)
    );
    if (hasUnwantedVariant) {
      continue;
    }

    const identity = extractCanonicalIdentity(track, query);
    if (!identity.titleKey) continue;

    const score = scoreTrackForVoiceSearch(track, identity, query);

    // 3. Kelompokkan ketat berdasarkan judul inti ("1 Judul Inti = Maksimal 1 Lagu")
    const existingBucket = buckets.find((b) => isSameTitleBucket(b.titleKey, identity.titleKey));

    if (!existingBucket) {
      buckets.push({ titleKey: identity.titleKey, track, score });
    } else if (score > existingBucket.score) {
      existingBucket.track = track;
      existingBucket.score = score;
      existingBucket.titleKey = identity.titleKey;
    }

    if (track.id) seenIds.add(track.id);
    if (track.isrc) seenIsrcs.add(track.isrc.toUpperCase());
  }

  return buckets
    .sort((a, b) => b.score - a.score)
    .slice(0, maxResults)
    .map((b) => b.track);
}