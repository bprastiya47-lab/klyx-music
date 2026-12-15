import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  computeStudioPreviewBudget,
  createThrottledProgressReporter,
  resolveSafeStudioExportPlan,
  safeStudioRenderFrame,
} from '../../services/studio/studioStabilityEngine';
import {
  createDefaultStudioProConfig,
  deleteStudioRecipeFromVault,
  getFontFamilyForPairing,
  hasActiveStudioProOverlay,
  loadSavedStudioRecipes,
  saveStudioRecipeToVault,
  snapTimeToBpmBeat,
  STUDIO_CINEMATIC_GRADE_PRESETS,
  STUDIO_FONT_PAIRINGS,
  STUDIO_PLATFORM_EXPORT_PRESETS,
  STUDIO_VIRAL_STICKERS,
} from '../../services/studio/studioProFeatures';
import { renderStudioProOverlays } from '../../services/studio/studioProOverlayRenderer';

const ROOT = path.resolve(__dirname, '../../..');

describe('ReFourX Studio Anti-Force-Close & Anti-Lag Stability Engine', () => {
  it('pauses preview loop when document is hidden and caps Android WebView FPS/DPR safely', () => {
    const hiddenBudget = computeStudioPreviewBudget({
      mode: 'auto',
      isNativeMobile: true,
      isHidden: true,
      isStaticPoster: false,
      autoLowPowerTriggered: false,
    });
    expect(hiddenBudget.shouldPauseLoop).toBe(true);
    expect(hiddenBudget.targetFps).toBe(0);

    const androidBudget = computeStudioPreviewBudget({
      mode: 'auto',
      isNativeMobile: true,
      isHidden: false,
      isStaticPoster: false,
      autoLowPowerTriggered: false,
    });
    expect(androidBudget.shouldPauseLoop).toBe(false);
    expect(androidBudget.targetFps).toBeLessThanOrEqual(30);
    expect(androidBudget.maxDpr).toBeLessThanOrEqual(1.25);
    expect(androidBudget.useLowPowerPreview).toBe(true);

    const ecoBudget = computeStudioPreviewBudget({
      mode: 'eco-ram',
      isNativeMobile: false,
      isHidden: false,
      isStaticPoster: true,
      autoLowPowerTriggered: false,
    });
    expect(ecoBudget.targetFps).toBeLessThanOrEqual(15);
    expect(ecoBudget.maxDpr).toBe(1);
    expect(ecoBudget.useLowPowerPreview).toBe(true);
  });

  it('caps Android native video export plan to prevent MediaRecorder OOM crashes', () => {
    const mobilePlan = resolveSafeStudioExportPlan({
      width: 1080,
      height: 1920,
      requestedFps: 60,
      performanceMode: 'auto',
      isNativeMobile: true,
    });
    expect(mobilePlan.fps).toBeLessThanOrEqual(30);
    expect(Math.max(mobilePlan.width, mobilePlan.height)).toBeLessThanOrEqual(1280);
    expect(mobilePlan.width % 2).toBe(0);
    expect(mobilePlan.height % 2).toBe(0);

    const desktopPlan = resolveSafeStudioExportPlan({
      width: 1080,
      height: 1920,
      requestedFps: 60,
      performanceMode: 'pro-60',
      isNativeMobile: false,
    });
    expect(desktopPlan.fps).toBe(60);
    expect(desktopPlan.height).toBe(1920);
  });

  it('throttles React export progress reporting so MediaRecorder is not stalled by 60fps reconciliations', () => {
    const spy = vi.fn();
    const reporter = createThrottledProgressReporter(spy, 220);
    reporter.report(10, 14);
    reporter.report(11, 14);
    reporter.report(12, 13);
    expect(spy).toHaveBeenCalledTimes(1);
    reporter.report(100, 0, true);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy).toHaveBeenLastCalledWith(100, 0);
  });

  it('guards frame rendering against exceptions without crashing the render loop', () => {
    const errSpy = vi.fn();
    const ok = safeStudioRenderFrame(() => {
      throw new Error('simulated canvas draw failure');
    }, errSpy);
    expect(ok).toBe(false);
    expect(errSpy).toHaveBeenCalledTimes(1);
  });

  it('eliminates per-frame motion canvas allocation in studioVideoEngine.ts and wraps KlyxStudioModal in StudioErrorBoundary', () => {
    const engine = fs.readFileSync(path.join(ROOT, 'src/services/studioVideoEngine.ts'), 'utf8');
    expect(engine).toContain('let motionScratchCanvas: HTMLCanvasElement | null = null;');
    expect(engine).toContain('motionScratchCanvas = null;');
    expect(engine).not.toContain("const off = document.createElement('canvas');\n  ensureValidCanvasSize(off, w, h);");

    const modal = fs.readFileSync(path.join(ROOT, 'src/components/KlyxStudioModal.tsx'), 'utf8');
    expect(modal).toContain('<StudioErrorBoundary');
    expect(modal).toContain('downscaleImageForStudio(');
    expect(modal).toContain('createThrottledProgressReporter(');
    expect(modal).toContain('resolveSafeStudioExportPlan(');
    expect(modal).toContain('<StudioProToolboxPanel');
    expect(modal).not.toContain('klyx-studio-');
    expect(modal).not.toContain('klyx-story-');
  });
});

describe('ReFourX Studio 15 Pro Features (100% On-Device, Zero External API)', () => {
  it('ships complete catalogs for 8 cinematic grades, 6 font pairings, 6 platform presets, and 6 viral stickers', () => {
    expect(STUDIO_CINEMATIC_GRADE_PRESETS.length).toBe(8);
    expect(STUDIO_FONT_PAIRINGS.length).toBe(6);
    expect(STUDIO_PLATFORM_EXPORT_PRESETS.length).toBe(6);
    expect(STUDIO_VIRAL_STICKERS.length).toBe(7); // none + 6 stickers
    expect(getFontFamilyForPairing('editorial-serif')).toContain('Georgia');
  });

  it('detects active overlays accurately and never leaks preview Safe-Zone guides into exports', () => {
    const cfg = createDefaultStudioProConfig();
    cfg.introFadeSec = 0;
    cfg.outroFadeSec = 0;
    cfg.safeZonePlatform = 'tiktok';
    expect(hasActiveStudioProOverlay(cfg, false)).toBe(true);
    expect(hasActiveStudioProOverlay(cfg, true)).toBe(false);

    cfg.visualizerStyle = 'neon-bars';
    expect(hasActiveStudioProOverlay(cfg, true)).toBe(true);
  });

  it('snaps clip start times cleanly to BPM beat grid', () => {
    // At 120 BPM, 1 beat = 0.5s, 2 beats = 1.0s
    expect(snapTimeToBpmBeat(12.4, 120, 180, 2)).toBe(12);
    expect(snapTimeToBpmBeat(12.6, 120, 180, 2)).toBe(13);
    expect(snapTimeToBpmBeat(999, 120, 90, 2)).toBe(90);
  });

  it('saves, loads, and deletes custom Studio Pro recipes in local vault', () => {
    const cfg = createDefaultStudioProConfig();
    cfg.visualizerStyle = 'circular-halo';
    cfg.watermarkText = '@refourx';
    cfg.viralSticker = 'now-playing';

    const saved = saveStudioRecipeToVault('Neon Reels Test', cfg);
    expect(saved.some((r) => r.name === 'Neon Reels Test')).toBe(true);
    const loaded = loadSavedStudioRecipes();
    const match = loaded.find((r) => r.name === 'Neon Reels Test');
    expect(match?.config.visualizerStyle).toBe('circular-halo');
    expect(match?.config.watermarkText).toBe('@refourx');

    if (match) {
      const afterDelete = deleteStudioRecipeFromVault(match.id);
      expect(afterDelete.some((r) => r.id === match.id)).toBe(false);
    }
  });

  it('renders Studio Pro overlay layers cleanly onto a mock 2D canvas without throwing', () => {
    const ops: string[] = [];
    const mockCtx = {
      save: () => ops.push('save'),
      restore: () => ops.push('restore'),
      setTransform: () => {},
      fillRect: () => ops.push('fillRect'),
      strokeRect: () => ops.push('strokeRect'),
      beginPath: () => {},
      closePath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      arcTo: () => {},
      arc: () => {},
      fill: () => ops.push('fill'),
      stroke: () => ops.push('stroke'),
      setLineDash: () => {},
      fillText: () => ops.push('fillText'),
      measureText: () => ({ width: 90 }),
      fillStyle: '',
      strokeStyle: '',
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      shadowColor: '',
      shadowBlur: 0,
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
    };
    const mockCanvas = {
      width: 720,
      height: 1280,
      getContext: () => mockCtx,
    } as unknown as HTMLCanvasElement;

    const cfg = createDefaultStudioProConfig();
    cfg.safeZonePlatform = 'reels';
    cfg.visualizerStyle = 'neon-bars';
    cfg.progressBarStyle = 'bottom-pill';
    cfg.dualSubtitleEnabled = true;
    cfg.viralSticker = 'now-playing';
    cfg.watermarkText = '@bayu';
    cfg.outroCreditEnabled = true;
    cfg.colorGrade = { exposure: 6, contrast: 12, saturation: 10, warmth: 12, fade: 8 };

    expect(() =>
      renderStudioProOverlays({
        canvas: mockCanvas,
        config: cfg,
        elapsedMs: 14_200,
        clipDurationSec: 15,
        trackTitle: 'Komang',
        artist: 'Raim Laode',
        bpm: 112,
        activeLyricText: 'You are so beautiful tonight',
        isExporting: false,
      })
    ).not.toThrow();
    expect(ops.length).toBeGreaterThan(10);
  });
});
