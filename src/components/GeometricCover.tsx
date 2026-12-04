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
 * Deterministic 0-byte Swiss Acoustic SVG cover art (Braun / Dieter Rams grille geometry).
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
      className={`relative overflow-hidden bg-[#101812] border border-white/[0.06] flex items-center justify-center select-none ${className}`}
      aria-label={label ? `Sampul akustik ${label}` : 'Sampul akustik'}
    >
      <svg viewBox="0 0 100 100" className="w-full h-full block" aria-hidden="true">
        <rect width="100" height="100" fill="#101812" />

        {/* Pattern 0: Acoustic Perforation Matrix */}
        {patternType === 0 && (
          <g>
            {Array.from({ length: 6 }).map((_, r) =>
              Array.from({ length: 6 }).map((__, c) => {
                const idx = r * 6 + c;
                const isSignal = isActive
                  ? r === 2 && c >= 1 && c <= 4
                  : idx === (h % 24) + 6;
                return (
                  <circle
                    key={`${r}-${c}`}
                    cx={17 + c * 13.2}
                    cy={17 + r * 13.2}
                    r={2.4}
                    fill={isSignal ? '#FFFFFF' : (r + c) % 2 === 0 ? '#243228' : '#18221B'}
                  />
                );
              })
            )}
          </g>
        )}

        {/* Pattern 1: Concentric Platter Grooves */}
        {patternType === 1 && (
          <g>
            <circle cx="50" cy="50" r="40" fill="none" stroke="#19251D" strokeWidth="1" />
            <circle cx="50" cy="50" r="31" fill="none" stroke="#223227" strokeWidth="1" />
            <circle cx="50" cy="50" r="22" fill="none" stroke="#2C3E32" strokeWidth="1.2" />
            <circle
              cx="50"
              cy="50"
              r="13"
              fill="none"
              stroke={isActive ? '#FFFFFF' : '#405647'}
              strokeWidth="1.4"
            />
            <circle cx="50" cy="50" r="3.5" fill="#FFFFFF" />
            <line
              x1="50"
              y1="50"
              x2={accentSlot % 2 === 0 ? '82' : '18'}
              y2="18"
              stroke="#FFFFFF"
              strokeOpacity="0.85"
              strokeWidth="1.2"
            />
          </g>
        )}

        {/* Pattern 2: Precision Metering Columns */}
        {patternType === 2 && (
          <g>
            {[0, 1, 2, 3, 4, 5, 6].map((i) => {
              const barH = 18 + (((h >> (i * 2)) % 5) * 12);
              const highlight = i === accentSlot + 1 || (isActive && i === 3);
              return (
                <rect
                  key={i}
                  x={13 + i * 11.2}
                  y={84 - barH}
                  width="5.5"
                  rx="2.5"
                  height={barH}
                  fill={highlight ? '#FFFFFF' : '#213026'}
                />
              );
            })}
            <line x1="10" y1="84" x2="90" y2="84" stroke="#2F4235" strokeWidth="1" />
          </g>
        )}

        {/* Pattern 3: Harmonic Phase Curve */}
        {patternType === 3 && (
          <g>
            <path
              d="M12 72 C 30 22, 65 24, 88 54"
              fill="none"
              stroke="#243329"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path
              d="M12 58 C 34 26, 62 32, 86 24"
              fill="none"
              stroke={isActive ? '#FFFFFF' : '#4E6655'}
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <circle
              cx={accentSlot % 2 === 0 ? 74 : 28}
              cy={accentSlot < 2 ? 32 : 62}
              r="5.5"
              fill="#FFFFFF"
            />
          </g>
        )}

        {/* Pattern 4: Louvered Acoustic Grille */}
        {patternType === 4 && (
          <g>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <rect
                key={i}
                x="12"
                y={15 + i * 13}
                width={i === accentSlot + 1 ? 48 : 76}
                height="4.5"
                rx="2"
                fill={i === accentSlot + 1 || (isActive && i === 2) ? '#FFFFFF' : '#202E24'}
              />
            ))}
          </g>
        )}
      </svg>

      {size === 'lg' && (
        <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between font-mono text-[10px] tracking-wider text-white/60">
          <span>TK-{code}</span>
          <span className={isActive ? 'text-[var(--takt-accent)]' : ''}>0 KB SVG</span>
        </div>
      )}
    </div>
  );
};
