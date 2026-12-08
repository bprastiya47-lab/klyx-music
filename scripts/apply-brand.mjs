#!/usr/bin/env node
/**
 * ReFourX One-Step Brand Synchronization Script.
 * Reads src/brand/brand.json and applies display brand fields to:
 * - capacitor.config.json (appName & theme background only; appId stays frozen)
 * - index.html (title, description, og:title, og:description, apple-mobile-web-app-title, theme-color)
 * - electron/error.html (title & heading)
 * - package.json (description, build.productName, win.legalTrademarks, nsis.artifactName; appId & nsis.guid stay frozen)
 * Optionally invokes generate-brand.mjs + generate-ico.mjs unless --no-assets is passed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function main() {
  const brandPath = path.join(ROOT, 'src', 'brand', 'brand.json');
  const brand = JSON.parse(fs.readFileSync(brandPath, 'utf8'));
  const name = brand.name;
  const fullName = brand.fullName || `${name} Music`;
  const tagline = brand.tagline || '';
  const description = brand.description || '';

  // 1. capacitor.config.json (keep appId & oauthRedirectUri intact for Google OAuth SHA-1 & Supabase)
  const capPath = path.join(ROOT, 'capacitor.config.json');
  if (fs.existsSync(capPath)) {
    const cap = JSON.parse(fs.readFileSync(capPath, 'utf8'));
    cap.appName = name;
    cap.android = { ...(cap.android || {}), backgroundColor: brand.colors.background };
    cap.ios = { ...(cap.ios || {}), backgroundColor: brand.colors.background };
    if (cap.plugins?.App && Array.isArray(cap.plugins.App.customUrlSchemes)) {
      const schemes = new Set(cap.plugins.App.customUrlSchemes);
      for (const s of brand.schemes?.acceptedSchemes || []) {
        schemes.add(s);
      }
      cap.plugins.App.customUrlSchemes = Array.from(schemes);
    }
    fs.writeFileSync(capPath, `${JSON.stringify(cap, null, 2)}\n`, 'utf8');
  }

  // 2. index.html
  const htmlPath = path.join(ROOT, 'index.html');
  if (fs.existsSync(htmlPath)) {
    let html = fs.readFileSync(htmlPath, 'utf8');
    html = html.replace(/<title>[^<]*<\/title>/, `<title>${name} — ${tagline}</title>`);
    html = html.replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/>/s,
      `<meta name="description" content="${description}" />`
    );
    html = html.replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/>/,
      `<meta property="og:title" content="${name} — ${tagline}" />`
    );
    html = html.replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/>/s,
      `<meta property="og:description" content="${description}" />`
    );
    html = html.replace(
      /<meta\s+name="apple-mobile-web-app-title"\s+content="[^"]*"\s*\/>/,
      `<meta name="apple-mobile-web-app-title" content="${name}" />`
    );
    html = html.replace(
      /<meta\s+name="theme-color"\s+content="[^"]*"\s*\/>/,
      `<meta name="theme-color" content="${brand.colors.background}" />`
    );
    fs.writeFileSync(htmlPath, html, 'utf8');
  }

  // 3. electron/error.html
  const errPath = path.join(ROOT, 'electron', 'error.html');
  if (fs.existsSync(errPath)) {
    let errHtml = fs.readFileSync(errPath, 'utf8');
    errHtml = errHtml.replace(/<title>[^<]*<\/title>/, `<title>${name} — Gagal Memulai Server Lokal</title>`);
    errHtml = errHtml.replace(/<h1>[^<]*<\/h1>/, `<h1>${name} tidak dapat memulai layanan lokal</h1>`);
    fs.writeFileSync(errPath, errHtml, 'utf8');
  }

  // 4. package.json display metadata (preserve internal appId & nsis.guid)
  const pkgPath = path.join(ROOT, 'package.json');
  if (fs.existsSync(pkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    pkg.description = `${name} — ${tagline}`;
    if (pkg.build) {
      pkg.build.productName = fullName;
      if (pkg.build.win) pkg.build.win.legalTrademarks = fullName;
      if (pkg.build.nsis) pkg.build.nsis.artifactName = `${name}-Setup-\${version}.\${ext}`;
    }
    fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
  }

  if (!process.argv.includes('--no-assets')) {
    execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'generate-brand.mjs')], { stdio: 'inherit' });
    execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'generate-ico.mjs')], { stdio: 'inherit' });
  }

  console.log(`[apply-brand] Applied brand "${name}" across config files.`);
}

main();
