import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BRAND, getBrandSocialLinks } from '../../brand/brand';
import { FOLLOW_SUBSCRIBE_CHANNELS, OHTERNYATA_ECOSYSTEM_APPS } from '../../utils/demoAndRelease';
import { REFOURX_E2E_SMOKE_STEPS } from '../../../e2e/smoke.spec';

const ROOT = path.resolve(__dirname, '../../..');

describe('ReFourX v13 Sprint 6C — Follow & Subscribe, Zero Donations, SEO, Docs & CI/CD Gates', () => {
  it('removes all donation/Saweria/Trakteer/QRIS strings from active UI, helpers, and README', () => {
    const filesToCheck = [
      'src/components/settings/AboutDiagnosticsTab.tsx',
      'src/utils/demoAndRelease.ts',
      'src/brand/brand.json',
      'src/i18n/index.ts',
      'README.md',
      'docs/FEATURES.md',
      'docs/BRAND.md',
    ];
    const forbiddenRe = /\b(trakteer|traktir|saweria|qris|ko-fi|dukung pengembangan)\b/i;

    for (const rel of filesToCheck) {
      const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      expect(forbiddenRe.test(content), `Found forbidden donation reference in ${rel}`).toBe(false);
    }
  });

  it('centralizes YouTube (Subscribe), TikTok (Follow), and Instagram (Follow) in src/brand/brand.json and retains OHTERNYATA ecosystem', () => {
    expect(BRAND.socialLinks.youtube.action).toBe('Subscribe');
    expect(BRAND.socialLinks.tiktok.action).toBe('Follow');
    expect(BRAND.socialLinks.instagram.action).toBe('Follow');

    const links = getBrandSocialLinks();
    expect(links.map((l) => l.id)).toEqual(['youtube', 'tiktok', 'instagram']);
    expect(FOLLOW_SUBSCRIBE_CHANNELS).toHaveLength(3);
    expect(OHTERNYATA_ECOSYSTEM_APPS.map((a) => a.name)).toEqual([
      'OHTERNYATAPEDIA',
      'PsyMetric',
      'KlipSynth',
    ]);
  });

  it('ships valid robots.txt, sitemap.xml, and SoftwareApplication JSON-LD in index.html', () => {
    const robots = fs.readFileSync(path.join(ROOT, 'public/robots.txt'), 'utf8');
    expect(robots).toContain('Allow: /');
    expect(robots).toContain('Disallow: /api/');
    expect(robots).toContain('Sitemap: https://refourx.vercel.app/sitemap.xml');

    const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
    expect(sitemap).toContain('<loc>https://refourx.vercel.app/</loc>');
    expect(sitemap).toContain('<loc>https://refourx.vercel.app/status</loc>');

    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    expect(html).toContain('application/ld+json');
    expect(html).toContain('"@type": "SoftwareApplication"');
    expect(html).toContain('Web, Android, Windows, Linux, iOS');
  });

  it('provides CI/CD workflows, grouped Dependabot, Lighthouse thresholds, E2E smoke steps, and archived progress docs', () => {
    const ciYml = fs.readFileSync(path.join(ROOT, '.github/workflows/ci.yml'), 'utf8');
    expect(ciYml).toContain('node-version: 22');
    expect(ciYml).toContain('npm run lint');
    expect(ciYml).toContain('npm test');
    expect(ciYml).toContain('npm run test:java');
    expect(ciYml).toContain('npm run check:brand');
    expect(ciYml).toContain('npm run check:arch');
    expect(ciYml).toContain('npm run build');

    const corpusYml = fs.readFileSync(path.join(ROOT, '.github/workflows/corpus-health.yml'), 'utf8');
    expect(corpusYml).toContain('schedule:');
    expect(corpusYml).toContain('npm run test:corpus');

    const lh = JSON.parse(fs.readFileSync(path.join(ROOT, 'lighthouserc.json'), 'utf8'));
    expect(lh.ci.assert.assertions['categories:performance'][1].minScore).toBeGreaterThanOrEqual(0.9);
    expect(lh.ci.assert.assertions['categories:accessibility'][1].minScore).toBeGreaterThanOrEqual(0.95);
    expect(lh.ci.assert.assertions['categories:best-practices'][1].minScore).toBeGreaterThanOrEqual(0.95);

    expect(REFOURX_E2E_SMOKE_STEPS.map((s) => s.id)).toEqual([
      'open-app',
      'enter-guest-mode',
      'search-track',
      'play-track',
      'open-equalizer',
      'save-playlist',
    ]);

    expect(fs.existsSync(path.join(ROOT, 'docs/archive/PROGRESS.md'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'docs/archive/V5_PROGRESS.md'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'CONTRIBUTING.md'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, '.github/ISSUE_TEMPLATE/bug_report.md'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, '.github/ISSUE_TEMPLATE/feature_request.md'))).toBe(true);
  });
});
