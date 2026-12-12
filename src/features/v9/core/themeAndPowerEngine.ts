import {
  clampAccentSaturation,
  contrastRatio,
  deriveMutedAlbumAccent,
  ensureAccessibleColor,
  parseHexRgb,
  rgbToHex,
} from '../../../utils/contrastGuard';
import {
  DEFAULT_KLYX_THEME_TOKENS,
  syncNativeStatusBarTheme,
  type FestivalGlobalTokens,
} from '../../../utils/festivalThemes';
import type { AudioQuality } from '../../../utils/appPreferences';

/**
 * ReFourX v13 Editorial Theme Engine — Adaptive Viewport Lock, Light Editorial Matte,
 * Muted Dynamic Album-Art Accent (WCAG AA), and Smart Network & Battery Saver Engine.
 * Strict Editorial Obsidian & Warm Alabaster Matte aesthetic — zero generic neon glows,
 * every dynamic palette token verified against `contrastGuard.ts` (>= 4.5:1 accent, >= 7:1 text).
 */

export type EditorialPolarity = 'dark' | 'light-editorial';

/**
 * Canonical "Light Editorial Matte" tokens — warm alabaster canvas (#F6F5F2),
 * soft stone tonal cards (#ECEAE4), deep charcoal ink (#18181B), and controlled
 * WCAG AA olive-lime accent (#3F6212) with zero harsh glare or neon shadows.
 */
export const LIGHT_EDITORIAL_MATTE_TOKENS: FestivalGlobalTokens = {
  bgBase: '#F6F5F2',
  bgElevated: '#E4E1D8',
  surfaceCard: '#ECEAE4',
  borderSubtle: 'rgba(24, 24, 27, 0.08)',
  accentPrimary: '#3F6212',
  accentSecondary: '#365314',
  glow: 'none',
  patternOpacity: '0',
  statusBarStyle: 'LIGHT',
  patternStyle: 'none',
  textOnBg: '#18181B',
  textOnAccent: '#F6F5F2',
};

export type DeviceViewportTier = 'compact-360' | 'mobile' | 'tablet' | 'desktop';

export function classifyDeviceViewport(widthPx: number): DeviceViewportTier {
  if (widthPx <= 390) return 'compact-360';
  if (widthPx < 768) return 'mobile';
  if (widthPx < 1024) return 'tablet';
  return 'desktop';
}

export function enforceGlobalViewportLock(): void {
  if (typeof document === 'undefined') return;
  const html = document.documentElement;
  const body = document.body;
  for (const el of [html, body]) {
    if (!el) continue;
    el.style.maxWidth = '100vw';
    el.style.overflowX = 'hidden';
    el.style.overscrollBehaviorX = 'none';
  }
}

function mixHex(hexA: string, hexB: string, weightA: number): string {
  const a = parseHexRgb(hexA) ?? [11, 15, 12];
  const b = parseHexRgb(hexB) ?? [196, 241, 53];
  const w = Math.max(0, Math.min(1, weightA));
  return rgbToHex(
    a[0] * w + b[0] * (1 - w),
    a[1] * w + b[1] * (1 - w),
    a[2] * w + b[2] * (1 - w)
  );
}

function parseColorInputToRgb(input: string | null | undefined): [number, number, number] | null {
  if (!input) return null;
  const trimmed = input.trim();
  const fromHex = parseHexRgb(trimmed);
  if (fromHex) return fromHex;
  const rgbMatch = trimmed.match(/^(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})$/);
  if (rgbMatch) {
    return [
      Math.min(255, Number(rgbMatch[1])),
      Math.min(255, Number(rgbMatch[2])),
      Math.min(255, Number(rgbMatch[3])),
    ];
  }
  return null;
}

/**
 * Computes WCAG-compliant Editorial Obsidian (or Light Editorial Matte) tokens
 * with 1 muted, saturation-clamped album accent color (accepts `#RRGGBB` or `"R, G, B"`).
 * Zero generic neon glow; guarantees >= 4.5:1 accent and >= 7:1 body text contrast.
 */
export function computeDynamicAlbumThemeTokens(
  dominantColor: string | null | undefined,
  options?: { mode?: EditorialPolarity }
): FestivalGlobalTokens {
  const mode: EditorialPolarity = options?.mode ?? 'dark';
  const parsed = parseColorInputToRgb(dominantColor);
  if (!parsed) {
    return mode === 'light-editorial'
      ? LIGHT_EDITORIAL_MATTE_TOKENS
      : { ...DEFAULT_KLYX_THEME_TOKENS, glow: 'none' };
  }

  const rawHex = rgbToHex(parsed[0], parsed[1], parsed[2]);
  const mutedHue = clampAccentSaturation(rawHex, 0.48);

  if (mode === 'light-editorial') {
    const bgBase = mixHex('#F6F5F2', mutedHue, 0.96);
    const surfaceCard = mixHex('#ECEAE4', mutedHue, 0.94);
    const bgElevated = mixHex('#E4E1D8', mutedHue, 0.92);

    const accentPrimary = deriveMutedAlbumAccent(mutedHue, bgBase, {
      fallbackHex: LIGHT_EDITORIAL_MATTE_TOKENS.accentPrimary,
      minRatio: 4.5,
      maxSaturation: 0.48,
    });
    const accentSecondary = deriveMutedAlbumAccent(mixHex(accentPrimary, '#18181B', 0.72), bgBase, {
      fallbackHex: LIGHT_EDITORIAL_MATTE_TOKENS.accentSecondary,
      minRatio: 4.5,
      maxSaturation: 0.42,
    });
    const textOnBg = ensureAccessibleColor('#18181B', bgBase, '#09090B', 7.0);
    const textOnAccent =
      contrastRatio('#F6F5F2', accentPrimary) >= 4.5
        ? '#F6F5F2'
        : ensureAccessibleColor('#18181B', accentPrimary, '#FFFFFF', 4.5);

    return {
      bgBase,
      bgElevated,
      surfaceCard,
      borderSubtle: 'rgba(24, 24, 27, 0.08)',
      accentPrimary,
      accentSecondary,
      glow: 'none',
      patternOpacity: '0',
      statusBarStyle: 'LIGHT',
      patternStyle: 'none',
      textOnBg,
      textOnAccent,
    };
  }

  // Obsidian Dark Editorial: quiet tonal layering softly infused (6%..12%) with muted album hue
  const bgBase = mixHex('#0B0F0C', mutedHue, 0.93);
  const bgElevated = mixHex('#131815', mutedHue, 0.90);
  const surfaceCard = mixHex('#181E1A', mutedHue, 0.88);

  const accentPrimary = deriveMutedAlbumAccent(mutedHue, bgBase, {
    fallbackHex: DEFAULT_KLYX_THEME_TOKENS.accentPrimary,
    minRatio: 4.5,
    maxSaturation: 0.5,
  });
  const accentSecondary = deriveMutedAlbumAccent(mixHex(accentPrimary, '#F4F7F4', 0.65), bgBase, {
    fallbackHex: '#E8F5B3',
    minRatio: 4.5,
    maxSaturation: 0.42,
  });
  const textOnBg = ensureAccessibleColor('#F4F7F4', bgBase, '#FFFFFF', 7.0);
  const textOnAccent =
    contrastRatio('#0B0F0C', accentPrimary) >= 4.5
      ? '#0B0F0C'
      : ensureAccessibleColor('#FFFFFF', accentPrimary, '#0B0F0C', 4.5);

  const accRgb = parseHexRgb(accentPrimary) ?? [196, 241, 53];

  return {
    bgBase,
    bgElevated,
    surfaceCard,
    borderSubtle: `rgba(${accRgb[0]}, ${accRgb[1]}, ${accRgb[2]}, 0.12)`,
    accentPrimary,
    accentSecondary,
    glow: 'none',
    patternOpacity: '0',
    statusBarStyle: 'DARK',
    patternStyle: 'none',
    textOnBg,
    textOnAccent,
  };
}

/**
 * Injects dynamic album-art theme tokens globally into `:root` (`--klyx-*` & `--takt-*`)
 * and synchronizes Capacitor native StatusBar. Respects active Light Editorial Matte mode.
 */
export function applyDynamicAlbumAppTheme(
  dominantHex: string | null | undefined,
  options?: { mode?: EditorialPolarity }
): FestivalGlobalTokens {
  let resolvedMode: EditorialPolarity = options?.mode ?? 'dark';
  if (!options?.mode && typeof document !== 'undefined') {
    const activeTheme = document.documentElement.getAttribute('data-theme');
    if (activeTheme === 'light' || activeTheme === 'light-editorial') {
      resolvedMode = 'light-editorial';
    }
  }

  const tokens = computeDynamicAlbumThemeTokens(dominantHex, { mode: resolvedMode });
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.setAttribute('data-festival-theme', 'album-dynamic');
    root.style.setProperty('--klyx-bg-base', tokens.bgBase);
    root.style.setProperty('--klyx-bg-elevated', tokens.bgElevated);
    root.style.setProperty('--klyx-surface-card', tokens.surfaceCard);
    root.style.setProperty('--klyx-border-subtle', tokens.borderSubtle);
    root.style.setProperty('--klyx-accent-primary', tokens.accentPrimary);
    root.style.setProperty('--klyx-accent-secondary', tokens.accentSecondary);
    root.style.setProperty('--klyx-glow', 'none');
    root.style.setProperty('--klyx-pattern-opacity', '0');

    root.style.setProperty('--takt-bg', tokens.bgBase);
    root.style.setProperty('--takt-bg-grad', tokens.bgBase);
    root.style.setProperty('--takt-surface', tokens.surfaceCard);
    root.style.setProperty('--takt-surface-elevated', tokens.bgElevated);
    root.style.setProperty('--takt-border', tokens.borderSubtle);
    root.style.setProperty('--takt-accent', tokens.accentPrimary);
    root.style.setProperty('--takt-accent-fg', tokens.textOnAccent);
    root.style.setProperty('--takt-accent-glow', 'none');
    root.style.setProperty('--takt-text', tokens.textOnBg);
    const rgb = parseHexRgb(tokens.accentPrimary);
    if (rgb) {
      root.style.setProperty('--takt-accent-rgb', `${rgb[0]}, ${rgb[1]}, ${rgb[2]}`);
    }
    void syncNativeStatusBarTheme(tokens.bgBase, tokens.statusBarStyle);
  }
  return tokens;
}

// ============================================================================
// FEATURE 3: SMART NETWORK & BATTERY SAVER ENGINE
// ============================================================================

export type NetworkEffectiveType = 'slow-2g' | '2g' | '3g' | '4g' | 'unknown';

export interface SmartPowerNetworkInput {
  batteryLevel?: number | null; // 0..1
  batteryCharging?: boolean | null;
  effectiveConnectionType?: string | null;
  downlinkMbps?: number | null;
  saveData?: boolean | null;
  userPreferredQuality?: AudioQuality;
  manualBatterySaver?: boolean;
}

export interface SmartPowerNetworkDecision {
  saverActive: boolean;
  lowBatteryTriggered: boolean;
  slowNetworkTriggered: boolean;
  recommendedQuality: AudioQuality;
  recommendedMaxKbps: 64 | 96 | 160 | 320;
  particlesAllowed: boolean;
  reasonLabel: string | null;
}

export function evaluateSmartPowerAndNetworkState(
  input: SmartPowerNetworkInput
): SmartPowerNetworkDecision {
  const lowBatteryTriggered = Boolean(
    input.manualBatterySaver ||
      (typeof input.batteryLevel === 'number' &&
        input.batteryLevel < 0.20 &&
        input.batteryCharging !== true)
  );

  const ect = (input.effectiveConnectionType || '').toLowerCase();
  const slowEct = ect === 'slow-2g' || ect === '2g' || ect === '3g';
  const slowDownlink =
    typeof input.downlinkMbps === 'number' && input.downlinkMbps > 0 && input.downlinkMbps < 1.2;
  const slowNetworkTriggered = Boolean(input.saveData || slowEct || slowDownlink);

  const saverActive = lowBatteryTriggered || slowNetworkTriggered;
  const preferred = input.userPreferredQuality ?? 'auto';

  if (saverActive) {
    const ultraLow = ect === 'slow-2g' || ect === '2g';
    const reasons: string[] = [];
    if (lowBatteryTriggered) reasons.push('Baterai <20%');
    if (slowNetworkTriggered) reasons.push('Jaringan Lambat/Hemat Data');
    return {
      saverActive: true,
      lowBatteryTriggered,
      slowNetworkTriggered,
      recommendedQuality: 'low',
      recommendedMaxKbps: ultraLow ? 64 : 96,
      particlesAllowed: false,
      reasonLabel: `Mode Hemat Otomatis aktif (${reasons.join(' + ')})`,
    };
  }

  const maxKbps =
    preferred === 'low' ? 96 : preferred === 'normal' ? 160 : 320;

  return {
    saverActive: false,
    lowBatteryTriggered: false,
    slowNetworkTriggered: false,
    recommendedQuality: preferred,
    recommendedMaxKbps: maxKbps,
    particlesAllowed: true,
    reasonLabel: null,
  };
}

export function subscribeSmartPowerAndNetwork(
  onUpdate: (snapshot: {
    batteryLevel: number | null;
    batteryCharging: boolean | null;
    effectiveConnectionType: string | null;
    downlinkMbps: number | null;
    saveData: boolean;
  }) => void
): () => void {
  if (typeof navigator === 'undefined') return () => {};

  let batteryLevel: number | null = null;
  let batteryCharging: boolean | null = null;
  let batteryRef: {
    level: number;
    charging: boolean;
    addEventListener?: (type: string, fn: () => void) => void;
    removeEventListener?: (type: string, fn: () => void) => void;
  } | null = null;

  const nav = navigator as Navigator & {
    getBattery?: () => Promise<NonNullable<typeof batteryRef>>;
    connection?: {
      effectiveType?: string;
      downlink?: number;
      saveData?: boolean;
      addEventListener?: (type: string, fn: () => void) => void;
      removeEventListener?: (type: string, fn: () => void) => void;
    };
  };

  const emit = () => {
    onUpdate({
      batteryLevel,
      batteryCharging,
      effectiveConnectionType: nav.connection?.effectiveType ?? null,
      downlinkMbps: typeof nav.connection?.downlink === 'number' ? nav.connection.downlink : null,
      saveData: Boolean(nav.connection?.saveData),
    });
  };

  const onBatteryChange = () => {
    if (!batteryRef) return;
    batteryLevel = batteryRef.level;
    batteryCharging = batteryRef.charging;
    emit();
  };

  if (typeof nav.getBattery === 'function') {
    void nav
      .getBattery()
      .then((b) => {
        batteryRef = b;
        batteryLevel = b.level;
        batteryCharging = b.charging;
        b.addEventListener?.('levelchange', onBatteryChange);
        b.addEventListener?.('chargingchange', onBatteryChange);
        emit();
      })
      .catch(() => emit());
  } else {
    emit();
  }

  nav.connection?.addEventListener?.('change', emit);

  return () => {
    batteryRef?.removeEventListener?.('levelchange', onBatteryChange);
    batteryRef?.removeEventListener?.('chargingchange', onBatteryChange);
    nav.connection?.removeEventListener?.('change', emit);
  };
}
