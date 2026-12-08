import React, { useEffect, useRef, useState } from 'react';
import { Activity, Headphones, ShieldCheck, Square, Volume2, Waves, X } from 'lucide-react';
import { triggerHaptic } from '../utils/appPreferences';

interface SoundcheckModalProps {
  open: boolean;
  safeListeningEnabled: boolean;
  onToggleSafeListening: () => void;
  listeningMinutesToday: number;
  onClose: () => void;
}

type TestKind = 'left' | 'right' | 'center' | 'subbass' | 'sweep' | null;

/**
 * TAKT v5.0 Signature — Soundcheck & Ear-Safety Lab.
 * Built-in Web Audio API headphone/TWS precision diagnostics:
 * - Left / Right / Center stereo balance test
 * - Sub-Bass 30Hz–120Hz driver response test
 * - Full-range 20Hz–20kHz logarithmic frequency sweep
 * - Safe Listening Guard (hearing health duration monitor)
 */
export const SoundcheckModal: React.FC<SoundcheckModalProps> = ({
  open,
  safeListeningEnabled,
  onToggleSafeListening,
  listeningMinutesToday,
  onClose,
}) => {
  const [activeTest, setActiveTest] = useState<TestKind>(null);
  const [currentFreqHz, setCurrentFreqHz] = useState<number>(440);
  const ctxRef = useRef<AudioContext | null>(null);
  const oscRef = useRef<OscillatorNode | null>(null);
  const stopTimerRef = useRef<number | null>(null);

  const stopTest = () => {
    if (stopTimerRef.current) {
      window.clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
    try {
      oscRef.current?.stop();
      oscRef.current?.disconnect();
    } catch {
      // Ignore
    }
    oscRef.current = null;
    setActiveTest(null);
  };

  useEffect(() => {
    if (!open) stopTest();
    return () => stopTest();
  }, [open]);

  if (!open) return null;

  const runToneTest = (kind: Exclude<TestKind, null>) => {
    stopTest();
    triggerHaptic(8);
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!ctxRef.current) {
      ctxRef.current = new AudioCtx();
    }
    const ctx = ctxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;

    osc.type = 'sine';
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.08);

    let durationSec = 2.5;
    if (kind === 'left') {
      osc.frequency.setValueAtTime(440, now);
      setCurrentFreqHz(440);
      if (panner) panner.pan.setValueAtTime(-1, now);
    } else if (kind === 'right') {
      osc.frequency.setValueAtTime(440, now);
      setCurrentFreqHz(440);
      if (panner) panner.pan.setValueAtTime(1, now);
    } else if (kind === 'center') {
      osc.frequency.setValueAtTime(523.25, now);
      setCurrentFreqHz(523);
      if (panner) panner.pan.setValueAtTime(0, now);
    } else if (kind === 'subbass') {
      durationSec = 4.5;
      osc.frequency.setValueAtTime(30, now);
      osc.frequency.exponentialRampToValueAtTime(120, now + durationSec);
      setCurrentFreqHz(60);
    } else if (kind === 'sweep') {
      durationSec = 6.0;
      osc.frequency.setValueAtTime(20, now);
      osc.frequency.exponentialRampToValueAtTime(20000, now + durationSec);
      setCurrentFreqHz(1000);
    }

    gain.gain.setValueAtTime(0.22, now + durationSec - 0.15);
    gain.gain.linearRampToValueAtTime(0.0001, now + durationSec);

    if (panner) {
      osc.connect(panner);
      panner.connect(gain);
    } else {
      osc.connect(gain);
    }
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + durationSec);
    oscRef.current = osc;
    setActiveTest(kind);

    stopTimerRef.current = window.setTimeout(() => {
      setActiveTest(null);
      oscRef.current = null;
    }, durationSec * 1000 + 80);
  };

  const earStatus =
    listeningMinutesToday >= 120
      ? 'Disarankan istirahat telinga 10 menit'
      : listeningMinutesToday >= 60
        ? 'Durasi aman — jaga volume di bawah 75%'
        : 'Kondisi telinga optimal';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ReFourX Soundcheck & Ear-Safety Lab"
      onClick={onClose}
      className="fixed inset-0 z-[92] bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl bg-[#090909] border border-white/[0.10] p-5 sm:p-6 space-y-5 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Headphones className="w-5 h-5 text-[#FFFFFF]" />
            <div>
              <h2 className="font-display text-lg font-bold text-[#FFFFFF]">
                ReFourX Soundcheck &amp; Ear-Safety Lab
              </h2>
              <p className="text-xs text-white/55">
                Uji kualitas earphone / TWS / speaker dan jaga kesehatan pendengaranmu
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Soundcheck"
            className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-white/75 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Stereo Channel Test (L / C / R) */}
        <div className="rounded-2xl bg-[#141414] border border-white/[0.08] p-4 space-y-3">
          <p className="text-xs font-bold text-[#FFFFFF] inline-flex items-center gap-1.5">
            <Volume2 className="w-4 h-4 text-[#FFFFFF]" />
            <span>Uji Saluran Stereo (Kiri / Tengah / Kanan)</span>
          </p>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['left', 'Kiri (L)'],
                ['center', 'Tengah (C)'],
                ['right', 'Kanan (R)'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => runToneTest(k)}
                className={`h-10 rounded-full text-xs font-bold cursor-pointer transition-colors ${
                  activeTest === k
                    ? 'bg-[#FFFFFF] text-[#090909]'
                    : 'bg-[#090909] border border-white/10 text-[#FFFFFF] hover:border-[#FFFFFF]/50'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {/* Driver Frequency Tests */}
        <div className="rounded-2xl bg-[#141414] border border-white/[0.08] p-4 space-y-3">
          <p className="text-xs font-bold text-[#FFFFFF] inline-flex items-center gap-1.5">
            <Waves className="w-4 h-4 text-[#FFFFFF]" />
            <span>Uji Rentang Frekuensi Driver</span>
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => runToneTest('subbass')}
              className={`h-11 px-4 rounded-2xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                activeTest === 'subbass'
                  ? 'bg-[#FFFFFF] text-[#090909]'
                  : 'bg-[#090909] border border-white/10 text-[#FFFFFF] hover:border-[#FFFFFF]/50'
              }`}
            >
              <Activity className="w-4 h-4" />
              <span>Sub-Bass 30Hz – 120Hz</span>
            </button>
            <button
              type="button"
              onClick={() => runToneTest('sweep')}
              className={`h-11 px-4 rounded-2xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                activeTest === 'sweep'
                  ? 'bg-[#FFFFFF] text-[#090909]'
                  : 'bg-[#090909] border border-white/10 text-[#FFFFFF] hover:border-[#FFFFFF]/50'
              }`}
            >
              <Waves className="w-4 h-4" />
              <span>Sweep 20Hz – 20kHz</span>
            </button>
          </div>
          {activeTest && (
            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-[#FFFFFF] font-mono">
                Sedang menguji: {activeTest.toUpperCase()} (~{currentFreqHz} Hz)
              </span>
              <button
                type="button"
                onClick={stopTest}
                className="h-8 px-3 rounded-full bg-rose-500/20 text-rose-300 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>Hentikan</span>
              </button>
            </div>
          )}
        </div>

        {/* Safe Listening Guard */}
        <div className="rounded-2xl bg-[#141414] border border-[#FFFFFF]/25 p-4 flex items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-bold text-[#FFFFFF] inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#FFFFFF]" />
              <span>Safe Listening Guard</span>
            </p>
            <p className="text-[11px] text-white/60">
              Sesi hari ini: <strong className="text-[#FFFFFF]">{listeningMinutesToday} menit</strong> · {earStatus}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={safeListeningEnabled}
            onClick={onToggleSafeListening}
            className={`h-8 px-4 rounded-full text-xs font-bold shrink-0 cursor-pointer transition-colors ${
              safeListeningEnabled
                ? 'bg-[#FFFFFF] text-[#090909]'
                : 'bg-white/[0.08] text-white/65'
            }`}
          >
            {safeListeningEnabled ? 'Aktif' : 'Mati'}
          </button>
        </div>
      </div>
    </div>
  );
};
