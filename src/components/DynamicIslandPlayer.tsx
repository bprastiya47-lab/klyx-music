import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  ListMusic,
  Loader2,
  Mic2,
  Moon,
  MoreHorizontal,
  Pause,
  Play,
  Radio,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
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

/**
 * Generates a deterministic acoustic waveform profile per track for the tactile scrubber.
 */
function buildWaveformBars(seed: string, count = 64): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < count; i++) {
    h = (Math.imul(h ^ (i * 374761393), 668265263) >>> 0);
    const base = 0.24 + ((h % 1000) / 1000) * 0.62;
    const envelope = Math.sin((i / (count - 1)) * Math.PI);
    const shaped = Math.min(1, Math.max(0.16, base * (0.45 + envelope * 0.65)));
    bars.push(shaped);
  }
  return bars;
}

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
  const waveformRef = useRef<HTMLDivElement | null>(null);

  const track = player.currentTrack;

  const psychProfile = useMemo(
    () => (track ? analyzeTrackPsychology(track) : null),
    [track]
  );

  const waveformBars = useMemo(
    () => (track ? buildWaveformBars(track.id, 64) : []),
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

  const handleWaveformSeek = (clientX: number) => {
    if (!waveformRef.current || player.duration <= 0) return;
    const rect = waveformRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    player.seekTo(ratio * player.duration);
  };

  const isLocalDeck = player.playbackOrigin === 'offline' || player.playbackOrigin === 'studio';
  const sourceLabel =
    player.playbackOrigin === 'offline'
      ? 'Offline Deck · 0 KB'
      : player.playbackOrigin === 'studio'
        ? 'Studio Master · 0 KB'
        : player.providerLabel || 'Global Audio Stream';

  return (
    <>
      {/* 1. COMPACT PRECISION TRANSPORT CONSOLE (Docked Bottom) */}
      <AnimatePresence>
        {!expanded && (
          <motion.div
            key="takt-transport-console"
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 16, opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="fixed left-0 right-0 md:left-[236px] bottom-[56px] md:bottom-0 z-40 bg-[#141417] border-t border-white/[0.08]"
          >
            {/* Razor-thin top progress line (interactive on desktop) */}
            <div
              onClick={(e) => {
                if (player.duration <= 0) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                player.seekTo(ratio * player.duration);
              }}
              className="relative h-[3px] w-full bg-white/[0.07] cursor-pointer group"
              role="presentation"
            >
              <div
                className="h-full bg-[#FF4D2D] transition-[width] duration-150 ease-linear"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="h-[64px] md:h-[76px] px-3 sm:px-6 flex items-center justify-between gap-3 md:gap-6">
              {/* Left: Precision Framed Artwork + Track Title/Artist */}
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
                aria-label={`Buka dek pemutar penuh untuk ${track.title}`}
                className="flex items-center gap-3 min-w-0 flex-1 md:flex-initial md:w-[30%] cursor-pointer group"
              >
                <div className="relative w-11 h-11 md:w-12 md:h-12 rounded-[3px] overflow-hidden border border-white/[0.1] bg-[#09090B] shrink-0">
                  <TrackArtwork
                    track={track}
                    extraDataSaver={extraDataSaver}
                    isOfflineSaved={isOfflineSaved}
                    isActive
                    className="w-full h-full rounded-none"
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-[13px] md:text-sm font-semibold text-[#F4F3EF] truncate group-hover:text-[#FF4D2D] transition-colors">
                    {track.title}
                  </p>
                  <div className="flex items-center gap-1.5 text-[11px] text-[#8E8D8A] truncate mt-0.5">
                    <span className="truncate">{track.artist}</span>
                    <span aria-hidden="true" className="hidden sm:inline text-white/20">
                      ·
                    </span>
                    <span
                      className={`hidden sm:inline font-mono text-[10px] shrink-0 ${
                        isLocalDeck ? 'text-[#FF4D2D]' : 'text-[#8E8D8A]'
                      }`}
                    >
                      {isLocalDeck ? 'Offline' : 'Stream'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Center: Desktop Full Transport + Timecode */}
              <div className="hidden md:flex flex-col items-center justify-center flex-1 max-w-[440px]">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={player.toggleShuffle}
                    aria-label="Mode acak"
                    aria-pressed={player.shuffle}
                    className={`w-9 h-9 rounded-[4px] flex items-center justify-center transition-colors cursor-pointer ${
                      player.shuffle
                        ? 'text-[#FF4D2D]'
                        : 'text-[#8E8D8A] hover:text-[#F4F3EF]'
                    }`}
                  >
                    <Shuffle className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={player.prevTrack}
                    aria-label="Trek sebelumnya"
                    className="w-9 h-9 rounded-[4px] text-[#F4F3EF] hover:bg-white/[0.06] flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <SkipBack className="w-4 h-4 fill-current" />
                  </button>

                  <button
                    type="button"
                    onClick={player.togglePlayPause}
                    aria-label={player.isPlaying ? 'Jeda' : 'Putar'}
                    className="w-11 h-11 rounded-full bg-[#FF4D2D] hover:bg-[#FF6245] text-[#0D0D0F] active:scale-95 transition-all flex items-center justify-center cursor-pointer"
                  >
                    {player.isLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : player.isPlaying ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={player.nextTrack}
                    aria-label="Trek berikutnya"
                    className="w-9 h-9 rounded-[4px] text-[#F4F3EF] hover:bg-white/[0.06] flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <SkipForward className="w-4 h-4 fill-current" />
                  </button>

                  <button
                    type="button"
                    onClick={player.cycleRepeat}
                    aria-label={`Ulang: ${player.repeat}`}
                    className={`w-9 h-9 rounded-[4px] flex items-center justify-center transition-colors cursor-pointer ${
                      player.repeat !== 'off'
                        ? 'text-[#FF4D2D]'
                        : 'text-[#8E8D8A] hover:text-[#F4F3EF]'
                    }`}
                  >
                    {player.repeat === 'one' ? (
                      <Repeat1 className="w-4 h-4" />
                    ) : (
                      <Repeat className="w-4 h-4" />
                    )}
                  </button>
                </div>

                <div className="flex items-center gap-2 font-mono text-[10px] tabular-nums text-[#8E8D8A] mt-0.5">
                  <span className="text-[#F4F3EF]">{formatDuration(player.currentTime)}</span>
                  <span aria-hidden="true">/</span>
                  <span>{formatDuration(player.duration)}</span>
                </div>
              </div>

              {/* Right: Mobile Quick Controls / Desktop Utility & Volume */}
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 md:w-[30%] md:justify-end">
                {/* Mobile Play & Next */}
                <div className="flex md:hidden items-center gap-1">
                  <button
                    type="button"
                    onClick={player.togglePlayPause}
                    aria-label={player.isPlaying ? 'Jeda' : 'Putar'}
                    className="w-11 h-11 rounded-full bg-[#FF4D2D] text-[#0D0D0F] active:scale-95 transition-transform flex items-center justify-center cursor-pointer"
                  >
                    {player.isLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : player.isPlaying ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={player.nextTrack}
                    aria-label="Lagu berikutnya"
                    className="w-11 h-11 rounded-[4px] text-[#F4F3EF] hover:bg-white/[0.06] flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <SkipForward className="w-4 h-4" />
                  </button>
                </div>

                {/* Desktop Volume + EQ + Queue + Expand */}
                <div className="hidden md:flex items-center gap-2.5">
                  <div className="hidden xl:flex items-center gap-2 w-28">
                    <button
                      type="button"
                      onClick={() => player.setVolume(player.volume > 0 ? 0 : 0.9)}
                      aria-label={player.volume > 0 ? 'Bisukan' : 'Aktifkan suara'}
                      className="text-[#8E8D8A] hover:text-[#F4F3EF] cursor-pointer"
                    >
                      {player.volume === 0 ? (
                        <VolumeX className="w-4 h-4 text-[#FF4D2D]" />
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
                      className="takt-range w-full"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={onOpenEq}
                    title="Equalizer 5-Band"
                    aria-label="Buka Equalizer 5-Band"
                    className={`h-9 px-2.5 rounded-[4px] border text-[11px] font-mono inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      player.eqEnabled
                        ? 'border-[#FF4D2D]/40 text-[#F4F3EF] bg-[#FF4D2D]/10'
                        : 'border-white/[0.07] text-[#8E8D8A] hover:text-[#F4F3EF]'
                    }`}
                  >
                    <Sliders className="w-3.5 h-3.5 text-[#FF4D2D]" />
                    <span>EQ</span>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenQueue}
                    title="Antrean putar"
                    aria-label="Buka antrean putar"
                    className="w-9 h-9 rounded-[4px] border border-white/[0.07] text-[#8E8D8A] hover:text-[#F4F3EF] hover:border-white/[0.16] flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ListMusic className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onSetExpanded(true)}
                    title="Buka Now Playing penuh & lirik"
                    aria-label="Perluas dek pemutar penuh"
                    className="w-9 h-9 rounded-[4px] border border-white/[0.07] text-[#F4F3EF] hover:border-[#FF4D2D]/50 hover:text-[#FF4D2D] flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronUp className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 2. EXPANDED FULL-SCREEN STUDIO NOW PLAYING DECK */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            key="takt-studio-deck-expanded"
            initial={{ opacity: 0, y: 28 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-0 z-50 bg-[#0D0D0F] flex flex-col overflow-hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Dek Pemutar Studio Now Playing"
          >
            {/* Top Instrument Header */}
            <div className="px-4 sm:px-8 h-16 border-b border-white/[0.07] flex items-center justify-between gap-4 shrink-0">
              <button
                type="button"
                onClick={() => onSetExpanded(false)}
                aria-label="Tutup layar penuh"
                className="min-w-[44px] min-h-[44px] rounded-[4px] border border-white/[0.07] hover:border-white/[0.18] flex items-center justify-center text-[#F4F3EF] transition-colors cursor-pointer"
              >
                <ChevronDown className="w-5 h-5" />
              </button>

              <div className="text-center min-w-0">
                <p className="font-mono text-[11px] tabular-nums text-[#F4F3EF] truncate">
                  {sourceLabel}
                </p>
                <p className="text-xs text-[#8E8D8A] truncate mt-0.5">
                  {psychProfile
                    ? `${psychProfile.quadrantLabel} · ${psychProfile.estimatedBpm} BPM`
                    : track.album || track.genre}
                </p>
              </div>

              <button
                type="button"
                onClick={() => onOpenContextMenu(track)}
                aria-label="Opsi lagu dan playlist"
                className="min-w-[44px] min-h-[44px] rounded-[4px] border border-white/[0.07] hover:border-white/[0.18] flex items-center justify-center text-[#F4F3EF] transition-colors cursor-pointer"
              >
                <MoreHorizontal className="w-5 h-5" />
              </button>
            </div>

            {/* Mobile Segmented Switch: Dek | Lirik */}
            <div className="lg:hidden px-4 py-2.5 border-b border-white/[0.07] flex justify-center shrink-0">
              <div className="inline-flex bg-[#141417] border border-white/[0.07] p-0.5 rounded-[4px]">
                <button
                  type="button"
                  onClick={() => setMobilePanel('player')}
                  className={`px-5 py-1.5 rounded-[3px] text-xs font-medium transition-colors cursor-pointer ${
                    mobilePanel === 'player'
                      ? 'bg-[#F4F3EF] text-[#0D0D0F]'
                      : 'text-[#8E8D8A] hover:text-[#F4F3EF]'
                  }`}
                >
                  Dek Audio
                </button>
                <button
                  type="button"
                  onClick={() => setMobilePanel('lyrics')}
                  className={`inline-flex items-center gap-1.5 px-5 py-1.5 rounded-[3px] text-xs font-medium transition-colors cursor-pointer ${
                    mobilePanel === 'lyrics'
                      ? 'bg-[#F4F3EF] text-[#0D0D0F]'
                      : 'text-[#8E8D8A] hover:text-[#F4F3EF]'
                  }`}
                >
                  <Mic2 className="w-3.5 h-3.5" />
                  <span>Lirik</span>
                </button>
              </div>
            </div>

            {/* Main Studio Split Canvas */}
            <div className="flex-1 overflow-y-auto px-5 sm:px-8 lg:px-12 py-6 lg:py-8">
              <div className="max-w-[1200px] mx-auto h-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-center">
                {/* LEFT COLUMN: Precision Framed Cover + Tactile Transport Deck */}
                <div
                  className={`lg:col-span-5 flex flex-col justify-center space-y-6 max-w-md mx-auto w-full ${
                    mobilePanel === 'lyrics' ? 'hidden lg:flex' : 'flex'
                  }`}
                >
                  {/* Precision Recessed Sleeve Frame */}
                  <div className="w-full max-w-[330px] sm:max-w-[360px] mx-auto bg-[#141417] p-2.5 border border-white/[0.08] rounded-[4px]">
                    <div className="aspect-square w-full overflow-hidden rounded-[2px] bg-[#09090B]">
                      <TrackArtwork
                        track={track}
                        extraDataSaver={extraDataSaver}
                        isOfflineSaved={isOfflineSaved}
                        isActive
                        preferHd
                        size="lg"
                        className="w-full h-full rounded-none"
                      />
                    </div>
                  </div>

                  {/* Editorial Track Heading & Offline Action */}
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#F4F3EF] leading-[1.1] line-clamp-2">
                        {track.title}
                      </h2>
                      <p className="text-sm text-[#8E8D8A] truncate mt-1.5">
                        {track.artist}
                      </p>
                    </div>

                    <div className="shrink-0 pt-1">
                      {isOfflineSaved ? (
                        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#FF4D2D]">
                          <Check className="w-3.5 h-3.5" />
                          <span>Offline</span>
                        </span>
                      ) : downloadState?.status === 'downloading' ? (
                        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-[#F4F3EF]">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF4D2D]" />
                          <span>{downloadState.progress}%</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onDownloadTrack(track)}
                          className="min-h-[38px] px-3 rounded-[4px] border border-white/[0.1] bg-[#141417] hover:border-[#FF4D2D] text-xs font-medium text-[#F4F3EF] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5 text-[#FF4D2D]" />
                          <span>Simpan</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* High-Precision Interactive Waveform Scrubber */}
                  <div className="space-y-2">
                    <div
                      ref={waveformRef}
                      onClick={(e) => handleWaveformSeek(e.clientX)}
                      className="relative h-12 w-full flex items-center gap-[2px] cursor-pointer select-none"
                      role="presentation"
                    >
                      {waveformBars.map((amp, i) => {
                        const barPosPct = ((i + 0.5) / waveformBars.length) * 100;
                        const isPlayed = barPosPct <= progressPct;
                        return (
                          <span
                            key={i}
                            className="flex-1 rounded-[1px] transition-colors duration-100"
                            style={{
                              height: `${Math.round(amp * 100)}%`,
                              backgroundColor: isPlayed
                                ? '#FF4D2D'
                                : 'rgba(244, 243, 239, 0.16)',
                            }}
                          />
                        );
                      })}
                      {/* Accessible Range Overlay for Dragging & Keyboard Seeking */}
                      <input
                        type="range"
                        min={0}
                        max={player.duration || 100}
                        step={0.5}
                        value={Math.min(player.currentTime, player.duration || 100)}
                        onChange={(e) => player.seekTo(parseFloat(e.target.value))}
                        aria-label="Geser posisi waktu lagu"
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      />
                    </div>

                    <div className="flex items-center justify-between font-mono text-[11px] tabular-nums text-[#8E8D8A]">
                      <span className="text-[#F4F3EF]">{formatDuration(player.currentTime)}</span>
                      <span>
                        -{formatDuration(Math.max(0, (player.duration || 0) - player.currentTime))}
                      </span>
                    </div>
                  </div>

                  {/* Large Tactile Machined Transport Controls */}
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={player.toggleShuffle}
                      aria-label="Mode acak"
                      aria-pressed={player.shuffle}
                      className={`min-w-[44px] min-h-[44px] rounded-[4px] flex items-center justify-center transition-colors cursor-pointer ${
                        player.shuffle
                          ? 'text-[#FF4D2D] bg-[#FF4D2D]/10'
                          : 'text-[#8E8D8A] hover:text-[#F4F3EF]'
                      }`}
                    >
                      <Shuffle className="w-5 h-5" />
                    </button>

                    <button
                      type="button"
                      onClick={player.prevTrack}
                      aria-label="Trek sebelumnya"
                      className="min-w-[50px] min-h-[50px] rounded-[4px] bg-[#141417] border border-white/[0.07] hover:border-white/[0.18] text-[#F4F3EF] active:scale-95 flex items-center justify-center transition-all cursor-pointer"
                    >
                      <SkipBack className="w-5 h-5 fill-current" />
                    </button>

                    <button
                      type="button"
                      onClick={player.togglePlayPause}
                      aria-label={player.isPlaying ? 'Jeda' : 'Putar'}
                      className="w-16 h-16 rounded-full bg-[#FF4D2D] hover:bg-[#FF6245] text-[#0D0D0F] active:scale-[0.95] transition-all flex items-center justify-center cursor-pointer"
                    >
                      {player.isLoading ? (
                        <Loader2 className="w-7 h-7 animate-spin" />
                      ) : player.isPlaying ? (
                        <Pause className="w-7 h-7 fill-current" />
                      ) : (
                        <Play className="w-7 h-7 fill-current ml-1" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={player.nextTrack}
                      aria-label="Trek berikutnya"
                      className="min-w-[50px] min-h-[50px] rounded-[4px] bg-[#141417] border border-white/[0.07] hover:border-white/[0.18] text-[#F4F3EF] active:scale-95 flex items-center justify-center transition-all cursor-pointer"
                    >
                      <SkipForward className="w-5 h-5 fill-current" />
                    </button>

                    <button
                      type="button"
                      onClick={player.cycleRepeat}
                      aria-label={`Ulang: ${player.repeat}`}
                      className={`min-w-[44px] min-h-[44px] rounded-[4px] flex items-center justify-center transition-colors cursor-pointer ${
                        player.repeat !== 'off'
                          ? 'text-[#FF4D2D] bg-[#FF4D2D]/10'
                          : 'text-[#8E8D8A] hover:text-[#F4F3EF]'
                      }`}
                    >
                      {player.repeat === 'one' ? (
                        <Repeat1 className="w-5 h-5" />
                      ) : (
                        <Repeat className="w-5 h-5" />
                      )}
                    </button>
                  </div>

                  {/* Linear Volume Attenuator */}
                  <div className="flex items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => player.setVolume(player.volume > 0 ? 0 : 0.9)}
                      aria-label={player.volume > 0 ? 'Bisukan' : 'Aktifkan suara'}
                      className="text-[#8E8D8A] hover:text-[#F4F3EF] cursor-pointer"
                    >
                      {player.volume === 0 ? (
                        <VolumeX className="w-4 h-4 text-[#FF4D2D]" />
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
                    <span className="font-mono text-[10px] tabular-nums text-[#8E8D8A] w-8 text-right">
                      {Math.round(player.volume * 100)}%
                    </span>
                  </div>

                  {/* Utility Hardware Keys */}
                  <div className="grid grid-cols-4 gap-2 pt-2 border-t border-white/[0.07]">
                    <button
                      type="button"
                      onClick={() => {
                        onSetExpanded(false);
                        onFindSimilarByPsychology(track);
                      }}
                      title="Cari lagu global serupa berdasarkan profil ritme dan suasana"
                      className="min-h-[42px] px-2 rounded-[4px] border border-white/[0.07] bg-[#141417] hover:border-[#FF4D2D]/60 text-xs font-medium text-[#F4F3EF] flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Radio className="w-3.5 h-3.5 text-[#FF4D2D] shrink-0" />
                      <span>Serupa</span>
                    </button>

                    <button
                      type="button"
                      onClick={cycleSleepTimer}
                      className={`min-h-[42px] px-2 rounded-[4px] border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                        player.sleepRemainingSec !== null
                          ? 'border-[#FF4D2D]/50 bg-[#FF4D2D]/10 text-[#FF4D2D]'
                          : 'border-white/[0.07] bg-[#141417] text-[#F4F3EF] hover:border-white/[0.16]'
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
                      className={`min-h-[42px] px-2 rounded-[4px] border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                        player.eqEnabled
                          ? 'border-[#FF4D2D]/40 bg-[#FF4D2D]/10 text-[#F4F3EF]'
                          : 'border-white/[0.07] bg-[#141417] text-[#F4F3EF] hover:border-white/[0.16]'
                      }`}
                    >
                      <Sliders className="w-3.5 h-3.5 text-[#FF4D2D] shrink-0" />
                      <span>EQ</span>
                    </button>

                    <button
                      type="button"
                      onClick={onOpenQueue}
                      className="min-h-[42px] px-2 rounded-[4px] border border-white/[0.07] bg-[#141417] hover:border-white/[0.16] text-xs font-medium text-[#F4F3EF] flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <ListMusic className="w-3.5 h-3.5 text-[#8E8D8A] shrink-0" />
                      <span>Antrean</span>
                    </button>
                  </div>
                </div>

                {/* RIGHT COLUMN: Open Editorial Synchronized Lyrics + Studio LED Spectrum */}
                <div
                  className={`lg:col-span-7 flex flex-col h-full max-h-[76vh] lg:border-l lg:border-white/[0.07] lg:pl-12 ${
                    mobilePanel === 'player' ? 'hidden lg:flex' : 'flex'
                  }`}
                >
                  <div className="pb-4 border-b border-white/[0.07] flex items-center justify-between gap-2 shrink-0">
                    <span className="text-xs font-medium text-[#F4F3EF]">
                      Lirik Tersinkronisasi
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-[#8E8D8A]">
                      {player.lyrics?.fromOffline
                        ? 'Offline Cache'
                        : player.lyrics?.synced?.length
                          ? `${player.lyrics.synced.length} baris · LRCLIB`
                          : 'LRCLIB'}
                    </span>
                  </div>

                  {/* Clean Open Editorial Lyrics Canvas (Zero Noisy Boxes) */}
                  <div className="flex-1 overflow-y-auto py-8 pr-2 space-y-6">
                    {player.lyricsLoading ? (
                      <div className="h-full flex flex-col items-center justify-center text-center gap-3 py-16">
                        <Loader2 className="w-5 h-5 animate-spin text-[#FF4D2D]" />
                        <p className="text-xs text-[#8E8D8A]">Memuat lirik tersinkronisasi...</p>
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
                            className="group w-full text-left flex items-baseline gap-4 sm:gap-6 transition-all duration-300 cursor-pointer"
                          >
                            <span
                              className={`font-mono text-[11px] tabular-nums shrink-0 w-10 transition-colors ${
                                isActive
                                  ? 'text-[#FF4D2D] font-medium'
                                  : 'text-[#5E5D5A] group-hover:text-[#8E8D8A]'
                              }`}
                            >
                              {formatDuration(line.time)}
                            </span>
                            <span
                              className={`block transition-all duration-300 leading-snug ${
                                isActive
                                  ? 'font-display text-2xl sm:text-3xl font-semibold text-[#F4F3EF]'
                                  : isPast
                                    ? 'font-display text-xl sm:text-2xl font-medium text-[#F4F3EF]/25 group-hover:text-[#F4F3EF]/55'
                                    : 'font-display text-xl sm:text-2xl font-medium text-[#F4F3EF]/45 group-hover:text-[#F4F3EF]/80'
                              }`}
                            >
                              {line.text}
                            </span>
                          </button>
                        );
                      })
                    ) : player.lyrics?.plain ? (
                      <div className="whitespace-pre-line font-display text-xl sm:text-2xl leading-relaxed text-[#F4F3EF]/80 max-w-xl">
                        {player.lyrics.plain}
                      </div>
                    ) : (
                      <div className="h-full flex flex-col items-center justify-center text-center py-16 px-4">
                        <p className="font-display text-2xl font-semibold text-[#F4F3EF]">
                          {player.lyrics?.instrumental
                            ? 'Komposisi Instrumental'
                            : 'Lirik belum tersedia'}
                        </p>
                        <p className="mt-2 text-xs text-[#8E8D8A] max-w-xs leading-relaxed">
                          Audio berdurasi penuh diputar langsung melalui jalur DSP 5-Band Equalizer.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Studio Spectrum Analyzer Footer */}
                  <div className="pt-4 border-t border-white/[0.07] shrink-0">
                    <SpectrumVisualizer
                      getAnalyserNode={player.getAnalyserNode}
                      isPlaying={player.isPlaying}
                      dspMode={player.dspMode}
                      eqGains={player.eqGains}
                      eqEnabled={player.eqEnabled}
                      height={58}
                      barCount={44}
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
