/**
 * ReFourX v13 — Voice Search Phonetic Correction, Anti-Duplicate & Official Track Ranker
 *
 * Menangani:
 * 1. Kamus koreksi fonetik & fuzzy matching untuk nama artis/lagu yang sering salah transkripsi STT.
 * 2. Normalisasi judul & artis kanonik (termasuk channel re-upload lirik seperti "Judul - Artis | Lirik Lagu").
 * 3. Penyaringan otomatis video kompilasi/medley (> 10 menit / "Top Songs" / "Full Album").
 * 4. Penyaringan versi DJ, remix, cover, karaoke, pop punk, versi arab, sped up, dll. (kecuali diminta user).
 * 5. Aturan ketat "1 Judul Inti = Maksimal 1 Lagu" di antrean Leo, dengan prioritas versi resmi artis asli.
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

export interface PhoneticCorrectionRule {
  pattern: RegExp;
  replacement: string;
  label: string;
}

/**
 * Curated phonetic correction dictionary for common Indonesian & English STT mis-transcriptions.
 */
export const PHONETIC_VOICE_CORRECTIONS: readonly PhoneticCorrectionRule[] = [
  // Indonesian artists frequently mangled by Google STT id-ID
  { pattern: /\b(?:bernadia+|bernadiya|bernadiah|bernadyaa)\b/gi, replacement: 'Bernadya', label: 'Bernadya' },
  { pattern: /\b(?:liodra+|leodra|lyodraa|liodrah)\b/gi, replacement: 'Lyodra', label: 'Lyodra' },
  { pattern: /\b(?:mahalin|mahalini\s+raharja|mahaleni)\b/gi, replacement: 'Mahalini', label: 'Mahalini' },
  { pattern: /\b(?:tiara\s+andhini|tiara\s+andiny)\b/gi, replacement: 'Tiara Andini', label: 'Tiara Andini' },
  { pattern: /\b(?:sela\s+on\s+seven|seila\s+on\s+seven|sheila\s+on\s+seven|sheila\s+on\s+tujuh|sila\s+on\s+7)\b/gi, replacement: 'Sheila On 7', label: 'Sheila On 7' },
  { pattern: /\b(?:dewa\s+sembilan\s+belas|dewa\s+1\s*9)\b/gi, replacement: 'Dewa 19', label: 'Dewa 19' },
  { pattern: /\b(?:jusi\s+lusi|jusi\s+luisi|juicy\s+lucy|juisi\s+luisi)\b/gi, replacement: 'Juicy Luicy', label: 'Juicy Luicy' },
  { pattern: /\b(?:for\s+revens|for\s+refen|four\s+revenge)\b/gi, replacement: 'for Revenge', label: 'for Revenge' },
  { pattern: /\b(?:deni\s+caknan|deny\s+caknan|denny\s+caknam)\b/gi, replacement: 'Denny Caknan', label: 'Denny Caknan' },
  { pattern: /\b(?:firsa\s+besari|viersa\s+besari|fiersa\s+besar)\b/gi, replacement: 'Fiersa Besari', label: 'Fiersa Besari' },
  { pattern: /\b(?:riski\s+febian|rizki\s+febian|rizky\s+febiyan)\b/gi, replacement: 'Rizky Febian', label: 'Rizky Febian' },
  { pattern: /\b(?:nadin\s+amiza|nadine\s+amizah|nadin\s+amizaa)\b/gi, replacement: 'Nadin Amizah', label: 'Nadin Amizah' },
  { pattern: /\b(?:sal\s+priyadi|salpriadi)\b/gi, replacement: 'Sal Priadi', label: 'Sal Priadi' },
  { pattern: /\b(?:hindya|hindiaa)\b/gi, replacement: 'Hindia', label: 'Hindia' },
  { pattern: /\b(?:ndarboy\s+geng|ndar\s+boy\s+genk)\b/gi, replacement: 'Ndarboy Genk', label: 'Ndarboy Genk' },
  { pattern: /\b(?:guyonwaton)\b/gi, replacement: 'Guyon Waton', label: 'Guyon Waton' },
  { pattern: /\b(?:tullus|tuluus)\b/gi, replacement: 'Tulus', label: 'Tulus' },
  { pattern: /\b(?:raisa\s+andriana|raisha)\b/gi, replacement: 'Raisa', label: 'Raisa' },
  { pattern: /\b(?:afgan\s+syahreza|afghan)\b/gi, replacement: 'Afgan', label: 'Afgan' },
  { pattern: /\b(?:kunto\s+ajie)\b/gi, replacement: 'Kunto Aji', label: 'Kunto Aji' },
  { pattern: /\b(?:feast|dot\s+feast)\b/gi, replacement: '.Feast', label: '.Feast' },
  // Global artists frequently mangled by Indonesian STT
  { pattern: /\b(?:yo\s+asobi|yowasobi|yuasobi)\b/gi, replacement: 'YOASOBI', label: 'YOASOBI' },
  { pattern: /\b(?:de\s+wiken|the\s+weekend|the\s+wikend)\b/gi, replacement: 'The Weeknd', label: 'The Weeknd' },
  { pattern: /\b(?:bili\s+eilish|bili\s+ailis|billy\s+eilish|billi\s+eilish)\b/gi, replacement: 'Billie Eilish', label: 'Billie Eilish' },
  { pattern: /\b(?:tailor\s+swif|telor\s+swif|tailor\s+swift|taylor\s+swif)\b/gi, replacement: 'Taylor Swift', label: 'Taylor Swift' },
  { pattern: /\b(?:bruno\s+mas|bruno\s+marz)\b/gi, replacement: 'Bruno Mars', label: 'Bruno Mars' },
  { pattern: /\b(?:kolplei|cold\s+play|kol\s+pley)\b/gi, replacement: 'Coldplay', label: 'Coldplay' },
  { pattern: /\b(?:lingkin\s+pak|lincoln\s+park|linkin\s+pak)\b/gi, replacement: 'Linkin Park', label: 'Linkin Park' },
  { pattern: /\b(?:marun\s+faif|marun\s+lima|maroon\s+five)\b/gi, replacement: 'Maroon 5', label: 'Maroon 5' },
  { pattern: /\b(?:ariana\s+grandi|ariana\s+grandey)\b/gi, replacement: 'Ariana Grande', label: 'Ariana Grande' },
  { pattern: /\b(?:olivia\s+rodrigo|olifia\s+rodrigo)\b/gi, replacement: 'Olivia Rodrigo', label: 'Olivia Rodrigo' },
  { pattern: /\b(?:ed\s+seren|ed\s+siran|et\s+sheeran)\b/gi, replacement: 'Ed Sheeran', label: 'Ed Sheeran' },
  { pattern: /\b(?:siza)\b/gi, replacement: 'SZA', label: 'SZA' },
  { pattern: /\b(?:blakping|blekping|black\s+pink)\b/gi, replacement: 'BLACKPINK', label: 'BLACKPINK' },
  { pattern: /\b(?:new\s+jins|nyu\s+jins)\b/gi, replacement: 'NewJeans', label: 'NewJeans' },
  // Frequently mis-transcribed hit titles
  { pattern: /\b(?:kartoyono\s+medot\s+janji|kartonyono\s+medok\s+janji)\b/gi, replacement: 'Kartonyono Medot Janji', label: 'Kartonyono Medot Janji' },
  { pattern: /\b(?:dai\s+wit\s+a\s+smail|die\s+with\s+smile)\b/gi, replacement: 'Die With A Smile', label: 'Die With A Smile' },
  { pattern: /\b(?:blinding\s+lait|blending\s+lights)\b/gi, replacement: 'Blinding Lights', label: 'Blinding Lights' },
  { pattern: /\b(?:berd\s+of\s+a\s+feder|bird\s+of\s+a\s+feather)\b/gi, replacement: 'Birds Of A Feather', label: 'Birds Of A Feather' },
  { pattern: /\b(?:komank|komang\s+raim)\b/gi, replacement: 'Komang', label: 'Komang' },
  { pattern: /\b(?:siyal)\b/gi, replacement: 'Sial', label: 'Sial' },
];

export const KNOWN_VOICE_CATALOG_TERMS: readonly string[] = [
  'Bernadya',
  'Lyodra',
  'Mahalini',
  'Tiara Andini',
  'Sheila On 7',
  'Dewa 19',
  'Juicy Luicy',
  'for Revenge',
  'Denny Caknan',
  'Fiersa Besari',
  'Rizky Febian',
  'Nadin Amizah',
  'Sal Priadi',
  'Hindia',
  'Ndarboy Genk',
  'Guyon Waton',
  'Tulus',
  'Pamungkas',
  'YOASOBI',
  'The Weeknd',
  'Billie Eilish',
  'Taylor Swift',
  'Bruno Mars',
  'Coldplay',
  'Linkin Park',
  'Maroon 5',
  'Ed Sheeran',
  'BLACKPINK',
  'NewJeans',
  'Kartonyono Medot Janji',
  'Pesan Terakhir',
  'Satu Bulan',
  'Die With A Smile',
  'Blinding Lights',
  'Birds Of A Feather',
];

function computeLevenshteinRatio(a: string, b: string): number {
  const s1 = a.toLowerCase().trim();
  const s2 = b.toLowerCase().trim();
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;
  const m = s1.length;
  const n = s2.length;
  const prev = new Uint16Array(n + 1);
  const curr = new Uint16Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const ca = s1.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ca === s2.charCodeAt(j - 1) ? 0 : 1;
      const del = prev[j] + 1;
      const ins = curr[j - 1] + 1;
      const sub = prev[j - 1] + cost;
      curr[j] = del < ins ? (del < sub ? del : sub) : ins < sub ? ins : sub;
    }
    prev.set(curr);
  }
  return Math.max(0, 1 - prev[n] / Math.max(m, n));
}

export function fuzzyMatchKnownVoiceTerm(
  phrase: string,
  minSimilarity = 0.84
): { matched: string; similarity: number } | null {
  const clean = (phrase || '').trim();
  if (clean.length < 4) return null;
  let best: { matched: string; similarity: number } | null = null;
  for (const term of KNOWN_VOICE_CATALOG_TERMS) {
    if (Math.abs(term.length - clean.length) > 4) continue;
    const sim = computeLevenshteinRatio(clean, term);
    if (sim >= minSimilarity && (!best || sim > best.similarity)) {
      best = { matched: term, similarity: sim };
    }
  }
  return best;
}

export interface VoiceQueryCorrectionResult {
  original: string;
  corrected: string;
  changed: boolean;
  appliedRules: string[];
}

/**
 * Applies phonetic voice-STT correction rules and conservative fuzzy n-gram matching
 * so mis-transcribed artist/song names (e.g. "bernadia", "jusi lusi", "tailor swif")
 * resolve cleanly to canonical catalog queries.
 */
export function correctVoiceSearchQuery(rawQuery: string): VoiceQueryCorrectionResult {
  const original = (rawQuery || '').replace(/\s+/g, ' ').trim();
  if (!original) {
    return { original: '', corrected: '', changed: false, appliedRules: [] };
  }

  let working = original;
  const appliedRules: string[] = [];

  for (const rule of PHONETIC_VOICE_CORRECTIONS) {
    const next = working.replace(rule.pattern, rule.replacement);
    if (next !== working) {
      working = next;
      if (!appliedRules.includes(rule.label)) {
        appliedRules.push(rule.label);
      }
    }
  }

  // Fuzzy single-token and 2-token window correction for remaining close typos (>= 0.84 similarity)
  const tokens = working.split(' ').filter(Boolean);
  let i = 0;
  const rebuilt: string[] = [];
  while (i < tokens.length) {
    let replaced = false;
    if (i + 1 < tokens.length) {
      const pair = `${tokens[i]} ${tokens[i + 1]}`;
      const fuzzyPair = fuzzyMatchKnownVoiceTerm(pair, 0.84);
      if (fuzzyPair && fuzzyPair.matched.toLowerCase() !== pair.toLowerCase()) {
        rebuilt.push(fuzzyPair.matched);
        if (!appliedRules.includes(fuzzyPair.matched)) {
          appliedRules.push(fuzzyPair.matched);
        }
        i += 2;
        replaced = true;
      }
    }
    if (!replaced) {
      const single = tokens[i];
      const fuzzySingle =
        single.length >= 5 ? fuzzyMatchKnownVoiceTerm(single, 0.84) : null;
      if (
        fuzzySingle &&
        !fuzzySingle.matched.includes(' ') &&
        fuzzySingle.matched.toLowerCase() !== single.toLowerCase()
      ) {
        rebuilt.push(fuzzySingle.matched);
        if (!appliedRules.includes(fuzzySingle.matched)) {
          appliedRules.push(fuzzySingle.matched);
        }
      } else {
        rebuilt.push(single);
      }
      i += 1;
    }
  }

  const corrected = rebuilt.join(' ').replace(/\s+/g, ' ').trim();
  return {
    original,
    corrected,
    changed: corrected.toLowerCase() !== original.toLowerCase(),
    appliedRules,
  };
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
      const qNorm = normalizeTextForDedup(hintQuery);
      if (leftNorm && qNorm.startsWith(leftNorm) && rightNorm.length > 0) {
        artistPart = leftRaw;
        titlePart = rightRaw;
      } else {
        titlePart = leftRaw;
        artistPart = rightRaw;
      }
    } else {
      artistPart = leftRaw;
      titlePart = rightRaw;
    }
  }

  let canonicalTitle = normalizeTextForDedup(titlePart) || normalizeTextForDedup(rawTitle);
  const canonicalArtist = normalizeArtistName(artistPart);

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
  const correctedQuery = correctVoiceSearchQuery(query).corrected;
  const queryNorm = normalizeTextForDedup(correctedQuery);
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

  // 4. Relevansi langsung dengan permintaan pengguna (termasuk fuzzy match setelah koreksi fonetik)
  if (queryNorm) {
    if (identity.canonicalTitle && queryNorm.includes(identity.canonicalTitle)) {
      score += 40;
    } else if (identity.canonicalTitle && tokenJaccardSimilarity(identity.canonicalTitle, queryNorm) >= 0.5) {
      score += 25;
    } else if (
      identity.canonicalTitle &&
      computeLevenshteinRatio(identity.canonicalTitle, queryNorm) >= 0.78
    ) {
      score += 20;
    }
    if (identity.canonicalArtist && queryNorm.includes(identity.canonicalArtist)) {
      score += 20;
    } else if (
      identity.canonicalArtist &&
      computeLevenshteinRatio(identity.canonicalArtist, queryNorm) >= 0.8
    ) {
      score += 15;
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
 * Menyaring dan mengurutkan hasil pencarian suara Leo agar:
 * - Koreksi fonetik otomatis membantu skor relevansi artis/lagu resmi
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

  const normalizedQuery = correctVoiceSearchQuery(query).corrected || query;

  const requestedVariants = new Set(
    VARIANT_KEYWORDS.filter((v) => v.pattern.test(normalizedQuery)).map((v) => v.key)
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

    const identity = extractCanonicalIdentity(track, normalizedQuery);
    if (!identity.titleKey) continue;

    const score = scoreTrackForVoiceSearch(track, identity, normalizedQuery);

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