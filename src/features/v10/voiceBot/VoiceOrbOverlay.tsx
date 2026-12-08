import React, { useState } from 'react';
import {
  Bluetooth,
  Headphones,
  Keyboard,
  Mic,
  MicOff,
  Send,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { VoiceAudioRouteInfo, VoiceEngineStatus } from './voiceEngine';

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
  onActivateListening: () => void;
  onCancelListening: () => void;
  onToggleHandsFree: () => void;
  onToggleTts: () => void;
  onSubmitTypedCommand: (command: string) => void;
}

const WAVE_BAR_HEIGHTS = [0.42, 0.85, 1.0, 0.68, 0.92, 0.54, 0.78];

/**
 * Responsive Editorial Voice Soundwave Pill + Floating X Orb Trigger:
 * - Warm Obsidian (#0B0F0C / #121713) with Crisp Electric Lime (#C4F135) accents (no blurry neon glow).
 * - Compact thumb-zone overlay when X is listening/processing/speaking or when user opens typed fallback.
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
  onActivateListening,
  onCancelListening,
  onToggleHandsFree,
  onToggleTts,
  onSubmitTypedCommand,
}) => {
  const [typedOpen, setTypedOpen] = useState(false);
  const [typedValue, setTypedValue] = useState('');

  const isOverlayExpanded =
    status === 'listening' ||
    status === 'processing' ||
    status === 'speaking' ||
    status === 'error' ||
    typedOpen;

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

  return (
    <>
      {/* Compact Global "X" Trigger Button (bottom-right thumb zone, above bottom nav/mini player) */}
      {!isOverlayExpanded && (
        <div className="fixed right-4 bottom-[calc(env(safe-area-inset-bottom,0px)+136px)] md:bottom-24 z-[64] flex items-center gap-2">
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
                ? 'Asisten Suara X aktif siaga — ketuk untuk bicara'
                : 'Aktifkan Asisten Suara X'
            }
            title={
              screenOffStandbyActive
                ? 'Asisten X Siaga Layar Mati ("Hello X" / "Halo X") · Ketuk untuk bicara'
                : handsFreeEnabled
                  ? 'Asisten X Siaga ("Hello X" / "Halo X") · Ketuk untuk bicara'
                  : 'Ketuk untuk bicara dengan Asisten X'
            }
            className={`min-h-[46px] min-w-[46px] px-3.5 rounded-full border transition-transform active:scale-95 flex items-center gap-2 cursor-pointer shadow-lg ${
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

      {/* Active Voice Soundwave Pill Overlay */}
      {isOverlayExpanded && (
        <div
          role="dialog"
          aria-live="polite"
          aria-label="Asisten Suara ReFourX X"
          className="fixed inset-x-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 bottom-[calc(env(safe-area-inset-bottom,0px)+82px)] md:bottom-8 z-[88] sm:w-[460px] max-w-[calc(100vw-24px)]"
        >
          <div className="rounded-3xl bg-[#0E130F]/96 backdrop-blur-xl border border-white/[0.12] shadow-[0_24px_70px_rgba(0,0,0,0.78)] p-4 space-y-3">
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
                            ? 'X Berbicara...'
                            : status === 'error'
                              ? 'Asisten X'
                              : 'Asisten Suara X'}
                    </span>

                    {/* Crisp GPU-composited electric lime soundwave bars */}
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

                  {/* Clean unboxed editorial metadata */}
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
                  onClick={() => setTypedOpen((v) => !v)}
                  aria-label="Ketik perintah suara"
                  title="Ketik perintah untuk X"
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-[#F4F7F4] flex items-center justify-center cursor-pointer"
                >
                  <Keyboard className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTypedOpen(false);
                    onCancelListening();
                  }}
                  aria-label="Tutup panel Asisten X"
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-[#F4F7F4] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Live Transcript / Feedback / Error */}
            {(transcript || feedbackText || errorText) && (
              <div className="rounded-2xl bg-[#0B0F0C] border border-white/[0.07] px-3.5 py-2.5 text-xs space-y-1">
                {transcript && (
                  <p className="text-[#F4F7F4] font-medium">&ldquo;{transcript}&rdquo;</p>
                )}
                {feedbackText && <p className="text-[#C4F135]">{feedbackText}</p>}
                {errorText && <p className="text-rose-300">{errorText}</p>}
              </div>
            )}

            {/* Global Hands-Free Wake-Word Toggle Row */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                onClick={onToggleHandsFree}
                aria-pressed={handsFreeEnabled}
                className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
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
                Contoh: &ldquo;Putar lagu...&rdquo; · &ldquo;Lanjut&rdquo;
              </span>
            </div>

            {/* Typed Fallback Command Input */}
            {(typedOpen || !recognitionSupported || status === 'error') && (
              <form onSubmit={handleSubmit} className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={typedValue}
                  onChange={(e) => setTypedValue(e.target.value)}
                  placeholder='Ketik perintah (mis. "X, putar lagu Hati-Hati di Jalan" atau "next")...'
                  className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#0B0F0C] border border-white/[0.12] text-xs text-[#F4F7F4] placeholder:text-[#A1A8A3]/70 focus:outline-none focus:border-[#C4F135]"
                />
                <button
                  type="submit"
                  disabled={!typedValue.trim()}
                  aria-label="Kirim perintah ke X"
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-[#C4F135] text-[#0B0F0C] disabled:opacity-40 flex items-center justify-center cursor-pointer shrink-0"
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
