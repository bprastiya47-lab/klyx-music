import React from 'react';
import { BRAND } from '../brand/brand';

export const KLYX_ACCENT_HEX = '#B8F21D';
export const KLYX_WHITE_HEX = '#FFFFFF';
export const KLYX_PITCH_BG_HEX = '#060606';

interface KlyxMarkProps {
  size?: number;
  className?: string;
  monochrome?: boolean;
  /** Optional per-column inline styles (length 4) for 60fps staggered reveal animations. */
  columnStyles?: readonly [
    React.CSSProperties?,
    React.CSSProperties?,
    React.CSSProperties?,
    React.CSSProperties?,
  ];
}

/**
 * KLYX 4-Column Sharp-Cornered Equalizer "K" Mark (#B8F21D):
 * 4 crisp vertical equalizer columns with sharp corners forming the letter "K".
 * Supports independent per-column GPU transform/opacity styles for SplashIntro stagger.
 */
export const KlyxMark: React.FC<KlyxMarkProps> = ({
  size = 26,
  className = '',
  monochrome = false,
  columnStyles,
}) => {
  const fill = monochrome ? 'currentColor' : KLYX_ACCENT_HEX;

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
        {/* Col 1: full spine */}
        <g style={columnStyles?.[0]}>
          <rect x="2" y="2" width="2.3" height="12" fill={fill} />
        </g>
        {/* Col 2: center nexus */}
        <g style={columnStyles?.[1]}>
          <rect x="5.3" y="5.6" width="2.3" height="4.8" fill={fill} />
        </g>
        {/* Col 3: mid diagonal arms */}
        <g style={columnStyles?.[2]}>
          <rect x="8.6" y="3.8" width="2.3" height="3.2" fill={fill} />
          <rect x="8.6" y="9.0" width="2.3" height="3.2" fill={fill} />
        </g>
        {/* Col 4: outer tips */}
        <g style={columnStyles?.[3]}>
          <rect x="11.9" y="2" width="2.3" height="3.6" fill={fill} />
          <rect x="11.9" y="10.4" width="2.3" height="3.6" fill={fill} />
        </g>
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
      {/* Column 1: full vertical equalizer backbone */}
      <g style={columnStyles?.[0]}>
        <rect x="3.5" y="4" width="4.6" height="24" fill={fill} />
      </g>
      {/* Column 2: upper & lower inner equalizer segments */}
      <g style={columnStyles?.[1]}>
        <rect x="10.1" y="11" width="4.6" height="4.4" fill={fill} />
        <rect x="10.1" y="16.6" width="4.6" height="4.4" fill={fill} />
      </g>
      {/* Column 3: stepped mid-diagonal equalizer segments */}
      <g style={columnStyles?.[2]}>
        <rect x="16.7" y="7.5" width="4.6" height="6.2" fill={fill} />
        <rect x="16.7" y="18.3" width="4.6" height="6.2" fill={fill} />
      </g>
      {/* Column 4: outer upper & lower equalizer tips */}
      <g style={columnStyles?.[3]}>
        <rect x="23.3" y="4" width="4.6" height="7.4" fill={fill} />
        <rect x="23.3" y="20.6" width="4.6" height="7.4" fill={fill} />
      </g>
    </svg>
  );
};

interface KlyxGlyphXProps {
  height?: number;
  monochrome?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Modular Two-Tone "X" Glyph:
 * - Top-left to bottom-right diagonal stroke in #B8F21D (chartreuse-lime)
 * - Bottom-left to top-right diagonal stroke in #FFFFFF
 * Can be rendered & GPU-animated independently before revealing the full KLYX lockup.
 */
export const KlyxGlyphX: React.FC<KlyxGlyphXProps> = ({
  height = 24,
  monochrome = false,
  className = '',
  style,
}) => {
  const width = Math.round((height / 48) * 52);
  const lime = monochrome ? 'currentColor' : KLYX_ACCENT_HEX;
  const white = monochrome ? 'currentColor' : KLYX_WHITE_HEX;

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 52 48"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      style={style}
    >
      {/* Bottom-left to top-right stroke in crisp #FFFFFF */}
      <polygon points="4,40 14.5,40 48,8 37.5,8" fill={white} />
      {/* Top-left to bottom-right stroke in #B8F21D */}
      <polygon points="4,8 14.5,8 48,40 37.5,40" fill={lime} />
    </svg>
  );
};

interface KlyxWordmarkKLYProps {
  height?: number;
  monochrome?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Wide geometric uppercase "K L Y" letters in #FFFFFF, modular for SplashIntro reveal.
 */
export const KlyxWordmarkKLY: React.FC<KlyxWordmarkKLYProps> = ({
  height = 24,
  monochrome = false,
  className = '',
  style,
}) => {
  const width = Math.round((height / 48) * 168);
  const ink = monochrome ? 'currentColor' : KLYX_WHITE_HEX;

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 168 48"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      style={style}
    >
      {/* Wide geometric K */}
      <path d="M4 8H13.5V21.5L32.5 8H45.5L24.5 23.2L46.5 40H33.2L13.5 25.4V40H4V8Z" fill={ink} />
      {/* Wide geometric L */}
      <path d="M58 8H67.5V32H96V40H58V8Z" fill={ink} />
      {/* Wide geometric Y */}
      <path d="M106 8H117.5L133 23.4L148.5 8H160L137.8 29.8V40H128.2V29.8L106 8Z" fill={ink} />
    </svg>
  );
};

interface KlyxWordmarkProps {
  height?: number;
  monochrome?: boolean;
  className?: string;
}

/**
 * Pure-SVG wide geometric KLYX wordmark:
 * Wide white K L Y + two-tone (#B8F21D + #FFFFFF) X.
 */
export const KlyxWordmark: React.FC<KlyxWordmarkProps> = ({
  height = 20,
  monochrome = false,
  className = '',
}) => {
  const width = Math.round((height / 48) * 224);
  const ink = monochrome ? 'currentColor' : KLYX_WHITE_HEX;
  const accent = monochrome ? 'currentColor' : KLYX_ACCENT_HEX;

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 224 48"
      fill="none"
      aria-label={BRAND.name}
      className={`shrink-0 ${className}`}
    >
      {/* Wide geometric K */}
      <path d="M4 8H13.5V21.5L32.5 8H45.5L24.5 23.2L46.5 40H33.2L13.5 25.4V40H4V8Z" fill={ink} />
      {/* Wide geometric L */}
      <path d="M58 8H67.5V32H96V40H58V8Z" fill={ink} />
      {/* Wide geometric Y */}
      <path d="M106 8H117.5L133 23.4L148.5 8H160L137.8 29.8V40H128.2V29.8L106 8Z" fill={ink} />
      {/* Two-tone X: bottom-left -> top-right white, top-left -> bottom-right #B8F21D */}
      <polygon points="172,40 182.5,40 216,8 205.5,8" fill={ink} />
      <polygon points="172,8 182.5,8 216,40 205.5,40" fill={accent} />
    </svg>
  );
};

interface KlyxLogoProps {
  compact?: boolean;
  size?: 'sm' | 'md' | 'lg';
  monochrome?: boolean;
  className?: string;
}

export const KlyxLogo: React.FC<KlyxLogoProps> = ({
  compact = false,
  size,
  monochrome = false,
  className = '',
}) => {
  const resolvedSize = size ?? (compact ? 'sm' : 'md');
  const markSize = resolvedSize === 'lg' ? 40 : resolvedSize === 'md' ? 28 : 22;
  const wordmarkHeight = resolvedSize === 'lg' ? 30 : resolvedSize === 'md' ? 20 : 17;

  return (
    <div className={`inline-flex items-center gap-2.5 shrink-0 select-none ${className}`}>
      <KlyxMark size={markSize} monochrome={monochrome} />
      <KlyxWordmark height={wordmarkHeight} monochrome={monochrome} />
    </div>
  );
};

// Backward-compatible internal aliases so existing imports keep working cleanly
export const TaktBeatMark = KlyxMark;
export const TaktLogo = KlyxLogo;
