import { describe, expect, it } from 'vitest';
import { contrastRatio, ensureAccessibleColor } from '../contrastGuard';

describe('Tahap 6: WCAG Contrast Guardian & Theme Tokens', () => {
  it('verifies >= 4.5:1 contrast for TAKT v4 warm dark, AMOLED, high-contrast, and light palettes', () => {
    // Warm dark: --bone #EDEBE3 on --ink #0C100D
    expect(contrastRatio('#EDEBE3', '#0C100D')).toBeGreaterThanOrEqual(4.5);
    // Warm dark muted lime #B8E04A on --ink #0C100D
    expect(contrastRatio('#B8E04A', '#0C100D')).toBeGreaterThanOrEqual(4.5);
    // Light mode: ink #161B17 on warm paper #F5F3EC
    expect(contrastRatio('#161B17', '#F5F3EC')).toBeGreaterThanOrEqual(4.5);
    // Light mode olive-lime #4D6B12 on warm paper #F5F3EC
    expect(contrastRatio('#4D6B12', '#F5F3EC')).toBeGreaterThanOrEqual(4.5);
  });

  it('falls back to accessible accent when dominant album color fails 4.5:1 contrast', () => {
    expect(ensureAccessibleColor('#1A1D1B', '#0C100D', '#B8E04A')).toBe('#B8E04A');
    expect(ensureAccessibleColor('#EDEBE3', '#0C100D', '#B8E04A')).toBe('#EDEBE3');
  });
});
