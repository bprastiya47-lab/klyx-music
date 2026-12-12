import React, { useEffect, useRef, useState } from 'react';
import { isBatterySaverVisualThrottleActive } from '../utils/appPreferences';

export interface SpectrumBarsProps {
  isPlaying: boolean;
  analyser?: AnalyserNode | null;
  positionSec?: number;
  energy?: number;
  variant?: 'mini' | 'full' | 'wrapped';
  className?: string;
}

/**
 * ReFourX "Spektrum Hidup" Component:
 * Lightweight Canvas spectrum bars driven by Web Audio AnalyserNode or smooth beat harmonics.
 * Immediately halts requestAnimationFrame when the tab is hidden, Android Activity pauses,
 * Ultra Battery Saver / Safe Mode is active, or prefers-reduced-motion is enabled.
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

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const shouldAnimate = isPlaying && !reducedMotion && !docHidden && !androidUiPaused && !batteryThrottled;
    const barCount = variant === 'mini' ? 12 : variant === 'wrapped' ? 24 : 32;
    const freqData = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
    let rafId = 0;
    let phase = positionSec * 2.4;

    const draw = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        rafId = 0;
        return;
      }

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

      if (analyser && freqData && shouldAnimate) {
        analyser.getByteFrequencyData(freqData);
      }

      const grad = ctx.createLinearGradient(0, h, 0, 0);
      grad.addColorStop(0, accent);
      grad.addColorStop(1, accentSecondary);

      for (let i = 0; i < barCount; i++) {
        let level = 0.14;
        if (shouldAnimate) {
          if (analyser && freqData) {
            const bin = Math.min(freqData.length - 1, Math.floor((i / barCount) * freqData.length * 0.65));
            level = Math.max(0.14, (freqData[bin] / 255) * 0.92);
          } else {
            const wave1 = Math.sin(phase * 1.9 + i * 0.58) * 0.32;
            const wave2 = Math.cos(phase * 3.1 - i * 0.37) * 0.22;
            const arch = 1 - Math.abs((i / (barCount - 1)) * 2 - 1) * 0.35;
            level = Math.max(0.14, Math.min(0.95, (0.38 + wave1 + wave2) * arch * (0.65 + energy * 0.5)));
          }
        } else {
          const arch = 1 - Math.abs((i / (barCount - 1)) * 2 - 1) * 0.55;
          level = 0.18 + arch * 0.22;
        }

        const barH = Math.max(3, Math.round(h * level));
        const x = i * (barW + gap);
        const y = h - barH;

        ctx.fillStyle = grad;
        ctx.globalAlpha = variant === 'wrapped' ? 0.24 : shouldAnimate ? 0.88 : 0.42;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, Math.min(3, barW / 2));
        ctx.fill();
      }
      ctx.restore();

      if (shouldAnimate) {
        phase += 0.055;
        rafId = window.requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [analyser, androidUiPaused, batteryThrottled, docHidden, energy, isPlaying, positionSec, variant]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`block w-full h-full pointer-events-none ${className}`}
    />
  );
};
