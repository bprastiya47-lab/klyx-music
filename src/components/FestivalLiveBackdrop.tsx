import React, { useEffect, useState } from 'react';
import {
  shouldEnableCelebrationParticles,
  type FestivalThemeId,
} from '../utils/festivalThemes';

export interface FestivalLiveSceneConfig {
  id: FestivalThemeId;
  label: string;
  hasLiveAnimation: boolean;
  /** Primary hero animation cycle duration in seconds (e.g., 25s Santa Sleigh arc). */
  heroCycleSec: number;
  elements: readonly string[];
}

export const FESTIVAL_LIVE_SCENES: Record<FestivalThemeId, FestivalLiveSceneConfig> = {
  none: {
    id: 'none',
    label: 'Standar Obsidian',
    hasLiveAnimation: false,
    heroCycleSec: 0,
    elements: [],
  },
  christmas: {
    id: 'christmas',
    label: 'Natal · Kereta Santa & Salju',
    hasLiveAnimation: true,
    heroCycleSec: 25,
    elements: ['santa-sleigh-arc', 'stardust-trail', 'parallax-snow', 'fairy-lights'],
  },
  'new-year': {
    id: 'new-year',
    label: 'Tahun Baru · Kembang Api Emas',
    hasLiveAnimation: true,
    heroCycleSec: 9,
    elements: ['corner-fireworks', 'champagne-sparks', 'star-shimmer'],
  },
  islamic: {
    id: 'islamic',
    label: 'Ramadan & Idul Fitri · Lentera Fanoos',
    hasLiveAnimation: true,
    heroCycleSec: 7.5,
    elements: ['swaying-fanoos', 'crescent-moon', 'rising-starlight'],
  },
  imlek: {
    id: 'imlek',
    label: 'Imlek · Lampion & Kelopak Meihua',
    hasLiveAnimation: true,
    heroCycleSec: 6.8,
    elements: ['corner-lanterns', 'meihua-petals'],
  },
  'independence-id': {
    id: 'independence-id',
    label: '17 Agustus · Umbul-Umbul Merah Putih',
    hasLiveAnimation: true,
    heroCycleSec: 6,
    elements: ['merdeka-bunting', 'festive-confetti'],
  },
  'nyepi-waisak': {
    id: 'nyepi-waisak',
    label: 'Nyepi & Waisak · Lentera Teratai',
    hasLiveAnimation: true,
    heroCycleSec: 16,
    elements: ['floating-lotus-lanterns', 'amber-motes'],
  },
  birthday: {
    id: 'birthday',
    label: 'Ulang Tahun · Balon & Konfeti',
    hasLiveAnimation: true,
    heroCycleSec: 14,
    elements: ['rising-balloons', 'obsidian-gold-confetti'],
  },
};

export function getFestivalSceneConfig(themeId: FestivalThemeId | null | undefined): FestivalLiveSceneConfig {
  return FESTIVAL_LIVE_SCENES[themeId ?? 'none'] ?? FESTIVAL_LIVE_SCENES.none;
}

export function shouldRenderFestivalLiveBackdrop(opts: {
  themeId: FestivalThemeId | null | undefined;
  liveAnimationsEnabled?: boolean;
  extraDataSaver?: boolean;
  reducedMotion?: boolean;
  batteryLevel?: number | null;
  batteryCharging?: boolean | null;
  documentHidden?: boolean;
}): boolean {
  const scene = getFestivalSceneConfig(opts.themeId);
  if (!scene.hasLiveAnimation) return false;
  if (opts.documentHidden) return false;
  return shouldEnableCelebrationParticles({
    hasActiveFestival: true,
    liveAnimationsEnabled: opts.liveAnimationsEnabled,
    extraDataSaver: opts.extraDataSaver,
    reducedMotion: opts.reducedMotion,
    batteryLevel: opts.batteryLevel,
    batteryCharging: opts.batteryCharging,
  });
}

export interface FestivalLiveBackdropProps {
  themeId: FestivalThemeId | null | undefined;
  liveAnimationsEnabled?: boolean;
  extraDataSaver?: boolean;
  batteryLevel?: number | null;
  batteryCharging?: boolean | null;
}

const SNOW_FAR = [6, 15, 24, 34, 46, 57, 68, 79, 89, 96];
const SNOW_NEAR = [11, 28, 44, 62, 77, 92];
const FAIRY_BULBS = [4, 12, 20, 28, 36, 44, 52, 60, 68, 76, 84, 92, 98];
const MEIHUA_PETALS = [9, 21, 35, 49, 64, 78, 91];
const RISING_MOTES = [10, 24, 38, 53, 69, 84, 93];
const FIREWORK_RAYS = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];

export const FestivalLiveBackdrop: React.FC<FestivalLiveBackdropProps> = React.memo(
  ({
    themeId,
    liveAnimationsEnabled = true,
    extraDataSaver = false,
    batteryLevel = null,
    batteryCharging = null,
  }) => {
    const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
      if (typeof window === 'undefined' || !window.matchMedia) return false;
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    });
    const [isHidden, setIsHidden] = useState<boolean>(() =>
      typeof document !== 'undefined' ? document.hidden : false
    );

    useEffect(() => {
      if (typeof window === 'undefined' || !window.matchMedia) return;
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
      setReducedMotion(mq.matches);
      mq.addEventListener?.('change', onChange);
      return () => mq.removeEventListener?.('change', onChange);
    }, []);

    useEffect(() => {
      if (typeof document === 'undefined') return;
      const onVis = () => setIsHidden(document.hidden);
      document.addEventListener('visibilitychange', onVis);
      return () => document.removeEventListener('visibilitychange', onVis);
    }, []);

    const active = shouldRenderFestivalLiveBackdrop({
      themeId,
      liveAnimationsEnabled,
      extraDataSaver,
      reducedMotion,
      batteryLevel,
      batteryCharging,
      documentHidden: isHidden,
    });

    if (!active || !themeId || themeId === 'none') return null;

    return (
      <div
        aria-hidden="true"
        data-festival-live-backdrop={themeId}
        className="pointer-events-none fixed inset-0 z-[45] overflow-hidden select-none"
      >
        {/* CHRISTMAS: Santa Sleigh + 3 Reindeer arc every 25s, parallax snow, warm-gold fairy lights */}
        {themeId === 'christmas' && (
          <>
            {/* Top warm-gold fairy lights garland */}
            <svg
              viewBox="0 0 1200 44"
              preserveAspectRatio="none"
              className="absolute top-0 left-0 w-full h-11 opacity-80"
            >
              <path
                d="M0,4 Q150,28 300,8 T600,10 T900,10 T1200,4"
                fill="none"
                stroke="rgba(245, 196, 81, 0.45)"
                strokeWidth="1.3"
              />
              {FAIRY_BULBS.map((pct, i) => {
                const x = (pct / 100) * 1200;
                const y = 11 + Math.sin(i * 0.9) * 8;
                const color = i % 3 === 0 ? '#F5C451' : i % 3 === 1 ? '#FFF4CC' : '#34D399';
                return (
                  <g key={`bulb-${i}`} className="rfx-twinkle" style={{ animationDelay: `${i * 0.35}s` }}>
                    <circle cx={x} cy={y} r="7" fill={color} opacity="0.28" />
                    <circle cx={x} cy={y} r="2.6" fill={color} opacity="0.96" />
                  </g>
                );
              })}
            </svg>

            {/* Santa Sleigh & 3 Reindeer silhouette gliding visibly across upper sky every 25s */}
            <div
              className="rfx-santa-flight absolute top-[7vh] left-0 w-[270px] sm:w-[350px] h-20 opacity-95 drop-shadow-[0_2px_12px_rgba(245,196,81,0.4)]"
              style={{ animationDelay: '-2.2s' }}
            >
              <svg viewBox="0 0 360 76" className="w-full h-full overflow-visible">
                <defs>
                  <linearGradient id="rfx-sleigh-gold" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#F5C451" stopOpacity="0.08" />
                    <stop offset="55%" stopColor="#F5C451" stopOpacity="0.82" />
                    <stop offset="100%" stopColor="#FFF7DB" stopOpacity="1" />
                  </linearGradient>
                </defs>
                {/* Stardust trail behind sleigh */}
                <path
                  d="M0,46 Q56,39 108,44"
                  fill="none"
                  stroke="url(#rfx-sleigh-gold)"
                  strokeWidth="2.4"
                  strokeDasharray="4 6"
                  opacity="0.88"
                />
                {[14, 34, 54, 74, 92].map((sx, idx) => (
                  <circle
                    key={`sd-${idx}`}
                    cx={sx}
                    cy={43 + (idx % 2 === 0 ? -5 : 4)}
                    r={idx % 2 === 0 ? 2.1 : 1.4}
                    fill={idx % 2 === 0 ? '#FFF7DB' : '#F5C451'}
                    className="rfx-twinkle"
                    style={{ animationDelay: `${idx * 0.25}s` }}
                  />
                ))}
                {/* Sleigh + Santa silhouette */}
                <g fill="#FFF2CC" opacity="0.96">
                  {/* Runners */}
                  <path
                    d="M106,50 L164,50 Q174,50 177,42"
                    fill="none"
                    stroke="#F5C451"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                  <path d="M122,49 L124,44 M152,49 L154,44" stroke="#F5C451" strokeWidth="1.8" />
                  {/* Sleigh body */}
                  <path d="M111,44 L116,28 Q124,36 142,36 L162,33 L169,44 Z" fill="#F5C451" />
                  {/* Gift sack */}
                  <circle cx="126" cy="27" r="6.5" fill="#F8E7B9" />
                  {/* Santa body + crimson hat */}
                  <circle cx="144" cy="25" r="4.8" fill="#FFF7DB" />
                  <path d="M139,21 L146,13 L149,21 Z" fill="#EF4444" />
                  <circle cx="146.5" cy="13" r="1.6" fill="#FFFFFF" />
                  {/* Reins */}
                  <path
                    d="M150,29 Q198,35 236,30 M165,36 Q230,39 306,27"
                    fill="none"
                    stroke="rgba(245, 196, 81, 0.7)"
                    strokeWidth="1.1"
                  />
                </g>
                {/* Trio of leaping Reindeer silhouettes */}
                {[200, 248, 296].map((rx, idx) => (
                  <g
                    key={`reindeer-${idx}`}
                    transform={`translate(${rx}, ${idx === 0 ? 24 : idx === 1 ? 20 : 17})`}
                    fill="#FFF4D6"
                    opacity={idx === 2 ? 0.98 : 0.9}
                  >
                    <ellipse cx="14" cy="14" rx="10.5" ry="4.6" transform="rotate(-8 14 14)" />
                    <path d="M21,11 L26,4 L31.5,5 L27.5,10 Z" />
                    {/* Antlers */}
                    <path
                      d="M25,4 L22,-2 M25,4 L27,-2 M23,0 L20,0"
                      stroke="#F5C451"
                      strokeWidth="1.3"
                      strokeLinecap="round"
                    />
                    {/* Leaping legs */}
                    <path
                      d="M7,16 L1,24 M11,17 L8,25 M19,15 L26,22 M22,14 L30,19"
                      stroke="#FFF4D6"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                    />
                    {/* Glowing lead Rudolph nose */}
                    {idx === 2 && (
                      <>
                        <circle cx="32" cy="5.5" r="4.5" fill="#EF4444" opacity="0.35" />
                        <circle cx="32" cy="5.5" r="2.1" fill="#F87171" />
                      </>
                    )}
                  </g>
                ))}
              </svg>
            </div>

            {/* Two-depth parallax snowfall */}
            {SNOW_FAR.map((leftPct, i) => (
              <span
                key={`sf-${i}`}
                className="rfx-snow-flake absolute top-0 rounded-full bg-white/45"
                style={{
                  left: `${leftPct}%`,
                  width: '3px',
                  height: '3px',
                  ['--rfx-dur' as string]: `${13 + (i % 4) * 2.5}s`,
                  ['--rfx-delay' as string]: `${-(i * 1.9)}s`,
                  ['--rfx-dx' as string]: `${i % 2 === 0 ? 18 : -16}px`,
                }}
              />
            ))}
            {SNOW_NEAR.map((leftPct, i) => (
              <span
                key={`sn-${i}`}
                className="rfx-snow-flake absolute top-0 rounded-full bg-white/70"
                style={{
                  left: `${leftPct}%`,
                  width: '5px',
                  height: '5px',
                  ['--rfx-dur' as string]: `${8.5 + (i % 3) * 1.8}s`,
                  ['--rfx-delay' as string]: `${-(i * 1.6)}s`,
                  ['--rfx-dx' as string]: `${i % 2 === 0 ? 28 : -24}px`,
                }}
              />
            ))}
          </>
        )}

        {/* NEW YEAR: Subtle corner champagne-gold & electric-lime fireworks */}
        {themeId === 'new-year' && (
          <>
            {[
              { pos: 'top-[8%] left-[8%]', color: '#F5C451', delay: '0s', size: 112 },
              { pos: 'top-[12%] right-[10%]', color: '#C4F135', delay: '3.2s', size: 124 },
              { pos: 'top-[26%] right-[22%]', color: '#FFF3C4', delay: '6.1s', size: 88 },
            ].map((fw, idx) => (
              <div
                key={`fw-${idx}`}
                className={`rfx-firework-burst absolute ${fw.pos}`}
                style={{
                  width: `${fw.size}px`,
                  height: `${fw.size}px`,
                  animationDelay: fw.delay,
                }}
              >
                <svg viewBox="0 0 120 120" className="w-full h-full overflow-visible">
                  {FIREWORK_RAYS.map((deg) => (
                    <g key={deg} transform={`rotate(${deg} 60 60)`}>
                      <line
                        x1="60"
                        y1="42"
                        x2="60"
                        y2="14"
                        stroke={fw.color}
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        opacity="0.72"
                      />
                      <circle cx="60" cy="10" r="2" fill={fw.color} opacity="0.88" />
                    </g>
                  ))}
                  <circle cx="60" cy="60" r="5" fill={fw.color} opacity="0.35" />
                </svg>
              </div>
            ))}
            {RISING_MOTES.map((leftPct, i) => (
              <span
                key={`ny-star-${i}`}
                className="rfx-twinkle absolute rounded-full"
                style={{
                  left: `${leftPct}%`,
                  top: `${8 + (i % 4) * 14}%`,
                  width: i % 2 === 0 ? '3px' : '2px',
                  height: i % 2 === 0 ? '3px' : '2px',
                  backgroundColor: i % 2 === 0 ? '#F5C451' : '#C4F135',
                  animationDelay: `${i * 0.6}s`,
                }}
              />
            ))}
          </>
        )}

        {/* ISLAMIC (Ramadan & Idul Fitri): Swinging gold fanoos lanterns, crescent moon, rising warm starlight */}
        {themeId === 'islamic' && (
          <>
            {[
              { left: '7%', cord: 34, scale: 1, delay: '0s' },
              { left: '16%', cord: 56, scale: 0.78, delay: '1.2s' },
              { right: '8%', cord: 40, scale: 0.96, delay: '0.6s' },
            ].map((lantern, idx) => (
                <div
                  key={`fanoos-${idx}`}
                  className="rfx-lantern-sway absolute top-0 origin-top opacity-85 drop-shadow-[0_4px_12px_rgba(245,196,81,0.3)]"
                  style={{
                    left: lantern.left,
                    right: lantern.right,
                    animationDelay: lantern.delay,
                  }}
                >
                  <svg
                    width={Math.round(44 * lantern.scale)}
                    height={Math.round((lantern.cord + 56) * lantern.scale)}
                    viewBox={`0 0 42 ${lantern.cord + 56}`}
                  >
                    <line
                      x1="21"
                      y1="0"
                      x2="21"
                      y2={lantern.cord}
                      stroke="rgba(245, 196, 81, 0.72)"
                      strokeWidth="1.3"
                    />
                    <g transform={`translate(0, ${lantern.cord})`}>
                      <path
                        d="M21,2 L27,10 L30,28 L24,44 L18,44 L12,28 L15,10 Z"
                        fill="rgba(245, 196, 81, 0.24)"
                        stroke="#F5C451"
                        strokeWidth="1.4"
                      />
                      <ellipse cx="21" cy="24" rx="5.5" ry="9.5" fill="#F5C451" opacity="0.62" />
                      <path d="M16,44 L26,44 L21,50 Z" fill="#F5C451" opacity="0.85" />
                    </g>
                  </svg>
                </div>
              ))}
            {/* Glowing golden crescent moon top-right */}
            <div className="rfx-twinkle absolute top-8 right-[18%] opacity-80 drop-shadow-[0_0_12px_rgba(245,196,81,0.45)]">
              <svg width="42" height="42" viewBox="0 0 36 36">
                <path
                  d="M23,5 A13,13 0 1,0 31,24 A10,10 0 1,1 23,5 Z"
                  fill="#F5C451"
                />
                <circle cx="27" cy="11" r="1.8" fill="#FFF7DB" />
              </svg>
            </div>
            {/* Slow rising warm starlight motes */}
            {RISING_MOTES.map((leftPct, i) => (
              <span
                key={`rm-${i}`}
                className="rfx-mote-rise absolute bottom-0 rounded-full"
                style={{
                  left: `${leftPct}%`,
                  width: i % 2 === 0 ? '3.5px' : '2.5px',
                  height: i % 2 === 0 ? '3.5px' : '2.5px',
                  backgroundColor: i % 2 === 0 ? '#F5C451' : '#34D399',
                  ['--rfx-dur' as string]: `${13 + (i % 3) * 3}s`,
                  ['--rfx-delay' as string]: `${-(i * 2.1)}s`,
                }}
              />
            ))}
          </>
        )}

        {/* IMLEK: Corner swaying red-gold lanterns + drifting meihua petals */}
        {themeId === 'imlek' && (
          <>
            {[
              { side: 'left-4 sm:left-8', delay: '0s' },
              { side: 'right-4 sm:right-8', delay: '1.1s' },
            ].map((item, idx) => (
              <div
                key={`imlek-l-${idx}`}
                className={`rfx-lantern-sway absolute top-0 ${item.side} origin-top opacity-88 drop-shadow-[0_4px_14px_rgba(239,68,68,0.38)]`}
                style={{ animationDelay: item.delay }}
              >
                <svg width="52" height="102" viewBox="0 0 48 96">
                  <line x1="24" y1="0" x2="24" y2="20" stroke="#F5C451" strokeWidth="1.5" />
                  <rect x="17" y="18" width="14" height="5" rx="1.5" fill="#F5C451" />
                  <ellipse
                    cx="24"
                    cy="44"
                    rx="18"
                    ry="21"
                    fill="rgba(220, 38, 38, 0.62)"
                    stroke="#F5C451"
                    strokeWidth="1.4"
                  />
                  <ellipse
                    cx="24"
                    cy="44"
                    rx="9"
                    ry="20"
                    fill="none"
                    stroke="rgba(245, 196, 81, 0.72)"
                    strokeWidth="1.1"
                  />
                  <rect x="18" y="64" width="12" height="4" rx="1" fill="#F5C451" />
                  <line x1="24" y1="68" x2="24" y2="90" stroke="#F5C451" strokeWidth="1.6" />
                  <circle cx="24" cy="74" r="2.4" fill="#EF4444" />
                </svg>
              </div>
            ))}
            {MEIHUA_PETALS.map((leftPct, i) => (
              <span
                key={`petal-${i}`}
                className="rfx-petal-drift absolute top-0 rounded-tl-full rounded-br-full"
                style={{
                  left: `${leftPct}%`,
                  width: '8px',
                  height: '5px',
                  backgroundColor: i % 2 === 0 ? 'rgba(251, 182, 206, 0.52)' : 'rgba(245, 196, 81, 0.48)',
                  ['--rfx-dur' as string]: `${12 + (i % 4) * 2.2}s`,
                  ['--rfx-delay' as string]: `${-(i * 1.8)}s`,
                  ['--rfx-dx' as string]: `${i % 2 === 0 ? 44 : -38}px`,
                }}
              />
            ))}
          </>
        )}

        {/* INDEPENDENCE ID (17 Agustus): Waving red-white bunting & festive confetti */}
        {themeId === 'independence-id' && (
          <>
            <svg
              viewBox="0 0 1200 54"
              preserveAspectRatio="none"
              className="rfx-bunting-wave absolute top-0 left-0 w-full h-12 opacity-80"
            >
              <path
                d="M0,4 Q300,26 600,8 T1200,6"
                fill="none"
                stroke="rgba(255,255,255,0.42)"
                strokeWidth="1.4"
              />
              {Array.from({ length: 14 }).map((_, i) => {
                const x = 40 + i * 84;
                const isRed = i % 2 === 0;
                return (
                  <polygon
                    key={`pennant-${i}`}
                    points={`${x},10 ${x + 32},12 ${x + 16},36`}
                    fill={isRed ? 'rgba(239, 68, 68, 0.85)' : 'rgba(255, 255, 255, 0.78)'}
                  />
                );
              })}
            </svg>
            {MEIHUA_PETALS.map((leftPct, i) => (
              <span
                key={`id-conf-${i}`}
                className="rfx-petal-drift absolute top-0 rounded-[2px]"
                style={{
                  left: `${leftPct}%`,
                  width: '7px',
                  height: '4.5px',
                  backgroundColor: i % 2 === 0 ? 'rgba(239, 68, 68, 0.78)' : 'rgba(255, 255, 255, 0.75)',
                  ['--rfx-dur' as string]: `${11 + (i % 3) * 2.5}s`,
                  ['--rfx-delay' as string]: `${-(i * 1.6)}s`,
                  ['--rfx-dx' as string]: `${i % 2 === 0 ? 30 : -28}px`,
                }}
              />
            ))}
          </>
        )}

        {/* NYEPI & WAISAK: Floating soft amber glowing lotus lanterns */}
        {themeId === 'nyepi-waisak' && (
          <>
            {[12, 31, 56, 78, 89].map((leftPct, i) => (
              <div
                key={`lotus-${i}`}
                className="rfx-mote-rise absolute bottom-0 opacity-85 drop-shadow-[0_0_10px_rgba(251,191,36,0.4)]"
                style={{
                  left: `${leftPct}%`,
                  ['--rfx-dur' as string]: `${16 + (i % 3) * 3.5}s`,
                  ['--rfx-delay' as string]: `${-(i * 3.2)}s`,
                }}
              >
                <svg width="34" height="30" viewBox="0 0 28 24">
                  <ellipse cx="14" cy="14" rx="11" ry="6" fill="rgba(251, 191, 36, 0.25)" />
                  <path
                    d="M14,4 Q18,10 14,17 Q10,10 14,4 Z"
                    fill="rgba(251, 191, 36, 0.85)"
                  />
                  <path
                    d="M14,17 Q7,12 5,7 Q11,11 14,17 Z M14,17 Q21,12 23,7 Q17,11 14,17 Z"
                    fill="rgba(196, 181, 253, 0.72)"
                  />
                </svg>
              </div>
            ))}
          </>
        )}

        {/* BIRTHDAY: Gently rising balloons & obsidian-gold / electric-lime confetti */}
        {themeId === 'birthday' && (
          <>
            {[10, 26, 74, 88].map((leftPct, i) => (
              <div
                key={`bday-b-${i}`}
                className="rfx-mote-rise absolute bottom-0 opacity-75"
                style={{
                  left: `${leftPct}%`,
                  ['--rfx-dur' as string]: `${14 + (i % 2) * 3.5}s`,
                  ['--rfx-delay' as string]: `${-(i * 3.1)}s`,
                }}
              >
                <svg width="28" height="50" viewBox="0 0 24 44">
                  <ellipse
                    cx="12"
                    cy="14"
                    rx="9"
                    ry="11"
                    fill={i % 2 === 0 ? 'rgba(196, 241, 53, 0.5)' : 'rgba(245, 196, 81, 0.52)'}
                    stroke={i % 2 === 0 ? '#C4F135' : '#F5C451'}
                    strokeWidth="1.2"
                  />
                  <path d="M12,25 Q10,33 13,42" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1.1" />
                </svg>
              </div>
            ))}
            {MEIHUA_PETALS.map((leftPct, i) => (
              <span
                key={`bday-c-${i}`}
                className="rfx-petal-drift absolute top-0 rounded-[2px]"
                style={{
                  left: `${leftPct}%`,
                  width: '6px',
                  height: '4px',
                  backgroundColor: i % 2 === 0 ? 'rgba(196, 241, 53, 0.6)' : 'rgba(245, 196, 81, 0.6)',
                  ['--rfx-dur' as string]: `${10.5 + (i % 3) * 2}s`,
                  ['--rfx-delay' as string]: `${-(i * 1.5)}s`,
                  ['--rfx-dx' as string]: `${i % 2 === 0 ? 34 : -30}px`,
                }}
              />
            ))}
          </>
        )}
      </div>
    );
  }
);

FestivalLiveBackdrop.displayName = 'FestivalLiveBackdrop';
