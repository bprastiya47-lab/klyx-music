import React from 'react';

interface TaktBeatMarkProps {
  size?: number;
  className?: string;
  monochrome?: boolean;
}

/**
 * TAKT v4.1 Flagship Sonic Prism "T" Monogram:
 * Symmetrical precision audio emblem — crisp at 16px, iconic at 512px.
 */
export const TaktBeatMark: React.FC<TaktBeatMarkProps> = ({
  size = 26,
  className = '',
  monochrome = false,
}) => {
  const accentFill = monochrome ? 'currentColor' : 'var(--takt-accent, #B8E04A)';
  const subtleFill = monochrome ? 'currentColor' : 'var(--bone, #EDEBE3)';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {/* Top precision crossbar */}
      <rect x="4" y="4.5" width="24" height="5.2" rx="2.4" style={{ fill: accentFill }} />
      {/* Center acoustic stem */}
      <rect x="13.2" y="11.5" width="5.6" height="16" rx="2.4" style={{ fill: accentFill }} />
      {/* Symmetrical flanking sonic bars */}
      <rect
        x="6.4"
        y="13"
        width="3.8"
        height="9.2"
        rx="1.8"
        style={{ fill: subtleFill, opacity: monochrome ? 0.6 : 0.36 }}
      />
      <rect
        x="21.8"
        y="13"
        width="3.8"
        height="9.2"
        rx="1.8"
        style={{ fill: subtleFill, opacity: monochrome ? 0.6 : 0.36 }}
      />
      {/* Lower resonance dots */}
      <rect
        x="6.4"
        y="24"
        width="3.8"
        height="3.2"
        rx="1.6"
        style={{ fill: accentFill, opacity: monochrome ? 0.75 : 0.62 }}
      />
      <rect
        x="21.8"
        y="24"
        width="3.8"
        height="3.2"
        rx="1.6"
        style={{ fill: accentFill, opacity: monochrome ? 0.75 : 0.62 }}
      />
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
        className={`font-display font-bold uppercase tracking-[0.08em] text-[var(--bone,#EDEBE3)] leading-none whitespace-nowrap ${wordmarkClass}`}
      >
        TAKT
      </span>
    </div>
  );
};
