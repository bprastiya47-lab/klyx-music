import React from 'react';

interface TaktBeatMarkProps {
  size?: number;
  className?: string;
  monochrome?: boolean;
}

/**
 * TAKT v4 Spectrum-T Mark:
 * Letter "T" constructed from precision spectrum & beat bars (takt = beat/measure).
 * Legible down to 16px and in pure monochrome.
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
      <rect x="4" y="5" width="6.5" height="4" rx="1.5" style={{ fill: accentFill }} />
      <rect x="12.75" y="4" width="6.5" height="5" rx="1.5" style={{ fill: accentFill }} />
      <rect x="21.5" y="5" width="6.5" height="4" rx="1.5" style={{ fill: accentFill }} />
      <rect x="13.25" y="11" width="5.5" height="17" rx="1.8" style={{ fill: accentFill }} />
      <rect
        x="6.5"
        y="13"
        width="4"
        height="9"
        rx="1.4"
        style={{ fill: subtleFill, opacity: monochrome ? 0.55 : 0.34 }}
      />
      <rect
        x="21.5"
        y="15"
        width="4"
        height="7"
        rx="1.4"
        style={{ fill: subtleFill, opacity: monochrome ? 0.55 : 0.34 }}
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
        className={`font-display font-bold uppercase tracking-[0.06em] text-[var(--bone,#EDEBE3)] leading-none whitespace-nowrap ${wordmarkClass}`}
      >
        TAKT
      </span>
    </div>
  );
};
