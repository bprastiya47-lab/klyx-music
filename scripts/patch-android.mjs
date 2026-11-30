#!/usr/bin/env node
/**
 * Idempotent Android project patcher for TAKT.
 * Copies native Java sources & ProGuard rules from native/android/ into the
 * generated Capacitor android/ project and patches build.gradle + AndroidManifest.xml.
 *
 * Exits with code 1 if any required anchor is missing (never silently skips).
 *
 * Usage:
 *   node scripts/patch-android.mjs          # apply patch to android/
 *   node scripts/patch-android.mjs --check  # verify native sources & idempotency logic
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const NATIVE_DIR = path.join(ROOT, 'native', 'android');
const ANDROID_DIR = path.join(ROOT, 'android');

const REQUIRED_PERMISSIONS = [
  'android.permission.RECORD_AUDIO',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
  'android.permission.WAKE_LOCK',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
];

const TAKT_GRADLE_MARKER = '// TAKT_PATCH_APPLIED_V1';
const TAKT_SIGNING_MARKER = '// TAKT_SIGNING_CONFIG_V1';
const TAKT_SERVICE_MARKER = 'android:name=".TaktAudioService"';

function fail(message) {
  console.error(`[patch-android] ERROR: ${message}`);
  process.exit(1);
}

function findFile(dir, targetName) {
  if (!fs.existsSync(dir)) return null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findFile(full, targetName);
      if (found) return found;
    } else if (entry.name === targetName) {
      return full;
    }
  }
  return null;
}

export function patchBuildGradleContent(content) {
  let next = content;

  if (!next.includes(TAKT_GRADLE_MARKER)) {
    const depAnchor = 'dependencies {';
    if (!next.includes(depAnchor)) {
      throw new Error(`Anchor "${depAnchor}" not found in android/app/build.gradle`);
    }
    next = next.replace(
      depAnchor,
      `${depAnchor}\n    ${TAKT_GRADLE_MARKER}\n    implementation "androidx.media:media:1.7.0"`
    );
  }

  if (!next.includes(TAKT_SIGNING_MARKER)) {
    const buildTypesAnchor = 'buildTypes {';
    if (!next.includes(buildTypesAnchor)) {
      throw new Error(`Anchor "${buildTypesAnchor}" not found in android/app/build.gradle`);
    }
    const signingBlock = `${TAKT_SIGNING_MARKER}
    signingConfigs {
        release {
            def ksPath = System.getenv("TAKT_KEYSTORE_PATH")
            if (ksPath != null && !ksPath.isEmpty()) {
                storeFile file(ksPath)
                storePassword System.getenv("TAKT_KEYSTORE_PASSWORD")
                keyAlias System.getenv("TAKT_KEY_ALIAS")
                keyPassword System.getenv("TAKT_KEY_PASSWORD")
            }
        }
    }
    ${buildTypesAnchor}`;
    next = next.replace(buildTypesAnchor, signingBlock);
  }

  if (!next.includes('signingConfig signingConfigs.release')) {
    const releaseAnchor = 'release {';
    const buildTypesIdx = next.indexOf('buildTypes {');
    const releaseIdx = buildTypesIdx >= 0 ? next.indexOf(releaseAnchor, buildTypesIdx) : -1;
    if (releaseIdx < 0) {
      throw new Error('Anchor "release {" inside "buildTypes {" not found in android/app/build.gradle');
    }
    const before = next.slice(0, releaseIdx + releaseAnchor.length);
    const after = next.slice(releaseIdx + releaseAnchor.length);
    next = `${before}\n            signingConfig signingConfigs.release\n            proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro', 'proguard-takt.pro'${after}`;
  }

  // Dynamic versionCode / versionName from env vars if provided (idempotent)
  if (!next.includes('TAKT_VERSION_CODE')) {
    const versionCodeRegex = /versionCode\s+\d+/;
    if (!versionCodeRegex.test(next)) {
      throw new Error('Anchor "versionCode <n>" not found in android/app/build.gradle');
    }
    next = next.replace(
      versionCodeRegex,
      'versionCode (System.getenv("TAKT_VERSION_CODE") ?: "1").toInteger()'
    );
  }

  if (!next.includes('TAKT_VERSION_NAME')) {
    const versionNameRegex = /versionName\s+"[^"]+"/;
    if (!versionNameRegex.test(next)) {
      throw new Error('Anchor "versionName \\"...\\"" not found in android/app/build.gradle');
    }
    next = next.replace(
      versionNameRegex,
      'versionName (System.getenv("TAKT_VERSION_NAME") ?: "1.0.0")'
    );
  }

  return next;
}

export function patchManifestContent(content) {
  let next = content;

  const missingPerms = REQUIRED_PERMISSIONS.filter((p) => !next.includes(p));
  if (missingPerms.length > 0) {
    const appOpenAnchor = '<application';
    if (!next.includes(appOpenAnchor)) {
      throw new Error(`Anchor "${appOpenAnchor}" not found in AndroidManifest.xml`);
    }
    const permLines = missingPerms
      .map((p) => `    <uses-permission android:name="${p}" />`)
      .join('\n');
    next = next.replace(appOpenAnchor, `${permLines}\n    ${appOpenAnchor}`);
  }

  if (!next.includes(TAKT_SERVICE_MARKER)) {
    const appCloseAnchor = '</application>';
    if (!next.includes(appCloseAnchor)) {
      throw new Error(`Anchor "${appCloseAnchor}" not found in AndroidManifest.xml`);
    }
    const serviceDecl =
      '        <service android:name=".TaktAudioService" android:enabled="true" android:exported="false" android:foregroundServiceType="mediaPlayback" />\n    ';
    next = next.replace(appCloseAnchor, `${serviceDecl}${appCloseAnchor}`);
  }

  return next;
}

function runCheck() {
  const requiredFiles = ['MainActivity.java', 'TaktAudioService.java', 'proguard-takt.pro'];
  for (const f of requiredFiles) {
    const p = path.join(NATIVE_DIR, f);
    if (!fs.existsSync(p)) {
      fail(`Missing native source file: ${p}`);
    }
  }

  // Self-test idempotency and hard-fail behavior on synthetic inputs
  const sampleGradle = `android {\n    defaultConfig {\n        versionCode 1\n        versionName "1.0"\n    }\n    buildTypes {\n        release {\n            minifyEnabled false\n        }\n    }\n}\ndependencies {\n    implementation "androidx.appcompat:appcompat:1.6.1"\n}\n`;
  const onceGradle = patchBuildGradleContent(sampleGradle);
  const twiceGradle = patchBuildGradleContent(onceGradle);
  if (onceGradle !== twiceGradle) {
    fail('patchBuildGradleContent is not idempotent');
  }

  const sampleManifest = `<manifest xmlns:android="http://schemas.android.com/apk/res/android">\n    <application android:label="TAKT">\n    </application>\n</manifest>\n`;
  const onceManifest = patchManifestContent(sampleManifest);
  const twiceManifest = patchManifestContent(onceManifest);
  if (onceManifest !== twiceManifest) {
    fail('patchManifestContent is not idempotent');
  }

  let gradleThrew = false;
  try {
    patchBuildGradleContent('android {}');
  } catch {
    gradleThrew = true;
  }
  if (!gradleThrew) {
    fail('patchBuildGradleContent did not fail hard on missing anchor');
  }

  let manifestThrew = false;
  try {
    patchManifestContent('<manifest></manifest>');
  } catch {
    manifestThrew = true;
  }
  if (!manifestThrew) {
    fail('patchManifestContent did not fail hard on missing anchor');
  }

  console.log('[patch-android] --check passed: native sources present, patchers idempotent and fail-fast.');
}

function runPatch() {
  if (!fs.existsSync(ANDROID_DIR)) {
    fail(`android/ directory not found at ${ANDROID_DIR}. Run "npx cap add android" first.`);
  }

  const appGradlePath = path.join(ANDROID_DIR, 'app', 'build.gradle');
  if (!fs.existsSync(appGradlePath)) {
    fail(`Missing ${appGradlePath}`);
  }

  const manifestPath = path.join(ANDROID_DIR, 'app', 'src', 'main', 'AndroidManifest.xml');
  if (!fs.existsSync(manifestPath)) {
    fail(`Missing ${manifestPath}`);
  }

  const javaRoot = path.join(ANDROID_DIR, 'app', 'src', 'main', 'java');
  const mainActPath = findFile(javaRoot, 'MainActivity.java');
  if (!mainActPath) {
    fail(`MainActivity.java not found under ${javaRoot}`);
  }

  const pkgDir = path.dirname(mainActPath);
  const mainActSrc = fs.readFileSync(mainActPath, 'utf8');
  const pkgMatch = mainActSrc.match(/package\s+([^;]+);/);
  if (!pkgMatch) {
    fail(`Could not parse package declaration from ${mainActPath}`);
  }
  const pkgName = pkgMatch[1].trim();

  // Copy Java sources with package substitution
  for (const javaFile of ['MainActivity.java', 'TaktAudioService.java']) {
    const srcPath = path.join(NATIVE_DIR, javaFile);
    const template = fs.readFileSync(srcPath, 'utf8');
    const rendered = template.replaceAll('__TAKT_PACKAGE__', pkgName);
    fs.writeFileSync(path.join(pkgDir, javaFile), rendered, 'utf8');
  }

  // Copy ProGuard rules
  fs.copyFileSync(
    path.join(NATIVE_DIR, 'proguard-takt.pro'),
    path.join(ANDROID_DIR, 'app', 'proguard-takt.pro')
  );

  // Patch build.gradle
  try {
    const gradleOrig = fs.readFileSync(appGradlePath, 'utf8');
    const gradlePatched = patchBuildGradleContent(gradleOrig);
    fs.writeFileSync(appGradlePath, gradlePatched, 'utf8');
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err));
  }

  // Patch AndroidManifest.xml
  try {
    const manifestOrig = fs.readFileSync(manifestPath, 'utf8');
    const manifestPatched = patchManifestContent(manifestOrig);
    fs.writeFileSync(manifestPath, manifestPatched, 'utf8');
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err));
  }

  console.log(`[patch-android] Successfully patched Android project (package=${pkgName}).`);
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  if (process.argv.includes('--check')) {
    runCheck();
  } else {
    runPatch();
  }
}
