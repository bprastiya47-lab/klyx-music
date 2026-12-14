import React, { useEffect, useRef, useState } from 'react';
import { Car, Heart, Mic, MicOff, Pause, Play, SkipBack, SkipForward, X } from 'lucide-react';
import type { Track } from '../types/music';
import { formatDuration } from '../utils/dataTracker';
import {
  isDrivingVoiceSupported,
  startDrivingVoiceSession,
  type DrivingVoiceAction,
} from '../features/v9/audio/comfortAndSignalEngine';
import { triggerHapticPattern } from '../features/v9/core/ergonomicsEngine';

interface DrivingModeModalProps {
  open: boolean;
  track: Track | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  isLiked?: boolean;
  voiceXActive?: boolean;
  handsFreeXEnabled?: boolean;
  voiceXFeedback?: string | null;
  onTriggerVoiceX?: () => void;
  onToggleHandsFreeX?: () => void;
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
  voiceXActive = false,
  handsFreeXEnabled = false,
  voiceXFeedback = null,
  onTriggerVoiceX,
  onToggleHandsFreeX,
  onClose,
  onTogglePlay,
  onNext,
  onPrev,
  onToggleLike,
}) => {
  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);
  const stopVoiceRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!open && stopVoiceRef.current) {
      stopVoiceRef.current();
      stopVoiceRef.current = null;
      setVoiceActive(false);
    }
    return () => {
      stopVoiceRef.current?.();
      stopVoiceRef.current = null;
    };
  }, [open]);

  if (!open) return null;

  const handleVoiceAction = (action: DrivingVoiceAction, phrase: string) => {
    void triggerHapticPattern('medium');
    setVoiceFeedback(`Perintah: "${phrase}"`);
    if (action === 'next') onNext();
    else if (action === 'prev') onPrev();
    else if (action === 'play' && !isPlaying) onTogglePlay();
    else if (action === 'pause' && isPlaying) onTogglePlay();
    else if (action === 'toggle') onTogglePlay();
    else if (action === 'like' && onToggleLike) onToggleLike();
    else if (action === 'close') onClose();
  };

  const toggleDrivingVoice = () => {
    void triggerHapticPattern('medium');
    if (onTriggerVoiceX) {
      onTriggerVoiceX();
      return;
    }
    if (voiceActive) {
      stopVoiceRef.current?.();
      stopVoiceRef.current = null;
      setVoiceActive(false);
      setVoiceFeedback('Perintah suara dimatikan.');
      return;
    }
    if (!isDrivingVoiceSupported()) {
      setVoiceFeedback('Perangkat ini belum mendukung pengenalan suara browser.');
      return;
    }
    const stop = startDrivingVoiceSession({
      lang: 'id-ID',
      onCommand: handleVoiceAction,
      onTranscript: (t) => setVoiceFeedback(`Mendengar: "${t}"`),
      onError: (msg) => {
        setVoiceFeedback(msg);
        setVoiceActive(false);
      },
      onEnd: () => setVoiceActive(false),
    });
    if (stop) {
      stopVoiceRef.current = stop;
      setVoiceActive(true);
      setVoiceFeedback('Ucapkan: "Putar", "Jeda", "Lanjut", "Sebelumnya", atau "Suka"');
    }
  };

  const effectiveVoiceActive = onTriggerVoiceX ? voiceXActive || handsFreeXEnabled : voiceActive;
  const effectiveVoiceFeedback = voiceXFeedback || voiceFeedback;

  const pct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Mode Berkendara ReFourX"
      className="fixed inset-0 z-[95] bg-[#000000] text-[#FFFFFF] flex flex-col justify-between p-6 sm:p-10 select-none"
    >
      <div className="flex items-center justify-between">
        <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full bg-white/[0.08] border border-white/15">
          <Car className="w-5 h-5 text-[#FFFFFF]" />
          <span className="text-sm font-semibold tracking-wide">MODE BERKENDARA</span>
        </div>
        <div className="flex items-center gap-3">
          {onToggleHandsFreeX && (
            <button
              type="button"
              onClick={onToggleHandsFreeX}
              aria-pressed={handsFreeXEnabled}
              aria-label={handsFreeXEnabled ? 'Matikan siaga Halo Leo' : 'Aktifkan siaga Halo Leo'}
              className={`h-16 px-4 rounded-full font-semibold inline-flex items-center gap-2 cursor-pointer border transition-colors ${
                handsFreeXEnabled
                  ? 'bg-[#C4F135]/20 text-[#C4F135] border-[#C4F135]/50'
                  : 'bg-white/[0.08] hover:bg-white/[0.15] border-white/15 text-white/80'
              }`}
            >
              <span className="font-display font-extrabold">Leo</span>
              <span className="hidden md:inline text-sm">
                {handsFreeXEnabled ? 'Siaga Aktif' : 'Siaga Halo Leo'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={toggleDrivingVoice}
            aria-pressed={effectiveVoiceActive}
            aria-label={
              effectiveVoiceActive
                ? 'Asisten Suara Leo aktif'
                : 'Aktifkan perintah suara Asisten Leo'
            }
            className={`h-16 px-5 rounded-full font-semibold inline-flex items-center gap-2 cursor-pointer border transition-colors ${
              effectiveVoiceActive
                ? 'bg-[var(--klyx-accent-primary,#C4F135)] text-[#0B0F0C] border-[var(--klyx-accent-primary,#C4F135)] font-bold'
                : 'bg-white/[0.10] hover:bg-white/[0.18] border-white/15 text-white'
            }`}
          >
            {effectiveVoiceActive ? <Mic className="w-6 h-6" /> : <MicOff className="w-6 h-6" />}
            <span className="hidden sm:inline">
              {onTriggerVoiceX
                ? voiceXActive
                  ? 'Leo Mendengar...'
                  : 'Bicara ke Leo'
                : effectiveVoiceActive
                  ? 'Suara Aktif'
                  : 'Perintah Suara'}
            </span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Keluar dari Mode Berkendara"
            className="h-16 px-5 rounded-full bg-white/[0.10] hover:bg-white/[0.18] text-white font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <X className="w-6 h-6" />
            <span>Tutup</span>
          </button>
        </div>
      </div>

      {effectiveVoiceFeedback && (
        <div className="mx-auto px-4 py-1.5 rounded-full bg-white/[0.08] border border-white/15 text-xs font-mono text-white/85 text-center max-w-xl truncate">
          {effectiveVoiceFeedback}
        </div>
      )}

      <div className="my-auto text-center space-y-4 max-w-2xl mx-auto w-full">
        <h2 className="font-display text-3xl sm:text-5xl font-bold leading-tight line-clamp-2">
          {track?.title || 'Belum ada lagu diputar'}
        </h2>
        <p className="text-xl sm:text-2xl text-white/70 truncate">
          {track?.artist || 'Pilih lagu dari ReFourX'}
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
