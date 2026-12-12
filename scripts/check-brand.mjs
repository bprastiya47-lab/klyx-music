#!/usr/bin/env node
/**
 * ReFourX Brand Display Guard (v13).
 * Fails with exit code 1 if any user-facing display string in UI components or
 * active user documentation still says "TAKT" or "KLYX" outside the explicit
 * allowlist of internal identifiers, keys, schemes, URLs, CSS custom properties,
 * code comments, and historical records.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const TARGET_FILES = [
  'index.html',
  'capacitor.config.json',
  'electron/error.html',
  'src/App.tsx',
  'src/utils/appPreferences.ts',
  'src/services/studioRenderer.ts',
  'src/services/studioVideoEngine.ts',
  'README.md',
  'CONTRIBUTING.md',
  'docs/BRAND.md',
  'docs/FEATURES.md',
  'docs/READ_ME_FIRST.md',
  'docs/THREAT_MODEL.md',
  'docs/AUDIT.md',
  'docs/QA_MANUAL.md',
];

function collectTsxFiles(relDir) {
  const dir = path.join(ROOT, relDir);
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = path.join(relDir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__') continue;
      results.push(...collectTsxFiles(rel));
    } else if (entry.name.endsWith('.tsx')) {
      results.push(rel);
    }
  }
  return results;
}

// Lines that are strictly internal identifiers, imports, comments, URLs, keys, or historical refs
const ALLOWLIST_LINE_PATTERNS = [
  /^\s*\/\//,
  /^\s*\*/,
  /^\s*\/\*/,
  /^\s*\{\/\*/,
  /^\s*<!--/,
  /^\s*import\b/,
  /^\s*export\b/,
  /^\s*(interface|type)\s+/,
  /id\.my\.ohternyatapedia\.takt/,
  /com\.klyx\.music/,
  /refourx\.vercel\.app/,
  /takt-music\.vercel\.app/,
  /github\.com\/[^\s]*(takt|klyx)-music/,
  /bprastiya47-lab\/(takt|klyx)-music/,
  /(takt|klyx|refourx):\/\//,
  /taktDesktop/,
  /(takt|klyx|refourx)_[a-z0-9_]+/i,
  /(takt|klyx|refourx)-[a-z0-9-]+/i,
  /--(takt|klyx|refourx)-[a-z0-9-]+/i,
  /\.klyx\b/i,
  /TaktLogo|TaktBeatMark|TaktListenModal|TaktStudioModal|TaktPlayer|TaktVault|TaktPlayback|TaktBoost|TaktStream|TaktNative/,
  /KlyxLogo|KlyxMark|KlyxGlyph|KlyxWordmark|KlyxStudio|KlyxCam|KlyxListen|KlyxConnect|KlyxBlend|KlyxIntro|KlyxChime|KlyxAudio|KlyxBoost/,
  /TAKT_HUB_ICONS|TAKT_EQ_|TAKT_STUDIO_|TAKT_API_BASE|REFOURX_API_BASE|TAKT_APP_VERSION|TAKT_DISCORD/,
  /KLYX_ACCENT_HEX|KLYX_WHITE_HEX|KLYX_PITCH_BG_HEX|KLYX_/,
  /sebelumnya tampil sebagai/i,
  /sebelumnya bernama tampilan/i,
  /sebelumnya (TAKT|KLYX)/i,
  /historis|legacy|migrasi|rename|diganti dari|bermigrasi dari|daftar putih|kebocoran/i,
  /%APPDATA%\\TAKT/,
  /Ohternyatapedia\.TAKT/,
  /console\.(error|warn|log)\('\[(TAKT|KLYX)/,
  /data-(takt|klyx)/,
  /fileName\s*=|download\s*=.*(takt|klyx)/i,
  /"customUrlSchemes"|"oauthRedirectUri"/,
];

function stripIdentifierTokens(line) {
  return line
    .replace(/`[^`]+`/g, '')
    .replace(/<\/?(Takt|Klyx)[A-Za-z0-9_]*\b/g, '')
    .replace(/\b[A-Za-z0-9_]*(Takt|Klyx)[A-Za-z0-9_]*\b/g, '')
    .replace(/\b[A-Z0-9_]*(TAKT|KLYX)[A-Z0-9_]*\b/g, (m) =>
      m === 'TAKT' || m === 'KLYX' ? m : ''
    );
}

export function scanLineForLegacyBrand(line, relPath) {
  const hasTakt = /\bTAKT\b/.test(line) || /\bTakt\b/.test(line);
  const hasKlyx = /\bKLYX\b/.test(line) || /\bKlyx\b/.test(line);
  if (!hasTakt && !hasKlyx) return null;

  for (const pat of ALLOWLIST_LINE_PATTERNS) {
    if (pat.test(line)) return null;
  }

  const stripped = stripIdentifierTokens(line);
  if (
    !/\bTAKT\b/.test(stripped) &&
    !/\bTakt\b/.test(stripped) &&
    !/\bKLYX\b/.test(stripped) &&
    !/\bKlyx\b/.test(stripped)
  ) {
    return null;
  }

  return { file: relPath, text: line.trim().slice(0, 160) };
}

// Backward-compatible export name
export const scanLineForDisplayTakt = scanLineForLegacyBrand;

export function runBrandCheck(rootDir = ROOT) {
  const files = [
    ...TARGET_FILES,
    ...collectTsxFiles('src/components'),
    ...collectTsxFiles('src/features/v9'),
    ...collectTsxFiles('src/features/v10'),
  ];
  const violations = [];

  for (const rel of files) {
    const abs = path.join(rootDir, rel);
    if (!fs.existsSync(abs)) continue;
    const lines = fs.readFileSync(abs, 'utf8').split(/\r?\n/);
    lines.forEach((line, idx) => {
      const hit = scanLineForLegacyBrand(line, rel);
      if (hit) {
        violations.push({ ...hit, line: idx + 1 });
      }
    });
  }

  // Ensure brand.json exists and has required ReFourX fields, socialLinks & frozen internal appId
  const brandJsonPath = path.join(rootDir, 'src', 'brand', 'brand.json');
  if (!fs.existsSync(brandJsonPath)) {
    violations.push({ file: 'src/brand/brand.json', line: 1, text: 'Missing brand.json' });
  } else {
    const brand = JSON.parse(fs.readFileSync(brandJsonPath, 'utf8'));
    if (brand.name !== 'ReFourX') {
      violations.push({
        file: 'src/brand/brand.json',
        line: 2,
        text: `Invalid brand.name: expected ReFourX, got ${brand.name}`,
      });
    }
    if (brand.internal?.appId !== 'id.my.ohternyatapedia.takt') {
      violations.push({
        file: 'src/brand/brand.json',
        line: 1,
        text: 'Internal appId must remain id.my.ohternyatapedia.takt (Google OAuth SHA-1 continuity)',
      });
    }
    if (brand.internal?.productionOrigin !== 'https://refourx.vercel.app') {
      violations.push({
        file: 'src/brand/brand.json',
        line: 41,
        text: `Invalid productionOrigin: expected https://refourx.vercel.app, got ${brand.internal?.productionOrigin}`,
      });
    }
    for (const key of ['youtube', 'tiktok', 'instagram']) {
      if (!brand.socialLinks?.[key]?.url) {
        violations.push({
          file: 'src/brand/brand.json',
          line: 35,
          text: `Missing socialLinks.${key}.url in brand.json`,
        });
      }
    }
  }

  return violations;
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  const violations = runBrandCheck();
  if (violations.length > 0) {
    console.error(`[check-brand] FAIL: Found ${violations.length} legacy display brand violation(s):`);
    for (const v of violations.slice(0, 80)) {
      console.error(`  - ${v.file}:${v.line}: ${v.text}`);
    }
    process.exit(1);
  }
  console.log('[check-brand] PASS: ReFourX brand verified across UI & user docs with zero legacy display leaks.');
}
