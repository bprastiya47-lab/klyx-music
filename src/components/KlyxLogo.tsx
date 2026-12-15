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
 * ReFourX Concept #1 — Canonical "Sculptural Folded-Ribbon X" Emblem (viewBox="0 0 240 240"):
 * 1. Open titanium chevron wings: left (34,34)->(84,120)->(34,206), right (206,34)->(156,120)->(206,206)
 *    with 3D metallic bevel linearGradients (#F4F7F4, #C8D0CA, #6D7771, #2A322D).
 * 2. Four inner V/triangular cavities framed by razor-sharp electric lime (#C4F135) inner bevel edges
 *    over matte obsidian (#0B0F0C) with zero blurry neon glow.
 * 3. Interlocking vertical central ribbon knot around (120,120) forming a crisp dark central diamond.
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

  // Simplified crisp hollow folded-ribbon X silhouette for 16px-18px micro icons
  if (size <= 18) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 240 240"
        fill="none"
        aria-hidden="true"
        data-brand-concept="sculptural-folded-ribbon-x"
        className={`shrink-0 ${className}`}
      >
        {!monochrome && withTile && (
          <rect width="240" height="240" rx="56" fill={REFOURX_OBSIDIAN_HEX} />
        )}
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M 34 34 L 90 34 L 120 82 L 150 34 L 206 34 L 156 120 L 206 206 L 150 206 L 120 158 L 90 206 L 34 206 L 84 120 Z M 55 48 L 83 48 L 95 96 Z M 185 48 L 145 96 L 157 48 Z M 55 192 L 95 144 L 83 192 Z M 185 192 L 157 192 L 145 144 Z M 120 107 L 130 120 L 120 133 L 110 120 Z"
          fill={monochrome ? 'currentColor' : REFOURX_WHITE_HEX}
        />
        {!monochrome && (
          <g stroke={REFOURX_ACCENT_HEX} strokeWidth="7" strokeLinejoin="miter" fill="none">
            <path d="M 55 48 L 95 96 L 83 48" />
            <path d="M 185 48 L 145 96 L 157 48" />
            <path d="M 55 192 L 95 144 L 83 192" />
            <path d="M 185 192 L 145 144 L 157 192" />
          </g>
        )}
      </svg>
    );
  }

  // Monochrome vector silhouette (adapts cleanly via currentColor)
  if (monochrome) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 240 240"
        fill="none"
        aria-hidden="true"
        data-brand-concept="sculptural-folded-ribbon-x"
        className={`shrink-0 ${className}`}
      >
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M 34 34 L 90 34 L 120 82 L 150 34 L 206 34 L 156 120 L 206 206 L 150 206 L 120 158 L 90 206 L 34 206 L 84 120 Z M 55 47 L 84 47 L 95 95 Z M 185 47 L 145 95 L 156 47 Z M 55 193 L 95 145 L 84 193 Z M 185 193 L 156 193 L 145 145 Z M 120 108 L 129 120 L 120 132 L 111 120 Z"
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
  const knotScale = 0.84 + k * 0.16;
  const knotOpacity = 0.2 + k * 0.8;
  const limeRevealOpacity = 0.45 + u * 0.55;
  // Gleam sweeps cleanly along the 4 inner electric lime bevel edges (perimeter ~150 units each)
  const gleamActive = g > 0.01 && g < 0.99;
  const gleamDashOffset = (1 - g) * 180 - 40;
  const gleamOpacity = gleamActive ? Math.sin(g * Math.PI) * 0.92 : 0;

  const idHighlight = `rfx-hi-${uid}`;
  const idTopCap = `rfx-cap-${uid}`;
  const idMidBrush = `rfx-mid-${uid}`;
  const idShadowFold = `rfx-shd-${uid}`;
  const idKnotTop = `rfx-kt-${uid}`;
  const idKnotBot = `rfx-kb-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 240 240"
      fill="none"
      aria-hidden="true"
      data-brand-concept="sculptural-folded-ribbon-x"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id={idHighlight} x1="34" y1="34" x2="106" y2="120" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F4F7F4" />
          <stop offset="58%" stopColor="#C8D0CA" />
          <stop offset="100%" stopColor="#8E9992" />
        </linearGradient>
        <linearGradient id={idTopCap} x1="34" y1="34" x2="206" y2="50" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F4F7F4" />
          <stop offset="50%" stopColor="#D6DDD8" />
          <stop offset="100%" stopColor="#B8C2BC" />
        </linearGradient>
        <linearGradient id={idMidBrush} x1="84" y1="34" x2="186" y2="196" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#C8D0CA" />
          <stop offset="52%" stopColor="#8A948E" />
          <stop offset="100%" stopColor="#6D7771" />
        </linearGradient>
        <linearGradient id={idShadowFold} x1="84" y1="120" x2="206" y2="206" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6D7771" />
          <stop offset="56%" stopColor="#46504A" />
          <stop offset="100%" stopColor="#2A322D" />
        </linearGradient>
        <linearGradient id={idKnotTop} x1="98" y1="82" x2="134" y2="120" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F4F7F4" />
          <stop offset="65%" stopColor="#C8D0CA" />
          <stop offset="100%" stopColor="#86908A" />
        </linearGradient>
        <linearGradient id={idKnotBot} x1="106" y1="120" x2="142" y2="158" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#C8D0CA" />
          <stop offset="55%" stopColor="#6D7771" />
          <stop offset="100%" stopColor="#2A322D" />
        </linearGradient>
      </defs>

      {withTile && (
        <>
          <rect width="240" height="240" rx="56" fill={REFOURX_OBSIDIAN_HEX} />
          <rect x="3" y="3" width="234" height="234" rx="53" stroke="#1E2721" strokeWidth="2.5" />
        </>
      )}

      {/* 1. LEFT CHEVRON WING: (34,34) -> (84,120) -> (34,206) */}
      <g
        data-ribbon-part="left-wing"
        transform={wingSlide > 0.01 ? `translate(${(-wingSlide).toFixed(2)}, 0)` : undefined}
        opacity={wingOpacity < 0.999 ? wingOpacity : undefined}
      >
        {/* Upper-left beveled titanium planes */}
        <polygon points="34,34 55,47 95,95 106,102 98,114 84,120" fill={`url(#${idHighlight})`} />
        <polygon points="34,34 90,34 84,47 55,47" fill={`url(#${idTopCap})`} />
        <polygon points="90,34 120,82 106,102 95,95 84,47" fill={`url(#${idMidBrush})`} />
        {/* Lower-left beveled titanium planes */}
        <polygon points="84,120 98,126 106,138 95,145 55,193 34,206" fill={`url(#${idMidBrush})`} />
        <polygon points="34,206 55,193 84,193 90,206" fill={`url(#${idShadowFold})`} />
        <polygon points="84,193 95,145 106,138 120,158 90,206" fill={`url(#${idShadowFold})`} />
        {/* Left center crease */}
        <polygon points="84,120 98,114 111,120" fill="#C8D0CA" />
        <polygon points="84,120 111,120 98,126" fill="#2A322D" />

        {/* Upper-left hollow V-cavity + sharp electric lime inner bevel */}
        <polygon points="55,47 84,47 95,95" fill={REFOURX_OBSIDIAN_HEX} />
        <path
          d="M 55 47 L 95 95 L 84 47 Z"
          stroke={REFOURX_ACCENT_HEX}
          strokeWidth="3.2"
          strokeLinejoin="miter"
          opacity={limeRevealOpacity}
        />
        {gleamActive && (
          <path
            d="M 55 47 L 95 95 L 84 47 Z"
            stroke="#F4F7F4"
            strokeWidth="3.4"
            strokeLinejoin="miter"
            strokeDasharray="46 160"
            strokeDashoffset={gleamDashOffset}
            opacity={gleamOpacity}
          />
        )}

        {/* Lower-left hollow V-cavity + sharp electric lime inner bevel */}
        <polygon points="55,193 95,145 84,193" fill={REFOURX_OBSIDIAN_HEX} />
        <path
          d="M 55 193 L 95 145 L 84 193 Z"
          stroke={REFOURX_ACCENT_HEX}
          strokeWidth="3.2"
          strokeLinejoin="miter"
          opacity={limeRevealOpacity}
        />
        {gleamActive && (
          <path
            d="M 55 193 L 95 145 L 84 193 Z"
            stroke="#F4F7F4"
            strokeWidth="3.4"
            strokeLinejoin="miter"
            strokeDasharray="46 160"
            strokeDashoffset={gleamDashOffset}
            opacity={gleamOpacity}
          />
        )}

        {/* Crisp specular edge catchlight along outer top-left bevel */}
        <path d="M 34 34 L 90 34 M 34 34 L 84 120" stroke="#F4F7F4" strokeWidth="1.2" opacity="0.65" />
      </g>

      {/* 2. RIGHT CHEVRON WING: (206,34) -> (156,120) -> (206,206) */}
      <g
        data-ribbon-part="right-wing"
        transform={wingSlide > 0.01 ? `translate(${wingSlide.toFixed(2)}, 0)` : undefined}
        opacity={wingOpacity < 0.999 ? wingOpacity : undefined}
      >
        {/* Upper-right beveled titanium planes */}
        <polygon points="206,34 156,120 142,114 134,102 145,95 185,47" fill={`url(#${idMidBrush})`} />
        <polygon points="206,34 185,47 156,47 150,34" fill={`url(#${idTopCap})`} />
        <polygon points="150,34 156,47 145,95 134,102 120,82" fill={`url(#${idHighlight})`} />
        {/* Lower-right beveled titanium planes */}
        <polygon points="156,120 206,206 185,193 145,145 134,138 142,126" fill={`url(#${idShadowFold})`} />
        <polygon points="206,206 150,206 156,193 185,193" fill={`url(#${idShadowFold})`} />
        <polygon points="150,206 120,158 134,138 145,145 156,193" fill={`url(#${idMidBrush})`} />
        {/* Right center crease */}
        <polygon points="156,120 129,120 142,114" fill="#C8D0CA" />
        <polygon points="156,120 142,126 129,120" fill="#2A322D" />

        {/* Upper-right hollow V-cavity + sharp electric lime inner bevel */}
        <polygon points="185,47 145,95 156,47" fill={REFOURX_OBSIDIAN_HEX} />
        <path
          d="M 185 47 L 145 95 L 156 47 Z"
          stroke={REFOURX_ACCENT_HEX}
          strokeWidth="3.2"
          strokeLinejoin="miter"
          opacity={limeRevealOpacity}
        />
        {gleamActive && (
          <path
            d="M 185 47 L 145 95 L 156 47 Z"
            stroke="#F4F7F4"
            strokeWidth="3.4"
            strokeLinejoin="miter"
            strokeDasharray="46 160"
            strokeDashoffset={gleamDashOffset}
            opacity={gleamOpacity}
          />
        )}

        {/* Lower-right hollow V-cavity + sharp electric lime inner bevel */}
        <polygon points="185,193 156,193 145,145" fill={REFOURX_OBSIDIAN_HEX} />
        <path
          d="M 185 193 L 145 145 L 156 193 Z"
          stroke={REFOURX_ACCENT_HEX}
          strokeWidth="3.2"
          strokeLinejoin="miter"
          opacity={limeRevealOpacity}
        />
        {gleamActive && (
          <path
            d="M 185 193 L 145 145 L 156 193 Z"
            stroke="#F4F7F4"
            strokeWidth="3.4"
            strokeLinejoin="miter"
            strokeDasharray="46 160"
            strokeDashoffset={gleamDashOffset}
            opacity={gleamOpacity}
          />
        )}

        {/* Crisp specular edge catchlight along outer top-right bevel */}
        <path d="M 150 34 L 206 34 M 150 34 L 120 82" stroke="#F4F7F4" strokeWidth="1.2" opacity="0.55" />
      </g>

      {/* 3. INTERLOCKING CENTRAL RIBBON KNOT at (120,120) forming dark central diamond aperture */}
      <g
        data-ribbon-part="center-knot"
        transform={
          Math.abs(knotScale - 1) > 0.001
            ? `translate(120, 120) scale(${knotScale.toFixed(4)}) translate(-120, -120)`
            : undefined
        }
        opacity={knotOpacity < 0.999 ? knotOpacity : undefined}
      >
        {/* Under-tucked diagonal ribbon planes */}
        <polygon points="134,102 142,114 129,120 120,108" fill={`url(#${idShadowFold})`} />
        <polygon points="106,138 98,126 111,120 120,132" fill={`url(#${idShadowFold})`} />
        {/* Over-weaving vertical interlocking titanium straps */}
        <polygon points="98,114 106,102 120,82 134,102 120,108 111,120" fill={`url(#${idKnotTop})`} />
        <polygon points="142,126 134,138 120,158 106,138 120,132 129,120" fill={`url(#${idKnotBot})`} />
        {/* Razor-sharp obsidian fold seams showing physical over/under ribbon weave */}
        <path d="M 120 108 L 134 102 M 120 132 L 106 138" stroke={REFOURX_OBSIDIAN_HEX} strokeWidth="2.4" />
        {/* Crisp dark central diamond aperture centered at (120,120) */}
        <polygon
          points="120,108 129,120 120,132 111,120"
          fill={REFOURX_OBSIDIAN_HEX}
          stroke="#2A322D"
          strokeWidth="1.2"
        />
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
 * Standalone bare Sculptural Folded-Ribbon X Emblem (without tile),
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
 * with tight -0.03em tracking and crisp #F4F7F4 off-white ink (no awkward gap).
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
 * Horizontal ReFourX Lockup: Sculptural Folded-Ribbon X emblem on the left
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
