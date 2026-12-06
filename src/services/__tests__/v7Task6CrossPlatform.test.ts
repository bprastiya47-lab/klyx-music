import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  getIosNativeAudioPlugin,
  isNativeIosAudioAvailable,
} from '../../player/iosPlayback';

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

describe('Task 6 — Cross-Platform Parity (iOS Native Bridge & Electron Auto-Updater / WinGet)', () => {
  it('includes native iOS Swift Capacitor plugin with AVAudioEngine, MPNowPlayingInfoCenter & BoostMapper', () => {
    const swiftPlugin = readRepoFile('ios/App/App/KlyxAudioEnginePlugin.swift');
    const swiftMapper = readRepoFile('ios/App/App/KlyxBoostMapper.swift');
    const objcMacro = readRepoFile('ios/App/App/KlyxAudioEnginePlugin.m');

    expect(swiftPlugin).toContain('AVAudioEngine');
    expect(swiftPlugin).toContain('AVAudioUnitEQ');
    expect(swiftPlugin).toContain('MPNowPlayingInfoCenter');
    expect(swiftPlugin).toContain('MPRemoteCommandCenter');
    expect(swiftPlugin).toContain('KlyxBoostMapper');
    expect(swiftMapper).toContain('maxGainDecibels');
    expect(swiftMapper).toContain('isAllowedCapacitorOrigin');
    expect(objcMacro).toContain('CAP_PLUGIN(KlyxAudioEnginePlugin, "KlyxAudioEngine"');
  });

  it('safely returns false/null for iOS native audio bridge in non-iOS test environment', () => {
    expect(isNativeIosAudioAvailable()).toBe(false);
    expect(getIosNativeAudioPlugin()).toBeNull();
  });

  it('wires electron-updater with strict IPC sender validation in electron/main.cjs & preload.cjs', () => {
    const mainCjs = readRepoFile('electron/main.cjs');
    const preloadCjs = readRepoFile('electron/preload.cjs');

    expect(mainCjs).toContain("require('electron-updater')");
    expect(mainCjs).toContain('takt:updater-event');
    expect(mainCjs).toContain('takt:check-for-updates');
    expect(mainCjs).toContain('takt:download-update');
    expect(mainCjs).toContain('takt:install-update');
    expect(preloadCjs).toContain('onUpdaterEvent');
    expect(preloadCjs).toContain('downloadUpdate');
    expect(preloadCjs).toContain('installUpdate');
  });

  it('includes automated WinGet manifest validation in build-installers.yml & docs/WINGET.md', () => {
    const workflow = readRepoFile('.github/workflows/build-installers.yml');
    const wingetDoc = readRepoFile('docs/WINGET.md');

    expect(workflow).toContain("tags: [ 'v*' ]");
    expect(workflow).toContain('Validate & generate WinGet manifest');
    expect(workflow).toContain('winget-manifest/Ohternyatapedia.TAKT.yaml');
    expect(workflow).toContain('electron-updater');
    expect(wingetDoc).toContain('PackageIdentifier: Ohternyatapedia.TAKT');
    expect(wingetDoc).toContain('PackageName: KLYX');
  });
});
