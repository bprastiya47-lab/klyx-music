import React, { useState } from 'react';
import {
  Bluetooth,
  Headphones,
  Heart,
  Keyboard,
  Loader2,
  MessageCircleHeart,
  Mic,
  MicOff,
  Pause,
  Play,
  Send,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { Track } from '../../../types/music';
import { TrackArtwork } from '../../../components/TrackArtwork';
import type { CurhatReply } from './curhatEngine';
import type { VoiceAudioRouteInfo, VoiceEngineStatus } from './voiceEngine';

export interface CurhatCompanionState {
  active: boolean;
  userMessage: string;
  reply: CurhatReply | null;
  therapyTracks: Track[];
  isSearchingTherapy: boolean;
}

interface VoiceOrbOverlayProps {
  status: VoiceEngineStatus;
  handsFreeEnabled: boolean;
  screenOffStandbyActive?: boolean;
  ttsEnabled: boolean;
  transcript: string;
  feedbackText: string;
  errorText: string | null;
  audioRoute: VoiceAudioRouteInfo;
  duckingActive: boolean;
  recognitionSupported: boolean;
  curhatCompanion?: CurhatCompanionState | null;
  currentTrack?: Track | null;
  isPlaying?: boolean;
  onActivateListening: () => void;
  onCancelListening: () => void;
  onToggleHandsFree: () => void;
  onToggleTts: () => void;
  onSubmitTypedCommand: (command: string) => void;
  onDismissCompanion?: () => void;
  onPlayTherapyTrack?: (track: Track, queue: Track[]) => void;
  onTogglePlayPause?: () => void;
}

const WAVE_BAR_HEIGHTS = [0.42, 0.85, 1.0, 0.68, 0.92, 0.54, 0.78];

/**
 * Responsive Editorial Voice Soundwave Pill + Interactive Curhat Companion Card + Safe-Positioned Floating X Button:
 * - Warm Obsidian (#0B0F0C / #121713) with Electric Lime (#C4F135) accents.
 * - Floating X button placed safely at `bottom-24 right-5` (mobile clears bottom nav + mini player)
 *   so it never overlaps track durations.
 * - Interactive Companion Card displays X's empathetic reply, therapy song card (5-track queue),
 *   "Cerita Lagi" mic button, typed curhat input, and 3 contextual quick chips.
 */
export const VoiceOrbOverlay: React.FC<VoiceOrbOverlayProps> = ({
  status,
  handsFreeEnabled,
  screenOffStandbyActive = false,
  ttsEnabled,
  transcript,
  feedbackText,
  errorText,
  audioRoute,
  duckingActive,
  recognitionSupported,
  curhatCompanion = null,
  currentTrack = null,
  isPlaying = false,
  onActivateListening,
  onCancelListening,
  onToggleHandsFree,
  onToggleTts,
  onSubmitTypedCommand,
  onDismissCompanion,
  onPlayTherapyTrack,
  onTogglePlayPause,
}) => {
  const [typedOpen, setTypedOpen] = useState(false);
  const [typedValue, setTypedValue] = useState('');

  const hasCompanionCard = Boolean(curhatCompanion?.active && curhatCompanion.reply);

  const isOverlayExpanded =
    status === 'listening' ||
    status === 'processing' ||
    status === 'speaking' ||
    status === 'error' ||
    typedOpen ||
    hasCompanionCard;

  const RouteIcon =
    audioRoute.kind === 'bluetooth_tws'
      ? Bluetooth
      : audioRoute.kind === 'wired_headset'
        ? Headphones
        : Volume2;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = typedValue.trim();
    if (!clean) return;
    setTypedValue('');
    onSubmitTypedCommand(clean);
  };

  const leadTherapyTrack = curhatCompanion?.therapyTracks?.[0] ?? null;
  const isLeadTherapyActive = Boolean(
    leadTherapyTrack && currentTrack && currentTrack.id === leadTherapyTrack.id
  );

  return (
    <>
      {/* Safe-Positioned Floating "X" Trigger Button (bottom-24 right-5 on desktop, safe clearance on mobile) */}
      {!isOverlayExpanded && (
        <div className="fixed right-5 bottom-[calc(env(safe-area-inset-bottom,0px)+148px)] md:bottom-24 z-[64] flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (recognitionSupported) {
                onActivateListening();
              } else {
                setTypedOpen(true);
              }
            }}
            aria-label={
              handsFreeEnabled
                ? 'Asisten Suara X aktif siaga — ketuk untuk bicara atau curhat'
                : 'Aktifkan Asisten Suara & Teman Curhat X'
            }
            title={
              screenOffStandbyActive
                ? 'Asisten X Siaga Layar Mati ("Hello X" / "Halo X") · Ketuk untuk bicara'
                : handsFreeEnabled
                  ? 'Asisten X Siaga ("Hello X" / "Halo X") · Ketuk untuk bicara'
                  : 'Ketuk untuk bicara atau curhat dengan X'
            }
            className={`min-h-[46px] min-w-[46px] px-3.5 rounded-full border transition-transform active:scale-95 flex items-center gap-2 cursor-pointer shadow-xl ${
              handsFreeEnabled || screenOffStandbyActive
                ? 'bg-[#C4F135] text-[#0B0F0C] border-[#C4F135] font-bold'
                : 'bg-[#121713]/95 text-[#F4F7F4] border-white/[0.14] hover:border-[#C4F135]/60 backdrop-blur-md'
            }`}
          >
            <span className="font-display text-sm font-extrabold tracking-tight leading-none">
              X
            </span>
            <Mic className="w-4 h-4 shrink-0" />
            {(handsFreeEnabled || screenOffStandbyActive) && (
              <span className="hidden sm:inline text-xs font-semibold whitespace-nowrap">
                {screenOffStandbyActive ? 'Layar Mati Siaga' : 'Siaga'}
              </span>
            )}
          </button>
        </div>
      )}

      {/* Active Voice Soundwave Pill + Interactive Curhat Companion Card */}
      {isOverlayExpanded && (
        <div
          role="dialog"
          aria-live="polite"
          aria-label="Asisten Suara & Teman Curhat ReFourX X"
          className="fixed inset-x-3 sm:inset-x-auto sm:right-5 sm:left-auto bottom-[calc(env(safe-area-inset-bottom,0px)+82px)] md:bottom-24 z-[88] sm:w-[440px] max-w-[calc(100vw-24px)]"
        >
          <div className="rounded-3xl bg-[#0E130F]/96 backdrop-blur-xl border border-white/[0.12] shadow-[0_24px_70px_rgba(0,0,0,0.82)] p-4 space-y-3 max-h-[78vh] overflow-y-auto">
            {/* Top Row: X Identity + Soundwave Bars + Quick Controls */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    if (status === 'listening') onCancelListening();
                    else onActivateListening();
                  }}
                  aria-label={status === 'listening' ? 'Hentikan mendengar' : 'Mulai mendengar'}
                  className={`min-w-[44px] min-h-[44px] rounded-2xl flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                    status === 'listening' || status === 'speaking'
                      ? 'bg-[#C4F135] text-[#0B0F0C]'
                      : 'bg-white/[0.08] text-[#F4F7F4] hover:bg-white/[0.14]'
                  }`}
                >
                  {status === 'listening' ? (
                    <Mic className="w-5 h-5" />
                  ) : hasCompanionCard ? (
                    <MessageCircleHeart className="w-5 h-5" />
                  ) : (
                    <span className="font-display text-base font-extrabold">X</span>
                  )}
                </button>

                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-[#F4F7F4] whitespace-nowrap">
                      {status === 'listening'
                        ? 'X Mendengarkan...'
                        : status === 'processing'
                          ? 'X Memproses...'
                          : status === 'speaking'
                            ? 'X Menjawab...'
                            : hasCompanionCard
                              ? 'Teman Curhat X'
                              : status === 'error'
                                ? 'Asisten X'
                                : 'Asisten Suara X'}
                    </span>

                    {(status === 'listening' || status === 'speaking') && (
                      <div className="flex items-center gap-[3px] h-4" aria-hidden="true">
                        {WAVE_BAR_HEIGHTS.map((h, i) => (
                          <span
                            key={i}
                            className="w-[3px] h-4 rounded-full bg-[#C4F135] origin-bottom motion-safe:animate-pulse"
                            style={{
                              transform: `scaleY(${h})`,
                              animationDelay: `${i * 75}ms`,
                              animationDuration: '620ms',
                            }}
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#A1A8A3] truncate">
                    <RouteIcon className="w-3 h-3 text-[#C4F135] shrink-0" />
                    <span className="truncate">{audioRoute.label}</span>
                    {duckingActive && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-[#C4F135]">Audio 15%</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={onToggleTts}
                  aria-label={ttsEnabled ? 'Matikan suara balasan TTS' : 'Aktifkan suara balasan TTS'}
                  title={ttsEnabled ? 'Suara TTS Aktif' : 'Suara TTS Nonaktif'}
                  className="min-w-[38px] min-h-[38px] rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-[#F4F7F4] flex items-center justify-center cursor-pointer"
                >
                  {ttsEnabled ? (
                    <Volume2 className="w-4 h-4 text-[#C4F135]" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-[#A1A8A3]" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setTypedOpen((v) => !v)}
                  aria-label="Ketik perintah atau curhat"
                  title="Ketik curhat atau perintah untuk X"
                  className="min-w-[38px] min-h-[38px] rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-[#F4F7F4] flex items-center justify-center cursor-pointer"
                >
                  <Keyboard className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTypedOpen(false);
                    onDismissCompanion?.();
                    onCancelListening();
                  }}
                  aria-label="Tutup panel Asisten X"
                  className="min-w-[38px] min-h-[38px] rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-[#F4F7F4] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* INTERACTIVE CURHAT COMPANION CARD (100% Local Free Unlimited) */}
            {hasCompanionCard && curhatCompanion?.reply ? (
              <div className="space-y-2.5">
                {/* Warm Empathetic Reply Box */}
                <div
                  className="rounded-2xl bg-[#0B0F0C] border p-3.5 space-y-2"
                  style={{ borderColor: `${curhatCompanion.reply.accentHex}44` }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider"
                      style={{ color: curhatCompanion.reply.accentHex }}
                    >
                      <Heart className="w-3 h-3 fill-current" />
                      <span>{curhatCompanion.reply.moodLabel}</span>
                    </span>
                    <span className="font-mono text-[10px] text-white/40">100% Lokal · Gratis</span>
                  </div>

                  {curhatCompanion.userMessage && (
                    <p className="text-[11.5px] text-white/55 italic line-clamp-2">
                      &ldquo;{curhatCompanion.userMessage}&rdquo;
                    </p>
                  )}

                  <p className="text-[13px] leading-relaxed text-[#F4F7F4]">
                    {curhatCompanion.reply.replyText}
                  </p>
                </div>

                {/* Therapy Song Card (Auto-queued 5 healing/therapy songs) */}
                <div className="rounded-2xl bg-[#131914] border border-white/[0.09] p-2.5 flex items-center gap-3">
                  {curhatCompanion.isSearchingTherapy && !leadTherapyTrack ? (
                    <div className="flex items-center gap-2.5 px-1 py-1 text-xs text-white/75 w-full">
                      <Loader2 className="w-4 h-4 text-[#C4F135] animate-spin shrink-0" />
                      <span>Menyiapkan 5 lagu terapi yang cocok buat kamu...</span>
                    </div>
                  ) : leadTherapyTrack ? (
                    <>
                      <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#090909] border border-white/10 shrink-0">
                        <TrackArtwork
                          track={leadTherapyTrack}
                          extraDataSaver={false}
                          isActive={isLeadTherapyActive}
                          size="sm"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[10px] font-mono uppercase tracking-wider text-[#C4F135] truncate">
                          {curhatCompanion.reply.therapyQueueTitle} ({curhatCompanion.therapyTracks.length} lagu)
                        </p>
                        <p className="text-xs font-bold text-white truncate mt-0.5">
                          {leadTherapyTrack.title}
                        </p>
                        <p className="text-[11px] text-white/60 truncate">
                          {leadTherapyTrack.artist}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (isLeadTherapyActive && onTogglePlayPause) {
                            onTogglePlayPause();
                          } else if (onPlayTherapyTrack) {
                            onPlayTherapyTrack(leadTherapyTrack, curhatCompanion.therapyTracks);
                          }
                        }}
                        aria-label={isLeadTherapyActive && isPlaying ? 'Jeda lagu terapi' : 'Putar lagu terapi'}
                        className="w-10 h-10 rounded-full bg-[#C4F135] hover:bg-[#D5FA62] text-[#0B0F0C] flex items-center justify-center shrink-0 cursor-pointer transition-transform active:scale-95"
                      >
                        {isLeadTherapyActive && isPlaying ? (
                          <Pause className="w-4 h-4 fill-current" />
                        ) : (
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        )}
                      </button>
                    </>
                  ) : (
                    <p className="text-xs text-white/60 px-1 py-1">
                      X siap memutar musik kapan pun kamu mau — cukup sebut judul atau suasana hatimu.
                    </p>
                  )}
                </div>

                {/* Primary Mic Action "Cerita Lagi" + 3 Contextual Quick Chips */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onActivateListening}
                    className="h-9 px-3.5 rounded-xl bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-transform active:scale-95"
                  >
                    <Mic className="w-3.5 h-3.5" />
                    <span>Cerita Lagi</span>
                  </button>
                  {curhatCompanion.reply.quickChips.slice(0, 3).map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => onSubmitTypedCommand(chip)}
                      className="h-9 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[11.5px] font-medium text-[#F4F7F4] cursor-pointer transition-colors"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              /* Standard Live Transcript / Feedback / Error */
              (transcript || feedbackText || errorText) && (
                <div className="rounded-2xl bg-[#0B0F0C] border border-white/[0.07] px-3.5 py-2.5 text-xs space-y-1">
                  {transcript && (
                    <p className="text-[#F4F7F4] font-medium">&ldquo;{transcript}&rdquo;</p>
                  )}
                  {feedbackText && <p className="text-[#C4F135]">{feedbackText}</p>}
                  {errorText && <p className="text-rose-300">{errorText}</p>}
                </div>
              )
            )}

            {/* Global Hands-Free Wake-Word Toggle Row */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                onClick={onToggleHandsFree}
                aria-pressed={handsFreeEnabled}
                className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                  handsFreeEnabled
                    ? 'bg-[#C4F135]/15 border-[#C4F135]/40 text-[#C4F135]'
                    : 'bg-white/[0.04] border-white/[0.08] text-[#A1A8A3] hover:text-[#F4F7F4]'
                }`}
              >
                {handsFreeEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                <span>
                  {handsFreeEnabled ? 'Siaga "Hello X" / "Halo X" Aktif' : 'Aktifkan Siaga "Hello X"'}
                </span>
              </button>

              <span className="text-[11px] text-[#A1A8A3] truncate">
                Curhat atau &ldquo;Putar lagu...&rdquo;
              </span>
            </div>

            {/* Typed Curhat / Command Input (Always visible when Companion Card or typed fallback is open) */}
            {(hasCompanionCard || typedOpen || !recognitionSupported || status === 'error') && (
              <form onSubmit={handleSubmit} className="flex items-center gap-2 pt-0.5">
                <input
                  type="text"
                  value={typedValue}
                  onChange={(e) => setTypedValue(e.target.value)}
                  placeholder='Curhat ke X (mis. "Aku lagi capek banget") atau ketik perintah...'
                  className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-[#0B0F0C] border border-white/[0.12] text-xs text-[#F4F7F4] placeholder:text-[#A1A8A3]/70 focus:outline-none focus:border-[#C4F135]"
                />
                <button
                  type="submit"
                  disabled={!typedValue.trim()}
                  aria-label="Kirim curhat atau perintah ke X"
                  className="min-w-[42px] min-h-[42px] rounded-xl bg-[#C4F135] text-[#0B0F0C] disabled:opacity-40 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
};
