import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import {
  applyFxPreset,
  applyNightComfortEqTrim,
  classifyAudioOutputCategory,
  DEFAULT_DSP_PRO_STATE,
  DEFAULT_PARAMETRIC_EQ_BANDS,
  detectActiveAudioOutputLabel,
  EQ_10_BAND_FREQUENCIES,
  generateImpulseResponseSamples,
  getDeviceEqProfile,
  isNightComfortHours,
  mapTenBandToFiveBandEq,
  recommendAutoEqForOutput,
  sanitizeParametricEqBand,
  saveDeviceEqProfile,
  type AudioOutputCategory,
  type DspProState,
  type FxPresetId,
  computeSmartLevelingGain,
  type ParametricEqBand,
  type ReverbRoomType,
} from '../../player/dspPro';
import {
  applyAudioVibePresetToState,
  mapVibePresetToAndroidNative,
  type AudioVibePresetId,
} from '../../player/audioVibeLab';
import {
  computeKaraokeVocalRemoverParams,
  computeSCurveEnvelopeVolume,
  matchAutoEqForBluetoothDevice,
  TrackLoudnessNormalizer,
} from '../../features/v9/audio/proAudioDspEngine';
import type { NativeAndroidPlayerEngine } from '../../player/engine/nativeAndroid';
import {
  applyBoosterGainRamp,
  applyBoosterLimiterSafety,
  attachBoosterChain,
  clampBoostPercent,
  clearTrackBoostPercent,
  getTrackBoostPercent,
  isLimiterActivelyReducing,
  loadLastSavedBoostPercent,
  resolveStartupBoostPercent,
  saveLastBoostPercent,
  saveTrackBoostPercent,
  type BoosterCompressorNodeLike,
  type BoosterGainNodeLike,
} from '../../player/volumeBooster';
import { prefetchResolve } from '../../services/musicEngine';
import { EQ_PRESETS, type EqPresetId, type Track } from '../../types/music';
import { resolveEffectiveQuality, type AudioQuality } from '../../utils/appPreferences';
import { readSafeStorage, writeSafeStorage } from '../../utils/safeStorage';

const EQ_STORAGE_KEY = 'takt_eq_settings_v1';

// Tiny silent 1-sample WAV used to unlock Safari/iOS/mobile HTMLAudioElement on the first user gesture
const SILENT_PRIME_WAV =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

interface StoredEq {
  enabled: boolean;
  preset: EqPresetId;
  gains: [number, number, number, number, number];
  gains10?: number[];
}

export function expandFiveToTenBand(g5: [number, number, number, number, number]): number[] {
  return [g5[0], g5[0], g5[1], g5[1], g5[2], g5[2], g5[3], g5[3], g5[4], g5[4]];
}

export function loadStoredEq(): StoredEq {
  try {
    const raw = readSafeStorage(EQ_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StoredEq;
      if (Array.isArray(parsed.gains10) && parsed.gains10.length === 10) {
        return {
          ...parsed,
          gains: mapTenBandToFiveBandEq(parsed.gains10),
          gains10: parsed.gains10,
        };
      }
      if (Array.isArray(parsed.gains) && parsed.gains.length === 5) {
        return {
          ...parsed,
          gains10: expandFiveToTenBand(parsed.gains),
        };
      }
    }
  } catch {
    // Default flat
  }
  return {
    enabled: true,
    preset: 'flat',
    gains: [0, 0, 0, 0, 0],
    gains10: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };
}

/**
 * Applies smooth S-curve equal-power crossfade volume envelope on an active HTMLAudioElement.
 */
export function applyCrossfadeEnvelope(
  el: HTMLAudioElement,
  currentTimeSec: number,
  bestDurationSec: number,
  crossfadeSec: number,
  baseVolume: number
): void {
  if (crossfadeSec <= 0 || bestDurationSec <= crossfadeSec * 2 + 2) return;
  const targetVol = computeSCurveEnvelopeVolume(
    currentTimeSec,
    bestDurationSec,
    crossfadeSec,
    baseVolume
  );
  if (Math.abs(el.volume - targetVol) > 0.015) {
    el.volume = targetVol;
  }
}

export const VOICE_DUCK_GAIN = 0.15;
export const VOICE_DUCK_RAMP_SEC = 0.15;
export const VOICE_RESTORE_RAMP_SEC = 0.22;

/**
 * Pure helper computing target linear gain and ramp duration for Voice Assistant "X" audio ducking.
 */
export function computeVoiceDuckingParams(ducked: boolean): {
  targetGain: number;
  rampSec: number;
} {
  return ducked
    ? { targetGain: VOICE_DUCK_GAIN, rampSec: VOICE_DUCK_RAMP_SEC }
    : { targetGain: 1.0, rampSec: VOICE_RESTORE_RAMP_SEC };
}

export interface UseAudioGraphParams {
  currentTrack: Track | null;
  isPlaying: boolean;
  queue: Track[];
  queueIndex: number;
  boostRemember: boolean;
  youtubeVideoActive: boolean;
  dspAudioRef: MutableRefObject<HTMLAudioElement | null>;
  directAudioRef: MutableRefObject<HTMLAudioElement | null>;
  activeChannelRef: MutableRefObject<'dsp' | 'direct' | 'youtube' | 'native'>;
  nativeEngineRef: MutableRefObject<NativeAndroidPlayerEngine | null>;
  extraDataSaverRef: MutableRefObject<boolean>;
  audioQualityRef: MutableRefObject<AudioQuality>;
  setPlaybackRateRef: MutableRefObject<(rate: number) => void>;
}

/**
 * Manages the Web Audio DSP Pro 10-band EQ + Volume Booster + Limiter graph,
 * Studio live audio capture tap, gapless queue pre-resolution, and mobile audio element priming.
 */
export function useAudioGraph({
  currentTrack,
  isPlaying,
  queue,
  queueIndex,
  boostRemember,
  youtubeVideoActive,
  dspAudioRef,
  directAudioRef,
  activeChannelRef,
  nativeEngineRef,
  extraDataSaverRef,
  audioQualityRef,
  setPlaybackRateRef,
}: UseAudioGraphParams) {
  const initialEq = useRef<StoredEq>(loadStoredEq());
  const [eqEnabled, setEqEnabledState] = useState<boolean>(initialEq.current.enabled);
  const [eqPreset, setEqPreset] = useState<EqPresetId>(initialEq.current.preset);
  const [eqGains, setEqGains] = useState<[number, number, number, number, number]>(
    initialEq.current.gains
  );
  const [eq10Gains, setEq10Gains] = useState<number[]>(
    initialEq.current.gains10 || expandFiveToTenBand(initialEq.current.gains)
  );
  const [dspPro, setDspPro] = useState<DspProState>({
    ...DEFAULT_DSP_PRO_STATE,
    gains10: initialEq.current.gains10 || expandFiveToTenBand(initialEq.current.gains),
  });

  // Volume Booster state (K19-K22): defaults to 100% on startup unless user enables remember
  const [boostPercent, setBoostPercentState] = useState<number>(() =>
    resolveStartupBoostPercent(loadLastSavedBoostPercent(), boostRemember)
  );
  const [boostLimiterActive, setBoostLimiterActive] = useState(false);
  const [nativeBoostUnsupported, setNativeBoostUnsupported] = useState(false);
  const [perTrackBoostPercent, setPerTrackBoostPercent] = useState<number | null>(null);

  // Pillar 3: Smart Volume Leveling, Adaptive Night Comfort (>22:00), & Per-Device Output Auto-EQ
  const [smartLevelingEnabled, setSmartLevelingEnabled] = useState<boolean>(true);
  const [nightComfortActive, setNightComfortActive] = useState<boolean>(() => isNightComfortHours());
  const [activeAudioDeviceLabel, setActiveAudioDeviceLabel] = useState<string>('Speaker Perangkat');
  const [activeAudioDeviceCategory, setActiveAudioDeviceCategory] =
    useState<AudioOutputCategory>('speaker');
  const [autoDeviceEqEnabled, setAutoDeviceEqEnabled] = useState<boolean>(true);
  const loudnessNormalizerRef = useRef<TrackLoudnessNormalizer>(new TrackLoudnessNormalizer());

  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);
  const filterNodesRef = useRef<BiquadFilterNode[]>([]);
  const parametricNodesRef = useRef<BiquadFilterNode[]>([]);
  const bassBoostNodeRef = useRef<BiquadFilterNode | null>(null);
  const lofiFilterNodeRef = useRef<BiquadFilterNode | null>(null);
  const vocalNotchNodeRef = useRef<BiquadFilterNode | null>(null);
  const vocalBassPreserveNodeRef = useRef<BiquadFilterNode | null>(null);
  const karaokeCrossGainLRef = useRef<GainNode | null>(null);
  const karaokeCrossGainRRef = useRef<GainNode | null>(null);
  const convolverNodeRef = useRef<ConvolverNode | null>(null);
  const convolverRoomRef = useRef<ReverbRoomType>('room');
  const reverbDryGainRef = useRef<GainNode | null>(null);
  const reverbWetGainRef = useRef<GainNode | null>(null);
  const eightDPannerRef = useRef<StereoPannerNode | null>(null);
  const eightDLfoDepthRef = useRef<GainNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const captureDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const captureDestCtxRef = useRef<AudioContext | null>(null);
  const boostGainNodeRef = useRef<BoosterGainNodeLike | null>(null);
  const boostLimiterNodeRef = useRef<BoosterCompressorNodeLike | null>(null);
  const voiceDuckGainNodeRef = useRef<GainNode | null>(null);
  const voiceDuckActiveRef = useRef<boolean>(false);
  const preDuckHtmlVolumeRef = useRef<{ dsp: number; direct: number }>({ dsp: 1, direct: 1 });
  const voiceDuckRafRef = useRef<number | null>(null);
  const [voiceDuckingActive, setVoiceDuckingActive] = useState<boolean>(false);

  const eqEnabledRef = useRef(eqEnabled);
  const eqGainsRef = useRef(eqGains);
  const eq10GainsRef = useRef(eq10Gains);
  const dspProRef = useRef(dspPro);
  const boostPercentRef = useRef(boostPercent);
  const audioPrimedRef = useRef(false);

  eqEnabledRef.current = eqEnabled;
  eqGainsRef.current = eqGains;
  eq10GainsRef.current = eq10Gains;
  dspProRef.current = dspPro;
  boostPercentRef.current = boostPercent;

  const syncDspProNodes = useCallback((state: DspProState) => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    const now = ctx.currentTime;
    const bypassed = Boolean(state.abBypassEnabled);

    // Sync 10-band EQ filters respecting A/B Bypass & Parametric mode
    const eqFilters = filterNodesRef.current;
    if (eqFilters.length === 10) {
      const use10Band = eqEnabledRef.current && !bypassed && !state.parametricEnabled;
      eqFilters.forEach((filter, idx) => {
        filter.gain.setTargetAtTime(use10Band ? (state.gains10[idx] ?? 0) : 0, now, 0.015);
      });
    }

    // Sync Parametric EQ bands (frequency, Q, gain, filter type)
    const pNodes = parametricNodesRef.current;
    const pBands = state.parametricBands ?? DEFAULT_PARAMETRIC_EQ_BANDS;
    if (pNodes.length === pBands.length) {
      const useParametric = eqEnabledRef.current && !bypassed && Boolean(state.parametricEnabled);
      pNodes.forEach((node, idx) => {
        const band = sanitizeParametricEqBand(pBands[idx]);
        if (node.type !== band.type) {
          node.type = band.type;
        }
        node.frequency.setTargetAtTime(band.frequency, now, 0.015);
        node.Q.setTargetAtTime(band.q, now, 0.015);
        node.gain.setTargetAtTime(useParametric && band.enabled ? band.gainDb : 0, now, 0.015);
      });
    }

    if (bassBoostNodeRef.current) {
      bassBoostNodeRef.current.gain.setTargetAtTime(
        bypassed ? 0 : Math.max(0, Math.min(12, state.bassBoostDb)),
        now,
        0.02
      );
    }

    if (lofiFilterNodeRef.current) {
      if (!bypassed && state.lofiRadioEnabled) {
        lofiFilterNodeRef.current.type = 'lowpass';
        lofiFilterNodeRef.current.frequency.setTargetAtTime(2600, now, 0.03);
        lofiFilterNodeRef.current.Q.setTargetAtTime(1.4, now, 0.03);
      } else {
        lofiFilterNodeRef.current.type = 'lowpass';
        lofiFilterNodeRef.current.frequency.setTargetAtTime(20000, now, 0.03);
        lofiFilterNodeRef.current.Q.setTargetAtTime(0.7, now, 0.03);
      }
    }

    const karaokeParams = computeKaraokeVocalRemoverParams(bypassed ? 0 : state.vocalDucking);
    if (karaokeCrossGainLRef.current && karaokeCrossGainRRef.current) {
      karaokeCrossGainLRef.current.gain.setTargetAtTime(karaokeParams.crossCancelGain, now, 0.025);
      karaokeCrossGainRRef.current.gain.setTargetAtTime(karaokeParams.crossCancelGain, now, 0.025);
    }
    if (vocalNotchNodeRef.current) {
      vocalNotchNodeRef.current.gain.setTargetAtTime(karaokeParams.centerNotchDb, now, 0.025);
    }
    if (vocalBassPreserveNodeRef.current) {
      vocalBassPreserveNodeRef.current.gain.setTargetAtTime(
        karaokeParams.lowBassMakeUpDb,
        now,
        0.025
      );
    }

    if (convolverNodeRef.current && convolverRoomRef.current !== state.reverbRoom) {
      convolverRoomRef.current = state.reverbRoom;
      const ir = generateImpulseResponseSamples(ctx.sampleRate, state.reverbRoom);
      const buf = ctx.createBuffer(2, ir.length, ctx.sampleRate);
      buf.getChannelData(0).set(ir.left);
      buf.getChannelData(1).set(ir.right);
      convolverNodeRef.current.buffer = buf;
    }
    if (reverbDryGainRef.current && reverbWetGainRef.current) {
      const wet = bypassed ? 0 : Math.max(0, Math.min(1, state.reverbMix / 100)) * 0.72;
      reverbDryGainRef.current.gain.setTargetAtTime(1 - wet * 0.35, now, 0.03);
      reverbWetGainRef.current.gain.setTargetAtTime(wet, now, 0.03);
    }

    if (eightDLfoDepthRef.current) {
      const depth =
        !bypassed && state.eightDEnabled
          ? Math.max(0.55, Math.min(0.92, (state.spatialWidth || 85) / 100))
          : 0;
      eightDLfoDepthRef.current.gain.setTargetAtTime(depth, now, 0.08);
    }
    if ((bypassed || !state.eightDEnabled) && eightDPannerRef.current) {
      eightDPannerRef.current.pan.setTargetAtTime(0, now, 0.08);
    }
  }, []);

  const syncEqFilters = useCallback(
    (enabled: boolean, gains10: readonly number[]) => {
      const bypassed = Boolean(dspProRef.current.abBypassEnabled);
      const effectiveEnabled = enabled && !bypassed;
      const gains5 = mapTenBandToFiveBandEq(gains10);
      if (nativeEngineRef.current) {
        nativeEngineRef.current.applyEq(effectiveEnabled ? gains5 : [0, 0, 0, 0, 0]);
      }
      const ctx = audioCtxRef.current;
      const filters = filterNodesRef.current;
      if (!ctx || filters.length !== 10) return;
      const now = ctx.currentTime;
      const use10Band = effectiveEnabled && !dspProRef.current.parametricEnabled;
      filters.forEach((filter, idx) => {
        filter.gain.setTargetAtTime(use10Band ? (gains10[idx] ?? 0) : 0, now, 0.015);
      });
    },
    [nativeEngineRef]
  );

  const ensureWebAudioGraph = useCallback(() => {
    const audio = dspAudioRef.current;
    if (!audio) return;

    if (!audioCtxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(audio);

      const filters = EQ_10_BAND_FREQUENCIES.map((freq, idx) => {
        const node = ctx.createBiquadFilter();
        node.type = idx === 0 ? 'lowshelf' : idx === 9 ? 'highshelf' : 'peaking';
        node.frequency.value = freq;
        node.Q.value = idx === 0 || idx === 9 ? 0.7 : 1.4;
        node.gain.value = eqEnabledRef.current ? (eq10GainsRef.current[idx] ?? 0) : 0;
        return node;
      });

      const bassBoost = ctx.createBiquadFilter();
      bassBoost.type = 'lowshelf';
      bassBoost.frequency.value = 80;
      bassBoost.gain.value = dspProRef.current.bassBoostDb;

      const lofiFilter = ctx.createBiquadFilter();
      lofiFilter.type = 'lowpass';
      lofiFilter.frequency.value = dspProRef.current.lofiRadioEnabled ? 2600 : 20000;

      const vocalNotch = ctx.createBiquadFilter();
      vocalNotch.type = 'peaking';
      vocalNotch.frequency.value = 1150;
      vocalNotch.Q.value = 1.1;
      vocalNotch.gain.value = 0;

      const vocalBassPreserve = ctx.createBiquadFilter();
      vocalBassPreserve.type = 'lowshelf';
      vocalBassPreserve.frequency.value = 135;
      vocalBassPreserve.gain.value = 0;

      const splitter = ctx.createChannelSplitter(2);
      const merger = ctx.createChannelMerger(2);
      const crossL = ctx.createGain();
      const crossR = ctx.createGain();
      crossL.gain.value = 0;
      crossR.gain.value = 0;

      const convolver = ctx.createConvolver();
      const ir = generateImpulseResponseSamples(ctx.sampleRate, dspProRef.current.reverbRoom);
      const irBuf = ctx.createBuffer(2, ir.length, ctx.sampleRate);
      irBuf.getChannelData(0).set(ir.left);
      irBuf.getChannelData(1).set(ir.right);
      convolver.buffer = irBuf;
      convolverRoomRef.current = dspProRef.current.reverbRoom;

      const dryGain = ctx.createGain();
      const wetGain = ctx.createGain();
      dryGain.gain.value = 1;
      wetGain.gain.value = 0;

      const reverbSum = ctx.createGain();

      const panner =
        typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.18;
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = 0;
      if (panner) {
        lfo.connect(lfoDepth);
        lfoDepth.connect(panner.pan);
        lfo.start();
      }

      const parametricBands = dspProRef.current.parametricBands ?? DEFAULT_PARAMETRIC_EQ_BANDS;
      const parametricNodes = parametricBands.map((rawBand) => {
        const band = sanitizeParametricEqBand(rawBand);
        const node = ctx.createBiquadFilter();
        node.type = band.type;
        node.frequency.value = band.frequency;
        node.Q.value = band.q;
        node.gain.value =
          eqEnabledRef.current &&
          !dspProRef.current.abBypassEnabled &&
          dspProRef.current.parametricEnabled &&
          band.enabled
            ? band.gainDb
            : 0;
        return node;
      });

      let prevNode: AudioNode = source;
      for (const f of filters) {
        prevNode.connect(f);
        prevNode = f;
      }
      for (const pf of parametricNodes) {
        prevNode.connect(pf);
        prevNode = pf;
      }
      prevNode.connect(bassBoost);
      bassBoost.connect(lofiFilter);
      lofiFilter.connect(vocalNotch);

      vocalNotch.connect(splitter);
      splitter.connect(merger, 0, 0);
      splitter.connect(merger, 1, 1);
      splitter.connect(crossL, 1);
      crossL.connect(merger, 0, 0);
      splitter.connect(crossR, 0);
      crossR.connect(merger, 0, 1);

      merger.connect(vocalBassPreserve);
      vocalBassPreserve.connect(dryGain);
      dryGain.connect(reverbSum);
      vocalBassPreserve.connect(convolver);
      convolver.connect(wetGain);
      wetGain.connect(reverbSum);

      const tailInput: AudioNode = panner ? (reverbSum.connect(panner), panner) : reverbSum;
      const voiceDuckGain = ctx.createGain();
      voiceDuckGain.gain.value = voiceDuckActiveRef.current ? VOICE_DUCK_GAIN : 1;
      tailInput.connect(voiceDuckGain);

      const boosterChain = attachBoosterChain(
        ctx,
        voiceDuckGain,
        ctx.destination,
        boostPercentRef.current
      );
      applyBoosterLimiterSafety(boosterChain.limiterNode, boostPercentRef.current);
      boostGainNodeRef.current = boosterChain.gainNode;
      boostLimiterNodeRef.current = boosterChain.limiterNode;
      voiceDuckGainNodeRef.current = voiceDuckGain;
      const meterAnalyser = boosterChain.meterAnalyser as unknown as AnalyserNode;

      audioCtxRef.current = ctx;
      sourceNodeRef.current = source;
      filterNodesRef.current = filters;
      parametricNodesRef.current = parametricNodes;
      bassBoostNodeRef.current = bassBoost;
      lofiFilterNodeRef.current = lofiFilter;
      vocalNotchNodeRef.current = vocalNotch;
      vocalBassPreserveNodeRef.current = vocalBassPreserve;
      karaokeCrossGainLRef.current = crossL;
      karaokeCrossGainRRef.current = crossR;
      convolverNodeRef.current = convolver;
      reverbDryGainRef.current = dryGain;
      reverbWetGainRef.current = wetGain;
      eightDPannerRef.current = panner;
      eightDLfoDepthRef.current = lfoDepth;
      analyserRef.current = meterAnalyser;

      syncDspProNodes(dspProRef.current);
    }

    if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
  }, [dspAudioRef, syncDspProNodes]);

  const closeAudioContext = useCallback(() => {
    if (audioCtxRef.current) {
      try {
        audioCtxRef.current.close().catch(() => {});
      } catch {
        // Ignore
      }
      audioCtxRef.current = null;
      sourceNodeRef.current = null;
      filterNodesRef.current = [];
      parametricNodesRef.current = [];
      analyserRef.current = null;
      voiceDuckGainNodeRef.current = null;
    }
  }, []);

  const persistEq = useCallback(
    (enabled: boolean, preset: EqPresetId, gains10: number[]) => {
      const gains5 = mapTenBandToFiveBandEq(gains10);
      writeSafeStorage(
        EQ_STORAGE_KEY,
        JSON.stringify({ enabled, preset, gains: gains5, gains10 })
      );
      syncEqFilters(enabled, gains10);
    },
    [syncEqFilters]
  );

  const setEqEnabled = useCallback(
    (enabled: boolean) => {
      setEqEnabledState(enabled);
      persistEq(enabled, eqPreset, eq10GainsRef.current);
    },
    [eqPreset, persistEq]
  );

  const setEqBandGain = useCallback(
    (bandIndex: number, gainDb: number) => {
      const clamped = Math.max(-12, Math.min(12, Math.round(gainDb * 2) / 2));
      setEq10Gains((prev) => {
        const next10 = [...prev];
        if (bandIndex >= 0 && bandIndex < 5) {
          next10[bandIndex * 2] = clamped;
          next10[bandIndex * 2 + 1] = clamped;
        }
        const next5 = mapTenBandToFiveBandEq(next10);
        setEqGains(next5);
        setDspPro((d) => ({ ...d, gains10: next10 }));
        persistEq(eqEnabledRef.current, 'custom', next10);
        return next10;
      });
      setEqPreset('custom');
    },
    [persistEq]
  );

  const setEq10BandGain = useCallback(
    (bandIndex: number, gainDb: number) => {
      if (bandIndex < 0 || bandIndex >= 10) return;
      const clamped = Math.max(-12, Math.min(12, Math.round(gainDb * 2) / 2));
      setEq10Gains((prev) => {
        const next10 = [...prev];
        next10[bandIndex] = clamped;
        const next5 = mapTenBandToFiveBandEq(next10);
        setEqGains(next5);
        setDspPro((d) => ({ ...d, gains10: next10 }));
        persistEq(eqEnabledRef.current, 'custom', next10);
        return next10;
      });
      setEqPreset('custom');
    },
    [persistEq]
  );

  const applyEq10Gains = useCallback(
    (gains10: readonly number[], presetId: EqPresetId = 'custom') => {
      const next10 = EQ_10_BAND_FREQUENCIES.map((_, i) => {
        const v = gains10[i] ?? 0;
        return Math.max(-12, Math.min(12, Math.round(v * 2) / 2));
      });
      const next5 = mapTenBandToFiveBandEq(next10);
      setEq10Gains(next10);
      setEqGains(next5);
      setEqPreset(presetId);
      setEqEnabledState(true);
      setDspPro((d) => ({ ...d, gains10: next10 }));
      persistEq(true, presetId, next10);
    },
    [persistEq]
  );

  const applyEqPreset = useCallback(
    (presetId: Exclude<EqPresetId, 'custom'>) => {
      const found = EQ_PRESETS.find((p) => p.id === presetId);
      if (!found) return;
      const next10 = expandFiveToTenBand(found.gains);
      applyEq10Gains(next10, presetId);
    },
    [applyEq10Gains]
  );

  const updateDspPro = useCallback(
    (patch: Partial<DspProState>) => {
      setDspPro((prev) => {
        const next: DspProState = { ...prev, ...patch };
        dspProRef.current = next;
        syncDspProNodes(next);
        if (typeof patch.playbackRate === 'number') {
          setPlaybackRateRef.current(patch.playbackRate);
        }
        if (typeof patch.preservePitch === 'boolean') {
          for (const el of [dspAudioRef.current, directAudioRef.current]) {
            if (!el) continue;
            try {
              (el as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch =
                patch.preservePitch;
            } catch {
              // Ignore
            }
          }
        }
        if (patch.gains10 && patch.gains10.length === 10) {
          applyEq10Gains(patch.gains10, 'custom');
        }
        return next;
      });
    },
    [applyEq10Gains, directAudioRef, dspAudioRef, setPlaybackRateRef, syncDspProNodes]
  );

  const [audioVibePreset, setAudioVibePreset] = useState<AudioVibePresetId>('normal');

  const applyDspFxPreset = useCallback(
    (preset: FxPresetId) => {
      const next = applyFxPreset(dspProRef.current, preset);
      dspProRef.current = next;
      setDspPro(next);
      syncDspProNodes(next);
      setPlaybackRateRef.current(next.playbackRate);
      for (const el of [dspAudioRef.current, directAudioRef.current]) {
        if (!el) continue;
        try {
          (el as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch =
            next.preservePitch;
        } catch {
          // Ignore
        }
      }
      if (next.gains10.length === 10) {
        applyEq10Gains(next.gains10, 'custom');
      }
      if (preset === 'normal') setAudioVibePreset('normal');
      else if (preset === 'slowed-reverb') setAudioVibePreset('slowed-reverb');
      else if (preset === 'nightcore') setAudioVibePreset('nightcore');
      else if (preset === '8d-spatial') setAudioVibePreset('8d-orbit');
      else if (preset === 'concert-hall') setAudioVibePreset('concert-hall');
    },
    [applyEq10Gains, directAudioRef, dspAudioRef, setPlaybackRateRef, syncDspProNodes]
  );

  const applyAudioVibePreset = useCallback(
    (presetId: AudioVibePresetId) => {
      const next = applyAudioVibePresetToState(dspProRef.current, presetId);
      dspProRef.current = next;
      setDspPro(next);
      setAudioVibePreset(presetId);
      syncDspProNodes(next);
      setPlaybackRateRef.current(next.playbackRate);
      for (const el of [dspAudioRef.current, directAudioRef.current]) {
        if (!el) continue;
        try {
          const pitchEl = el as HTMLAudioElement & {
            preservesPitch?: boolean;
            mozPreservesPitch?: boolean;
            webkitPreservesPitch?: boolean;
          };
          pitchEl.preservesPitch = next.preservePitch;
          pitchEl.mozPreservesPitch = next.preservePitch;
          pitchEl.webkitPreservesPitch = next.preservePitch;
        } catch {
          // Ignore
        }
      }
      if (next.gains10.length === 10) {
        applyEq10Gains(next.gains10, presetId === 'normal' ? 'flat' : 'custom');
      }
      // On Android native ExoPlayer, also sync speed + 5-band EQ directly
      if (nativeEngineRef.current) {
        const nativeSpec = mapVibePresetToAndroidNative(presetId);
        nativeEngineRef.current.setRate(nativeSpec.rate);
        nativeEngineRef.current.applyEq(nativeSpec.bands5);
      }
    },
    [applyEq10Gains, directAudioRef, dspAudioRef, nativeEngineRef, setPlaybackRateRef, syncDspProNodes]
  );

  const setBoostPercent = useCallback(
    (rawPercent: number) => {
      const clamped = clampBoostPercent(rawPercent);
      setBoostPercentState(clamped);
      boostPercentRef.current = clamped;
      saveLastBoostPercent(clamped);

      if (nativeEngineRef.current) {
        void nativeEngineRef.current
          .setBoostPercent(clamped)
          .then((res) => {
            setNativeBoostUnsupported(!res.supported && clamped > 100);
          })
          .catch(() => {
            if (clamped > 100) {
              setNativeBoostUnsupported(true);
            }
          });
        return;
      }

      if (activeChannelRef.current === 'youtube') {
        return;
      }
      if (!audioCtxRef.current && dspAudioRef.current) {
        ensureWebAudioGraph();
      }
      if (boostLimiterNodeRef.current) {
        applyBoosterLimiterSafety(boostLimiterNodeRef.current, clamped);
      }
      if (boostGainNodeRef.current && audioCtxRef.current) {
        applyBoosterGainRamp(boostGainNodeRef.current, audioCtxRef.current.currentTime, clamped);
      }
    },
    [activeChannelRef, dspAudioRef, ensureWebAudioGraph, nativeEngineRef]
  );

  const setParametricEnabled = useCallback(
    (enabled: boolean) => {
      updateDspPro({ parametricEnabled: enabled });
    },
    [updateDspPro]
  );

  const updateParametricBand = useCallback(
    (bandIndex: number, patch: Partial<ParametricEqBand>) => {
      const current = dspProRef.current.parametricBands ?? DEFAULT_PARAMETRIC_EQ_BANDS;
      if (bandIndex < 0 || bandIndex >= current.length) return;
      const nextBands = current.map((band, idx) =>
        idx === bandIndex ? sanitizeParametricEqBand({ ...band, ...patch }) : band
      );
      updateDspPro({ parametricBands: nextBands, parametricEnabled: true });
    },
    [updateDspPro]
  );

  const resetParametricEq = useCallback(() => {
    updateDspPro({
      parametricBands: DEFAULT_PARAMETRIC_EQ_BANDS.map((b) => ({ ...b })),
    });
  }, [updateDspPro]);

  const toggleAbBypass = useCallback(() => {
    const nextBypass = !dspProRef.current.abBypassEnabled;
    updateDspPro({ abBypassEnabled: nextBypass });
    if (nativeEngineRef.current) {
      nativeEngineRef.current.applyEq(
        !nextBypass && eqEnabledRef.current ? eqGainsRef.current : [0, 0, 0, 0, 0]
      );
    }
  }, [nativeEngineRef, updateDspPro]);

  const toggleSavePerTrackBoost = useCallback(
    async (save: boolean) => {
      const trackId = currentTrack?.id;
      if (!trackId) return;
      if (save) {
        await saveTrackBoostPercent(trackId, boostPercentRef.current);
        setPerTrackBoostPercent(boostPercentRef.current);
      } else {
        await clearTrackBoostPercent(trackId);
        setPerTrackBoostPercent(null);
      }
    },
    [currentTrack?.id]
  );

  const getAnalyserNode = useCallback(() => analyserRef.current, []);

  const getAudioCaptureStream = useCallback((): MediaStream | null => {
    const ctx = audioCtxRef.current;
    const analyser = analyserRef.current;
    if (!ctx || !analyser || typeof ctx.createMediaStreamDestination !== 'function') return null;
    if (activeChannelRef.current !== 'dsp') return null;
    if (!captureDestRef.current || captureDestCtxRef.current !== ctx) {
      try {
        const dest = ctx.createMediaStreamDestination();
        analyser.connect(dest);
        captureDestRef.current = dest;
        captureDestCtxRef.current = ctx;
      } catch {
        return null;
      }
    }
    return captureDestRef.current.stream;
  }, [activeChannelRef]);

  // Gapless preloading: automatically prefetch resolve for the next 2 tracks in queue while playing
  useEffect(() => {
    if (!isPlaying || extraDataSaverRef.current || queue.length === 0) return;
    const effQuality = resolveEffectiveQuality(audioQualityRef.current);
    const next1 = queue[queueIndex + 1];
    const next2 = queue[queueIndex + 2];
    if (next1) prefetchResolve(next1, effQuality, extraDataSaverRef.current);
    if (next2) prefetchResolve(next2, effQuality, extraDataSaverRef.current);
  }, [audioQualityRef, extraDataSaverRef, isPlaying, queue, queueIndex]);

  // Prime HTML5 audio elements & AudioContext silently on the first user gesture of the session
  useEffect(() => {
    if (typeof window === 'undefined' || audioPrimedRef.current) return;
    const primeOnce = () => {
      if (audioPrimedRef.current) return;
      audioPrimedRef.current = true;
      for (const el of [dspAudioRef.current, directAudioRef.current]) {
        if (!el || el.src) continue;
        try {
          el.muted = true;
          el.src = SILENT_PRIME_WAV;
          const p = el.play();
          if (p && typeof p.then === 'function') {
            p.then(() => {
              el.pause();
              el.removeAttribute('src');
              el.muted = false;
            }).catch(() => {
              el.removeAttribute('src');
              el.muted = false;
            });
          } else {
            el.pause();
            el.removeAttribute('src');
            el.muted = false;
          }
        } catch {
          el.muted = false;
        }
      }
      if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', primeOnce, { once: true, passive: true });
    window.addEventListener('keydown', primeOnce, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', primeOnce);
      window.removeEventListener('keydown', primeOnce);
    };
  }, [directAudioRef, dspAudioRef]);

  // Monitor WebAudio DynamicsCompressorNode limiter activity while playing boosted audio
  useEffect(() => {
    if (!isPlaying || boostPercent <= 100 || activeChannelRef.current !== 'dsp') {
      setBoostLimiterActive(false);
      return;
    }
    const timer = window.setInterval(() => {
      setBoostLimiterActive(isLimiterActivelyReducing(boostLimiterNodeRef.current));
    }, 220);
    return () => window.clearInterval(timer);
  }, [activeChannelRef, boostPercent, isPlaying]);

  // Load optional per-track boost memory from IndexedDB on track change (K22)
  useEffect(() => {
    const trackId = currentTrack?.id;
    if (!trackId) {
      setPerTrackBoostPercent(null);
      return;
    }
    let cancelled = false;
    void getTrackBoostPercent(trackId).then((saved) => {
      if (cancelled) return;
      setPerTrackBoostPercent(saved);
      if (saved !== null) {
        setBoostPercent(saved);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [currentTrack?.id, setBoostPercent]);

  // Pillar 3 + Sprint 2A: Auto-detect active output device (Speaker / Wired / Bluetooth TWS) & adapt EQ profile
  useEffect(() => {
    let active = true;
    const probeDevice = async () => {
      const label = await detectActiveAudioOutputLabel();
      if (!active) return;
      const category = classifyAudioOutputCategory(label);
      setActiveAudioDeviceLabel(label);
      setActiveAudioDeviceCategory(category);
      if (!autoDeviceEqEnabled) return;
      const saved = getDeviceEqProfile(label);
      if (saved) {
        setEq10Gains(saved.gains10);
        setEqGains(mapTenBandToFiveBandEq(saved.gains10));
        setBoostPercent(saved.boostPercent);
      } else {
        const autoSuggested = matchAutoEqForBluetoothDevice(label);
        if (autoSuggested) {
          setEq10Gains(autoSuggested.gains10);
          setEqGains(mapTenBandToFiveBandEq(autoSuggested.gains10));
          setDspPro((prev) => ({
            ...prev,
            gains10: autoSuggested.gains10,
            bassBoostDb: autoSuggested.recommendedBassBoostDb,
            reverbRoom: autoSuggested.recommendedRoom,
          }));
        } else if (category !== 'speaker') {
          const recommended = recommendAutoEqForOutput(label, category);
          setEq10Gains([...recommended.gains]);
          setEqGains(mapTenBandToFiveBandEq(recommended.gains));
        }
      }
    };
    void probeDevice();
    const onDeviceChange = () => void probeDevice();
    navigator.mediaDevices?.addEventListener?.('devicechange', onDeviceChange);
    return () => {
      active = false;
      navigator.mediaDevices?.removeEventListener?.('devicechange', onDeviceChange);
    };
  }, [autoDeviceEqEnabled, setBoostPercent]);

  // Pillar 3 + Sprint 2A + v13.2: Measured LUFS Smart Volume Leveling — consistent -14 LUFS across sources
  useEffect(() => {
    nativeEngineRef.current?.setSmartLoudness(smartLevelingEnabled);
    if (!smartLevelingEnabled || !isPlaying || activeChannelRef.current !== 'dsp') return;
    const analyser = analyserRef.current;
    const audioEl = dspAudioRef.current;
    if (!analyser || !audioEl) return;
    const buf = new Float32Array(analyser.fftSize);
    const activeTrackId = currentTrack?.id ?? 'active';
    const timer = window.setInterval(() => {
      try {
        analyser.getFloatTimeDomainData(buf);
        const targetLufs = dspProRef.current.targetLufs || -14;
        const step = loudnessNormalizerRef.current.ingestBuffer(
          activeTrackId,
          buf,
          targetLufs
        );
        const targetGainLinear = computeSmartLevelingGain(step.measuredLufs, targetLufs);
        const smoothGain = step.gainLinear * 0.65 + targetGainLinear * 0.35;
        if (
          step.measuredLufs > -46 &&
          boostGainNodeRef.current &&
          boostPercentRef.current === 100 &&
          !dspProRef.current.abBypassEnabled &&
          audioCtxRef.current
        ) {
          const gainParam = boostGainNodeRef.current.gain;
          if (typeof gainParam.linearRampToValueAtTime === 'function') {
            gainParam.linearRampToValueAtTime(
              smoothGain,
              audioCtxRef.current.currentTime + 0.25
            );
          } else {
            gainParam.value = smoothGain;
          }
        }
      } catch {
        // Ignore unavailable time-domain read
      }
    }, 600);
    return () => window.clearInterval(timer);
  }, [activeChannelRef, currentTrack?.id, dspAudioRef, isPlaying, nativeEngineRef, smartLevelingEnabled]);

  // Pillar 3: Adaptive Night Comfort high-frequency softening (>22:00)
  useEffect(() => {
    const trimmed = applyNightComfortEqTrim(eq10GainsRef.current, nightComfortActive);
    const ctx = audioCtxRef.current;
    if (ctx && filterNodesRef.current.length === 10) {
      const now = ctx.currentTime;
      const use10Band =
        eqEnabledRef.current &&
        !dspProRef.current.abBypassEnabled &&
        !dspProRef.current.parametricEnabled;
      filterNodesRef.current.forEach((node, i) => {
        node.gain.setTargetAtTime(use10Band ? trimmed[i] : 0, now, 0.05);
      });
    }
  }, [nightComfortActive, eq10Gains, eqEnabled, dspPro.abBypassEnabled, dspPro.parametricEnabled]);

  const saveCurrentDeviceEqProfile = useCallback(() => {
    return saveDeviceEqProfile(activeAudioDeviceLabel, eq10GainsRef.current, boostPercentRef.current);
  }, [activeAudioDeviceLabel]);

  // ReFourX v10: Smooth Smart Audio Ducking (15% in 150ms, restore to 100% in 220ms)
  // Works on both WebAudio DSP graph and HTML5 direct elements across Bluetooth TWS, wired headsets & speakers.
  const setVoiceAudioDucking = useCallback(
    (ducked: boolean) => {
      const wasDucked = voiceDuckActiveRef.current;
      voiceDuckActiveRef.current = ducked;
      setVoiceDuckingActive(ducked);

      const { targetGain, rampSec } = computeVoiceDuckingParams(ducked);
      const ctx = audioCtxRef.current;
      const duckNode = voiceDuckGainNodeRef.current;

      if (ctx && duckNode) {
        try {
          const now = ctx.currentTime;
          const currentVal = duckNode.gain.value;
          duckNode.gain.cancelScheduledValues(now);
          duckNode.gain.setValueAtTime(currentVal, now);
          duckNode.gain.linearRampToValueAtTime(targetGain, now + rampSec);
        } catch {
          duckNode.gain.value = targetGain;
        }
      }

      // Also ramp HTML5 audio element volume for direct channel (or when WebAudio graph is not yet attached)
      const targets: Array<{ key: 'dsp' | 'direct'; el: HTMLAudioElement }> = [];
      if (directAudioRef.current) {
        targets.push({ key: 'direct', el: directAudioRef.current });
      }
      if (dspAudioRef.current && (!ctx || !duckNode)) {
        targets.push({ key: 'dsp', el: dspAudioRef.current });
      }
      if (targets.length === 0) return;

      if (ducked && !wasDucked) {
        for (const t of targets) {
          preDuckHtmlVolumeRef.current[t.key] = Math.max(0.05, Math.min(1, t.el.volume));
        }
      }

      if (voiceDuckRafRef.current !== null) {
        cancelAnimationFrame(voiceDuckRafRef.current);
        voiceDuckRafRef.current = null;
      }

      const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const durationMs = Math.max(60, rampSec * 1000);
      const startVols = targets.map((t) => ({
        ...t,
        from: t.el.volume,
        to: ducked
          ? Math.max(0.02, preDuckHtmlVolumeRef.current[t.key] * VOICE_DUCK_GAIN)
          : Math.max(0.05, Math.min(1, preDuckHtmlVolumeRef.current[t.key])),
      }));

      const step = (nowTs: number) => {
        const elapsed = Math.max(0, nowTs - startTime);
        const progress = Math.min(1, elapsed / durationMs);
        for (const item of startVols) {
          item.el.volume = Math.max(
            0,
            Math.min(1, item.from + (item.to - item.from) * progress)
          );
        }
        if (progress < 1) {
          voiceDuckRafRef.current = requestAnimationFrame(step);
        } else {
          voiceDuckRafRef.current = null;
        }
      };

      if (typeof requestAnimationFrame === 'function') {
        voiceDuckRafRef.current = requestAnimationFrame(step);
      } else {
        for (const item of startVols) {
          item.el.volume = item.to;
        }
      }
    },
    [directAudioRef, dspAudioRef]
  );

  useEffect(() => {
    return () => {
      if (voiceDuckRafRef.current !== null) {
        cancelAnimationFrame(voiceDuckRafRef.current);
        voiceDuckRafRef.current = null;
      }
    };
  }, []);

  const boostUnsupportedReason = youtubeVideoActive
    ? 'Sumber YouTube IFrame dibatasi keamanan browser sehingga Volume Booster tidak bisa memproses audionya.'
    : nativeBoostUnsupported
      ? 'Perangkat Android ini tidak mendukung efek LoudnessEnhancer (BOOST_UNSUPPORTED).'
      : null;

  return {
    audioCtxRef,
    analyserRef,
    eqEnabled,
    eqPreset,
    eqGains,
    eq10Gains,
    eqEnabledRef,
    eqGainsRef,
    eq10GainsRef,
    dspPro,
    boostPercent,
    boostPercentRef,
    boostLimiterActive,
    boostUnsupportedReason,
    perTrackBoostPercent,
    smartLevelingEnabled,
    setSmartLevelingEnabled,
    nightComfortActive,
    setNightComfortActive,
    activeAudioDeviceLabel,
    activeAudioDeviceCategory,
    autoDeviceEqEnabled,
    setAutoDeviceEqEnabled,
    saveCurrentDeviceEqProfile,
    setParametricEnabled,
    updateParametricBand,
    resetParametricEq,
    toggleAbBypass,
    voiceDuckingActive,
    setVoiceAudioDucking,
    ensureWebAudioGraph,
    closeAudioContext,
    syncDspProNodes,
    syncEqFilters,
    setEqEnabled,
    setEqBandGain,
    setEq10BandGain,
    applyEq10Gains,
    applyEqPreset,
    updateDspPro,
    applyDspFxPreset,
    audioVibePreset,
    applyAudioVibePreset,
    setBoostPercent,
    toggleSavePerTrackBoost,
    getAnalyserNode,
    getAudioCaptureStream,
  };
}
