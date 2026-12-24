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
import { LeoLogo } from '../features/v10/voiceBot/LeoLogo';
import { REFOURX_ACCENT_HEX, REFOURX_OBSIDIAN_HEX, ReFourXMark } from './KlyxLogo';

interface SplashIntroProps {
  visible: boolean;
  mode?: ResolvedIntroMode;
  onComplete: () => void;
}

const NATIVE_SHORT_INTRO_MS = 1250;
const DESKTOP_CINEMATIC_INTRO_MS = 1600;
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
 * ReFourX single-act splash intro.
 *
 * One continuous move: the Folded-Ribbon mark assembles, the wordmark settles under it,
 * then the whole stage fades into the app. No second "Leo" act, no video, no glow blobs,
 * no grid/rings decoration — the brand mark carries the motion on its own.
 *
 * - Pure CSS GPU keyframes (transform & opacity only); zero per-frame React state.
 * - Starts after the first committed frame (double rAF) with an 80ms timer fallback.
 * - Triple completion guarantee: stage timer, visibilitychange catch-up, hard failsafe.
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
  const chimeRef = useRef<KlyxIntroChimeHandle | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const completeTimerRef = useRef<number | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const [audioBlocked, setAudioBlocked] = useState(false);
  const [animStarted, setAnimStarted] = useState(false);
  const [exiting, setExiting] = useState(false);

  const isNative = Capacitor.isNativePlatform();
  const isReduced = mode === 'reduced';
  const durationMs =
    mode === 'reduced' || mode === 'off'
      ? INTRO_DURATION_MS[mode]
      : isNative && mode === 'short'
        ? NATIVE_SHORT_INTRO_MS
        : mode === 'short'
          ? INTRO_DURATION_MS.short
          : DESKTOP_CINEMATIC_INTRO_MS;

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

  useEffect(() => {
    if (!visible) return;
    completedRef.current = false;
    exitingRef.current = false;
    setAudioBlocked(false);
    setExiting(false);
    setAnimStarted(false);

    if (mode === 'off' || durationMs <= 0) {
      finishImmediate();
      return;
    }

    if (mode === 'full' || mode === 'short') {
      const chimeHandle = startKlyxIntroChime({
        lockDelayMs: Math.round(durationMs * 0.14),
        chordDelayMs: Math.round(durationMs * 0.36),
      });
      chimeRef.current = chimeHandle;
      if (chimeHandle.blocked) setAudioBlocked(true);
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
      startWallMsRef.current = Date.now();
      startPerfMsRef.current = typeof performance !== 'undefined' ? performance.now() : 0;

      if (mode !== 'reduced') {
        hapticTimer = window.setTimeout(() => {
          if (!completedRef.current) triggerHaptic(12);
        }, Math.round(durationMs * 0.28));
      }

      completeTimerRef.current = window.setTimeout(() => {
        beginSmoothExit();
      }, Math.max(300, durationMs - EXIT_FADE_MS));

      // Hard failsafe: the splash can never remain on screen
      safetyTimer = window.setTimeout(
        finishImmediate,
        durationMs + INTRO_FAILSAFE_BUFFER_MS + EXIT_FADE_MS + 350
      );
    };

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
      if (dt >= durationMs) finishImmediate();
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
      if (canSkipIntro(dt) || isReduced) finishImmediate();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('keydown', handleKeySkip);

    return () => {
      if (rafId1 !== null) window.cancelAnimationFrame(rafId1);
      if (rafId2 !== null) window.cancelAnimationFrame(rafId2);
      if (startFallbackTimer !== null) window.clearTimeout(startFallbackTimer);
      if (hapticTimer !== null) window.clearTimeout(hapticTimer);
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
  }, [beginSmoothExit, durationMs, finishImmediate, isReduced, mode, visible]);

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
    '--rfx-intro-dur': `${durationMs}ms`,
    backgroundColor: REFOURX_OBSIDIAN_HEX,
  } as React.CSSProperties;

  const runCss = animStarted && !isReduced;
  const hiddenUntilStart = runCss ? '' : isReduced ? '' : 'opacity-0';

  return (
    <div
      data-testid="refourx-splash-intro"
      data-intro-layout="single-act"
      data-intro-engine="css-gpu-60fps"
      data-intro-sequence="folded-ribbon-assemble"
      data-app-version={APP_VERSION}
      data-brand-concept="folded-ribbon-rx"
      onClick={handleStageTap}
      role="presentation"
      aria-label={BRAND.name}
      style={durationStyle}
      className={`fixed inset-0 z-[120] flex flex-col items-center justify-center select-none overflow-hidden cursor-pointer px-6 rfx-intro-shell ${
        exiting ? 'rfx-intro-shell--exiting' : ''
      }`}
    >
      <button
        type="button"
        onClick={handleExplicitSkip}
        aria-label="Lewati intro"
        className="absolute top-[max(20px,env(safe-area-inset-top,20px))] right-5 z-20 h-9 px-3.5 rounded-full text-[12px] font-medium text-[#8E9690] hover:text-[#F4F7F4] transition-colors cursor-pointer"
      >
        Lewati
      </button>

      <div className="relative z-10 flex flex-col items-center">
        <div
          data-testid="refourx-intro-x-glyph"
          className={`relative flex items-center justify-center w-[104px] h-[104px] ${
            runCss ? 'rfx-intro-emblem' : ''
          }`}
        >
          <ReFourXMark size={104} withTile={false} className="w-full h-full overflow-visible" />
        </div>

        <div
          data-testid="refourx-intro-wordmark"
          style={{ letterSpacing: '-0.03em' }}
          className={`mt-6 font-display font-bold text-[32px] leading-none text-[#F4F7F4] whitespace-nowrap ${
            runCss ? 'rfx-intro-wordmark' : hiddenUntilStart
          }`}
        >
          {BRAND.name}
        </div>

        <div
          data-testid="refourx-intro-accent-line"
          aria-hidden="true"
          style={{ backgroundColor: REFOURX_ACCENT_HEX }}
          className={`mt-4 h-[2px] w-10 origin-center rounded-full ${
            runCss ? 'rfx-intro-accent-line' : hiddenUntilStart
          }`}
        />

        <p
          data-testid="refourx-intro-tagline"
          className={`mt-4 text-[13px] text-[#8E9690] text-center ${
            runCss ? 'rfx-intro-tagline' : hiddenUntilStart
          }`}
        >
          {BRAND.tagline}
        </p>

        <div
          data-testid="refourx-intro-leo-credit"
          className={`mt-8 inline-flex items-center gap-2 text-[#8E9690] ${
            runCss ? 'rfx-intro-tagline' : hiddenUntilStart
          }`}
        >
          <LeoLogo size={18} variant="mark" frameless />
          <span className="text-[12px] font-medium tracking-[0.02em] text-[#B8C0BA]">
            Leo AI
          </span>
        </div>
      </div>

      {audioBlocked && !isReduced && (
        <button
          type="button"
          onClick={handleTapForSound}
          aria-label="Ketuk untuk suara"
          className="absolute bottom-[max(32px,env(safe-area-inset-bottom,32px))] left-1/2 -translate-x-1/2 z-20 min-h-[40px] px-4 rounded-full text-[#8E9690] hover:text-[#F4F7F4] text-xs font-medium inline-flex items-center gap-2 cursor-pointer transition-colors"
        >
          <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Ketuk untuk suara</span>
        </button>
      )}
    </div>
  );
};
