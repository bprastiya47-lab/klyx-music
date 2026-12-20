import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Clock,
  Disc3,
  Download,
  Flame,
  Music2,
  Pause,
  Play,
  Share2,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { computeSonicAura } from '../services/sonicAura';
import { shareMediaFileOnly } from '../services/social/audioShareExporter';
import {
  computeWrappedSummary,
  inferMusicalGenreLabel,
  loadWrappedEvents,
  type WrappedRange,
} from '../services/wrappedStore';
import {
  buildInsightsPngFilename,
  buildLiveListeningInsights,
  buildWeeklyListeningSnapshot,
  computeLocalAchievementBadges,
  downloadInsightsCardPng,
  exportInsightsCardPngBlob,
  renderListeningInsightsCard916,
  renderWeeklySnapshotMagazineCard916,
} from '../services/listeningInsights';
import type { Track } from '../types/music';
import { triggerHaptic } from '../utils/appPreferences';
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
  userAvatarUrl?: string | null;
  recentTracks: Track[];
  onClose: () => void;
  onPlayTrack?: (track: Track) => void;
  onShareToSocial?: (payload: WrappedSharePayload) => void;
  onOpenSongClipStory?: (track: Track | null, wrappedBadge: string) => void;
}

const TOTAL_SLIDES = 5;
const SLIDE_DURATION_MS = 7800;

/**
 * KLYX Wrapped — Anti-AI-Slop Full-Bleed 9:16 Editorial Story Experience
 * 5 distinct poster architectures:
 *   1. Total Waktu & Ritme Hidup (Kinetic Typography + Clock Dial)
 *   2. Anthem #1 (Spinning Vinyl Showcase + Auto-Play Preview)
 *   3. Lineup Panggung Favorit (Music Festival Poster + Real Musical Genre DNA)
 *   4. Persona & Aura Musik (KLYX Sonic Thermal Receipt)
 *   5. Kartu Koleksi & Bagikan Story Cuplikan Lagu (Holographic Collectible + 9:16 PNG Export)
 */
export const WrappedStoryModal: React.FC<WrappedStoryModalProps> = ({
  open,
  listenerName,
  userAvatarUrl = null,
  recentTracks,
  onClose,
  onPlayTrack,
  onShareToSocial,
  onOpenSongClipStory,
}) => {
  const [viewMode, setViewMode] = useState<'insights' | 'weekly' | 'story'>('insights');
  const [insightsRange, setInsightsRange] = useState<WrappedRange>('all');
  const [slide, setSlide] = useState(0);
  const [direction, setDirection] = useState(1);
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [progress, setProgress] = useState(0);
  const [animatedMinutes, setAnimatedMinutes] = useState(0);
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  const [sharingMedia, setSharingMedia] = useState(false);

  const autoPlayedSlideRef = useRef(false);

  const rawEvents = useMemo(() => (open ? loadWrappedEvents() : []), [open]);

  const { summary, aura } = useMemo(() => {
    return {
      summary: computeWrappedSummary(rawEvents, 'all'),
      aura: computeSonicAura(rawEvents, recentTracks),
    };
  }, [rawEvents, recentTracks]);

  const liveInsights = useMemo(
    () => buildLiveListeningInsights(rawEvents, recentTracks, insightsRange),
    [insightsRange, rawEvents, recentTracks]
  );

  const weeklySnapshot = useMemo(
    () => buildWeeklyListeningSnapshot(rawEvents, recentTracks),
    [rawEvents, recentTracks]
  );

  const localBadges = useMemo(
    () => computeLocalAchievementBadges(rawEvents, recentTracks),
    [rawEvents, recentTracks]
  );

  const topTrackEntry = summary.topTracks[0] ?? null;

  const topTrackObject = useMemo<Track | null>(() => {
    if (topTrackEntry) {
      const hit = recentTracks.find(
        (t) =>
          t.id === topTrackEntry.trackId ||
          t.title.toLowerCase() === topTrackEntry.title.toLowerCase()
      );
      if (hit) return hit;
    }
    return recentTracks[0] ?? null;
  }, [recentTracks, topTrackEntry]);

  const collageTracks = useMemo<Track[]>(() => {
    const picked: Track[] = [];
    const seen = new Set<string>();
    for (const t of [topTrackObject, ...recentTracks]) {
      if (!t || seen.has(t.id)) continue;
      seen.add(t.id);
      picked.push(t);
      if (picked.length >= 4) break;
    }
    return picked;
  }, [recentTracks, topTrackObject]);

  const realTopGenres = useMemo(() => {
    if (summary.topGenres.length > 0) {
      const total = summary.topGenres.reduce((acc, g) => acc + g.plays, 0) || 1;
      return summary.topGenres.slice(0, 4).map((g) => ({
        genre: g.genre,
        pct: Math.max(8, Math.round((g.plays / total) * 100)),
      }));
    }
    const counts = new Map<string, number>();
    for (const tr of recentTracks.slice(0, 20)) {
      const g = inferMusicalGenreLabel(tr.genre, tr.title, tr.artist);
      counts.set(g, (counts.get(g) || 0) + 1);
    }
    if (counts.size === 0) {
      return [
        { genre: 'Indo Pop', pct: 46 },
        { genre: 'Global Pop', pct: 32 },
        { genre: 'R&B / Chill', pct: 22 },
      ];
    }
    const total = [...counts.values()].reduce((a, b) => a + b, 0) || 1;
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([genre, c]) => ({ genre, pct: Math.max(8, Math.round((c / total) * 100)) }));
  }, [recentTracks, summary.topGenres]);

  const lineupArtists = useMemo(() => {
    if (summary.topArtists.length > 0) {
      return summary.topArtists.slice(0, 5).map((a) => a.artist);
    }
    const uniq = Array.from(new Set(recentTracks.map((t) => t.artist).filter(Boolean)));
    return uniq.slice(0, 5);
  }, [recentTracks, summary.topArtists]);

  const nocturnalRatioPct = useMemo(() => {
    const total = summary.hourlyHistogram.reduce((a, b) => a + b, 0);
    if (total === 0) return 62;
    let night = 0;
    for (let h = 0; h < 24; h++) {
      if (h >= 21 || h <= 4) night += summary.hourlyHistogram[h];
    }
    return Math.round((night / total) * 100);
  }, [summary.hourlyHistogram]);

  const displayMinutes = Math.max(summary.totalMinutes, recentTracks.length * 4);
  const displayHours = (displayMinutes / 60).toFixed(1);
  const displayPlays = Math.max(summary.totalPlays, recentTracks.length);
  const displayStreak = Math.max(1, summary.dailyStreak);
  const peakHour = summary.totalPlays > 0 ? summary.peakHour : 22;
  const peakHourLabel = `${String(peakHour).padStart(2, '0')}:00`;

  const goNext = useCallback(() => {
    triggerHaptic(5);
    setDirection(1);
    setSlide((s) => (s + 1 < TOTAL_SLIDES ? s + 1 : s));
    setProgress(0);
  }, []);

  const goPrev = useCallback(() => {
    triggerHaptic(5);
    setDirection(-1);
    setSlide((s) => (s > 0 ? s - 1 : 0));
    setProgress(0);
  }, []);

  // Reset state on open
  useEffect(() => {
    if (!open) return;
    setViewMode('insights');
    setSlide(0);
    setDirection(1);
    setProgress(0);
    setIsPaused(false);
    setExportMsg(null);
    autoPlayedSlideRef.current = false;
  }, [open]);

  // Kinetic count-up on Slide 1
  useEffect(() => {
    if (!open || viewMode !== 'story' || slide !== 0) return;
    let raf = 0;
    const started = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - started) / 950);
      const eased = 1 - Math.pow(1 - t, 3);
      setAnimatedMinutes(Math.round(displayMinutes * eased));
      if (t < 1) raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [displayMinutes, open, slide, viewMode]);

  // Auto-play #1 Anthem preview when entering Slide 2 (unless muted)
  useEffect(() => {
    if (!open || viewMode !== 'story' || slide !== 1 || isMuted || !topTrackObject || !onPlayTrack) return;
    if (autoPlayedSlideRef.current) return;
    autoPlayedSlideRef.current = true;
    onPlayTrack(topTrackObject);
  }, [isMuted, onPlayTrack, open, slide, topTrackObject, viewMode]);

  // Auto-advance progress bar
  useEffect(() => {
    if (!open || viewMode !== 'story' || isPaused || slide >= TOTAL_SLIDES - 1) return;
    const stepMs = 60;
    const timer = window.setInterval(() => {
      setProgress((prev) => {
        const next = prev + (stepMs / SLIDE_DURATION_MS) * 100;
        if (next >= 100) {
          setDirection(1);
          setSlide((s) => Math.min(TOTAL_SLIDES - 1, s + 1));
          return 0;
        }
        return next;
      });
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [isPaused, open, slide, viewMode]);

  // Keyboard navigation
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (viewMode !== 'story') return;
      if (e.key === 'ArrowRight') goNext();
      if (e.key === 'ArrowLeft') goPrev();
      if (e.key === ' ') {
        e.preventDefault();
        setIsPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goNext, goPrev, onClose, open]);

  /**
   * Renders an editorial magazine-grade 9:16 HD Wrapped card (1080x1920) onto a canvas
   * with dynamic Sonic Aura accent palette (Top Artist, Menit Dengar, Aura Musik, Puncak Mood, Lagu Paling Diulang).
   */
  const renderWrapped916Canvas = useCallback(
    (animPhase = 0): HTMLCanvasElement | null => {
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1920;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      const accent = aura.primaryHex || '#C4F135';
      const secondary = aura.secondaryHex || '#F4F4EE';
      const topTrackPlays = topTrackEntry?.plays ?? Math.max(1, Math.round(displayPlays * 0.28));
      const moodPeakLabel =
        nocturnalRatioPct >= 55
          ? `Nocturnal · ${peakHourLabel}`
          : `Daytime Groove · ${peakHourLabel}`;

      // High-contrast editorial obsidian base with subtle dynamic accent wash
      const grad = ctx.createLinearGradient(0, 0, 1080, 1920);
      grad.addColorStop(0, '#0C0F0D');
      grad.addColorStop(0.55, '#070808');
      grad.addColorStop(1, '#040505');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1080, 1920);

      // Subtle dynamic aura glow orb (moves softly during 9:16 video clip export)
      const orbX = 820 + Math.sin(animPhase * Math.PI * 2) * 45;
      const orbY = 260 + Math.cos(animPhase * Math.PI * 2) * 35;
      const orb = ctx.createRadialGradient(orbX, orbY, 20, orbX, orbY, 540);
      orb.addColorStop(0, `${accent}38`);
      orb.addColorStop(0.55, `${accent}10`);
      orb.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = orb;
      ctx.fillRect(0, 0, 1080, 1920);

      // Crisp Swiss editorial hairline frame
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 2;
      ctx.strokeRect(52, 52, 976, 1816);

      // Magazine Masthead
      ctx.fillStyle = accent;
      ctx.font = '800 28px monospace';
      ctx.fillText('ReFourX WRAPPED · EDISI EDITORIAL 2026', 96, 134);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.font = '600 24px monospace';
      ctx.fillText(`@${listenerName.toLowerCase().replace(/[^a-z0-9_]+/g, '') || 'pendengar'}`, 96, 174);

      // Divider rule
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(96, 206, 888, 2);

      // 1. Menit Dengar (Big Editorial Numerals)
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '700 24px monospace';
      ctx.fillText('MENIT DENGAR', 96, 268);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 124px system-ui, -apple-system, sans-serif';
      ctx.fillText(`${displayMinutes.toLocaleString('id-ID')}`, 96, 392);
      ctx.fillStyle = accent;
      ctx.font = '800 32px monospace';
      ctx.fillText(`MENIT · ${displayHours} JAM · ${displayPlays} PUTARAN · STREAK ${displayStreak}H`, 96, 444);

      // 2. Lagu Paling Diulang (Most Repeated Anthem Card)
      ctx.fillStyle = '#121513';
      ctx.fillRect(96, 496, 888, 250);
      ctx.strokeStyle = `${accent}66`;
      ctx.lineWidth = 2;
      ctx.strokeRect(96, 496, 888, 250);
      ctx.fillStyle = accent;
      ctx.font = '800 24px monospace';
      ctx.fillText(`LAGU PALING DIULANG · ${topTrackPlays}× PUTAR`, 136, 554);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 50px system-ui, -apple-system, sans-serif';
      ctx.fillText((topTrackObject?.title || 'Belum Ada Anthem').slice(0, 26), 136, 628);
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.font = '600 32px system-ui, -apple-system, sans-serif';
      ctx.fillText((topTrackObject?.artist || 'ReFourX').slice(0, 34), 136, 688);

      // 3. Top Artist & Genre DNA Bars
      ctx.fillStyle = accent;
      ctx.font = '800 24px monospace';
      ctx.fillText('TOP ARTIST & GENRE DNA', 96, 834);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 66px system-ui, -apple-system, sans-serif';
      ctx.fillText((lineupArtists[0] || 'Eksplorator Musik').slice(0, 22), 96, 916);

      realTopGenres.slice(0, 3).forEach((g, idx) => {
        const y = 1004 + idx * 94;
        ctx.fillStyle = 'rgba(255,255,255,0.90)';
        ctx.font = '700 32px system-ui, -apple-system, sans-serif';
        ctx.fillText(g.genre, 96, y);
        ctx.fillStyle = accent;
        ctx.font = '800 32px monospace';
        ctx.fillText(`${g.pct}%`, 884, y);
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(96, y + 18, 888, 12);
        ctx.fillStyle = idx === 0 ? accent : secondary;
        ctx.fillRect(96, y + 18, Math.round((888 * g.pct) / 100), 12);
      });

      // 4. Aura Musik & Puncak Mood (Editorial Receipt Block — ZERO URL links!)
      ctx.fillStyle = '#F4F4EE';
      ctx.fillRect(96, 1344, 888, 370);
      ctx.fillStyle = '#090909';
      ctx.font = '900 30px monospace';
      ctx.fillText(`AURA MUSIK · ${aura.label.toUpperCase()}`, 136, 1418);
      ctx.fillStyle = 'rgba(9,9,9,0.78)';
      ctx.font = '700 26px monospace';
      ctx.fillText(`PUNCAK MOOD : ${moodPeakLabel.toUpperCase()}`, 136, 1484);
      ctx.fillText(`TEMPO RATA  : ${aura.avgBpm} BPM`, 136, 1540);
      ctx.fillText(`NOCTURNAL   : ${nocturnalRatioPct}%  |  DAYTIME : ${100 - nocturnalRatioPct}%`, 136, 1596);
      ctx.fillStyle = '#090909';
      ctx.fillRect(136, 1636, 808, 2);
      ctx.font = '800 24px monospace';
      ctx.fillText('ReFourX EDITORIAL ARCHIVE · MEDIA SIAP TAYANG', 136, 1682);

      return canvas;
    },
    [
      aura.avgBpm,
      aura.label,
      aura.primaryHex,
      aura.secondaryHex,
      displayHours,
      displayMinutes,
      displayPlays,
      displayStreak,
      lineupArtists,
      listenerName,
      nocturnalRatioPct,
      peakHourLabel,
      realTopGenres,
      topTrackEntry?.plays,
      topTrackObject,
    ]
  );

  /**
   * Shares Wrapped directly as a real 9:16 HD PNG image File via Web Share API / Capacitor Share
   * (STRICTLY media file — NEVER raw text/URL link!).
   */
  const handleShareWrappedImageFile = useCallback(async () => {
    setSharingMedia(true);
    try {
      const canvas = renderWrapped916Canvas(0);
      if (!canvas) {
        setExportMsg('Gagal merender kartu media Wrapped.');
        return;
      }
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) {
        setExportMsg('Gagal mengonversi kartu ke PNG HD.');
        return;
      }
      const slug = listenerName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || 'refourx';
      const file = new File([blob], `refourx-wrapped-${slug}.png`, { type: 'image/png' });
      const res = await shareMediaFileOnly(file, `${listenerName} — ReFourX Wrapped 2026`);
      setExportMsg(res.message);
      window.setTimeout(() => setExportMsg(null), 3200);
    } catch {
      setExportMsg('Gagal membagikan file gambar Wrapped.');
    } finally {
      setSharingMedia(false);
    }
  }, [listenerName, renderWrapped916Canvas]);

  /**
   * Renders & shares a vertical 9:16 HD animated video clip (MP4/WebM) directly as a media File.
   */
  const handleShareWrappedVideoFile = useCallback(async () => {
    setSharingMedia(true);
    setExportMsg('Merender klip video 9:16 HD...');
    try {
      const baseCanvas = renderWrapped916Canvas(0);
      if (
        !baseCanvas ||
        typeof MediaRecorder === 'undefined' ||
        typeof baseCanvas.captureStream !== 'function'
      ) {
        // Fallback to real 9:16 PNG image file (never a link!)
        await handleShareWrappedImageFile();
        return;
      }
      const stream = baseCanvas.captureStream(30);
      const mimeType =
        ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm'].find((m) =>
          MediaRecorder.isTypeSupported(m)
        ) || 'video/webm';
      const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
      const chunks: BlobPart[] = [];
      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 });
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const done = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      });
      recorder.start(200);

      const ctx = baseCanvas.getContext('2d');
      const totalFrames = 90; // 3 seconds smooth 30fps loop clip
      for (let f = 0; f < totalFrames; f++) {
        const frameCanvas = renderWrapped916Canvas(f / totalFrames);
        if (ctx && frameCanvas) {
          ctx.clearRect(0, 0, baseCanvas.width, baseCanvas.height);
          ctx.drawImage(frameCanvas, 0, 0);
        }
        await new Promise((r) => window.setTimeout(r, 33));
      }
      recorder.stop();
      const videoBlob = await done;
      const slug = listenerName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || 'refourx';
      const file = new File([videoBlob], `refourx-wrapped-${slug}.${ext}`, { type: mimeType });
      const res = await shareMediaFileOnly(file, `${listenerName} — ReFourX Wrapped Video`);
      setExportMsg(res.message);
      window.setTimeout(() => setExportMsg(null), 3200);
    } catch {
      setExportMsg('Gagal merender video; mencoba file gambar HD...');
      await handleShareWrappedImageFile();
    } finally {
      setSharingMedia(false);
    }
  }, [handleShareWrappedImageFile, listenerName, renderWrapped916Canvas]);

  const handleDownload916Card = useCallback(() => {
    void handleShareWrappedImageFile();
  }, [handleShareWrappedImageFile]);

  /** Direct 9:16 PNG download for Live Listening Insights Statistics Card */
  const handleSaveInsightsPng = useCallback(async () => {
    setSharingMedia(true);
    setExportMsg('Menyimpan Kartu Statistik 9:16...');
    try {
      const canvas = renderListeningInsightsCard916({
        insights: liveInsights,
        listenerName,
      });
      const ok = await downloadInsightsCardPng(canvas, listenerName);
      setExportMsg(ok ? 'Kartu Statistik 9:16 berhasil disimpan (PNG).' : 'Gagal menyimpan kartu PNG.');
      window.setTimeout(() => setExportMsg(null), 3200);
    } catch {
      setExportMsg('Gagal merender Kartu Statistik PNG.');
    } finally {
      setSharingMedia(false);
    }
  }, [listenerName, liveInsights]);

  /** Share 9:16 PNG Statistics Card directly to Story / WhatsApp Status */
  const handleShareInsightsPng = useCallback(async () => {
    setSharingMedia(true);
    setExportMsg('Menyiapkan Kartu Statistik 9:16...');
    try {
      const canvas = renderListeningInsightsCard916({
        insights: liveInsights,
        listenerName,
      });
      const blob = await exportInsightsCardPngBlob(canvas);
      if (!blob) {
        setExportMsg('Gagal mengonversi Kartu Statistik ke PNG.');
        return;
      }
      const file = new File([blob], buildInsightsPngFilename(listenerName), {
        type: 'image/png',
      });
      const res = await shareMediaFileOnly(file, `${listenerName} — ReFourX Statistik Dengar`);
      setExportMsg(res.message);
      window.setTimeout(() => setExportMsg(null), 3200);
    } catch {
      setExportMsg('Gagal membagikan Kartu Statistik.');
    } finally {
      setSharingMedia(false);
    }
  }, [listenerName, liveInsights]);

  if (!open) return null;

  const backdropArtwork =
    collageTracks[slide % Math.max(1, collageTracks.length)]?.artworkHdUrl ||
    collageTracks[slide % Math.max(1, collageTracks.length)]?.artworkUrl ||
    topTrackObject?.artworkUrl ||
    null;

  const wrappedBadgeText = `${displayMinutes.toLocaleString('id-ID')} mnt · ${aura.label} · ${aura.avgBpm} BPM`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ReFourX Wrapped Editorial Story"
      className="fixed inset-0 z-[95] bg-[#040404]/95 backdrop-blur-2xl flex items-center justify-center p-2 sm:p-4 select-none"
    >
      {/* Full-Bleed 9:16 Editorial Story Frame */}
      <div className="relative w-full max-w-[430px] h-[92vh] max-h-[840px] rounded-[32px] overflow-hidden bg-[#080A09] border border-white/15 shadow-[0_32px_120px_rgba(0,0,0,0.95)] flex flex-col">
        {/* Blurred Real Album Cover Backdrop */}
        {backdropArtwork ? (
          <img
            src={backdropArtwork}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover scale-125 blur-3xl opacity-45 pointer-events-none transition-all duration-700"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-br from-[#182714] via-[#0B0F0C] to-[#050505] pointer-events-none"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/45 to-[#060606]/95 pointer-events-none"
        />

        {/* Top Controls + Mode Switcher */}
        <div className="relative z-20 px-4 pt-4 pb-2 space-y-3 shrink-0">
          {viewMode === 'story' && (
            <div className="grid grid-cols-5 gap-1.5">
              {Array.from({ length: TOTAL_SLIDES }).map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  aria-label={`Slide ${idx + 1}`}
                  onClick={() => {
                    setDirection(idx >= slide ? 1 : -1);
                    setSlide(idx);
                    setProgress(0);
                  }}
                  className="h-1 rounded-full bg-white/25 overflow-hidden cursor-pointer"
                >
                  <div
                    className="h-full bg-[#C4F135] transition-[width] duration-75"
                    style={{
                      width:
                        idx < slide ? '100%' : idx === slide ? `${Math.min(100, progress)}%` : '0%',
                    }}
                  />
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label="Mode Statistik dan Wrapped"
              className="inline-flex items-center p-1 rounded-xl bg-black/55 border border-white/12"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'insights'}
                onClick={() => {
                  triggerHaptic(5);
                  setViewMode('insights');
                }}
                className={`h-8 px-3 rounded-lg text-[11.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  viewMode === 'insights'
                    ? 'bg-[#C4F135] text-[#0B0F0C]'
                    : 'text-white/70 hover:text-white'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Statistik</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'weekly'}
                onClick={() => {
                  triggerHaptic(5);
                  setViewMode('weekly');
                }}
                className={`h-8 px-3 rounded-lg text-[11.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  viewMode === 'weekly'
                    ? 'bg-[#C4F135] text-[#0B0F0C]'
                    : 'text-white/70 hover:text-white'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Pekan Ini</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'story'}
                onClick={() => {
                  triggerHaptic(5);
                  setViewMode('story');
                }}
                className={`h-8 px-3 rounded-lg text-[11.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  viewMode === 'story'
                    ? 'bg-[#C4F135] text-[#0B0F0C]'
                    : 'text-white/70 hover:text-white'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Story</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {viewMode === 'story' && (
                <>
                  <button
                    type="button"
                    onClick={() => setIsMuted((m) => !m)}
                    aria-label={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
                    className="w-8 h-8 rounded-full bg-black/50 border border-white/15 text-white/85 flex items-center justify-center cursor-pointer"
                  >
                    {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsPaused((p) => !p)}
                    aria-label={isPaused ? 'Lanjutkan slide' : 'Jeda slide'}
                    className="w-8 h-8 rounded-full bg-black/50 border border-white/15 text-white/85 flex items-center justify-center cursor-pointer"
                  >
                    {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup ReFourX Wrapped"
                className="w-9 h-9 rounded-full bg-black/50 border border-white/15 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {viewMode === 'weekly' ? (
          /* WEEKLY LISTENING SNAPSHOT + NON-SPAM LOCAL BADGES (100% On-Device) */
          <div className="relative z-10 flex-1 min-h-0 flex flex-col">
            <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-5 pb-4 space-y-5">
              <div className="pt-1 space-y-1">
                <p className="rfx-numeric-mono text-[10.5px] uppercase tracking-[0.16em] text-[#C4F135]">
                  Weekly Snapshot · {weeklySnapshot.weekRangeLabel}
                </p>
                <h3 className="font-display text-2xl font-bold text-white leading-tight">
                  {weeklySnapshot.moodHeadline}
                </h3>
                <p className="rfx-numeric-mono text-xs text-white/60">
                  {weeklySnapshot.totalMinutes} menit · {weeklySnapshot.totalPlays} putaran ·{' '}
                  {weeklySnapshot.activeDays}/7 hari aktif
                </p>
              </div>

              {/* 7-Day Rhythm Bars */}
              <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-4 space-y-3">
                <p className="text-[11px] font-semibold text-white/70">Ritme 7 Hari Terakhir</p>
                <div className="grid grid-cols-7 gap-2 items-end h-28 pt-2">
                  {weeklySnapshot.dailyBars.map((bar) => (
                    <div key={bar.dayIndex} className="flex flex-col items-center gap-1.5 h-full justify-end">
                      <div
                        className={`w-full rounded-md transition-all ${
                          bar.isPeak
                            ? 'bg-[#C4F135]'
                            : bar.plays > 0
                              ? 'bg-white/45'
                              : 'bg-white/10'
                        }`}
                        style={{ height: `${Math.max(10, bar.ratioPct)}%` }}
                        title={`${bar.dayLabel}: ${bar.minutes} mnt`}
                      />
                      <span
                        className={`rfx-numeric-mono text-[10px] ${
                          bar.isPeak ? 'text-[#C4F135] font-bold' : 'text-white/55'
                        }`}
                      >
                        {bar.dayLabel}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Top Weekly Anthem */}
              <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-4 space-y-1">
                <p className="font-mono text-[10.5px] uppercase tracking-wider font-semibold text-[#C4F135]">Anthem Pekan Ini</p>
                <p className="font-display text-lg font-bold text-[#F4F7F4] truncate">
                  {weeklySnapshot.topTrack?.title || 'Belum ada lagu pekan ini'}
                </p>
                <p className="text-xs text-[#8E9690] truncate">
                  {weeklySnapshot.topArtist?.artist || 'ReFourX'} · {weeklySnapshot.topGenre}
                </p>
              </div>

              {/* Calm Local Achievement Badges (zero login / zero spam) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-white/85">Lencana Pencapaian Lokal</p>
                  <span className="rfx-numeric-mono text-[11px] text-white/50">
                    {localBadges.filter((b) => b.unlocked).length}/{localBadges.length} terbuka
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {localBadges.map((badge) => (
                    <div
                      key={badge.id}
                      className={`rounded-xl px-3.5 py-2.5 border flex items-center justify-between gap-3 ${
                        badge.unlocked
                          ? 'bg-[#C4F135]/[0.08] border-[#C4F135]/30'
                          : 'bg-white/[0.03] border-white/[0.07]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p
                          className={`text-xs font-semibold truncate ${
                            badge.unlocked ? 'text-[#C4F135]' : 'text-white/80'
                          }`}
                        >
                          {badge.title}
                        </p>
                        <p className="text-[11px] text-white/55 truncate">{badge.description}</p>
                      </div>
                      <span className="rfx-numeric-mono text-[11px] text-white/60 shrink-0">
                        {badge.progressLabel}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Export 9:16 Editorial Weekly Magazine Card */}
            <div className="px-5 py-3.5 border-t border-white/10 bg-[#080A09]/90 shrink-0 space-y-2">
              <button
                type="button"
                onClick={async () => {
                  triggerHaptic(8);
                  const canvas = renderWeeklySnapshotMagazineCard916({
                    snapshot: weeklySnapshot,
                    badges: localBadges,
                    listenerName,
                  });
                  const ok = await downloadInsightsCardPng(canvas, `${listenerName}-pekan-ini`);
                  setExportMsg(ok ? 'Kartu Weekly Snapshot 9:16 tersimpan!' : 'Gagal menyimpan kartu.');
                }}
                className="w-full min-h-[44px] rounded-xl bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Unduh Kartu Pekan Ini (9:16 PNG)</span>
              </button>
              {exportMsg && (
                <p className="text-center text-[11px] text-[#C4F135]">{exportMsg}</p>
              )}
            </div>
          </div>
        ) : viewMode === 'insights' ? (
          /* LIVE LISTENING INSIGHTS VIEW (100% On-Device, Dark Obsidian) */
          <div className="relative z-10 flex-1 min-h-0 flex flex-col">
            <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-5 pb-4 space-y-5">
              {/* Range Filter */}
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-white/55">
                  On-Device · Real-Time
                </span>
                <div className="inline-flex items-center gap-1 rounded-xl bg-white/[0.04] border border-white/10 p-0.5">
                  {(
                    [
                      { id: 'month', label: '30 Hari' },
                      { id: 'year', label: 'Tahun Ini' },
                      { id: 'all', label: 'Semua' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic(5);
                        setInsightsRange(item.id);
                      }}
                      className={`px-2.5 h-7 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                        insightsRange === item.id
                          ? 'bg-white/15 text-white'
                          : 'text-white/55 hover:text-white'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Hero: Total Menit Dengar */}
              <section className="space-y-1.5">
                <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#C4F135]">
                  Total Menit Dengar
                </p>
                <div className="flex items-baseline gap-2">
                  <span className="font-display text-5xl font-black tracking-tight text-white takt-tabular leading-none">
                    {liveInsights.totalMinutes.toLocaleString('id-ID')}
                  </span>
                  <span className="text-base font-semibold text-white/60">menit</span>
                </div>
                <p className="font-mono text-[12px] text-white/60 takt-tabular">
                  {liveInsights.totalHours} jam · {liveInsights.totalPlays.toLocaleString('id-ID')} putaran · {liveInsights.dailyStreak} hari streak
                </p>
              </section>

              {/* Top 5 Lagu */}
              <section className="rounded-2xl bg-[#121713] border border-white/[0.08] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#C4F135]">
                    Top 5 Lagu
                  </h3>
                  <span className="text-[11px] text-white/45 font-mono">
                    {liveInsights.topTracks.length}/5
                  </span>
                </div>
                {liveInsights.topTracks.length === 0 ? (
                  <p className="text-xs text-white/55 py-2">
                    Putar lagu minimal 30 detik untuk mengisi peringkat Top 5 lokalmu.
                  </p>
                ) : (
                  <ol className="divide-y divide-white/[0.06]">
                    {liveInsights.topTracks.map((item, idx) => {
                      const playable = Boolean(item.track && onPlayTrack);
                      return (
                        <li key={`${item.trackId}-${idx}`} className="py-2 first:pt-0.5 last:pb-0">
                          <button
                            type="button"
                            disabled={!playable}
                            onClick={() => {
                              if (item.track && onPlayTrack) {
                                triggerHaptic(6);
                                onPlayTrack(item.track);
                              }
                            }}
                            className={`w-full flex items-center gap-3 text-left ${
                              playable ? 'hover:opacity-95 cursor-pointer group' : 'cursor-default'
                            }`}
                          >
                            <span
                              className={`w-5 font-mono text-xs font-bold takt-tabular shrink-0 ${
                                idx === 0 ? 'text-[#C4F135]' : 'text-white/45'
                              }`}
                            >
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-[13px] font-semibold text-white truncate group-hover:text-[#C4F135] transition-colors">
                                {item.title}
                              </p>
                              <p className="text-[11px] text-white/55 truncate">{item.artist}</p>
                            </div>
                            <span className="font-mono text-[11px] text-white/65 takt-tabular shrink-0">
                              {item.plays}×
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </section>

              {/* Top 5 Artis */}
              <section className="rounded-2xl bg-[#121713] border border-white/[0.08] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#C4F135]">
                    Top 5 Artis
                  </h3>
                  <span className="text-[11px] text-white/45 font-mono">
                    {liveInsights.topArtists.length}/5
                  </span>
                </div>
                {liveInsights.topArtists.length === 0 ? (
                  <p className="text-xs text-white/55 py-2">Belum ada artis tercatat.</p>
                ) : (
                  <ol className="space-y-2.5">
                    {liveInsights.topArtists.map((artist, idx) => {
                      const maxPlays = Math.max(1, liveInsights.topArtists[0]?.plays || 1);
                      const widthPct = Math.max(14, Math.round((artist.plays / maxPlays) * 100));
                      return (
                        <li key={`${artist.artist}-${idx}`} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[12.5px]">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className={`w-5 font-mono text-xs font-bold takt-tabular shrink-0 ${
                                  idx === 0 ? 'text-[#C4F135]' : 'text-white/45'
                                }`}
                              >
                                {String(idx + 1).padStart(2, '0')}
                              </span>
                              <span className="font-semibold text-white truncate">
                                {artist.artist}
                              </span>
                            </div>
                            <span className="font-mono text-[11px] text-white/65 takt-tabular shrink-0">
                              {artist.plays}× · {artist.minutes}m
                            </span>
                          </div>
                          <div className="h-1 rounded-full bg-white/[0.07] overflow-hidden ml-7">
                            <div
                              className={`h-full rounded-full ${
                                idx === 0 ? 'bg-[#C4F135]' : 'bg-white/40'
                              }`}
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </section>

              {/* Jam Dengar Paling Aktif — Minimalist 24-Hour Dark Obsidian Bar Chart */}
              <section className="rounded-2xl bg-[#0D120F]/90 border border-white/[0.09] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#C4F135]" />
                    <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-[#C4F135]">
                      Jam Dengar Paling Aktif
                    </h3>
                  </div>
                  <span className="font-mono text-[11.5px] font-semibold text-white takt-tabular">
                    {liveInsights.peakWindowLabel}
                  </span>
                </div>

                <div
                  role="img"
                  aria-label={`Grafik jam dengar 24 jam, puncak pada ${liveInsights.peakWindowLabel}`}
                  className="h-[88px] flex items-end gap-[3px] pt-2"
                >
                  {liveInsights.hourlyBars.map((bar) => {
                    const heightPct = bar.count > 0 ? Math.max(14, bar.ratioPct) : 8;
                    return (
                      <div
                        key={bar.hour}
                        title={`${bar.label} — ${bar.count} putaran`}
                        className="flex-1 h-full flex items-end"
                      >
                        <div
                          className={`w-full rounded-t-[3px] transition-[height] duration-300 ${
                            bar.isPeak
                              ? 'bg-[#C4F135]'
                              : bar.count > 0
                                ? 'bg-white/45'
                                : 'bg-white/10'
                          }`}
                          style={{ height: `${heightPct}%` }}
                        />
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between font-mono text-[10px] text-white/45 takt-tabular">
                  <span>00:00</span>
                  <span>06:00</span>
                  <span>12:00</span>
                  <span>18:00</span>
                  <span>23:00</span>
                </div>
              </section>
            </div>

            {/* Footer Action: Simpan Kartu Statistik (PNG) 9:16 Story */}
            <div className="px-5 pt-3 pb-4 border-t border-white/[0.08] bg-[#080A09]/95 space-y-2 shrink-0">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={sharingMedia}
                  onClick={() => {
                    triggerHaptic(8);
                    void handleSaveInsightsPng();
                  }}
                  className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#C4F135] hover:bg-[#d2f85b] disabled:opacity-50 text-[#0B0F0C] text-[13px] font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Simpan Kartu Statistik (PNG)</span>
                </button>
                <button
                  type="button"
                  disabled={sharingMedia}
                  onClick={() => {
                    triggerHaptic(6);
                    void handleShareInsightsPng();
                  }}
                  aria-label="Bagikan Kartu Statistik 9:16 ke Story atau WhatsApp"
                  className="min-h-[44px] px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] disabled:opacity-50 border border-white/12 text-white text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
                >
                  <Share2 className="w-4 h-4 text-[#C4F135]" />
                  <span>Story</span>
                </button>
              </div>
              {exportMsg && (
                <p className="text-center text-[11px] font-semibold text-[#C4F135]">
                  {exportMsg}
                </p>
              )}
            </div>
          </div>
        ) : (
        /* Main Editorial Slide Stage */
        <div className="relative z-10 flex-1 min-h-0 px-5 pb-4 flex flex-col justify-between overflow-y-auto no-scrollbar">
          <AnimatePresence mode="popLayout" initial={false}>
            {/* SLIDE 1: TOTAL WAKTU & RITME HIDUP (Kinetic Typography + Clock Dial) */}
            {slide === 0 && (
              <motion.div
                key="slide-1"
                initial={{ opacity: 0, x: direction * 28 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: direction * -28 }}
                transition={{ duration: 0.25 }}
                className="flex-1 flex flex-col justify-between py-2"
              >
                <div className="space-y-1">
                  <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#B8F21D]">
                    ISSUE 01 · RITME HIDUP
                  </p>
                  <h2 className="font-display text-2xl font-black tracking-tight text-white leading-tight">
                    {listenerName}, telingamu nggak pernah libur.
                  </h2>
                </div>

                {/* Giant Kinetic Numerals */}
                <div className="my-auto py-4 space-y-3">
                  <div className="border-y border-white/15 py-5">
                    <p className="font-display text-[68px] sm:text-[78px] font-black leading-[0.9] tracking-tighter tabular-nums text-white">
                      {animatedMinutes.toLocaleString('id-ID')}
                    </p>
                    <p className="mt-2 font-mono text-xs uppercase tracking-[0.2em] text-[#B8F21D]">
                      MENIT DIPUTAR · {displayHours} JAM NONSTOP
                    </p>
                  </div>

                  {/* Peak Hour SVG Clock Dial + Streak */}
                  <div className="grid grid-cols-2 gap-3 pt-2">
                    <div className="rounded-2xl bg-black/55 backdrop-blur-md border border-white/12 p-3.5 flex items-center gap-3">
                      <svg viewBox="0 0 48 48" className="w-11 h-11 shrink-0">
                        <circle cx="24" cy="24" r="20" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="3" />
                        <circle
                          cx="24"
                          cy="24"
                          r="20"
                          fill="none"
                          stroke="#B8F21D"
                          strokeWidth="3"
                          strokeDasharray={`${(peakHour / 24) * 125.6} 125.6`}
                          transform="rotate(-90 24 24)"
                        />
                        <circle cx="24" cy="24" r="3" fill="#B8F21D" />
                      </svg>
                      <div>
                        <p className="font-mono text-[10px] uppercase text-white/55">Jam Puncak</p>
                        <p className="font-display text-xl font-black tabular-nums text-white">
                          {peakHourLabel}
                        </p>
                      </div>
                    </div>

                    <div className="rounded-2xl bg-black/55 backdrop-blur-md border border-white/12 p-3.5 flex flex-col justify-center">
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[#B8F21D]">
                        <Flame className="w-3 h-3" /> Streak Aktif
                      </span>
                      <p className="font-display text-xl font-black tabular-nums text-white mt-0.5">
                        {displayStreak} Hari · {displayPlays}×
                      </p>
                    </div>
                  </div>
                </div>

                <p className="text-xs text-white/65 font-mono">
                  {peakHour >= 21 || peakHour <= 4
                    ? 'Tipe pendengar larut malam — playlist paling hidup setelah jam 9.'
                    : 'Energi stabil dari pagi sampai sore — musik jadi bahan bakar harianmu.'}
                </p>
              </motion.div>
            )}

            {/* SLIDE 2: ANTHEM #1 (Spinning Vinyl Showcase + Auto-Play Preview) */}
            {slide === 1 && (
              <motion.div
                key="slide-2"
                initial={{ opacity: 0, x: direction * 28 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: direction * -28 }}
                transition={{ duration: 0.25 }}
                className="flex-1 flex flex-col justify-between py-2"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#B8F21D]">
                      ISSUE 02 · ANTHEM #1
                    </p>
                    <h2 className="font-display text-2xl font-black tracking-tight text-white">
                      Lagu yang paling sering kamu ulang.
                    </h2>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-[#B8F21D] text-[#060606] font-mono text-xs font-black tabular-nums shrink-0">
                    {topTrackEntry?.plays ?? Math.max(1, recentTracks.length)}×
                  </span>
                </div>

                {/* Spinning Vinyl / Real Cover Art Showcase */}
                <div className="my-auto flex flex-col items-center gap-5 py-3">
                  <div className="relative w-56 h-56 flex items-center justify-center">
                    <div
                      className="w-56 h-56 rounded-full bg-[#0A0A0A] border-2 border-white/15 shadow-[0_24px_70px_rgba(0,0,0,0.9)] flex items-center justify-center animate-spin"
                      style={{ animationDuration: '12s' }}
                    >
                      <div className="w-48 h-48 rounded-full border border-white/10 flex items-center justify-center">
                        <div className="w-36 h-36 rounded-full overflow-hidden border-2 border-[#B8F21D]/70 shadow-2xl">
                          {topTrackObject ? (
                            <TrackArtwork
                              track={topTrackObject}
                              extraDataSaver={false}
                              size="lg"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full bg-[#181818] flex items-center justify-center">
                              <Disc3 className="w-10 h-10 text-[#B8F21D]" />
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                    <span className="absolute w-5 h-5 rounded-full bg-[#060606] border-2 border-white/50" />
                  </div>

                  <div className="text-center space-y-1 max-w-xs">
                    <p className="font-display text-2xl font-black text-white leading-tight line-clamp-2">
                      {topTrackObject?.title || 'Belum Ada Lagu Teratas'}
                    </p>
                    <p className="text-sm font-semibold text-white/70 truncate">
                      {topTrackObject?.artist || 'Putar lagu favoritmu dulu'}
                    </p>
                  </div>

                  {topTrackObject && onPlayTrack && (
                    <button
                      type="button"
                      onClick={() => onPlayTrack(topTrackObject)}
                      className="h-9 px-4 rounded-full bg-white/12 hover:bg-white/20 border border-white/20 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current text-[#B8F21D]" />
                      <span>Putar Anthem #1</span>
                    </button>
                  )}
                </div>

                <div className="rounded-2xl bg-black/55 border border-white/10 px-4 py-3">
                  <p className="font-mono text-[10px] uppercase tracking-widest text-[#B8F21D]">
                    HIGHLIGHT TRACK
                  </p>
                  <p className="text-xs text-white/85 mt-0.5">
                    Begitu intro masuk, kamu langsung tahu ini waktunya naikkan volume.
                  </p>
                </div>
              </motion.div>
            )}

            {/* SLIDE 3: LINEUP PANGGUNG FAVORIT (Festival Poster + Real Genre DNA) */}
            {slide === 2 && (
              <motion.div
                key="slide-3"
                initial={{ opacity: 0, x: direction * 28 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: direction * -28 }}
                transition={{ duration: 0.25 }}
                className="flex-1 flex flex-col justify-between py-2"
              >
                <div className="text-center border-b border-white/15 pb-3">
                  <p className="font-mono text-[10px] uppercase tracking-[0.26em] text-[#B8F21D]">
                    ReFourX FEST 2026 · OFFICIAL LINEUP
                  </p>
                  <h2 className="font-display text-3xl font-black uppercase tracking-tighter text-white mt-1 leading-none">
                    {lineupArtists[0] || 'HEADLINER UTAMA'}
                  </h2>
                  <p className="font-mono text-[10px] uppercase tracking-widest text-white/55 mt-1">
                    MAIN STAGE HEADLINER
                  </p>
                </div>

                {/* Tiered Festival Billing (#2 - #5) */}
                <div className="text-center space-y-2 py-3">
                  {lineupArtists.slice(1, 3).length > 0 && (
                    <p className="font-display text-xl font-extrabold tracking-tight text-white/95">
                      {lineupArtists.slice(1, 3).join('  ·  ')}
                    </p>
                  )}
                  {lineupArtists.slice(3, 5).length > 0 && (
                    <p className="font-display text-sm font-bold tracking-wide text-white/70 uppercase">
                      {lineupArtists.slice(3, 5).join('  •  ')}
                    </p>
                  )}
                </div>

                {/* Real Musical Genre Breakdown (ZERO "YouTube Audio" provider leak) */}
                <div className="rounded-2xl bg-black/60 backdrop-blur-md border border-white/12 p-4 space-y-2.5">
                  <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#B8F21D]">
                    KOMPOSISI GENRE ASLI
                  </p>
                  {realTopGenres.map((g, idx) => (
                    <div key={g.genre} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-white">{g.genre}</span>
                        <span className="font-mono font-bold tabular-nums text-[#B8F21D]">
                          {g.pct}%
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-700"
                          style={{
                            width: `${g.pct}%`,
                            backgroundColor: idx === 0 ? '#B8F21D' : 'rgba(255,255,255,0.75)',
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}

            {/* SLIDE 4: KLYX SONIC RECEIPT (Thermal Receipt / Boarding Pass Card) */}
            {slide === 3 && (
              <motion.div
                key="slide-4"
                initial={{ opacity: 0, x: direction * 28 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: direction * -28 }}
                transition={{ duration: 0.25 }}
                className="flex-1 flex flex-col justify-center py-2"
              >
                <div className="rounded-2xl bg-[#F3F2EB] text-[#0A0A0A] p-5 shadow-2xl font-mono space-y-3 border-t-4 border-dashed border-[#0A0A0A]">
                  <div className="flex items-center justify-between border-b border-dashed border-black/30 pb-2.5">
                    <div>
                      <p className="text-xs font-black tracking-[0.18em]">ReFourX SONIC RECEIPT</p>
                      <p className="text-[10px] text-black/60">ORDER #{displayPlays}2026 · {listenerName.toUpperCase()}</p>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-[#0A0A0A] text-[#B8F21D] text-[10px] font-black">
                      VERIFIED
                    </span>
                  </div>

                  <div className="space-y-1.5 text-xs border-b border-dashed border-black/30 pb-3">
                    <div className="flex justify-between">
                      <span>PERSONA AURA</span>
                      <span className="font-black">{aura.label.toUpperCase()}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>TEMPO SIGNATURE</span>
                      <span className="font-black tabular-nums">{aura.avgBpm} BPM</span>
                    </div>
                    <div className="flex justify-between">
                      <span>NOCTURNAL RATIO</span>
                      <span className="font-black tabular-nums">{nocturnalRatioPct}% MALAM</span>
                    </div>
                    <div className="flex justify-between">
                      <span>GENRE DOMINAN</span>
                      <span className="font-black">{(realTopGenres[0]?.genre || 'INDO POP').toUpperCase()}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>JAM PUNCAK</span>
                      <span className="font-black tabular-nums">{peakHourLabel} WIB</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <div>
                      <p className="text-[10px] text-black/60">TOP MOOD STAMP</p>
                      <p className="font-display text-lg font-black tracking-tight text-[#0A0A0A]">
                        {aura.label}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] text-black/60">TOTAL WAKTU</p>
                      <p className="text-base font-black tabular-nums">{displayMinutes} MNT</p>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* SLIDE 5: KARTU KOLEKSI & BAGIKAN STORY CUPLIKAN LAGU */}
            {slide === 4 && (
              <motion.div
                key="slide-5"
                initial={{ opacity: 0, x: direction * 28 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: direction * -28 }}
                transition={{ duration: 0.25 }}
                className="flex-1 flex flex-col justify-between py-2 gap-3"
              >
                {/* Holographic Collectible Card */}
                <div className="rounded-[24px] bg-gradient-to-br from-white/[0.14] via-[#121914]/90 to-black/95 border border-white/20 p-4 space-y-3.5 shadow-2xl">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-full overflow-hidden border border-[#B8F21D]/60 bg-[#141414] flex items-center justify-center text-xs font-black text-[#B8F21D] shrink-0">
                        {userAvatarUrl ? (
                          <img
                            src={userAvatarUrl}
                            alt={listenerName}
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <Sparkles className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="font-display text-sm font-black text-white truncate">
                          {listenerName}
                        </p>
                        <p className="font-mono text-[10px] text-[#B8F21D] uppercase truncate">
                          {aura.label} · {aura.avgBpm} BPM
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-[10px] text-white/60 shrink-0">2026</span>
                  </div>

                  {/* Real Cover Collage (#1 - #4) */}
                  {collageTracks.length > 0 && (
                    <div className="grid grid-cols-4 gap-1.5">
                      {collageTracks.map((tr) => (
                        <div
                          key={tr.id}
                          className="aspect-square rounded-xl overflow-hidden bg-black/50 border border-white/10"
                        >
                          <TrackArtwork
                            track={tr}
                            extraDataSaver={false}
                            size="sm"
                            className="w-full h-full object-cover"
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2 text-left">
                    <div className="rounded-xl bg-black/55 border border-white/10 p-2.5">
                      <p className="font-mono text-[9.5px] uppercase text-white/50">Anthem #1</p>
                      <p className="text-xs font-bold text-white truncate mt-0.5">
                        {topTrackObject?.title || '—'}
                      </p>
                    </div>
                    <div className="rounded-xl bg-black/55 border border-white/10 p-2.5">
                      <p className="font-mono text-[9.5px] uppercase text-white/50">Headliner</p>
                      <p className="text-xs font-bold text-white truncate mt-0.5">
                        {lineupArtists[0] || '—'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Primary Actions: Playable Song-Clip Story + 9:16 PNG Export */}
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      if (onOpenSongClipStory) {
                        onClose();
                        onOpenSongClipStory(topTrackObject, wrappedBadgeText);
                      } else if (onShareToSocial) {
                        onShareToSocial({
                          title: `${listenerName} · ReFourX Wrapped`,
                          subtitle: wrappedBadgeText,
                          auraLabel: aura.label,
                          topTrack: topTrackObject,
                        });
                      }
                    }}
                    className="w-full h-11 rounded-full bg-[#B8F21D] hover:bg-[#CAFA45] text-[#060606] text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shadow-lg"
                  >
                    <Music2 className="w-4 h-4" />
                    <span>Posting ke ReFourX Story (Dengan Cuplikan Lagu)</span>
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={sharingMedia}
                      onClick={() => {
                        triggerHaptic(6);
                        handleDownload916Card();
                      }}
                      className="h-10 rounded-full bg-white/12 hover:bg-white/20 disabled:opacity-50 border border-white/15 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5 text-[#B8F21D]" />
                      <span>Bagikan PNG HD (WA/IG)</span>
                    </button>
                    <button
                      type="button"
                      disabled={sharingMedia}
                      onClick={() => {
                        triggerHaptic(6);
                        void handleShareWrappedVideoFile();
                      }}
                      className="h-10 rounded-full bg-white/12 hover:bg-white/20 disabled:opacity-50 border border-white/15 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-[#B8F21D]" />
                      <span>Bagikan Video 9:16</span>
                    </button>
                  </div>

                  {onShareToSocial && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        onShareToSocial({
                          title: `${listenerName} · ReFourX Wrapped`,
                          subtitle: wrappedBadgeText,
                          auraLabel: aura.label,
                          topTrack: topTrackObject,
                        });
                      }}
                      className="w-full h-9 rounded-full text-white/70 hover:text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Bagikan ke Feed Sosial</span>
                    </button>
                  )}

                  {exportMsg && (
                    <p className="text-center text-[11px] font-semibold text-[#B8F21D]">
                      {exportMsg}
                    </p>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Bottom Prev/Next Navigation */}
          <div className="flex items-center justify-between pt-3 shrink-0">
            <button
              type="button"
              disabled={slide === 0}
              onClick={goPrev}
              aria-label="Slide sebelumnya"
              className="h-9 px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.15] disabled:opacity-30 text-xs font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Kembali</span>
            </button>
            <button
              type="button"
              disabled={slide === TOTAL_SLIDES - 1}
              onClick={goNext}
              aria-label="Slide berikutnya"
              className="h-9 px-3.5 rounded-full bg-white/[0.12] hover:bg-white/[0.2] disabled:opacity-30 text-xs font-bold text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Lanjut</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
        )}
      </div>
    </div>
  );
};
