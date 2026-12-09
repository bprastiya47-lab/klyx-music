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
 * ReFourX "Obsidian Acoustic Prism X" Brand Mark:
 * Architectural notched interlocking X monogram framed by twin studio acoustic wave bars
 * and a precision core diamond in electric lime (#C4F135) + platinum (#F4F7F4) on obsidian (#0B0F0C).
 */
export const ReFourXMark: React.FC<ReFourXMarkProps> = ({
  size = 26,
  className = '',
  monochrome = false,
}) => {
  const lime = monochrome ? 'currentColor' : REFOURX_ACCENT_HEX;
  const white = monochrome ? 'currentColor' : REFOURX_WHITE_HEX;
  const ringStroke = monochrome ? 'currentColor' : '#243128';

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
        <polygon points="3,12.5 6.8,8.7 8,9.9 5.3,12.7" fill={white} fillOpacity={monochrome ? 0.65 : 1} />
        <polygon points="8,6.1 10.7,3.3 13,3.5 9.2,7.3" fill={white} fillOpacity={monochrome ? 0.65 : 1} />
        <polygon points="3,3.5 5.3,3.3 13,12.5 10.7,12.7" fill={lime} />
        <rect x="1.2" y="6.6" width="1.3" height="2.8" rx="0.65" fill={lime} fillOpacity={monochrome ? 0.75 : 0.9} />
        <rect x="13.5" y="6.6" width="1.3" height="2.8" rx="0.65" fill={lime} fillOpacity={monochrome ? 0.75 : 0.9} />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {/* Precision obsidian squircle frame */}
      {!monochrome && (
        <>
          <rect x="2" y="2" width="60" height="60" rx="16" fill={REFOURX_OBSIDIAN_HEX} />
          <rect x="2.75" y="2.75" width="58.5" height="58.5" rx="15.25" stroke={ringStroke} strokeWidth="1.5" />
          {/* Split architectural acoustic ring arcs */}
          <path
            d="M15 11.5 A24 24 0 0 1 52.5 49"
            stroke="#1F2C23"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path
            d="M49 52.5 A24 24 0 0 1 11.5 15"
            stroke="#1F2C23"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </>
      )}

      {/* Twin studio acoustic meter ticks flanking the waist */}
      <rect x="9.5" y="27.5" width="3.8" height="9" rx="1.9" fill={lime} fillOpacity={monochrome ? 0.7 : 0.92} />
      <rect x="50.7" y="27.5" width="3.8" height="9" rx="1.9" fill={lime} fillOpacity={monochrome ? 0.7 : 0.92} />

      {/* Split platinum counter-diagonal wings (bottom-left & top-right) */}
      <polygon
        points="15,49 27.5,36.5 32,41 23,50"
        fill={white}
        fillOpacity={monochrome ? 0.68 : 1}
      />
      <polygon
        points="32,23 41,14 49,15 36.5,27.5"
        fill={white}
        fillOpacity={monochrome ? 0.68 : 1}
      />

      {/* Sculpted electric lime primary prism beam */}
      <polygon points="15,15 23,14 49,49 41,50" fill={lime} />

      {/* Precision central acoustic diamond core */}
      {!monochrome && <polygon points="32,28.5 35.5,32 32,35.5 28.5,32" fill={REFOURX_OBSIDIAN_HEX} />}
      <polygon points="32,30.1 33.9,32 32,33.9 30.1,32" fill={monochrome ? 'currentColor' : REFOURX_WHITE_HEX} />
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
 * Standalone Sculpted Acoustic Prism "X" Glyph for ReFourX SplashIntro & Wordmark.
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
      {/* Split platinum counter-diagonal wings */}
      <polygon points="7,41 21,27 25.5,31.5 16.5,41.5" fill={white} fillOpacity={monochrome ? 0.68 : 1} />
      <polygon points="26.5,16.5 35.5,6.5 45,7 31,21" fill={white} fillOpacity={monochrome ? 0.68 : 1} />
      {/* Primary faceted electric lime diagonal */}
      <polygon points="7,7 16.5,6.5 45,41 35.5,41.5" fill={lime} />
      {/* Precision obsidian core notch + platinum acoustic node */}
      {!monochrome && <polygon points="26,20.5 29.5,24 26,27.5 22.5,24" fill={REFOURX_OBSIDIAN_HEX} />}
      <polygon points="26,22.2 27.8,24 26,25.8 24.2,24" fill={monochrome ? 'currentColor' : REFOURX_WHITE_HEX} />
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
 * Complete ReFourX Wordmark: crisp geometric "ReFour" + sculpted acoustic prism "X".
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
  const markSize = resolvedSize === 'lg' ? 38 : resolvedSize === 'md' ? 28 : 22;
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
