import React from 'react';
import { Film, Layers, Sparkles } from 'lucide-react';
import {
  AESTHETIC_USER_VIDEO_PRESET,
  EDITORIAL_STUDIO_PRESETS,
  type EditorialStudioPresetId,
} from '../../services/studioViralPresets';
import { triggerHaptic } from '../../utils/appPreferences';

export interface StudioPresetGalleryProps {
  aestheticVideoActive: boolean;
  activeEditorialPresetId: EditorialStudioPresetId | null;
  onSelectAestheticUserVideo: () => void;
  onSelectEditorialPreset: (presetId: EditorialStudioPresetId) => void;
  onOpenMultiSongPoster: () => void;
}

/**
 * Clean editorial preset launcher inside ReFourX Studio:
 * - Flagship "Aesthetic Video + Lirik" (user gallery video/photo + natural film grading)
 * - 4 curated editorial presets (zero neon clutter)
 * - Multi-Song Poster Editor (1-5 song cards on personal photo/video)
 */
export const StudioPresetGallery: React.FC<StudioPresetGalleryProps> = ({
  aestheticVideoActive,
  activeEditorialPresetId,
  onSelectAestheticUserVideo,
  onSelectEditorialPreset,
  onOpenMultiSongPoster,
}) => {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">
          Mode Editorial ReFourX
        </p>
        <button
          type="button"
          onClick={() => {
            triggerHaptic(6);
            onOpenMultiSongPoster();
          }}
          className="h-7 px-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] border border-white/12 text-[10.5px] font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Layers className="w-3 h-3 text-[#C4F135]" />
          <span>Poster 1–5 Lagu</span>
        </button>
      </div>

      {/* Primary Hero Mode: Aesthetic Video + Lirik */}
      <button
        type="button"
        onClick={() => {
          triggerHaptic(8);
          onSelectAestheticUserVideo();
        }}
        className={`w-full rounded-2xl p-3 border text-left transition-colors cursor-pointer ${
          aestheticVideoActive
            ? 'bg-[#171D19] border-[#C4F135]'
            : 'bg-[#121713] border-white/[0.08] hover:border-white/[0.16]'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Film className="w-3.5 h-3.5 text-[#C4F135] shrink-0" />
              <span className="text-xs font-bold text-white truncate">
                {AESTHETIC_USER_VIDEO_PRESET.label}
              </span>
            </div>
            <p className="text-[11px] text-white/60 mt-0.5 leading-snug">
              {AESTHETIC_USER_VIDEO_PRESET.subtitle}
            </p>
          </div>
          <span
            className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
              aestheticVideoActive
                ? 'bg-[#C4F135] text-[#090C0A]'
                : 'bg-white/10 text-white/75'
            }`}
          >
            {aestheticVideoActive ? 'Aktif' : AESTHETIC_USER_VIDEO_PRESET.badge}
          </span>
        </div>
      </button>

      {/* Curated Editorial Presets Strip */}
      <div className="grid grid-cols-2 gap-1.5">
        {EDITORIAL_STUDIO_PRESETS.filter((p) => p.id !== 'aesthetic-user-video').map((preset) => {
          const isActive = !aestheticVideoActive && activeEditorialPresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                triggerHaptic(5);
                onSelectEditorialPreset(preset.id);
              }}
              className={`rounded-xl px-2.5 py-2 border text-left transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[#171D19] border-[#C4F135] text-[#F4F7F4]'
                  : 'bg-[#121713] border-white/[0.08] text-[#8E9690] hover:border-white/[0.16] hover:text-[#F4F7F4]'
              }`}
            >
              <div className="flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-[#C4F135]/80 shrink-0" />
                <span className="text-[11px] font-semibold truncate">{preset.label}</span>
              </div>
              <p className="text-[10px] text-white/45 truncate mt-0.5">{preset.subtitle}</p>
            </button>
          );
        })}
      </div>
    </div>
  );
};
