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
  'OfflineCachePolicy.java',
  'OfflineStorageManager.java',
  'AudioDspBridge.java',
  'DeviceAudioMonitor.java',
  'TaktPlaybackStore.java',
  'TaktPlaybackService.java',
  'TaktPlayerPlugin.java',
  'TaktStreamResolver.java',
  'TaktVaultValidator.java',
  'TaktVaultPlugin.java',
  'TaktBoostMapper.java',
  'ReFourXVoiceService.java',
  'ReFourXMediaLibraryService.java',
  'ReFourXQuickTileService.java',
  'ReFourXFloatingIslandService.java',
  'ReFourXLockscreenLyricsActivity.java',
];

const JAVA_UNIT_TESTS = [
  'TaktNativeLogicTest.java',
];

const WIDGET_JAVA_SOURCES = [
  'ReFourXWidgetHelper.java',
  'ReFourXPlayerWidget.java',
  'ReFourXLyricsWidget.java',
  'ReFourXQuickMoodWidget.java',
];

const WIDGET_LAYOUT_FILES = [
  'widget_refourx_player.xml',
  'widget_refourx_lyrics.xml',
  'widget_refourx_quick_mood.xml',
];

const WIDGET_DRAWABLE_FILES = [
  'refourx_widget_bg_obsidian.xml',
  'refourx_widget_tile_bg.xml',
  'refourx_widget_mic_x_bg.xml',
  'refourx_widget_play_btn_bg.xml',
  'refourx_widget_ctrl_pill_bg.xml',
  'ic_widget_prev.xml',
  'ic_widget_play.xml',
  'ic_widget_pause.xml',
  'ic_widget_play_dark.xml',
  'ic_widget_pause_dark.xml',
  'ic_widget_next.xml',
  'ic_widget_mic_x.xml',
  'ic_widget_heart.xml',
  'ic_widget_mood_chill.xml',
  'ic_widget_mood_focus.xml',
];

const WIDGET_XML_FILES = [
  'widget_refourx_player_info.xml',
  'widget_refourx_lyrics_info.xml',
  'widget_refourx_quick_mood_info.xml',
];

const EXTRA_XML_FILES = [
  'shortcuts.xml',
  'automotive_app_desc.xml',
];

const ANDROID_MIPMAP_BUCKETS = [
  'mipmap-mdpi',
  'mipmap-hdpi',
  'mipmap-xhdpi',
  'mipmap-xxhdpi',
  'mipmap-xxxhdpi',
];

const REQUIRED_PERMISSIONS = [
  'android.permission.INTERNET',
  'android.permission.CAMERA',
  'android.permission.RECORD_AUDIO',
  'android.permission.MODIFY_AUDIO_SETTINGS',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
  'android.permission.FOREGROUND_SERVICE_MICROPHONE',
  'android.permission.BLUETOOTH_CONNECT',
  'android.permission.WAKE_LOCK',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
  'android.permission.SYSTEM_ALERT_WINDOW',
  'android.permission.USE_FULL_SCREEN_INTENT',
];

// Media3 1.4.1 targets compileSdk 34 (matching Capacitor 6 / AGP 8.2.1)
const MEDIA3_VERSION = '1.4.1';
const NEWPIPE_VERSION = 'v0.27.1';
const OKHTTP_VERSION = '4.12.0';
const DESUGAR_NIO_VERSION = '2.1.4';
const CREDENTIALS_VERSION = '1.3.0';
const GOOGLEID_VERSION = '1.1.1';

const TAKT_GRADLE_MARKER = '// TAKT_MEDIA3_PATCH_V4';
const TAKT_DESUGAR_MARKER = '// TAKT_DESUGAR_V3';
const TAKT_SIGNING_MARKER = '// TAKT_SIGNING_CONFIG_V1';
const TAKT_ABI_SPLITS_MARKER = '// TAKT_ABI_SPLITS_V1';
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
    }
    lint {
        checkReleaseBuilds true
        abortOnError true
        checkDependencies false
        disable 'InvalidPackage'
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
    implementation "com.github.TeamNewPipe:NewPipeExtractor:${NEWPIPE_VERSION}"
    implementation "androidx.credentials:credentials:${CREDENTIALS_VERSION}"
    implementation "androidx.credentials:credentials-play-services-auth:${CREDENTIALS_VERSION}"
    implementation "com.google.android.libraries.identity.googleid:googleid:${GOOGLEID_VERSION}"`
    );
  }

  if (!next.includes(TAKT_ABI_SPLITS_MARKER)) {
    const buildTypesAnchor = 'buildTypes {';
    if (!next.includes(buildTypesAnchor)) {
      throw new Error(`Anchor "${buildTypesAnchor}" not found in android/app/build.gradle`);
    }
    const abiSplitsBlock = `${TAKT_ABI_SPLITS_MARKER}
    splits {
        abi {
            enable true
            reset()
            include "arm64-v8a", "armeabi-v7a"
            universalApk true
        }
    }
    ${buildTypesAnchor}`;
    next = next.replace(buildTypesAnchor, abiSplitsBlock);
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

  // Ensure xmlns:tools is declared on <manifest> so tools:targetApi passes Android lintRelease
  const manifestTagMatch = next.match(/<manifest\b[^>]*>/);
  if (manifestTagMatch && !manifestTagMatch[0].includes('xmlns:tools=')) {
    const patchedManifestTag = manifestTagMatch[0].replace(
      />$/,
      '\n    xmlns:tools="http://schemas.android.com/tools">'
    );
    next = next.replace(manifestTagMatch[0], patchedManifestTag);
  }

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

  // Android 11+ (API 30–35) package visibility: REQUIRED so SpeechRecognizer.isRecognitionAvailable(),
  // createSpeechRecognizer(), and TextToSpeech can bind to Google/system RecognitionService & TTS in
  // both foreground and background/screen-off standby ("Halo Leo" / "Hello Leo").
  if (!next.includes('android.speech.RecognitionService')) {
    const appOpenAnchor = '<application';
    if (!next.includes(appOpenAnchor)) {
      throw new Error(`Anchor "${appOpenAnchor}" not found in AndroidManifest.xml`);
    }
    const queriesBlock = `    <queries>
        <intent>
            <action android:name="android.speech.RecognitionService" />
        </intent>
        <intent>
            <action android:name="android.intent.action.TTS_SERVICE" />
        </intent>
    </queries>\n    ${appOpenAnchor}`;
    next = next.replace(appOpenAnchor, queriesBlock);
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
  appTag = enforceAttr(appTag, 'android:icon', '@mipmap/ic_launcher');
  appTag = enforceAttr(appTag, 'android:roundIcon', '@mipmap/ic_launcher_round');
  appTag = enforceAttr(appTag, 'android:allowBackup', 'false');
  appTag = enforceAttr(appTag, 'android:usesCleartextTraffic', 'false');
  appTag = enforceAttr(appTag, 'android:networkSecurityConfig', '@xml/network_security_config');
  appTag = enforceAttr(appTag, 'android:dataExtractionRules', '@xml/data_extraction_rules');
  appTag = enforceAttr(appTag, 'tools:targetApi', 's');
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

  // Register native screen-off Voice Assistant X Foreground Microphone Service (Android 14+ compliant)
  if (!next.includes('android:name=".ReFourXVoiceService"')) {
    const appCloseAnchor = '</application>';
    if (!next.includes(appCloseAnchor)) {
      throw new Error(`Anchor "${appCloseAnchor}" not found in AndroidManifest.xml`);
    }
    const voiceServiceDecl = `        <service
            android:name=".ReFourXVoiceService"
            android:enabled="true"
            android:exported="false"
            android:foregroundServiceType="microphone" />
    `;
    next = next.replace(appCloseAnchor, `${voiceServiceDecl}${appCloseAnchor}`);
  }

  // Register Android Auto MediaLibraryService + Automotive descriptor metadata
  if (!next.includes('com.google.android.gms.car.application')) {
    const appCloseAnchor = '</application>';
    if (!next.includes(appCloseAnchor)) {
      throw new Error(`Anchor "${appCloseAnchor}" not found in AndroidManifest.xml`);
    }
    const autoMeta = `        <meta-data
            android:name="com.google.android.gms.car.application"
            android:resource="@xml/automotive_app_desc" />
    `;
    next = next.replace(appCloseAnchor, `${autoMeta}${appCloseAnchor}`);
  }

  if (!next.includes('android:name=".ReFourXMediaLibraryService"')) {
    const appCloseAnchor = '</application>';
    if (!next.includes(appCloseAnchor)) {
      throw new Error(`Anchor "${appCloseAnchor}" not found in AndroidManifest.xml`);
    }
    const autoServiceDecl = `        <service
            android:name=".ReFourXMediaLibraryService"
            android:enabled="true"
            android:exported="true"
            android:foregroundServiceType="mediaPlayback">
            <intent-filter>
                <action android:name="androidx.media3.session.MediaLibraryService" />
                <action android:name="android.media.browse.MediaBrowserService" />
            </intent-filter>
        </service>
    `;
    next = next.replace(appCloseAnchor, `${autoServiceDecl}${appCloseAnchor}`);
  }

  // Register Quick Settings Tile Service (Play/Pause shade tile)
  if (!next.includes('android:name=".ReFourXQuickTileService"')) {
    const appCloseAnchor = '</application>';
    if (!next.includes(appCloseAnchor)) {
      throw new Error(`Anchor "${appCloseAnchor}" not found in AndroidManifest.xml`);
    }
    const tileServiceDecl = `        <service
            android:name=".ReFourXQuickTileService"
            android:enabled="true"
            android:exported="true"
            android:icon="@drawable/ic_stat_takt"
            android:label="ReFourX"
            android:permission="android.permission.BIND_QUICK_SETTINGS_TILE"
            tools:targetApi="n">
            <intent-filter>
                <action android:name="android.service.quicksettings.action.QS_TILE" />
            </intent-filter>
        </service>
    `;
    next = next.replace(appCloseAnchor, `${tileServiceDecl}${appCloseAnchor}`);
  }

  // Register Opt-in Floating Dynamic Island Overlay Service
  if (!next.includes('android:name=".ReFourXFloatingIslandService"')) {
    const appCloseAnchor = '</application>';
    if (!next.includes(appCloseAnchor)) {
      throw new Error(`Anchor "${appCloseAnchor}" not found in AndroidManifest.xml`);
    }
    const islandServiceDecl = `        <service
            android:name=".ReFourXFloatingIslandService"
            android:enabled="true"
            android:exported="false" />
    `;
    next = next.replace(appCloseAnchor, `${islandServiceDecl}${appCloseAnchor}`);
  }

  // Register Opt-in Lockscreen Synced Lyrics Activity (Android 8.1+ showWhenLocked)
  if (!next.includes('android:name=".ReFourXLockscreenLyricsActivity"')) {
    const appCloseAnchor = '</application>';
    if (!next.includes(appCloseAnchor)) {
      throw new Error(`Anchor "${appCloseAnchor}" not found in AndroidManifest.xml`);
    }
    const lockscreenLyricsActivityDecl = `        <activity
            android:name=".ReFourXLockscreenLyricsActivity"
            android:exported="false"
            android:excludeFromRecents="true"
            android:launchMode="singleTop"
            android:showWhenLocked="true"
            tools:targetApi="o_mr1"
            android:theme="@android:style/Theme.DeviceDefault.NoActionBar" />
    `;
    next = next.replace(appCloseAnchor, `${lockscreenLyricsActivityDecl}${appCloseAnchor}`);
  } else if (!next.includes('tools:targetApi="o_mr1"')) {
    next = next.replace(
      'android:showWhenLocked="true"',
      'android:showWhenLocked="true"\n            tools:targetApi="o_mr1"'
    );
  }

  // Register 3 ReFourX Home-Screen AppWidgetProviders (strictly event-driven, updatePeriodMillis=0)
  if (!next.includes('android:name=".widgets.ReFourXPlayerWidget"')) {
    const appCloseAnchor = '</application>';
    if (!next.includes(appCloseAnchor)) {
      throw new Error(`Anchor "${appCloseAnchor}" not found in AndroidManifest.xml`);
    }
    const widgetReceivers = `        <receiver
            android:name=".widgets.ReFourXPlayerWidget"
            android:exported="true"
            android:label="ReFourX Pemutar + Mic Leo">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
                <action android:name="id.my.ohternyatapedia.takt.WIDGET_TRANSPORT" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/widget_refourx_player_info" />
        </receiver>
        <receiver
            android:name=".widgets.ReFourXLyricsWidget"
            android:exported="true"
            android:label="ReFourX Lirik &amp; Aura Live">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/widget_refourx_lyrics_info" />
        </receiver>
        <receiver
            android:name=".widgets.ReFourXQuickMoodWidget"
            android:exported="true"
            android:label="ReFourX Quick Mood &amp; Leo">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/widget_refourx_quick_mood_info" />
        </receiver>
    `;
    next = next.replace(appCloseAnchor, `${widgetReceivers}${appCloseAnchor}`);
  }

  // Inject custom scheme deep-links `takt://auth` (default), `klyx://auth` (K5),
  // `refourx://auth`, `refourx://widget`, and `com.klyx.music://auth/callback` into MainActivity
  if (!next.includes('android:scheme="takt"') && next.includes('</activity>')) {
    const deepLinkFilter = `            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="takt" android:host="auth" />
                <data android:scheme="klyx" android:host="auth" />
                <data android:scheme="refourx" android:host="auth" />
                <data android:scheme="com.klyx.music" android:host="auth" android:pathPrefix="/callback" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="refourx" android:host="widget" />
                <data android:scheme="klyx" android:host="widget" />
                <data android:scheme="takt" android:host="widget" />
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
    if (next.includes('android:scheme="klyx"') && !next.includes('android:scheme="refourx" android:host="auth"')) {
      next = next.replace(
        '<data android:scheme="klyx" android:host="auth" />',
        '<data android:scheme="klyx" android:host="auth" />\n                <data android:scheme="refourx" android:host="auth" />'
      );
    }
    if (next.includes('android:scheme="klyx"') && !next.includes('android:scheme="com.klyx.music"')) {
      next = next.replace(
        '<data android:scheme="klyx" android:host="auth" />',
        '<data android:scheme="klyx" android:host="auth" />\n                <data android:scheme="com.klyx.music" android:host="auth" android:pathPrefix="/callback" />'
      );
    }
    if (!next.includes('android:host="widget"') && next.includes('</activity>')) {
      next = next.replace(
        '</activity>',
        `            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="refourx" android:host="widget" />
                <data android:scheme="klyx" android:host="widget" />
                <data android:scheme="takt" android:host="widget" />
            </intent-filter>
        </activity>`
      );
    }
  }

  // Enable Picture-in-Picture (PiP) support on MainActivity
  const mainActivityTagMatch = next.match(/<activity\b[^>]*android:name="[^"]*MainActivity"[^>]*>/);
  if (mainActivityTagMatch) {
    let actTag = mainActivityTagMatch[0];
    actTag = enforceAttr(actTag, 'android:supportsPictureInPicture', 'true');
    actTag = enforceAttr(actTag, 'tools:targetApi', 'n');
    next = next.replace(mainActivityTagMatch[0], actTag);
  }

  // Register Android App Shortcuts & safe audio/* ACTION_VIEW / ACTION_SEND intent-filters on MainActivity
  if (!next.includes('android.app.shortcuts') && next.includes('</activity>')) {
    next = next.replace(
      '</activity>',
      `            <meta-data
                android:name="android.app.shortcuts"
                android:resource="@xml/shortcuts" />
        </activity>`
    );
  }
  if (!next.includes('android:mimeType="audio/*"') && next.includes('</activity>')) {
    next = next.replace(
      '</activity>',
      `            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:scheme="content" />
                <data android:scheme="file" />
                <data android:mimeType="audio/*" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.SEND" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="audio/*" />
            </intent-filter>
        </activity>`
    );
  }

  return next;
}

export function patchStringsXmlContent(content) {
  let next = content;
  const closeAnchor = '</resources>';
  if (!next.includes(closeAnchor)) {
    throw new Error(`Anchor "${closeAnchor}" not found in strings.xml`);
  }
  // Display app_name & title_activity_main updated to ReFourX (internal packageName stays intact)
  next = next.replace(
    /<string name="app_name">[^<]*<\/string>/g,
    '<string name="app_name">ReFourX</string>'
  );
  next = next.replace(
    /<string name="title_activity_main">[^<]*<\/string>/g,
    '<string name="title_activity_main">ReFourX</string>'
  );
  if (!next.includes(TAKT_CHANNEL_STRING_MARKER)) {
    next = next.replace(
      closeAnchor,
      `    <string name="takt_channel_name">Pemutar Musik ReFourX</string>\n${closeAnchor}`
    );
  } else {
    next = next.replace(
      /<string name="takt_channel_name">[^<]*<\/string>/g,
      '<string name="takt_channel_name">Pemutar Musik ReFourX</string>'
    );
  }
  const widgetStrings = [
    ['widget_refourx_player_desc', 'Kontrol pemutar ReFourX dengan tombol pintas Mic Leo'],
    ['widget_refourx_lyrics_desc', 'Lirik sinkron real-time dan aura warna album ReFourX'],
    ['widget_refourx_quick_mood_desc', 'Akses cepat Lagu Favorit, Mix Santai, Mode Fokus, dan Asisten Leo'],
    ['shortcut_search_short', 'Cari Lagu'],
    ['shortcut_search_long', 'Cari Lagu di ReFourX'],
    ['shortcut_offline_short', 'Offline Deck'],
    ['shortcut_offline_long', 'Buka Koleksi Offline'],
    ['shortcut_voice_short', 'Halo Leo'],
    ['shortcut_voice_long', 'Panggil Asisten Suara Leo'],
  ];
  for (const [key, val] of widgetStrings) {
    if (!next.includes(`name="${key}"`)) {
      next = next.replace(closeAnchor, `    <string name="${key}">${val}</string>\n${closeAnchor}`);
    }
  }
  const apiBase = (process.env.REFOURX_API_BASE || process.env.TAKT_API_BASE || 'https://refourx.vercel.app')
    .trim()
    .replace(/\/+$/, '');
  if (!next.includes('name="takt_api_base"')) {
    next = next.replace(
      closeAnchor,
      `    <string name="takt_api_base">${apiBase}</string>\n${closeAnchor}`
    );
  } else {
    next = next.replace(
      /<string name="takt_api_base">[^<]*<\/string>/g,
      `<string name="takt_api_base">${apiBase}</string>`
    );
  }
  return next;
}

export function buildAdaptiveLauncherIconXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />
</adaptive-icon>
`;
}

export function buildAndroid12SplashStylesXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme.NoActionBar" parent="Theme.AppCompat.NoActionBar">
        <item name="windowActionBar">false</item>
        <item name="windowNoTitle">true</item>
        <item name="android:windowBackground">#0B0F0C</item>
        <item name="android:colorBackground">#0B0F0C</item>
        <item name="android:statusBarColor">#0B0F0C</item>
        <item name="android:navigationBarColor">#0B0F0C</item>
    </style>

    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">
        <item name="android:windowBackground">#0B0F0C</item>
        <item name="windowSplashScreenBackground">#0B0F0C</item>
        <item name="windowSplashScreenAnimatedIcon">@drawable/ic_launcher_foreground</item>
        <item name="windowSplashScreenIconBackgroundColor">#0B0F0C</item>
        <item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>
        <item name="android:windowSplashScreenBackground">#0B0F0C</item>
        <item name="android:windowSplashScreenAnimatedIcon">@drawable/ic_launcher_foreground</item>
        <item name="android:windowSplashScreenIconBackgroundColor">#0B0F0C</item>
        <item name="android:statusBarColor">#0B0F0C</item>
        <item name="android:navigationBarColor">#0B0F0C</item>
    </style>
</resources>
`;
}

export function removeDefaultCapacitorLauncherResources(resDir) {
  if (!fs.existsSync(resDir)) return 0;
  let removed = 0;
  // Critical: Capacitor's default drawable-v24/ic_launcher_foreground.xml (Android robot!)
  // overrides drawable/ic_launcher_foreground.xml on API 24+ unless purged or replaced.
  for (const staleRel of [
    path.join('drawable-v24', 'ic_launcher_foreground.xml'),
    path.join('drawable-v24', 'ic_launcher_background.xml'),
  ]) {
    const full = path.join(resDir, staleRel);
    if (fs.existsSync(full)) {
      fs.unlinkSync(full);
      removed += 1;
    }
  }
  for (const entry of fs.readdirSync(resDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith('mipmap-')) {
      for (const fgFile of [
        'ic_launcher_foreground.png',
        'ic_launcher_foreground.webp',
        'ic_launcher_background.png',
        'ic_launcher_background.webp',
      ]) {
        const full = path.join(resDir, entry.name, fgFile);
        if (fs.existsSync(full)) {
          fs.unlinkSync(full);
          removed += 1;
        }
      }
    } else if (entry.name.startsWith('drawable')) {
      for (const staleIcon of ['ic_launcher_foreground.png', 'ic_launcher_foreground.webp']) {
        const full = path.join(resDir, entry.name, staleIcon);
        if (fs.existsSync(full)) {
          fs.unlinkSync(full);
          removed += 1;
        }
      }
    }
  }
  return removed;
}

export function removeDefaultCapacitorSplashPngs(resDir) {
  if (!fs.existsSync(resDir)) return 0;
  let removed = 0;
  for (const entry of fs.readdirSync(resDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith('drawable')) continue;
    const splashPng = path.join(resDir, entry.name, 'splash.png');
    if (fs.existsSync(splashPng)) {
      fs.unlinkSync(splashPng);
      removed += 1;
    }
  }
  return removed;
}

export function patchStylesXmlContent(content) {
  let next = content;
  const closeStyle = '</style>';
  if (!next.includes(closeStyle)) {
    throw new Error(`Anchor "${closeStyle}" not found in styles.xml`);
  }

  // 1. Ensure AppTheme uses matte obsidian #0B0F0C window, status bar, and navigation bar
  const appThemeRegex = /(<style\s+name="AppTheme"[^>]*>)([\s\S]*?)(<\/style>)/;
  if (appThemeRegex.test(next)) {
    next = next.replace(appThemeRegex, (_full, openTag, body, endTag) => {
      let updatedBody = body;
      if (!updatedBody.includes('android:windowBackground')) {
        updatedBody = `${updatedBody.replace(/\s*$/, '')}\n        <item name="android:windowBackground">#0B0F0C</item>`;
      } else {
        updatedBody = updatedBody.replace(
          /<item name="android:windowBackground">[^<]*<\/item>/g,
          '<item name="android:windowBackground">#0B0F0C</item>'
        );
      }
      if (!updatedBody.includes('android:statusBarColor')) {
        updatedBody = `${updatedBody.replace(/\s*$/, '')}\n        <item name="android:statusBarColor">#0B0F0C</item>`;
      } else {
        updatedBody = updatedBody.replace(
          /<item name="android:statusBarColor">[^<]*<\/item>/g,
          '<item name="android:statusBarColor">#0B0F0C</item>'
        );
      }
      if (!updatedBody.includes('android:navigationBarColor')) {
        updatedBody = `${updatedBody.replace(/\s*$/, '')}\n        <item name="android:navigationBarColor">#0B0F0C</item>`;
      } else {
        updatedBody = updatedBody.replace(
          /<item name="android:navigationBarColor">[^<]*<\/item>/g,
          '<item name="android:navigationBarColor">#0B0F0C</item>'
        );
      }
      return `${openTag}${updatedBody.replace(/\s*$/, '')}\n    ${endTag}`;
    });
  } else if (!next.includes('android:windowBackground')) {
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

  // 1b. Patch AppTheme.NoActionBar (BridgeActivity switches to this in onCreate!) to matte obsidian #0B0F0C
  const noActionBarRegex = /(<style\s+name="AppTheme\.NoActionBar"[^>]*>)([\s\S]*?)(<\/style>)/;
  if (noActionBarRegex.test(next)) {
    next = next.replace(noActionBarRegex, (_full, openTag, body, endTag) => {
      const darkOpen = openTag.replace(
        /parent="[^"]*"/,
        'parent="Theme.AppCompat.NoActionBar"'
      );
      let updatedBody = body;
      for (const [attr, val] of [
        ['android:windowBackground', '#0B0F0C'],
        ['android:colorBackground', '#0B0F0C'],
        ['android:statusBarColor', '#0B0F0C'],
        ['android:navigationBarColor', '#0B0F0C'],
      ]) {
        const re = new RegExp(`<item name="${attr}">[^<]*<\\/item>`, 'g');
        if (re.test(updatedBody)) {
          updatedBody = updatedBody.replace(re, `<item name="${attr}">${val}</item>`);
        } else {
          updatedBody = `${updatedBody.replace(/\s*$/, '')}\n        <item name="${attr}">${val}</item>`;
        }
      }
      return `${darkOpen}${updatedBody.replace(/\s*$/, '')}\n    ${endTag}`;
    });
  }

  // 2. Ensure AppTheme.NoActionBarLaunch points android:background to @drawable/splash on #0B0F0C
  const launchThemeRegex =
    /(<style\s+name="AppTheme\.NoActionBarLaunch"[^>]*>)([\s\S]*?)(<\/style>)/;
  if (launchThemeRegex.test(next)) {
    next = next.replace(launchThemeRegex, (_full, openTag, body, endTag) => {
      let updatedBody = body;
      if (updatedBody.includes('android:background')) {
        updatedBody = updatedBody.replace(
          /<item name="android:background">[^<]*<\/item>/g,
          '<item name="android:background">@drawable/splash</item>'
        );
      } else {
        updatedBody = `${updatedBody.replace(/\s*$/, '')}\n        <item name="android:background">@drawable/splash</item>`;
      }
      if (updatedBody.includes('android:windowBackground')) {
        updatedBody = updatedBody.replace(
          /<item name="android:windowBackground">[^<]*<\/item>/g,
          '<item name="android:windowBackground">#0B0F0C</item>'
        );
      } else {
        updatedBody = `${updatedBody.replace(/\s*$/, '')}\n        <item name="android:windowBackground">#0B0F0C</item>`;
      }
      const splashCompatItems = [
        ['windowSplashScreenBackground', '#0B0F0C'],
        ['windowSplashScreenAnimatedIcon', '@drawable/ic_launcher_foreground'],
        ['windowSplashScreenIconBackgroundColor', '#0B0F0C'],
        ['postSplashScreenTheme', '@style/AppTheme.NoActionBar'],
      ];
      for (const [attr, val] of splashCompatItems) {
        const re = new RegExp(`<item name="${attr}">[^<]*<\\/item>`, 'g');
        if (re.test(updatedBody)) {
          updatedBody = updatedBody.replace(re, `<item name="${attr}">${val}</item>`);
        } else {
          updatedBody = `${updatedBody.replace(/\s*$/, '')}\n        <item name="${attr}">${val}</item>`;
        }
      }
      return `${openTag}${updatedBody.replace(/\s*$/, '')}\n    ${endTag}`;
    });
  } else if (next.includes('</resources>')) {
    next = next.replace(
      '</resources>',
      `    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">\n        <item name="android:background">@drawable/splash</item>\n        <item name="android:windowBackground">#0B0F0C</item>\n    </style>\n</resources>`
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
  for (const wf of WIDGET_JAVA_SOURCES) {
    const p = path.join(NATIVE_DIR, 'widgets', wf);
    if (!fs.existsSync(p)) {
      fail(`Missing Android widget source file: ${p}`);
    }
  }
  for (const lf of WIDGET_LAYOUT_FILES) {
    const p = path.join(NATIVE_DIR, 'res', 'layout', lf);
    if (!fs.existsSync(p)) {
      fail(`Missing Android widget layout resource: ${p}`);
    }
  }
  for (const drawableFile of [
    'ic_stat_takt.xml',
    'ic_launcher_foreground.xml',
    'ic_launcher_background.xml',
    'ic_launcher_monochrome.xml',
    'splash.xml',
    ...WIDGET_DRAWABLE_FILES,
  ]) {
    const iconPath = path.join(NATIVE_DIR, 'res', 'drawable', drawableFile);
    if (!fs.existsSync(iconPath)) {
      fail(`Missing Android drawable resource: ${iconPath}`);
    }
  }
  const splashXmlContent = fs.readFileSync(
    path.join(NATIVE_DIR, 'res', 'drawable', 'splash.xml'),
    'utf8'
  );
  if (
    !splashXmlContent.includes('#0B0F0C') ||
    !splashXmlContent.includes('@drawable/ic_launcher_foreground') ||
    !splashXmlContent.includes('160dp')
  ) {
    fail('native/android/res/drawable/splash.xml must define #0B0F0C background and 160dp @drawable/ic_launcher_foreground');
  }
  for (const xmlFile of [
    'network_security_config.xml',
    'data_extraction_rules.xml',
    ...WIDGET_XML_FILES,
    ...EXTRA_XML_FILES,
  ]) {
    const xp = path.join(NATIVE_DIR, 'res', 'xml', xmlFile);
    if (!fs.existsSync(xp)) {
      fail(`Missing Android XML resource: ${xp}`);
    }
  }
  for (const bucket of ANDROID_MIPMAP_BUCKETS) {
    for (const pngFile of ['ic_launcher.png', 'ic_launcher_round.png']) {
      const mp = path.join(NATIVE_DIR, 'res', bucket, pngFile);
      if (!fs.existsSync(mp)) {
        fail(`Missing Android mipmap launcher icon: ${mp}. Run "npm run build:brand" first.`);
      }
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
  for (const dep of [
    `androidx.credentials:credentials:${CREDENTIALS_VERSION}`,
    `androidx.credentials:credentials-play-services-auth:${CREDENTIALS_VERSION}`,
    `com.google.android.libraries.identity.googleid:googleid:${GOOGLEID_VERSION}`,
  ]) {
    if (!onceGradle.includes(dep)) {
      fail(`patchBuildGradleContent did not inject native Google Sign-In dependency: ${dep}`);
    }
  }
  if (!onceGradle.includes('include "arm64-v8a", "armeabi-v7a"') || !onceGradle.includes('universalApk true')) {
    fail('patchBuildGradleContent did not inject ABI split APK configuration');
  }

  const sampleManifest = `<manifest xmlns:android="http://schemas.android.com/apk/res/android">\n    <application android:label="TAKT">\n        <activity android:name=".MainActivity">\n        </activity>\n    </application>\n</manifest>\n`;
  const onceManifest = patchManifestContent(sampleManifest);
  if (onceManifest !== patchManifestContent(onceManifest)) {
    fail('patchManifestContent is not idempotent');
  }
  if (
    !onceManifest.includes('android:scheme="takt"') ||
    !onceManifest.includes('android:scheme="klyx"') ||
    !onceManifest.includes('android:scheme="refourx" android:host="widget"')
  ) {
    fail('patchManifestContent did not inject takt://auth, klyx://auth, and refourx://widget deep links');
  }
  if (
    !onceManifest.includes('.widgets.ReFourXPlayerWidget') ||
    !onceManifest.includes('.widgets.ReFourXLyricsWidget') ||
    !onceManifest.includes('.widgets.ReFourXQuickMoodWidget')
  ) {
    fail('patchManifestContent did not register all 3 ReFourX AppWidgetProvider receivers');
  }
  if (!onceManifest.includes('android.permission.CAMERA')) {
    fail('patchManifestContent did not inject CAMERA permission for ReFourX Cam');
  }
  if (!onceManifest.includes('android.permission.FOREGROUND_SERVICE_MICROPHONE')) {
    fail('patchManifestContent did not inject FOREGROUND_SERVICE_MICROPHONE permission for screen-off Voice X');
  }
  if (!onceManifest.includes('android:name=".ReFourXVoiceService"') || !onceManifest.includes('android:foregroundServiceType="microphone"')) {
    fail('patchManifestContent did not register ReFourXVoiceService with microphone foregroundServiceType');
  }
  if (!onceManifest.includes('android:name="android.hardware.camera" android:required="false"')) {
    fail('patchManifestContent did not inject optional camera uses-feature tag');
  }
  if (
    !onceManifest.includes('xmlns:tools="http://schemas.android.com/tools"') ||
    !onceManifest.includes('tools:targetApi="o_mr1"')
  ) {
    fail('patchManifestContent did not inject xmlns:tools and tools:targetApi="o_mr1" for ReFourXLockscreenLyricsActivity');
  }
  if (
    !onceManifest.includes('android:name=".ReFourXMediaLibraryService"') ||
    !onceManifest.includes('android:name=".ReFourXQuickTileService"') ||
    !onceManifest.includes('android:name=".ReFourXFloatingIslandService"') ||
    !onceManifest.includes('android:supportsPictureInPicture="true"') ||
    !onceManifest.includes('android.app.shortcuts')
  ) {
    fail('patchManifestContent did not register Android Auto, Quick Tile, Floating Island, PiP, and App Shortcuts');
  }

  const sampleStrings = `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <string name="app_name">TAKT</string>\n</resources>\n`;
  const onceStrings = patchStringsXmlContent(sampleStrings);
  if (onceStrings !== patchStringsXmlContent(onceStrings)) {
    fail('patchStringsXmlContent is not idempotent');
  }
  if (!onceStrings.includes('<string name="app_name">ReFourX</string>')) {
    fail('patchStringsXmlContent did not update app_name to ReFourX');
  }

  const sampleStyles = `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <style name="AppTheme" parent="Theme.AppCompat.NoActionBar">\n    </style>\n    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">\n        <item name="android:background">@drawable/splash_old</item>\n    </style>\n</resources>\n`;
  const onceStyles = patchStylesXmlContent(sampleStyles);
  if (onceStyles !== patchStylesXmlContent(onceStyles)) {
    fail('patchStylesXmlContent is not idempotent');
  }
  if (
    !onceStyles.includes('<item name="android:windowBackground">#0B0F0C</item>') ||
    !onceStyles.includes('<item name="android:background">@drawable/splash</item>')
  ) {
    fail('patchStylesXmlContent did not configure #0B0F0C windowBackground and @drawable/splash');
  }

  const v31Styles = buildAndroid12SplashStylesXml();
  if (
    !v31Styles.includes('<item name="android:windowSplashScreenBackground">#0B0F0C</item>') ||
    !v31Styles.includes(
      '<item name="android:windowSplashScreenAnimatedIcon">@drawable/ic_launcher_foreground</item>'
    ) ||
    !v31Styles.includes('<item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>')
  ) {
    fail('buildAndroid12SplashStylesXml did not configure Android 12+ Folded-Ribbon X splash attributes');
  }

  const adaptiveXml = buildAdaptiveLauncherIconXml();
  if (
    !adaptiveXml.includes('@drawable/ic_launcher_background') ||
    !adaptiveXml.includes('@drawable/ic_launcher_foreground') ||
    !adaptiveXml.includes('@drawable/ic_launcher_monochrome')
  ) {
    fail('buildAdaptiveLauncherIconXml did not reference all adaptive launcher layers');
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

  // Copy ReFourX widget providers into <pkg>/widgets/
  const widgetPkgDir = path.join(pkgDir, 'widgets');
  fs.mkdirSync(widgetPkgDir, { recursive: true });
  for (const widgetFile of WIDGET_JAVA_SOURCES) {
    const template = fs.readFileSync(path.join(NATIVE_DIR, 'widgets', widgetFile), 'utf8');
    fs.writeFileSync(path.join(widgetPkgDir, widgetFile), template.replaceAll('__TAKT_PACKAGE__', pkgName), 'utf8');
  }

  // Copy unit tests to android/app/src/test/java/<pkg>/
  const testPkgDir = path.join(ANDROID_DIR, 'app', 'src', 'test', 'java', ...pkgName.split('.'));
  fs.mkdirSync(testPkgDir, { recursive: true });
  for (const testFile of JAVA_UNIT_TESTS) {
    const template = fs.readFileSync(path.join(NATIVE_DIR, 'test', testFile), 'utf8');
    fs.writeFileSync(path.join(testPkgDir, testFile), template.replaceAll('__TAKT_PACKAGE__', pkgName), 'utf8');
  }

  // Copy widget XML layouts
  const layoutDstDir = path.join(ANDROID_DIR, 'app', 'src', 'main', 'res', 'layout');
  fs.mkdirSync(layoutDstDir, { recursive: true });
  for (const layoutFile of WIDGET_LAYOUT_FILES) {
    fs.copyFileSync(
      path.join(NATIVE_DIR, 'res', 'layout', layoutFile),
      path.join(layoutDstDir, layoutFile)
    );
  }

  // Remove default Capacitor splash.png & Android robot drawable-v24/mipmap launcher files
  const androidResDir = path.join(ANDROID_DIR, 'app', 'src', 'main', 'res');
  removeDefaultCapacitorSplashPngs(androidResDir);
  removeDefaultCapacitorLauncherResources(androidResDir);

  // Copy monochrome notification icon, adaptive launcher XMLs, vector splash.xml, & ReFourX widget drawables
  const drawableDstDir = path.join(androidResDir, 'drawable');
  const drawableV24DstDir = path.join(androidResDir, 'drawable-v24');
  fs.mkdirSync(drawableDstDir, { recursive: true });
  fs.mkdirSync(drawableV24DstDir, { recursive: true });
  for (const drawableFile of [
    'ic_stat_takt.xml',
    'ic_launcher_foreground.xml',
    'ic_launcher_background.xml',
    'ic_launcher_monochrome.xml',
    'splash.xml',
    ...WIDGET_DRAWABLE_FILES,
  ]) {
    fs.copyFileSync(
      path.join(NATIVE_DIR, 'res', 'drawable', drawableFile),
      path.join(drawableDstDir, drawableFile)
    );
  }
  // Mirror adaptive launcher foreground/background into drawable-v24 so API 24+ never falls back to default robot
  for (const v24File of ['ic_launcher_foreground.xml', 'ic_launcher_background.xml']) {
    fs.copyFileSync(
      path.join(NATIVE_DIR, 'res', 'drawable', v24File),
      path.join(drawableV24DstDir, v24File)
    );
  }

  // Overwrite legacy & MIUI/Recents raster mipmap PNGs across all 5 density buckets
  for (const bucket of ANDROID_MIPMAP_BUCKETS) {
    const srcBucketDir = path.join(NATIVE_DIR, 'res', bucket);
    const dstBucketDir = path.join(androidResDir, bucket);
    fs.mkdirSync(dstBucketDir, { recursive: true });
    for (const pngFile of ['ic_launcher.png', 'ic_launcher_round.png']) {
      const srcPng = path.join(srcBucketDir, pngFile);
      if (fs.existsSync(srcPng)) {
        fs.copyFileSync(srcPng, path.join(dstBucketDir, pngFile));
      }
    }
  }

  // Ensure values/ic_launcher_background.xml uses ReFourX matte obsidian #0B0F0C
  const valuesDir = path.join(androidResDir, 'values');
  fs.mkdirSync(valuesDir, { recursive: true });
  fs.writeFileSync(
    path.join(valuesDir, 'ic_launcher_background.xml'),
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0B0F0C</color>\n</resources>\n`,
    'utf8'
  );

  // Write/overwrite Android 8+ adaptive launcher icons (ic_launcher.xml & ic_launcher_round.xml)
  const mipmapAnyDpiDir = path.join(androidResDir, 'mipmap-anydpi-v26');
  fs.mkdirSync(mipmapAnyDpiDir, { recursive: true });
  const adaptiveIconXml = buildAdaptiveLauncherIconXml();
  fs.writeFileSync(path.join(mipmapAnyDpiDir, 'ic_launcher.xml'), adaptiveIconXml, 'utf8');
  fs.writeFileSync(path.join(mipmapAnyDpiDir, 'ic_launcher_round.xml'), adaptiveIconXml, 'utf8');

  const xmlDstDir = path.join(ANDROID_DIR, 'app', 'src', 'main', 'res', 'xml');
  fs.mkdirSync(xmlDstDir, { recursive: true });
  for (const xmlFile of [
    'network_security_config.xml',
    'data_extraction_rules.xml',
    ...WIDGET_XML_FILES,
    ...EXTRA_XML_FILES,
  ]) {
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
    const stylesPath = path.join(androidResDir, 'values', 'styles.xml');
    if (fs.existsSync(stylesPath)) {
      fs.writeFileSync(
        stylesPath,
        patchStylesXmlContent(fs.readFileSync(stylesPath, 'utf8')),
        'utf8'
      );
    }

    // Write Android 12+ (API 31+) SplashScreen theme using Sculptural Folded-Ribbon X
    const valuesV31Dir = path.join(androidResDir, 'values-v31');
    fs.mkdirSync(valuesV31Dir, { recursive: true });
    fs.writeFileSync(
      path.join(valuesV31Dir, 'styles.xml'),
      buildAndroid12SplashStylesXml(),
      'utf8'
    );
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
