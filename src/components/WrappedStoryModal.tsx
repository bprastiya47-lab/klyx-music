import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Flame,
  Moon,
  Music2,
  Pause,
  Play,
  Send,
  Share2,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { computeSonicAura } from '../services/sonicAura';
import { computeWrappedSummary, loadWrappedEvents } from '../services/wrappedStore';
import type { Track } from '../types/music';
import { triggerHaptic } from '../utils/appPreferences';
import { SonicAuraAvatar } from './SonicAuraAvatar';
import { TrackArtwork } from './TrackArtwork';

export interface WrappedSharePayload {
  title: string;
  subtitle: string;
  auraLabel: string;
  topTrack?: Track | null;
}

interface WrappedStoryModalProps {
  open: boolean;
  listenerName: string;
  recentTracks: Track[];
  onClose: () => void;
  onPlayTrack?: (track: Track) => void;
  onShareToSocial?: (payload: WrappedSharePayload) => void;
}

const TOTAL_SLIDES = 6;
const SLIDE_DURATION_MS = 7200;

const STAR_COORDS = [
  { left: '12%', top: '14%', delay: '0s', size: 3 },
  { left: '28%', top: '8%', delay: '0.6s', size: 2 },
  { left: '48%', top: '18%', delay: '1.2s', size: 3 },
  { left: '72%', top: '11%', delay: '0.3s', size: 2.5 },
  { left: '86%', top: '22%', delay: '1.6s', size: 3 },
  { left: '18%', top: '36%', delay: '0.9s', size: 2 },
  { left: '82%', top: '42%', delay: '1.9s', size: 2.5 },
  { left: '64%', top: '29%', delay: '0.4s', size: 2 },
  { left: '34%', top: '26%', delay: '1.4s', size: 2 },
  { left: '90%', top: '10%', delay: '0.8s', size: 2 },
];

const NOCTURNAL_FALLBACK_RECOMMENDATION = {
  title: 'Bertaut (Midnight Acoustic)',
  artist: 'Nadin Amizah',
  note: 'Rekomendasi hangat untuk menemani sesi malam tenangmu pukul 22.00–05.00.',
};

/**
 * KLYX Wrapped Story — 6-Slide Interactive Audiovisual Experience
 * (Kinetic Hook -> Top #1 Anthem Audio -> Top Artists & Genre DNA -> Midnight Companion ->
 *  Sonic Aura & BPM Personality -> 9:16 Shareable Bento Card)
 */
export const WrappedStoryModal: React.FC<WrappedStoryModalProps> = ({
  open,
  listenerName,
  recentTracks,
  onClose,
  onPlayTrack,
  onShareToSocial,
}) => {
  const [slide, setSlide] = useState(0);
  const [direction, setDirection] = useState(1);
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [progress, setProgress] = useState(0);
  const [animatedMinutes, setAnimatedMinutes] = useState(0);
  const [animatedPlays, setAnimatedPlays] = useState(0);
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  const [sharedSocialMsg, setSharedSocialMsg] = useState<string | null>(null);

  const autoPlayedSlideRef = useRef(false);
  const holdTimerRef = useRef<number | null>(null);

  const { summary, aura } = useMemo(() => {
    const events = open ? loadWrappedEvents() : [];
    return {
      summary: computeWrappedSummary(events, 'all'),
      aura: computeSonicAura(events, recentTracks),
    };
  }, [open, recentTracks]);

  const topTrackEntry = summary.topTracks[0] || null;
  const resolvedTopTrack: Track | null = useMemo(() => {
    if (topTrackEntry) {
      const found = recentTracks.find(
        (t) =>
          t.id === topTrackEntry.trackId ||
          (t.title.toLowerCase() === topTrackEntry.title.toLowerCase() &&
            t.artist.toLowerCase() === topTrackEntry.artist.toLowerCase())
      );
      return (
        found || {
          id: topTrackEntry.trackId,
          title: topTrackEntry.title,
          artist: topTrackEntry.artist,
          genre: summary.topGenres[0]?.genre || 'Pop',
          duration: 210,
          artworkUrl: recentTracks[0]?.artworkUrl || null,
          streamUrl: null,
          source: 'youtube',
        }
      );
    }
    return recentTracks[0] || null;
  }, [recentTracks, summary.topGenres, topTrackEntry]);

  const topArtists = useMemo(() => {
    if (summary.topArtists.length > 0) return summary.topArtists.slice(0, 4);
    const counts = new Map<string, number>();
    for (const tr of recentTracks.slice(0, 12)) {
      const a = tr.artist || 'Artis Pilihan';
      counts.set(a, (counts.get(a) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([artist, plays]) => ({ artist, plays, minutes: plays * 3 }));
  }, [recentTracks, summary.topArtists]);

  const genreDna = useMemo(() => {
    const raw =
      summary.topGenres.length > 0
        ? summary.topGenres.slice(0, 4)
        : [
            { genre: 'Indo Pop', plays: 42 },
            { genre: 'Global Pop', plays: 28 },
            { genre: 'Koplo / DJ', plays: 18 },
            { genre: 'Acoustic & Indie', plays: 12 },
          ];
    const total = Math.max(
      1,
      raw.reduce((acc, g) => acc + Math.max(1, g.plays), 0)
    );
    return raw.map((g) => ({
      genre: g.genre || 'Pop',
      pct: Math.max(8, Math.round((Math.max(1, g.plays) / total) * 100)),
    }));
  }, [summary.topGenres]);

  const topMoods = useMemo(
    () =>
      Object.entries(summary.moodMap)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3),
    [summary.moodMap]
  );

  // Reset modal state whenever opened
  useEffect(() => {
    if (!open) return;
    setSlide(0);
    setDirection(1);
    setProgress(0);
    setIsPaused(false);
    setExportMsg(null);
    setSharedSocialMsg(null);
    autoPlayedSlideRef.current = false;
  }, [open]);

  // Count-up animation on Slide 0
  useEffect(() => {
    if (!open || slide !== 0) return;
    const targetMinutes = Math.max(summary.totalMinutes, recentTracks.length * 3);
    const targetPlays = Math.max(summary.totalPlays, recentTracks.length);
    const start = performance.now();
    const duration = 900;
    let raf = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setAnimatedMinutes(Math.round(targetMinutes * eased));
      setAnimatedPlays(Math.round(targetPlays * eased));
      if (t < 1) {
        raf = window.requestAnimationFrame(tick);
      }
    };

    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [open, recentTracks.length, slide, summary.totalMinutes, summary.totalPlays]);

  // Auto-play #1 Anthem on Slide 1 (unless muted)
  useEffect(() => {
    if (!open || slide !== 1 || isMuted || !resolvedTopTrack || !onPlayTrack) return;
    if (autoPlayedSlideRef.current) return;
    autoPlayedSlideRef.current = true;
    onPlayTrack(resolvedTopTrack);
  }, [isMuted, onPlayTrack, open, resolvedTopTrack, slide]);

  const goNext = useCallback(() => {
    triggerHaptic(5);
    setDirection(1);
    setProgress(0);
    setSlide((s) => (s + 1 < TOTAL_SLIDES ? s + 1 : 0));
  }, []);

  const goPrev = useCallback(() => {
    triggerHaptic(5);
    setDirection(-1);
    setProgress(0);
    setSlide((s) => (s > 0 ? s - 1 : 0));
  }, []);

  // Auto-progress timer bar (pauses while holding or on final summary card)
  useEffect(() => {
    if (!open || isPaused || slide === TOTAL_SLIDES - 1) return;
    const stepMs = 50;
    const increment = (stepMs / SLIDE_DURATION_MS) * 100;
    const timer = window.setInterval(() => {
      setProgress((prev) => {
        if (prev + increment >= 100) {
          setDirection(1);
          setSlide((s) => (s + 1 < TOTAL_SLIDES ? s + 1 : s));
          return 0;
        }
        return prev + increment;
      });
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [isPaused, open, slide]);

  // Keyboard navigation (ArrowLeft, ArrowRight, Space, Escape)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') goNext();
      else if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === ' ') {
        e.preventDefault();
        setIsPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goNext, goPrev, onClose, open]);

  if (!open) return null;

  const savior = summary.saviorTrack;
  const displayMinutes = Math.max(summary.totalMinutes, recentTracks.length * 3);
  const displayPlays = Math.max(summary.totalPlays, recentTracks.length);

  const handleHoldStart = () => {
    holdTimerRef.current = window.setTimeout(() => {
      setIsPaused(true);
    }, 120);
  };

  const handleHoldEnd = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setIsPaused(false);
  };

  const handlePreviewTopTrack = () => {
    if (!resolvedTopTrack || !onPlayTrack) return;
    triggerHaptic(8);
    setIsMuted(false);
    onPlayTrack(resolvedTopTrack);
  };

  const renderSummaryStoryCanvas = (): HTMLCanvasElement => {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1920;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    // KLYX #060606 + Sonic Aura radial glow
    ctx.fillStyle = '#060606';
    ctx.fillRect(0, 0, 1080, 1920);

    const glow = ctx.createRadialGradient(540, 520, 40, 540, 520, 560);
    glow.addColorStop(0, `${aura.primaryHex}66`);
    glow.addColorStop(0.55, `${aura.secondaryHex}22`);
    glow.addColorStop(1, 'rgba(6,6,6,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 1080, 1920);

    // KLYX Chartreuse Accent Bar
    ctx.fillStyle = '#B8F21D';
    ctx.fillRect(84, 96, 120, 10);

    ctx.fillStyle = '#B8F21D';
    ctx.font = '800 30px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('KLYX WRAPPED', 84, 154);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 74px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(listenerName.slice(0, 20), 84, 242);

    // Multi-layer Sonic Aura Orb
    ctx.save();
    ctx.strokeStyle = aura.primaryHex;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(540, 540, 196, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#B8F21D';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(540, 540, 158, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 44px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(aura.label, 540, 530);
    ctx.fillStyle = '#B8F21D';
    ctx.font = '700 28px monospace';
    ctx.fillText(`${aura.avgBpm} BPM · ENERGI ${aura.energyScore}%`, 540, 586);
    ctx.textAlign = 'left';
    ctx.restore();

    // Bento Grid Cards
    const drawCard = (x: number, y: number, w: number, h: number, label: string, value: string, sub?: string) => {
      ctx.fillStyle = 'rgba(18, 20, 18, 0.92)';
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 36);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '700 22px monospace';
      ctx.fillText(label, x + 36, y + 60);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 42px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(value.slice(0, 32), x + 36, y + 122, w - 72);

      if (sub) {
        ctx.fillStyle = '#B8F21D';
        ctx.font = '600 26px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(sub.slice(0, 38), x + 36, y + 168, w - 72);
      }
    };

    drawCard(80, 820, 444, 210, 'TOTAL DENGAR', `${displayMinutes} mnt`, `${displayPlays} putaran`);
    drawCard(556, 820, 444, 210, 'STREAK HARIAN', `${summary.dailyStreak} hari`, aura.dominantMood);
    drawCard(
      80,
      1062,
      920,
      210,
      'LAGU ANTHEM #1',
      resolvedTopTrack ? resolvedTopTrack.title : 'Belum tercatat',
      resolvedTopTrack ? resolvedTopTrack.artist : 'Mulai putar lagu favoritmu'
    );
    drawCard(
      80,
      1304,
      920,
      210,
      'ARTIS & GENRE DNA',
      topArtists[0]?.artist || 'KLYX Explorer',
      genreDna
        .slice(0, 3)
        .map((g) => `${g.genre} ${g.pct}%`)
        .join(' · ')
    );

    // KLYX Watermark Footer
    ctx.fillStyle = '#B8F21D';
    ctx.font = '900 34px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('KLYX', 84, 1796);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '600 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('100% On-Device Music Identity · klyx.music', 200, 1794);

    return canvas;
  };

  const handleDownloadPng = async () => {
    triggerHaptic(10);
    const canvas = renderSummaryStoryCanvas();
    try {
      const a = document.createElement('a');
      a.download = `klyx-wrapped-9x16-${Date.now()}.png`;
      a.href = canvas.toDataURL('image/png');
      a.click();
      setExportMsg('Kartu Bento 9:16 PNG berhasil diunduh!');
    } catch {
      setExportMsg('Gagal mengunduh PNG di browser ini.');
    }
  };

  const handleShareToKlyxSocial = () => {
    triggerHaptic(10);
    const payload: WrappedSharePayload = {
      title: `KLYX Wrapped — ${listenerName}`,
      subtitle: `${displayMinutes} menit · ${aura.label} (${aura.avgBpm} BPM) · #1 ${resolvedTopTrack?.title || 'Musik Favorit'}`,
      auraLabel: aura.label,
      topTrack: resolvedTopTrack,
    };
    if (onShareToSocial) {
      onShareToSocial(payload);
      setSharedSocialMsg('Dibagikan ke KLYX Sosial & DM!');
    } else {
      void handleDownloadPng();
    }
  };

  const slideBgGradients = [
    'radial-gradient(ellipse 95% 60% at 50% 0%, rgba(184,242,29,0.28), #060606 70%)',
    `radial-gradient(ellipse 95% 65% at 50% 10%, ${aura.primaryHex}44, #060606 72%)`,
    'radial-gradient(ellipse 95% 60% at 50% 0%, rgba(184,242,29,0.22), #060606 70%)',
    'radial-gradient(ellipse 95% 65% at 50% 0%, rgba(56,189,248,0.22), #05070D 72%)',
    `radial-gradient(ellipse 95% 65% at 50% 20%, ${aura.primaryHex}40, #060606 75%)`,
    `radial-gradient(ellipse 95% 55% at 50% 0%, rgba(184,242,29,0.24), #060606 70%)`,
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="KLYX Wrapped Story"
      onClick={onClose}
      className="fixed inset-0 z-[94] bg-black/90 backdrop-blur-2xl flex items-center justify-center p-2.5 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onPointerDown={handleHoldStart}
        onPointerUp={handleHoldEnd}
        onPointerLeave={handleHoldEnd}
        style={{ background: slideBgGradients[slide] }}
        className="relative w-full max-w-[430px] h-[88vh] max-h-[790px] rounded-[32px] border border-white/[0.14] shadow-[0_24px_80px_rgba(0,0,0,0.85)] flex flex-col justify-between p-5 overflow-hidden select-none"
      >
        {/* Tap Left / Right Invisible Edge Zones (Middle area stays interactive) */}
        <button
          type="button"
          aria-label="Slide sebelumnya"
          onClick={goPrev}
          className="absolute left-0 top-20 bottom-20 w-10 z-20 cursor-pointer opacity-0"
        />
        <button
          type="button"
          aria-label="Slide berikutnya"
          onClick={goNext}
          className="absolute right-0 top-20 bottom-20 w-10 z-20 cursor-pointer opacity-0"
        />

        {/* Top IG/Spotify Story Progress Bars + Controls */}
        <div className="space-y-3 z-30">
          <div className="grid grid-cols-6 gap-1.5">
            {Array.from({ length: TOTAL_SLIDES }).map((_, idx) => {
              const fillPct = idx < slide ? 100 : idx === slide ? (slide === TOTAL_SLIDES - 1 ? 100 : progress) : 0;
              return (
                <button
                  key={`prog-${idx}`}
                  type="button"
                  onClick={() => {
                    setDirection(idx >= slide ? 1 : -1);
                    setSlide(idx);
                    setProgress(0);
                  }}
                  aria-label={`Slide ${idx + 1}`}
                  className="h-1 rounded-full bg-white/20 overflow-hidden cursor-pointer"
                >
                  <div
                    className="h-full rounded-full bg-[#B8F21D] transition-[width] duration-75"
                    style={{ width: `${fillPct}%` }}
                  />
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#B8F21D]/15 border border-[#B8F21D]/35 text-[10px] font-extrabold uppercase tracking-widest text-[#B8F21D]">
                <Sparkles className="w-3 h-3" />
                <span>KLYX Wrapped</span>
              </span>
              <span className="text-[11px] font-mono text-white/55">
                {slide + 1}/{TOTAL_SLIDES}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsPaused((p) => !p)}
                aria-label={isPaused ? 'Lanjutkan Story' : 'Jeda Story'}
                className="w-8 h-8 rounded-full bg-white/[0.10] hover:bg-white/[0.18] flex items-center justify-center text-white cursor-pointer"
              >
                {isPaused ? <Play className="w-3.5 h-3.5 fill-current" /> : <Pause className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => setIsMuted((m) => !m)}
                aria-label={isMuted ? 'Bunyikan preview audio' : 'Bisukan preview audio'}
                className="w-8 h-8 rounded-full bg-white/[0.10] hover:bg-white/[0.18] flex items-center justify-center text-white cursor-pointer"
              >
                {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5 text-[#B8F21D]" />}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup Wrapped Story"
                className="w-8 h-8 rounded-full bg-white/[0.10] hover:bg-white/[0.18] flex items-center justify-center text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Animated Slide Content */}
        <div className="relative flex-1 flex items-center justify-center my-2 z-20 overflow-hidden">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`wrapped-slide-${slide}`}
              initial={{ opacity: 0, x: direction > 0 ? 36 : -36, scale: 0.97 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: direction > 0 ? -36 : 36, scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 320, damping: 28 }}
              className="w-full"
            >
              {/* SLIDE 1: Opening Kinetic Hook */}
              {slide === 0 && (
                <div className="space-y-5 text-center px-2">
                  {/* Beat-synced #B8F21D Equalizer Waves */}
                  <div className="flex items-end justify-center gap-1.5 h-14">
                    {[0.65, 1, 0.78, 0.92, 0.58, 0.88, 0.72].map((h, i) => (
                      <span
                        key={i}
                        className="klyx-eq-bar w-2 rounded-full bg-[#B8F21D]"
                        style={{
                          height: `${Math.round(h * 52)}px`,
                          animationDelay: `${i * 0.11}s`,
                        }}
                      />
                    ))}
                  </div>

                  <div className="space-y-1">
                    <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#B8F21D]">
                      Perjalanan Musik {listenerName}
                    </p>
                    <h2 className="font-display text-6xl font-black tracking-tight text-white tabular-nums">
                      {animatedMinutes}
                      <span className="text-xl font-bold text-[#B8F21D] ml-1.5">mnt</span>
                    </h2>
                  </div>

                  <div className="inline-flex items-center gap-4 px-4 py-2.5 rounded-2xl bg-white/[0.06] border border-white/10 text-xs">
                    <div className="text-left">
                      <p className="text-white/50 text-[10px] uppercase">Total Putaran</p>
                      <p className="font-bold text-white text-sm tabular-nums">{animatedPlays} lagu</p>
                    </div>
                    <div className="w-px h-7 bg-white/15" />
                    <div className="text-left">
                      <p className="text-white/50 text-[10px] uppercase">Rekor Streak</p>
                      <p className="font-bold text-[#B8F21D] text-sm inline-flex items-center gap-1 tabular-nums">
                        <Flame className="w-3.5 h-3.5" />
                        {summary.dailyStreak} hari
                      </p>
                    </div>
                  </div>

                  <p className="text-xs text-white/60 max-w-xs mx-auto leading-relaxed">
                    Setiap dentuman ritme yang kamu putar terekam 100% lokal di perangkatmu.
                  </p>
                </div>
              )}

              {/* SLIDE 2: Top Track #1 & Anthem Audio */}
              {slide === 1 && (
                <div className="space-y-5 text-center px-2">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#B8F21D]/15 border border-[#B8F21D]/30 text-[11px] font-bold text-[#B8F21D]">
                    <Trophy className="w-3.5 h-3.5" />
                    <span>LAGU ANTHEM #1 KAMU</span>
                  </div>

                  <div className="relative mx-auto w-48 h-48">
                    <div
                      className="absolute -inset-4 rounded-[32px] blur-2xl opacity-55"
                      style={{ backgroundColor: aura.primaryHex }}
                    />
                    <div className="relative w-48 h-48 rounded-[26px] overflow-hidden border border-white/20 shadow-2xl bg-[#111]">
                      {resolvedTopTrack ? (
                        <TrackArtwork track={resolvedTopTrack} extraDataSaver={false} className="w-full h-full" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-[#141714]">
                          <Music2 className="w-12 h-12 text-[#B8F21D]" />
                        </div>
                      )}
                    </div>
                    {topTrackEntry && (
                      <span className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-[#060606] border border-[#B8F21D]/50 text-[11px] font-mono font-bold text-[#B8F21D] shadow-lg whitespace-nowrap">
                        {topTrackEntry.plays}× diputar
                      </span>
                    )}
                  </div>

                  <div className="space-y-1 pt-2">
                    <h2 className="font-display text-2xl font-extrabold text-white line-clamp-2">
                      {resolvedTopTrack ? resolvedTopTrack.title : 'Belum Ada Lagu Teratas'}
                    </h2>
                    <p className="text-sm font-medium text-white/70">
                      {resolvedTopTrack ? resolvedTopTrack.artist : 'Putar lagu favoritmu untuk memulai'}
                    </p>
                  </div>

                  {resolvedTopTrack && onPlayTrack && (
                    <button
                      type="button"
                      onClick={handlePreviewTopTrack}
                      className="h-11 px-6 rounded-full bg-[#B8F21D] hover:bg-[#c8f845] text-[#060606] text-xs font-extrabold inline-flex items-center gap-2 shadow-lg cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>Putar Lagu Anthem #1</span>
                    </button>
                  )}
                </div>
              )}

              {/* SLIDE 3: Top Artists & Genre DNA */}
              {slide === 2 && (
                <div className="space-y-5 px-2">
                  <div className="text-center space-y-1">
                    <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#B8F21D]">
                      Top Artis &amp; DNA Genre
                    </p>
                    <h2 className="font-display text-2xl font-extrabold text-white">
                      Panggung Favoritmu
                    </h2>
                  </div>

                  {/* Ranked Artist Podium Pills */}
                  <div className="space-y-2">
                    {topArtists.length > 0 ? (
                      topArtists.map((art, i) => (
                        <div
                          key={art.artist}
                          className={`flex items-center justify-between px-3.5 py-2.5 rounded-2xl border ${
                            i === 0
                              ? 'bg-[#B8F21D]/14 border-[#B8F21D]/45'
                              : 'bg-white/[0.05] border-white/10'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-6 h-6 rounded-full text-[11px] font-black flex items-center justify-center shrink-0 ${
                                i === 0
                                  ? 'bg-[#B8F21D] text-[#060606]'
                                  : 'bg-white/10 text-white/80'
                              }`}
                            >
                              {i + 1}
                            </span>
                            <span className="text-sm font-bold text-white truncate">{art.artist}</span>
                          </div>
                          <span className="text-[11px] font-mono text-white/60 shrink-0 ml-2">
                            {art.plays}×
                          </span>
                        </div>
                      ))
                    ) : (
                      <p className="text-xs text-white/55 text-center py-2">
                        Mulai dengarkan beberapa artis untuk melihat podiummu.
                      </p>
                    )}
                  </div>

                  {/* Genre DNA Percentage Bars */}
                  <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 space-y-2.5">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-white/55">
                      Komposisi Genre
                    </p>
                    {genreDna.map((g, idx) => (
                      <div key={g.genre} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-white">{g.genre}</span>
                          <span className="font-mono text-[#B8F21D]">{g.pct}%</span>
                        </div>
                        <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${g.pct}%` }}
                            transition={{ duration: 0.7, delay: idx * 0.1 }}
                            className="h-full rounded-full"
                            style={{
                              backgroundColor: idx === 0 ? '#B8F21D' : idx === 1 ? '#38BDF8' : '#A78BFA',
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* SLIDE 4: Midnight Companion (22:00–05:00) */}
              {slide === 3 && (
                <div className="relative space-y-5 text-center px-3 py-6 rounded-3xl bg-[#070B16]/85 border border-sky-300/20 overflow-hidden">
                  {/* Starry Night Twinkle */}
                  {STAR_COORDS.map((st, idx) => (
                    <span
                      key={idx}
                      className="klyx-star absolute rounded-full bg-white pointer-events-none"
                      style={{
                        left: st.left,
                        top: st.top,
                        width: `${st.size}px`,
                        height: `${st.size}px`,
                        animationDelay: st.delay,
                      }}
                    />
                  ))}

                  <div className="relative z-10 space-y-4">
                    <div className="w-16 h-16 rounded-full bg-sky-400/15 border border-sky-300/30 flex items-center justify-center mx-auto shadow-[0_0_40px_rgba(56,189,248,0.28)]">
                      <Moon className="w-8 h-8 text-sky-200" />
                    </div>
                    <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-sky-300">
                      Midnight Companion · 22:00–05:00
                    </p>
                    <h2 className="font-display text-2xl font-extrabold text-white line-clamp-2">
                      {savior ? savior.title : NOCTURNAL_FALLBACK_RECOMMENDATION.title}
                    </h2>
                    <p className="text-sm font-semibold text-sky-200/90">
                      {savior ? savior.artist : NOCTURNAL_FALLBACK_RECOMMENDATION.artist}
                    </p>
                    <p className="text-xs text-white/65 leading-relaxed max-w-xs mx-auto">
                      {savior
                        ? `Menemani jam tenang tengah malammu sebanyak ${savior.lateNightPlays} kali.`
                        : NOCTURNAL_FALLBACK_RECOMMENDATION.note}
                    </p>
                  </div>
                </div>
              )}

              {/* SLIDE 5: Sonic Aura & BPM Personality */}
              {slide === 4 && (
                <div className="space-y-5 text-center px-2">
                  <div className="relative flex items-center justify-center py-2">
                    <div
                      className="klyx-aura-orb absolute w-48 h-48 rounded-full blur-2xl opacity-55"
                      style={{
                        background: `radial-gradient(circle, ${aura.primaryHex}, ${aura.secondaryHex} 60%, transparent 80%)`,
                      }}
                    />
                    <div className="relative z-10">
                      <SonicAuraAvatar aura={aura} initials={listenerName} size={136} />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#B8F21D]">
                      Sonic Aura &amp; Kepribadian BPM
                    </p>
                    <h2 className="font-display text-3xl font-extrabold text-white">
                      {aura.label}
                    </h2>
                    <p className="text-xs font-mono text-white/75">
                      Rata-rata {aura.avgBpm} BPM · Energi {aura.energyScore}% · {aura.dominantMood}
                    </p>
                  </div>

                  {topMoods.length > 0 && (
                    <div className="flex flex-wrap justify-center gap-2">
                      {topMoods.map(([m, c]) => (
                        <span
                          key={m}
                          className="px-3 py-1 rounded-full bg-white/[0.08] border border-white/10 text-xs font-medium text-white"
                        >
                          {m} ({c}×)
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* SLIDE 6: Shareable Bento Summary Card (9:16 Export) */}
              {slide === 5 && (
                <div className="space-y-3.5 px-1">
                  <div className="rounded-3xl bg-[#0C0E0C]/95 border border-[#B8F21D]/35 p-4 space-y-3 shadow-2xl">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <SonicAuraAvatar aura={aura} initials={listenerName} size={52} />
                        <div className="min-w-0">
                          <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#B8F21D]">
                            KLYX Wrapped Card
                          </p>
                          <h3 className="font-display text-base font-extrabold text-white truncate">
                            {listenerName}
                          </h3>
                          <p className="text-[11px] text-white/60 truncate">
                            {aura.label} · {aura.avgBpm} BPM
                          </p>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-[#B8F21D] text-[#060606] text-[10px] font-black tracking-wider">
                        KLYX
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded-2xl bg-[#141714] border border-white/[0.07] p-3">
                        <p className="text-[10px] text-white/50 uppercase">Total Dengar</p>
                        <p className="font-display text-base font-extrabold text-white mt-0.5 tabular-nums">
                          {displayMinutes} mnt
                        </p>
                      </div>
                      <div className="rounded-2xl bg-[#141714] border border-white/[0.07] p-3">
                        <p className="text-[10px] text-white/50 uppercase">Streak</p>
                        <p className="font-display text-base font-extrabold text-[#B8F21D] mt-0.5 tabular-nums">
                          {summary.dailyStreak} hari
                        </p>
                      </div>
                      <div className="rounded-2xl bg-[#141714] border border-white/[0.07] p-3 col-span-2 flex items-center gap-3">
                        {resolvedTopTrack && (
                          <div className="w-10 h-10 rounded-xl overflow-hidden shrink-0 bg-black">
                            <TrackArtwork track={resolvedTopTrack} extraDataSaver={false} className="w-full h-full" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-[10px] text-white/50 uppercase">Anthem #1</p>
                          <p className="font-bold text-white truncate">
                            {resolvedTopTrack
                              ? `${resolvedTopTrack.title} — ${resolvedTopTrack.artist}`
                              : 'Belum tercatat'}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleDownloadPng()}
                      className="h-11 rounded-full bg-[#B8F21D] hover:bg-[#c8f845] text-[#060606] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>Unduh PNG 9:16</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleShareToKlyxSocial}
                      className="h-11 rounded-full bg-white/[0.10] hover:bg-white/[0.16] border border-white/15 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5 text-[#B8F21D]" />
                      <span>Bagikan Sosial</span>
                    </button>
                  </div>

                  {(exportMsg || sharedSocialMsg) && (
                    <p className="text-[11px] text-[#B8F21D] text-center inline-flex items-center justify-center gap-1.5 w-full">
                      <Share2 className="w-3.5 h-3.5" />
                      <span>{sharedSocialMsg || exportMsg}</span>
                    </p>
                  )}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Bottom Prev / Next Controls */}
        <div className="flex items-center justify-between gap-3 z-30">
          <button
            type="button"
            onClick={goPrev}
            disabled={slide === 0}
            className="h-10 px-4 rounded-full bg-white/[0.08] disabled:opacity-30 text-xs font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Kembali</span>
          </button>
          <span className="text-[11px] text-white/45">
            {isPaused ? 'Dijeda' : 'Tahan layar untuk jeda'}
          </span>
          <button
            type="button"
            onClick={slide + 1 < TOTAL_SLIDES ? goNext : onClose}
            className="h-10 px-4 rounded-full bg-[#B8F21D] text-[#060606] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
          >
            <span>{slide + 1 < TOTAL_SLIDES ? 'Lanjut' : 'Selesai'}</span>
            {slide + 1 < TOTAL_SLIDES && <ChevronRight className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  );
};
