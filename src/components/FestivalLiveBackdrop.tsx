import React, { useEffect, useState } from 'react';
import type { FestivalThemeId } from '../utils/festivalThemes';
import {
  BirthdayScene,
  FestivalAuraLayer,
  ImlekScene,
  IndependenceScene,
  IslamicScene,
  NewYearScene,
  NyepiWaisakScene,
} from './festival/FestivalThemeScenes';

export interface FestivalLiveSceneConfig {
  id: FestivalThemeId;
  label: string;
  description: string;
  hasLiveAnimation: boolean;
  heroCycleSec: number;
  elements: string[];
  figures: string[];
}

export const FESTIVAL_LIVE_SCENES: Record<FestivalThemeId, FestivalLiveSceneConfig> = {
  christmas: {
    id: 'christmas',
    label: 'Natal & Musim Salju',
    description:
      'Aurora musim dingin, karangan pinus & lampu hangat di atas, Sinterklas + 3 rusa dengan jejak bintang, dan kristal salju berlapis.',
    hasLiveAnimation: true,
    heroCycleSec: 25,
    elements: ['santa-sleigh-arc', 'pine-garland', 'snow-crystal-layers', 'winter-aurora'],
    figures: ['santa-sleigh', 'pine-garland', 'snow-crystal-layers', 'winter-aurora'],
  },
  'new-year': {
    id: 'new-year',
    label: 'Tahun Baru',
    description:
      'Kembang api peoni & willow berlapis emas-lime, pita bintang gala, dan kilau sampanye naik lembut.',
    hasLiveAnimation: true,
    heroCycleSec: 9,
    elements: ['peony-fireworks', 'gala-star-arc', 'champagne-sparks'],
    figures: ['peony-fireworks', 'gala-star-arc', 'champagne-sparks'],
  },
  islamic: {
    id: 'islamic',
    label: 'Ramadan & Idul Fitri',
    description:
      'Lentera fanoos kuningan filigri bergoyang, kubah lengkung emas, bulan sabit hilal, dan bintang delapan sudut.',
    hasLiveAnimation: true,
    heroCycleSec: 12,
    elements: ['filigree-fanoos-lanterns', 'crescent-moon', 'rub-el-hizb-stars', 'gold-motes'],
    figures: ['filigree-fanoos-lanterns', 'crescent-moon', 'rub-el-hizb-stars', 'gold-motes'],
  },
  imlek: {
    id: 'imlek',
    label: 'Imlek',
    description:
      'Lampion sutra istana merah-emas berumbai, ranting bunga meihua, dan kelopak merah muda berkilau.',
    hasLiveAnimation: true,
    heroCycleSec: 12,
    elements: ['palace-silk-lanterns', 'meihua-branches', 'meihua-petals'],
    figures: ['palace-silk-lanterns', 'meihua-branches', 'meihua-petals'],
  },
  'independence-id': {
    id: 'independence-id',
    label: 'Dirgahayu RI',
    description:
      'Umbul-umbul bendera Merah Putih berlapis ganda, pita sutra melambai di sisi layar, dan konfeti emas-merah-putih.',
    hasLiveAnimation: true,
    heroCycleSec: 11,
    elements: ['double-merah-putih-bunting', 'silk-side-ribbons', 'festive-confetti'],
    figures: ['double-merah-putih-bunting', 'silk-side-ribbons', 'festive-confetti'],
  },
  'nyepi-waisak': {
    id: 'nyepi-waisak',
    label: 'Nyepi & Waisak',
    description:
      'Lampion langit Waisak naik tenang, teratai bercahaya multi-kelopak, dan taburan bintang hening.',
    hasLiveAnimation: true,
    heroCycleSec: 16,
    elements: ['sky-lanterns-khom-loy', 'luminous-lotus', 'sanctuary-stars'],
    figures: ['sky-lanterns-khom-loy', 'luminous-lotus', 'sanctuary-stars'],
  },
  birthday: {
    id: 'birthday',
    label: 'Ulang Tahun',
    description:
      'Bendera pesta lime-emas, balon metalik 3D melayang dengan pita keriting, dan konfeti warna meriah.',
    hasLiveAnimation: true,
    heroCycleSec: 14,
    elements: ['party-bunting', 'metallic-balloons', 'confetti-shapes'],
    figures: ['party-bunting', 'metallic-balloons', 'confetti-shapes'],
  },
  none: {
    id: 'none',
    label: 'Nonaktif',
    description: 'Tidak ada ornamen tema aktif.',
    hasLiveAnimation: false,
    heroCycleSec: 0,
    elements: [],
    figures: [],
  },
};

export function getFestivalSceneConfig(
  themeId: FestivalThemeId | null | undefined
): FestivalLiveSceneConfig {
  return FESTIVAL_LIVE_SCENES[themeId ?? 'none'] ?? FESTIVAL_LIVE_SCENES.none;
}

export const getFestivalLiveScene = getFestivalSceneConfig;

export function shouldRenderFestivalLiveBackdrop(opts: {
  themeId: FestivalThemeId | null | undefined;
  liveAnimationsEnabled?: boolean;
  reducedMotion?: boolean;
  extraDataSaver?: boolean;
  ultraBatterySaver?: boolean;
  batteryLevel?: number | null;
  batteryCharging?: boolean | null;
  documentHidden?: boolean;
}): boolean {
  if (!opts.themeId || opts.themeId === 'none') return false;
  if (opts.liveAnimationsEnabled === false) return false;
  if (opts.reducedMotion) return false;
  if (opts.extraDataSaver) return false;
  if (opts.ultraBatterySaver) return false;
  if (
    typeof opts.batteryLevel === 'number' &&
    opts.batteryLevel <= 0.2 &&
    opts.batteryCharging === false
  ) {
    return false;
  }
  if (opts.documentHidden) return false;
  return true;
}

export interface FestivalLiveBackdropProps {
  themeId: FestivalThemeId | null | undefined;
  enabled?: boolean;
  liveAnimationsEnabled?: boolean;
  extraDataSaver?: boolean;
  ultraBatterySaver?: boolean;
  batteryLevel?: number | null;
  batteryCharging?: boolean | null;
}

/**
 * ReFourX v15 Dual-Layer Festival Engine (GPU-only CSS animations):
 * - Layer 1 (z-[1] behind main): Atmospheric festival aurora & horizon tint that softly illuminates
 *   the obsidian canvas behind cards and playlists.
 * - Layer 2 (z-[32] elevated above Beranda & FloatingTopBar): Crisp vector festival ornaments
 *   (Santa sleigh + 3 reindeer, fireworks, filigree Fanoos lanterns, palace Imlek lanterns,
 *   Merah Putih garlands, Waisak sky lanterns & lotus, glossy Birthday balloons) that float
 *   cleanly ABOVE Beranda without ever being covered by content, while staying strictly
 *   pointer-events-none and below MobileBottomNav (z-[35]), DynamicIslandPlayer (z-[45]),
 *   Leo Siaga (z-[85]+), modals (z-[70]+), and SplashIntro (z-[120]).
 */
export const FestivalLiveBackdrop: React.FC<FestivalLiveBackdropProps> = React.memo(
  ({
    themeId,
    enabled = true,
    liveAnimationsEnabled,
    extraDataSaver = false,
    ultraBatterySaver = false,
    batteryLevel = null,
    batteryCharging = null,
  }) => {
    const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    });
    const [docHidden, setDocHidden] = useState<boolean>(() =>
      typeof document !== 'undefined' ? document.hidden : false
    );
    const [isCompactViewport, setIsCompactViewport] = useState<boolean>(() =>
      typeof window !== 'undefined' ? window.innerWidth < 640 : false
    );

    useEffect(() => {
      if (typeof window === 'undefined') return;
      const mq =
        typeof window.matchMedia === 'function'
          ? window.matchMedia('(prefers-reduced-motion: reduce)')
          : null;
      const onMotionChange = () => setReducedMotion(Boolean(mq?.matches));
      const onVisChange = () => setDocHidden(document.hidden);
      const onResize = () => setIsCompactViewport(window.innerWidth < 640);
      mq?.addEventListener?.('change', onMotionChange);
      document.addEventListener('visibilitychange', onVisChange);
      window.addEventListener('resize', onResize, { passive: true });
      return () => {
        mq?.removeEventListener?.('change', onMotionChange);
        document.removeEventListener('visibilitychange', onVisChange);
        window.removeEventListener('resize', onResize);
      };
    }, []);

    const active = shouldRenderFestivalLiveBackdrop({
      themeId,
      liveAnimationsEnabled: liveAnimationsEnabled ?? enabled,
      reducedMotion,
      extraDataSaver,
      ultraBatterySaver,
      batteryLevel,
      batteryCharging,
      documentHidden: docHidden,
    });

    if (!themeId || themeId === 'none' || docHidden) return null;

    const snowCount = isCompactViewport ? 10 : 22;

    return (
      <>
        {/* Layer 1: Atmospheric Zenith Aurora & Horizon Glow cleanly behind content at z-[1] (always visible even in static/low-power mode) */}
        <div
          aria-hidden="true"
          data-festival-aura={themeId}
          data-festival-motion={active ? 'live' : 'static'}
          style={{ contain: 'strict', transform: 'translate3d(0, 0, 0)' }}
          className="pointer-events-none fixed inset-0 z-[1] overflow-hidden select-none"
        >
          <FestivalAuraLayer themeId={themeId} />
        </div>

        {/* Layer 2: Elevated Foreground Festival Ornaments floating ABOVE Beranda (z-[32]) */}
        {active && (
          <div
            aria-hidden="true"
            data-festival-live={themeId}
            style={{ contain: 'strict', transform: 'translate3d(0, 0, 0)' }}
            className="pointer-events-none fixed inset-0 z-[32] overflow-hidden select-none"
          >
            {/* ======================== CHRISTMAS: Pine Garland + Santa & 3 Reindeer + Crystalline Snow ======================== */}
            {themeId === 'christmas' && (
            <>
              {/* Evergreen Pine Garland & Warm Fairy Bulbs along top viewport canopy */}
              <svg
                viewBox="0 0 1200 54"
                preserveAspectRatio="none"
                className="rfx-bunting-wave absolute top-0 left-0 w-full h-9 sm:h-12 opacity-75 sm:opacity-90 drop-shadow-[0_4px_12px_rgba(0,0,0,0.45)]"
              >
                <path
                  d="M0,8 Q150,36 300,10 T600,12 T900,10 T1200,8"
                  fill="none"
                  stroke="#15803D"
                  strokeWidth="7"
                  strokeLinecap="round"
                  opacity="0.82"
                />
                <path
                  d="M0,10 Q150,38 300,12 T600,14 T900,12 T1200,10"
                  fill="none"
                  stroke="#22C55E"
                  strokeWidth="2.4"
                  strokeDasharray="6 6"
                  opacity="0.72"
                />
                {[90, 210, 340, 470, 600, 730, 860, 990, 1110].map((x, i) => {
                  const y = i % 2 === 0 ? 22 : 16;
                  const bulbColor = i % 3 === 0 ? '#F5C451' : i % 3 === 1 ? '#EF4444' : '#FFF7DB';
                  return (
                    <g key={`xmas-bulb-${x}`}>
                      <circle
                        cx={x}
                        cy={y}
                        r={i % 3 === 1 ? 4.5 : 3.6}
                        fill={bulbColor}
                        className="rfx-twinkle"
                        style={{ animationDelay: `${(i * 0.42).toFixed(2)}s` }}
                      />
                      <circle cx={x} cy={y} r="8" fill={bulbColor} opacity="0.18" />
                    </g>
                  );
                })}
              </svg>

              {/* Santa Sleigh + 3 Galloping Reindeer + Rudolph + Comet Stardust Trail */}
              <svg
                viewBox="0 0 400 88"
                className="rfx-santa-flight absolute top-[7.5vh] left-0 w-[290px] sm:w-[390px] h-22 opacity-96 drop-shadow-[0_4px_16px_rgba(245,196,81,0.48)]"
                style={{ animationDelay: '-2.2s' }}
              >
                <defs>
                  <linearGradient id="santa-trail-grad" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#F5C451" stopOpacity="0" />
                    <stop offset="55%" stopColor="#FDE68A" stopOpacity="0.45" />
                    <stop offset="100%" stopColor="#FFFBEB" stopOpacity="0.9" />
                  </linearGradient>
                </defs>
                {/* Luminous stardust comet trail behind sleigh */}
                <path d="M2,58 Q36,52 68,54" fill="none" stroke="url(#santa-trail-grad)" strokeWidth="2.4" strokeLinecap="round" />
                <path d="M12,46 Q42,42 66,46" fill="none" stroke="url(#santa-trail-grad)" strokeWidth="1.2" strokeDasharray="3 5" />
                <circle cx="26" cy="54" r="1.8" fill="#FFFBEB" className="rfx-twinkle" />
                <circle cx="48" cy="48" r="1.5" fill="#F5C451" className="rfx-twinkle" style={{ animationDelay: '0.6s' }} />

                {/* Sleigh ornate golden runner */}
                <path
                  d="M66,64 L132,64 Q146,64 150,53 Q152,47 146,46"
                  fill="none"
                  stroke="#F5C451"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                />
                <line x1="84" y1="56" x2="80" y2="64" stroke="#F5C451" strokeWidth="2.2" />
                <line x1="122" y1="56" x2="124" y2="64" stroke="#F5C451" strokeWidth="2.2" />
                {/* Crimson & gold-trimmed sleigh body */}
                <path
                  d="M72,56 L78,36 Q86,43 96,42 L130,42 Q137,42 140,49 L135,56 Z"
                  fill="#DC2626"
                  stroke="#F5C451"
                  strokeWidth="1.8"
                />
                {/* Gift sack + ribbon */}
                <circle cx="88" cy="36" r="10.5" fill="#15803D" stroke="#F5C451" strokeWidth="1.2" />
                <rect x="83" y="29" width="7" height="7" rx="1" fill="#F5C451" transform="rotate(-12 86 32)" />
                {/* Santa silhouette */}
                <ellipse cx="110" cy="38" rx="9" ry="7.5" fill="#DC2626" />
                <circle cx="112" cy="27" r="6" fill="#FFF7DB" />
                <path d="M107,23 L113,13 L120,23 Z" fill="#EF4444" />
                <circle cx="113" cy="12" r="2.4" fill="#FFFFFF" />
                <path d="M109,30 Q114,36 118,31" fill="#FFFFFF" />
                {/* Golden glowing reins */}
                <path
                  d="M138,44 Q188,36 226,38 T338,31"
                  fill="none"
                  stroke="rgba(253,230,138,0.82)"
                  strokeWidth="1.2"
                />
                {/* 3 Galloping Reindeer */}
                {[
                  { x: 204, y: 40, rudolph: false },
                  { x: 266, y: 35, rudolph: false },
                  { x: 328, y: 29, rudolph: true },
                ].map((deer, idx) => (
                  <g key={idx} transform={`translate(${deer.x},${deer.y})`}>
                    <ellipse cx="16" cy="14" rx="13.5" ry="5.6" fill="#FDE68A" transform="rotate(-8 16 14)" />
                    <path d="M25,11 L32,3 L38,5 L32,14 Z" fill="#FFF4D6" />
                    {/* Antlers */}
                    <path
                      d="M31,4 L29,-4 M31,1 L26,-2 M33,3 L36,-4 M34,0 L39,-2"
                      stroke="#F5C451"
                      strokeWidth="1.35"
                      strokeLinecap="round"
                    />
                    {/* Galloping legs */}
                    <path
                      d="M8,18 L3,26 M13,18 L11,26 M22,16 L28,24 M25,15 L33,22"
                      stroke="#F5C451"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                    />
                    {deer.rudolph && (
                      <>
                        <circle cx="39" cy="5.5" r="2.6" fill="#EF4444" />
                        <circle cx="39" cy="5.5" r="7.5" fill="rgba(239,68,68,0.38)" className="rfx-twinkle" />
                      </>
                    )}
                  </g>
                ))}
              </svg>

              {/* Crystalline 6-Point Geometric Snowflakes + Soft Snow Bokeh */}
              {Array.from({ length: Math.floor(snowCount / 3) }).map((_, i) => (
                <svg
                  key={`snow-crystal-${i}`}
                  viewBox="0 0 24 24"
                  className="rfx-snow-flake absolute top-0 text-white/85 drop-shadow-[0_0_6px_rgba(186,230,253,0.55)]"
                  style={
                    {
                      left: `${(i * 13 + 5) % 94}%`,
                      width: `${11 + (i % 3) * 3}px`,
                      height: `${11 + (i % 3) * 3}px`,
                      '--rfx-dur': `${11 + (i % 5) * 2.2}s`,
                      '--rfx-delay': `${-(i * 1.4)}s`,
                      '--rfx-dx': `${(i % 2 === 0 ? 1 : -1) * (20 + (i % 4) * 10)}px`,
                    } as React.CSSProperties
                  }
                >
                  <g stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                    <line x1="12" y1="2" x2="12" y2="22" />
                    <line x1="3.3" y1="7" x2="20.7" y2="17" />
                    <line x1="20.7" y1="7" x2="3.3" y2="17" />
                  </g>
                  <circle cx="12" cy="12" r="2" fill="currentColor" />
                </svg>
              ))}
              {Array.from({ length: snowCount }).map((_, i) => (
                <span
                  key={`snow-soft-${i}`}
                  className="rfx-snow-flake absolute top-0 rounded-full bg-white/75"
                  style={
                    {
                      left: `${(i * 7 + 3) % 97}%`,
                      width: `${2.5 + (i % 4)}px`,
                      height: `${2.5 + (i % 4)}px`,
                      boxShadow: i % 3 === 0 ? '0 0 7px rgba(186,230,253,0.65)' : undefined,
                      '--rfx-dur': `${8.5 + (i % 6) * 2.1}s`,
                      '--rfx-delay': `${-(i * 0.85)}s`,
                      '--rfx-dx': `${(i % 2 === 0 ? 1 : -1) * (14 + (i % 5) * 8)}px`,
                    } as React.CSSProperties
                  }
                />
              ))}
            </>
          )}

            {themeId === 'new-year' && <NewYearScene compact={isCompactViewport} />}
            {themeId === 'islamic' && <IslamicScene compact={isCompactViewport} />}
            {themeId === 'imlek' && <ImlekScene compact={isCompactViewport} />}
            {themeId === 'independence-id' && <IndependenceScene compact={isCompactViewport} />}
            {themeId === 'nyepi-waisak' && <NyepiWaisakScene compact={isCompactViewport} />}
            {themeId === 'birthday' && <BirthdayScene compact={isCompactViewport} />}
          </div>
        )}
      </>
    );
  }
);

FestivalLiveBackdrop.displayName = 'FestivalLiveBackdrop';
