import {
  contrastRatio,
  ensureAccessibleColor,
  parseHexRgb,
} from '../../../utils/contrastGuard';
import {
  DEFAULT_KLYX_THEME_TOKENS,
  syncNativeStatusBarTheme,
  type FestivalGlobalTokens,
} from '../../../utils/festivalThemes';
import type { AudioQuality } from '../../../utils/appPreferences';

/**
 * KLYX v9 Core — Adaptive Viewport Lock, Dynamic Album-Art Theme Palette,
 * and Smart Network & Battery Saver Engine (Features 1, 2, 3).
 * Strict Editorial Obsidian & Warm Charcoal aesthetic — zero generic purple-cyan gradients,
 * every dynamic palette token verified against `contrastGuard.ts` (>= 4.5:1 accent, >= 7:1 text).
 */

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

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[clamp(r), clamp(g), clamp(b)]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`.toUpperCase();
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
 * Computes WCAG-compliant Editorial Obsidian + Warm Charcoal tokens tinted from the active
 * album cover's dominant color (accepts `#RRGGBB` or `"R, G, B"`).
 * Rejects muddy/low-contrast colors via `contrastGuard.ts`.
 */
export function computeDynamicAlbumThemeTokens(
  dominantColor: string | null | undefined
): FestivalGlobalTokens {
  const parsed = parseColorInputToRgb(dominantColor);
  if (!parsed) {
    return DEFAULT_KLYX_THEME_TOKENS;
  }

  const rawHex = rgbToHex(parsed[0], parsed[1], parsed[2]);
  // Deep Obsidian base subtly infused (10%..16%) with album hue — never garish neon
  const bgBase = mixHex('#090C0A', rawHex, 0.90);
  const bgElevated = mixHex('#121613', rawHex, 0.85);
  const surfaceCard = mixHex('#171C19', rawHex, 0.81);

  // Lift accent brightness so it stands out sharply on dark Obsidian while preserving album hue
  const liftedCandidate = mixHex(rawHex, '#F4F7F4', 0.62);
  const accentPrimary = ensureAccessibleColor(
    liftedCandidate,
    bgBase,
    DEFAULT_KLYX_THEME_TOKENS.accentPrimary,
    4.5
  );
  const accentSecondary = ensureAccessibleColor(
    mixHex(accentPrimary, '#F4F7F4', 0.55),
    bgBase,
    '#E8F5B3',
    4.5
  );
  const textOnBg = ensureAccessibleColor('#F4F7F4', bgBase, '#FFFFFF', 7.0);
  const textOnAccent =
    contrastRatio('#090C0A', accentPrimary) >= 4.5
      ? '#090C0A'
      : ensureAccessibleColor('#FFFFFF', accentPrimary, '#090C0A', 4.5);

  const accRgb = parseHexRgb(accentPrimary) ?? [196, 241, 53];

  return {
    bgBase,
    bgElevated,
    surfaceCard,
    borderSubtle: `rgba(${accRgb[0]}, ${accRgb[1]}, ${accRgb[2]}, 0.18)`,
    accentPrimary,
    accentSecondary,
    glow: `0 0 18px rgba(${accRgb[0]}, ${accRgb[1]}, ${accRgb[2]}, 0.20)`,
    patternOpacity: '0',
    statusBarStyle: 'DARK',
    patternStyle: 'none',
    textOnBg,
    textOnAccent,
  };
}

/**
 * Injects dynamic album-art theme tokens globally into `:root` (`--klyx-*` & `--takt-*`)
 * and synchronizes Capacitor native StatusBar.
 */
export function applyDynamicAlbumAppTheme(
  dominantHex: string | null | undefined
): FestivalGlobalTokens {
  const tokens = computeDynamicAlbumThemeTokens(dominantHex);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.setAttribute('data-festival-theme', 'album-dynamic');
    root.style.setProperty('--klyx-bg-base', tokens.bgBase);
    root.style.setProperty('--klyx-bg-elevated', tokens.bgElevated);
    root.style.setProperty('--klyx-surface-card', tokens.surfaceCard);
    root.style.setProperty('--klyx-border-subtle', tokens.borderSubtle);
    root.style.setProperty('--klyx-accent-primary', tokens.accentPrimary);
    root.style.setProperty('--klyx-accent-secondary', tokens.accentSecondary);
    root.style.setProperty('--klyx-glow', tokens.glow);
    root.style.setProperty('--klyx-pattern-opacity', '0');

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
    void syncNativeStatusBarTheme(tokens.bgBase, 'DARK');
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
