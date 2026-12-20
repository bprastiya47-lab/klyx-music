import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  clampBubbleCenterX,
  clampBubbleCoords,
  computeActivePillGeometry,
  computeElasticBubbleDeform,
  computeSlotBubbleWidth,
  computeSlotCenterX,
  resolveSlotIndexFromX,
  shouldDisableLiquidGlass,
  stepSpringBubbleX,
} from '../../components/LiquidGlassSurface';

const ROOT = process.cwd();

function readWorkspaceFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('ReFourX v13 — Now Playing z-index layering & Liquid Glass', () => {
  describe('Now Playing & Fullscreen Lyrics z-index contract', () => {
    it('places AdaptiveAmbientBackdrop strictly at z-0 in both AMOLED and normal modes', () => {
      const src = readWorkspaceFile('src/components/lyrics/AdaptiveAmbientBackdrop.tsx');
      expect(src).toMatch(/data-ambient-mode="amoled"[\s\S]*?absolute inset-0 z-0/);
      expect(src).toMatch(/data-ambient-mode=\{shouldAnimate \? 'animated' : 'static'\}[\s\S]*?absolute inset-0 z-0/);
    });

    it('renders DynamicIslandPlayer expanded Now Playing scroll wrapper at relative z-10 above backdrop', () => {
      const src = readWorkspaceFile('src/components/DynamicIslandPlayer.tsx');
      expect(src).toMatch(
        /<\/header>\s*<div className="relative z-10 flex-1 overflow-y-auto overflow-x-hidden/
      );
    });

    it('keeps LyricsFullscreenView and BorderlessLyricScroller content & footer at z-10/z-20 above backdrop', () => {
      const fullscreenSrc = readWorkspaceFile('src/components/LyricsFullscreenView.tsx');
      const scrollerSrc = readWorkspaceFile('src/components/lyrics/BorderlessLyricScroller.tsx');

      expect(fullscreenSrc).toContain('<AdaptiveAmbientBackdrop');
      expect(fullscreenSrc).toMatch(/<div className="relative z-10 flex-1 min-h-0 flex flex-col">\s*<BorderlessLyricScroller/);
      expect(fullscreenSrc).toMatch(/<footer[\s\S]*?className="relative z-20/);
      expect(scrollerSrc).toContain('className="relative z-10 flex-1 min-h-0 flex flex-col"');
    });
  });

  describe('LiquidGlassSurface coordinate clamping, spring glide & Active Pill geometry', () => {
    it('clamps pointer and touch bubble coordinates strictly within container bounds', () => {
      expect(clampBubbleCoords(-40, -10, 320, 62, 6)).toEqual({ x: 6, y: 6 });
      expect(clampBubbleCoords(999, 120, 320, 62, 6)).toEqual({ x: 314, y: 56 });
      expect(clampBubbleCoords(160, 31, 320, 62, 6)).toEqual({ x: 160, y: 31 });
    });

    it('handles zero-size containers and non-finite coordinates safely without NaN', () => {
      expect(clampBubbleCoords(Number.NaN, Number.POSITIVE_INFINITY, 200, 60, 6)).toEqual({
        x: 100,
        y: 30,
      });
      expect(clampBubbleCoords(25, 25, 0, 0, 6)).toEqual({ x: 0, y: 0 });
    });

    it('clamps bubble center strictly so left/right edges never overflow the navigation bar', () => {
      const barW = 360;
      const bubbleW = computeSlotBubbleWidth(barW, 5, 6, 5);
      expect(bubbleW).toBeCloseTo((360 - 12) / 5 - 4, 2);

      const leftClamped = clampBubbleCenterX(-20, barW, bubbleW, 5);
      expect(leftClamped - bubbleW / 2).toBeCloseTo(5, 4);

      const rightClamped = clampBubbleCenterX(500, barW, bubbleW, 5);
      expect(rightClamped + bubbleW / 2).toBeCloseTo(barW - 5, 4);

      const center = clampBubbleCenterX(180, barW, bubbleW, 5);
      expect(center).toBe(180);
    });

    it('computes bounded elastic squish & stretch from horizontal velocity', () => {
      expect(computeElasticBubbleDeform(0)).toEqual({ scaleX: 1, scaleY: 1, stretch: 0 });

      const mid = computeElasticBubbleDeform(12);
      expect(mid.scaleX).toBeGreaterThan(1);
      expect(mid.scaleX).toBeLessThanOrEqual(1.12);
      expect(mid.scaleY).toBeLessThan(1);
      expect(mid.scaleY).toBeGreaterThanOrEqual(0.94);

      const max = computeElasticBubbleDeform(-120);
      expect(max.scaleX).toBe(1.12);
      expect(max.scaleY).toBeGreaterThanOrEqual(0.94);
    });

    it('glides smoothly toward pointer X on pointerMove and springs back to active tab on pointerLeave', () => {
      const barW = 360;
      const bubbleW = computeSlotBubbleWidth(barW, 5, 6, 5);
      const activeRestX = clampBubbleCenterX(computeSlotCenterX(0, 5, barW, 6), barW, bubbleW, 5);
      const pointerHoverX = clampBubbleCenterX(295, barW, bubbleW, 5);

      // Simulate pointerMove glide toward right side of bar
      let curX = activeRestX;
      let maxVx = 0;
      for (let i = 0; i < 20; i++) {
        const step = stepSpringBubbleX(curX, pointerHoverX, 0.24);
        curX = step.nextX;
        maxVx = Math.max(maxVx, Math.abs(step.vx));
      }
      expect(maxVx).toBeGreaterThan(5);
      expect(Math.abs(curX - pointerHoverX)).toBeLessThan(2);

      // Simulate pointerLeave spring-return back to active tab center
      for (let i = 0; i < 40; i++) {
        const step = stepSpringBubbleX(curX, activeRestX, 0.24);
        curX = step.nextX;
        if (step.settled) break;
      }
      expect(curX).toBeCloseTo(activeRestX, 1);
    });

    it('maps drag-release X coordinates accurately across all 5 navigation slots', () => {
      const barW = 360;
      expect(resolveSlotIndexFromX(20, barW, 5, 6)).toBe(0);
      expect(resolveSlotIndexFromX(100, barW, 5, 6)).toBe(1);
      expect(resolveSlotIndexFromX(180, barW, 5, 6)).toBe(2);
      expect(resolveSlotIndexFromX(260, barW, 5, 6)).toBe(3);
      expect(resolveSlotIndexFromX(340, barW, 5, 6)).toBe(4);
      expect(resolveSlotIndexFromX(Number.NaN, barW, 5, 6)).toBeNull();
    });

    it('computes exact Active Pill Glide geometry for 5-slot navigation', () => {
      expect(computeActivePillGeometry(0, 5)).toEqual({ widthPct: 20, translateXPct: 0 });
      expect(computeActivePillGeometry(3, 5)).toEqual({ widthPct: 20, translateXPct: 300 });
      expect(computeActivePillGeometry(4, 5)).toEqual({ widthPct: 20, translateXPct: 400 });
      expect(computeActivePillGeometry(-1, 5)).toBeNull();
      expect(computeActivePillGeometry(5, 5)).toBeNull();
      expect(computeActivePillGeometry(null, 5)).toBeNull();
    });
  });

  describe('LiquidGlassSurface fallback guard, refractive CSS & component layering', () => {
    it('enables liquid glass when all power/motion guards are off', () => {
      expect(
        shouldDisableLiquidGlass({
          batterySaver: false,
          extraDataSaver: false,
          reducedMotion: false,
          disabled: false,
        })
      ).toBe(false);
    });

    it('falls back to lightweight takt-glass when reducedMotion, batterySaver, or extraDataSaver is active', () => {
      expect(shouldDisableLiquidGlass({ reducedMotion: true })).toBe(true);
      expect(shouldDisableLiquidGlass({ batterySaver: true })).toBe(true);
      expect(shouldDisableLiquidGlass({ extraDataSaver: true })).toBe(true);
      expect(shouldDisableLiquidGlass({ disabled: true })).toBe(true);
    });

    it('defines crystal-clear refractive liquid glass CSS, light variants, and reduced-motion rules', () => {
      const css = readWorkspaceFile('src/index.css');
      expect(css).toContain('.rfx-liquid-glass');
      expect(css).toContain('.rfx-liquid-bubble');
      expect(css).toContain('rgba(16, 20, 17, 0.42)');
      expect(css).toContain('backdrop-filter: blur(22px) saturate(1.9)');
      expect(css).toContain('backdrop-filter: blur(6px) saturate(2.2) brightness(1.18) contrast(1.06)');
      expect(css).toContain(':root[data-theme="light"] .rfx-liquid-glass');
      expect(css).toMatch(/\.rfx-liquid-bubble\s*\{\s*display:\s*none\s*!important;/);
    });

    it('wires MobileBottomNav with proportional p-1.5 bar, drag-to-select, and z-20 center Listen hero', () => {
      const navSrc = readWorkspaceFile('src/components/MobileBottomNav.tsx');
      expect(navSrc).toContain('onSelectSlotByDrag={handleSelectSlotByDrag}');
      expect(navSrc).toContain('h-[62px] p-1.5 rounded-full');
      expect(navSrc).toContain('<div className="relative z-20 flex flex-col items-center justify-center">');
    });

    it('restricts the moving refractive bubble strictly to MobileBottomNav dock while keeping Liquid Glass surface on DynamicIslandPlayer', () => {
      const playerSrc = readWorkspaceFile('src/components/DynamicIslandPlayer.tsx');
      expect(playerSrc).not.toContain('rfx-liquid-bubble');
      expect(playerSrc).toContain('rfx-liquid-glass');
      expect(playerSrc).toContain('showBubble={false}');
      expect(playerSrc).toContain('relative pointer-events-auto w-[min(920px,calc(100vw-260px))]');
    });

    it('guards against false offline via separate AbortControllers, <500 fallback, 2-failure threshold, 12s auto-retry & recheck event', async () => {
      const { checkNetworkHealthPing } = await import('../../hooks/useOnlineStatus');
      const seenSignals: Array<AbortSignal | undefined> = [];
      let callCount = 0;

      const origWindow = globalThis.window;
      const origNav = globalThis.navigator;
      Object.defineProperty(globalThis, 'window', {
        value: {
          location: { protocol: 'https:', hostname: 'refourx.vercel.app' },
          setTimeout: globalThis.setTimeout.bind(globalThis),
          clearTimeout: globalThis.clearTimeout.bind(globalThis),
        },
        configurable: true,
      });
      Object.defineProperty(globalThis, 'navigator', {
        value: { onLine: true },
        configurable: true,
      });

      try {
        // Simulate /api/health aborting/throwing while ./version.json responds with HTTP 404 (< 500)
        const mockFetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
          seenSignals.push(init?.signal ?? undefined);
          callCount += 1;
          if (callCount === 1) {
            throw new DOMException('Aborted', 'AbortError');
          }
          return { ok: false, status: 404 } as Response;
        }) as typeof fetch;

        const reachable = await checkNetworkHealthPing(mockFetch, 6000, 4000);
        expect(reachable).toBe(true);
        expect(callCount).toBe(2);
        expect(seenSignals[0]).not.toBe(seenSignals[1]);
      } finally {
        Object.defineProperty(globalThis, 'window', { value: origWindow, configurable: true });
        Object.defineProperty(globalThis, 'navigator', { value: origNav, configurable: true });
      }

      const hookSrc = readWorkspaceFile('src/hooks/useOnlineStatus.ts');
      const homeSrc = readWorkspaceFile('src/components/HomeView.tsx');
      expect(hookSrc).toContain('consecutiveFailuresRef.current >= 2');
      expect(hookSrc).toContain('12_000');
      expect(hookSrc).toContain("refourx:recheck-online");
      expect(homeSrc).toContain("window.dispatchEvent(new Event('refourx:recheck-online'))");
    });

    it('keeps mobile header unclipped, OfflineDeck actions wrapped with pb-44, and main.tsx controllerchange one-shot guarded', () => {
      const topBarSrc = readWorkspaceFile('src/components/FloatingTopBar.tsx');
      expect(topBarSrc).toContain('px-3 pt-safe');
      expect(topBarSrc).toContain('gap-1.5 min-w-0 overflow-x-clip');
      expect(topBarSrc).toContain('w-9 h-9 shrink-0 rounded-full');
      expect(topBarSrc).toContain('ReFourX Listen — Deteksi Lagu dengan Mikrofon');
      expect(topBarSrc).toContain('Buka Profil & Akun');

      const offlineSrc = readWorkspaceFile('src/components/OfflineDeckView.tsx');
      expect(offlineSrc).toContain('space-y-6 pb-44 md:pb-24');
      expect(offlineSrc).toContain('flex flex-wrap items-center gap-2 w-full sm:w-auto');
      expect(offlineSrc).toContain('min-h-[40px] py-2 px-3.5 rounded-full whitespace-nowrap shrink-0');

      const mainSrc = readWorkspaceFile('src/main.tsx');
      expect(mainSrc).toContain("navigator.serviceWorker.addEventListener('controllerchange'");
      expect(mainSrc).toContain('sessionStorage');
      expect(mainSrc).toContain('cleanupLegacyCachesOnStartup');
    });
  });
});
