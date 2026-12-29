import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  BarChart3,
  Bluetooth,
  Gamepad2,
  Headphones,
  Heart,
  ListMusic,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Send,
  SkipForward,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type { Track } from '../../../types/music';
import { TrackArtwork } from '../../../components/TrackArtwork';
import type { CurhatReply, CurhatTurn } from './curhatEngine';
import type { VoiceAudioRouteInfo, VoiceEngineStatus } from './voiceEngine';
import { getLeoBrainBadgeLabel, type LeoBrainMode } from './leoMiddleBrain';
import type { LeoMemoryState, LeoPersonaStyle } from './leoMemory';
import { buildProactiveLeoChips } from './leoProactiveChips';
import { LeoLogo } from './LeoLogo';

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
  noSleepEnabled?: boolean;
  ttsEnabled: boolean;
  autoListenEnabled?: boolean;
  autoListenCountdownSec?: number | null;
  transcript: string;
  feedbackText: string;
  errorText: string | null;
  errorNeedsPermissionSettings?: boolean;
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
  leoMemory?: LeoMemoryState | null;
  hasSyncedLyrics?: boolean;
  activeQuizActive?: boolean;
  batterySaver?: boolean;
  extraDataSaver?: boolean;
  hideFloatingTrigger?: boolean;
  streamingText?: string;
  streamingSourceLabel?: string;
  canUndoLastAction?: boolean;
  onUndoLastAction?: () => void;
  onChangePersonaStyle?: (style: LeoPersonaStyle) => void;
  onResetMemory?: () => void;
  onStopGenerating?: () => void;
  onOpenDrawer?: () => void;
  onCloseDrawer?: () => void;
  onActivateListening: () => void;
  onCancelListening: () => void;
  onOpenPermissionSettings?: () => void;
  onToggleHandsFree: () => void;
  onToggleNoSleep?: () => void;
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

const WAVE_BAR_HEIGHTS = [0.35, 0.72, 1.0, 0.58, 0.92, 0.48, 0.84, 0.62, 0.4];
const TRACK_CONTEXT_CHIPS = ['Lagu ini tentang apa?', 'Profil artis ini', 'Bikin playlist mirip', 'Main tebak lirik'];

const LEO_WELCOME_ACTIONS = [
  {
    cmd: 'Putar lagu santai',
    title: 'Putar Lagu Santai',
    desc: 'Kurasi instan sesuai mood',
    Icon: Headphones,
  },
  {
    cmd: 'Statistikku',
    title: 'Statistik & Wrapped',
    desc: 'Cek waktu dengar & top lagu',
    Icon: BarChart3,
  },
  {
    cmd: 'Bikin playlist mirip',
    title: 'Bikin Playlist Mirip',
    desc: 'Rakit antrean dari lagu ini',
    Icon: ListMusic,
  },
  {
    cmd: 'Main tebak lirik',
    title: 'Main Tebak Lirik',
    desc: 'Kuis seru langsung bareng Leo',
    Icon: Gamepad2,
  },
] as const;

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
  noSleepEnabled = false,
  ttsEnabled,
  autoListenEnabled = true,
  autoListenCountdownSec = null,
  transcript,
  feedbackText,
  errorText,
  errorNeedsPermissionSettings = false,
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
  leoMemory = null,
  hasSyncedLyrics = false,
  activeQuizActive = false,
  batterySaver = false,
  extraDataSaver = false,
  hideFloatingTrigger = false,
  streamingText = '',
  streamingSourceLabel = 'Qwen2.5 Lokal',
  canUndoLastAction = false,
  onUndoLastAction,
  onChangePersonaStyle,
  onResetMemory,
  onStopGenerating,
  onOpenDrawer,
  onCloseDrawer,
  onActivateListening,
  onCancelListening,
  onOpenPermissionSettings,
  onToggleHandsFree,
  onToggleNoSleep,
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
    drawerOpen || status === 'listening' || status === 'processing' || status === 'speaking' || status === 'error' || typedOpen || hasCompanionCard;

  const hasActiveConversation =
    turns.length > 0 ||
    Boolean(streamingText) ||
    Boolean(transcript) ||
    status === 'listening' ||
    status === 'processing' ||
    status === 'speaking' ||
    hasCompanionCard;

  useEffect(() => {
    if (!isOverlayExpanded || !chatScrollRef.current) return;
    const el = chatScrollRef.current;
    // Keep Welcome Stage anchored at the top so the Leo Orb & greeting are never scrolled out of view;
    // only auto-scroll to the bottom once conversation or live voice activity starts.
    el.scrollTop = hasActiveConversation ? el.scrollHeight : 0;
  }, [isOverlayExpanded, hasActiveConversation, turns.length, status, transcript, feedbackText, streamingText]);

  useEffect(() => {
    if (!isOverlayExpanded) return;
    const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { onCloseDrawer?.(); onCancelListening(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOverlayExpanded, onCloseDrawer, onCancelListening]);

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
  const therapyTracks = curhatCompanion?.therapyTracks ?? [];
  const activeCardTrack =
    (currentTrack && therapyTracks.some((t) => t.id === currentTrack.id)
      ? currentTrack
      : therapyTracks[0]) ?? currentTrack;
  const isActiveCardPlaying = Boolean(
    activeCardTrack && currentTrack && currentTrack.id === activeCardTrack.id && isPlaying
  );
  const isCardTrackLiked = Boolean(activeCardTrack && likedIds?.has(activeCardTrack.id));
  const quickChips = buildProactiveLeoChips({
    memory: leoMemory,
    currentTrack,
    hasSyncedLyrics,
    activeQuizActive,
    curhatQuickChips: curhatCompanion?.reply?.quickChips,
    defaultTrackChips: TRACK_CONTEXT_CHIPS,
  });
  return (
    <>
      {/* Safe-Positioned Floating "Leo" Trigger Button (Mobile: inline bottom-right beside Nav Capsule matching 03-mobile/01-beranda.jpg; Desktop: aligned with Player Dock) */}
      {!isOverlayExpanded && !hideFloatingTrigger && (
        <div
          className="fixed right-3 lg:right-5 bottom-[max(7px,env(safe-area-inset-bottom,7px))] lg:bottom-5 z-[42] flex items-center gap-2 transition-[bottom] duration-200"
        >
          <button
            type="button"
            onClick={() => {
              onOpenDrawer?.();
              setTypedOpen(true);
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
            className={`relative w-[60px] h-[60px] lg:w-[50px] lg:h-[50px] p-0 rounded-full border transition-transform hover:scale-105 active:scale-95 flex items-center justify-center cursor-pointer shadow-[0_14px_40px_rgba(0,0,0,0.72)] ${
              handsFreeEnabled || screenOffStandbyActive
                ? 'bg-[#080D18] border-[#38BDF8] ring-2 ring-[#38BDF8]/35'
                : 'bg-[#080D18]/95 backdrop-blur-2xl border-white/[0.14] hover:border-[#38BDF8]/65'
            }`}
          >
            {(handsFreeEnabled || screenOffStandbyActive) && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -inset-1 rounded-full border-2 border-[#38BDF8]/40 motion-safe:animate-pulse"
              />
            )}
            <LeoLogo
              size={48}
              variant="video"
              active={handsFreeEnabled || screenOffStandbyActive}
              className="w-full h-full"
            />
          </button>
        </div>
      )}

      {/* Interactive Companion Drawer (Flagship Desktop Floating Studio Companion + Mobile Sheet) */}
      {isOverlayExpanded && (
        <motion.div
          role="dialog"
          aria-live="polite"
          aria-label="Asisten Suara & Mini-AI ReFourX Leo"
          initial={{ opacity: 0, y: 20, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 320, damping: 28 }}
          className={`fixed inset-x-0 bottom-0 sm:inset-x-auto sm:right-6 sm:left-auto sm:bottom-24 z-[88] w-full max-w-[100vw] sm:w-[448px] overflow-x-hidden ${
            fullscreenMobile ? 'sm:max-h-[88vh]' : ''
          }`}
        >
          <div
            className={`relative flex flex-col rounded-t-[28px] sm:rounded-[28px] bg-[#080D18]/98 backdrop-blur-2xl border-t sm:border border-white/[0.11] shadow-[0_28px_90px_rgba(0,0,0,0.92)] overflow-hidden transition-all duration-200 ${
              fullscreenMobile
                ? 'h-[92vh] max-h-[92vh] supports-[height:1dvh]:h-[92dvh] supports-[height:1dvh]:max-h-[92dvh] sm:h-[700px] sm:max-h-[86vh]'
                : 'max-h-[78vh] supports-[height:1dvh]:max-h-[78dvh] sm:max-h-[80vh]'
            }`}
          >
            {/* Subtle Ambient Lime Top Rim Glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-16 left-1/2 -translate-x-1/2 w-80 h-36 rounded-full bg-[#2563EB]/[0.10] blur-3xl"
            />

            {/* Mobile Sheet Handle */}
            <div className="sm:hidden relative z-10 flex justify-center pt-2.5 pb-1 shrink-0">
              <button
                type="button"
                onClick={() => setFullscreenMobile((v) => !v)}
                aria-label={fullscreenMobile ? 'Perkecil panel Leo' : 'Perbesar panel Leo ke layar penuh'}
                className="w-10 h-1 rounded-full bg-white/20 hover:bg-white/40 cursor-pointer"
              />
            </div>

            {/* Flagship Editorial Header */}
            <div className="relative z-10 px-3 sm:px-4 pt-2 sm:pt-4 pb-2.5 sm:pb-3 border-b border-white/[0.08] space-y-2.5 shrink-0 bg-[#101512]/90">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      onCancelAutoListen?.();
                      if (!recognitionSupported) {
                        const inputEl = document.getElementById('leo-voice-composer-input');
                        if (inputEl instanceof HTMLInputElement) inputEl.focus();
                        return;
                      }
                      if (status === 'listening') onCancelListening();
                      else onActivateListening();
                    }}
                    aria-label={
                      !recognitionSupported
                        ? 'Ketik perintah ke Leo'
                        : status === 'listening'
                          ? 'Hentikan mendengar'
                          : 'Mulai mendengar'
                    }
                    className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#121518] border border-[#38BDF8]/35 flex items-center justify-center shrink-0 transition-transform active:scale-95 cursor-pointer shadow-[0_0_20px_rgba(37,99,235,0.18)] overflow-hidden"
                  >
                    <LeoLogo
                      size={40}
                      variant="video"
                      active={status === 'listening' || status === 'speaking'}
                      className="w-full h-full"
                    />
                    {(status === 'listening' || status === 'speaking') && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute -inset-1 rounded-full border-2 border-[#38BDF8]/55 motion-safe:animate-pulse"
                      />
                    )}
                  </button>

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`font-display text-[15px] sm:text-base font-extrabold tracking-tight text-[#F4F7F4] ${
                          status === 'listening' || status === 'processing' || status === 'speaking'
                            ? 'truncate'
                            : 'shrink-0 whitespace-nowrap'
                        }`}
                      >
                        {status === 'listening'
                          ? 'Leo Mendengarkan...'
                          : status === 'processing'
                            ? 'Leo Berpikir...'
                            : status === 'speaking'
                              ? 'Leo Menjawab...'
                              : 'Leo'}
                      </span>
                      <span
                        className={`px-1.5 sm:px-2 py-0.5 rounded-full text-[9px] sm:text-[9.5px] font-mono font-bold uppercase tracking-tight sm:tracking-wider bg-[#162213] text-[#38BDF8] border border-[#38BDF8]/35 whitespace-nowrap ${
                          status === 'listening' || status === 'processing' || status === 'speaking'
                            ? 'hidden sm:inline-flex'
                            : 'inline-flex shrink-0'
                        }`}
                      >
                        {getLeoBrainBadgeLabel(brainMode)}
                      </span>
                    </div>

                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#8E9690] truncate">
                      <RouteIcon className="w-3 h-3 text-[#38BDF8]/85 shrink-0" />
                      <span className="truncate">{audioRoute.label}</span>
                      {duckingActive && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-[#38BDF8]">Audio 15%</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {onResetMemory && (
                    <button
                      type="button"
                      onClick={onResetMemory}
                      aria-label="Reset Memori"
                      title="Reset Memori Percakapan Leo"
                      className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.06] text-[#A1A8A3] hover:text-[#F4F7F4] flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onToggleTts}
                    aria-label={ttsEnabled ? 'Matikan suara balasan TTS' : 'Aktifkan suara balasan TTS'}
                    title={ttsEnabled ? 'Suara TTS Aktif' : 'Suara TTS Nonaktif'}
                    className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.06] text-[#F4F7F4] flex items-center justify-center transition-colors cursor-pointer"
                  >
                    {ttsEnabled ? (
                      <Volume2 className="w-3.5 h-3.5 text-[#38BDF8]" />
                    ) : (
                      <VolumeX className="w-3.5 h-3.5 text-[#8E9690]" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFullscreenMobile((v) => !v)}
                    aria-label={fullscreenMobile ? 'Perkecil tampilan' : 'Perbesar ke layar penuh'}
                    title={fullscreenMobile ? 'Kembali ke Panel Ringkas' : 'Perbesar Panel Leo'}
                    className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.06] text-[#A1A8A3] hover:text-[#F4F7F4] flex items-center justify-center transition-colors cursor-pointer"
                  >
                    {fullscreenMobile ? (
                      <Minimize2 className="w-3.5 h-3.5 text-[#38BDF8]" />
                    ) : (
                      <Maximize2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleCloseAll}
                    aria-label="Tutup panel Asisten Leo"
                    className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.06] text-[#A1A8A3] hover:text-[#F4F7F4] flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Clean Segmented Persona + Standby Controls (wraps gracefully on narrow mobile screens with zero edge clipping) */}
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
                <div
                  className="inline-flex items-center p-0.5 rounded-full bg-[#080D18] border border-white/[0.08] shrink-0"
                  role="group"
                  aria-label="Gaya bicara Leo"
                >
                  {PERSONA_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangePersonaStyle?.(opt.id)}
                      className={`h-6.5 sm:h-7 px-2.5 sm:px-3 rounded-full text-[10.5px] sm:text-[11px] font-bold transition-colors cursor-pointer ${
                        personaStyle === opt.id
                          ? 'bg-[#2563EB] text-white'
                          : 'text-[#8E9690] hover:text-[#F4F7F4]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onToggleHandsFree}
                    aria-pressed={handsFreeEnabled || screenOffStandbyActive}
                    className={`h-6.5 sm:h-7 px-2 sm:px-2.5 rounded-full border text-[10px] sm:text-[10.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      handsFreeEnabled || screenOffStandbyActive
                        ? 'bg-[#172213] border-[#38BDF8]/45 text-[#38BDF8]'
                        : 'bg-[#141A16] border-white/[0.08] text-[#8E9690] hover:text-[#F4F7F4]'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        handsFreeEnabled || screenOffStandbyActive ? 'bg-[#2563EB]' : 'bg-white/30'
                      }`}
                    />
                    <span>
                      {screenOffStandbyActive
                        ? 'Layar Mati'
                        : handsFreeEnabled
                          ? 'Siaga Aktif'
                          : 'Siaga'}
                    </span>
                  </button>

                  {onToggleNoSleep && (
                    <button
                      type="button"
                      onClick={onToggleNoSleep}
                      aria-pressed={noSleepEnabled}
                      title="Leo No Sleep — cegah Leo masuk mode tidur agar panggilan 'Leo' selalu instan"
                      className={`h-6.5 sm:h-7 px-2 sm:px-2.5 rounded-full border text-[10px] sm:text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                        noSleepEnabled
                          ? 'bg-[#221E11] border-[#E5A93C]/55 text-[#F6C860]'
                          : 'bg-[#141A16] border-white/[0.08] text-[#8E9690] hover:text-[#F4F7F4]'
                      }`}
                    >
                      <Zap className="w-3 h-3 shrink-0" />
                      <span>No Sleep</span>
                    </button>
                  )}

                  {recognitionSupported && onToggleAutoListen && (
                    <button
                      type="button"
                      onClick={onToggleAutoListen}
                      aria-pressed={autoListenEnabled}
                      title="Auto-Dengar 5 detik setelah balasan"
                      className={`h-6.5 sm:h-7 px-2 sm:px-2.5 rounded-full border text-[10px] sm:text-[10.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        autoListenEnabled
                          ? 'bg-[#141E33] border-white/[0.16] text-[#F4F7F4]'
                          : 'bg-transparent border-white/[0.08] text-[#717873] hover:text-[#A1A8A3]'
                      }`}
                    >
                      Auto {autoListenEnabled ? 'ON' : 'OFF'}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Scrollable Body: Hero Acoustic Welcome Stage OR Multi-Turn Conversation */}
            <div
              ref={chatScrollRef}
              className="relative z-10 flex-1 min-h-0 overflow-y-auto no-scrollbar px-3 sm:px-4 py-3 sm:py-4 space-y-3"
            >
              {/* Flagship Empty / Welcome Stage with Live Acoustic Core & 2×2 Action Grid */}
              {turns.length === 0 && !hasCompanionCard && !transcript && status !== 'listening' && status !== 'processing' && (
                <div className="space-y-3">
                  {/* Centered Leo Acoustic Core Card */}
                  <div className="relative rounded-2xl bg-gradient-to-b from-[#141C16] to-[#101512] border border-white/[0.08] p-4 sm:p-5 text-center space-y-2.5 overflow-hidden">
                    <div className="relative mx-auto w-20 h-20 sm:w-24 sm:h-24 flex items-center justify-center">
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 rounded-full border border-[#38BDF8]/20"
                      />
                      <span
                        aria-hidden="true"
                        className="absolute inset-1.5 rounded-full border border-[#E5A93C]/35"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          onCancelAutoListen?.();
                          if (recognitionSupported) {
                            onActivateListening();
                          } else {
                            const inputEl = document.getElementById('leo-voice-composer-input');
                            if (inputEl instanceof HTMLInputElement) inputEl.focus();
                          }
                        }}
                        aria-label={recognitionSupported ? 'Ketuk Orb Leo untuk bicara' : 'Ketuk Orb Leo untuk mengetik perintah'}
                        className="relative z-10 w-[64px] h-[64px] sm:w-[76px] sm:h-[76px] rounded-full bg-[#121518] border border-[#38BDF8]/45 flex items-center justify-center shadow-[0_0_28px_rgba(37,99,235,0.22)] hover:scale-105 active:scale-95 transition-transform cursor-pointer overflow-hidden"
                      >
                        <LeoLogo size={76} variant="video" active className="w-full h-full" />
                      </button>
                    </div>

                    {/* Calm Ambient Acoustic Equalizer Bars */}
                    <div className="flex items-end justify-center gap-1 h-3.5 sm:h-4" aria-hidden="true">
                      {WAVE_BAR_HEIGHTS.map((h, i) => (
                        <span
                          key={i}
                          className="w-[3px] rounded-full bg-[#2563EB]/65 motion-safe:animate-pulse"
                          style={{
                            height: `${Math.round(h * 14)}px`,
                            animationDelay: `${i * 110}ms`,
                            animationDuration: '1400ms',
                          }}
                        />
                      ))}
                    </div>

                    <div className="space-y-1">
                      <h3 className="font-display text-[15px] sm:text-base font-bold text-[#F4F7F4]">
                        Halo! Mau dengerin apa sekarang?
                      </h3>
                      <p className="text-[11.5px] sm:text-xs text-[#8E9690] leading-relaxed max-w-[320px] mx-auto">
                        {currentTrack
                          ? `Lagi muter "${currentTrack.title}". Minta lagu mirip, bedah lirik, atau ubah suasana kapan aja.`
                          : 'Panggil "Leo", ketuk Orb, atau pilih pintasan cepat di bawah.'}
                      </p>
                    </div>
                  </div>

                  {/* 2×2 Interactive Smart Capability Cards */}
                  <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
                    {LEO_WELCOME_ACTIONS.map(({ cmd, title, desc, Icon }) => (
                      <button
                        key={cmd}
                        type="button"
                        onClick={() => {
                          onCancelAutoListen?.();
                          onSubmitTypedCommand(cmd);
                        }}
                        className="group rounded-2xl bg-[#131814] hover:bg-[#19211B] border border-white/[0.08] hover:border-[#38BDF8]/40 p-3 sm:p-3.5 text-left space-y-1.5 sm:space-y-2 transition-all cursor-pointer active:scale-[0.98]"
                      >
                        <div className="w-8 h-8 rounded-xl bg-[#1A2416] border border-[#38BDF8]/25 text-[#38BDF8] flex items-center justify-center group-hover:bg-[#2563EB] group-hover:text-white transition-colors">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="space-y-0.5">
                          <p className="text-xs font-bold text-[#F4F7F4] leading-snug">{title}</p>
                          <p className="text-[10.5px] text-[#8E9690] leading-snug line-clamp-2">
                            {desc}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Multi-turn Chat History — High-Contrast User vs Leo Bubbles with Source & Agent Trace Pills */}
              {(turns.length > 0 || Boolean(streamingText)) && (
                <div className="space-y-3">
                  {turns.map((turn, idx) => {
                    const isUser = turn.role === 'user';
                    const isLatestAssistant =
                      !isUser && idx === turns.length - 1;
                    return (
                      <div
                        key={`${turn.timestamp}-${idx}`}
                        className={`flex items-end gap-2 ${isUser ? 'justify-end' : 'justify-start'}`}
                      >
                        {!isUser && (
                          <div className="w-7 h-7 rounded-full bg-[#121518] border border-[#E5A93C]/35 flex items-center justify-center shrink-0 mb-0.5 overflow-hidden">
                            <LeoLogo size={26} variant="mark" />
                          </div>
                        )}
                        <div
                          className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
                            isUser
                              ? 'bg-[#2563EB] text-white font-semibold rounded-br-sm shadow-[0_6px_18px_rgba(37,99,235,0.22)]'
                              : 'bg-[#141A16] border border-white/[0.09] border-l-2 border-l-[#38BDF8]/70 text-[#F4F7F4] rounded-bl-sm'
                          }`}
                        >
                          {!isUser && (turn.moodLabel || turn.sourceLabel) && (
                            <div className="mb-1 flex flex-wrap items-center justify-between gap-1.5">
                              {turn.moodLabel ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold uppercase tracking-wider text-[#38BDF8]">
                                  <Sparkles className="w-3 h-3" />
                                  <span>{turn.moodLabel}</span>
                                </span>
                              ) : (
                                <span />
                              )}
                              {turn.sourceLabel && (
                                <span className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/[0.08] text-[9.5px] font-mono font-semibold text-[#B6BEB8]">
                                  {turn.sourceLabel}
                                </span>
                              )}
                            </div>
                          )}
                          <p>{turn.text}</p>
                          {!isUser && turn.actionTraces && turn.actionTraces.length > 0 && (
                            <div className="mt-2 pt-2 border-t border-white/[0.07] flex flex-wrap items-center gap-1.5">
                              {turn.actionTraces.map((trace) => (
                                <span
                                  key={trace}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#2563EB]/12 border border-[#38BDF8]/25 text-[10px] font-semibold text-[#DDF984]"
                                >
                                  <span>✓</span>
                                  <span>{trace}</span>
                                </span>
                              ))}
                              {isLatestAssistant && turn.canUndo && canUndoLastAction && onUndoLastAction && (
                                <button
                                  type="button"
                                  onClick={onUndoLastAction}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/10 hover:bg-white/15 border border-white/15 text-[10px] font-bold text-[#F4F7F4] cursor-pointer transition-colors"
                                >
                                  <RotateCcw className="w-2.5 h-2.5" />
                                  <span>Urungkan</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {/* Real-Time On-Device Token Streaming Bubble */}
                  {streamingText && (
                    <div className="flex items-end gap-2 justify-start" aria-live="polite">
                      <div className="w-7 h-7 rounded-full bg-[#121518] border border-[#E5A93C]/35 flex items-center justify-center shrink-0 mb-0.5 overflow-hidden">
                        <LeoLogo size={26} variant="mark" />
                      </div>
                      <div className="max-w-[82%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed bg-[#141A16] border border-[#38BDF8]/35 border-l-2 border-l-[#38BDF8] text-[#F4F7F4] rounded-bl-sm space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-1.5 py-0.5 rounded bg-[#2563EB]/12 border border-[#38BDF8]/25 text-[9.5px] font-mono font-semibold text-[#38BDF8]">
                            {streamingSourceLabel}
                          </span>
                          {onStopGenerating && (
                            <button
                              type="button"
                              onClick={onStopGenerating}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-[10px] font-bold text-rose-200 cursor-pointer"
                            >
                              <Square className="w-2.5 h-2.5 fill-current" />
                              <span>Hentikan</span>
                            </button>
                          )}
                        </div>
                        <p>
                          {streamingText}
                          <span
                            aria-hidden="true"
                            className="inline-block w-1.5 h-3.5 ml-1 align-middle bg-[#2563EB] animate-pulse"
                          />
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Live Active Listening / Processing / Speaking Stage */}
              {(status === 'listening' || status === 'processing' || status === 'speaking' || transcript || (feedbackText && turns.length === 0)) && (
                <div className="rounded-2xl bg-[#141B16] border border-[#38BDF8]/30 px-4 py-3 text-xs space-y-2">
                  {status === 'listening' && (
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[#38BDF8] font-semibold">
                        <div className="flex items-end gap-[2.5px] h-4" aria-hidden="true">
                          {WAVE_BAR_HEIGHTS.slice(0, 7).map((h, i) => (
                            <span
                              key={i}
                              className="w-[2.5px] rounded-full bg-[#2563EB] motion-safe:animate-pulse"
                              style={{
                                height: `${Math.round(h * 16)}px`,
                                animationDelay: `${i * 70}ms`,
                                animationDuration: '520ms',
                              }}
                            />
                          ))}
                        </div>
                        <span>Mendengarkan suaramu...</span>
                      </div>
                      <button
                        type="button"
                        onClick={onCancelListening}
                        className="h-6 px-2.5 rounded-full bg-rose-500/20 border border-rose-400/35 text-rose-200 text-[10.5px] font-bold cursor-pointer"
                      >
                        Stop
                      </button>
                    </div>
                  )}

                  {transcript && (
                    <p className="text-[#F4F7F4] font-medium text-[13px]">&ldquo;{transcript}&rdquo;</p>
                  )}

                  {(status === 'processing' || status === 'speaking') && (
                    <div className="flex items-center justify-between gap-2 text-[#38BDF8]">
                      <div className="flex items-center gap-2 min-w-0">
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        <span className="truncate">
                          {status === 'speaking'
                            ? 'Leo sedang berbicara...'
                            : 'Leo sedang menyiapkan balasan & lagu yang pas...'}
                        </span>
                      </div>
                      {onStopGenerating && (
                        <button
                          type="button"
                          onClick={onStopGenerating}
                          aria-label="Hentikan respons Leo"
                          className="shrink-0 h-6 px-2.5 rounded-full bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-200 text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Square className="w-2.5 h-2.5 fill-current" />
                          <span>Stop</span>
                        </button>
                      )}
                    </div>
                  )}

                  {feedbackText && turns.length === 0 && (
                    <p className="text-[#38BDF8] font-medium">{feedbackText}</p>
                  )}
                </div>
              )}

              {/* Clear Actionable Voice Recovery Banner (only shown when mic errored) */}
              {errorText && (
                <div
                  role="alert"
                  className="rounded-xl bg-[#171510] border border-[#F59E0B]/30 px-3 py-2.5 space-y-2 text-[11px]"
                >
                  <div className="flex items-start gap-2 min-w-0 text-[#E5E0D3]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0 mt-1.5" />
                    <span className="leading-relaxed">{errorText}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pl-3.5">
                    {recognitionSupported && (
                      <button
                        type="button"
                        onClick={() => {
                          onCancelAutoListen?.();
                          onActivateListening();
                        }}
                        className="h-6 px-2.5 rounded-full bg-[#2563EB]/15 hover:bg-[#3B82F6]/25 border border-[#38BDF8]/40 text-[10.5px] font-bold text-[#38BDF8] cursor-pointer transition-colors"
                      >
                        Coba Mic Lagi
                      </button>
                    )}
                    {errorNeedsPermissionSettings && onOpenPermissionSettings && (
                      <button
                        type="button"
                        onClick={() => onOpenPermissionSettings()}
                        className="h-6 px-2.5 rounded-full bg-[#F59E0B]/15 hover:bg-[#F59E0B]/25 border border-[#F59E0B]/40 text-[10.5px] font-bold text-[#FCD34D] cursor-pointer transition-colors"
                      >
                        Buka Pengaturan Izin
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onCancelAutoListen?.();
                        const inputEl = document.getElementById('leo-voice-composer-input');
                        if (inputEl instanceof HTMLInputElement) {
                          inputEl.focus();
                        }
                      }}
                      className="h-6 px-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-[10.5px] font-semibold text-[#F4F7F4] cursor-pointer transition-colors"
                    >
                      Pakai Chat Ketik
                    </button>
                  </div>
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
                        className="rounded-xl bg-[#080D18]/75 border border-white/[0.07] px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-[11.5px] font-semibold text-[#F4F7F4] truncate">
                            {res.name}
                          </p>
                          <p className="text-[10.5px] text-[#A1A8A3]">{res.note}</p>
                        </div>
                        <span className="text-[11px] font-mono font-semibold text-[#38BDF8] whitespace-nowrap shrink-0">
                          {res.contact}
                        </span>
                      </div>
                    ))}
                  </div>
                </aside>
              )}

              {/* Mini Track Card with Direct Play/Pause, Skip, and Like */}
              {(curhatCompanion?.isSearchingTherapy || activeCardTrack) && (
                <div className="rounded-2xl bg-[#0F172A] border border-white/[0.08] p-2.5 flex items-center gap-2.5">
                  {curhatCompanion?.isSearchingTherapy && !activeCardTrack ? (
                    <div className="flex items-center gap-2.5 px-1 py-1.5 text-xs text-white/75 w-full">
                      <Loader2 className="w-4 h-4 text-[#38BDF8] animate-spin shrink-0" />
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
                        <p className="text-[10px] font-mono uppercase tracking-wider text-[#38BDF8] truncate">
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
                                ? 'bg-[#2563EB]/15 text-[#38BDF8]'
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
                          className="w-10 h-10 rounded-full bg-[#2563EB] hover:bg-[#3B82F6] text-white flex items-center justify-center shrink-0 cursor-pointer transition-transform active:scale-95"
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
                <div className="rounded-xl bg-[#2563EB]/12 border border-[#38BDF8]/35 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#F4F7F4]">
                    Leo akan otomatis mendengarkan lagi dalam{' '}
                    <strong className="font-mono tabular-nums text-[#38BDF8]">
                      {autoListenCountdownSec} dtk
                    </strong>
                    ...
                  </span>
                  {onCancelAutoListen && (
                    <button
                      type="button"
                      onClick={onCancelAutoListen}
                      className="text-[11px] font-bold text-[#38BDF8] hover:underline cursor-pointer shrink-0"
                    >
                      Batal
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Streamlined Footer Dock: Contextual Chips (once chatting) + Unified Glass Composer Pill */}
            <div className="relative z-10 px-4 pt-2.5 pb-[calc(env(safe-area-inset-bottom,0px)+14px)] sm:pb-4 border-t border-white/[0.08] bg-[#080D18] space-y-2.5 shrink-0">
              {/* Contextual Quick Chips (shown during active conversation or when track context active) */}
              {(turns.length > 0 || hasCompanionCard || currentTrack) && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                  {quickChips.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => {
                        onCancelAutoListen?.();
                        onSubmitTypedCommand(chip);
                      }}
                      className="h-7 px-3 rounded-full bg-[#141A16] hover:bg-[#1B241D] border border-white/[0.09] hover:border-[#38BDF8]/40 text-[11px] font-semibold text-[#D4D8D5] hover:text-[#F4F7F4] cursor-pointer transition-colors whitespace-nowrap shrink-0"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              )}

              {/* Unified Floating Composer Pill */}
              <form
                onSubmit={handleSubmit}
                className="flex items-center gap-1.5 p-1.5 rounded-full bg-[#141A16] border border-white/[0.11] focus-within:border-[#38BDF8]/55 transition-colors"
              >
                {recognitionSupported && (
                  <button
                    type="button"
                    onClick={() => {
                      onCancelAutoListen?.();
                      if (status === 'listening') onCancelListening();
                      else onActivateListening();
                    }}
                    aria-label={status === 'listening' ? 'Berhenti mendengar' : 'Bicara ke Leo'}
                    className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-all active:scale-95 ${
                      status === 'listening'
                        ? 'bg-rose-500 text-white shadow-[0_0_20px_rgba(244,63,94,0.45)]'
                        : 'bg-[#2563EB] hover:bg-[#3B82F6] text-white shadow-[0_0_18px_rgba(37,99,235,0.28)]'
                    }`}
                  >
                    {status === 'listening' ? (
                      <MicOff className="w-4 h-4" />
                    ) : (
                      <Mic className="w-4 h-4" />
                    )}
                  </button>
                )}

                <input
                  id="leo-voice-composer-input"
                  type="text"
                  value={typedValue}
                  onFocus={() => onCancelAutoListen?.()}
                  onChange={(e) => setTypedValue(e.target.value)}
                  placeholder={
                    recognitionSupported
                      ? 'Tulis ke Leo atau minta lagu...'
                      : 'Tulis curhat atau perintah musik untuk Leo...'
                  }
                  className="flex-1 min-w-0 h-10 px-3 bg-transparent text-xs text-[#F4F7F4] placeholder:text-[#78827B] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!typedValue.trim()}
                  aria-label="Kirim curhat atau perintah ke Leo"
                  className={`w-10 h-10 rounded-full flex items-center justify-center cursor-pointer shrink-0 transition-all active:scale-95 ${
                    typedValue.trim()
                      ? 'bg-[#2563EB] hover:bg-[#3B82F6] text-white'
                      : 'bg-white/[0.08] text-white/40 cursor-not-allowed'
                  }`}
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>
        </motion.div>
      )}
    </>
  );
};
