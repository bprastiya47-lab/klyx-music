import React from 'react';

interface TaktBeatMarkProps {
  size?: number;
  className?: string;
}

/**
 * TAKT "The Beat Mark":
 * Three precision vertical machined bars — no enclosing box, no glow.
 * - Left bar: short vertical bar (Off-White #F4F3EF)
 * - Center bar: tall metronome needle tilted 12deg (Signal Vermilion #FF4D2D)
 * - Right bar: medium vertical bar (Off-White #F4F3EF)
 */
export const TaktBeatMark: React.FC<TaktBeatMarkProps> = ({ size = 26, className = '' }) => {
  return (
    <svg
      width={size}
      height={Math.round((size * 32) / 34)}
      viewBox="0 0 34 32"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <rect x="3.5" y="16" width="4" height="12" rx="1.5" fill="#FFFFFF" />
      <rect
        x="14.8"
        y="4"
        width="4"
        height="24"
        rx="1.5"
        style={{ fill: 'var(--takt-accent, #C6F432)' }}
        transform="rotate(12 16.8 16)"
      />
      <rect x="25.2" y="10" width="4" height="18" rx="1.5" fill="#FFFFFF" />
    </svg>
  );
};

interface TaktLogoProps {
  compact?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export const TaktLogo: React.FC<TaktLogoProps> = ({ compact = false, size }) => {
  const resolvedSize = size ?? (compact ? 'sm' : 'md');
  const markSize = resolvedSize === 'lg' ? 38 : resolvedSize === 'md' ? 26 : 22;
  const wordmarkClass =
    resolvedSize === 'lg'
      ? 'text-[40px] sm:text-[44px]'
      : resolvedSize === 'md'
        ? 'text-[19px]'
        : 'text-[17px] sm:text-[18px]';

  return (
    <div className="inline-flex items-center gap-2.5 shrink-0 select-none">
      <TaktBeatMark size={markSize} />
      <span
        className={`font-display font-bold uppercase tracking-[0.06em] text-white leading-none whitespace-nowrap ${wordmarkClass}`}
      >
        TAKT
      </span>
    </div>
  );
};
