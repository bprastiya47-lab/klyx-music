import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Disc3, Download, Play, Share2 } from 'lucide-react';
import {
  WRAPPED_VISUAL_MODELS,
  type WrappedStats2026,
  type WrappedVisualModelId,
} from '../../utils/wrappedStats';
import { ReFourXMark } from '../KlyxLogo';
import { triggerHaptic } from '../../utils/appPreferences';
import { Wrapped2026AltModels } from './Wrapped2026AltModels';
export { getWrapped2026SlidePalette } from './wrappedThemes';

interface Wrapped2026KineticDeckProps {
  slide: number;
  modelId?: WrappedVisualModelId;
  onSelectModel?: (modelId: WrappedVisualModelId) => void;
  listenerName: string;
  stats: WrappedStats2026;
  animatedMinutes: number;
  isPlayingTopTrack?: boolean;
  onPlayTopTrack?: () => void;
  onDownloadPoster: () => void;
  onSharePoster: () => void;
  sharingMedia?: boolean;
  exportMsg?: string | null;
}

const EASE_SWISS = [0.16, 1, 0.3, 1] as const;

export const Wrapped2026KineticDeck: React.FC<Wrapped2026KineticDeckProps> = ({
  slide,
  modelId = 'kinetic-swiss',
  onSelectModel,
  listenerName,
  stats,
  animatedMinutes,
  onPlayTopTrack,
  onDownloadPoster,
  onSharePoster,
  sharingMedia = false,
  exportMsg = null,
}) => {
  const [slide3Tab, setSlide3Tab] = useState<'tracks' | 'artists'>('tracks');

  const topArtist = stats.topArtists[0];
  const topTrack = stats.topTracks[0];
  const hoursTotal = Math.max(1, Math.round(stats.totalMinutes / 60));

  const barcodeBars = useMemo(() => {
    const seed = `${stats.totalMinutes}${stats.streakDays}2026REFOURX`;
    return Array.from({ length: 42 }, (_, i) => {
      const code = seed.charCodeAt(i % seed.length);
      return ((code + i * 7) % 3) + 1;
    });
  }, [stats.streakDays, stats.totalMinutes]);

  // Delegate alternative visual models (Studio Mastering, Editorial Zine, Gallery Darkroom)
  if (modelId !== 'kinetic-swiss') {
    return (
      <Wrapped2026AltModels
        slide={slide}
        modelId={modelId}
        listenerName={listenerName}
        stats={stats}
        animatedMinutes={animatedMinutes}
        slide3Tab={slide3Tab}
        onSetSlide3Tab={setSlide3Tab}
        onSelectModel={onSelectModel}
        onPlayTopTrack={onPlayTopTrack}
        onDownloadPoster={onDownloadPoster}
        onSharePoster={onSharePoster}
        sharingMedia={sharingMedia}
        exportMsg={exportMsg}
        barcodeBars={barcodeBars}
      />
    );
  }

  // =========================================================================
  // SLIDE 1 — ELECTRIC LIME (#C4F135): SWISS MONOGRAPH COVER
  // =========================================================================
  if (slide === 0) {
    return (
      <div className="relative w-full h-full bg-[#C4F135] text-[#0B0F0C] overflow-hidden flex flex-col justify-between px-6 pt-[92px] pb-6 select-none">
        <div className="rfx-riso-grain pointer-events-none absolute inset-0 opacity-40" aria-hidden="true" />

        {/* Editorial Masthead Rule */}
        <div className="relative z-10 flex items-center justify-between border-b border-[#0B0F0C]/25 pb-2.5 text-[11px] font-medium">
          <span className="font-mono tracking-[0.08em]">ReFourX · Edisi Tahunan</span>
          <span className="font-mono tabular-nums font-semibold">01 / 05</span>
        </div>

        {/* Center Architectural Title + Mark Lockup */}
        <div className="relative z-10 my-auto space-y-6">
          <motion.div
            initial={{ y: 18, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: 0.45, ease: EASE_SWISS }}
            className="flex items-end justify-between gap-4"
          >
            <div className="space-y-1">
              <p className="text-xs font-medium text-[#0B0F0C]/70">Kilas Balik Dengar</p>
              <h2 className="font-display text-[54px] sm:text-[62px] font-black leading-[0.88] tracking-[-0.045em] text-[#0B0F0C]">
                Wrapped
              </h2>
            </div>
            <div className="w-16 h-16 shrink-0 border border-[#0B0F0C] bg-[#0B0F0C] flex items-center justify-center">
              <ReFourXMark size={38} withTile={false} />
            </div>
          </motion.div>

          <motion.div
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 0.5, delay: 0.1, ease: EASE_SWISS }}
            className="h-px w-full bg-[#0B0F0C]/30 origin-left"
          />

          <motion.div
            initial={{ y: 14, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: 0.45, delay: 0.14, ease: EASE_SWISS }}
            className="flex items-baseline justify-between gap-4"
          >
            <p className="font-display text-[84px] sm:text-[94px] font-black leading-[0.82] tracking-[-0.06em] tabular-nums text-[#0B0F0C]">
              2026
            </p>
            <div className="text-right space-y-0.5 text-xs text-[#0B0F0C]/80">
              <p className="font-mono tabular-nums font-semibold text-[#0B0F0C]">
                {stats.totalPlays.toLocaleString('id-ID')} putaran
              </p>
              <p className="font-mono tabular-nums">
                {stats.totalMinutes.toLocaleString('id-ID')} menit
              </p>
            </div>
          </motion.div>
        </div>

        {/* Quiet Archival Colophon */}
        <motion.div
          initial={{ y: 10, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.4, delay: 0.22, ease: EASE_SWISS }}
          className="relative z-10 border-t border-[#0B0F0C]/25 pt-3 flex items-center justify-between gap-3 text-xs"
        >
          <span className="font-semibold truncate">{listenerName || 'Pendengar'}</span>
          <span className="font-mono text-[11px] text-[#0B0F0C]/75 shrink-0">
            {stats.topGenre}
          </span>
        </motion.div>
      </div>
    );
  }

  // =========================================================================
  // SLIDE 2 — ARCHIVAL PAPER (#F3F2EC): TABULAR LISTENING LEDGER
  // =========================================================================
  if (slide === 1) {
    return (
      <div className="relative w-full h-full bg-[#F3F2EC] text-[#0B0F0C] overflow-hidden flex flex-col justify-between px-6 pt-[92px] pb-6 select-none">
        <div className="rfx-riso-grain pointer-events-none absolute inset-0 opacity-45" aria-hidden="true" />

        {/* Header Rule */}
        <div className="relative z-10 flex items-center justify-between border-b border-[#0B0F0C]/15 pb-2.5 text-[11px]">
          <span className="font-medium text-[#0B0F0C]/65">Total Waktu Dengar</span>
          <span className="font-mono tabular-nums font-semibold">02 / 05</span>
        </div>

        {/* Monumental Upright Tabular Counter */}
        <div className="relative z-10 my-auto space-y-6">
          <motion.div
            initial={{ y: 18, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: 0.45, ease: EASE_SWISS }}
            className="space-y-2"
          >
            <p className="font-display text-[76px] sm:text-[88px] font-black leading-[0.86] tracking-[-0.06em] text-[#0B0F0C] tabular-nums">
              {animatedMinutes.toLocaleString('id-ID')}
            </p>
            <div className="flex items-baseline justify-between gap-3 pt-1">
              <p className="font-display text-2xl font-bold tracking-tight text-[#0B0F0C]">
                menit bersama musik
              </p>
              <span className="font-mono text-xs font-semibold text-[#0B0F0C]/60 tabular-nums shrink-0">
                {hoursTotal.toLocaleString('id-ID')} jam
              </span>
            </div>
          </motion.div>

          {/* Architectural Accent Index Strip */}
          <div className="space-y-2">
            <div className="h-2 w-full bg-[#0B0F0C]/10 overflow-hidden">
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.7, delay: 0.15, ease: EASE_SWISS }}
                className="h-full bg-[#0B0F0C] origin-left"
                style={{ width: `${Math.min(100, Math.max(18, stats.streakDays * 2))}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-[#0B0F0C]/70">
              <span>Peringkat pendengar</span>
              <span className="font-mono font-bold text-[#0B0F0C] tabular-nums">
                {stats.percentile} · {stats.totalPlays.toLocaleString('id-ID')} putaran
              </span>
            </div>
          </div>
        </div>

        {/* Hairline 2-Column Ledger Footer */}
        <motion.div
          initial={{ y: 12, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.4, delay: 0.2, ease: EASE_SWISS }}
          className="relative z-10 grid grid-cols-2 border-t border-[#0B0F0C]/20 pt-3.5"
        >
          <div className="pr-3">
            <p className="text-[11px] text-[#0B0F0C]/60">Streak terpanjang</p>
            <p className="font-display text-2xl font-bold tabular-nums mt-0.5 text-[#0B0F0C]">
              {stats.streakDays} hari
            </p>
          </div>
          <div className="pl-3.5 border-l border-[#0B0F0C]/15">
            <p className="text-[11px] text-[#0B0F0C]/60">Jam puncak dengar</p>
            <p className="font-display text-base font-bold truncate mt-1.5 text-[#0B0F0C]">
              {stats.peakHour}
            </p>
          </div>
        </motion.div>
      </div>
    );
  }

  // =========================================================================
  // SLIDE 3 — PITCH OBSIDIAN (#0B0F0C): RECORD SLEEVE & TOP 5 CHART
  // =========================================================================
  if (slide === 2) {
    const heroImg = topTrack?.coverUrl || topArtist?.avatarUrl || null;
    return (
      <div className="relative w-full h-full bg-[#0B0F0C] text-[#F3F2EC] overflow-hidden flex flex-col justify-between px-6 pt-[90px] pb-5 select-none">
        <div className="rfx-riso-grain pointer-events-none absolute inset-0 opacity-35" aria-hidden="true" />

        {/* Header Rule */}
        <div className="relative z-10 flex items-center justify-between border-b border-white/[0.12] pb-2 text-[11px] text-white/60">
          <span>Lagu &amp; Artis Teratas</span>
          <span className="font-mono tabular-nums text-white/80">03 / 05</span>
        </div>

        {/* Clean Matte Sleeve + Grooved Vinyl Disc */}
        <div className="relative z-10 flex items-center gap-4 py-2">
          <div className="relative w-[176px] h-[132px] shrink-0">
            {/* Matte Grooved Vinyl peeking out right */}
            <motion.div
              initial={{ x: -24, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              transition={{ duration: 0.55, delay: 0.12, ease: EASE_SWISS }}
              className="absolute right-0 top-1/2 -translate-y-1/2 w-[122px] h-[122px] rounded-full border border-white/15 flex items-center justify-center"
              style={{
                background:
                  'repeating-radial-gradient(circle at center, #181B19 0px, #0B0D0C 3px, #141715 6px)',
              }}
            >
              <div className="rfx-vinyl-spin w-full h-full rounded-full flex items-center justify-center">
                <div className="w-10 h-10 rounded-full bg-[#C4F135] border-2 border-[#0B0F0C] flex items-center justify-center">
                  <div className="w-2.5 h-2.5 rounded-full bg-[#0B0F0C]" />
                </div>
              </div>
            </motion.div>

            {/* Clean Square Matte Sleeve */}
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.4, ease: EASE_SWISS }}
              className="relative z-10 w-[132px] h-[132px] bg-[#151A17] border border-white/15 overflow-hidden flex items-center justify-center shadow-[0_14px_32px_rgba(0,0,0,0.75)]"
            >
              {heroImg ? (
                <img
                  src={heroImg}
                  alt={topTrack?.title || topArtist?.name || 'Lagu Teratas'}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-3 text-center">
                  <Disc3 className="w-9 h-9 text-[#C4F135]" />
                  <span className="font-display text-xs font-bold text-[#F3F2EC] line-clamp-2">
                    {topArtist?.name}
                  </span>
                </div>
              )}
            </motion.div>
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="font-mono text-[11px] text-[#C4F135] tabular-nums">
              01 · {topTrack?.plays ?? topArtist?.plays ?? 1}× putar
            </p>
            <h2 className="font-display text-xl font-bold leading-snug text-[#F3F2EC] line-clamp-2">
              {topTrack?.title || 'Belum ada lagu'}
            </h2>
            <p className="text-xs text-white/60 truncate">{topTrack?.artist || topArtist?.name || '—'}</p>
            {onPlayTopTrack && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  triggerHaptic(6);
                  onPlayTopTrack();
                }}
                aria-label="Putar Lagu Teratas"
                className="mt-1 h-8 px-3 rounded-lg bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Play className="w-3 h-3 fill-current" />
                <span>Putar</span>
              </button>
            )}
          </div>
        </div>

        {/* Clean Hairline-Divided Top 5 Table */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative z-20 border-t border-white/[0.12] pt-3 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 bg-white/[0.06] p-0.5 rounded-lg">
              <button
                type="button"
                onClick={() => setSlide3Tab('tracks')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  slide3Tab === 'tracks' ? 'bg-[#C4F135] text-[#0B0F0C]' : 'text-white/65 hover:text-white'
                }`}
              >
                Top 5 Lagu
              </button>
              <button
                type="button"
                onClick={() => setSlide3Tab('artists')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  slide3Tab === 'artists' ? 'bg-[#C4F135] text-[#0B0F0C]' : 'text-white/65 hover:text-white'
                }`}
              >
                Top 5 Artis
              </button>
            </div>
            <span className="font-mono text-[10.5px] text-white/45 tabular-nums">Rekap 2026</span>
          </div>

          <ol className="divide-y divide-white/[0.08]">
            {slide3Tab === 'tracks'
              ? stats.topTracks.slice(0, 5).map((tr, i) => (
                  <li key={`${tr.title}-${i}`} className="py-1.5 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`font-mono text-[11px] tabular-nums w-5 shrink-0 ${
                          i === 0 ? 'text-[#C4F135] font-bold' : 'text-white/40'
                        }`}
                      >
                        0{i + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="font-medium text-[#F3F2EC] truncate">{tr.title}</p>
                        <p className="text-[10.5px] text-white/45 truncate">{tr.artist}</p>
                      </div>
                    </div>
                    <span className="font-mono text-[11px] text-white/60 tabular-nums shrink-0">
                      {tr.plays}×
                    </span>
                  </li>
                ))
              : stats.topArtists.slice(0, 5).map((ar, i) => (
                  <li key={`${ar.name}-${i}`} className="py-2 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`font-mono text-[11px] tabular-nums w-5 shrink-0 ${
                          i === 0 ? 'text-[#FF4F17] font-bold' : 'text-white/40'
                        }`}
                      >
                        0{i + 1}
                      </span>
                      <span className="font-medium text-[#F3F2EC] truncate">{ar.name}</span>
                    </div>
                    <span className="font-mono text-[11px] text-white/60 tabular-nums shrink-0">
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
  // SLIDE 4 — SIGNAL VERMILION (#FF4F17): SWISS PROPORTION MOOD & GENRE CHART
  // =========================================================================
  if (slide === 3) {
    const moodRows = [
      { label: 'Fokus', value: stats.moodProfile.scores.fokus },
      { label: 'Santai', value: stats.moodProfile.scores.santai },
      { label: 'Galau', value: stats.moodProfile.scores.galau },
      { label: 'Energi', value: stats.moodProfile.scores.energi },
    ];
    const maxMood = Math.max(...moodRows.map((m) => m.value), 1);

    return (
      <div className="relative w-full h-full bg-[#FF4F17] text-[#0B0F0C] overflow-hidden flex flex-col justify-between px-6 pt-[92px] pb-6 select-none">
        <div className="rfx-riso-grain pointer-events-none absolute inset-0 opacity-35" aria-hidden="true" />

        {/* Header Rule */}
        <div className="relative z-10 flex items-center justify-between border-b border-[#0B0F0C]/25 pb-2.5 text-[11px]">
          <span className="font-medium text-[#0B0F0C]/80">Profil Suasana &amp; Genre</span>
          <span className="font-mono tabular-nums font-semibold">04 / 05</span>
        </div>

        {/* Dominant Mood Headline */}
        <div className="relative z-10 space-y-1.5 pt-2">
          <h2 className="font-display text-[34px] sm:text-[40px] font-black leading-[0.95] tracking-[-0.03em] text-[#0B0F0C]">
            {stats.moodProfile.title}
          </h2>
          <p className="text-xs leading-relaxed text-[#0B0F0C]/80 line-clamp-2">
            {stats.moodProfile.description}
          </p>
        </div>

        {/* Precision Swiss Horizontal Proportion Bars */}
        <div className="relative z-10 my-auto space-y-4 py-2">
          {moodRows.map((row, idx) => {
            const isTop = row.value === maxMood;
            return (
              <div key={row.label} className="space-y-1.5">
                <div className="flex items-baseline justify-between text-xs">
                  <span className={isTop ? 'font-bold text-[#0B0F0C]' : 'font-medium text-[#0B0F0C]/80'}>
                    {row.label}
                  </span>
                  <span className="font-mono font-bold tabular-nums text-[#0B0F0C]">{row.value}%</span>
                </div>
                <div className="h-2.5 w-full bg-[#0B0F0C]/15 overflow-hidden">
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.55, delay: idx * 0.07, ease: EASE_SWISS }}
                    className={`h-full origin-left ${isTop ? 'bg-[#F3F2EC]' : 'bg-[#0B0F0C]'}`}
                    style={{ width: `${Math.max(4, row.value)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Unboxed Genre Breakdown Footer */}
        <div className="relative z-10 border-t border-[#0B0F0C]/25 pt-3 space-y-1.5">
          <p className="text-[11px] font-semibold text-[#0B0F0C]/75">
            Genre dominan · {stats.topGenre}
          </p>
          <p className="font-mono text-[11px] text-[#0B0F0C] tabular-nums leading-relaxed">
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
  // SLIDE 5 — DEEP FOREST (#0F2418): ARCHIVAL MONOGRAPH PASS & EXPORT
  // =========================================================================
  return (
    <div className="relative w-full h-full bg-[#0F2418] text-[#F3F2EC] overflow-hidden flex flex-col justify-between px-6 pt-[90px] pb-5 select-none">
      <div className="rfx-riso-grain pointer-events-none absolute inset-0 opacity-35" aria-hidden="true" />

      {/* Header Rule */}
      <div className="relative z-10 flex items-center justify-between border-b border-white/[0.14] pb-2 text-[11px] text-white/65">
        <span>Persona Pendengar</span>
        <span className="font-mono tabular-nums text-[#C4F135]">05 / 05</span>
      </div>

      {/* Upright Editorial Persona Lockup */}
      <motion.div
        initial={{ y: 14, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.45, ease: EASE_SWISS }}
        className="relative z-10 space-y-1 pt-2"
      >
        <h2 className="font-display text-[32px] sm:text-[38px] font-black leading-[0.94] tracking-[-0.03em] text-[#C4F135]">
          {stats.sonicPersona.badge}
        </h2>
        <p className="text-xs text-[#F3F2EC]/75">
          {stats.sonicPersona.title} · {stats.percentile}
        </p>
      </motion.div>

      {/* Upright Archival Summary Plate */}
      <motion.div
        initial={{ y: 16, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.45, delay: 0.1, ease: EASE_SWISS }}
        className="relative z-10 my-auto bg-[#E8E5D8] text-[#0B0F0C] p-4 space-y-3 border border-[#0B0F0C]/20"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#0B0F0C]/15 pb-2.5">
          <div className="min-w-0">
            <p className="font-display text-sm font-bold truncate">{listenerName || 'Pendengar'}</p>
            <p className="font-mono text-[10.5px] text-[#0B0F0C]/60 tabular-nums">
              Arsip Dengar 2026
            </p>
          </div>
          <div className="w-9 h-9 bg-[#0B0F0C] flex items-center justify-center shrink-0">
            <ReFourXMark size={22} withTile={false} />
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[11px]">
          <div>
            <dt className="text-[#0B0F0C]/55">Total waktu</dt>
            <dd className="font-mono font-bold tabular-nums">
              {stats.totalMinutes.toLocaleString('id-ID')} menit
            </dd>
          </div>
          <div>
            <dt className="text-[#0B0F0C]/55">Streak &amp; puncak</dt>
            <dd className="font-mono font-bold tabular-nums">
              {stats.streakDays} hari · {stats.peakHour.slice(0, 5)}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-[#0B0F0C]/55">Artis utama</dt>
            <dd className="font-semibold truncate">{topArtist?.name || '—'}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-[#0B0F0C]/55">Lagu utama</dt>
            <dd className="font-semibold truncate">{topTrack?.title || '—'}</dd>
          </div>
        </dl>

        <div className="pt-2 border-t border-dashed border-[#0B0F0C]/25 flex items-center justify-between gap-3">
          <div className="h-6 flex items-stretch gap-[1.5px] overflow-hidden" aria-hidden="true">
            {barcodeBars.map((w, idx) => (
              <span
                key={idx}
                style={{ width: `${w * 1.2}px` }}
                className="bg-[#0B0F0C] h-full block shrink-0"
              />
            ))}
          </div>
          <span className="font-mono text-[9.5px] text-[#0B0F0C]/65 tabular-nums shrink-0">
            RFX-2026
          </span>
        </div>
      </motion.div>

      {/* Footer Actions + Clean 4-Style Segmented Selector */}
      <div onClick={(e) => e.stopPropagation()} className="relative z-20 space-y-2.5">
        {onSelectModel && (
          <div className="grid grid-cols-4 gap-1 bg-black/35 p-1 rounded-lg border border-white/[0.10]">
            {WRAPPED_VISUAL_MODELS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  triggerHaptic(5);
                  onSelectModel(m.id);
                }}
                className={`h-7 px-1.5 rounded-md text-[10px] font-semibold truncate cursor-pointer transition-colors ${
                  modelId === m.id
                    ? 'bg-[#C4F135] text-[#0B0F0C]'
                    : 'text-white/70 hover:text-white'
                }`}
              >
                {m.shortLabel}
              </button>
            ))}
          </div>
        )}

        {exportMsg && (
          <p className="text-center font-mono text-[10.5px] text-[#C4F135]">{exportMsg}</p>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(8);
              onDownloadPoster();
            }}
            className="h-11 px-3 rounded-xl bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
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
