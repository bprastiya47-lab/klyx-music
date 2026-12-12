import React from 'react';
import { Music2 } from 'lucide-react';

interface GeometricCoverProps {
  seed: string;
  label?: string;
  artist?: string;
  accentColor?: string;
  size?: 'sm' | 'md' | 'lg';
  isActive?: boolean;
  className?: string;
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

const COVER_PALETTES: readonly [string, string, string][] = [
  ['#1E1B4B', '#312E81', '#6366F1'], // Deep Indigo
  ['#3B0764', '#581C87', '#A855F7'], // Royal Violet
  ['#4C0519', '#881337', '#F43F5E'], // Crimson Rose
  ['#172554', '#1E3A8A', '#3B82F6'], // Midnight Cobalt
  ['#042F2E', '#115E59', '#14B8A6'], // Deep Teal
  ['#451A03', '#78350F', '#F59E0B'], // Warm Amber
  ['#18181B', '#27272A', '#71717A'], // Obsidian Slate
  ['#064E3B', '#065F46', '#10B981'], // Forest Emerald
];

function extractInitials(label?: string, artist?: string): string {
  const source = (artist || label || '').trim();
  if (!source) return '';
  const words = source
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase();
}

/**
 * Sleek tonal album cover fallback (used in Extra Data Saver mode, synthetic Studio tracks,
 * or when all remote cover images are unreachable offline).
 */
export const GeometricCover: React.FC<GeometricCoverProps> = ({
  seed,
  label,
  artist,
  size = 'sm',
  isActive = false,
  className = '',
}) => {
  const h = hashSeed(seed || label || 'klyx');
  const [from, via, glow] = COVER_PALETTES[h % COVER_PALETTES.length];
  const initials = extractInitials(label, artist);

  return (
    <div
      className={`relative aspect-square shrink-0 overflow-hidden border border-white/[0.06] flex items-center justify-center select-none ${className}`}
      style={{
        background: `radial-gradient(circle at 28% 22%, ${glow}55 0%, ${via} 46%, ${from} 100%)`,
        contain: 'layout paint',
      }}
      aria-label={label ? `Sampul ${label}` : 'Sampul musik'}
    >
      {/* Subtle vinyl sheen */}
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-25"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, transparent 24%, rgba(255,255,255,0.16) 25%, transparent 26%, transparent 56%, rgba(255,255,255,0.10) 57%, transparent 58%)',
        }}
      />

      {/* Clean center disc emblem */}
      <div
        className={`relative z-10 rounded-full flex items-center justify-center backdrop-blur-sm border ${
          isActive
            ? 'bg-white/20 border-white/40 text-white'
            : 'bg-black/25 border-white/15 text-white/85'
        } ${
          size === 'lg'
            ? 'w-16 h-16'
            : size === 'md'
              ? 'w-11 h-11'
              : 'w-7 h-7'
        }`}
      >
        {size === 'sm' ? (
          <Music2 className="w-3.5 h-3.5" />
        ) : initials ? (
          <span
            className={`font-display font-bold tracking-tight ${
              size === 'lg' ? 'text-xl' : 'text-sm'
            }`}
          >
            {initials}
          </span>
        ) : (
          <Music2 className={size === 'lg' ? 'w-7 h-7' : 'w-5 h-5'} />
        )}
      </div>

      {size === 'lg' && label && (
        <div className="absolute bottom-3 left-3.5 right-3.5 z-10 text-left">
          <p className="text-xs font-semibold text-white/90 truncate">{label}</p>
          {artist && <p className="text-[10.5px] text-white/60 truncate">{artist}</p>}
        </div>
      )}
    </div>
  );
};
