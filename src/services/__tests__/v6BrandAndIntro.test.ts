import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import {
  BRAND,
  OAUTH_NATIVE_SCHEME,
  buildBrandShareFooter,
  getFeatureName,
  isAcceptedNativeScheme,
} from '../../brand/brand';
import {
  INTRO_SKIP_UNLOCK_MS,
  canSkipIntro,
  computeIntroPhase,
  resolveStartupIntroMode,
} from '../../brand/introState';

const require = createRequire(import.meta.url);
const electronSecurity = require('../../../electron/security.cjs') as {
  isValidAuthCallbackUrl: (url: string) => boolean;
  resolveLegacyUserDataPath: (appDataDir: string, legacyName?: string) => string;
  isAllowedMediaPermission: (permission: string, origin: string, allowedOrigin: string) => boolean;
};

describe('ReFourX Brand, Multi-Scheme OAuth, Electron Continuity & Assets', () => {
  it('exposes centralized ReFourX display brand while keeping OAuth default scheme frozen on takt', () => {
    expect(BRAND.name).toBe('ReFourX');
    expect(OAUTH_NATIVE_SCHEME).toBe('takt');
    expect(BRAND.schemes.acceptedSchemes).toEqual(['takt', 'klyx', 'refourx']);
    expect(getFeatureName('studio')).toBe('ReFourX Studio');
    expect(getFeatureName('cam')).toBe('ReFourX Cam');
    expect(getFeatureName('connect')).toBe('ReFourX Connect');
    expect(getFeatureName('wrapped')).toBe('ReFourX Wrapped');
    expect(getFeatureName('voice')).toBe('X');
    expect(buildBrandShareFooter()).toContain('ReFourX');
  });

  it('accepts takt:, klyx:, and refourx: native schemes and rejects untrusted protocols', () => {
    expect(isAcceptedNativeScheme('takt')).toBe(true);
    expect(isAcceptedNativeScheme('takt:')).toBe(true);
    expect(isAcceptedNativeScheme('klyx:')).toBe(true);
    expect(isAcceptedNativeScheme('refourx:')).toBe(true);
    expect(isAcceptedNativeScheme('ReFourX')).toBe(true);
    expect(isAcceptedNativeScheme('https:')).toBe(false);
    expect(isAcceptedNativeScheme('javascript:')).toBe(false);
  });

  it('validates Electron multi-scheme OAuth callbacks, legacy userData continuity, and strict media origin', () => {
    expect(electronSecurity.isValidAuthCallbackUrl('takt://auth?code=abc123')).toBe(true);
    expect(electronSecurity.isValidAuthCallbackUrl('klyx://auth?code=abc123')).toBe(true);
    expect(electronSecurity.isValidAuthCallbackUrl('refourx://auth?code=abc123')).toBe(true);
    expect(electronSecurity.isValidAuthCallbackUrl('evil://auth?code=abc123')).toBe(false);
    expect(electronSecurity.isValidAuthCallbackUrl('takt://other?code=abc123')).toBe(false);

    // K4/K6: Electron Windows userData stays on legacy TAKT directory to preserve local DB/vault
    expect(electronSecurity.resolveLegacyUserDataPath('C:\\Users\\Demo\\AppData\\Roaming')).toBe(
      path.join('C:\\Users\\Demo\\AppData\\Roaming', 'TAKT')
    );

    // K30: Strict own-origin media permission check (exact new URL().origin match)
    expect(
      electronSecurity.isAllowedMediaPermission(
        'media',
        'https://takt-music.vercel.app/cam',
        'https://takt-music.vercel.app'
      )
    ).toBe(true);
    expect(
      electronSecurity.isAllowedMediaPermission(
        'media',
        'https://takt-music.vercel.app.evil.com',
        'https://takt-music.vercel.app'
      )
    ).toBe(false);
    expect(
      electronSecurity.isAllowedMediaPermission(
        'geolocation',
        'https://takt-music.vercel.app',
        'https://takt-music.vercel.app'
      )
    ).toBe(false);
  });

  it('verifies generated ReFourX SVG suite, multi-size ICO (16..256px), OG, Splash, and Android adaptive XMLs', () => {
    const root = path.resolve(__dirname, '../../..');
    const requiredFiles = [
      'public/brand/mark.svg',
      'public/brand/mark-mono.svg',
      'public/brand/mark-16.svg',
      'public/brand/wordmark.svg',
      'public/brand/lockup.svg',
      'public/pwa-192x192.png',
      'public/pwa-512x512.png',
      'public/pwa-maskable-512x512.png',
      'public/og-image.png',
      'public/splash-refourx.png',
      'build/icon.ico',
      'native/android/res/drawable/ic_stat_takt.xml',
      'native/android/res/drawable/ic_launcher_foreground.xml',
      'native/android/res/drawable/ic_launcher_background.xml',
      'native/android/res/drawable/ic_launcher_monochrome.xml',
    ];
    for (const rel of requiredFiles) {
      const full = path.join(root, rel);
      expect(fs.existsSync(full), `Missing asset: ${rel}`).toBe(true);
      expect(fs.statSync(full).size, `Empty asset: ${rel}`).toBeGreaterThan(32);
    }

    // Verify Windows ICO header contains all 6 frames (16, 32, 48, 64, 128, 256)
    const icoBuf = fs.readFileSync(path.join(root, 'build/icon.ico'));
    expect(icoBuf.readUInt16LE(0)).toBe(0);
    expect(icoBuf.readUInt16LE(2)).toBe(1); // ICO type
    const count = icoBuf.readUInt16LE(4);
    expect(count).toBe(6);
    const widths: number[] = [];
    for (let i = 0; i < count; i++) {
      const rawW = icoBuf.readUInt8(6 + i * 16);
      widths.push(rawW === 0 ? 256 : rawW);
    }
    expect(widths).toEqual([16, 32, 48, 64, 128, 256]);
  });
});

describe('ReFourX Kinetic Intro State Machine (1.4s X -> ReFourX)', () => {
  it('resolves startup mode cleanly across preference, version upgrade, and reduced motion', () => {
    expect(
      resolveStartupIntroMode({
        preference: 'off',
        lastSeenVersion: null,
        currentVersion: '10.0.0',
        reducedMotion: false,
      })
    ).toBe('off');

    expect(
      resolveStartupIntroMode({
        preference: 'full',
        lastSeenVersion: null,
        currentVersion: '10.0.0',
        reducedMotion: true,
      })
    ).toBe('reduced');

    // First install or version upgrade plays full once when preference is 'full'
    expect(
      resolveStartupIntroMode({
        preference: 'full',
        lastSeenVersion: '9.0.0',
        currentVersion: '10.0.0',
        reducedMotion: false,
      })
    ).toBe('full');

    // Subsequent launches on same version drop to short mode
    expect(
      resolveStartupIntroMode({
        preference: 'full',
        lastSeenVersion: '10.0.0',
        currentVersion: '10.0.0',
        reducedMotion: false,
      })
    ).toBe('short');

    // Explicit short preference always plays short
    expect(
      resolveStartupIntroMode({
        preference: 'short',
        lastSeenVersion: null,
        currentVersion: '10.0.0',
        reducedMotion: false,
      })
    ).toBe('short');
  });

  it('unlocks tap-to-skip after 400ms and advances X -> ReFourX intro phases monotonically (~1.4s)', () => {
    expect(canSkipIntro(0)).toBe(false);
    expect(canSkipIntro(INTRO_SKIP_UNLOCK_MS - 1)).toBe(false);
    expect(canSkipIntro(INTRO_SKIP_UNLOCK_MS)).toBe(true);

    // Phase 1 (0–38%): Sculptural Folded-Ribbon X wings unfold & central knot locks
    expect(computeIntroPhase(400, 'full')).toBe('x-land');
    // Phase 2 (38–72%): Electric lime inner bevel gleam + vertical ReFourX reveal
    expect(computeIntroPhase(1200, 'full')).toBe('refourx-reveal');
    // Phase 3 (72–100%): Calm settle & smooth crossfade into the app (2400ms)
    expect(computeIntroPhase(2000, 'full')).toBe('hold');
    expect(computeIntroPhase(2450, 'full')).toBe('done');

    expect(computeIntroPhase(200, 'short')).toBe('x-land');
    expect(computeIntroPhase(700, 'short')).toBe('refourx-reveal');
    expect(computeIntroPhase(1100, 'short')).toBe('hold');
    expect(computeIntroPhase(1400, 'short')).toBe('done');

    expect(computeIntroPhase(250, 'reduced')).toBe('hold');
    expect(computeIntroPhase(520, 'reduced')).toBe('done');
    expect(computeIntroPhase(0, 'off')).toBe('done');
  });
});
