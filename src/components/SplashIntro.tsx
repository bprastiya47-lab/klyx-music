import React, { useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import { BRAND } from '../brand/brand';
import {
  canSkipIntro,
  computeIntroPhase,
  INTRO_DURATION_MS,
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
  // Fast analytical approximation of cubic-bezier(0.22, 1, 0.36, 1) via binary solve on X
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
 * ReFourX v10 60fps Hardware-Accelerated Kinetic Splash Intro (~1.4s):
 * - Matte obsidian (#0B0F0C) stage with zero blurry neon glow.
 * - Phase 1 (0–380ms): Minimal geometric "X" appears dead-center (continuing seamlessly from index.html boot frame).
 * - Phase 2 (380–1040ms): "X" glides smoothly rightward while "ReFour" unfolds outward from behind the X
 *   via a masked horizontal clip-path reveal with cubic-bezier(0.22, 1, 0.36, 1) easing.
 * - Phase 3 (1040–1400ms): Crisp "ReFourX" lockup hold (~160ms), then smooth opacity crossfade into the app.
 */
export const SplashIntro: React.FC<SplashIntroProps> = ({
  visible,
  mode = 'full',
  onComplete,
}) => {
  const completedRef = useRef(false);
  const startTsRef = useRef<number>(0);
  const hapticFiredRef = useRef(false);
  const chimeRef = useRef<KlyxIntroChimeHandle | null>(null);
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
      onComplete();
    };

    if (mode === 'off') {
      finish();
      return;
    }

    // Start synchronized Web Audio startup chime (respects reduced-motion & mute preference)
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
    startTsRef.current = performance.now();
    setElapsedMs(0);

    let rafId = 0;
    const tick = (now: number) => {
      const dt = Math.max(0, now - startTsRef.current);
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

    rafId = requestAnimationFrame(tick);
    const safetyTimer = window.setTimeout(finish, totalMs + 120);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(safetyTimer);
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
      chimeRef.current?.stop();
      chimeRef.current = null;
    };
  }, [mode, onComplete, visible]);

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
    const dt = performance.now() - startTsRef.current;
    if (!canSkipIntro(dt) && mode !== 'reduced') return;
    completedRef.current = true;
    onComplete();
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

  // Kinetic X -> ReFourX Choreography (~1.4s full):
  // Phase 1: X lands crisp at center (offset -72px from its final right-aligned slot in "ReFourX")
  // Phase 2: X glides right (-72px -> 0px) while "ReFour" unfolds outward from behind X via clip-path mask
  const phase1End = mode === 'short' ? 260 : 380;
  const phase2End = mode === 'short' ? 760 : 1040;
  const phase2Span = phase2End - phase1End;

  const xLandT = mode === 'reduced' ? 1 : cubicBezierEaseOut(elapsedMs / phase1End);
  const xScale = mode === 'reduced' ? 1 : 1.12 - 0.12 * xLandT;
  const xOpacity = mode === 'reduced' ? 1 : clamp01(elapsedMs / 90);

  const revealT =
    mode === 'reduced' ? 1 : cubicBezierEaseOut((elapsedMs - phase1End) / phase2Span);

  // X starts visually centered over the stage (-72px left of final wordmark slot), then slides right to 0px
  const xTranslateX = mode === 'reduced' ? 0 : -72 * (1 - revealT);

  // "ReFour" unfolds smoothly outward from behind the X using right-to-left horizontal mask reveal
  const maskLeftPct = mode === 'reduced' ? 0 : Math.max(0, (1 - revealT) * 100);
  const prefixTranslateX = mode === 'reduced' ? 0 : 28 * (1 - revealT);
  const prefixOpacity = mode === 'reduced' ? 1 : clamp01(revealT * 1.65);

  return (
    <div
      data-testid="refourx-splash-intro"
      data-intro-phase={phase}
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
