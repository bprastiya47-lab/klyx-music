import React from 'react';
import { motion } from 'motion/react';
import { Disc3, Download, Music2, Play, Radio, Share2, Sparkles } from 'lucide-react';
import {
  WRAPPED_VISUAL_MODELS,
  type WrappedStats2026,
  type WrappedVisualModelId,
} from '../../utils/wrappedStats';
import { ReFourXMark } from '../KlyxLogo';
import { triggerHaptic } from '../../utils/appPreferences';
import { getWrapped2026SlidePalette } from './wrappedThemes';

export interface WrappedAltModelProps {
  slide: number;
  modelId: Exclude<WrappedVisualModelId, 'kinetic-swiss'>;
  listenerName: string;
  stats: WrappedStats2026;
  animatedMinutes: number;
  slide3Tab: 'tracks' | 'artists';
  onSetSlide3Tab: (tab: 'tracks' | 'artists') => void;
  onSelectModel?: (id: WrappedVisualModelId) => void;
  onPlayTopTrack?: () => void;
  onDownloadPoster: () => void;
  onSharePoster: () => void;
  sharingMedia: boolean;
  exportMsg: string | null;
  barcodeBars: number[];
}

const EQ_BARS = [0.42, 0.78, 0.56, 0.94, 0.65, 1.0, 0.72, 0.48, 0.86, 0.6, 0.9, 0.52];

/**
 * Renders 3 distinct alternative Wrapped 2026 visual architectures:
 *  - `cyber-vinyl`    : Neon Club · Concentric Laser Rings · Hologram Turntable · VIP Pass
 *  - `editorial-zine` : Analog Swiss Magazine · Newsprint · Polaroid · Thermal Receipt
 *  - `aurora-aura`    : Adaptive Sonic Aura 3D · Glassmorphic Collector Cards
 */
export const Wrapped2026AltModels: React.FC<WrappedAltModelProps> = ({
  slide,
  modelId,
  listenerName,
  stats,
  animatedMinutes,
  slide3Tab,
  onSetSlide3Tab,
  onSelectModel,
  onPlayTopTrack,
  onDownloadPoster,
  onSharePoster,
  sharingMedia,
  exportMsg,
  barcodeBars,
}) => {
  const palette = getWrapped2026SlidePalette(slide, modelId, stats);
  const topArtist = stats.topArtists[0];
  const topTrack = stats.topTracks[0];
  const hoursTotal = Math.max(1, Math.round(stats.totalMinutes / 60));
  const heroImg = topTrack?.coverUrl || topArtist?.avatarUrl || null;
  const isZine = modelId === 'editorial-zine';
  const isCyber = modelId === 'cyber-vinyl';

  const auraBackdropStyle: React.CSSProperties =
    modelId === 'aurora-aura'
      ? {
          backgroundColor: palette.bg,
          backgroundImage: `radial-gradient(circle at 20% 22%, ${palette.accent}40 0%, transparent 55%), radial-gradient(circle at 82% 78%, ${palette.secondary}35 0%, transparent 58%)`,
        }
      : isCyber
        ? {
            backgroundColor: palette.bg,
            backgroundImage: `radial-gradient(circle at 50% 34%, ${palette.accent}26 0%, transparent 60%)`,
          }
        : { backgroundColor: palette.bg };

  const badgeWords = stats.sonicPersona.badge.trim().split(/\s+/);
  const pLine1 = (badgeWords[0] || 'PENJELAJAH').toUpperCase();
  const pLine2 = (badgeWords.slice(1).join(' ') || 'LARUT').toUpperCase();

  // =========================================================================
  // SLIDE 1 — TITLE INTRO (3 DISTINCT ARCHITECTURES)
  // =========================================================================
  if (slide === 0) {
    return (
      <div
        className="relative w-full h-full overflow-hidden flex flex-col justify-between px-5 pt-[88px] pb-6 select-none"
        style={{ ...auraBackdropStyle, color: palette.fg }}
      >
        <div className="rfx-riso-grain pointer-events-none absolute inset-0 opacity-65" aria-hidden="true" />

        {isZine ? (
          <>
            {/* Editorial Zine Masthead */}
            <div className="relative z-10 border-y-2 border-[#111312] py-2 flex items-center justify-between font-mono text-[10px] font-extrabold uppercase tracking-[0.18em]">
              <span>VOL. 2026 · EDISI ANALOG</span>
              <span className="px-2 py-0.5 bg-[#E63946] text-[#F4EFE4]">
                {stats.isSampleFallback ? 'PREVIEW' : 'LIVE SYNC'}
              </span>
            </div>

            <div className="relative z-10 my-auto space-y-4">
              <motion.div
                initial={{ y: 24, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 250, damping: 20 }}
                className="space-y-1"
              >
                <p className="font-mono text-xs font-bold uppercase tracking-[0.22em] text-[#E63946]">
                  ARSIP SUARA PRIBADI
                </p>
                <h2 className="font-display text-[56px] font-black leading-[0.86] tracking-[-0.05em] uppercase text-[#111312]">
                  REFOURX
                  <br />
                  WRAPPED
                </h2>
              </motion.div>

              <div className="flex items-center justify-between gap-4 border-t-2 border-[#111312] pt-4">
                <motion.div
                  initial={{ scale: 0.7, rotate: -10 }}
                  animate={{ scale: 1, rotate: -3 }}
                  transition={{ type: 'spring', stiffness: 240, damping: 16 }}
                  className="p-3 rounded-2xl bg-[#111312] border-2 border-[#E63946] shadow-[5px_5px_0px_#E63946]"
                >
                  <ReFourXMark size={64} withTile={false} />
                </motion.div>
                <div className="text-right space-y-0.5">
                  <p className="font-display text-5xl font-black tracking-tighter text-[#E63946] tabular-nums leading-none">
                    2026
                  </p>
                  <p className="font-mono text-[10.5px] font-bold uppercase text-[#111312]/75">
                    {stats.totalPlays} PUTARAN · {stats.totalMinutes} MNT
                  </p>
                </div>
              </div>
            </div>

            <div className="relative z-10 border-t-2 border-[#111312] pt-2.5 flex items-center justify-between font-mono text-[11px] font-bold">
              <span className="truncate">{(listenerName || 'Pendengar').toUpperCase()}</span>
              <span className="text-[#E63946] shrink-0">ISSUE 01 / 05 →</span>
            </div>
          </>
        ) : (
          <>
            {/* Cyber-Vinyl / Sonic Aura 3D Concentric Rings */}
            <svg
              viewBox="0 0 360 360"
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[340px] h-[340px] opacity-40"
            >
              <circle cx="180" cy="180" r="158" fill="none" stroke={palette.accent} strokeWidth="1" strokeDasharray="6 8" />
              <circle cx="180" cy="180" r="120" fill="none" stroke={palette.secondary} strokeWidth="1.5" />
              <circle cx="180" cy="180" r="82" fill="none" stroke={palette.accent} strokeWidth="1" opacity="0.6" />
            </svg>

            <div className="relative z-10 flex items-center justify-between">
              <span
                className="px-3 py-1 rounded-full font-mono text-[10px] font-bold uppercase tracking-[0.18em] border"
                style={{
                  borderColor: `${palette.accent}66`,
                  backgroundColor: `${palette.accent}1A`,
                  color: palette.accent,
                }}
              >
                {isCyber ? 'NEON VINYL CLUB · 2026' : 'SONIC AURA 3D · 2026'}
              </span>
              <span className="font-mono text-[10px] uppercase tracking-wider opacity-70">
                {stats.isSampleFallback ? 'PREVIEW' : 'LIVE DATA'}
              </span>
            </div>

            <div className="relative z-10 my-auto flex flex-col items-center text-center space-y-5">
              <motion.div
                initial={{ scale: 0.4, rotate: -18, opacity: 0 }}
                animate={{ scale: 1, rotate: 0, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 220, damping: 16 }}
                className="relative w-32 h-32 rounded-[32px] flex items-center justify-center backdrop-blur-xl border shadow-2xl"
                style={{
                  background: `linear-gradient(135deg, ${palette.accent}30, rgba(11,15,12,0.85), ${palette.secondary}28)`,
                  borderColor: `${palette.accent}75`,
                  boxShadow: `0 0 48px ${palette.accent}35`,
                }}
              >
                <ReFourXMark size={78} withTile={false} />
              </motion.div>

              <div className="space-y-1">
                <p className="font-mono text-[11px] uppercase tracking-[0.26em] opacity-75">
                  REFOURX WRAPPED
                </p>
                <h2 className="font-display text-[52px] font-black leading-[0.88] tracking-[-0.04em]">
                  <span style={{ color: palette.accent }}>2026</span>
                </h2>
                <p className="text-xs opacity-80 pt-1">
                  {stats.totalPlays} lagu diputar · {stats.moodProfile.title}
                </p>
              </div>
            </div>

            <div className="relative z-10 rounded-2xl bg-white/[0.06] backdrop-blur-md border border-white/10 px-4 py-2.5 flex items-center justify-between font-mono text-[11px]">
              <span className="truncate font-semibold">{listenerName || 'Pendengar'}</span>
              <span style={{ color: palette.accent }} className="font-bold shrink-0">
                01 / 05 →
              </span>
            </div>
          </>
        )}
      </div>
    );
  }

  // =========================================================================
  // SLIDE 2 — LISTENING TIME & SPECTRUM / LEDGER / RADIAL RING
  // =========================================================================
  if (slide === 1) {
    return (
      <div
        className="relative w-full h-full overflow-hidden flex flex-col justify-between px-5 pt-[88px] pb-6 select-none"
        style={{ ...auraBackdropStyle, color: palette.fg }}
      >
        <div className="rfx-riso-grain pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />

        <div className="relative z-10 flex items-center justify-between">
          <span
            className="px-3 py-1 rounded-full font-mono text-[10px] font-bold uppercase tracking-widest border"
            style={{
              borderColor: `${palette.accent}60`,
              backgroundColor: `${palette.accent}1C`,
              color: palette.accent,
            }}
          >
            TOTAL WAKTU DENGAR
          </span>
          <span className="font-mono text-xs font-bold tabular-nums opacity-80">
            {stats.totalPlays} PUTARAN
          </span>
        </div>

        <div className="relative z-10 my-auto flex flex-col items-center text-center space-y-5">
          {isCyber && (
            <div className="flex items-end justify-center gap-1.5 h-16 w-full px-4" aria-hidden="true">
              {EQ_BARS.map((h, i) => (
                <motion.span
                  key={i}
                  initial={{ scaleY: 0.15 }}
                  animate={{ scaleY: h }}
                  transition={{ delay: i * 0.04, type: 'spring', stiffness: 220, damping: 16 }}
                  className="flex-1 h-full rounded-t-md origin-bottom"
                  style={{
                    background: `linear-gradient(to top, ${palette.accent}, ${palette.secondary})`,
                  }}
                />
              ))}
            </div>
          )}

          <div
            className={`w-full rounded-3xl p-6 space-y-2 ${
              isZine
                ? 'border-y-2 border-dashed border-white/25 bg-white/[0.03]'
                : 'bg-white/[0.05] backdrop-blur-xl border border-white/12'
            }`}
          >
            <p className="font-display text-[68px] sm:text-[78px] font-black leading-[0.88] tracking-[-0.05em] tabular-nums">
              {animatedMinutes.toLocaleString('id-ID')}
            </p>
            <p
              className="font-mono text-xs font-extrabold uppercase tracking-[0.22em]"
              style={{ color: palette.accent }}
            >
              MENIT · {hoursTotal} JAM · {stats.percentile.toUpperCase()}
            </p>
          </div>
        </div>

        <div className="relative z-10 grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3.5">
            <p className="font-mono text-[9.5px] uppercase tracking-wider opacity-65">STREAK AKTIF</p>
            <p className="font-display text-xl font-black tabular-nums mt-0.5" style={{ color: palette.accent }}>
              {stats.streakDays} Hari
            </p>
          </div>
          <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3.5">
            <p className="font-mono text-[9.5px] uppercase tracking-wider opacity-65">JAM PUNCAK</p>
            <p className="font-display text-sm font-black truncate mt-1">{stats.peakHour}</p>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // SLIDE 3 — TOP TRACK & TOP ARTISTS (TURNTABLE / POLAROID / GLASS VINYL)
  // =========================================================================
  if (slide === 2) {
    const lightCard = isZine;
    return (
      <div
        className="relative w-full h-full overflow-hidden flex flex-col justify-between px-5 pt-[86px] pb-5 select-none"
        style={{ ...auraBackdropStyle, color: palette.fg }}
      >
        <div className="rfx-riso-grain pointer-events-none absolute inset-0 opacity-55" aria-hidden="true" />

        <div className="relative z-10 flex flex-col items-center gap-3">
          {/* Vinyl / Polaroid Showcase */}
          <div className="relative flex items-center justify-center">
            <motion.div
              initial={{ scale: 0.75, rotate: -12, opacity: 0 }}
              animate={{ scale: 1, rotate: isZine ? -2 : 0, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 230, damping: 18 }}
              className={
                isZine
                  ? 'w-44 h-48 bg-[#FFFFFF] p-2.5 pb-7 shadow-2xl border border-[#111312]/15'
                  : 'relative w-44 h-44 rounded-full p-2 border-2 shadow-2xl flex items-center justify-center'
              }
              style={
                isZine
                  ? undefined
                  : {
                      borderColor: `${palette.accent}88`,
                      background: `radial-gradient(circle, #181C20 0%, #090B0E 70%)`,
                      boxShadow: `0 0 42px ${palette.accent}30`,
                    }
              }
            >
              <div
                className={
                  isZine
                    ? 'w-full h-full bg-[#121713] overflow-hidden flex items-center justify-center'
                    : 'rfx-vinyl-spin w-full h-full rounded-full overflow-hidden border-4 border-[#0B0F0C] flex items-center justify-center'
                }
              >
                {heroImg ? (
                  <img
                    src={heroImg}
                    alt={topTrack?.title || 'Top Track'}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <Disc3 className="w-12 h-12" style={{ color: palette.accent }} />
                )}
              </div>
              {isZine && (
                <p className="mt-1.5 text-center font-mono text-[9px] font-bold uppercase text-[#111312] truncate">
                  #01 · {topArtist?.name || 'REFOURX'}
                </p>
              )}
            </motion.div>

            <span
              className="absolute -bottom-2 -right-3 px-3 py-1 rounded-full font-mono text-[10px] font-black shadow-lg"
              style={{
                backgroundColor: palette.accent,
                color: isZine ? '#F4EFE4' : '#0B0F0C',
              }}
            >
              #01 · {topTrack?.plays ?? 1}×
            </span>
          </div>

          <div className="text-center space-y-0.5 max-w-full px-2">
            <h2 className="font-display text-2xl font-black tracking-tight leading-tight line-clamp-1">
              {topTrack?.title || 'Belum Ada Lagu'}
            </h2>
            <p className="text-xs opacity-70 truncate">{topTrack?.artist || '—'}</p>
            {onPlayTopTrack && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  triggerHaptic(6);
                  onPlayTopTrack();
                }}
                className="mt-1.5 h-7 px-3.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                style={{
                  backgroundColor: palette.accent,
                  color: isZine ? '#F4EFE4' : '#0B0F0C',
                }}
              >
                <Play className="w-3 h-3 fill-current" />
                <span>Putar #01</span>
              </button>
            )}
          </div>
        </div>

        {/* Interactive Top 5 Chart */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={`relative z-20 rounded-2xl p-3 space-y-2 border ${
            lightCard
              ? 'bg-[#FFFFFF]/85 border-[#111312]/15 text-[#111312]'
              : 'bg-black/45 backdrop-blur-md border-white/12 text-[#F4F7F4]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex rounded-full p-0.5 border border-current/15">
              <button
                type="button"
                onClick={() => onSetSlide3Tab('tracks')}
                className="px-2.5 py-0.5 rounded-full text-[10px] font-bold cursor-pointer"
                style={
                  slide3Tab === 'tracks'
                    ? { backgroundColor: palette.accent, color: isZine ? '#F4EFE4' : '#0B0F0C' }
                    : undefined
                }
              >
                Top 5 Lagu
              </button>
              <button
                type="button"
                onClick={() => onSetSlide3Tab('artists')}
                className="px-2.5 py-0.5 rounded-full text-[10px] font-bold cursor-pointer"
                style={
                  slide3Tab === 'artists'
                    ? { backgroundColor: palette.accent, color: isZine ? '#F4EFE4' : '#0B0F0C' }
                    : undefined
                }
              >
                Top 5 Artis
              </button>
            </div>
            <span className="font-mono text-[9.5px] opacity-60">SYNC NYATA</span>
          </div>

          <div className="space-y-1">
            {slide3Tab === 'tracks'
              ? stats.topTracks.slice(0, 5).map((tr, i) => (
                  <div key={`${tr.title}-${i}`} className="flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[10px] font-bold w-4 shrink-0" style={{ color: palette.accent }}>
                        0{i + 1}
                      </span>
                      <span className="font-semibold truncate">{tr.title}</span>
                    </div>
                    <span className="font-mono text-[10px] opacity-65 tabular-nums shrink-0">{tr.plays}×</span>
                  </div>
                ))
              : stats.topArtists.slice(0, 5).map((ar, i) => (
                  <div key={`${ar.name}-${i}`} className="flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[10px] font-bold w-4 shrink-0" style={{ color: palette.accent }}>
                        0{i + 1}
                      </span>
                      <span className="font-semibold truncate">{ar.name}</span>
                    </div>
                    <span className="font-mono text-[10px] opacity-65 tabular-nums shrink-0">{ar.plays}×</span>
                  </div>
                ))}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // SLIDE 4 — MOOD RADAR & GENRE DNA MATRIX
  // =========================================================================
  if (slide === 3) {
    const moodItems = [
      { label: 'FOKUS', pct: stats.moodProfile.scores.fokus },
      { label: 'SANTAI', pct: stats.moodProfile.scores.santai },
      { label: 'GALAU', pct: stats.moodProfile.scores.galau },
      { label: 'ENERGI', pct: stats.moodProfile.scores.energi },
    ];
    return (
      <div
        className="relative w-full h-full overflow-hidden flex flex-col justify-between px-5 pt-[86px] pb-5 select-none"
        style={{ ...auraBackdropStyle, color: palette.fg }}
      >
        <div className="rfx-riso-grain pointer-events-none absolute inset-0 opacity-55" aria-hidden="true" />

        <div className="relative z-10 text-center space-y-1">
          <p className="font-mono text-[10px] uppercase tracking-[0.24em] opacity-75">
            DNA SUASANA &amp; GENRE
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-black uppercase tracking-tight">
            {stats.moodProfile.title}
          </h2>
        </div>

        <div className="relative z-10 my-auto grid grid-cols-2 gap-2.5">
          {moodItems.map((m, idx) => (
            <motion.div
              key={m.label}
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: idx * 0.08, type: 'spring', stiffness: 250, damping: 18 }}
              className="rounded-2xl p-4 border backdrop-blur-md space-y-2"
              style={{
                backgroundColor: isZine ? 'rgba(17,19,18,0.88)' : 'rgba(255,255,255,0.07)',
                borderColor: idx === 0 ? palette.accent : 'rgba(255,255,255,0.14)',
              }}
            >
              <div className="flex items-center justify-between font-mono text-[10px] font-bold">
                <span className="opacity-75">{m.label}</span>
                <span style={{ color: isZine ? '#F4EFE4' : palette.accent }}>{m.pct}%</span>
              </div>
              <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${m.pct}%`,
                    backgroundColor: isZine ? '#E63946' : palette.accent,
                  }}
                />
              </div>
            </motion.div>
          ))}
        </div>

        <div className="relative z-10 rounded-2xl bg-black/50 backdrop-blur-md border border-white/12 p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-bold uppercase" style={{ color: isZine ? '#F4EFE4' : palette.accent }}>
              <Radio className="w-3 h-3 inline mr-1" />
              {stats.topGenre}
            </span>
          </div>
          <p className="text-[11px] opacity-80 leading-snug line-clamp-2">
            {stats.moodProfile.description}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {stats.genreDistribution.slice(0, 4).map((g) => (
              <span
                key={g.name}
                className="px-2 py-0.5 rounded-md bg-white/[0.08] font-mono text-[10px] tabular-nums"
              >
                {g.name} <strong>{g.percent}%</strong>
              </span>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // SLIDE 5 — VIP BACKSTAGE PASS / THERMAL RECEIPT / HOLOGRAPHIC COLLECTOR
  // =========================================================================
  return (
    <div
      className="relative w-full h-full overflow-hidden flex flex-col justify-between px-5 pt-[86px] pb-5 select-none"
      style={{ ...auraBackdropStyle, color: palette.fg }}
    >
      <div className="rfx-riso-grain pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />

      <div className="relative z-10 text-center space-y-0.5">
        <p className="font-mono text-[10px] uppercase tracking-[0.22em] opacity-70">
          PERSONA MUSIK 2026
        </p>
        <h2 className="font-display text-3xl sm:text-4xl font-black uppercase leading-[0.9] tracking-tight">
          {pLine1}{' '}
          <span style={{ color: palette.accent }}>{pLine2}</span>
        </h2>
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] opacity-75 pt-0.5">
          {stats.sonicPersona.title}
        </p>
      </div>

      {/* Model-Specific Collector Artifact */}
      <motion.div
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 230, damping: 18 }}
        className={`relative z-10 my-auto rounded-2xl p-4 space-y-3 border shadow-2xl ${
          isZine
            ? 'bg-[#F4EFE4] text-[#111312] border-t-4 border-dashed border-[#111312] font-mono'
            : 'bg-black/50 backdrop-blur-xl text-[#F4F7F4]'
        }`}
        style={isZine ? undefined : { borderColor: `${palette.accent}60` }}
      >
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-current/15">
          <div className="min-w-0">
            <p className="font-mono text-[10px] font-black uppercase tracking-widest" style={isZine ? { color: '#E63946' } : { color: palette.accent }}>
              {isZine ? 'REFOURX SONIC RECEIPT' : isCyber ? 'VIP BACKSTAGE PASS' : 'AURA COLLECTOR CARD'}
            </p>
            <p className="font-display text-sm font-black truncate">
              {listenerName || 'Pendengar'} · {stats.percentile}
            </p>
          </div>
          <span
            className="px-2 py-0.5 rounded font-mono text-[10px] font-black shrink-0"
            style={{
              backgroundColor: palette.accent,
              color: isZine ? '#F4EFE4' : '#0B0F0C',
            }}
          >
            2026
          </span>
        </div>

        <div className="space-y-1.5 text-[11px] font-mono">
          <div className="flex justify-between gap-2">
            <span className="opacity-65">TOTAL WAKTU</span>
            <span className="font-bold tabular-nums">{stats.totalMinutes.toLocaleString('id-ID')} MNT</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="opacity-65">ARTIS #01</span>
            <span className="font-bold truncate">{topArtist?.name || '—'}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="opacity-65">LAGU #01</span>
            <span className="font-bold truncate">{topTrack?.title || '—'}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="opacity-65">STREAK / PUNCAK</span>
            <span className="font-bold tabular-nums">
              {stats.streakDays}H · {stats.peakHour.slice(0, 5)}
            </span>
          </div>
        </div>

        <div className="h-7 flex items-stretch gap-[1.5px] pt-1" aria-hidden="true">
          {barcodeBars.map((w, idx) => (
            <span
              key={idx}
              style={{ width: `${w * 1.4}px`, backgroundColor: isZine ? '#111312' : '#F4F7F4' }}
              className="h-full block shrink-0 opacity-85"
            />
          ))}
        </div>
      </motion.div>

      {/* Model Switcher + Download / Share */}
      <div onClick={(e) => e.stopPropagation()} className="relative z-20 space-y-2.5">
        {onSelectModel && (
          <div className="flex items-center justify-center gap-1.5">
            {WRAPPED_VISUAL_MODELS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  triggerHaptic(5);
                  onSelectModel(m.id);
                }}
                className={`h-7 px-2.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1.5 border cursor-pointer transition-colors ${
                  modelId === m.id
                    ? 'bg-white text-[#0B0F0C] border-white'
                    : 'bg-black/45 text-white/80 border-white/15 hover:border-white/35'
                }`}
              >
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: m.previewHex }} />
                <span>{m.shortLabel}</span>
              </button>
            ))}
          </div>
        )}

        {exportMsg && (
          <p className="text-center font-mono text-[10.5px]" style={{ color: palette.accent }}>
            {exportMsg}
          </p>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(8);
              onDownloadPoster();
            }}
            className="h-11 px-3 rounded-full text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            style={{
              backgroundColor: palette.accent,
              color: isZine ? '#F4EFE4' : '#0B0F0C',
            }}
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>Simpan Poster</span>
          </button>
          <button
            type="button"
            disabled={sharingMedia}
            onClick={() => {
              triggerHaptic(8);
              onSharePoster();
            }}
            className="h-11 px-3 rounded-full bg-[#F3F2EC] hover:bg-white disabled:opacity-60 text-[#0B0F0C] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <Share2 className="w-4 h-4 shrink-0" />
            <span>{sharingMedia ? 'Menyiapkan...' : 'Bagikan Story'}</span>
          </button>
        </div>

        <p className="text-center font-display text-xs font-black tracking-[0.22em] opacity-80 pt-0.5 flex items-center justify-center gap-1.5">
          <Music2 className="w-3.5 h-3.5" style={{ color: palette.accent }} />
          <span>REFOURX 2026</span>
          <Sparkles className="w-3 h-3 opacity-70" />
        </p>
      </div>
    </div>
  );
};
