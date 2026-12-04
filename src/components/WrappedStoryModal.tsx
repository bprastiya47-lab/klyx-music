import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Flame,
  Moon,
  Play,
  Share2,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { computeSonicAura } from '../services/sonicAura';
import { computeWrappedSummary, loadWrappedEvents } from '../services/wrappedStore';
import type { Track } from '../types/music';
import { triggerHaptic } from '../utils/appPreferences';
import { SonicAuraAvatar } from './SonicAuraAvatar';

interface WrappedStoryModalProps {
  open: boolean;
  listenerName: string;
  recentTracks: Track[];
  onClose: () => void;
  onPlayTrack?: (track: Track) => void;
}

const TOTAL_SLIDES = 5;

/**
 * TAKT v5.0 Wrapped Story Showcase — 5 vertical Spotify/IG-style interactive slides
 * backed 100% by real local Wrapped + Sonic Aura data, with 9:16 PNG export on-device (S19).
 */
export const WrappedStoryModal: React.FC<WrappedStoryModalProps> = ({
  open,
  listenerName,
  recentTracks,
  onClose,
  onPlayTrack,
}) => {
  const [slide, setSlide] = useState(0);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const { summary, aura } = useMemo(() => {
    const events = loadWrappedEvents();
    return {
      summary: computeWrappedSummary(events, 'all'),
      aura: computeSonicAura(events, recentTracks),
    };
  }, [open, recentTracks]);

  if (!open) return null;

  const topTrack = summary.topTracks[0] || null;
  const topArtist = summary.topArtists[0] || null;
  const savior = summary.saviorTrack;
  const topMoods = Object.entries(summary.moodMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);

  const goNext = () => {
    triggerHaptic(5);
    setSlide((s) => (s + 1 < TOTAL_SLIDES ? s + 1 : 0));
  };

  const goPrev = () => {
    triggerHaptic(5);
    setSlide((s) => (s > 0 ? s - 1 : 0));
  };

  const handlePreviewTopTrack = () => {
    if (!topTrack || !onPlayTrack) return;
    const match = recentTracks.find((t) => t.id === topTrack.trackId);
    onPlayTrack(
      match || {
        id: topTrack.trackId,
        title: topTrack.title,
        artist: topTrack.artist,
        genre: summary.topGenres[0]?.genre || 'Pop',
        duration: 210,
        artworkUrl: null,
        streamUrl: null,
        source: 'studio',
      }
    );
  };

  const renderSummaryStoryCanvas = (): HTMLCanvasElement => {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1920;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    // Dark Luxury background + Sonic Aura radial glow
    const bg = ctx.createLinearGradient(0, 0, 1080, 1920);
    bg.addColorStop(0, '#090909');
    bg.addColorStop(0.55, '#131D16');
    bg.addColorStop(1, '#0D0D0D');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1080, 1920);

    const glow = ctx.createRadialGradient(540, 560, 60, 540, 560, 520);
    glow.addColorStop(0, `${aura.primaryHex}55`);
    glow.addColorStop(1, 'rgba(12,16,13,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 1080, 1920);

    // Header
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 32px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('TAKT WRAPPED', 84, 128);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 72px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(listenerName.slice(0, 22), 84, 220);

    // Sonic Aura Ring
    ctx.save();
    ctx.strokeStyle = aura.primaryHex;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(540, 560, 190, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = aura.secondaryHex;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(540, 560, 152, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 44px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(aura.label, 540, 550);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 30px monospace';
    ctx.fillText(`${aura.avgBpm} BPM · ${aura.dominantMood}`, 540, 604);
    ctx.textAlign = 'left';
    ctx.restore();

    // Summary Metrics Card
    ctx.fillStyle = 'rgba(20, 27, 22, 0.86)';
    ctx.fillRect(80, 860, 920, 760);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 3;
    ctx.strokeRect(80, 860, 920, 760);

    const rows: Array<[string, string]> = [
      ['TOTAL WAKTU DENGAR', `${summary.totalMinutes} menit · ${summary.totalPlays} putaran`],
      ['STREAK HARIAN', `${summary.dailyStreak} hari berturut-turut`],
      ['LAGU #1', topTrack ? `${topTrack.title} — ${topTrack.artist}` : 'Belum tercatat'],
      ['ARTIS #1', topArtist ? `${topArtist.artist} (${topArtist.plays}×)` : 'Belum tercatat'],
      [
        'LAGU PENYELAMAT MALAM',
        savior ? `${savior.title} — ${savior.artist}` : 'Putar lagu pukul 22.00–05.00',
      ],
    ];

    rows.forEach(([label, value], i) => {
      const y = 948 + i * 136;
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 24px monospace';
      ctx.fillText(label, 128, y);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 36px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(value.slice(0, 38), 128, y + 48, 824);
    });

    ctx.fillStyle = 'rgba(237,235,227,0.55)';
    ctx.font = '600 26px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('TAKT v5.0 · Diproses 100% di Perangkatmu', 84, 1810);

    return canvas;
  };

  const handleSaveOrShareStory = async () => {
    const canvas = renderSummaryStoryCanvas();
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) return;
      const file = new File([blob], `takt-wrapped-${Date.now()}.png`, { type: 'image/png' });
      const nav = navigator as Navigator & {
        canShare?: (data: { files?: File[] }) => boolean;
      };
      if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [file] }))) {
        await nav.share({
          title: `TAKT Wrapped — ${listenerName}`,
          text: `Sonic Aura-ku di TAKT: ${aura.label} (${aura.avgBpm} BPM)`,
          files: [file],
        });
        setExportMsg('Story Wrapped berhasil dibagikan!');
      } else {
        const a = document.createElement('a');
        a.download = `takt-wrapped-9x16-${Date.now()}.png`;
        a.href = canvas.toDataURL('image/png');
        a.click();
        setExportMsg('Kartu Story PNG 9:16 berhasil disimpan!');
      }
    } catch {
      const a = document.createElement('a');
      a.download = `takt-wrapped-9x16-${Date.now()}.png`;
      a.href = canvas.toDataURL('image/png');
      a.click();
      setExportMsg('Kartu Story PNG 9:16 berhasil disimpan!');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="TAKT Wrapped Story"
      onClick={onClose}
      className="fixed inset-0 z-[94] bg-black/88 backdrop-blur-xl flex items-center justify-center p-3 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: `radial-gradient(ellipse 90% 55% at 50% 0%, ${aura.primaryHex}33, #090909 68%)`,
        }}
        className="relative w-full max-w-md h-[84vh] max-h-[760px] rounded-[32px] border border-white/[0.12] shadow-2xl flex flex-col justify-between p-5 overflow-hidden select-none"
      >
        {/* Top IG-Style Progress Bars + Close */}
        <div className="space-y-3 z-10">
          <div className="grid grid-cols-5 gap-1.5">
            {Array.from({ length: TOTAL_SLIDES }).map((_, idx) => (
              <button
                key={`prog-${idx}`}
                type="button"
                onClick={() => setSlide(idx)}
                aria-label={`Slide ${idx + 1}`}
                className="h-1.5 rounded-full bg-white/20 overflow-hidden cursor-pointer"
              >
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    idx <= slide ? 'w-full bg-[#FFFFFF]' : 'w-0'
                  }`}
                />
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-widest text-[#FFFFFF]">
              TAKT Wrapped · {slide + 1}/{TOTAL_SLIDES}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Wrapped Story"
              className="w-8 h-8 rounded-full bg-white/[0.10] hover:bg-white/[0.18] flex items-center justify-center text-[#FFFFFF] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Slide Body */}
        <div className="my-auto py-4 space-y-5 z-10">
          {slide === 0 && (
            <div className="space-y-4 text-center">
              <Flame className="w-12 h-12 text-[#FFFFFF] mx-auto" />
              <p className="text-xs uppercase tracking-widest text-white/55">
                Perjalanan Musik {listenerName}
              </p>
              <h2 className="font-display text-5xl font-extrabold text-[#FFFFFF]">
                {summary.totalMinutes} <span className="text-2xl text-[#FFFFFF]">menit</span>
              </h2>
              <p className="text-sm text-white/70">
                Total <strong>{summary.totalPlays} putaran</strong> terekam lokal di perangkatmu dengan rekor{' '}
                <strong className="text-[#FFFFFF]">{summary.dailyStreak} hari streak</strong>.
              </p>
            </div>
          )}

          {slide === 1 && (
            <div className="space-y-4 text-center">
              <Trophy className="w-12 h-12 text-[#FFFFFF] mx-auto" />
              <p className="text-xs uppercase tracking-widest text-white/55">Lagu &amp; Artis #1 Kamu</p>
              <h2 className="font-display text-3xl font-extrabold text-[#FFFFFF] line-clamp-2">
                {topTrack ? topTrack.title : 'Belum Ada Lagu Teratas'}
              </h2>
              <p className="text-base font-semibold text-[#FFFFFF]">
                {topArtist ? topArtist.artist : 'Mulai putar lagu favoritmu hari ini'}
              </p>
              {topTrack && onPlayTrack && (
                <button
                  type="button"
                  onClick={handlePreviewTopTrack}
                  className="h-11 px-6 rounded-full bg-[#FFFFFF] text-[#090909] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Putar Preview Lagu #1</span>
                </button>
              )}
            </div>
          )}

          {slide === 2 && (
            <div className="space-y-4 text-center">
              <Moon className="w-12 h-12 text-[#FFFFFF] mx-auto" />
              <p className="text-xs uppercase tracking-widest text-white/55">
                Lagu Penyelamat Tengah Malam (22:00–05:00)
              </p>
              <h2 className="font-display text-3xl font-extrabold text-[#FFFFFF] line-clamp-2">
                {savior ? savior.title : 'Belum Ada Sesi Tengah Malam'}
              </h2>
              <p className="text-sm text-white/70">
                {savior
                  ? `Oleh ${savior.artist} — menemani malammu ${savior.lateNightPlays} kali.`
                  : 'Lagu yang paling sering menemanimu di jam tenang akan muncul di sini.'}
              </p>
            </div>
          )}

          {slide === 3 && (
            <div className="space-y-4 text-center">
              <div className="flex justify-center">
                <SonicAuraAvatar aura={aura} initials={listenerName} size={120} />
              </div>
              <p className="text-xs uppercase tracking-widest text-white/55">
                Peta Mood &amp; Sonic Aura Unikmu
              </p>
              <h2 className="font-display text-3xl font-extrabold text-[#FFFFFF]">{aura.label}</h2>
              <p className="text-xs font-mono text-[#FFFFFF]">
                Rata-rata {aura.avgBpm} BPM · Energi {aura.energyScore}% · {aura.dominantMood}
              </p>
              {topMoods.length > 0 && (
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  {topMoods.map(([m, c]) => (
                    <span
                      key={m}
                      className="px-3 py-1 rounded-full bg-white/[0.08] text-xs text-[#FFFFFF]"
                    >
                      {m} ({c}×)
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {slide === 4 && (
            <div className="space-y-4">
              <div className="rounded-3xl bg-[#141414]/90 border border-[#FFFFFF]/35 p-4 space-y-3">
                <div className="flex items-center gap-3">
                  <SonicAuraAvatar aura={aura} initials={listenerName} size={56} />
                  <div className="min-w-0">
                    <p className="text-xs text-[#FFFFFF] font-bold">Ringkasan TAKT Wrapped</p>
                    <h3 className="font-display text-lg font-bold text-[#FFFFFF] truncate">
                      {listenerName} · {aura.label}
                    </h3>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-2xl bg-[#090909] p-3">
                    <p className="text-white/50">Total Dengar</p>
                    <p className="font-bold text-[#FFFFFF] mt-0.5">{summary.totalMinutes} menit</p>
                  </div>
                  <div className="rounded-2xl bg-[#090909] p-3">
                    <p className="text-white/50">Streak</p>
                    <p className="font-bold text-[#FFFFFF] mt-0.5">{summary.dailyStreak} hari</p>
                  </div>
                  <div className="rounded-2xl bg-[#090909] p-3 col-span-2">
                    <p className="text-white/50">Lagu #1</p>
                    <p className="font-bold text-[#FFFFFF] truncate mt-0.5">
                      {topTrack ? `${topTrack.title} — ${topTrack.artist}` : 'Belum tercatat'}
                    </p>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleSaveOrShareStory()}
                className="w-full h-11 rounded-full bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#090909] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                <span>Simpan / Bagikan Story (PNG 9:16)</span>
              </button>
              {exportMsg && (
                <p className="text-xs text-[#FFFFFF] text-center inline-flex items-center justify-center gap-1 w-full">
                  <Download className="w-3.5 h-3.5" />
                  <span>{exportMsg}</span>
                </p>
              )}
            </div>
          )}
        </div>

        {/* Bottom Prev / Next Controls */}
        <div className="flex items-center justify-between gap-3 z-10">
          <button
            type="button"
            onClick={goPrev}
            disabled={slide === 0}
            className="h-10 px-4 rounded-full bg-white/[0.08] disabled:opacity-30 text-xs font-semibold text-[#FFFFFF] inline-flex items-center gap-1 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Kembali</span>
          </button>
          <span className="text-[11px] text-white/45 inline-flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-[#FFFFFF]" />
            <span>TAKT v5.0</span>
          </span>
          <button
            type="button"
            onClick={slide + 1 < TOTAL_SLIDES ? goNext : onClose}
            className="h-10 px-4 rounded-full bg-[#FFFFFF] text-[#090909] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <span>{slide + 1 < TOTAL_SLIDES ? 'Lanjut' : 'Selesai'}</span>
            {slide + 1 < TOTAL_SLIDES && <ChevronRight className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  );
};
