export type AudioQuality = 'low' | 'normal' | 'high';
export type AppLanguage = 'id' | 'en';
export type AccentTheme = 'lime' | 'white';

export interface AppPreferences {
  listenerName: string;
  audioQuality: AudioQuality;
  crossfadeSec: number; // 0 to 12 seconds
  language: AppLanguage;
  accentTheme: AccentTheme;
  offlineLimitMb: number; // 100 to 2048 MB
  autoMixEnabled: boolean;
}

const PREFS_STORAGE_KEY = 'takt_app_preferences_v1';

export const DEFAULT_PREFERENCES: AppPreferences = {
  listenerName: 'Pendengar',
  audioQuality: 'normal',
  crossfadeSec: 0,
  language: 'id',
  accentTheme: 'lime',
  offlineLimitMb: 512,
  autoMixEnabled: true,
};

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
      audioQuality:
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
      offlineLimitMb:
        typeof parsed.offlineLimitMb === 'number' && Number.isFinite(parsed.offlineLimitMb)
          ? Math.max(64, Math.min(4096, Math.round(parsed.offlineLimitMb)))
          : DEFAULT_PREFERENCES.offlineLimitMb,
      autoMixEnabled:
        typeof parsed.autoMixEnabled === 'boolean'
          ? parsed.autoMixEnabled
          : DEFAULT_PREFERENCES.autoMixEnabled,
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
}

const I18N_DICTIONARY: Record<AppLanguage, TranslationStrings> = {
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
  },
};

export function getTranslations(lang: AppLanguage): TranslationStrings {
  return I18N_DICTIONARY[lang] || I18N_DICTIONARY.id;
}
