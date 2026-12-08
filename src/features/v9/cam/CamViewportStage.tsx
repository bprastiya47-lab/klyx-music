import React, { memo, useEffect, useRef } from 'react';
import { CAM_PRO_1080P_DIMENSIONS, disposeKlyxCamSession } from './klyxCamProEngine';

export interface CamViewportStageProps {
  aspect: '9:16' | '16:9' | '1:1';
  active: boolean;
  canvasRef?: React.RefObject<HTMLCanvasElement | null>;
  onRenderFrame: (
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    nowMs: number
  ) => void;
  className?: string;
}

/**
 * React.memo RAF-isolated camera viewport stage for KLYX Cam Pro (Anti-Keder Rule #2):
 * Keeps 1080p HD rendering completely out of React state cycles and zeroes canvas buffers on unmount.
 */
export const CamViewportStage: React.FC<CamViewportStageProps> = memo(
  ({ aspect, active, canvasRef: externalRef, onRenderFrame, className = '' }) => {
    const internalRef = useRef<HTMLCanvasElement | null>(null);
    const drawRef = useRef(onRenderFrame);
    drawRef.current = onRenderFrame;

    const getCanvas = () => externalRef?.current ?? internalRef.current;

    useEffect(() => {
      const canvas = getCanvas();
      if (!canvas || !active) return;
      const dims = CAM_PRO_1080P_DIMENSIONS[aspect];
      if (canvas.width !== dims.width) canvas.width = dims.width;
      if (canvas.height !== dims.height) canvas.height = dims.height;

      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      let alive = true;
      let rafId = 0;

      const tick = (nowMs: number) => {
        if (!alive) return;
        drawRef.current(ctx, dims.width, dims.height, nowMs);
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);

      return () => {
        alive = false;
        if (rafId) window.cancelAnimationFrame(rafId);
      };
    }, [aspect, active, externalRef]);

    useEffect(() => {
      return () => {
        disposeKlyxCamSession({ canvas: getCanvas() });
      };
    }, []);

    return (
      <canvas
        ref={(el) => {
          internalRef.current = el;
          if (externalRef) {
            (externalRef as React.MutableRefObject<HTMLCanvasElement | null>).current = el;
          }
        }}
        aria-label="ReFourX Cam Pro 1080p HD Viewfinder"
        className={`block w-full h-full object-cover ${className}`}
      />
    );
  }
);

CamViewportStage.displayName = 'CamViewportStage';
