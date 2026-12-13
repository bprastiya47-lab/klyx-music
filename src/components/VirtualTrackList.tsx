import React, { useEffect, useMemo, useRef, useState } from 'react';

export interface VirtualWindowInput {
  totalCount: number;
  itemHeight: number;
  scrollTop: number;
  viewportHeight: number;
  overscan?: number;
}

export interface VirtualWindowRange {
  startIndex: number;
  endIndex: number;
  offsetTop: number;
  offsetBottom: number;
  totalHeight: number;
  visibleCount: number;
}

/**
 * Pure O(1) windowing calculation for 5,000+ track lists at 60fps.
 * Computes exact rendered slice [startIndex, endIndex) and top/bottom padding.
 */
export function computeVirtualWindow(input: VirtualWindowInput): VirtualWindowRange {
  const totalCount = Math.max(0, Math.floor(input.totalCount));
  const itemHeight = Math.max(1, input.itemHeight);
  const overscan = Math.max(0, Math.floor(input.overscan ?? 6));
  const viewportHeight = Math.max(itemHeight, input.viewportHeight || 640);
  const totalHeight = totalCount * itemHeight;

  if (totalCount === 0) {
    return {
      startIndex: 0,
      endIndex: 0,
      offsetTop: 0,
      offsetBottom: 0,
      totalHeight: 0,
      visibleCount: 0,
    };
  }

  const clampedScrollTop = Math.max(0, Math.min(input.scrollTop, Math.max(0, totalHeight - viewportHeight)));
  const rawStart = Math.floor(clampedScrollTop / itemHeight);
  const rawVisible = Math.ceil(viewportHeight / itemHeight);

  const startIndex = Math.max(0, rawStart - overscan);
  const endIndex = Math.min(totalCount, rawStart + rawVisible + overscan);
  const offsetTop = startIndex * itemHeight;
  const renderedHeight = (endIndex - startIndex) * itemHeight;
  const offsetBottom = Math.max(0, totalHeight - offsetTop - renderedHeight);

  return {
    startIndex,
    endIndex,
    offsetTop,
    offsetBottom,
    totalHeight,
    visibleCount: endIndex - startIndex,
  };
}

export interface VirtualTrackListProps<T> {
  items: readonly T[];
  /** Fixed row height in pixels (excluding gap). */
  itemHeight?: number;
  /** Vertical spacing between rows in pixels. */
  gap?: number;
  /** Extra rows rendered above and below viewport to prevent blank flashes while fast-scrolling. */
  overscan?: number;
  /** Lists smaller than this threshold render directly without spacer overhead. */
  virtualizeThreshold?: number;
  /** Optional dedicated scrollable parent ref (e.g. QueueDrawer body); defaults to window scroll. */
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
  getKey: (item: T, index: number) => string;
  renderItem: (item: T, index: number) => React.ReactNode;
  className?: string;
  ariaLabel?: string;
}

/**
 * Lightweight zero-dependency virtualized track list supporting 5,000+ rows at 60fps
 * with strict fixed row height (CLS = 0) and passive rAF-throttled scroll tracking.
 */
export function VirtualTrackList<T>({
  items,
  itemHeight = 72,
  gap = 8,
  overscan = 6,
  virtualizeThreshold = 40,
  scrollContainerRef,
  getKey,
  renderItem,
  className = '',
  ariaLabel,
}: VirtualTrackListProps<T>): React.ReactElement {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stride = Math.max(24, itemHeight + gap);
  const shouldVirtualize = items.length >= virtualizeThreshold;

  const [metrics, setMetrics] = useState<{ scrollTop: number; viewportHeight: number }>({
    scrollTop: 0,
    viewportHeight: 720,
  });

  useEffect(() => {
    if (!shouldVirtualize || typeof window === 'undefined') return;

    let rafId = 0;

    const measure = () => {
      rafId = 0;
      const scrollEl = scrollContainerRef?.current ?? null;
      const listEl = containerRef.current;
      if (!listEl) return;

      if (scrollEl) {
        const listRect = listEl.getBoundingClientRect();
        const scrollRect = scrollEl.getBoundingClientRect();
        const relativeTop = Math.max(0, scrollRect.top - listRect.top);
        setMetrics((prev) =>
          prev.scrollTop === relativeTop && prev.viewportHeight === scrollEl.clientHeight
            ? prev
            : { scrollTop: relativeTop, viewportHeight: scrollEl.clientHeight || 640 }
        );
      } else {
        const rect = listEl.getBoundingClientRect();
        const relativeTop = Math.max(0, -rect.top);
        const vh = window.innerHeight || 720;
        setMetrics((prev) =>
          prev.scrollTop === relativeTop && prev.viewportHeight === vh
            ? prev
            : { scrollTop: relativeTop, viewportHeight: vh }
        );
      }
    };

    const scheduleMeasure = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(measure);
    };

    measure();

    const target: HTMLElement | Window = scrollContainerRef?.current ?? window;
    target.addEventListener('scroll', scheduleMeasure, { passive: true });
    window.addEventListener('resize', scheduleMeasure, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && scrollContainerRef?.current) {
      ro = new ResizeObserver(scheduleMeasure);
      ro.observe(scrollContainerRef.current);
    }

    return () => {
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      target.removeEventListener('scroll', scheduleMeasure);
      window.removeEventListener('resize', scheduleMeasure);
      ro?.disconnect();
    };
  }, [shouldVirtualize, scrollContainerRef, items.length]);

  const range = useMemo(
    () =>
      shouldVirtualize
        ? computeVirtualWindow({
            totalCount: items.length,
            itemHeight: stride,
            scrollTop: metrics.scrollTop,
            viewportHeight: metrics.viewportHeight,
            overscan,
          })
        : {
            startIndex: 0,
            endIndex: items.length,
            offsetTop: 0,
            offsetBottom: 0,
            totalHeight: items.length * stride,
            visibleCount: items.length,
          },
    [shouldVirtualize, items.length, stride, metrics.scrollTop, metrics.viewportHeight, overscan]
  );

  const slotStyle: React.CSSProperties = {
    height: `${itemHeight}px`,
    minHeight: `${itemHeight}px`,
    overflow: 'hidden',
    boxSizing: 'border-box',
    flexShrink: 0,
  };

  if (!shouldVirtualize) {
    return (
      <div
        ref={containerRef}
        role={ariaLabel ? 'list' : undefined}
        aria-label={ariaLabel}
        className={className}
        style={{ display: 'flex', flexDirection: 'column', gap: `${gap}px` }}
      >
        {items.map((item, idx) => (
          <div key={getKey(item, idx)} data-virtual-slot="true" style={slotStyle}>
            {renderItem(item, idx)}
          </div>
        ))}
      </div>
    );
  }

  const visibleSlice = items.slice(range.startIndex, range.endIndex);

  return (
    <div
      ref={containerRef}
      role={ariaLabel ? 'list' : undefined}
      aria-label={ariaLabel}
      data-virtualized="true"
      data-total-count={items.length}
      className={className}
      style={{
        position: 'relative',
        height: `${Math.max(0, range.totalHeight - gap)}px`,
        contain: 'layout style',
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          transform: `translate3d(0, ${range.offsetTop}px, 0)`,
          willChange: 'transform',
          display: 'flex',
          flexDirection: 'column',
          gap: `${gap}px`,
        }}
      >
        {visibleSlice.map((item, localIdx) => {
          const globalIdx = range.startIndex + localIdx;
          return (
            <div key={getKey(item, globalIdx)} data-virtual-slot="true" style={slotStyle}>
              {renderItem(item, globalIdx)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
