import React from 'react';
import {
  Camera,
  FlipHorizontal2,
  Mic,
  RefreshCw,
  Sun,
  Timer,
  Zap,
  ZapOff,
} from 'lucide-react';
import {
  CAM_TIMER_OPTIONS,
  type CamProCaptureMode,
  type CamTimerOption,
} from '../../services/cam/camProControls';
import type { CameraFacingMode } from '../../services/cam/cameraCapture';
import { triggerHaptic } from '../../utils/appPreferences';

export interface CamControlsBarProps {
  facingMode: CameraFacingMode;
  torchSupported: boolean;
  torchOn: boolean;
  timerSeconds: CamTimerOption;
  exposureEv: number;
  proMode: CamProCaptureMode;
  mirrorPreview: boolean;
  includeMic: boolean;
  micVuLevel: number;
  recording: boolean;
  onFlipCamera: () => void;
  onToggleTorch: () => void;
  onCycleTimer: (next: CamTimerOption) => void;
  onChangeExposure: (ev: number) => void;
  onChangeProMode: (mode: CamProCaptureMode) => void;
  onToggleMirror: () => void;
  onCaptureSinglePhoto: () => void;
}

const MODE_LABELS: ReadonlyArray<{ id: CamProCaptureMode; label: string }> = [
  { id: 'video', label: 'Video' },
  { id: 'multi-clip', label: 'Multi-Klip' },
  { id: 'photo', label: 'Foto + Lirik' },
];

/**
 * Modular ReFourX Cam Pro controls bar:
 * Front/Back flip, Flash/Torch, Timer (0/3/5/10s), Exposure EV slider,
 * Video / Multi-Clip / Photo+Lyric mode switcher, Front Mirror (keeps lyrics upright),
 * and thin real-time Microphone VU meter.
 */
export const CamControlsBar: React.FC<CamControlsBarProps> = ({
  facingMode,
  torchSupported,
  torchOn,
  timerSeconds,
  exposureEv,
  proMode,
  mirrorPreview,
  includeMic,
  micVuLevel,
  recording,
  onFlipCamera,
  onToggleTorch,
  onCycleTimer,
  onChangeExposure,
  onChangeProMode,
  onToggleMirror,
  onCaptureSinglePhoto,
}) => {
  const handleNextTimer = () => {
    const idx = CAM_TIMER_OPTIONS.indexOf(timerSeconds);
    const next = CAM_TIMER_OPTIONS[(idx + 1) % CAM_TIMER_OPTIONS.length];
    triggerHaptic(5);
    onCycleTimer(next);
  };

  return (
    <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-3 space-y-2.5">
      {/* Capture Mode Switcher */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0B0F0C] border border-white/[0.08]">
        {MODE_LABELS.map((m) => (
          <button
            key={m.id}
            type="button"
            disabled={recording}
            onClick={() => {
              triggerHaptic(5);
              onChangeProMode(m.id);
            }}
            className={`h-7 rounded-lg text-[10.5px] font-bold transition-colors cursor-pointer disabled:opacity-45 ${
              proMode === m.id
                ? 'bg-[#C4F135] text-[#090C0A]'
                : 'text-white/70 hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* Hardware Controls Row */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={recording}
          onClick={() => {
            triggerHaptic(6);
            onFlipCamera();
          }}
          aria-label="Putar kamera depan atau belakang"
          className="h-8 px-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] disabled:opacity-45 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5 text-[#C4F135]" />
          <span>{facingMode === 'user' ? 'Depan' : 'Belakang'}</span>
        </button>

        {torchSupported && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic(5);
              onToggleTorch();
            }}
            aria-label={torchOn ? 'Matikan flash kamera' : 'Nyalakan flash kamera'}
            className={`h-8 px-2.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
              torchOn
                ? 'bg-[#C4F135] text-[#090C0A]'
                : 'bg-white/[0.08] hover:bg-white/[0.15] text-white'
            }`}
          >
            {torchOn ? <Zap className="w-3.5 h-3.5" /> : <ZapOff className="w-3.5 h-3.5" />}
            <span>Flash</span>
          </button>
        )}

        <button
          type="button"
          disabled={recording}
          onClick={handleNextTimer}
          aria-label="Atur timer hitung mundur kamera"
          className="h-8 px-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] disabled:opacity-45 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
        >
          <Timer className="w-3.5 h-3.5 text-[#C4F135]" />
          <span>{timerSeconds === 0 ? 'Timer Off' : `${timerSeconds}d`}</span>
        </button>

        {facingMode === 'user' && (
          <button
            type="button"
            disabled={recording}
            onClick={() => {
              triggerHaptic(5);
              onToggleMirror();
            }}
            title="Cerminkan kamera depan tanpa membalik teks lirik"
            className={`h-8 px-2.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
              mirrorPreview
                ? 'bg-[#C4F135]/20 border border-[#C4F135]/50 text-[#C4F135]'
                : 'bg-white/[0.08] text-white/75'
            }`}
          >
            <FlipHorizontal2 className="w-3.5 h-3.5" />
            <span>Cermin (Teks Tegak)</span>
          </button>
        )}

        {proMode === 'photo' && (
          <button
            type="button"
            disabled={recording}
            onClick={() => {
              triggerHaptic(8);
              onCaptureSinglePhoto();
            }}
            className="h-8 px-3 rounded-xl bg-[#C4F135] hover:bg-[#d3fa5c] text-[#090C0A] text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer ml-auto"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Jepret Foto + Lirik</span>
          </button>
        )}
      </div>

      {/* Exposure Slider + Thin Mic VU Meter */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 border-t border-white/[0.07]">
        <label className="space-y-0.5 block">
          <div className="flex items-center justify-between text-[10px] text-white/60">
            <span className="inline-flex items-center gap-1">
              <Sun className="w-3 h-3 text-[#C4F135]" />
              Exposure EV
            </span>
            <span className="font-mono text-white/85">
              {exposureEv > 0 ? `+${exposureEv.toFixed(1)}` : exposureEv.toFixed(1)} EV
            </span>
          </div>
          <input
            type="range"
            min={-2}
            max={2}
            step={0.1}
            value={exposureEv}
            onChange={(e) => onChangeExposure(Number(e.target.value))}
            aria-label="Kompensasi pencahayaan kamera"
            className="w-full accent-[#C4F135]"
          />
        </label>

        {/* Thin Mic VU Meter */}
        <div className="space-y-1 flex flex-col justify-center">
          <div className="flex items-center justify-between text-[10px] text-white/60">
            <span className="inline-flex items-center gap-1">
              <Mic className="w-3 h-3 text-[#C4F135]" />
              Level Mikrofon
            </span>
            <span className="font-mono text-white/75">
              {includeMic ? `${Math.round(micVuLevel * 100)}%` : 'Nonaktif'}
            </span>
          </div>
          <div
            role="meter"
            aria-label="Meteran level mikrofon"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={includeMic ? Math.round(micVuLevel * 100) : 0}
            className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden"
          >
            <div
              className="h-full rounded-full bg-[#C4F135] transition-[width] duration-75"
              style={{ width: `${includeMic ? Math.round(micVuLevel * 100) : 0}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
