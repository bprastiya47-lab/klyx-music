/**
 * KLYX Automatic Festival, Holiday & Birthday Theme Engine (2025–2030).
 * Supports fixed Gregorian holidays, Lunar (Imlek/Waisak), Saka (Nyepi),
 * Hijri Islamic celebrations (Ramadhan, Idul Fitri, Idul Adha, Tahun Baru Islam, Maulid Nabi),
 * personalized user Birthdays, and manual preview override from Settings.
 */

export type FestivalThemeId =
  | 'none'
  | 'birthday'
  | 'new-year'
  | 'imlek'
  | 'islamic'
  | 'christmas'
  | 'nyepi-waisak'
  | 'independence-id';

export type FestivalPreviewMode = 'auto' | FestivalThemeId;

export type FestivalParticleStyle =
  | 'none'
  | 'confetti'
  | 'sparkles'
  | 'lantern-gold'
  | 'crescent-stars'
  | 'snow'
  | 'lotus'
  | 'ribbon';

export interface FestivalThemeSpec {
  id: FestivalThemeId;
  name: string;
  badgeLabel: string;
  greeting: string;
  subtitle: string;
  accentHex: string;
  secondaryHex: string;
  bannerGradient: string;
  particleStyle: FestivalParticleStyle;
  shelfId: string;
  shelfTitle: string;
  shelfSubtitle: string;
  shelfSeeds: string[];
}

export const FESTIVAL_PREVIEW_OPTIONS: Array<{ id: FestivalPreviewMode; label: string }> = [
  { id: 'auto', label: 'Otomatis (Sesuai Tanggal)' },
  { id: 'none', label: 'Normal KLYX' },
  { id: 'birthday', label: 'Ulang Tahun' },
  { id: 'new-year', label: 'New Year' },
  { id: 'christmas', label: 'Natal' },
  { id: 'imlek', label: 'Gong Xi Fa Cai' },
  { id: 'islamic', label: 'Idul Fitri / Ramadhan' },
  { id: 'nyepi-waisak', label: 'Nyepi & Waisak' },
  { id: 'independence-id', label: '17 Agustus' },
];

interface DateWindow {
  start: string; // YYYY-MM-DD
  end: string; // YYYY-MM-DD
  label?: string;
}

const IMLEK_WINDOWS: DateWindow[] = [
  { start: '2025-01-27', end: '2025-02-02' },
  { start: '2026-02-15', end: '2026-02-21' },
  { start: '2027-02-04', end: '2027-02-10' },
  { start: '2028-01-24', end: '2028-01-30' },
  { start: '2029-02-11', end: '2029-02-17' },
  { start: '2030-02-01', end: '2030-02-07' },
];

const ISLAMIC_WINDOWS: DateWindow[] = [
  // Ramadhan & Idul Fitri
  { start: '2025-03-01', end: '2025-03-29', label: 'Ramadhan' },
  { start: '2025-03-30', end: '2025-04-04', label: 'Idul Fitri' },
  { start: '2026-02-18', end: '2026-03-19', label: 'Ramadhan' },
  { start: '2026-03-20', end: '2026-03-24', label: 'Idul Fitri' },
  { start: '2027-02-08', end: '2027-03-08', label: 'Ramadhan' },
  { start: '2027-03-09', end: '2027-03-13', label: 'Idul Fitri' },
  { start: '2028-01-28', end: '2028-02-25', label: 'Ramadhan' },
  { start: '2028-02-26', end: '2028-03-01', label: 'Idul Fitri' },
  { start: '2029-01-16', end: '2029-02-13', label: 'Ramadhan' },
  { start: '2029-02-14', end: '2029-02-18', label: 'Idul Fitri' },
  { start: '2030-01-05', end: '2030-02-03', label: 'Ramadhan' },
  { start: '2030-02-04', end: '2030-02-08', label: 'Idul Fitri' },
  // Idul Adha
  { start: '2025-06-05', end: '2025-06-08', label: 'Idul Adha' },
  { start: '2026-05-26', end: '2026-05-29', label: 'Idul Adha' },
  { start: '2027-05-15', end: '2027-05-18', label: 'Idul Adha' },
  { start: '2028-05-04', end: '2028-05-07', label: 'Idul Adha' },
  { start: '2029-04-23', end: '2029-04-26', label: 'Idul Adha' },
  { start: '2030-04-12', end: '2030-04-15', label: 'Idul Adha' },
  // Tahun Baru Islam (1 Muharram)
  { start: '2025-06-26', end: '2025-06-28', label: 'Tahun Baru Islam' },
  { start: '2026-06-16', end: '2026-06-18', label: 'Tahun Baru Islam' },
  { start: '2027-06-05', end: '2027-06-07', label: 'Tahun Baru Islam' },
  { start: '2028-05-24', end: '2028-05-26', label: 'Tahun Baru Islam' },
  { start: '2029-05-14', end: '2029-05-16', label: 'Tahun Baru Islam' },
  { start: '2030-05-03', end: '2030-05-05', label: 'Tahun Baru Islam' },
  // Maulid Nabi
  { start: '2025-09-04', end: '2025-09-06', label: 'Maulid Nabi' },
  { start: '2026-08-24', end: '2026-08-26', label: 'Maulid Nabi' },
  { start: '2027-08-14', end: '2027-08-16', label: 'Maulid Nabi' },
  { start: '2028-08-02', end: '2028-08-04', label: 'Maulid Nabi' },
  { start: '2029-07-23', end: '2029-07-25', label: 'Maulid Nabi' },
  { start: '2030-07-12', end: '2030-07-14', label: 'Maulid Nabi' },
];

const NYEPI_WAISAK_WINDOWS: DateWindow[] = [
  // Nyepi
  { start: '2025-03-28', end: '2025-03-30', label: 'Hari Raya Nyepi' },
  { start: '2026-03-18', end: '2026-03-20', label: 'Hari Raya Nyepi' },
  { start: '2027-03-08', end: '2027-03-10', label: 'Hari Raya Nyepi' },
  { start: '2028-03-25', end: '2028-03-27', label: 'Hari Raya Nyepi' },
  { start: '2029-03-14', end: '2029-03-16', label: 'Hari Raya Nyepi' },
  { start: '2030-03-04', end: '2030-03-06', label: 'Hari Raya Nyepi' },
  // Waisak
  { start: '2025-05-11', end: '2025-05-13', label: 'Hari Raya Waisak' },
  { start: '2026-05-30', end: '2026-06-01', label: 'Hari Raya Waisak' },
  { start: '2027-05-19', end: '2027-05-21', label: 'Hari Raya Waisak' },
  { start: '2028-05-08', end: '2028-05-10', label: 'Hari Raya Waisak' },
  { start: '2029-05-26', end: '2029-05-28', label: 'Hari Raya Waisak' },
  { start: '2030-05-16', end: '2030-05-18', label: 'Hari Raya Waisak' },
];

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function findWindow(iso: string, windows: DateWindow[]): DateWindow | null {
  for (const w of windows) {
    if (iso >= w.start && iso <= w.end) return w;
  }
  return null;
}

export function isBirthdayToday(birthDateIso?: string | null, now = new Date()): boolean {
  if (!birthDateIso) return false;
  const trimmed = birthDateIso.trim();
  const match = trimmed.match(/^(?:(\d{4})-)?(\d{2})-(\d{2})$/);
  if (!match) return false;
  const month = Number(match[2]);
  const day = Number(match[3]);
  return now.getMonth() + 1 === month && now.getDate() === day;
}

export function computeBirthdayAge(birthDateIso?: string | null, now = new Date()): number | null {
  if (!birthDateIso) return null;
  const match = birthDateIso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  if (!Number.isFinite(year) || year < 1900 || year > now.getFullYear()) return null;
  const age = now.getFullYear() - year;
  return age > 0 && age < 130 ? age : null;
}

const BIRTHDAY_SHOWN_KEY = 'klyx_birthday_celebrated_year_v1';

export function hasBirthdayCelebratedThisYear(now = new Date()): boolean {
  try {
    return localStorage.getItem(BIRTHDAY_SHOWN_KEY) === String(now.getFullYear());
  } catch {
    return false;
  }
}

export function markBirthdayCelebratedThisYear(now = new Date()): void {
  try {
    localStorage.setItem(BIRTHDAY_SHOWN_KEY, String(now.getFullYear()));
  } catch {
    // Ignore storage quota
  }
}

export function getFestivalSpec(
  id: FestivalThemeId,
  opts: { listenerName?: string; subLabel?: string } = {}
): FestivalThemeSpec | null {
  const safeName = (opts.listenerName || 'Pendengar').trim();
  switch (id) {
    case 'none':
      return null;
    case 'birthday':
      return {
        id: 'birthday',
        name: 'Ulang Tahun',
        badgeLabel: 'HARI SPESIALMU',
        greeting: `Selamat Ulang Tahun, ${safeName}!`,
        subtitle: 'Semoga tahun barumu dipenuhi melodi terbaik dan momen tak terlupakan bersama KLYX.',
        accentHex: '#B8F21D',
        secondaryHex: '#F5C451',
        bannerGradient:
          'linear-gradient(135deg, rgba(184,242,29,0.22) 0%, rgba(245,196,81,0.16) 52%, rgba(10,12,10,0.94) 100%)',
        particleStyle: 'confetti',
        shelfId: 'festival-birthday',
        shelfTitle: 'Birthday Mix Spesial Untukmu',
        shelfSubtitle: 'Soundtrack perayaan ulang tahun dan lagu-lagu penuh energi positif',
        shelfSeeds: [
          'Katy Perry Birthday',
          'Bruno Mars Uptown Funk',
          'Tulus Monokrom',
          'Pharrell Williams Happy',
          'RAN Pandangan Pertama',
          'Coldplay Viva La Vida',
          'Hivi Pelangi',
          'Dua Lipa Levitating',
        ],
      };
    case 'new-year':
      return {
        id: 'new-year',
        name: 'Tahun Baru',
        badgeLabel: 'NEW YEAR EDITION',
        greeting: `Selamat Tahun Baru, ${safeName}!`,
        subtitle: 'Awali babak baru dengan dentuman energi, countdown party, dan resolusi musik terbaik.',
        accentHex: '#F5C451',
        secondaryHex: '#B8F21D',
        bannerGradient:
          'linear-gradient(135deg, rgba(245,196,81,0.22) 0%, rgba(184,242,29,0.14) 50%, rgba(8,8,10,0.94) 100%)',
        particleStyle: 'sparkles',
        shelfId: 'festival-new-year',
        shelfTitle: 'New Year Party & Countdown Mix',
        shelfSubtitle: 'Anthem pesta pergantian tahun, dance floor hits, dan euforia malam',
        shelfSeeds: [
          'The Weeknd Blinding Lights',
          'Calvin Harris Summer',
          'Dua Lipa Don t Start Now',
          'Avicii Wake Me Up',
          'Weird Genius Lathi',
          'Bruno Mars 24K Magic',
          'Daft Punk One More Time',
          'Nidji Laskar Pelangi',
        ],
      };
    case 'imlek':
      return {
        id: 'imlek',
        name: 'Gong Xi Fa Cai',
        badgeLabel: 'IMLEK FESTIVE',
        greeting: `Gong Xi Fa Cai, ${safeName}!`,
        subtitle: 'Semoga keberuntungan, kesehatan, dan harmoni selalu menyertai setiap langkahmu.',
        accentHex: '#EF4444',
        secondaryHex: '#F5C451',
        bannerGradient:
          'linear-gradient(135deg, rgba(239,68,68,0.24) 0%, rgba(245,196,81,0.16) 52%, rgba(12,8,8,0.95) 100%)',
        particleStyle: 'lantern-gold',
        shelfId: 'festival-imlek',
        shelfTitle: 'Gong Xi Fa Cai & Mandopop Festive',
        shelfSubtitle: 'Melodi Imlek klasik, Mandopop hangat, dan perayaan keberuntungan',
        shelfSeeds: [
          'Andy Lau Gong Xi Fa Cai',
          'Jay Chou Qing Hua Ci',
          'Teresa Teng Tian Mi Mi',
          'Eric Chou Ni Hao Bu Hao',
          'JJ Lin Jiang Nan',
          'G.E.M. Guang Nian Zhi Wai',
          'Faye Wong Hong Dou',
          'Michael Guang Liang Tong Hua',
        ],
      };
    case 'islamic': {
      const occasion = opts.subLabel || 'Ramadhan & Idul Fitri';
      return {
        id: 'islamic',
        name: occasion,
        badgeLabel: occasion.toUpperCase(),
        greeting:
          occasion === 'Idul Fitri'
            ? `Selamat Hari Raya Idul Fitri, ${safeName}`
            : occasion === 'Idul Adha'
              ? `Selamat Hari Raya Idul Adha, ${safeName}`
              : occasion === 'Maulid Nabi'
                ? `Selamat Memperingati Maulid Nabi, ${safeName}`
                : occasion === 'Tahun Baru Islam'
                  ? `Selamat Tahun Baru Islam, ${safeName}`
                  : `Marhaban ya Ramadhan, ${safeName}`,
        subtitle: 'Temani momen tenang dan penuh syukur dengan alunan religi, sholawat, dan akustik syahdu.',
        accentHex: '#10B981',
        secondaryHex: '#F5C451',
        bannerGradient:
          'linear-gradient(135deg, rgba(16,185,129,0.24) 0%, rgba(245,196,81,0.15) 52%, rgba(7,12,10,0.95) 100%)',
        particleStyle: 'crescent-stars',
        shelfId: 'festival-islamic',
        shelfTitle: 'Ramadhan & Lebaran Soulful / Sholawat & Religi',
        shelfSubtitle: 'Lagu religi menenangkan, sholawat modern, dan harmoni kebersamaan',
        shelfSeeds: [
          'Maher Zain Rahmatun Lil Alameen',
          'Opick Tombo Ati',
          'Sabyan Ya Maulana',
          'Ungu Dengan NafasMu',
          'Maher Zain Insya Allah',
          'Gigi Perdamaian',
          'Nissa Sabyan Deen Assalam',
          'Wali Cari Berkah',
        ],
      };
    }
    case 'christmas':
      return {
        id: 'christmas',
        name: 'Natal',
        badgeLabel: 'CHRISTMAS WARMTH',
        greeting: `Selamat Hari Natal, ${safeName}!`,
        subtitle: 'Damai dan kehangatan akhir tahun bersama koleksi lagu Natal klasik dan akustik.',
        accentHex: '#DC2626',
        secondaryHex: '#10B981',
        bannerGradient:
          'linear-gradient(135deg, rgba(220,38,38,0.22) 0%, rgba(16,185,129,0.18) 52%, rgba(9,12,10,0.95) 100%)',
        particleStyle: 'snow',
        shelfId: 'festival-christmas',
        shelfTitle: 'Christmas Warmth & Holiday Classics',
        shelfSubtitle: 'Klasik Natal penuh kehangatan, jazz musim dingin, dan harmoni keluarga',
        shelfSeeds: [
          'Wham Last Christmas',
          'Mariah Carey All I Want For Christmas Is You',
          'Michael Buble It s Beginning To Look A Lot Like Christmas',
          'Ariana Grande Santa Tell Me',
          'Sia Snowman',
          'Nat King Cole The Christmas Song',
          'Kelly Clarkson Underneath The Tree',
          'Frank Sinatra Have Yourself A Merry Little Christmas',
        ],
      };
    case 'nyepi-waisak': {
      const occasion = opts.subLabel || 'Nyepi & Waisak';
      return {
        id: 'nyepi-waisak',
        name: occasion,
        badgeLabel: occasion.toUpperCase(),
        greeting: `Selamat ${occasion}, ${safeName}`,
        subtitle: 'Heningkan sejenak pikiran dengan instrumen akustik lembut, ambient, dan kedamaian batin.',
        accentHex: '#A78BFA',
        secondaryHex: '#F59E0B',
        bannerGradient:
          'linear-gradient(135deg, rgba(167,139,250,0.22) 0%, rgba(245,158,11,0.14) 52%, rgba(10,9,14,0.95) 100%)',
        particleStyle: 'lotus',
        shelfId: 'festival-nyepi-waisak',
        shelfTitle: 'Peaceful Acoustic & Meditation',
        shelfSubtitle: 'Alunan akustik hening, piano lembut, dan musik refleksi',
        shelfSeeds: [
          'Yiruma River Flows In You',
          'Ludovico Einaudi Nuvole Bianche',
          'Banda Neira Sampai Jadi Debu',
          'Fourtwnty Zona Nyaman',
          'Nadin Amizah Bertaut',
          'Joe Hisaishi Summer',
          'Payung Teduh Akad',
          'Bon Iver Holocene',
        ],
      };
    }
    case 'independence-id':
      return {
        id: 'independence-id',
        name: 'HUT Kemerdekaan RI',
        badgeLabel: 'DIRGAHAYU RI · 17 AGUSTUS',
        greeting: `Dirgahayu Republik Indonesia, ${safeName}!`,
        subtitle: 'Rayakan semangat kemerdekaan dengan lagu kebangsaan dan hits kebanggaan Nusantara.',
        accentHex: '#EF4444',
        secondaryHex: '#B8F21D',
        bannerGradient:
          'linear-gradient(135deg, rgba(239,68,68,0.26) 0%, rgba(255,255,255,0.12) 48%, rgba(184,242,29,0.12) 100%)',
        particleStyle: 'ribbon',
        shelfId: 'festival-independence-id',
        shelfTitle: 'Lagu Kebangsaan & Hits Nusantara',
        shelfSubtitle: 'Semangat Merah Putih, karya legendaris Indonesia, dan pop kebanggaan bangsa',
        shelfSeeds: [
          'Cokelat Bendera',
          'Gombloh Kebyar Kebyar',
          'Dewa 19 Kangen',
          'Sheila On 7 Dan',
          'Tulus Hati Hati Di Jalan',
          'Noah Separuh Aku',
          'Chrisye Lilin Lilin Kecil',
          'Denny Caknan Kartonyono Medot Janji',
        ],
      };
  }
}

export function detectFestivalForDate(
  now = new Date(),
  listenerName?: string
): FestivalThemeSpec | null {
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const iso = toIsoDate(now);

  // Fixed Gregorian dates
  if ((month === 12 && day >= 30) || (month === 1 && day <= 3)) {
    return getFestivalSpec('new-year', { listenerName });
  }
  if (month === 12 && day >= 20 && day <= 27) {
    return getFestivalSpec('christmas', { listenerName });
  }
  if (month === 8 && day >= 14 && day <= 19) {
    return getFestivalSpec('independence-id', { listenerName });
  }

  // Lunar / Saka / Hijri windows (2025–2030)
  const imlek = findWindow(iso, IMLEK_WINDOWS);
  if (imlek) return getFestivalSpec('imlek', { listenerName });

  const nyepiWaisak = findWindow(iso, NYEPI_WAISAK_WINDOWS);
  if (nyepiWaisak) {
    return getFestivalSpec('nyepi-waisak', { listenerName, subLabel: nyepiWaisak.label });
  }

  const islamic = findWindow(iso, ISLAMIC_WINDOWS);
  if (islamic) {
    return getFestivalSpec('islamic', { listenerName, subLabel: islamic.label });
  }

  return null;
}

export function resolveActiveFestivalTheme(opts: {
  autoEnabled?: boolean;
  previewMode?: FestivalPreviewMode;
  birthDate?: string | null;
  simulateBirthday?: boolean;
  listenerName?: string;
  now?: Date;
}): FestivalThemeSpec | null {
  const now = opts.now ?? new Date();
  const preview = opts.previewMode ?? 'auto';

  if (preview !== 'auto') {
    return getFestivalSpec(preview, { listenerName: opts.listenerName });
  }

  if (opts.simulateBirthday || isBirthdayToday(opts.birthDate, now)) {
    return getFestivalSpec('birthday', { listenerName: opts.listenerName });
  }

  if (opts.autoEnabled === false) {
    return null;
  }

  return detectFestivalForDate(now, opts.listenerName);
}
