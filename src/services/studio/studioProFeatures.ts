/**
 * ReFourX Studio Pro Features Core (15 Modular On-Device Features — 100% API-Free).
 *
 * Feature catalog:
 *  1. Performance Mode Anti-Lag (`auto` | `smooth-30` | `eco-ram` | `pro-60`)
 *  2. Social Safe-Zone Guides (`off` | `tiktok` | `reels` | `shorts` | `whatsapp`)
 *  3. Audio-Reactive Visualizer Overlay (6 styles)
 *  4. Kinetic Creator Watermark (`@handle`, 4 corners, 3 styles, opacity)
 *  5. Pro Color Grading Sliders (`exposure`, `contrast`, `saturation`, `warmth`, `fade`)
 *  6. 8 One-Tap Cinematic Grade Recipes
 *  7. Kinetic Lyric Typography Pro (6 font pairings + scale + glow + vertical pos)
 *  8. Bilingual Dual-Subtitle (auto local translation line beneath active lyric)
 *  9. Cinematic Intro/Outro Fade + Outro Credit Card ("Listen on ReFourX")
 * 10. Dynamic Song Progress Bar (`off` | `top-thin` | `bottom-pill` | `corner-ring`)
 * 11. Viral Vector Stickers (`NOW PLAYING`, `VIBE CHECK`, `FAVORIT`, `REPEAT 24/7`, `LIVE LYRICS`, `BPM`)
 * 12. Smart HD Thumbnail Extractor helper
 * 13. Multi-Platform Export Presets (TikTok, IG Reels, YT Shorts, WA Status, IG Feed, YouTube)
 * 14. Custom Preset Vault (save/load/delete custom Studio recipes in safeStorage)
 * 15. BPM Beat-Grid Snap & Seamless A-B Loop helper
 */

import { readSafeJson, writeSafeJson } from '../../utils/safeStorage';
import type { StudioPerformanceMode } from './studioStabilityEngine';
import type { StudioVideoAspect } from '../studioVideoEngine';

export type StudioSafeZonePlatform = 'off' | 'tiktok' | 'reels' | 'shorts' | 'whatsapp';
export type StudioVisualizerStyle =
  | 'off'
  | 'neon-bars'
  | 'circular-halo'
  | 'wave-ribbon'
  | 'pulse-dots'
  | 'mirror-eq';
export type StudioWatermarkPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
export type StudioWatermarkStyle = 'minimal' | 'pill-glass' | 'editorial';
export type StudioProgressBarStyle = 'off' | 'top-thin' | 'bottom-pill' | 'corner-ring';
export type StudioFontPairingId =
  | 'swiss-sans'
  | 'editorial-serif'
  | 'mono-code'
  | 'bold-impact'
  | 'rounded-pop'
  | 'handwritten';
export type StudioViralStickerId =
  | 'none'
  | 'now-playing'
  | 'vibe-check'
  | 'favorit'
  | 'repeat-247'
  | 'live-lyrics'
  | 'bpm-badge';

export interface StudioColorGradePro {
  exposure: number; // -30..+30
  contrast: number; // -30..+40
  saturation: number; // -50..+50
  warmth: number; // -30..+30
  fade: number; // 0..35
}

export interface StudioProConfig {
  performanceMode: StudioPerformanceMode;
  safeZonePlatform: StudioSafeZonePlatform;
  visualizerStyle: StudioVisualizerStyle;
  visualizerAccent: string;
  watermarkText: string;
  watermarkPosition: StudioWatermarkPosition;
  watermarkStyle: StudioWatermarkStyle;
  watermarkOpacity: number; // 0.2..1
  colorGrade: StudioColorGradePro;
  activeGradePresetId: string;
  fontPairing: StudioFontPairingId;
  lyricScale: number; // 0.8..1.35
  lyricGlow: boolean;
  lyricVerticalOffsetPct: number; // -20..+20
  dualSubtitleEnabled: boolean;
  introFadeSec: number; // 0 | 0.5 | 1.0
  outroFadeSec: number; // 0 | 0.8 | 1.5
  outroCreditEnabled: boolean;
  progressBarStyle: StudioProgressBarStyle;
  viralSticker: StudioViralStickerId;
  beatSnapEnabled: boolean;
  abLoopEnabled: boolean;
}

export interface StudioCinematicGradePreset {
  id: string;
  label: string;
  swatch: string;
  grade: StudioColorGradePro;
}

export interface StudioPlatformExportPreset {
  id: string;
  label: string;
  aspect: StudioVideoAspect;
  safeZone: StudioSafeZonePlatform;
  recommendedDurationSec: 15 | 30 | 60;
  ecoRamPreferred: boolean;
  description: string;
}

export interface SavedStudioProRecipe {
  id: string;
  name: string;
  createdAt: number;
  config: StudioProConfig;
}

const STUDIO_PRO_CONFIG_STORAGE_ID = 'rfx_studio_pro_config_v132';
const STUDIO_PRO_VAULT_STORAGE_ID = 'rfx_studio_pro_recipes_v132';
const MAX_SAVED_RECIPES = 12;

export const DEFAULT_STUDIO_COLOR_GRADE: StudioColorGradePro = {
  exposure: 0,
  contrast: 0,
  saturation: 0,
  warmth: 0,
  fade: 0,
};

export const STUDIO_CINEMATIC_GRADE_PRESETS: readonly StudioCinematicGradePreset[] = [
  {
    id: 'studio-clean',
    label: 'Studio Clean',
    swatch: '#D4D4D8',
    grade: { exposure: 0, contrast: 0, saturation: 0, warmth: 0, fade: 0 },
  },
  {
    id: 'kodak-gold',
    label: 'Kodak Gold',
    swatch: '#F59E0B',
    grade: { exposure: 4, contrast: 10, saturation: 14, warmth: 20, fade: 8 },
  },
  {
    id: 'tokyo-neon',
    label: 'Tokyo Neon',
    swatch: '#EC4899',
    grade: { exposure: 2, contrast: 22, saturation: 28, warmth: -12, fade: 4 },
  },
  {
    id: 'warm-sunset',
    label: 'Warm Sunset',
    swatch: '#FB7185',
    grade: { exposure: 6, contrast: 8, saturation: 18, warmth: 26, fade: 6 },
  },
  {
    id: 'cyber-mint',
    label: 'Cyber Mint',
    swatch: '#C4F135',
    grade: { exposure: 0, contrast: 18, saturation: 12, warmth: -18, fade: 3 },
  },
  {
    id: 'deep-noir',
    label: 'Deep Noir',
    swatch: '#52525B',
    grade: { exposure: -6, contrast: 28, saturation: -48, warmth: -4, fade: 10 },
  },
  {
    id: 'pastel-dream',
    label: 'Pastel Dream',
    swatch: '#A78BFA',
    grade: { exposure: 10, contrast: -10, saturation: -8, warmth: 8, fade: 22 },
  },
  {
    id: 'vintage-90s',
    label: 'Vintage 90s',
    swatch: '#D97706',
    grade: { exposure: -2, contrast: 6, saturation: -14, warmth: 16, fade: 24 },
  },
];

export const STUDIO_PLATFORM_EXPORT_PRESETS: readonly StudioPlatformExportPreset[] = [
  {
    id: 'tiktok',
    label: 'TikTok 9:16',
    aspect: '9:16',
    safeZone: 'tiktok',
    recommendedDurationSec: 15,
    ecoRamPreferred: false,
    description: 'Vertikal 9:16 + panduan area aman tombol TikTok',
  },
  {
    id: 'reels',
    label: 'IG Reels 9:16',
    aspect: '9:16',
    safeZone: 'reels',
    recommendedDurationSec: 15,
    ecoRamPreferred: false,
    description: 'Vertikal 9:16 + panduan caption bawah Instagram Reels',
  },
  {
    id: 'shorts',
    label: 'YT Shorts 9:16',
    aspect: '9:16',
    safeZone: 'shorts',
    recommendedDurationSec: 30,
    ecoRamPreferred: false,
    description: 'Vertikal 9:16 30 detik siap YouTube Shorts',
  },
  {
    id: 'whatsapp',
    label: 'WA Status Hemat',
    aspect: '9:16',
    safeZone: 'whatsapp',
    recommendedDurationSec: 30,
    ecoRamPreferred: true,
    description: '720p stabil & ringan tanpa pecah di WhatsApp Status',
  },
  {
    id: 'ig-feed',
    label: 'IG Feed 1:1',
    aspect: '1:1',
    safeZone: 'off',
    recommendedDurationSec: 15,
    ecoRamPreferred: false,
    description: 'Persegi 1:1 tajam untuk feed & carousel musik',
  },
  {
    id: 'youtube',
    label: 'YouTube 16:9',
    aspect: '16:9',
    safeZone: 'off',
    recommendedDurationSec: 60,
    ecoRamPreferred: false,
    description: 'Layar lebar 16:9 sinematik hingga 60 detik',
  },
];

export const STUDIO_FONT_PAIRINGS: readonly {
  id: StudioFontPairingId;
  label: string;
  fontFamily: string;
}[] = [
  { id: 'swiss-sans', label: 'Swiss Sans', fontFamily: '"Plus Jakarta Sans", Inter, system-ui, sans-serif' },
  { id: 'editorial-serif', label: 'Editorial Serif', fontFamily: 'Georgia, "Times New Roman", serif' },
  { id: 'mono-code', label: 'Mono Code', fontFamily: '"JetBrains Mono", Consolas, monospace' },
  { id: 'bold-impact', label: 'Bold Impact', fontFamily: 'Impact, "Arial Black", sans-serif' },
  { id: 'rounded-pop', label: 'Rounded Pop', fontFamily: '"Trebuchet MS", "Segoe UI", sans-serif' },
  { id: 'handwritten', label: 'Handwritten', fontFamily: '"Segoe Script", "Brush Script MT", cursive' },
];

export const STUDIO_VIRAL_STICKERS: readonly {
  id: StudioViralStickerId;
  label: string;
  badgeText: string;
  accent: string;
}[] = [
  { id: 'none', label: 'Tanpa Stiker', badgeText: '', accent: '#FFFFFF' },
  { id: 'now-playing', label: 'NOW PLAYING', badgeText: '● NOW PLAYING', accent: '#C4F135' },
  { id: 'vibe-check', label: 'VIBE CHECK', badgeText: '✦ VIBE CHECK', accent: '#38BDF8' },
  { id: 'favorit', label: 'FAVORIT', badgeText: '♥ FAVORIT TRACK', accent: '#FB7185' },
  { id: 'repeat-247', label: 'REPEAT 24/7', badgeText: '↻ ON REPEAT 24/7', accent: '#FBBF24' },
  { id: 'live-lyrics', label: 'LIVE LYRICS', badgeText: '♪ LIVE LYRICS', accent: '#A78BFA' },
  { id: 'bpm-badge', label: 'BPM BADGE', badgeText: '⚡ BPM SYNC', accent: '#34D399' },
];

export function createDefaultStudioProConfig(): StudioProConfig {
  return {
    performanceMode: 'auto',
    safeZonePlatform: 'off',
    visualizerStyle: 'off',
    visualizerAccent: '#C4F135',
    watermarkText: '',
    watermarkPosition: 'top-right',
    watermarkStyle: 'pill-glass',
    watermarkOpacity: 0.78,
    colorGrade: { ...DEFAULT_STUDIO_COLOR_GRADE },
    activeGradePresetId: 'studio-clean',
    fontPairing: 'swiss-sans',
    lyricScale: 1,
    lyricGlow: true,
    lyricVerticalOffsetPct: 0,
    dualSubtitleEnabled: false,
    introFadeSec: 0.5,
    outroFadeSec: 0.8,
    outroCreditEnabled: false,
    progressBarStyle: 'off',
    viralSticker: 'none',
    beatSnapEnabled: true,
    abLoopEnabled: true,
  };
}

export function loadStudioProConfig(): StudioProConfig {
  const defaults = createDefaultStudioProConfig();
  const saved = readSafeJson<Partial<StudioProConfig> | null>(STUDIO_PRO_CONFIG_STORAGE_ID, null);
  if (!saved || typeof saved !== 'object') return defaults;
  return {
    ...defaults,
    ...saved,
    colorGrade: {
      ...defaults.colorGrade,
      ...(saved.colorGrade && typeof saved.colorGrade === 'object' ? saved.colorGrade : {}),
    },
  };
}

export function saveStudioProConfig(config: StudioProConfig): void {
  writeSafeJson(STUDIO_PRO_CONFIG_STORAGE_ID, config);
}

export function loadSavedStudioRecipes(): SavedStudioProRecipe[] {
  const list = readSafeJson<SavedStudioProRecipe[]>(STUDIO_PRO_VAULT_STORAGE_ID, []);
  return Array.isArray(list) ? list.slice(0, MAX_SAVED_RECIPES) : [];
}

export function saveStudioRecipeToVault(
  name: string,
  config: StudioProConfig
): SavedStudioProRecipe[] {
  const trimmed = (name || '').trim().slice(0, 36) || `Resep ${new Date().toLocaleTimeString('id-ID')}`;
  const current = loadSavedStudioRecipes();
  const recipe: SavedStudioProRecipe = {
    id: `recipe-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: trimmed,
    createdAt: Date.now(),
    config: {
      ...config,
      colorGrade: { ...config.colorGrade },
    },
  };
  const next = [recipe, ...current.filter((r) => r.name.toLowerCase() !== trimmed.toLowerCase())].slice(
    0,
    MAX_SAVED_RECIPES
  );
  writeSafeJson(STUDIO_PRO_VAULT_STORAGE_ID, next);
  return next;
}

export function deleteStudioRecipeFromVault(id: string): SavedStudioProRecipe[] {
  const next = loadSavedStudioRecipes().filter((r) => r.id !== id);
  writeSafeJson(STUDIO_PRO_VAULT_STORAGE_ID, next);
  return next;
}

/**
 * Snaps a clip start time to the nearest musical bar/beat grid based on track BPM
 * so seamless Reels loops never cut awkwardly mid-beat.
 */
export function snapTimeToBpmBeat(
  timeSec: number,
  bpm = 116,
  maxStartSec = 300,
  beatsPerSnap = 2
): number {
  const safeBpm = Number.isFinite(bpm) && bpm >= 55 && bpm <= 220 ? bpm : 116;
  const stepSec = (60 / safeBpm) * Math.max(1, beatsPerSnap);
  const snapped = Math.round(Math.max(0, timeSec) / stepSec) * stepSec;
  return Math.max(0, Math.min(Math.max(0, maxStartSec), Math.round(snapped * 10) / 10));
}

export function getFontFamilyForPairing(id: StudioFontPairingId): string {
  return STUDIO_FONT_PAIRINGS.find((f) => f.id === id)?.fontFamily || STUDIO_FONT_PAIRINGS[0].fontFamily;
}

/**
 * Checks whether any non-default Pro visual overlay is enabled so renderer skips
 * unnecessary passes when all overlays are off (zero overhead!).
 */
export function hasActiveStudioProOverlay(config: StudioProConfig, isExporting: boolean): boolean {
  const g = config.colorGrade;
  const hasGrade =
    g.exposure !== 0 || g.contrast !== 0 || g.saturation !== 0 || g.warmth !== 0 || g.fade !== 0;
  const hasSafeZone = !isExporting && config.safeZonePlatform !== 'off';
  return (
    hasGrade ||
    hasSafeZone ||
    config.visualizerStyle !== 'off' ||
    Boolean(config.watermarkText.trim()) ||
    config.dualSubtitleEnabled ||
    config.introFadeSec > 0 ||
    config.outroFadeSec > 0 ||
    config.outroCreditEnabled ||
    config.progressBarStyle !== 'off' ||
    config.viralSticker !== 'none'
  );
}
