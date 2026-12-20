import React, { useEffect, useMemo, useRef, useState } from 'react';
import { UserRound } from 'lucide-react';
import { BRAND } from '../brand/brand';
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
import { KLYX_PITCH_BG_HEX, KlyxLogo } from './KlyxLogo';

interface EntryGateScreenProps {
  onContinueGuest: () => void;
  onAuthenticated?: (profile?: UserAuthProfile | null) => void;
  authReason?: string | null;
}

/**
 * KLYX Transparent Video Entry Gate:
 * - Fullscreen ambient monochrome/#C4F135 frequency wave <canvas> fallback behind a
 *   muted, autoplaying, looping <video> background layer with subtle bg-black/45 vignette.
 * - Studio-grade translucent dark glass card (bg-[#0B0F0C]/40 backdrop-blur-2xl border-white/10 rounded-3xl).
 * - Responsive across mobile portrait (safe-area insets) and desktop widescreen without scrollbars.
 */
export const EntryGateScreen: React.FC<EntryGateScreenProps> = ({
  onContinueGuest,
  onAuthenticated,
  authReason = null,
}) => {
  const authState = useAuthState();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoSources = useMemo(() => resolveEntryBackgroundVideoSources(), []);
  const [videoIdx, setVideoIdx] = useState(0);
  const [videoReady, setVideoReady] = useState(false);
  const [videoFailed, setVideoFailed] = useState(videoSources.length === 0);
  const [selectedPreset, setSelectedPreset] = useState<OnboardingPresetId | null>(() =>
    getSavedOnboardingPreset()
  );

  const activeVideoSrc = !videoFailed ? videoSources[videoIdx] ?? null : null;

  // Lightweight monochrome + #C4F135 ambient frequency wave canvas behind <video>
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let width = 0;
    let height = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize, { passive: true });

    const drawFrame = (timeMs: number) => {
      const t = timeMs * 0.00055;
      ctx.fillStyle = KLYX_PITCH_BG_HEX;
      ctx.fillRect(0, 0, width, height);

      // Draw 3 subtle monochrome & #C4F135 frequency waves (zero purple/cyan gradients)
      const waves = [
        { amp: Math.min(54, height * 0.07), freq: 0.0042, speed: 1.0, yRatio: 0.44, color: 'rgba(184, 242, 29, 0.22)', lineWidth: 1.6 },
        { amp: Math.min(40, height * 0.052), freq: 0.0058, speed: -0.75, yRatio: 0.52, color: 'rgba(255, 255, 255, 0.14)', lineWidth: 1.2 },
        { amp: Math.min(28, height * 0.038), freq: 0.0031, speed: 0.55, yRatio: 0.60, color: 'rgba(184, 242, 29, 0.11)', lineWidth: 1.0 },
      ];

      for (const w of waves) {
        ctx.beginPath();
        const baseY = height * w.yRatio;
        const step = Math.max(6, Math.floor(width / 120));
        for (let x = 0; x <= width + step; x += step) {
          const y =
            baseY +
            Math.sin(x * w.freq + t * w.speed) * w.amp +
            Math.cos(x * w.freq * 0.45 - t * w.speed * 0.7) * (w.amp * 0.42);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = w.color;
        ctx.lineWidth = w.lineWidth;
        ctx.stroke();
      }

      // Subtle vertical equalizer pulse ticks along bottom horizon
      const barCount = Math.min(36, Math.max(16, Math.floor(width / 36)));
      const gap = width / barCount;
      for (let i = 0; i < barCount; i++) {
        const energy = 0.25 + 0.75 * Math.abs(Math.sin(t * 1.4 + i * 0.45));
        const barH = energy * Math.min(42, height * 0.06);
        const x = i * gap + gap * 0.35;
        ctx.fillStyle = i % 4 === 0 ? 'rgba(184, 242, 29, 0.14)' : 'rgba(255, 255, 255, 0.05)';
        ctx.fillRect(x, height - barH - 12, 2, barH);
      }
    };

    if (prefersReduced) {
      drawFrame(1200);
    } else {
      const loop = (now: number) => {
        drawFrame(now);
        rafId = requestAnimationFrame(loop);
      };
      rafId = requestAnimationFrame(loop);
    }

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  const handleVideoError = () => {
    setVideoReady(false);
    if (videoIdx + 1 < videoSources.length) {
      setVideoIdx((prev) => prev + 1);
    } else {
      setVideoFailed(true);
    }
  };

  // Guard against flashing front-door controls while TokenVault silently restores/refreshes session
  if (authState.status === 'restoring') {
    return (
      <main
        aria-label={`Memulihkan sesi ${BRAND.name}`}
        aria-busy="true"
        style={{ backgroundColor: KLYX_PITCH_BG_HEX }}
        className="relative h-[100dvh] min-h-[100dvh] w-full text-white flex flex-col items-center justify-center px-6 overflow-hidden"
      >
        <div className="flex flex-col items-center gap-4 animate-pulse">
          <KlyxLogo size="md" />
          <p className="text-xs font-medium text-white/60">Memulihkan sesi tersimpan...</p>
        </div>
      </main>
    );
  }

  return (
    <main
      aria-label={`Pintu Depan ${BRAND.name}`}
      style={{ backgroundColor: KLYX_PITCH_BG_HEX }}
      className="relative h-[100dvh] min-h-[100dvh] w-full text-white flex flex-col items-center justify-center px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 overflow-hidden"
    >
      {/* Layer 1: Ambient Monochrome / #C4F135 Frequency Wave Fallback Canvas */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full"
      />

      {/* Layer 2: Fullscreen Muted Looping Background Video */}
      {activeVideoSrc && (
        <video
          key={activeVideoSrc}
          src={activeVideoSrc}
          playsInline
          autoPlay
          muted
          loop
          preload="auto"
          aria-hidden="true"
          onCanPlay={() => setVideoReady(true)}
          onError={handleVideoError}
          className={`pointer-events-none absolute inset-0 w-full h-full object-cover transition-opacity duration-700 ${
            videoReady ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}

      {/* Layer 3: Subtle Dark Vignette for Crisp Legibility */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-black/45"
      />

      {/* Layer 4: Studio-Grade Transparent Glass Card */}
      <section className="relative z-10 w-full max-w-[400px] mx-auto bg-[#0B0F0C]/40 backdrop-blur-2xl border border-white/10 rounded-3xl p-6 sm:p-7 flex flex-col items-center text-center space-y-5 shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
        {/* Compact KLYX Lockup */}
        <div className="flex flex-col items-center space-y-2.5">
          <KlyxLogo size="md" />
          <div className="space-y-1">
            <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-white leading-tight">
              {BRAND.heroHeadline}
            </h1>
            <p className="text-xs text-white/65 leading-relaxed">
              {BRAND.tagline}
            </p>
          </div>
        </div>

        {/* Single Shared AuthPrompt Controls (I18, I21) */}
        <div className="w-full">
          <AuthPrompt
            feature="front_door"
            authReason={authReason}
            onAuthenticated={onAuthenticated}
          />
        </div>

        {/* Quick Optional Profile Presets (1-tap, zero barrier for guests) */}
        <div className="w-full space-y-2 pt-1">
          <p className="text-[11px] font-medium text-white/50">Preset Cepat (Opsional)</p>
          <div className="grid grid-cols-2 gap-1.5">
            {ONBOARDING_PRESETS.map((preset) => {
              const active = selectedPreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    triggerHaptic(6);
                    setSelectedPreset(preset.id);
                    applyOnboardingPreset(preset.id);
                  }}
                  className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold transition-colors cursor-pointer truncate ${
                    active
                      ? 'bg-[#C4F135]/15 border-[#C4F135]/55 text-[#C4F135]'
                      : 'bg-white/[0.04] border-white/[0.08] text-white/75 hover:text-white hover:bg-white/[0.08]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Subtle Bottom Guest Mode Action (K13, K14) */}
        <div className="w-full pt-1 border-t border-white/10">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(8);
              onContinueGuest();
            }}
            className="w-full min-h-[44px] h-11 px-4 rounded-2xl text-white/80 hover:text-white hover:bg-white/[0.06] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4F135]"
          >
            <UserRound className="w-4 h-4 text-[#C4F135] shrink-0" aria-hidden="true" />
            <span>Continue as Guest</span>
          </button>
        </div>
      </section>
    </main>
  );
};
