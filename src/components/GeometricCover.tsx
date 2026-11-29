import React from 'react';

interface GeometricCoverProps {
  seed: string;
  label?: string;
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

/**
 * Deterministic 0-byte Acoustic Lounge SVG cover art.
 * Replaces external images completely when Extra Data Saver mode is active.
 */
export const GeometricCover: React.FC<GeometricCoverProps> = ({
  seed,
  label,
  size = 'sm',
  isActive = false,
  className = '',
}) => {
  const h = hashSeed(seed);
  const patternType = h % 5;
  const accentSlot = (h >> 3) % 4;
  const code = String((h % 89) + 10);

  return (
    <div
      className={`relative overflow-hidden bg-[#0D1017] border border-white/[0.06] flex items-center justify-center select-none ${className}`}
      aria-label={label ? `Sampul geometris ${label}` : 'Sampul geometris'}
    >
      <svg viewBox="0 0 100 100" className="w-full h-full block" aria-hidden="true">
        <rect width="100" height="100" fill="#0D1017" />

        {/* Pattern 0: Acoustic Perforation Matrix */}
        {patternType === 0 && (
          <g>
            {Array.from({ length: 6 }).map((_, r) =>
              Array.from({ length: 6 }).map((__, c) => {
                const idx = r * 6 + c;
                const isGold = isActive
                  ? r === 2 && c >= 1 && c <= 4
                  : idx === (h % 24) + 6;
                return (
                  <circle
                    key={`${r}-${c}`}
                    cx={17 + c * 13.2}
                    cy={17 + r * 13.2}
                    r={2.6}
                    fill={isGold ? '#E5B980' : (r + c) % 2 === 0 ? '#242A38' : '#181C26'}
                  />
                );
              })
            )}
          </g>
        )}

        {/* Pattern 1: Concentric Vinyl Grooves */}
        {patternType === 1 && (
          <g>
            <circle cx="50" cy="50" r="40" fill="none" stroke="#1A1F2B" strokeWidth="1.2" />
            <circle cx="50" cy="50" r="31" fill="none" stroke="#222836" strokeWidth="1.2" />
            <circle cx="50" cy="50" r="22" fill="none" stroke="#2B3345" strokeWidth="1.4" />
            <circle cx="50" cy="50" r="13" fill="none" stroke={isActive ? '#E5B980' : '#3A4358'} strokeWidth="1.8" />
            <circle cx="50" cy="50" r="4.5" fill="#E5B980" />
            <line
              x1="50"
              y1="50"
              x2={accentSlot % 2 === 0 ? '82' : '18'}
              y2="18"
              stroke="#E5B980"
              strokeOpacity="0.7"
              strokeWidth="1.4"
            />
          </g>
        )}

        {/* Pattern 2: Harmonic Lounge Bars */}
        {patternType === 2 && (
          <g>
            {[0, 1, 2, 3, 4, 5, 6].map((i) => {
              const barH = 18 + (((h >> (i * 2)) % 5) * 12);
              const highlight = i === accentSlot + 1 || (isActive && i === 3);
              return (
                <rect
                  key={i}
                  x={12 + i * 11.5}
                  y={84 - barH}
                  width="6.5"
                  rx="3.25"
                  height={barH}
                  fill={highlight ? '#E5B980' : '#1E2432'}
                />
              );
            })}
            <line x1="10" y1="84" x2="90" y2="84" stroke="#2D3546" strokeWidth="1.2" />
          </g>
        )}

        {/* Pattern 3: Acoustic Curve & Node */}
        {patternType === 3 && (
          <g>
            <path
              d="M12 72 C 30 22, 65 24, 88 54"
              fill="none"
              stroke="#273043"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <path
              d="M12 58 C 34 26, 62 32, 86 24"
              fill="none"
              stroke={isActive ? '#E5B980' : '#475569'}
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <circle cx={accentSlot % 2 === 0 ? 74 : 28} cy={accentSlot < 2 ? 32 : 62} r="7" fill="#E5B980" />
          </g>
        )}

        {/* Pattern 4: Louvered Acoustic Panel */}
        {patternType === 4 && (
          <g>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <rect
                key={i}
                x="12"
                y={14 + i * 13}
                width={i === accentSlot + 1 ? 52 : 76}
                height="5.5"
                rx="2.75"
                fill={i === accentSlot + 1 || (isActive && i === 2) ? '#E5B980' : '#1E2330'}
              />
            ))}
          </g>
        )}
      </svg>

      {size === 'lg' && (
        <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between font-mono text-[10px] tracking-wider text-[#94A3B8]">
          <span>TK-{code}</span>
          <span className={isActive ? 'text-[#E5B980]' : ''}>0 KB SVG</span>
        </div>
      )}
    </div>
  );
};
