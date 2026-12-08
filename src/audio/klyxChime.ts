import { loadAppPreferences } from '../utils/appPreferences';
import type { FestivalThemeId } from '../utils/festivalThemes';

/**
 * KLYX Branded Startup Audio Chime (Zero-Dependency Web Audio API):
 * - Phase 1 (X lands): Warm sub-bass thump (82Hz -> 46Hz triangle + sine)
 * - Phase 2 (KLYX reveals): Warm analog chord (F#3, C#4, E4, G#4, B4) — or celebratory
 *   harmonic voicing matching active Full-App Celebration Theme (Ramadan, Imlek, New Year, Birthday).
 */

// F#3, C#4, E4, G#4, B4 (F#m11 warm analog voicing)
const ANALOG_CHORD_HZ = [185.0, 277.18, 329.63, 415.3, 493.88] as const;

export function getCelebrationChimeChordHz(themeId?: FestivalThemeId | null): readonly number[] {
  switch (themeId) {
    case 'islamic':
      // Warm Hijaz-inspired peaceful resonant fifth + minor second shimmer
      return [196.0, 293.66, 369.99, 440.0, 587.33];
    case 'imlek':
      // Classic Chinese pentatonic silk-gold shimmer (D, E, F#, A, B)
      return [293.66, 329.63, 369.99, 440.0, 493.88];
    case 'new-year':
    case 'birthday':
      // Bright celebratory Lydian champagne sparkle
      return [220.0, 277.18, 329.63, 415.3, 554.37];
    case 'christmas':
      // Warm major-9 winter hearth chord
      return [174.61, 220.0, 261.63, 329.63, 392.0];
    case 'independence-id':
      // Heroic major brass-like fifth voicing
      return [196.0, 246.94, 293.66, 392.0, 493.88];
    default:
      return ANALOG_CHORD_HZ;
  }
}

export interface KlyxIntroChimeOptions {
  enabled?: boolean;
  volume?: number;
  /** Delay in ms before the warm analog chord blooms (synchronized with Phase 2 reveal). */
  chordDelayMs?: number;
  /** Optional active celebration theme to color the harmonic voicing. */
  festivalThemeId?: FestivalThemeId | null;
}

export interface KlyxIntroChimeHandle {
  started: boolean;
  blocked: boolean;
  unlock: () => Promise<boolean>;
  stop: () => void;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

function scheduleKlyxSynth(
  ctx: AudioContext,
  volume: number,
  chordDelaySec: number,
  festivalThemeId?: FestivalThemeId | null
): void {
  const now = ctx.currentTime + 0.015;
  const masterGain = ctx.createGain();
  const vol = Math.max(0.05, Math.min(0.4, volume));

  masterGain.gain.setValueAtTime(0.0001, now);
  masterGain.gain.linearRampToValueAtTime(vol, now + 0.025);
  masterGain.gain.setValueAtTime(vol, now + chordDelaySec + 0.95);
  masterGain.gain.exponentialRampToValueAtTime(0.0001, now + chordDelaySec + 1.55);
  masterGain.connect(ctx.destination);

  // 1. Warm sub-bass thump (82Hz -> 46Hz triangle + sine) when X lands
  const subTri = ctx.createOscillator();
  const subSine = ctx.createOscillator();
  const subGain = ctx.createGain();
  const subFilter = ctx.createBiquadFilter();

  subFilter.type = 'lowpass';
  subFilter.frequency.setValueAtTime(220, now);
  subFilter.frequency.exponentialRampToValueAtTime(90, now + 0.38);

  subTri.type = 'triangle';
  subTri.frequency.setValueAtTime(82, now);
  subTri.frequency.exponentialRampToValueAtTime(46, now + 0.34);

  subSine.type = 'sine';
  subSine.frequency.setValueAtTime(82, now);
  subSine.frequency.exponentialRampToValueAtTime(46, now + 0.34);

  subGain.gain.setValueAtTime(0.0001, now);
  subGain.gain.linearRampToValueAtTime(0.72, now + 0.015);
  subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);

  subTri.connect(subFilter);
  subSine.connect(subFilter);
  subFilter.connect(subGain);
  subGain.connect(masterGain);

  subTri.start(now);
  subSine.start(now);
  subTri.stop(now + 0.48);
  subSine.stop(now + 0.48);

  // 2. Warm analog chord (F#3, C#4, E4, G#4, B4) with lowpass sweep (1800Hz -> 420Hz)
  const chordStart = now + Math.max(0, chordDelaySec);
  const chordBus = ctx.createGain();
  const chordFilter = ctx.createBiquadFilter();
  chordFilter.type = 'lowpass';
  chordFilter.Q.setValueAtTime(1.1, chordStart);
  chordFilter.frequency.setValueAtTime(1800, chordStart);
  chordFilter.frequency.exponentialRampToValueAtTime(420, chordStart + 1.15);

  chordBus.gain.setValueAtTime(0.0001, chordStart);
  chordBus.gain.linearRampToValueAtTime(0.55, chordStart + 0.08);
  chordBus.gain.exponentialRampToValueAtTime(0.0001, chordStart + 1.38);

  chordFilter.connect(chordBus);
  chordBus.connect(masterGain);

  getCelebrationChimeChordHz(festivalThemeId).forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const voiceGain = ctx.createGain();
    const detuneCents = (idx - 2) * 3.5;

    osc.type = idx < 2 ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, chordStart);
    osc.detune.setValueAtTime(detuneCents, chordStart);

    const voiceLevel = 0.28 / (1 + idx * 0.14);
    voiceGain.gain.setValueAtTime(0.0001, chordStart);
    voiceGain.gain.linearRampToValueAtTime(voiceLevel, chordStart + 0.04 + idx * 0.018);
    voiceGain.gain.exponentialRampToValueAtTime(0.0001, chordStart + 1.32);

    osc.connect(voiceGain);
    voiceGain.connect(chordFilter);

    osc.start(chordStart);
    osc.stop(chordStart + 1.36);
  });
}

export function startKlyxIntroChime(options?: KlyxIntroChimeOptions): KlyxIntroChimeHandle {
  const noopHandle: KlyxIntroChimeHandle = {
    started: false,
    blocked: false,
    unlock: async () => false,
    stop: () => {},
  };

  if (options?.enabled === false) return noopHandle;
  if (prefersReducedMotion()) return noopHandle;

  try {
    const prefs = loadAppPreferences();
    if (prefs.introSoundEnabled === false) return noopHandle;
  } catch {
    // Ignore storage read errors
  }

  const AudioCtx = getAudioContextCtor();
  if (!AudioCtx) return noopHandle;

  const volume = options?.volume ?? 0.24;
  const chordDelaySec = Math.max(0, (options?.chordDelayMs ?? 550) / 1000);

  try {
    const ctx = new AudioCtx();
    let scheduled = false;
    let closed = false;
    let closeTimer: number | null = null;

    const closeSoon = (delayMs: number) => {
      if (closeTimer !== null) window.clearTimeout(closeTimer);
      closeTimer = window.setTimeout(() => {
        if (!closed) {
          closed = true;
          ctx.close().catch(() => {});
        }
      }, delayMs);
    };

    const triggerPlayback = (overrideChordDelaySec?: number) => {
      if (scheduled || closed) return;
      scheduled = true;
      const delay = overrideChordDelaySec ?? chordDelaySec;
      scheduleKlyxSynth(ctx, volume, delay, options?.festivalThemeId);
      closeSoon(Math.round((delay + 1.75) * 1000));
    };

    const stop = () => {
      if (closeTimer !== null) {
        window.clearTimeout(closeTimer);
        closeTimer = null;
      }
      if (!closed) {
        closed = true;
        ctx.close().catch(() => {});
      }
    };

    if (ctx.state === 'running') {
      triggerPlayback();
      return {
        started: true,
        blocked: false,
        unlock: async () => true,
        stop,
      };
    }

    // Attempt automatic resume; if browser autoplay policy blocks it, remain ready for 1-tap unlock
    let isBlocked = true;
    ctx
      .resume()
      .then(() => {
        if (!closed && ctx.state === 'running') {
          isBlocked = false;
          triggerPlayback();
        }
      })
      .catch(() => {
        isBlocked = true;
      });

    const unlock = async (): Promise<boolean> => {
      if (closed) return false;
      try {
        await ctx.resume();
        if (ctx.state === 'running') {
          isBlocked = false;
          // Play with tighter chord bloom when unlocked mid-intro
          triggerPlayback(0.12);
          return true;
        }
      } catch {
        // Still blocked
      }
      return false;
    };

    return {
      started: false,
      blocked: isBlocked,
      unlock,
      stop,
    };
  } catch {
    return noopHandle;
  }
}

export function playTaktIntroChime(options?: KlyxIntroChimeOptions): boolean {
  const handle = startKlyxIntroChime(options);
  return handle.started || handle.blocked;
}
