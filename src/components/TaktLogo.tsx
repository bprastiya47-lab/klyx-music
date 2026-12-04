import React from 'react';

interface TaktBeatMarkProps {
  size?: number;
  className?: string;
  monochrome?: boolean;
}

/**
 * TAKT v5.3 Monochrome Geometric Hi-Fi Monogram:
 * Pure architectural #FFFFFF symmetry — crisp at 16px, timeless at 512px.
 */
export const TaktBeatMark: React.FC<TaktBeatMarkProps> = ({
  size = 26,
  className = '',
}) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 text-white ${className}`}
    >
      {/* Precision top acoustic bar */}
      <rect x="3.5" y="4.5" width="25" height="4.8" rx="1.4" fill="currentColor" />
      {/* Center monolithic stem */}
      <rect x="13.4" y="11.5" width="5.2" height="16" rx="1.4" fill="currentColor" />
      {/* Symmetrical flanking harmonic columns */}
      <rect x="6.5" y="12.5" width="3.6" height="9.5" rx="1.2" fill="currentColor" fillOpacity="0.48" />
      <rect x="21.9" y="12.5" width="3.6" height="9.5" rx="1.2" fill="currentColor" fillOpacity="0.48" />
      {/* Base precision anchor points */}
      <rect x="6.5" y="24.2" width="3.6" height="3.3" rx="1.1" fill="currentColor" fillOpacity="0.82" />
      <rect x="21.9" y="24.2" width="3.6" height="3.3" rx="1.1" fill="currentColor" fillOpacity="0.82" />
    </svg>
  );
};

interface TaktLogoProps {
  compact?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export const TaktLogo: React.FC<TaktLogoProps> = ({ compact = false, size }) => {
  const resolvedSize = size ?? (compact ? 'sm' : 'md');
  const markSize = resolvedSize === 'lg' ? 40 : resolvedSize === 'md' ? 28 : 22;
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
        className={`font-display font-bold uppercase tracking-[0.12em] text-white leading-none whitespace-nowrap ${wordmarkClass}`}
      >
        TAKT
      </span>
    </div>
  );
};
