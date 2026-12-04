import React, { useEffect, useRef, useState } from 'react';
import { playTaktIntroChime } from '../audio/taktChime';

interface SplashIntroProps {
  visible: boolean;
  soundEnabled?: boolean;
  onComplete: () => void;
}

/**
 * TAKT v4.0 "OMEGA" 1.15s Cinematic Splash Intro (60 FPS GPU-Composited)
 * with optional procedural Web Audio signature chime.
 */
export const SplashIntro: React.FC<SplashIntroProps> = ({
  visible,
  soundEnabled = true,
  onComplete,
}) => {
  const [exiting, setExiting] = useState(false);
  const onCompleteRef = useRef(onComplete);
  const completedRef = useRef(false);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    if (!visible) return;

    completedRef.current = false;
    setExiting(false);
    playTaktIntroChime({ enabled: soundEnabled });

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const exitStartMs = prefersReduced ? 280 : 820;
    const finishMs = prefersReduced ? 520 : 1120;

    const exitTimer = window.setTimeout(() => {
      setExiting(true);
    }, exitStartMs);

    const finishTimer = window.setTimeout(() => {
      if (!completedRef.current) {
        completedRef.current = true;
        onCompleteRef.current();
      }
    }, finishMs);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(finishTimer);
    };
  }, [visible]);

  const handleEarlyDismiss = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    setExiting(true);
    onCompleteRef.current();
  };

  if (!visible) return null;

  return (
    <div
      role="presentation"
      onClick={handleEarlyDismiss}
      className={`fixed inset-0 z-[80] bg-[#0B0F0C] flex items-center justify-center overflow-hidden select-none transition-[opacity,transform] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[opacity,transform] ${
        exiting ? 'opacity-0 scale-[1.02] pointer-events-none' : 'opacity-100 scale-100 cursor-pointer'
      }`}
    >
      <button
        type="button"
        onClick={handleEarlyDismiss}
        aria-label="Lewati intro"
        className="absolute top-5 right-5 z-10 px-3.5 py-2 rounded-full bg-white/5 border border-white/10 text-xs font-medium text-white/60 hover:text-white transition-colors cursor-pointer"
      >
        Lewati
      </button>

      <div className="relative w-[560px] h-[360px] shrink-0 scale-[0.76] sm:scale-100 will-change-transform">
        <svg
          width="560"
          height="360"
          viewBox="0 0 560 360"
          fill="none"
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none overflow-visible"
        >
          <defs>
            <linearGradient
              id="taktIntroArcGrad"
              x1="24"
              y1="332"
              x2="212"
              y2="180"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#C6F432" stopOpacity="0" />
              <stop offset="55%" stopColor="#C6F432" stopOpacity="0.75" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.95" />
            </linearGradient>
          </defs>
          <path
            d="M 24 332 C 62 182, 132 132, 212 180"
            stroke="url(#taktIntroArcGrad)"
            strokeWidth="1.75"
            strokeLinecap="round"
            pathLength={100}
            className="takt-intro-trail"
          />
        </svg>

        <div
          aria-hidden="true"
          className="takt-intro-point absolute top-0 left-0 w-2.5 h-2.5 rounded-full bg-[#C6F432] shadow-[0_0_16px_rgba(198,244,50,0.8)] pointer-events-none will-change-transform"
        />

        <div className="absolute left-[191px] top-[180px] -translate-y-1/2 flex items-center gap-4">
          <svg
            width="42"
            height="40"
            viewBox="0 0 34 32"
            fill="none"
            aria-hidden="true"
            className="shrink-0 overflow-visible"
          >
            <rect
              x="3.5"
              y="16"
              width="4"
              height="12"
              rx="1.5"
              fill="#FFFFFF"
              className="takt-intro-bar takt-intro-bar-left"
            />
            <g transform="rotate(12 16.8 16)">
              <rect
                x="14.8"
                y="4"
                width="4"
                height="24"
                rx="1.5"
                style={{ fill: 'var(--takt-accent, #C6F432)' }}
                className="takt-intro-bar takt-intro-bar-center"
              />
            </g>
            <rect
              x="25.2"
              y="10"
              width="4"
              height="18"
              rx="1.5"
              fill="#FFFFFF"
              className="takt-intro-bar takt-intro-bar-right"
            />
          </svg>

          <span className="takt-intro-wordmark font-display text-[42px] font-bold uppercase tracking-[0.06em] text-white leading-none whitespace-nowrap">
            TAKT
          </span>
        </div>
      </div>
    </div>
  );
};
