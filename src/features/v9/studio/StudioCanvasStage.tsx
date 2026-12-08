import React, { memo, useEffect, useRef } from 'react';
import {
  configureSharpStudioCanvas,
  resolveSharpStudioBuffer,
  StudioResourceLifecycleGuard,
  type StudioUnifiedAspect,
} from './studioUltraHdEngine';

export interface StudioCanvasStageProps {
  aspect: StudioUnifiedAspect;
  /** Unique key representing the active preset/template so preset switches trigger immediate first-frame draw. */
  presetKey: string;
  /** Whether the continuous RAF animation loop should run. */
  isAnimating: boolean;
  /** External ref so parent controls/exporters can read the live canvas without React re-renders. */
  canvasRef?: React.RefObject<HTMLCanvasElement | null>;
  /** Pure imperative draw callback called inside RAF and synchronously on aspect/preset change. */
  onDrawFrame: (
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    timeMs: number
  ) => void;
  className?: string;
  ariaLabel?: string;
}

/**
 * Memoized, RAF-isolated KLYX Studio Canvas Stage (Anti-Keder Rule #2 + Feature 26):
 * - Decouples the `requestAnimationFrame` loop completely from React state updates via `useRef`.
 * - Uses `ResizeObserver` to keep locked crisp HD preview buffers (`720x1280`, `1080x1080`, `1280x720`).
 * - Executes a synchronous immediate first-frame draw whenever `aspect` or `presetKey` changes
 *   so there is zero black-screen flicker.
 * - Cleans up RAF IDs, WebGL contexts, and canvas buffers on unmount to prevent memory leaks.
 */
export const StudioCanvasStage: React.FC<StudioCanvasStageProps> = memo(
  ({
    aspect,
    presetKey,
    isAnimating,
    canvasRef: externalCanvasRef,
    onDrawFrame,
    className = '',
    ariaLabel = 'Pratinjau ReFourX Studio Ultra-HD',
  }) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const internalCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const drawFnRef = useRef(onDrawFrame);
    const guardRef = useRef<StudioResourceLifecycleGuard | null>(null);
    const sizeRef = useRef<{ width: number; height: number } | null>(null);

    drawFnRef.current = onDrawFrame;

    const getCanvas = () => externalCanvasRef?.current ?? internalCanvasRef.current;

    // ResizeObserver + immediate synchronous first-frame draw on aspect/preset change
    useEffect(() => {
      const container = containerRef.current;
      const canvas = getCanvas();
      if (!canvas) return;
      if (!guardRef.current) {
        guardRef.current = new StudioResourceLifecycleGuard();
      }
      const guard = guardRef.current;
      guard.trackCanvas(canvas);

      const syncAndDrawNow = (measured?: { width: number; height: number } | null) => {
        const dims = resolveSharpStudioBuffer(aspect, 'preview', measured ?? sizeRef.current);
        const ctx = configureSharpStudioCanvas(canvas, dims.width, dims.height);
        if (!ctx) return;
        drawFnRef.current(ctx, dims.width, dims.height, performance.now());
      };

      // Immediate synchronous first-frame draw (zero black flash)
      syncAndDrawNow();

      let observer: ResizeObserver | null = null;
      if (container && typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver((entries) => {
          const rect = entries[0]?.contentRect;
          if (!rect || rect.width <= 0 || rect.height <= 0) return;
          sizeRef.current = { width: Math.round(rect.width), height: Math.round(rect.height) };
          syncAndDrawNow(sizeRef.current);
        });
        observer.observe(container);
      }

      return () => {
        observer?.disconnect();
        // Preserve primary canvas during preset switch; full zeroing happens on unmount
        guard.release({ preservePrimaryCanvas: canvas });
      };
    }, [aspect, presetKey, externalCanvasRef]);

    // Isolated RAF loop (zero React setState inside loop)
    useEffect(() => {
      const canvas = getCanvas();
      if (!canvas || !isAnimating) return;
      if (!guardRef.current) {
        guardRef.current = new StudioResourceLifecycleGuard();
      }
      const guard = guardRef.current;
      let alive = true;
      let rafId = 0;

      const dims = resolveSharpStudioBuffer(aspect, 'preview', sizeRef.current);
      const ctx = configureSharpStudioCanvas(canvas, dims.width, dims.height);
      if (!ctx) return;

      const loop = (nowMs: number) => {
        if (!alive) return;
        drawFnRef.current(ctx, canvas.width || dims.width, canvas.height || dims.height, nowMs);
        rafId = guard.trackRaf(window.requestAnimationFrame(loop));
      };

      rafId = guard.trackRaf(window.requestAnimationFrame(loop));

      return () => {
        alive = false;
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          guard.untrackRaf(rafId);
        }
      };
    }, [aspect, presetKey, isAnimating, externalCanvasRef]);

    // Strict unmount GPU/Canvas cleanup (Zero Memory Leak)
    useEffect(() => {
      return () => {
        guardRef.current?.release();
        guardRef.current = null;
      };
    }, []);

    const aspectClass =
      aspect === '16:9'
        ? 'aspect-video'
        : aspect === '1:1'
          ? 'aspect-square'
          : 'aspect-[9/16]';

    return (
      <div
        ref={containerRef}
        className={`relative overflow-hidden bg-[#060907] ${aspectClass} ${className}`}
      >
        <canvas
          ref={(el) => {
            internalCanvasRef.current = el;
            if (externalCanvasRef) {
              (externalCanvasRef as React.MutableRefObject<HTMLCanvasElement | null>).current = el;
            }
          }}
          aria-label={ariaLabel}
          className="block w-full h-full object-contain"
        />
      </div>
    );
  }
);

StudioCanvasStage.displayName = 'StudioCanvasStage';
