import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Volume2 } from 'lucide-react';
import { APP_VERSION, BRAND } from '../brand/brand';
import {
  canSkipIntro,
  computeIntroElapsedMs,
  INTRO_DURATION_MS,
  INTRO_FAILSAFE_BUFFER_MS,
  type ResolvedIntroMode,
} from '../brand/introState';
import { startKlyxIntroChime, type KlyxIntroChimeHandle } from '../audio/klyxChime';
import { triggerHaptic } from '../utils/appPreferences';
import {
  LeoLogo,
  resolveLeoRevealVideoSrc,
} from '../features/v10/voiceBot/LeoLogo';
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

type IntroAct = 'refourx' | 'leo';

const NATIVE_SHORT_INTRO_MS = 1250;
const DESKTOP_CINEMATIC_INTRO_MS = 1600;
const LEO_STAGE_FULL_MS = 3600;
const LEO_STAGE_SHORT_MS = 2850;
const LEO_STAGE_REDUCED_MS = 1050;
const EXIT_FADE_MS = 260;

function notifyNativeIntroComplete(): void {
  try {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return;
    const plugins = (
      Capacitor as unknown as {
        Plugins?: { TaktPlayer?: { notifyIntroComplete?: () => Promise<unknown> } };
      }
    ).Plugins;
    void plugins?.TaktPlayer?.notifyIntroComplete?.().catch(() => {});
  } catch {
    // Ignore bridge unavailability on web
  }
}

/**
 * ReFourX v15 60fps Pure CSS GPU Two-Act Splash Intro (ReFourX Mecha Interlock RX -> Leo AI):
 * - Zero per-frame React state loops: all emblem & stage transitions run on the GPU compositor
 *   via pure CSS @keyframes (transform & opacity only, zero full-screen clip-path repaints).
 * - Defers animation start by 1 paint frame (rAF) so initial React hydration never stalls or
 *   freezes Frame 0–50% of the ReFourX Mecha Interlock RX intro.
 * - Act 1: ReFourX Folded-Ribbon RX interlock + wordmark + "Supported Leo AI" footer credit.
 * - Act 2: Seamless Leo AI logo reveal video over instant-visible golden-ivory vector base +
 *   "Leo AI" & "Supported Leo AI" underneath (always plays in full, short, and reduced modes).
 * - Triple completion guarantee (video onEnded + stage timer + hard wall-clock failsafe) so
 *   the intro can never get stuck on throttled tabs or autoplay-restricted browsers.
 */
export const SplashIntro: React.FC<SplashIntroProps> = ({
  visible,
  mode = 'short',
  onComplete,
}) => {
  const completedRef = useRef(false);
  const exitingRef = useRef(false);
  const startWallMsRef = useRef<number>(0);
  const startPerfMsRef = useRef<number>(0);
  const actStartWallMsRef = useRef<number>(0);
  const chimeRef = useRef<KlyxIntroChimeHandle | null>(null);
  const leoVideoRef = useRef<HTMLVideoElement | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const completeTimerRef = useRef<number | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const [audioBlocked, setAudioBlocked] = useState(false);
  const [animStarted, setAnimStarted] = useState(false);
  const [act, setAct] = useState<IntroAct>('refourx');
  const [exiting, setExiting] = useState(false);
  const [leoVideoReady, setLeoVideoReady] = useState(false);
  const [leoVideoFailed, setLeoVideoFailed] = useState(false);

  const isNative = Capacitor.isNativePlatform();
  const isReduced = mode === 'reduced';
  const refourxDurationMs =
    mode === 'reduced' || mode === 'off'
      ? INTRO_DURATION_MS[mode]
      : isNative && mode === 'short'
        ? NATIVE_SHORT_INTRO_MS
        : mode === 'short'
          ? INTRO_DURATION_MS.short
          : DESKTOP_CINEMATIC_INTRO_MS;

  const hasLeoAct = mode !== 'off';
  const leoDurationMs = !hasLeoAct
    ? 0
    : mode === 'reduced'
      ? LEO_STAGE_REDUCED_MS
      : mode === 'short'
        ? LEO_STAGE_SHORT_MS
        : LEO_STAGE_FULL_MS;
  const totalSequenceMs = refourxDurationMs + leoDurationMs;

  const finishImmediate = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    if (completeTimerRef.current !== null) {
      window.clearTimeout(completeTimerRef.current);
      completeTimerRef.current = null;
    }
    notifyNativeIntroComplete();
    onCompleteRef.current();
  }, []);

  const beginSmoothExit = useCallback(() => {
    if (completedRef.current || exitingRef.current) return;
    exitingRef.current = true;
    setExiting(true);
    exitTimerRef.current = window.setTimeout(() => {
      finishImmediate();
    }, EXIT_FADE_MS);
  }, [finishImmediate]);

  const enterLeoAct = useCallback(() => {
    if (completedRef.current || exitingRef.current) return;
    actStartWallMsRef.current = Date.now();
    setAct('leo');
    if (completeTimerRef.current !== null) {
      window.clearTimeout(completeTimerRef.current);
    }
    completeTimerRef.current = window.setTimeout(() => {
      beginSmoothExit();
    }, Math.max(600, leoDurationMs - EXIT_FADE_MS));
  }, [beginSmoothExit, leoDurationMs]);

  useEffect(() => {
    if (!visible) return;
    completedRef.current = false;
    exitingRef.current = false;
    setAudioBlocked(false);
    setAct('refourx');
    setExiting(false);
    setLeoVideoReady(false);
    setLeoVideoFailed(false);
    setAnimStarted(false);

    if (mode === 'off' || refourxDurationMs <= 0) {
      finishImmediate();
      return;
    }

    let chimeHandle: KlyxIntroChimeHandle | null = null;
    if (mode === 'full' || mode === 'short') {
      chimeHandle = startKlyxIntroChime({
        lockDelayMs: Math.round(refourxDurationMs * 0.14),
        chordDelayMs: Math.round(refourxDurationMs * 0.36),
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

    let rafId1: number | null = null;
    let rafId2: number | null = null;
    let startFallbackTimer: number | null = null;
    let hapticTimer: number | null = null;
    let actSwitchTimer: number | null = null;
    let safetyTimer: number | null = null;
    let timelineStarted = false;

    const startTimeline = () => {
      if (completedRef.current || timelineStarted) return;
      timelineStarted = true;
      if (startFallbackTimer !== null) {
        window.clearTimeout(startFallbackTimer);
        startFallbackTimer = null;
      }
      setAnimStarted(true);
      const nowWall = Date.now();
      startWallMsRef.current = nowWall;
      actStartWallMsRef.current = nowWall;
      startPerfMsRef.current = typeof performance !== 'undefined' ? performance.now() : 0;

      if (mode !== 'reduced') {
        hapticTimer = window.setTimeout(() => {
          if (!completedRef.current) triggerHaptic(12);
        }, Math.round(refourxDurationMs * 0.28));
      }

      if (hasLeoAct) {
        actSwitchTimer = window.setTimeout(() => {
          if (!completedRef.current && !exitingRef.current) {
            enterLeoAct();
            if (mode !== 'reduced') triggerHaptic(8);
          }
        }, refourxDurationMs);
      } else {
        completeTimerRef.current = window.setTimeout(() => {
          finishImmediate();
        }, refourxDurationMs);
      }

      // Hard failsafe ensures the splash can NEVER remain stuck on screen
      safetyTimer = window.setTimeout(
        finishImmediate,
        totalSequenceMs + INTRO_FAILSAFE_BUFFER_MS + EXIT_FADE_MS + 350
      );
    };

    // Wait for first committed frame after hydration so CSS GPU animations never drop or freeze,
    // with an 80ms timer fallback so background/throttled tabs never stall waiting for rAF.
    if (typeof window.requestAnimationFrame === 'function') {
      rafId1 = window.requestAnimationFrame(() => {
        rafId2 = window.requestAnimationFrame(startTimeline);
      });
      startFallbackTimer = window.setTimeout(startTimeline, 80);
    } else {
      startTimeline();
    }

    const handleVisibilityChange = () => {
      if (completedRef.current || startWallMsRef.current === 0) return;
      const dt = computeIntroElapsedMs(startWallMsRef.current, Date.now());
      if (dt >= totalSequenceMs) {
        finishImmediate();
      } else if (hasLeoAct && dt >= refourxDurationMs) {
        enterLeoAct();
      }
    };

    const handleKeySkip = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' && ev.key !== 'Enter' && ev.key !== ' ') return;
      if (completedRef.current) return;
      const dt = computeIntroElapsedMs(
        startWallMsRef.current,
        Date.now(),
        startPerfMsRef.current,
        typeof performance !== 'undefined' ? performance.now() : undefined
      );
      if (canSkipIntro(dt) || isReduced) {
        finishImmediate();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('keydown', handleKeySkip);

    return () => {
      if (rafId1 !== null) window.cancelAnimationFrame(rafId1);
      if (rafId2 !== null) window.cancelAnimationFrame(rafId2);
      if (startFallbackTimer !== null) window.clearTimeout(startFallbackTimer);
      if (hapticTimer !== null) window.clearTimeout(hapticTimer);
      if (actSwitchTimer !== null) window.clearTimeout(actSwitchTimer);
      if (safetyTimer !== null) window.clearTimeout(safetyTimer);
      if (completeTimerRef.current !== null) {
        window.clearTimeout(completeTimerRef.current);
        completeTimerRef.current = null;
      }
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('keydown', handleKeySkip);
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
      chimeRef.current?.stop();
      chimeRef.current = null;
    };
  }, [
    enterLeoAct,
    finishImmediate,
    hasLeoAct,
    isReduced,
    mode,
    refourxDurationMs,
    totalSequenceMs,
    visible,
  ]);

  // Start the Leo AI reveal video cleanly as soon as Act 2 becomes active
  useEffect(() => {
    if (!visible || act !== 'leo' || leoVideoFailed || isReduced) return;
    const video = leoVideoRef.current;
    if (!video) return;
    try {
      video.defaultMuted = true;
      video.muted = true;
      video.currentTime = 0;
      video.playbackRate = mode === 'short' ? 1.4 : 1.12;
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          setLeoVideoFailed(true);
        });
      }
    } catch {
      setLeoVideoFailed(true);
    }
  }, [act, isReduced, leoVideoFailed, mode, visible]);

  if (!visible || mode === 'off') return null;

  const handleStageTap = () => {
    if (completedRef.current) return;
    const dt = computeIntroElapsedMs(
      startWallMsRef.current,
      Date.now(),
      startPerfMsRef.current,
      typeof performance !== 'undefined' ? performance.now() : undefined
    );
    if (!canSkipIntro(dt) && !isReduced) return;
    if (act === 'refourx' && hasLeoAct) {
      enterLeoAct();
      return;
    }
    beginSmoothExit();
  };

  const handleExplicitSkip = (e: React.MouseEvent) => {
    e.stopPropagation();
    finishImmediate();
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

  const durationStyle = {
    '--rfx-intro-dur': `${refourxDurationMs}ms`,
    backgroundColor: REFOURX_OBSIDIAN_HEX,
  } as React.CSSProperties;

  const runRefourxCss = animStarted && !isReduced;

  return (
    <div
      data-testid="refourx-splash-intro"
      data-intro-layout="vertical-cinematic"
      data-intro-engine="css-gpu-60fps"
      data-intro-sequence="mecha-interlock-rx"
      data-intro-act={act}
      data-app-version={APP_VERSION}
      data-brand-concept="folded-ribbon-rx"
      onClick={handleStageTap}
      role="presentation"
      aria-label={`${BRAND.name} · Supported Leo AI`}
      style={durationStyle}
      className={`fixed -inset-[2px] w-[calc(100vw+4px)] h-[calc(100dvh+4px)] z-[120] flex flex-col items-center justify-center select-none overflow-hidden cursor-pointer px-6 rfx-intro-shell ${
        exiting ? 'rfx-intro-shell--exiting' : ''
      }`}
    >
      {/* Subtle 45° technical engineering crosshair backdrop */}
      {!isReduced && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 transition-opacity duration-300 ${
            act === 'refourx'
              ? runRefourxCss
                ? 'rfx-intro-crosshair'
                : 'opacity-0'
              : 'opacity-0'
          }`}
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.035) 1px, transparent 1px)',
            backgroundSize: '64px 64px',
            maskImage: 'radial-gradient(circle at 50% 48%, rgba(0,0,0,0.85) 0%, transparent 58%)',
            WebkitMaskImage:
              'radial-gradient(circle at 50% 48%, rgba(0,0,0,0.85) 0%, transparent 58%)',
          }}
        />
      )}

      {/* Ambient radial obsidian spotlight — shifts from subtle lime (ReFourX) to warm amber-gold (Leo AI) */}
      <div
        aria-hidden="true"
        style={{
          background:
            act === 'leo'
              ? 'radial-gradient(circle at 50% 44%, rgba(229, 169, 60, 0.16) 0%, rgba(196, 241, 53, 0.05) 34%, rgba(11, 15, 12, 0) 68%)'
              : 'radial-gradient(circle at 50% 46%, rgba(196, 241, 53, 0.07) 0%, rgba(42, 50, 45, 0.16) 24%, rgba(11, 15, 12, 0) 60%)',
        }}
        className={`pointer-events-none absolute inset-0 transition-all duration-500 ${
          isReduced ? 'opacity-65' : act === 'refourx' && runRefourxCss ? 'rfx-intro-spotlight' : 'opacity-90'
        }`}
      />

      {/* Non-intrusive top-right Skip action */}
      <button
        type="button"
        onClick={handleExplicitSkip}
        aria-label="Lewati intro"
        className="fixed top-[max(20px,env(safe-area-inset-top,20px))] right-5 z-20 h-9 px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-[11px] font-medium text-[#C8D0CA] hover:text-[#F4F7F4] backdrop-blur-md transition-colors cursor-pointer"
      >
        Lewati
      </button>

      {/* ACT 1: Vertical Mecha Interlock RX Composition matching index.html #refourx-boot-splash (0px jump) */}
      <div
        aria-hidden={act !== 'refourx'}
        className={`z-10 flex flex-col items-center justify-center transition-all duration-300 ease-out ${
          act === 'refourx'
            ? 'relative opacity-100 scale-100'
            : 'absolute opacity-0 scale-95 pointer-events-none'
        }`}
      >
        <div className="relative flex items-center justify-center w-[132px] h-[132px]">
          {/* Subtle concentric precision rings */}
          {!isReduced && (
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 flex items-center justify-center ${
                runRefourxCss ? 'rfx-intro-rings' : 'opacity-0'
              }`}
            >
              <span className="absolute w-[204px] h-[204px] rounded-full border border-white/[0.06]" />
              <span className="absolute w-[148px] h-[148px] rounded-full border border-white/[0.09]" />
            </div>
          )}

          <div
            data-testid="refourx-intro-x-glyph"
            className={`relative flex items-center justify-center w-[132px] h-[132px] ${
              runRefourxCss ? 'rfx-intro-emblem' : ''
            }`}
          >
            <ReFourXMark size={132} withTile={false} className="w-full h-full overflow-visible" />
            {!isReduced && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl"
              >
                <div
                  className={`absolute inset-y-0 -left-1/2 w-[55%] ${
                    runRefourxCss ? 'rfx-intro-gleam' : 'opacity-0'
                  }`}
                  style={{
                    background:
                      'linear-gradient(90deg, rgba(196,241,53,0) 0%, rgba(196,241,53,0.42) 50%, rgba(244,247,244,0) 100%)',
                  }}
                />
              </div>
            )}
          </div>
        </div>

        {/* Unified bold geometric grotesque "ReFourX" wordmark */}
        <div
          data-testid="refourx-intro-wordmark"
          style={{ letterSpacing: '-0.03em' }}
          className={`mt-[24px] h-[38px] leading-[38px] font-display font-bold text-[36px] text-[#F4F7F4] whitespace-nowrap ${
            runRefourxCss ? 'rfx-intro-wordmark' : isReduced ? '' : 'opacity-0'
          }`}
        >
          {BRAND.name}
        </div>

        {/* Razor-sharp 48px electric lime hairline */}
        <div
          data-testid="refourx-intro-accent-line"
          aria-hidden="true"
          style={{ backgroundColor: REFOURX_ACCENT_HEX }}
          className={`mt-[10px] h-[2px] w-[48px] origin-center rounded-full ${
            runRefourxCss ? 'rfx-intro-accent-line' : isReduced ? '' : 'opacity-0'
          }`}
        />

        {/* Monospace industrial subtitle */}
        <p
          data-testid="refourx-intro-tagline"
          className={`mt-[10px] h-[16px] leading-[16px] font-mono text-[10.5px] font-semibold uppercase tracking-[0.22em] text-[#8E9690] whitespace-nowrap ${
            runRefourxCss ? 'rfx-intro-tagline' : isReduced ? '' : 'opacity-0'
          }`}
        >
          LOCAL-FIRST AUDIO · v{APP_VERSION}
        </p>

        {/* Subtle "Supported Leo AI" credit lockup anchored cleanly below ReFourX */}
        <div
          className={`mt-7 flex items-center gap-2 text-[#A4ACA6] ${
            runRefourxCss ? 'rfx-intro-tagline' : isReduced ? '' : 'opacity-0'
          }`}
        >
          <LeoLogo size={18} variant="mark" />
          <span className="font-sans text-xs font-medium tracking-[0.04em] text-[#D4DCD6]">
            Supported Leo AI
          </span>
        </div>
      </div>

      {/* ACT 2: Leo AI Reveal Intro Stage (Seamless Floating Emblem via Black-Crush + Screen Blend + Supported Leo AI) */}
      {hasLeoAct && (
        <div
          data-testid="refourx-intro-leo-stage"
          aria-hidden={act !== 'leo'}
          className={`z-10 flex flex-col items-center justify-center text-center transition-all duration-350 ease-out ${
            act === 'leo'
              ? 'relative opacity-100 scale-100 rfx-intro-leo-stage'
              : 'absolute opacity-0 scale-95 pointer-events-none'
          }`}
        >
          <div className="relative flex items-center justify-center w-[320px] h-[180px] sm:w-[440px] sm:h-[248px]">
            {/* Frameless instant-visible Leo vector monogram underneath so video buffering never shows a blank frame */}
            <div
              aria-hidden={leoVideoReady && !leoVideoFailed && !isReduced}
              className={`absolute inset-0 flex items-center justify-center transition-opacity duration-300 ${
                leoVideoReady && !leoVideoFailed && !isReduced ? 'opacity-0' : 'opacity-100'
              }`}
            >
              <LeoLogo size={136} variant="mark" frameless />
            </div>

            {/* Leo AI logo reveal video: dark slate background crushed to pure black + screen-blended so 0% rectangular box ever appears */}
            {!leoVideoFailed && !isReduced && (
              <video
                ref={leoVideoRef}
                data-testid="refourx-intro-leo-video"
                src={resolveLeoRevealVideoSrc()}
                muted
                playsInline
                preload="auto"
                onLoadedData={() => setLeoVideoReady(true)}
                onPlaying={() => setLeoVideoReady(true)}
                onEnded={() => {
                  const elapsedInLeo = Date.now() - actStartWallMsRef.current;
                  if (elapsedInLeo >= 1100) {
                    beginSmoothExit();
                  }
                }}
                onError={() => setLeoVideoFailed(true)}
                style={{
                  filter: 'brightness(0.84) contrast(1.42) saturate(1.12)',
                  mixBlendMode: 'screen',
                  maskImage:
                    'radial-gradient(ellipse 46% 52% at 50% 50%, #000 32%, transparent 72%)',
                  WebkitMaskImage:
                    'radial-gradient(ellipse 46% 52% at 50% 50%, #000 32%, transparent 72%)',
                }}
                className={`relative z-10 w-full h-full object-cover pointer-events-none select-none transition-opacity duration-300 ${
                  leoVideoReady ? 'opacity-100' : 'opacity-0'
                }`}
              />
            )}
          </div>

          <div
            data-testid="refourx-intro-leo-title"
            style={{ letterSpacing: '-0.025em' }}
            className="-mt-3 font-display font-bold text-[34px] sm:text-[40px] leading-tight text-[#F4F7F4] whitespace-nowrap rfx-intro-leo-title"
          >
            Leo AI
          </div>

          <div
            aria-hidden="true"
            className="mt-2.5 h-[2px] w-[48px] origin-center rounded-full rfx-intro-leo-line"
            style={{
              background: 'linear-gradient(90deg, #E5A93C 0%, #C4F135 100%)',
            }}
          />

          <p
            data-testid="refourx-intro-supported-leo"
            className="mt-3 font-sans text-xs sm:text-[13px] font-medium tracking-[0.10em] text-[#C8D0CA] whitespace-nowrap rfx-intro-leo-supported"
          >
            Supported Leo AI
          </p>
        </div>
      )}

      {/* Subtle two-act progress hairline at bottom */}
      <div
        aria-hidden="true"
        className="fixed bottom-[max(26px,env(safe-area-inset-bottom,26px))] left-1/2 -translate-x-1/2 z-20 flex items-center gap-2"
      >
        <span
          className={`h-1 rounded-full transition-all duration-300 ${
            act === 'refourx' ? 'w-7 bg-[#C4F135]' : 'w-2.5 bg-white/25'
          }`}
        />
        {hasLeoAct && (
          <span
            className={`h-1 rounded-full transition-all duration-300 ${
              act === 'leo' ? 'w-7 bg-[#E5A93C]' : 'w-2.5 bg-white/25'
            }`}
          />
        )}
      </div>

      {/* Subtle non-intrusive audio unlock control when browser autoplay policy blocks sound */}
      {audioBlocked && !isReduced && act === 'refourx' && (
        <button
          type="button"
          onClick={handleTapForSound}
          aria-label="Ketuk untuk suara"
          className="fixed bottom-[max(52px,env(safe-area-inset-bottom,52px))] left-1/2 -translate-x-1/2 z-20 min-h-[40px] px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[#F4F7F4] text-xs font-medium inline-flex items-center gap-2 backdrop-blur-md cursor-pointer transition-colors"
        >
          <Volume2 className="w-3.5 h-3.5 text-[#C4F135]" aria-hidden="true" />
          <span>Ketuk untuk suara</span>
        </button>
      )}
    </div>
  );
};
