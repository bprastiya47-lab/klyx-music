import { loadAppPreferences } from '../utils/appPreferences';
import type { FestivalThemeId } from '../utils/festivalThemes';

/**
 * ReFourX v13 Two-Stage Acoustic Startup Chime (Zero-Dependency Web Audio API):
 * - Stage 1 (Ribbons meet & knot locks): Warm muted acoustic fundamental resonance (D3 + A3 soft felt harmonic)
 * - Stage 2 (Electric lime bevel gleam & ReFourX reveal): Crisp bright brief acoustic harmonic shimmer
 * - Strictly honors system silent/mute preferences, prefers-reduced-motion, and NEVER interrupts
 *   active audio/music playback.
 */

// Crisp modern acoustic major-9 / fifth shimmer (D4, A4, E5, F#5)
const ACOUSTIC_CHORD_HZ = [293.66, 440.0, 659.25, 739.99] as const;

export function getCelebrationChimeChordHz(themeId?: FestivalThemeId | null): readonly number[] {
  switch (themeId) {
    case 'islamic':
      return [293.66, 440.0, 587.33, 739.99];
    case 'imlek':
      return [293.66, 329.63, 369.99, 440.0, 493.88];
    case 'new-year':
    case 'birthday':
      return [293.66, 440.0, 554.37, 659.25, 880.0];
    case 'christmas':
      return [261.63, 329.63, 392.0, 493.88, 587.33];
    case 'independence-id':
      return [293.66, 369.99, 440.0, 587.33];
    default:
      return ACOUSTIC_CHORD_HZ;
  }
}

export interface KlyxIntroChimeOptions {
  enabled?: boolean;
  volume?: number;
  /** Delay in ms before Stage 1 soft fundamental resonance (ribbon wings meeting). */
  lockDelayMs?: number;
  /** Delay in ms before Stage 2 bright harmonic shimmer (electric lime bevel gleam). */
  chordDelayMs?: number;
  /** Optional active celebration theme to color the harmonic voicing. */
  festivalThemeId?: FestivalThemeId | null;
  /** Explicit flag indicating active music playback; when true, chime skips cleanly. */
  isMediaPlaying?: boolean;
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

/**
 * Detects whether any <audio> or <video> element is actively playing audible media,
 * ensuring the intro chime never interrupts or clashes with ongoing music playback.
 */
export function isActiveMediaPlaying(explicitFlag?: boolean): boolean {
  if (explicitFlag === true) return true;
  if (typeof document === 'undefined') return false;
  try {
    const mediaNodes = document.querySelectorAll<HTMLMediaElement>('audio, video');
    for (let i = 0; i < mediaNodes.length; i++) {
      const el = mediaNodes[i];
      if (!el.paused && !el.ended && !el.muted && el.volume > 0 && el.readyState >= 2) {
        return true;
      }
    }
  } catch {
    // Ignore DOM query errors in non-browser environments
  }
  return false;
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

function scheduleTwoStageAcousticChime(
  ctx: AudioContext,
  volume: number,
  lockDelaySec: number,
  chordDelaySec: number,
  festivalThemeId?: FestivalThemeId | null
): void {
  const now = ctx.currentTime + 0.015;
  const masterGain = ctx.createGain();
  const vol = Math.max(0.04, Math.min(0.26, volume));

  masterGain.gain.setValueAtTime(0.0001, now);
  masterGain.gain.linearRampToValueAtTime(vol, now + 0.025);
  masterGain.gain.setValueAtTime(vol, now + chordDelaySec + 0.45);
  masterGain.gain.exponentialRampToValueAtTime(0.0001, now + chordDelaySec + 0.96);
  masterGain.connect(ctx.destination);

  // Stage 1: Soft warm acoustic fundamental resonance as the folded titanium ribbons meet
  const stage1Start = now + Math.max(0, lockDelaySec);
  const fundBus = ctx.createGain();
  const fundFilter = ctx.createBiquadFilter();
  fundFilter.type = 'lowpass';
  fundFilter.frequency.setValueAtTime(520, stage1Start);
  fundFilter.frequency.exponentialRampToValueAtTime(190, stage1Start + 0.34);

  fundBus.gain.setValueAtTime(0.0001, stage1Start);
  fundBus.gain.linearRampToValueAtTime(0.42, stage1Start + 0.018);
  fundBus.gain.exponentialRampToValueAtTime(0.0008, stage1Start + 0.38);

  fundFilter.connect(fundBus);
  fundBus.connect(masterGain);

  // D3 (146.83 Hz) warm fundamental + A3 (220.00 Hz) quiet fifth overtone
  [
    { freq: 146.83, type: 'sine' as OscillatorType, gain: 0.72 },
    { freq: 220.0, type: 'triangle' as OscillatorType, gain: 0.24 },
  ].forEach((voice) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = voice.type;
    osc.frequency.setValueAtTime(voice.freq, stage1Start);
    g.gain.setValueAtTime(voice.gain, stage1Start);
    osc.connect(g);
    g.connect(fundFilter);
    osc.start(stage1Start);
    osc.stop(stage1Start + 0.4);
  });

  // Stage 2: Crisp bright brief acoustic harmonic shimmer as the 4 electric lime bevels gleam
  const stage2Start = now + Math.max(lockDelaySec + 0.08, chordDelaySec);
  const shimmerBus = ctx.createGain();
  const shimmerFilter = ctx.createBiquadFilter();
  shimmerFilter.type = 'lowpass';
  shimmerFilter.Q.setValueAtTime(0.9, stage2Start);
  shimmerFilter.frequency.setValueAtTime(3200, stage2Start);
  shimmerFilter.frequency.exponentialRampToValueAtTime(860, stage2Start + 0.72);

  shimmerBus.gain.setValueAtTime(0.0001, stage2Start);
  shimmerBus.gain.linearRampToValueAtTime(0.56, stage2Start + 0.014);
  shimmerBus.gain.exponentialRampToValueAtTime(0.0001, stage2Start + 0.86);

  shimmerFilter.connect(shimmerBus);
  shimmerBus.connect(masterGain);

  getCelebrationChimeChordHz(festivalThemeId).forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const voiceGain = ctx.createGain();
    const staggerSec = idx * 0.024;
    const voiceStart = stage2Start + staggerSec;

    osc.type = idx === 0 ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, voiceStart);
    osc.detune.setValueAtTime((idx - 1.5) * 1.8, voiceStart);

    const voiceLevel = 0.27 / (1 + idx * 0.2);
    voiceGain.gain.setValueAtTime(0.0001, voiceStart);
    voiceGain.gain.linearRampToValueAtTime(voiceLevel, voiceStart + 0.012);
    voiceGain.gain.exponentialRampToValueAtTime(0.0001, voiceStart + 0.78);

    osc.connect(voiceGain);
    voiceGain.connect(shimmerFilter);

    osc.start(voiceStart);
    osc.stop(voiceStart + 0.82);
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
  if (isActiveMediaPlaying(options?.isMediaPlaying)) return noopHandle;

  try {
    const prefs = loadAppPreferences();
    if (prefs.introSoundEnabled === false) return noopHandle;
  } catch {
    // Ignore storage read errors
  }

  const AudioCtx = getAudioContextCtor();
  if (!AudioCtx) return noopHandle;

  const volume = options?.volume ?? 0.2;
  const lockDelaySec = Math.max(0, (options?.lockDelayMs ?? 120) / 1000);
  const chordDelaySec = Math.max(0, (options?.chordDelayMs ?? 480) / 1000);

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

    const triggerPlayback = (overrideLockSec?: number, overrideChordSec?: number) => {
      if (scheduled || closed) return;
      if (isActiveMediaPlaying(options?.isMediaPlaying)) {
        stop();
        return;
      }
      scheduled = true;
      const lDelay = overrideLockSec ?? lockDelaySec;
      const cDelay = overrideChordSec ?? chordDelaySec;
      scheduleTwoStageAcousticChime(ctx, volume, lDelay, cDelay, options?.festivalThemeId);
      closeSoon(Math.round((cDelay + 1.15) * 1000));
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
      if (closed || isActiveMediaPlaying(options?.isMediaPlaying)) return false;
      try {
        await ctx.resume();
        if (ctx.state === 'running') {
          isBlocked = false;
          triggerPlayback(0.02, 0.14);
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
