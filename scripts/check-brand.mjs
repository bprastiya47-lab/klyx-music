#!/usr/bin/env node
/**
 * KLYX Brand Display Guard (K7).
 * Fails with exit code 1 if any user-facing display string still says "TAKT"
 * outside the explicit allowlist of internal identifiers, keys, schemes, URLs,
 * comments, and historical records.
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
  'README.md',
  'SECURITY.md',
  'src/App.tsx',
  'src/utils/appPreferences.ts',
  'src/services/studioRenderer.ts',
  'src/services/studioVideoEngine.ts',
];

function collectComponents() {
  const dir = path.join(ROOT, 'src', 'components');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.tsx'))
    .map((f) => path.join('src', 'components', f));
}

// Lines that are strictly internal identifiers, imports, comments, URLs, keys, or historical refs
const ALLOWLIST_LINE_PATTERNS = [
  /^\s*\/\//,
  /^\s*\*/,
  /^\s*\/\*/,
  /^\s*\{\/\*/,
  /^\s*import\b/,
  /^\s*export\b/,
  /^\s*(interface|type)\s+/,
  /id\.my\.ohternyatapedia\.takt/,
  /takt-music\.vercel\.app/,
  /github\.com\/[^\s]*takt-music/,
  /bprastiya47-lab\/takt-music/,
  /takt:\/\//,
  /taktDesktop/,
  /takt_[a-z0-9_]+/i,
  /takt-[a-z0-9-]+/i,
  /TaktLogo|TaktBeatMark|TaktListenModal|TaktStudioModal|TaktPlayer|TaktVault|TaktPlayback/,
  /TAKT_HUB_ICONS|TAKT_EQ_|TAKT_STUDIO_|TAKT_API_BASE|TAKT_APP_VERSION|TAKT_DISCORD/,
  /sebelumnya tampil sebagai TAKT/i,
  /sebelumnya bernama tampilan/i,
  /console\.(error|warn|log)\('\[TAKT/,
  /data-takt/,
  /fileName\s*=|download\s*=.*takt/i,
];

export function scanLineForDisplayTakt(line, relPath) {
  if (!/\bTAKT\b/.test(line) && !/\bTakt\b/.test(line)) return null;
  for (const pat of ALLOWLIST_LINE_PATTERNS) {
    if (pat.test(line)) return null;
  }
  // Ignore pure JSX component tags like <TaktStudioModal or </TaktListenModal>
  const stripped = line
    .replace(/<\/?Takt[A-Za-z0-9_]*\b/g, '')
    .replace(/\b[A-Za-z0-9_]*Takt[A-Za-z0-9_]*\b/g, '')
    .replace(/\b[A-Z0-9_]*TAKT[A-Z0-9_]*\b/g, (m) => (m === 'TAKT' ? m : ''));
  if (!/\bTAKT\b/.test(stripped) && !/\bTakt\b/.test(stripped)) return null;
  return { file: relPath, text: line.trim().slice(0, 160) };
}

export function runBrandCheck(rootDir = ROOT) {
  const files = [...TARGET_FILES, ...collectComponents()];
  const violations = [];

  for (const rel of files) {
    const abs = path.join(rootDir, rel);
    if (!fs.existsSync(abs)) continue;
    const lines = fs.readFileSync(abs, 'utf8').split(/\r?\n/);
    lines.forEach((line, idx) => {
      const hit = scanLineForDisplayTakt(line, rel);
      if (hit) {
        violations.push({ ...hit, line: idx + 1 });
      }
    });
  }

  // Also ensure brand.json exists and has required fields
  const brandJsonPath = path.join(rootDir, 'src', 'brand', 'brand.json');
  if (!fs.existsSync(brandJsonPath)) {
    violations.push({ file: 'src/brand/brand.json', line: 1, text: 'Missing brand.json' });
  } else {
    const brand = JSON.parse(fs.readFileSync(brandJsonPath, 'utf8'));
    if (!brand.name || brand.name === 'TAKT') {
      violations.push({ file: 'src/brand/brand.json', line: 2, text: `Invalid brand.name: ${brand.name}` });
    }
    if (brand.internal?.appId !== 'id.my.ohternyatapedia.takt') {
      violations.push({ file: 'src/brand/brand.json', line: 1, text: 'Internal appId must remain id.my.ohternyatapedia.takt (K4)' });
    }
  }

  return violations;
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  const violations = runBrandCheck();
  if (violations.length > 0) {
    console.error(`[check-brand] FAIL: Found ${violations.length} display "TAKT" violation(s):`);
    for (const v of violations.slice(0, 50)) {
      console.error(`  - ${v.file}:${v.line}: ${v.text}`);
    }
    process.exit(1);
  }
  console.log('[check-brand] PASS: Zero display "TAKT" strings outside internal/historical allowlist.');
}
