import React from 'react';
import { ReFourXMark } from './KlyxLogo';

export type XKilatLoaderVariant = 'fullscreen' | 'overlay' | 'inline' | 'mini';

export interface XKilatLoaderProps {
  variant?: XKilatLoaderVariant;
  label?: string;
  size?: number;
  className?: string;
}

const DEFAULT_SIZES: Record<XKilatLoaderVariant, number> = {
  fullscreen: 52,
  overlay: 40,
  inline: 32,
  mini: 18,
};

/**
 * Universal GPU-accelerated ReFourX Sculptural Folded-Ribbon X Loader:
 * Uses the canonical ReFourXMark (without tile) paired with a high-velocity diagonal light sweep
 * (`x-kilat-sweep`) and subtle scale pulse over matte obsidian (#0B0F0C).
 */
export const XKilatLoader: React.FC<XKilatLoaderProps> = ({
  variant = 'inline',
  label,
  size,
  className = '',
}) => {
  const emblemSize = Math.max(14, size ?? DEFAULT_SIZES[variant]);

  const glyph = (
    <span
      data-brand-concept="sculptural-folded-ribbon-x"
      className="relative inline-flex items-center justify-center overflow-hidden x-kilat-pulse shrink-0"
      style={{ width: emblemSize, height: emblemSize }}
      aria-hidden="true"
    >
      <ReFourXMark size={emblemSize} withTile={false} className="block shrink-0" />
      {/* High-velocity diagonal light sweep (GPU transform only) */}
      <span
        className="pointer-events-none absolute inset-y-[-30%] w-[55%] x-kilat-sweep"
        style={{
          background:
            'linear-gradient(105deg, transparent 0%, rgba(255,255,255,0.68) 50%, transparent 100%)',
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
        className={`fixed inset-0 z-[110] bg-[#0B0F0C] text-[#F4F7F4] flex flex-col items-center justify-center gap-3.5 select-none ${className}`}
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
        className={`absolute inset-0 z-20 bg-[#0B0F0C]/75 backdrop-blur-md flex flex-col items-center justify-center gap-3 select-none ${className}`}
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
