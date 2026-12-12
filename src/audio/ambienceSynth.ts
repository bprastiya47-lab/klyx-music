import { DEFAULT_AMBIENCE_MIX, type AmbienceId } from '../player/dspPro';

/**
 * TAKT v4.3 Procedural Web Audio Ambience Sound Synthesizer.
 * Generates genuine, natural acoustic ambience in parallel behind music:
 * - Hujan (Rain): Bandpass pink noise + soft water droplet modulation
 * - Kafe (Cafe): Warm low-pass room ambience with gentle organic swell
 * - Api Unggun (Fireplace): Warm low-end brown rumble + random wood crackle bursts
 * - Ombak Laut (Ocean): Slow LFO-modulated filtered surf waves
 * - Brown Noise & Pink Noise: Pure calibrated focus & sleep noise
 */

export function generatePinkNoiseSamples(length: number): Float32Array {
  const out = new Float32Array(length);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
    b6 = white * 0.115926;
  }
  return out;
}

export function generateBrownNoiseSamples(length: number): Float32Array {
  const out = new Float32Array(length);
  let last = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    out[i] = Math.max(-1, Math.min(1, last * 3.4));
  }
  return out;
}

export function generateWhiteNoiseSamples(length: number): Float32Array {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    out[i] = (Math.random() * 2 - 1) * 0.28;
  }
  return out;
}

export function generateCrackleSamples(length: number): Float32Array {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const r = Math.random();
    if (r > 0.9982) {
      out[i] = (Math.random() * 2 - 1) * 0.95;
    } else if (r > 0.994) {
      out[i] = (Math.random() * 2 - 1) * 0.25;
    } else {
      out[i] = 0;
    }
  }
  return out;
}

interface ActiveChannelNodes {
  gain: GainNode;
  sources: AudioScheduledSourceNode[];
  nodes: AudioNode[];
}

export class AmbienceSynthesizer {
  private ctx: AudioContext | null = null;
  private channels = new Map<AmbienceId, ActiveChannelNodes>();
  private volumes: Record<AmbienceId, number> = { ...DEFAULT_AMBIENCE_MIX.volumes };

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private buildAudioBuffer(ctx: AudioContext, samples: Float32Array): AudioBuffer {
    const buf = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    buf.getChannelData(0).set(samples);
    return buf;
  }

  private startChannel(id: AmbienceId, initialGain: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const sampleRate = ctx.sampleRate;
    const len = sampleRate * 4; // 4-second seamless loop
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    masterGain.gain.setTargetAtTime(initialGain, ctx.currentTime, 0.08);
    masterGain.connect(ctx.destination);

    const sources: AudioScheduledSourceNode[] = [];
    const nodes: AudioNode[] = [masterGain];

    if (id === 'rain') {
      const src = ctx.createBufferSource();
      src.buffer = this.buildAudioBuffer(ctx, generatePinkNoiseSamples(len));
      src.loop = true;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1250;
      bp.Q.value = 0.65;

      const dropSrc = ctx.createBufferSource();
      dropSrc.buffer = this.buildAudioBuffer(ctx, generateCrackleSamples(len));
      dropSrc.loop = true;

      const dropFilter = ctx.createBiquadFilter();
      dropFilter.type = 'bandpass';
      dropFilter.frequency.value = 3400;
      dropFilter.Q.value = 2.4;

      const dropGain = ctx.createGain();
      dropGain.gain.value = 0.14;

      src.connect(bp);
      bp.connect(masterGain);

      dropSrc.connect(dropFilter);
      dropFilter.connect(dropGain);
      dropGain.connect(masterGain);

      src.start();
      dropSrc.start();
      sources.push(src, dropSrc);
      nodes.push(bp, dropFilter, dropGain);
    } else if (id === 'cafe') {
      const src = ctx.createBufferSource();
      src.buffer = this.buildAudioBuffer(ctx, generatePinkNoiseSamples(len));
      src.loop = true;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 460;
      lp.Q.value = 0.8;

      const warmth = ctx.createBiquadFilter();
      warmth.type = 'peaking';
      warmth.frequency.value = 240;
      warmth.gain.value = 3.5;

      src.connect(lp);
      lp.connect(warmth);
      warmth.connect(masterGain);
      src.start();
      sources.push(src);
      nodes.push(lp, warmth);
    } else if (id === 'fireplace') {
      const rumble = ctx.createBufferSource();
      rumble.buffer = this.buildAudioBuffer(ctx, generateBrownNoiseSamples(len));
      rumble.loop = true;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 190;

      const crackle = ctx.createBufferSource();
      crackle.buffer = this.buildAudioBuffer(ctx, generateCrackleSamples(len));
      crackle.loop = true;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1800;

      const crackleGain = ctx.createGain();
      crackleGain.gain.value = 0.32;

      rumble.connect(lp);
      lp.connect(masterGain);

      crackle.connect(hp);
      hp.connect(crackleGain);
      crackleGain.connect(masterGain);

      rumble.start();
      crackle.start();
      sources.push(rumble, crackle);
      nodes.push(lp, hp, crackleGain);
    } else if (id === 'ocean') {
      const src = ctx.createBufferSource();
      src.buffer = this.buildAudioBuffer(ctx, generatePinkNoiseSamples(len));
      src.loop = true;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 420;

      const waveGain = ctx.createGain();
      waveGain.gain.value = 0.62;

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.12; // ~8.3s gentle ocean wave cycle

      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = 0.36;

      lfo.connect(lfoDepth);
      lfoDepth.connect(waveGain.gain);

      src.connect(lp);
      lp.connect(waveGain);
      waveGain.connect(masterGain);

      src.start();
      lfo.start();
      sources.push(src, lfo);
      nodes.push(lp, waveGain, lfoDepth);
    } else if (id === 'brown-noise') {
      const src = ctx.createBufferSource();
      src.buffer = this.buildAudioBuffer(ctx, generateBrownNoiseSamples(len));
      src.loop = true;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 560;

      src.connect(lp);
      lp.connect(masterGain);
      src.start();
      sources.push(src);
      nodes.push(lp);
    } else if (id === 'white-noise') {
      const src = ctx.createBufferSource();
      src.buffer = this.buildAudioBuffer(ctx, generateWhiteNoiseSamples(len));
      src.loop = true;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 6400;

      src.connect(lp);
      lp.connect(masterGain);
      src.start();
      sources.push(src);
      nodes.push(lp);
    } else {
      // pink-noise
      const src = ctx.createBufferSource();
      src.buffer = this.buildAudioBuffer(ctx, generatePinkNoiseSamples(len));
      src.loop = true;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3200;

      src.connect(lp);
      lp.connect(masterGain);
      src.start();
      sources.push(src);
      nodes.push(lp);
    }

    this.channels.set(id, { gain: masterGain, sources, nodes });
  }

  private stopChannel(id: AmbienceId): void {
    const active = this.channels.get(id);
    if (!active) return;
    this.channels.delete(id);

    for (const s of active.sources) {
      try {
        s.stop();
        s.disconnect();
      } catch {
        // Ignore
      }
    }
    for (const n of active.nodes) {
      try {
        n.disconnect();
      } catch {
        // Ignore
      }
    }

    if (this.channels.size === 0 && this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
  }

  public setChannelVolume(id: AmbienceId, volumePercent: number): void {
    const clamped = Math.max(0, Math.min(100, Math.round(volumePercent)));
    this.volumes[id] = clamped;

    if (clamped <= 0) {
      this.stopChannel(id);
      return;
    }

    const linearGain = (clamped / 100) * 0.45;
    const existing = this.channels.get(id);
    if (existing && this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      existing.gain.gain.setTargetAtTime(linearGain, this.ctx.currentTime, 0.06);
    } else {
      this.startChannel(id, linearGain);
    }
  }

  public getVolumes(): Record<AmbienceId, number> {
    return { ...this.volumes };
  }

  public getActiveCount(): number {
    return Object.values(this.volumes).filter((v) => v > 0).length;
  }

  public stopAll(): void {
    const ids = Object.keys(this.volumes) as AmbienceId[];
    for (const id of ids) {
      this.volumes[id] = 0;
      this.stopChannel(id);
    }
  }
}

export const ambienceSynth = new AmbienceSynthesizer();

// ============================================================================
// Study Mode — Smart Pomodoro 25/5 or 50/10 Focus Timer + Ambience Synth + Social Blocker
// ============================================================================

export const POMODORO_FOCUS_SEC = 25 * 60;
export const POMODORO_BREAK_SEC = 5 * 60;
export const POMODORO_50_FOCUS_SEC = 50 * 60;
export const POMODORO_50_BREAK_SEC = 10 * 60;

export type StudyPhase = 'focus' | 'break';
export type StudyFocusMinutes = 25 | 50;

export interface StudyModeStatus {
  active: boolean;
  phase: StudyPhase;
  focusDurationMinutes: StudyFocusMinutes;
  remainingSec: number;
  completedSessions: number;
  blockSocialNotifications: boolean;
  ambiencePreset: 'rain' | 'cafe' | 'white-noise' | 'silent';
}

const studyListeners = new Set<(status: StudyModeStatus) => void>();

let studyStatus: StudyModeStatus = {
  active: false,
  phase: 'focus',
  focusDurationMinutes: 25,
  remainingSec: POMODORO_FOCUS_SEC,
  completedSessions: 0,
  blockSocialNotifications: true,
  ambiencePreset: 'rain',
};

export function getStudyModeStatus(): StudyModeStatus {
  return { ...studyStatus };
}

/**
 * Returns `true` when Study Mode is actively suppressing social notifications & DMs.
 */
export function isSocialNotificationsBlockedByStudyMode(): boolean {
  return studyStatus.active && studyStatus.blockSocialNotifications;
}

export function updateStudyModeStatus(patch: Partial<StudyModeStatus>): StudyModeStatus {
  studyStatus = { ...studyStatus, ...patch };
  for (const fn of studyListeners) {
    try {
      fn({ ...studyStatus });
    } catch {
      // Ignore subscriber errors
    }
  }
  return { ...studyStatus };
}

/**
 * Starts a Smart Study Session (25/5 or 50/10 Pomodoro block) synchronized with
 * optional rain/cafe ambience from `ambienceSynth`.
 */
export function startSmartStudySession(
  focusMinutes: StudyFocusMinutes = 25,
  ambiencePreset: StudyModeStatus['ambiencePreset'] = 'rain'
): StudyModeStatus {
  const focusSec = focusMinutes === 50 ? POMODORO_50_FOCUS_SEC : POMODORO_FOCUS_SEC;
  if (ambiencePreset === 'rain') {
    ambienceSynth.setChannelVolume('rain', 36);
    ambienceSynth.setChannelVolume('cafe', 0);
    ambienceSynth.setChannelVolume('white-noise', 0);
  } else if (ambiencePreset === 'cafe') {
    ambienceSynth.setChannelVolume('cafe', 32);
    ambienceSynth.setChannelVolume('rain', 0);
    ambienceSynth.setChannelVolume('white-noise', 0);
  } else if (ambiencePreset === 'white-noise') {
    ambienceSynth.setChannelVolume('white-noise', 26);
    ambienceSynth.setChannelVolume('rain', 0);
    ambienceSynth.setChannelVolume('cafe', 0);
  } else {
    ambienceSynth.setChannelVolume('rain', 0);
    ambienceSynth.setChannelVolume('cafe', 0);
    ambienceSynth.setChannelVolume('white-noise', 0);
  }

  return updateStudyModeStatus({
    active: true,
    phase: 'focus',
    focusDurationMinutes: focusMinutes,
    remainingSec: focusSec,
    ambiencePreset,
  });
}

export function stopSmartStudySession(): StudyModeStatus {
  ambienceSynth.setChannelVolume('rain', 0);
  ambienceSynth.setChannelVolume('cafe', 0);
  ambienceSynth.setChannelVolume('white-noise', 0);
  const resetSec =
    studyStatus.focusDurationMinutes === 50 ? POMODORO_50_FOCUS_SEC : POMODORO_FOCUS_SEC;
  return updateStudyModeStatus({
    active: false,
    phase: 'focus',
    remainingSec: resetSec,
  });
}

export function advanceStudyPomodoroTick(): StudyModeStatus {
  if (!studyStatus.active) return getStudyModeStatus();
  if (studyStatus.remainingSec > 1) {
    return updateStudyModeStatus({ remainingSec: studyStatus.remainingSec - 1 });
  }
  const focusSec =
    studyStatus.focusDurationMinutes === 50 ? POMODORO_50_FOCUS_SEC : POMODORO_FOCUS_SEC;
  const breakSec =
    studyStatus.focusDurationMinutes === 50 ? POMODORO_50_BREAK_SEC : POMODORO_BREAK_SEC;

  // Phase transition: Focus (25m/50m) -> Break (5m/10m) -> Focus
  if (studyStatus.phase === 'focus') {
    return updateStudyModeStatus({
      phase: 'break',
      remainingSec: breakSec,
      completedSessions: studyStatus.completedSessions + 1,
    });
  }
  return updateStudyModeStatus({
    phase: 'focus',
    remainingSec: focusSec,
  });
}

export function subscribeStudyMode(listener: (status: StudyModeStatus) => void): () => void {
  studyListeners.add(listener);
  listener({ ...studyStatus });
  return () => {
    studyListeners.delete(listener);
  };
}

export function getSharedAmbienceSynth(): AmbienceSynthesizer {
  return ambienceSynth;
}
