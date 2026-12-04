import type { SearchFilterMode, Track } from '../types/music';

export type TrackLanguageProfile =
  | 'id'
  | 'western'
  | 'kpop'
  | 'jpop'
  | 'dangdut'
  | 'phonk'
  | 'lofi'
  | 'global';

export type StrictVibeProfile =
  | 'dj-jawa'
  | 'dj-remix'
  | 'indo-sad'
  | 'indo-pop'
  | 'en-sad'
  | 'en-pop'
  | 'en-rock'
  | 'en-hiphop'
  | 'dangdut'
  | 'phonk'
  | 'kpop'
  | 'jpop'
  | 'lofi';

export interface NormalizedTrackIdentity {
  cleanTitle: string;
  cleanArtist: string;
  canonicalKey: string;
}

/**
 * TAKT Music Psychology Engine v5.4:
 * Combines Russell's Circumplex Model of Affect (Valence x Arousal),
 * Seed Normalization, Language/Genre DNA, & Circadian Adaptation.
 */
export interface PsychoacousticProfile {
  valence: number; // -1.0 (Melancholic/Reflective) to +1.0 (Uplifting/Euphoric)
  arousal: number; // -1.0 (Calm/Ambient) to +1.0 (High-Energy/Driving)
  estimatedBpm: number;
  quadrantLabel: string;
  moodDescriptor: string;
  recommendedFilter: SearchFilterMode;
  similarQuery: string;
  languageProfile: TrackLanguageProfile;
  vibeProfile: StrictVibeProfile;
  cleanTitle: string;
  cleanArtist: string;
}

export interface CircadianPhase {
  id: 'morning' | 'daytime' | 'evening' | 'nocturnal';
  label: string;
  subtitle: string;
  targetValence: number;
  targetArousal: number;
  targetBpmRange: string;
  neutralDiscoveryQuery: string;
  recommendedFilter: SearchFilterMode;
}

const YOUTUBE_NOISE_BRACKETS =
  /\s*[\(\[](?:official(?:\s+music)?\s+video|official\s+audio|official\s+lyric(?:s)?(?:\s+video)?|official\s+mv|music\s+video|lyric(?:s)?\s+video|lirik(?:\s+lagu)?|video\s+lirik|mv|m\/v|4k\s*hd|hd\s*4k|hd|4k|uhd|audio|sped\s*up|slowed(?:\s*\+?\s*reverb)?|reverb|cover(?:\s+by[^\)\]]*)?|live(?:\s+performance|\s+session)?|acoustic(?:\s+version)?|karaoke|instrumental|remix|dj\s+remix|full\s+version|feat\.?[^\)\]]*|ft\.?[^\)\]]*)[\)\]]/gi;

const CHANNEL_SUFFIX_REGEX =
  /\s*[-–—|•]?\s*(official(?:\s+music)?(?:\s+channel)?|music\s+channel|vevo|topic|records|entertainment|tv|channel|production|musik\s+official|official\s+account)$/i;

const TRAILING_NOISE_WORDS =
  /\b(official\s+music\s+video|official\s+video|official\s+audio|official\s+mv|official\s+lyric(?:s)?|lyric(?:s)?\s+video|lirik\s+lagu|video\s+lirik|music\s+video|sped\s*up|slowed\s*\+?\s*reverb|slowed|hd\s*4k|4k\s*hd|4k|hd|mv)\b/gi;

export function cleanArtistName(rawArtist: string): string {
  return (rawArtist || '')
    .replace(/\s*-\s*topic$/i, '')
    .replace(CHANNEL_SUFFIX_REGEX, '')
    .replace(/\s*\(official\)/gi, '')
    .split(/[,&]|feat\.|ft\.|×/i)[0]
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Strips YouTube noise (Official Video, MV, Lyrics, HD, 4K, Sped Up, Slowed, Cover, channel suffixes)
 * and splits `"Artist - Title"` or `"Artist - Title - Channel Official"` cleanly.
 */
export function normalizeTrackMetadata(rawTitle: string, rawArtist: string): NormalizedTrackIdentity {
  let working = (rawTitle || '')
    .replace(YOUTUBE_NOISE_BRACKETS, ' ')
    .replace(/\s*[\|•]\s*.*$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  let artist = cleanArtistName(rawArtist || '');
  let title = working;

  // Split "Artist - Title" or "LYODRA - Pesan Terakhir - Mario G. Klau Official"
  const dashParts = working
    .split(/\s+[-–—]\s+/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (dashParts.length >= 3) {
    const p0 = dashParts[0];
    const p1 = dashParts[1];
    const p2 = dashParts.slice(2).join(' - ');
    const p2LooksLikeNoiseOrChannel =
      /(official|channel|musik|music|cover|live|lyric|lirik|audio|video|mv|acoustic|akustik|remix|dj|karaoke|records|tv|studio|composer|cipt\.?)/i.test(
        p2
      ) ||
      (artist.length > 0 && p2.toLowerCase().includes(artist.toLowerCase().slice(0, 6)));

    if (p2LooksLikeNoiseOrChannel || p1.length >= 2) {
      artist = cleanArtistName(p0) || artist;
      title = p1;
    }
  } else if (dashParts.length === 2) {
    const [left, right] = dashParts;
    const rightIsNoise =
      /^(official|official\s+video|official\s+audio|official\s+mv|lyrics?|lirik|mv|audio|cover|live|hd|4k)$/i.test(
        right
      );
    if (rightIsNoise) {
      title = left;
    } else {
      artist = cleanArtistName(left) || artist;
      title = right;
    }
  }

  title = title
    .replace(YOUTUBE_NOISE_BRACKETS, ' ')
    .replace(TRAILING_NOISE_WORDS, ' ')
    .replace(/\(\s*\)|\[\s*\]/g, ' ')
    .replace(/\s*(?:feat\.?|ft\.?)\s+[^-–—\(\[]+$/i, '')
    .replace(/\s*[-–—:]\s*$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!title) {
    title = (rawTitle || '').trim();
  }

  artist = artist
    .replace(/\b(official|music|channel|vevo|topic)\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  const canonicalKey = canonicalTitleKey(title);
  return {
    cleanTitle: title,
    cleanArtist: artist || cleanArtistName(rawArtist || ''),
    canonicalKey,
  };
}

/**
 * Produces a strict canonical key for duplicate song detection across Cover/Remix/Sped Up/Slowed/Live/Lyrics uploads.
 */
export function canonicalTitleKey(rawTitle: string): string {
  return (rawTitle || '')
    .toLowerCase()
    .replace(YOUTUBE_NOISE_BRACKETS, ' ')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(
      /\b(official|video|music|audio|lyric|lyrics|lirik|mv|hd|4k|live|cover|remix|sped\s*up|slowed|reverb|nightcore|acoustic|akustik|unplugged|karaoke|instrumental|version|versi|edit|dj|tik\s*tok|viral|full|lagu|terbaru|20\d\d)\b/g,
      ' '
    )
    .replace(/[^a-z0-9\u00c0-\u024f\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const DJ_REMIX_REGEX =
  /(\bdj\b|\brmx\b|remix|slow\s*bass|full\s*bass|jedag\s*jedug|breakbeat|funkot|viral\s*tik\s*tok|tik\s*tok\s*viral|dj\s*slow|bass\s*glerr|horeg)/i;

const JAWA_TERMS_REGEX =
  /\b(jawa|negoro|angin|tresno|ati|kangen|loro|klebus|rungkad|rasah|ambyar|ngawi|kartonyono|bojo|wes|kowe|cidro|mendung|udan|sewu|lintang|cundamani|kalih\s*welasku|dumes|nemen|sanes|wong|opo|ora|iso)\b/i;

const DANGDUT_REGEX =
  /(dangdut|koplo|orkes|campursari|denny\s*caknan|happy\s*asmara|yeni\s*inka|guyon\s*waton|om\s*adella|pallapa|ndarboy|aftershine|gilga|niken\s*salindry|difarina)/i;

const INDO_SAD_ARTISTS_REGEX =
  /(lyodra|bernadya|mahalini|fabio\s*asher|nadin\s*amizah|tulus|tiara\s*andini|keisya\s*levronka|hindia|feast|sal\s*priadi|juicy\s*luicy|ziva\s*magnolya|anggi\s*marito|andmesh|virgoun|budi\s*doremi|fiersa\s*besari|mario\s*g\.?\s*klau|nyoman\s*paul|rony\s*parulian|nabila\s*taqiyyah|raisa|rossa|judika|cakra\s*khan)/i;

const INDO_SAD_KEYWORDS_REGEX =
  /(ballad|galau|sedih|patah\s*hati|luka|terakhir|pergi|rindu|sial|menyesal|tak\s*segampang|bertaut|evaluasi|hati-hati\s*di\s*jalan|komang|usai|sisa\s*rasa|melawan\s*restu|satu\s*bulan|untungnya|sepihak|bertahan|bukan\s*untukku|aku\s*yang\s*salah|hampa|kecewa|hilang|kenangan|sendiri)/i;

const INDO_GENERAL_REGEX =
  /(indonesia|pop\s*indo|lagu\s*indo|sheila\s*on\s*7|dewa\s*19|noah|peterpan|maliq|rizky\s*febian|pamungkas|ungu|armada|st12|kangen\s*band|fourtwnty|payung\s*teduh|reality\s*club|afgan|salma\s*salsabil|yovie|arsy\s*widianto|cinta|hatiku|kekasih|senja|malam\s*ini|pulang|bahagia|sempurna)/i;

const EN_SAD_ARTISTS_REGEX =
  /(billie\s*eilish|joji|adele|olivia\s*rodrigo|sam\s*smith|conan\s*gray|cigarettes\s*after\s*sex|lord\s*huron|lana\s*del\s*rey|mitski|phoebe\s*bridgers|lewis\s*capaldi|sasha\s*alex\s*sloan|gracie\s*abrams|laufey|frank\s*ocean|d4vd|wave\s*to\s*earth)/i;

const EN_SAD_KEYWORDS_REGEX =
  /(sad|heartbreak|lonely|cry|glimpse\s*of\s*us|birds\s*of\s*a\s*feather|acoustic\s*ballad|broken|tears|miss\s*you|hurt|depressed|melancholy|ballad|slow\s*dance|all\s*too\s*well|drivers\s*license|vampire|someone\s*like\s*you)/i;

/**
 * Strict Vibe + Language + Sub-Genre Classifier (v6.0 Hotfix Final).
 * Locks every song to its exact vibe so Auto-Radio never mixes incompatible genres/languages.
 */
export function detectStrictVibeProfile(track: Track): StrictVibeProfile {
  const hay = `${track.title} ${track.artist} ${track.genre || ''} ${track.album || ''}`.toLowerCase();

  if (/(phonk|drift\s*phonk|brazilian\s*funk|funk\s*mandel|montagem|kordhell|interworld)/.test(hay)) {
    return 'phonk';
  }
  if (DJ_REMIX_REGEX.test(hay)) {
    return JAWA_TERMS_REGEX.test(hay) ? 'dj-jawa' : 'dj-remix';
  }
  if (DANGDUT_REGEX.test(hay)) {
    return 'dangdut';
  }
  if (/[\uac00-\ud7af]/.test(hay) || /(k-?pop|bts|blackpink|newjeans|aespa|twice|stray\s*kids|seventeen|ive\b|le\s*sserafim|iu\b|jungkook|exo\b|nct\b|ost\s*korea|korean)/.test(hay)) {
    return 'kpop';
  }
  if (/[\u3040-\u30ff\u4e00-\u9fff]/.test(hay) || /(j-?pop|city\s*pop|anime|yoasobi|ado\b|fujii\s*kaze|vaundy|kenshi\s*yonezu|radwimps|aimyon|official\s*hige\s*dandism)/.test(hay)) {
    return 'jpop';
  }
  if (/(lofi|lo-fi|chillhop|study\s*beats|deep\s*focus|ambient\s*sleep|piano\s*relaxing|instrumental\s*beats)/.test(hay)) {
    return 'lofi';
  }
  if (INDO_SAD_ARTISTS_REGEX.test(hay) || (INDO_GENERAL_REGEX.test(hay) && INDO_SAD_KEYWORDS_REGEX.test(hay)) || INDO_SAD_KEYWORDS_REGEX.test(hay)) {
    // Disambiguate English "ballad" keyword when no Indonesian signal exists
    const hasIndoSignal = INDO_SAD_ARTISTS_REGEX.test(hay) || INDO_GENERAL_REGEX.test(hay) || /(galau|sedih|patah\s*hati|luka|terakhir|pergi|rindu|sial|menyesal|tak\s*segampang|bertaut|evaluasi|hati-hati|komang|usai|sisa\s*rasa|melawan\s*restu|satu\s*bulan|untungnya|sepihak|bertahan|bukan\s*untukku|aku\s*yang\s*salah|hampa|kecewa|kenangan|sendiri)/i.test(hay);
    if (hasIndoSignal) return 'indo-sad';
  }
  if (INDO_GENERAL_REGEX.test(hay) || JAWA_TERMS_REGEX.test(hay)) {
    return 'indo-pop';
  }
  if (EN_SAD_ARTISTS_REGEX.test(hay) || EN_SAD_KEYWORDS_REGEX.test(hay)) {
    return 'en-sad';
  }
  if (/(rock|metal|punk|grunge|alternative\s*rock|indie\s*rock|linkin\s*park|arctic\s*monkeys|radiohead|nirvana|queen\b|coldplay|green\s*day|bring\s*me\s*the\s*horizon)/.test(hay)) {
    return 'en-rock';
  }
  if (/(hip\s*hop|rap\b|trap\b|drill\b|kendrick|drake\b|travis\s*scott|kanye|eminem|21\s*savage|metro\s*boomin|sza\b|r&b|\brnb\b)/.test(hay)) {
    return 'en-hiphop';
  }
  return 'en-pop';
}

export function isStrictVibeCompatible(
  seedVibe: StrictVibeProfile,
  candidateVibe: StrictVibeProfile
): boolean {
  if (seedVibe === candidateVibe) return true;
  if (seedVibe === 'dj-jawa' && candidateVibe === 'dj-remix') return true;
  if (seedVibe === 'dj-remix' && candidateVibe === 'dj-jawa') return true;
  if (seedVibe === 'indo-pop' && candidateVibe === 'indo-sad') return true;
  if (seedVibe === 'en-pop' && candidateVibe === 'en-sad') return true;
  return false;
}

export function detectTrackLanguageProfile(track: Track): TrackLanguageProfile {
  const vibe = detectStrictVibeProfile(track);
  if (vibe === 'dangdut') return 'dangdut';
  if (vibe === 'kpop') return 'kpop';
  if (vibe === 'jpop') return 'jpop';
  if (vibe === 'phonk') return 'phonk';
  if (vibe === 'lofi') return 'lofi';
  if (vibe === 'indo-sad' || vibe === 'indo-pop' || vibe === 'dj-jawa' || vibe === 'dj-remix') {
    return 'id';
  }
  return 'western';
}

export function getCircadianPhase(date = new Date()): CircadianPhase {
  const hour = date.getHours();

  if (hour >= 5 && hour < 11) {
    return {
      id: 'morning',
      label: 'Ritme Pagi · Energi Bertahap',
      subtitle: 'Valensi cerah dengan tempo moderat untuk membangun fokus harian',
      targetValence: 0.45,
      targetArousal: 0.25,
      targetBpmRange: '98–118 BPM',
      neutralDiscoveryQuery: 'uplifting indie acoustic morning chill global',
      recommendedFilter: 'official',
    };
  }

  if (hour >= 11 && hour < 17) {
    return {
      id: 'daytime',
      label: 'Aliran Siang · Fokus & Ritme',
      subtitle: 'Keseimbangan tempo stabil dan energi produktif lintas genre dunia',
      targetValence: 0.3,
      targetArousal: 0.52,
      targetBpmRange: '108–126 BPM',
      neutralDiscoveryQuery: 'deep focus electronic groove global hits',
      recommendedFilter: 'trending',
    };
  }

  if (hour >= 17 && hour < 22) {
    return {
      id: 'evening',
      label: 'Senja & Transisi · Hangat & Organik',
      subtitle: 'Penurunan intensitas bertahap dengan tekstur akustik dan synth hangat',
      targetValence: 0.15,
      targetArousal: -0.15,
      targetBpmRange: '84–106 BPM',
      neutralDiscoveryQuery: 'warm indie soul acoustic sunset session',
      recommendedFilter: 'acoustic',
    };
  }

  return {
    id: 'nocturnal',
    label: 'Ruang Malam · Ambient & Tenang',
    subtitle: 'Arousal rendah, reverb luas, dan ketukan presisi untuk relaksasi malam',
    targetValence: -0.05,
    targetArousal: -0.58,
    targetBpmRange: '66–88 BPM',
    neutralDiscoveryQuery: 'nocturnal ambient slowed reverb lofi chill',
    recommendedFilter: 'instrumental',
  };
}

function hashNormalized(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (Math.abs(h) % 1000) / 1000;
}

/**
 * Infers a Circumplex Model profile (Valence x Arousal + BPM + Language/Genre DNA) from track semantics.
 */
export function analyzeTrackPsychology(track: Track): PsychoacousticProfile {
  const norm = normalizeTrackMetadata(track.title, track.artist);
  const vibeProfile = detectStrictVibeProfile(track);
  const languageProfile = detectTrackLanguageProfile(track);
  const hay = `${norm.cleanTitle} ${norm.cleanArtist} ${track.genre} ${track.album || ''}`.toLowerCase();
  const seed = hashNormalized(track.id);

  let valence = (seed - 0.5) * 0.3;
  let arousal = ((seed * 7.3) % 1 - 0.5) * 0.3;
  let bpm = track.bpm || Math.round(92 + seed * 30);
  let filter: SearchFilterMode = 'all';

  if (languageProfile === 'phonk' || /(house|club|edm|techno|trance|drum|bass|remix|dance|synthwave|phonk|hyper)/.test(hay)) {
    arousal += 0.62;
    valence += 0.2;
    bpm = track.bpm || Math.round(122 + seed * 16);
    filter = 'remix';
  } else if (/(slowed|reverb|ambient|sleep|night|dream|rain|ethereal|drift|midnight)/.test(hay)) {
    arousal -= 0.62;
    valence -= 0.14;
    bpm = track.bpm || Math.round(68 + seed * 16);
    filter = 'remix';
  } else if (languageProfile === 'lofi' || /(lofi|lo-fi|instrumental|study|focus|beats|piano|jazz|chillhop|minimal)/.test(hay)) {
    arousal -= 0.4;
    valence += 0.1;
    bpm = track.bpm || Math.round(74 + seed * 16);
    filter = 'instrumental';
  } else if (/(galau|ballad|sedih|pesan terakhir|sial|bertaut|menyesal|tak segampang|rindu|pergi|heartbreak|sad|melancholy)/.test(hay)) {
    arousal -= 0.34;
    valence -= 0.42;
    bpm = track.bpm || Math.round(72 + seed * 18);
    filter = 'official';
  } else if (/(acoustic|unplugged|live|session|folk|stripped|guitar)/.test(hay)) {
    arousal -= 0.22;
    valence += 0.08;
    bpm = track.bpm || Math.round(80 + seed * 22);
    filter = 'acoustic';
  } else if (/(indie|alternative|shoegaze|post-punk|art|wave)/.test(hay)) {
    arousal += 0.1;
    valence -= 0.05;
    bpm = track.bpm || Math.round(96 + seed * 22);
    filter = 'official';
  } else if (/(rock|metal|punk|rap|hip hop|trap|funk)/.test(hay)) {
    arousal += 0.48;
    valence += 0.05;
    bpm = track.bpm || Math.round(112 + seed * 26);
    filter = 'trending';
  } else if (languageProfile === 'dangdut') {
    arousal += 0.36;
    valence += 0.24;
    bpm = track.bpm || Math.round(114 + seed * 16);
    filter = 'all';
  }

  valence = Math.max(-1, Math.min(1, valence));
  arousal = Math.max(-1, Math.min(1, arousal));

  let quadrantLabel: string;
  let moodDescriptor: string;
  let moodKeywords: string;

  if (valence >= 0 && arousal >= 0) {
    quadrantLabel = 'Energik & Cerah';
    moodDescriptor = 'Arousal tinggi · Valensi positif';
    moodKeywords = bpm >= 118 ? 'energetic electronic house synthwave' : 'uplifting pop indie groove';
  } else if (valence >= 0 && arousal < 0) {
    quadrantLabel = 'Hangat & Tenang';
    moodDescriptor = 'Arousal rendah · Valensi nyaman';
    moodKeywords = filter === 'acoustic' ? 'warm acoustic unplugged live session' : 'warm chill lofi ambient beats';
  } else if (valence < 0 && arousal >= 0) {
    quadrantLabel = 'Intens & Dinamis';
    moodDescriptor = 'Arousal tinggi · Tekstur ekspresif';
    moodKeywords = 'dark electronic alternative driving rhythm';
  } else {
    quadrantLabel = 'Atmosferik & Reflektif';
    moodDescriptor = 'Arousal rendah · Ruang sunyi';
    moodKeywords =
      languageProfile === 'id'
        ? 'pop indonesia galau ballad hits'
        : 'atmospheric ballad emotional indie pop';
  }

  const similarQuery =
    track.source === 'studio'
      ? `${moodKeywords} instrumental`
      : `${norm.cleanArtist} ${moodKeywords}`.trim();

  return {
    valence,
    arousal,
    estimatedBpm: bpm,
    quadrantLabel,
    moodDescriptor,
    recommendedFilter: filter,
    similarQuery,
    languageProfile,
    vibeProfile,
    cleanTitle: norm.cleanTitle,
    cleanArtist: norm.cleanArtist,
  };
}

/**
 * Computes a listener's behavioral Circumplex centroid purely from their own listening history,
 * smoothly blended with the current Circadian phase.
 */
export function computeListenerCircumplexState(
  recentlyPlayed: Track[],
  date = new Date()
): {
  phase: CircadianPhase;
  blendedValence: number;
  blendedArousal: number;
  preferredBpm: number;
  adaptationLabel: string;
  isPersonalized: boolean;
} {
  const phase = getCircadianPhase(date);

  if (recentlyPlayed.length === 0) {
    const defaultBpm =
      phase.id === 'nocturnal' ? 78 : phase.id === 'evening' ? 94 : phase.id === 'morning' ? 108 : 118;
    return {
      phase,
      blendedValence: phase.targetValence,
      blendedArousal: phase.targetArousal,
      preferredBpm: defaultBpm,
      adaptationLabel: 'Adaptasi Sirkadian Global (Netral)',
      isPersonalized: false,
    };
  }

  const sample = recentlyPlayed.slice(0, 8).map(analyzeTrackPsychology);
  const avgValence = sample.reduce((s, p) => s + p.valence, 0) / sample.length;
  const avgArousal = sample.reduce((s, p) => s + p.arousal, 0) / sample.length;
  const avgBpm = Math.round(sample.reduce((s, p) => s + p.estimatedBpm, 0) / sample.length);

  const blendedValence = avgValence * 0.65 + phase.targetValence * 0.35;
  const blendedArousal = avgArousal * 0.65 + phase.targetArousal * 0.35;

  return {
    phase,
    blendedValence,
    blendedArousal,
    preferredBpm: avgBpm,
    adaptationLabel: `Circumplex · Pola Dengar Anda (${recentlyPlayed.length} trek)`,
    isPersonalized: true,
  };
}

/**
 * Ranks a global pool of tracks by closeness to the listener's Circadian x Circumplex target.
 */
export function rankTracksByPsychology(
  tracks: Track[],
  recentlyPlayed: Track[],
  date = new Date()
): Track[] {
  const state = computeListenerCircumplexState(recentlyPlayed, date);
  const recentIds = new Set(recentlyPlayed.slice(0, 3).map((t) => t.id));

  return [...tracks].sort((a, b) => {
    const pa = analyzeTrackPsychology(a);
    const pb = analyzeTrackPsychology(b);

    const distA =
      Math.hypot(pa.valence - state.blendedValence, pa.arousal - state.blendedArousal) +
      (recentIds.has(a.id) ? 0.35 : 0);
    const distB =
      Math.hypot(pb.valence - state.blendedValence, pb.arousal - state.blendedArousal) +
      (recentIds.has(b.id) ? 0.35 : 0);

    return distA - distB;
  });
}
