import React, { useEffect, useRef, useState } from 'react';
import type { DspMode } from '../hooks/useAudioPlayer';
import { isBatterySaverVisualThrottleActive } from '../utils/appPreferences';

interface SpectrumVisualizerProps {
  getAnalyserNode: () => AnalyserNode | null;
  isPlaying: boolean;
  dspMode: DspMode;
  eqGains: [number, number, number, number, number];
  eqEnabled: boolean;
  height?: number;
  barCount?: number;
}

/**
 * Swiss Studio LED Spectrum Analyzer + Peak-Hold Meter.
 * Halts requestAnimationFrame immediately when the tab is hidden, Android Activity pauses,
 * Ultra Battery Saver / Safe Mode is active, or playback is paused.
 */
export const SpectrumVisualizer: React.FC<SpectrumVisualizerProps> = ({
  getAnalyserNode,
  isPlaying,
  dspMode,
  eqGains,
  eqEnabled,
  height = 88,
  barCount = 36,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const peaksRef = useRef<number[]>(new Array(barCount).fill(0));
  const smoothBarsRef = useRef<number[]>(new Array(barCount).fill(0));
  const [docHidden, setDocHidden] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.hidden : false
  );
  const [androidUiPaused, setAndroidUiPaused] = useState<boolean>(false);
  const [batteryThrottled, setBatteryThrottled] = useState<boolean>(() =>
    isBatterySaverVisualThrottleActive()
  );

  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const onVis = () => setDocHidden(document.hidden);
    const onAndroidPause = () => setAndroidUiPaused(true);
    const onAndroidResume = () => setAndroidUiPaused(false);
    const onPrefsUpdate = () => setBatteryThrottled(isBatterySaverVisualThrottleActive());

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

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;
    const freqBuffer = new Uint8Array(128);

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const shouldLoop = isPlaying && !docHidden && !androidUiPaused && !batteryThrottled && !prefersReducedMotion;

    const render = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        rafId = 0;
        return;
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(120, Math.floor(rect.width));
      const h = Math.max(44, Math.floor(rect.height));

      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      ctx.fillStyle = '#0D0D0D';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = 1;
      for (let g = 1; g <= 3; g++) {
        const y = Math.round((h * g) / 4) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      const analyser = shouldLoop ? getAnalyserNode() : null;
      let hasLiveSignal = false;

      if (analyser && shouldLoop && dspMode === 'live') {
        analyser.getByteFrequencyData(freqBuffer);
        let energySum = 0;
        for (let i = 0; i < 64; i++) energySum += freqBuffer[i];
        hasLiveSignal = energySum > 18;
      }

      phase += shouldLoop ? 0.058 : 0;

      const paddingX = 8;
      const gap = 2.5;
      const usableW = w - paddingX * 2;
      const barW = Math.max(2, (usableW - gap * (barCount - 1)) / barCount);
      const maxBarH = h - 12;

      const peaks = peaksRef.current;
      const smooth = smoothBarsRef.current;

      for (let i = 0; i < barCount; i++) {
        let norm = 0;

        if (shouldLoop) {
          if (hasLiveSignal) {
            const binStart = Math.floor(Math.pow(i / barCount, 1.35) * 68);
            const binEnd = Math.max(
              binStart + 1,
              Math.floor(Math.pow((i + 1) / barCount, 1.35) * 68)
            );
            let sum = 0;
            for (let b = binStart; b < binEnd && b < freqBuffer.length; b++) {
              sum += freqBuffer[b];
            }
            norm = sum / Math.max(1, binEnd - binStart) / 255;
          } else {
            const pos = i / (barCount - 1);
            const bandFloat = pos * 4;
            const b0 = Math.floor(bandFloat);
            const b1 = Math.min(4, b0 + 1);
            const frac = bandFloat - b0;
            const eqGain = eqEnabled
              ? eqGains[b0] * (1 - frac) + eqGains[b1] * frac
              : 0;
            const eqBoost = 1 + eqGain / 24;

            const pulse1 = Math.sin(phase * 1.7 + i * 0.42) * 0.2;
            const pulse2 = Math.cos(phase * 2.8 - i * 0.27) * 0.14;
            const beat = Math.pow(Math.abs(Math.sin(phase * 1.15)), 4) * (1 - pos * 0.65) * 0.28;
            const rolloff = 0.52 - pos * 0.3;
            norm = Math.max(0.04, Math.min(0.95, (rolloff + pulse1 + pulse2 + beat) * eqBoost));
          }
        } else {
          norm = 0.04;
        }

        smooth[i] = shouldLoop
          ? smooth[i] + (norm - smooth[i]) * (norm > smooth[i] ? 0.36 : 0.14)
          : norm;
        const val = smooth[i];

        if (val >= peaks[i]) {
          peaks[i] = val;
        } else {
          peaks[i] = shouldLoop ? Math.max(0.02, peaks[i] - 0.01) : 0.04;
        }

        const x = paddingX + i * (barW + gap);
        const barH = Math.max(2, val * maxBarH);

        const segH = 2.5;
        const segGap = 1.5;
        const totalSegs = Math.max(1, Math.floor(barH / (segH + segGap)));

        for (let s = 0; s < totalSegs; s++) {
          const sy = h - 5 - (s + 1) * (segH + segGap) + segGap;
          const segRatio = (s * (segH + segGap)) / maxBarH;
          if (segRatio > 0.62) {
            ctx.fillStyle = '#FFFFFF';
          } else if (segRatio > 0.34) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
          } else {
            ctx.fillStyle = '#2B3A30';
          }
          ctx.fillRect(x, sy, barW, segH);
        }

        const peakY = h - 5 - Math.max(2, peaks[i] * maxBarH) - 2;
        ctx.fillStyle = shouldLoop && peaks[i] > 0.12 ? '#FFFFFF' : '#243128';
        ctx.fillRect(x, Math.max(3, peakY), barW, 1.5);
      }

      ctx.restore();
      if (shouldLoop) {
        rafId = window.requestAnimationFrame(render);
      }
    };

    render();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [androidUiPaused, barCount, batteryThrottled, docHidden, dspMode, eqEnabled, eqGains, getAnalyserNode, isPlaying]);

  return (
    <div className="w-full rounded-[20px] border border-white/[0.06] bg-[#0D0D0D] overflow-hidden">
      <canvas
        ref={canvasRef}
        style={{ height: `${height}px` }}
        className="w-full block"
        aria-label="Spektrum audio studio real-time"
      />
    </div>
  );
};
