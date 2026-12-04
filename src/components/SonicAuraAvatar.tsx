import React, { useId } from 'react';
import type { SonicAuraProfile } from '../services/sonicAura';

interface SonicAuraAvatarProps {
  aura: SonicAuraProfile;
  initials: string;
  size?: number;
  className?: string;
}

function buildOrganicRingPath(harmonics: readonly number[], cx: number, cy: number, baseR: number): string {
  const n = harmonics.length;
  const pts = harmonics.map((h, i) => {
    const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
    const r = baseR * h;
    return { x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r };
  });

  if (pts.length === 0) return '';
  let d = '';
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const mx1 = (p0.x + p1.x) / 2;
    const my1 = (p0.y + p1.y) / 2;
    const mx2 = (p1.x + p2.x) / 2;
    const my2 = (p1.y + p2.y) / 2;
    if (i === 0) d += `M ${mx1.toFixed(1)} ${my1.toFixed(1)}`;
    d += ` Q ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}, ${mx2.toFixed(1)} ${my2.toFixed(1)}`;
  }
  return `${d} Z`;
}

/**
 * TAKT v5.0 Signature Generative Sonic Aura Ring Avatar.
 */
export const SonicAuraAvatar: React.FC<SonicAuraAvatarProps> = ({
  aura,
  initials,
  size = 76,
  className = '',
}) => {
  const gradId = useId();
  const outerPath = buildOrganicRingPath(aura.harmonics, 50, 50, 39);
  const innerPath = buildOrganicRingPath(
    aura.harmonics.map((h, i) => 0.88 + (h - 0.95) * (i % 2 === 0 ? 0.7 : -0.7)),
    50,
    50,
    33
  );

  return (
    <div
      style={{ width: size, height: size }}
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${className}`}
      title={`Sonic Aura: ${aura.label} · ${aura.avgBpm} BPM`}
    >
      <svg viewBox="0 0 100 100" className="w-full h-full overflow-visible">
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={aura.primaryHex} />
            <stop offset="100%" stopColor={aura.secondaryHex} />
          </linearGradient>
        </defs>
        <path
          d={outerPath}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="3.2"
          opacity="0.92"
        />
        <path
          d={innerPath}
          fill={aura.primaryHex}
          fillOpacity="0.14"
          stroke={aura.glowHex}
          strokeWidth="1.6"
          opacity="0.7"
        />
      </svg>
      <span className="absolute font-display font-bold text-[#FFFFFF]" style={{ fontSize: Math.round(size * 0.26) }}>
        {initials.slice(0, 2).toUpperCase()}
      </span>
    </div>
  );
};
