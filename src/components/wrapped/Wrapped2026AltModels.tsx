import React from 'react';
import { motion } from 'motion/react';
import { Disc3, Download, Play, Share2 } from 'lucide-react';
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

const EASE_EDITORIAL = [0.16, 1, 0.3, 1] as const;

/**
 * 3 curated non-slop alternative Wrapped 2026 visual architectures:
 *  - `cyber-vinyl`    : Hi-Fi Analog Mastering Studio (Matte Graphite × Tungsten Amber × VU scale)
 *  - `editorial-zine` : Archival Broadsheet Magazine (Warm Newsprint × Charcoal Ink × Vermilion)
 *  - `aurora-aura`    : Gallery Darkroom Monolith (Charcoal Canvas × Restrained Tonal Wash)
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
  const isStudio = modelId === 'cyber-vinyl';

  const ruleBorderClass = palette.isLight ? 'border-[#141413]/20' : 'border-white/[0.14]';
  const subtleTextClass = palette.isLight ? 'text-[#141413]/65' : 'text-white/60';
  const accentInk = isZine ? '#F4EFE4' : '#0B0F0C';

  // Restrained surface backdrop (zero glowing neon halos or floating blurry blobs)
  const surfaceStyle: React.CSSProperties =
    modelId === 'aurora-aura'
      ? {
          backgroundColor: palette.bg,
          backgroundImage: `linear-gradient(160deg, ${palette.accent}1A 0%, transparent 48%, ${palette.secondary}12 100%)`,
          color: palette.fg,
        }
      : {
          backgroundColor: palette.bg,
          color: palette.fg,
        };

  const editionLabel = isZine
    ? 'Edisi Majalah · 2026'
    : isStudio
      ? 'Studio Mastering · 45 RPM'
      : 'Galeri Darkroom · 2026';

  // =========================================================================
  // SLIDE 1 — EDITORIAL COVER
  // =========================================================================
  if (slide === 0) {
    return (
      <div
        className="relative w-full h-full overflow-hidden flex flex-col justify-between px-6 pt-[92px] pb-6 select-none"
        style={surfaceStyle}
      >
        <div className="rfx-riso-grain pointer-events-none absolute inset-0 opacity-40" aria-hidden="true" />

        <div className={`relative z-10 flex items-center justify-between border-b pb-2.5 text-[11px] ${ruleBorderClass}`}>
          <span className="font-mono">{editionLabel}</span>
          <span className="font-mono tabular-nums font-semibold">01 / 05</span>
        </div>

        <div className="relative z-10 my-auto space-y-6">
          <motion.div
            initial={{ y: 16, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: 0.45, ease: EASE_EDITORIAL }}
            className="space-y-2"
          >
            <p className="text-xs font-medium" style={{ color: palette.accent }}>
              Arsip Dengar Pribadi
            </p>
            <h2 className="font-display text-[48px] sm:text-[56px] font-black leading-[0.88] tracking-[-0.045em]">
              ReFourX
              <br />
              Wrapped
            </h2>
          </motion.div>

          <div className={`border-t pt-5 flex items-end justify-between gap-4 ${ruleBorderClass}`}>
            <div className="space-y-1">
              <p
                className="font-display text-[68px] font-black leading-[0.84] tracking-[-0.05em] tabular-nums"
                style={{ color: palette.accent }}
              >
                2026
              </p>
              <p className={`font-mono text-[11px] tabular-nums ${subtleTextClass}`}>
                {stats.totalPlays.toLocaleString('id-ID')} putaran · {stats.totalMinutes.toLocaleString('id-ID')} menit
              </p>
            </div>
            <div
              className="w-14 h-14 border flex items-center justify-center shrink-0"
              style={{
                borderColor: palette.isLight ? '#141413' : 'rgba(255,255,255,0.2)',
                backgroundColor: palette.isLight ? '#141413' : '#0B0F0C',
              }}
            >
              <ReFourXMark size={32} withTile={false} />
            </div>
          </div>
        </div>

        <div className={`relative z-10 border-t pt-3 flex items-center justify-between gap-3 text-xs ${ruleBorderClass}`}>
          <span className="font-semibold truncate">{listenerName || 'Pendengar'}</span>
          <span className={`font-mono text-[11px] truncate ${subtleTextClass}`}>
            {stats.moodProfile.title}
          </span>
        </div>
      </div>
    );
  }

  // =========================================================================
  // SLIDE 2 — TOTAL LISTENING LEDGER
  // =========================================================================
  if (slide === 1) {
    const scaleMarks = Array.from({ length: 20 }, (_, i) => i);
    const activeMarks = Math.max(3, Math.min(20, Math.round((stats.streakDays / 50) * 20)));

    return (
      <div
        className="relative w-full h-full overflow-hidden flex flex-col justify-between px-6 pt-[92px] pb-6 select-none"
        style={surfaceStyle}
      >
        <div className="rfx-riso-grain pointer-events-none absolute inset-0 opacity-35" aria-hidden="true" />

        <div className={`relative z-10 flex items-center justify-between border-b pb-2.5 text-[11px] ${ruleBorderClass}`}>
          <span className={subtleTextClass}>Total Waktu Dengar</span>
          <span className="font-mono tabular-nums font-semibold">02 / 05</span>
        </div>

        <div className="relative z-10 my-auto space-y-6">
          <motion.div
            initial={{ y: 16, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: 0.45, ease: EASE_EDITORIAL }}
            className="space-y-2"
          >
            <p className="font-display text-[72px] sm:text-[84px] font-black leading-[0.86] tracking-[-0.06em] tabular-nums">
              {animatedMinutes.toLocaleString('id-ID')}
            </p>
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-display text-xl font-bold">menit sepanjang 2026</p>
              <span className="font-mono text-xs tabular-nums" style={{ color: palette.accent }}>
                {hoursTotal.toLocaleString('id-ID')} jam
              </span>
            </div>
          </motion.div>

          {/* Precision Studio VU Scale / Editorial Rule */}
          <div className="space-y-2">
            <div className="grid grid-cols-[repeat(20,minmax(0,1fr))] gap-1 h-4 items-end" aria-hidden="true">
              {scaleMarks.map((m) => (
                <span
                  key={m}
                  className="block w-full transition-colors"
                  style={{
                    height: m % 5 === 0 ? '16px' : '9px',
                    backgroundColor:
                      m < activeMarks
                        ? palette.accent
                        : palette.isLight
                          ? 'rgba(20,20,19,0.16)'
                          : 'rgba(255,255,255,0.14)',
                  }}
                />
              ))}
            </div>
            <div className={`flex items-center justify-between text-xs ${subtleTextClass}`}>
              <span>{stats.percentile}</span>
              <span className="font-mono tabular-nums">{stats.totalPlays.toLocaleString('id-ID')} putaran</span>
            </div>
          </div>
        </div>

        <div className={`relative z-10 grid grid-cols-2 border-t pt-3.5 ${ruleBorderClass}`}>
          <div className="pr-3">
            <p className={`text-[11px] ${subtleTextClass}`}>Streak aktif</p>
            <p className="font-display text-2xl font-bold tabular-nums mt-0.5" style={{ color: palette.accent }}>
              {stats.streakDays} hari
            </p>
          </div>
          <div className={`pl-3.5 border-l ${ruleBorderClass}`}>
            <p className={`text-[11px] ${subtleTextClass}`}>Jam puncak</p>
            <p className="font-display text-base font-bold truncate mt-1.5">{stats.peakHour}</p>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // SLIDE 3 — TOP TRACK & TOP ARTISTS PRESSING
  // =========================================================================
  if (slide === 2) {
    return (
      <div
        className="relative w-full h-full overflow-hidden flex flex-col justify-between px-6 pt-[90px] pb-5 select-none"
        style={surfaceStyle}
      >
        <div className="rfx-riso-grain pointer-events-none absolute inset-0 opacity-35" aria-hidden="true" />

        <div className={`relative z-10 flex items-center justify-between border-b pb-2 text-[11px] ${ruleBorderClass}`}>
          <span className={subtleTextClass}>Lagu &amp; Artis Teratas</span>
          <span className="font-mono tabular-nums">03 / 05</span>
        </div>

        <div className="relative z-10 flex items-center gap-4 py-2">
          {/* Square Contact-Sheet Sleeve or Matte Turntable Disc */}
          <motion.div
            initial={{ scale: 0.94, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.4, ease: EASE_EDITORIAL }}
            className={
              isStudio
                ? 'w-[126px] h-[126px] rounded-full p-1.5 border border-white/15 shrink-0 flex items-center justify-center bg-[#090B0A]'
                : 'w-[126px] h-[126px] shrink-0 overflow-hidden border bg-[#121713] flex items-center justify-center'
            }
            style={
              isStudio
                ? undefined
                : { borderColor: palette.isLight ? 'rgba(20,20,19,0.22)' : 'rgba(255,255,255,0.16)' }
            }
          >
            <div
              className={
                isStudio
                  ? 'rfx-vinyl-spin w-full h-full rounded-full overflow-hidden border-2 border-[#0B0F0C] flex items-center justify-center'
                  : 'w-full h-full overflow-hidden flex items-center justify-center'
              }
            >
              {heroImg ? (
                <img
                  src={heroImg}
                  alt={topTrack?.title || 'Lagu Teratas'}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <Disc3 className="w-10 h-10" style={{ color: palette.accent }} />
              )}
            </div>
          </motion.div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="font-mono text-[11px] tabular-nums font-semibold" style={{ color: palette.accent }}>
              01 · {topTrack?.plays ?? 1}× putar
            </p>
            <h2 className="font-display text-xl font-bold leading-snug line-clamp-2">
              {topTrack?.title || 'Belum ada lagu'}
            </h2>
            <p className={`text-xs truncate ${subtleTextClass}`}>{topTrack?.artist || '—'}</p>
            {onPlayTopTrack && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  triggerHaptic(6);
                  onPlayTopTrack();
                }}
                className="mt-1 h-8 px-3 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                style={{ backgroundColor: palette.accent, color: accentInk }}
              >
                <Play className="w-3 h-3 fill-current" />
                <span>Putar</span>
              </button>
            )}
          </div>
        </div>

        {/* Clean Hairline Top 5 List */}
        <div onClick={(e) => e.stopPropagation()} className={`relative z-20 border-t pt-3 space-y-2.5 ${ruleBorderClass}`}>
          <div className="flex items-center justify-between gap-2">
            <div
              className="inline-flex items-center gap-1 p-0.5 rounded-lg"
              style={{ backgroundColor: palette.isLight ? 'rgba(20,20,19,0.08)' : 'rgba(255,255,255,0.07)' }}
            >
              <button
                type="button"
                onClick={() => onSetSlide3Tab('tracks')}
                className="px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors"
                style={slide3Tab === 'tracks' ? { backgroundColor: palette.accent, color: accentInk } : undefined}
              >
                Top 5 Lagu
              </button>
              <button
                type="button"
                onClick={() => onSetSlide3Tab('artists')}
                className="px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors"
                style={slide3Tab === 'artists' ? { backgroundColor: palette.accent, color: accentInk } : undefined}
              >
                Top 5 Artis
              </button>
            </div>
            <span className={`font-mono text-[10.5px] ${subtleTextClass}`}>Rekap 2026</span>
          </div>

          <ol className={`divide-y ${palette.isLight ? 'divide-[#141413]/12' : 'divide-white/[0.08]'}`}>
            {slide3Tab === 'tracks'
              ? stats.topTracks.slice(0, 5).map((tr, i) => (
                  <li key={`${tr.title}-${i}`} className="py-1.5 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="font-mono text-[11px] tabular-nums w-5 shrink-0 font-semibold"
                        style={{ color: i === 0 ? palette.accent : undefined, opacity: i === 0 ? 1 : 0.45 }}
                      >
                        0{i + 1}
                      </span>
                      <span className="font-medium truncate">{tr.title}</span>
                    </div>
                    <span className={`font-mono text-[11px] tabular-nums shrink-0 ${subtleTextClass}`}>
                      {tr.plays}×
                    </span>
                  </li>
                ))
              : stats.topArtists.slice(0, 5).map((ar, i) => (
                  <li key={`${ar.name}-${i}`} className="py-2 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="font-mono text-[11px] tabular-nums w-5 shrink-0 font-semibold"
                        style={{ color: i === 0 ? palette.accent : undefined, opacity: i === 0 ? 1 : 0.45 }}
                      >
                        0{i + 1}
                      </span>
                      <span className="font-medium truncate">{ar.name}</span>
                    </div>
                    <span className={`font-mono text-[11px] tabular-nums shrink-0 ${subtleTextClass}`}>
                      {ar.plays}×
                    </span>
                  </li>
                ))}
          </ol>
        </div>
      </div>
    );
  }

  // =========================================================================
  // SLIDE 4 — MOOD & GENRE PROPORTION TABLE
  // =========================================================================
  if (slide === 3) {
    const moodItems = [
      { label: 'Fokus', pct: stats.moodProfile.scores.fokus },
      { label: 'Santai', pct: stats.moodProfile.scores.santai },
      { label: 'Galau', pct: stats.moodProfile.scores.galau },
      { label: 'Energi', pct: stats.moodProfile.scores.energi },
    ];
    const maxPct = Math.max(...moodItems.map((m) => m.pct), 1);

    return (
      <div
        className="relative w-full h-full overflow-hidden flex flex-col justify-between px-6 pt-[92px] pb-6 select-none"
        style={surfaceStyle}
      >
        <div className="rfx-riso-grain pointer-events-none absolute inset-0 opacity-35" aria-hidden="true" />

        <div className={`relative z-10 flex items-center justify-between border-b pb-2.5 text-[11px] ${ruleBorderClass}`}>
          <span className={subtleTextClass}>Profil Suasana &amp; Genre</span>
          <span className="font-mono tabular-nums font-semibold">04 / 05</span>
        </div>

        <div className="relative z-10 space-y-1.5 pt-2">
          <h2 className="font-display text-[32px] sm:text-[38px] font-black leading-[0.95] tracking-[-0.03em]">
            {stats.moodProfile.title}
          </h2>
          <p className={`text-xs leading-relaxed line-clamp-2 ${subtleTextClass}`}>
            {stats.moodProfile.description}
          </p>
        </div>

        <div className="relative z-10 my-auto space-y-4 py-2">
          {moodItems.map((m, idx) => {
            const isTop = m.pct === maxPct;
            return (
              <div key={m.label} className="space-y-1.5">
                <div className="flex items-baseline justify-between text-xs">
                  <span className={isTop ? 'font-bold' : subtleTextClass}>{m.label}</span>
                  <span className="font-mono font-bold tabular-nums">{m.pct}%</span>
                </div>
                <div
                  className="h-2.5 w-full overflow-hidden"
                  style={{ backgroundColor: isZine ? 'rgba(20,20,19,0.22)' : 'rgba(255,255,255,0.12)' }}
                >
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.55, delay: idx * 0.07, ease: EASE_EDITORIAL }}
                    className="h-full origin-left"
                    style={{
                      width: `${Math.max(4, m.pct)}%`,
                      backgroundColor: isTop
                        ? isZine
                          ? '#F4EFE4'
                          : palette.accent
                        : isZine
                          ? '#141413'
                          : 'rgba(255,255,255,0.45)',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className={`relative z-10 border-t pt-3 space-y-1.5 ${ruleBorderClass}`}>
          <p className={`text-[11px] font-semibold ${subtleTextClass}`}>
            Genre dominan · {stats.topGenre}
          </p>
          <p className="font-mono text-[11px] tabular-nums leading-relaxed">
            {stats.genreDistribution
              .slice(0, 4)
              .map((g) => `${g.name} ${g.percent}%`)
              .join('  ·  ')}
          </p>
        </div>
      </div>
    );
  }

  // =========================================================================
  // SLIDE 5 — ARCHIVAL COLLECTOR SHEET & EXPORT
  // =========================================================================
  return (
    <div
      className="relative w-full h-full overflow-hidden flex flex-col justify-between px-6 pt-[90px] pb-5 select-none"
      style={surfaceStyle}
    >
      <div className="rfx-riso-grain pointer-events-none absolute inset-0 opacity-35" aria-hidden="true" />

      <div className={`relative z-10 flex items-center justify-between border-b pb-2 text-[11px] ${ruleBorderClass}`}>
        <span className={subtleTextClass}>Persona Pendengar</span>
        <span className="font-mono tabular-nums" style={{ color: palette.accent }}>
          05 / 05
        </span>
      </div>

      <motion.div
        initial={{ y: 12, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.45, ease: EASE_EDITORIAL }}
        className="relative z-10 space-y-1 pt-2"
      >
        <h2
          className="font-display text-[32px] sm:text-[38px] font-black leading-[0.94] tracking-[-0.03em]"
          style={{ color: palette.accent }}
        >
          {stats.sonicPersona.badge}
        </h2>
        <p className={`text-xs ${subtleTextClass}`}>
          {stats.sonicPersona.title} · {stats.percentile}
        </p>
      </motion.div>

      {/* Editorial Specification Sheet / Archival Receipt */}
      <motion.div
        initial={{ y: 14, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.45, delay: 0.1, ease: EASE_EDITORIAL }}
        className={`relative z-10 my-auto p-4 space-y-3 border ${
          isZine
            ? 'bg-[#F4EFE4] text-[#141413] border-[#141413]/25'
            : 'bg-white/[0.04] text-[#F3F2EC] border-white/[0.14]'
        }`}
      >
        <div
          className={`flex items-center justify-between gap-2 pb-2.5 border-b ${
            isZine ? 'border-[#141413]/15' : 'border-white/[0.12]'
          }`}
        >
          <div className="min-w-0">
            <p className="font-display text-sm font-bold truncate">{listenerName || 'Pendengar'}</p>
            <p className="font-mono text-[10.5px] opacity-60">{editionLabel}</p>
          </div>
          <span className="font-mono text-xs font-bold tabular-nums" style={{ color: palette.accent }}>
            2026
          </span>
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[11px]">
          <div>
            <dt className="opacity-55">Total waktu</dt>
            <dd className="font-mono font-bold tabular-nums">
              {stats.totalMinutes.toLocaleString('id-ID')} menit
            </dd>
          </div>
          <div>
            <dt className="opacity-55">Streak &amp; puncak</dt>
            <dd className="font-mono font-bold tabular-nums">
              {stats.streakDays} hari · {stats.peakHour.slice(0, 5)}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="opacity-55">Artis utama</dt>
            <dd className="font-semibold truncate">{topArtist?.name || '—'}</dd>
          </div>
          <div className="min-w-0">
            <dt className="opacity-55">Lagu utama</dt>
            <dd className="font-semibold truncate">{topTrack?.title || '—'}</dd>
          </div>
        </dl>

        <div
          className={`pt-2 border-t border-dashed flex items-center justify-between gap-3 ${
            isZine ? 'border-[#141413]/25' : 'border-white/20'
          }`}
        >
          <div className="h-6 flex items-stretch gap-[1.5px] overflow-hidden" aria-hidden="true">
            {barcodeBars.map((w, idx) => (
              <span
                key={idx}
                style={{ width: `${w * 1.2}px`, backgroundColor: isZine ? '#141413' : '#F3F2EC' }}
                className="h-full block shrink-0 opacity-80"
              />
            ))}
          </div>
          <span className="font-mono text-[9.5px] opacity-60 tabular-nums shrink-0">RFX-2026</span>
        </div>
      </motion.div>

      {/* Clean Style Selector + Export Actions */}
      <div onClick={(e) => e.stopPropagation()} className="relative z-20 space-y-2.5">
        {onSelectModel && (
          <div className="grid grid-cols-4 gap-1 bg-black/35 p-1 rounded-lg border border-white/[0.12]">
            {WRAPPED_VISUAL_MODELS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  triggerHaptic(5);
                  onSelectModel(m.id);
                }}
                className="h-7 px-1.5 rounded-md text-[10px] font-semibold truncate cursor-pointer transition-colors"
                style={
                  modelId === m.id
                    ? { backgroundColor: palette.accent, color: accentInk }
                    : { color: 'rgba(243,242,236,0.72)' }
                }
              >
                {m.shortLabel}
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
            className="h-11 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            style={{ backgroundColor: palette.accent, color: accentInk }}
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
            className="h-11 px-3 rounded-xl bg-[#F3F2EC] hover:bg-white disabled:opacity-60 text-[#0B0F0C] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <Share2 className="w-4 h-4 shrink-0" />
            <span>{sharingMedia ? 'Menyiapkan...' : 'Bagikan Story'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
