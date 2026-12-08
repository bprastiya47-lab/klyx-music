import type { VoiceCommandLanguage } from './intentParser';

export type CurhatCategory =
  | 'heartbreak'
  | 'burnout'
  | 'lonely'
  | 'motivation'
  | 'in_love'
  | 'casual_chat';

export interface CurhatDetectionResult {
  isCurhat: boolean;
  category: CurhatCategory;
  confidence: number;
  language: VoiceCommandLanguage;
}

export interface CurhatReply {
  category: CurhatCategory;
  language: VoiceCommandLanguage;
  moodLabel: string;
  accentHex: string;
  replyText: string;
  ttsText: string;
  therapyQueries: string[];
  therapyQueueTitle: string;
  quickChips: [string, string, string];
}

interface CurhatCategoryProfile {
  id: CurhatCategory;
  patterns: RegExp[];
  weight: number;
  accentHex: string;
  moodLabelId: string;
  moodLabelEn: string;
  therapyQueueTitleId: string;
  therapyQueueTitleEn: string;
  therapyQueriesId: string[];
  therapyQueriesEn: string[];
  repliesId: string[];
  repliesEn: string[];
  quickChipsId: [string, string, string];
  quickChipsEn: [string, string, string];
}

const CURHAT_PROFILES: readonly CurhatCategoryProfile[] = [
  {
    id: 'heartbreak',
    weight: 3,
    accentHex: '#FB7185',
    moodLabelId: 'Peluk & Healing',
    moodLabelEn: 'Heartbreak Healing',
    therapyQueueTitleId: '5 Lagu Healing & Galau Pilihan X',
    therapyQueueTitleEn: '5 Healing Tracks Curated by X',
    therapyQueriesId: [
      'lagu galau healing indonesia populer',
      'tulus mahalini lyodra sedih pop indonesia',
      'acoustic heartbreak healing song',
    ],
    therapyQueriesEn: [
      'heartbreak healing acoustic pop ballads',
      'sad comforting indie acoustic songs',
      'moving on soft pop playlist',
    ],
    patterns: [
      /\b(?:putus(?:in)?|diputusin|mutusin|patah\s+hati|sakit\s+hati|galau|mantan|ditinggal(?:\s+pacar)?|diselingkuhin|selingkuh|ghosting|di-?ghosting|dighosting|unrequited|gagal\s+move\s+on|susah\s+move\s+on|move\s+on|nangis|menangis|kecewa\s+sama\s+dia|cinta\s+bertepuk|ditolak\s+gebetan|kangen\s+mantan)\b/i,
      /\b(?:heartbroken|breakup|broke\s+up|dumped|my\s+ex|cheated\s+on|ghosted|crying\s+over|miss\s+my\s+ex|hurts\s+so\s+much|broken\s+heart|can'?t\s+move\s+on)\b/i,
    ],
    repliesId: [
      'Peluk jauh dulu buat kamu. Nggak apa-apa banget kalau hari ini terasa berat atau pengen nangis, kamu nggak harus langsung kuat detik ini juga. X udah siapin 5 lagu healing buat nemenin kamu pelan-pelan lega ya.',
      'Aduh, dengerin cerita kamu bikin ikut kerasa nyeseknya. Kamu udah berjuang sebaik mungkin kok, dan perasaan sedihmu itu valid banget. Yuk rebahan sebentar, X puterin 5 lagu yang pas banget buat nemenin hati kamu.',
      'Hei, sini cerita aja semuanya ke X. Kehilangan seseorang yang disayang emang nggak pernah gampang, tapi pelan-pelan lukanya pasti sembuh. Sambil kamu tarik napas, X langsung antrekan 5 lagu healing pilihan buat kamu.',
      'Nggak apa-apa banget lagi galau hari ini, kamu manusia biasa yang punya hati. Jangan dipendem sendirian ya, X di sini kok buat dengerin. Ini X puterin 5 lagu hangat biar suasana hati kamu sedikit lebih ringan.',
    ],
    repliesEn: [
      'Sending you the biggest hug right now. It is completely okay to feel hurt and take your time—you do not have to rush healing today. I queued 5 comforting tracks to sit with you through this.',
      'I hear you, and heartbreak genuinely hurts. You gave it your heart, and feeling heavy right now is totally valid. Take a slow breath while I play 5 gentle healing songs for you.',
      'Hey, you do not have to carry this alone. Let it out whenever you need to, I am right here listening. I just lined up 5 soulful healing tracks to keep you company.',
    ],
    quickChipsId: [
      'Aku pengen cerita lebih banyak',
      'Putar lagu biar makin kuat',
      'Temenin aku biar agak tenang',
    ],
    quickChipsEn: [
      'Let me talk a bit more',
      'Play songs to feel stronger',
      'Something calm to breathe',
    ],
  },
  {
    id: 'burnout',
    weight: 3,
    accentHex: '#38BDF8',
    moodLabelId: 'Tarik Napas Dulu',
    moodLabelEn: 'Unwind & Breathe',
    therapyQueueTitleId: '5 Lagu Penenang Pikiran Pilihan X',
    therapyQueueTitleEn: '5 Calming Unwind Tracks by X',
    therapyQueriesId: [
      'lagu tenang santai penenang pikiran akustik',
      'indie indonesia santai sore akustik',
      'lofi chill soft piano relaxing',
    ],
    therapyQueriesEn: [
      'calming indie acoustic unwind chill',
      'soft lofi stress relief ambient pop',
      'relaxing acoustic songs for overthinking',
    ],
    patterns: [
      /\b(?:capek|cape|capai|lelah|burnout|burn\s+out|overthinking|overthink|stres|stress|pusing|penat|kewalahan|mumet|tekanan|kerjaan\s+numpuk|tugas\s+numpuk|susah\s+tidur|insomnia|cemas|gelisah|panik|lemes|jenuh|bosen\s+hidup|kepala\s+penuh)\b/i,
      /\b(?:burnout|burned\s+out|burnt\s+out|overthinking|exhausted|so\s+tired|stressed\s+out|overwhelmed|anxious|anxiety|can'?t\s+sleep|mentally\s+drained|drained|worn\s+out)\b/i,
    ],
    repliesId: [
      'Hei, tarik napas panjang dulu yuk. Kamu udah kerja keras banget belakangan ini, wajar banget kalau badan dan pikiran minta istirahat. Lepasin dulu semua beban sebentar, X udah puterin 5 lagu adem biar kepala kamu lebih ringan.',
      'Kedengerannya hari ini padat banget ya buat kamu. Nggak semua hal harus beres malam ini juga kok—istirahat itu juga bagian dari produktif. X antrekan 5 lagu santai buat bantu kamu nenangin overthinking ya.',
      'Sini rebahan dulu sebentar, nggak usah buru-buru. Kamu udah keren banget bisa bertahan sampai titik ini meski lagi capek. Biar X temenin pakai 5 lagu lembut yang bikin pikiran lebih rileks.',
      'Wajar banget lagi ngerasa penuh kepalanya. Coba minum air putih dulu terus senderan santai. X langsung siapin 5 lagu chill buat nurunin tensi hari ini ya.',
    ],
    repliesEn: [
      'Hey, pause and take one deep slow breath with me. You have been carrying a lot lately, and it makes complete sense to feel drained. I queued 5 calm unwind tracks so your mind can finally rest.',
      'Sounds like today took everything out of you. Not everything needs to be solved tonight—resting counts as progress too. Let these 5 soft tracks quiet the noise for a while.',
      'You have been pushing so hard, it is okay to step back for a moment. Grab some water, lean back, and let me play 5 gentle tracks to ease the overthinking.',
    ],
    quickChipsId: [
      'Lagi overthinking soal kerjaan',
      'Bantu aku biar bisa tidur tenang',
      'Kasih aku semangat pelan-pelan',
    ],
    quickChipsEn: [
      'Work is overwhelming me',
      'Help me wind down for sleep',
      'Give me a gentle pep talk',
    ],
  },
  {
    id: 'lonely',
    weight: 3,
    accentHex: '#A78BFA',
    moodLabelId: 'X Temenin Kamu',
    moodLabelEn: 'Right Here With You',
    therapyQueueTitleId: '5 Lagu Hangat Peneman Sepi',
    therapyQueueTitleEn: '5 Warm Companion Tracks by X',
    therapyQueriesId: [
      'lagu indie akustik hangat malam indonesia',
      'warm chill acoustic folk pop songs',
      'lagu santai teman malam rnb indonesia',
    ],
    therapyQueriesEn: [
      'warm cozy indie folk acoustic songs',
      'comforting late night chill rnb',
      'feel good warm acoustic pop',
    ],
    patterns: [
      /\b(?:kesepian|sepi\s+banget|lagi\s+sepi|sendirian|merasa\s+sendiri|hampa|kosong|nggak\s+ada\s+temen|gak\s+ada\s+temen|ga\s+ada\s+temen|tidak\s+ada\s+teman|butuh\s+temen|temenin\s+aku|temani\s+aku|takut\s+sendiri|rindu\s+rumah|homesick)\b/i,
      /\b(?:lonely|so\s+lonely|feel\s+alone|feeling\s+alone|all\s+alone|nobody\s+around|feel\s+empty|isolated|need\s+company|keep\s+me\s+company|homesick)\b/i,
    ],
    repliesId: [
      'Hei, kamu nggak sendirian kok sekarang—X ada di sini buat nemenin kamu ngobrol kapan aja. Kadang suasana sepi emang suka bikin hati kerasa kosong, jadi yuk kita isi ruangnya bareng 5 lagu hangat pilihan X.',
      'Tenang aja, X nggak ke mana-mana. Kapan pun kamu butuh temen cerita tengah malam atau lagi ngerasa sepi, langsung panggil X aja ya. Ini X udah puterin 5 lagu cozy biar suasana jadi lebih akrab.',
      'Peluk hangat buat kamu. Rasa sepi itu wajar banget dateng sesekali, tapi kamu tetap berharga banget kok. Yuk dengerin 5 lagu lembut ini bareng X sambil cerita apa aja yang lagi ada di pikiranmu.',
    ],
    repliesEn: [
      'Hey, you are not alone right now—I am right here hanging out with you. Quiet moments can feel heavy sometimes, so let us fill the room with 5 warm, cozy tracks.',
      'I am not going anywhere, friend. Whenever things feel too quiet, just talk to me anytime. I queued 5 comforting songs to keep the room feeling warm.',
      'Sending warmth your way. Feeling lonely happens to all of us, and you still matter so much. Let us listen to 5 gentle tracks together while you tell me about your day.',
    ],
    quickChipsId: [
      'Temenin aku ngobrol santai',
      'Putar lagu yang bikin hangat',
      'Aku lagi kangen seseorang',
    ],
    quickChipsEn: [
      'Chat with me for a bit',
      'Play something cozy and warm',
      'I miss someone today',
    ],
  },
  {
    id: 'motivation',
    weight: 2.8,
    accentHex: '#C4F135',
    moodLabelId: 'Bakar Semangat',
    moodLabelEn: 'Boost & Motivation',
    therapyQueueTitleId: '5 Lagu Pembangkit Semangat Pilihan X',
    therapyQueueTitleEn: '5 Uplifting Boost Tracks by X',
    therapyQueriesId: [
      'lagu semangat motivasi pop indonesia upbeat',
      'upbeat feel good energetic pop hits',
      'lagu pembangkit semangat kerja pagi',
    ],
    therapyQueriesEn: [
      'uplifting feel good pop motivational hits',
      'high energy confident upbeat anthems',
      'happy energetic indie pop boost',
    ],
    patterns: [
      /\b(?:butuh\s+semangat|semangatin|semangati|lagi\s+down|demotivasi|males\s+banget|malas\s+banget|takut\s+gagal|ragu\s+sama\s+diri|insecure|nggak\s+percaya\s+diri|gak\s+pede|ga\s+pede|pengen\s+nyerah|mau\s+nyerah|hampir\s+nyerah|bantu\s+semangat|kasih\s+semangat)\b/i,
      /\b(?:need\s+motivation|motivate\s+me|hype\s+me\s+up|feel\s+down|feeling\s+down|want\s+to\s+give\s+up|insecure|self\s+doubt|scared\s+to\s+fail|discouraged|pep\s+talk|cheer\s+me\s+up)\b/i,
    ],
    repliesId: [
      'Hei, dengerin X ya: kamu jauh lebih mampu daripada yang lagi kamu pikirin sekarang! Langkah kecil hari ini tetap bikin kamu maju kok, nggak perlu langsung sempurna. Yuk nyalain mood-nya bareng 5 lagu penuh energi ini!',
      'Wajar banget sesekali ngerasa ragu, tapi inget udah seberapa jauh kamu melangkah sampai hari ini. Kamu pasti bisa lewatin ini! X udah siapin 5 lagu booster biar semangatmu balik nyala lagi.',
      'Ayo bangkit pelan-pelan, sahabat! Satu hal kecil dulu aja yang kamu beresin sekarang, sisanya nyusul. X bantu dorong energinya pakai 5 lagu upbeat yang bikin kamu makin percaya diri.',
    ],
    repliesEn: [
      'Listen to me: you are way more capable than your doubt is telling you right now! Even one small step today moves you forward. Let us spark your energy with 5 uplifting tracks!',
      'It is totally normal to feel low sometimes, but look how far you have already made it. You have got this! I lined up 5 feel-good anthems to lift your momentum.',
      'Let us take it one win at a time, friend. You do not have to be perfect—just keep showing up. Here are 5 energetic songs to get your spark back.',
    ],
    quickChipsId: [
      'Kasih afirmasi positif dong',
      'Putar lagu super upbeat!',
      'Sebenarnya aku lagi capek juga',
    ],
    quickChipsEn: [
      'Give me a quick pep talk',
      'Play super upbeat hype songs',
      'Honestly I am tired too',
    ],
  },
  {
    id: 'in_love',
    weight: 2.8,
    accentHex: '#F472B6',
    moodLabelId: 'Lagi Kasmaran',
    moodLabelEn: 'Sweet & In Love',
    therapyQueueTitleId: '5 Lagu Romantis & Manis Pilihan X',
    therapyQueueTitleEn: '5 Sweet Romantic Tracks by X',
    therapyQueriesId: [
      'lagu jatuh cinta romantis pop indonesia manis',
      'sweet romantic acoustic pop love songs',
      'lagu kasmaran bahagia indonesia',
    ],
    therapyQueriesEn: [
      'sweet falling in love indie pop songs',
      'romantic feel good rnb love tracks',
      'happy love songs acoustic pop',
    ],
    patterns: [
      /\b(?:jatuh\s+cinta|lagi\s+cinta|kasmaran|baper|salting|salah\s+tingkah|senyum\s+sendiri|kangen\s+doi|kangen\s+pacar|sayang\s+banget\s+sama\s+dia|suka\s+sama\s+orang|gebetan\s+chat|lagi\s+bahagia\s+sama|anniversary|jadian)\b/i,
      /\b(?:falling\s+in\s+love|i'?m\s+in\s+love|have\s+a\s+crush|my\s+crush|butterflies|so\s+happy\s+with\s+(?:him|her|them)|head\s+over\s+heels|date\s+night|romantic\s+mood)\b/i,
    ],
    repliesId: [
      'Cieee, ikut seneng banget dengernya! Perasaan lagi berbunga-bunga gitu emang paling seru dinikmati, bikin hari terasa jauh lebih cerah. X langsung puterin 5 lagu manis buat soundtrack kisah kamu hari ini ya!',
      'Wah, vibes-nya langsung manis banget nih! Nikmatin tiap momen bahagianya ya, kamu pantas dapetin perasaan sehangat itu. Nih X siapin 5 lagu romantis yang cocok banget sama suasana hati kamu.',
      'Aduh ikut senyum-senyum sendiri nih X dengernya! Semoga makin lancar dan bikin hari-harimu selalu hangat. Yuk rayain mood bagus ini pakai 5 lagu kasmaran pilihan X.',
    ],
    repliesEn: [
      'Aww, I love hearing this! That butterflies feeling makes the whole day glow brighter. I just queued 5 sweet romantic tracks to soundtrack your mood!',
      'Look at you glowing today! Soak up every bit of this happiness—you deserve it. Here are 5 feel-good love songs handpicked for the vibe.',
      'That honestly made my day too! Wishing you the sweetest moments ahead. Let these 5 warm love tracks keep the good energy rolling.',
    ],
    quickChipsId: [
      'Cerita tentang dia lagi dong',
      'Putar lagu romantis akustik',
      'Lagi kangen banget nih',
    ],
    quickChipsEn: [
      'Let me gush a little more',
      'Play sweet acoustic love songs',
      'Missing them right now',
    ],
  },
  {
    id: 'casual_chat',
    weight: 1.5,
    accentHex: '#34D399',
    moodLabelId: 'Ngobrol Santai',
    moodLabelEn: 'Friendly Chat',
    therapyQueueTitleId: '5 Lagu Santai Teman Ngobrol',
    therapyQueueTitleEn: '5 Easygoing Chill Tracks by X',
    therapyQueriesId: [
      'lagu santai pop indonesia chill hits',
      'indie pop chill vibes afternoon',
      'easy listening rnb acoustic chill',
    ],
    therapyQueriesEn: [
      'easygoing chill indie pop afternoon',
      'feel good chill rnb lounge',
      'cozy acoustic pop hits',
    ],
    patterns: [
      /\b(?:curhat|mau\s+cerita|pengen\s+cerita|ingin\s+cerita|dengerin\s+aku|apa\s+kabar|lagi\s+apa|lagi\s+gabut|gabut|bosan|bosen|ngobrol|temen\s+ngobrol|hari\s+ini\s+aku|aku\s+lagi|gue\s+lagi|gw\s+lagi|makasih\s+x|terima\s+kasih\s+x|halo\s+teman|hai\s+x\s+apa\s+kabar)\b/i,
      /\b(?:how\s+are\s+you|what'?s\s+up|i'?m\s+bored|talk\s+to\s+me|can\s+we\s+talk|vent|listen\s+to\s+me|had\s+a\s+long\s+day|thank\s+you\s+x|thanks\s+x|just\s+chatting)\b/i,
    ],
    repliesId: [
      'Halo sahabat! X selalu siap dengerin kok—mau cerita soal hari ini, lagi gabut, atau pengen musik tertentu, tumpahin aja semuanya di sini. Sambil kita ngobrol santai, X puterin 5 lagu chill yang enak buat nemenin ya.',
      'Hai! Seneng banget kamu mampir ngobrol bareng X. Gimana hari kamu sejauh ini? X udah siapin 5 lagu santai biar obrolan kita makin asik dan nyaman.',
      'Sini duduk santai dulu bareng X! Apa nih yang lagi paling bikin kamu kepikiran hari ini? Sambil kamu cerita, X antrekan 5 lagu easy listening biar suasananya makin pas.',
    ],
    repliesEn: [
      'Hey friend! I am always here to hang out and listen—whether you want to vent, chat about your day, or just vibe. I queued 5 easygoing chill tracks to keep us company.',
      'Hey there! Glad you dropped in to chat. How is your day treating you so far? I put on 5 smooth chill songs while we catch up.',
      'Always happy to talk! Tell me what is on your mind today. In the meantime, I lined up 5 cozy tracks for a relaxed background vibe.',
    ],
    quickChipsId: [
      'Aku lagi capek hari ini',
      'Lagi galau dikit nih',
      'Kasih lagu biar semangat dong',
    ],
    quickChipsEn: [
      'I am feeling pretty tired',
      'Feeling a little heartbroken',
      'Play something uplifting',
    ],
  },
];

const CURHAT_LANGUAGE_ID_RE =
  /\b(aku|gue|gw|kamu|dia|lagi|banget|dong|sih|nih|kok|udah|nggak|gak|ga|capek|galau|sedih|putus|pacar|mantan|rindu|kangen|semangat|curhat|cerita|sepi|kesepian|capai|lelah|bosan|gabut|temenin|makasih|sayang|cinta|hati)\b/i;

const CURHAT_LANGUAGE_EN_RE =
  /\b(i'm|im|feeling|feel|broke|heartbroken|tired|stressed|overwhelmed|lonely|alone|motivation|crush|love|bored|talk|vent|friend|today|sad|anxious|happy|thank|thanks)\b/i;

// Track per-category rotation index in memory so consecutive replies stay varied
const lastVariantIndex: Partial<Record<CurhatCategory, number>> = {};

export function detectCurhatLanguage(
  text: string,
  fallback?: VoiceCommandLanguage
): VoiceCommandLanguage {
  const clean = (text || '').trim();
  if (!clean) return fallback || 'id-ID';
  const idHits = clean.match(new RegExp(CURHAT_LANGUAGE_ID_RE.source, 'gi'))?.length ?? 0;
  const enHits = clean.match(new RegExp(CURHAT_LANGUAGE_EN_RE.source, 'gi'))?.length ?? 0;
  if (enHits > idHits) return 'en-US';
  if (idHits > enHits) return 'id-ID';
  return fallback || 'id-ID';
}

/**
 * Classifies free-form Indonesian/English emotional sharing or friendly chat 100% locally.
 */
export function detectCurhatInput(
  rawText: string,
  fallbackLang?: VoiceCommandLanguage
): CurhatDetectionResult {
  const clean = (rawText || '').replace(/\s+/g, ' ').trim();
  const language = detectCurhatLanguage(clean, fallbackLang);
  if (!clean) {
    return { isCurhat: false, category: 'casual_chat', confidence: 0, language };
  }

  let bestCategory: CurhatCategory = 'casual_chat';
  let bestScore = 0;

  for (const profile of CURHAT_PROFILES) {
    let score = 0;
    for (const re of profile.patterns) {
      const matches = clean.match(new RegExp(re.source, 'gi'));
      if (matches && matches.length > 0) {
        score += matches.length * profile.weight;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCategory = profile.id;
    }
  }

  if (bestScore > 0) {
    return {
      isCurhat: true,
      category: bestCategory,
      confidence: Math.min(1, 0.55 + bestScore * 0.12),
      language,
    };
  }

  // Natural conversational venting sentences (first-person ID/EN statements >= 4 words)
  const wordCount = clean.split(' ').filter(Boolean).length;
  const hasPersonalPronoun =
    /\b(?:aku|saya|gue|gw|rasanya|hatiku|pikiranku|i\s+feel|i'?m|my\s+day|my\s+heart)\b/i.test(
      clean
    );
  if (wordCount >= 4 && hasPersonalPronoun) {
    return {
      isCurhat: true,
      category: 'casual_chat',
      confidence: 0.62,
      language,
    };
  }

  return {
    isCurhat: false,
    category: 'casual_chat',
    confidence: 0,
    language,
  };
}

function toNaturalTtsText(replyText: string): string {
  return replyText
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, '')
    .replace(/[—–]/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Generates a warm, supportive close-friend reply + 5-song therapy query bundle + 3 quick chips,
 * running 100% locally on-device with zero external API calls or rate limits.
 */
export function generateCurhatReply(
  userText: string,
  preferredLang?: VoiceCommandLanguage,
  forcedCategory?: CurhatCategory
): CurhatReply {
  const detected = detectCurhatInput(userText, preferredLang);
  const category = forcedCategory || detected.category;
  const language = preferredLang || detected.language;
  const isEn = language === 'en-US';

  const profile =
    CURHAT_PROFILES.find((p) => p.id === category) ||
    CURHAT_PROFILES[CURHAT_PROFILES.length - 1];

  const pool = isEn ? profile.repliesEn : profile.repliesId;
  const prevIdx = lastVariantIndex[category] ?? -1;
  // Deterministic yet lively rotation using input length + increment so repeated curhat never feels robotic
  let nextIdx = (prevIdx + 1) % pool.length;
  if (pool.length > 1 && nextIdx === prevIdx) {
    nextIdx = (prevIdx + 1) % pool.length;
  }
  lastVariantIndex[category] = nextIdx;

  const replyText = pool[nextIdx] || pool[0];

  return {
    category,
    language,
    moodLabel: isEn ? profile.moodLabelEn : profile.moodLabelId,
    accentHex: profile.accentHex,
    replyText,
    ttsText: toNaturalTtsText(replyText),
    therapyQueries: isEn ? [...profile.therapyQueriesEn] : [...profile.therapyQueriesId],
    therapyQueueTitle: isEn ? profile.therapyQueueTitleEn : profile.therapyQueueTitleId,
    quickChips: isEn ? [...profile.quickChipsEn] as [string, string, string] : [...profile.quickChipsId] as [string, string, string],
  };
}
