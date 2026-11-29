import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  ChevronDown,
  Download,
  ListMusic,
  Loader2,
  Mic2,
  Moon,
  MoreHorizontal,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AudioPlayerController } from '../hooks/useAudioPlayer';
import type { DownloadState, SleepTimerMinutes, Track } from '../types/music';
import { formatDuration } from '../utils/dataTracker';
import { analyzeTrackPsychology } from '../utils/musicPsychology';
import { SpectrumVisualizer } from './SpectrumVisualizer';
import { TrackArtwork } from './TrackArtwork';

interface DynamicIslandPlayerProps {
  player: AudioPlayerController;
  expanded: boolean;
  onSetExpanded: (open: boolean) => void;
  extraDataSaver: boolean;
  isOfflineSaved: boolean;
  downloadState?: DownloadState;
  onDownloadTrack: (track: Track) => void;
  onOpenQueue: () => void;
  onOpenEq: () => void;
  onOpenContextMenu: (track: Track) => void;
  onFindSimilarByPsychology: (track: Track) => void;
}

const SLEEP_CYCLE: SleepTimerMinutes[] = [null, 15, 30, 60];

export const DynamicIslandPlayer: React.FC<DynamicIslandPlayerProps> = ({
  player,
  expanded,
  onSetExpanded,
  extraDataSaver,
  isOfflineSaved,
  downloadState,
  onDownloadTrack,
  onOpenQueue,
  onOpenEq,
  onOpenContextMenu,
  onFindSimilarByPsychology,
}) => {
  const [mobilePanel, setMobilePanel] = useState<'player' | 'lyrics'>('player');
  const activeLyricRef = useRef<HTMLButtonElement | null>(null);

  const track = player.currentTrack;

  const psychProfile = useMemo(
    () => (track ? analyzeTrackPsychology(track) : null),
    [track]
  );

  const activeLyricIndex = useMemo(() => {
    const synced = player.lyrics?.synced;
    if (!synced || synced.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < synced.length; i++) {
      if (player.currentTime + 0.25 >= synced[i].time) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [player.currentTime, player.lyrics?.synced]);

  useEffect(() => {
    if (!expanded || activeLyricIndex < 0) return;
    activeLyricRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
  }, [activeLyricIndex, expanded]);

  if (!track) return null;

  const progressPct =
    player.duration > 0 ? Math.min(100, (player.currentTime / player.duration) * 100) : 0;

  const cycleSleepTimer = () => {
    const idx = SLEEP_CYCLE.indexOf(player.sleepTimerMinutes);
    player.setSleepTimer(SLEEP_CYCLE[(idx + 1) % SLEEP_CYCLE.length]);
  };

  const isLocalDeck = player.playbackOrigin === 'offline' || player.playbackOrigin === 'studio';
  const sourceStatusBadge = isLocalDeck ? 'OFFLINE DECK' : 'FULL STREAM';
  const expandedOriginLabel =
    player.playbackOrigin === 'offline'
      ? 'OFFLINE DECK · 0 KB KUOTA'
      : player.playbackOrigin === 'studio'
        ? 'OFFLINE DECK · STUDIO 0 KB'
        : `FULL STREAM · ${(player.providerLabel || 'GLOBAL AUDIO').toUpperCase()}`;

  const shouldMarquee = track.title.length > 22;

  return (
    <>
      {/* 1. COMPACT FLOATING DYNAMIC ISLAND PILL */}
      <AnimatePresence>
        {!expanded && (
          <motion.div
            key="dynamic-island-compact"
            initial={{ y: 40, opacity: 0, scale: 0.92 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 20, opacity: 0, scale: 0.94 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="fixed bottom-[82px] md:bottom-5 left-3 right-3 md:left-6 md:right-6 z-40 flex justify-center pointer-events-none"
          >
            <div
              onClick={() => onSetExpanded(true)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSetExpanded(true);
                }
              }}
              aria-label={`Buka pemutar penuh untuk ${track.title}`}
              style={{
                boxShadow: `0 18px 46px rgba(0,0,0,0.72), 0 0 0 1px rgba(255,255,255,0.08), 0 4px 28px rgba(${player.ambientColor}, 0.22)`,
              }}
              className="pointer-events-auto relative w-full max-w-[600px] rounded-full bg-[#13161E]/95 backdrop-blur-2xl px-2.5 py-2 flex items-center gap-3 overflow-hidden cursor-pointer hover:scale-[1.01] active:scale-[0.99] transition-transform"
            >
              <div
                aria-hidden="true"
                className="absolute inset-0 pointer-events-none opacity-22"
                style={{
                  background: `radial-gradient(circle at 12% 50%, rgba(${player.ambientColor}, 0.65), transparent 55%)`,
                }}
              />

              {/* Rotating Mini Album Art Disc */}
              <div
                className={`relative w-11 h-11 rounded-full overflow-hidden ring-2 ring-[#E5B980]/30 shrink-0 ${
                  player.isPlaying ? 'animate-takt-spin' : 'animate-takt-spin-paused'
                }`}
              >
                <TrackArtwork
                  track={track}
                  extraDataSaver={extraDataSaver}
                  isOfflineSaved={isOfflineSaved}
                  isActive
                  className="w-full h-full rounded-full"
                />
                <span
                  aria-hidden="true"
                  className="absolute inset-0 m-auto w-2.5 h-2.5 rounded-full bg-[#0A0C10] border border-white/25"
                />
              </div>

              {/* Marquee Title + Artist + Audio Source Status Indicator */}
              <div className="relative min-w-0 flex-1 overflow-hidden">
                <div className="overflow-hidden whitespace-nowrap">
                  <p
                    className={`text-sm font-semibold tracking-tight text-[#F1F5F9] ${
                      shouldMarquee ? 'animate-takt-marquee' : 'truncate'
                    }`}
                  >
                    {track.title}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-[#94A3B8] truncate">
                  <span className="truncate">{track.artist}</span>
                  <span aria-hidden="true" className="text-white/20">
                    ·
                  </span>
                  <span
                    className={`font-mono text-[9.5px] font-semibold tracking-wider shrink-0 ${
                      isLocalDeck ? 'text-[#E5B980]' : 'text-[#94A3B8]'
                    }`}
                  >
                    {sourceStatusBadge}
                  </span>
                </div>
              </div>

              {/* Animated Mini Waveform Equalizer */}
              <div
                aria-hidden="true"
                className="hidden sm:flex items-end gap-[2.5px] h-4 px-1 shrink-0"
              >
                <span
                  className={`w-[2.5px] h-full rounded-full bg-[#E5B980] origin-bottom ${
                    player.isPlaying ? 'takt-wave-1' : 'scale-y-[0.28]'
                  }`}
                />
                <span
                  className={`w-[2.5px] h-full rounded-full bg-[#F0CCA0] origin-bottom ${
                    player.isPlaying ? 'takt-wave-2' : 'scale-y-[0.45]'
                  }`}
                />
                <span
                  className={`w-[2.5px] h-full rounded-full bg-[#E5B980] origin-bottom ${
                    player.isPlaying ? 'takt-wave-3' : 'scale-y-[0.25]'
                  }`}
                />
                <span
                  className={`w-[2.5px] h-full rounded-full bg-[#94A3B8] origin-bottom ${
                    player.isPlaying ? 'takt-wave-4' : 'scale-y-[0.35]'
                  }`}
                />
              </div>

              {/* Quick Transport Buttons */}
              <div
                className="relative flex items-center gap-1 shrink-0"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => onFindSimilarByPsychology(track)}
                  title="Cari lagu serupa berdasarkan profil psikologi musik"
                  aria-label="Cari lagu serupa"
                  className="hidden sm:flex w-9 h-9 rounded-full bg-white/[0.05] hover:bg-[#E5B980]/15 text-[#94A3B8] hover:text-[#E5B980] items-center justify-center transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={player.togglePlayPause}
                  aria-label={player.isPlaying ? 'Jeda' : 'Putar'}
                  className="w-10 h-10 rounded-full bg-[#E5B980] hover:bg-[#F0CCA0] text-[#0A0C10] hover:scale-105 active:scale-95 transition-all flex items-center justify-center cursor-pointer"
                >
                  {player.isLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : player.isPlaying ? (
                    <Pause className="w-4 h-4 fill-[#0A0C10]" />
                  ) : (
                    <Play className="w-4 h-4 fill-[#0A0C10] ml-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={player.nextTrack}
                  aria-label="Lagu berikutnya"
                  className="w-10 h-10 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[#F1F5F9] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
              </div>

              {/* Curved Bottom Hairline Progress */}
              <div className="absolute bottom-0 left-6 right-6 h-[2px] bg-white/[0.08] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#E5B980] transition-[width] duration-150 ease-linear"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 2. EXPANDED DYNAMIC ISLAND / FULL-SCREEN NOW PLAYING */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            key="dynamic-island-expanded"
            initial={{ opacity: 0, y: 60, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 50, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 320, damping: 30 }}
            className="fixed inset-0 z-50 bg-[#0A0C10] flex flex-col overflow-hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Pemutar Layar Penuh Now Playing"
          >
            {/* Dynamic Ambient Cover Aura */}
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none transition-all duration-700"
              style={{
                background: `radial-gradient(circle at 26% 18%, rgba(${player.ambientColor}, 0.34) 0%, rgba(${player.ambientColor}, 0.1) 40%, rgba(10, 12, 16, 0.97) 78%)`,
              }}
            />

            {/* Top Bar with Explicit Source Indicator (FULL STREAM / OFFLINE DECK) */}
            <div className="relative z-10 px-4 sm:px-8 pt-4 pb-2 flex items-center justify-between gap-4">
              <button
                type="button"
                onClick={() => onSetExpanded(false)}
                aria-label="Perkecil ke Dynamic Island"
                className="min-w-[44px] min-h-[44px] rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-[#F1F5F9] transition-colors cursor-pointer"
              >
                <ChevronDown className="w-5 h-5" />
              </button>

              <div className="text-center min-w-0">
                <p className="font-mono text-[10px] tracking-[0.18em] text-[#E5B980] font-semibold truncate">
                  {expandedOriginLabel}
                </p>
                <p className="text-xs text-[#94A3B8] truncate mt-0.5">
                  {psychProfile
                    ? `${psychProfile.quadrantLabel} · ~${psychProfile.estimatedBpm} BPM`
                    : track.album || track.genre}
                </p>
              </div>

              <button
                type="button"
                onClick={() => onOpenContextMenu(track)}
                aria-label="Opsi lagu & tambah playlist"
                className="min-w-[44px] min-h-[44px] rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-[#F1F5F9] transition-colors cursor-pointer"
              >
                <MoreHorizontal className="w-5 h-5" />
              </button>
            </div>

            {/* Mobile Segmented Switch: Pemutar | Lirik */}
            <div className="relative z-10 lg:hidden px-6 pt-1 pb-2 flex justify-center">
              <div className="inline-flex p-1 rounded-full bg-[#13161E] border border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setMobilePanel('player')}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                    mobilePanel === 'player'
                      ? 'bg-[#E5B980] text-[#0A0C10]'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  Pemutar
                </button>
                <button
                  type="button"
                  onClick={() => setMobilePanel('lyrics')}
                  className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                    mobilePanel === 'lyrics'
                      ? 'bg-[#E5B980] text-[#0A0C10]'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  <Mic2 className="w-3.5 h-3.5" />
                  <span>Lirik</span>
                </button>
              </div>
            </div>

            {/* Main Split Body */}
            <div className="relative z-10 flex-1 overflow-y-auto px-5 sm:px-8 py-4 lg:py-6">
              <div className="max-w-6xl mx-auto h-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
                {/* LEFT COLUMN: Cover Art + Controls */}
                <div
                  className={`lg:col-span-6 flex flex-col justify-center space-y-5 max-w-md mx-auto w-full ${
                    mobilePanel === 'lyrics' ? 'hidden lg:flex' : 'flex'
                  }`}
                >
                  <div className="relative w-full aspect-square max-w-[320px] sm:max-w-[360px] mx-auto">
                    <div
                      aria-hidden="true"
                      className="absolute -inset-4 rounded-3xl blur-3xl opacity-40 transition-colors duration-700"
                      style={{ backgroundColor: `rgb(${player.ambientColor})` }}
                    />
                    <TrackArtwork
                      track={track}
                      extraDataSaver={extraDataSaver}
                      isOfflineSaved={isOfflineSaved}
                      isActive
                      preferHd
                      size="lg"
                      className="relative w-full h-full rounded-2xl shadow-2xl border border-white/[0.1]"
                    />
                  </div>

                  {/* Title, Artist & Offline Action */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#F1F5F9] truncate">
                        {track.title}
                      </h2>
                      <p className="text-sm sm:text-base text-[#94A3B8] truncate mt-0.5">
                        {track.artist}
                      </p>
                    </div>
                    {isOfflineSaved ? (
                      <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#E5B980]/15 border border-[#E5B980]/40 font-mono text-[10px] font-semibold text-[#E5B980]">
                        <Check className="w-3 h-3" />
                        OFFLINE DECK
                      </span>
                    ) : downloadState?.status === 'downloading' ? (
                      <span className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.08] font-mono text-[11px] tabular-nums text-[#F1F5F9]">
                        <Loader2 className="w-3 h-3 animate-spin text-[#E5B980]" />
                        {downloadState.progress}%
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onDownloadTrack(track)}
                        className="shrink-0 min-h-[38px] px-3.5 rounded-full bg-white/[0.06] hover:bg-[#E5B980] hover:text-[#0A0C10] border border-white/[0.08] text-xs font-semibold text-[#F1F5F9] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Simpan Offline</span>
                      </button>
                    )}
                  </div>

                  {/* Seek Bar */}
                  <div className="space-y-1.5">
                    <input
                      type="range"
                      min={0}
                      max={player.duration || 100}
                      step={0.5}
                      value={Math.min(player.currentTime, player.duration || 100)}
                      onChange={(e) => player.seekTo(parseFloat(e.target.value))}
                      aria-label="Geser waktu lagu"
                      className="takt-range w-full"
                    />
                    <div className="flex items-center justify-between font-mono text-[11px] tabular-nums text-[#94A3B8]">
                      <span>{formatDuration(player.currentTime)}</span>
                      <span>
                        -{formatDuration(Math.max(0, (player.duration || 0) - player.currentTime))}
                      </span>
                    </div>
                  </div>

                  {/* Primary Transport Controls */}
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={player.toggleShuffle}
                      aria-label="Mode acak"
                      aria-pressed={player.shuffle}
                      className={`min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                        player.shuffle
                          ? 'text-[#E5B980] bg-[#E5B980]/15'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                      }`}
                    >
                      <Shuffle className="w-5 h-5" />
                    </button>

                    <button
                      type="button"
                      onClick={player.prevTrack}
                      aria-label="Trek sebelumnya"
                      className="min-w-[48px] min-h-[48px] rounded-full text-[#F1F5F9] hover:bg-white/[0.08] flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <SkipBack className="w-6 h-6 fill-[#F1F5F9]" />
                    </button>

                    <button
                      type="button"
                      onClick={player.togglePlayPause}
                      aria-label={player.isPlaying ? 'Jeda' : 'Putar'}
                      className="w-16 h-16 rounded-full bg-[#E5B980] hover:bg-[#F0CCA0] text-[#0A0C10] hover:scale-105 active:scale-95 transition-all flex items-center justify-center shadow-[0_10px_28px_rgba(229,185,128,0.3)] cursor-pointer"
                    >
                      {player.isLoading ? (
                        <Loader2 className="w-7 h-7 animate-spin" />
                      ) : player.isPlaying ? (
                        <Pause className="w-7 h-7 fill-[#0A0C10]" />
                      ) : (
                        <Play className="w-7 h-7 fill-[#0A0C10] ml-1" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={player.nextTrack}
                      aria-label="Trek berikutnya"
                      className="min-w-[48px] min-h-[48px] rounded-full text-[#F1F5F9] hover:bg-white/[0.08] flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <SkipForward className="w-6 h-6 fill-[#F1F5F9]" />
                    </button>

                    <button
                      type="button"
                      onClick={player.cycleRepeat}
                      aria-label={`Ulang: ${player.repeat}`}
                      className={`min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                        player.repeat !== 'off'
                          ? 'text-[#E5B980] bg-[#E5B980]/15'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                      }`}
                    >
                      {player.repeat === 'one' ? (
                        <Repeat1 className="w-5 h-5" />
                      ) : (
                        <Repeat className="w-5 h-5" />
                      )}
                    </button>
                  </div>

                  {/* Volume Slider */}
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => player.setVolume(player.volume > 0 ? 0 : 0.9)}
                      aria-label={player.volume > 0 ? 'Bisukan' : 'Aktifkan suara'}
                      className="text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
                    >
                      {player.volume === 0 ? (
                        <VolumeX className="w-4 h-4 text-[#E5B980]" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={player.volume}
                      onChange={(e) => player.setVolume(parseFloat(e.target.value))}
                      aria-label="Volume"
                      className="takt-range flex-1"
                    />
                  </div>

                  {/* Utility Action Bar: Serupa (Psikologi Musik), Sleep Timer, Equalizer 5-Band, Queue */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        onSetExpanded(false);
                        onFindSimilarByPsychology(track);
                      }}
                      title="Cari lagu global serupa berdasarkan profil Circumplex lagu ini"
                      className="min-h-[42px] px-3 rounded-xl border border-[#E5B980]/35 bg-[#E5B980]/12 hover:bg-[#E5B980]/20 text-xs font-semibold text-[#E5B980] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>Serupa</span>
                    </button>

                    <button
                      type="button"
                      onClick={cycleSleepTimer}
                      className={`min-h-[42px] px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        player.sleepRemainingSec !== null
                          ? 'border-[#E5B980]/60 bg-[#E5B980]/15 text-[#E5B980]'
                          : 'border-white/[0.06] bg-[#13161E] text-[#F1F5F9] hover:border-white/[0.15]'
                      }`}
                    >
                      <Moon className="w-3.5 h-3.5 shrink-0" />
                      <span className="font-mono text-[11px] tabular-nums">
                        {player.sleepRemainingSec !== null
                          ? formatDuration(player.sleepRemainingSec)
                          : 'Sleep'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={onOpenEq}
                      className={`min-h-[42px] px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        player.eqEnabled
                          ? 'border-[#E5B980]/45 bg-[#E5B980]/12 text-[#F1F5F9]'
                          : 'border-white/[0.06] bg-[#13161E] text-[#F1F5F9] hover:border-white/[0.15]'
                      }`}
                    >
                      <Sliders className="w-3.5 h-3.5 text-[#E5B980] shrink-0" />
                      <span>EQ 5-Band</span>
                    </button>

                    <button
                      type="button"
                      onClick={onOpenQueue}
                      className="min-h-[42px] px-3 rounded-xl border border-white/[0.06] bg-[#13161E] hover:border-white/[0.15] text-xs font-medium text-[#F1F5F9] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <ListMusic className="w-3.5 h-3.5 text-[#94A3B8] shrink-0" />
                      <span>Antrean</span>
                    </button>
                  </div>
                </div>

                {/* RIGHT COLUMN: Synchronized LRCLIB Lyrics + 60 FPS Live Spectrum */}
                <div
                  className={`lg:col-span-6 flex flex-col h-full max-h-[72vh] rounded-3xl bg-[#13161E]/75 border border-white/[0.06] backdrop-blur-xl overflow-hidden ${
                    mobilePanel === 'player' ? 'hidden lg:flex' : 'flex'
                  }`}
                >
                  <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Mic2 className="w-4 h-4 text-[#E5B980]" />
                      <span className="text-xs font-bold tracking-wide text-[#F1F5F9]">
                        LIRIK TERSINKRONISASI
                      </span>
                    </div>
                    <span className="font-mono text-[10px] text-[#94A3B8]">
                      {player.lyrics?.fromOffline
                        ? 'OFFLINE CACHE'
                        : player.lyrics?.synced?.length
                          ? 'LRCLIB SYNC'
                          : 'LRCLIB'}
                    </span>
                  </div>

                  <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-6 space-y-4">
                    {player.lyricsLoading ? (
                      <div className="h-full flex flex-col items-center justify-center text-center gap-3 py-12">
                        <Loader2 className="w-6 h-6 animate-spin text-[#E5B980]" />
                        <p className="text-xs text-[#94A3B8]">Mengambil lirik dari LRCLIB...</p>
                      </div>
                    ) : player.lyrics?.synced && player.lyrics.synced.length > 0 ? (
                      player.lyrics.synced.map((line, idx) => {
                        const isActive = idx === activeLyricIndex;
                        const isPast = idx < activeLyricIndex;
                        return (
                          <button
                            key={`${line.time}-${idx}`}
                            ref={isActive ? activeLyricRef : null}
                            type="button"
                            onClick={() => player.seekTo(line.time)}
                            className={`block w-full text-left transition-all duration-300 cursor-pointer ${
                              isActive
                                ? 'text-xl sm:text-2xl font-bold text-[#E5B980] scale-[1.01] origin-left'
                                : isPast
                                  ? 'text-base sm:text-lg font-semibold text-white/30 hover:text-white/65'
                                  : 'text-base sm:text-lg font-semibold text-white/55 hover:text-white/85'
                            }`}
                          >
                            {line.text}
                          </button>
                        );
                      })
                    ) : player.lyrics?.plain ? (
                      <div className="whitespace-pre-line text-base sm:text-lg leading-relaxed font-medium text-[#F1F5F9]/80">
                        {player.lyrics.plain}
                      </div>
                    ) : (
                      <div className="h-full flex flex-col items-center justify-center text-center py-12 px-4">
                        <p className="text-sm font-semibold text-[#F1F5F9]">
                          {player.lyrics?.instrumental
                            ? 'Trek Instrumental'
                            : 'Lirik belum tersedia untuk trek ini'}
                        </p>
                        <p className="mt-1.5 text-xs text-[#94A3B8] max-w-xs">
                          Nikmati audio penuh dengan Equalizer 5-Band &amp; Spectrum Analyzer di
                          bawah ini.
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="p-4 border-t border-white/[0.06] bg-[#0A0C10]/45">
                    <SpectrumVisualizer
                      getAnalyserNode={player.getAnalyserNode}
                      isPlaying={player.isPlaying}
                      dspMode={player.dspMode}
                      eqGains={player.eqGains}
                      eqEnabled={player.eqEnabled}
                      height={64}
                      barCount={36}
                    />
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
