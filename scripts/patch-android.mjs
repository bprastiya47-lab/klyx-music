#!/usr/bin/env node
/**
 * Idempotent Android project patcher for TAKT (Media3 + NewPipeExtractor).
 * Copies native Java sources, unit tests, notification icon, strings, & ProGuard rules
 * from native/android/ into the generated Capacitor android/ project and patches
 * root build.gradle, app/build.gradle, and AndroidManifest.xml.
 *
 * Exits with code 1 if any required anchor is missing (never silently skips).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const NATIVE_DIR = path.join(ROOT, 'native', 'android');
const ANDROID_DIR = path.join(ROOT, 'android');

const JAVA_SOURCES = [
  'MainActivity.java',
  'ErrorKind.java',
  'ResolveException.java',
  'PlaybackErrorPolicy.java',
  'AudioStreamSelector.java',
  'RadioFilter.java',
  'RadioExtender.java',
  'UriSecurityValidator.java',
  'TaktPlaybackStore.java',
  'TaktPlaybackService.java',
  'TaktPlayerPlugin.java',
  'TaktStreamResolver.java',
  'TaktVaultValidator.java',
  'TaktVaultPlugin.java',
  'TaktBoostMapper.java',
];

const JAVA_UNIT_TESTS = [
  'TaktNativeLogicTest.java',
];

const REQUIRED_PERMISSIONS = [
  'android.permission.INTERNET',
  'android.permission.CAMERA',
  'android.permission.RECORD_AUDIO',
  'android.permission.MODIFY_AUDIO_SETTINGS',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
  'android.permission.WAKE_LOCK',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
];

// Media3 1.4.1 targets compileSdk 34 (matching Capacitor 6 / AGP 8.2.1)
const MEDIA3_VERSION = '1.4.1';
const NEWPIPE_VERSION = 'v0.27.1';
const OKHTTP_VERSION = '4.12.0';
const DESUGAR_NIO_VERSION = '2.1.4';

const TAKT_GRADLE_MARKER = '// TAKT_MEDIA3_PATCH_V4';
const TAKT_DESUGAR_MARKER = '// TAKT_DESUGAR_V3';
const TAKT_SIGNING_MARKER = '// TAKT_SIGNING_CONFIG_V1';
const TAKT_JITPACK_MARKER = 'https://jitpack.io';
const TAKT_SERVICE_MARKER = 'android:name=".TaktPlaybackService"';
const TAKT_CHANNEL_STRING_MARKER = 'name="takt_channel_name"';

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

export function patchRootBuildGradleContent(content) {
  if (content.includes(TAKT_JITPACK_MARKER)) return content;
  const anchor = 'mavenCentral()';
  if (!content.includes(anchor)) {
    throw new Error(`Anchor "${anchor}" not found in android/build.gradle`);
  }
  return content.replaceAll(anchor, `${anchor}\n        maven { url "${TAKT_JITPACK_MARKER}" }`);
}

export function patchBuildGradleContent(content) {
  let next = content;

  if (!next.includes(TAKT_DESUGAR_MARKER)) {
    const androidAnchor = 'android {';
    if (!next.includes(androidAnchor)) {
      throw new Error(`Anchor "${androidAnchor}" not found in android/app/build.gradle`);
    }
    next = next.replace(
      androidAnchor,
      `${androidAnchor}
    ${TAKT_DESUGAR_MARKER}
    compileOptions {
        coreLibraryDesugaringEnabled true
        sourceCompatibility JavaVersion.VERSION_17
        targetCompatibility JavaVersion.VERSION_17
    }`
    );
  }

  if (!next.includes(TAKT_GRADLE_MARKER)) {
    const depAnchor = 'dependencies {';
    if (!next.includes(depAnchor)) {
      throw new Error(`Anchor "${depAnchor}" not found in android/app/build.gradle`);
    }
    next = next.replace(
      depAnchor,
      `${depAnchor}
    ${TAKT_GRADLE_MARKER}
    coreLibraryDesugaring "com.android.tools:desugar_jdk_libs_nio:${DESUGAR_NIO_VERSION}"
    implementation "androidx.media3:media3-exoplayer:${MEDIA3_VERSION}"
    implementation "androidx.media3:media3-session:${MEDIA3_VERSION}"
    implementation "androidx.media3:media3-datasource:${MEDIA3_VERSION}"
    implementation "androidx.media3:media3-database:${MEDIA3_VERSION}"
    implementation "com.squareup.okhttp3:okhttp:${OKHTTP_VERSION}"
    implementation "com.github.TeamNewPipe:NewPipeExtractor:${NEWPIPE_VERSION}"`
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

  if (!next.includes('TAKT_VERSION_CODE')) {
    const versionCodeRegex = /versionCode\s+\d+/;
    if (!versionCodeRegex.test(next)) {
      throw new Error('Anchor "versionCode <n>" not found in android/app/build.gradle');
    }
    next = next.replace(
      versionCodeRegex,
      'versionCode = (System.getenv("TAKT_VERSION_CODE") ?: "1").toInteger()'
    );
  }

  if (!next.includes('TAKT_VERSION_NAME')) {
    const versionNameRegex = /versionName\s+"[^"]+"/;
    if (!versionNameRegex.test(next)) {
      throw new Error('Anchor "versionName \\"...\\"" not found in android/app/build.gradle');
    }
    next = next.replace(
      versionNameRegex,
      'versionName = System.getenv("TAKT_VERSION_NAME") ?: "3.0.0"'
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

  // Satisfy Android Lint [PermissionImpliesUnsupportedChromeOsHardware]: CAMERA permission must declare optional hardware feature
  if (!next.includes('android.hardware.camera')) {
    const appOpenAnchor = '<application';
    if (!next.includes(appOpenAnchor)) {
      throw new Error(`Anchor "${appOpenAnchor}" not found in AndroidManifest.xml`);
    }
    next = next.replace(
      appOpenAnchor,
      `    <uses-feature android:name="android.hardware.camera" android:required="false" />\n    ${appOpenAnchor}`
    );
  }

  // Enforce hardened <application> attributes (allowBackup=false, no cleartext, networkSecurityConfig, dataExtractionRules)
  const appTagMatch = next.match(/<application\b[^>]*>/);
  if (!appTagMatch) {
    throw new Error('Anchor "<application ...>" not found in AndroidManifest.xml');
  }
  let appTag = appTagMatch[0];
  const enforceAttr = (tag, attr, val) => {
    const re = new RegExp(`${attr}="[^"]*"`);
    if (re.test(tag)) return tag.replace(re, `${attr}="${val}"`);
    return tag.replace(/>$/, `\n        ${attr}="${val}">`);
  };
  appTag = enforceAttr(appTag, 'android:allowBackup', 'false');
  appTag = enforceAttr(appTag, 'android:usesCleartextTraffic', 'false');
  appTag = enforceAttr(appTag, 'android:networkSecurityConfig', '@xml/network_security_config');
  appTag = enforceAttr(appTag, 'android:dataExtractionRules', '@xml/data_extraction_rules');
  next = next.replace(appTagMatch[0], appTag);

  if (!next.includes(TAKT_SERVICE_MARKER)) {
    const appCloseAnchor = '</application>';
    if (!next.includes(appCloseAnchor)) {
      throw new Error(`Anchor "${appCloseAnchor}" not found in AndroidManifest.xml`);
    }
    const serviceDecl = `        <service
            android:name=".TaktPlaybackService"
            android:enabled="true"
            android:exported="true"
            android:foregroundServiceType="mediaPlayback">
            <intent-filter>
                <action android:name="androidx.media3.session.MediaSessionService" />
                <action android:name="android.media.browse.MediaBrowserService" />
            </intent-filter>
        </service>
    `;
    next = next.replace(appCloseAnchor, `${serviceDecl}${appCloseAnchor}`);
  }

  // Inject custom scheme deep-links `takt://auth` (default), `klyx://auth` (K5),
  // and `com.klyx.music://auth/callback` (OAuth Web/Discord fallback) into MainActivity
  if (!next.includes('android:scheme="takt"') && next.includes('</activity>')) {
    const deepLinkFilter = `            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="takt" android:host="auth" />
                <data android:scheme="klyx" android:host="auth" />
                <data android:scheme="com.klyx.music" android:host="auth" android:pathPrefix="/callback" />
            </intent-filter>
        </activity>`;
    next = next.replace('</activity>', deepLinkFilter);
  } else {
    if (next.includes('android:scheme="takt"') && !next.includes('android:scheme="klyx"')) {
      next = next.replace(
        '<data android:scheme="takt" android:host="auth" />',
        '<data android:scheme="takt" android:host="auth" />\n                <data android:scheme="klyx" android:host="auth" />'
      );
    }
    if (next.includes('android:scheme="klyx"') && !next.includes('android:scheme="com.klyx.music"')) {
      next = next.replace(
        '<data android:scheme="klyx" android:host="auth" />',
        '<data android:scheme="klyx" android:host="auth" />\n                <data android:scheme="com.klyx.music" android:host="auth" android:pathPrefix="/callback" />'
      );
    }
  }

  return next;
}

export function patchStringsXmlContent(content) {
  let next = content;
  const closeAnchor = '</resources>';
  if (!next.includes(closeAnchor)) {
    throw new Error(`Anchor "${closeAnchor}" not found in strings.xml`);
  }
  // K3: Update display app_name & title_activity_main to KLYX (internal packageName stays intact)
  next = next.replace(
    /<string name="app_name">[^<]*<\/string>/g,
    '<string name="app_name">KLYX</string>'
  );
  next = next.replace(
    /<string name="title_activity_main">[^<]*<\/string>/g,
    '<string name="title_activity_main">KLYX</string>'
  );
  if (!next.includes(TAKT_CHANNEL_STRING_MARKER)) {
    next = next.replace(
      closeAnchor,
      `    <string name="takt_channel_name">Pemutar Musik KLYX</string>\n${closeAnchor}`
    );
  } else {
    next = next.replace(
      /<string name="takt_channel_name">[^<]*<\/string>/g,
      '<string name="takt_channel_name">Pemutar Musik KLYX</string>'
    );
  }
  if (!next.includes('name="takt_api_base"')) {
    const apiBase = (process.env.TAKT_API_BASE || 'https://takt-music.vercel.app').trim().replace(/\/+$/, '');
    next = next.replace(
      closeAnchor,
      `    <string name="takt_api_base">${apiBase}</string>\n${closeAnchor}`
    );
  }
  return next;
}

export function patchStylesXmlContent(content) {
  let next = content;
  const closeStyle = '</style>';
  if (!next.includes(closeStyle)) {
    throw new Error(`Anchor "${closeStyle}" not found in styles.xml`);
  }
  if (!next.includes('android:windowBackground')) {
    next = next.replace(
      closeStyle,
      `        <item name="android:windowBackground">#0B0F0C</item>\n        <item name="android:statusBarColor">#0B0F0C</item>\n        <item name="android:navigationBarColor">#0B0F0C</item>\n    ${closeStyle}`
    );
  } else {
    next = next.replace(
      /<item name="android:windowBackground">[^<]*<\/item>/g,
      '<item name="android:windowBackground">#0B0F0C</item>'
    );
  }
  return next;
}

function runCheck() {
  for (const f of [...JAVA_SOURCES, 'proguard-takt.pro']) {
    const p = path.join(NATIVE_DIR, f);
    if (!fs.existsSync(p)) {
      fail(`Missing native source file: ${p}`);
    }
  }
  const mainActivitySource = fs.readFileSync(path.join(NATIVE_DIR, 'MainActivity.java'), 'utf8');
  if (!mainActivitySource.includes('registerPlugin(TaktVaultPlugin.class)')) {
    fail('MainActivity.java does not register TaktVaultPlugin');
  }
  for (const tf of JAVA_UNIT_TESTS) {
    const p = path.join(NATIVE_DIR, 'test', tf);
    if (!fs.existsSync(p)) {
      fail(`Missing native unit test file: ${p}`);
    }
  }
  for (const drawableFile of [
    'ic_stat_takt.xml',
    'ic_launcher_foreground.xml',
    'ic_launcher_background.xml',
    'ic_launcher_monochrome.xml',
  ]) {
    const iconPath = path.join(NATIVE_DIR, 'res', 'drawable', drawableFile);
    if (!fs.existsSync(iconPath)) {
      fail(`Missing Android drawable resource: ${iconPath}`);
    }
  }
  for (const xmlFile of ['network_security_config.xml', 'data_extraction_rules.xml']) {
    const xp = path.join(NATIVE_DIR, 'res', 'xml', xmlFile);
    if (!fs.existsSync(xp)) {
      fail(`Missing Android security XML resource: ${xp}`);
    }
  }

  const sampleRootGradle = `allprojects {\n    repositories {\n        google()\n        mavenCentral()\n    }\n}\n`;
  if (
    patchRootBuildGradleContent(sampleRootGradle) !==
    patchRootBuildGradleContent(patchRootBuildGradleContent(sampleRootGradle))
  ) {
    fail('patchRootBuildGradleContent is not idempotent');
  }

  const sampleGradle = `android {\n    defaultConfig {\n        versionCode 1\n        versionName "1.0"\n    }\n    buildTypes {\n        release {\n            minifyEnabled false\n        }\n    }\n}\ndependencies {\n    implementation "androidx.appcompat:appcompat:1.6.1"\n}\n`;
  const onceGradle = patchBuildGradleContent(sampleGradle);
  if (onceGradle !== patchBuildGradleContent(onceGradle)) {
    fail('patchBuildGradleContent is not idempotent');
  }

  const sampleManifest = `<manifest xmlns:android="http://schemas.android.com/apk/res/android">\n    <application android:label="TAKT">\n        <activity android:name=".MainActivity">\n        </activity>\n    </application>\n</manifest>\n`;
  const onceManifest = patchManifestContent(sampleManifest);
  if (onceManifest !== patchManifestContent(onceManifest)) {
    fail('patchManifestContent is not idempotent');
  }
  if (!onceManifest.includes('android:scheme="takt"') || !onceManifest.includes('android:scheme="klyx"')) {
    fail('patchManifestContent did not inject both takt://auth and klyx://auth deep link intent-filters');
  }
  if (!onceManifest.includes('android.permission.CAMERA')) {
    fail('patchManifestContent did not inject CAMERA permission for KLYX Cam');
  }
  if (!onceManifest.includes('android:name="android.hardware.camera" android:required="false"')) {
    fail('patchManifestContent did not inject optional camera uses-feature tag');
  }

  const sampleStrings = `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <string name="app_name">TAKT</string>\n</resources>\n`;
  const onceStrings = patchStringsXmlContent(sampleStrings);
  if (onceStrings !== patchStringsXmlContent(onceStrings)) {
    fail('patchStringsXmlContent is not idempotent');
  }
  if (!onceStrings.includes('<string name="app_name">KLYX</string>')) {
    fail('patchStringsXmlContent did not update app_name to KLYX');
  }

  const sampleStyles = `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <style name="AppTheme" parent="Theme.AppCompat.NoActionBar">\n    </style>\n</resources>\n`;
  const onceStyles = patchStylesXmlContent(sampleStyles);
  if (onceStyles !== patchStylesXmlContent(onceStyles)) {
    fail('patchStylesXmlContent is not idempotent');
  }

  for (const [name, fn, badInput] of [
    ['patchRootBuildGradleContent', patchRootBuildGradleContent, 'allprojects {}'],
    ['patchBuildGradleContent', patchBuildGradleContent, 'android {}'],
    ['patchManifestContent', patchManifestContent, '<manifest></manifest>'],
    ['patchStringsXmlContent', patchStringsXmlContent, '<xml></xml>'],
    ['patchStylesXmlContent', patchStylesXmlContent, '<resources></resources>'],
  ]) {
    let threw = false;
    try {
      fn(badInput);
    } catch {
      threw = true;
    }
    if (!threw) {
      fail(`${name} did not fail hard on missing anchor`);
    }
  }

  console.log('[patch-android] --check passed: Media3 v4 + NewPipeExtractor sources, icon, strings & tests present, patchers idempotent & fail-fast.');
}

function runPatch() {
  if (!fs.existsSync(ANDROID_DIR)) {
    fail(`android/ directory not found at ${ANDROID_DIR}. Run "npx cap add android" first.`);
  }

  const rootGradlePath = path.join(ANDROID_DIR, 'build.gradle');
  const appGradlePath = path.join(ANDROID_DIR, 'app', 'build.gradle');
  const manifestPath = path.join(ANDROID_DIR, 'app', 'src', 'main', 'AndroidManifest.xml');
  const stringsPath = path.join(ANDROID_DIR, 'app', 'src', 'main', 'res', 'values', 'strings.xml');
  for (const p of [rootGradlePath, appGradlePath, manifestPath, stringsPath]) {
    if (!fs.existsSync(p)) fail(`Missing ${p}`);
  }

  const javaRoot = path.join(ANDROID_DIR, 'app', 'src', 'main', 'java');
  const mainActPath = findFile(javaRoot, 'MainActivity.java');
  if (!mainActPath) fail(`MainActivity.java not found under ${javaRoot}`);

  const pkgDir = path.dirname(mainActPath);
  const mainActSrc = fs.readFileSync(mainActPath, 'utf8');
  const pkgMatch = mainActSrc.match(/package\s+([^;]+);/);
  if (!pkgMatch) fail(`Could not parse package declaration from ${mainActPath}`);
  const pkgName = pkgMatch[1].trim();

  for (const javaFile of JAVA_SOURCES) {
    const template = fs.readFileSync(path.join(NATIVE_DIR, javaFile), 'utf8');
    fs.writeFileSync(path.join(pkgDir, javaFile), template.replaceAll('__TAKT_PACKAGE__', pkgName), 'utf8');
  }

  // Copy unit tests to android/app/src/test/java/<pkg>/
  const testPkgDir = path.join(ANDROID_DIR, 'app', 'src', 'test', 'java', ...pkgName.split('.'));
  fs.mkdirSync(testPkgDir, { recursive: true });
  for (const testFile of JAVA_UNIT_TESTS) {
    const template = fs.readFileSync(path.join(NATIVE_DIR, 'test', testFile), 'utf8');
    fs.writeFileSync(path.join(testPkgDir, testFile), template.replaceAll('__TAKT_PACKAGE__', pkgName), 'utf8');
  }

  // Copy monochrome notification icon & KLYX adaptive launcher XMLs
  const drawableDstDir = path.join(ANDROID_DIR, 'app', 'src', 'main', 'res', 'drawable');
  fs.mkdirSync(drawableDstDir, { recursive: true });
  for (const drawableFile of [
    'ic_stat_takt.xml',
    'ic_launcher_foreground.xml',
    'ic_launcher_background.xml',
    'ic_launcher_monochrome.xml',
  ]) {
    fs.copyFileSync(
      path.join(NATIVE_DIR, 'res', 'drawable', drawableFile),
      path.join(drawableDstDir, drawableFile)
    );
  }

  const xmlDstDir = path.join(ANDROID_DIR, 'app', 'src', 'main', 'res', 'xml');
  fs.mkdirSync(xmlDstDir, { recursive: true });
  for (const xmlFile of ['network_security_config.xml', 'data_extraction_rules.xml']) {
    fs.copyFileSync(
      path.join(NATIVE_DIR, 'res', 'xml', xmlFile),
      path.join(xmlDstDir, xmlFile)
    );
  }

  fs.copyFileSync(
    path.join(NATIVE_DIR, 'proguard-takt.pro'),
    path.join(ANDROID_DIR, 'app', 'proguard-takt.pro')
  );

  try {
    fs.writeFileSync(
      rootGradlePath,
      patchRootBuildGradleContent(fs.readFileSync(rootGradlePath, 'utf8')),
      'utf8'
    );
    fs.writeFileSync(
      appGradlePath,
      patchBuildGradleContent(fs.readFileSync(appGradlePath, 'utf8')),
      'utf8'
    );
    fs.writeFileSync(
      manifestPath,
      patchManifestContent(fs.readFileSync(manifestPath, 'utf8')),
      'utf8'
    );
    fs.writeFileSync(
      stringsPath,
      patchStringsXmlContent(fs.readFileSync(stringsPath, 'utf8')),
      'utf8'
    );
    const stylesPath = path.join(ANDROID_DIR, 'app', 'src', 'main', 'res', 'values', 'styles.xml');
    if (fs.existsSync(stylesPath)) {
      fs.writeFileSync(
        stylesPath,
        patchStylesXmlContent(fs.readFileSync(stylesPath, 'utf8')),
        'utf8'
      );
    }
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err));
  }

  console.log(`[patch-android] Successfully patched Media3 v4 + NewPipeExtractor Android project (package=${pkgName}).`);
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
