import { Capacitor, registerPlugin } from '@capacitor/core';
import { ensureAccessibleColor, parseHexRgb } from './contrastGuard';

/**
 * KLYX Automatic Full-App Celebration, Holiday & Birthday Theme Engine (2025–2030).
 * Injects global `:root` CSS tokens (`--klyx-bg-base`, `--klyx-bg-elevated`, `--klyx-surface-card`,
 * `--klyx-border-subtle`, `--klyx-accent-primary`, `--klyx-accent-secondary`, `--klyx-glow`,
 * `--klyx-pattern-opacity`), enforces WCAG contrast via `contrastGuard.ts`, and syncs native
 * Android/iOS StatusBar color automatically.
 */

export interface FestivalGlobalTokens {
  bgBase: string;
  bgElevated: string;
  surfaceCard: string;
  borderSubtle: string;
  accentPrimary: string;
  accentSecondary: string;
  glow: string;
  patternOpacity: string;
  statusBarStyle: 'DARK' | 'LIGHT';
  patternStyle:
    | 'none'
    | 'islamic-geo'
    | 'lunar-silk'
    | 'merdeka-stripe'
    | 'pine-champagne'
    | 'confetti-dots'
    | 'lotus-ring';
  textOnBg: string;
  textOnAccent: string;
}

export const DEFAULT_KLYX_THEME_TOKENS: FestivalGlobalTokens = {
  bgBase: '#0B0F0C',
  bgElevated: '#111612',
  surfaceCard: '#151B16',
  borderSubtle: 'rgba(244, 247, 244, 0.09)',
  accentPrimary: '#C4F135',
  accentSecondary: '#E8F5B3',
  glow: '0 0 18px rgba(196, 241, 53, 0.22)',
  patternOpacity: '0',
  statusBarStyle: 'DARK',
  patternStyle: 'none',
  textOnBg: '#F4F7F4',
  textOnAccent: '#0B0F0C',
};

const FESTIVAL_GLOBAL_TOKEN_MAP: Record<FestivalThemeId, FestivalGlobalTokens> = {
  none: DEFAULT_KLYX_THEME_TOKENS,
  islamic: {
    // Emerald Night & Warm Gold + subtle Islamic geometric pattern
    bgBase: '#06130E',
    bgElevated: '#0B1D16',
    surfaceCard: '#0F261D',
    borderSubtle: 'rgba(245, 196, 81, 0.18)',
    accentPrimary: '#34D399',
    accentSecondary: '#F5C451',
    glow: '0 0 20px rgba(245, 196, 81, 0.22)',
    patternOpacity: '0.08',
    statusBarStyle: 'DARK',
    patternStyle: 'islamic-geo',
    textOnBg: '#F2FBF6',
    textOnAccent: '#06130E',
  },
  imlek: {
    // Imperial Crimson & Silk Gold
    bgBase: '#140708',
    bgElevated: '#1F0B0D',
    surfaceCard: '#281013',
    borderSubtle: 'rgba(245, 196, 81, 0.22)',
    accentPrimary: '#F5C451',
    accentSecondary: '#F87171',
    glow: '0 0 20px rgba(245, 196, 81, 0.25)',
    patternOpacity: '0.07',
    statusBarStyle: 'DARK',
    patternStyle: 'lunar-silk',
    textOnBg: '#FDF6F0',
    textOnAccent: '#140708',
  },
  'independence-id': {
    // Obsidian Crimson & Crisp White (17 Agustus)
    bgBase: '#120809',
    bgElevated: '#1B0D0F',
    surfaceCard: '#241215',
    borderSubtle: 'rgba(255, 255, 255, 0.16)',
    accentPrimary: '#F87171',
    accentSecondary: '#FFFFFF',
    glow: '0 0 18px rgba(239, 68, 68, 0.24)',
    patternOpacity: '0.06',
    statusBarStyle: 'DARK',
    patternStyle: 'merdeka-stripe',
    textOnBg: '#FFFFFF',
    textOnAccent: '#120809',
  },
  christmas: {
    // Midnight Pine & Warm Gold
    bgBase: '#07120D',
    bgElevated: '#0C1C14',
    surfaceCard: '#12261C',
    borderSubtle: 'rgba(245, 196, 81, 0.18)',
    accentPrimary: '#34D399',
    accentSecondary: '#F5C451',
    glow: '0 0 18px rgba(52, 211, 153, 0.22)',
    patternOpacity: '0.06',
    statusBarStyle: 'DARK',
    patternStyle: 'pine-champagne',
    textOnBg: '#F4F9F6',
    textOnAccent: '#07120D',
  },
  'new-year': {
    // Midnight Obsidian -> Champagne Fireworks Gold (Jan 1)
    bgBase: '#09090D',
    bgElevated: '#12121A',
    surfaceCard: '#181823',
    borderSubtle: 'rgba(245, 196, 81, 0.22)',
    accentPrimary: '#F5C451',
    accentSecondary: '#C4F135',
    glow: '0 0 22px rgba(245, 196, 81, 0.28)',
    patternOpacity: '0.07',
    statusBarStyle: 'DARK',
    patternStyle: 'pine-champagne',
    textOnBg: '#F9F7F0',
    textOnAccent: '#09090D',
  },
  birthday: {
    // Personalized Birthday Obsidian Lime & Champagne Gold
    bgBase: '#0B100A',
    bgElevated: '#131C11',
    surfaceCard: '#1A2518',
    borderSubtle: 'rgba(196, 241, 53, 0.22)',
    accentPrimary: '#C4F135',
    accentSecondary: '#F5C451',
    glow: '0 0 20px rgba(196, 241, 53, 0.26)',
    patternOpacity: '0.06',
    statusBarStyle: 'DARK',
    patternStyle: 'confetti-dots',
    textOnBg: '#F6FAF4',
    textOnAccent: '#0B100A',
  },
  'nyepi-waisak': {
    // Calm Deep Charcoal-Indigo & Warm Amber
    bgBase: '#0D0B12',
    bgElevated: '#15121E',
    surfaceCard: '#1D1929',
    borderSubtle: 'rgba(251, 191, 36, 0.18)',
    accentPrimary: '#C4B5FD',
    accentSecondary: '#FBBF24',
    glow: '0 0 18px rgba(196, 181, 253, 0.20)',
    patternOpacity: '0.05',
    statusBarStyle: 'DARK',
    patternStyle: 'lotus-ring',
    textOnBg: '#F6F4FA',
    textOnAccent: '#0D0B12',
  },
};

export function getFestivalGlobalTokens(id: FestivalThemeId | null | undefined): FestivalGlobalTokens {
  const raw = FESTIVAL_GLOBAL_TOKEN_MAP[id ?? 'none'] ?? DEFAULT_KLYX_THEME_TOKENS;
  // Guarantee WCAG >= 4.5:1 contrast for primary text & accent on every celebration palette
  const safeAccent = ensureAccessibleColor(raw.accentPrimary, raw.bgBase, '#F4F7F4', 4.5);
  const safeText = ensureAccessibleColor(raw.textOnBg, raw.bgBase, '#FFFFFF', 7.0);
  const safeAccentFg = ensureAccessibleColor(raw.textOnAccent, safeAccent, '#090909', 4.5);
  return {
    ...raw,
    accentPrimary: safeAccent,
    textOnBg: safeText,
    textOnAccent: safeAccentFg,
  };
}

interface NativeStatusBarPluginLike {
  setBackgroundColor?: (options: { color: string }) => Promise<void>;
  setStyle?: (options: { style: 'DARK' | 'LIGHT' }) => Promise<void>;
}

const NativeStatusBarPlugin = registerPlugin<NativeStatusBarPluginLike>('StatusBar');

export async function syncNativeStatusBarTheme(
  bgHex: string,
  style: 'DARK' | 'LIGHT' = 'DARK'
): Promise<void> {
  if (typeof document !== 'undefined') {
    let meta = document.querySelector('meta[name="theme-color"]') as HTMLMetaElement | null;
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    meta.content = bgHex;
  }

  if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('StatusBar')) {
    try {
      await NativeStatusBarPlugin.setBackgroundColor?.({ color: bgHex });
      await NativeStatusBarPlugin.setStyle?.({ style });
    } catch {
      // Non-fatal on devices without StatusBar plugin bridge
    }
  }
}

/**
 * Injects full-app celebration CSS tokens into `:root` (`--klyx-*` + harmonized `--takt-*` vars)
 * and syncs native Android/iOS status bar color.
 */
export function applyFullAppFestivalTheme(
  spec: FestivalThemeSpec | null,
  options?: { surfaceTheme?: string; nightDimmed?: boolean }
): FestivalGlobalTokens {
  const themeId: FestivalThemeId = spec?.id ?? 'none';
  const tokens = getFestivalGlobalTokens(themeId);

  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    const isLight = options?.surfaceTheme === 'light';

    if (themeId === 'none' || isLight) {
      root.removeAttribute('data-festival-theme');
      root.style.setProperty('--klyx-bg-base', isLight ? '#FFFFFF' : DEFAULT_KLYX_THEME_TOKENS.bgBase);
      root.style.setProperty('--klyx-bg-elevated', isLight ? '#F4F4F5' : DEFAULT_KLYX_THEME_TOKENS.bgElevated);
      root.style.setProperty('--klyx-surface-card', isLight ? '#F4F4F5' : DEFAULT_KLYX_THEME_TOKENS.surfaceCard);
      root.style.setProperty('--klyx-border-subtle', isLight ? 'rgba(9,9,9,0.10)' : DEFAULT_KLYX_THEME_TOKENS.borderSubtle);
      root.style.setProperty('--klyx-accent-primary', isLight ? '#090909' : DEFAULT_KLYX_THEME_TOKENS.accentPrimary);
      root.style.setProperty('--klyx-accent-secondary', isLight ? '#52525B' : DEFAULT_KLYX_THEME_TOKENS.accentSecondary);
      root.style.setProperty('--klyx-glow', isLight ? 'none' : DEFAULT_KLYX_THEME_TOKENS.glow);
      root.style.setProperty('--klyx-pattern-opacity', '0');

      // Remove festival overrides so default CSS theme rules apply cleanly
      root.style.removeProperty('--takt-bg');
      root.style.removeProperty('--takt-bg-grad');
      root.style.removeProperty('--takt-surface');
      root.style.removeProperty('--takt-surface-elevated');
      root.style.removeProperty('--takt-border');
      root.style.removeProperty('--takt-accent');
      root.style.removeProperty('--takt-accent-fg');
      root.style.removeProperty('--takt-accent-rgb');
      root.style.removeProperty('--takt-accent-glow');

      void syncNativeStatusBarTheme(
        isLight ? '#FFFFFF' : DEFAULT_KLYX_THEME_TOKENS.bgBase,
        isLight ? 'LIGHT' : 'DARK'
      );
      return tokens;
    }

    root.setAttribute('data-festival-theme', themeId);
    root.style.setProperty('--klyx-bg-base', tokens.bgBase);
    root.style.setProperty('--klyx-bg-elevated', tokens.bgElevated);
    root.style.setProperty('--klyx-surface-card', tokens.surfaceCard);
    root.style.setProperty('--klyx-border-subtle', tokens.borderSubtle);
    root.style.setProperty('--klyx-accent-primary', tokens.accentPrimary);
    root.style.setProperty('--klyx-accent-secondary', tokens.accentSecondary);
    root.style.setProperty('--klyx-glow', tokens.glow);
    root.style.setProperty('--klyx-pattern-opacity', options?.nightDimmed ? '0.03' : tokens.patternOpacity);

    // Harmonize existing `--takt-*` tokens across the entire app automatically
    root.style.setProperty('--takt-bg', tokens.bgBase);
    root.style.setProperty('--takt-bg-grad', tokens.bgBase);
    root.style.setProperty('--takt-surface', tokens.surfaceCard);
    root.style.setProperty('--takt-surface-elevated', tokens.bgElevated);
    root.style.setProperty('--takt-border', tokens.borderSubtle);
    root.style.setProperty('--takt-accent', tokens.accentPrimary);
    root.style.setProperty('--takt-accent-fg', tokens.textOnAccent);
    root.style.setProperty('--takt-accent-glow', tokens.glow);
    const rgb = parseHexRgb(tokens.accentPrimary);
    if (rgb) {
      root.style.setProperty('--takt-accent-rgb', `${rgb[0]}, ${rgb[1]}, ${rgb[2]}`);
    }

    void syncNativeStatusBarTheme(tokens.bgBase, tokens.statusBarStyle);
  }

  return tokens;
}

/**
 * Determines if ultra-lightweight celebration ambient particles should render (<2% CPU).
 * Automatically turns OFF on reduced motion, data saver, or low battery (<=20% unplugged).
 */
export function shouldEnableCelebrationParticles(opts: {
  hasActiveFestival: boolean;
  liveAnimationsEnabled?: boolean;
  extraDataSaver?: boolean;
  reducedMotion?: boolean;
  batteryLevel?: number | null;
  batteryCharging?: boolean | null;
}): boolean {
  if (!opts.hasActiveFestival) return false;
  if (opts.liveAnimationsEnabled === false) return false;
  if (opts.extraDataSaver || opts.reducedMotion) return false;
  if (
    typeof opts.batteryLevel === 'number' &&
    opts.batteryLevel <= 0.2 &&
    opts.batteryCharging === false
  ) {
    return false;
  }
  return true;
}

export type FestivalThemeId =
  | 'none'
  | 'birthday'
  | 'new-year'
  | 'imlek'
  | 'islamic'
  | 'christmas'
  | 'nyepi-waisak'
  | 'independence-id';

export type FestivalPreviewMode = 'auto' | 'album-dynamic' | FestivalThemeId;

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
  { id: 'auto', label: 'Otomatis Perayaan' },
  { id: 'album-dynamic', label: 'Dinamis Sampul Album' },
  { id: 'none', label: 'Standar Obsidian' },
  { id: 'birthday', label: 'Ulang Tahun' },
  { id: 'new-year', label: 'Tahun Baru' },
  { id: 'christmas', label: 'Natal' },
  { id: 'imlek', label: 'Tahun Baru Imlek' },
  { id: 'islamic', label: 'Ramadan & Idul Fitri' },
  { id: 'nyepi-waisak', label: 'Nyepi & Waisak' },
  { id: 'independence-id', label: '17 Agustus RI' },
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
        subtitle: 'Semoga tahun barumu dipenuhi melodi terbaik dan momen tak terlupakan bersama ReFourX.',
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

  if (preview === 'album-dynamic') {
    return null;
  }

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
