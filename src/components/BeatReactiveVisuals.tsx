import React, { useEffect, useState } from 'react';
import { isBatterySaverVisualThrottleActive } from '../utils/appPreferences';

export interface BeatVisualGuardInput {
  isPlaying: boolean;
  extraDataSaver?: boolean;
  reducedMotion?: boolean;
  documentHidden?: boolean;
  batteryLow?: boolean;
  androidUiPaused?: boolean;
  batterySaverThrottle?: boolean;
}

export function shouldAnimateBeatVisuals(input: BeatVisualGuardInput): boolean {
  if (!input.isPlaying) return false;
  if (
    input.extraDataSaver ||
    input.reducedMotion ||
    input.documentHidden ||
    input.batteryLow ||
    input.androidUiPaused ||
    input.batterySaverThrottle
  ) {
    return false;
  }
  return true;
}

export function computeBeatEnergyFromFrequencyData(bins: ArrayLike<number>): {
  bass: number;
  bars: [number, number, number, number, number];
} {
  if (!bins || bins.length === 0) {
    return { bass: 0, bars: [0.22, 0.28, 0.34, 0.26, 0.2] };
  }
  const len = bins.length;
  const bassEnd = Math.max(2, Math.min(len, 10));
  let bassSum = 0;
  for (let i = 0; i < bassEnd; i++) {
    bassSum += bins[i] ?? 0;
  }
  const bass = Math.max(0, Math.min(1, bassSum / (bassEnd * 255)));

  const ranges: Array<[number, number]> = [
    [0, Math.max(2, Math.floor(len * 0.08))],
    [Math.floor(len * 0.08), Math.max(4, Math.floor(len * 0.2))],
    [Math.floor(len * 0.2), Math.max(6, Math.floor(len * 0.38))],
    [Math.floor(len * 0.38), Math.max(8, Math.floor(len * 0.6))],
    [Math.floor(len * 0.6), Math.max(10, Math.floor(len * 0.85))],
  ];

  const bars = ranges.map(([start, end]) => {
    let sum = 0;
    let count = 0;
    for (let i = start; i < Math.min(len, end); i++) {
      sum += bins[i] ?? 0;
      count++;
    }
    const norm = count > 0 ? sum / (count * 255) : 0;
    return Number(Math.max(0.18, Math.min(1, 0.18 + norm * 0.92)).toFixed(3));
  }) as [number, number, number, number, number];

  return { bass: Number(bass.toFixed(3)), bars };
}

interface UseBeatEnergyOptions {
  getAnalyserNode?: () => AnalyserNode | null;
  isPlaying: boolean;
  extraDataSaver?: boolean;
}

interface BeatEnergySnapshot {
  active: boolean;
  bass: number;
  bars: [number, number, number, number, number];
}

const IDLE_SNAPSHOT: BeatEnergySnapshot = {
  active: false,
  bass: 0,
  bars: [0.22, 0.28, 0.34, 0.26, 0.2],
};

function useBeatEnergy({
  getAnalyserNode,
  isPlaying,
  extraDataSaver = false,
}: UseBeatEnergyOptions): BeatEnergySnapshot {
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const [hidden, setHidden] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.hidden : false
  );
  const [androidUiPaused, setAndroidUiPaused] = useState<boolean>(false);
  const [batteryThrottle, setBatteryThrottle] = useState<boolean>(() =>
    isBatterySaverVisualThrottleActive()
  );
  const [snapshot, setSnapshot] = useState<BeatEnergySnapshot>(IDLE_SNAPSHOT);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    setReducedMotion(mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    if (typeof mq.addListener === 'function') {
      mq.addListener(onChange);
      return () => mq.removeListener(onChange);
    }
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const onVis = () => setHidden(document.hidden);
    const onAndroidPause = () => setAndroidUiPaused(true);
    const onAndroidResume = () => setAndroidUiPaused(false);
    const onPrefsUpdate = () => setBatteryThrottle(isBatterySaverVisualThrottleActive());

    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('refourx:android-ui-pause', onAndroidPause);
    window.addEventListener('refourx:android-ui-resume', onAndroidResume);
    window.addEventListener('refourx:prefs-updated', onPrefsUpdate);
    window.addEventListener('refourx:safe-mode-change', onPrefsUpdate);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('refourx:android-ui-pause', onAndroidPause);
      window.removeEventListener('refourx:android-ui-resume', onAndroidResume);
      window.removeEventListener('refourx:prefs-updated', onPrefsUpdate);
      window.removeEventListener('refourx:safe-mode-change', onPrefsUpdate);
    };
  }, []);

  const enabled = shouldAnimateBeatVisuals({
    isPlaying,
    extraDataSaver,
    reducedMotion,
    documentHidden: hidden,
    androidUiPaused,
    batterySaverThrottle: batteryThrottle,
  });

  useEffect(() => {
    if (!enabled) {
      setSnapshot(IDLE_SNAPSHOT);
      return;
    }

    let rafId = 0;
    let lastTick = 0;
    let freqBuf: Uint8Array<ArrayBuffer> | null = null;

    const tick = (now: number) => {
      // Cap visual updates at ~24fps to keep mobile battery & CPU usage negligible
      if (now - lastTick >= 42) {
        lastTick = now;
        const analyser = getAnalyserNode?.() ?? null;
        if (analyser && analyser.frequencyBinCount > 0) {
          if (!freqBuf || freqBuf.length !== analyser.frequencyBinCount) {
            freqBuf = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
          }
          analyser.getByteFrequencyData(freqBuf);
          const { bass, bars } = computeBeatEnergyFromFrequencyData(freqBuf);
          // If analyser returns all zeros (e.g. YouTube IFrame / Android native ExoPlayer), synthesize a gentle subtle rhythm
          if (bass > 0.01) {
            setSnapshot({ active: true, bass, bars });
          } else {
            const t = now * 0.0042;
            const pulse = 0.25 + 0.22 * (0.5 + 0.5 * Math.sin(t));
            setSnapshot({
              active: true,
              bass: Number(pulse.toFixed(3)),
              bars: [
                Number((0.26 + 0.36 * (0.5 + 0.5 * Math.sin(t * 1.1))).toFixed(3)),
                Number((0.32 + 0.44 * (0.5 + 0.5 * Math.sin(t * 1.5 + 1.2))).toFixed(3)),
                Number((0.36 + 0.46 * (0.5 + 0.5 * Math.sin(t * 1.3 + 2.4))).toFixed(3)),
                Number((0.28 + 0.4 * (0.5 + 0.5 * Math.sin(t * 1.7 + 0.7))).toFixed(3)),
                Number((0.22 + 0.34 * (0.5 + 0.5 * Math.sin(t * 1.2 + 3.1))).toFixed(3)),
              ],
            });
          }
        } else {
          const t = now * 0.0042;
          const pulse = 0.24 + 0.2 * (0.5 + 0.5 * Math.sin(t));
          setSnapshot({
            active: true,
            bass: Number(pulse.toFixed(3)),
            bars: [
              Number((0.26 + 0.34 * (0.5 + 0.5 * Math.sin(t * 1.1))).toFixed(3)),
              Number((0.32 + 0.42 * (0.5 + 0.5 * Math.sin(t * 1.5 + 1.2))).toFixed(3)),
              Number((0.36 + 0.45 * (0.5 + 0.5 * Math.sin(t * 1.3 + 2.4))).toFixed(3)),
              Number((0.28 + 0.38 * (0.5 + 0.5 * Math.sin(t * 1.7 + 0.7))).toFixed(3)),
              Number((0.22 + 0.32 * (0.5 + 0.5 * Math.sin(t * 1.2 + 3.1))).toFixed(3)),
            ],
          });
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [enabled, getAnalyserNode]);

  return snapshot;
}

export interface BeatMicroAuraProps {
  getAnalyserNode?: () => AnalyserNode | null;
  isPlaying: boolean;
  extraDataSaver?: boolean;
  accentColor?: string;
  className?: string;
}

/**
 * Subtle GPU-composited beat-reactive aura positioned behind player artwork or lyrics header.
 */
export const BeatMicroAura: React.FC<BeatMicroAuraProps> = React.memo(
  ({
    getAnalyserNode,
    isPlaying,
    extraDataSaver = false,
    accentColor = 'var(--klyx-accent-primary, #38BDF8)',
    className = '',
  }) => {
    const { active, bass } = useBeatEnergy({
      getAnalyserNode,
      isPlaying,
      extraDataSaver,
    });

    if (!active) return null;

    const scale = 1 + bass * 0.14;
    const opacity = 0.16 + bass * 0.28;

    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -inset-3 rounded-3xl blur-2xl transition-transform duration-100 will-change-transform ${className}`}
        style={{
          background: `radial-gradient(circle, ${accentColor} 0%, transparent 70%)`,
          transform: `scale(${scale.toFixed(3)})`,
          opacity: Number(opacity.toFixed(3)),
        }}
      />
    );
  }
);

BeatMicroAura.displayName = 'BeatMicroAura';

export interface LiveMiniWaveformProps {
  getAnalyserNode?: () => AnalyserNode | null;
  isPlaying: boolean;
  extraDataSaver?: boolean;
  accentColor?: string;
  className?: string;
}

/**
 * Compact 5-bar real-time GPU mini-waveform reacting smoothly to audio frequency bands.
 */
export const LiveMiniWaveform: React.FC<LiveMiniWaveformProps> = React.memo(
  ({
    getAnalyserNode,
    isPlaying,
    extraDataSaver = false,
    accentColor = 'var(--klyx-accent-primary, #38BDF8)',
    className = '',
  }) => {
    const { active, bars } = useBeatEnergy({
      getAnalyserNode,
      isPlaying,
      extraDataSaver,
    });

    return (
      <span
        aria-hidden="true"
        className={`inline-flex items-end gap-[2px] h-3.5 shrink-0 ${className}`}
      >
        {bars.map((heightRatio, idx) => (
          <span
            key={idx}
            className="w-[2.5px] h-full rounded-full origin-bottom transition-transform duration-75 will-change-transform"
            style={{
              backgroundColor: active ? accentColor : 'rgba(255,255,255,0.28)',
              transform: `scaleY(${active ? heightRatio : 0.25})`,
            }}
          />
        ))}
      </span>
    );
  }
);

LiveMiniWaveform.displayName = 'LiveMiniWaveform';
