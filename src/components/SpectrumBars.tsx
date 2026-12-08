import React, { useEffect, useRef } from 'react';

export interface SpectrumBarsProps {
  isPlaying: boolean;
  analyser?: AnalyserNode | null;
  positionSec?: number;
  energy?: number;
  variant?: 'mini' | 'full' | 'wrapped';
  className?: string;
}

/**
 * TAKT v4 Signature "Spektrum Hidup" Component:
 * Lightweight 60fps Canvas spectrum bars driven by real Web Audio AnalyserNode
 * on web/desktop, or smooth beat-synced synthetic harmonics on native Android
 * (zero microphone/Visualizer permission required). Respects prefers-reduced-motion.
 */
export const SpectrumBars: React.FC<SpectrumBarsProps> = ({
  isPlaying,
  analyser = null,
  positionSec = 0,
  energy = 0.65,
  variant = 'mini',
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const barCount = variant === 'mini' ? 12 : variant === 'wrapped' ? 24 : 32;
    const freqData = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
    let rafId = 0;
    let phase = positionSec * 2.4;

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(48, Math.floor(rect.width));
      const h = Math.max(16, Math.floor(rect.height));
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const rootStyle = getComputedStyle(document.documentElement);
      const accent =
        rootStyle.getPropertyValue('--klyx-accent-primary').trim() ||
        rootStyle.getPropertyValue('--takt-accent').trim() ||
        '#FFFFFF';
      const accentSecondary =
        rootStyle.getPropertyValue('--klyx-accent-secondary').trim() || accent;
      const gap = variant === 'mini' ? 2 : 3;
      const barW = Math.max(2, (w - gap * (barCount - 1)) / barCount);

      if (analyser && freqData && isPlaying && !reducedMotion) {
        analyser.getByteFrequencyData(freqData);
      }

      const grad = ctx.createLinearGradient(0, h, 0, 0);
      grad.addColorStop(0, accent);
      grad.addColorStop(1, accentSecondary);

      for (let i = 0; i < barCount; i++) {
        let level = 0.14;
        if (isPlaying && !reducedMotion) {
          if (analyser && freqData) {
            const bin = Math.min(freqData.length - 1, Math.floor((i / barCount) * freqData.length * 0.65));
            level = Math.max(0.14, (freqData[bin] / 255) * 0.92);
          } else {
            // Smooth synthetic harmonic motion driven by position & energy
            const wave1 = Math.sin(phase * 1.9 + i * 0.58) * 0.32;
            const wave2 = Math.cos(phase * 3.1 - i * 0.37) * 0.22;
            const arch = 1 - Math.abs((i / (barCount - 1)) * 2 - 1) * 0.35;
            level = Math.max(0.14, Math.min(0.95, (0.38 + wave1 + wave2) * arch * (0.65 + energy * 0.5)));
          }
        } else {
          // Calm static silhouette when paused or reduced-motion
          const arch = 1 - Math.abs((i / (barCount - 1)) * 2 - 1) * 0.55;
          level = 0.18 + arch * 0.22;
        }

        const barH = Math.max(3, Math.round(h * level));
        const x = i * (barW + gap);
        const y = h - barH;

        ctx.fillStyle = grad;
        ctx.globalAlpha = variant === 'wrapped' ? 0.24 : isPlaying ? 0.88 : 0.42;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, Math.min(3, barW / 2));
        ctx.fill();
      }
      ctx.restore();

      if (isPlaying && !reducedMotion) {
        phase += 0.055;
        rafId = window.requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [analyser, energy, isPlaying, positionSec, variant]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`block w-full h-full pointer-events-none ${className}`}
    />
  );
};
