import { describe, expect, it, vi } from 'vitest';
import {
  ENTRY_CHOICE_STORAGE_KEY,
  clearEntryChoice,
  loadEntryChoice,
  resolveEntryView,
  saveEntryChoice,
  shouldOfferGuestBackup,
  validateOtpCode,
} from '../auth/entryGate';
import {
  BOOSTER_LIMITER_CONFIG,
  BOOSTER_RAMP_SEC,
  applyBoosterGainRamp,
  attachBoosterChain,
  boostPercentToDecibels,
  boostPercentToLinearGain,
  boostPercentToMillibels,
  clampBoostPercent,
  clearTrackBoostPercent,
  getTrackBoostPercent,
  isLimiterActivelyReducing,
  requiresHighBoostConfirmation,
  resolveStartupBoostPercent,
  saveTrackBoostPercent,
  type BoosterAudioContextLike,
} from '../../player/volumeBooster';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => map.get(k) ?? null,
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    removeItem: (k: string) => {
      map.delete(k);
    },
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

describe('KLYX v6 Front Door & Guest Mode State Machine (K13–K18)', () => {
  it('never flashes Front Door during restoring and resolves every authStatus x entryChoice combination', () => {
    // K14: restoring ALWAYS renders splash_skeleton
    expect(resolveEntryView('restoring', 'unset')).toBe('splash_skeleton');
    expect(resolveEntryView('restoring', 'guest')).toBe('splash_skeleton');
    expect(resolveEntryView('restoring', 'account')).toBe('splash_skeleton');

    // signedIn ALWAYS enters app
    expect(resolveEntryView('signedIn', 'unset')).toBe('app');
    expect(resolveEntryView('signedIn', 'guest')).toBe('app');
    expect(resolveEntryView('signedIn', 'account')).toBe('app');

    // signedOut + guest enters app directly (Guest Mode)
    expect(resolveEntryView('signedOut', 'guest')).toBe('app');

    // signedOut + unset (first launch / post-signout) or stale account shows Front Door
    expect(resolveEntryView('signedOut', 'unset')).toBe('front_door');
    expect(resolveEntryView('signedOut', 'account')).toBe('front_door');
  });

  it('persists Guest Mode with zero auth tokens and returns to Front Door after Sign Out', () => {
    const store = createMemoryStorage();
    expect(loadEntryChoice(store)).toBe('unset');

    // User clicks "Lanjut tanpa akun (Tamu)"
    saveEntryChoice('guest', store);
    expect(loadEntryChoice(store)).toBe('guest');
    expect(store.length).toBe(1);
    expect(store.getItem(ENTRY_CHOICE_STORAGE_KEY)).toBe('guest');
    expect(store.getItem('takt_supabase_session_v1')).toBeNull();

    // Guest -> Account offers one-time opt-in backup prompt
    expect(shouldOfferGuestBackup('guest', 'signedIn', false)).toBe(true);
    expect(shouldOfferGuestBackup('guest', 'signedIn', true)).toBe(false);
    expect(shouldOfferGuestBackup('unset', 'signedIn', false)).toBe(false);

    // Sign out clears entryChoice -> Front Door
    clearEntryChoice(store);
    expect(loadEntryChoice(store)).toBe('unset');
    expect(resolveEntryView('signedOut', loadEntryChoice(store))).toBe('front_door');
  });

  it('validates 6-digit email OTP codes with paste normalization', () => {
    expect(validateOtpCode('123 456')).toEqual({ valid: true, normalized: '123456' });
    expect(validateOtpCode('98-76-54')).toEqual({ valid: true, normalized: '987654' });
    expect(validateOtpCode('12345').valid).toBe(false);
    expect(validateOtpCode('abcdef').valid).toBe(false);
    expect(validateOtpCode('').valid).toBe(false);
  });
});

describe('KLYX v6 Volume Booster Math, WebAudio Chain, Safety & Persistence (K19–K23)', () => {
  it('converts percentages accurately into linear gain, dB, and capped millibels (<=1200 mB)', () => {
    expect(clampBoostPercent(50)).toBe(100);
    expect(clampBoostPercent(154)).toBe(150);
    expect(clampBoostPercent(156)).toBe(160);
    expect(clampBoostPercent(500)).toBe(400);

    expect(boostPercentToLinearGain(100)).toBe(1);
    expect(boostPercentToLinearGain(200)).toBe(2);
    expect(boostPercentToLinearGain(400)).toBe(4);

    expect(boostPercentToDecibels(100)).toBe(0);
    expect(boostPercentToDecibels(200)).toBeCloseTo(6.0206, 3);
    expect(boostPercentToMillibels(100)).toBe(0);
    expect(boostPercentToMillibels(200)).toBe(602);
    expect(boostPercentToMillibels(300)).toBe(954);
    expect(boostPercentToMillibels(400)).toBe(1200);
  });

  it('wires input -> GainNode -> DynamicsCompressorNode(-3dB/20:1) -> AnalyserNode -> destination with 150ms ramp', () => {
    const connections: Array<[string, string]> = [];
    const makeNode = (name: string) => ({
      name,
      connect: vi.fn((dst: { name: string }) => {
        connections.push([name, dst.name]);
        return dst;
      }),
    });

    const gainNode = {
      ...makeNode('boostGain'),
      gain: {
        value: 1,
        cancelScheduledValues: vi.fn(),
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
      },
    };
    const limiterNode = {
      ...makeNode('limiter'),
      threshold: { value: 0 },
      knee: { value: 30 },
      ratio: { value: 1 },
      attack: { value: 0 },
      release: { value: 0 },
      reduction: -2.4,
    };
    const analyserNode = {
      ...makeNode('analyser'),
      fftSize: 0,
      smoothingTimeConstant: 0,
    };

    const stubCtx: BoosterAudioContextLike = {
      currentTime: 10.5,
      createGain: () => gainNode,
      createDynamicsCompressor: () => limiterNode,
      createAnalyser: () => analyserNode,
    };

    const upstream = makeNode('dspTail');
    const dest = { name: 'destination' };
    const handles = attachBoosterChain(stubCtx, upstream, dest, 150);

    expect(connections).toEqual([
      ['dspTail', 'boostGain'],
      ['boostGain', 'limiter'],
      ['limiter', 'analyser'],
      ['analyser', 'destination'],
    ]);
    expect(handles.gainNode.gain.value).toBe(1.5);
    expect(handles.limiterNode.threshold.value).toBe(BOOSTER_LIMITER_CONFIG.threshold);
    expect(handles.limiterNode.knee.value).toBe(BOOSTER_LIMITER_CONFIG.knee);
    expect(handles.limiterNode.ratio.value).toBe(BOOSTER_LIMITER_CONFIG.ratio);
    expect(handles.limiterNode.attack.value).toBe(BOOSTER_LIMITER_CONFIG.attack);
    expect(handles.limiterNode.release.value).toBe(BOOSTER_LIMITER_CONFIG.release);
    expect(isLimiterActivelyReducing(handles.limiterNode)).toBe(true);

    // Smooth 150ms gain ramp
    const targetGain = applyBoosterGainRamp(handles.gainNode, 12.0, 250);
    expect(targetGain).toBe(2.5);
    expect(gainNode.gain.linearRampToValueAtTime).toHaveBeenCalledWith(2.5, 12.0 + BOOSTER_RAMP_SEC);
  });

  it('enforces >200% safety gate, startup 100% reset by default, and per-track memory persistence', async () => {
    expect(requiresHighBoostConfirmation(200, false)).toBe(false);
    expect(requiresHighBoostConfirmation(210, false)).toBe(true);
    expect(requiresHighBoostConfirmation(350, true)).toBe(false);

    // Default remember=false always resets to 100%
    expect(resolveStartupBoostPercent(280, false)).toBe(100);
    expect(resolveStartupBoostPercent(280, true)).toBe(280);
    expect(resolveStartupBoostPercent(null, true)).toBe(100);

    await saveTrackBoostPercent('track-quiet-01', 220);
    expect(await getTrackBoostPercent('track-quiet-01')).toBe(220);
    await clearTrackBoostPercent('track-quiet-01');
    expect(await getTrackBoostPercent('track-quiet-01')).toBeNull();
  });
});
