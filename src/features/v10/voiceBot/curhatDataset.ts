/**
 * ReFourX v13 — Curhat Engine Modular Dataset
 *
 * Separates curated bilingual (ID/EN) response corpora, wake greetings, follow-up pools,
 * mood-to-catalog keyword weights, and empathetic non-preachy crisis support referrals
 * from emotion detection & ranking logic in `curhatEngine.ts`.
 */

import type { VoiceCommandLanguage } from './intentParser';

export type CurhatCategory =
  | 'severe_distress'
  | 'heartbreak'
  | 'burnout'
  | 'lonely'
  | 'motivation'
  | 'in_love'
  | 'greeting'
  | 'jokes'
  | 'boredom'
  | 'light_advice'
  | 'casual_chat';

export interface CurhatSupportResource {
  name: string;
  contact: string;
  note: string;
}

export interface CurhatSupportReferral {
  headline: string;
  message: string;
  resources: readonly CurhatSupportResource[];
}

export interface CurhatCategoryProfile {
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
  catalogKeywords: readonly string[];
  repliesId: string[];
  repliesEn: string[];
  quickChipsId: [string, string, string];
  quickChipsEn: [string, string, string];
}

export const WAKE_GREETINGS_ID: readonly string[] = [
  'Hai! Ada apa nih? Mau muter lagu atau cerita?',
  'Halo! Leo di sini, mau dengerin lagu apa atau lagi pengen ngobrol?',
  'Iya, hadir! Mau putar musik favorit atau curhat santai nih?',
  'Hai hai! Leo siap dengerin, ada yang bisa Leo bantuin sekarang?',
];

export const WAKE_GREETINGS_EN: readonly string[] = [
  'Hey! What is up? Want to play a song or just chat?',
  'Hi there! Leo is here — want some music or feel like talking?',
  'Hey, I am listening! Ready for a track or a quick chat?',
  'Hello! What are we vibing to today, or want to talk?',
];

export const SEVERE_DISTRESS_PATTERNS: readonly RegExp[] = [
  /\b(?:ingin\s+mati|pengen\s+mati|mau\s+mati|bunuh\s+diri|akhiri\s+hidup|mengakhiri\s+hidup|sakiti\s+diri|menyakiti\s+diri|self[\s-]*harm|lukai\s+diri|tidak\s+ingin\s+hidup|nggak\s+mau\s+hidup|gak\s+mau\s+hidup|ga\s+mau\s+hidup|pengen\s+menghilang\s+selamanya|putus\s+asa\s+banget|nggak\s+kuat\s+hidup|gak\s+kuat\s+hidup|rasanya\s+mau\s+menyerah\s+dari\s+hidup)\b/i,
  /\b(?:want\s+to\s+die|wanna\s+die|kill\s+myself|end\s+my\s+life|suicide|suicidal|hurt\s+myself|self[\s-]*harm|don'?t\s+want\s+to\s+live|can'?t\s+go\s+on\s+living|wish\s+i\s+were\s+dead|hopeless\s+and\s+done)\b/i,
];

export const CRISIS_SUPPORT_REFERRAL_ID: CurhatSupportReferral = {
  headline: 'Kamu nggak harus memikul ini sendirian',
  message:
    'Kalau rasa beratnya mulai sulit ditahan, berbicara dengan orang terdekat atau tenaga profesional bisa sangat membantu. Tidak ada salahnya minta ditemani.',
  resources: [
    {
      name: 'Layanan SEJIWA / Kemenkes',
      contact: '119 ext. 8',
      note: 'Layanan konseling psikologis gratis & rahasia (Indonesia)',
    },
    {
      name: 'Healing119.id (Kemenkes RI)',
      contact: 'healing119.id',
      note: 'Konseling daring dukungan kesehatan jiwa',
    },
    {
      name: 'Into The Light Indonesia',
      contact: 'intothelightid.org/tentang-bunuh-diri/layanan-konseling',
      note: 'Direktori layanan konseling & bantuan krisis terverifikasi',
    },
  ],
};

export const CRISIS_SUPPORT_REFERRAL_EN: CurhatSupportReferral = {
  headline: 'You do not have to carry this alone',
  message:
    'When things feel this heavy, reaching out to someone you trust or a trained listener can give you real space to breathe. Support is always available without judgment.',
  resources: [
    {
      name: '988 Suicide & Crisis Lifeline (US/CA)',
      contact: 'Call or text 988',
      note: 'Free, confidential 24/7 support',
    },
    {
      name: 'Layanan SEJIWA (Indonesia)',
      contact: '119 ext. 8',
      note: 'Free confidential psychological support',
    },
    {
      name: 'Find A Helpline (Global)',
      contact: 'findahelpline.com',
      note: 'Free confidential crisis support in your country',
    },
  ],
};

export function getCrisisSupportReferral(lang: VoiceCommandLanguage): CurhatSupportReferral {
  return lang === 'en-US' ? CRISIS_SUPPORT_REFERRAL_EN : CRISIS_SUPPORT_REFERRAL_ID;
}

export const CURHAT_PROFILES: readonly CurhatCategoryProfile[] = [
  {
    id: 'severe_distress',
    weight: 10,
    accentHex: '#38BDF8',
    moodLabelId: 'Kamu Berharga & Leo Peduli',
    moodLabelEn: 'You Matter & Support Is Here',
    therapyQueueTitleId: 'Lagu Lembut Penenang Napas',
    therapyQueueTitleEn: 'Gentle Grounding & Calming Tracks',
    therapyQueriesId: [
      'lagu tenang piano lembut penenang hati',
      'soft calming ambient piano acoustic',
      'musik relaksasi napas tenang',
    ],
    therapyQueriesEn: [
      'soft calming grounding piano ambient',
      'gentle acoustic comfort breathing music',
      'peaceful warm ambient instrumental',
    ],
    catalogKeywords: ['tenang', 'calm', 'piano', 'ambient', 'akustik', 'acoustic', 'soft', 'lofi', 'heal', 'pelan'],
    patterns: [...SEVERE_DISTRESS_PATTERNS],
    repliesId: [
      'Terima kasih sudah berani cerita ke Leo. Kedengarannya hari ini terasa sangat berat, dan wajar kalau kamu merasa lelah sekali. Kamu tidak harus menghadapi semuanya sendirian—bila berkenan, hubungi orang terdekat atau layanan pendampingan profesional di bawah ini ya. Sementara kamu menarik napas pelan, Leo siap nemenin dengan musik yang lembut.',
      'Leo benar-benar mendengarkan kamu, dan rasa sakit yang kamu alami itu nyata. Tidak ada yang salah dengan meminta bantuan saat beban terasa terlalu berat. Ada tenaga profesional yang hangat dan siap mendengarkan tanpa menghakimi di bawah ini kalau kamu siap menghubungi mereka.',
    ],
    repliesEn: [
      'Thank you for being honest with me. It sounds like you are carrying something really heavy right now, and you do not have to go through it alone. Whenever you feel ready, reaching out to someone you trust or a confidential support line below can help hold some of that weight.',
      'I hear how exhausting and painful this feels right now. You deserve real care and steady support—no judgment, no rush. I shared gentle, confidential support options below, and I can keep quiet calming music playing beside you.',
    ],
    quickChipsId: [
      'Putar musik lembut untuk bernapas',
      'Temenin aku diam sebentar',
      'Setel sleep timer 30 menit',
    ],
    quickChipsEn: [
      'Play gentle calming music',
      'Just sit quietly with me',
      'Set sleep timer 30 minutes',
    ],
  },
  {
    id: 'heartbreak',
    weight: 3,
    accentHex: '#FB7185',
    moodLabelId: 'Peluk & Healing',
    moodLabelEn: 'Heartbreak Healing',
    therapyQueueTitleId: '5 Lagu Healing & Galau Pilihan Leo',
    therapyQueueTitleEn: '5 Healing Tracks Curated by Leo',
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
    catalogKeywords: [
      'galau',
      'sedih',
      'bernadya',
      'lyodra',
      'mahalini',
      'tulus',
      'juicy luicy',
      'ballad',
      'sad',
      'heartbreak',
      'pesan terakhir',
      'satu bulan',
      'sial',
      'for revenge',
    ],
    patterns: [
      /\b(?:putus(?:in)?|diputusin|mutusin|patah\s+hati|sakit\s+hati|galau|mantan|ditinggal(?:\s+pacar)?|diselingkuhin|selingkuh|ghosting|di-?ghosting|dighosting|unrequited|gagal\s+move\s+on|susah\s+move\s+on|move\s+on|nangis|menangis|kecewa\s+sama\s+dia|cinta\s+bertepuk|ditolak\s+gebetan|kangen\s+mantan)\b/i,
      /\b(?:heartbroken|breakup|broke\s+up|dumped|my\s+ex|cheated\s+on|ghosted|crying\s+over|miss\s+my\s+ex|hurts\s+so\s+much|broken\s+heart|can'?t\s+move\s+on)\b/i,
    ],
    repliesId: [
      'Peluk jauh dulu buat kamu. Nggak apa-apa banget kalau hari ini terasa berat atau pengen nangis, kamu nggak harus langsung kuat detik ini juga. Leo udah siapin 5 lagu healing buat nemenin kamu pelan-pelan lega ya.',
      'Aduh, dengerin cerita kamu bikin ikut kerasa nyeseknya. Kamu udah berjuang sebaik mungkin kok, dan perasaan sedihmu itu valid banget. Yuk rebahan sebentar, Leo puterin 5 lagu yang pas banget buat nemenin hati kamu.',
      'Hei, sini cerita aja semuanya ke Leo. Kehilangan seseorang yang disayang emang nggak pernah gampang, tapi pelan-pelan lukanya pasti sembuh. Sambil kamu tarik napas, Leo langsung antrekan 5 lagu healing pilihan buat kamu.',
      'Nggak apa-apa banget lagi galau hari ini, kamu manusia biasa yang punya hati. Jangan dipendem sendirian ya, Leo di sini kok buat dengerin. Ini Leo puterin 5 lagu hangat biar suasana hati kamu sedikit lebih ringan.',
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
    therapyQueueTitleId: '5 Lagu Penenang Pikiran Pilihan Leo',
    therapyQueueTitleEn: '5 Calming Unwind Tracks by Leo',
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
    catalogKeywords: [
      'chill',
      'santai',
      'akustik',
      'acoustic',
      'lofi',
      'lo-fi',
      'calm',
      'tenang',
      'nadin amizah',
      'kunto aji',
      'hindia',
      'sal priadi',
      'indie',
      'piano',
      'relax',
    ],
    patterns: [
      /\b(?:capek|cape|capai|lelah|burnout|burn\s+out|overthinking|overthink|stres|stress|pusing|penat|kewalahan|mumet|tekanan|kerjaan\s+numpuk|tugas\s+numpuk|susah\s+tidur|insomnia|cemas|gelisah|panik|lemes|jenuh|kepala\s+penuh)\b/i,
      /\b(?:burnout|burned\s+out|burnt\s+out|overthinking|exhausted|so\s+tired|stressed\s+out|overwhelmed|anxious|anxiety|can'?t\s+sleep|mentally\s+drained|drained|worn\s+out)\b/i,
    ],
    repliesId: [
      'Hei, tarik napas panjang dulu yuk. Kamu udah kerja keras banget belakangan ini, wajar banget kalau badan dan pikiran minta istirahat. Lepasin dulu semua beban sebentar, Leo udah puterin 5 lagu adem biar kepala kamu lebih ringan.',
      'Kedengerannya hari ini padat banget ya buat kamu. Nggak semua hal harus beres malam ini juga kok—istirahat itu juga bagian dari produktif. Leo antrekan 5 lagu santai buat bantu kamu nenangin overthinking ya.',
      'Sini rebahan dulu sebentar, nggak usah buru-buru. Kamu udah keren banget bisa bertahan sampai titik ini meski lagi capek. Biar Leo temenin pakai 5 lagu lembut yang bikin pikiran lebih rileks.',
      'Wajar banget lagi ngerasa penuh kepalanya. Coba minum air putih dulu terus senderan santai. Leo langsung siapin 5 lagu chill buat nurunin tensi hari ini ya.',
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
    moodLabelId: 'Leo Temenin Kamu',
    moodLabelEn: 'Right Here With You',
    therapyQueueTitleId: '5 Lagu Hangat Peneman Sepi',
    therapyQueueTitleEn: '5 Warm Companion Tracks by Leo',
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
    catalogKeywords: ['warm', 'cozy', 'folk', 'akustik', 'acoustic', 'malam', 'night', 'rnb', 'indie', 'fiersa', 'pamungkas', 'billie'],
    patterns: [
      /\b(?:kesepian|sepi\s+banget|lagi\s+sepi|sendirian|merasa\s+sendiri|hampa|kosong|nggak\s+ada\s+temen|gak\s+ada\s+temen|ga\s+ada\s+temen|tidak\s+ada\s+teman|butuh\s+temen|temenin\s+aku|temani\s+aku|takut\s+sendiri|rindu\s+rumah|homesick)\b/i,
      /\b(?:lonely|so\s+lonely|feel\s+alone|feeling\s+alone|all\s+alone|nobody\s+around|feel\s+empty|isolated|need\s+company|keep\s+me\s+company|homesick)\b/i,
    ],
    repliesId: [
      'Hei, kamu nggak sendirian kok sekarang—Leo ada di sini buat nemenin kamu ngobrol kapan aja. Kadang suasana sepi emang suka bikin hati kerasa kosong, jadi yuk kita isi ruangnya bareng 5 lagu hangat pilihan Leo.',
      'Tenang aja, Leo nggak ke mana-mana. Kapan pun kamu butuh temen cerita tengah malam atau lagi ngerasa sepi, langsung panggil Leo aja ya. Ini Leo udah puterin 5 lagu cozy biar suasana jadi lebih akrab.',
      'Peluk hangat buat kamu. Rasa sepi itu wajar banget dateng sesekali, tapi kamu tetap berharga banget kok. Yuk dengerin 5 lagu lembut ini bareng Leo sambil cerita apa aja yang lagi ada di pikiranmu.',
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
    therapyQueueTitleId: '5 Lagu Pembangkit Semangat Pilihan Leo',
    therapyQueueTitleEn: '5 Uplifting Boost Tracks by Leo',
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
    catalogKeywords: [
      'semangat',
      'upbeat',
      'energetic',
      'workout',
      'pop',
      'dance',
      'yoasobi',
      'weeknd',
      'coldplay',
      'sheila on 7',
      'rock',
      'hype',
      'happy',
    ],
    patterns: [
      /\b(?:butuh\s+semangat|semangatin|semangati|lagi\s+down|demotivasi|males\s+banget|malas\s+banget|takut\s+gagal|ragu\s+sama\s+diri|insecure|nggak\s+percaya\s+diri|gak\s+pede|ga\s+pede|pengen\s+nyerah|mau\s+nyerah|hampir\s+nyerah|bantu\s+semangat|kasih\s+semangat)\b/i,
      /\b(?:need\s+motivation|motivate\s+me|hype\s+me\s+up|feel\s+down|feeling\s+down|want\s+to\s+give\s+up|insecure|self\s+doubt|scared\s+to\s+fail|discouraged|pep\s+talk|cheer\s+me\s+up)\b/i,
    ],
    repliesId: [
      'Hei, dengerin Leo ya: kamu jauh lebih mampu daripada yang lagi kamu pikirin sekarang! Langkah kecil hari ini tetap bikin kamu maju kok, nggak perlu langsung sempurna. Yuk nyalain mood-nya bareng 5 lagu penuh energi ini!',
      'Wajar banget sesekali ngerasa ragu, tapi inget udah seberapa jauh kamu melangkah sampai hari ini. Kamu pasti bisa lewatin ini! Leo udah siapin 5 lagu booster biar semangatmu balik nyala lagi.',
      'Ayo bangkit pelan-pelan, sahabat! Satu hal kecil dulu aja yang kamu beresin sekarang, sisanya nyusul. Leo bantu dorong energinya pakai 5 lagu upbeat yang bikin kamu makin percaya diri.',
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
    therapyQueueTitleId: '5 Lagu Romantis & Manis Pilihan Leo',
    therapyQueueTitleEn: '5 Sweet Romantic Tracks by Leo',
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
    catalogKeywords: [
      'cinta',
      'love',
      'romantis',
      'romantic',
      'sweet',
      'bruno mars',
      'rizky febian',
      'raisa',
      'komang',
      'die with a smile',
      'rnb',
      'pop',
    ],
    patterns: [
      /\b(?:jatuh\s+cinta|lagi\s+cinta|kasmaran|baper|salting|salah\s+tingkah|senyum\s+sendiri|kangen\s+doi|kangen\s+pacar|sayang\s+banget\s+sama\s+dia|suka\s+sama\s+orang|gebetan\s+chat|lagi\s+bahagia\s+sama|anniversary|jadian)\b/i,
      /\b(?:falling\s+in\s+love|i'?m\s+in\s+love|have\s+a\s+crush|my\s+crush|butterflies|so\s+happy\s+with\s+(?:him|her|them)|head\s+over\s+heels|date\s+night|romantic\s+mood)\b/i,
    ],
    repliesId: [
      'Cieee, ikut seneng banget dengernya! Perasaan lagi berbunga-bunga gitu emang paling seru dinikmati, bikin hari terasa jauh lebih cerah. Leo langsung puterin 5 lagu manis buat soundtrack kisah kamu hari ini ya!',
      'Wah, vibes-nya langsung manis banget nih! Nikmatin tiap momen bahagianya ya, kamu pantas dapetin perasaan sehangat itu. Nih Leo siapin 5 lagu romantis yang cocok banget sama suasana hati kamu.',
      'Aduh ikut senyum-senyum sendiri nih Leo dengernya! Semoga makin lancar dan bikin hari-harimu selalu hangat. Yuk rayain mood bagus ini pakai 5 lagu kasmaran pilihan Leo.',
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
    id: 'greeting',
    weight: 3.2,
    accentHex: '#C4F135',
    moodLabelId: 'Sapaan Hangat',
    moodLabelEn: 'Friendly Hello',
    therapyQueueTitleId: '5 Lagu Asik Buat Mulai Hari',
    therapyQueueTitleEn: '5 Feel-Good Starter Tracks by Leo',
    therapyQueriesId: [
      'lagu pop indonesia ceria santai hits',
      'feel good indie pop morning chill',
      'easy listening akustik hangat indonesia',
    ],
    therapyQueriesEn: [
      'feel good chill indie pop hits',
      'good vibes acoustic morning pop',
      'warm easygoing rnb lounge',
    ],
    catalogKeywords: ['pop', 'indie', 'chill', 'happy', 'hits', 'akustik'],
    patterns: [
      /^(?:hai|halo|hallo|helo|hello|hey|hei|hi|yo|oy|p|tes|test|pagi|siang|sore|malam)(?:\s+(?:leo|lio|x|eks|ex|bro|sis|sob|teman|bestie|semua))?\s*[!.,?]*$/i,
      /\b(?:apa\s+kabar|gimana\s+kabar(?:mu|nya)?|kabar(?:mu)?\s+gimana|lagi\s+apa(?:\s+nih)?|lagi\s+ngapain|siapa\s+kamu|kamu\s+siapa|nama\s+kamu\s+siapa|kamu\s+bisa\s+apa|selamat\s+(?:pagi|siang|sore|malam)|makasih(?:\s+ya|\s+banyak|\s+(?:leo|x))?|terima\s+kasih(?:\s+ya|\s+banyak|\s+(?:leo|x))?|mantap\s+(?:leo|x)|keren\s+(?:leo|x))\b/i,
      /\b(?:how\s+are\s+you|how'?s\s+it\s+going|what'?s\s+up|wassup|sup\b|who\s+are\s+you|what'?s\s+your\s+name|what\s+is\s+your\s+name|what\s+can\s+you\s+do|good\s+(?:morning|afternoon|evening|night)|thank\s+you(?:\s+(?:leo|x))?|thanks(?:\s+(?:leo|x))?|nice\s+to\s+meet\s+you)\b/i,
    ],
    repliesId: [
      'Hai! Leo kabar baik banget nih, selalu siap nemenin kamu. Kamu gimana hari ini? Mau dengerin lagu tertentu atau ngobrol santai dulu?',
      'Halo sahabat! Seneng banget disapa sama kamu. Lagi pengen muter musik apa nih, atau mau cerita-cerita seru hari ini?',
      'Hai hai! Leo di sini standby penuh buat kamu. Ada lagu yang lagi nyangkut di kepala atau lagi pengen ngobrol receh aja?',
      'Halo! Hari ini vibes kamu lagi kayak gimana nih? Bilang aja mau lagu santai, semangat, atau sekadar tukar cerita bareng Leo!',
    ],
    repliesEn: [
      'Hey there! I am doing great and always ready to hang out. How is your day going so far? Want a song or a quick chat?',
      'Hi friend! So glad you popped in. What kind of mood are we in today — music, jokes, or just catching up?',
      'Hello! Leo is right here with you. Got a track stuck in your head, or just feel like chatting for a bit?',
      'Hey! Always happy to hear from you. Tell me how your day is treating you or throw me a song vibe!',
    ],
    quickChipsId: [
      'Ceritain jokes receh dong',
      'Lagi bosen nih ngapain ya',
      'Putar lagu santai buat nemenin',
    ],
    quickChipsEn: [
      'Tell me a fun joke',
      'I am bored, what should I do?',
      'Play something chill',
    ],
  },
  {
    id: 'jokes',
    weight: 3.3,
    accentHex: '#FBBF24',
    moodLabelId: 'Bercanda & Receh',
    moodLabelEn: 'Jokes & Laughs',
    therapyQueueTitleId: '5 Lagu Ceria Biar Makin Happy',
    therapyQueueTitleEn: '5 Upbeat Feel-Good Tracks by Leo',
    therapyQueriesId: [
      'lagu pop indonesia ceria fun upbeat',
      'happy groovy funk pop feel good',
      'lagu bikin senyum indie pop ceria',
    ],
    therapyQueriesEn: [
      'happy upbeat funky feel good pop',
      'fun groovy indie pop sunshine',
      'cheerful acoustic pop hits',
    ],
    catalogKeywords: ['happy', 'funk', 'groovy', 'pop', 'ceria', 'upbeat', 'disco'],
    patterns: [
      /\b(?:jokes?|ngelawak|melawak|bercanda|candaan|lucu|lucu-?lucuan|tebak-?tebakan|receh|pantun|hibur\s+aku|bikin\s+(?:aku\s+)?ketawa|bikin\s+ngakak|kasih\s+lelucon|lelucon|humor)\b/i,
      /\b(?:tell\s+(?:me\s+)?a\s+joke|make\s+me\s+laugh|say\s+something\s+funny|funny\s+joke|got\s+any\s+jokes|cheer\s+me\s+up\s+with\s+a\s+joke|pun|roast\s+me|humor)\b/i,
    ],
    repliesId: [
      'Oke siap! Kenapa lagu di playlist nggak pernah kesasar? Soalnya selalu ikutin irama, bukan ikutin mantan! Hehe, mau satu lagi atau lanjut muter lagu ceria?',
      'Nih tebak-tebakan receh: penyanyi apa yang paling jago beresin masalah komputer? Taylor Swift, soalnya kerjanya selalu nge-Swift! Gimana, agak senyum dikit kan?',
      'Dengerin ini ya: kenapa headphone selalu setia? Karena kalau lagi ribut sama dunia, dia cuma nutupin telinga dan kasih musik enak. Mau jokes lagi nggak nih?',
      'Siap ngelawak! Gitar apa yang paling bikin baper? Gitar-gitar kenangan yang belum sempat di-skip! Hahaha, kalau mau lanjut ketawa atau minta lagu asik bilang aja ya.',
    ],
    repliesEn: [
      'Alright, here is a quick one: why did the musician get locked out of their house? Because they forgot their keys — in C minor! Want another one?',
      'Okay listen to this: what kind of music do planets love the most? Nep-tunes! Haha, cheesy I know — want another joke or a feel-good track?',
      'Why do headphones make the best friends? Because they always listen without judging and know the exact beat you need! Ready for round two?',
      'What is a DJ’s favorite sauce? Marin-tempo! Okay that one was extra punny — tell me if you want another or a groovy song!',
    ],
    quickChipsId: [
      'Kasih jokes satu lagi dong!',
      'Putar lagu biar makin ceria',
      'Ngobrol santai aja yuk',
    ],
    quickChipsEn: [
      'Hit me with another joke!',
      'Play a groovy happy track',
      'Let us just chat',
    ],
  },
  {
    id: 'boredom',
    weight: 2.4,
    accentHex: '#22D3EE',
    moodLabelId: 'Anti Gabut',
    moodLabelEn: 'Boredom Buster',
    therapyQueueTitleId: '5 Lagu Asik Pengusir Gabut',
    therapyQueueTitleEn: '5 Fresh Groove Tracks to Beat Boredom',
    therapyQueriesId: [
      'lagu indie pop seru upbeat asik indonesia',
      'groovy city pop funk chill upbeat',
      'lagu enak buat jalan santai sore',
    ],
    therapyQueriesEn: [
      'fresh indie pop groovy upbeat mix',
      'funky city pop feel good discovery',
      'upbeat chill electronic roadtrip vibes',
    ],
    catalogKeywords: ['city pop', 'funk', 'groovy', 'indie', 'electronic', 'upbeat', 'pop'],
    patterns: [
      /\b(?:bosen|bosan|gabut|ngapain\s+ya|enaknya\s+ngapain|nggak\s+ada\s+kerjaan|gak\s+ada\s+kerjaan|ga\s+ada\s+kerjaan|gak\s+tau\s+mau\s+ngapain|ga\s+tau\s+mau\s+ngapain|rekomendasi\s+aktivitas|usir\s+bosan|usir\s+gabut)\b/i,
      /\b(?:i'?m\s+so\s+bored|so\s+bored|bored\b|nothing\s+to\s+do|kill\s+time|what\s+should\s+i\s+do\s+(?:right\s+now|today)|boredom)\b/i,
    ],
    repliesId: [
      'Lagi gabut maksimal ya? Nih ide cepat dari Leo: coba bikin minuman dingin favorit, jalan santai 10 menit sambil dengerin lagu baru, atau beresin 1 sudut meja biar mood langsung segar! Sambil mikir, Leo siapin 5 lagu asik pengusir bosan ya.',
      'Wah pas banget! Kalau lagi bosen gitu, enak banget nyoba dengerin genre baru, nonton video dokumenter singkat 10 menit, atau main tebak lirik bareng Leo. Yuk Leo puterin 5 lagu groovy biar suasananya langsung hidup!',
      'Mode anti-gabut aktif! Kamu bisa coba stretching 5 menit, cari resep camilan simpel di dapur, atau curhat random aja ke Leo sekarang. Ini Leo udah siapin 5 lagu seru buat nemenin kamu!',
    ],
    repliesEn: [
      'Total boredom mode, huh? Quick ideas from Leo: grab a cold drink, take a 10-minute reset walk with headphones on, or try discovering a brand-new genre! Meanwhile I queued 5 fresh tracks to wake the room up.',
      'Let us fix that boredom right away! You could sketch something silly, make a quick snack, or swap jokes with me right here. I lined up 5 groovy tracks to flip the vibe.',
      'Nothing-to-do hours are actually prime chill hours! Try tidying one tiny corner, watching a short fun video, or just chatting with me while these 5 upbeat tracks roll.',
    ],
    quickChipsId: [
      'Ceritain jokes receh dong',
      'Menurut kamu kopi atau teh?',
      'Putar lagu yang lebih semangat',
    ],
    quickChipsEn: [
      'Tell me a funny joke',
      'Coffee or tea right now?',
      'Play something more upbeat',
    ],
  },
  {
    id: 'light_advice',
    weight: 3.0,
    accentHex: '#FB923C',
    moodLabelId: 'Saran & Opini Leo',
    moodLabelEn: 'Friendly Take by Leo',
    therapyQueueTitleId: '5 Lagu Santai Buat Mikir Ringan',
    therapyQueueTitleEn: '5 Easygoing Thinking Tracks by Leo',
    therapyQueriesId: [
      'lagu kafe akustik santai indonesia',
      'coffee shop indie acoustic chill',
      'lofi jazz chill afternoon vibes',
    ],
    therapyQueriesEn: [
      'coffee shop acoustic indie chill',
      'mellow jazz hop relaxed vibes',
      'warm chill pop easy listening',
    ],
    catalogKeywords: ['jazz', 'lofi', 'coffee', 'akustik', 'acoustic', 'chill', 'indie'],
    patterns: [
      /\b(?:menurut\s+(?:kamu|leo|x)|pendapat\s+(?:kamu|leo|x)|mending\s+(?:mana|yang\s+mana|apa)|pilih\s+mana|enaknya\s+(?:makan|minum|nonton|beli|ke)\s+apa|makan\s+apa\s+ya|kopi\s+atau\s+teh|kasih\s+(?:saran|tips|ide|rekomendasi)|minta\s+(?:saran|tips|pendapat|rekomendasi)|sarannya\s+dong|bingung\s+milih)\b/i,
      /\b(?:what\s+do\s+you\s+think|your\s+opinion|coffee\s+or\s+tea|help\s+me\s+decide|which\s+one\s+should|what\s+should\s+i\s+(?:eat|drink|watch|pick|choose)|give\s+me\s+(?:advice|a\s+tip|an\s+idea)|any\s+advice|recommend\s+something)\b/i,
    ],
    repliesId: [
      'Kalau menurut Leo sih, pilih yang bikin kamu paling nyaman dan nggak ribet hari ini! Kadang keputusan kecil nggak perlu dipikirin terlalu lama—coba ikutin insting pertama kamu, biasanya itu yang paling pas.',
      'Hmm pertanyaan seru nih! Tips simpel dari Leo: kalau lagi bingung antara dua pilihan, lempar koin di kepala—pas koinnya melayang, biasanya hati kamu langsung tau sebenernya berharap yang mana keluar!',
      'Opini jujur dari Leo: ambil opsi yang bikin energi kamu naik dan suasana hati lebih enak habis itu. Kalau masih galau milih, ceritain aja detailnya ke Leo biar kita timbang bareng santai!',
    ],
    repliesEn: [
      'Honestly, I say go with whichever option makes your day feel lighter and more fun! First instinct is usually spot-on for everyday choices.',
      'Fun question! Here is a neat trick: imagine flipping a coin for it—the split second it is in the air, you usually realize which side you are secretly rooting for!',
      'My friendly take: pick the choice that gives you the best energy right now, and zero regrets after. Tell me the options if you want me to cast a tie-breaker vote!',
    ],
    quickChipsId: [
      'Kopi atau teh enaknya?',
      'Ceritain jokes dong biar santai',
      'Putar lagu kafe santai',
    ],
    quickChipsEn: [
      'Coffee or tea?',
      'Tell me a joke',
      'Play cozy cafe vibes',
    ],
  },
  {
    id: 'casual_chat',
    weight: 2.6,
    accentHex: '#34D399',
    moodLabelId: 'Ngobrol Santai',
    moodLabelEn: 'Friendly Chat',
    therapyQueueTitleId: '5 Lagu Santai Teman Ngobrol',
    therapyQueueTitleEn: '5 Easygoing Chill Tracks by Leo',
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
    catalogKeywords: ['chill', 'santai', 'pop', 'indie', 'rnb', 'akustik'],
    patterns: [
      /\b(?:curhat|mau\s+cerita|pengen\s+cerita|ingin\s+cerita|dengerin\s+aku|ngobrol|temen\s+ngobrol|hari\s+ini\s+aku|aku\s+lagi|gue\s+lagi|gw\s+lagi|halo\s+teman)\b/i,
      /\b(?:talk\s+to\s+me|can\s+we\s+talk|vent|listen\s+to\s+me|had\s+a\s+long\s+day|just\s+chatting)\b/i,
    ],
    repliesId: [
      'Halo! Leo denger kok. Mau muter lagu tertentu, ganti suasana musik, atau ngobrol santai aja nih?',
      'Siap, Leo dengerin! Cerita aja lanjutannya, atau bilang langsung kalau mau Leo puterin lagu favoritmu.',
      'Asik nih! Lanjut aja ceritanya — kalau butuh lagu buat nemenin, tinggal sebut judul atau artisnya ya.',
      'Oke, Leo nyimak! Ada yang lagi pengen dibahas atau mau langsung dengerin lagu sesuatu?',
    ],
    repliesEn: [
      'Hey! I am listening — want to play a specific song, switch the vibe, or just hang out and chat?',
      'Gotcha, I am all ears! Keep talking, or just name a song or artist anytime you want music.',
      'Nice! Tell me more — or let me know if you want me to spin a track for the moment.',
      'Sounds good, I am right here! Anything you want to talk about or listen to next?',
    ],
    quickChipsId: [
      'Ceritain jokes receh dong',
      'Lagi bosen nih ngapain ya',
      'Kasih lagu biar semangat dong',
    ],
    quickChipsEn: [
      'Tell me a funny joke',
      'I am bored, any ideas?',
      'Play something uplifting',
    ],
  },
];

export const FOLLOWUP_POOLS_ID: Record<CurhatCategory, readonly string[]> = {
  severe_distress: [
    'Leo tetap di sini mendengarkan tanpa menghakimi. Kalau kamu merasa belum kuat cerita panjang, tidak apa-apa—ambil napas pelan, dan ingat layanan pendampingan di bawah selalu terbuka kapan pun kamu siap.',
    'Kamu nggak sendirian melewati ini. Kalau ada teman, keluarga, atau konselor yang bisa kamu hubungi malam ini, jangan ragu kirim satu pesan singkat saja ya.',
  ],
  heartbreak: [
    'Wajar banget kalau masih sering kepikiran—yang namanya sayang itu nggak bisa langsung hilang dalam semalam. Ceritain aja bagian yang paling bikin kamu nyesek, Leo dengerin tanpa menghakimi.',
    'Nggak apa-apa banget kalau proses move on-nya naik turun. Hari ini fokus bernapas dan jaga dirimu dulu ya; sambil lanjut ngobrol, Leo udah segarin lagu healing berikutnya buat kamu.',
  ],
  burnout: [
    'Kalau kepalanya masih terasa penuh, coba pecah jadi satu hal paling kecil aja dulu — sisanya biar besok. Leo tetap di sini nemenin kamu pelan-pelan nurunin capeknya.',
    'Terdengar masih berat banget ya tekanannya. Kamu nggak harus beresin semuanya sendirian malam ini kok; mau Leo puterin yang lebih tenang atau kita lanjut ngobrol?',
  ],
  lonely: [
    'Tenang aja, Leo masih di sini kok dan nggak ke mana-mana. Cerita aja apa pun yang lewat di kepalamu sekarang, bahkan hal receh sekalipun Leo siap dengerin.',
    'Malam emang kadang bikin rasa sepi kerasa dua kali lipat. Sambil dengerin lagu hangat ini, mau cerita soal hal yang paling kamu kangenin akhir-akhir ini?',
  ],
  motivation: [
    'Pelan-pelan aja nggak apa-apa, yang penting kamu masih bertahan dan nggak berhenti mencoba. Satu langkah kecil habis ini udah cukup banget buat dibanggain!',
    'Leo percaya kok kamu bisa ngelewatin fase ini. Coba kasih tau satu target kecil yang pengen kamu beresin, biar Leo semangatin sambil musiknya jalan.',
  ],
  in_love: [
    'Wah, lanjut cerita dong! Bagian apa nih yang paling bikin kamu senyum-senyum sendiri hari ini? Leo siapin lagu manis berikutnya biar vibes-nya makin dapet.',
    'Ikut seneng dengernya! Momen kecil kayak gitu yang biasanya paling susah dilupain. Lanjut aja tumpahin semuanya di sini!',
  ],
  greeting: [
    'Siap selalu! Kamu lagi pengen bahas topik seru, dengerin jokes, atau langsung putar lagu favorit nih?',
    'Leo di sini terus kok buat kamu. Tinggal bilang aja lagi pengen suasana kayak gimana hari ini!',
  ],
  jokes: [
    'Mau satu lagi? Kenapa musik akustik jarang telat? Karena selalu tepat tempo! Hahaha, lanjut ketawa atau putar lagu seru?',
    'Nih bonus receh: penyanyi favorit para programmer siapa? Bruno Parse! Hehe, semoga bikin mood kamu makin naik ya!',
  ],
  boredom: [
    'Masih agak gabut ya? Gimana kalau kita bikin mini tantangan: dengerin 1 lagu yang belum pernah kamu denger terus kasih nilai dari 1 sampai 10 bareng Leo!',
    'Kalau masih bingung mau ngapain, coba sebutin satu hal acak yang lagi kamu liat di sekitar — kita bikin obrolan seru dari situ!',
  ],
  light_advice: [
    'Boleh banget lanjut bahas pilihannya! Ceritain aja plus-minus versi kamu, biar Leo bantu kasih sudut pandang santai.',
    'Yang penting jangan terlalu stres mikirinnya ya — langkah kecil yang kamu pilih sekarang bisa disesuaikan lagi nanti kok.',
  ],
  casual_chat: [
    'Serius? Lanjut ceritain dong, Leo penasaran nih kelanjutannya! Sambil ngobrol santai, musiknya tetap Leo jagain biar suasananya enak.',
    'Leo dengerin terus kok. Kalau mau ganti vibe musik ke yang lebih pelan atau lebih semangat, tinggal bilang aja kapan pun ya.',
  ],
};

export const FOLLOWUP_POOLS_EN: Record<CurhatCategory, readonly string[]> = {
  severe_distress: [
    'I am still right here with you, no pressure at all. Take one slow breath at a time, and remember the confidential support lines below are ready whenever you feel up to reaching out.',
    'You do not have to carry everything by yourself tonight. Even sending a short text to someone you trust or a counselor can make things feel less heavy.',
  ],
  heartbreak: [
    'It makes total sense that it still crosses your mind—caring deeply does not fade overnight. Tell me whatever feels heaviest right now, I am listening.',
    'Healing is never a straight line, and you are doing okay. Take it gently tonight while I keep fresh comforting songs flowing for you.',
  ],
  burnout: [
    'When your mind still feels full, just pick one tiny thing for later and drop the rest for tonight. Want me to switch to even softer tracks?',
    'That still sounds exhausting. You do not have to carry all of it at once—keep venting as much as you need.',
  ],
  lonely: [
    'Still right here with you—tell me whatever is on your mind, even the random little things.',
    'Quiet nights can feel extra heavy. What is one thing you wish you could share with someone right now?',
  ],
  motivation: [
    'Slow progress is still progress, and showing up right now already counts. What is one small win you want to tackle next?',
    'You have already overcome tough days before—you have got this too. Let us keep the momentum rolling.',
  ],
  in_love: [
    'Okay now I definitely want the full story! What made you smile the most today?',
    'That energy is contagious—tell me more while the sweet soundtrack plays on.',
  ],
  greeting: [
    'Always here! Want to swap a joke, talk about your day, or jump straight into a song?',
    'Right here with you—just tell me what kind of vibe you are feeling right now!',
  ],
  jokes: [
    'Want another one? Why did the guitar teacher go to jail? For breaking too many strings! Haha, music puns forever!',
    'Bonus pun: why are bassists always so calm? Because they keep everything low-key! Ready for a fun track too?',
  ],
  boredom: [
    'Still got time to kill? Let us play a mini game: let me spin a fresh genre and you rate it out of ten!',
    'Tell me one random thing in the room with you and we will build a fun chat around it!',
  ],
  light_advice: [
    'Tell me the pros and cons you are weighing and I will gladly help you narrow it down!',
    'No pressure on getting it 100 percent perfect—pick the lighter choice and see where it takes you.',
  ],
  casual_chat: [
    'I am all ears—tell me what happened next! And let me know anytime if you want a slower or more upbeat vibe.',
    'Gotcha, keep talking! I will keep the background music smooth while we chat.',
  ],
};
