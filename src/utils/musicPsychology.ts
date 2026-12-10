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

export type TrackLanguageFamily =
  | 'en'
  | 'id'
  | 'jawa'
  | 'india'
  | 'kpop'
  | 'jpop'
  | 'mandopop'
  | 'arabic'
  | 'latin'
  | 'afrobeats'
  | 'thai'
  | 'vietnamese'
  | 'cyrillic'
  | 'turkish'
  | 'instrumental'
  | 'unknown';

export type SmartQueueMode = 'strict' | 'artist' | 'chill' | 'energetic';

export type TrackMoodTier = 'melancholic' | 'chill' | 'balanced' | 'upbeat' | 'intense';

export type StrictVibeProfile =
  | 'dj-jawa'
  | 'dj-remix'
  | 'indo-sad'
  | 'indo-pop'
  | 'musik-timur'
  | 'en-holiday'
  | 'en-sad'
  | 'en-pop'
  | 'en-rock'
  | 'en-hiphop'
  | 'dangdut'
  | 'dangdut-klasik'
  | 'phonk'
  | 'kpop'
  | 'jpop'
  | 'mandopop'
  | 'lofi'
  | 'bollywood'
  | 'arabic'
  | 'latin'
  | 'afrobeats'
  | 'jazz-classical'
  | 'foreign-other';

export interface TrackCategoryProfile {
  languageFamily: TrackLanguageFamily;
  vibeProfile: StrictVibeProfile;
  moodTier: TrackMoodTier;
  confidence: 'high' | 'medium' | 'low';
  languageLabel: string;
  vibeLabel: string;
  summaryLabel: string;
  isSeasonalHoliday: boolean;
}

export function getLanguageFamilyLabel(lang: TrackLanguageFamily): string {
  switch (lang) {
    case 'en':
      return 'Inggris';
    case 'id':
      return 'Indonesia';
    case 'jawa':
      return 'Jawa & Nusantara';
    case 'india':
      return 'India & Bollywood';
    case 'kpop':
      return 'Korea';
    case 'jpop':
      return 'Jepang';
    case 'mandopop':
      return 'Mandarin';
    case 'arabic':
      return 'Arab';
    case 'latin':
      return 'Latin';
    case 'afrobeats':
      return 'Afrika';
    case 'thai':
      return 'Thailand';
    case 'vietnamese':
      return 'Vietnam';
    case 'cyrillic':
      return 'Rusia / Slavia';
    case 'turkish':
      return 'Turki';
    case 'instrumental':
      return 'Instrumental';
    case 'unknown':
    default:
      return 'Global';
  }
}

export function getVibeDisplayLabel(vibe: StrictVibeProfile): string {
  switch (vibe) {
    case 'indo-sad':
      return 'Pop Galau Indonesia';
    case 'indo-pop':
      return 'Pop Indonesia';
    case 'musik-timur':
      return 'Musik Timur Modern';
    case 'en-holiday':
      return 'Holiday & Natal';
    case 'en-sad':
      return 'Sad Ballad & Melankolis';
    case 'en-pop':
      return 'Pop Inggris & Global';
    case 'en-rock':
      return 'Rock & Alternative';
    case 'en-hiphop':
      return 'Hip-Hop & R&B';
    case 'dangdut':
      return 'Pop Jawa & Koplo Modern';
    case 'dangdut-klasik':
      return 'Dangdut Klasik 80an/90an';
    case 'dj-jawa':
      return 'DJ Slow Jawa & Mengkane';
    case 'dj-remix':
      return 'DJ Remix & Breakbeat';
    case 'phonk':
      return 'Phonk & Drift';
    case 'kpop':
      return 'K-Pop';
    case 'jpop':
      return 'J-Pop & City Pop';
    case 'mandopop':
      return 'Mandopop & Cantopop';
    case 'lofi':
      return 'Lo-Fi & Chill';
    case 'bollywood':
      return 'Bollywood & India';
    case 'arabic':
      return 'Arab & Khaleeji';
    case 'latin':
      return 'Latin & Reggaeton';
    case 'afrobeats':
      return 'Afrobeats & Amapiano';
    case 'jazz-classical':
      return 'Jazz & Klasik';
    case 'foreign-other':
      return 'Internasional Khusus';
  }
}

export interface NormalizedTrackIdentity {
  cleanTitle: string;
  cleanArtist: string;
  canonicalKey: string;
}

/**
 * TAKT Music Psychology Engine v6.0:
 * Multi-axis Track Categorization (Language/Script × Genre/Sub-Genre × Mood × Seasonal)
 * + Russell's Circumplex Model of Affect (Valence x Arousal) & Strict Language Gatekeeper.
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
  languageFamily: TrackLanguageFamily;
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
  /(\bdj\b|\brmx\b|remix|mengkane|slow\s*bass|full\s*bass|bass\s*beton|style\s*enaff|jedag\s*jedug|breakbeat|funkot|fvnky|club\s*remix|viral\s*tik\s*tok|tik\s*tok\s*viral|dj\s*slow|bass\s*glerr|horeg)/i;

const JAWA_TERMS_REGEX =
  /\b(jawa|negoro|angin|tresno|nresnani|ati|kangen|loro|klebus|rungkad|rasah|ambyar|ngawi|kartonyono|bojo|wes|kowe|cidro|mendung|udan|sewu|lintang|cundamani|kalih\s*welasku|dumes|nemen|sanes|wong|opo|ora|iso)\b/i;

const DANGDUT_KLASIK_REGEX =
  /(rhoma\s*irama|mansyur\s*s\b|evie\s*tamala|elvy\s*sukaesih|meggy\s*z\b|rita\s*sugiarto|imam\s*s\.?\s*arifin|muchsin\s*alatas|a\.?\s*rafiq|hamdan\s*att|camelia\s*malik|pelaminan\s*kelabu|begadang|darah\s*muda|\bkhana\b|rembulan\s*malam|gula\s*gula|jatuh\s*bangun|kopi\s*dangdut|dangdut\s*klasik|dangdut\s*lawas)/i;

const MUSIK_TIMUR_REGEX =
  /(\bnear\b|fresly\s*nikijuluw|toton\s*caribo|justy\s*aldrin|doddie\s*latuharhary|ecko\s*show|juan\s*reza|musik\s*timur|kar\s*na\s*su\s*sayang|bale\s*pulang|rumah\s*par\s*ale|tamang\s*pung\s*kisah|pica\s*pica)/i;

const DANGDUT_REGEX =
  /(dangdut|koplo|orkes|campursari|tarling|kendang|banyuwangi|saweran|organ\s*tunggal|denny\s*caknan|happy\s*asmara|yeni\s*inka|guyon\s*waton|om\s*adella|pallapa|ndarboy|aftershine|gilga|gildcoustic|niken\s*salindry|difarina|sandrina|goyang\s*2\s*jari|goyang\s*dumang|via\s*vallen|nella\s*kharisma|ayu\s*ting\s*ting|cita\s*citata|siti\s*badriah|inul\s*daratista|cak\s*sodik|monata|ageng\s*music|sani\s*music|sasya\s*arkhisna|lala\s*widy|jihan\s*audy|vita\s*alvia|syahiba\s*saufa|masdddho|ngatmombilung|ndx\s*a\.?k\.?a\.?|ndxaka|muara\s*bintang|bintang\s*fortuna|siska\s*amanda)/i;

const INDO_SAD_ARTISTS_REGEX =
  /(lyodra|bernadya|mahalini|fabio\s*asher|nadin\s*amizah|tulus|tiara\s*andini|keisya\s*levronka|hindia|feast|sal\s*priadi|juicy\s*luicy|ziva\s*magnolya|anggi\s*marito|andmesh|virgoun|budi\s*doremi|fiersa\s*besari|mario\s*g\.?\s*klau|nyoman\s*paul|rony\s*parulian|nabila\s*taqiyyah|raisa|rossa|judika|cakra\s*khan|idgitaf|feby\s*putri|nadhif\s*basalamah|ghea\s*indrawari|anggis\s*devaki|awdella|fadhilah\s*intan|for\s*revenge|last\s*child|d'?masiv|kerispatih|samsons|geisha|naff|seventeen|repvblik|ada\s*band|padi|glenn\s*fredly|yura\s*yunita|pamungkas|ardhito\s*pramono|maudy\s*ayunda|isyana|vierra|vierratale)/i;

const INDO_SAD_KEYWORDS_REGEX =
  /(ballad|galau|sedih|patah\s*hati|luka|terluka|terakhir|pergi|rindu|sial|sialan|menyesal|sesal|tak\s*segampang|bertaut|evaluasi|hati-hati\s*di\s*jalan|komang|usai|sisa\s*rasa|melawan\s*restu|satu\s*bulan|untungnya|sepihak|bertahan|bukan\s*untukku|aku\s*yang\s*salah|hampa|kecewa|hilang|kenangan|sendiri|kesepian|menangis|air\s*mata|berpisah|perpisahan|meninggalkan|tinggalkan|pilu|pedih|perih|sakit\s*hati|terlanjur|tanpamu|kehilangan|rapuh|kandas|pupus|sendu|resah|tak\s*mungkin|tak\s*mampu|tak\s*sanggup|tak\s*lagi|tak\s*ingin\s*usai|relakan|ikhlaskan|melepasmu|selamat\s*tinggal|akhir\s*cerita|serana|duka|penjaga\s*hati|jiwa\s*yang\s*bersedih|mesin\s*waktu|semata\s*karenamu|tertawan\s*hati|rumah\s*singgah|bawa\s*dia\s*kembali|kisah\s*sempurna|cinta\s*tak\s*harus\s*memiliki)/i;

const INDO_GENERAL_REGEX =
  /(indonesia|pop\s*indo|lagu\s*indo|sheila\s*on\s*7|dewa\s*19|noah|peterpan|maliq|rizky\s*febian|ungu|armada|st12|kangen\s*band|fourtwnty|payung\s*teduh|reality\s*club|afgan|salma\s*salsabil|yovie|arsy\s*widianto|lomba\s*sihir|perunggu|nidji|cinta|hatiku|kekasih|senja|malam\s*ini|pulang|bahagia|sempurna|\baku\b|\bkamu\b|\bkita\b|\buntukmu\b|\bbersamamu\b|\bterbaik\b|\blagu\b)/i;

const EN_HOLIDAY_REGEX =
  /\b(merry\s*christmas|christmas|xmas|x-mas|santa\s*(?:claus|tell\s*me|baby)|jingle\s*bell|winter\s*wonderland|let\s*it\s*snow|sleigh\s*ride|silent\s*night|mistletoe|feliz\s*navidad|driving\s*home\s*for\s*christmas|happy\s*xmas|underneath\s*the\s*tree|last\s*christmas|white\s*christmas|blue\s*christmas|christmas\s*lights|christmas\s*tree\s*farm|wonderful\s*christmastime|rockin'?\s*around\s*the\s*christmas|all\s*i\s*want\s*for\s*christmas|have\s*yourself\s*a\s*merry|holiday\s*song|snowman\b.*\bsia|sia\b.*\bsnowman|bleachers\b.*\bchristmas|christmas\b.*\bbleachers)\b/i;

const EN_SAD_ARTISTS_REGEX =
  /(billie\s*eilish|joji|adele|olivia\s*rodrigo|sam\s*smith|conan\s*gray|cigarettes\s*after\s*sex|lord\s*huron|lana\s*del\s*rey|mitski|phoebe\s*bridgers|lewis\s*capaldi|sasha\s*alex\s*sloan|sasha\s*sloan|gracie\s*abrams|laufey|frank\s*ocean|d4vd|wave\s*to\s*earth|kodaline|james\s*arthur|dean\s*lewis|calum\s*scott|alec\s*benjamin|keshi|niki\b|clairo|beabadoobee|bon\s*iver|beach\s*house|stephen\s*sanchez|bleachers|the\s*1975|the\s*neighbourhood|sleeping\s*at\s*last|sufjan\s*stevens|hozier|noah\s*kahan|lizzy\s*mcalpine|sombr)/i;

const EN_SAD_KEYWORDS_REGEX =
  /(sad|heartbreak|lonely|cry|crying|glimpse\s*of\s*us|birds\s*of\s*a\s*feather|acoustic\s*ballad|broken|tears|miss\s*you|missing\s*you|hurt|depressed|melancholy|ballad|slow\s*dance|all\s*too\s*well|drivers\s*license|vampire|someone\s*like\s*you|someone\s*you\s*loved|when\s*i\s*was\s*your\s*man|let\s*her\s*go|fix\s*you|the\s*night\s*we\s*met|space\s*song|until\s*i\s*found\s*you|here\s*with\s*me|romantic\s*homicide|goodbye|without\s*you|let\s*you\s*go|please\s*don'?t\s*go|all\s*i\s*want|die\s*with\s*a\s*smile)/i;

/**
 * Comprehensive South Asian / Indian / Bollywood / Punjabi / Tamil / Telugu / Urdu detector.
 * Covers all South Asian Unicode scripts (Devanagari, Bengali, Gurmukhi, Gujarati, Odia, Tamil,
 * Telugu, Kannada, Malayalam, Sinhala), major Indian music labels/channels, artists, and
 * Romanized Hindi/Punjabi/Urdu vocabulary so Indian tracks NEVER fall through into `en-pop`.
 */
const INDIA_SCRIPT_REGEX = /[\u0900-\u0dff]/;

const INDIA_LABELS_AND_GENRE_REGEX =
  /\b(bollywood|tollywood|kollywood|mollywood|sandalwood|hindi|punjabi|bhojpuri|haryanvi|tamil|telugu|malayalam|kannada|marathi|gujarati|bengali|bhangra|qawwali|ghazal|bhajan|indi-?pop|desi\s*hip\s*hop|t-?series|zee\s*music(?:\s*company)?|sony\s*music\s*(?:india|south)|yrf\b|yash\s*raj|tips\s*(?:official|music|films)|saregama|speed\s*records|desi\s*music\s*factory|white\s*hill\s*music|jass\s*records|aditya\s*music|lahari\s*music|think\s*music\s*india|junglee\s*music|dharma\s*productions?|eros\s*now|times\s*music|panorama\s*music|vyrl\s*originals?|coke\s*studio\s*(?:india|pakistan|bharat|bangla)|full\s*video\s*song|lyrical\s*video\s*song|hindi\s*song|punjabi\s*song|bollywood\s*song)\b/i;

const INDIA_ARTISTS_REGEX =
  /\b(arijit\s*singh|pritam|atif\s*aslam|neha\s*kakkar|tony\s*kakkar|shreya\s*ghoshal|a\.?\s*r\.?\s*rahman|badshah|diljit\s*dosanjh|ap\s*dhillon|shubh|karan\s*aujla|sidhu\s*moose\s*wala|anuv\s*jain|jubin\s*nautiyal|darshan\s*raval|armaan\s*malik|amaal\s*mallik|vishal\s*mishra|vishal[\s-]*shekhar|sonu\s*nigam|udit\s*narayan|alka\s*yagnik|lata\s*mangeshkar|asha\s*bhosle|kishore\s*kumar|mohammed\s*rafi|kumar\s*sanu|mohit\s*chauhan|rahat\s*fateh\s*ali\s*khan|nusrat\s*fateh\s*ali\s*khan|sunidhi\s*chauhan|b\s*praak|bpraak|guru\s*randhawa|yo\s*yo\s*honey\s*singh|honey\s*singh|anirudh(?:\s*ravichander)?|sid\s*sriram|devi\s*sri\s*prasad|thaman\s*s|ilaiyaraaja|prateek\s*kuhad|tanishk\s*bagchi|mithoon|sachin[\s-]*jigar|amit\s*trivedi|sachet[\s-]*parampara|sachet\s*tandon|stebin\s*ben|tulsi\s*kumar|dhvani\s*bhanushali|asees\s*kaur|jonita\s*gandhi|palak\s*muchhal|monali\s*thakur|kanika\s*kapoor|kailash\s*kher|himesh\s*reshammiya|mika\s*singh|papon|javed\s*ali|shankar\s*mahadevan|shankar[\s-]*ehsaan[\s-]*loy|harrdy\s*sandhu|jass\s*manak|parmish\s*verma|ammy\s*virk|gippy\s*grewal|satinder\s*sartaaj|mankirt\s*aulakh|garry\s*sandhu|neha\s*bhasin|talwiinder|aditya\s*rikhari|zaeden|ritviz|hanumankind|seedhe\s*maut|mitraz|raftaar|emiway\s*bantai|mc\s*stan|s\.?p\.?\s*balasubrahmanyam|k\.?s\.?\s*chithra|shilpa\s*rao|jasleen\s*royal|rashmeet\s*kaur|raghav\s*chaitanya|ali\s*sethi|shae\s*gill|kaifi\s*khalil|asim\s*azhar|hasan\s*raheem|bilal\s*saeed|salim[\s-]*sulaiman|ajay[\s-]*atul|rochak\s*kohli|yuvan\s*shankar\s*raja|harris\s*jayaraj|santhosh\s*narayanan|rekha\s*bhardwaj|harshdeep\s*kaur|sukhwinder\s*singh|krsna|kr\$na)\b/i;

const INDIA_ROMANIZED_STRONG_REGEX =
  /\b(kesariya|tum\s*hi\s*ho|tum\s*se\s*hi|jo\s*tum\s*mere\s*ho|tera\s*hone\s*laga|tera\s*ban\s*jaunga|tera\s*fitoor|tera\s*yaar\s*hoon|apna\s*bana\s*le|raataan\s*lambiyan|raatan\s*lambiyan|heeriye|chaleya|satranga|ve\s*kamleya|pehle\s*bhi\s*main|o\s*maahi|sajni\s*re|tauba\s*tauba|aaj\s*ki\s*raat|husn|pasoori|kahani\s*suno|channa\s*mereya|agar\s*tum\s*saath|gerua|zaalima|kalank|shayad|hawayein|khairiyat|pachtaoge|bekhayali|tujhe\s*kitna|kabira|kun\s*faya\s*kun|chaiyya\s*chaiyya|sadi\s*gali|patola|kaho\s*naa\s*pyaar|kuch\s*kuch\s*hota|kal\s*ho\s*naa?\s*ho|tujh\s*mein\s*rab|dilwale|dilbar|ghungroo|malhari|zingaat|naatu\s*naatu|oo\s*antava|butta\s*bomma|vaathi\s*coming|arabic\s*kuthu|kaavaalaa|ishq\s*wala|ishq\s*sufiyana|dil\s*diyan\s*gallan|tadap\s*tadap|humdard|sunn\s*raha\s*hai|sanam\s*re|sanam\s*teri\s*kasam|soch\s*na\s*sake|jeene\s*laga\s*hoon|pee\s*loon|tu\s*jaane\s*na|phir\s*bhi\s*tumko|humsafar|baarish|khamoshiyan|dhadkan|beintehaa|deewana|deewani|bewafa|saathiya|saajna|sajna|mahiya|mahiye|sohniye|zindagi|mohabbat|pyaar|pyar|ishq|khuda|rabba|yaara|duniyaa|aankhein|aankhon|khwab|chahun|chaahun|alvida|mann\s*mera|mann\s*bharya|mere\s*rashke|mere\s*sohneya|tujhe\s*dekha|kaise\s*hua|main\s*agar\s*kahoon|o\s*bedardeya|jhoome\s*jo\s*pathaan|besharam\s*rang|lutt\s*putt\s*gaya|arjan\s*vailly|jamal\s*kudu|akhiyaan\s*gulaab|tere\s*vaaste|tu\s*hai\s*kahan|baarishein|alag\s*aasmaan|kasoor|brown\s*munde|hass\s*hass|kinni\s*kinni|jatt|mundey|kudi|laung\s*laachi|badtameez\s*dil|raabta|nadaan\s*parindey|sadda\s*haq|masakali|maula\s*mere|o\s*re\s*piya|lag\s*ja\s*gale|gulabi\s*aankhen|pehla\s*nasha|suraj\s*hua\s*maddham|bole\s*chudiyan|mitwa|tere\s*naam|ve\s*maahi|galliyan|banjaara|zaroorat|hamari\s*adhuri|muskurane|samjhawan|kaun\s*tujhe|tujhe\s*bhula\s*diya|abhi\s*mujh\s*mein|jeena\s*jeena|laal\s*ishq|deewani\s*mastani|ghoomar|khalibali|nainowale|kala\s*chashma|nashe\s*si\s*chadh|dheeme\s*dheeme|bijlee\s*bijlee|o\s*saki|kamariya|lungi\s*dance|chammak\s*challo|chikni\s*chameli|kajra\s*re|dhoom\s*machale|teri\s*mitti|sandese\s*aate|chak\s*de\s*india)\b/i;

const INDIA_ROMANIZED_TOKENS_REGEX =
  /\b(tera|tere|teri|mera|mere|meri|tum|tumhe|tumko|tujhe|tujhse|mujhe|mujhse|dil|hain|nahi|nahin|kyun|kya|mein|hum|yaar|jaan|jaana|phir|bhi|kabhi|apna|apne|apni|kuch|abhi|raat|naina|saath|hoon|karna|lagta|laga|gaya|gayi|aaya|aayi|dekha|baatein|dosti|khushi|dard|aansu|rooh|waqt|lamhe|lamha|hamesha|sirf|yeh|woh|kaise|kaisa|kaisi|kitna|kitne|kitni|bahut|thoda|zyada|chhod|rehta|rakha|sanam|piya|sajni|maahi|ratiya|jiya|channa)\b/gi;

export function isSouthAsianOrIndianTrackText(text: string): boolean {
  if (!text) return false;
  if (
    INDIA_SCRIPT_REGEX.test(text) ||
    INDIA_LABELS_AND_GENRE_REGEX.test(text) ||
    INDIA_ARTISTS_REGEX.test(text) ||
    INDIA_ROMANIZED_STRONG_REGEX.test(text)
  ) {
    return true;
  }
  const tokenMatches = text.match(INDIA_ROMANIZED_TOKENS_REGEX);
  if (tokenMatches) {
    const unique = new Set(tokenMatches.map((m) => m.toLowerCase()));
    if (unique.size >= 2) return true;
  }
  return false;
}

const ARABIC_REGEX =
  /([\u0600-\u06ff]|arabic|khaleeji|amr\s*diab|nancy\s*ajram|elissa|sherine|habibi|nari\s*nari|aman\s*aman|oud\s*music|saad\s*lamjarred|tamer\s*hosny|hussain\s*al\s*jassmi|mohamed\s*hamaki|fairuz|maher\s*zain)/i;

const LATIN_REGEX =
  /(reggaeton|latin\s*pop|musica\s*latina|bad\s*bunny|karol\s*g|shakira|maluma|j\s*balvin|feid|peso\s*pluma|rauw\s*alejandro|daddy\s*yankee|ozuna|luis\s*fonsi|despacito|bachata|salsa\s*music|cumbia|sertanejo|regueton|en\s*español)/i;

const AFROBEATS_REGEX =
  /(afrobeats|amapiano|burna\s*boy|wizkid|davido|rema\b|tems\b|asake|ayra\s*starr|ckay|tyla\b|omah\s*lay|fireboy\s*dml|joeboy|ruger\b)/i;

const KPOP_REGEX =
  /([\uac00-\ud7af]|k-?pop|bts\b|blackpink|newjeans|aespa|twice\b|stray\s*kids|seventeen|ive\b|le\s*sserafim|iu\b|jungkook|exo\b|nct\b|ost\s*korea|korean|illit|babymonster|enhypen|txt\b|ateez|itzy|red\s*velvet|bigbang|taeyeon|g-idle|\(g\)i-dle|ros[eé]\b.*apt|jisoo|jennie|lisa\b.*blackpink)/i;

const JPOP_ARTISTS_REGEX =
  /(j-?pop|city\s*pop|anime|yoasobi|ado\b|fujii\s*kaze|vaundy|kenshi\s*yonezu|radwimps|aimyon|official\s*hige\s*dandism|creepy\s*nuts|miki\s*matsubara|mariya\s*takeuchi|lisa\b.*gurenge|king\s*gnu|eve\b.*kaikai|mrs\.?\s*green\s*apple|back\s*number|utada\s*hikaru|kenshi|yuuri|one\s*ok\s*rock|babymetal|joe\s*hisaishi|ryuichi\s*sakamoto)/i;

const MANDOPOP_REGEX =
  /(mandopop|cantopop|c-?pop|chinese\s*pop|jay\s*chou|jj\s*lin|g\.e\.m\.|eason\s*chan|eric\s*chou|mayday\b|faye\s*wong|wang\s*leehom|teresa\s*teng|joker\s*xue|ronghao\s*li|douyin\s*song)/i;

const THAI_REGEX = /([\u0e00-\u0e7f]|\bt-?pop\b|thai\s*pop|luk\s*thung|gmm\s*grammy|genie\s*records)/i;
const VIETNAMESE_REGEX =
  /([\u0102\u0103\u0110\u0111\u0128\u0129\u0168\u0169\u01a0\u01a1\u01af\u01b0\u1ea0-\u1ef9]|\bv-?pop\b|nhac\s*tre|son\s*tung\s*m-?tp)/i;
const CYRILLIC_REGEX = /([\u0400-\u04ff]|russian\s*pop|miyagi\b.*andy\s*panda)/i;
const TURKISH_REGEX = /([\u011e\u011f\u0130\u0131\u015e\u015f].*\b(?:aşk|seni|benim|sevda|gece|kalbim|yalan|gözlerin)\b|turkish\s*pop|tarkan\b|sezen\s*aksu|mabel\s*matiz)/i;

const JAZZ_CLASSICAL_REGEX =
  /(smooth\s*jazz|classical\s*music|symphony|orchestra|piano\s*sonata|chopin|mozart|beethoven|debussy|vivaldi|saxophone\s*jazz|bossa\s*nova|jazz\s*quartet|ludovico\s*einaudi|yiruma|bill\s*evans|miles\s*davis|chet\s*baker)/i;

const EN_ROCK_REGEX =
  /(rock|metal|punk|grunge|alternative\s*rock|indie\s*rock|linkin\s*park|arctic\s*monkeys|radiohead|nirvana|queen\b|coldplay|green\s*day|bring\s*me\s*the\s*horizon|oasis\b|metallica|paramore|foo\s*fighters|muse\b|red\s*hot\s*chili|the\s*killers|the\s*strokes|tame\s*impala|fleetwood\s*mac|pink\s*floyd)/i;

const EN_HIPHOP_REGEX =
  /(hip\s*hop|rap\b|trap\b|drill\b|kendrick|drake\b|travis\s*scott|kanye|eminem|21\s*savage|metro\s*boomin|sza\b|r&b|\brnb\b|post\s*malone|doja\s*cat|tyler\s*the\s*creator|playboi\s*carti|future\b|lil\s*uzi|daniel\s*caesar|usher\b|chris\s*brown|alicia\s*keys|rich\s*brian)/i;

const EN_COMMON_WORDS_OR_ARTISTS_REGEX =
  /\b(the|and|you|your|love|me|my|don'?t|can'?t|won'?t|please|go|stay|night|time|heart|baby|dream|forever|always|never|with|without|like|just|want|need|know|feel|back|away|home|world|light|star|rain|summer|winter|christmas|holiday|taylor\s*swift|the\s*weeknd|bruno\s*mars|dua\s*lipa|sabrina\s*carpenter|ed\s*sheeran|harry\s*styles|ariana\s*grande|justin\s*bieber|shawn\s*mendes|charlie\s*puth|katy\s*perry|lady\s*gaga|rihanna|beyonce|beyonc[eé]|selena\s*gomez|miley\s*cyrus|lana\s*del\s*rey|wham|mariah\s*carey|michael\s*bubl[eé]|sia\b|bleachers|kelly\s*clarkson|frank\s*sinatra|brenda\s*lee|dean\s*martin|marshmello|calvin\s*harris|avicii|david\s*guetta|chainsmokers|maroon\s*5|imagine\s*dragons|onerepublic|jonas\s*brothers|charli\s*xcx|chappell\s*roan|benson\s*boone|teddy\s*swims|tate\s*mcrae|camila\s*cabello|halsey|troye\s*sivan|lorde|rex\s*orange\s*county|mac\s*demarco|wallows|men\s*i\s*trust)\b/i;

function buildTrackClassificationHaystack(track: Track): string {
  return `${track.title || ''} ${track.artist || ''} ${track.channelName || ''} ${track.genre || ''} ${track.album || ''}`.toLowerCase();
}

/**
 * Multi-Axis Track Category Classifier (Language/Script × Genre/Sub-Genre × Mood × Seasonal).
 * Never lets Indian/Bollywood, Mandopop, Thai, Vietnamese, Cyrillic, or other foreign-language
 * tracks silently fall through into English/Global Pop.
 */
export function analyzeTrackCategory(track: Track): TrackCategoryProfile {
  const hay = buildTrackClassificationHaystack(track);
  const rawCombined = `${track.title || ''} ${track.artist || ''} ${track.channelName || ''} ${track.album || ''}`;

  let vibeProfile: StrictVibeProfile = 'en-pop';
  let languageFamily: TrackLanguageFamily = 'en';
  let confidence: 'high' | 'medium' | 'low' = 'high';
  let isSeasonalHoliday = false;

  if (/(phonk|drift\s*phonk|brazilian\s*funk|funk\s*mandel|montagem|kordhell|interworld)/.test(hay)) {
    vibeProfile = 'phonk';
    languageFamily = 'instrumental';
  } else if (DJ_REMIX_REGEX.test(hay)) {
    const isJawa = JAWA_TERMS_REGEX.test(hay);
    vibeProfile = isJawa ? 'dj-jawa' : 'dj-remix';
    languageFamily = isJawa ? 'jawa' : 'id';
  } else if (DANGDUT_KLASIK_REGEX.test(hay)) {
    vibeProfile = 'dangdut-klasik';
    languageFamily = 'id';
  } else if (MUSIK_TIMUR_REGEX.test(hay)) {
    vibeProfile = 'musik-timur';
    languageFamily = 'id';
  } else if (DANGDUT_REGEX.test(hay)) {
    vibeProfile = 'dangdut';
    languageFamily = 'jawa';
  } else if (isSouthAsianOrIndianTrackText(rawCombined) || isSouthAsianOrIndianTrackText(hay)) {
    vibeProfile = 'bollywood';
    languageFamily = 'india';
  } else if (KPOP_REGEX.test(hay)) {
    vibeProfile = 'kpop';
    languageFamily = 'kpop';
  } else if (/[\u3040-\u30ff]/.test(hay) || JPOP_ARTISTS_REGEX.test(hay)) {
    vibeProfile = 'jpop';
    languageFamily = 'jpop';
  } else if (/[\u4e00-\u9fff]/.test(hay) || MANDOPOP_REGEX.test(hay)) {
    vibeProfile = 'mandopop';
    languageFamily = 'mandopop';
  } else if (ARABIC_REGEX.test(hay)) {
    vibeProfile = 'arabic';
    languageFamily = 'arabic';
  } else if (THAI_REGEX.test(rawCombined)) {
    vibeProfile = 'foreign-other';
    languageFamily = 'thai';
  } else if (VIETNAMESE_REGEX.test(rawCombined)) {
    vibeProfile = 'foreign-other';
    languageFamily = 'vietnamese';
  } else if (CYRILLIC_REGEX.test(rawCombined)) {
    vibeProfile = 'foreign-other';
    languageFamily = 'cyrillic';
  } else if (TURKISH_REGEX.test(rawCombined)) {
    vibeProfile = 'foreign-other';
    languageFamily = 'turkish';
  } else if (LATIN_REGEX.test(hay)) {
    vibeProfile = 'latin';
    languageFamily = 'latin';
  } else if (AFROBEATS_REGEX.test(hay)) {
    vibeProfile = 'afrobeats';
    languageFamily = 'afrobeats';
  } else if (/(lofi|lo-fi|chillhop|study\s*beats|deep\s*focus|ambient\s*sleep|piano\s*relaxing|instrumental\s*beats)/.test(hay)) {
    vibeProfile = 'lofi';
    languageFamily = 'instrumental';
  } else if (JAZZ_CLASSICAL_REGEX.test(hay)) {
    vibeProfile = 'jazz-classical';
    languageFamily = 'instrumental';
  } else if (EN_HOLIDAY_REGEX.test(hay)) {
    vibeProfile = 'en-holiday';
    languageFamily = 'en';
    isSeasonalHoliday = true;
  } else if (
    INDO_SAD_ARTISTS_REGEX.test(hay) ||
    (INDO_GENERAL_REGEX.test(hay) && INDO_SAD_KEYWORDS_REGEX.test(hay)) ||
    INDO_SAD_KEYWORDS_REGEX.test(hay)
  ) {
    const hasIndoSignal =
      INDO_SAD_ARTISTS_REGEX.test(hay) ||
      INDO_GENERAL_REGEX.test(hay) ||
      /(galau|sedih|patah\s*hati|luka|terluka|terakhir|pergi|rindu|sial|sialan|menyesal|sesal|tak\s*segampang|bertaut|evaluasi|hati-hati|komang|usai|sisa\s*rasa|melawan\s*restu|satu\s*bulan|untungnya|sepihak|bertahan|bukan\s*untukku|aku\s*yang\s*salah|hampa|kecewa|kenangan|sendiri|kesepian|menangis|air\s*mata|berpisah|perpisahan|meninggalkan|pilu|pedih|perih|sakit\s*hati|terlanjur|tanpamu|kehilangan|rapuh|kandas|pupus|sendu|resah|tak\s*mungkin|tak\s*mampu|tak\s*sanggup|tak\s*lagi|relakan|ikhlaskan|melepasmu|selamat\s*tinggal|akhir\s*cerita|serana|duka|penjaga\s*hati|jiwa\s*yang\s*bersedih|mesin\s*waktu|semata\s*karenamu|tertawan\s*hati|rumah\s*singgah|bawa\s*dia\s*kembali|kisah\s*sempurna|cinta\s*tak\s*harus\s*memiliki)/i.test(
        hay
      );
    if (hasIndoSignal) {
      vibeProfile = 'indo-sad';
      languageFamily = 'id';
    } else {
      vibeProfile = 'en-sad';
      languageFamily = 'en';
    }
  } else if (INDO_GENERAL_REGEX.test(hay) || JAWA_TERMS_REGEX.test(hay)) {
    vibeProfile = 'indo-pop';
    languageFamily = JAWA_TERMS_REGEX.test(hay) ? 'jawa' : 'id';
  } else if (EN_SAD_ARTISTS_REGEX.test(hay) || EN_SAD_KEYWORDS_REGEX.test(hay)) {
    vibeProfile = 'en-sad';
    languageFamily = 'en';
  } else if (EN_ROCK_REGEX.test(hay)) {
    vibeProfile = 'en-rock';
    languageFamily = 'en';
  } else if (EN_HIPHOP_REGEX.test(hay)) {
    vibeProfile = 'en-hiphop';
    languageFamily = 'en';
  } else {
    vibeProfile = 'en-pop';
    if (EN_COMMON_WORDS_OR_ARTISTS_REGEX.test(hay)) {
      languageFamily = 'en';
      confidence = 'medium';
    } else {
      languageFamily = 'unknown';
      confidence = 'low';
    }
  }

  let moodTier: TrackMoodTier = 'balanced';
  if (
    vibeProfile === 'indo-sad' ||
    vibeProfile === 'en-sad' ||
    (vibeProfile === 'en-holiday' && /(please\s*don'?t\s*go|last\s*christmas|blue\s*christmas|river|sad|lonely|miss)/i.test(hay))
  ) {
    moodTier = 'melancholic';
  } else if (
    vibeProfile === 'lofi' ||
    vibeProfile === 'jazz-classical' ||
    /(acoustic|unplugged|slowed|reverb|chill|ambient|piano)/i.test(hay)
  ) {
    moodTier = 'chill';
  } else if (
    vibeProfile === 'phonk' ||
    vibeProfile === 'dj-remix' ||
    vibeProfile === 'dj-jawa' ||
    /(metal|punk|hardstyle|drift)/i.test(hay)
  ) {
    moodTier = 'intense';
  } else if (
    vibeProfile === 'dangdut' ||
    vibeProfile === 'kpop' ||
    vibeProfile === 'latin' ||
    vibeProfile === 'afrobeats' ||
    vibeProfile === 'en-rock' ||
    vibeProfile === 'en-hiphop' ||
    vibeProfile === 'musik-timur'
  ) {
    moodTier = 'upbeat';
  }

  const languageLabel = getLanguageFamilyLabel(languageFamily);
  const vibeLabel = getVibeDisplayLabel(vibeProfile);
  const summaryLabel =
    languageFamily === 'unknown' || vibeLabel.toLowerCase().includes(languageLabel.toLowerCase())
      ? vibeLabel
      : `${languageLabel} · ${vibeLabel}`;

  return {
    languageFamily,
    vibeProfile,
    moodTier,
    confidence,
    languageLabel,
    vibeLabel,
    summaryLabel,
    isSeasonalHoliday,
  };
}

/**
 * Strict Vibe + Language + Sub-Genre Classifier (Spotify Radio-grade).
 * Locks every song to its exact vibe so Auto-Radio never mixes incompatible genres/languages
 * (e.g., never plays Bollywood/Hindi or Dangdut right after an English Holiday or Sad ballad).
 */
export function detectStrictVibeProfile(track: Track): StrictVibeProfile {
  return analyzeTrackCategory(track).vibeProfile;
}

const ISOLATED_FOREIGN_LANGUAGE_FAMILIES = new Set<TrackLanguageFamily>([
  'india',
  'kpop',
  'jpop',
  'mandopop',
  'arabic',
  'latin',
  'afrobeats',
  'thai',
  'vietnamese',
  'cyrillic',
  'turkish',
]);

export function isLanguageFamilyCompatible(
  seedLang: TrackLanguageFamily,
  candLang: TrackLanguageFamily
): boolean {
  if (seedLang === candLang) return true;

  // Hard blocker: isolated foreign languages (India/Bollywood, K-Pop, J-Pop, Mandopop,
  // Arabic, Latin, Afrobeats, Thai, Vietnamese, Cyrillic, Turkish) NEVER cross-contaminate
  // unless the active seed track itself belongs to that exact language family.
  if (
    ISOLATED_FOREIGN_LANGUAGE_FAMILIES.has(seedLang) ||
    ISOLATED_FOREIGN_LANGUAGE_FAMILIES.has(candLang)
  ) {
    return false;
  }

  // Indonesian and Javanese share the Nusantara ecosystem (further gated by strict sub-genre vibe)
  if (
    (seedLang === 'id' && candLang === 'jawa') ||
    (seedLang === 'jawa' && candLang === 'id')
  ) {
    return true;
  }

  // Unknown Latin-script tracks may pass ONLY for unknown or English seeds if vibe matches,
  // and NEVER if they carry any foreign signal (already filtered above).
  if (seedLang === 'en' && candLang === 'unknown') return true;
  if (seedLang === 'unknown' && candLang === 'en') return true;

  return false;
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
  if (seedVibe === 'en-holiday' && (candidateVibe === 'en-sad' || candidateVibe === 'en-pop')) return true;
  return false;
}

/**
 * Full Smart Queue Compatibility Gatekeeper supporting all 4 Queue Panel quick modes:
 * - `strict`: Strict language + genre + mood lock (default)
 * - `artist`: Same artist or close sibling within the exact same language family
 * - `chill`: Same language family, shifted toward calm / melancholic / acoustic vibes
 * - `energetic`: Same language family, shifted toward upbeat / rhythmic vibes
 */
export function isSmartQueueCandidateCompatible(
  seed: Track,
  candidate: Track,
  mode: SmartQueueMode = 'strict'
): boolean {
  const seedCat = analyzeTrackCategory(seed);
  const candCat = analyzeTrackCategory(candidate);

  // 1. Always enforce the Hard Foreign-Language Gatekeeper across ALL modes
  if (!isLanguageFamilyCompatible(seedCat.languageFamily, candCat.languageFamily)) {
    return false;
  }

  // Never allow unidentified foreign-other into non-foreign seeds
  if (candCat.vibeProfile === 'foreign-other' && seedCat.vibeProfile !== 'foreign-other') {
    return false;
  }

  // In strict mode, enforce exact vibe/era/sub-genre compatibility
  if (mode === 'strict') {
    // For English holiday/sad seeds, reject low-confidence unknown-language candidates
    // so obscure non-English Romanized uploads cannot slip past the gate.
    if (
      (seedCat.vibeProfile === 'en-holiday' || seedCat.vibeProfile === 'en-sad') &&
      candCat.languageFamily === 'unknown'
    ) {
      return false;
    }
    return isStrictVibeCompatible(seedCat.vibeProfile, candCat.vibeProfile);
  }

  // Artist mode: same artist always allowed (within language lock), plus compatible vibes
  if (mode === 'artist') {
    const seedArtist = normalizeTrackMetadata(seed.title, seed.artist).cleanArtist.toLowerCase();
    const candArtist = normalizeTrackMetadata(candidate.title, candidate.artist).cleanArtist.toLowerCase();
    if (
      seedArtist.length >= 2 &&
      candArtist.length >= 2 &&
      (seedArtist === candArtist || seedArtist.includes(candArtist) || candArtist.includes(seedArtist))
    ) {
      return true;
    }
    if (
      (seedCat.vibeProfile === 'en-holiday' || seedCat.vibeProfile === 'en-sad') &&
      candCat.languageFamily === 'unknown'
    ) {
      return false;
    }
    return isStrictVibeCompatible(seedCat.vibeProfile, candCat.vibeProfile);
  }

  // Chill mode: same language family, reject high-arousal DJ/Phonk/Metal/Koplo clashes
  if (mode === 'chill') {
    if (
      candCat.vibeProfile === 'dj-remix' ||
      candCat.vibeProfile === 'dj-jawa' ||
      candCat.vibeProfile === 'phonk'
    ) {
      return seedCat.vibeProfile === candCat.vibeProfile;
    }
    if (
      seedCat.languageFamily === 'id' &&
      (candCat.vibeProfile === 'dangdut' || candCat.vibeProfile === 'dangdut-klasik')
    ) {
      return false;
    }
    if (seedCat.languageFamily === 'en' && candCat.languageFamily === 'unknown') {
      return false;
    }
    return candCat.moodTier === 'melancholic' || candCat.moodTier === 'chill' || candCat.moodTier === 'balanced';
  }

  // Energetic mode: same language family, prefer upbeat/intense/pop vibes, avoid sleep/lofi drift
  if (mode === 'energetic') {
    if (
      (candCat.vibeProfile === 'lofi' || candCat.vibeProfile === 'jazz-classical') &&
      seedCat.vibeProfile !== candCat.vibeProfile
    ) {
      return false;
    }
    if (
      seedCat.vibeProfile === 'indo-pop' ||
      seedCat.vibeProfile === 'indo-sad'
    ) {
      if (candCat.vibeProfile === 'dangdut-klasik') return false;
    }
    if (seedCat.languageFamily === 'en' && candCat.languageFamily === 'unknown') {
      return false;
    }
    return true;
  }

  return isStrictVibeCompatible(seedCat.vibeProfile, candCat.vibeProfile);
}

export function detectTrackLanguageProfile(track: Track): TrackLanguageProfile {
  const vibe = detectStrictVibeProfile(track);
  if (vibe === 'dangdut' || vibe === 'dangdut-klasik') return 'dangdut';
  if (vibe === 'kpop') return 'kpop';
  if (vibe === 'jpop') return 'jpop';
  if (vibe === 'phonk') return 'phonk';
  if (vibe === 'lofi' || vibe === 'jazz-classical') return 'lofi';
  if (
    vibe === 'bollywood' ||
    vibe === 'arabic' ||
    vibe === 'latin' ||
    vibe === 'afrobeats' ||
    vibe === 'mandopop' ||
    vibe === 'foreign-other'
  ) {
    return 'global';
  }
  if (
    vibe === 'indo-sad' ||
    vibe === 'indo-pop' ||
    vibe === 'musik-timur' ||
    vibe === 'dj-jawa' ||
    vibe === 'dj-remix'
  ) {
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
  const category = analyzeTrackCategory(track);
  const vibeProfile = category.vibeProfile;
  const languageFamily = category.languageFamily;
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
  } else if (/(galau|ballad|sedih|pesan terakhir|sial|bertaut|menyesal|tak segampang|rindu|pergi|heartbreak|sad|melancholy|please don'?t go)/.test(hay)) {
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
    languageFamily,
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
