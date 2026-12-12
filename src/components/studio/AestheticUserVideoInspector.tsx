import React from 'react';
import {
  Crosshair,
  Film,
  Image as ImageIcon,
  Shield,
  Trash2,
  Upload,
  VolumeX,
} from 'lucide-react';
import type { BeatIntensityLevel } from '../../features/v9/studio/beatSyncAutoCut';
import {
  AESTHETIC_COLOR_GRADES,
  AESTHETIC_LYRIC_STYLES,
  getAestheticColorGradePreset,
  snapPositionToCenter,
  type AestheticUserVideoConfig,
  type AestheticVideoAspect,
  type SocialSafeZonePlatform,
} from '../../services/studio/aestheticUserVideoEngine';
import { triggerHaptic } from '../../utils/appPreferences';

export interface AestheticUserVideoInspectorProps {
  config: AestheticUserVideoConfig;
  beatIntensityLevel: BeatIntensityLevel;
  onChangeConfig: (updater: (prev: AestheticUserVideoConfig) => AestheticUserVideoConfig) => void;
  onChangeBeatIntensityLevel: (level: BeatIntensityLevel) => void;
  onAddMediaFiles: (files: FileList) => void;
  onRemoveClip: (clipId: string) => void;
}

const ASPECT_OPTIONS: ReadonlyArray<{ id: AestheticVideoAspect; label: string }> = [
  { id: '9:16', label: '9:16 Reels' },
  { id: '4:5', label: '4:5 IG' },
  { id: '1:1', label: '1:1 Feed' },
  { id: '16:9', label: '16:9 Wide' },
];

const SAFE_ZONE_OPTIONS: ReadonlyArray<{ id: SocialSafeZonePlatform; label: string }> = [
  { id: 'none', label: 'Off' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'reels', label: 'IG Reels' },
  { id: 'shorts', label: 'YT Shorts' },
];

const BEAT_INTENSITY_OPTIONS: ReadonlyArray<{ id: BeatIntensityLevel; label: string }> = [
  { id: 'subtle', label: 'Halus' },
  { id: 'medium', label: 'Sedang' },
  { id: 'bold', label: 'Tegas' },
];

/**
 * Full non-destructive inspector for "Aesthetic Video + Lirik":
 * multi-clip gallery import, Smart Crop, 4 natural film grades, 5 editorial lyric styles,
 * drag/snap-to-center lyric placement, Safe Zone overlay, and Beat Intensity selector.
 */
export const AestheticUserVideoInspector: React.FC<AestheticUserVideoInspectorProps> = ({
  config,
  beatIntensityLevel,
  onChangeConfig,
  onChangeBeatIntensityLevel,
  onAddMediaFiles,
  onRemoveClip,
}) => {
  const handlePositionPadPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const rawX = Math.max(0.12, Math.min(0.88, (e.clientX - rect.left) / rect.width));
    const rawY = Math.max(0.15, Math.min(0.85, (e.clientY - rect.top) / rect.height));
    const snapped = snapPositionToCenter(rawX, rawY, 0.045);
    onChangeConfig((prev) => ({
      ...prev,
      overlay: {
        ...prev.overlay,
        posX: snapped.posX,
        posY: snapped.posY,
      },
    }));
  };

  return (
    <div className="space-y-4">
      {/* 1. User Video / Photo Importer */}
      <div className="rounded-2xl bg-[#101411] border border-white/10 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-white/85">Klip Video / Foto Galeri</span>
          <label className="h-7 px-2.5 rounded-lg bg-[#C4F135] hover:bg-[#d2f958] text-[#090C0A] text-[10.5px] font-extrabold inline-flex items-center gap-1 cursor-pointer">
            <Upload className="w-3 h-3" />
            <span>Impor Klip</span>
            <input
              type="file"
              accept="video/mp4,video/quicktime,video/webm,image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onAddMediaFiles(e.target.files);
                }
                e.target.value = '';
              }}
            />
          </label>
        </div>

        {config.clips.length === 0 ? (
          <p className="text-[11px] text-white/50 leading-relaxed">
            Pilih 1 atau beberapa video (.mp4, .mov, .webm) atau foto pribadi untuk latar lirik
            bergaya film editorial.
          </p>
        ) : (
          <div className="space-y-1.5 max-h-28 overflow-y-auto no-scrollbar">
            {config.clips.map((clip, idx) => (
              <div
                key={clip.id}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.04] border border-white/10"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {clip.kind === 'video' ? (
                    <Film className="w-3.5 h-3.5 text-[#C4F135] shrink-0" />
                  ) : (
                    <ImageIcon className="w-3.5 h-3.5 text-white/70 shrink-0" />
                  )}
                  <span className="text-[11px] text-white/85 truncate">
                    {idx + 1}. {clip.name}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveClip(clip.id)}
                  aria-label={`Hapus klip ${clip.name}`}
                  className="p-1 rounded-md text-white/45 hover:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Smart Crop Aspect + Auto Mute Toggle */}
        <div className="grid grid-cols-4 gap-1 pt-1">
          {ASPECT_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                triggerHaptic(4);
                onChangeConfig((prev) => ({ ...prev, aspect: opt.id }));
              }}
              className={`h-7 rounded-lg text-[10px] font-bold cursor-pointer ${
                config.aspect === opt.id
                  ? 'bg-[#C4F135] text-[#090C0A]'
                  : 'bg-white/[0.06] text-white/75 hover:bg-white/[0.12]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <label className="flex items-center justify-between gap-2 pt-1 text-[11px] text-white/75 cursor-pointer">
          <span className="inline-flex items-center gap-1.5">
            <VolumeX className="w-3.5 h-3.5 text-[#C4F135]" />
            Bisukan audio asli video otomatis
          </span>
          <input
            type="checkbox"
            checked={config.grade.muteOriginalAudio}
            onChange={(e) =>
              onChangeConfig((prev) => ({
                ...prev,
                grade: { ...prev.grade, muteOriginalAudio: e.target.checked },
              }))
            }
            className="accent-[#C4F135]"
          />
        </label>
      </div>

      {/* 2. 4 Natural Film Color Grades + Sliders */}
      <div className="rounded-2xl bg-[#101411] border border-white/10 p-3 space-y-2.5">
        <p className="text-[11px] font-bold text-white/85">Color Grading Film Alami</p>
        <div className="grid grid-cols-2 gap-1.5">
          {AESTHETIC_COLOR_GRADES.map((grade) => {
            const active = config.grade.gradeId === grade.id;
            return (
              <button
                key={grade.id}
                type="button"
                onClick={() => {
                  triggerHaptic(5);
                  const preset = getAestheticColorGradePreset(grade.id);
                  onChangeConfig((prev) => ({
                    ...prev,
                    grade: {
                      ...prev.grade,
                      gradeId: grade.id,
                      filmGrain: preset.defaultGrain,
                      exposure: preset.defaultExposure,
                      vignette: preset.defaultVignette,
                      playbackRate: preset.defaultPlaybackRate,
                    },
                  }));
                }}
                className={`rounded-xl px-2.5 py-2 border text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-[#C4F135]/70 bg-[#C4F135]/12 text-white'
                    : 'border-white/10 bg-white/[0.03] text-white/75 hover:border-white/22'
                }`}
              >
                <div className="text-[11px] font-semibold truncate">{grade.name}</div>
                <div className="text-[9.5px] text-white/45 truncate">{grade.subtitle}</div>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-x-3 gap-y-2 pt-1">
          <label className="space-y-0.5 block">
            <div className="flex justify-between text-[10px] text-white/60">
              <span>Intensitas Grade</span>
              <span className="font-mono text-white/85">
                {Math.round(config.grade.intensity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(config.grade.intensity * 100)}
              onChange={(e) =>
                onChangeConfig((prev) => ({
                  ...prev,
                  grade: { ...prev.grade, intensity: Number(e.target.value) / 100 },
                }))
              }
              className="w-full accent-[#C4F135]"
            />
          </label>
          <label className="space-y-0.5 block">
            <div className="flex justify-between text-[10px] text-white/60">
              <span>Film Grain</span>
              <span className="font-mono text-white/85">
                {Math.round(config.grade.filmGrain * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(config.grade.filmGrain * 100)}
              onChange={(e) =>
                onChangeConfig((prev) => ({
                  ...prev,
                  grade: { ...prev.grade, filmGrain: Number(e.target.value) / 100 },
                }))
              }
              className="w-full accent-[#C4F135]"
            />
          </label>
          <label className="space-y-0.5 block">
            <div className="flex justify-between text-[10px] text-white/60">
              <span>Exposure</span>
              <span className="font-mono text-white/85">
                {config.grade.exposure > 0
                  ? `+${Math.round(config.grade.exposure * 100)}`
                  : Math.round(config.grade.exposure * 100)}
              </span>
            </div>
            <input
              type="range"
              min={-50}
              max={50}
              value={Math.round(config.grade.exposure * 100)}
              onChange={(e) =>
                onChangeConfig((prev) => ({
                  ...prev,
                  grade: { ...prev.grade, exposure: Number(e.target.value) / 100 },
                }))
              }
              className="w-full accent-[#C4F135]"
            />
          </label>
          <label className="space-y-0.5 block">
            <div className="flex justify-between text-[10px] text-white/60">
              <span>Vignette</span>
              <span className="font-mono text-white/85">
                {Math.round(config.grade.vignette * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(config.grade.vignette * 100)}
              onChange={(e) =>
                onChangeConfig((prev) => ({
                  ...prev,
                  grade: { ...prev.grade, vignette: Number(e.target.value) / 100 },
                }))
              }
              className="w-full accent-[#C4F135]"
            />
          </label>
        </div>
      </div>

      {/* 3. 5 Editorial Lyric Styles + Snap-to-Center Position Pad */}
      <div className="rounded-2xl bg-[#101411] border border-white/10 p-3 space-y-2.5">
        <p className="text-[11px] font-bold text-white/85">Gaya Lirik Editorial &amp; Posisi</p>
        <div className="space-y-1">
          {AESTHETIC_LYRIC_STYLES.map((style) => {
            const active = config.overlay.styleId === style.id;
            return (
              <button
                key={style.id}
                type="button"
                onClick={() => {
                  triggerHaptic(4);
                  onChangeConfig((prev) => ({
                    ...prev,
                    overlay: { ...prev.overlay, styleId: style.id },
                  }));
                }}
                className={`w-full px-2.5 py-1.5 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer ${
                  active
                    ? 'border-[#C4F135]/70 bg-[#C4F135]/12 text-white'
                    : 'border-white/10 bg-white/[0.03] text-white/75 hover:border-white/22'
                }`}
              >
                <span className="text-[11px] font-semibold truncate">{style.label}</span>
                <span className="text-[10px] text-white/45 truncate">{style.description}</span>
              </button>
            );
          })}
        </div>

        {/* Interactive Drag / Tap XY Snap-to-Center Pad */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10px] text-white/55">
            <span className="inline-flex items-center gap-1">
              <Crosshair className="w-3 h-3 text-[#C4F135]" />
              Geser posisi lirik (auto snap tengah)
            </span>
            <button
              type="button"
              onClick={() =>
                onChangeConfig((prev) => ({
                  ...prev,
                  overlay: { ...prev.overlay, posX: 0.5, posY: 0.72 },
                }))
              }
              className="text-[#C4F135] hover:underline cursor-pointer"
            >
              Reset Tengah
            </button>
          </div>
          <div
            role="slider"
            aria-label="Posisi overlay lirik"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(config.overlay.posY * 100)}
            tabIndex={0}
            onPointerDown={handlePositionPadPointer}
            onPointerMove={(e) => {
              if (e.buttons === 1) handlePositionPadPointer(e);
            }}
            className="relative h-20 rounded-xl bg-[#070A08] border border-white/12 overflow-hidden touch-none cursor-crosshair"
          >
            <div className="absolute inset-y-0 left-1/2 w-px bg-white/15 pointer-events-none" />
            <div className="absolute inset-x-0 top-1/2 h-px bg-white/15 pointer-events-none" />
            <div
              className="absolute w-3.5 h-3.5 -ml-[7px] -mt-[7px] rounded-full bg-[#C4F135] ring-4 ring-[#C4F135]/25 pointer-events-none"
              style={{
                left: `${config.overlay.posX * 100}%`,
                top: `${config.overlay.posY * 100}%`,
              }}
            />
          </div>
        </div>

        {/* Mini Track Card & Subtle Watermark */}
        <div className="grid grid-cols-2 gap-2 pt-1">
          <label className="flex items-center gap-2 text-[11px] text-white/75 cursor-pointer">
            <input
              type="checkbox"
              checked={config.overlay.showMiniTrackCard}
              onChange={(e) =>
                onChangeConfig((prev) => ({
                  ...prev,
                  overlay: { ...prev.overlay, showMiniTrackCard: e.target.checked },
                }))
              }
              className="accent-[#C4F135]"
            />
            <span>Kartu Mini Lagu</span>
          </label>
          <label className="flex items-center gap-2 text-[11px] text-white/75 cursor-pointer">
            <input
              type="checkbox"
              checked={config.overlay.showReFourXWatermark}
              onChange={(e) =>
                onChangeConfig((prev) => ({
                  ...prev,
                  overlay: { ...prev.overlay, showReFourXWatermark: e.target.checked },
                }))
              }
              className="accent-[#C4F135]"
            />
            <span>Watermark Tipis</span>
          </label>
        </div>
      </div>

      {/* 4. Safe Zone Overlay & Beat Intensity */}
      <div className="rounded-2xl bg-[#101411] border border-white/10 p-3 space-y-2.5">
        <div className="space-y-1.5">
          <span className="text-[11px] font-bold text-white/85 inline-flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-[#C4F135]" />
            Panduan Safe Zone Sosial
          </span>
          <div className="grid grid-cols-4 gap-1">
            {SAFE_ZONE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  onChangeConfig((prev) => ({
                    ...prev,
                    overlay: { ...prev.overlay, safeZonePlatform: opt.id },
                  }))
                }
                className={`h-7 rounded-lg text-[10px] font-bold cursor-pointer ${
                  config.overlay.safeZonePlatform === opt.id
                    ? 'bg-[#C4F135] text-[#090C0A]'
                    : 'bg-white/[0.06] text-white/75 hover:bg-white/[0.12]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5 pt-1 border-t border-white/[0.07]">
          <span className="text-[11px] font-bold text-white/85">
            Intensitas Potongan Beat (Spectral Flux)
          </span>
          <div className="grid grid-cols-3 gap-1">
            {BEAT_INTENSITY_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  triggerHaptic(4);
                  onChangeBeatIntensityLevel(opt.id);
                }}
                className={`h-7 rounded-lg text-[10.5px] font-bold cursor-pointer ${
                  beatIntensityLevel === opt.id
                    ? 'bg-[#C4F135] text-[#090C0A]'
                    : 'bg-white/[0.06] text-white/75 hover:bg-white/[0.12]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
