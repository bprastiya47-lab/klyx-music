import React from 'react';
import { BRAND } from '../brand/brand';

export const REFOURX_ACCENT_HEX = '#C4F135';
export const REFOURX_WHITE_HEX = '#F4F7F4';
export const REFOURX_OBSIDIAN_HEX = '#0B0F0C';

// Backward-compatible color constant aliases
export const KLYX_ACCENT_HEX = REFOURX_ACCENT_HEX;
export const KLYX_WHITE_HEX = REFOURX_WHITE_HEX;
export const KLYX_PITCH_BG_HEX = REFOURX_OBSIDIAN_HEX;

interface ReFourXMarkProps {
  size?: number;
  className?: string;
  monochrome?: boolean;
  /** Optional legacy prop retained for API compatibility. */
  columnStyles?: readonly [
    React.CSSProperties?,
    React.CSSProperties?,
    React.CSSProperties?,
    React.CSSProperties?,
  ];
}

/**
 * ReFourX Minimal Geometric "X" Mark:
 * Architectural crossing diagonals on matte obsidian (#0B0F0C) with crisp electric lime (#C4F135)
 * primary beam and crisp off-white (#F4F7F4) secondary beam — zero blurry neon glow.
 */
export const ReFourXMark: React.FC<ReFourXMarkProps> = ({
  size = 26,
  className = '',
  monochrome = false,
}) => {
  const lime = monochrome ? 'currentColor' : REFOURX_ACCENT_HEX;
  const white = monochrome ? 'currentColor' : REFOURX_WHITE_HEX;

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
        <polygon points="2.5,13.5 10.2,2.5 13.5,2.5 5.8,13.5" fill={white} fillOpacity={monochrome ? 0.65 : 1} />
        <polygon points="2.5,2.5 5.8,2.5 13.5,13.5 10.2,13.5" fill={lime} />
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
      {/* Secondary diagonal (bottom-left -> top-right) */}
      <polygon points="5,27 20.5,5 27,5 11.5,27" fill={white} fillOpacity={monochrome ? 0.65 : 1} />
      {/* Subtle obsidian seam cut when full-color */}
      {!monochrome && <polygon points="4.1,5 12.4,5 27.9,27 19.6,27" fill={REFOURX_OBSIDIAN_HEX} />}
      {/* Primary diagonal (top-left -> bottom-right) in crisp electric lime */}
      <polygon points="5,5 11.5,5 27,27 20.5,27" fill={lime} />
    </svg>
  );
};

interface ReFourXGlyphXProps {
  height?: number;
  monochrome?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Standalone Minimal Geometric "X" Glyph for ReFourX SplashIntro & Wordmark:
 * Crisp electric lime (#C4F135) top-left->bottom-right beam over matte obsidian seam and white crossing beam.
 */
export const ReFourXGlyphX: React.FC<ReFourXGlyphXProps> = ({
  height = 24,
  monochrome = false,
  className = '',
  style,
}) => {
  const width = Math.round((height / 48) * 52);
  const lime = monochrome ? 'currentColor' : REFOURX_ACCENT_HEX;
  const white = monochrome ? 'currentColor' : REFOURX_WHITE_HEX;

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
      <polygon points="6,41 34,7 45,7 17,41" fill={white} fillOpacity={monochrome ? 0.68 : 1} />
      {!monochrome && <polygon points="4.5,7 18.5,7 46.5,41 32.5,41" fill={REFOURX_OBSIDIAN_HEX} />}
      <polygon points="6,7 17,7 45,41 34,41" fill={lime} />
    </svg>
  );
};

interface ReFourXWordmarkPrefixProps {
  height?: number;
  monochrome?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Geometric "ReFour" wordmark prefix designed to unfold cleanly from behind the X glyph.
 */
export const ReFourXWordmarkPrefix: React.FC<ReFourXWordmarkPrefixProps> = ({
  height = 24,
  monochrome = false,
  className = '',
  style,
}) => {
  const fontSize = Math.round(height * 0.92);
  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center font-display font-bold tracking-[-0.04em] leading-none whitespace-nowrap select-none ${
        monochrome ? 'text-current' : 'text-[#F4F7F4]'
      } ${className}`}
      style={{ fontSize: `${fontSize}px`, height: `${height}px`, ...style }}
    >
      ReFour
    </span>
  );
};

interface ReFourXWordmarkProps {
  height?: number;
  monochrome?: boolean;
  className?: string;
}

/**
 * Complete ReFourX Wordmark: crisp geometric "ReFour" + two-tone minimal geometric "X".
 */
export const ReFourXWordmark: React.FC<ReFourXWordmarkProps> = ({
  height = 22,
  monochrome = false,
  className = '',
}) => {
  return (
    <span
      aria-label={BRAND.name}
      className={`inline-flex items-center gap-[1px] shrink-0 whitespace-nowrap select-none ${className}`}
    >
      <ReFourXWordmarkPrefix height={height} monochrome={monochrome} />
      <ReFourXGlyphX height={Math.round(height * 0.92)} monochrome={monochrome} />
    </span>
  );
};

interface ReFourXLogoProps {
  compact?: boolean;
  size?: 'sm' | 'md' | 'lg';
  monochrome?: boolean;
  className?: string;
}

export const ReFourXLogo: React.FC<ReFourXLogoProps> = ({
  compact = false,
  size,
  monochrome = false,
  className = '',
}) => {
  const resolvedSize = size ?? (compact ? 'sm' : 'md');
  const markSize = resolvedSize === 'lg' ? 38 : resolvedSize === 'md' ? 26 : 20;
  const wordmarkHeight = resolvedSize === 'lg' ? 30 : resolvedSize === 'md' ? 21 : 17;

  return (
    <div className={`inline-flex items-center gap-2 shrink-0 select-none ${className}`}>
      <ReFourXMark size={markSize} monochrome={monochrome} />
      <ReFourXWordmark height={wordmarkHeight} monochrome={monochrome} />
    </div>
  );
};

// Backward-compatible component aliases so existing imports never break
export const KlyxMark = ReFourXMark;
export const KlyxGlyphX = ReFourXGlyphX;
export const KlyxWordmarkKLY = ReFourXWordmarkPrefix;
export const KlyxWordmark = ReFourXWordmark;
export const KlyxLogo = ReFourXLogo;
