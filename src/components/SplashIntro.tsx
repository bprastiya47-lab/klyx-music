import React, { useEffect, useRef, useState } from 'react';
import { BRAND } from '../brand/brand';
import {
  canSkipIntro,
  computeIntroPhase,
  INTRO_DURATION_MS,
  type ResolvedIntroMode,
} from '../brand/introState';
import { triggerHaptic } from '../utils/appPreferences';

interface SplashIntroProps {
  visible: boolean;
  mode?: ResolvedIntroMode;
  onComplete: () => void;
}

const INTRO_BARS = [
  { x: 104, y: 88, w: 60, h: 336, rx: 20, opacity: 1, delayMs: 0 },
  { x: 192, y: 176, w: 52, h: 104, rx: 18, opacity: 0.95, delayMs: 40 },
  { x: 268, y: 128, w: 52, h: 122, rx: 18, opacity: 0.88, delayMs: 80 },
  { x: 344, y: 88, w: 56, h: 120, rx: 18, opacity: 1, delayMs: 120 },
  { x: 192, y: 294, w: 52, h: 62, rx: 18, opacity: 0.62, delayMs: 160 },
  { x: 268, y: 274, w: 52, h: 114, rx: 18, opacity: 0.85, delayMs: 200 },
  { x: 344, y: 304, w: 56, h: 120, rx: 18, opacity: 1, delayMs: 240 },
] as const;

/**
 * KLYX v7.0 Three-Mode SVG + CSS Intro (K11, K12):
 * - Full (~3.0s): 0-0.35s accent line -> 0.35-1.10s 7 staggered spectrum K bars ->
 *   1.10-1.60s beat pulse + glow ring + warm backdrop + light haptic ->
 *   1.60-2.40s KLYX wordmark reveal + crossing waveform X stroke -> 2.40-3.00s tagline & cross-fade.
 * - Short (~1.2s): single bar pulse + wordmark.
 * - Reduced (~0.6s): static fade honoring prefers-reduced-motion.
 * - Off (0s): completes immediately without blocking.
 * Silent by default (respects browser autoplay policy). Skippable by tap after 0.4s.
 */
export const SplashIntro: React.FC<SplashIntroProps> = ({
  visible,
  mode = 'full',
  onComplete,
}) => {
  const completedRef = useRef(false);
  const startTsRef = useRef<number>(0);
  const hapticFiredRef = useRef(false);
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    if (!visible) return;
    completedRef.current = false;
    hapticFiredRef.current = false;

    const finish = () => {
      if (completedRef.current) return;
      completedRef.current = true;
      onComplete();
    };

    if (mode === 'off') {
      finish();
      return;
    }

    const totalMs = INTRO_DURATION_MS[mode];
    startTsRef.current = performance.now();
    setElapsedMs(0);

    let rafId = 0;
    const tick = (now: number) => {
      const dt = Math.max(0, now - startTsRef.current);
      setElapsedMs(dt);

      // Trigger subtle haptic on Android/mobile at beat pulse moment (1.10s full / 0.15s short)
      const pulseAt = mode === 'full' ? 1100 : mode === 'short' ? 150 : -1;
      if (pulseAt > 0 && !hapticFiredRef.current && dt >= pulseAt) {
        hapticFiredRef.current = true;
        triggerHaptic(10);
      }

      if (dt >= totalMs) {
        finish();
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    const safetyTimer = window.setTimeout(finish, totalMs + 120);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(safetyTimer);
    };
  }, [mode, onComplete, visible]);

  if (!visible || mode === 'off') return null;

  const phase = computeIntroPhase(elapsedMs, mode);
  const duration = INTRO_DURATION_MS[mode];
  const fadeOut =
    phase === 'settle'
      ? Math.max(0, Math.min(1, (duration - elapsedMs) / 420))
      : mode === 'reduced' && elapsedMs > 380
        ? Math.max(0, (duration - elapsedMs) / 220)
        : 1;

  const handleSkip = () => {
    if (completedRef.current) return;
    const dt = performance.now() - startTsRef.current;
    if (!canSkipIntro(dt) && mode !== 'reduced') return;
    completedRef.current = true;
    onComplete();
  };

  // Phase animation progress helpers
  const showLine = mode === 'full' && elapsedMs < 460;
  const lineScaleX =
    mode === 'full' ? Math.max(0.05, Math.min(1, elapsedMs / 300)) : 0;

  const barsProgress = (delayMs: number): number => {
    if (mode !== 'full') return 1;
    const t = (elapsedMs - (350 + delayMs)) / 420;
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    // Ease-out-back subtle overshoot
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  };

  const pulseT =
    mode === 'full'
      ? Math.max(0, Math.min(1, (elapsedMs - 1100) / 500))
      : mode === 'short'
        ? Math.max(0, Math.min(1, elapsedMs / 380))
        : 0;
  const pulseScale =
    pulseT > 0 && pulseT < 1 ? 1 + Math.sin(pulseT * Math.PI) * 0.085 : 1;
  const ringOpacity = pulseT > 0 && pulseT < 1 ? (1 - pulseT) * 0.55 : 0;
  const ringScale = 0.75 + pulseT * 1.45;
  const warmGlowOpacity =
    mode === 'reduced'
      ? 0.22
      : mode === 'short'
        ? 0.25
        : Math.max(0, Math.min(0.32, (elapsedMs - 1050) / 800 * 0.32));

  const wordmarkReveal =
    mode === 'reduced'
      ? 1
      : mode === 'short'
        ? Math.max(0, Math.min(1, (elapsedMs - 240) / 480))
        : Math.max(0, Math.min(1, (elapsedMs - 1600) / 560));

  const xStrokeProgress =
    mode === 'reduced'
      ? 1
      : mode === 'short'
        ? Math.max(0, Math.min(1, (elapsedMs - 380) / 440))
        : Math.max(0, Math.min(1, (elapsedMs - 1880) / 500));

  const taglineOpacity =
    mode === 'reduced'
      ? 0.75
      : mode === 'short'
        ? Math.max(0, Math.min(0.75, (elapsedMs - 650) / 260 * 0.75))
        : Math.max(0, Math.min(0.8, (elapsedMs - 2350) / 360 * 0.8));

  const settleScale = phase === 'settle' ? 0.94 : 1;

  return (
    <div
      onClick={handleSkip}
      role="presentation"
      aria-label={BRAND.name}
      style={{
        opacity: fadeOut,
        backgroundColor: BRAND.colors.background,
        transition: 'opacity 140ms linear',
      }}
      className="fixed inset-0 z-[120] flex flex-col items-center justify-center select-none overflow-hidden cursor-pointer"
    >
      {/* Warm muted lime radial backdrop that awakens on beat pulse */}
      <div
        aria-hidden="true"
        style={{
          opacity: warmGlowOpacity,
          background:
            'radial-gradient(circle at 50% 46%, rgba(196, 241, 53, 0.28) 0%, rgba(18, 28, 19, 0.45) 42%, rgba(11, 15, 12, 0) 74%)',
        }}
        className="pointer-events-none absolute inset-0"
      />

      <div
        style={{
          transform: `scale(${settleScale})`,
          transition: 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className="relative z-10 flex flex-col items-center gap-5 px-6"
      >
        {/* Center stage: horizontal line -> 7 rising K bars -> single beat pulse + ring */}
        <div className="relative flex items-center justify-center w-28 h-28">
          {/* Expanding pulse ring */}
          <div
            aria-hidden="true"
            style={{
              opacity: ringOpacity,
              transform: `scale(${ringScale})`,
              borderColor: BRAND.colors.accent,
            }}
            className="pointer-events-none absolute inset-2 rounded-full border-2"
          />

          {/* 0.00-0.35s accent line */}
          {showLine && (
            <div
              aria-hidden="true"
              style={{
                width: '76px',
                height: '3px',
                backgroundColor: BRAND.colors.accent,
                transform: `scaleX(${lineScaleX})`,
                opacity: elapsedMs < 350 ? 1 : Math.max(0, 1 - (elapsedMs - 350) / 110),
              }}
              className="absolute rounded-full"
            />
          )}

          {/* 7-bar K spectrum mark */}
          <svg
            width={92}
            height={92}
            viewBox="0 0 512 512"
            fill="none"
            aria-hidden="true"
            style={{
              transform: `scale(${pulseScale})`,
            }}
          >
            {INTRO_BARS.map((bar, idx) => {
              const p = barsProgress(bar.delayMs);
              const clampedOpacity = p > 0 ? Math.min(1, p * 1.4) * bar.opacity : 0;
              return (
                <rect
                  key={idx}
                  x={bar.x}
                  y={bar.y}
                  width={bar.w}
                  height={bar.h}
                  rx={bar.rx}
                  fill={BRAND.colors.accent}
                  style={{
                    opacity: clampedOpacity,
                    transformBox: 'fill-box',
                    transformOrigin: '50% 100%',
                    transform: `scaleY(${Math.max(0.01, p)})`,
                  }}
                />
              );
            })}
          </svg>
        </div>

        {/* Pure-SVG Wordmark KLYX with masked letter reveal + crossing waveform X stroke-dashoffset */}
        <div
          style={{
            opacity: wordmarkReveal > 0 ? 1 : 0,
            transform: `translateY(${(1 - wordmarkReveal) * 8}px)`,
          }}
        >
          <svg width={172} height={38} viewBox="0 0 212 48" fill="none" aria-label={BRAND.name}>
            <defs>
              <clipPath id="klyx-wordmark-clip">
                <rect x="0" y="0" width={Math.round(145 * wordmarkReveal)} height="48" />
              </clipPath>
            </defs>
            <g clipPath="url(#klyx-wordmark-clip)">
              <path d="M6 8H14V21.5L29 8H40L22.5 23.6L41 40H29.8L14 25.8V40H6V8Z" fill="#F5F7F2" />
              <path d="M52 8H60V33H82V40H52V8Z" fill="#F5F7F2" />
              <path d="M92 8H101.2L112 22.8L122.8 8H132L116 29.2V40H108V29.2L92 8Z" fill="#F5F7F2" />
            </g>
            {/* Crossing waveform X drawn via stroke-dashoffset */}
            <path
              d="M148 10C158 10 163 20 173 24C183 28 188 38 198 38"
              stroke={BRAND.colors.accent}
              strokeWidth="6.5"
              strokeLinecap="round"
              strokeDasharray="90"
              strokeDashoffset={Math.round(90 * (1 - xStrokeProgress))}
            />
            <path
              d="M198 10C188 10 183 20 173 24C163 28 158 38 148 38"
              stroke="#F5F7F2"
              strokeWidth="6.5"
              strokeLinecap="round"
              strokeDasharray="90"
              strokeDashoffset={Math.round(90 * (1 - Math.max(0, (xStrokeProgress - 0.15) / 0.85)))}
            />
          </svg>
        </div>

        {/* Tagline */}
        <p
          style={{ opacity: taglineOpacity }}
          className="text-xs sm:text-sm text-[#F5F7F2]/80 tracking-wide text-center max-w-xs"
        >
          {BRAND.tagline}
        </p>

        {canSkipIntro(elapsedMs) && mode === 'full' && (
          <span className="mt-2 text-[11px] text-[#F5F7F2]/40">Ketuk layar untuk melewati</span>
        )}
      </div>
    </div>
  );
};
