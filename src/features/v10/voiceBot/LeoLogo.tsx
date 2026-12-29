import React, { useEffect, useId, useRef, useState } from 'react';

export const LEO_REVEAL_VIDEO_PATH = '/brand/leo-reveal.mp4';

/**
 * Resolves the bundled Leo AI reveal video path across Web/PWA (http/https)
 * and Electron/Capacitor file:// runtimes.
 */
export function resolveLeoRevealVideoSrc(): string {
  if (typeof window !== 'undefined' && window.location?.protocol === 'file:') {
    return `.${LEO_REVEAL_VIDEO_PATH}`;
  }
  return LEO_REVEAL_VIDEO_PATH;
}

interface LeoLogoProps {
  size?: number;
  active?: boolean;
  inverted?: boolean;
  /** 'video' plays the looping dark Leo AI reveal video; 'mark' renders the crisp static SVG monogram. */
  variant?: 'video' | 'mark';
  /** When true in 'mark' mode, renders only the 3 ivory pillars + amber orb without the circular medallion. */
  frameless?: boolean;
  /** Video playback rate override (default: 1). */
  playbackRate?: number;
  className?: string;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Custom ReFourX "Leo AI" Emblem:
 * - In 'video' mode (default for size >= 24), renders the animated dark Leo AI reveal video
 *   clipped seamlessly inside a dark obsidian circular lens with graceful fallback to the
 *   matching kinetic monogram SVG if video decoding fails or reduced motion is active.
 * - In 'mark' mode (or tiny chat avatars), renders the matching 3-bar ivory + golden amber orb
 *   Leo AI monogram SVG.
 */
export const LeoLogo: React.FC<LeoLogoProps> = ({
  size = 36,
  active = false,
  inverted = false,
  variant,
  frameless = false,
  playbackRate = 1,
  className = '',
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const gradBg = `leo-bg-${uid}`;
  const gradAmber = `leo-amber-${uid}`;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoReady, setVideoReady] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);

  const resolvedVariant: 'video' | 'mark' =
    variant ?? (size >= 24 ? 'video' : 'mark');
  const shouldRenderVideo =
    resolvedVariant === 'video' && !videoFailed && !prefersReducedMotion();

  useEffect(() => {
    if (!shouldRenderVideo) return;
    const video = videoRef.current;
    if (!video) return;
    video.defaultMuted = true;
    video.muted = true;
    if (Number.isFinite(playbackRate) && playbackRate > 0) {
      video.playbackRate = playbackRate;
    }
    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        setVideoFailed(true);
      });
    }
    // Cross-device decoder guard: if iOS Low Power Mode / Android WebView stalls decoding,
    // cleanly release the <video> element and show the crisp SVG monogram instead.
    const stallTimer = window.setTimeout(() => {
      const current = videoRef.current;
      if (current && current.readyState < 2) {
        setVideoFailed(true);
      }
    }, 2600);
    return () => window.clearTimeout(stallTimer);
  }, [playbackRate, shouldRenderVideo]);

  if (shouldRenderVideo) {
    const ringClass = active
      ? 'ring-1 ring-[#38BDF8]/70'
      : inverted
        ? 'ring-1 ring-[#080D18]/45'
        : 'ring-1 ring-white/15';

    return (
      <span
        data-testid="leo-brand-logo"
        data-leo-media="video"
        aria-hidden="true"
        style={{ width: size, height: size }}
        className={`relative inline-flex items-center justify-center rounded-full overflow-hidden bg-[#080D18] shrink-0 select-none ${ringClass} ${className}`}
      >
        {!videoReady && (
          <svg
            width={Math.round(size * 0.72)}
            height={Math.round(size * 0.72)}
            viewBox="0 0 64 64"
            fill="none"
            className="absolute inset-0 m-auto pointer-events-none"
          >
            <circle cx="44.8" cy="18.2" r="4.1" fill="#E5A93C" />
            <path d="M19.8 25.5L26.2 25.5L20.4 39.2L14 39.2Z" fill="#F2EFE6" />
            <path d="M34.2 15.6L39.6 22.8L29.5 45.2L35.4 45.2L32.8 50.4L23.2 50.4C21.5 50.4 20.6 48.7 21.3 47.1L34.2 15.6Z" fill="#F2EFE6" />
            <path d="M38.6 26.2L45 26.2L36.2 45.2L29.8 45.2Z" fill="#F2EFE6" />
          </svg>
        )}
        <video
          ref={videoRef}
          src={resolveLeoRevealVideoSrc()}
          autoPlay
          loop
          muted
          playsInline
          disablePictureInPicture
          disableRemotePlayback
          preload="metadata"
          onPlaying={() => setVideoReady(true)}
          onError={() => setVideoFailed(true)}
          style={{
            filter: 'brightness(0.86) contrast(1.36) saturate(1.12)',
            mixBlendMode: 'screen',
          }}
          className={`w-full h-full object-cover scale-[1.24] pointer-events-none select-none transition-opacity duration-200 ${
            videoReady ? 'opacity-100' : 'opacity-0'
          }`}
        />
      </span>
    );
  }

  const ringStroke = active
    ? '#38BDF8'
    : inverted
      ? '#080D18'
      : 'rgba(255,255,255,0.18)';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      data-testid="leo-brand-logo"
      data-leo-media="svg-mark"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <radialGradient id={gradBg} cx="50%" cy="42%" r="58%">
          <stop offset="0%" stopColor="#1D2226" />
          <stop offset="100%" stopColor="#0E1113" />
        </radialGradient>
        <linearGradient id={gradAmber} x1="40" y1="12" x2="50" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F2B84B" />
          <stop offset="100%" stopColor="#D6942A" />
        </linearGradient>
      </defs>

      {/* Dark Obsidian Medallion (omitted in frameless mode for seamless floating splash lockups) */}
      {!frameless && (
        <circle
          cx="32"
          cy="32"
          r="30"
          fill={`url(#${gradBg})`}
          stroke={ringStroke}
          strokeWidth={active ? '2.2' : '1.4'}
        />
      )}

      {/* Golden Amber Leo Orb (Top-Right) */}
      <circle cx="44.8" cy="18.2" r="4.1" fill={`url(#${gradAmber})`} />

      {/* Left Slanted Kinetic Bar */}
      <path
        d="M19.8 25.5L26.2 25.5L20.4 39.2L14 39.2Z"
        fill="#F2EFE6"
      />

      {/* Center Tall Hooked "L" Spine */}
      <path
        d="M34.2 15.6L39.6 22.8L29.5 45.2L35.4 45.2L32.8 50.4L23.2 50.4C21.5 50.4 20.6 48.7 21.3 47.1L34.2 15.6Z"
        fill="#F2EFE6"
      />

      {/* Right Slanted Kinetic Bar */}
      <path
        d="M38.6 26.2L45 26.2L36.2 45.2L29.8 45.2Z"
        fill="#F2EFE6"
      />
    </svg>
  );
};
