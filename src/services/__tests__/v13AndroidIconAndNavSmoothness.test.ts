import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildAndroid12SplashStylesXml,
  patchManifestContent,
  patchStylesXmlContent,
  removeDefaultCapacitorLauncherResources,
} from '../../../scripts/patch-android.mjs';
import { parseGitHubReleaseToManifest } from '../autoUpdater';

const ROOT = path.resolve(__dirname, '../../..');

describe('ReFourX v13 — Android Launcher Icon, Instant Tab Switching & Rolling Release', () => {
  it('generates crisp ReFourX PNG mipmap icons across all 5 Android DPI buckets and purges Capacitor robot defaults', () => {
    for (const bucket of [
      'mipmap-mdpi',
      'mipmap-hdpi',
      'mipmap-xhdpi',
      'mipmap-xxhdpi',
      'mipmap-xxxhdpi',
    ]) {
      for (const file of ['ic_launcher.png', 'ic_launcher_round.png']) {
        const full = path.join(ROOT, 'native/android/res', bucket, file);
        expect(fs.existsSync(full), `missing ${bucket}/${file}`).toBe(true);
        const bytes = fs.readFileSync(full);
        // Valid PNG magic header
        expect(bytes[0]).toBe(0x89);
        expect(bytes[1]).toBe(0x50);
        expect(bytes[2]).toBe(0x4e);
        expect(bytes[3]).toBe(0x47);
      }
    }

    // Verify removeDefaultCapacitorLauncherResources purges API-24 default robot vector & mipmap foreground PNGs
    const tmpRes = fs.mkdtempSync(path.join(os.tmpdir(), 'rfx-res-'));
    try {
      fs.mkdirSync(path.join(tmpRes, 'drawable-v24'), { recursive: true });
      fs.mkdirSync(path.join(tmpRes, 'mipmap-xhdpi'), { recursive: true });
      fs.writeFileSync(path.join(tmpRes, 'drawable-v24', 'ic_launcher_foreground.xml'), '<vector/>');
      fs.writeFileSync(path.join(tmpRes, 'mipmap-xhdpi', 'ic_launcher_foreground.png'), 'robot');

      const removed = removeDefaultCapacitorLauncherResources(tmpRes);
      expect(removed).toBe(2);
      expect(fs.existsSync(path.join(tmpRes, 'drawable-v24', 'ic_launcher_foreground.xml'))).toBe(false);
      expect(fs.existsSync(path.join(tmpRes, 'mipmap-xhdpi', 'ic_launcher_foreground.png'))).toBe(false);
    } finally {
      fs.rmSync(tmpRes, { recursive: true, force: true });
    }
  });

  it('configures both AndroidX Core SplashScreen and Android 12+ attributes for ReFourX logo', () => {
    const v31 = buildAndroid12SplashStylesXml();
    expect(v31).toContain('<item name="windowSplashScreenAnimatedIcon">@drawable/ic_launcher_foreground</item>');
    expect(v31).toContain('<item name="android:windowSplashScreenAnimatedIcon">@drawable/ic_launcher_foreground</item>');
    expect(v31).toContain('<item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>');
    expect(v31).toContain('name="AppTheme.NoActionBar"');
    expect(v31).not.toContain('android:background">@drawable/splash');

    const baseStyles = patchStylesXmlContent(
      '<resources><style name="AppTheme" parent="Theme.AppCompat.NoActionBar"></style><style name="AppTheme.NoActionBar" parent="Theme.AppCompat.DayNight.NoActionBar"><item name="windowActionBar">false</item></style><style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen"><item name="android:background">@drawable/splash</item></style></resources>'
    );
    expect(baseStyles).toContain('<item name="windowSplashScreenAnimatedIcon">@drawable/ic_launcher_foreground</item>');
    expect(baseStyles).toContain('<item name="windowSplashScreenBackground">#0B0F0C</item>');
    expect(baseStyles).toContain('<style name="AppTheme.NoActionBar" parent="Theme.AppCompat.NoActionBar">');

    const mainActSrc = fs.readFileSync(path.join(ROOT, 'native/android/MainActivity.java'), 'utf8');
    expect(mainActSrc).toContain('SplashScreen.installSplashScreen(this)');
    expect(mainActSrc).toContain('wv.setBackgroundColor(Color.parseColor("#0B0F0C"))');

    const manifest = patchManifestContent(
      '<manifest xmlns:android="http://schemas.android.com/apk/res/android"><application android:label="TAKT"><activity android:name=".MainActivity"></activity></application></manifest>'
    );
    expect(manifest).toContain('android:icon="@mipmap/ic_launcher"');
    expect(manifest).toContain('android:roundIcon="@mipmap/ic_launcher_round"');
  });

  it('eliminates AnimatePresence mode="wait" tab deadlocks, keeps Home/Search mounted, and keeps backdrop behind main', () => {
    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
    const cssSrc = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
    const backdropSrc = fs.readFileSync(path.join(ROOT, 'src/components/FestivalLiveBackdrop.tsx'), 'utf8');
    const bottomNavSrc = fs.readFileSync(path.join(ROOT, 'src/components/MobileBottomNav.tsx'), 'utf8');
    const liquidSrc = fs.readFileSync(path.join(ROOT, 'src/components/LiquidGlassSurface.tsx'), 'utf8');

    expect(appSrc).not.toContain('<AnimatePresence mode="wait">');
    expect(appSrc).toContain('relative z-10 flex-1');
    expect(appSrc).toContain("activeTab === 'home' ? 'block rfx-tab-enter' : 'hidden'");
    expect(appSrc).toContain("activeTab === 'search' ? 'block rfx-tab-enter' : 'hidden'");

    expect(cssSrc).toContain('.rfx-tab-enter');
    expect(cssSrc).toContain('opacity: 0.94');

    expect(backdropSrc).toContain('z-[1]');
    expect(bottomNavSrc).toContain('z-[35]');
    expect(bottomNavSrc).toContain('touch-manipulation');
    expect(bottomNavSrc).toContain('data-nav-center-action="true"');
    expect(liquidSrc).toContain('> 28');
    expect(liquidSrc).toContain('data-nav-center-action="true"');

    const wrappedSrc = fs.readFileSync(path.join(ROOT, 'src/components/WrappedStoryModal.tsx'), 'utf8');
    expect(wrappedSrc).not.toContain('<AnimatePresence mode="wait"');

    const miniPlayerSrc = fs.readFileSync(path.join(ROOT, 'src/components/DynamicIslandPlayer.tsx'), 'utf8');
    expect(miniPlayerSrc).toContain('+ 86px');
  });

  it('keeps build-installers.yml focused on a single rolling "latest" release with stale asset cleanup & autoUpdater support', () => {
    const ciSrc = fs.readFileSync(path.join(ROOT, '.github/workflows/build-installers.yml'), 'utf8');
    expect(ciSrc).toContain('RELEASE_TAG="latest"');
    expect(ciSrc).toContain('ReFourX — Update Terbaru');
    expect(ciSrc).toContain('BASE_VER=$(node -p "require(\'./package.json\').version")');
    expect(ciSrc).toContain('ReFourX-${BASE_VER}.apk');
    expect(ciSrc).toContain('git tag -f "$RELEASE_TAG" HEAD');
    expect(ciSrc).toContain('gh release delete "$old_tag" --yes --cleanup-tag');
    expect(ciSrc).toContain('SHA256SUMS-linux.txt');

    const parsed = parseGitHubReleaseToManifest(
      {
        tag_name: 'latest',
        name: 'ReFourX — Update Terbaru',
        body: 'Update terbaru ReFourX.\n<!-- build-version: 13.0.125 -->',
        published_at: '2026-12-14T10:00:00Z',
        assets: [
          {
            name: 'ReFourX-Android.apk',
            browser_download_url: 'https://github.com/bprastiya47-lab/klyx-music/releases/download/latest/ReFourX-Android.apk',
          },
          {
            name: 'SHA256SUMS.txt',
            browser_download_url: 'https://github.com/bprastiya47-lab/klyx-music/releases/download/latest/SHA256SUMS.txt',
          },
        ],
      },
      'android'
    );
    expect(parsed?.version).toBe('13.0.125');
    expect(parsed?.assetName).toBe('ReFourX-Android.apk');
  });
});
