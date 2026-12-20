import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Disc3, Download, Music2, Play, Share2, Sparkles } from 'lucide-react';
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

function buildStarburstPolygonPoints(spikes: number, outerR: number, innerR: number, cx = 60, cy = 60): string {
  const pts: string[] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / spikes - Math.PI / 2;
    pts.push(`${(cx + Math.cos(angle) * r).toFixed(1)},${(cy + Math.sin(angle) * r).toFixed(1)}`);
  }
  return pts.join(' ');
}

const STARBURST_10 = buildStarburstPolygonPoints(10, 56, 28);
const STARBURST_16 = buildStarburstPolygonPoints(16, 56, 43);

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

  const personaWords = useMemo(() => {
    const parts = stats.sonicPersona.badge.trim().split(/\s+/);
    return {
      line1: (parts[0] || 'PENJELAJAH').toUpperCase(),
      line2: (parts.slice(1).join(' ') || 'LARUT').toUpperCase(),
    };
  }, [stats.sonicPersona.badge]);

  const barcodeBars = useMemo(() => {
    const seed = `${stats.totalMinutes}${stats.streakDays}2026REFOURX`;
    return Array.from({ length: 38 }, (_, i) => {
      const code = seed.charCodeAt(i % seed.length);
      return ((code + i * 7) % 3) + 1;
    });
  }, [stats.streakDays, stats.totalMinutes]);

  // Delegate alternative visual models (Neon Vinyl Club, Analog Zine, Sonic Aura 3D)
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
  // SLIDE 1 — ELECTRIC LIME (#C4F135): MONOGRAM EXPLOSION
  // =========================================================================
  if (slide === 0) {
    return (
      <div className="relative w-full h-full bg-[#C4F135] text-[#0B0F0C] overflow-hidden flex flex-col justify-between px-5 pt-[88px] pb-6 select-none">
        <div className="rfx-riso-grain pointer-events-none absolute inset-0" aria-hidden="true" />

        {/* Sweeping Diagonal Zebra Ribbon Stripes */}
        <motion.svg
          initial={{ x: -160, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
          viewBox="0 0 420 260"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-[-10%] top-[28%] w-[120%] h-[42%]"
        >
          <path d="M-20,210 C110,115 260,130 440,25" fill="none" stroke="#F3F2EC" strokeWidth="78" />
          <path d="M-20,185 C110,90 260,105 440,0" fill="none" stroke="#0B0F0C" strokeWidth="14" />
          <path d="M-20,210 C110,115 260,130 440,25" fill="none" stroke="#0B0F0C" strokeWidth="14" />
          <path d="M-20,235 C110,140 260,155 440,50" fill="none" stroke="#0B0F0C" strokeWidth="14" />
        </motion.svg>

        {/* Floating Kinetic Confetti Shards */}
        <motion.span
          aria-hidden="true"
          initial={{ scale: 0, rotate: -40 }}
          animate={{ scale: 1, rotate: 12 }}
          transition={{ delay: 0.15, type: 'spring', stiffness: 260, damping: 16 }}
          className="pointer-events-none absolute top-[88px] left-8 w-4 h-4 border-2 border-[#0B0F0C] rotate-12"
        />
        <motion.span
          aria-hidden="true"
          initial={{ scale: 0, y: 20 }}
          animate={{ scale: 1, y: 0 }}
          transition={{ delay: 0.22, type: 'spring', stiffness: 260, damping: 15 }}
          className="pointer-events-none absolute top-[94px] right-9 w-5 h-5 bg-[#0B0F0C] -rotate-12"
          style={{ clipPath: 'polygon(50% 0%, 0% 100%, 100% 100%)' }}
        />
        <motion.span
          aria-hidden="true"
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ delay: 0.3, type: 'spring', stiffness: 220, damping: 14 }}
          className="pointer-events-none absolute bottom-16 right-8 w-5 h-5 rounded-full border-2 border-[#0B0F0C]"
        />

        {/* Top Tilted Double-Bordered REFOURX Sticker Pill */}
        <div className="relative z-10 flex justify-center">
          <motion.div
            initial={{ y: -28, rotate: -14, scale: 0.7, opacity: 0 }}
            animate={{ y: 0, rotate: -6, scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 300, damping: 18 }}
            className="px-6 py-2 rounded-full bg-[#F3F2EC] border-2 border-[#0B0F0C] shadow-[4px_4px_0px_#0B0F0C]"
          >
            <span className="font-display text-lg font-black tracking-[0.14em] text-[#0B0F0C]">
              REFOURX
            </span>
          </motion.div>
        </div>

        {/* Center Monogram Explosion Stage */}
        <div className="relative z-10 flex flex-col items-center justify-center my-auto">
          <motion.h2
            initial={{ scaleY: 1.5, y: 28, opacity: 0 }}
            animate={{ scaleY: 1, y: 0, opacity: 1 }}
            transition={{ delay: 0.08, type: 'spring', stiffness: 260, damping: 20 }}
            className="font-display text-[56px] sm:text-[64px] font-black leading-[0.86] tracking-[-0.05em] uppercase text-[#0B0F0C]"
          >
            WRAPPED
          </motion.h2>

          {/* Exploding 3D Metallic RX Monogram + Starburst Stickers */}
          <div className="relative my-2 flex items-center justify-center">
            <motion.svg
              aria-hidden="true"
              viewBox="0 0 120 120"
              initial={{ scale: 0, rotate: -45 }}
              animate={{ scale: 1, rotate: 14 }}
              transition={{ delay: 0.18, type: 'spring', stiffness: 240, damping: 16 }}
              className="w-24 h-24 absolute -left-12 -top-4 drop-shadow-[2px_2px_0px_#0B0F0C]"
            >
              <polygon points={STARBURST_10} fill="#F3F2EC" stroke="#0B0F0C" strokeWidth="2.5" />
            </motion.svg>
            <motion.svg
              aria-hidden="true"
              viewBox="0 0 120 120"
              initial={{ scale: 0, rotate: 45 }}
              animate={{ scale: 1, rotate: -18 }}
              transition={{ delay: 0.24, type: 'spring', stiffness: 240, damping: 16 }}
              className="w-20 h-20 absolute -right-10 -bottom-4 drop-shadow-[2px_2px_0px_#0B0F0C]"
            >
              <polygon points={STARBURST_10} fill="#F3F2EC" stroke="#0B0F0C" strokeWidth="2.5" />
            </motion.svg>

            <motion.div
              initial={{ scale: 0.2, rotate: -26, opacity: 0 }}
              animate={{ scale: 1, rotate: -8, opacity: 1 }}
              transition={{ delay: 0.14, type: 'spring', stiffness: 240, damping: 15 }}
              className="relative z-10 p-4 rounded-3xl bg-gradient-to-br from-[#FFFFFF] via-[#C8D0CA] to-[#525A55] border-2 border-[#0B0F0C] shadow-[8px_10px_0px_#0B0F0C]"
            >
              <ReFourXMark size={108} withTile={false} />
            </motion.div>
          </div>

          <motion.div
            initial={{ scaleY: 1.4, y: -20, opacity: 0 }}
            animate={{ scaleY: 1, y: 0, opacity: 1 }}
            transition={{ delay: 0.2, type: 'spring', stiffness: 240, damping: 20 }}
            className="text-center"
          >
            <p className="font-display text-[56px] sm:text-[64px] font-black leading-[0.86] tracking-[-0.05em] uppercase text-[#0B0F0C]">
              WRAPPED
            </p>
            <p className="font-display text-[54px] sm:text-[62px] font-black leading-[0.88] tracking-[-0.04em] text-[#0B0F0C] tabular-nums">
              2026
            </p>
          </motion.div>
        </div>

        {/* Footer Tag */}
        <motion.div
          initial={{ y: 18, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.35 }}
          className="relative z-10 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#0B0F0C] text-[#F3F2EC]"
        >
          <span className="font-mono text-[11px] font-bold uppercase tracking-wider truncate">
            {listenerName || 'Pendengar'} · KILAS BALIK MUSIK
          </span>
          <span className="font-mono text-[11px] font-bold text-[#C4F135] shrink-0">
            01 / 05 →
          </span>
        </motion.div>
      </div>
    );
  }

  // =========================================================================
  // SLIDE 2 — WARM OFF-WHITE (#F3F2EC): KINETIC NUMBERS
  // =========================================================================
  if (slide === 1) {
    return (
      <div className="relative w-full h-full bg-[#F3F2EC] text-[#0B0F0C] overflow-hidden flex flex-col justify-between px-5 pt-[88px] pb-6 select-none">
        <div className="rfx-riso-grain pointer-events-none absolute inset-0" aria-hidden="true" />

        {/* Sweeping Looped Kinetic Ribbons (Electric Lime + Signal Tangerine) */}
        <svg
          viewBox="0 0 400 720"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full"
        >
          <motion.path
            d="M-30,175 C90,155 155,145 145,75 C135,15 75,35 90,115 C110,220 265,260 250,390 C235,490 365,505 430,490"
            fill="none"
            stroke="#C4F135"
            strokeWidth="36"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
          />
          <motion.path
            d="M-30,520 C125,525 180,625 185,735 M70,735 C95,585 205,405 425,395"
            fill="none"
            stroke="#FF4F17"
            strokeWidth="34"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.95, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
          />
        </svg>

        {/* Top Micro Tag */}
        <div className="relative z-10 flex items-center justify-between">
          <span className="px-3 py-1 rounded-full bg-[#0B0F0C] text-[#F3F2EC] font-mono text-[10.5px] font-bold uppercase tracking-widest">
            TOTAL WAKTU DENGAR
          </span>
          <span className="font-mono text-xs font-extrabold text-[#0B0F0C] tabular-nums">
            {hoursTotal.toLocaleString('en-US')} JAM
          </span>
        </div>

        {/* Center Massive Tilted Kinetic Counter Roll */}
        <div className="relative z-10 flex flex-col items-center justify-center my-auto">
          <motion.div
            initial={{ scale: 0.65, rotate: -14, y: 24, opacity: 0 }}
            animate={{ scale: 1, rotate: -6, y: 0, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 260, damping: 18 }}
            className="text-center"
          >
            <p className="font-display text-[78px] sm:text-[92px] font-black leading-[0.86] tracking-[-0.06em] text-[#0B0F0C] tabular-nums drop-shadow-[3px_3px_0px_rgba(243,242,236,0.9)]">
              {animatedMinutes.toLocaleString('en-US')}
            </p>
          </motion.div>

          {/* Tilted Crisp Paper Tape Sticker: MENIT */}
          <motion.div
            initial={{ x: 50, rotate: 6, opacity: 0 }}
            animate={{ x: 16, rotate: -7, opacity: 1 }}
            transition={{ delay: 0.2, type: 'spring', stiffness: 250, damping: 18 }}
            className="mt-4 px-7 py-2.5 bg-[#F3F2EC] border-2 border-[#0B0F0C] shadow-[6px_6px_0px_#0B0F0C]"
          >
            <span className="font-display text-4xl sm:text-[42px] font-black tracking-[-0.03em] text-[#0B0F0C] leading-none">
              MENIT
            </span>
          </motion.div>

          {/* Spiky Electric Lime Starburst Badge: TOP 1% */}
          <motion.div
            initial={{ scale: 0, rotate: -45 }}
            animate={{ scale: 1, rotate: 8 }}
            transition={{ delay: 0.32, type: 'spring', stiffness: 280, damping: 15 }}
            className="relative self-end mr-2 mt-4 w-28 h-28 flex items-center justify-center"
          >
            <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full drop-shadow-[3px_4px_0px_#0B0F0C]">
              <polygon points={STARBURST_16} fill="#C4F135" stroke="#0B0F0C" strokeWidth="2.5" />
            </svg>
            <div className="relative z-10 text-center leading-tight">
              <p className="font-display text-[13px] font-black uppercase text-[#0B0F0C]">
                {stats.percentile.split(' ')[0]}
              </p>
              <p className="font-display text-2xl font-black text-[#0B0F0C] tabular-nums">
                {stats.percentile.split(' ').slice(1).join(' ') || '1%'}
              </p>
            </div>
          </motion.div>
        </div>

        {/* Bottom Stats Bar: Streak + Peak Hour */}
        <motion.div
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.4 }}
          className="relative z-10 grid grid-cols-2 gap-2"
        >
          <div className="rounded-xl bg-[#0B0F0C] text-[#F3F2EC] p-3">
            <p className="font-mono text-[9.5px] uppercase tracking-wider text-[#C4F135]">
              STREAK TERPANJANG
            </p>
            <p className="font-display text-xl font-black tabular-nums mt-0.5">
              {stats.streakDays} Hari
            </p>
          </div>
          <div className="rounded-xl bg-[#0B0F0C] text-[#F3F2EC] p-3">
            <p className="font-mono text-[9.5px] uppercase tracking-wider text-[#FF4F17]">
              JAM PUNCAK
            </p>
            <p className="font-display text-sm sm:text-base font-black truncate mt-1">
              {stats.peakHour}
            </p>
          </div>
        </motion.div>
      </div>
    );
  }

  // =========================================================================
  // SLIDE 3 — PITCH OBSIDIAN (#0B0F0C): PORTRAIT MOTION (TOP ARTIS & TOP LAGU)
  // =========================================================================
  if (slide === 2) {
    const heroImg = topTrack?.coverUrl || topArtist?.avatarUrl || null;
    return (
      <div className="relative w-full h-full bg-[#0B0F0C] text-[#F3F2EC] overflow-hidden flex flex-col justify-between px-5 pt-[86px] pb-5 select-none">
        <div className="rfx-riso-grain pointer-events-none absolute inset-0 opacity-70" aria-hidden="true" />

        {/* Torn-Paper Portrait Collage + Sliding Spinning Vinyl Record */}
        <div className="relative z-10 flex items-center justify-center pt-1">
          <div className="relative w-[228px] sm:w-[248px] h-[196px]">
            {/* Spinning Glossy Vinyl Sliding Out Right */}
            <motion.div
              initial={{ x: -55, rotate: -90, opacity: 0 }}
              animate={{ x: 46, rotate: 0, opacity: 1 }}
              transition={{ delay: 0.18, type: 'spring', stiffness: 180, damping: 18 }}
              className="absolute right-0 top-1/2 -translate-y-1/2 w-[178px] h-[178px] rounded-full bg-[#111312] border border-white/15 shadow-2xl flex items-center justify-center"
              style={{
                background:
                  'repeating-radial-gradient(circle at center, #181B19 0px, #0A0C0B 3px, #141816 6px)',
              }}
            >
              <div className="rfx-vinyl-spin w-full h-full rounded-full flex items-center justify-center">
                <div className="w-16 h-16 rounded-full bg-[#F3F2EC] border-4 border-[#0B0F0C] flex items-center justify-center relative overflow-hidden">
                  <div className="absolute bottom-0 right-0 w-8 h-8 bg-[#FF4F17]" />
                  <div className="w-3.5 h-3.5 rounded-full bg-[#0B0F0C] relative z-10" />
                </div>
              </div>
            </motion.div>

            {/* Torn Paper Frame + Masking Tape Strips */}
            <motion.div
              initial={{ scale: 0.82, rotate: -5, opacity: 0 }}
              animate={{ scale: 1, rotate: -1.5, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 240, damping: 18 }}
              className="relative z-10 w-[178px] h-[192px] bg-[#F3F2EC] p-2 shadow-[0_18px_40px_rgba(0,0,0,0.85)]"
              style={{
                clipPath:
                  'polygon(0% 1%, 96% 0%, 100% 14%, 97% 31%, 100% 48%, 96% 65%, 99% 83%, 95% 100%, 2% 99%, 0% 82%, 2% 60%, 0% 35%)',
              }}
            >
              <div className="w-full h-full bg-[#121713] overflow-hidden relative flex items-center justify-center">
                {heroImg ? (
                  <img
                    src={heroImg}
                    alt={topTrack?.title || topArtist?.name || 'Top Anthem'}
                    className="w-full h-full object-cover grayscale contrast-125"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-[#232825] via-[#121713] to-[#0B0F0C] flex flex-col items-center justify-center gap-2 p-3 text-center">
                    <Disc3 className="w-12 h-12 text-[#C4F135]" />
                    <span className="font-display text-lg font-black text-[#F3F2EC] leading-tight">
                      {topArtist?.name}
                    </span>
                  </div>
                )}
              </div>
            </motion.div>

            {/* Translucent Masking Tape Top & Bottom-Right */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-2.5 left-6 z-20 w-20 h-6 bg-[#E5E3D8]/55 backdrop-blur-xs -rotate-6 shadow"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-1 right-10 z-20 w-16 h-5 bg-[#E5E3D8]/45 backdrop-blur-xs -rotate-12"
            />

            {/* Tilted Signal Tangerine Postage Stamp Sticker: #01 TERATAS */}
            <motion.div
              initial={{ scale: 0, rotate: -26 }}
              animate={{ scale: 1, rotate: -10 }}
              transition={{ delay: 0.25, type: 'spring', stiffness: 280, damping: 16 }}
              className="absolute -bottom-3 -left-3 z-30 px-3.5 py-2 bg-[#FF4F17] text-[#0B0F0C] shadow-[4px_4px_0px_#0B0F0C] border border-dashed border-[#0B0F0C]/50"
            >
              <p className="font-display text-2xl font-black leading-none">#01</p>
              <p className="font-mono text-[9.5px] font-extrabold uppercase tracking-wider leading-tight">
                TERATAS
              </p>
            </motion.div>
          </div>
        </div>

        {/* Bold Cream Condensed Headline + Lime Plays Pill */}
        <div className="relative z-10 text-center space-y-1.5">
          <motion.h2
            initial={{ y: 18, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.16 }}
            className="font-display text-3xl sm:text-[38px] font-black leading-[0.9] tracking-[-0.03em] uppercase text-[#F3F2EC]"
          >
            LAGU FAVORIT
          </motion.h2>
          <p className="text-sm font-bold text-[#F3F2EC] truncate px-2">
            {topTrack?.title} <span className="text-[#8E9690] font-normal">— {topTrack?.artist}</span>
          </p>

          <div className="flex items-center justify-center gap-2 pt-0.5">
            <motion.span
              initial={{ scale: 0.7, rotate: 8, opacity: 0 }}
              animate={{ scale: 1, rotate: -3, opacity: 1 }}
              transition={{ delay: 0.28, type: 'spring', stiffness: 280, damping: 16 }}
              className="px-4 py-1.5 rounded-full bg-[#C4F135] text-[#0B0F0C] font-display text-sm font-black tracking-tight"
            >
              {topTrack?.plays ?? topArtist?.plays ?? 1}x PUTAR
            </motion.span>
            {onPlayTopTrack && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  triggerHaptic(6);
                  onPlayTopTrack();
                }}
                aria-label="Putar Lagu #01"
                className="w-8 h-8 rounded-full bg-[#171D19] hover:bg-[#C4F135] text-[#F3F2EC] hover:text-[#0B0F0C] border border-white/15 flex items-center justify-center cursor-pointer transition-colors"
              >
                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
              </button>
            )}
          </div>
        </div>

        {/* Interactive Compact Top 5 Lagu / Top 5 Artis Lineup */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative z-20 rounded-2xl bg-[#121713]/95 border border-white/[0.10] p-2.5 space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2 pb-0.5">
            <div className="inline-flex rounded-full bg-[#0B0F0C] p-0.5 border border-white/[0.08]">
              <button
                type="button"
                onClick={() => setSlide3Tab('tracks')}
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold cursor-pointer ${
                  slide3Tab === 'tracks' ? 'bg-[#C4F135] text-[#0B0F0C]' : 'text-[#8E9690]'
                }`}
              >
                Top 5 Lagu
              </button>
              <button
                type="button"
                onClick={() => setSlide3Tab('artists')}
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold cursor-pointer ${
                  slide3Tab === 'artists' ? 'bg-[#C4F135] text-[#0B0F0C]' : 'text-[#8E9690]'
                }`}
              >
                Top 5 Artis
              </button>
            </div>
            <span className="font-mono text-[9.5px] text-[#8E9690] uppercase">2026 CHART</span>
          </div>

          <div className="space-y-1">
            {slide3Tab === 'tracks'
              ? stats.topTracks.slice(0, 5).map((tr, i) => (
                  <div key={`${tr.title}-${i}`} className="flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[10px] font-bold text-[#C4F135] w-4 shrink-0">
                        0{i + 1}
                      </span>
                      <span className="font-semibold text-[#F3F2EC] truncate">{tr.title}</span>
                      <span className="text-[#8E9690] truncate hidden sm:inline">· {tr.artist}</span>
                    </div>
                    <span className="font-mono text-[10px] text-[#8E9690] tabular-nums shrink-0">
                      {tr.plays}x
                    </span>
                  </div>
                ))
              : stats.topArtists.slice(0, 5).map((ar, i) => (
                  <div key={`${ar.name}-${i}`} className="flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[10px] font-bold text-[#FF4F17] w-4 shrink-0">
                        0{i + 1}
                      </span>
                      <span className="font-semibold text-[#F3F2EC] truncate">{ar.name}</span>
                    </div>
                    <span className="font-mono text-[10px] text-[#8E9690] tabular-nums shrink-0">
                      {ar.plays}x
                    </span>
                  </div>
                ))}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // SLIDE 4 — SIGNAL TANGERINE (#FF4F17): MOOD RADAR & GENRE DNA
  // =========================================================================
  if (slide === 3) {
    const { fokus, santai, galau, energi } = stats.moodProfile.scores;
    return (
      <div className="relative w-full h-full bg-[#FF4F17] text-[#FFFFFF] overflow-hidden flex flex-col justify-between px-5 pt-[84px] pb-5 select-none">
        <div className="rfx-riso-grain pointer-events-none absolute inset-0" aria-hidden="true" />

        {/* Arched Bold MOOD Display Header (matches ref-2-78.jpg) */}
        <div className="relative z-10 flex flex-col items-center">
          <svg viewBox="0 0 360 88" className="w-full max-w-[320px] h-20 overflow-visible">
            <defs>
              <path id="rfx-mood-arc" d="M 28,84 Q 180,14 332,84" fill="none" />
            </defs>
            <text
              fill="#FFFFFF"
              fontSize="62"
              fontWeight="900"
              fontFamily="Outfit, Plus Jakarta Sans, sans-serif"
              letterSpacing="-1"
            >
              <textPath href="#rfx-mood-arc" startOffset="50%" textAnchor="middle">
                MOOD
              </textPath>
            </text>
          </svg>
        </div>

        {/* Center Orbiting Liquid Blobs + 3D Brushed Liquid-Chrome Orb + 4 Mood Stickers */}
        <div className="relative z-10 flex items-center justify-center h-[270px] my-auto">
          {/* Organic Swirling Liquid Blobs & Wire Orbits */}
          <svg
            viewBox="0 0 360 280"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 w-full h-full overflow-visible"
          >
            <motion.path
              d="M25,130 C10,60 95,25 145,55 C170,70 110,120 75,155 C50,180 35,175 25,130 Z"
              fill="#0B0F0C"
              animate={{ rotate: [-3, 3, -3] }}
              transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
            />
            <motion.path
              d="M205,40 C265,20 340,70 330,135 C322,180 265,165 235,120 C208,80 175,52 205,40 Z"
              fill="#C4F135"
              animate={{ rotate: [3, -3, 3] }}
              transition={{ duration: 5.5, repeat: Infinity, ease: 'easeInOut' }}
            />
            <motion.path
              d="M28,225 C12,175 55,140 90,175 C120,205 148,258 100,268 C62,276 40,260 28,225 Z"
              fill="#F3F2EC"
              animate={{ y: [0, -6, 0] }}
              transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
            />
            <motion.path
              d="M175,245 C215,210 310,195 342,235 C362,260 315,280 245,275 C195,272 155,262 175,245 Z"
              fill="#0B0F0C"
              animate={{ x: [0, 6, 0] }}
              transition={{ duration: 6.5, repeat: Infinity, ease: 'easeInOut' }}
            />
            <ellipse
              cx="180"
              cy="140"
              rx="126"
              ry="84"
              fill="none"
              stroke="#0B0F0C"
              strokeWidth="1.6"
              transform="rotate(-14 180 140)"
            />
            <ellipse
              cx="180"
              cy="140"
              rx="114"
              ry="70"
              fill="none"
              stroke="#0B0F0C"
              strokeWidth="1.2"
              transform="rotate(24 180 140)"
            />
          </svg>

          {/* Central 3D Brushed Liquid-Chrome Metallic Orb */}
          <motion.div
            initial={{ scale: 0.3, rotate: -40 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 220, damping: 16 }}
            className="relative z-10 w-28 h-28 rounded-full shadow-[0_20px_40px_rgba(11,15,12,0.5)] border border-white/40"
            style={{
              background:
                'radial-gradient(circle at 32% 28%, #FFFFFF 0%, #D9DFDC 20%, #8A928E 48%, #2E3431 76%, #A3ACA7 92%, #FFFFFF 100%)',
            }}
          >
            <div
              aria-hidden="true"
              className="absolute inset-2 rounded-full opacity-55"
              style={{
                background:
                  'conic-gradient(from 40deg, transparent 0deg, rgba(255,255,255,0.65) 55deg, transparent 110deg, rgba(11,15,12,0.45) 210deg, transparent 310deg)',
              }}
            />
          </motion.div>

          {/* 4 Orbiting Color-Blocked Mood Stickers */}
          <motion.div
            initial={{ x: -36, opacity: 0, rotate: -18 }}
            animate={{ x: 0, opacity: 1, rotate: -9 }}
            transition={{ delay: 0.14, type: 'spring', stiffness: 260, damping: 17 }}
            className="absolute top-6 left-2 z-20 px-3.5 py-1.5 rounded-lg bg-[#C4F135] text-[#0B0F0C] shadow-[4px_4px_0px_#0B0F0C] border border-[#0B0F0C]"
          >
            <span className="font-display text-sm font-black tracking-tight">
              FOKUS <span className="font-mono text-xs">{fokus}%</span>
            </span>
          </motion.div>

          <motion.div
            initial={{ x: 36, opacity: 0, rotate: 18 }}
            animate={{ x: 0, opacity: 1, rotate: 9 }}
            transition={{ delay: 0.2, type: 'spring', stiffness: 260, damping: 17 }}
            className="absolute top-8 right-2 z-20 px-3.5 py-1.5 rounded-lg bg-[#F3F2EC] text-[#0B0F0C] shadow-[4px_4px_0px_#0B0F0C] border border-[#0B0F0C]"
          >
            <span className="font-display text-sm font-black tracking-tight">
              SANTAI <span className="font-mono text-xs">{santai}%</span>
            </span>
          </motion.div>

          <motion.div
            initial={{ x: -32, opacity: 0, rotate: -14 }}
            animate={{ x: 0, opacity: 1, rotate: -7 }}
            transition={{ delay: 0.26, type: 'spring', stiffness: 260, damping: 17 }}
            className="absolute bottom-9 left-2 z-20 px-3.5 py-1.5 rounded-lg bg-[#F3F2EC] text-[#0B0F0C] shadow-[4px_4px_0px_#0B0F0C] border border-[#0B0F0C]"
          >
            <span className="font-display text-sm font-black tracking-tight">
              GALAU <span className="font-mono text-xs">{galau}%</span>
            </span>
          </motion.div>

          <motion.div
            initial={{ x: 32, opacity: 0, rotate: 14 }}
            animate={{ x: 0, opacity: 1, rotate: 6 }}
            transition={{ delay: 0.32, type: 'spring', stiffness: 260, damping: 17 }}
            className="absolute bottom-5 right-3 z-20 px-3.5 py-1.5 rounded-lg bg-[#F5B727] text-[#0B0F0C] shadow-[4px_4px_0px_#0B0F0C] border border-[#0B0F0C]"
          >
            <span className="font-display text-sm font-black tracking-tight">
              ENERGI <span className="font-mono text-xs">{energi}%</span>
            </span>
          </motion.div>
        </div>

        {/* Bottom Mood Profile & Genre Distribution DNA */}
        <motion.div
          initial={{ y: 18, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.36 }}
          className="relative z-10 rounded-2xl bg-[#0B0F0C]/90 text-[#F3F2EC] p-3.5 space-y-2 border border-black/30"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-sm font-black uppercase tracking-tight text-[#C4F135]">
              {stats.moodProfile.title}
            </span>
            <span className="font-mono text-[10px] text-[#F3F2EC]/70 truncate">
              {stats.topGenre}
            </span>
          </div>
          <p className="text-[11px] text-[#F3F2EC]/80 leading-snug line-clamp-2">
            {stats.moodProfile.description}
          </p>
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {stats.genreDistribution.slice(0, 4).map((g) => (
              <span
                key={g.name}
                className="px-2 py-0.5 rounded-md bg-white/[0.08] font-mono text-[10px] text-[#F3F2EC] tabular-nums"
              >
                {g.name} <strong className="text-[#C4F135]">{g.percent}%</strong>
              </span>
            ))}
          </div>
        </motion.div>
      </div>
    );
  }

  // =========================================================================
  // SLIDE 5 — DEEP FOREST (#0F2418): SONIC PERSONA TICKET & POSTER SHARE CARD
  // =========================================================================
  return (
    <div className="relative w-full h-full bg-[#0F2418] text-[#F3F2EC] overflow-hidden flex flex-col justify-between px-5 pt-[86px] pb-5 select-none">
      <div className="rfx-riso-grain pointer-events-none absolute inset-0" aria-hidden="true" />

      {/* Skewed 2-Tone Ultra-Condensed Persona Headline (matches ref-5-78.jpg) */}
      <motion.div
        initial={{ y: -22, rotate: -10, opacity: 0 }}
        animate={{ y: 0, rotate: -6, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 250, damping: 18 }}
        className="relative z-10 text-center pt-1"
      >
        <h2 className="font-display text-[44px] sm:text-[52px] font-black leading-[0.86] tracking-[-0.04em] uppercase text-[#F3F2EC]">
          {personaWords.line1}
        </h2>
        <p
          className={`font-display font-black leading-[0.86] tracking-[-0.04em] uppercase text-[#C4F135] ${
            personaWords.line2.length > 9
              ? 'text-[38px] sm:text-[46px]'
              : 'text-[52px] sm:text-[62px]'
          }`}
        >
          {personaWords.line2}
        </p>
        <p className="mt-2 font-mono text-[10.5px] uppercase tracking-[0.16em] text-[#F3F2EC]/75">
          {stats.sonicPersona.title}
        </p>
      </motion.div>

      {/* Tilted Perforated Concert Ticket Stub + Starburst + Olive Star Tape + RX Seal */}
      <div className="relative z-10 flex items-center justify-center my-auto py-3">
        <div className="relative w-full max-w-[320px]">
          {/* Olive Star Tape Ribbon + Peak Hour Badge */}
          <motion.div
            initial={{ x: -30, rotate: -22, opacity: 0 }}
            animate={{ x: 0, rotate: -14, opacity: 1 }}
            transition={{ delay: 0.14, type: 'spring', stiffness: 240, damping: 18 }}
            className="relative z-20 -mb-5 mx-auto w-[92%] h-10 bg-[#6D7A5B] px-4 flex items-center justify-between shadow-lg"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#F3F2EC]/80" />
            <span className="px-3 py-0.5 rounded-md bg-[#F3F2EC] border border-[#0B0F0C] font-mono text-xs font-extrabold text-[#0B0F0C] tabular-nums">
              {stats.peakHour.slice(0, 5)}
            </span>
            <Sparkles className="w-3.5 h-3.5 text-[#F3F2EC]/80" />
          </motion.div>

          {/* Spiky Cream Starburst Sticker ("48 HARI") */}
          <motion.div
            initial={{ scale: 0, rotate: -40 }}
            animate={{ scale: 1, rotate: -8 }}
            transition={{ delay: 0.24, type: 'spring', stiffness: 280, damping: 16 }}
            className="absolute -left-2 -top-3 z-30 w-20 h-20 flex items-center justify-center"
          >
            <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full drop-shadow-[2px_3px_0px_#0B0F0C]">
              <polygon points={STARBURST_16} fill="#F3F2EC" />
            </svg>
            <div className="relative z-10 text-center leading-none">
              <p className="font-display text-lg font-black text-[#0B0F0C] tabular-nums">
                {stats.streakDays}
              </p>
              <p className="font-mono text-[8.5px] font-extrabold text-[#0B0F0C]">HARI</p>
            </div>
          </motion.div>

          {/* Perforated Thermal Ticket Body */}
          <motion.div
            initial={{ y: 28, rotate: -18, opacity: 0 }}
            animate={{ y: 0, rotate: -8, opacity: 1 }}
            transition={{ delay: 0.1, type: 'spring', stiffness: 220, damping: 18 }}
            className="relative z-10 rounded-xl bg-[#E8E5D8] text-[#0B0F0C] p-3.5 pt-5 shadow-[0_22px_48px_rgba(0,0,0,0.68)] flex items-center gap-3"
          >
            {/* Metallic Silver RX Foil Seal */}
            <div
              className="w-14 h-14 rounded-full shrink-0 border-2 border-[#0B0F0C]/30 flex items-center justify-center shadow-inner"
              style={{
                background:
                  'linear-gradient(135deg, #D5DAD7 0%, #FFFFFF 45%, #848C87 100%)',
              }}
            >
              <span className="font-display text-lg font-black tracking-tighter text-[#0B0F0C]">
                RX
              </span>
            </div>

            {/* Dashed divider */}
            <div className="self-stretch border-l-2 border-dashed border-[#0B0F0C]/25" />

            {/* Metadata + Real Vector Barcode */}
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center justify-between gap-1 font-mono text-[9px] uppercase text-[#4B524D] font-bold">
                <span className="truncate">{listenerName || 'PENDENGAR'}</span>
                <span className="shrink-0">{stats.percentile}</span>
              </div>
              <p className="font-display text-xs font-black truncate leading-tight">
                {topArtist?.name} · {stats.totalMinutes.toLocaleString('en-US')} mnt
              </p>
              <div className="h-9 flex items-stretch gap-[1.5px] pt-0.5" aria-hidden="true">
                {barcodeBars.map((w, idx) => (
                  <span
                    key={idx}
                    style={{ width: `${w * 1.4}px` }}
                    className="bg-[#0B0F0C] h-full block shrink-0"
                  />
                ))}
              </div>
              <p className="font-mono text-[8.5px] tracking-[0.2em] text-[#0B0F0C]/70 tabular-nums">
                2026·{String(stats.totalMinutes).padStart(5, '0')}·RX01
              </p>
            </div>
          </motion.div>
        </div>
      </div>

      {/* Shareable Footer Actions + 4-Model Switcher + REFOURX 2026 */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative z-20 space-y-2"
      >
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
                    ? 'bg-[#C4F135] text-[#0B0F0C] border-[#C4F135]'
                    : 'bg-black/45 text-white/80 border-white/15 hover:border-white/35'
                }`}
              >
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: m.previewHex }} />
                <span>{m.shortLabel}</span>
              </button>
            ))}
          </div>
        )}

        <p className="text-center text-[11px] text-[#F3F2EC]/75 leading-snug px-2">
          {stats.sonicPersona.summary}
        </p>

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
            className="h-11 px-3 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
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

        <p className="text-center font-display text-xs font-black tracking-[0.22em] text-[#F3F2EC]/80 pt-0.5 flex items-center justify-center gap-1.5">
          <Music2 className="w-3.5 h-3.5 text-[#C4F135]" />
          <span>REFOURX 2026</span>
        </p>
      </div>
    </div>
  );
};
