import React, { useId } from 'react';
import { BRAND } from '../brand/brand';

export const REFOURX_ACCENT_HEX = '#C4F135';
export const REFOURX_WHITE_HEX = '#F4F7F4';
export const REFOURX_OBSIDIAN_HEX = '#0B0F0C';
export const REFOURX_TITANIUM_LIGHT_HEX = '#C8D0CA';
export const REFOURX_TITANIUM_MID_HEX = '#6D7771';
export const REFOURX_TITANIUM_DEEP_HEX = '#2A322D';

// Backward-compatible color constant aliases
export const KLYX_ACCENT_HEX = REFOURX_ACCENT_HEX;
export const KLYX_WHITE_HEX = REFOURX_WHITE_HEX;
export const KLYX_PITCH_BG_HEX = REFOURX_OBSIDIAN_HEX;

/**
 * 02 // NEGATIVE PLAY RX flat crisp silhouette (240x240)
 * Used for micro-scale (size <= 18), monochrome icons, favicons, and Android monochrome drawables.
 */
export const NEGATIVE_PLAY_RX_PATH =
  'M 28 60 L 58 30 L 118 30 L 156 94 L 184 30 L 212 30 L 170 120 L 212 206 L 184 206 L 154 148 L 138 206 L 116 206 L 70 124 L 104 58 L 58 58 L 58 206 L 28 206 Z M 116 88 L 140 122 L 116 156 L 92 122 Z';

interface ReFourXMarkProps {
  size?: number;
  className?: string;
  monochrome?: boolean;
  /** Wrap the 240x240 emblem inside an obsidian rounded app tile (default: true). */
  withTile?: boolean;
  /** 0..1 wing unfold & glide progress for SplashIntro Phase 1 (default: 1 = locked). */
  unfoldProgress?: number;
  /** 0..1 central interlocking knot convergence progress (default: 1 = locked). */
  knotProgress?: number;
  /** 0..1 electric lime inner bevel sweep progress for SplashIntro Phase 2 (default: 0 = steady). */
  gleamProgress?: number;
  /** Optional legacy prop retained for API compatibility. */
  columnStyles?: readonly [
    React.CSSProperties?,
    React.CSSProperties?,
    React.CSSProperties?,
    React.CSSProperties?,
  ];
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

/**
 * ReFourX v14 — Canonical "01 // Folded Ribbon RX" Monogram (viewBox="0 0 240 240"):
 * 1. 1:1 optical weight interlocking R + X folded brushed-titanium plates (#F4F7F4, #C8D0CA, #6D7771, #2A322D)
 *    chamfered along 45° rails.
 * 2. Razor-sharp Electric Lime (#C4F135) inner diamond cavity inset over matte obsidian (#0B0F0C) with zero neon blur.
 * 3. Separate <g> plates (`left-wing`, `right-wing`, `center-knot`, `core-diamond`) ready for Pure CSS GPU Mecha Interlock intro.
 * 4. Flat crisp "02 // Negative Play RX" silhouette automatically rendered at size <= 18 or monochrome={true}.
 */
export const ReFourXMark: React.FC<ReFourXMarkProps> = ({
  size = 26,
  className = '',
  monochrome = false,
  withTile = true,
  unfoldProgress = 1,
  knotProgress = 1,
  gleamProgress = 0,
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');

  // 02 // Negative Play RX crisp micro-scale mark (<= 18px)
  if (size <= 18) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 240 240"
        fill="none"
        aria-hidden="true"
        data-brand-concept="folded-ribbon-rx"
        className={`shrink-0 ${className}`}
      >
        {!monochrome && withTile && (
          <rect width="240" height="240" rx="56" fill={REFOURX_OBSIDIAN_HEX} />
        )}
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d={NEGATIVE_PLAY_RX_PATH}
          fill={monochrome ? 'currentColor' : REFOURX_WHITE_HEX}
        />
        {!monochrome && (
          <polygon
            points="116,88 140,122 116,156 92,122"
            fill={REFOURX_OBSIDIAN_HEX}
            stroke={REFOURX_ACCENT_HEX}
            strokeWidth="8"
            strokeLinejoin="miter"
          />
        )}
      </svg>
    );
  }

  // 02 // Negative Play RX monochrome silhouette (currentColor)
  if (monochrome) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 240 240"
        fill="none"
        aria-hidden="true"
        data-brand-concept="folded-ribbon-rx"
        className={`shrink-0 ${className}`}
      >
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d={NEGATIVE_PLAY_RX_PATH}
          fill="currentColor"
        />
      </svg>
    );
  }

  const u = clamp01(unfoldProgress);
  const k = clamp01(knotProgress);
  const g = clamp01(gleamProgress);

  const wingSlide = (1 - u) * 20;
  const wingOpacity = 0.25 + u * 0.75;
  const knotScale = 0.86 + k * 0.14;
  const knotOpacity = 0.2 + k * 0.8;
  const limeRevealOpacity = 0.45 + u * 0.55;
  const gleamActive = g > 0.01 && g < 0.99;
  const gleamDashOffset = (1 - g) * 180 - 40;
  const gleamOpacity = gleamActive ? Math.sin(g * Math.PI) * 0.92 : 0;

  const idHighlight = `rfx-hi-${uid}`;
  const idTopCap = `rfx-cap-${uid}`;
  const idMidBrush = `rfx-mid-${uid}`;
  const idShadowFold = `rfx-shd-${uid}`;
  const idBridge = `rfx-brg-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 240 240"
      fill="none"
      aria-hidden="true"
      data-brand-concept="folded-ribbon-rx"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id={idHighlight} x1="28" y1="30" x2="96" y2="206" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F4F7F4" />
          <stop offset="56%" stopColor="#C8D0CA" />
          <stop offset="100%" stopColor="#8E9992" />
        </linearGradient>
        <linearGradient id={idTopCap} x1="28" y1="30" x2="140" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F4F7F4" />
          <stop offset="55%" stopColor="#D6DDD8" />
          <stop offset="100%" stopColor="#B8C2BC" />
        </linearGradient>
        <linearGradient id={idMidBrush} x1="70" y1="58" x2="212" y2="206" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#C8D0CA" />
          <stop offset="54%" stopColor="#8A948E" />
          <stop offset="100%" stopColor="#6D7771" />
        </linearGradient>
        <linearGradient id={idShadowFold} x1="116" y1="120" x2="212" y2="206" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6D7771" />
          <stop offset="55%" stopColor="#46504A" />
          <stop offset="100%" stopColor="#2A322D" />
        </linearGradient>
        <linearGradient id={idBridge} x1="104" y1="30" x2="170" y2="124" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F4F7F4" />
          <stop offset="58%" stopColor="#C8D0CA" />
          <stop offset="100%" stopColor="#6D7771" />
        </linearGradient>
      </defs>

      {withTile && (
        <>
          <rect width="240" height="240" rx="56" fill={REFOURX_OBSIDIAN_HEX} />
          <rect x="3" y="3" width="234" height="234" rx="53" stroke="#1E2721" strokeWidth="2.5" />
        </>
      )}

      {/* 1. LEFT WING — Chamfered 45° Titanium R Pillar + Inner Fold */}
      <g
        data-ribbon-part="left-wing"
        transform={wingSlide > 0.01 ? `translate(${(-wingSlide).toFixed(2)}, ${(-wingSlide).toFixed(2)})` : undefined}
        opacity={wingOpacity < 0.999 ? wingOpacity : undefined}
      >
        {/* 45° chamfered top-left bevel & vertical brushed R stem */}
        <polygon points="28,60 58,30 58,60" fill={`url(#${idTopCap})`} />
        <polygon points="28,60 43,60 43,206 28,206" fill={`url(#${idHighlight})`} />
        <polygon points="43,60 58,60 58,206 43,206" fill={`url(#${idMidBrush})`} />
        {/* Horizontal crown bar of R */}
        <polygon points="58,30 118,30 104,58 58,58" fill={`url(#${idTopCap})`} />
        {/* Upper-left returning inner bevel into center fold */}
        <polygon points="104,58 122,82 96,124 70,124" fill={`url(#${idMidBrush})`} />
        {/* Lower-left diagonal fold down to bottom V lock */}
        <polygon points="70,124 96,124 128,174 116,206" fill={`url(#${idShadowFold})`} />
        {/* Crisp outer catchlight along R spine */}
        <path d="M 28 60 L 58 30 L 118 30 M 28 60 L 28 206" stroke="#F4F7F4" strokeWidth="1.2" opacity="0.65" />
      </g>

      {/* 2. RIGHT WING — Interlocking 45° Titanium X Chevron */}
      <g
        data-ribbon-part="right-wing"
        transform={wingSlide > 0.01 ? `translate(${wingSlide.toFixed(2)}, ${wingSlide.toFixed(2)})` : undefined}
        opacity={wingOpacity < 0.999 ? wingOpacity : undefined}
      >
        {/* Upper-right X diagonal arm (/) */}
        <polygon points="184,30 212,30 170,120 142,120" fill={`url(#${idHighlight})`} />
        {/* Lower-right X diagonal arm (\) */}
        <polygon points="142,120 170,120 212,206 184,206" fill={`url(#${idMidBrush})`} />
        {/* Lower-center returning bevel leg locking bottom V */}
        <polygon points="142,120 166,120 140,206 116,206" fill={`url(#${idShadowFold})`} />
        {/* Specular highlight along outer right edge */}
        <path d="M 184 30 L 212 30 L 170 120" stroke="#F4F7F4" strokeWidth="1.2" opacity="0.55" />
      </g>

      {/* 3. CENTER KNOT & ELECTRIC LIME CORE — Over-weaving R->X Diagonal Bridge + #C4F135 Diamond */}
      <g
        data-ribbon-part="center-knot"
        transform={
          Math.abs(knotScale - 1) > 0.001
            ? `translate(120, 120) scale(${knotScale.toFixed(4)}) translate(-120, -120)`
            : undefined
        }
        opacity={knotOpacity < 0.999 ? knotOpacity : undefined}
      >
        {/* Main diagonal bridge flowing from R crown through center into X */}
        <polygon points="118,30 170,120 146,120 104,58" fill={`url(#${idBridge})`} />
        {/* Physical fold seams showing machined over/under weave */}
        <path d="M 146 120 L 170 120 M 104 58 L 118 30" stroke={REFOURX_OBSIDIAN_HEX} strokeWidth="2.2" />

        {/* Central Electric Lime (#C4F135) Beveled Diamond Core Cavity */}
        <g data-ribbon-part="core-diamond">
          <polygon
            points="116,86 142,122 116,158 90,122"
            fill={REFOURX_OBSIDIAN_HEX}
            stroke={REFOURX_ACCENT_HEX}
            strokeWidth="4.6"
            strokeLinejoin="miter"
            opacity={limeRevealOpacity}
          />
          {gleamActive && (
            <polygon
              points="116,86 142,122 116,158 90,122"
              fill="none"
              stroke="#F4F7F4"
              strokeWidth="4.6"
              strokeLinejoin="miter"
              strokeDasharray="48 160"
              strokeDashoffset={gleamDashOffset}
              opacity={gleamOpacity}
            />
          )}
        </g>
      </g>
    </svg>
  );
};

interface ReFourXGlyphXProps {
  height?: number;
  monochrome?: boolean;
  className?: string;
  style?: React.CSSProperties;
  /** 0..1 wing unfold & interlocking knot progress (default: 1 = locked). */
  assembleProgress?: number;
  /** 0..1 electric lime inner bevel sweep progress (default: 0 = steady). */
  gleamProgress?: number;
}

/**
 * Standalone bare Folded Ribbon RX Emblem (without tile),
 * sharing exact 240x240 canonical geometry with ReFourXMark & public/brand/mark.svg.
 */
export const ReFourXGlyphX: React.FC<ReFourXGlyphXProps> = ({
  height = 24,
  monochrome = false,
  className = '',
  style,
  assembleProgress = 1,
  gleamProgress = 0,
}) => {
  return (
    <span className={`inline-flex items-center justify-center shrink-0 ${className}`} style={style}>
      <ReFourXMark
        size={height}
        monochrome={monochrome}
        withTile={false}
        unfoldProgress={assembleProgress}
        knotProgress={assembleProgress}
        gleamProgress={gleamProgress}
      />
    </span>
  );
};

interface ReFourXWordmarkPrefixProps {
  height?: number;
  monochrome?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Retained helper alias rendering the unified bold geometric grotesque wordmark.
 */
export const ReFourXWordmarkPrefix: React.FC<ReFourXWordmarkPrefixProps> = ({
  height = 24,
  monochrome = false,
  className = '',
  style,
}) => {
  const fontSize = Math.round(height * 0.94);
  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center font-display font-bold tracking-[-0.03em] leading-none whitespace-nowrap select-none ${
        monochrome ? 'text-current' : 'text-[#F4F7F4]'
      } ${className}`}
      style={{ fontSize: `${fontSize}px`, height: `${height}px`, ...style }}
    >
      {BRAND.name}
    </span>
  );
};

interface ReFourXWordmarkProps {
  height?: number;
  monochrome?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Unified ReFourX Wordmark: solid bold geometric grotesque "ReFourX"
 * with tight -0.03em tracking and crisp #F4F7F4 off-white ink.
 */
export const ReFourXWordmark: React.FC<ReFourXWordmarkProps> = ({
  height = 22,
  monochrome = false,
  className = '',
  style,
}) => {
  const fontSize = Math.round(height * 0.94);
  return (
    <span
      aria-label={BRAND.name}
      className={`inline-flex items-center font-display font-bold tracking-[-0.03em] leading-none shrink-0 whitespace-nowrap select-none ${
        monochrome ? 'text-current' : 'text-[#F4F7F4]'
      } ${className}`}
      style={{ fontSize: `${fontSize}px`, height: `${height}px`, ...style }}
    >
      {BRAND.name}
    </span>
  );
};

interface ReFourXLogoProps {
  compact?: boolean;
  size?: 'sm' | 'md' | 'lg';
  monochrome?: boolean;
  className?: string;
}

/**
 * Horizontal ReFourX Lockup: Folded Ribbon RX emblem on the left
 * paired with the intact bold geometric grotesque "ReFourX" wordmark on the right.
 */
export const ReFourXLogo: React.FC<ReFourXLogoProps> = ({
  compact = false,
  size,
  monochrome = false,
  className = '',
}) => {
  const resolvedSize = size ?? (compact ? 'sm' : 'md');
  const markSize = resolvedSize === 'lg' ? 40 : resolvedSize === 'md' ? 30 : 24;
  const wordmarkHeight = resolvedSize === 'lg' ? 28 : resolvedSize === 'md' ? 21 : 17;

  return (
    <div className={`inline-flex items-center gap-2.5 shrink-0 select-none ${className}`}>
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
