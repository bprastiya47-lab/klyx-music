import React from 'react';
import { KLYX_ACCENT_HEX, KLYX_WHITE_HEX } from './KlyxLogo';

export type XKilatLoaderVariant = 'fullscreen' | 'overlay' | 'inline' | 'mini';

export interface XKilatLoaderProps {
  variant?: XKilatLoaderVariant;
  label?: string;
  size?: number;
  className?: string;
}

const DEFAULT_SIZES: Record<XKilatLoaderVariant, number> = {
  fullscreen: 44,
  overlay: 36,
  inline: 28,
  mini: 16,
};

/**
 * Universal GPU-accelerated KLYX "X Kilat" Loader:
 * Two-tone KLYX X glyph (#B8F21D + #FFFFFF) with high-velocity diagonal light sweep
 * (`x-kilat-sweep`) and subtle scale pulse (0.94 -> 1.04), using transform/opacity only.
 */
export const XKilatLoader: React.FC<XKilatLoaderProps> = ({
  variant = 'inline',
  label,
  size,
  className = '',
}) => {
  const height = size ?? DEFAULT_SIZES[variant];
  const width = Math.max(12, Math.round((height / 48) * 52));

  const glyph = (
    <span
      className="relative inline-flex items-center justify-center overflow-hidden x-kilat-pulse shrink-0"
      style={{ width, height }}
      aria-hidden="true"
    >
      <svg
        width={width}
        height={height}
        viewBox="0 0 52 48"
        fill="none"
        className="block shrink-0"
      >
        <polygon points="4,40 14.5,40 48,8 37.5,8" fill={KLYX_WHITE_HEX} />
        <polygon points="4,8 14.5,8 48,40 37.5,40" fill={KLYX_ACCENT_HEX} />
      </svg>
      {/* High-velocity diagonal light sweep (GPU transform only) */}
      <span
        className="pointer-events-none absolute inset-y-[-30%] w-[55%] x-kilat-sweep"
        style={{
          background:
            'linear-gradient(105deg, transparent 0%, rgba(255,255,255,0.75) 50%, transparent 100%)',
        }}
      />
    </span>
  );

  if (variant === 'mini') {
    return (
      <span
        role="status"
        aria-label={label || 'Memuat'}
        className={`inline-flex items-center justify-center gap-1.5 shrink-0 ${className}`}
      >
        {glyph}
        {label ? <span className="text-[11px] font-medium text-white/80">{label}</span> : null}
      </span>
    );
  }

  if (variant === 'fullscreen') {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-label={label || 'Memuat ReFourX'}
        className={`fixed inset-0 z-[110] bg-[#060606] text-white flex flex-col items-center justify-center gap-3.5 select-none ${className}`}
      >
        {glyph}
        {label ? <p className="text-xs font-mono text-white/60 tracking-wide">{label}</p> : null}
      </div>
    );
  }

  if (variant === 'overlay') {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-label={label || 'Memuat'}
        className={`absolute inset-0 z-20 bg-[#060606]/70 backdrop-blur-md flex flex-col items-center justify-center gap-3 select-none ${className}`}
      >
        {glyph}
        {label ? <p className="text-xs font-mono text-white/70">{label}</p> : null}
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label || 'Memuat'}
      className={`w-full py-10 flex flex-col items-center justify-center gap-2.5 select-none ${className}`}
    >
      {glyph}
      {label ? <p className="text-xs font-mono text-white/55">{label}</p> : null}
    </div>
  );
};
