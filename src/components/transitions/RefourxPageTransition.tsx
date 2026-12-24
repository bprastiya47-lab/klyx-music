import React, { useEffect, useRef, useState } from 'react';
import type { NavTab } from '../../types/music';

/**
 * ReFourX Signature Kinetic Transitions — Central GPU-Strict Orchestrator.
 *
 * Performance & Mobile Anti-Flicker Invariants:
 * 1. GPU-Only Strict: ONLY `transform`, `opacity`, and `clip-path` are animated
 *    (never `width`, `height`, `top`, `left`, `filter: blur()`, or `box-shadow`).
 * 2. Transient `will-change`: Applied strictly while `isTransitioning` is active and
 *    stripped immediately via `onAnimationEnd` (+ safety timeout) so mobile GPU VRAM stays cool.
 * 3. `prefers-reduced-motion: reduce`: Automatically degrades every transition to a clean
 *    instant `120ms` crossfade.
 */

export const NAV_TAB_ORDER: readonly NavTab[] = [
  'home',
  'search',
  'playlists',
  'social',
  'offline',
] as const;

export type TabTransitionDirection = 'forward' | 'backward';

export interface ApertureOrigin {
  xPct: number;
  yPct: number;
}

export const OPTICAL_APERTURE_DURATION_MS = 460;
export const SONIC_CARD_COLLAPSE_MS = 220;
export const SONIC_CURTAIN_SPLIT_MS = 360;
export const SONIC_TOTAL_EXIT_MS = SONIC_CARD_COLLAPSE_MS + SONIC_CURTAIN_SPLIT_MS;
export const PRISM_DECK_DURATION_MS = 280;
export const ARTIST_CURTAIN_ENTER_MS = 300;
export const ARTIST_DEPTH_EXIT_MS = 220;
export const REDUCED_MOTION_CROSSFADE_MS = 120;

/** Elastic Spring Morph curve for Dynamic Island <-> Fullscreen Player / Lyrics */
export const ELASTIC_PLAYER_EASE: [number, number, number, number] = [0.32, 1.18, 0.52, 1];
export const ELASTIC_PLAYER_DURATION_S = 0.34;

export function getTabTransitionDirection(
  prevTab: NavTab,
  nextTab: NavTab
): TabTransitionDirection {
  const prevIdx = NAV_TAB_ORDER.indexOf(prevTab);
  const nextIdx = NAV_TAB_ORDER.indexOf(nextTab);
  if (prevIdx < 0 || nextIdx < 0) return 'forward';
  return nextIdx >= prevIdx ? 'forward' : 'backward';
}

export function isReducedMotionPreferred(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Extracts normalized viewport percentage coordinates (`0..100`) from a pointer/mouse
 * event or button element so Optical Aperture Wipe blooms directly from the tapped CTA.
 */
export function captureApertureOrigin(
  event?: { clientX?: number; clientY?: number; currentTarget?: EventTarget | null } | null
): ApertureOrigin {
  if (typeof window === 'undefined') {
    return { xPct: 50, yPct: 50 };
  }
  const vw = Math.max(1, window.innerWidth || 1);
  const vh = Math.max(1, window.innerHeight || 1);

  if (event) {
    if (
      typeof event.clientX === 'number' &&
      typeof event.clientY === 'number' &&
      (event.clientX > 0 || event.clientY > 0)
    ) {
      return {
        xPct: Math.min(96, Math.max(4, Number(((event.clientX / vw) * 100).toFixed(2)))),
        yPct: Math.min(96, Math.max(4, Number(((event.clientY / vh) * 100).toFixed(2)))),
      };
    }
    const target = event.currentTarget as HTMLElement | null;
    if (target && typeof target.getBoundingClientRect === 'function') {
      const rect = target.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return {
          xPct: Math.min(
            96,
            Math.max(4, Number((((rect.left + rect.width / 2) / vw) * 100).toFixed(2)))
          ),
          yPct: Math.min(
            96,
            Math.max(4, Number((((rect.top + rect.height / 2) / vh) * 100).toFixed(2)))
          ),
        };
      }
    }
  }
  return { xPct: 50, yPct: 50 };
}

/* ============================================================================
 * 1. ONBOARDING -> LOGIN: "OPTICAL APERTURE WIPE"
 * ============================================================================ */

export interface OpticalApertureWipeOverlayProps {
  active: boolean;
  origin: ApertureOrigin;
  onAnimationComplete?: () => void;
}

/**
 * Iris Aperture Wipe using GPU-only `clip-path: circle(...)` expanding from the
 * tapped button/viewport center in 460ms with a 1.5px `#F5F7FA/40` specular rim ring.
 */
export const OpticalApertureWipeOverlay: React.FC<OpticalApertureWipeOverlayProps> = ({
  active,
  origin,
  onAnimationComplete,
}) => {
  const [gpuLocked, setGpuLocked] = useState(false);

  useEffect(() => {
    if (!active) {
      setGpuLocked(false);
      return;
    }
    setGpuLocked(true);
    const reduced = isReducedMotionPreferred();
    const timer = window.setTimeout(() => {
      setGpuLocked(false);
      onAnimationComplete?.();
    }, reduced ? REDUCED_MOTION_CROSSFADE_MS : OPTICAL_APERTURE_DURATION_MS + 20);
    return () => window.clearTimeout(timer);
  }, [active, onAnimationComplete]);

  if (!active) return null;

  const originStyle = {
    '--rfx-aperture-x': `${origin.xPct}%`,
    '--rfx-aperture-y': `${origin.yPct}%`,
    willChange: gpuLocked ? 'clip-path, transform, opacity' : 'auto',
  } as React.CSSProperties;

  return (
    <div
      aria-hidden="true"
      data-testid="rfx-optical-aperture-wipe"
      style={originStyle}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget) {
          setGpuLocked(false);
        }
      }}
      className="rfx-aperture-wipe-layer pointer-events-none fixed inset-0 z-[120] overflow-hidden"
    >
      {/* Obsidian portal veil expanding outward via clip-path: circle(...) */}
      <div className="rfx-aperture-iris-fill absolute inset-0 bg-[#050608]" />

      {/* 1.5px specular rim ring tracking the wavefront via pure scale + opacity */}
      <span
        style={{
          left: `${origin.xPct}%`,
          top: `${origin.yPct}%`,
        }}
        className="rfx-aperture-specular-rim pointer-events-none fixed -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-[#F5F7FA]/40"
      />
    </div>
  );
};

/* ============================================================================
 * 1B. LOGIN CARD PERIMETER BORDER DRAW (SHUTTER REVEAL ACCENT)
 * ============================================================================ */

export interface LoginShutterBorderProps {
  /** Key/epoch increments to replay border draw cleanly after Optical Aperture Wipe */
  epoch: number;
  disabled?: boolean;
}

/**
 * Precision hardware border perimeter trace overlaid on the Login smoked-glass monolith.
 * Uses pure SVG `stroke-dashoffset` + `opacity` with zero layout thrash.
 */
export const LoginShutterBorder: React.FC<LoginShutterBorderProps> = ({
  epoch,
  disabled = false,
}) => {
  if (disabled) return null;
  return (
    <svg
      key={`shutter-border-${epoch}`}
      aria-hidden="true"
      data-testid="rfx-login-shutter-border"
      className="rfx-shutter-border-svg pointer-events-none absolute inset-0 w-full h-full rounded-[28px] z-20"
      viewBox="0 0 420 560"
      preserveAspectRatio="none"
      focusable="false"
    >
      <rect
        x="1"
        y="1"
        width="418"
        height="558"
        rx="28"
        ry="28"
        fill="none"
        stroke="rgba(245, 247, 250, 0.34)"
        strokeWidth="1.25"
        pathLength={100}
        className="rfx-shutter-border-path"
      />
    </svg>
  );
};

/* ============================================================================
 * 2. LOGIN / GUEST -> BERANDA: "SONIC HORIZON SPLIT" (0 BLANK FRAME)
 * ============================================================================ */

export interface SonicHorizonSplitCurtainProps {
  active: boolean;
  reducedMotion?: boolean;
  onSplitStart?: () => void;
}

/**
 * Dual-curtain horizon split:
 * - Phase 1 (0..220ms): Card compresses vertically into a razor-thin 2px neon-silver/emerald
 *   horizontal frequency line centered across the screen.
 * - Phase 2 (220..580ms): Upper & lower obsidian shutters part (`translate3d(0, ±100%, 0)`
 *   in `360ms cubic-bezier(0.76, 0, 0.24, 1)`) revealing the pre-rendered Beranda workspace
 *   already mounted behind with 0 blank frames.
 */
export const SonicHorizonSplitCurtain: React.FC<SonicHorizonSplitCurtainProps> = ({
  active,
  reducedMotion = false,
  onSplitStart,
}) => {
  const [gpuLocked, setGpuLocked] = useState(false);
  const splitCalledRef = useRef(false);

  useEffect(() => {
    if (!active) {
      setGpuLocked(false);
      splitCalledRef.current = false;
      return;
    }
    setGpuLocked(true);
    splitCalledRef.current = false;

    const splitDelay = reducedMotion ? 0 : SONIC_CARD_COLLAPSE_MS;
    const splitTimer = window.setTimeout(() => {
      if (!splitCalledRef.current) {
        splitCalledRef.current = true;
        onSplitStart?.();
      }
    }, splitDelay);

    const cleanupTimer = window.setTimeout(
      () => setGpuLocked(false),
      reducedMotion ? REDUCED_MOTION_CROSSFADE_MS + 30 : SONIC_TOTAL_EXIT_MS + 40
    );

    return () => {
      window.clearTimeout(splitTimer);
      window.clearTimeout(cleanupTimer);
    };
  }, [active, onSplitStart, reducedMotion]);

  if (!active) return null;

  const gpuStyle: React.CSSProperties = {
    willChange: gpuLocked ? 'transform, opacity' : 'auto',
  };

  return (
    <div
      aria-hidden="true"
      data-testid="rfx-sonic-horizon-split"
      className="pointer-events-none fixed inset-0 z-[115] overflow-hidden"
    >
      {/* Top obsidian curtain half */}
      <div
        style={gpuStyle}
        className="rfx-horizon-curtain-top absolute inset-x-0 top-0 h-1/2 bg-[#050608] border-b border-white/[0.08]"
      />

      {/* Bottom obsidian curtain half */}
      <div
        style={gpuStyle}
        className="rfx-horizon-curtain-bottom absolute inset-x-0 bottom-0 h-1/2 bg-[#050608] border-t border-white/[0.08]"
      />

      {/* 2px Neon-Silver / Emerald Frequency Line ignited at center before splitting */}
      <div
        style={gpuStyle}
        className="rfx-horizon-frequency-line absolute inset-x-0 top-1/2 -translate-y-1/2 h-[2px] origin-center"
      />
    </div>
  );
};

/* ============================================================================
 * 3. ANTAR TAB UTAMA: "PRISM DECK GLIDE" (3D PERSPECTIVE + LIGHT-SHEEN SWEEP)
 * ============================================================================ */

export interface PrismDeckPanelProps {
  /** 'entering' | 'exiting' | 'idle' */
  phase: 'entering' | 'exiting' | 'idle';
  direction: TabTransitionDirection;
  /** Increments on each tab switch to replay animation & sheen cleanly */
  transitionEpoch: number;
  /** RGB triplet string from active track/theme (e.g. "196, 241, 53") for light-sheen sweep */
  accentRgb?: string;
  /** Optional legacy className preserved for test contracts */
  className?: string;
  onTransitionComplete?: () => void;
  children: React.ReactNode;
}

/**
 * 3D Perspective Prism Glide panel wrapper:
 * - Outgoing tab retreats (`perspective(1200px) translateX(±24px) rotateY(∓2.5deg) scale(0.97)`)
 *   with `pointer-events: none`.
 * - Incoming tab glides in from opposite direction with a single-pass `opacity: 0.14`
 *   light-sheen accent sweep along the leading edge.
 * - Mobile Freeze-Blur Trick: locks `will-change: transform, opacity` strictly during the
 *   280ms animation and clears it immediately on `onAnimationEnd`.
 */
export const PrismDeckPanel: React.FC<PrismDeckPanelProps> = ({
  phase,
  direction,
  transitionEpoch,
  accentRgb = '196, 241, 53',
  className = '',
  onTransitionComplete,
  children,
}) => {
  const [animating, setAnimating] = useState(phase !== 'idle');

  useEffect(() => {
    if (phase === 'idle') {
      setAnimating(false);
      return;
    }
    setAnimating(true);
    const reduced = isReducedMotionPreferred();
    const timer = window.setTimeout(() => {
      setAnimating(false);
      onTransitionComplete?.();
    }, reduced ? REDUCED_MOTION_CROSSFADE_MS + 20 : PRISM_DECK_DURATION_MS + 35);
    return () => window.clearTimeout(timer);
  }, [phase, transitionEpoch, onTransitionComplete]);

  const phaseClass =
    phase === 'entering'
      ? direction === 'forward'
        ? 'rfx-prism-enter-forward'
        : 'rfx-prism-enter-backward'
      : phase === 'exiting'
        ? direction === 'forward'
          ? 'rfx-prism-exit-forward pointer-events-none select-none'
          : 'rfx-prism-exit-backward pointer-events-none select-none'
        : '';

  const style: React.CSSProperties = {
    willChange: animating ? 'transform, opacity' : 'auto',
    '--rfx-sheen-rgb': accentRgb,
  } as React.CSSProperties;

  return (
    <div
      data-prism-phase={phase}
      data-prism-direction={direction}
      style={style}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && animating) {
          setAnimating(false);
          onTransitionComplete?.();
        }
      }}
      className={`relative min-w-0 ${phaseClass} ${className}`.trim()}
    >
      {children}
      {/* Single-pass razor-thin light-sheen accent sweep across leading edge */}
      {phase === 'entering' && animating && (
        <div
          key={`sheen-${transitionEpoch}-${direction}`}
          aria-hidden="true"
          data-testid="rfx-prism-sheen"
          className={`pointer-events-none fixed inset-y-0 w-[34vw] max-w-[320px] z-30 ${
            direction === 'forward' ? 'rfx-prism-sheen-forward' : 'rfx-prism-sheen-backward'
          }`}
        />
      )}
    </div>
  );
};

/* ============================================================================
 * 4. DETAIL VIEW ("CURTAIN ELEVATION + PARALLAX CASCADE" & DEPTH PULL-BACK)
 * ============================================================================ */

export interface DetailCurtainContainerProps {
  exiting?: boolean;
  className?: string;
  children: React.ReactNode;
}

/**
 * Wraps Artist Profile / Playlist Detail views with:
 * - Clean GPU-only entrance (no blur) + transient `will-change` cleanup on `onAnimationEnd`.
 * - Snappy Depth Pull-Back exit (`scale(0.96) + opacity: 0`, 220ms) when clicking Back.
 */
export const DetailCurtainContainer: React.FC<DetailCurtainContainerProps> = ({
  exiting = false,
  className = '',
  children,
}) => {
  const [gpuLocked, setGpuLocked] = useState(true);

  useEffect(() => {
    setGpuLocked(true);
    const reduced = isReducedMotionPreferred();
    const ms = reduced
      ? REDUCED_MOTION_CROSSFADE_MS + 20
      : (exiting ? ARTIST_DEPTH_EXIT_MS : ARTIST_CURTAIN_ENTER_MS) + 40;
    const timer = window.setTimeout(() => setGpuLocked(false), ms);
    return () => window.clearTimeout(timer);
  }, [exiting]);

  return (
    <div
      data-detail-state={exiting ? 'exiting' : 'entering'}
      style={{ willChange: gpuLocked ? 'transform, opacity' : 'auto' }}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget) {
          setGpuLocked(false);
        }
      }}
      className={`${
        exiting ? 'rfx-artist-depth-exit pointer-events-none' : 'rfx-elevation-push'
      } ${className}`.trim()}
    >
      {children}
    </div>
  );
};

/* ============================================================================
 * 5. ELASTIC SPRING MORPH PRESETS FOR FULLSCREEN PLAYER & LYRICS
 * ============================================================================ */

export function getElasticPlayerMotionProps(reducedMotion = false) {
  if (reducedMotion) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      exit: { opacity: 0 },
      transition: { duration: REDUCED_MOTION_CROSSFADE_MS / 1000 },
    };
  }
  return {
    initial: { opacity: 0, y: 28, scale: 0.94 },
    animate: { opacity: 1, y: 0, scale: 1 },
    exit: { opacity: 0, y: 22, scale: 0.96 },
    transition: {
      duration: ELASTIC_PLAYER_DURATION_S,
      ease: ELASTIC_PLAYER_EASE,
    },
  };
}

export function getElasticArtworkMotionProps(reducedMotion = false) {
  if (reducedMotion) {
    return {
      initial: { opacity: 0.9 },
      animate: { opacity: 1 },
      exit: { opacity: 0.9 },
      transition: { duration: REDUCED_MOTION_CROSSFADE_MS / 1000 },
    };
  }
  return {
    initial: { scale: 0.84, opacity: 0.72, y: 12 },
    animate: { scale: 1, opacity: 1, y: 0 },
    exit: { scale: 0.88, opacity: 0.65, y: 8 },
    transition: {
      duration: ELASTIC_PLAYER_DURATION_S,
      ease: ELASTIC_PLAYER_EASE,
    },
  };
}
