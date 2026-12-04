import React from 'react';
import { Car, Heart, Pause, Play, SkipBack, SkipForward, X } from 'lucide-react';
import type { Track } from '../types/music';
import { formatDuration } from '../utils/dataTracker';

interface DrivingModeModalProps {
  open: boolean;
  track: Track | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  isLiked?: boolean;
  onClose: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onToggleLike?: () => void;
}

/**
 * High-contrast, distraction-free Driving / Car Mode with extra-large >= 64px touch targets.
 */
export const DrivingModeModal: React.FC<DrivingModeModalProps> = ({
  open,
  track,
  isPlaying,
  currentTime,
  duration,
  isLiked = false,
  onClose,
  onTogglePlay,
  onNext,
  onPrev,
  onToggleLike,
}) => {
  if (!open) return null;

  const pct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Mode Berkendara TAKT"
      className="fixed inset-0 z-[95] bg-[#000000] text-[#FFFFFF] flex flex-col justify-between p-6 sm:p-10 select-none"
    >
      <div className="flex items-center justify-between">
        <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full bg-white/[0.08] border border-white/15">
          <Car className="w-5 h-5 text-[#FFFFFF]" />
          <span className="text-sm font-semibold tracking-wide">MODE BERKENDARA</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Keluar dari Mode Berkendara"
          className="h-14 px-5 rounded-full bg-white/[0.10] hover:bg-white/[0.18] text-white font-semibold inline-flex items-center gap-2 cursor-pointer"
        >
          <X className="w-6 h-6" />
          <span>Tutup</span>
        </button>
      </div>

      <div className="my-auto text-center space-y-4 max-w-2xl mx-auto w-full">
        <h2 className="font-display text-3xl sm:text-5xl font-bold leading-tight line-clamp-2">
          {track?.title || 'Belum ada lagu diputar'}
        </h2>
        <p className="text-xl sm:text-2xl text-white/70 truncate">
          {track?.artist || 'Pilih lagu dari TAKT'}
        </p>

        <div className="pt-4 space-y-2">
          <div className="h-3 w-full rounded-full bg-white/15 overflow-hidden">
            <div
              className="h-full bg-[#FFFFFF] transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="flex justify-between font-mono text-base text-white/65 takt-tabular">
            <span>{formatDuration(currentTime)}</span>
            <span>{formatDuration(duration)}</span>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-center gap-6 sm:gap-10 pb-4">
        <button
          type="button"
          onClick={onPrev}
          aria-label="Lagu sebelumnya"
          className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-white/[0.10] hover:bg-white/[0.18] flex items-center justify-center cursor-pointer"
        >
          <SkipBack className="w-10 h-10" />
        </button>

        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={isPlaying ? 'Jeda' : 'Putar'}
          className="w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-[#FFFFFF] text-[#090909] flex items-center justify-center shadow-2xl cursor-pointer"
        >
          {isPlaying ? <Pause className="w-14 h-14 fill-current" /> : <Play className="w-14 h-14 fill-current ml-1" />}
        </button>

        <button
          type="button"
          onClick={onNext}
          aria-label="Lagu berikutnya"
          className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-white/[0.10] hover:bg-white/[0.18] flex items-center justify-center cursor-pointer"
        >
          <SkipForward className="w-10 h-10" />
        </button>

        {onToggleLike && (
          <button
            type="button"
            onClick={onToggleLike}
            aria-label={isLiked ? 'Hapus suka' : 'Sukai lagu'}
            className={`w-16 h-16 sm:w-20 sm:h-20 rounded-full border flex items-center justify-center cursor-pointer ${
              isLiked
                ? 'bg-[#FFFFFF]/20 border-[#FFFFFF] text-[#FFFFFF]'
                : 'bg-white/[0.08] border-white/15 text-white/75'
            }`}
          >
            <Heart className={`w-8 h-8 ${isLiked ? 'fill-current' : ''}`} />
          </button>
        )}
      </div>
    </div>
  );
};
