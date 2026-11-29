import React, { useEffect, useRef } from 'react';
import type { DspMode } from '../hooks/useAudioPlayer';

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
 * 60 FPS Acoustic Lounge Spectrum Analyzer + Peak Meter.
 * Reads live Web Audio API AnalyserNode FFT bins; smoothly blends a harmonic
 * EQ-responsive animation when playing via external direct or YouTube full engines.
 */
export const SpectrumVisualizer: React.FC<SpectrumVisualizerProps> = ({
  getAnalyserNode,
  isPlaying,
  dspMode,
  eqGains,
  eqEnabled,
  height = 100,
  barCount = 32,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const peaksRef = useRef<number[]>(new Array(barCount).fill(0));
  const smoothBarsRef = useRef<number[]>(new Array(barCount).fill(0));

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
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const render = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(120, Math.floor(rect.width));
      const h = Math.max(48, Math.floor(rect.height));

      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      // Deep Midnight Slate background
      ctx.fillStyle = '#0A0C10';
      ctx.fillRect(0, 0, w, h);

      // Subtle horizontal reference grid
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1;
      for (let g = 1; g <= 3; g++) {
        const y = Math.round((h * g) / 4) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      const analyser = getAnalyserNode();
      let hasLiveSignal = false;

      if (analyser && isPlaying && dspMode === 'live') {
        analyser.getByteFrequencyData(freqBuffer);
        let energySum = 0;
        for (let i = 0; i < 64; i++) energySum += freqBuffer[i];
        hasLiveSignal = energySum > 18;
      }

      phase += isPlaying ? (prefersReducedMotion ? 0.02 : 0.062) : 0.01;

      const paddingX = 8;
      const gap = 3;
      const usableW = w - paddingX * 2;
      const barW = Math.max(2, (usableW - gap * (barCount - 1)) / barCount);
      const maxBarH = h - 14;

      const peaks = peaksRef.current;
      const smooth = smoothBarsRef.current;

      for (let i = 0; i < barCount; i++) {
        let norm = 0;

        if (isPlaying) {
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

            const pulse1 = Math.sin(phase * 1.8 + i * 0.42) * 0.21;
            const pulse2 = Math.cos(phase * 2.9 - i * 0.27) * 0.15;
            const beat = Math.pow(Math.abs(Math.sin(phase * 1.15)), 4) * (1 - pos * 0.65) * 0.3;
            const rolloff = 0.54 - pos * 0.32;
            norm = Math.max(0.05, Math.min(0.95, (rolloff + pulse1 + pulse2 + beat) * eqBoost));
          }
        } else {
          norm = 0.03;
        }

        smooth[i] = smooth[i] + (norm - smooth[i]) * (norm > smooth[i] ? 0.34 : 0.15);
        const val = smooth[i];

        if (val >= peaks[i]) {
          peaks[i] = val;
        } else {
          peaks[i] = Math.max(0.03, peaks[i] - 0.011);
        }

        const x = paddingX + i * (barW + gap);
        const barH = Math.max(2, val * maxBarH);

        const segH = 3;
        const segGap = 1.5;
        const totalSegs = Math.max(1, Math.floor(barH / (segH + segGap)));

        for (let s = 0; s < totalSegs; s++) {
          const sy = h - 6 - (s + 1) * (segH + segGap) + segGap;
          const segRatio = (s * (segH + segGap)) / maxBarH;
          if (segRatio > 0.68) {
            ctx.fillStyle = '#E5B980'; // Warm Champagne Gold peak zone
          } else if (segRatio > 0.38) {
            ctx.fillStyle = '#CBD5E1';
          } else {
            ctx.fillStyle = '#475569';
          }
          ctx.fillRect(x, sy, barW, segH);
        }

        // Peak cap in Champagne Gold
        const peakY = h - 6 - Math.max(2, peaks[i] * maxBarH) - 2;
        ctx.fillStyle = isPlaying ? '#F0CCA0' : '#334155';
        ctx.fillRect(x, Math.max(4, peakY), barW, 2);
      }

      ctx.restore();
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [barCount, dspMode, eqEnabled, eqGains, getAnalyserNode, isPlaying]);

  return (
    <div className="w-full rounded-xl border border-white/[0.06] bg-[#0A0C10] overflow-hidden">
      <canvas
        ref={canvasRef}
        style={{ height: `${height}px` }}
        className="w-full block"
        aria-label="Spektrum audio real-time 60 FPS"
      />
    </div>
  );
};
