import React, { useCallback, useEffect, useRef, useState } from 'react';

export interface LiquidGlassGuardOptions {
  batterySaver?: boolean;
  extraDataSaver?: boolean;
  reducedMotion?: boolean;
  disabled?: boolean;
}

export interface ClampedBubblePoint {
  x: number;
  y: number;
}

export interface ActivePillGeometry {
  widthPct: number;
  translateXPct: number;
}

export interface ElasticBubbleDeform {
  scaleX: number;
  scaleY: number;
  stretch: number;
}

export interface SpringStepResult {
  nextX: number;
  vx: number;
  settled: boolean;
}

/**
 * Pure guard determining whether heavy Liquid Glass + bubble tracking should
 * automatically fall back to lightweight `.takt-glass`.
 */
export function shouldDisableLiquidGlass(opts: LiquidGlassGuardOptions): boolean {
  return Boolean(opts.disabled || opts.batterySaver || opts.extraDataSaver || opts.reducedMotion);
}

/**
 * Clamp pointer/touch coordinates cleanly inside a container box so the
 * transparent bubble never escapes visual bounds or produces NaN transforms.
 */
export function clampBubbleCoords(
  rawX: number,
  rawY: number,
  width: number,
  height: number,
  edgePad = 0
): ClampedBubblePoint {
  const safeW = Number.isFinite(width) && width > 0 ? width : 0;
  const safeH = Number.isFinite(height) && height > 0 ? height : 0;
  const padX = Math.max(0, Math.min(Number.isFinite(edgePad) ? edgePad : 0, safeW / 2));
  const padY = Math.max(0, Math.min(Number.isFinite(edgePad) ? edgePad : 0, safeH / 2));
  const xVal = Number.isFinite(rawX) ? rawX : safeW / 2;
  const yVal = Number.isFinite(rawY) ? rawY : safeH / 2;
  return {
    x: Math.max(padX, Math.min(safeW - padX, xVal)),
    y: Math.max(padY, Math.min(safeH - padY, yVal)),
  };
}

/**
 * Clamp a bubble's center coordinate along one axis so its edges always remain
 * strictly inside `[edgeInset, containerSpan - edgeInset]`.
 */
export function clampBubbleCenterX(
  rawX: number,
  containerWidth: number,
  bubbleWidth: number,
  edgeInset = 5
): number {
  const safeW = Number.isFinite(containerWidth) && containerWidth > 0 ? containerWidth : 0;
  if (safeW <= 0) return 0;
  const safeBubbleW = Number.isFinite(bubbleWidth) && bubbleWidth > 0 ? bubbleWidth : 0;
  const safeInset = Number.isFinite(edgeInset) && edgeInset > 0 ? edgeInset : 0;
  const minX = safeBubbleW / 2 + safeInset;
  const maxX = safeW - safeBubbleW / 2 - safeInset;
  if (minX >= maxX) {
    return safeW / 2;
  }
  const xVal = Number.isFinite(rawX) ? rawX : safeW / 2;
  return Math.max(minX, Math.min(maxX, xVal));
}

/**
 * Compute elastic liquid squish & stretch factors from horizontal movement speed.
 * Bounded strictly to `scaleX <= 1.12` and `scaleY >= 0.94`.
 */
export function computeElasticBubbleDeform(velocityX: number): ElasticBubbleDeform {
  const speed = Number.isFinite(velocityX) ? Math.min(Math.abs(velocityX), 24) : 0;
  const stretch = (speed / 24) * 0.12;
  return {
    scaleX: Number((1 + stretch).toFixed(4)),
    scaleY: Number((1 - stretch * 0.45).toFixed(4)),
    stretch: Number(stretch.toFixed(4)),
  };
}

/**
 * Advance a damped spring step for liquid bubble gliding (`currentX += (targetX - currentX) * 0.24`).
 */
export function stepSpringBubbleX(
  currentX: number,
  targetX: number,
  stiffness = 0.24
): SpringStepResult {
  const safeCur = Number.isFinite(currentX) ? currentX : 0;
  const safeTgt = Number.isFinite(targetX) ? targetX : safeCur;
  const dx = safeTgt - safeCur;
  if (Math.abs(dx) <= 0.15) {
    return { nextX: safeTgt, vx: 0, settled: true };
  }
  const vx = dx * stiffness;
  const nextX = safeCur + vx;
  const settled = Math.abs(safeTgt - nextX) <= 0.15;
  return {
    nextX: settled ? safeTgt : nextX,
    vx: settled ? 0 : vx,
    settled,
  };
}

/**
 * Compute exact 1-slot bubble width inside a multi-slot navigation bar with inner padding.
 */
export function computeSlotBubbleWidth(
  containerWidth: number,
  slotCount: number,
  innerPad = 6,
  edgeInset = 5
): number {
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) return 0;
  if (!Number.isFinite(slotCount) || slotCount <= 0) return 0;
  const usableW = Math.max(0, containerWidth - innerPad * 2);
  const slotW = usableW / slotCount;
  return Math.max(0, Math.min(slotW - 4, Math.max(0, containerWidth - edgeInset * 2)));
}

/**
 * Compute the center X coordinate of a 0-based slot inside a padded bar.
 */
export function computeSlotCenterX(
  slotIndex: number,
  slotCount: number,
  containerWidth: number,
  innerPad = 6
): number {
  if (
    !Number.isFinite(slotIndex) ||
    !Number.isFinite(slotCount) ||
    !Number.isFinite(containerWidth) ||
    slotCount <= 0 ||
    containerWidth <= 0
  ) {
    return 0;
  }
  const clampedIdx = Math.max(0, Math.min(slotCount - 1, slotIndex));
  const usableW = Math.max(0, containerWidth - innerPad * 2);
  const slotW = usableW / slotCount;
  return innerPad + (clampedIdx + 0.5) * slotW;
}

/**
 * Map a pointer/touch local X coordinate inside the bar to a 0-based slot index.
 */
export function resolveSlotIndexFromX(
  localX: number,
  containerWidth: number,
  slotCount: number,
  innerPad = 6
): number | null {
  if (
    !Number.isFinite(localX) ||
    !Number.isFinite(containerWidth) ||
    !Number.isFinite(slotCount) ||
    containerWidth <= 0 ||
    slotCount <= 0
  ) {
    return null;
  }
  const usableW = Math.max(1, containerWidth - innerPad * 2);
  const normalized = (localX - innerPad) / usableW;
  const rawIdx = Math.floor(normalized * slotCount);
  return Math.max(0, Math.min(slotCount - 1, rawIdx));
}

/**
 * Compute horizontal Active Pill Glide geometry for evenly divided nav slots.
 */
export function computeActivePillGeometry(
  activeSlotIndex: number | null | undefined,
  slotCount: number | undefined
): ActivePillGeometry | null {
  if (
    typeof activeSlotIndex !== 'number' ||
    typeof slotCount !== 'number' ||
    !Number.isFinite(activeSlotIndex) ||
    !Number.isFinite(slotCount) ||
    slotCount <= 0 ||
    activeSlotIndex < 0 ||
    activeSlotIndex >= slotCount
  ) {
    return null;
  }
  const widthPct = 100 / slotCount;
  return {
    widthPct,
    translateXPct: activeSlotIndex * 100,
  };
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    setReduced(mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    if (typeof mq.addListener === 'function') {
      mq.addListener(onChange);
      return () => mq.removeListener(onChange);
    }
  }, []);

  return reduced;
}

export interface LiquidPointerTrackerOptions extends LiquidGlassGuardOptions {
  bubbleSize?: number;
  bubbleWidth?: number;
  bubbleHeight?: number;
  smoothing?: number;
}

export interface LiquidPointerTrackerResult {
  surfaceRef: React.RefObject<HTMLDivElement | null>;
  bubbleRef: React.RefObject<HTMLSpanElement | null>;
  isFallback: boolean;
  bubbleSize: number;
  bubbleWidth: number;
  bubbleHeight: number;
  handlers: {
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => void;
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
    onPointerLeave: () => void;
    onPointerCancel: () => void;
    onTouchStart: (e: React.TouchEvent<HTMLElement>) => void;
    onTouchMove: (e: React.TouchEvent<HTMLElement>) => void;
    onTouchEnd: () => void;
    onTouchCancel: () => void;
  };
}

/**
 * Tracks pointer & finger coordinates via `requestAnimationFrame` + spring lerp
 * directly onto a GPU-composited `translate3d` bubble element (zero React re-renders per frame).
 * Strictly clamps both axes so the refractive bubble never spills past bar edges.
 */
export function useLiquidPointerTracker(
  options: LiquidPointerTrackerOptions = {}
): LiquidPointerTrackerResult {
  const {
    batterySaver = false,
    extraDataSaver = false,
    disabled = false,
    bubbleSize = 92,
    bubbleWidth,
    bubbleHeight,
    smoothing = 0.24,
  } = options;
  const effectiveW = bubbleWidth ?? bubbleSize;
  const effectiveH = bubbleHeight ?? bubbleSize;
  const reducedMotion = usePrefersReducedMotion();
  const isFallback = shouldDisableLiquidGlass({
    batterySaver,
    extraDataSaver,
    reducedMotion,
    disabled,
  });

  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const bubbleRef = useRef<HTMLSpanElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const activeRef = useRef(false);
  const initializedRef = useRef(false);
  const currentRef = useRef<ClampedBubblePoint>({ x: 0, y: 0 });
  const targetRef = useRef<ClampedBubblePoint>({ x: 0, y: 0 });

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafRef.current);
    }
    rafRef.current = null;
  }, []);

  const applyTransform = useCallback(
    (x: number, y: number, visible: boolean, vx = 0) => {
      const bubble = bubbleRef.current;
      if (!bubble) return;
      const halfW = effectiveW / 2;
      const halfH = effectiveH / 2;
      const deform = visible ? computeElasticBubbleDeform(vx) : { scaleX: 0.82, scaleY: 0.82, stretch: 0 };
      bubble.style.transform = `translate3d(${(x - halfW).toFixed(2)}px, ${(y - halfH).toFixed(2)}px, 0) scaleX(${deform.scaleX.toFixed(4)}) scaleY(${deform.scaleY.toFixed(4)})`;
      bubble.style.opacity = visible ? '1' : '0';
    },
    [effectiveH, effectiveW]
  );

  const tick = useCallback(() => {
    const cur = currentRef.current;
    const tgt = targetRef.current;
    const stepX = stepSpringBubbleX(cur.x, tgt.x, smoothing);
    const stepY = stepSpringBubbleX(cur.y, tgt.y, smoothing);
    cur.x = stepX.nextX;
    cur.y = stepY.nextX;
    applyTransform(cur.x, cur.y, activeRef.current, stepX.vx);

    if (!stepX.settled || !stepY.settled) {
      rafRef.current = requestAnimationFrame(tick);
    } else {
      applyTransform(cur.x, cur.y, activeRef.current, 0);
      rafRef.current = null;
    }
  }, [applyTransform, smoothing]);

  const scheduleLoop = useCallback(() => {
    if (rafRef.current === null && typeof requestAnimationFrame === 'function') {
      rafRef.current = requestAnimationFrame(tick);
    }
  }, [tick]);

  const updateFromClientCoords = useCallback(
    (clientX: number, clientY: number) => {
      if (isFallback) return;
      const host = surfaceRef.current;
      if (!host) return;
      const rect = host.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const clampedX = clampBubbleCenterX(clientX - rect.left, rect.width, effectiveW, 5);
      const clampedY = clampBubbleCenterX(clientY - rect.top, rect.height, effectiveH, 5);
      targetRef.current = { x: clampedX, y: clampedY };

      if (!initializedRef.current) {
        currentRef.current = { x: clampedX, y: clampedY };
        initializedRef.current = true;
      }
      activeRef.current = true;
      applyTransform(currentRef.current.x, currentRef.current.y, true, 0);
      scheduleLoop();
    },
    [applyTransform, effectiveH, effectiveW, isFallback, scheduleLoop]
  );

  const hideBubble = useCallback(() => {
    activeRef.current = false;
    if (isFallback) return;
    applyTransform(currentRef.current.x, currentRef.current.y, false, 0);
    scheduleLoop();
  }, [applyTransform, isFallback, scheduleLoop]);

  useEffect(() => {
    if (isFallback) {
      activeRef.current = false;
      stopLoop();
      if (bubbleRef.current) {
        bubbleRef.current.style.opacity = '0';
      }
    }
    return () => {
      stopLoop();
    };
  }, [isFallback, stopLoop]);

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      updateFromClientCoords(e.clientX, e.clientY);
    },
    [updateFromClientCoords]
  );

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      updateFromClientCoords(e.clientX, e.clientY);
    },
    [updateFromClientCoords]
  );

  const onTouchStart = useCallback(
    (e: React.TouchEvent<HTMLElement>) => {
      const touch = e.touches?.[0];
      if (!touch) return;
      updateFromClientCoords(touch.clientX, touch.clientY);
    },
    [updateFromClientCoords]
  );

  const onTouchMove = useCallback(
    (e: React.TouchEvent<HTMLElement>) => {
      const touch = e.touches?.[0];
      if (!touch) return;
      updateFromClientCoords(touch.clientX, touch.clientY);
    },
    [updateFromClientCoords]
  );

  return {
    surfaceRef,
    bubbleRef,
    isFallback,
    bubbleSize,
    bubbleWidth: effectiveW,
    bubbleHeight: effectiveH,
    handlers: {
      onPointerMove,
      onPointerDown,
      onPointerLeave: hideBubble,
      onPointerCancel: hideBubble,
      onTouchStart,
      onTouchMove,
      onTouchEnd: hideBubble,
      onTouchCancel: hideBubble,
    },
  };
}

export interface LiquidGlassSurfaceProps extends React.HTMLAttributes<HTMLDivElement> {
  batterySaver?: boolean;
  extraDataSaver?: boolean;
  disabled?: boolean;
  /** Whether to render the moving transparent refractive bubble (defaults to true only for multi-slot nav docks) */
  showBubble?: boolean;
  bubbleSize?: number;
  /** Optional Active Pill Glide index (0-based) for multi-slot navigation bars */
  activeSlotIndex?: number | null;
  /** Total equal-width slots for Active Pill Glide */
  slotCount?: number;
  /** Called when the user slides their finger/pointer across slots and releases */
  onSelectSlotByDrag?: (slotIndex: number) => void;
  /** Extra Tailwind classes applied to the internal bubble/pill clipping layer */
  overlayClassName?: string;
}

/**
 * Reusable ReFourX v13 Liquid Glass container with GPU-composited transparent
 * refractive bubble. In multi-slot nav bar mode (`slotCount`), a single crystal-clear
 * pill-sized bubble rests over the active slot, glides fluidly with elastic spring physics
 * on pointer hover / finger drag, supports mobile drag-to-select on release, and springs
 * back to the active tab on leave. Automatically falls back to lightweight `.takt-glass`
 * when `batterySaver`, `extraDataSaver`, or `prefers-reduced-motion` is active.
 */
export const LiquidGlassSurface: React.FC<LiquidGlassSurfaceProps> = ({
  children,
  className = '',
  style,
  batterySaver = false,
  extraDataSaver = false,
  disabled = false,
  showBubble,
  bubbleSize = 96,
  activeSlotIndex = null,
  slotCount,
  onSelectSlotByDrag,
  overlayClassName = '',
  onPointerMove,
  onPointerDown,
  onPointerUp,
  onPointerLeave,
  onPointerCancel,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
  onTouchCancel,
  ...rest
}) => {
  const reducedMotion = usePrefersReducedMotion();
  const isFallback = shouldDisableLiquidGlass({
    batterySaver,
    extraDataSaver,
    reducedMotion,
    disabled,
  });

  const isSlotMode = Boolean(slotCount && slotCount > 0);
  const enableBubble = showBubble ?? isSlotMode;
  const tracker = useLiquidPointerTracker({
    batterySaver,
    extraDataSaver,
    disabled: disabled || isSlotMode || !enableBubble,
    bubbleSize,
  });

  // Dedicated docked-bar bubble spring state (used when `slotCount` is defined & `!isFallback`)
  const dockSurfaceRef = useRef<HTMLDivElement | null>(null);
  const dockBubbleRef = useRef<HTMLSpanElement | null>(null);
  const dockRafRef = useRef<number | null>(null);
  const dockCurrentXRef = useRef(0);
  const dockTargetXRef = useRef(0);
  const dockBubbleWRef = useRef(0);
  const dockInitializedRef = useRef(false);
  const dockTrackingRef = useRef(false);
  const dockPointerDownRef = useRef(false);
  const dockTouchActiveRef = useRef(false);
  const dockDragStartXRef = useRef(0);
  const dockDragStartYRef = useRef(0);
  const dockLastLocalXRef = useRef(0);
  const dockDragMovedRef = useRef(false);

  const activeSlotRef = useRef<number | null>(activeSlotIndex ?? null);
  activeSlotRef.current = activeSlotIndex ?? null;

  const slotCountNum = slotCount ?? 0;

  const stopDockLoop = useCallback(() => {
    if (dockRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(dockRafRef.current);
    }
    dockRafRef.current = null;
  }, []);

  const applyDockTransform = useCallback(
    (centerX: number, vx: number, visible: boolean) => {
      const bubble = dockBubbleRef.current;
      if (!bubble) return;
      const w = dockBubbleWRef.current;
      if (w > 0) {
        bubble.style.width = `${w.toFixed(1)}px`;
      }
      const deform = visible ? computeElasticBubbleDeform(vx) : { scaleX: 1, scaleY: 1, stretch: 0 };

      // When gliding over the elevated center Listen hero action (slot 2 of 5),
      // smoothly enlarge & lift the refractive glass bubble so it hugs the larger Listen button organically.
      let listenBoostScaleX = 1;
      let listenBoostScaleY = 1;
      let listenLiftY = 0;
      const host = dockSurfaceRef.current;
      if (visible && slotCountNum === 5 && host && w > 0) {
        const rectW = host.clientWidth || host.getBoundingClientRect().width;
        if (rectW > 0) {
          const centerTargetX = rectW * 0.5;
          const zoneRadius = Math.max(36, (rectW / 5) * 0.72);
          const dist = Math.abs(centerX - centerTargetX);
          if (dist < zoneRadius) {
            const proximity = 1 - dist / zoneRadius;
            const eased = proximity * proximity * (3 - 2 * proximity);
            listenBoostScaleX = 1;
            listenBoostScaleY = 1;
            listenLiftY = 0;
          }
        }
      }

      const finalScaleX = deform.scaleX * listenBoostScaleX;
      const finalScaleY = deform.scaleY * listenBoostScaleY;
      const translateX = centerX - w / 2;
      bubble.style.transform = `translate3d(${translateX.toFixed(2)}px, ${listenLiftY.toFixed(2)}px, 0) scaleX(${finalScaleX.toFixed(4)}) scaleY(${finalScaleY.toFixed(4)})`;
      bubble.style.opacity = visible ? '1' : '0';
    },
    [slotCountNum]
  );

  const measureDockRestTarget = useCallback((): {
    rectW: number;
    bubbleW: number;
    restX: number;
    hasActive: boolean;
  } | null => {
    const host = dockSurfaceRef.current;
    if (!host || slotCountNum <= 0) return null;
    const rect = host.getBoundingClientRect();
    if (rect.width <= 0) return null;
    const bubbleW = computeSlotBubbleWidth(rect.width, slotCountNum, 6, 5);
    dockBubbleWRef.current = bubbleW;
    const idx = activeSlotRef.current;
    const hasActive = typeof idx === 'number' && idx >= 0 && idx < slotCountNum;
    const rawRestX = hasActive
      ? computeSlotCenterX(idx, slotCountNum, rect.width, 6)
      : rect.width / 2;
    const restX = clampBubbleCenterX(rawRestX, rect.width, bubbleW, 5);
    return { rectW: rect.width, bubbleW, restX, hasActive };
  }, [slotCountNum]);

  const dockTick = useCallback(() => {
    const step = stepSpringBubbleX(dockCurrentXRef.current, dockTargetXRef.current, 0.24);
    dockCurrentXRef.current = step.nextX;
    const visible = dockTrackingRef.current || activeSlotRef.current !== null;
    applyDockTransform(step.nextX, step.vx, visible);

    if (!step.settled) {
      dockRafRef.current = requestAnimationFrame(dockTick);
    } else {
      applyDockTransform(step.nextX, 0, visible);
      dockRafRef.current = null;
    }
  }, [applyDockTransform]);

  const scheduleDockLoop = useCallback(() => {
    if (dockRafRef.current === null && typeof requestAnimationFrame === 'function') {
      dockRafRef.current = requestAnimationFrame(dockTick);
    }
  }, [dockTick]);

  // Synchronize docked bubble size & resting position on mount, resize, or active tab change
  useEffect(() => {
    if (!isSlotMode || isFallback) {
      stopDockLoop();
      return;
    }

    const syncToActiveSlot = (instant: boolean) => {
      const m = measureDockRestTarget();
      if (!m) return;
      if (dockTrackingRef.current) return;
      dockTargetXRef.current = m.restX;
      if (instant || !dockInitializedRef.current) {
        dockCurrentXRef.current = m.restX;
        dockInitializedRef.current = true;
        applyDockTransform(m.restX, 0, m.hasActive);
      } else {
        scheduleDockLoop();
      }
    };

    syncToActiveSlot(!dockInitializedRef.current);

    const host = dockSurfaceRef.current;
    let ro: ResizeObserver | null = null;
    if (host && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        const m = measureDockRestTarget();
        if (!m) return;
        if (!dockTrackingRef.current) {
          dockCurrentXRef.current = m.restX;
          dockTargetXRef.current = m.restX;
          applyDockTransform(m.restX, 0, m.hasActive);
        }
      });
      ro.observe(host);
    }

    return () => {
      ro?.disconnect();
    };
  }, [
    activeSlotIndex,
    applyDockTransform,
    isFallback,
    isSlotMode,
    measureDockRestTarget,
    scheduleDockLoop,
    stopDockLoop,
  ]);

  useEffect(() => {
    return () => {
      stopDockLoop();
    };
  }, [stopDockLoop]);

  const updateDockFromClientX = useCallback(
    (clientX: number): { localX: number; rectW: number } | null => {
      if (!isSlotMode || isFallback) return null;
      const host = dockSurfaceRef.current;
      if (!host || slotCountNum <= 0) return null;
      const rect = host.getBoundingClientRect();
      if (rect.width <= 0) return null;

      const bubbleW = computeSlotBubbleWidth(rect.width, slotCountNum, 6, 5);
      dockBubbleWRef.current = bubbleW;
      const localX = clientX - rect.left;
      const clampedX = clampBubbleCenterX(localX, rect.width, bubbleW, 5);

      if (!dockInitializedRef.current) {
        dockCurrentXRef.current = clampedX;
        dockInitializedRef.current = true;
      }
      dockTrackingRef.current = true;
      dockTargetXRef.current = clampedX;
      scheduleDockLoop();
      return { localX, rectW: rect.width };
    },
    [isFallback, isSlotMode, scheduleDockLoop, slotCountNum]
  );

  const springDockBackToActive = useCallback(() => {
    if (!isSlotMode || isFallback) return;
    dockTrackingRef.current = false;
    const m = measureDockRestTarget();
    if (!m) return;
    dockTargetXRef.current = m.restX;
    scheduleDockLoop();
  }, [isFallback, isSlotMode, measureDockRestTarget, scheduleDockLoop]);

  const activePill = computeActivePillGeometry(activeSlotIndex, slotCount);
  const hasPositionUtility = /\b(fixed|sticky|absolute|relative)\b/.test(className);
  const glassClass = isFallback ? 'takt-glass' : 'rfx-liquid-glass';

  const setCombinedRef = useCallback(
    (node: HTMLDivElement | null) => {
      dockSurfaceRef.current = node;
      (tracker.surfaceRef as React.MutableRefObject<HTMLDivElement | null>).current = node;
    },
    [tracker.surfaceRef]
  );

  return (
    <div
      ref={setCombinedRef}
      data-liquid-glass={isFallback ? 'fallback' : 'active'}
      className={`${hasPositionUtility ? '' : 'relative '}${glassClass} ${className}`.trim()}
      style={style}
      onPointerMove={(e) => {
        if (isSlotMode && !isFallback) {
          if (e.pointerType !== 'touch') {
            const hit = updateDockFromClientX(e.clientX);
            if (hit && dockPointerDownRef.current) {
              dockLastLocalXRef.current = hit.localX;
              if (Math.abs(hit.localX - dockDragStartXRef.current) > 28) {
                dockDragMovedRef.current = true;
              }
            }
          }
        } else if (e.pointerType !== 'touch') {
          tracker.handlers.onPointerMove(e);
        }
        onPointerMove?.(e);
      }}
      onPointerDown={(e) => {
        if (isSlotMode && !isFallback) {
          if (e.pointerType !== 'touch') {
            const hit = updateDockFromClientX(e.clientX);
            if (hit) {
              dockPointerDownRef.current = true;
              dockDragStartXRef.current = hit.localX;
              dockLastLocalXRef.current = hit.localX;
              dockDragMovedRef.current = false;
            }
          }
        } else if (e.pointerType !== 'touch') {
          tracker.handlers.onPointerDown(e);
        }
        onPointerDown?.(e);
      }}
      onPointerUp={(e) => {
        if (isSlotMode && !isFallback && e.pointerType !== 'touch') {
          if (dockPointerDownRef.current && dockDragMovedRef.current && onSelectSlotByDrag) {
            const host = dockSurfaceRef.current;
            const rect = host?.getBoundingClientRect();
            if (rect && rect.width > 0) {
              const slotIdx = resolveSlotIndexFromX(
                e.clientX - rect.left,
                rect.width,
                slotCountNum,
                6
              );
              if (slotIdx !== null) {
                if (e.cancelable) e.preventDefault();
                onSelectSlotByDrag(slotIdx);
              }
            }
          }
          dockPointerDownRef.current = false;
          dockDragMovedRef.current = false;
        }
        onPointerUp?.(e);
      }}
      onPointerLeave={(e) => {
        if (isSlotMode && !isFallback) {
          dockPointerDownRef.current = false;
          dockDragMovedRef.current = false;
          springDockBackToActive();
        } else {
          tracker.handlers.onPointerLeave();
        }
        onPointerLeave?.(e);
      }}
      onPointerCancel={(e) => {
        if (isSlotMode && !isFallback) {
          dockPointerDownRef.current = false;
          dockDragMovedRef.current = false;
          springDockBackToActive();
        } else {
          tracker.handlers.onPointerCancel();
        }
        onPointerCancel?.(e);
      }}
      onTouchStart={(e) => {
        if (isSlotMode && !isFallback) {
          const targetEl = e.target as HTMLElement | null;
          if (targetEl?.closest?.('[data-nav-center-action="true"]')) {
            dockTouchActiveRef.current = false;
            dockDragMovedRef.current = false;
          } else {
            const touch = e.touches?.[0];
            if (touch) {
              const hit = updateDockFromClientX(touch.clientX);
              if (hit) {
                dockTouchActiveRef.current = true;
                dockDragStartXRef.current = hit.localX;
                dockDragStartYRef.current = touch.clientY;
                dockLastLocalXRef.current = hit.localX;
                dockDragMovedRef.current = false;
              }
            }
          }
        } else {
          tracker.handlers.onTouchStart(e);
        }
        onTouchStart?.(e);
      }}
      onTouchMove={(e) => {
        if (isSlotMode && !isFallback) {
          if (dockTouchActiveRef.current) {
            const touch = e.touches?.[0];
            if (touch) {
              const hit = updateDockFromClientX(touch.clientX);
              if (hit) {
                dockLastLocalXRef.current = hit.localX;
                const dx = Math.abs(hit.localX - dockDragStartXRef.current);
                const dy = Math.abs(touch.clientY - dockDragStartYRef.current);
                if (dx > 28 && dx > dy * 1.5) {
                  dockDragMovedRef.current = true;
                }
              }
            }
          }
        } else {
          tracker.handlers.onTouchMove(e);
        }
        onTouchMove?.(e);
      }}
      onTouchEnd={(e) => {
        if (isSlotMode && !isFallback) {
          if (dockTouchActiveRef.current && dockDragMovedRef.current && onSelectSlotByDrag) {
            const host = dockSurfaceRef.current;
            const rect = host?.getBoundingClientRect();
            const changedTouch = e.changedTouches?.[0];
            if (rect && rect.width > 0) {
              const releaseX = changedTouch ? changedTouch.clientX - rect.left : dockLastLocalXRef.current;
              const slotIdx = resolveSlotIndexFromX(releaseX, rect.width, slotCountNum, 6);
              if (slotIdx !== null && !(slotCountNum === 5 && slotIdx === 2)) {
                if (e.cancelable) e.preventDefault();
                onSelectSlotByDrag(slotIdx);
              }
            }
          }
          dockTouchActiveRef.current = false;
          dockDragMovedRef.current = false;
          springDockBackToActive();
        } else {
          tracker.handlers.onTouchEnd();
        }
        onTouchEnd?.(e);
      }}
      onTouchCancel={(e) => {
        if (isSlotMode && !isFallback) {
          dockTouchActiveRef.current = false;
          dockDragMovedRef.current = false;
          springDockBackToActive();
        } else {
          tracker.handlers.onTouchCancel();
        }
        onTouchCancel?.(e);
      }}
      {...rest}
    >
      {/* Internal glass refraction layer (allows center Listen bubble magnification without hard clipping) */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 ${isSlotMode && slotCountNum === 5 ? 'overflow-visible' : 'overflow-hidden'} rounded-[inherit] z-0 ${overlayClassName}`.trim()}
      >
        {/* Static pill fallback only when Liquid Glass is disabled / reduced motion / power saver */}
        {isFallback && activePill && (
          <span
            className="pointer-events-none absolute inset-y-[5px] left-0 px-1 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none will-change-transform"
            style={{
              width: `${activePill.widthPct}%`,
              transform: `translate3d(${activePill.translateXPct}%, 0, 0)`,
            }}
          >
            <span className="rfx-liquid-pill block relative inset-0 w-full h-full !top-0 !bottom-0" />
          </span>
        )}

        {/* Unified refractive pill bubble for docked multi-slot navigation bar */}
        {!isFallback && isSlotMode && enableBubble && (
          <span
            ref={dockBubbleRef}
            className="rfx-liquid-bubble"
            style={{
              top: '5px',
              bottom: '5px',
              left: 0,
              width: `calc(${100 / slotCountNum}% - 6px)`,
              opacity: activeSlotIndex !== null ? 1 : 0,
            }}
          />
        )}

        {/* Free-floating refractive bubble only when explicitly enabled */}
        {!isFallback && !isSlotMode && enableBubble && (
          <span
            ref={tracker.bubbleRef}
            className="rfx-liquid-bubble"
            style={{
              width: `${tracker.bubbleWidth}px`,
              height: `${tracker.bubbleHeight}px`,
              opacity: 0,
            }}
          />
        )}
      </div>

      {children}
    </div>
  );
};
