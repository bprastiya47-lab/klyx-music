import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Disc3,
  Music2,
  Pause,
  Play,
  Send,
  X,
} from 'lucide-react';
import type { KlyxStoryItem } from '../services/social/storyStore';
import type { Track } from '../types/music';
import { triggerHaptic } from '../utils/appPreferences';
import { formatDuration } from '../utils/dataTracker';
import { TrackArtwork } from './TrackArtwork';

interface StoryViewerModalProps {
  open: boolean;
  stories: KlyxStoryItem[];
  initialIndex: number;
  viewerName: string;
  onClose: () => void;
  onPlayStoryClip: (track: Track, startSec: number) => void;
  onPlayFullTrack: (track: Track) => void;
  onReact: (storyId: string, emoji: string) => void;
  onReply: (storyId: string, sender: string, text: string) => void;
}

const REACTION_EMOJIS = ['🔥', '❤️', '⚡', '🥹'] as const;

export const StoryViewerModal: React.FC<StoryViewerModalProps> = ({
  open,
  stories,
  initialIndex,
  viewerName,
  onClose,
  onPlayStoryClip,
  onPlayFullTrack,
  onReact,
  onReply,
}) => {
  const [index, setIndex] = useState(initialIndex);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [replyText, setReplyText] = useState('');
  const [replyFeedback, setReplyFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setIndex(Math.max(0, Math.min(stories.length - 1, initialIndex)));
    setPaused(false);
    setProgress(0);
    setReplyText('');
    setReplyFeedback(null);
  }, [initialIndex, open, stories.length]);

  const activeStory = stories[index] ?? null;

  // Trigger real audio playback of the Story's chosen 15s-30s song clip
  useEffect(() => {
    if (!open || !activeStory) return;
    onPlayStoryClip(activeStory.track, activeStory.clipStartSec);
  }, [activeStory, onPlayStoryClip, open]);

  // Auto-advance segmented Story progress bar matching clip duration
  useEffect(() => {
    if (!open || paused || !activeStory) return;
    const totalMs = (activeStory.clipDurationSec || 15) * 1000;
    const stepMs = 80;
    const timer = window.setInterval(() => {
      setProgress((prev) => {
        const next = prev + (stepMs / totalMs) * 100;
        if (next >= 100) {
          if (index + 1 < stories.length) {
            setIndex((i) => i + 1);
            return 0;
          }
          onClose();
          return 100;
        }
        return next;
      });
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [activeStory, index, onClose, open, paused, stories.length]);

  if (!open || !activeStory) return null;

  const goPrev = () => {
    if (index > 0) {
      setIndex(index - 1);
      setProgress(0);
    }
  };

  const goNext = () => {
    if (index + 1 < stories.length) {
      setIndex(index + 1);
      setProgress(0);
    } else {
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Story dari ${activeStory.authorName}`}
      className="fixed inset-0 z-[97] bg-black/92 backdrop-blur-2xl flex items-center justify-center p-2 sm:p-4 select-none"
    >
      <div className="relative w-full max-w-[420px] h-[92vh] max-h-[820px] rounded-[32px] overflow-hidden bg-[#090B0A] border border-white/15 shadow-2xl flex flex-col justify-between">
        {/* Background Cover / Photo */}
        {(activeStory.backgroundImageUrl || activeStory.track.artworkUrl) && (
          <img
            src={activeStory.backgroundImageUrl || activeStory.track.artworkUrl || ''}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${
              activeStory.backgroundImageUrl ? 'opacity-65' : 'scale-125 blur-3xl opacity-45'
            }`}
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-black/65 via-black/35 to-[#060606]/95 pointer-events-none"
        />

        {/* Top Segmented Progress & Author Header */}
        <div className="relative z-20 px-4 pt-4 space-y-3">
          <div className="flex gap-1">
            {stories.map((st, idx) => (
              <div key={st.id} className="flex-1 h-1 rounded-full bg-white/25 overflow-hidden">
                <div
                  className="h-full bg-[#B8F21D] transition-[width] duration-75"
                  style={{
                    width: idx < index ? '100%' : idx === index ? `${Math.min(100, progress)}%` : '0%',
                  }}
                />
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-full bg-[#18221A] border border-[#B8F21D]/60 overflow-hidden flex items-center justify-center text-xs font-black text-[#B8F21D] shrink-0">
                {activeStory.authorAvatarUrl ? (
                  <img
                    src={activeStory.authorAvatarUrl}
                    alt={activeStory.authorName}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  activeStory.authorName.slice(0, 2).toUpperCase()
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">{activeStory.authorName}</p>
                <p className="text-[10px] font-mono text-[#B8F21D] truncate">
                  ♪ {activeStory.track.title} · {formatDuration(activeStory.clipStartSec)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? 'Lanjutkan Story' : 'Jeda Story'}
                className="w-8 h-8 rounded-full bg-black/50 border border-white/15 text-white flex items-center justify-center cursor-pointer"
              >
                {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup Story"
                className="w-8 h-8 rounded-full bg-black/50 border border-white/15 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Center Playable Song-Clip Visual */}
        <div className="relative z-10 flex-1 px-6 flex flex-col items-center justify-center gap-5">
          {activeStory.template === 'ios-island' ? (
            <div className="w-full rounded-full bg-black/90 border border-white/20 px-4 py-3 flex items-center gap-3 shadow-2xl">
              <div className="w-11 h-11 rounded-full overflow-hidden shrink-0">
                <TrackArtwork track={activeStory.track} extraDataSaver={false} size="sm" className="w-full h-full object-cover" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-extrabold text-white truncate">{activeStory.track.title}</p>
                <p className="text-xs text-white/60 truncate">{activeStory.track.artist}</p>
              </div>
              <div className="flex items-end gap-0.5 h-4 shrink-0">
                <span className="w-1 bg-[#B8F21D] h-3 animate-pulse rounded-full" />
                <span className="w-1 bg-[#B8F21D] h-4 animate-pulse rounded-full" />
                <span className="w-1 bg-[#B8F21D] h-2 animate-pulse rounded-full" />
              </div>
            </div>
          ) : activeStory.template === 'vinyl-turntable' ? (
            <div className="flex flex-col items-center gap-4">
              <div
                className="w-52 h-52 rounded-full bg-[#090909] border-2 border-white/15 shadow-2xl flex items-center justify-center animate-spin"
                style={{ animationDuration: paused ? '99999s' : '10s' }}
              >
                <div className="w-32 h-32 rounded-full overflow-hidden border-2 border-[#B8F21D]/70">
                  <TrackArtwork track={activeStory.track} extraDataSaver={false} size="md" className="w-full h-full object-cover" />
                </div>
              </div>
              <div className="text-center">
                <p className="font-display text-xl font-black text-white">{activeStory.track.title}</p>
                <p className="text-xs text-white/65">{activeStory.track.artist}</p>
              </div>
            </div>
          ) : (
            <div className="w-full rounded-3xl bg-black/60 backdrop-blur-xl border border-white/15 p-4 space-y-3 shadow-2xl">
              {activeStory.wrappedSummaryBadge && (
                <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#B8F21D] text-[#060606] font-mono text-[10px] font-black uppercase">
                  {activeStory.wrappedSummaryBadge}
                </span>
              )}
              <div className="flex items-center gap-3.5">
                <div className="w-16 h-16 rounded-2xl overflow-hidden shrink-0 border border-white/15">
                  <TrackArtwork track={activeStory.track} extraDataSaver={false} size="md" className="w-full h-full object-cover" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-display text-base font-black text-white line-clamp-2 leading-tight">
                    {activeStory.track.title}
                  </p>
                  <p className="text-xs text-white/65 truncate mt-0.5">{activeStory.track.artist}</p>
                </div>
                <Disc3 className="w-5 h-5 text-[#B8F21D] animate-spin shrink-0" />
              </div>
            </div>
          )}

          {activeStory.lyricHighlight && (
            <p className="font-display text-xl font-black text-white text-center leading-snug drop-shadow-lg">
              “{activeStory.lyricHighlight}”
            </p>
          )}

          <div className="flex flex-col items-center gap-2 text-center">
            {activeStory.sticker && (
              <span className="px-3 py-1 rounded-full bg-white/15 backdrop-blur-md text-xs font-bold text-white">
                {activeStory.sticker}
              </span>
            )}
            {activeStory.caption && (
              <p className="text-sm text-white/90 max-w-xs leading-relaxed">{activeStory.caption}</p>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(8);
              onPlayFullTrack(activeStory.track);
              onClose();
            }}
            className="h-9 px-4 rounded-full bg-[#B8F21D] hover:bg-[#CAFA45] text-[#060606] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-lg"
          >
            <Music2 className="w-3.5 h-3.5" />
            <span>Putar Lagu Penuh</span>
          </button>

          {/* Left/Right Tap Navigation Chevrons */}
          <button
            type="button"
            onClick={goPrev}
            disabled={index === 0}
            aria-label="Story sebelumnya"
            className="absolute left-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/40 hover:bg-black/65 disabled:opacity-0 text-white flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={goNext}
            aria-label="Story berikutnya"
            className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/40 hover:bg-black/65 text-white flex items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        {/* Bottom Emoji Reactions & Reply Bar */}
        <div className="relative z-20 px-4 pb-4 pt-2 space-y-2.5 bg-gradient-to-t from-black/90 to-transparent">
          <div className="flex items-center justify-center gap-2">
            {REACTION_EMOJIS.map((em) => {
              const count = activeStory.reactions[em] || 0;
              return (
                <button
                  key={em}
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    onReact(activeStory.id, em);
                  }}
                  className="h-8 px-3 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-white inline-flex items-center gap-1 cursor-pointer active:scale-95 transition-transform"
                >
                  <span>{em}</span>
                  {count > 0 && <span className="font-mono text-[10px] text-[#B8F21D]">{count}</span>}
                </button>
              );
            })}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!replyText.trim()) return;
              onReply(activeStory.id, viewerName, replyText.trim());
              setReplyText('');
              setReplyFeedback('Balasan terkirim!');
              window.setTimeout(() => setReplyFeedback(null), 1800);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={replyText}
              onFocus={() => setPaused(true)}
              onBlur={() => setPaused(false)}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder={`Balas Story ${activeStory.authorName}...`}
              className="flex-1 h-10 px-4 rounded-full bg-white/10 border border-white/15 text-xs text-white placeholder:text-white/50 focus:outline-none focus:border-[#B8F21D]"
            />
            <button
              type="submit"
              disabled={!replyText.trim()}
              aria-label="Kirim balasan Story"
              className="w-10 h-10 rounded-full bg-[#B8F21D] disabled:opacity-40 text-[#060606] flex items-center justify-center cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
          {replyFeedback && (
            <p className="text-center text-[11px] font-semibold text-[#B8F21D]">{replyFeedback}</p>
          )}
        </div>
      </div>
    </div>
  );
};
