import React from 'react';
import type { FestivalThemeId } from '../../utils/festivalThemes';

interface ThemeAuraProps {
  themeId: FestivalThemeId;
}

/**
 * Layer 1 (z-[1] behind content): Deep atmospheric zenith aurora & horizon glow
 * tuned per festival so the matte-obsidian canvas gains rich seasonal depth
 * without muddying contrast or overriding core palette tokens.
 */
export const FestivalAuraLayer: React.FC<ThemeAuraProps> = React.memo(({ themeId }) => {
  switch (themeId) {
    case 'christmas':
      return (
        <>
          <div
            className="rfx-aurora-drift absolute -top-24 inset-x-[-10%] h-[340px]"
            style={{
              background:
                'radial-gradient(ellipse 62% 55% at 22% 18%, rgba(21,128,61,0.22), transparent 68%), radial-gradient(ellipse 58% 50% at 78% 12%, rgba(245,196,81,0.16), transparent 70%), radial-gradient(ellipse 46% 42% at 50% 8%, rgba(186,230,253,0.12), transparent 66%)',
            }}
          />
          <div
            className="absolute inset-x-0 bottom-0 h-44"
            style={{
              background:
                'linear-gradient(to top, rgba(14,116,144,0.08), transparent 72%)',
            }}
          />
        </>
      );
    case 'new-year':
      return (
        <div
          className="rfx-aurora-drift absolute -top-20 inset-x-[-10%] h-[360px]"
          style={{
            background:
              'radial-gradient(ellipse 55% 52% at 25% 15%, rgba(245,196,81,0.20), transparent 68%), radial-gradient(ellipse 52% 48% at 76% 18%, rgba(37, 99, 235,0.14), transparent 70%), radial-gradient(ellipse 44% 40% at 50% 10%, rgba(56,189,248,0.12), transparent 66%)',
          }}
        />
      );
    case 'islamic':
      return (
        <div
          className="rfx-aurora-drift absolute -top-20 inset-x-[-8%] h-[360px]"
          style={{
            background:
              'radial-gradient(ellipse 56% 52% at 16% 12%, rgba(245,196,81,0.20), transparent 65%), radial-gradient(ellipse 56% 52% at 84% 12%, rgba(16,185,129,0.20), transparent 66%), radial-gradient(ellipse 48% 42% at 50% 6%, rgba(217,119,6,0.10), transparent 64%)',
          }}
        />
      );
    case 'imlek':
      return (
        <div
          className="rfx-aurora-drift absolute -top-20 inset-x-[-8%] h-[360px]"
          style={{
            background:
              'radial-gradient(ellipse 56% 52% at 15% 12%, rgba(220,38,38,0.24), transparent 66%), radial-gradient(ellipse 56% 52% at 85% 12%, rgba(245,196,81,0.20), transparent 68%), radial-gradient(ellipse 44% 38% at 50% 6%, rgba(244,114,182,0.10), transparent 62%)',
          }}
        />
      );
    case 'independence-id':
      return (
        <div
          className="rfx-aurora-drift absolute -top-20 inset-x-[-8%] h-[340px]"
          style={{
            background:
              'radial-gradient(ellipse 58% 50% at 24% 10%, rgba(220,38,38,0.24), transparent 68%), radial-gradient(ellipse 54% 48% at 76% 12%, rgba(248,250,252,0.12), transparent 66%), radial-gradient(ellipse 44% 36% at 50% 4%, rgba(245,196,81,0.12), transparent 60%)',
          }}
        />
      );
    case 'nyepi-waisak':
      return (
        <div
          className="rfx-aurora-drift absolute -top-20 inset-x-[-8%] h-[360px]"
          style={{
            background:
              'radial-gradient(ellipse 58% 52% at 24% 16%, rgba(139,92,246,0.20), transparent 68%), radial-gradient(ellipse 54% 48% at 78% 14%, rgba(251,191,36,0.16), transparent 68%), radial-gradient(ellipse 48% 40% at 50% 10%, rgba(196,181,253,0.10), transparent 66%)',
          }}
        />
      );
    case 'birthday':
      return (
        <div
          className="rfx-aurora-drift absolute -top-20 inset-x-[-8%] h-[360px]"
          style={{
            background:
              'radial-gradient(ellipse 54% 50% at 20% 14%, rgba(37, 99, 235,0.18), transparent 66%), radial-gradient(ellipse 54% 50% at 80% 14%, rgba(245,196,81,0.18), transparent 68%), radial-gradient(ellipse 44% 40% at 50% 12%, rgba(244,114,182,0.12), transparent 64%)',
          }}
        />
      );
    default:
      return null;
  }
});

FestivalAuraLayer.displayName = 'FestivalAuraLayer';

interface SceneProps {
  compact: boolean;
}

/** Tahun Baru — Multi-ring peony & willow fireworks + champagne bokeh + golden star ribbon */
export const NewYearScene: React.FC<SceneProps> = React.memo(({ compact }) => {
  const bursts = [
    { pos: 'left-[7%] top-[9%]', size: 'w-32 h-32 sm:w-44 sm:h-44', delay: '-0.8s', c1: '#F5C451', c2: '#FFF3C4', c3: '#38BDF8' },
    { pos: 'right-[6%] top-[7%]', size: 'w-36 h-36 sm:w-48 sm:h-48', delay: '-3.4s', c1: '#38BDF8', c2: '#FDE68A', c3: '#38BDF8' },
    { pos: 'left-[42%] top-[5%]', size: 'w-28 h-28 sm:w-36 sm:h-36', delay: '-5.9s', c1: '#38BDF8', c2: '#F5C451', c3: '#F472B6' },
    { pos: 'right-[24%] top-[16%]', size: 'w-28 h-28 sm:w-36 sm:h-36', delay: '-7.6s', c1: '#F472B6', c2: '#FDE68A', c3: '#38BDF8' },
  ];

  return (
    <>
      {/* Subtle golden gala star arc along the very top */}
      <svg
        viewBox="0 0 1200 46"
        preserveAspectRatio="none"
        className="rfx-bunting-wave absolute top-0 left-0 w-full h-9 sm:h-11 opacity-75"
      >
        <path d="M0,4 Q300,32 600,6 T1200,4" fill="none" stroke="rgba(245,196,81,0.42)" strokeWidth="1.4" />
        {[120, 260, 420, 600, 780, 940, 1080].map((x, idx) => (
          <g key={`ny-pin-${x}`} transform={`translate(${x}, ${idx % 2 === 0 ? 15 : 22})`}>
            <polygon
              points="0,-5 1.4,-1.4 5,0 1.4,1.4 0,5 -1.4,1.4 -5,0 -1.4,-1.4"
              fill={idx % 2 === 0 ? '#F5C451' : '#38BDF8'}
              className="rfx-twinkle"
              style={{ animationDelay: `${idx * 0.45}s` }}
            />
          </g>
        ))}
      </svg>

      {/* Multi-Ring Peony & Willow Firework Bursts */}
      {bursts.slice(0, compact ? 2 : 4).map((fw, idx) => (
        <svg
          key={`ny-fw-${idx}`}
          viewBox="0 0 140 140"
          className={`rfx-firework-burst absolute ${fw.pos} ${fw.size} drop-shadow-[0_0_16px_rgba(245,196,81,0.35)]`}
          style={{ animationDelay: fw.delay }}
        >
          <defs>
            <radialGradient id={`ny-core-${idx}`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
              <stop offset="38%" stopColor={fw.c1} stopOpacity="0.7" />
              <stop offset="100%" stopColor={fw.c1} stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="70" cy="70" r="22" fill={`url(#ny-core-${idx})`} />
          {/* Outer long willow rays */}
          {Array.from({ length: 16 }).map((_, rIdx) => {
            const angle = (rIdx * 22.5 * Math.PI) / 180;
            const x1 = 70 + Math.cos(angle) * 16;
            const y1 = 70 + Math.sin(angle) * 16;
            const x2 = 70 + Math.cos(angle) * (rIdx % 2 === 0 ? 58 : 44);
            const y2 = 70 + Math.sin(angle) * (rIdx % 2 === 0 ? 58 : 44);
            const tipX = 70 + Math.cos(angle) * (rIdx % 2 === 0 ? 63 : 48);
            const tipY = 70 + Math.sin(angle) * (rIdx % 2 === 0 ? 63 : 48);
            return (
              <g key={`ray-${rIdx}`}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={rIdx % 3 === 0 ? fw.c1 : rIdx % 3 === 1 ? fw.c2 : fw.c3}
                  strokeWidth={rIdx % 2 === 0 ? '2' : '1.4'}
                  strokeLinecap="round"
                  strokeDasharray={rIdx % 2 === 0 ? 'none' : '4 4'}
                />
                <circle
                  cx={tipX}
                  cy={tipY}
                  r={rIdx % 2 === 0 ? 2.4 : 1.7}
                  fill={rIdx % 2 === 0 ? '#FFFBEB' : fw.c3}
                />
              </g>
            );
          })}
          {/* Inner sparkling ring */}
          <circle
            cx="70"
            cy="70"
            r="28"
            fill="none"
            stroke={fw.c2}
            strokeWidth="1.2"
            strokeDasharray="2 7"
            opacity="0.85"
          />
          <circle cx="70" cy="70" r="4.5" fill="#FFFFFF" />
        </svg>
      ))}

      {/* Rising Champagne Gold & Lime Bokeh Sparks along edges */}
      {Array.from({ length: compact ? 8 : 16 }).map((_, i) => {
        const edgeLeft = i % 2 === 0 ? 2 + ((i * 7) % 18) : 80 + ((i * 9) % 18);
        return (
          <span
            key={`ny-spark-${i}`}
            className="rfx-mote-rise absolute bottom-0 rounded-full"
            style={
              {
                left: `${edgeLeft}%`,
                width: `${2.5 + (i % 3) * 1.5}px`,
                height: `${2.5 + (i % 3) * 1.5}px`,
                background: i % 3 === 0 ? '#F5C451' : i % 3 === 1 ? '#38BDF8' : '#FFF7DB',
                boxShadow:
                  i % 3 === 0
                    ? '0 0 10px rgba(245,196,81,0.7)'
                    : '0 0 8px rgba(37, 99, 235,0.6)',
                '--rfx-dur': `${9 + (i % 6) * 1.8}s`,
                '--rfx-delay': `${-(i * 1.1)}s`,
              } as React.CSSProperties
            }
          />
        );
      })}
    </>
  );
});
NewYearScene.displayName = 'NewYearScene';

/** Ramadan & Idul Fitri — Intricate Filigree Fanoos Lanterns, Crescent Hilal, 8-point Stars & Lace Canopy */
export const IslamicScene: React.FC<SceneProps> = React.memo(({ compact }) => {
  const lanterns = [
    { pos: 'left-[3%] sm:left-[4%]', chainH: 52, scale: 1, delay: '0s' },
    { pos: 'left-[13%] sm:left-[12%]', chainH: 26, scale: 0.78, delay: '-2.2s' },
    { pos: 'right-[13%] sm:right-[11%]', chainH: 34, scale: 0.84, delay: '-4.1s' },
    { pos: 'right-[3%] sm:right-[4%]', chainH: 58, scale: 1.05, delay: '-1.5s' },
  ];

  return (
    <>
      {/* Delicate Islamic Pointed-Arch Filigree Canopy along top */}
      <svg
        viewBox="0 0 1200 38"
        preserveAspectRatio="none"
        className="absolute top-0 left-0 w-full h-8 sm:h-10 opacity-45"
      >
        <path
          d="M0,2 Q60,26 120,2 Q180,26 240,2 Q300,26 360,2 Q420,26 480,2 Q540,26 600,2 Q660,26 720,2 Q780,26 840,2 Q900,26 960,2 Q1020,26 1080,2 Q1140,26 1200,2"
          fill="none"
          stroke="#F5C451"
          strokeWidth="1.2"
        />
        <path
          d="M0,0 L1200,0 L1200,6 Q1140,18 1080,6 Q1020,18 960,6 Q900,18 840,6 Q780,18 720,6 Q660,18 600,6 Q540,18 480,6 Q420,18 360,6 Q300,18 240,6 Q180,18 120,6 Q60,18 0,6 Z"
          fill="rgba(245,196,81,0.08)"
        />
      </svg>

      {/* Hanging Filigree Brass Fanoos Lanterns */}
      {(compact ? [lanterns[0], lanterns[3]] : lanterns).map((item, idx) => (
        <div
          key={`fanoos-${idx}`}
          className={`rfx-lantern-sway absolute top-0 ${item.pos} origin-top opacity-92 drop-shadow-[0_6px_18px_rgba(245,196,81,0.38)]`}
          style={{
            animationDelay: item.delay,
            transformOrigin: 'top center',
          }}
        >
          <svg
            viewBox="0 0 64 168"
            style={{
              width: `${Math.round(52 * item.scale)}px`,
              height: `${Math.round((item.chainH + 106) * item.scale)}px`,
            }}
          >
            <defs>
              <radialGradient id={`fanoos-glow-${idx}`} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FFFBEB" stopOpacity="1" />
                <stop offset="45%" stopColor="#F5C451" stopOpacity="0.62" />
                <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
              </radialGradient>
            </defs>
            {/* Gilded chain */}
            <line x1="32" y1="0" x2="32" y2={item.chainH} stroke="#F5C451" strokeWidth="1.8" strokeDasharray="3 2" />
            <circle cx="32" cy={item.chainH + 4} r="4" fill="none" stroke="#F5C451" strokeWidth="1.6" />
            {/* Crown dome */}
            <path
              d={`M32,${item.chainH + 8} Q44,${item.chainH + 14} 46,${item.chainH + 26} L18,${item.chainH + 26} Q20,${item.chainH + 14} 32,${item.chainH + 8} Z`}
              fill="rgba(245,196,81,0.28)"
              stroke="#F5C451"
              strokeWidth="1.6"
            />
            {/* Warm inner glow halo */}
            <circle cx="32" cy={item.chainH + 49} r="22" fill={`url(#fanoos-glow-${idx})`} />
            {/* Lantern body with pointed Islamic arch window */}
            <path
              d={`M18,${item.chainH + 26} L46,${item.chainH + 26} L50,${item.chainH + 66} L42,${item.chainH + 76} L22,${item.chainH + 76} L14,${item.chainH + 66} Z`}
              fill="rgba(16,185,129,0.22)"
              stroke="#F5C451"
              strokeWidth="1.7"
            />
            <path
              d={`M32,${item.chainH + 31} Q40,${item.chainH + 40} 39,${item.chainH + 63} L25,${item.chainH + 63} Q24,${item.chainH + 40} 32,${item.chainH + 31} Z`}
              fill="rgba(255,247,219,0.42)"
              stroke="#FDE68A"
              strokeWidth="1.2"
            />
            {/* Inner flickering flame core */}
            <ellipse
              cx="32"
              cy={item.chainH + 50}
              rx="4.5"
              ry="8"
              fill="#FFFBEB"
              className="rfx-twinkle"
              style={{ animationDelay: `${idx * 0.7}s` }}
            />
            {/* Lower base & finial tassel */}
            <polygon
              points={`22,${item.chainH + 76} 42,${item.chainH + 76} 32,${item.chainH + 86}`}
              fill="#F5C451"
            />
            <line x1="32" y1={item.chainH + 86} x2="32" y2={item.chainH + 100} stroke="#F5C451" strokeWidth="1.6" />
            <circle cx="32" cy={item.chainH + 101} r="2.2" fill="#FDE68A" />
          </svg>
        </div>
      ))}

      {/* Sculpted Golden Hilal Crescent & 8-Point Rub el Hizb Stars */}
      <svg
        viewBox="0 0 110 110"
        className="absolute right-[19%] sm:right-[21%] top-[7vh] w-16 h-16 sm:w-22 sm:h-22 opacity-85 drop-shadow-[0_0_16px_rgba(245,196,81,0.45)]"
      >
        <path
          d="M54,14 A34,34 0 1,0 82,70 A26,26 0 1,1 54,14 Z"
          fill="#F5C451"
        />
        <g transform="translate(76, 30)" className="rfx-twinkle">
          <rect x="-5" y="-5" width="10" height="10" fill="#FFFBEB" />
          <rect x="-5" y="-5" width="10" height="10" fill="#F5C451" transform="rotate(45)" />
        </g>
        <g transform="translate(92, 48)" className="rfx-twinkle" style={{ animationDelay: '1.1s' }}>
          <polygon points="0,-5 1.5,-1.5 5,0 1.5,1.5 0,5 -1.5,1.5 -5,0 -1.5,-1.5" fill="#FDE68A" />
        </g>
      </svg>

      {/* Rising Golden Emerald Dust Motes */}
      {Array.from({ length: compact ? 8 : 14 }).map((_, i) => (
        <span
          key={`islamic-mote-${i}`}
          className="rfx-mote-rise absolute bottom-0 rounded-full"
          style={
            {
              left: `${(i * 11 + 4) % 94}%`,
              width: `${2.5 + (i % 3)}px`,
              height: `${2.5 + (i % 3)}px`,
              background: i % 3 === 0 ? '#10B981' : '#F5C451',
              boxShadow: '0 0 9px rgba(245,196,81,0.6)',
              '--rfx-dur': `${11 + (i % 5) * 2.2}s`,
              '--rfx-delay': `${-(i * 1.4)}s`,
            } as React.CSSProperties
          }
        />
      ))}
    </>
  );
});
IslamicScene.displayName = 'IslamicScene';

/** Imlek — Imperial Crimson & Gold Ribbed Palace Silk Lanterns + Meihua Plum Branches & Petals */
export const ImlekScene: React.FC<SceneProps> = React.memo(({ compact }) => {
  const lanterns = [
    { side: 'left-[2.5%] sm:left-[4%]', chainH: 22, size: 'w-16 sm:w-20', delay: '0s' },
    { side: 'left-[13%] sm:left-[12%]', chainH: 46, size: 'w-12 sm:w-14', delay: '-2.1s' },
    { side: 'right-[13%] sm:right-[12%]', chainH: 42, size: 'w-12 sm:w-14', delay: '-3.6s' },
    { side: 'right-[2.5%] sm:right-[4%]', chainH: 20, size: 'w-16 sm:w-20', delay: '-1.3s' },
  ];

  return (
    <>
      {/* Delicate Meihua (Plum Blossom) Corner Branches */}
      <svg
        viewBox="0 0 220 120"
        className="hidden sm:block absolute top-0 left-0 w-52 h-28 opacity-75"
      >
        <path d="M0,16 Q58,34 114,20 T186,44" fill="none" stroke="#6B3A2E" strokeWidth="2.8" strokeLinecap="round" />
        <path d="M72,27 Q96,48 122,64" fill="none" stroke="#6B3A2E" strokeWidth="2" strokeLinecap="round" />
        {[
          [56, 28, 7],
          [104, 22, 8],
          [148, 30, 6.5],
          [116, 58, 7.5],
          [178, 44, 6],
        ].map(([cx, cy, r], idx) => (
          <g key={`meihua-l-${idx}`} transform={`translate(${cx},${cy})`}>
            {[0, 72, 144, 216, 288].map((deg) => (
              <circle
                key={deg}
                cx={Math.cos((deg * Math.PI) / 180) * (r * 0.55)}
                cy={Math.sin((deg * Math.PI) / 180) * (r * 0.55)}
                r={r * 0.48}
                fill={idx % 2 === 0 ? '#FDA4AF' : '#FB7185'}
              />
            ))}
            <circle cx="0" cy="0" r={r * 0.28} fill="#F5C451" />
          </g>
        ))}
      </svg>

      {/* Imperial Palace Silk Lanterns */}
      {(compact ? [lanterns[0], lanterns[3]] : lanterns).map((item, idx) => (
        <div
          key={`imlek-lantern-${idx}`}
          className={`rfx-lantern-sway absolute top-0 ${item.side} ${item.size} origin-top opacity-94 drop-shadow-[0_6px_18px_rgba(220,38,38,0.45)]`}
          style={{ animationDelay: item.delay }}
        >
          <svg viewBox="0 0 76 150" className="w-full h-auto">
            <defs>
              <radialGradient id={`imlek-silk-${idx}`} cx="45%" cy="40%" r="60%">
                <stop offset="0%" stopColor="#F97316" stopOpacity="0.95" />
                <stop offset="52%" stopColor="#DC2626" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#7F1D1D" stopOpacity="0.95" />
              </radialGradient>
            </defs>
            {/* Hanging gold cord */}
            <line x1="38" y1="0" x2="38" y2={item.chainH} stroke="#F5C451" strokeWidth="2.2" />
            {/* Gold top crown */}
            <rect x="26" y={item.chainH} width="24" height="7" rx="2.5" fill="#F5C451" />
            {/* Ribbed crimson silk lantern body */}
            <ellipse
              cx="38"
              cy={item.chainH + 34}
              rx="26"
              ry="28"
              fill={`url(#imlek-silk-${idx})`}
              stroke="#F5C451"
              strokeWidth="1.6"
            />
            <ellipse
              cx="38"
              cy={item.chainH + 34}
              rx="15"
              ry="28"
              fill="none"
              stroke="rgba(245,196,81,0.58)"
              strokeWidth="1.1"
            />
            <line
              x1="38"
              y1={item.chainH + 6}
              x2="38"
              y2={item.chainH + 62}
              stroke="rgba(245,196,81,0.55)"
              strokeWidth="1"
            />
            {/* Golden auspicious diamond medallion */}
            <polygon
              points={`38,${item.chainH + 22} 49,${item.chainH + 34} 38,${item.chainH + 46} 27,${item.chainH + 34}`}
              fill="#F5C451"
              opacity="0.9"
            />
            <polygon
              points={`38,${item.chainH + 26} 45,${item.chainH + 34} 38,${item.chainH + 42} 31,${item.chainH + 34}`}
              fill="#991B1B"
            />
            {/* Gold base & flowing silk tassels */}
            <rect x="27" y={item.chainH + 61} width="22" height="6.5" rx="2" fill="#F5C451" />
            <circle cx="38" cy={item.chainH + 72} r="3.5" fill="#DC2626" stroke="#F5C451" strokeWidth="1.2" />
            <line x1="34" y1={item.chainH + 75} x2="31" y2={item.chainH + 98} stroke="#F5C451" strokeWidth="1.5" />
            <line x1="38" y1={item.chainH + 75} x2="38" y2={item.chainH + 102} stroke="#EF4444" strokeWidth="2" />
            <line x1="42" y1={item.chainH + 75} x2="45" y2={item.chainH + 98} stroke="#F5C451" strokeWidth="1.5" />
          </svg>
        </div>
      ))}

      {/* Swirling Meihua Pink & Imperial Gold Petals */}
      {Array.from({ length: compact ? 10 : 18 }).map((_, i) => (
        <span
          key={`petal-${i}`}
          className="rfx-petal-drift absolute top-0 rounded-tl-full rounded-br-full"
          style={
            {
              left: `${(i * 11 + 3) % 96}%`,
              width: `${6 + (i % 3) * 2.5}px`,
              height: `${4.5 + (i % 3) * 1.8}px`,
              background:
                i % 3 === 0
                  ? 'rgba(251,113,133,0.85)'
                  : i % 3 === 1
                    ? 'rgba(253,164,175,0.82)'
                    : 'rgba(245,196,81,0.82)',
              '--rfx-dur': `${10 + (i % 5) * 1.8}s`,
              '--rfx-delay': `${-(i * 0.9)}s`,
              '--rfx-dx': `${22 + (i % 4) * 16}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </>
  );
});
ImlekScene.displayName = 'ImlekScene';

/** Dirgahayu RI 17 Agustus — Double-Draped Merah Putih Bunting + Flowing Side Silk Ribbons + Festive Confetti */
export const IndependenceScene: React.FC<SceneProps> = React.memo(({ compact }) => {
  return (
    <>
      {/* Double-Draped Merah Putih Pennant Garlands across top canopy */}
      <svg
        viewBox="0 0 1200 72"
        preserveAspectRatio="none"
        className="rfx-bunting-wave absolute top-0 left-0 w-full h-14 sm:h-16 opacity-90 drop-shadow-[0_4px_12px_rgba(220,38,38,0.28)]"
      >
        <path
          d="M0,4 Q150,38 300,8 T600,10 T900,8 T1200,4"
          fill="none"
          stroke="rgba(245,196,81,0.65)"
          strokeWidth="1.8"
        />
        {Array.from({ length: 24 }).map((_, i) => {
          const x = i * 50 + 8;
          const archPhase = (i % 6) / 6;
          const yOffset = Math.sin(archPhase * Math.PI) * 20;
          const isRed = i % 2 === 0;
          return (
            <polygon
              key={`flag-${i}`}
              points={`${x},${6 + yOffset} ${x + 36},${6 + yOffset} ${x + 18},${38 + yOffset}`}
              fill={isRed ? 'rgba(220,38,38,0.92)' : 'rgba(248,250,252,0.92)'}
              stroke="rgba(245,196,81,0.35)"
              strokeWidth="0.9"
            />
          );
        })}
      </svg>

      {/* Flowing Merah Putih Silk Ribbons along far left & right edges */}
      <svg
        viewBox="0 0 56 260"
        className="rfx-ribbon-wave hidden sm:block absolute left-0 top-12 w-10 h-56 opacity-80"
      >
        <path
          d="M4,0 C24,45 -4,95 18,145 C32,180 8,220 20,255"
          fill="none"
          stroke="#DC2626"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <path
          d="M11,0 C31,45 3,95 25,145 C39,180 15,220 27,255"
          fill="none"
          stroke="#F8FAFC"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
      </svg>
      <svg
        viewBox="0 0 56 260"
        className="rfx-ribbon-wave hidden sm:block absolute right-0 top-12 w-10 h-56 opacity-80"
        style={{ animationDelay: '-2.6s' }}
      >
        <path
          d="M52,0 C32,45 60,95 38,145 C24,180 48,220 36,255"
          fill="none"
          stroke="#DC2626"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <path
          d="M45,0 C25,45 53,95 31,145 C17,180 41,220 29,255"
          fill="none"
          stroke="#F8FAFC"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
      </svg>

      {/* Festive Merah, Putih & Emas Confetti Streamers */}
      {Array.from({ length: compact ? 10 : 18 }).map((_, i) => (
        <span
          key={`id-conf-${i}`}
          className="rfx-petal-drift absolute top-0 rounded-[2px]"
          style={
            {
              left: `${(i * 11 + 5) % 94}%`,
              width: i % 3 === 0 ? '8px' : '5.5px',
              height: i % 3 === 0 ? '4px' : '5.5px',
              background:
                i % 3 === 0
                  ? 'rgba(220,38,38,0.88)'
                  : i % 3 === 1
                    ? 'rgba(248,250,252,0.88)'
                    : 'rgba(245,196,81,0.85)',
              '--rfx-dur': `${10 + (i % 5) * 1.9}s`,
              '--rfx-delay': `${-(i * 1.1)}s`,
              '--rfx-dx': `${(i % 2 === 0 ? 1 : -1) * (16 + (i % 3) * 14)}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </>
  );
});
IndependenceScene.displayName = 'IndependenceScene';

/** Nyepi & Waisak — Luminous Floating Sky Lanterns (Khom Loy), Multi-Petal Sacred Lotus & Starfield */
export const NyepiWaisakScene: React.FC<SceneProps> = React.memo(({ compact }) => {
  const skyLanterns = [
    { left: '6%', dur: '17s', delay: '-2s', size: 28 },
    { left: '16%', dur: '21s', delay: '-9s', size: 22 },
    { left: '84%', dur: '18.5s', delay: '-5s', size: 26 },
    { left: '92%', dur: '22s', delay: '-13s', size: 20 },
  ];

  return (
    <>
      {/* Glowing Waisak Floating Sky Lanterns (Khom Loy) on left & right flanks */}
      {(compact ? [skyLanterns[0], skyLanterns[2]] : skyLanterns).map((ln, idx) => (
        <svg
          key={`waisak-lantern-${idx}`}
          viewBox="0 0 40 54"
          className="rfx-mote-rise absolute bottom-0 drop-shadow-[0_0_12px_rgba(251,191,36,0.5)]"
          style={
            {
              left: ln.left,
              width: `${ln.size}px`,
              height: `${Math.round(ln.size * 1.35)}px`,
              '--rfx-dur': ln.dur,
              '--rfx-delay': ln.delay,
            } as React.CSSProperties
          }
        >
          <defs>
            <radialGradient id={`kl-glow-${idx}`} cx="50%" cy="72%" r="58%">
              <stop offset="0%" stopColor="#FFFBEB" stopOpacity="1" />
              <stop offset="48%" stopColor="#FBBF24" stopOpacity="0.88" />
              <stop offset="100%" stopColor="#D97706" stopOpacity="0.45" />
            </radialGradient>
          </defs>
          <path
            d="M11,10 Q20,2 29,10 L34,36 Q20,44 6,36 Z"
            fill={`url(#kl-glow-${idx})`}
            stroke="#FDE68A"
            strokeWidth="1.2"
          />
          <ellipse cx="20" cy="39" rx="7" ry="2.4" fill="#FFFBEB" opacity="0.92" />
        </svg>
      ))}

      {/* Sculpted Multi-Petal Luminous Sacred Lotus at Upper Right */}
      <svg
        viewBox="0 0 120 84"
        className="rfx-lotus-float absolute right-[5%] top-[7vh] w-24 h-16 sm:w-32 sm:h-22 opacity-85 drop-shadow-[0_0_18px_rgba(196,181,253,0.42)]"
      >
        <defs>
          <radialGradient id="lotus-halo" cx="50%" cy="60%" r="50%">
            <stop offset="0%" stopColor="#FBBF24" stopOpacity="0.55" />
            <stop offset="60%" stopColor="#C4B5FD" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse cx="60" cy="52" rx="52" ry="28" fill="url(#lotus-halo)" />
        {/* Outer petals */}
        <path d="M60,64 Q26,56 12,34 Q36,40 60,64 Z" fill="rgba(167,139,250,0.45)" stroke="#DDD6FE" strokeWidth="1" />
        <path d="M60,64 Q94,56 108,34 Q84,40 60,64 Z" fill="rgba(167,139,250,0.45)" stroke="#DDD6FE" strokeWidth="1" />
        {/* Mid petals */}
        <path d="M60,64 Q36,44 30,18 Q50,32 60,64 Z" fill="rgba(196,181,253,0.62)" stroke="#EDE9FE" strokeWidth="1.1" />
        <path d="M60,64 Q84,44 90,18 Q70,32 60,64 Z" fill="rgba(196,181,253,0.62)" stroke="#EDE9FE" strokeWidth="1.1" />
        {/* Center golden flame petal */}
        <path d="M60,12 Q72,38 60,64 Q48,38 60,12 Z" fill="rgba(251,191,36,0.82)" stroke="#FFFBEB" strokeWidth="1.2" />
        <circle cx="60" cy="50" r="4" fill="#FFFBEB" className="rfx-twinkle" />
      </svg>

      {/* Serene Twinkling Starfield & Violet-Gold Fireflies */}
      {Array.from({ length: compact ? 10 : 18 }).map((_, i) => (
        <span
          key={`nyepi-star-${i}`}
          className="rfx-twinkle absolute rounded-full"
          style={{
            left: `${(i * 11 + 5) % 94}%`,
            top: `${4 + (i % 5) * 9}%`,
            width: `${2.2 + (i % 3)}px`,
            height: `${2.2 + (i % 3)}px`,
            background: i % 2 === 0 ? '#FDE68A' : '#DDD6FE',
            boxShadow: '0 0 8px rgba(251,191,36,0.55)',
            animationDelay: `${(i * 0.42).toFixed(2)}s`,
          }}
        />
      ))}
    </>
  );
});
NyepiWaisakScene.displayName = 'NyepiWaisakScene';

/** Ulang Tahun — Festive Lime & Gold Top Bunting + Glossy 3D Metallic Balloons + Multi-Shape Confetti */
export const BirthdayScene: React.FC<SceneProps> = React.memo(({ compact }) => {
  const balloons = [
    { left: '4%', fill: '#38BDF8', rim: '#ECFCCB', dur: '16s', delay: '-2s', dx: '16px', size: 38 },
    { left: '13%', fill: '#F5C451', rim: '#FEF3C7', dur: '19s', delay: '-7.5s', dx: '-14px', size: 32 },
    { left: '83%', fill: '#F472B6', rim: '#FCE7F3', dur: '17.5s', delay: '-4.2s', dx: '14px', size: 34 },
    { left: '91%', fill: '#38BDF8', rim: '#E0F2FE', dur: '20s', delay: '-11s', dx: '-18px', size: 36 },
  ];

  return (
    <>
      {/* Celebratory Multi-Color Pennant Bunting across top */}
      <svg
        viewBox="0 0 1200 58"
        preserveAspectRatio="none"
        className="rfx-bunting-wave absolute top-0 left-0 w-full h-11 sm:h-13 opacity-85"
      >
        <path
          d="M0,4 Q200,32 400,8 T800,8 T1200,4"
          fill="none"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1.4"
        />
        {Array.from({ length: 20 }).map((_, i) => {
          const x = i * 60 + 10;
          const colors = ['#38BDF8', '#F5C451', '#F472B6', '#38BDF8'];
          const yOff = Math.sin(((i % 7) / 7) * Math.PI) * 16;
          return (
            <polygon
              key={`bday-flag-${i}`}
              points={`${x},${6 + yOff} ${x + 36},${6 + yOff} ${x + 18},${32 + yOff}`}
              fill={colors[i % colors.length]}
              opacity="0.82"
            />
          );
        })}
      </svg>

      {/* Glossy Metallic Balloons with Specular Highlight & Curly Ribbons */}
      {(compact ? [balloons[0], balloons[2]] : balloons).map((b, idx) => (
        <svg
          key={`balloon-${idx}`}
          viewBox="0 0 46 86"
          className="rfx-balloon-rise absolute bottom-0 drop-shadow-[0_6px_14px_rgba(0,0,0,0.45)]"
          style={
            {
              left: b.left,
              width: `${b.size}px`,
              height: `${Math.round(b.size * 1.85)}px`,
              '--rfx-dur': b.dur,
              '--rfx-delay': b.delay,
              '--rfx-dx': b.dx,
            } as React.CSSProperties
          }
        >
          <defs>
            <radialGradient id={`bday-bal-${idx}`} cx="34%" cy="28%" r="68%">
              <stop offset="0%" stopColor={b.rim} stopOpacity="0.98" />
              <stop offset="45%" stopColor={b.fill} stopOpacity="0.92" />
              <stop offset="100%" stopColor={b.fill} stopOpacity="0.58" />
            </radialGradient>
          </defs>
          <ellipse cx="23" cy="24" rx="16" ry="20" fill={`url(#bday-bal-${idx})`} stroke="rgba(255,255,255,0.35)" strokeWidth="1" />
          {/* Specular shine */}
          <ellipse cx="16" cy="16" rx="3.5" ry="6.5" fill="#FFFFFF" opacity="0.55" transform="rotate(-20 16 16)" />
          {/* Knot & curly string */}
          <polygon points="20,44 26,44 23,48" fill={b.fill} />
          <path
            d="M23,48 Q28,58 20,66 T25,84"
            fill="none"
            stroke="rgba(255,255,255,0.55)"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </svg>
      ))}

      {/* Multi-Shape Celebration Confetti */}
      {Array.from({ length: compact ? 12 : 20 }).map((_, i) => (
        <span
          key={`bday-conf-${i}`}
          className={`rfx-petal-drift absolute top-0 ${i % 3 === 0 ? 'rounded-full' : 'rounded-[2px]'}`}
          style={
            {
              left: `${(i * 11 + 4) % 94}%`,
              width: i % 3 === 0 ? '6px' : '8px',
              height: i % 3 === 0 ? '6px' : '4px',
              background:
                i % 4 === 0
                  ? '#38BDF8'
                  : i % 4 === 1
                    ? '#F5C451'
                    : i % 4 === 2
                      ? '#F472B6'
                      : '#38BDF8',
              '--rfx-dur': `${9.5 + (i % 5) * 1.7}s`,
              '--rfx-delay': `${-(i * 0.85)}s`,
              '--rfx-dx': `${(i % 2 === 0 ? 1 : -1) * (18 + (i % 4) * 12)}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </>
  );
});
BirthdayScene.displayName = 'BirthdayScene';
