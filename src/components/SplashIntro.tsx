import React, { useEffect, useRef, useState } from 'react';

interface SplashIntroProps {
  visible: boolean;
  onComplete: () => void;
}

/**
 * TAKT Fast & Fluid Splash Intro (Strictly 1.30s total, 60 FPS GPU-composited):
 * - Phase 1 (0.00s – 0.55s): Sharp champagne light point sweeps from bottom-left along
 *   a smooth Bezier arc with a thin fading curve trail, landing squarely at Beat Mark center.
 * - Phase 2 (0.55s – 0.95s): Impact springs open the 3 capsule bars of The Beat Mark and
 *   unmasks the tight-tracked TAKT wordmark horizontally via clip-path.
 * - Phase 3 (0.95s – 1.30s): Smooth lift-and-fade out (opacity 0 + scale 1.03) straight into the app.
 *
 * Timer immunity: onComplete is stored in a ref so background data fetches re-rendering App.tsx
 * can NEVER cancel or restart the 1.30s timeline.
 */
export const SplashIntro: React.FC<SplashIntroProps> = ({ visible, onComplete }) => {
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

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const exitStartMs = prefersReduced ? 350 : 950;
    const finishMs = prefersReduced ? 600 : 1300;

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
      className={`fixed inset-0 z-[80] bg-[#0A0C10] flex items-center justify-center overflow-hidden select-none transition-[opacity,transform] duration-[350ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[opacity,transform] ${
        exiting ? 'opacity-0 scale-[1.03] pointer-events-none' : 'opacity-100 scale-100 cursor-pointer'
      }`}
    >
      {/* Shared 560x360 pixel coordinate stage so arc trail & light point align 1:1 */}
      <div className="relative w-[560px] h-[360px] shrink-0 scale-[0.76] sm:scale-100 will-change-transform">
        {/* Phase 1: Thin curved SVG arc trail that draws & fades right behind the point */}
        <svg
          width="560"
          height="360"
          viewBox="0 0 560 360"
          fill="none"
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none overflow-visible"
        >
          <defs>
            <linearGradient id="taktIntroArcGrad" x1="24" y1="332" x2="212" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#E5B980" stopOpacity="0" />
              <stop offset="55%" stopColor="#E5B980" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#F4F4F5" stopOpacity="0.95" />
            </linearGradient>
          </defs>
          <path
            d="M 24 332 C 62 182, 132 132, 212 180"
            stroke="url(#taktIntroArcGrad)"
            strokeWidth="1.5"
            strokeLinecap="round"
            pathLength={100}
            className="takt-intro-trail"
          />
        </svg>

        {/* Phase 1: Sharp luminous point traveling along the exact same Bezier curve */}
        <div
          aria-hidden="true"
          className="takt-intro-point absolute top-0 left-0 w-2.5 h-2.5 rounded-full bg-[#F4F4F5] shadow-[0_0_12px_2px_rgba(229,185,128,0.85)] pointer-events-none will-change-transform"
        />

        {/* Phase 2: Exact center-aligned Beat Mark + TAKT Wordmark lockup (no box, no tagline) */}
        <div className="absolute left-[191px] top-[180px] -translate-y-1/2 flex items-center gap-3.5">
          {/* 3-Bar Beat Mark centered at (212, 180) */}
          <svg
            width="42"
            height="40"
            viewBox="0 0 34 32"
            fill="none"
            aria-hidden="true"
            className="shrink-0 overflow-visible"
          >
            {/* Left short ivory bar */}
            <rect
              x="3.5"
              y="16"
              width="4.4"
              height="12"
              rx="2.2"
              fill="#F4F4F5"
              className="takt-intro-bar takt-intro-bar-left"
            />

            {/* Center tall 12deg tilted Warm Champagne metronome needle */}
            <g transform="rotate(12 16.8 16)">
              <rect
                x="14.6"
                y="4"
                width="4.4"
                height="24"
                rx="2.2"
                fill="#E5B980"
                className="takt-intro-bar takt-intro-bar-center"
              />
            </g>

            {/* Right medium ivory bar */}
            <rect
              x="25"
              y="10"
              width="4.4"
              height="18"
              rx="2.2"
              fill="#F4F4F5"
              className="takt-intro-bar takt-intro-bar-right"
            />
          </svg>

          {/* Horizontal clip-path mask reveal for TAKT wordmark */}
          <span className="takt-intro-wordmark font-sans text-[44px] font-extrabold uppercase tracking-[-0.04em] text-[#F4F4F5] leading-none whitespace-nowrap">
            TAKT
          </span>
        </div>
      </div>
    </div>
  );
};
