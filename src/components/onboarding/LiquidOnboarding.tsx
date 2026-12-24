import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { triggerHaptic } from '../../utils/appPreferences';
import {
  clamp,
  computeLiquidWaveSnapshot,
  shouldCommitLiquidSwipe,
  type LiquidWaveSide,
} from './liquidWaveGeometry';
import { LIQUID_ONBOARDING_SLIDES } from './onboardingSlides';
import { LiquidSlideContent, type SlideParallaxRefs } from './LiquidSlideContent';
import { markLiquidOnboardingDone } from './onboardingState';
import {
  captureApertureOrigin,
  OPTICAL_APERTURE_DURATION_MS,
  OpticalApertureWipeOverlay,
  REDUCED_MOTION_CROSSFADE_MS,
  type ApertureOrigin,
} from '../transitions/RefourxPageTransition';

export type LiquidOnboardingExitReason = 'cta' | 'skip';

export interface LiquidOnboardingProps {
  visible: boolean;
  onComplete: (reason: LiquidOnboardingExitReason) => void;
}

const EXIT_TRANSITION_MS = OPTICAL_APERTURE_DURATION_MS;
const SPRING_STIFFNESS = 230;
const SPRING_DAMPING = 24;

/**
 * First-Time Liquid Swipe Onboarding (4 Editorial Slides):
 * - Elastic cubic Bezier wave driven by 60fps `requestAnimationFrame` spring physics.
 * - Tracks vertical pointer Y coordinate seamlessly across touch mobile & desktop mouse drag.
 * - Floating circular edge handle anchored to the wave crest (tapping triggers smooth wave sweep).
 * - Micro-parallax across hero video circle, 2 floating glass badges, and typography crossfade.
 * - Full keyboard navigation (`ArrowRight`, `ArrowLeft`, `Escape`, `Enter` on final slide).
 */
export const LiquidOnboarding: React.FC<LiquidOnboardingProps> = ({ visible, onComplete }) => {
  const clipPathId = `refourx-liquid-wave-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const totalSlides = LIQUID_ONBOARDING_SLIDES.length;

  const [activeIndex, setActiveIndex] = useState(0);
  const [overlayIndex, setOverlayIndex] = useState<number | null>(1);
  const [waveSide, setWaveSide] = useState<LiquidWaveSide>('right');
  const [exiting, setExiting] = useState(false);
  const [apertureOrigin, setApertureOrigin] = useState<ApertureOrigin>({ xPct: 50, yPct: 50 });

  const reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // DOM refs updated directly at 60fps during drag/spring without triggering React re-renders
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgPathRef = useRef<SVGPathElement | null>(null);
  const handleBtnRef = useRef<HTMLButtonElement | null>(null);
  const activeParallaxRef = useRef<SlideParallaxRefs>({
    heroEl: null,
    copyEl: null,
  });
  const overlayParallaxRef = useRef<SlideParallaxRefs>({
    heroEl: null,
    copyEl: null,
  });

  // Physics & gesture refs
  const viewportRef = useRef({ width: 390, height: 844 });
  const activeIndexRef = useRef(0);
  const overlayIndexRef = useRef<number | null>(1);
  const sideRef = useRef<LiquidWaveSide>('right');
  const progressRef = useRef(0);
  const velocityRef = useRef(0);
  const centerYRef = useRef(560);
  const targetCenterYRef = useRef(560);
  const targetProgressRef = useRef(0);
  const isAnimatingRef = useRef(false);
  const rafIdRef = useRef<number | null>(null);
  const lastFrameMsRef = useRef<number>(0);
  const commitOnSettleRef = useRef<number | null>(null);

  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastTime: number;
    vx: number;
    lockedSide: LiquidWaveSide | null;
    moved: boolean;
    startedOnHandle: boolean;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastTime: 0,
    vx: 0,
    lockedSide: null,
    moved: false,
    startedOnHandle: false,
  });

  const completedRef = useRef(false);
  const exitTimerRef = useRef<number | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const getDefaultRestY = useCallback((width: number, height: number) => {
    return width >= 1024 ? height * 0.5 : height * 0.68;
  }, []);

  /**
   * Paints the SVG liquid clip-path, floating wave-crest handle, and micro-parallax
   * directly onto compositor layers (transform + opacity + SVG d) at 60fps.
   */
  const paintWaveFrame = useCallback(() => {
    const { width, height } = viewportRef.current;
    const p = clamp(progressRef.current, 0, 1);
    const side = sideRef.current;
    const hasOverlay = overlayIndexRef.current !== null;

    if (!hasOverlay) {
      if (svgPathRef.current) svgPathRef.current.setAttribute('d', '');
      if (handleBtnRef.current) {
        handleBtnRef.current.style.opacity = '0';
        handleBtnRef.current.style.pointerEvents = 'none';
      }
      return;
    }

    const snap = computeLiquidWaveSnapshot({
      width,
      height,
      progress: p,
      centerY: centerYRef.current,
      side,
    });

    if (svgPathRef.current) {
      svgPathRef.current.setAttribute('d', snap.path);
    }

    if (handleBtnRef.current) {
      const showHandle = side === 'right' && activeIndexRef.current < totalSlides - 1;
      const op = showHandle ? snap.handleOpacity : 0;
      handleBtnRef.current.style.transform = `translate3d(${snap.handleX.toFixed(1)}px, ${snap.handleY.toFixed(1)}px, 0) translate(-50%, -50%)`;
      handleBtnRef.current.style.opacity = op.toFixed(3);
      handleBtnRef.current.style.pointerEvents = op > 0.25 ? 'auto' : 'none';
    }

    // Subtle micro-parallax on active (outgoing) slide: scale 1 -> 0.96, gentle translateX, clean text crossfade
    const dir = side === 'right' ? -1 : 1;
    const activeEls = activeParallaxRef.current;
    if (activeEls.heroEl) {
      activeEls.heroEl.style.transform = `translate3d(${(dir * 26 * p).toFixed(1)}px, 0, 0) scale(${(1 - 0.04 * p).toFixed(4)})`;
    }
    if (activeEls.copyEl) {
      activeEls.copyEl.style.transform = `translate3d(${(dir * 18 * p).toFixed(1)}px, 0, 0)`;
      activeEls.copyEl.style.opacity = clamp(1 - p * 1.25, 0, 1).toFixed(3);
    }

    // Subtle micro-parallax entrance on overlay (incoming) slide
    const inv = 1 - p;
    const overEls = overlayParallaxRef.current;
    if (overEls.heroEl) {
      overEls.heroEl.style.transform = `translate3d(${(-dir * 28 * inv).toFixed(1)}px, 0, 0) scale(${(0.96 + 0.04 * p).toFixed(4)})`;
    }
    if (overEls.copyEl) {
      overEls.copyEl.style.transform = `translate3d(${(-dir * 20 * inv).toFixed(1)}px, 0, 0)`;
      overEls.copyEl.style.opacity = clamp(0.1 + p * 0.9, 0, 1).toFixed(3);
    }
  }, [totalSlides]);

  const stopSpringLoop = useCallback(() => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    isAnimatingRef.current = false;
  }, []);

  const resetParallaxToRest = useCallback(() => {
    const resetRefs = (refs: SlideParallaxRefs) => {
      if (refs.heroEl) refs.heroEl.style.transform = '';
      if (refs.copyEl) {
        refs.copyEl.style.transform = '';
        refs.copyEl.style.opacity = '';
      }
    };
    resetRefs(activeParallaxRef.current);
    resetRefs(overlayParallaxRef.current);
  }, []);

  const commitSlideChange = useCallback(
    (nextIdx: number) => {
      const clampedIdx = clamp(nextIdx, 0, totalSlides - 1);
      const nextOverlay = clampedIdx < totalSlides - 1 ? clampedIdx + 1 : null;

      activeIndexRef.current = clampedIdx;
      overlayIndexRef.current = nextOverlay;
      sideRef.current = 'right';
      progressRef.current = 0;
      velocityRef.current = 0;
      targetProgressRef.current = 0;
      commitOnSettleRef.current = null;

      const restY = getDefaultRestY(viewportRef.current.width, viewportRef.current.height);
      centerYRef.current = restY;
      targetCenterYRef.current = restY;

      setActiveIndex(clampedIdx);
      setOverlayIndex(nextOverlay);
      setWaveSide('right');
      resetParallaxToRest();

      window.requestAnimationFrame(() => {
        paintWaveFrame();
      });
    },
    [getDefaultRestY, paintWaveFrame, resetParallaxToRest, totalSlides]
  );

  const startSpringTo = useCallback(
    (targetProgress: number, nextIndexOnCommit: number | null, initialVelocity = 0) => {
      if (reducedMotion) {
        stopSpringLoop();
        if (nextIndexOnCommit !== null && targetProgress >= 0.5) {
          commitSlideChange(nextIndexOnCommit);
        } else {
          progressRef.current = 0;
          sideRef.current = 'right';
          overlayIndexRef.current =
            activeIndexRef.current < totalSlides - 1 ? activeIndexRef.current + 1 : null;
          setWaveSide('right');
          setOverlayIndex(overlayIndexRef.current);
          paintWaveFrame();
        }
        return;
      }

      targetProgressRef.current = clamp(targetProgress, 0, 1);
      commitOnSettleRef.current = nextIndexOnCommit;
      if (Math.abs(initialVelocity) > 0.01) {
        velocityRef.current = initialVelocity;
      }

      if (isAnimatingRef.current) return;
      isAnimatingRef.current = true;
      lastFrameMsRef.current = performance.now();

      const tick = (now: number) => {
        const dt = Math.min(0.032, Math.max(0.004, (now - lastFrameMsRef.current) / 1000));
        lastFrameMsRef.current = now;

        const targetP = targetProgressRef.current;
        const disp = targetP - progressRef.current;
        const accel = disp * SPRING_STIFFNESS - velocityRef.current * SPRING_DAMPING;
        velocityRef.current += accel * dt;
        progressRef.current += velocityRef.current * dt;

        // Smoothly glide wave crest Y toward target Y
        centerYRef.current += (targetCenterYRef.current - centerYRef.current) * Math.min(1, dt * 10);

        // Clamp bounds cleanly during spring settle
        if (progressRef.current < 0) {
          progressRef.current = 0;
          velocityRef.current = Math.max(0, velocityRef.current * -0.2);
        } else if (progressRef.current > 1.005) {
          progressRef.current = 1;
          velocityRef.current = 0;
        }

        paintWaveFrame();

        const settled =
          Math.abs(targetP - progressRef.current) < 0.004 && Math.abs(velocityRef.current) < 0.02;

        if (settled) {
          stopSpringLoop();
          if (commitOnSettleRef.current !== null && targetP >= 0.99) {
            commitSlideChange(commitOnSettleRef.current);
          } else {
            progressRef.current = 0;
            velocityRef.current = 0;
            const defaultOverlay =
              activeIndexRef.current < totalSlides - 1 ? activeIndexRef.current + 1 : null;
            sideRef.current = 'right';
            overlayIndexRef.current = defaultOverlay;
            setWaveSide('right');
            setOverlayIndex(defaultOverlay);
            resetParallaxToRest();
            paintWaveFrame();
          }
          return;
        }

        rafIdRef.current = window.requestAnimationFrame(tick);
      };

      rafIdRef.current = window.requestAnimationFrame(tick);
    },
    [commitSlideChange, paintWaveFrame, reducedMotion, resetParallaxToRest, stopSpringLoop, totalSlides]
  );

  const animateToSlide = useCallback(
    (targetIdx: number, customY?: number) => {
      if (exiting || completedRef.current) return;
      const cur = activeIndexRef.current;
      const clamped = clamp(targetIdx, 0, totalSlides - 1);
      if (clamped === cur) return;

      triggerHaptic(8);
      stopSpringLoop();

      const direction: LiquidWaveSide = clamped > cur ? 'right' : 'left';
      sideRef.current = direction;
      overlayIndexRef.current = clamped;
      setWaveSide(direction);
      setOverlayIndex(clamped);

      const { width, height } = viewportRef.current;
      const focalY = customY ?? getDefaultRestY(width, height);
      centerYRef.current = focalY;
      targetCenterYRef.current = getDefaultRestY(width, height);
      progressRef.current = Math.max(progressRef.current, 0.02);

      // Wait one micro-frame if overlay DOM just switched before animating wave across
      window.requestAnimationFrame(() => {
        paintWaveFrame();
        startSpringTo(1, clamped, 1.35);
      });
    },
    [exiting, getDefaultRestY, paintWaveFrame, startSpringTo, stopSpringLoop, totalSlides]
  );

  const triggerExit = useCallback(
    (
      reason: LiquidOnboardingExitReason,
      event?: { clientX?: number; clientY?: number; currentTarget?: EventTarget | null } | null
    ) => {
      if (completedRef.current) return;
      completedRef.current = true;
      triggerHaptic(10);
      markLiquidOnboardingDone();
      setApertureOrigin(captureApertureOrigin(event));
      setExiting(true);

      const duration = reducedMotion ? REDUCED_MOTION_CROSSFADE_MS : EXIT_TRANSITION_MS;
      exitTimerRef.current = window.setTimeout(() => {
        onCompleteRef.current(reason);
      }, duration);
    },
    [reducedMotion]
  );

  // Measure viewport & paint initial idle wave crest
  useEffect(() => {
    if (!visible) return;
    completedRef.current = false;
    setExiting(false);
    activeIndexRef.current = 0;
    overlayIndexRef.current = totalSlides > 1 ? 1 : null;
    sideRef.current = 'right';
    progressRef.current = 0;
    velocityRef.current = 0;
    setActiveIndex(0);
    setOverlayIndex(totalSlides > 1 ? 1 : null);
    setWaveSide('right');

    const updateSize = () => {
      const w = containerRef.current?.clientWidth || window.innerWidth || 390;
      const h = containerRef.current?.clientHeight || window.innerHeight || 844;
      viewportRef.current = { width: w, height: h };
      const restY = getDefaultRestY(w, h);
      if (!dragRef.current.active && !isAnimatingRef.current) {
        centerYRef.current = restY;
        targetCenterYRef.current = restY;
      }
      paintWaveFrame();
    };

    updateSize();
    window.addEventListener('resize', updateSize, { passive: true });

    return () => {
      window.removeEventListener('resize', updateSize);
      stopSpringLoop();
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
    };
  }, [getDefaultRestY, paintWaveFrame, stopSpringLoop, totalSlides, visible]);

  // Repaint wave whenever active/overlay index updates
  useEffect(() => {
    if (!visible) return;
    paintWaveFrame();
  }, [activeIndex, overlayIndex, waveSide, paintWaveFrame, visible]);

  // Keyboard shortcuts: ArrowRight, ArrowLeft, Escape, Enter (on final slide)
  useEffect(() => {
    if (!visible || exiting) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        triggerExit('skip');
      } else if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        if (activeIndexRef.current < totalSlides - 1) {
          animateToSlide(activeIndexRef.current + 1);
        }
      } else if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        if (activeIndexRef.current > 0) {
          animateToSlide(activeIndexRef.current - 1);
        }
      } else if (ev.key === 'Enter' && activeIndexRef.current === totalSlides - 1) {
        const target = ev.target as HTMLElement | null;
        if (target?.tagName !== 'BUTTON') {
          ev.preventDefault();
          triggerExit('cta');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [animateToSlide, exiting, totalSlides, triggerExit, visible]);

  // Unified Pointer (Touch + Mouse) elastic liquid swipe handlers
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (exiting || completedRef.current) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const target = e.target as HTMLElement | null;
    const startedOnHandle = Boolean(target?.closest('[data-liquid-handle="true"]'));
    if (!startedOnHandle && target?.closest('[data-onboarding-interactive="true"]')) {
      return;
    }

    stopSpringLoop();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointer events in tests may not support capture
    }

    const now = performance.now();
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastTime: now,
      vx: 0,
      lockedSide: startedOnHandle ? 'right' : null,
      moved: false,
      startedOnHandle,
    };

    centerYRef.current = e.clientY;
    targetCenterYRef.current = e.clientY;
    paintWaveFrame();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) > 6) {
      drag.moved = true;
    }

    const now = performance.now();
    const dt = Math.max(1, now - drag.lastTime);
    const instantVx = (e.clientX - drag.lastX) / dt;
    drag.vx = drag.vx * 0.45 + instantVx * 0.55;
    drag.lastX = e.clientX;
    drag.lastTime = now;

    // Lock wave direction based on horizontal drag vector
    if (!drag.lockedSide && Math.abs(dx) > 8) {
      if (dx < 0 && activeIndexRef.current < totalSlides - 1) {
        drag.lockedSide = 'right';
        sideRef.current = 'right';
        const nextIdx = activeIndexRef.current + 1;
        if (overlayIndexRef.current !== nextIdx) {
          overlayIndexRef.current = nextIdx;
          setOverlayIndex(nextIdx);
        }
        setWaveSide('right');
      } else if (dx > 0 && activeIndexRef.current > 0) {
        drag.lockedSide = 'left';
        sideRef.current = 'left';
        const prevIdx = activeIndexRef.current - 1;
        if (overlayIndexRef.current !== prevIdx) {
          overlayIndexRef.current = prevIdx;
          setOverlayIndex(prevIdx);
        }
        setWaveSide('left');
      }
    }

    const { width } = viewportRef.current;
    centerYRef.current = e.clientY;
    targetCenterYRef.current = e.clientY;

    if (drag.lockedSide === 'right' && activeIndexRef.current < totalSlides - 1) {
      const pull = Math.max(0, -dx);
      progressRef.current = clamp(pull / (width * 0.78), 0, 1);
      paintWaveFrame();
    } else if (drag.lockedSide === 'left' && activeIndexRef.current > 0) {
      const pull = Math.max(0, dx);
      progressRef.current = clamp(pull / (width * 0.78), 0, 1);
      paintWaveFrame();
    }
  };

  const finishPointerGesture = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;
    drag.active = false;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    // Simple tap on floating wave crest handle triggers full liquid wave sweep
    if (drag.startedOnHandle && !drag.moved && activeIndexRef.current < totalSlides - 1) {
      animateToSlide(activeIndexRef.current + 1, e.clientY);
      return;
    }

    const { width, height } = viewportRef.current;
    targetCenterYRef.current = getDefaultRestY(width, height);

    if (!drag.lockedSide) {
      startSpringTo(0, null);
      return;
    }

    const directedVelocity = drag.lockedSide === 'right' ? -drag.vx : drag.vx;
    const commit = shouldCommitLiquidSwipe(progressRef.current, directedVelocity);
    const targetIdx =
      drag.lockedSide === 'right' ? activeIndexRef.current + 1 : activeIndexRef.current - 1;

    if (commit && targetIdx >= 0 && targetIdx < totalSlides) {
      triggerHaptic(8);
      startSpringTo(1, targetIdx, Math.max(1.1, directedVelocity * 1.6));
    } else {
      startSpringTo(0, null, -Math.max(0.6, Math.abs(directedVelocity)));
    }
  };

  const registerActiveRefs = useCallback((refs: SlideParallaxRefs) => {
    activeParallaxRef.current = refs;
  }, []);

  const registerOverlayRefs = useCallback((refs: SlideParallaxRefs) => {
    overlayParallaxRef.current = refs;
  }, []);

  if (!visible) return null;

  const activeSlide = LIQUID_ONBOARDING_SLIDES[activeIndex];
  const overlaySlide = overlayIndex !== null ? LIQUID_ONBOARDING_SLIDES[overlayIndex] : null;
  const hasNextSlide = activeIndex < totalSlides - 1;
  const nextSlide = hasNextSlide ? LIQUID_ONBOARDING_SLIDES[activeIndex + 1] : null;

  // Hairline circular edge handle adapts automatically to the next slide's light/dark wave surface
  const handleCircleClass = nextSlide?.isLight
    ? 'border-[#101318]/22 bg-[#101318]/[0.04] hover:bg-[#101318]/[0.09] text-[#101318]'
    : 'border-white/22 bg-white/[0.06] hover:bg-white/[0.12] text-[#F5F7FA]';

  return (
    <div
      ref={containerRef}
      data-testid="liquid-onboarding"
      data-active-slide={activeIndex}
      role="region"
      aria-roledescription="onboarding"
      aria-label="Pengenalan ReFourX"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishPointerGesture}
      onPointerCancel={finishPointerGesture}
      style={{
        touchAction: 'none',
        overscrollBehavior: 'none',
        willChange: exiting ? 'transform, opacity' : 'auto',
      }}
      className={`fixed inset-0 z-[110] w-full h-[100dvh] overflow-hidden ${
        exiting ? 'pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Optical Aperture Wipe Overlay (460ms clip-path circle + 1.5px specular rim) */}
      <OpticalApertureWipeOverlay active={exiting} origin={apertureOrigin} />

      {/* Base Layer: Currently Active Slide */}
      <div className="absolute inset-0 z-10">
        <LiquidSlideContent
          slide={activeSlide}
          slideIndex={activeIndex}
          totalSlides={totalSlides}
          isActive
          reducedMotion={reducedMotion}
          onSkip={(e) => triggerExit('skip', e)}
          onSelectSlide={(idx) => animateToSlide(idx)}
          onFinishToLogin={(e) => triggerExit('cta', e)}
          registerParallaxRefs={registerActiveRefs}
        />
      </div>

      {/* Hidden SVG defining the live elastic Bezier liquid clip-path */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute w-0 h-0 overflow-hidden"
        focusable="false"
      >
        <defs>
          <clipPath id={clipPathId} clipPathUnits="userSpaceOnUse">
            <path ref={svgPathRef} d="" />
          </clipPath>
        </defs>
      </svg>

      {/* Clipped Liquid Wave Overlay: Incoming Next/Previous Slide */}
      {overlaySlide && overlayIndex !== null && (
        <div
          aria-hidden="true"
          style={{
            clipPath: `url(#${clipPathId})`,
            WebkitClipPath: `url(#${clipPathId})`,
            willChange: 'clip-path',
          }}
          className="pointer-events-none absolute inset-0 z-20"
        >
          <LiquidSlideContent
            slide={overlaySlide}
            slideIndex={overlayIndex}
            totalSlides={totalSlides}
            isActive={false}
            isOverlay
            reducedMotion={reducedMotion}
            onSkip={(e) => triggerExit('skip', e)}
            onSelectSlide={(idx) => animateToSlide(idx)}
            onFinishToLogin={(e) => triggerExit('cta', e)}
            registerParallaxRefs={registerOverlayRefs}
          />
        </div>
      )}

      {/* Refined 48x48 touch-safe edge handle wrapping a hairline 44x44 circle (zero harsh shadow) */}
      {hasNextSlide && (
        <button
          ref={handleBtnRef}
          type="button"
          data-liquid-handle="true"
          data-testid="liquid-onboarding-edge-handle"
          aria-label={`Lanjut ke slide ${activeIndex + 2}`}
          onClick={(e) => {
            e.stopPropagation();
            // Pointer taps are handled in finishPointerGesture; handle keyboard Enter/Space here.
            if (e.detail === 0) {
              animateToSlide(activeIndex + 1);
            }
          }}
          style={{
            left: 0,
            top: 0,
            willChange: 'transform, opacity',
          }}
          className="fixed z-30 w-12 h-12 min-w-[48px] min-h-[48px] inline-flex items-center justify-center cursor-grab active:cursor-grabbing focus-visible:outline-none group"
        >
          <span
            className={`w-11 h-11 rounded-full border backdrop-blur-md inline-flex items-center justify-center transition-colors duration-200 group-focus-visible:ring-2 group-focus-visible:ring-white/50 ${handleCircleClass}`}
          >
            {waveSide === 'left' ? (
              <ChevronRight className="w-[18px] h-[18px]" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <ChevronLeft className="w-[18px] h-[18px]" strokeWidth={1.75} aria-hidden="true" />
            )}
          </span>
        </button>
      )}
    </div>
  );
};
