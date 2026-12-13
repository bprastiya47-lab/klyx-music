import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  APP_MODE_INTRO_DURATION_MS,
  INTRO_DURATION_MS,
  INTRO_VERSION_STORAGE_KEY,
  LEGACY_INTRO_VERSION_STORAGE_KEY,
  canSkipIntro,
  computeIntroPhase,
  loadLastIntroVersion,
  resetIntroSeenVersion,
  resolveStartupIntroMode,
  shouldAutoSkipAfterFirstVisit,
} from '../../brand/introState';
import { isActiveMediaPlaying, startKlyxIntroChime } from '../../audio/klyxChime';
import {
  clampAccentSaturation,
  contrastRatio,
  deriveMutedAlbumAccent,
  parseHexRgb,
  rgbToHsl,
} from '../../utils/contrastGuard';
import {
  LIGHT_EDITORIAL_MATTE_TOKENS,
  computeDynamicAlbumThemeTokens,
} from '../../features/v9/core/themeAndPowerEngine';

const ROOT = path.resolve(__dirname, '../../..');

describe('ReFourX v13 Sprint 6A & Patch 1 — Sculptural Folded-Ribbon X Brand Suite', () => {
  it('generates synced canonical 240x240 Sculptural Folded-Ribbon X SVGs across all 7 targets', () => {
    const svgTargets = [
      'public/brand/mark.svg',
      'public/brand/logo.svg',
      'public/icon.svg',
      'public/brand/mark-16.svg',
      'public/brand/mark-mono.svg',
      'public/brand/wordmark.svg',
      'public/brand/lockup.svg',
    ];

    for (const rel of svgTargets) {
      const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      expect(content, `${rel} should use sculptural-folded-ribbon-x`).toContain(
        'data-brand-concept="sculptural-folded-ribbon-x"'
      );
      expect(content).not.toMatch(/feGaussianBlur|drop-shadow/i);
    }

    const markSvg = fs.readFileSync(path.join(ROOT, 'public/brand/mark.svg'), 'utf8');
    expect(markSvg).toContain('viewBox="0 0 240 240"');
    expect(markSvg).toContain('<linearGradient');
    expect(markSvg).toContain('#0B0F0C');
    expect(markSvg).toContain('#F4F7F4');
    expect(markSvg).toContain('#C8D0CA');
    expect(markSvg).toContain('#6D7771');
    expect(markSvg).toContain('#2A322D');
    expect(markSvg).toContain('#C4F135');
    expect(markSvg).toContain('data-ribbon-part="left-wing"');
    expect(markSvg).toContain('data-ribbon-part="right-wing"');
    expect(markSvg).toContain('data-ribbon-part="center-knot"');
    // Exact canonical chevron outer anchor coordinates & central diamond aperture
    expect(markSvg).toContain('34,34');
    expect(markSvg).toContain('84,120');
    expect(markSvg).toContain('34,206');
    expect(markSvg).toContain('206,34');
    expect(markSvg).toContain('156,120');
    expect(markSvg).toContain('206,206');
    expect(markSvg).toContain('120,108 129,120 120,132 111,120');

    // logo.svg and public/icon.svg stay byte-for-byte synced with mark.svg
    expect(fs.readFileSync(path.join(ROOT, 'public/brand/logo.svg'), 'utf8')).toBe(markSvg);
    expect(fs.readFileSync(path.join(ROOT, 'public/icon.svg'), 'utf8')).toBe(markSvg);

    // Monochrome mark uses pure currentColor hollow folded-ribbon silhouette
    const monoSvg = fs.readFileSync(path.join(ROOT, 'public/brand/mark-mono.svg'), 'utf8');
    expect(monoSvg).toContain('viewBox="0 0 240 240"');
    expect(monoSvg).toContain('fill="currentColor"');
    expect(monoSvg).not.toContain('#C4F135');

    // Wordmark & lockup keep intact bold geometric grotesque "ReFourX" (-0.03em tracking)
    const wordmarkSvg = fs.readFileSync(path.join(ROOT, 'public/brand/wordmark.svg'), 'utf8');
    expect(wordmarkSvg).toContain('letter-spacing="-0.03em"');
    expect(wordmarkSvg).toContain('>ReFourX</text>');

    const lockupSvg = fs.readFileSync(path.join(ROOT, 'public/brand/lockup.svg'), 'utf8');
    expect(lockupSvg).toContain('data-ribbon-part="center-knot"');
    expect(lockupSvg).toContain('>ReFourX</text>');
  });

  it('keeps Android drawables and 6-size Windows ICO synced to Folded-Ribbon X', () => {
    const statXml = fs.readFileSync(
      path.join(ROOT, 'native/android/res/drawable/ic_stat_takt.xml'),
      'utf8'
    );
    expect(statXml).toContain('android:fillColor="#FFFFFF"');
    expect(statXml).not.toContain('#C4F135');

    const fgXml = fs.readFileSync(
      path.join(ROOT, 'native/android/res/drawable/ic_launcher_foreground.xml'),
      'utf8'
    );
    expect(fgXml).toContain('#C4F135');
    expect(fgXml).toContain('#C8D0CA');
    expect(fgXml).toContain('#F4F7F4');
    expect(fgXml).toContain('#2A322D');

    const icoBuf = fs.readFileSync(path.join(ROOT, 'build/icon.ico'));
    expect(icoBuf.readUInt16LE(2)).toBe(1);
    expect(icoBuf.readUInt16LE(4)).toBe(6);

    // Ensure AI Studio media bloat is absent from public/assets
    expect(fs.existsSync(path.join(ROOT, 'public/assets/aistudio'))).toBe(false);
  });
});

describe('ReFourX v13 Patch 1 — Vertical Cinematic Splash Intro & Acoustic Chime Guard', () => {
  it('uses 1350ms App Mode, 2400ms Cinematic Mode, 500ms Reduced Mode, and v13 storage key with legacy fallback', () => {
    expect(APP_MODE_INTRO_DURATION_MS).toBe(1350);
    expect(INTRO_DURATION_MS.short).toBe(1350);
    expect(INTRO_DURATION_MS.full).toBe(2400);
    expect(INTRO_DURATION_MS.reduced).toBe(500);
    expect(INTRO_VERSION_STORAGE_KEY).toBe('refourx_intro_last_version_v13_ribbon');
    expect(LEGACY_INTRO_VERSION_STORAGE_KEY).toBe('takt_intro_last_version_v1');

    // Verify legacy storage migration fallback when localStorage is available
    if (typeof localStorage !== 'undefined') {
      resetIntroSeenVersion();
      localStorage.setItem(LEGACY_INTRO_VERSION_STORAGE_KEY, '12.5.0');
      expect(loadLastIntroVersion()).toBe('12.5.0');
      resetIntroSeenVersion();
    }

    expect(shouldAutoSkipAfterFirstVisit(null, '13.0.1')).toBe(false);
    expect(shouldAutoSkipAfterFirstVisit('12.0.0', '13.0.1')).toBe(false);
    expect(shouldAutoSkipAfterFirstVisit('13.0.1', '13.0.1')).toBe(true);

    // First visit in App Mode plays short (1350ms)
    expect(
      resolveStartupIntroMode({
        preference: 'short',
        lastSeenVersion: null,
        currentVersion: '13.0.1',
        reducedMotion: false,
        firstVisitOnly: true,
      })
    ).toBe('short');

    // Subsequent launch on same version auto-disables intro when firstVisitOnly is true
    expect(
      resolveStartupIntroMode({
        preference: 'short',
        lastSeenVersion: '13.0.1',
        currentVersion: '13.0.1',
        reducedMotion: false,
        firstVisitOnly: true,
      })
    ).toBe('off');

    // Repeat cold launch plays short (1350ms) when firstVisitOnly is false (default app launch behavior)
    expect(
      resolveStartupIntroMode({
        preference: 'full',
        lastSeenVersion: '13.0.1',
        currentVersion: '13.0.1',
        reducedMotion: false,
        firstVisitOnly: false,
      })
    ).toBe('short');

    // Manual replay from Settings ("Putar Ulang Intro") plays cinematic full mode (2400ms)
    expect(
      resolveStartupIntroMode({
        preference: 'off',
        lastSeenVersion: '13.0.1',
        currentVersion: '13.0.1',
        reducedMotion: false,
        firstVisitOnly: true,
        isManualReplay: true,
      })
    ).toBe('full');

    // Reduced motion resolves to calm 500ms static fade
    expect(
      resolveStartupIntroMode({
        preference: 'short',
        lastSeenVersion: null,
        currentVersion: '13.0.1',
        reducedMotion: true,
        firstVisitOnly: true,
      })
    ).toBe('reduced');

    expect(canSkipIntro(300)).toBe(true);
    // Short mode (1350ms): 0–38% (<513ms), 38–72% (<972ms), 72–100% (<1350ms)
    expect(computeIntroPhase(200, 'short')).toBe('x-land');
    expect(computeIntroPhase(700, 'short')).toBe('refourx-reveal');
    expect(computeIntroPhase(1100, 'short')).toBe('hold');
    expect(computeIntroPhase(1350, 'short')).toBe('done');

    // Full cinematic mode (2400ms): 0–38% (<912ms), 38–72% (<1728ms), 72–100% (<2400ms)
    expect(computeIntroPhase(400, 'full')).toBe('x-land');
    expect(computeIntroPhase(1200, 'full')).toBe('refourx-reveal');
    expect(computeIntroPhase(2000, 'full')).toBe('hold');
    expect(computeIntroPhase(2400, 'full')).toBe('done');
  });

  it('never interrupts active music playback or plays when disabled', () => {
    expect(isActiveMediaPlaying(true)).toBe(true);
    expect(isActiveMediaPlaying(false)).toBe(false);

    const playingGuard = startKlyxIntroChime({ isMediaPlaying: true });
    expect(playingGuard.started).toBe(false);
    expect(playingGuard.blocked).toBe(false);

    const disabledGuard = startKlyxIntroChime({ enabled: false });
    expect(disabledGuard.started).toBe(false);
    expect(disabledGuard.blocked).toBe(false);
  });
});

describe('ReFourX v13 Sprint 6A — Editorial Theme System, Light Matte & WCAG AA Contrast', () => {
  it('defines Light Editorial Matte (#F6F5F2 / #ECEAE4 / #18181B) passing WCAG AA & AAA', () => {
    expect(LIGHT_EDITORIAL_MATTE_TOKENS.bgBase).toBe('#F6F5F2');
    expect(LIGHT_EDITORIAL_MATTE_TOKENS.surfaceCard).toBe('#ECEAE4');
    expect(LIGHT_EDITORIAL_MATTE_TOKENS.textOnBg).toBe('#18181B');
    expect(LIGHT_EDITORIAL_MATTE_TOKENS.glow).toBe('none');
    expect(LIGHT_EDITORIAL_MATTE_TOKENS.statusBarStyle).toBe('LIGHT');

    expect(
      contrastRatio(
        LIGHT_EDITORIAL_MATTE_TOKENS.accentPrimary,
        LIGHT_EDITORIAL_MATTE_TOKENS.bgBase
      )
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(LIGHT_EDITORIAL_MATTE_TOKENS.textOnBg, LIGHT_EDITORIAL_MATTE_TOKENS.bgBase)
    ).toBeGreaterThanOrEqual(7.0);

    const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
    expect(css).toContain(':root[data-theme="light-editorial"]');
    expect(css).toContain('--klyx-glow: none;');
    expect(css).toContain('#F6F5F2');
    expect(css).toContain('#ECEAE4');
    expect(css).toContain('#18181B');
  });

  it('clamps neon saturation and guarantees WCAG AA muted album accents on Dark & Light Editorial', () => {
    const extremeAlbumColors = ['#FF00FF', '#00FFFF', '#FFEE00', '#1A0A2E', '#FF2200', '20, 35, 90'];

    for (const sample of extremeAlbumColors) {
      if (sample.startsWith('#')) {
        const clamped = clampAccentSaturation(sample, 0.5);
        const rgb = parseHexRgb(clamped)!;
        const [, sat] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
        expect(sat).toBeLessThanOrEqual(0.52);

        const darkAccent = deriveMutedAlbumAccent(sample, '#0B0F0C');
        expect(contrastRatio(darkAccent, '#0B0F0C')).toBeGreaterThanOrEqual(4.5);

        const lightAccent = deriveMutedAlbumAccent(sample, '#F6F5F2');
        expect(contrastRatio(lightAccent, '#F6F5F2')).toBeGreaterThanOrEqual(4.5);
      }

      const darkTokens = computeDynamicAlbumThemeTokens(sample, { mode: 'dark' });
      expect(darkTokens.glow).toBe('none');
      expect(contrastRatio(darkTokens.accentPrimary, darkTokens.bgBase)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(darkTokens.textOnBg, darkTokens.bgBase)).toBeGreaterThanOrEqual(7.0);

      const lightTokens = computeDynamicAlbumThemeTokens(sample, { mode: 'light-editorial' });
      expect(lightTokens.glow).toBe('none');
      expect(lightTokens.statusBarStyle).toBe('LIGHT');
      expect(contrastRatio(lightTokens.accentPrimary, lightTokens.bgBase)).toBeGreaterThanOrEqual(
        4.5
      );
      expect(contrastRatio(lightTokens.textOnBg, lightTokens.bgBase)).toBeGreaterThanOrEqual(7.0);
    }
  });
});
