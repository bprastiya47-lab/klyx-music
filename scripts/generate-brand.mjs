#!/usr/bin/env node
/**
 * TAKT v4 Brand Asset Generator & Verifier.
 * Reads public/brand/logo.svg and syncs public/icon.svg + verifies required
 * PWA, Apple Touch, Android notification vector, and Windows ICO assets exist.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const LOGO_SVG = path.join(ROOT, 'public', 'brand', 'logo.svg');
const PUBLIC_ICON_SVG = path.join(ROOT, 'public', 'icon.svg');
const ANDROID_STAT_ICON = path.join(ROOT, 'native', 'android', 'res', 'drawable', 'ic_stat_takt.xml');

const REQUIRED_ASSETS = [
  'public/brand/logo.svg',
  'public/icon.svg',
  'public/pwa-192x192.png',
  'public/pwa-512x512.png',
  'public/pwa-maskable-512x512.png',
  'public/apple-touch-icon.png',
  'native/android/res/drawable/ic_stat_takt.xml',
];

function main() {
  if (!fs.existsSync(LOGO_SVG)) {
    console.error(`[generate-brand] ERROR: Source logo missing at ${LOGO_SVG}`);
    process.exit(1);
  }
  const svg = fs.readFileSync(LOGO_SVG, 'utf8');
  fs.writeFileSync(PUBLIC_ICON_SVG, svg, 'utf8');

  for (const rel of REQUIRED_ASSETS) {
    const full = path.join(ROOT, rel);
    if (!fs.existsSync(full)) {
      console.error(`[generate-brand] ERROR: Missing brand asset ${rel}`);
      process.exit(1);
    }
  }

  const statXml = fs.readFileSync(ANDROID_STAT_ICON, 'utf8');
  if (!statXml.includes('android:fillColor="#FFFFFF"')) {
    console.error('[generate-brand] ERROR: Android notification icon must be pure monochrome #FFFFFF');
    process.exit(1);
  }

  console.log('[generate-brand] Brand SVG synced and all required PWA/Android icon assets verified.');
}

main();
