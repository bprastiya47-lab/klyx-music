import React, { useEffect, useRef, useState } from 'react';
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
  REFOURX_ACCENT_HEX,
  REFOURX_OBSIDIAN_HEX,
  ReFourXMark,
} from './KlyxLogo';

interface SplashIntroProps {
  visible: boolean;
  mode?: ResolvedIntroMode;
  onComplete: () => void;
}

const NATIVE_SHORT_INTRO_MS = 1250;
const DESKTOP_CINEMATIC_INTRO_MS = 1600;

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
 * ReFourX v13.2 60fps Pure CSS GPU Splash Intro (Sculptural Folded-Ribbon X):
 * - Zero per-frame React state updates (zero frame timer or rAF re-render loop); all motion runs on the
 *   GPU compositor via pure CSS @keyframes (transform & opacity only) so Android WebView stays locked 60fps.
 * - Frame 0 matches index.html #refourx-boot-splash pixel-for-pixel (132x132 emblem + identical vertical
 *   wordmark & accent line slots) so mounting React causes zero 1px jump.
 * - Native Android short mode runs a crisp 1250ms timeline and notifies MainActivity on completion
 *   so system permission dialogs never interrupt the intro.
 */
export const SplashIntro: React.FC<SplashIntroProps> = ({
  visible,
  mode = 'short',
  onComplete,
}) => {
  const completedRef = useRef(false);
  const startWallMsRef = useRef<number>(0);
  const startPerfMsRef = useRef<number>(0);
  const chimeRef = useRef<KlyxIntroChimeHandle | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const [audioBlocked, setAudioBlocked] = useState(false);

  const isNative = Capacitor.isNativePlatform();
  const totalMs =
    mode === 'reduced' || mode === 'off'
      ? INTRO_DURATION_MS[mode]
      : isNative && mode === 'short'
        ? NATIVE_SHORT_INTRO_MS
        : mode === 'short'
          ? INTRO_DURATION_MS.short
          : DESKTOP_CINEMATIC_INTRO_MS;

  useEffect(() => {
    if (!visible) return;
    completedRef.current = false;
    setAudioBlocked(false);

    const finish = () => {
      if (completedRef.current) return;
      completedRef.current = true;
      notifyNativeIntroComplete();
      onCompleteRef.current();
    };

    if (mode === 'off' || totalMs <= 0) {
      finish();
      return;
    }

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

    const hapticTimer =
      mode === 'reduced'
        ? null
        : window.setTimeout(() => {
            if (!completedRef.current) triggerHaptic(12);
          }, Math.round(totalMs * 0.28));

    const completeTimer = window.setTimeout(finish, totalMs);
    const safetyTimer = window.setTimeout(finish, totalMs + INTRO_FAILSAFE_BUFFER_MS);

    const handleVisibilityChange = () => {
      if (completedRef.current) return;
      const dt = computeIntroElapsedMs(startWallMsRef.current, Date.now());
      if (dt >= totalMs) {
        finish();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      if (hapticTimer !== null) window.clearTimeout(hapticTimer);
      window.clearTimeout(completeTimer);
      window.clearTimeout(safetyTimer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
      chimeRef.current?.stop();
      chimeRef.current = null;
    };
  }, [mode, totalMs, visible]);

  if (!visible || mode === 'off') return null;

  const isReduced = mode === 'reduced';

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
    notifyNativeIntroComplete();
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

  const durationStyle = {
    '--rfx-intro-dur': `${totalMs}ms`,
    backgroundColor: REFOURX_OBSIDIAN_HEX,
  } as React.CSSProperties;

  return (
    <div
      data-testid="refourx-splash-intro"
      data-intro-layout="vertical-cinematic"
      data-intro-engine="css-gpu-60fps"
      data-intro-sequence="mecha-interlock-rx"
      data-app-version={APP_VERSION}
      data-brand-concept="folded-ribbon-rx"
      onClick={handleSkip}
      role="presentation"
      aria-label={BRAND.name}
      style={durationStyle}
      className={`fixed inset-0 z-[120] flex flex-col items-center justify-center select-none overflow-hidden cursor-pointer px-6 ${
        isReduced ? 'rfx-intro-shell--reduced' : 'rfx-intro-shell'
      }`}
    >
      {/* Subtle 45° technical engineering crosshair backdrop */}
      {!isReduced && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rfx-intro-crosshair"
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

      {/* Ultra-subtle radial obsidian ambient spotlight behind the emblem */}
      <div
        aria-hidden="true"
        style={{
          background:
            'radial-gradient(circle at 50% 46%, rgba(196, 241, 53, 0.06) 0%, rgba(42, 50, 45, 0.16) 24%, rgba(11, 15, 12, 0) 60%)',
        }}
        className={`pointer-events-none absolute inset-0 ${
          isReduced ? 'opacity-55' : 'rfx-intro-spotlight'
        }`}
      />

      {/* Vertical Mecha Interlock RX Composition matching index.html #refourx-boot-splash (0px jump) */}
      <div className="relative z-10 flex flex-col items-center justify-center">
        <div className="relative flex items-center justify-center w-[132px] h-[132px]">
          {/* Subtle concentric precision rings */}
          {!isReduced && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center rfx-intro-rings"
            >
              <span className="absolute w-[204px] h-[204px] rounded-full border border-white/[0.06]" />
              <span className="absolute w-[148px] h-[148px] rounded-full border border-white/[0.09]" />
            </div>
          )}

          <div
            data-testid="refourx-intro-x-glyph"
            className={`relative flex items-center justify-center w-[132px] h-[132px] ${
              isReduced ? '' : 'rfx-intro-emblem'
            }`}
          >
            <ReFourXMark size={132} withTile={false} className="w-full h-full overflow-visible" />
            {!isReduced && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl"
              >
                <div
                  className="absolute inset-y-0 -left-1/2 w-[55%] rfx-intro-gleam"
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
            isReduced ? '' : 'rfx-intro-wordmark'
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
            isReduced ? '' : 'rfx-intro-accent-line'
          }`}
        />

        {/* Monospace industrial subtitle */}
        <p
          data-testid="refourx-intro-tagline"
          className={`mt-[10px] h-[16px] leading-[16px] font-mono text-[10.5px] font-semibold uppercase tracking-[0.22em] text-[#8E9690] whitespace-nowrap ${
            isReduced ? '' : 'rfx-intro-tagline'
          }`}
        >
          LOCAL-FIRST AUDIO · v{APP_VERSION}
        </p>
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
