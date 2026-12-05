import React from 'react';
import { BRAND } from '../brand/brand';

interface KlyxMarkProps {
  size?: number;
  className?: string;
  monochrome?: boolean;
}

/**
 * KLYX v7.0 Spectrum "K" Mark (K9):
 * Vertical backbone spine + stepped upper/lower spectrum arms forming "K".
 * Switches automatically to crisp 5-bar geometry at <= 18px for sharp small-size legibility.
 */
export const KlyxMark: React.FC<KlyxMarkProps> = ({
  size = 26,
  className = '',
  monochrome = false,
}) => {
  const fill = monochrome ? 'currentColor' : BRAND.colors.accent;
  if (size <= 18) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        className={`shrink-0 ${className}`}
      >
        <rect x="2.2" y="2.2" width="2.5" height="11.6" rx="0.8" fill={fill} />
        <rect x="6.2" y="5.2" width="2.5" height="5.0" rx="0.8" fill={fill} />
        <rect x="10.4" y="2.2" width="2.8" height="5.0" rx="0.8" fill={fill} />
        <rect x="6.2" y="11.0" width="2.5" height="2.8" rx="0.7" fill={fill} fillOpacity="0.78" />
        <rect x="10.4" y="8.8" width="2.8" height="5.0" rx="0.8" fill={fill} />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {/* Backbone vertical spine */}
      <rect x="5.5" y="4.5" width="4.2" height="23" rx="1.4" fill={fill} />
      {/* Upper diagonal spectrum arm */}
      <rect x="11.6" y="10.8" width="3.7" height="7.0" rx="1.25" fill={fill} fillOpacity="0.95" />
      <rect x="17.0" y="7.5" width="3.7" height="8.2" rx="1.25" fill={fill} fillOpacity="0.88" />
      <rect x="22.4" y="4.5" width="4.1" height="8.2" rx="1.3" fill={fill} />
      {/* Lower diagonal spectrum arm */}
      <rect x="11.6" y="19.2" width="3.7" height="4.4" rx="1.2" fill={fill} fillOpacity="0.62" />
      <rect x="17.0" y="17.8" width="3.7" height="7.6" rx="1.25" fill={fill} fillOpacity="0.85" />
      <rect x="22.4" y="19.5" width="4.1" height="8.0" rx="1.3" fill={fill} />
    </svg>
  );
};

interface KlyxWordmarkProps {
  height?: number;
  monochrome?: boolean;
  className?: string;
}

/**
 * Pure-SVG geometric KLYX wordmark with crossing waveform "X" (zero font dependency, K9).
 */
export const KlyxWordmark: React.FC<KlyxWordmarkProps> = ({
  height = 20,
  monochrome = false,
  className = '',
}) => {
  const width = Math.round((height / 48) * 212);
  const ink = monochrome ? 'currentColor' : '#F5F7F2';
  const waveAccent = monochrome ? 'currentColor' : BRAND.colors.accent;
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 212 48"
      fill="none"
      aria-label={BRAND.name}
      className={`shrink-0 ${className}`}
    >
      <path d="M6 8H14V21.5L29 8H40L22.5 23.6L41 40H29.8L14 25.8V40H6V8Z" fill={ink} />
      <path d="M52 8H60V33H82V40H52V8Z" fill={ink} />
      <path d="M92 8H101.2L112 22.8L122.8 8H132L116 29.2V40H108V29.2L92 8Z" fill={ink} />
      <path
        d="M148 10C158 10 163 20 173 24C183 28 188 38 198 38"
        stroke={waveAccent}
        strokeWidth="6.5"
        strokeLinecap="round"
      />
      <path
        d="M198 10C188 10 183 20 173 24C163 28 158 38 148 38"
        stroke={ink}
        strokeWidth="6.5"
        strokeLinecap="round"
      />
    </svg>
  );
};

interface KlyxLogoProps {
  compact?: boolean;
  size?: 'sm' | 'md' | 'lg';
  monochrome?: boolean;
}

export const KlyxLogo: React.FC<KlyxLogoProps> = ({ compact = false, size, monochrome = false }) => {
  const resolvedSize = size ?? (compact ? 'sm' : 'md');
  const markSize = resolvedSize === 'lg' ? 40 : resolvedSize === 'md' ? 28 : 22;
  const wordmarkHeight = resolvedSize === 'lg' ? 30 : resolvedSize === 'md' ? 20 : 17;

  return (
    <div className="inline-flex items-center gap-2.5 shrink-0 select-none">
      <KlyxMark size={markSize} monochrome={monochrome} />
      <KlyxWordmark height={wordmarkHeight} monochrome={monochrome} />
    </div>
  );
};

// Backward-compatible internal aliases so existing imports keep working cleanly
export const TaktBeatMark = KlyxMark;
export const TaktLogo = KlyxLogo;
