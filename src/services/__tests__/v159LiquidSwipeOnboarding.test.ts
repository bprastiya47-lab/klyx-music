import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeLiquidWaveSnapshot,
  LIQUID_SWIPE_THRESHOLD,
  LIQUID_SWIPE_VELOCITY_THRESHOLD,
  shouldCommitLiquidSwipe,
} from '../../components/onboarding/liquidWaveGeometry';
import { LIQUID_ONBOARDING_SLIDES } from '../../components/onboarding/onboardingSlides';
import {
  hasCompletedLiquidOnboarding,
  isOnboardingForceQuery,
  LIQUID_ONBOARDING_STORAGE_KEY,
  markLiquidOnboardingDone,
  resetLiquidOnboarding,
  shouldShowLiquidOnboarding,
} from '../../components/onboarding/onboardingState';

const ROOT = path.resolve(__dirname, '../../..');

function createMockStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

describe('ReFourX First-Time Liquid Swipe Onboarding (Editorial Overhaul & All-Device)', () => {
  it('detects first-time visitors via refourx_onboarding_v1_done and supports ?onboarding=1 override', () => {
    expect(LIQUID_ONBOARDING_STORAGE_KEY).toBe('refourx_onboarding_v1_done');
    const storage = createMockStorage();

    expect(hasCompletedLiquidOnboarding(storage)).toBe(false);
    expect(shouldShowLiquidOnboarding({ storage, search: '' })).toBe(true);

    markLiquidOnboardingDone(storage);
    expect(storage.getItem('refourx_onboarding_v1_done')).toBe('true');
    expect(hasCompletedLiquidOnboarding(storage)).toBe(true);
    expect(shouldShowLiquidOnboarding({ storage, search: '' })).toBe(false);

    // ?onboarding=1 forces onboarding even when already completed
    expect(isOnboardingForceQuery('?onboarding=1')).toBe(true);
    expect(shouldShowLiquidOnboarding({ storage, search: '?onboarding=1' })).toBe(true);

    // Demo & status routes bypass onboarding unless explicitly forced
    expect(shouldShowLiquidOnboarding({ storage: createMockStorage(), isDemoMode: true, search: '' })).toBe(false);
    expect(shouldShowLiquidOnboarding({ storage: createMockStorage(), isSourceStatus: true, search: '' })).toBe(false);

    resetLiquidOnboarding(storage);
    expect(hasCompletedLiquidOnboarding(storage)).toBe(false);
  });

  it('defines 4 zero-emoji, zero-pill editorial slides matched 100% to native video backdrops (Slide 3 light)', () => {
    expect(LIQUID_ONBOARDING_SLIDES).toHaveLength(4);
    expect(LIQUID_ONBOARDING_SLIDES.map((s) => s.bgHex)).toEqual([
      '#070908',
      '#0E1420',
      '#DDDCD5',
      '#050608',
    ]);
    expect(LIQUID_ONBOARDING_SLIDES.map((s) => s.eyebrow)).toEqual([
      '01 / AUDIO',
      '02 / 3D STUDIO',
      '03 / LEO AI',
      '04 / MULAI',
    ]);
    expect(LIQUID_ONBOARDING_SLIDES.map((s) => s.isLight)).toEqual([false, false, true, false]);
    expect(LIQUID_ONBOARDING_SLIDES[2].videoBlendMode).toBe('multiply');
    expect(LIQUID_ONBOARDING_SLIDES[3].ctaLabel).toBe('Lanjut ke Login');

    const emojiRe = /\p{Extended_Pictographic}/u;
    for (let i = 0; i < LIQUID_ONBOARDING_SLIDES.length; i++) {
      const slide = LIQUID_ONBOARDING_SLIDES[i];
      expect(slide.videoSrc).toBe(`/assets/onboarding/slide${i + 1}.mp4`);
      expect('badges' in slide).toBe(false);
      expect(emojiRe.test(slide.eyebrow)).toBe(false);
      expect(emojiRe.test(slide.title)).toBe(false);
      expect(emojiRe.test(slide.subtitle)).toBe(false);

      const absVideo = path.join(ROOT, 'public', slide.videoSrc.replace(/^\//, ''));
      expect(fs.existsSync(absVideo), `Missing onboarding video asset: ${absVideo}`).toBe(true);
      expect(fs.statSync(absVideo).size).toBeGreaterThan(100_000);
    }
  });

  it('dissolves video edges via radial feathered mask with zero circular cutouts, zero pill badges, and all-device guards', () => {
    const slideContentSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/onboarding/LiquidSlideContent.tsx'),
      'utf8'
    );
    const onboardingSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/onboarding/LiquidOnboarding.tsx'),
      'utf8'
    );
    const cssSrc = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');

    // Seamless feathered radial mask & metadata preload
    expect(slideContentSrc).toContain(
      'radial-gradient(ellipse 68% 68% at 50% 50%, black 42%, transparent 98%)'
    );
    expect(slideContentSrc).toContain('preload="metadata"');
    expect(slideContentSrc).toContain('mixBlendMode');
    expect(slideContentSrc).toContain('monochrome={isLight}');

    // Zero floating pill badges & zero circular video cutout
    expect(slideContentSrc).not.toContain('Hi-Fi Audio');
    expect(slideContentSrc).not.toContain('Zero Clutter');
    expect(slideContentSrc).not.toContain('topBadgeRef');
    expect(slideContentSrc).not.toContain('rounded-full overflow-hidden border');

    // Touch gesture & landscape / hover-pointer guards
    expect(onboardingSrc).toContain("touchAction: 'none'");
    expect(onboardingSrc).toContain("overscrollBehavior: 'none'");
    expect(onboardingSrc).toContain('min-w-[48px] min-h-[48px]');
    expect(cssSrc).toContain('@media (max-height: 540px)');
    expect(cssSrc).toContain('@media (hover: hover) and (pointer: fine)');
  });

  it('computes valid elastic SVG cubic Bezier wave paths, respects mobile Edge Back inset, and enforces 35% / velocity threshold', () => {
    const rest = computeLiquidWaveSnapshot({
      width: 390,
      height: 844,
      progress: 0,
      centerY: 540,
      side: 'right',
    });
    expect(rest.path.startsWith('M ')).toBe(true);
    expect(rest.path).toContain(' C ');
    expect(rest.path.endsWith(' Z')).toBe(true);
    expect(rest.handleY).toBe(540);
    // Keep 48px touch target >= 16px inside right edge (center <= width - 40)
    expect(rest.handleX).toBeLessThanOrEqual(390 - 40);
    expect(rest.handleOpacity).toBe(1);

    const mid = computeLiquidWaveSnapshot({
      width: 390,
      height: 844,
      progress: 0.5,
      centerY: 320,
      side: 'right',
    });
    expect(mid.handleY).toBe(320);
    expect(mid.handleX).toBeLessThan(rest.handleX);
    expect(mid.handleOpacity).toBe(0);

    const leftSwipe = computeLiquidWaveSnapshot({
      width: 1440,
      height: 900,
      progress: 0.4,
      centerY: 450,
      side: 'left',
    });
    expect(leftSwipe.path.startsWith('M -4 -4')).toBe(true);
    expect(leftSwipe.path).toContain(' C ');

    expect(LIQUID_SWIPE_THRESHOLD).toBe(0.35);
    expect(shouldCommitLiquidSwipe(0.34, 0.1)).toBe(false);
    expect(shouldCommitLiquidSwipe(0.35, 0.1)).toBe(true);
    expect(shouldCommitLiquidSwipe(0.15, LIQUID_SWIPE_VELOCITY_THRESHOLD)).toBe(true);
  });

  it('wires Intro -> LiquidOnboarding -> EntryGateScreen (Login) order and Settings replay trigger without breaking auth flow', () => {
    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
    const splashIdx = appSrc.indexOf('<SplashIntro');
    const onboardingIdx = appSrc.indexOf('<LiquidOnboarding');
    const entryGateIdx = appSrc.indexOf('<EntryGateScreen');

    expect(splashIdx).toBeGreaterThan(-1);
    expect(onboardingIdx).toBeGreaterThan(splashIdx);
    expect(entryGateIdx).toBeGreaterThan(onboardingIdx);
    expect(appSrc).toContain('!showSplash && showLiquidOnboarding');
    expect(appSrc).toContain('onReplayOnboarding={handleReplayOnboarding}');

    const appearanceSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/settings/AppearancePrivacyTab.tsx'),
      'utf8'
    );
    expect(appearanceSrc).toContain('Lihat Onboarding');
  });
});
