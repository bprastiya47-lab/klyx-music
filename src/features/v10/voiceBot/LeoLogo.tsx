import React, { useId } from 'react';

interface LeoLogoProps {
  size?: number;
  active?: boolean;
  inverted?: boolean;
  className?: string;
}

/**
 * Custom ReFourX "Leo" Copilot Emblem (Dark Editorial Industrial — Titanium Orb-Drone):
 * Brushed-titanium circular drone shell framing an obsidian optical visor
 * with crisp #C4F135 electric-lime acoustic eyes and status spark.
 */
export const LeoLogo: React.FC<LeoLogoProps> = ({
  size = 36,
  active = false,
  inverted = false,
  className = '',
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const gradShell = `leo-shell-${uid}`;
  const gradVisor = `leo-visor-${uid}`;

  const accentColor = '#C4F135';
  const shellStroke = active ? accentColor : inverted ? '#0B0F0C' : 'rgba(255,255,255,0.22)';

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
        <linearGradient id={gradShell} x1="10" y1="8" x2="54" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={inverted ? '#202822' : '#E8EEEA'} />
          <stop offset="52%" stopColor={inverted ? '#121713' : '#AEB8B1'} />
          <stop offset="100%" stopColor={inverted ? '#0B0F0C' : '#4E5852'} />
        </linearGradient>
        <linearGradient id={gradVisor} x1="16" y1="22" x2="48" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#141A16" />
          <stop offset="100%" stopColor="#080B09" />
        </linearGradient>
      </defs>

      {/* Top Precision Antenna Spark */}
      <path d="M32 6V12" stroke={inverted ? '#0B0F0C' : '#C8D0CA'} strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="32" cy="5.5" r="2.6" fill={accentColor} />

      {/* Side Acoustic Ear Pods */}
      <rect x="4" y="27" width="4.5" height="12" rx="2.2" fill={inverted ? '#0B0F0C' : '#8E9690'} />
      <rect x="55.5" y="27" width="4.5" height="12" rx="2.2" fill={inverted ? '#0B0F0C' : '#8E9690'} />

      {/* Brushed-Titanium Orb-Drone Shell */}
      <circle
        cx="32"
        cy="34"
        r="22"
        fill={`url(#${gradShell})`}
        stroke={shellStroke}
        strokeWidth={active ? '2.2' : '1.4'}
      />

      {/* Matte Obsidian Faceplate Visor */}
      <rect
        x="15"
        y="24"
        width="34"
        height="19"
        rx="9.5"
        fill={`url(#${gradVisor})`}
        stroke="rgba(255,255,255,0.12)"
        strokeWidth="1.2"
      />

      {/* Sharp Electric-Lime Optical Eyes */}
      <rect x="21.5" y="30.2" width="7.5" height="6.6" rx="3.3" fill={accentColor} />
      <rect x="35" y="30.2" width="7.5" height="6.6" rx="3.3" fill={accentColor} />

      {/* Precision Voice Bar Chin */}
      <path d="M26 48.5H38" stroke={active ? accentColor : 'rgba(11,15,12,0.55)'} strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
};
