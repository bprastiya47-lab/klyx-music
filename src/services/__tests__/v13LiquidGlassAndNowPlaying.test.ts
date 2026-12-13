import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  clampBubbleCoords,
  computeActivePillGeometry,
  shouldDisableLiquidGlass,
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

  describe('LiquidGlassSurface coordinate clamping & Active Pill Glide', () => {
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

    it('computes exact Active Pill Glide geometry for 5-slot navigation', () => {
      expect(computeActivePillGeometry(0, 5)).toEqual({ widthPct: 20, translateXPct: 0 });
      expect(computeActivePillGeometry(3, 5)).toEqual({ widthPct: 20, translateXPct: 300 });
      expect(computeActivePillGeometry(4, 5)).toEqual({ widthPct: 20, translateXPct: 400 });
      expect(computeActivePillGeometry(-1, 5)).toBeNull();
      expect(computeActivePillGeometry(5, 5)).toBeNull();
      expect(computeActivePillGeometry(null, 5)).toBeNull();
    });
  });

  describe('LiquidGlassSurface fallback guard (reducedMotion / batterySaver / extraDataSaver)', () => {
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

    it('defines liquid glass CSS classes, light editorial variants, and reduced-motion rules', () => {
      const css = readWorkspaceFile('src/index.css');
      expect(css).toContain('.rfx-liquid-glass');
      expect(css).toContain('.rfx-liquid-bubble');
      expect(css).toContain('backdrop-filter: blur(24px) saturate(1.85)');
      expect(css).toContain(':root[data-theme="light"] .rfx-liquid-glass');
      expect(css).toMatch(/\.rfx-liquid-bubble\s*\{\s*display:\s*none\s*!important;/);
    });
  });
});
