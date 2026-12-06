import React, { useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import { BRAND } from '../brand/brand';
import {
  canSkipIntro,
  computeIntroPhase,
  INTRO_DURATION_MS,
  type ResolvedIntroMode,
} from '../brand/introState';
import { startKlyxIntroChime, type KlyxIntroChimeHandle } from '../audio/taktChime';
import { triggerHaptic } from '../utils/appPreferences';
import { KLYX_PITCH_BG_HEX, KlyxGlyphX, KlyxMark, KlyxWordmarkKLY } from './TaktLogo';

interface SplashIntroProps {
  visible: boolean;
  mode?: ResolvedIntroMode;
  onComplete: () => void;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function easeOutCubic(t: number): number {
  const p = clamp01(t);
  return 1 - Math.pow(1 - p, 3);
}

function easeOutBack(t: number): number {
  const p = clamp01(t);
  const c1 = 1.45;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
}

/**
 * KLYX 60fps Hardware-Accelerated Branded Splash Intro (X -> KLYX + Web Audio Chime):
 * - GPU-composited using ONLY `transform` and `opacity` on #060606 pitch-black background.
 * - Phase 1 (0–550ms): Two-tone X (#B8F21D + #FFFFFF) snaps scale(1.22) -> scale(1) at center.
 * - Phase 2 (550–1150ms): X glides right while 4 #B8F21D K-equalizer columns stagger left->right
 *   and wide white K L Y letters slide/fade into place.
 * - Phase 3 (1150–2100ms): Clean lockup hold, then crossfade into EntryGateScreen / app.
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
        chordDelayMs: mode === 'short' ? 300 : 550,
      });
      chimeRef.current = chimeHandle;
      if (chimeHandle.blocked) {
        setAudioBlocked(true);
      }
    }

    // Unlock audio on first pointer or key interaction without blocking the intro animation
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

      const revealAt = mode === 'full' ? 550 : mode === 'short' ? 300 : -1;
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

  // Crossfade out during final 360ms (full) / 260ms (short) / 200ms (reduced)
  const fadeWindowMs = mode === 'full' ? 360 : mode === 'short' ? 260 : 200;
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

  // Choreography timing constants (GPU transform & opacity ONLY)
  const phase1End = mode === 'short' ? 300 : 550;
  const phase2End = mode === 'short' ? 720 : 1150;
  const phase2Span = phase2End - phase1End;

  // Phase 1: X snaps from scale(1.22) -> scale(1) at exact screen center (-95px from final lockup X position)
  const xLandT = mode === 'reduced' ? 1 : easeOutCubic(elapsedMs / phase1End);
  const xScale = mode === 'reduced' ? 1 : 1.22 - 0.22 * xLandT;
  const xOpacity = mode === 'reduced' ? 1 : clamp01(elapsedMs / 120);

  // Phase 2: X glides smoothly right from -95px to 0px
  const glideT =
    mode === 'reduced' ? 1 : easeOutCubic((elapsedMs - phase1End) / (phase2Span * 0.78));
  const xTranslateX = mode === 'reduced' ? 0 : -95 * (1 - glideT);

  // 4 #B8F21D equalizer columns stagger left -> right inside Phase 2
  const colDelayStep = mode === 'short' ? 50 : 85;
  const colDur = mode === 'short' ? 200 : 280;
  const makeColumnStyle = (colIndex: number): React.CSSProperties => {
    if (mode === 'reduced') {
      return { opacity: 1, transform: 'scaleY(1)', transformBox: 'fill-box', transformOrigin: '50% 100%' };
    }
    const raw = (elapsedMs - (phase1End + colIndex * colDelayStep)) / colDur;
    const p = raw <= 0 ? 0 : raw >= 1 ? 1 : easeOutBack(raw);
    return {
      opacity: clamp01(raw * 1.8),
      transformBox: 'fill-box',
      transformOrigin: '50% 100%',
      transform: `scaleY(${Math.max(0.01, p)})`,
      willChange: 'transform, opacity',
    };
  };

  const columnStyles = [
    makeColumnStyle(0),
    makeColumnStyle(1),
    makeColumnStyle(2),
    makeColumnStyle(3),
  ] as const;

  // Wide white K L Y letters slide & fade into place during Phase 2
  const klyT =
    mode === 'reduced' ? 1 : easeOutCubic((elapsedMs - (phase1End + 110)) / (phase2Span * 0.72));
  const klyOpacity = mode === 'reduced' ? 1 : klyT;
  const klyTranslateX = mode === 'reduced' ? 0 : -16 * (1 - klyT);

  return (
    <div
      data-testid="klyx-splash-intro"
      data-intro-phase={phase}
      onClick={handleSkip}
      role="presentation"
      aria-label={BRAND.name}
      style={{
        opacity: fadeOut,
        backgroundColor: KLYX_PITCH_BG_HEX,
        willChange: 'opacity',
      }}
      className="fixed inset-0 z-[120] flex flex-col items-center justify-center select-none overflow-hidden cursor-pointer"
    >
      {/* Main GPU-composited X -> KLYX Lockup Stage */}
      <div
        className="relative z-10 flex items-center justify-center"
        style={{ willChange: 'transform, opacity' }}
      >
        <div className="inline-flex items-center">
          {/* 4-column sharp-cornered #B8F21D K-equalizer mark */}
          <div className="mr-3 flex items-center">
            <KlyxMark size={48} columnStyles={columnStyles} />
          </div>

          {/* Wide geometric white K L Y */}
          <div
            style={{
              opacity: klyOpacity,
              transform: `translate3d(${klyTranslateX}px, 0, 0)`,
              willChange: 'transform, opacity',
            }}
            className="flex items-center mr-1"
          >
            <KlyxWordmarkKLY height={36} />
          </div>

          {/* Modular Two-Tone X (#B8F21D + #FFFFFF) — lands at center then glides right */}
          <div
            data-testid="klyx-intro-x-glyph"
            style={{
              opacity: xOpacity,
              transform: `translate3d(${xTranslateX}px, 0, 0) scale(${xScale})`,
              willChange: 'transform, opacity',
            }}
            className="flex items-center"
          >
            <KlyxGlyphX height={36} />
          </div>
        </div>
      </div>

      {/* Subtle non-intrusive audio unlock pill when browser autoplay policy blocks sound */}
      {audioBlocked && mode !== 'reduced' && (
        <button
          type="button"
          onClick={handleTapForSound}
          aria-label="Tap for sound"
          className="fixed bottom-[max(24px,env(safe-area-inset-bottom,24px))] left-1/2 -translate-x-1/2 z-20 h-9 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-white/85 text-xs font-medium inline-flex items-center gap-1.5 backdrop-blur-md cursor-pointer transition-colors"
        >
          <Volume2 className="w-3.5 h-3.5 text-[#B8F21D]" aria-hidden="true" />
          <span>Tap for sound</span>
        </button>
      )}
    </div>
  );
};
