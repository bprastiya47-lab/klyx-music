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
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  return reduced;
}

export interface LiquidPointerTrackerOptions extends LiquidGlassGuardOptions {
  bubbleSize?: number;
  smoothing?: number;
}

export interface LiquidPointerTrackerResult {
  surfaceRef: React.RefObject<HTMLDivElement | null>;
  bubbleRef: React.RefObject<HTMLSpanElement | null>;
  isFallback: boolean;
  bubbleSize: number;
  handlers: {
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => void;
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
    onPointerLeave: () => void;
    onPointerCancel: () => void;
    onTouchMove: (e: React.TouchEvent<HTMLElement>) => void;
    onTouchEnd: () => void;
    onTouchCancel: () => void;
  };
}

/**
 * Tracks pointer & finger coordinates via `requestAnimationFrame` + spring lerp
 * directly onto a GPU-composited `translate3d` bubble element (zero React re-renders per frame).
 */
export function useLiquidPointerTracker(
  options: LiquidPointerTrackerOptions = {}
): LiquidPointerTrackerResult {
  const {
    batterySaver = false,
    extraDataSaver = false,
    disabled = false,
    bubbleSize = 92,
    smoothing = 0.22,
  } = options;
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
    (x: number, y: number, visible: boolean) => {
      const bubble = bubbleRef.current;
      if (!bubble) return;
      const half = bubbleSize / 2;
      bubble.style.transform = `translate3d(${(x - half).toFixed(2)}px, ${(y - half).toFixed(2)}px, 0) scale(${visible ? 1 : 0.72})`;
      bubble.style.opacity = visible ? '1' : '0';
    },
    [bubbleSize]
  );

  const tick = useCallback(() => {
    const cur = currentRef.current;
    const tgt = targetRef.current;
    const dx = tgt.x - cur.x;
    const dy = tgt.y - cur.y;
    cur.x += dx * smoothing;
    cur.y += dy * smoothing;
    applyTransform(cur.x, cur.y, activeRef.current);

    if (activeRef.current || Math.abs(dx) > 0.35 || Math.abs(dy) > 0.35) {
      rafRef.current = requestAnimationFrame(tick);
    } else {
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

      const clamped = clampBubbleCoords(
        clientX - rect.left,
        clientY - rect.top,
        rect.width,
        rect.height,
        6
      );
      targetRef.current = clamped;
      if (!initializedRef.current) {
        currentRef.current = { ...clamped };
        initializedRef.current = true;
      }
      activeRef.current = true;
      scheduleLoop();
    },
    [isFallback, scheduleLoop]
  );

  const hideBubble = useCallback(() => {
    activeRef.current = false;
    if (isFallback) return;
    applyTransform(currentRef.current.x, currentRef.current.y, false);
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
    handlers: {
      onPointerMove,
      onPointerDown,
      onPointerLeave: hideBubble,
      onPointerCancel: hideBubble,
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
  bubbleSize?: number;
  /** Optional Active Pill Glide index (0-based) for multi-slot navigation bars */
  activeSlotIndex?: number | null;
  /** Total equal-width slots for Active Pill Glide */
  slotCount?: number;
  /** Extra Tailwind classes applied to the internal bubble/pill clipping layer */
  overlayClassName?: string;
}

/**
 * Reusable ReFourX v13 Liquid Glass container with GPU-composited transparent
 * pointer/finger bubble & optional Active Pill Glide. Automatically falls back
 * to lightweight `.takt-glass` when `batterySaver`, `extraDataSaver`, or
 * `prefers-reduced-motion` is active.
 */
export const LiquidGlassSurface: React.FC<LiquidGlassSurfaceProps> = ({
  children,
  className = '',
  style,
  batterySaver = false,
  extraDataSaver = false,
  disabled = false,
  bubbleSize = 96,
  activeSlotIndex = null,
  slotCount,
  overlayClassName = '',
  onPointerMove,
  onPointerDown,
  onPointerLeave,
  onPointerCancel,
  onTouchMove,
  onTouchEnd,
  onTouchCancel,
  ...rest
}) => {
  const tracker = useLiquidPointerTracker({
    batterySaver,
    extraDataSaver,
    disabled,
    bubbleSize,
  });

  const activePill = computeActivePillGeometry(activeSlotIndex, slotCount);
  const hasPositionUtility = /\b(fixed|sticky|absolute|relative)\b/.test(className);
  const glassClass = tracker.isFallback ? 'takt-glass' : 'rfx-liquid-glass';

  return (
    <div
      ref={tracker.surfaceRef}
      data-liquid-glass={tracker.isFallback ? 'fallback' : 'active'}
      className={`${hasPositionUtility ? '' : 'relative '}${glassClass} ${className}`.trim()}
      style={style}
      onPointerMove={(e) => {
        tracker.handlers.onPointerMove(e);
        onPointerMove?.(e);
      }}
      onPointerDown={(e) => {
        tracker.handlers.onPointerDown(e);
        onPointerDown?.(e);
      }}
      onPointerLeave={(e) => {
        tracker.handlers.onPointerLeave();
        onPointerLeave?.(e);
      }}
      onPointerCancel={(e) => {
        tracker.handlers.onPointerCancel();
        onPointerCancel?.(e);
      }}
      onTouchMove={(e) => {
        tracker.handlers.onTouchMove(e);
        onTouchMove?.(e);
      }}
      onTouchEnd={(e) => {
        tracker.handlers.onTouchEnd();
        onTouchEnd?.(e);
      }}
      onTouchCancel={(e) => {
        tracker.handlers.onTouchCancel();
        onTouchCancel?.(e);
      }}
      {...rest}
    >
      {/* Internal overflow-clipped glass refraction layer (does not clip elevated children) */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] z-0 ${overlayClassName}`.trim()}
      >
        {activePill && (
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
        {!tracker.isFallback && (
          <span
            ref={tracker.bubbleRef}
            className="rfx-liquid-bubble"
            style={{
              width: `${tracker.bubbleSize}px`,
              height: `${tracker.bubbleSize}px`,
              opacity: 0,
            }}
          />
        )}
      </div>

      {children}
    </div>
  );
};
