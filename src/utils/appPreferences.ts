import { BRAND } from '../brand/brand';
import type { FestivalPreviewMode } from './festivalThemes';
import type { SmartQueueMode } from './musicPsychology';
import { triggerHapticPattern } from '../features/v9/core/ergonomicsEngine';
import { readSafeStorage, writeSafeStorage } from './safeStorage';

export type { SmartQueueMode };

export type AudioQuality = 'auto' | 'low' | 'normal' | 'high';
export type EffectiveAudioQuality = 'low' | 'normal' | 'high';
export type AppLanguage = 'id' | 'en' | 'ja' | 'ko' | 'zh' | 'ar' | 'es';

export interface AppLanguageOption {
  code: AppLanguage;
  nativeLabel: string;
  englishLabel: string;
  dir: 'ltr' | 'rtl';
}

export const APP_LANGUAGE_OPTIONS: readonly AppLanguageOption[] = [
  { code: 'id', nativeLabel: 'Bahasa Indonesia', englishLabel: 'Indonesian', dir: 'ltr' },
  { code: 'en', nativeLabel: 'English', englishLabel: 'English', dir: 'ltr' },
  { code: 'ja', nativeLabel: '日本語', englishLabel: 'Japanese', dir: 'ltr' },
  { code: 'ko', nativeLabel: '한국어', englishLabel: 'Korean', dir: 'ltr' },
  { code: 'zh', nativeLabel: '中文 (简体)', englishLabel: 'Mandarin', dir: 'ltr' },
  { code: 'ar', nativeLabel: 'العربية', englishLabel: 'Arabic', dir: 'rtl' },
  { code: 'es', nativeLabel: 'Español', englishLabel: 'Spanish', dir: 'ltr' },
];

const VALID_LANGUAGES = new Set<AppLanguage>(APP_LANGUAGE_OPTIONS.map((l) => l.code));

export function applyDocumentLanguage(lang: AppLanguage): void {
  if (typeof document === 'undefined') return;
  const opt = APP_LANGUAGE_OPTIONS.find((l) => l.code === lang) ?? APP_LANGUAGE_OPTIONS[0];
  document.documentElement.lang = opt.code;
  document.documentElement.dir = opt.dir;
}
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
  smartQueueMode?: SmartQueueMode;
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
  festivalLiveAnimationsEnabled?: boolean;
  smartVolumeLeveling?: boolean;
  nightComfortMode?: 'auto' | 'on' | 'off';
  smartBatteryNetworkSaver?: boolean;
  visualizerEnabled?: boolean;
  ultraBatterySaver?: boolean;
  ultraBatterySaverSnapshot?: UltraBatterySaverSnapshot | null;
  lockscreenLyricsEnabled?: boolean;
  androidLockscreenOverlayEnabled?: boolean;
}

export interface UltraBatterySaverSnapshot {
  visualizerEnabled: boolean;
  autoRadioEnabled: boolean;
  festivalLiveAnimationsEnabled: boolean;
  handsFreeVoiceEnabled: boolean;
}

export const PREFS_STORAGE_KEY = 'takt_app_preferences_v1';
export const PREFS_SCHEMA_VERSION_KEY = 'refourx_schema_version';
export const CURRENT_PREFS_SCHEMA_VERSION = 13;
const SAFE_MODE_SESSION_KEY = 'refourx_safe_mode_session_v1';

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
  smartQueueMode: 'strict',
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
  festivalLiveAnimationsEnabled: true,
  smartVolumeLeveling: true,
  nightComfortMode: 'auto',
  smartBatteryNetworkSaver: true,
  visualizerEnabled: true,
  ultraBatterySaver: false,
  ultraBatterySaverSnapshot: null,
  lockscreenLyricsEnabled: true,
  androidLockscreenOverlayEnabled: false,
};

export const APPEARANCE_DEFAULT_RESET_PATCH: Partial<AppPreferences> = {
  surfaceTheme: 'warm',
  accentTheme: 'lime',
  autoFestivalTheme: false,
  festivalThemePreview: 'none',
  festivalLiveAnimationsEnabled: true,
  reduceGlare: false,
  autoNightWarmth: false,
  nightComfortMode: 'auto',
};

export function clearLegacyAppearanceStorageKeys(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem('surfaceTheme');
    localStorage.removeItem('accentTheme');
    localStorage.removeItem('festivalThemePreview');
  } catch {
    // Ignore storage restrictions
  }
}

export function isSafeModeSessionActive(): boolean {
  try {
    if (typeof sessionStorage !== 'undefined') {
      return sessionStorage.getItem(SAFE_MODE_SESSION_KEY) === '1';
    }
  } catch {
    // Ignore restricted sessionStorage
  }
  return false;
}

export function setSafeModeSessionActive(active: boolean): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      if (active) {
        sessionStorage.setItem(SAFE_MODE_SESSION_KEY, '1');
      } else {
        sessionStorage.removeItem(SAFE_MODE_SESSION_KEY);
      }
    }
  } catch {
    // Ignore restricted sessionStorage
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('refourx:safe-mode-change', { detail: { active } }));
  }
}

export function isBatterySaverVisualThrottleActive(prefs?: Pick<AppPreferences, 'ultraBatterySaver' | 'visualizerEnabled'>): boolean {
  if (isSafeModeSessionActive()) return true;
  if (prefs) {
    if (prefs.ultraBatterySaver) return true;
    if (prefs.visualizerEnabled === false) return true;
    return false;
  }
  const current = loadAppPreferences();
  return Boolean(current.ultraBatterySaver || current.visualizerEnabled === false);
}

export function toggleUltraBatterySaverPreferences(
  prefs: AppPreferences,
  enable: boolean,
  currentHandsFreeVoiceEnabled: boolean
): { nextPrefs: AppPreferences; nextHandsFreeVoiceEnabled: boolean } {
  if (enable) {
    const snapshot: UltraBatterySaverSnapshot = prefs.ultraBatterySaverSnapshot ?? {
      visualizerEnabled: prefs.visualizerEnabled ?? true,
      autoRadioEnabled: prefs.autoRadioEnabled,
      festivalLiveAnimationsEnabled: prefs.festivalLiveAnimationsEnabled ?? true,
      handsFreeVoiceEnabled: currentHandsFreeVoiceEnabled,
    };
    return {
      nextPrefs: {
        ...prefs,
        ultraBatterySaver: true,
        ultraBatterySaverSnapshot: snapshot,
        visualizerEnabled: false,
        autoRadioEnabled: false,
        festivalLiveAnimationsEnabled: false,
        smartBatteryNetworkSaver: true,
      },
      nextHandsFreeVoiceEnabled: false,
    };
  }

  const snap = prefs.ultraBatterySaverSnapshot;
  return {
    nextPrefs: {
      ...prefs,
      ultraBatterySaver: false,
      ultraBatterySaverSnapshot: null,
      visualizerEnabled: snap ? snap.visualizerEnabled : true,
      autoRadioEnabled: snap ? snap.autoRadioEnabled : true,
      festivalLiveAnimationsEnabled: snap ? snap.festivalLiveAnimationsEnabled : true,
    },
    nextHandsFreeVoiceEnabled: snap ? snap.handsFreeVoiceEnabled : currentHandsFreeVoiceEnabled,
  };
}

export function migratePreferencesSchemaIfNeeded(
  parsed: Partial<AppPreferences>
): { migrated: Partial<AppPreferences>; fromVersion: number; toVersion: number } {
  const rawVer = readSafeStorage(PREFS_SCHEMA_VERSION_KEY);
  const fromVersion = rawVer ? Math.max(0, Number.parseInt(rawVer, 10) || 0) : 12;
  const next: Partial<AppPreferences> = { ...parsed };

  if (fromVersion < CURRENT_PREFS_SCHEMA_VERSION) {
    if (typeof next.visualizerEnabled !== 'boolean') {
      next.visualizerEnabled = true;
    }
    if (typeof next.ultraBatterySaver !== 'boolean') {
      next.ultraBatterySaver = false;
    }
    if (!next.smartQueueMode) {
      next.smartQueueMode = 'strict';
    }
    writeSafeStorage(PREFS_SCHEMA_VERSION_KEY, String(CURRENT_PREFS_SCHEMA_VERSION));
  } else if (!rawVer) {
    writeSafeStorage(PREFS_SCHEMA_VERSION_KEY, String(CURRENT_PREFS_SCHEMA_VERSION));
  }

  return { migrated: next, fromVersion, toVersion: CURRENT_PREFS_SCHEMA_VERSION };
}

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
    const raw = readSafeStorage(PREFS_STORAGE_KEY);
    if (!raw) {
      if (!readSafeStorage(PREFS_SCHEMA_VERSION_KEY)) {
        writeSafeStorage(PREFS_SCHEMA_VERSION_KEY, String(CURRENT_PREFS_SCHEMA_VERSION));
      }
      return { ...DEFAULT_PREFERENCES };
    }
    const rawParsed = JSON.parse(raw) as Partial<AppPreferences>;
    const { migrated: parsed, fromVersion } = migratePreferencesSchemaIfNeeded(rawParsed);
    const normalized: AppPreferences = {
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
      language:
        typeof parsed.language === 'string' && VALID_LANGUAGES.has(parsed.language as AppLanguage)
          ? (parsed.language as AppLanguage)
          : 'id',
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
          ? parsed.offlineLimitMb <= 0
            ? 0
            : Math.max(128, Math.min(5120, Math.round(parsed.offlineLimitMb)))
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
      smartQueueMode:
        parsed.smartQueueMode === 'strict' ||
        parsed.smartQueueMode === 'artist' ||
        parsed.smartQueueMode === 'chill' ||
        parsed.smartQueueMode === 'energetic'
          ? parsed.smartQueueMode
          : 'strict',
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
        parsed.festivalThemePreview === 'album-dynamic' ||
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
      festivalLiveAnimationsEnabled:
        typeof parsed.festivalLiveAnimationsEnabled === 'boolean'
          ? parsed.festivalLiveAnimationsEnabled
          : DEFAULT_PREFERENCES.festivalLiveAnimationsEnabled,
      smartVolumeLeveling:
        typeof parsed.smartVolumeLeveling === 'boolean'
          ? parsed.smartVolumeLeveling
          : DEFAULT_PREFERENCES.smartVolumeLeveling,
      nightComfortMode:
        parsed.nightComfortMode === 'on' ||
        parsed.nightComfortMode === 'off' ||
        parsed.nightComfortMode === 'auto'
          ? parsed.nightComfortMode
          : 'auto',
      smartBatteryNetworkSaver:
        typeof parsed.smartBatteryNetworkSaver === 'boolean'
          ? parsed.smartBatteryNetworkSaver
          : DEFAULT_PREFERENCES.smartBatteryNetworkSaver,
      visualizerEnabled:
        typeof parsed.visualizerEnabled === 'boolean'
          ? parsed.visualizerEnabled
          : DEFAULT_PREFERENCES.visualizerEnabled,
      ultraBatterySaver:
        typeof parsed.ultraBatterySaver === 'boolean'
          ? parsed.ultraBatterySaver
          : DEFAULT_PREFERENCES.ultraBatterySaver,
      ultraBatterySaverSnapshot:
        parsed.ultraBatterySaverSnapshot && typeof parsed.ultraBatterySaverSnapshot === 'object'
          ? {
              visualizerEnabled: Boolean(parsed.ultraBatterySaverSnapshot.visualizerEnabled),
              autoRadioEnabled: Boolean(parsed.ultraBatterySaverSnapshot.autoRadioEnabled),
              festivalLiveAnimationsEnabled: Boolean(
                parsed.ultraBatterySaverSnapshot.festivalLiveAnimationsEnabled
              ),
              handsFreeVoiceEnabled: Boolean(parsed.ultraBatterySaverSnapshot.handsFreeVoiceEnabled),
            }
          : null,
      lockscreenLyricsEnabled:
        typeof parsed.lockscreenLyricsEnabled === 'boolean'
          ? parsed.lockscreenLyricsEnabled
          : DEFAULT_PREFERENCES.lockscreenLyricsEnabled,
      androidLockscreenOverlayEnabled:
        typeof parsed.androidLockscreenOverlayEnabled === 'boolean'
          ? parsed.androidLockscreenOverlayEnabled
          : DEFAULT_PREFERENCES.androidLockscreenOverlayEnabled,
    };
    if (fromVersion < CURRENT_PREFS_SCHEMA_VERSION) {
      writeSafeStorage(PREFS_STORAGE_KEY, JSON.stringify(normalized));
    }
    return normalized;
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function saveAppPreferences(prefs: AppPreferences): void {
  writeSafeStorage(PREFS_SCHEMA_VERSION_KEY, String(CURRENT_PREFS_SCHEMA_VERSION));
  writeSafeStorage(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('refourx:prefs-updated', { detail: prefs }));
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

export function applyNightComfortAttribute(
  mode: 'auto' | 'on' | 'off' = 'auto',
  now = new Date()
): boolean {
  const hour = now.getHours();
  const active = mode === 'on' || (mode === 'auto' && (hour >= 22 || hour < 6));
  if (typeof document !== 'undefined') {
    if (active) {
      document.documentElement.setAttribute('data-night-comfort', 'true');
    } else {
      document.documentElement.removeAttribute('data-night-comfort');
    }
  }
  return active;
}

/**
 * Cross-platform tactile haptic feedback (Capacitor Android/iOS Haptics + Web Vibration API).
 */
export function triggerHaptic(durationMs = 8): void {
  const pattern =
    durationMs >= 20 ? 'heavy' : durationMs >= 12 ? 'medium' : durationMs >= 8 ? 'light' : 'tap';
  void triggerHapticPattern(pattern);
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
  ja: {
    greetingPrefix: 'こんにちは',
    featuredTitle: 'あなたへのおすすめ',
    seeAll: 'すべて見る',
    recommendedTitle: 'ピックアップ',
    recentlyPlayedTitle: '最近再生した曲',
    searchPlaceholder: '曲名、アーティスト、ジャンル、ムードを検索...',
    nowPlayingTitle: '再生中',
    addToPlaylist: 'プレイリストに追加',
    saveOffline: 'オフライン保存',
    savedOffline: 'オフライン保存済み',
    settingsTitle: '設定',
    navHome: 'ホーム',
    navSearch: '探索',
    navPlaylists: 'プレイリスト',
    navOffline: 'オフライン',
    navSocial: 'ソーシャル',
    lyricsTitle: '歌詞・コード',
    queueTitle: '再生キュー',
    studioTitle: BRAND.features.studio,
    socialTitle: `${BRAND.name} ソーシャル`,
    equalizerTitle: 'イコライザー Pro',
    signInGoogle: 'Googleでログイン',
    signOut: 'ログアウト',
    changePhoto: '写真を変更',
    exportShare: '書き出し・共有',
    smartQueueLabel: '次に再生',
  },
  ko: {
    greetingPrefix: '안녕하세요',
    featuredTitle: '맞춤 추천',
    seeAll: '모두 보기',
    recommendedTitle: '추천 음악',
    recentlyPlayedTitle: '최근 재생한 곡',
    searchPlaceholder: '노래, 아티스트, 장르, 무드 검색...',
    nowPlayingTitle: '지금 재생 중',
    addToPlaylist: '플레이리스트에 추가',
    saveOffline: '오프라인 저장',
    savedOffline: '오프라인 저장됨',
    settingsTitle: '설정',
    navHome: '홈',
    navSearch: '탐색',
    navPlaylists: '플레이리스트',
    navOffline: '오프라인',
    navSocial: '소셜',
    lyricsTitle: '가사 및 코드',
    queueTitle: '재생 대기열',
    studioTitle: BRAND.features.studio,
    socialTitle: `${BRAND.name} 소셜`,
    equalizerTitle: '이퀄라이저 Pro',
    signInGoogle: 'Google로 로그인',
    signOut: '로그아웃',
    changePhoto: '사진 변경',
    exportShare: '내보내기 및 공유',
    smartQueueLabel: '다음 재생',
  },
  zh: {
    greetingPrefix: '你好',
    featuredTitle: '为你精选',
    seeAll: '查看全部',
    recommendedTitle: '每日推荐',
    recentlyPlayedTitle: '最近播放',
    searchPlaceholder: '搜索歌曲、歌手、流派或心情...',
    nowPlayingTitle: '正在播放',
    addToPlaylist: '添加到歌单',
    saveOffline: '离线缓存',
    savedOffline: '已离线缓存',
    settingsTitle: '设置',
    navHome: '首页',
    navSearch: '发现',
    navPlaylists: '歌单',
    navOffline: '离线',
    navSocial: '社区',
    lyricsTitle: '歌词与和弦',
    queueTitle: '播放队列',
    studioTitle: BRAND.features.studio,
    socialTitle: `${BRAND.name} 社区`,
    equalizerTitle: '专业均衡器',
    signInGoogle: '使用 Google 登录',
    signOut: '退出登录',
    changePhoto: '更换头像',
    exportShare: '导出与分享',
    smartQueueLabel: '接下来播放',
  },
  ar: {
    greetingPrefix: 'مرحباً',
    featuredTitle: 'مختارات لك',
    seeAll: 'عرض الكل',
    recommendedTitle: 'موصى به',
    recentlyPlayedTitle: 'استمعت مؤخراً',
    searchPlaceholder: 'ابحث عن أغنية أو فنان أو نوع أو مزاج...',
    nowPlayingTitle: 'قيد التشغيل',
    addToPlaylist: 'إضافة إلى قائمة التشغيل',
    saveOffline: 'حفظ بدون إنترنت',
    savedOffline: 'محفوظ بدون إنترنت',
    settingsTitle: 'الإعدادات',
    navHome: 'الرئيسية',
    navSearch: 'استكشاف',
    navPlaylists: 'القوائم',
    navOffline: 'بدون إنترنت',
    navSocial: 'اجتماعي',
    lyricsTitle: 'الكلمات والأوتار',
    queueTitle: 'قائمة الانتظار',
    studioTitle: BRAND.features.studio,
    socialTitle: `${BRAND.name} اجتماعي`,
    equalizerTitle: 'معادل الصوت Pro',
    signInGoogle: 'تسجيل الدخول عبر Google',
    signOut: 'تسجيل الخروج',
    changePhoto: 'تغيير الصورة',
    exportShare: 'تصدير ومشاركة',
    smartQueueLabel: 'التالي',
  },
  es: {
    greetingPrefix: 'Hola',
    featuredTitle: 'Destacado Para Ti',
    seeAll: 'Ver todo',
    recommendedTitle: 'Recomendado',
    recentlyPlayedTitle: 'Reproducido Recientemente',
    searchPlaceholder: 'Buscar canciones, artistas, géneros o ambiente...',
    nowPlayingTitle: 'Reproduciendo Ahora',
    addToPlaylist: 'Añadir a Playlist',
    saveOffline: 'Guardar Sin Conexión',
    savedOffline: 'Guardado Sin Conexión',
    settingsTitle: 'Ajustes',
    navHome: 'Inicio',
    navSearch: 'Explorar',
    navPlaylists: 'Playlists',
    navOffline: 'Offline',
    navSocial: 'Social',
    lyricsTitle: 'Letras y Acordes',
    queueTitle: 'Cola de Reproducción',
    studioTitle: BRAND.features.studio,
    socialTitle: `${BRAND.name} Social`,
    equalizerTitle: 'Ecualizador Pro',
    signInGoogle: 'Iniciar sesión con Google',
    signOut: 'Cerrar sesión',
    changePhoto: 'Cambiar Foto',
    exportShare: 'Exportar y Compartir',
    smartQueueLabel: 'A Continuación',
  },
};

export function getTranslations(lang: AppLanguage): TranslationStrings {
  return I18N_DICTIONARY[lang] || I18N_DICTIONARY.id;
}
