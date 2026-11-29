import React, { useEffect, useRef, useState } from 'react';

interface SplashIntroProps {
  visible: boolean;
  onComplete: () => void;
}

/**
 * TAKT 1.30s Precision Splash Intro (60 FPS GPU-Composited) in Matte Obsidian & Signal Vermilion.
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
      className={`fixed inset-0 z-[80] bg-[#0D0D0F] flex items-center justify-center overflow-hidden select-none transition-[opacity,transform] duration-[350ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[opacity,transform] ${
        exiting ? 'opacity-0 scale-[1.02] pointer-events-none' : 'opacity-100 scale-100 cursor-pointer'
      }`}
    >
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
              <stop offset="0%" stopColor="#FF4D2D" stopOpacity="0" />
              <stop offset="55%" stopColor="#FF4D2D" stopOpacity="0.7" />
              <stop offset="100%" stopColor="#F4F3EF" stopOpacity="0.95" />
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

        <div
          aria-hidden="true"
          className="takt-intro-point absolute top-0 left-0 w-2 h-2 rounded-full bg-[#F4F3EF] pointer-events-none will-change-transform"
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
              rx="1"
              fill="#F4F3EF"
              className="takt-intro-bar takt-intro-bar-left"
            />
            <g transform="rotate(12 16.8 16)">
              <rect
                x="14.8"
                y="4"
                width="4"
                height="24"
                rx="1"
                fill="#FF4D2D"
                className="takt-intro-bar takt-intro-bar-center"
              />
            </g>
            <rect
              x="25.2"
              y="10"
              width="4"
              height="18"
              rx="1"
              fill="#F4F3EF"
              className="takt-intro-bar takt-intro-bar-right"
            />
          </svg>

          <span className="takt-intro-wordmark font-sans text-[42px] font-bold uppercase tracking-[0.06em] text-[#F4F3EF] leading-none whitespace-nowrap">
            TAKT
          </span>
        </div>
      </div>
    </div>
  );
};
