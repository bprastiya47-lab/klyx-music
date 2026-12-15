import { BUILTIN_STUDIO_TRACKS } from '../audio/builtinCatalog';
import { APP_VERSION, getBrandSocialLinks, type BrandSocialChannel } from '../brand/brand';
import {
  getHealthyInvidiousInstances,
  getHealthyPipedInstances,
  getRankedInvidiousInstances,
  getRankedPipedInstances,
} from '../services/sources/instanceHealth';
import type { Track } from '../types/music';
import { readSafeStorage, writeSafeStorage } from './safeStorage';

export const WHATS_NEW_SEEN_VERSION_KEY = 'refourx_whats_new_seen_v1';

export interface WhatsNewHighlight {
  id: string;
  tag: string;
  title: string;
  description: string;
}

export const WHATS_NEW_V13_HIGHLIGHTS: readonly WhatsNewHighlight[] = [
  {
    id: 'leo-ai-copilot',
    tag: 'Asisten AI Leo',
    title: 'Asisten AI Leo 100% Lokal · Radio DJ & Copilot Klip Studio',
    description:
      'Kontrol suara bebas genggam ("Halo Leo"), suara pria ringan natural tanpa API key eksternal, mode Radio DJ opsional, serta saran momen chorus otomatis di ReFourX Studio.',
  },
  {
    id: 'liquid-glass-bubble',
    tag: 'Desain',
    title: 'Liquid Glass + Transparent Bubble & Intro Android 60fps GPU',
    description:
      'Navigasi melayang Liquid Glass super halus dengan transisi tab instan tanpa jeda dan splash intro pure CSS 60fps yang menyatu dari splash sistem Android.',
  },
  {
    id: 'artist-radar-deeplink',
    tag: 'Artis & Berbagi',
    title: 'Profil Artis, Radar Rilis Lokal & Shareable Deep-Link',
    description:
      'Ikuti artis favoritmu untuk melihat rak "Artis yang Kamu Ikuti" & "Rilis Terbaru dari Artismu" di Beranda serta bagikan tautan langsung ?artist= dan ?album=.',
  },
  {
    id: 'true-gapless-loudness',
    tag: 'Audio Engine',
    title: 'True Gapless, Smart Loudness (-14 LUFS) & Native Sleep Timer',
    description:
      'Transisi antar lagu 0ms di Android Media3, normalisasi volume cerdas anti-clipping (LoudnessEnhancer & Web DSP), serta sleep timer native akurat walau layar mati.',
  },
  {
    id: 'offline-deck-pro',
    tag: 'Offline Deck Pro',
    title: 'Offline Deck Pro: Editor Metadata Audio Lokal & Kontrol Antrean Batch',
    description:
      'Ubah judul, artis, dan album trek lokal langsung di IndexedDB, serta jeda, lanjutkan, atau batalkan antrean unduhan playlist kapan saja.',
  },
] as const;

export type FollowSubscribeChannel = BrandSocialChannel & {
  readonly id: 'youtube' | 'tiktok' | 'instagram';
};

export const FOLLOW_SUBSCRIBE_CHANNELS: readonly FollowSubscribeChannel[] = getBrandSocialLinks();

export interface EcosystemAppItem {
  id: string;
  name: string;
  tagline: string;
  description: string;
  domain: string;
  url: string;
  accentHex: string;
}

export const OHTERNYATA_ECOSYSTEM_APPS: readonly EcosystemAppItem[] = [
  {
    id: 'ohternyatapedia',
    name: 'OHTERNYATAPEDIA',
    tagline: 'Ensiklopedia & Artikel Kurasi',
    description:
      'Pusat pengetahuan ringkas, panduan teknis, dan arsip rilis resmi dari ekosistem OHTERNYATA.',
    domain: 'ohternyatapedia.my.id',
    url: 'https://ohternyatapedia.my.id',
    accentHex: '#C4F135',
  },
  {
    id: 'psymetric',
    name: 'PsyMetric',
    tagline: 'Refleksi & Keseimbangan Diri',
    description:
      'Alat asesmen psikometrik ringan untuk memahami fokus, ritme belajar, dan kesehatan mental harian.',
    domain: 'psymetric.ohternyatapedia.my.id',
    url: 'https://psymetric.ohternyatapedia.my.id',
    accentHex: '#38BDF8',
  },
  {
    id: 'klipsynth',
    name: 'KlipSynth',
    tagline: 'Studio Video & Audio Kreatif',
    description:
      'Pendamping produksi klip visual, lirik sinematik, dan poster audio langsung dari peramban.',
    domain: 'klipsynth.ohternyatapedia.my.id',
    url: 'https://klipsynth.ohternyatapedia.my.id',
    accentHex: '#F5C451',
  },
] as const;

export function isDemoShowcaseMode(search?: string): boolean {
  const raw =
    typeof search === 'string'
      ? search
      : typeof window !== 'undefined'
        ? window.location.search
        : '';
  if (!raw) return false;
  try {
    const params = new URLSearchParams(raw.startsWith('?') ? raw : `?${raw}`);
    const val = (params.get('demo') || '').trim().toLowerCase();
    return val === '1' || val === 'true' || val === 'yes';
  } catch {
    return false;
  }
}

export function isSourceStatusRoute(pathname?: string, search?: string): boolean {
  const path =
    typeof pathname === 'string'
      ? pathname
      : typeof window !== 'undefined'
        ? window.location.pathname
        : '';
  const cleanPath = path.replace(/\/+$/, '').toLowerCase();
  if (cleanPath === '/status') return true;
  const rawSearch =
    typeof search === 'string'
      ? search
      : typeof window !== 'undefined'
        ? window.location.search
        : '';
  if (!rawSearch) return false;
  try {
    const params = new URLSearchParams(rawSearch.startsWith('?') ? rawSearch : `?${rawSearch}`);
    return (params.get('view') || '').trim().toLowerCase() === 'status';
  } catch {
    return false;
  }
}

export function getDemoShowcaseCatalog(): Track[] {
  return BUILTIN_STUDIO_TRACKS.map((track) => ({ ...track }));
}

export function shouldShowWhatsNew(version: string = APP_VERSION): boolean {
  const clean = version.trim();
  if (!clean) return false;
  const seen = readSafeStorage(WHATS_NEW_SEEN_VERSION_KEY);
  return seen !== clean;
}

export function markWhatsNewSeen(version: string = APP_VERSION): void {
  const clean = version.trim();
  if (!clean) return;
  writeSafeStorage(WHATS_NEW_SEEN_VERSION_KEY, clean);
}

export interface NonPersonalBugReportInput {
  appVersion?: string;
  platform?: 'web' | 'desktop' | 'android' | 'ios';
  osLabel?: string;
  locale?: string;
  theme?: string;
  online?: boolean;
  viewport?: string;
  note?: string;
}

function detectOsFamily(): string {
  if (typeof navigator === 'undefined') return 'Unknown OS';
  const ua = navigator.userAgent || '';
  if (/Android/i.test(ua)) return 'Android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Mac OS X|Macintosh/i.test(ua)) return 'macOS';
  if (/Linux/i.test(ua)) return 'Linux';
  return 'Other OS';
}

/**
 * Strips any accidentally pasted email addresses, bearer tokens, or query secrets
 * so exported bug reports remain strictly non-personal.
 */
function sanitizeOptionalNote(note?: string): string {
  if (!note) return '';
  return note
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
    .replace(/\b(?:Bearer|eyJ)[A-Za-z0-9._-]{12,}\b/g, '[redacted-token]')
    .replace(/(?:token|key|secret|password|auth)=[^&\s]+/gi, '[redacted-param]')
    .trim()
    .slice(0, 400);
}

export function buildNonPersonalBugReport(input: NonPersonalBugReportInput = {}): string {
  const version = input.appVersion || APP_VERSION;
  const platform = input.platform || 'web';
  const osLabel = input.osLabel || detectOsFamily();
  const locale = input.locale || 'id';
  const theme = input.theme || 'warm';
  const online =
    typeof input.online === 'boolean'
      ? input.online
      : typeof navigator !== 'undefined'
        ? navigator.onLine
        : true;
  const viewport =
    input.viewport ||
    (typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : 'unknown');

  const pipedAll = getRankedPipedInstances();
  const pipedHealthy = getHealthyPipedInstances();
  const invAll = getRankedInvidiousInstances();
  const invHealthy = getHealthyInvidiousInstances();

  const lines = [
    '=== Laporan Bug / Diagnostik Non-Personal ReFourX ===',
    `Versi Aplikasi : v${version}`,
    `Platform       : ${platform}`,
    `Sistem Operasi : ${osLabel}`,
    `Viewport       : ${viewport}`,
    `Bahasa / Tema  : ${locale} / ${theme}`,
    `Status Jaringan: ${online ? 'Online' : 'Offline'}`,
    `Sumber Piped   : ${pipedHealthy.length}/${pipedAll.length} siap`,
    `Sumber Invid.  : ${invHealthy.length}/${invAll.length} siap`,
    `Waktu UTC      : ${new Date().toISOString()}`,
    'Privasi        : Tanpa akun, tanpa token, tanpa riwayat pribadi.',
  ];

  const cleanNote = sanitizeOptionalNote(input.note);
  if (cleanNote) {
    lines.push(`Catatan        : ${cleanNote}`);
  }

  return lines.join('\n');
}
