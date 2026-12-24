import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  hasWakeWord,
  parseVoiceIntent,
  selectBestVoiceAlternative,
  stripWakeWord,
} from '../../features/v10/voiceBot/intentParser';
import {
  LEO_NO_SLEEP_CHANGED_EVENT,
  VOICE_NO_SLEEP_STORAGE_KEY,
  loadLeoNoSleepEnabled,
  saveLeoNoSleepEnabled,
} from '../../features/v10/voiceBot/voiceEngine';

const ROOT = process.cwd();

function readFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('v15.7 Direct "Leo" Wake Word & Leo No Sleep Mode', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    const storageMock = {
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => {
        store.clear();
      },
      key: (idx: number) => Array.from(store.keys())[idx] ?? null,
      get length() {
        return store.size;
      },
    };
    const winTarget = new EventTarget();
    vi.stubGlobal('localStorage', storageMock);
    vi.stubGlobal('window', {
      localStorage: storageMock,
      addEventListener: winTarget.addEventListener.bind(winTarget),
      removeEventListener: winTarget.removeEventListener.bind(winTarget),
      dispatchEvent: winTarget.dispatchEvent.bind(winTarget),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('wakes directly with bare "Leo" standalone, prefixed commands, and open conversation', () => {
    const bareWake = parseVoiceIntent('Leo');
    expect(bareWake.hadWakeWord).toBe(true);
    expect(bareWake.type).toBe('wake_only');

    const bareLower = parseVoiceIntent('leo!');
    expect(bareLower.hadWakeWord).toBe(true);
    expect(bareLower.type).toBe('wake_only');

    const bareMusicCmd = parseVoiceIntent('Leo putar Hindia');
    expect(bareMusicCmd.hadWakeWord).toBe(true);
    expect(bareMusicCmd.type).toBe('play_song');
    expect(bareMusicCmd.query?.toLowerCase()).toContain('hindia');

    const bareOpenChat = parseVoiceIntent('Leo aku lagi capek banget hari ini');
    expect(bareOpenChat.hadWakeWord).toBe(true);
    expect(bareOpenChat.type).toBe('curhat');

    const bareNext = parseVoiceIntent('Leo next');
    expect(bareNext.hadWakeWord).toBe(true);
    expect(bareNext.type).toBe('next');

    const standbyPick = selectBestVoiceAlternative(['suara latar', 'leo'], 'standby');
    expect(standbyPick).not.toBeNull();
    expect(standbyPick?.intent.hadWakeWord).toBe(true);
    expect(standbyPick?.intent.type).toBe('wake_only');
  });

  it('wakes on bare "leo" even after ambient noise/lyrics, while never false-triggering on substrings or explicit artist queries', () => {
    const afterLyricsWake = parseVoiceIntent('lagu ini enak banget leo');
    expect(afterLyricsWake.hadWakeWord).toBe(true);
    expect(afterLyricsWake.type).toBe('wake_only');

    const afterLyricsCmd = parseVoiceIntent('hujan malam ini leo skip');
    expect(afterLyricsCmd.hadWakeWord).toBe(true);
    expect(afterLyricsCmd.type).toBe('next');

    // Substrings must NEVER wake Leo
    expect(hasWakeWord('leopard')).toBe(false);
    expect(hasWakeWord('napoleon bonaparte')).toBe(false);
    expect(hasWakeWord('chameleon')).toBe(false);
    expect(hasWakeWord('leonard cohen')).toBe(false);

    // Explicit search/query commands containing "Leo" as a subject stay intact
    const explicitSong = stripWakeWord('putar lagu Leo Kristi');
    expect(explicitSong.hadWakeWord).toBe(false);
    expect(explicitSong.rest).toBe('putar lagu Leo Kristi');

    const explicitWho = stripWakeWord('siapa itu Leo Tolstoy');
    expect(explicitWho.hadWakeWord).toBe(false);
    expect(explicitWho.rest).toBe('siapa itu Leo Tolstoy');

    // Existing greeted wake phrases keep working
    expect(parseVoiceIntent('Halo Leo').hadWakeWord).toBe(true);
    expect(parseVoiceIntent('Hey Leo next').type).toBe('next');
  });

  it('persists Leo No Sleep preference and dispatches sync event only on real change', () => {
    expect(loadLeoNoSleepEnabled()).toBe(false);
    let eventCount = 0;
    let lastDetail: boolean | null = null;
    const listener = (ev: Event) => {
      eventCount += 1;
      lastDetail = (ev as CustomEvent<boolean>).detail;
    };
    window.addEventListener(LEO_NO_SLEEP_CHANGED_EVENT, listener);

    saveLeoNoSleepEnabled(true);
    expect(loadLeoNoSleepEnabled()).toBe(true);
    expect(localStorage.getItem(VOICE_NO_SLEEP_STORAGE_KEY)).toBe('1');
    expect(eventCount).toBe(1);
    expect(lastDetail).toBe(true);

    // Idempotent save must not re-dispatch event (guards against recursion)
    saveLeoNoSleepEnabled(true);
    expect(eventCount).toBe(1);

    saveLeoNoSleepEnabled(false);
    expect(loadLeoNoSleepEnabled()).toBe(false);
    expect(eventCount).toBe(2);
    expect(lastDetail).toBe(false);

    window.removeEventListener(LEO_NO_SLEEP_CHANGED_EVENT, listener);
  });

  it('wires Leo No Sleep across web voiceEngine, Android Native service/plugin, and UI controls', () => {
    const voiceEngineSrc = readFile('src/features/v10/voiceBot/voiceEngine.ts');
    expect(voiceEngineSrc).toContain('VOICE_NO_SLEEP_STORAGE_KEY');
    expect(voiceEngineSrc).toContain('setNoSleep');
    expect(voiceEngineSrc).toContain('acquireScreenWakeLock');
    expect(voiceEngineSrc).toMatch(/wl\r?\n\s*\.request\('screen'\)/);

    const androidServiceSrc = readFile('native/android/ReFourXVoiceService.java');
    expect(androidServiceSrc).toContain('KEY_NO_SLEEP_ENABLED');
    expect(androidServiceSrc).toContain('ACTION_SET_NO_SLEEP');
    expect(androidServiceSrc).toContain('setNoSleepEnabled');
    expect(androidServiceSrc).toContain('Leo No Sleep aktif');
    expect(androidServiceSrc).toContain('if (noSleepEnabled) return true;');
    expect(androidServiceSrc).toContain('(?:leo|lio|lewo|leyo|liyo|lelo|leow)\\\\b');

    const pluginSrc = readFile('native/android/TaktPlayerPlugin.java');
    expect(pluginSrc).toContain('setNativeVoiceNoSleep');
    expect(pluginSrc).toContain('noSleepEnabled');

    const settingsSrc = readFile('src/features/v10/voiceBot/LeoBrainSettingsCard.tsx');
    expect(settingsSrc).toContain('Leo No Sleep (Siaga Tanpa Tidur)');
    expect(settingsSrc).toContain('setNativeAndroidVoiceNoSleep');

    const overlaySrc = readFile('src/features/v10/voiceBot/VoiceOrbOverlay.tsx');
    expect(overlaySrc).toContain('onToggleNoSleep');
    expect(overlaySrc).toContain('No Sleep');
    expect(overlaySrc).toContain('Panggil "Leo"');
    // Mobile drawer polish: welcome stage stays scrolled to top (0), title never truncates in standby,
    // and persona + Siaga + No Sleep controls wrap cleanly without clipping.
    expect(overlaySrc).toContain('el.scrollTop = hasActiveConversation ? el.scrollHeight : 0;');
    expect(overlaySrc).toContain('flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5');
    expect(overlaySrc).toContain('shrink-0 whitespace-nowrap');
    expect(overlaySrc).toContain('line-clamp-2');

    const appSrc = readFile('src/App.tsx');
    expect(appSrc).toContain('handleToggleLeoNoSleep');
    expect(appSrc).toContain('noSleepEnabled={leoNoSleep}');
  });
});
