import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { APP_VERSION } from '../../brand/brand';
import { ALL_REELS_TEMPLATES, renderReelsVideoFrame } from '../studioVideoEngine';
import {
  EDITORIAL_STUDIO_PRESETS,
  STUDIO_TEMPLATE_VISUAL_META,
  VIRAL_EXTRA_TEMPLATES,
} from '../studioViralPresets';

function createMockCanvas(width = 720, height = 1280) {
  const gradient = { addColorStop: vi.fn() };
  const ctx = {
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    scale: vi.fn(),
    transform: vi.fn(),
    setTransform: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    arcTo: vi.fn(),
    ellipse: vi.fn(),
    bezierCurveTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    roundRect: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    clearRect: vi.fn(),
    fillText: vi.fn(),
    drawImage: vi.fn(),
    setLineDash: vi.fn(),
    createLinearGradient: vi.fn(() => gradient),
    createRadialGradient: vi.fn(() => gradient),
    measureText: vi.fn((text: string) => ({ width: text.length * 14 })),
    getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(24 * 24 * 4) })),
    fillStyle: '#000',
    strokeStyle: '#fff',
    font: '700 24px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    lineWidth: 1,
    lineCap: 'butt',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    filter: 'none',
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'high',
  };
  return {
    width,
    height,
    getContext: vi.fn(() => ctx),
  } as unknown as HTMLCanvasElement;
}

describe('ReFourX v16.0.0 — Studio Preset Overhaul & Release Version', () => {
  it('syncs package.json, package-lock.json, and APP_VERSION to 16.0.0', () => {
    const root = process.cwd();
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as {
      version: string;
    };
    const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8')) as {
      version: string;
      packages?: { ''?: { version?: string } };
    };

    expect(pkg.version).toBe('16.0.0');
    expect(APP_VERSION).toBe('16.0.0');
    expect(lock.version).toBe('16.0.0');
    expect(lock.packages?.['']?.version).toBe('16.0.0');
  });

  it('provides visual thumbnail metadata for every single Studio preset and renders all 10 viral presets cleanly in 9:16 and 16:9', () => {
    expect(ALL_REELS_TEMPLATES.length).toBe(14);
    expect(VIRAL_EXTRA_TEMPLATES.length).toBe(10);
    expect(EDITORIAL_STUDIO_PRESETS.length).toBe(5);

    for (const tpl of ALL_REELS_TEMPLATES) {
      const meta = STUDIO_TEMPLATE_VISUAL_META[tpl.id];
      expect(meta, `missing visual metadata for ${tpl.id}`).toBeDefined();
      expect(meta.swatchBg.length).toBeGreaterThan(8);
      expect(meta.swatchAccent).toMatch(/^#/);
    }

    for (const aspect of ['9:16', '16:9'] as const) {
      const dims = aspect === '9:16' ? { w: 720, h: 1280 } : { w: 1280, h: 720 };
      for (const tpl of VIRAL_EXTRA_TEMPLATES) {
        const canvas = createMockCanvas(dims.w, dims.h);
        expect(() =>
          renderReelsVideoFrame(
            canvas,
            {
              template: tpl.id,
              aspect,
              trackTitle: 'Malam Tanpa Batas',
              artist: 'ReFourX Artist',
              bpm: 120,
              lyricLines: [
                'Langit gelap menyala bersama irama',
                'Setiap detak menyimpan cerita kita',
                'Biarkan musik mengalir sampai pagi',
              ],
              previewMode: true,
            },
            3200
          )
        ).not.toThrow();
      }
    }
  });

  it('upgrades StudioPresetGallery UI with category tabs, visual thumbnails, and zero generic Sparkles icons', () => {
    const gallerySrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/studio/StudioPresetGallery.tsx'),
      'utf8'
    );
    expect(gallerySrc).not.toContain('Sparkles');
    expect(gallerySrc).toContain('PresetMiniGlyph');
    expect(gallerySrc).toContain('PRESET_CATEGORIES');
    expect(gallerySrc).toContain('STUDIO_TEMPLATE_VISUAL_META');
    expect(gallerySrc).toContain('Studio v16');
  });
});
