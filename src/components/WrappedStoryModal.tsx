import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Palette,
  Pause,
  Play,
  Share2,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { shareMediaFileOnly } from '../services/social/audioShareExporter';
import {
  computeWrappedSummary,
  loadWrappedEvents,
  WRAPPED_UPDATED_EVENT,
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
import {
  computeWrappedStats2026,
  WRAPPED_VISUAL_MODELS,
  type WrappedVisualModelId,
} from '../utils/wrappedStats';
import { renderWrapped2026PosterCard916 } from '../utils/wrappedPoster2026';
import {
  getWrapped2026SlidePalette,
  Wrapped2026KineticDeck,
} from './wrapped/Wrapped2026KineticDeck';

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
 * ReFourX Wrapped 2026 — Kinetic Motion Graphics & Full-Bleed 9:16 Story Experience
 * 5 distinct high-contrast kinetic poster slides:
 *   1. Electric Lime (#C4F135) — Monogram Explosion & Title Intro
 *   2. Warm Off-White (#F3F2EC) — Kinetic Numbers & Listening Milestone
 *   3. Pitch Obsidian (#0B0F0C) — Portrait Motion & Top Artist/Tracks Vinyl
 *   4. Signal Tangerine (#FF4F17) — Mood Radar & Genre DNA Liquid Orb
 *   5. Deep Forest (#0F2418) — Sonic Persona Ticket & Shareable 9:16 Poster Card
 */
export const WrappedStoryModal: React.FC<WrappedStoryModalProps> = ({
  open,
  listenerName,
  recentTracks,
  onClose,
  onPlayTrack,
  onShareToSocial,
}) => {
  const [viewMode, setViewMode] = useState<'insights' | 'weekly' | 'story'>('story');
  const [insightsRange, setInsightsRange] = useState<WrappedRange>('all');
  const [slide, setSlide] = useState(0);
  const [direction, setDirection] = useState(1);
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [progress, setProgress] = useState(0);
  const [animatedMinutes, setAnimatedMinutes] = useState(0);
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  const [sharingMedia, setSharingMedia] = useState(false);
  const [eventsVersion, setEventsVersion] = useState(0);
  const [manualModelId, setManualModelId] = useState<WrappedVisualModelId | null>(null);

  const autoPlayedSlideRef = useRef(false);

  // Live automatic sync whenever a track play is recorded or localStorage updates in another tab
  useEffect(() => {
    if (!open) return;
    const bump = () => setEventsVersion((v) => v + 1);
    const onStorage = (ev: StorageEvent) => {
      if (!ev.key || ev.key === 'takt_wrapped_events_v1') bump();
    };
    window.addEventListener(WRAPPED_UPDATED_EVENT, bump);
    window.addEventListener('storage', onStorage);
    const livePoll = window.setInterval(bump, 5000);
    return () => {
      window.removeEventListener(WRAPPED_UPDATED_EVENT, bump);
      window.removeEventListener('storage', onStorage);
      window.clearInterval(livePoll);
    };
  }, [open]);

  const rawEvents = useMemo(
    () => (open ? loadWrappedEvents() : []),
    [open, eventsVersion, recentTracks.length]
  );

  const summary = useMemo(() => computeWrappedSummary(rawEvents, 'all'), [rawEvents]);

  const wrappedStats2026 = useMemo(
    () => computeWrappedStats2026(rawEvents, recentTracks),
    [rawEvents, recentTracks]
  );

  const activeModelId: WrappedVisualModelId = manualModelId ?? wrappedStats2026.autoModelId;

  const cycleVisualModel = useCallback(() => {
    triggerHaptic(6);
    const idx = WRAPPED_VISUAL_MODELS.findIndex((m) => m.id === activeModelId);
    const next = WRAPPED_VISUAL_MODELS[(idx + 1) % WRAPPED_VISUAL_MODELS.length];
    if (next) setManualModelId(next.id);
  }, [activeModelId]);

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

  // Reset state on open (launches straight into the 5-Slide Kinetic Wrapped 2026 Story)
  useEffect(() => {
    if (!open) return;
    setViewMode('story');
    setSlide(0);
    setDirection(1);
    setProgress(0);
    setIsPaused(false);
    setExportMsg(null);
    setManualModelId(null);
    setEventsVersion((v) => v + 1);
    autoPlayedSlideRef.current = false;
  }, [open]);

  // Kinetic counter-roll on Slide 2 (index 1: Warm Off-White Kinetic Numbers)
  useEffect(() => {
    if (!open || viewMode !== 'story' || slide !== 1) return;
    let raf = 0;
    const started = performance.now();
    const target = wrappedStats2026.totalMinutes;
    const tick = (now: number) => {
      const t = Math.min(1, (now - started) / 1100);
      const eased = 1 - Math.pow(1 - t, 3);
      setAnimatedMinutes(Math.round(target * eased));
      if (t < 1) raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [open, slide, viewMode, wrappedStats2026.totalMinutes]);

  // Auto-play #1 Anthem preview when entering Slide 3 (index 2: Portrait Motion Vinyl) unless muted
  useEffect(() => {
    if (!open || viewMode !== 'story' || slide !== 2 || isMuted || !topTrackObject || !onPlayTrack) return;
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
  }, [goNext, goPrev, onClose, open, viewMode]);

  /** Download 9:16 HD Poster PNG matching the currently active visual model */
  const handleDownloadWrapped2026Poster = useCallback(async () => {
    setSharingMedia(true);
    setExportMsg('Menyimpan Poster ReFourX Wrapped 2026...');
    try {
      const canvas = renderWrapped2026PosterCard916({
        listenerName,
        stats: wrappedStats2026,
        modelId: activeModelId,
      });
      const ok = await downloadInsightsCardPng(canvas, `${listenerName}-wrapped-2026-${activeModelId}`);
      setExportMsg(ok ? 'Poster 9:16 Wrapped 2026 berhasil disimpan!' : 'Gagal menyimpan poster PNG.');
      window.setTimeout(() => setExportMsg(null), 3200);
    } catch {
      setExportMsg('Gagal merender poster Wrapped 2026.');
    } finally {
      setSharingMedia(false);
    }
  }, [activeModelId, listenerName, wrappedStats2026]);

  /** Share 9:16 HD Poster PNG via native share or fallback download */
  const handleShareWrapped2026Poster = useCallback(async () => {
    setSharingMedia(true);
    setExportMsg('Menyiapkan Poster Wrapped 2026 untuk Story...');
    try {
      const canvas = renderWrapped2026PosterCard916({
        listenerName,
        stats: wrappedStats2026,
        modelId: activeModelId,
      });
      const blob = await exportInsightsCardPngBlob(canvas);
      if (!blob) {
        setExportMsg('Gagal mengonversi poster ke PNG HD.');
        return;
      }
      const slug = listenerName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || 'refourx';
      const file = new File([blob], `refourx-wrapped-2026-${slug}.png`, { type: 'image/png' });
      const res = await shareMediaFileOnly(file, `${listenerName} — ReFourX Wrapped 2026`);
      setExportMsg(res.message);
      if (onShareToSocial) {
        onShareToSocial({
          title: `${listenerName} · ReFourX Wrapped 2026`,
          subtitle: `${wrappedStats2026.totalMinutes.toLocaleString('id-ID')} menit · ${wrappedStats2026.sonicPersona.badge}`,
          auraLabel: wrappedStats2026.moodProfile.title,
          topTrack: topTrackObject,
        });
      }
      window.setTimeout(() => setExportMsg(null), 3200);
    } catch {
      setExportMsg('Gagal membagikan poster Wrapped 2026.');
    } finally {
      setSharingMedia(false);
    }
  }, [activeModelId, listenerName, onShareToSocial, topTrackObject, wrappedStats2026]);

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

  const activeSlidePalette = getWrapped2026SlidePalette(slide, activeModelId, wrappedStats2026);
  const isLightStorySlide = viewMode === 'story' && activeSlidePalette.isLight;
  const activeModelMeta =
    WRAPPED_VISUAL_MODELS.find((m) => m.id === activeModelId) ?? WRAPPED_VISUAL_MODELS[0];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ReFourX Wrapped 2026 Editorial Story"
      className="fixed inset-0 z-[95] bg-[#040404]/95 backdrop-blur-2xl flex items-center justify-center p-2 sm:p-4 select-none"
    >
      {/* Full-Bleed 9:16 Editorial Story Frame */}
      <div
        className="relative w-full max-w-[430px] h-[92vh] max-h-[840px] rounded-[32px] overflow-hidden border border-white/15 shadow-[0_32px_120px_rgba(0,0,0,0.95)] flex flex-col transition-colors duration-500"
        style={{
          backgroundColor: viewMode === 'story' ? activeSlidePalette.bg : '#0B0F0C',
        }}
      >
        {/* Blurred Real Album Cover Backdrop (only for Insights & Weekly tabs) */}
        {viewMode !== 'story' && (
          <>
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
              className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/45 to-[#0B0F0C]/95 pointer-events-none"
            />
          </>
        )}

        {/* Top Controls + Mode Switcher */}
        <div
          className={
            viewMode === 'story'
              ? 'absolute inset-x-0 top-0 z-30 px-4 pt-3.5 pb-2 space-y-2.5 pointer-events-auto'
              : 'relative z-20 px-4 pt-4 pb-2 space-y-3 shrink-0'
          }
        >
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
                  className={`h-1.5 rounded-full overflow-hidden cursor-pointer ${
                    isLightStorySlide ? 'bg-[#0B0F0C]/20' : 'bg-white/25'
                  }`}
                >
                  <div
                    className={`h-full transition-[width] duration-75 ${
                      isLightStorySlide ? 'bg-[#0B0F0C]' : 'bg-[#C4F135]'
                    }`}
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
              className="inline-flex items-center p-1 rounded-xl bg-[#0B0F0C]/80 backdrop-blur-md border border-white/15"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'story'}
                onClick={() => {
                  triggerHaptic(5);
                  setViewMode('story');
                }}
                className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  viewMode === 'story'
                    ? 'bg-[#C4F135] text-[#0B0F0C]'
                    : 'text-white/75 hover:text-white'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Wrapped</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'insights'}
                onClick={() => {
                  triggerHaptic(5);
                  setViewMode('insights');
                }}
                className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  viewMode === 'insights'
                    ? 'bg-[#C4F135] text-[#0B0F0C]'
                    : 'text-white/75 hover:text-white'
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
                className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  viewMode === 'weekly'
                    ? 'bg-[#C4F135] text-[#0B0F0C]'
                    : 'text-white/75 hover:text-white'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Pekan Ini</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {viewMode === 'story' && (
                <>
                  <button
                    type="button"
                    onClick={cycleVisualModel}
                    aria-label={`Ganti gaya Wrapped (saat ini ${activeModelMeta.label})`}
                    title={`Ganti Model Visual (${activeModelMeta.label})`}
                    className="h-8 px-2.5 rounded-full bg-[#0B0F0C]/80 backdrop-blur-md border border-white/15 text-white/95 text-[10.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer hover:border-[#C4F135]/60 transition-colors"
                  >
                    <Palette className="w-3 h-3 text-[#C4F135]" />
                    <span className="hidden xs:inline sm:inline">{activeModelMeta.shortLabel}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsMuted((m) => !m)}
                    aria-label={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
                    className="w-8 h-8 rounded-full bg-[#0B0F0C]/75 backdrop-blur-md border border-white/15 text-white/90 flex items-center justify-center cursor-pointer"
                  >
                    {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsPaused((p) => !p)}
                    aria-label={isPaused ? 'Lanjutkan slide' : 'Jeda slide'}
                    className="w-8 h-8 rounded-full bg-[#0B0F0C]/75 backdrop-blur-md border border-white/15 text-white/90 flex items-center justify-center cursor-pointer"
                  >
                    {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup ReFourX Wrapped"
                className="w-8 h-8 rounded-full bg-[#0B0F0C]/75 backdrop-blur-md border border-white/15 text-white flex items-center justify-center cursor-pointer"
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
            <div className="px-5 py-3.5 border-t border-white/10 bg-[#0B0F0C]/90 shrink-0 space-y-2">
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
            <div className="px-5 pt-3 pb-4 border-t border-white/[0.08] bg-[#0B0F0C]/95 space-y-2 shrink-0">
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
        /* Full-Bleed 5-Slide Kinetic ReFourX Wrapped 2026 Stage */
        <div
          className="relative z-10 flex-1 min-h-0 overflow-hidden"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
            if (relX < 0.32) {
              goPrev();
            } else if (relX > 0.68) {
              goNext();
            }
          }}
        >
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={`wrapped-2026-slide-${slide}`}
              initial={{ opacity: 0, x: direction * 34, scale: 0.985 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: direction * -34, scale: 0.985 }}
              transition={{ type: 'spring', stiffness: 320, damping: 28 }}
              className="absolute inset-0 w-full h-full"
            >
              <Wrapped2026KineticDeck
                slide={slide}
                modelId={activeModelId}
                onSelectModel={(nextId) => setManualModelId(nextId)}
                listenerName={listenerName}
                stats={wrappedStats2026}
                animatedMinutes={animatedMinutes}
                onPlayTopTrack={
                  topTrackObject && onPlayTrack ? () => onPlayTrack(topTrackObject) : undefined
                }
                onDownloadPoster={() => {
                  void handleDownloadWrapped2026Poster();
                }}
                onSharePoster={() => {
                  void handleShareWrapped2026Poster();
                }}
                sharingMedia={sharingMedia}
                exportMsg={exportMsg}
              />
            </motion.div>
          </AnimatePresence>

          {/* Subtle Left / Right Slide Edge Navigation Buttons */}
          {slide > 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goPrev();
              }}
              aria-label="Slide sebelumnya"
              className="absolute left-2 top-1/2 -translate-y-1/2 z-30 w-8 h-8 rounded-full bg-[#0B0F0C]/55 hover:bg-[#0B0F0C]/80 border border-white/15 text-white flex items-center justify-center backdrop-blur-md transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
          {slide < TOTAL_SLIDES - 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goNext();
              }}
              aria-label="Slide berikutnya"
              className="absolute right-2 top-1/2 -translate-y-1/2 z-30 w-8 h-8 rounded-full bg-[#0B0F0C]/55 hover:bg-[#0B0F0C]/80 border border-white/15 text-white flex items-center justify-center backdrop-blur-md transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>
        )}
      </div>
    </div>
  );
};
