import { useEffect, useState } from 'react';
import { readSafeStorage, writeSafeStorage } from '../utils/safeStorage';

export type AppLocale = 'id' | 'en';

export const LOCALE_STORAGE_KEY = 'refourx_locale_v1';

const DICTIONARIES = {
  id: {
    'nav.home': 'Beranda',
    'nav.search': 'Cari',
    'nav.library': 'Pustaka',
    'nav.offline': 'Offline',
    'nav.settings': 'Pengaturan',
    'nav.wrapped': 'Statistik',
    'player.play': 'Putar',
    'player.pause': 'Jeda',
    'player.next': 'Lagu Berikutnya',
    'player.prev': 'Lagu Sebelumnya',
    'player.queue': 'Antrean',
    'player.lyrics': 'Lirik',
    'player.audioMode': 'Mode Audio',
    'player.videoMode': 'Mode Video',
    'player.focusSession': 'Sesi Fokus 25/50m',
    'settings.title': 'Pengaturan',
    'settings.language': 'Bahasa Aplikasi',
    'settings.languageDesc': 'Pilih bahasa tampilan navigasi, pemutar, dan pengaturan',
    'settings.appearance': 'Tampilan & Privasi',
    'settings.about': 'Tentang & Diagnostik',
    'settings.whatsNew': 'Apa yang Baru (v13)',
    'settings.reportBug': 'Lapor Bug / Masukan',
    'settings.sourceStatus': 'Status Sumber',
    'settings.followTitle': 'Ikuti & Subscribe',
    'preset.student': 'Pelajar / Fokus',
    'preset.audiophile': 'Audiophile / DSP',
    'preset.saver': 'Hemat Kuota / Offline',
    'preset.creator': 'Kreator Konten',
    'menu.recommendCard': 'Kartu Rekomendasi Lagu ReFourX',
    'menu.close': 'Tutup menu',
  },
  en: {
    'nav.home': 'Home',
    'nav.search': 'Search',
    'nav.library': 'Library',
    'nav.offline': 'Offline',
    'nav.settings': 'Settings',
    'nav.wrapped': 'Insights',
    'player.play': 'Play',
    'player.pause': 'Pause',
    'player.next': 'Next Track',
    'player.prev': 'Previous Track',
    'player.queue': 'Queue',
    'player.lyrics': 'Lyrics',
    'player.audioMode': 'Audio Mode',
    'player.videoMode': 'Video Mode',
    'player.focusSession': 'Focus Session 25/50m',
    'settings.title': 'Settings',
    'settings.language': 'App Language',
    'settings.languageDesc': 'Choose display language for navigation, player, and settings',
    'settings.appearance': 'Appearance & Privacy',
    'settings.about': 'About & Diagnostics',
    'settings.whatsNew': "What's New (v13)",
    'settings.reportBug': 'Report Bug / Feedback',
    'settings.sourceStatus': 'Source Status',
    'settings.followTitle': 'Follow & Subscribe',
    'preset.student': 'Student / Focus',
    'preset.audiophile': 'Audiophile / DSP',
    'preset.saver': 'Data Saver / Offline',
    'preset.creator': 'Content Creator',
    'menu.recommendCard': 'ReFourX Track Recommendation Card',
    'menu.close': 'Close menu',
  },
} as const;

export type I18nKey = keyof typeof DICTIONARIES.id;

const localeListeners = new Set<(locale: AppLocale) => void>();

export function getAppLocale(): AppLocale {
  const saved = readSafeStorage(LOCALE_STORAGE_KEY);
  return saved === 'en' ? 'en' : 'id';
}

export function setAppLocale(locale: AppLocale): AppLocale {
  const normalized: AppLocale = locale === 'en' ? 'en' : 'id';
  writeSafeStorage(LOCALE_STORAGE_KEY, normalized);
  if (typeof document !== 'undefined') {
    document.documentElement.lang = normalized;
  }
  for (const listener of localeListeners) {
    try {
      listener(normalized);
    } catch {
      // Ignore subscriber errors
    }
  }
  return normalized;
}

export function subscribeLocale(listener: (locale: AppLocale) => void): () => void {
  localeListeners.add(listener);
  return () => {
    localeListeners.delete(listener);
  };
}

export function translate(key: I18nKey, locale?: AppLocale): string {
  const active = locale ?? getAppLocale();
  return DICTIONARIES[active][key] ?? DICTIONARIES.id[key] ?? key;
}

export function useI18n(): {
  locale: AppLocale;
  setLocale: (next: AppLocale) => void;
  t: (key: I18nKey) => string;
} {
  const [locale, setLocaleState] = useState<AppLocale>(() => getAppLocale());

  useEffect(() => subscribeLocale(setLocaleState), []);

  return {
    locale,
    setLocale: (next: AppLocale) => {
      setAppLocale(next);
    },
    t: (key: I18nKey) => translate(key, locale),
  };
}
