import type { VoiceCommandLanguage } from './intentParser';

export type CurhatCategory =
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

const WAKE_GREETINGS_ID: readonly string[] = [
  'Hai! Ada apa nih? Mau muter lagu atau cerita?',
  'Halo! X di sini, mau dengerin lagu apa atau lagi pengen ngobrol?',
  'Iya, hadir! Mau putar musik favorit atau curhat santai nih?',
  'Hai hai! X siap dengerin, ada yang bisa X bantuin sekarang?',
];

const WAKE_GREETINGS_EN: readonly string[] = [
  'Hey! What is up? Want to play a song or just chat?',
  'Hi there! X is here — want some music or feel like talking?',
  'Hey, I am listening! Ready for a track or a quick chat?',
  'Hello! What are we vibing to today, or want to talk?',
];

const lastWakeGreetingIdx: Record<VoiceCommandLanguage, number> = {
  'id-ID': -1,
  'en-US': -1,
};

/**
 * Returns a natural, varied wake-up greeting when the user calls "Hai X" / "Hello X".
 */
export function pickWakeGreeting(lang: VoiceCommandLanguage = 'id-ID'): string {
  const pool = lang === 'en-US' ? WAKE_GREETINGS_EN : WAKE_GREETINGS_ID;
  const nextIdx = (lastWakeGreetingIdx[lang] + 1) % pool.length;
  lastWakeGreetingIdx[lang] = nextIdx;
  return pool[nextIdx] || pool[0];
}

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
    id: 'greeting',
    weight: 3.2,
    accentHex: '#C4F135',
    moodLabelId: 'Sapaan Hangat',
    moodLabelEn: 'Friendly Hello',
    therapyQueueTitleId: '5 Lagu Asik Buat Mulai Hari',
    therapyQueueTitleEn: '5 Feel-Good Starter Tracks by X',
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
    patterns: [
      /^(?:hai|halo|hallo|helo|hello|hey|hei|hi|yo|oy|p|tes|test|pagi|siang|sore|malam)(?:\s+(?:x|eks|ex|bro|sis|sob|teman|bestie|semua))?\s*[!.,?]*$/i,
      /\b(?:apa\s+kabar|gimana\s+kabar(?:mu|nya)?|kabar(?:mu)?\s+gimana|lagi\s+apa(?:\s+nih)?|lagi\s+ngapain|siapa\s+kamu|kamu\s+siapa|nama\s+kamu\s+siapa|kamu\s+bisa\s+apa|selamat\s+(?:pagi|siang|sore|malam)|makasih(?:\s+ya|\s+banyak|\s+x)?|terima\s+kasih(?:\s+ya|\s+banyak|\s+x)?|mantap\s+x|keren\s+x)\b/i,
      /\b(?:how\s+are\s+you|how'?s\s+it\s+going|what'?s\s+up|wassup|sup\b|who\s+are\s+you|what'?s\s+your\s+name|what\s+is\s+your\s+name|what\s+can\s+you\s+do|good\s+(?:morning|afternoon|evening|night)|thank\s+you(?:\s+x)?|thanks(?:\s+x)?|nice\s+to\s+meet\s+you)\b/i,
    ],
    repliesId: [
      'Hai! X kabar baik banget nih, selalu siap nemenin kamu. Kamu gimana hari ini? Mau dengerin lagu tertentu atau ngobrol santai dulu?',
      'Halo sahabat! Seneng banget disapa sama kamu. Lagi pengen muter musik apa nih, atau mau cerita-cerita seru hari ini?',
      'Hai hai! X di sini standby penuh buat kamu. Ada lagu yang lagi nyangkut di kepala atau lagi pengen ngobrol receh aja?',
      'Halo! Hari ini vibes kamu lagi kayak gimana nih? Bilang aja mau lagu santai, semangat, atau sekadar tukar cerita bareng X!',
    ],
    repliesEn: [
      'Hey there! I am doing great and always ready to hang out. How is your day going so far? Want a song or a quick chat?',
      'Hi friend! So glad you popped in. What kind of mood are we in today — music, jokes, or just catching up?',
      'Hello! X is right here with you. Got a track stuck in your head, or just feel like chatting for a bit?',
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
    therapyQueueTitleEn: '5 Upbeat Feel-Good Tracks by X',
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
    patterns: [
      /\b(?:bosen|bosan|gabut|ngapain\s+ya|enaknya\s+ngapain|nggak\s+ada\s+kerjaan|gak\s+ada\s+kerjaan|ga\s+ada\s+kerjaan|gak\s+tau\s+mau\s+ngapain|ga\s+tau\s+mau\s+ngapain|rekomendasi\s+aktivitas|usir\s+bosan|usir\s+gabut)\b/i,
      /\b(?:i'?m\s+so\s+bored|so\s+bored|bored\b|nothing\s+to\s+do|kill\s+time|what\s+should\s+i\s+do\s+(?:right\s+now|today)|boredom)\b/i,
    ],
    repliesId: [
      'Lagi gabut maksimal ya? Nih ide cepat dari X: coba bikin minuman dingin favorit, jalan santai 10 menit sambil dengerin lagu baru, atau beresin 1 sudut meja biar mood langsung segar! Sambil mikir, X siapin 5 lagu asik pengusir bosan ya.',
      'Wah pas banget! Kalau lagi bosen gitu, enak banget nyoba dengerin genre baru, nonton video dokumenter singkat 10 menit, atau main tebak-tebakan receh bareng X. Yuk X puterin 5 lagu groovy biar suasananya langsung hidup!',
      'Mode anti-gabut aktif! Kamu bisa coba stretching 5 menit, cari resep camilan simpel di dapur, atau curhat random aja ke X sekarang. Ini X udah siapin 5 lagu seru buat nemenin kamu!',
    ],
    repliesEn: [
      'Total boredom mode, huh? Quick ideas from X: grab a cold drink, take a 10-minute reset walk with headphones on, or try discovering a brand-new genre! Meanwhile I queued 5 fresh tracks to wake the room up.',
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
    moodLabelId: 'Saran & Opini X',
    moodLabelEn: 'Friendly Take by X',
    therapyQueueTitleId: '5 Lagu Santai Buat Mikir Ringan',
    therapyQueueTitleEn: '5 Easygoing Thinking Tracks by X',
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
    patterns: [
      /\b(?:menurut\s+(?:kamu|x)|pendapat\s+(?:kamu|x)|mending\s+(?:mana|yang\s+mana|apa)|pilih\s+mana|enaknya\s+(?:makan|minum|nonton|beli|ke)\s+apa|makan\s+apa\s+ya|kopi\s+atau\s+teh|kasih\s+(?:saran|tips|ide|rekomendasi)|minta\s+(?:saran|tips|pendapat|rekomendasi)|sarannya\s+dong|bingung\s+milih)\b/i,
      /\b(?:what\s+do\s+you\s+think|your\s+opinion|coffee\s+or\s+tea|help\s+me\s+decide|which\s+one\s+should|what\s+should\s+i\s+(?:eat|drink|watch|pick|choose)|give\s+me\s+(?:advice|a\s+tip|an\s+idea)|any\s+advice|recommend\s+something)\b/i,
    ],
    repliesId: [
      'Kalau menurut X sih, pilih yang bikin kamu paling nyaman dan nggak ribet hari ini! Kadang keputusan kecil nggak perlu dipikirin terlalu lama—coba ikutin insting pertama kamu, biasanya itu yang paling pas.',
      'Hmm pertanyaan seru nih! Tips simpel dari X: kalau lagi bingung antara dua pilihan, lempar koin di kepala—pas koinnya melayang, biasanya hati kamu langsung tau sebenernya berharap yang mana keluar!',
      'Opini jujur dari X: ambil opsi yang bikin energi kamu naik dan suasana hati lebih enak habis itu. Kalau masih galau milih, ceritain aja detailnya ke X biar kita timbang bareng santai!',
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
      /\b(?:curhat|mau\s+cerita|pengen\s+cerita|ingin\s+cerita|dengerin\s+aku|ngobrol|temen\s+ngobrol|hari\s+ini\s+aku|aku\s+lagi|gue\s+lagi|gw\s+lagi|halo\s+teman)\b/i,
      /\b(?:talk\s+to\s+me|can\s+we\s+talk|vent|listen\s+to\s+me|had\s+a\s+long\s+day|just\s+chatting)\b/i,
    ],
    repliesId: [
      'Halo! X denger kok. Mau muter lagu tertentu, ganti suasana musik, atau ngobrol santai aja nih?',
      'Siap, X dengerin! Cerita aja lanjutannya, atau bilang langsung kalau mau X puterin lagu favoritmu.',
      'Asik nih! Lanjut aja ceritanya — kalau butuh lagu buat nemenin, tinggal sebut judul atau artisnya ya.',
      'Oke, X nyimak! Ada yang lagi pengen dibahas atau mau langsung dengerin lagu sesuatu?',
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

const CURHAT_LANGUAGE_ID_RE =
  /\b(aku|gue|gw|kamu|dia|lagi|banget|dong|sih|nih|kok|udah|nggak|gak|ga|capek|galau|sedih|putus|pacar|mantan|rindu|kangen|semangat|curhat|cerita|sepi|kesepian|capai|lelah|bosan|bosen|gabut|temenin|makasih|sayang|cinta|hati|siapa|apa|kabar|menurut|mending|ngapain|makan|minum|kopi|teh|lucu|receh|bercanda|hujan|hari|malam|pagi|sore|saran|tips)\b/i;

const CURHAT_LANGUAGE_EN_RE =
  /\b(i'm|im|feeling|feel|broke|heartbroken|tired|stressed|overwhelmed|lonely|alone|motivation|crush|love|bored|talk|vent|friend|today|sad|anxious|happy|thank|thanks|who|are|you|joke|jokes|funny|laugh|what|should|morning|afternoon|evening|night|advice|recommend|coffee|tea|doing|hey|hi|hello|sup|wassup|good|nice|cool|awesome|tell|about|name|why|how|maybe|eat|food|movie|game|weather)\b/i;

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

  // Natural free-chat zero dead-end: ANY meaningful non-empty utterance with letters/digits
  // falls into contextual casual_chat instead of a dead-end "unknown" error.
  const alnumChars = clean.replace(/[^a-z0-9]/gi, '');
  if (alnumChars.length >= 2) {
    return {
      isCurhat: true,
      category: 'casual_chat',
      confidence: 0.56,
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

export interface CurhatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  category?: CurhatCategory;
  moodLabel?: string;
  accentHex?: string;
  track?: {
    id: string;
    title: string;
    artist: string;
  };
}

export const MAX_CURHAT_HISTORY_TURNS = 10;

export function appendCurhatTurn(
  history: readonly CurhatTurn[],
  turn: Omit<CurhatTurn, 'id' | 'timestamp'> & { id?: string; timestamp?: number }
): CurhatTurn[] {
  const nextTurn: CurhatTurn = {
    id: turn.id || `turn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    role: turn.role,
    text: turn.text,
    timestamp: turn.timestamp ?? Date.now(),
    category: turn.category,
    moodLabel: turn.moodLabel,
    accentHex: turn.accentHex,
    track: turn.track,
  };
  return [...history, nextTurn].slice(-MAX_CURHAT_HISTORY_TURNS);
}

const FOLLOWUP_STILL_HEAVY_RE =
  /\b(?:iya\s+nih|masih\s+kepikiran|masih\s+sedih|masih\s+capek|masih\s+berat|belum\s+bisa|susah\s+banget|terus\s+gimana|aku\s+bingung|rasanya\s+sama|still\s+hurts|still\s+thinking|still\s+tired|so\s+hard|what\s+should\s+i\s+do|keep\s+thinking)\b/i;

const FOLLOWUP_WANT_UPBEAT_RE =
  /\b(?:lebih\s+semangat|biar\s+semangat|ganti\s+yang\s+semangat|upbeat|biar\s+happy|biar\s+seneng|biar\s+makin\s+kuat|feel\s+stronger|more\s+upbeat|cheer\s+up)\b/i;

const FOLLOWUP_WANT_CALM_RE =
  /\b(?:lebih\s+tenang|biar\s+tenang|lebih\s+adem|lebih\s+pelan|biar\s+tidur|help\s+me\s+sleep|something\s+calm|wind\s+down|more\s+calming)\b/i;

const FOLLOWUP_TALK_MORE_RE =
  /\b(?:cerita\s+lagi|cerita\s+lebih\s+banyak|dengerin\s+lagi|ngobrol\s+lagi|talk\s+a\s+bit\s+more|tell\s+you\s+more|gush\s+a\s+little)\b/i;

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

  let replyText = pool[nextIdx] || pool[0];

  // Contextual polish for mic tests, user corrections, identity, thanks, and A-vs-B choices
  if (/^(?:(?:tes|test|testing|cek|check)(?:\s+(?:sound|mic|1\s*2\s*3|satu\s+dua\s+tiga))?|1\s*2\s*3|satu\s+dua\s+tiga|halo\s+halo)[\s!?.]*$/i.test(userText.trim())) {
    replyText = isEn
      ? 'Loud and clear! X is ready — tell me a song to play or ask anything.'
      : 'Masuk, suaramu jelas banget! X siap — mau putar lagu apa sekarang?';
  } else if (
    /\b(?:ngaco|plenger|salah\s+lagu|bukan\s+itu|bukan\s+gitu|gak\s+nyambung|ga\s+nyambung|nggak\s+nyambung|kok\s+gitu|apa\s+sih|maksudnya\s+apa|wrong\s+song|not\s+that|makes\s+no\s+sense)\b/i.test(
      userText
    )
  ) {
    replyText = isEn
      ? 'My bad! Tell me the exact song title like "play Starboy" or a quick control like "skip" or "pause" and I will get it right.'
      : 'Maaf kalau X kurang tepat barusan! Coba sebut langsung judulnya, misalnya "putar lagu Kartonyono Medot Janji", atau perintah seperti "lanjut" dan "jeda".';
  } else if (
    category === 'greeting' &&
    /\b(?:siapa\s+kamu|kamu\s+siapa|nama\s+kamu|kamu\s+bisa\s+apa|who\s+are\s+you|what'?s\s+your\s+name|what\s+is\s+your\s+name|what\s+can\s+you\s+do)\b/i.test(
      userText
    )
  ) {
    const identityPool = isEn
      ? [
          'I am X, your ReFourX music companion! Ask me to play songs, skip, change speed, set a sleep timer, or just chat anytime.',
          'Hey! My name is X — your personal music buddy inside ReFourX. I can play tracks, match your mood, or hang out and talk whenever you want!',
        ]
      : [
          'Kenalin, aku X — asisten suara di ReFourX! Kamu bisa suruh aku putar lagu, atur volume atau kecepatan, setel sleep timer, sampai ngobrol santai kapan aja.',
          'Aku X, teman musik kamu di ReFourX! Tinggal bilang aja mau putar lagu apa, ganti mood, atau sekadar ngobrol santai.',
        ];
    replyText = identityPool[nextIdx % identityPool.length];
  } else if (
    category === 'greeting' &&
    /\b(?:makasih|terima\s+kasih|thank\s+you|thanks)\b/i.test(userText)
  ) {
    replyText = isEn
      ? 'Anytime! Just call me whenever you want another song or a quick chat.'
      : 'Sama-sama! Panggil X lagi aja kapan pun mau putar lagu atau ngobrol ya.';
  } else if (category === 'light_advice') {
    const choiceMatch = userText.match(
      /(?:mending|pilih|enaknya|menurut\s+kamu|should\s+i\s+(?:pick|choose|have|get|drink|eat))?\s*([a-z0-9\s]{2,24}?)\s+(?:atau|or)\s+([a-z0-9\s]{2,24}?)[?!.,]*$/i
    );
    if (choiceMatch) {
      const optA = choiceMatch[1].replace(/^(?:yang|antara|between)\s+/i, '').trim();
      const optB = choiceMatch[2].replace(/\s+(?:ya|dong|nih|sih|enaknya|right\s+now)$/i, '').trim();
      if (optA.length >= 2 && optB.length >= 2) {
        const picked = (userText.length + nextIdx) % 2 === 0 ? optA : optB;
        const other = picked === optA ? optB : optA;
        replyText = isEn
          ? `Tough call, but I would go with ${picked} right now! You can always save ${other} for later. What do you think?`
          : `Kalau kata X sih pilih ${picked} dulu sekarang biar makin pas, nanti ${other} bisa nyusul belakangan. Setuju nggak?`;
      }
    }
  }

  return {
    category,
    language,
    moodLabel: isEn ? profile.moodLabelEn : profile.moodLabelId,
    accentHex: profile.accentHex,
    replyText,
    ttsText: toNaturalTtsText(replyText),
    therapyQueries: isEn ? [...profile.therapyQueriesEn] : [...profile.therapyQueriesId],
    therapyQueueTitle: isEn ? profile.therapyQueueTitleEn : profile.therapyQueueTitleId,
    quickChips: isEn
      ? ([...profile.quickChipsEn] as [string, string, string])
      : ([...profile.quickChipsId] as [string, string, string]),
  };
}

/**
 * Multi-turn 10-turn context-aware reply generator (100% on-device, zero API).
 * Remembers the active conversation mood/topic so follow-ups like "iya nih, masih kepikiran terus"
 * or "ganti yang lebih semangat dong" continue smoothly without repeating opening greetings.
 */
export function generateContextualCurhatReply(
  userText: string,
  history: readonly CurhatTurn[],
  preferredLang?: VoiceCommandLanguage,
  forcedCategory?: CurhatCategory
): CurhatReply {
  const recentAssistant = [...history]
    .reverse()
    .find((t) => t.role === 'assistant' && t.category);
  const priorCategory = recentAssistant?.category;
  const isFollowUpTurn = history.length >= 2 && Boolean(priorCategory);

  const detected = detectCurhatInput(userText, preferredLang);
  const language = preferredLang || detected.language;
  const isEn = language === 'en-US';

  // Detect vibe-shift requests mid-conversation
  if (isFollowUpTurn && FOLLOWUP_WANT_UPBEAT_RE.test(userText)) {
    const base = generateCurhatReply(userText, language, 'motivation');
    const replyText = isEn
      ? 'Got it — switching gears right now! Let us lift the room with something brighter and stronger so your energy comes back.'
      : 'Siap, kita ubah suasananya sekarang! X langsung ganti antrean ke lagu yang lebih cerah dan bertenaga biar mood kamu naik pelan-pelan.';
    return {
      ...base,
      replyText,
      ttsText: toNaturalTtsText(replyText),
      quickChips: isEn
        ? ['Play even faster!', 'Set sleep timer 30m', 'Show lyrics mode']
        : ['Putar lebih kenceng lagi!', 'Setel sleep timer 30 menit', 'Nyalain mode lirik'],
    };
  }

  if (isFollowUpTurn && FOLLOWUP_WANT_CALM_RE.test(userText)) {
    const base = generateCurhatReply(userText, language, 'burnout');
    const replyText = isEn
      ? 'Okay, slowing everything down for you. Close your eyes for a bit while I queue softer, calmer acoustic tracks.'
      : 'Oke, kita pelanin ritmenya ya. Sandaran santai aja dulu, X langsung siapin lagu yang lebih adem dan lembut biar kepalamu tenang.';
    return {
      ...base,
      replyText,
      ttsText: toNaturalTtsText(replyText),
      quickChips: isEn
        ? ['Set sleep timer 30 minutes', 'Something warmer', 'I am feeling better']
        : ['Setel sleep timer 30 menit', 'Lagu lebih hangat lagi', 'Makasih X, udah agak lega'],
    };
  }

  if (isFollowUpTurn && (FOLLOWUP_STILL_HEAVY_RE.test(userText) || FOLLOWUP_TALK_MORE_RE.test(userText))) {
    const targetCategory =
      forcedCategory || (detected.confidence >= 0.65 ? detected.category : priorCategory || 'casual_chat');
    const base = generateCurhatReply(userText, language, targetCategory);

    const followUpPoolsId: Record<CurhatCategory, string[]> = {
      heartbreak: [
        'Wajar banget kalau masih sering kepikiran—yang namanya sayang itu nggak bisa langsung hilang dalam semalam. Ceritain aja bagian yang paling bikin kamu nyesek, X dengerin tanpa menghakimi.',
        'Nggak apa-apa banget kalau proses move on-nya naik turun. Hari ini fokus bernapas dan jaga dirimu dulu ya; sambil lanjut ngobrol, X udah segarin lagu healing berikutnya buat kamu.',
      ],
      burnout: [
        'Kalau kepalanya masih terasa penuh, coba pecah jadi satu hal paling kecil aja dulu — sisanya biar besok. X tetap di sini nemenin kamu pelan-pelan nurunin capeknya.',
        'Terdengar masih berat banget ya tekanannya. Kamu nggak harus beresin semuanya sendirian malam ini kok; mau X puterin yang lebih tenang atau kita lanjut ngobrol?',
      ],
      lonely: [
        'Tenang aja, X masih di sini kok dan nggak ke mana-mana. Cerita aja apa pun yang lewat di kepalamu sekarang, bahkan hal receh sekalipun X siap dengerin.',
        'Malam emang kadang bikin rasa sepi kerasa dua kali lipat. Sambil dengerin lagu hangat ini, mau cerita soal hal yang paling kamu kangenin akhir-akhir ini?',
      ],
      motivation: [
        'Pelan-pelan aja nggak apa-apa, yang penting kamu masih bertahan dan nggak berhenti mencoba. Satu langkah kecil habis ini udah cukup banget buat dibanggain!',
        'X percaya kok kamu bisa ngelewatin fase ini. Coba kasih tau satu target kecil yang pengen kamu beresin, biar X semangatin sambil musiknya jalan.',
      ],
      in_love: [
        'Wah, lanjut cerita dong! Bagian apa nih yang paling bikin kamu senyum-senyum sendiri hari ini? X siapin lagu manis berikutnya biar vibes-nya makin dapet.',
        'Ikut seneng dengernya! Momen kecil kayak gitu yang biasanya paling susah dilupain. Lanjut aja tumpahin semuanya di sini!',
      ],
      greeting: [
        'Siap selalu! Kamu lagi pengen bahas topik seru, dengerin jokes, atau langsung putar lagu favorit nih?',
        'X di sini terus kok buat kamu. Tinggal bilang aja lagi pengen suasana kayak gimana hari ini!',
      ],
      jokes: [
        'Mau satu lagi? Kenapa musik akustik jarang telat? Karena selalu tepat tempo! Hahaha, lanjut ketawa atau putar lagu seru?',
        'Nih bonus receh: penyanyi favorit para programmer siapa? Bruno Parse! Hehe, semoga bikin mood kamu makin naik ya!',
      ],
      boredom: [
        'Masih agak gabut ya? Gimana kalau kita bikin mini tantangan: dengerin 1 lagu yang belum pernah kamu denger terus kasih nilai dari 1 sampai 10 bareng X!',
        'Kalau masih bingung mau ngapain, coba sebutin satu hal acak yang lagi kamu liat di sekitar — kita bikin obrolan seru dari situ!',
      ],
      light_advice: [
        'Boleh banget lanjut bahas pilihannya! Ceritain aja plus-minus versi kamu, biar X bantu kasih sudut pandang santai.',
        'Yang penting jangan terlalu stres mikirinnya ya — langkah kecil yang kamu pilih sekarang bisa disesuaikan lagi nanti kok.',
      ],
      casual_chat: [
        'Serius? Lanjut ceritain dong, X penasaran nih kelanjutannya! Sambil ngobrol santai, musiknya tetap X jagain biar suasananya enak.',
        'X dengerin terus kok. Kalau mau ganti vibe musik ke yang lebih pelan atau lebih semangat, tinggal bilang aja kapan pun ya.',
      ],
    };

    const followUpPoolsEn: Record<CurhatCategory, string[]> = {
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
        'Want another one? Why did the guitar teacher go to jail? For fingering A minor—no wait, for breaking too many strings! Haha, music puns forever!',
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

    const pool = isEn ? followUpPoolsEn[targetCategory] : followUpPoolsId[targetCategory];
    const replyText = pool[history.length % pool.length] || base.replyText;

    return {
      ...base,
      replyText,
      ttsText: toNaturalTtsText(replyText),
      quickChips: isEn
        ? ['Switch to more upbeat', 'Play something calmer', 'Set sleep timer 30m']
        : ['Ganti yang lebih semangat', 'Kasih lagu lebih tenang', 'Setel sleep timer 30 menit'],
    };
  }

  // Standard turn or topic switch: inherit prior category if user gave a short ambiguous continuation
  const resolvedCategory =
    forcedCategory ||
    (detected.confidence > 0 ? detected.category : priorCategory || 'casual_chat');
  return generateCurhatReply(userText, language, resolvedCategory);
}
