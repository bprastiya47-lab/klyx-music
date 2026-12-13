import React, { useEffect, useState } from 'react';

export interface AdaptiveAmbientBackdropProps {
  /** Hex or CSS color extracted from active album artwork (e.g. player.ambientColor) */
  ambientColor?: string;
  /** Pure AMOLED #000000 mode (disables gradients & grain for maximum OLED power saving) */
  amoledMode?: boolean;
  /** Battery saver / Ultra Power Save flag (freezes ambient motion & hides grain) */
  batterySaver?: boolean;
  /** Whether audio is actively playing (pauses drift cleanly when paused) */
  isPlaying?: boolean;
  /** Optional blurred album artwork URL for ultra-soft ambient wash */
  coverUrl?: string;
  /** Extra Tailwind classes on the backdrop wrapper */
  className?: string;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    setReduced(mql.matches);
    if (mql.addEventListener) {
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    }
    return undefined;
  }, []);

  return reduced;
}

function sanitizeHexOrColor(raw?: string): string {
  if (!raw) return '#1B3A2B';
  const trimmed = raw.trim();
  if (/^\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}$/.test(trimmed)) {
    return `rgb(${trimmed})`;
  }
  if (/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(trimmed)) return trimmed;
  if (/^(rgb|rgba|hsl|hsla)\([^)]{1,48}\)$/i.test(trimmed)) return trimmed;
  return '#1B3A2B';
}

/**
 * Editorial atmospheric backdrop extracted from active album palette + subtle film grain.
 * GPU-friendly (CSS radial gradients + lightweight opacity/scale pulse only), automatically
 * pauses motion under `prefers-reduced-motion` or Battery Saver, and drops to pure `#000000`
 * in AMOLED Focus Mode.
 */
export const AdaptiveAmbientBackdrop: React.FC<AdaptiveAmbientBackdropProps> = ({
  ambientColor,
  amoledMode = false,
  batterySaver = false,
  isPlaying = true,
  coverUrl,
  className = '',
}) => {
  const reducedMotion = usePrefersReducedMotion();
  const baseColor = sanitizeHexOrColor(ambientColor);
  const shouldAnimate = !amoledMode && !batterySaver && !reducedMotion && isPlaying;

  if (amoledMode) {
    return (
      <div
        aria-hidden="true"
        data-ambient-mode="amoled"
        className={`pointer-events-none absolute inset-0 z-0 bg-[#000000] ${className}`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      data-ambient-mode={shouldAnimate ? 'animated' : 'static'}
      className={`pointer-events-none absolute inset-0 z-0 overflow-hidden bg-[#060807] ${className}`}
    >
      {/* Ultra-soft blurred cover aura (disabled in batterySaver for GPU economy) */}
      {coverUrl && !batterySaver && (
        <img
          src={coverUrl}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute inset-0 h-full w-full scale-125 object-cover opacity-[0.18] blur-[72px] saturate-150 will-change-transform"
        />
      )}

      {/* Primary atmospheric color orb (top-left editorial wash) */}
      <div
        className={`absolute -left-[18%] -top-[18%] h-[78%] w-[78%] rounded-full opacity-55 transition-colors duration-1000 ${
          shouldAnimate ? 'animate-[pulse_12s_ease-in-out_infinite]' : ''
        }`}
        style={{
          background: `radial-gradient(circle at 40% 40%, ${baseColor} 0%, rgba(10,14,12,0) 70%)`,
          filter: batterySaver ? undefined : 'blur(42px)',
        }}
      />

      {/* Secondary warm/cool counter-glow (bottom-right) */}
      <div
        className={`absolute -bottom-[24%] -right-[16%] h-[74%] w-[74%] rounded-full opacity-40 transition-colors duration-1000 ${
          shouldAnimate ? 'animate-[pulse_16s_ease-in-out_infinite]' : ''
        }`}
        style={{
          background: `radial-gradient(circle at 60% 60%, ${baseColor} 0%, rgba(8,10,9,0) 68%)`,
          filter: batterySaver ? undefined : 'blur(54px)',
          animationDelay: shouldAnimate ? '3.5s' : undefined,
        }}
      />

      {/* Readability vignette so borderless typography stays effortless to read */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(6,8,7,0.72) 0%, rgba(6,8,7,0.46) 36%, rgba(6,8,7,0.58) 72%, rgba(6,8,7,0.88) 100%)',
        }}
      />

      {/* Subtle tactile film grain (skipped on battery saver) */}
      {!batterySaver && (
        <svg
          className="absolute inset-0 h-full w-full opacity-[0.045] mix-blend-overlay"
          xmlns="http://www.w3.org/2000/svg"
        >
          <filter id="rfx-editorial-grain">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.78"
              numOctaves="2"
              stitchTiles="stitch"
            />
          </filter>
          <rect width="100%" height="100%" filter="url(#rfx-editorial-grain)" />
        </svg>
      )}
    </div>
  );
};
