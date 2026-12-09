import React, { useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import { APP_VERSION, BRAND } from '../brand/brand';
import {
  canSkipIntro,
  computeIntroElapsedMs,
  computeIntroPhase,
  INTRO_DURATION_MS,
  INTRO_FAILSAFE_BUFFER_MS,
  type ResolvedIntroMode,
} from '../brand/introState';
import { startKlyxIntroChime, type KlyxIntroChimeHandle } from '../audio/klyxChime';
import { triggerHaptic } from '../utils/appPreferences';
import {
  REFOURX_OBSIDIAN_HEX,
  ReFourXGlyphX,
  ReFourXWordmarkPrefix,
} from './KlyxLogo';

interface SplashIntroProps {
  visible: boolean;
  mode?: ResolvedIntroMode;
  onComplete: () => void;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

/**
 * Exact cubic-bezier(0.22, 1, 0.36, 1) ease-out curve for crisp kinetic brand motion.
 */
function cubicBezierEaseOut(t: number): number {
  const x = clamp01(t);
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 8; i++) {
    const mid = (lo + hi) * 0.5;
    const inv = 1 - mid;
    const bx = 3 * inv * inv * mid * 0.22 + 3 * inv * mid * mid * 0.36 + mid * mid * mid;
    if (bx < x) lo = mid;
    else hi = mid;
  }
  const u = (lo + hi) * 0.5;
  const inv = 1 - u;
  return 3 * inv * inv * u * 1.0 + 3 * inv * u * u * 1.0 + u * u * u;
}

/**
 * ReFourX 60fps Anti-Stuck Kinetic Splash Intro (~1.4s):
 * - Persistent top-level overlay: never unmounts/restarts when authState settles.
 * - Tracks wall-clock time (`Date.now() - startWallMs`) alongside rAF + hard failsafe
 *   timeout (`totalMs + 250ms`) so throttled tabs/WebViews can never freeze on the intro.
 * - Tap/click anywhere to skip smoothly after 250ms.
 */
export const SplashIntro: React.FC<SplashIntroProps> = ({
  visible,
  mode = 'full',
  onComplete,
}) => {
  const completedRef = useRef(false);
  const startWallMsRef = useRef<number>(0);
  const startPerfMsRef = useRef<number>(0);
  const hapticFiredRef = useRef(false);
  const chimeRef = useRef<KlyxIntroChimeHandle | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const [elapsedMs, setElapsedMs] = useState(0);
  const [audioBlocked, setAudioBlocked] = useState(false);

  useEffect(() => {
    if (!visible) return;
    completedRef.current = false;
    hapticFiredRef.current = false;
    setAudioBlocked(false);

    const finish = () => {
      if (completedRef.current) return;
      completedRef.current = true;
      onCompleteRef.current();
    };

    if (mode === 'off') {
      finish();
      return;
    }

    let chimeHandle: KlyxIntroChimeHandle | null = null;
    if (mode === 'full' || mode === 'short') {
      chimeHandle = startKlyxIntroChime({
        chordDelayMs: mode === 'short' ? 260 : 380,
      });
      chimeRef.current = chimeHandle;
      if (chimeHandle.blocked) {
        setAudioBlocked(true);
      }
    }

    const handleFirstInteraction = () => {
      if (!chimeRef.current) return;
      void chimeRef.current.unlock().then((ok) => {
        if (ok) setAudioBlocked(false);
      });
    };

    window.addEventListener('pointerdown', handleFirstInteraction, { once: true, passive: true });
    window.addEventListener('keydown', handleFirstInteraction, { once: true, passive: true });

    const totalMs = INTRO_DURATION_MS[mode];
    startWallMsRef.current = Date.now();
    startPerfMsRef.current = typeof performance !== 'undefined' ? performance.now() : 0;
    setElapsedMs(0);

    let rafId = 0;
    const tick = (nowPerf: number) => {
      if (completedRef.current) return;
      const dt = computeIntroElapsedMs(
        startWallMsRef.current,
        Date.now(),
        startPerfMsRef.current,
        nowPerf
      );
      setElapsedMs(dt);

      const revealAt = mode === 'full' ? 380 : mode === 'short' ? 260 : -1;
      if (revealAt > 0 && !hapticFiredRef.current && dt >= revealAt) {
        hapticFiredRef.current = true;
        triggerHaptic(8);
      }

      if (dt >= totalMs) {
        finish();
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    const handleVisibilityChange = () => {
      if (completedRef.current) return;
      const dt = computeIntroElapsedMs(startWallMsRef.current, Date.now());
      if (dt >= totalMs) {
        finish();
      } else {
        setElapsedMs(dt);
      }
    };

    rafId = requestAnimationFrame(tick);
    const safetyTimer = window.setTimeout(finish, totalMs + INTRO_FAILSAFE_BUFFER_MS);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(safetyTimer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
      chimeRef.current?.stop();
      chimeRef.current = null;
    };
  }, [mode, visible]);

  if (!visible || mode === 'off') return null;

  const phase = computeIntroPhase(elapsedMs, mode);
  const duration = INTRO_DURATION_MS[mode];

  // Smooth crossfade out during final 220ms (full) / 190ms (short) / 180ms (reduced)
  const fadeWindowMs = mode === 'full' ? 220 : mode === 'short' ? 190 : 180;
  const fadeOut =
    elapsedMs > duration - fadeWindowMs
      ? clamp01((duration - elapsedMs) / fadeWindowMs)
      : 1;

  const handleSkip = () => {
    if (completedRef.current) return;
    const dt = computeIntroElapsedMs(
      startWallMsRef.current,
      Date.now(),
      startPerfMsRef.current,
      typeof performance !== 'undefined' ? performance.now() : undefined
    );
    if (!canSkipIntro(dt) && mode !== 'reduced') return;
    completedRef.current = true;
    onCompleteRef.current();
  };

  const handleTapForSound = (e: React.MouseEvent) => {
    e.stopPropagation();
    triggerHaptic(6);
    if (chimeRef.current) {
      void chimeRef.current.unlock().then((ok) => {
        if (ok) setAudioBlocked(false);
      });
    }
  };

  const phase1End = mode === 'short' ? 260 : 380;
  const phase2End = mode === 'short' ? 760 : 1040;
  const phase2Span = phase2End - phase1End;

  const xLandT = mode === 'reduced' ? 1 : cubicBezierEaseOut(elapsedMs / phase1End);
  const xScale = mode === 'reduced' ? 1 : 1.06 - 0.06 * xLandT;
  // Stay visible at opacity 1 from Frame 0 to hand off seamlessly from #refourx-boot-splash with zero black blink
  const xOpacity = 1;

  const revealT =
    mode === 'reduced' ? 1 : cubicBezierEaseOut((elapsedMs - phase1End) / phase2Span);

  const xTranslateX = mode === 'reduced' ? 0 : -72 * (1 - revealT);
  const maskLeftPct = mode === 'reduced' ? 0 : Math.max(0, (1 - revealT) * 100);
  const prefixTranslateX = mode === 'reduced' ? 0 : 28 * (1 - revealT);
  const prefixOpacity = mode === 'reduced' ? 1 : clamp01(revealT * 1.65);

  return (
    <div
      data-testid="refourx-splash-intro"
      data-intro-phase={phase}
      data-app-version={APP_VERSION}
      onClick={handleSkip}
      role="presentation"
      aria-label={BRAND.name}
      style={{
        opacity: fadeOut,
        backgroundColor: REFOURX_OBSIDIAN_HEX,
        willChange: 'opacity',
      }}
      className="fixed inset-0 z-[120] flex flex-col items-center justify-center select-none overflow-hidden cursor-pointer"
    >
      {/* Hardware-accelerated X -> ReFourX Masked Horizontal Reveal Stage */}
      <div
        className="relative z-10 flex items-center justify-center"
        style={{ willChange: 'transform, opacity' }}
      >
        <div className="relative inline-flex items-center">
          {/* Masked horizontal reveal container for "ReFour" emerging from behind X */}
          <div
            data-testid="refourx-intro-prefix"
            style={{
              opacity: prefixOpacity,
              clipPath: `inset(0 0 0 ${maskLeftPct.toFixed(2)}%)`,
              transform: `translate3d(${prefixTranslateX.toFixed(2)}px, 0, 0)`,
              willChange: 'transform, opacity, clip-path',
            }}
            className="flex items-center pr-0.5 overflow-hidden"
          >
            <ReFourXWordmarkPrefix height={48} />
          </div>

          {/* Minimal Geometric X — appears dead-center first, then glides right */}
          <div
            data-testid="refourx-intro-x-glyph"
            style={{
              opacity: xOpacity,
              transform: `translate3d(${xTranslateX.toFixed(2)}px, 0, 0) scale(${xScale.toFixed(4)})`,
              willChange: 'transform, opacity',
            }}
            className="relative z-10 flex items-center"
          >
            <ReFourXGlyphX height={48} />
          </div>
        </div>
      </div>

      {/* Subtle non-intrusive audio unlock control when browser autoplay policy blocks sound */}
      {audioBlocked && mode !== 'reduced' && (
        <button
          type="button"
          onClick={handleTapForSound}
          aria-label="Ketuk untuk suara"
          className="fixed bottom-[max(24px,env(safe-area-inset-bottom,24px))] left-1/2 -translate-x-1/2 z-20 min-h-[44px] px-4 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-[#F4F7F4] text-xs font-medium inline-flex items-center gap-2 backdrop-blur-md cursor-pointer transition-colors"
        >
          <Volume2 className="w-3.5 h-3.5 text-[#C4F135]" aria-hidden="true" />
          <span>Ketuk untuk suara</span>
        </button>
      )}
    </div>
  );
};
