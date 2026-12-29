import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, SlidersHorizontal } from 'lucide-react';
import { APP_VERSION, BRAND } from '../brand/brand';
import { useAuthState } from '../services/auth/authState';
import { resolveEntryBackgroundVideoSources } from '../services/auth/entryGate';
import type { UserAuthProfile } from '../services/auth/oauthManager';
import { triggerHaptic } from '../utils/appPreferences';
import {
  ONBOARDING_PRESETS,
  applyOnboardingPreset,
  getSavedOnboardingPreset,
  type OnboardingPresetId,
} from '../utils/onboardingPresets';
import { AuthPrompt } from './AuthPrompt';
import { ReFourXMark } from './KlyxLogo';
import {
  LoginShutterBorder,
  REDUCED_MOTION_CROSSFADE_MS,
  SONIC_TOTAL_EXIT_MS,
  SonicHorizonSplitCurtain,
} from './transitions/RefourxPageTransition';

export interface EntryGateScreenProps {
  onContinueGuest: () => void;
  onAuthenticated?: (profile?: UserAuthProfile | null) => void;
  onOpenOnboarding?: () => void;
  /** Fired right as the dual curtains part (at 220ms) so the pre-rendered Beranda lands 1.03 -> 1.0 */
  onHorizonSplitStart?: () => void;
  authReason?: string | null;
  oauthError?: string | null;
  onDismissOAuthError?: () => void;
  /** Incrementing counter used to replay the Shutter Reveal entrance after closing LiquidOnboarding */
  entranceEpoch?: number;
}

const NOISE_OVERLAY_DATA_URI =
  "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 180 180' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

/**
 * ReFourX Dark-Glass Editorial Login Portal (Pintu Login):
 * - Full-bleed ambient looping video (`/assets/onboarding/login-bg.mp4`) with slow animated obsidian mesh
 *   fallback (`#050608` -> `#0C1018`), soft radial vignette (`0.52` -> `0.86`), and ultra-fine 3% noise texture.
 * - Floating smoked-glass monolith (`max-w-[420px]`, `rounded-[28px]`, `rgba(12,14,18,0.72)`, `backdrop-blur-2xl`)
 *   with desktop pointer-tracked spotlight border (`@media (hover: hover) and (pointer: fine)`).
 * - Preserves 100% of existing auth handlers (Google, Discord, Email & Password / OTP, Electron callback, Guest)
 *   plus the compact 1-line Preset Cepat accordion (`ONBOARDING_PRESETS`).
 */
export const EntryGateScreen: React.FC<EntryGateScreenProps> = ({
  onContinueGuest,
  onAuthenticated,
  onOpenOnboarding,
  onHorizonSplitStart,
  authReason = null,
  oauthError = null,
  onDismissOAuthError,
  entranceEpoch = 0,
}) => {
  const authState = useAuthState();
  const cardRef = useRef<HTMLElement | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const videoSources = useMemo(() => resolveEntryBackgroundVideoSources(), []);

  const [videoIdx, setVideoIdx] = useState(0);
  const [videoReady, setVideoReady] = useState(false);
  const [videoFailed, setVideoFailed] = useState(videoSources.length === 0);
  const [exitingToApp, setExitingToApp] = useState(false);
  const [cardAnimating, setCardAnimating] = useState(true);

  const [selectedPreset, setSelectedPreset] = useState<OnboardingPresetId | null>(() =>
    getSavedOnboardingPreset()
  );
  const [presetOpen, setPresetOpen] = useState(false);

  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    if (typeof mq.addListener === 'function') {
      mq.addListener(onChange);
      return () => mq.removeListener(onChange);
    }
  }, []);

  useEffect(() => {
    setCardAnimating(true);
    const cleanup = window.setTimeout(() => setCardAnimating(false), 560);
    return () => {
      window.clearTimeout(cleanup);
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
    };
  }, [entranceEpoch]);

  const activeVideoSrc =
    !prefersReducedMotion && !videoFailed ? videoSources[videoIdx] ?? null : null;

  const activePresetProfile = useMemo(
    () => ONBOARDING_PRESETS.find((preset) => preset.id === selectedPreset) ?? null,
    [selectedPreset]
  );

  const handleVideoError = useCallback(() => {
    setVideoReady(false);
    if (videoIdx + 1 < videoSources.length) {
      setVideoIdx((prev) => prev + 1);
    } else {
      setVideoFailed(true);
    }
  }, [videoIdx, videoSources.length]);

  const handleCardPointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (prefersReducedMotion || e.pointerType === 'touch') return;
      const el = cardRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      el.style.setProperty('--spot-x', `${(e.clientX - rect.left).toFixed(1)}px`);
      el.style.setProperty('--spot-y', `${(e.clientY - rect.top).toFixed(1)}px`);
      el.style.setProperty('--spot-opacity', '1');
    },
    [prefersReducedMotion]
  );

  const handleCardPointerLeave = useCallback(() => {
    const el = cardRef.current;
    if (!el) return;
    el.style.setProperty('--spot-opacity', '0');
  }, []);

  const handleSelectPreset = useCallback((presetId: OnboardingPresetId) => {
    triggerHaptic(6);
    applyOnboardingPreset(presetId);
    setSelectedPreset(presetId);
  }, []);

  const runExitTransition = useCallback(
    (callback: () => void) => {
      if (exitingToApp) return;
      setCardAnimating(true);
      setExitingToApp(true);
      const totalMs = prefersReducedMotion ? REDUCED_MOTION_CROSSFADE_MS : SONIC_TOTAL_EXIT_MS;
      exitTimerRef.current = window.setTimeout(() => {
        exitTimerRef.current = null;
        setCardAnimating(false);
        callback();
      }, totalMs);
    },
    [exitingToApp, prefersReducedMotion]
  );

  const handleAuthenticatedWithExit = useCallback(
    (profile?: UserAuthProfile | null) => {
      runExitTransition(() => {
        onAuthenticated?.(profile);
      });
    },
    [onAuthenticated, runExitTransition]
  );

  const handleContinueGuestWithExit = useCallback(() => {
    triggerHaptic(8);
    runExitTransition(() => {
      onContinueGuest();
    });
  }, [onContinueGuest, runExitTransition]);

  // Guard against flashing front-door controls while TokenVault silently restores/refreshes session (K14)
  if (authState.status === 'restoring') {
    return (
      <main
        aria-label={`Memulihkan sesi ${BRAND.name}`}
        aria-busy="true"
        className="relative min-h-[100dvh] w-full bg-[#050608] text-[#F5F7FA] flex flex-col items-center justify-center px-6 overflow-hidden"
      >
        <div aria-hidden="true" className="rfx-login-mesh pointer-events-none absolute inset-0" />
        <div className="relative z-10 flex flex-col items-center gap-4">
          <div className="w-11 h-11 rounded-[13px] bg-white/[0.05] border border-white/[0.11] flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]">
            <ReFourXMark size={24} withTile={false} />
          </div>
          <p className="text-xs font-medium text-white/60 tracking-wide">
            Memulihkan sesi tersimpan...
          </p>
        </div>
      </main>
    );
  }

  return (
    <main
      aria-label={`Pintu Login ${BRAND.name}`}
      data-testid="refourx-login-portal"
      className={`relative min-h-[100dvh] w-full text-[#F5F7FA] flex flex-col justify-between overflow-x-hidden overflow-y-auto select-none ${
        exitingToApp ? 'bg-transparent pointer-events-none' : 'bg-[#050608]'
      }`}
    >
      {/* Sonic Horizon Split Dual Curtain: collapses card into 2px frequency line then parts vertically over pre-rendered Beranda */}
      <SonicHorizonSplitCurtain
        active={exitingToApp}
        reducedMotion={prefersReducedMotion}
        onSplitStart={onHorizonSplitStart}
      />

      {/* Ambient Login Backdrop Wrapper (yields cleanly to dual split curtains during Sonic Horizon Split) */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 ${
          exitingToApp ? 'rfx-portal-exit opacity-0' : 'opacity-100'
        }`}
      >
        {/* Layer 1: Animated Obsidian Mesh Gradient Fallback (#050608 -> #0C1018) */}
        <div
          aria-hidden="true"
          className="rfx-login-mesh pointer-events-none fixed -inset-6"
        />

      {/* Layer 2: Full-Bleed Ambient Looping Video (/assets/onboarding/login-bg.mp4) */}
      {activeVideoSrc && (
        <video
          key={activeVideoSrc}
          src={activeVideoSrc}
          playsInline
          autoPlay
          muted
          loop
          preload="metadata"
          aria-hidden="true"
          onCanPlay={() => setVideoReady(true)}
          onError={handleVideoError}
          className={`pointer-events-none fixed inset-0 w-full h-full object-cover transition-opacity duration-700 ${
            videoReady ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}

      {/* Layer 3: Soft Dark Radial Vignette (rgba(5,6,8,0.52) center -> 0.86 edges) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 45%, rgba(5, 6, 8, 0.52) 0%, rgba(5, 6, 8, 0.72) 56%, rgba(5, 6, 8, 0.86) 100%)',
        }}
      />

        {/* Layer 4: Ultra-Fine Film Grain / Noise Texture (opacity: 0.03) */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 opacity-[0.03] mix-blend-overlay"
          style={{
            backgroundImage: NOISE_OVERLAY_DATA_URI,
            backgroundRepeat: 'repeat',
            backgroundSize: '180px 180px',
          }}
        />
      </div>

      {/* Top Editorial Chrome (Safe-Area + Frameless Desktop Window Guard) */}
      <header
        className={`relative z-20 shrink-0 flex items-center justify-between gap-4 pl-[max(1.25rem,env(safe-area-inset-left))] pr-[max(1.25rem,env(safe-area-inset-right))] sm:px-8 pt-[max(1rem,env(safe-area-inset-top))] pb-2 transition-opacity duration-300 ${
          exitingToApp ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <div className="inline-flex items-center gap-2.5 min-w-0">
          <ReFourXMark size={20} withTile={false} />
          <span className="font-sans text-[13px] font-semibold tracking-[0.14em] uppercase text-[#F5F7FA]/90 whitespace-nowrap">
            {BRAND.name}
          </span>
        </div>

        {onOpenOnboarding && (
          <button
            type="button"
            data-testid="login-replay-onboarding-btn"
            onClick={() => {
              triggerHaptic(6);
              onOpenOnboarding();
            }}
            className="rfx-no-drag min-h-[40px] px-1 py-1 text-xs font-medium tracking-[0.02em] text-[#F5F7FA] opacity-70 hover:opacity-100 cursor-pointer active:scale-[0.98] transition-opacity whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 rounded-md"
          >
            Lihat Panduan
          </button>
        )}
      </header>

      {/* Center Stage: Floating Smoked-Glass Monolith */}
      <div className="relative z-10 flex-1 flex flex-col justify-center items-center pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:px-6 py-[clamp(0.5rem,2vh,1.5rem)]">
        <section
          key={`monolith-${entranceEpoch}`}
          ref={cardRef}
          onPointerMove={handleCardPointerMove}
          onPointerLeave={handleCardPointerLeave}
          onAnimationEnd={(e) => {
            if (e.target === e.currentTarget) {
              setCardAnimating(false);
            }
          }}
          style={{
            willChange: cardAnimating || exitingToApp ? 'transform, opacity' : 'auto',
            backgroundColor: 'rgba(12, 18, 30, 0.88)',
            backdropFilter: 'blur(24px) saturate(160%)',
            WebkitBackdropFilter: 'blur(24px) saturate(160%)',
            boxShadow:
              '0 32px 96px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(255, 255, 255, 0.06)',
          }}
          aria-labelledby="refourx-login-heading"
          className={`rfx-login-card relative z-[120] w-full max-w-[420px] rounded-[28px] border border-white/[0.08] p-[clamp(1.375rem,3vh,2rem)] overflow-hidden ${
            exitingToApp
              ? 'rfx-login-card-exit rfx-sonic-card-collapse backdrop-blur-none'
              : 'rfx-login-card-enter rfx-shutter-card-enter rfx-portal-enter'
          }`}
        >
          {/* Shutter Reveal Precision Glass Border Draw */}
          <LoginShutterBorder epoch={entranceEpoch} disabled={prefersReducedMotion || exitingToApp} />

          {/* Desktop Interactive Spotlight Border & Specular Sheen (@media hover: hover) */}
          <div
            aria-hidden="true"
            className="rfx-login-spotlight-border pointer-events-none absolute inset-0 rounded-[28px]"
          />
          <div
            aria-hidden="true"
            className="rfx-login-spotlight-sheen pointer-events-none absolute inset-0 rounded-[28px]"
          />

          <div className="relative z-10 flex flex-col items-center text-center">
            {/* Typographic-First Editorial Header (zero pasted-on logo box) */}
            <div
              className="rfx-login-stagger inline-flex items-center gap-2 mb-3"
              style={{ '--rfx-stagger': 0 } as React.CSSProperties}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#3B82F6]" aria-hidden="true" />
              <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[#60A5FA]">
                REFOURX ACCOUNT
              </span>
            </div>

            {/* Editorial Headline */}
            <h1
              id="refourx-login-heading"
              className="rfx-login-stagger font-sans text-[clamp(1.45rem,2.6vw,1.7rem)] font-bold tracking-tight text-[#F8FAFC] leading-[1.12] [text-wrap:balance]"
              style={{ '--rfx-stagger': 1 } as React.CSSProperties}
            >
              Masuk ke ruang ReFourX.
            </h1>

            {/* Concise Editorial Subtitle */}
            <p
              className="rfx-login-stagger mt-2 max-w-[33ch] text-[13px] sm:text-[13.5px] text-[#9EA7B4] leading-relaxed"
              style={{ '--rfx-stagger': 2 } as React.CSSProperties}
            >
              Sinkronkan musik, studio 3D, dan Leo AI di semua perangkat.
            </p>

            {/* Authoritative Single Shared AuthPrompt Controls (I18, I21) */}
            <div
              className="rfx-login-controls rfx-login-stagger w-full mt-[clamp(1rem,2.4vh,1.5rem)]"
              style={{ '--rfx-stagger': 3 } as React.CSSProperties}
            >
              <AuthPrompt
                feature="front_door"
                authReason={authReason}
                oauthError={oauthError}
                onDismissOAuthError={onDismissOAuthError}
                onAuthenticated={handleAuthenticatedWithExit}
              />
            </div>

            {/* Compact 1-Line Preset Cepat Accordion */}
            <div
              className="rfx-login-stagger w-full mt-3 text-left"
              style={{ '--rfx-stagger': 4 } as React.CSSProperties}
            >
              <button
                type="button"
                data-testid="login-preset-toggle"
                aria-expanded={presetOpen}
                aria-controls="refourx-quick-presets-panel"
                onClick={() => {
                  triggerHaptic(5);
                  setPresetOpen((open) => !open);
                }}
                className="w-full min-h-[38px] px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.07] hover:border-white/[0.12] flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35"
              >
                <span className="inline-flex items-center gap-2 min-w-0 truncate">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-white/45 shrink-0" aria-hidden="true" />
                  <span className="text-white/55 shrink-0">Preset Cepat:</span>
                  <span className="text-[#F5F7FA]/90 font-medium truncate">
                    {activePresetProfile ? activePresetProfile.label : 'Default'}
                  </span>
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-white/50 shrink-0 transition-transform duration-200 ${
                    presetOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {presetOpen && (
                <div
                  id="refourx-quick-presets-panel"
                  data-testid="login-preset-panel"
                  className="mt-2 grid grid-cols-2 gap-1.5"
                >
                  {ONBOARDING_PRESETS.map((preset) => {
                    const active = selectedPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        data-testid={`login-preset-${preset.id}`}
                        aria-pressed={active}
                        onClick={() => handleSelectPreset(preset.id)}
                        className={`px-2.5 py-2 rounded-xl border text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35 ${
                          active
                            ? 'bg-white/[0.11] border-white/[0.26] text-[#F5F7FA]'
                            : 'bg-white/[0.025] hover:bg-white/[0.06] border-white/[0.07] hover:border-white/[0.14] text-white/75'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[11.5px] font-semibold leading-tight truncate">
                            {preset.label}
                          </span>
                          {active && (
                            <Check className="w-3 h-3 text-[#F5F7FA] shrink-0" aria-hidden="true" />
                          )}
                        </div>
                        <p className="mt-0.5 text-[10px] text-white/45 leading-snug line-clamp-2">
                          {preset.shortDesc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Card Footer: Hairline Divider + Guest Action */}
            <div
              className="rfx-login-stagger w-full mt-[clamp(0.875rem,2vh,1.25rem)] pt-[clamp(0.75rem,1.6vh,1rem)] border-t border-white/[0.08] flex justify-center"
              style={{ '--rfx-stagger': 5 } as React.CSSProperties}
            >
              <button
                type="button"
                data-testid="login-guest-btn"
                onClick={handleContinueGuestWithExit}
                className="min-h-[38px] px-3 py-1.5 rounded-lg text-[12.5px] sm:text-[13px] font-medium text-[#A6B0BE] hover:text-[#F5F7FA] cursor-pointer active:scale-[0.98] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35 whitespace-nowrap"
              >
                Lanjut sebagai Tamu (Guest)
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Editorial Quiet Footer Metadata */}
      <footer
        className={`relative z-20 shrink-0 flex items-center justify-center px-6 pb-[max(0.875rem,env(safe-area-inset-bottom))] pt-2 transition-opacity duration-300 ${
          exitingToApp ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <p className="text-[11px] font-medium text-white/30 tracking-[0.04em] tabular-nums whitespace-nowrap">
          v{APP_VERSION} · Web • Desktop • Mobile
        </p>
      </footer>
    </main>
  );
};
