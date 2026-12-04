import { describe, expect, it } from 'vitest';
import { getTranslations, I18N_DICTIONARY } from '../../utils/appPreferences';
import { isSafeAvatarUrl } from '../auth/oauthManager';
import { scanImageFileMagicBytes } from '../security/mediaFileGuard';
import {
  BEAT_SYNC_EFFECTS,
  BODY_MOTION_FILTERS,
  computeBeatSyncEnergy,
  computeBeatTransform,
  computeLockscreenTimeline,
  detectBodyMotionCentroid,
  getVideoCanvasDimensions,
  REELS_TEMPLATES,
  SCENE_TRANSITIONS,
  tokenizeLyricsToCodeLines,
} from '../studioVideoEngine';

describe('TAKT v6.0 — Viral Reels Studio, Gallery Avatar Guard (S16) & ID/EN i18n', () => {
  it('S16: validates JPG/PNG/WebP avatar magic bytes and blocks executables & SVG/HTML polyglots', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1]);
    expect(scanImageFileMagicBytes(jpeg)).toEqual({ safe: true, format: 'jpeg' });

    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
    expect(scanImageFileMagicBytes(png)).toEqual({ safe: true, format: 'png' });

    const webp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);
    expect(scanImageFileMagicBytes(webp)).toEqual({ safe: true, format: 'webp' });

    // Executable PE/MZ must be blocked
    const exe = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00, 0x04, 0, 0, 0]);
    expect(scanImageFileMagicBytes(exe).safe).toBe(false);

    // SVG / script payload must be blocked
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect(scanImageFileMagicBytes(svg).safe).toBe(false);

    // Avatar URL safety guard
    expect(isSafeAvatarUrl('https://lh3.googleusercontent.com/a/photo')).toBe(true);
    expect(isSafeAvatarUrl('data:image/webp;base64,UklGRh4AAABXRUJQ')).toBe(true);
    expect(isSafeAvatarUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(isSafeAvatarUrl('javascript:alert(1)')).toBe(false);
  });

  it('studioVideoEngine computes Lockscreen->Split timeline, 3D Coding tokens, Beat-Sync Jedag-Jedug & Body-Motion map', () => {
    expect(REELS_TEMPLATES.length).toBe(4);
    expect(BEAT_SYNC_EFFECTS.length).toBe(6);
    expect(SCENE_TRANSITIONS.length).toBe(6);
    expect(BODY_MOTION_FILTERS.length).toBe(4);
    expect(getVideoCanvasDimensions('9:16')).toEqual({ width: 1080, height: 1920 });
    expect(getVideoCanvasDimensions('16:9')).toEqual({ width: 1920, height: 1080 });

    // Lockscreen -> Morph -> Split Lyrics timeline
    const p1 = computeLockscreenTimeline(1200, 4);
    expect(p1.phase).toBe('lockscreen');
    expect(p1.morphProgress).toBe(0);

    const pMorph = computeLockscreenTimeline(3000, 4);
    expect(pMorph.phase).toBe('morph');
    expect(pMorph.morphProgress).toBeGreaterThan(0);
    expect(pMorph.morphProgress).toBeLessThan(1);

    const p2 = computeLockscreenTimeline(7000, 4);
    expect(p2.phase).toBe('split-lyrics');
    expect(p2.showFloatingPopup).toBe(true);
    expect(p2.popupProgress).toBeGreaterThan(0.5);

    // 3D Coding Lyrics tokenizer
    const codeLines = tokenizeLyricsToCodeLines('Pesan Terakhir', 'Lyodra', [
      'Telah kucoba terus bertahan',
      'Tentang cinta yang ku rasa',
    ]);
    expect(codeLines.length).toBeGreaterThanOrEqual(5);
    expect(codeLines[0].tokens.some((t) => t.kind === 'keyword' && t.text === 'import')).toBe(true);
    expect(codeLines[2].tokens.some((t) => t.kind === 'string')).toBe(true);
    expect(codeLines[2].intellisenseHint.length).toBeGreaterThan(0);

    // Beat-Sync Jedag-Jedug energy & transforms
    const beatOnDownbeat = computeBeatSyncEnergy(0, 120);
    const beatMidBar = computeBeatSyncEnergy(250, 120);
    expect(beatOnDownbeat).toBeGreaterThan(beatMidBar);

    const punch = computeBeatTransform('zoom-punch', 80, 0.9, 100);
    expect(punch.scale).toBeGreaterThan(1.05);

    const flash = computeBeatTransform('flash-pulse', 80, 0.9, 100);
    expect(flash.flashAlpha).toBeGreaterThan(0.15);

    const rgb = computeBeatTransform('rgb-split', 80, 0.9, 100);
    expect(rgb.rgbSplitPx).toBeGreaterThan(5);

    // Body-Motion frame-difference detector
    const w = 24;
    const h = 24;
    const prev = new Uint8ClampedArray(w * h * 4);
    const curr = new Uint8ClampedArray(w * h * 4);
    // Simulate hand/body movement in top-right quadrant (x >= 16, y <= 8)
    for (let y = 0; y < 8; y++) {
      for (let x = 16; x < 24; x++) {
        const i = (y * w + x) * 4;
        curr[i] = 240;
        curr[i + 1] = 240;
        curr[i + 2] = 240;
        curr[i + 3] = 255;
      }
    }
    const motion = detectBodyMotionCentroid(prev, curr, w, h, 25);
    expect(motion.motionRatio).toBeGreaterThan(0.05);
    expect(motion.centroidX).toBeGreaterThan(0.6);
    expect(motion.centroidY).toBeLessThan(0.4);
    expect(motion.hotspots.length).toBeGreaterThan(0);
  });

  it('maintains complete, consistent ID and EN translation dictionaries', () => {
    const idDict = getTranslations('id');
    const enDict = getTranslations('en');
    const idKeys = Object.keys(I18N_DICTIONARY.id).sort();
    const enKeys = Object.keys(I18N_DICTIONARY.en).sort();

    expect(idKeys).toEqual(enKeys);
    expect(idKeys.length).toBeGreaterThanOrEqual(20);
    for (const key of idKeys) {
      expect(idDict[key as keyof typeof idDict].trim().length).toBeGreaterThan(0);
      expect(enDict[key as keyof typeof enDict].trim().length).toBeGreaterThan(0);
    }
    expect(idDict.navHome).toBe('Beranda');
    expect(enDict.navHome).toBe('Home');
    expect(idDict.signInGoogle).toBe('Masuk dengan Google');
    expect(enDict.signInGoogle).toBe('Sign in with Google');
  });
});
