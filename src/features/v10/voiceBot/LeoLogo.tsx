import React, { useId } from 'react';

interface LeoLogoProps {
  size?: number;
  active?: boolean;
  inverted?: boolean;
  className?: string;
}

/**
 * Custom ReFourX "Leo" Copilot Emblem (Anti-Slop Precision Geometric SVG):
 * Sculpted obsidian squircle framing a stylized geometric "L" acoustic wave crest
 * paired with a sharp #C4F135 electric-lime voice spark.
 */
export const LeoLogo: React.FC<LeoLogoProps> = ({
  size = 36,
  active = false,
  inverted = false,
  className = '',
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const gradBg = `leo-bg-${uid}`;
  const gradWave = `leo-wave-${uid}`;

  const bgStart = inverted ? '#0B0F0C' : '#181E1A';
  const bgEnd = inverted ? '#070A08' : '#0B0F0C';
  const strokeMain = inverted ? '#C4F135' : '#F4F7F4';
  const accentColor = '#C4F135';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      data-testid="leo-brand-logo"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id={gradBg} x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={bgStart} />
          <stop offset="100%" stopColor={bgEnd} />
        </linearGradient>
        <linearGradient id={gradWave} x1="18" y1="16" x2="46" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F4F7F4" />
          <stop offset="100%" stopColor="#B8C2BC" />
        </linearGradient>
      </defs>

      {/* Matte Obsidian Squircle Tile */}
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="18"
        fill={`url(#${gradBg})`}
        stroke={active ? accentColor : 'rgba(255,255,255,0.14)'}
        strokeWidth={active ? '2.2' : '1.4'}
      />

      {/* Subtle Inner Acoustic Ring */}
      <circle
        cx="32"
        cy="32"
        r="21"
        stroke={active ? 'rgba(196,241,53,0.28)' : 'rgba(255,255,255,0.06)'}
        strokeWidth="1.2"
      />

      {/* Sculpted Geometric "L" Spine + Harmonized Voice Bars */}
      <path
        d="M 21 19 L 21 41 C 21 43.2 22.8 45 25 45 L 41 45"
        stroke={inverted ? strokeMain : `url(#${gradWave})`}
        strokeWidth="4.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Paired Acoustic Equalizer Harmonics */}
      <path
        d="M 31 24 L 31 37"
        stroke={accentColor}
        strokeWidth="4.2"
        strokeLinecap="round"
      />
      <path
        d="M 40 28.5 L 40 37"
        stroke={inverted ? '#F4F7F4' : '#C8D0CA'}
        strokeWidth="4.2"
        strokeLinecap="round"
      />

      {/* Precision Electric-Lime Voice Spark */}
      <circle cx="40" cy="20.5" r="3" fill={accentColor} />
    </svg>
  );
};
