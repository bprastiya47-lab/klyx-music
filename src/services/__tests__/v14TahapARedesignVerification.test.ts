import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  APPEARANCE_DEFAULT_RESET_PATCH,
  clearLegacyAppearanceStorageKeys,
} from '../../utils/appPreferences';
import { applyFullAppFestivalTheme, getFestivalSpec } from '../../utils/festivalThemes';

const ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('ReFourX v14 Tahap A — Dev SW Isolation, Live :root CSS Tokens, Reset & lg: Shell', () => {
  it('disables VitePWA devOptions in vite.config.ts and unregisters SW + clears caches in DEV in src/main.tsx', () => {
    const viteCfg = readRepoFile('vite.config.ts');
    expect(viteCfg).toMatch(/devOptions:\s*\{\s*enabled:\s*false/);

    const mainSrc = readRepoFile('src/main.tsx');
    expect(mainSrc).toContain('if (import.meta.env.DEV)');
    expect(mainSrc).toContain('navigator.serviceWorker');
    expect(mainSrc).toContain('r.unregister()');
    expect(mainSrc).toContain('window.caches');
  });

  it('keeps :root CSS tokens unshadowed by inline styles in applyFullAppFestivalTheme while retaining seasonal accents', () => {
    const styleStore = new Map<string, string>();
    const attrStore = new Map<string, string>();
    const fakeRoot = {
      setAttribute: (k: string, v: string) => attrStore.set(k, v),
      removeAttribute: (k: string) => attrStore.delete(k),
      style: {
        setProperty: (k: string, v: string) => styleStore.set(k, v),
        removeProperty: (k: string) => {
          styleStore.delete(k);
          return '';
        },
      },
    };
    const origDoc = globalThis.document;
    Object.defineProperty(globalThis, 'document', {
      value: {
        documentElement: fakeRoot,
        querySelector: () => null,
        createElement: () => ({ name: '', content: '' }),
        head: { appendChild: () => {} },
      },
      configurable: true,
    });

    try {
      // Simulate stale inline overrides left behind by older builds or album-dynamic
      styleStore.set('--klyx-bg-base', '#123456');
      styleStore.set('--takt-bg', '#123456');
      styleStore.set('--takt-text', '#FFFFFF');

      // Standard Obsidian ('none') clears all core inline overrides
      applyFullAppFestivalTheme(null, { surfaceTheme: 'warm' });
      expect(styleStore.has('--klyx-bg-base')).toBe(false);
      expect(styleStore.has('--klyx-accent-primary')).toBe(false);
      expect(styleStore.has('--takt-bg')).toBe(false);
      expect(styleStore.has('--takt-text')).toBe(false);
      expect(attrStore.has('data-festival-theme')).toBe(false);

      // Active seasonal festival keeps core palette in CSS while setting festival ornament tokens
      const christmas = getFestivalSpec('christmas');
      applyFullAppFestivalTheme(christmas, { surfaceTheme: 'warm' });
      expect(attrStore.get('data-festival-theme')).toBe('christmas');
      expect(styleStore.has('--klyx-bg-base')).toBe(false);
      expect(styleStore.has('--klyx-accent-primary')).toBe(false);
      expect(styleStore.has('--takt-bg')).toBe(false);
      expect(styleStore.get('--klyx-festival-accent')).toMatch(/^#[0-9A-F]{6}$/i);
    } finally {
      Object.defineProperty(globalThis, 'document', { value: origDoc, configurable: true });
    }
  });

  it('exposes Reset tampilan ke default in AppearancePrivacyTab and clears legacy appearance keys', () => {
    expect(APPEARANCE_DEFAULT_RESET_PATCH).toMatchObject({
      surfaceTheme: 'warm',
      accentTheme: 'lime',
      autoFestivalTheme: false,
      festivalThemePreview: 'none',
      reduceGlare: false,
    });

    const tabSrc = readRepoFile('src/components/settings/AppearancePrivacyTab.tsx');
    expect(tabSrc).toContain('Reset tampilan ke default');
    expect(tabSrc).toContain('APPEARANCE_DEFAULT_RESET_PATCH');
    expect(tabSrc).toContain('clearLegacyAppearanceStorageKeys');

    const store = new Map<string, string>([
      ['surfaceTheme', 'light'],
      ['accentTheme', 'white'],
      ['festivalThemePreview', 'christmas'],
    ]);
    const origStorage = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        removeItem: (k: string) => store.delete(k),
      },
      configurable: true,
    });
    try {
      clearLegacyAppearanceStorageKeys();
      expect(store.size).toBe(0);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', { value: origStorage, configurable: true });
    }
  });

  it('aligns responsive shell breakpoints to lg: (>=1024px desktop, <lg mobile)', () => {
    const topBar = readRepoFile('src/components/FloatingTopBar.tsx');
    const bottomNav = readRepoFile('src/components/MobileBottomNav.tsx');
    const player = readRepoFile('src/components/DynamicIslandPlayer.tsx');
    const app = readRepoFile('src/App.tsx');
    const voice = readRepoFile('src/features/v10/voiceBot/VoiceOrbOverlay.tsx');

    expect(topBar).toContain('lg:hidden sticky top-0 z-30');
    expect(topBar).toContain('hidden lg:flex fixed top-0 right-0 z-30');
    expect(topBar).toContain('hidden lg:flex fixed inset-y-0 left-0 z-30');
    expect(bottomNav).toContain('lg:hidden fixed left-3 right-[112px] z-40');
    expect(player).toContain('lg:hidden fixed left-3 right-3 z-40 rounded-2xl');
    expect(player).toContain('hidden lg:flex fixed bottom-4 z-40');
    expect(app).toContain("sidebarCollapsed ? 'lg:pl-[68px]' : 'lg:pl-[230px]'");
    expect(voice).toContain('lg:bottom-5');
  });
});
