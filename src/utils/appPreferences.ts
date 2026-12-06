import { BRAND } from '../brand/brand';
import type { FestivalPreviewMode } from './festivalThemes';

export type AudioQuality = 'auto' | 'low' | 'normal' | 'high';
export type EffectiveAudioQuality = 'low' | 'normal' | 'high';
export type AppLanguage = 'id' | 'en';
export type AccentTheme = 'lime' | 'white';
export type SurfaceTheme = 'warm' | 'amoled' | 'high-contrast' | 'light';
export type VideoModePreference = 'auto' | 'now-playing' | 'hidden';
export type IntroMode = 'full' | 'short' | 'off';
export type AuraPreset = 'auto' | 'kinetic-lime' | 'nocturnal-pulse' | 'warm-horizon' | 'velvet-drift';
export type ProfileVisibility = 'public' | 'friends' | 'private';
export type RegionCode = 'ID' | 'US' | 'JP' | 'KR' | 'GB' | 'BR' | 'IN' | 'NG' | 'SA' | 'GLOBAL';

export interface RegionOption {
  code: RegionCode;
  label: string;
  lang: string;
  trendingQuery: string;
  localShelfTitle: string;
  localShelfSubtitle: string;
  localShelfQuery: string;
}

export const REGION_OPTIONS: RegionOption[] = [
  {
    code: 'ID',
    label: 'Indonesia',
    lang: 'id',
    trendingQuery: 'lagu indonesia populer hits terbaru',
    localShelfTitle: 'Pop & Dangdut Indonesia',
    localShelfSubtitle: 'Lagu lokal populer, pop nusantara, dangdut koplo, dan indie Indonesia',
    localShelfQuery: 'lagu pop indonesia dangdut koplo hits',
  },
  {
    code: 'US',
    label: 'Amerika Serikat',
    lang: 'en',
    trendingQuery: 'us top hits billboard pop hip hop',
    localShelfTitle: 'Pop & Hip-Hop US',
    localShelfSubtitle: 'Hits tangga lagu Amerika, R&B, dan hip-hop terbaru',
    localShelfQuery: 'american pop rnb hip hop hits',
  },
  {
    code: 'JP',
    label: 'Jepang',
    lang: 'ja',
    trendingQuery: 'jpop hits japan top music',
    localShelfTitle: 'J-Pop & Anime Essentials',
    localShelfSubtitle: 'Pop Jepang, city pop, dan soundtrack populer',
    localShelfQuery: 'jpop city pop anime song hits',
  },
  {
    code: 'KR',
    label: 'Korea Selatan',
    lang: 'ko',
    trendingQuery: 'kpop hits korea top chart',
    localShelfTitle: 'K-Pop & K-R&B',
    localShelfSubtitle: 'Chart Korea Selatan, K-Pop, dan ballad populer',
    localShelfQuery: 'kpop krnb korean hits music',
  },
  {
    code: 'GB',
    label: 'Inggris',
    lang: 'en',
    trendingQuery: 'uk top chart pop indie grime',
    localShelfTitle: 'UK Indie & Electronic',
    localShelfSubtitle: 'Indie rock Inggris, garage, dan pop chart UK',
    localShelfQuery: 'uk indie rock electronic pop hits',
  },
  {
    code: 'BR',
    label: 'Brasil',
    lang: 'pt',
    trendingQuery: 'brasil top music sertanejo funk mpb',
    localShelfTitle: 'Brasil & Latin Beats',
    localShelfSubtitle: 'MPB, bossa nova, sertanejo, dan funk Brasil',
    localShelfQuery: 'brazilian music bossa nova funk sertanejo',
  },
  {
    code: 'IN',
    label: 'India',
    lang: 'hi',
    trendingQuery: 'bollywood hindi top songs hits',
    localShelfTitle: 'Bollywood & Indie India',
    localShelfSubtitle: 'Hits Hindi, Punjabi, dan musik film India',
    localShelfQuery: 'bollywood punjabi hindi hit songs',
  },
  {
    code: 'NG',
    label: 'Nigeria',
    lang: 'en',
    trendingQuery: 'afrobeats nigeria top hits amapiano',
    localShelfTitle: 'Afrobeats & Amapiano',
    localShelfSubtitle: 'Ritme Afrika modern, Afrobeats, dan Amapiano',
    localShelfQuery: 'afrobeats amapiano top songs',
  },
  {
    code: 'SA',
    label: 'Arab Saudi',
    lang: 'ar',
    trendingQuery: 'arabic pop khaleeji top songs',
    localShelfTitle: 'Musik Arab & Khaleeji',
    localShelfSubtitle: 'Pop Arab modern, Khaleeji, dan melodi Timur Tengah',
    localShelfQuery: 'arabic pop music hits khaleeji',
  },
  {
    code: 'GLOBAL',
    label: 'Global',
    lang: 'en',
    trendingQuery: 'global top 50 hits music',
    localShelfTitle: 'Lintas Budaya Dunia',
    localShelfSubtitle: 'Kurasi musik dunia lintas bahasa dan genre',
    localShelfQuery: 'world music global viral hits',
  },
];

export interface AppPreferences {
  listenerName: string;
  listenerBio?: string;
  auraPreset?: AuraPreset;
  profileVisibility?: ProfileVisibility;
  audioQuality: AudioQuality;
  crossfadeSec: number; // 0 to 12 seconds
  language: AppLanguage;
  accentTheme: AccentTheme;
  surfaceTheme: SurfaceTheme;
  reduceGlare: boolean;
  autoNightWarmth: boolean;
  offlineLimitMb: number; // 128 to 2048 MB
  autoMixEnabled: boolean;
  regionCode: RegionCode;
  autoRadioEnabled: boolean;
  skipSilenceEnabled: boolean;
  loadTimeoutSec: number; // 10 to 60 seconds, or 0 for unlimited (cancel button only)
  videoMode: VideoModePreference; // 'auto' | 'now-playing' | 'hidden'
  enableOnDeviceExtractor: boolean;
  enableYtdlp: boolean;
  discordRpcEnabled?: boolean;
  safeListeningEnabled?: boolean;
  introMode: IntroMode;
  introSoundEnabled?: boolean;
  boostRemember: boolean;
  boostPreferBoostableSource: boolean;
  birthDate?: string; // Optional ISO YYYY-MM-DD
  autoFestivalTheme?: boolean;
  festivalThemePreview?: FestivalPreviewMode;
}

const PREFS_STORAGE_KEY = 'takt_app_preferences_v1';
const VALID_REGIONS = new Set<RegionCode>(REGION_OPTIONS.map((r) => r.code));

export const DEFAULT_PREFERENCES: AppPreferences = {
  listenerName: 'Pendengar',
  listenerBio: '',
  auraPreset: 'auto',
  profileVisibility: 'friends',
  audioQuality: 'auto',
  crossfadeSec: 0,
  language: 'id',
  accentTheme: 'lime',
  surfaceTheme: 'warm',
  reduceGlare: false,
  autoNightWarmth: false,
  offlineLimitMb: 512,
  autoMixEnabled: true,
  regionCode: 'ID',
  autoRadioEnabled: true,
  skipSilenceEnabled: false,
  loadTimeoutSec: 30,
  videoMode: 'auto',
  enableOnDeviceExtractor: true,
  enableYtdlp: true,
  discordRpcEnabled: true,
  safeListeningEnabled: true,
  introMode: 'full',
  introSoundEnabled: true,
  boostRemember: false,
  boostPreferBoostableSource: false,
  birthDate: '',
  autoFestivalTheme: true,
  festivalThemePreview: 'auto',
};

export function resolveEffectiveQuality(quality: AudioQuality): EffectiveAudioQuality {
  if (quality === 'low' || quality === 'normal' || quality === 'high') return quality;
  if (typeof navigator !== 'undefined') {
    const conn = (
      navigator as unknown as {
        connection?: { effectiveType?: string; saveData?: boolean; downlink?: number };
      }
    ).connection;
    if (conn?.saveData || conn?.effectiveType === 'slow-2g' || conn?.effectiveType === '2g') {
      return 'low';
    }
    if (conn?.effectiveType === '3g' || (typeof conn?.downlink === 'number' && conn.downlink < 2)) {
      return 'normal';
    }
    if (typeof conn?.downlink === 'number' && conn.downlink >= 6) {
      return 'high';
    }
  }
  return 'normal';
}

export function loadAppPreferences(): AppPreferences {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<AppPreferences>;
    return {
      listenerName:
        typeof parsed.listenerName === 'string' && parsed.listenerName.trim()
          ? parsed.listenerName.trim().slice(0, 32)
          : DEFAULT_PREFERENCES.listenerName,
      listenerBio:
        typeof parsed.listenerBio === 'string'
          ? parsed.listenerBio.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 120)
          : DEFAULT_PREFERENCES.listenerBio,
      auraPreset:
        parsed.auraPreset === 'kinetic-lime' ||
        parsed.auraPreset === 'nocturnal-pulse' ||
        parsed.auraPreset === 'warm-horizon' ||
        parsed.auraPreset === 'velvet-drift'
          ? parsed.auraPreset
          : 'auto',
      profileVisibility:
        parsed.profileVisibility === 'public' ||
        parsed.profileVisibility === 'private' ||
        parsed.profileVisibility === 'friends'
          ? parsed.profileVisibility
          : 'friends',
      audioQuality:
        parsed.audioQuality === 'auto' ||
        parsed.audioQuality === 'low' ||
        parsed.audioQuality === 'normal' ||
        parsed.audioQuality === 'high'
          ? parsed.audioQuality
          : DEFAULT_PREFERENCES.audioQuality,
      crossfadeSec:
        typeof parsed.crossfadeSec === 'number' && Number.isFinite(parsed.crossfadeSec)
          ? Math.max(0, Math.min(12, Math.round(parsed.crossfadeSec)))
          : DEFAULT_PREFERENCES.crossfadeSec,
      language: parsed.language === 'en' ? 'en' : 'id',
      accentTheme: parsed.accentTheme === 'white' ? 'white' : 'lime',
      surfaceTheme:
        parsed.surfaceTheme === 'amoled' ||
        parsed.surfaceTheme === 'high-contrast' ||
        parsed.surfaceTheme === 'light'
          ? parsed.surfaceTheme
          : 'warm',
      reduceGlare:
        typeof parsed.reduceGlare === 'boolean'
          ? parsed.reduceGlare
          : DEFAULT_PREFERENCES.reduceGlare,
      autoNightWarmth:
        typeof parsed.autoNightWarmth === 'boolean'
          ? parsed.autoNightWarmth
          : DEFAULT_PREFERENCES.autoNightWarmth,
      offlineLimitMb:
        typeof parsed.offlineLimitMb === 'number' && Number.isFinite(parsed.offlineLimitMb)
          ? Math.max(128, Math.min(4096, Math.round(parsed.offlineLimitMb)))
          : DEFAULT_PREFERENCES.offlineLimitMb,
      autoMixEnabled:
        typeof parsed.autoMixEnabled === 'boolean'
          ? parsed.autoMixEnabled
          : DEFAULT_PREFERENCES.autoMixEnabled,
      regionCode:
        typeof parsed.regionCode === 'string' && VALID_REGIONS.has(parsed.regionCode as RegionCode)
          ? (parsed.regionCode as RegionCode)
          : DEFAULT_PREFERENCES.regionCode,
      autoRadioEnabled:
        typeof parsed.autoRadioEnabled === 'boolean'
          ? parsed.autoRadioEnabled
          : DEFAULT_PREFERENCES.autoRadioEnabled,
      skipSilenceEnabled:
        typeof parsed.skipSilenceEnabled === 'boolean'
          ? parsed.skipSilenceEnabled
          : DEFAULT_PREFERENCES.skipSilenceEnabled,
      loadTimeoutSec:
        typeof parsed.loadTimeoutSec === 'number' && Number.isFinite(parsed.loadTimeoutSec)
          ? parsed.loadTimeoutSec <= 0
            ? 0
            : Math.max(10, Math.min(60, Math.round(parsed.loadTimeoutSec)))
          : DEFAULT_PREFERENCES.loadTimeoutSec,
      videoMode:
        parsed.videoMode === 'auto' ||
        parsed.videoMode === 'now-playing' ||
        parsed.videoMode === 'hidden'
          ? parsed.videoMode
          : DEFAULT_PREFERENCES.videoMode,
      enableOnDeviceExtractor:
        typeof parsed.enableOnDeviceExtractor === 'boolean'
          ? parsed.enableOnDeviceExtractor
          : DEFAULT_PREFERENCES.enableOnDeviceExtractor,
      enableYtdlp:
        typeof parsed.enableYtdlp === 'boolean'
          ? parsed.enableYtdlp
          : DEFAULT_PREFERENCES.enableYtdlp,
      introMode:
        parsed.introMode === 'full' || parsed.introMode === 'short' || parsed.introMode === 'off'
          ? parsed.introMode
          : DEFAULT_PREFERENCES.introMode,
      boostRemember:
        typeof parsed.boostRemember === 'boolean'
          ? parsed.boostRemember
          : DEFAULT_PREFERENCES.boostRemember,
      boostPreferBoostableSource:
        typeof parsed.boostPreferBoostableSource === 'boolean'
          ? parsed.boostPreferBoostableSource
          : DEFAULT_PREFERENCES.boostPreferBoostableSource,
      birthDate:
        typeof parsed.birthDate === 'string' && /^(?:\d{4}-)?\d{2}-\d{2}$/.test(parsed.birthDate.trim())
          ? parsed.birthDate.trim()
          : '',
      autoFestivalTheme:
        typeof parsed.autoFestivalTheme === 'boolean'
          ? parsed.autoFestivalTheme
          : DEFAULT_PREFERENCES.autoFestivalTheme,
      festivalThemePreview:
        parsed.festivalThemePreview === 'auto' ||
        parsed.festivalThemePreview === 'none' ||
        parsed.festivalThemePreview === 'birthday' ||
        parsed.festivalThemePreview === 'new-year' ||
        parsed.festivalThemePreview === 'imlek' ||
        parsed.festivalThemePreview === 'islamic' ||
        parsed.festivalThemePreview === 'christmas' ||
        parsed.festivalThemePreview === 'nyepi-waisak' ||
        parsed.festivalThemePreview === 'independence-id'
          ? parsed.festivalThemePreview
          : 'auto',
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function saveAppPreferences(prefs: AppPreferences): void {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function applyAccentTheme(theme: AccentTheme): void {
  if (typeof document === 'undefined') return;
  if (theme === 'white') {
    document.documentElement.setAttribute('data-accent', 'white');
  } else {
    document.documentElement.removeAttribute('data-accent');
  }
}

/**
 * Light tactile haptic feedback on primary controls (8ms vibration or Capacitor Haptics if available).
 */
export function triggerHaptic(durationMs = 8): void {
  if (typeof window === 'undefined') return;
  try {
    const capHaptics = (
      window as unknown as {
        Capacitor?: { Plugins?: { Haptics?: { impact?: (opts: { style: string }) => void } } };
      }
    ).Capacitor?.Plugins?.Haptics;
    if (capHaptics && typeof capHaptics.impact === 'function') {
      capHaptics.impact({ style: 'LIGHT' });
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(durationMs);
    }
  } catch {
    // Ignore unsupported platform
  }
}

export interface TranslationStrings {
  greetingPrefix: string;
  featuredTitle: string;
  seeAll: string;
  recommendedTitle: string;
  recentlyPlayedTitle: string;
  searchPlaceholder: string;
  nowPlayingTitle: string;
  addToPlaylist: string;
  saveOffline: string;
  savedOffline: string;
  settingsTitle: string;
  navHome: string;
  navSearch: string;
  navPlaylists: string;
  navOffline: string;
  navSocial: string;
  lyricsTitle: string;
  queueTitle: string;
  studioTitle: string;
  socialTitle: string;
  equalizerTitle: string;
  signInGoogle: string;
  signOut: string;
  changePhoto: string;
  exportShare: string;
  smartQueueLabel: string;
}

export const I18N_DICTIONARY: Record<AppLanguage, TranslationStrings> = {
  id: {
    greetingPrefix: 'Halo',
    featuredTitle: 'Pilihan Untukmu',
    seeAll: 'Lihat semua',
    recommendedTitle: 'Direkomendasikan',
    recentlyPlayedTitle: 'Baru Diputar',
    searchPlaceholder: 'Cari lagu, artis, genre, atau mood...',
    nowPlayingTitle: 'Sedang Diputar',
    addToPlaylist: 'Tambah ke Playlist',
    saveOffline: 'Simpan Offline',
    savedOffline: 'Tersimpan Offline',
    settingsTitle: 'Pengaturan',
    navHome: 'Beranda',
    navSearch: 'Cari',
    navPlaylists: 'Playlist',
    navOffline: 'Offline',
    navSocial: 'Sosial',
    lyricsTitle: 'Lirik',
    queueTitle: 'Antrean Putar',
    studioTitle: BRAND.features.studio,
    socialTitle: BRAND.features.social,
    equalizerTitle: 'Equalizer Pro',
    signInGoogle: 'Masuk dengan Google',
    signOut: 'Keluar',
    changePhoto: 'Ubah Foto',
    exportShare: 'Ekspor & Bagikan',
    smartQueueLabel: 'Diputar Berikutnya',
  },
  en: {
    greetingPrefix: 'Hello',
    featuredTitle: 'Featured For You',
    seeAll: 'See all',
    recommendedTitle: 'Recommended',
    recentlyPlayedTitle: 'Recently Played',
    searchPlaceholder: 'Search songs, artists, genres, or moods...',
    nowPlayingTitle: 'Now Playing',
    addToPlaylist: 'Add to Playlist',
    saveOffline: 'Save Offline',
    savedOffline: 'Saved Offline',
    settingsTitle: 'Settings',
    navHome: 'Home',
    navSearch: 'Search',
    navPlaylists: 'Playlists',
    navOffline: 'Offline',
    navSocial: 'Social',
    lyricsTitle: 'Lyrics & Chords',
    queueTitle: 'Play Queue',
    studioTitle: BRAND.features.studio,
    socialTitle: `${BRAND.name} Social`,
    equalizerTitle: 'Equalizer Pro',
    signInGoogle: 'Sign in with Google',
    signOut: 'Sign Out',
    changePhoto: 'Change Photo',
    exportShare: 'Export & Share',
    smartQueueLabel: 'Up Next',
  },
};

export function getTranslations(lang: AppLanguage): TranslationStrings {
  return I18N_DICTIONARY[lang] || I18N_DICTIONARY.id;
}
