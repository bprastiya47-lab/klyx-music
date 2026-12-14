import React, { useEffect, useRef, useState } from 'react';
import {
  Bluetooth,
  Headphones,
  Heart,
  Loader2,
  Maximize2,
  MessageCircleHeart,
  Mic,
  MicOff,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Send,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { Track } from '../../../types/music';
import { TrackArtwork } from '../../../components/TrackArtwork';
import type { CurhatReply, CurhatTurn } from './curhatEngine';
import type { VoiceAudioRouteInfo, VoiceEngineStatus } from './voiceEngine';
import { getLeoBrainBadgeLabel, type LeoBrainMode } from './leoMiddleBrain';
import type { LeoPersonaStyle } from './leoMemory';

export interface CurhatCompanionState {
  active: boolean;
  userMessage: string;
  reply: CurhatReply | null;
  therapyTracks: Track[];
  isSearchingTherapy: boolean;
}

interface VoiceOrbOverlayProps {
  status: VoiceEngineStatus;
  drawerOpen?: boolean;
  handsFreeEnabled: boolean;
  screenOffStandbyActive?: boolean;
  ttsEnabled: boolean;
  autoListenEnabled?: boolean;
  autoListenCountdownSec?: number | null;
  transcript: string;
  feedbackText: string;
  errorText: string | null;
  audioRoute: VoiceAudioRouteInfo;
  duckingActive: boolean;
  recognitionSupported: boolean;
  curhatCompanion?: CurhatCompanionState | null;
  turns?: CurhatTurn[];
  currentTrack?: Track | null;
  isPlaying?: boolean;
  likedIds?: Set<string>;
  brainMode?: LeoBrainMode;
  personaStyle?: LeoPersonaStyle;
  activeQuizActive?: boolean;
  batterySaver?: boolean;
  extraDataSaver?: boolean;
  onChangePersonaStyle?: (style: LeoPersonaStyle) => void;
  onResetMemory?: () => void;
  onOpenDrawer?: () => void;
  onCloseDrawer?: () => void;
  onActivateListening: () => void;
  onCancelListening: () => void;
  onToggleHandsFree: () => void;
  onToggleTts: () => void;
  onToggleAutoListen?: () => void;
  onCancelAutoListen?: () => void;
  onSubmitTypedCommand: (command: string) => void;
  onDismissCompanion?: () => void;
  onPlayTherapyTrack?: (track: Track, queue: Track[]) => void;
  onSkipTherapyTrack?: () => void;
  onToggleLikeTrack?: (track: Track) => void;
  onTogglePlayPause?: () => void;
}

const WAVE_BAR_HEIGHTS = [0.42, 0.85, 1.0, 0.68, 0.92, 0.54, 0.78];

const TRACK_CONTEXT_CHIPS = [
  'Lagu ini tentang apa?',
  'Profil artis ini',
  'Bikin playlist mirip',
  'Main tebak lirik',
];

const IDLE_QUICK_CHIPS = [
  'Putar lagu santai',
  'Statistikku',
  'Bikin playlist mirip',
  'Main tebak lirik',
];

const QUIZ_QUICK_CHIPS = [
  'Kasih petunjuk',
  'Nyerah, kasih tau jawabannya',
  'Main tebak lirik',
];

const PERSONA_OPTIONS: Array<{ id: LeoPersonaStyle; label: string }> = [
  { id: 'akrab', label: 'Akrab' },
  { id: 'ringkas', label: 'Ringkas' },
  { id: 'hangat', label: 'Hangat' },
];

/**
 * ReFourX v13 Interactive Companion Drawer & Floating "Leo" Mini-AI Voice Assistant.
 */
export const VoiceOrbOverlay: React.FC<VoiceOrbOverlayProps> = ({
  status,
  drawerOpen = false,
  handsFreeEnabled,
  screenOffStandbyActive = false,
  ttsEnabled,
  autoListenEnabled = true,
  autoListenCountdownSec = null,
  transcript,
  feedbackText,
  errorText,
  audioRoute,
  duckingActive,
  recognitionSupported,
  curhatCompanion = null,
  turns = [],
  currentTrack = null,
  isPlaying = false,
  likedIds,
  brainMode = 'smart-local',
  personaStyle = 'akrab',
  activeQuizActive = false,
  batterySaver = false,
  extraDataSaver = false,
  onChangePersonaStyle,
  onResetMemory,
  onOpenDrawer,
  onCloseDrawer,
  onActivateListening,
  onCancelListening,
  onToggleHandsFree,
  onToggleTts,
  onToggleAutoListen,
  onCancelAutoListen,
  onSubmitTypedCommand,
  onDismissCompanion,
  onPlayTherapyTrack,
  onSkipTherapyTrack,
  onToggleLikeTrack,
  onTogglePlayPause,
}) => {
  const [typedOpen, setTypedOpen] = useState(false);
  const [typedValue, setTypedValue] = useState('');
  const [fullscreenMobile, setFullscreenMobile] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  const hasCompanionCard = Boolean(curhatCompanion?.active && curhatCompanion.reply);

  const isOverlayExpanded =
    drawerOpen ||
    status === 'listening' ||
    status === 'processing' ||
    status === 'speaking' ||
    status === 'error' ||
    typedOpen ||
    hasCompanionCard;

  useEffect(() => {
    if (!isOverlayExpanded || !chatScrollRef.current) return;
    const el = chatScrollRef.current;
    el.scrollTop = el.scrollHeight;
  }, [isOverlayExpanded, turns.length, status, transcript, feedbackText]);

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
    onCancelAutoListen?.();
    onSubmitTypedCommand(clean);
  };

  const handleCloseAll = () => {
    setTypedOpen(false);
    setFullscreenMobile(false);
    onCancelAutoListen?.();
    onDismissCompanion?.();
    onCloseDrawer?.();
    onCancelListening();
  };

  // Show the currently playing track if it belongs to therapyTracks, otherwise lead therapy track, or currentTrack
  const therapyTracks = curhatCompanion?.therapyTracks ?? [];
  const activeCardTrack =
    (currentTrack && therapyTracks.some((t) => t.id === currentTrack.id)
      ? currentTrack
      : therapyTracks[0]) ?? currentTrack;

  const isActiveCardPlaying = Boolean(
    activeCardTrack && currentTrack && currentTrack.id === activeCardTrack.id && isPlaying
  );
  const isCardTrackLiked = Boolean(activeCardTrack && likedIds?.has(activeCardTrack.id));

  const quickChips = activeQuizActive
    ? QUIZ_QUICK_CHIPS
    : curhatCompanion?.reply?.quickChips && curhatCompanion.reply.quickChips.length > 0
      ? curhatCompanion.reply.quickChips.slice(0, 4)
      : currentTrack
        ? TRACK_CONTEXT_CHIPS
        : IDLE_QUICK_CHIPS;

  const liquidPillSurface =
    batterySaver || extraDataSaver ? 'takt-glass' : 'rfx-liquid-glass';

  return (
    <>
      {/* Safe-Positioned Floating "Leo" Trigger Button (bottom-right, Liquid Glass) */}
      {!isOverlayExpanded && (
        <div
          className={`fixed right-4 sm:right-5 md:bottom-24 z-[64] flex items-center gap-2 transition-[bottom] duration-200 ${
            currentTrack
              ? 'bottom-[calc(env(safe-area-inset-bottom,0px)+172px)]'
              : 'bottom-[calc(env(safe-area-inset-bottom,0px)+94px)]'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              onOpenDrawer?.();
              if (recognitionSupported) {
                onActivateListening();
              } else {
                setTypedOpen(true);
              }
            }}
            aria-label={
              handsFreeEnabled || screenOffStandbyActive
                ? 'Asisten Suara Leo aktif siaga — ketuk untuk bicara atau curhat'
                : 'Aktifkan Asisten Suara & Mini-AI Leo'
            }
            title={
              screenOffStandbyActive
                ? 'Leo Siaga Layar Mati ("Halo Leo" / "Hey Leo") · Ketuk untuk bicara'
                : handsFreeEnabled
                  ? 'Leo Siaga ("Halo Leo" / "Hey Leo") · Ketuk untuk bicara'
                  : recognitionSupported
                    ? 'Ketuk untuk bicara atau ngobrol dengan Leo'
                    : 'Buka Chat Interaktif Leo'
            }
            className={`relative min-h-[46px] min-w-[46px] px-3.5 rounded-full border transition-transform active:scale-95 flex items-center gap-2 cursor-pointer shadow-xl ${
              handsFreeEnabled || screenOffStandbyActive
                ? `${liquidPillSurface} bg-[#C4F135]/90 text-[#0B0F0C] border-[#C4F135] font-bold`
                : `${liquidPillSurface} text-[#F4F7F4] border-white/[0.18] hover:border-[#C4F135]/60`
            }`}
          >
            {(handsFreeEnabled || screenOffStandbyActive) && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -inset-1 rounded-full border-2 border-[#C4F135]/45 motion-safe:animate-pulse"
              />
            )}
            <span className="font-display text-sm font-extrabold tracking-tight leading-none">
              Leo
            </span>
            {recognitionSupported ? (
              <Mic className="w-4 h-4 shrink-0" />
            ) : (
              <MessageCircleHeart className="w-4 h-4 shrink-0" />
            )}
            {(handsFreeEnabled || screenOffStandbyActive) && (
              <span className="hidden sm:inline text-xs font-semibold whitespace-nowrap">
                {screenOffStandbyActive ? 'Layar Mati Siaga' : 'Siaga'}
              </span>
            )}
          </button>
        </div>
      )}

      {/* Interactive Companion Drawer (Flexible Mobile Bottom Sheet + Desktop Card) */}
      {isOverlayExpanded && (
        <div
          role="dialog"
          aria-live="polite"
          aria-label="Asisten Suara & Mini-AI ReFourX Leo"
          className={`fixed inset-x-0 bottom-0 sm:inset-x-auto sm:right-5 sm:left-auto sm:bottom-24 z-[88] sm:w-[440px] transition-all duration-200 ${
            fullscreenMobile ? 'sm:max-h-[86vh]' : ''
          }`}
        >
          <div
            className={`flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#0E130F]/98 backdrop-blur-xl border-t sm:border border-white/[0.13] shadow-[0_24px_70px_rgba(0,0,0,0.88)] overflow-hidden transition-all duration-200 ${
              fullscreenMobile
                ? 'h-[92dvh] max-h-[92dvh] sm:h-[680px] sm:max-h-[84vh]'
                : 'max-h-[68dvh] sm:max-h-[78vh]'
            }`}
          >
            {/* Mobile Sheet Handle */}
            <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
              <button
                type="button"
                onClick={() => setFullscreenMobile((v) => !v)}
                aria-label={fullscreenMobile ? 'Perkecil panel Leo' : 'Perbesar panel Leo ke layar penuh'}
                className="w-12 h-1.5 rounded-full bg-white/20 hover:bg-white/35 cursor-pointer"
              />
            </div>

            {/* Header: Leo Identity + Brain Badge + Waveform + Expand / TTS / Close Controls */}
            <div className="px-4 pt-2.5 sm:pt-3.5 pb-2.5 border-b border-white/[0.07] space-y-2 shrink-0">
              <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    onCancelAutoListen?.();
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
                  ) : hasCompanionCard || turns.length > 0 ? (
                    <MessageCircleHeart className="w-5 h-5" />
                  ) : (
                    <span className="font-display text-sm font-extrabold">Leo</span>
                  )}
                </button>

                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-[#F4F7F4] whitespace-nowrap">
                      {status === 'listening'
                        ? 'Leo Mendengarkan...'
                        : status === 'processing'
                          ? 'Leo Berpikir...'
                          : status === 'speaking'
                            ? 'Leo Menjawab...'
                            : hasCompanionCard || turns.length > 0
                              ? 'Teman Curhat Leo'
                              : 'Asisten Suara Leo'}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#C4F135]/15 text-[#C4F135] border border-[#C4F135]/30 whitespace-nowrap">
                      {getLeoBrainBadgeLabel(brainMode)}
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
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-[#F4F7F4] flex items-center justify-center cursor-pointer"
                >
                  {ttsEnabled ? (
                    <Volume2 className="w-4 h-4 text-[#C4F135]" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-[#A1A8A3]" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setFullscreenMobile((v) => !v)}
                  aria-label={fullscreenMobile ? 'Perkecil tampilan' : 'Perbesar ke layar penuh'}
                  title={fullscreenMobile ? 'Kembali ke Bottom Sheet' : 'Perbesar ke Layar Penuh'}
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-[#F4F7F4] flex items-center justify-center cursor-pointer"
                >
                  {fullscreenMobile ? (
                    <Minimize2 className="w-4 h-4 text-[#C4F135]" />
                  ) : (
                    <Maximize2 className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleCloseAll}
                  aria-label="Tutup panel Asisten Leo"
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-[#F4F7F4] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              </div>

              {/* Persona Style Selector & Reset Memory */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1" role="group" aria-label="Gaya bicara Leo">
                  {PERSONA_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangePersonaStyle?.(opt.id)}
                      className={`h-7 px-2.5 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer ${
                        personaStyle === opt.id
                          ? 'bg-[#C4F135]/20 text-[#C4F135] border border-[#C4F135]/40'
                          : 'bg-white/[0.04] text-[#A1A8A3] border border-white/[0.06] hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {onResetMemory && (
                  <button
                    type="button"
                    onClick={onResetMemory}
                    className="h-7 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-[10.5px] font-medium text-[#A1A8A3] hover:text-white inline-flex items-center gap-1 cursor-pointer"
                    title="Hapus memori percakapan lokal Leo"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset Memori</span>
                  </button>
                )}
              </div>
            </div>

            {/* Scrollable Body: Multi-Turn Conversation + Live Status + Mini Track Card */}
            <div
              ref={chatScrollRef}
              className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-3"
            >
              {/* Welcome prompt when drawer opens cleanly without prior turns */}
              {turns.length === 0 && !hasCompanionCard && !transcript && !feedbackText && !errorText && (
                <div className="rounded-2xl bg-[#0B0F0C] border border-white/[0.08] p-3.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#C4F135]">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Leo · ReFourX Copilot (Tanpa API)</span>
                  </div>
                  <p className="text-[13px] leading-relaxed text-[#F4F7F4]">
                    {recognitionSupported
                      ? 'Ucapkan "Halo Leo" untuk bedah makna lagu, bikin smart playlist, main tebak lirik, hitung cepat, cek statistik dengar, simpan offline, atau curhat santai.'
                      : 'Mikrofon browser dibatasi perangkat ini, tapi kamu bisa langsung ketik curhat, tebak lirik, pertanyaan lagu, atau perintah musik untuk Leo di sini.'}
                  </p>
                </div>
              )}

              {/* Multi-turn Chat History (up to 10 turns) */}
              {turns.length > 0 && (
                <div className="space-y-2.5">
                  {turns.map((turn, idx) => {
                    const isUser = turn.role === 'user';
                    return (
                      <div
                        key={`${turn.timestamp}-${idx}`}
                        className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
                            isUser
                              ? 'bg-[#C4F135]/15 border border-[#C4F135]/35 text-[#F4F7F4] rounded-br-md'
                              : 'bg-[#0B0F0C] border border-white/[0.09] text-[#F4F7F4] rounded-bl-md'
                          }`}
                        >
                          {!isUser && turn.moodLabel && (
                            <div className="mb-1 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#C4F135]">
                              <Heart className="w-3 h-3 fill-current" />
                              <span>{turn.moodLabel}</span>
                            </div>
                          )}
                          <p>{turn.text}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Live Interim Transcript / Typing Indicator / Non-blocking Error */}
              {(status === 'listening' || status === 'processing' || transcript || (feedbackText && turns.length === 0) || errorText) && (
                <div className="rounded-2xl bg-[#0B0F0C] border border-white/[0.08] px-3.5 py-2.5 text-xs space-y-1">
                  {transcript ? (
                    <p className="text-[#F4F7F4] font-medium">&ldquo;{transcript}&rdquo;</p>
                  ) : status === 'listening' ? (
                    <p className="text-[#A1A8A3]">Silakan bicara — Leo sedang mendengarkan...</p>
                  ) : null}
                  {status === 'processing' && (
                    <div className="flex items-center gap-2 text-[#C4F135]">
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      <span>Leo sedang menyiapkan balasan &amp; lagu yang pas...</span>
                    </div>
                  )}
                  {feedbackText && turns.length === 0 && (
                    <p className="text-[#C4F135]">{feedbackText}</p>
                  )}
                  {errorText && <p className="text-rose-300">{errorText}</p>}
                </div>
              )}

              {/* Empathetic, non-preachy professional support referral when severe distress cues are detected */}
              {curhatCompanion?.reply?.supportReferral && (
                <aside
                  aria-label={curhatCompanion.reply.supportReferral.headline}
                  className="rounded-2xl bg-emerald-950/55 border border-emerald-400/30 p-3.5 space-y-2.5"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-200">
                    <Heart className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                    <span>{curhatCompanion.reply.supportReferral.headline}</span>
                  </div>
                  <p className="text-[12px] leading-relaxed text-emerald-100/90">
                    {curhatCompanion.reply.supportReferral.message}
                  </p>
                  <div className="space-y-1.5">
                    {curhatCompanion.reply.supportReferral.resources.map((res) => (
                      <div
                        key={res.name}
                        className="rounded-xl bg-[#0B0F0C]/75 border border-white/[0.07] px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-[11.5px] font-semibold text-[#F4F7F4] truncate">
                            {res.name}
                          </p>
                          <p className="text-[10.5px] text-[#A1A8A3]">{res.note}</p>
                        </div>
                        <span className="text-[11px] font-mono font-semibold text-[#C4F135] whitespace-nowrap shrink-0">
                          {res.contact}
                        </span>
                      </div>
                    ))}
                  </div>
                </aside>
              )}

              {/* Mini Track Card with Direct Play/Pause, Skip, and Like */}
              {(curhatCompanion?.isSearchingTherapy || activeCardTrack) && (
                <div className="rounded-2xl bg-[#131914] border border-white/[0.09] p-2.5 flex items-center gap-2.5">
                  {curhatCompanion?.isSearchingTherapy && !activeCardTrack ? (
                    <div className="flex items-center gap-2.5 px-1 py-1.5 text-xs text-white/75 w-full">
                      <Loader2 className="w-4 h-4 text-[#C4F135] animate-spin shrink-0" />
                      <span>Menyiapkan antrean lagu bebas duplikat untuk kamu...</span>
                    </div>
                  ) : activeCardTrack ? (
                    <>
                      <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#090909] border border-white/10 shrink-0">
                        <TrackArtwork
                          track={activeCardTrack}
                          extraDataSaver={false}
                          isActive={isActiveCardPlaying}
                          size="sm"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[10px] font-mono uppercase tracking-wider text-[#C4F135] truncate">
                          {curhatCompanion?.reply?.therapyQueueTitle
                            ? `${curhatCompanion.reply.therapyQueueTitle} (${therapyTracks.length || 1} lagu)`
                            : 'Sedang Diputar'}
                        </p>
                        <p className="text-xs font-bold text-white truncate mt-0.5">
                          {activeCardTrack.title}
                        </p>
                        <p className="text-[11px] text-white/60 truncate">
                          {activeCardTrack.artist}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {onToggleLikeTrack && (
                          <button
                            type="button"
                            onClick={() => onToggleLikeTrack(activeCardTrack)}
                            aria-label={isCardTrackLiked ? 'Hapus dari favorit' : 'Sukai lagu ini'}
                            className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                              isCardTrackLiked
                                ? 'bg-[#C4F135]/15 text-[#C4F135]'
                                : 'bg-white/[0.06] text-white/75 hover:bg-white/[0.12]'
                            }`}
                          >
                            <Heart className={`w-4 h-4 ${isCardTrackLiked ? 'fill-current' : ''}`} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (currentTrack && currentTrack.id === activeCardTrack.id && onTogglePlayPause) {
                              onTogglePlayPause();
                            } else if (onPlayTherapyTrack) {
                              onPlayTherapyTrack(
                                activeCardTrack,
                                therapyTracks.length > 0 ? therapyTracks : [activeCardTrack]
                              );
                            }
                          }}
                          aria-label={isActiveCardPlaying ? 'Jeda lagu' : 'Putar lagu'}
                          className="w-10 h-10 rounded-full bg-[#C4F135] hover:bg-[#D5FA62] text-[#0B0F0C] flex items-center justify-center shrink-0 cursor-pointer transition-transform active:scale-95"
                        >
                          {isActiveCardPlaying ? (
                            <Pause className="w-4 h-4 fill-current" />
                          ) : (
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          )}
                        </button>
                        {onSkipTherapyTrack && (
                          <button
                            type="button"
                            onClick={onSkipTherapyTrack}
                            aria-label="Lompat ke lagu berikutnya"
                            className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-white/85 flex items-center justify-center cursor-pointer transition-colors"
                          >
                            <SkipForward className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </>
                  ) : null}
                </div>
              )}

              {/* Auto-Listen Follow-Up 5s Countdown Banner */}
              {typeof autoListenCountdownSec === 'number' && autoListenCountdownSec > 0 && (
                <div className="rounded-xl bg-[#C4F135]/12 border border-[#C4F135]/35 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#F4F7F4]">
                    Leo akan otomatis mendengarkan lagi dalam{' '}
                    <strong className="font-mono tabular-nums text-[#C4F135]">
                      {autoListenCountdownSec} dtk
                    </strong>
                    ...
                  </span>
                  {onCancelAutoListen && (
                    <button
                      type="button"
                      onClick={onCancelAutoListen}
                      className="text-[11px] font-bold text-[#C4F135] hover:underline cursor-pointer shrink-0"
                    >
                      Batal
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Footer Dock: Contextual Quick Chips + Toggles + Thumb-Friendly Mic & Fast Input */}
            <div className="px-4 pt-2.5 pb-[calc(env(safe-area-inset-bottom,0px)+14px)] sm:pb-3.5 border-t border-white/[0.08] bg-[#0B0F0C]/95 space-y-2.5 shrink-0">
              {/* Contextual Quick Chips (3-4 horizontal-scrollable / wrapping chips) */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                {quickChips.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => {
                      onCancelAutoListen?.();
                      onSubmitTypedCommand(chip);
                    }}
                    className="h-9 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[11.5px] font-medium text-[#F4F7F4] cursor-pointer transition-colors whitespace-nowrap shrink-0"
                  >
                    {chip}
                  </button>
                ))}
              </div>

              {/* Standby + Auto-Listen Follow-Up Toggles */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={onToggleHandsFree}
                  aria-pressed={handsFreeEnabled || screenOffStandbyActive}
                  className={`min-h-[36px] px-3 rounded-xl border text-[11.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    handsFreeEnabled || screenOffStandbyActive
                      ? 'bg-[#C4F135]/15 border-[#C4F135]/40 text-[#C4F135]'
                      : 'bg-white/[0.04] border-white/[0.08] text-[#A1A8A3] hover:text-[#F4F7F4]'
                  }`}
                >
                  {handsFreeEnabled || screenOffStandbyActive ? (
                    <Mic className="w-3.5 h-3.5" />
                  ) : (
                    <MicOff className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {screenOffStandbyActive
                      ? 'Siaga Layar Mati Aktif'
                      : handsFreeEnabled
                        ? 'Siaga "Halo Leo" Aktif'
                        : 'Siaga "Halo Leo"'}
                  </span>
                </button>

                {recognitionSupported && onToggleAutoListen && (
                  <button
                    type="button"
                    onClick={onToggleAutoListen}
                    aria-pressed={autoListenEnabled}
                    className={`min-h-[36px] px-3 rounded-xl border text-[11.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      autoListenEnabled
                        ? 'bg-white/[0.08] border-[#C4F135]/35 text-[#C4F135]'
                        : 'bg-white/[0.03] border-white/[0.08] text-[#A1A8A3] hover:text-[#F4F7F4]'
                    }`}
                  >
                    <span>Auto-Dengar 5 dtk: {autoListenEnabled ? 'ON' : 'OFF'}</span>
                  </button>
                )}
              </div>

              {/* Primary Thumb-Friendly Mic / Push-to-Talk + Fast Chat Input */}
              <form onSubmit={handleSubmit} className="flex items-center gap-2">
                {recognitionSupported && (
                  <button
                    type="button"
                    onClick={() => {
                      onCancelAutoListen?.();
                      if (status === 'listening') onCancelListening();
                      else onActivateListening();
                    }}
                    aria-label={status === 'listening' ? 'Berhenti mendengar' : 'Bicara ke Leo'}
                    className={`min-w-[46px] min-h-[46px] rounded-2xl flex items-center justify-center shrink-0 cursor-pointer transition-transform active:scale-95 ${
                      status === 'listening'
                        ? 'bg-rose-500 text-white'
                        : 'bg-[#C4F135] hover:bg-[#D5FA62] text-[#0B0F0C]'
                    }`}
                  >
                    {status === 'listening' ? (
                      <MicOff className="w-5 h-5" />
                    ) : (
                      <Mic className="w-5 h-5" />
                    )}
                  </button>
                )}

                <input
                  type="text"
                  value={typedValue}
                  onFocus={() => onCancelAutoListen?.()}
                  onChange={(e) => setTypedValue(e.target.value)}
                  placeholder={
                    recognitionSupported
                      ? 'Ketik curhat, hitung, atau perintah untuk Leo...'
                      : 'Tulis curhat atau perintah musik untuk Leo...'
                  }
                  className="flex-1 min-h-[46px] px-3.5 rounded-2xl bg-[#141A15] border border-white/[0.12] text-xs text-[#F4F7F4] placeholder:text-[#A1A8A3]/75 focus:outline-none focus:border-[#C4F135]"
                />
                <button
                  type="submit"
                  disabled={!typedValue.trim()}
                  aria-label="Kirim curhat atau perintah ke Leo"
                  className="min-w-[46px] min-h-[46px] rounded-2xl bg-[#C4F135] text-[#0B0F0C] disabled:opacity-35 flex items-center justify-center cursor-pointer shrink-0 transition-transform active:scale-95"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
