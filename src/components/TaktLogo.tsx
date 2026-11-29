import React from 'react';

interface TaktBeatMarkProps {
  size?: number;
  className?: string;
}

/**
 * TAKT "The Beat Mark":
 * Three precision vertical capsule bars — no enclosing box, no border, no glow.
 * - Left bar: short vertical capsule (Ivory White #F4F4F5)
 * - Center bar: tall capsule tilted 12deg like a precision metronome needle (Warm Champagne #E5B980)
 * - Right bar: medium vertical capsule (Ivory White #F4F4F5)
 */
export const TaktBeatMark: React.FC<TaktBeatMarkProps> = ({ size = 28, className = '' }) => {
  return (
    <svg
      width={size}
      height={Math.round((size * 32) / 34)}
      viewBox="0 0 34 32"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {/* Left short capsule bar */}
      <rect x="3.5" y="16" width="4.4" height="12" rx="2.2" fill="#F4F4F5" />

      {/* Center tall metronome needle bar tilted 12 degrees */}
      <rect
        x="14.6"
        y="4"
        width="4.4"
        height="24"
        rx="2.2"
        fill="#E5B980"
        transform="rotate(12 16.8 16)"
      />

      {/* Right medium capsule bar */}
      <rect x="25" y="10" width="4.4" height="18" rx="2.2" fill="#F4F4F5" />
    </svg>
  );
};

interface TaktLogoProps {
  compact?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export const TaktLogo: React.FC<TaktLogoProps> = ({ compact = false, size }) => {
  const resolvedSize = size ?? (compact ? 'sm' : 'md');
  const markSize = resolvedSize === 'lg' ? 40 : resolvedSize === 'md' ? 28 : 25;
  const wordmarkClass =
    resolvedSize === 'lg'
      ? 'text-[42px] sm:text-[46px]'
      : resolvedSize === 'md'
        ? 'text-[21px]'
        : 'text-[19px] sm:text-[20px]';

  return (
    <div className="inline-flex items-center gap-2.5 shrink-0 select-none">
      <TaktBeatMark size={markSize} />
      <span
        className={`font-sans font-extrabold uppercase tracking-[-0.04em] text-[#F4F4F5] leading-none whitespace-nowrap ${wordmarkClass}`}
      >
        TAKT
      </span>
    </div>
  );
};
