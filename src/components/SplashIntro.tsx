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
  REFOURX_ACCENT_HEX,
  REFOURX_OBSIDIAN_HEX,
  ReFourXMark,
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
 * Exact cubic-bezier(0.22, 1, 0.36, 1) architectural ease-out curve.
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
 * ReFourX v13 Vertical Cinematic Splash Intro (Sculptural Folded-Ribbon X):
 * - Full-screen matte obsidian (#0B0F0C) with an ultra-subtle radial ambient spotlight behind the emblem.
 * - Phase 1 (0%–38%): Left & right titanium wings glide & unfold + emblem scales 0.86 -> 1.0 while the
 *   interlocking central ribbon knot locks into (120,120).
 * - Phase 2 (35%–72%): Razor-sharp electric lime (#C4F135) bevel gleam sweeps across all 4 inner cavities;
 *   directly beneath the emblem, unified wordmark "ReFourX" rises gently with tightening letter-spacing
 *   (-0.03em) accompanied by an ultra-thin electric lime accent line expanding from center.
 * - Phase 3 (72%–100%): Brief calm settle then smooth opacity crossfade into the app.
 * - App Mode: 1350ms | Cinematic / Replay: 2400ms | Reduced Motion: 500ms | 1-tap skip + anti-stuck failsafe.
 */
export const SplashIntro: React.FC<SplashIntroProps> = ({
  visible,
  mode = 'short',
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

    const totalMs = INTRO_DURATION_MS[mode];

    let chimeHandle: KlyxIntroChimeHandle | null = null;
    if (mode === 'full' || mode === 'short') {
      chimeHandle = startKlyxIntroChime({
        lockDelayMs: Math.round(totalMs * 0.14),
        chordDelayMs: Math.round(totalMs * 0.36),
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

    startWallMsRef.current = Date.now();
    startPerfMsRef.current = typeof performance !== 'undefined' ? performance.now() : 0;
    setElapsedMs(0);

    let rafId = 0;
    let lastPaintWallMs = 0;
    const tick = (nowPerf: number) => {
      if (completedRef.current) return;
      const nowWall = Date.now();
      const dt = computeIntroElapsedMs(
        startWallMsRef.current,
        nowWall,
        startPerfMsRef.current,
        nowPerf
      );
      if (dt >= totalMs) {
        finish();
        return;
      }
      // Cap React SVG re-renders to ~30fps so cold-start hydration on Android WebView stays buttery & never freezes
      if (nowWall - lastPaintWallMs >= 28) {
        lastPaintWallMs = nowWall;
        setElapsedMs(dt);
      }

      const revealAt = mode === 'reduced' ? -1 : Math.round(totalMs * 0.36);
      if (revealAt > 0 && !hapticFiredRef.current && dt >= revealAt) {
        hapticFiredRef.current = true;
        triggerHaptic(7);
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
    // Wall-clock heartbeat ensures Android WebView rAF throttling can never freeze or stall the splash screen
    const wallHeartbeat = window.setInterval(() => {
      if (completedRef.current) return;
      const nowWall = Date.now();
      const dt = computeIntroElapsedMs(startWallMsRef.current, nowWall);
      if (dt >= totalMs) {
        finish();
        return;
      }
      if (nowWall - lastPaintWallMs >= 65) {
        lastPaintWallMs = nowWall;
        setElapsedMs(dt);
      }
    }, 60);
    const safetyTimer = window.setTimeout(finish, totalMs + INTRO_FAILSAFE_BUFFER_MS);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearInterval(wallHeartbeat);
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
  const progress = duration > 0 ? clamp01(elapsedMs / duration) : 1;
  const isReduced = mode === 'reduced';

  // Phase 3 (72%–100%): Calm settle then smooth opacity crossfade into the app
  const fadeStartRatio = isReduced ? 0.56 : 0.82;
  const fadeOut =
    progress > fadeStartRatio
      ? clamp01((1 - progress) / (1 - fadeStartRatio))
      : 1;

  const handleSkip = () => {
    if (completedRef.current) return;
    const dt = computeIntroElapsedMs(
      startWallMsRef.current,
      Date.now(),
      startPerfMsRef.current,
      typeof performance !== 'undefined' ? performance.now() : undefined
    );
    if (!canSkipIntro(dt) && !isReduced) return;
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

  // Phase 1 (0%–38%): Folded wings glide & unfold + emblem scales smoothly 0.86 -> 1.0 + central knot locks
  const phase1Raw = isReduced ? 1 : clamp01(progress / 0.38);
  const unfoldT = isReduced ? 1 : cubicBezierEaseOut(phase1Raw);
  const knotT = isReduced ? 1 : cubicBezierEaseOut(clamp01((progress - 0.06) / 0.32));
  const emblemScale = isReduced ? 1 : 0.86 + 0.14 * unfoldT;
  const emblemOpacity = isReduced ? 1 : clamp01(progress / 0.14);

  // Phase 2 (35%–72%): Electric lime bevel gleam + vertical wordmark reveal + ultra-thin lime accent line
  const phase2Raw = isReduced ? 1 : clamp01((progress - 0.35) / 0.37);
  const revealT = isReduced ? 1 : cubicBezierEaseOut(phase2Raw);
  const gleamT = isReduced ? 0 : phase2Raw;

  const wordmarkTranslateY = isReduced ? 0 : (1 - revealT) * 14;
  const wordmarkOpacity = isReduced ? 1 : clamp01(revealT * 1.35);
  const wordmarkTrackingEm = isReduced ? -0.03 : 0.12 - 0.15 * revealT;
  const accentLineScaleX = isReduced
    ? 1
    : cubicBezierEaseOut(clamp01((progress - 0.44) / 0.28));
  const spotlightOpacity = isReduced ? 0.55 : 0.25 + unfoldT * 0.45;

  return (
    <div
      data-testid="refourx-splash-intro"
      data-intro-phase={phase}
      data-intro-layout="vertical-cinematic"
      data-app-version={APP_VERSION}
      data-brand-concept="sculptural-folded-ribbon-x"
      onClick={handleSkip}
      role="presentation"
      aria-label={BRAND.name}
      style={{
        opacity: fadeOut,
        backgroundColor: REFOURX_OBSIDIAN_HEX,
        willChange: 'opacity',
      }}
      className="fixed inset-0 z-[120] flex flex-col items-center justify-center select-none overflow-hidden cursor-pointer px-6"
    >
      {/* Ultra-subtle radial obsidian ambient spotlight behind the emblem */}
      <div
        aria-hidden="true"
        style={{
          opacity: spotlightOpacity,
          background:
            'radial-gradient(circle at 50% 44%, rgba(196, 241, 53, 0.048) 0%, rgba(42, 50, 45, 0.18) 24%, rgba(11, 15, 12, 0) 62%)',
          willChange: 'opacity',
        }}
        className="pointer-events-none absolute inset-0"
      />

      {/* Vertical Cinematic Composition: Large Emblem Top-Center -> ReFourX Wordmark -> Ultra-Thin Lime Line */}
      <div className="relative z-10 flex flex-col items-center justify-center">
        {/* Large Sculptural Folded-Ribbon X Emblem (140px desktop / 132px compact viewport) */}
        <div
          data-testid="refourx-intro-x-glyph"
          style={{
            opacity: emblemOpacity,
            transform: `scale(${emblemScale.toFixed(4)})`,
            willChange: 'transform, opacity',
          }}
          className="relative flex items-center justify-center w-[132px] h-[132px] sm:w-[144px] sm:h-[144px]"
        >
          <ReFourXMark
            size={144}
            withTile={false}
            unfoldProgress={unfoldT}
            knotProgress={knotT}
            gleamProgress={gleamT}
            className="w-full h-full"
          />
        </div>

        {/* Unified bold geometric grotesque "ReFourX" wordmark rising cleanly beneath the emblem */}
        <div
          data-testid="refourx-intro-wordmark"
          style={{
            opacity: wordmarkOpacity,
            transform: `translate3d(0, ${wordmarkTranslateY.toFixed(2)}px, 0)`,
            letterSpacing: `${wordmarkTrackingEm.toFixed(4)}em`,
            willChange: 'transform, opacity',
          }}
          className="mt-7 font-display font-bold text-[34px] sm:text-[40px] leading-none text-[#F4F7F4] whitespace-nowrap"
        >
          {BRAND.name}
        </div>

        {/* Ultra-thin electric lime accent line expanding cleanly from center beneath the wordmark */}
        <div
          data-testid="refourx-intro-accent-line"
          aria-hidden="true"
          style={{
            backgroundColor: REFOURX_ACCENT_HEX,
            transform: `scaleX(${accentLineScaleX.toFixed(4)})`,
            opacity: wordmarkOpacity,
            willChange: 'transform, opacity',
          }}
          className="mt-3.5 h-[1.5px] w-20 origin-center rounded-full"
        />
      </div>

      {/* Subtle non-intrusive audio unlock control when browser autoplay policy blocks sound */}
      {audioBlocked && !isReduced && (
        <button
          type="button"
          onClick={handleTapForSound}
          aria-label="Ketuk untuk suara"
          className="fixed bottom-[max(24px,env(safe-area-inset-bottom,24px))] left-1/2 -translate-x-1/2 z-20 min-h-[44px] px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[#F4F7F4] text-xs font-medium inline-flex items-center gap-2 backdrop-blur-md cursor-pointer transition-colors"
        >
          <Volume2 className="w-3.5 h-3.5 text-[#C4F135]" aria-hidden="true" />
          <span>Ketuk untuk suara</span>
        </button>
      )}
    </div>
  );
};
