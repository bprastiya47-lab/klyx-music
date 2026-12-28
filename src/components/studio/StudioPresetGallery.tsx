import React, { useMemo, useState } from 'react';
import { Check, Film, Layers } from 'lucide-react';
import {
  AESTHETIC_USER_VIDEO_PRESET,
  EDITORIAL_STUDIO_PRESETS,
  STUDIO_TEMPLATE_VISUAL_META,
  type EditorialStudioPresetId,
  type StudioPresetCategory,
  type StudioTemplateVisualMeta,
} from '../../services/studioViralPresets';
import type { ReelsTemplateId } from '../../services/studioVideoEngine';
import { triggerHaptic } from '../../utils/appPreferences';

export interface StudioTemplateListItem {
  id: ReelsTemplateId;
  label: string;
  subtitle: string;
}

export interface StudioPresetGalleryProps {
  aestheticVideoActive: boolean;
  activeEditorialPresetId: EditorialStudioPresetId | null;
  onSelectAestheticUserVideo: () => void;
  onSelectEditorialPreset: (presetId: EditorialStudioPresetId) => void;
  onOpenMultiSongPoster: () => void;
  templates?: readonly StudioTemplateListItem[];
  activeTemplateId?: ReelsTemplateId;
  onSelectTemplate?: (templateId: ReelsTemplateId) => void;
}

const PRESET_CATEGORIES: readonly { id: StudioPresetCategory; label: string }[] = [
  { id: 'semua', label: 'Semua' },
  { id: 'editorial', label: 'Editorial' },
  { id: 'analog', label: 'Analog' },
  { id: 'sosial', label: 'Sosial' },
  { id: 'kinetik', label: 'Kinetik' },
];

const PresetMiniGlyph: React.FC<{ meta: StudioTemplateVisualMeta }> = ({ meta }) => {
  const { previewKind, swatchAccent, swatchInk } = meta;

  switch (previewKind) {
    case 'vinyl':
      return (
        <svg viewBox="0 0 64 40" className="w-full h-full" aria-hidden="true">
          <rect x="8" y="6" width="26" height="28" rx="3" fill="rgba(255,255,255,0.12)" stroke="rgba(255,255,255,0.28)" strokeWidth="1" />
          <circle cx="40" cy="20" r="13" fill="#09090B" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
          <circle cx="40" cy="20" r="8.5" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="0.8" />
          <circle cx="40" cy="20" r="4" fill={swatchAccent} />
          <circle cx="40" cy="20" r="1.2" fill="#09090B" />
        </svg>
      );
    case 'vhs':
      return (
        <svg viewBox="0 0 64 40" className="w-full h-full" aria-hidden="true">
          <path d="M8 14V8H14M56 14V8H50M8 26V32H14M56 26V32H50" fill="none" stroke="rgba(255,255,255,0.58)" strokeWidth="1.2" />
          <circle cx="15" cy="13" r="2.2" fill={swatchAccent} />
          <rect x="20" y="11.5" width="12" height="3" rx="1" fill="rgba(255,255,255,0.65)" />
          <rect x="14" y="24" width="36" height="3" rx="1" fill="rgba(255,255,255,0.82)" />
        </svg>
      );
    case 'chat':
      return (
        <svg viewBox="0 0 64 40" className="w-full h-full" aria-hidden="true">
          <rect x="8" y="8" width="28" height="9" rx="4.5" fill="rgba(255,255,255,0.16)" />
          <rect x="24" y="21" width="32" height="10" rx="5" fill={swatchAccent} />
          <rect x="29" y="25" width="18" height="2" rx="1" fill="#080D18" />
        </svg>
      );
    case 'polaroid':
      return (
        <svg viewBox="0 0 64 40" className="w-full h-full" aria-hidden="true">
          <g transform="rotate(-6 32 20)">
            <rect x="20" y="5" width="24" height="30" rx="2" fill="#F7F5EE" />
            <rect x="23" y="8" width="18" height="17" rx="1" fill="#272420" />
            <rect x="26" y="28" width="12" height="2" rx="1" fill="#57534E" />
          </g>
        </svg>
      );
    case 'synth':
      return (
        <svg viewBox="0 0 64 40" className="w-full h-full" aria-hidden="true">
          <circle cx="32" cy="18" r="9" fill={swatchAccent} opacity="0.88" />
          <line x1="6" y1="24" x2="58" y2="24" stroke="#67E8F9" strokeWidth="1.2" />
          <line x1="16" y1="24" x2="6" y2="38" stroke="#67E8F9" strokeWidth="0.9" opacity="0.55" />
          <line x1="32" y1="24" x2="32" y2="38" stroke="#67E8F9" strokeWidth="0.9" opacity="0.55" />
          <line x1="48" y1="24" x2="58" y2="38" stroke="#67E8F9" strokeWidth="0.9" opacity="0.55" />
        </svg>
      );
    case 'magazine':
      return (
        <svg viewBox="0 0 64 40" className="w-full h-full" aria-hidden="true">
          <rect x="12" y="4" width="40" height="32" fill="none" stroke="rgba(255,255,255,0.24)" strokeWidth="1" />
          <rect x="16" y="8" width="32" height="5" rx="1" fill={swatchInk} />
          <rect x="16" y="16" width="12" height="2" rx="1" fill={swatchAccent} />
          <rect x="16" y="27" width="22" height="3" rx="1" fill="rgba(255,255,255,0.82)" />
        </svg>
      );
    case 'notes':
      return (
        <svg viewBox="0 0 64 40" className="w-full h-full" aria-hidden="true">
          <rect x="12" y="9" width="18" height="3" rx="1.5" fill={swatchAccent} />
          <rect x="12" y="17" width="38" height="6" rx="2" fill="rgba(250,204,21,0.26)" />
          <rect x="15" y="19" width="28" height="2" rx="1" fill="#FEF08A" />
          <rect x="12" y="27" width="30" height="2.5" rx="1" fill="rgba(255,255,255,0.34)" />
        </svg>
      );
    case 'cd':
      return (
        <svg viewBox="0 0 64 40" className="w-full h-full" aria-hidden="true">
          <rect x="14" y="5" width="36" height="30" rx="4" fill="rgba(255,255,255,0.07)" stroke="rgba(186,230,253,0.4)" strokeWidth="1" />
          <line x1="19" y1="7" x2="19" y2="33" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
          <circle cx="34" cy="20" r="11" fill={swatchAccent} opacity="0.72" />
          <circle cx="34" cy="20" r="3.5" fill="#0B1220" stroke="#fff" strokeWidth="0.9" />
        </svg>
      );
    case 'receipt':
      return (
        <svg viewBox="0 0 64 40" className="w-full h-full" aria-hidden="true">
          <path d="M18 6L21 4L24 6L27 4L30 6L33 4L36 6L39 4L42 6L46 4V36L42 34L39 36L36 34L33 36L30 34L27 36L24 34L21 36L18 34Z" fill="#FAF8F2" />
          <rect x="22" y="11" width="20" height="2.5" rx="1" fill="#09090B" />
          <rect x="22" y="17" width="16" height="2" rx="1" fill="#52525B" />
          <rect x="22" y="22" width="20" height="4" rx="1" fill="#09090B" />
          <rect x="24" y="29" width="16" height="2" rx="0.5" fill="#27272A" />
        </svg>
      );
    case 'terminal':
      return (
        <svg viewBox="0 0 64 40" className="w-full h-full" aria-hidden="true">
          <rect x="8" y="6" width="48" height="28" rx="4" fill="rgba(8,14,10,0.9)" stroke="rgba(37, 99, 235,0.42)" strokeWidth="1" />
          <circle cx="14" cy="11" r="1.4" fill="#F87171" />
          <circle cx="19" cy="11" r="1.4" fill="#FBBF24" />
          <circle cx="24" cy="11" r="1.4" fill="#38BDF8" />
          <rect x="13" y="18" width="22" height="2.5" rx="1" fill={swatchAccent} />
          <rect x="13" y="24" width="32" height="2" rx="1" fill="rgba(244,247,244,0.45)" />
        </svg>
      );
    case 'lockscreen':
      return (
        <svg viewBox="0 0 64 40" className="w-full h-full" aria-hidden="true">
          <rect x="22" y="7" width="20" height="6" rx="1.5" fill="rgba(255,255,255,0.88)" />
          <rect x="12" y="18" width="40" height="14" rx="4" fill="rgba(255,255,255,0.12)" stroke="rgba(255,255,255,0.22)" strokeWidth="0.9" />
          <rect x="16" y="22" width="6" height="6" rx="1.5" fill="#38BDF8" />
          <rect x="25" y="23" width="20" height="2" rx="1" fill="rgba(255,255,255,0.78)" />
          <rect x="25" y="27" width="12" height="1.5" rx="0.75" fill="rgba(255,255,255,0.4)" />
        </svg>
      );
    case 'coding':
      return (
        <svg viewBox="0 0 64 40" className="w-full h-full" aria-hidden="true">
          <g transform="rotate(-5 32 20)">
            <rect x="10" y="7" width="44" height="26" rx="4" fill="#0F172A" stroke="rgba(56,189,248,0.45)" strokeWidth="1" />
            <rect x="15" y="13" width="14" height="2.5" rx="1" fill="#38BDF8" />
            <rect x="32" y="13" width="16" height="2.5" rx="1" fill="#F472B6" />
            <rect x="18" y="19" width="26" height="2.5" rx="1" fill="#E2E8F0" />
            <rect x="15" y="25" width="18" height="2.5" rx="1" fill="#38BDF8" />
          </g>
        </svg>
      );
    case 'reels':
      return (
        <svg viewBox="0 0 64 40" className="w-full h-full" aria-hidden="true">
          <rect x="8" y="8" width="14" height="24" rx="2.5" fill="rgba(255,255,255,0.12)" />
          <rect x="25" y="6" width="14" height="28" rx="2.5" fill="rgba(37, 99, 235,0.24)" stroke={swatchAccent} strokeWidth="1" />
          <rect x="42" y="8" width="14" height="24" rx="2.5" fill="rgba(255,255,255,0.12)" />
        </svg>
      );
    case 'poster':
    default:
      return (
        <svg viewBox="0 0 64 40" className="w-full h-full" aria-hidden="true">
          <rect x="10" y="7" width="12" height="10" rx="2" fill="rgba(255,255,255,0.18)" transform="rotate(-7 16 12)" />
          <rect x="42" y="7" width="12" height="10" rx="2" fill="rgba(255,255,255,0.18)" transform="rotate(7 48 12)" />
          <circle cx="32" cy="19" r="8" fill="rgba(37, 99, 235,0.28)" stroke={swatchAccent} strokeWidth="1.2" />
          <rect x="20" y="30" width="24" height="4" rx="2" fill="rgba(250,204,21,0.75)" />
        </svg>
      );
  }
};

/**
 * ReFourX Studio v16.0 Preset Gallery:
 * - Flagship "Aesthetic Video + Lirik" (user gallery video/photo + 35mm film grading)
 * - 4 curated editorial looks with real palette swatches (zero generic sparkle icons)
 * - Optional categorized visual template shelf with crisp custom thumbnails
 */
export const StudioPresetGallery: React.FC<StudioPresetGalleryProps> = ({
  aestheticVideoActive,
  activeEditorialPresetId,
  onSelectAestheticUserVideo,
  onSelectEditorialPreset,
  onOpenMultiSongPoster,
  templates,
  activeTemplateId,
  onSelectTemplate,
}) => {
  const [category, setCategory] = useState<StudioPresetCategory>('semua');

  const filteredTemplates = useMemo(() => {
    if (!templates) return [];
    if (category === 'semua') return templates;
    return templates.filter((tpl) => {
      const meta = STUDIO_TEMPLATE_VISUAL_META[tpl.id];
      return meta?.category === category;
    });
  }, [templates, category]);

  return (
    <div className="space-y-3">
      {/* Header row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <p className="text-[11px] font-semibold tracking-wide text-[#F4F7F4]/85 whitespace-nowrap">
            Mode Editorial
          </p>
          <span className="text-[11px] text-white/30" aria-hidden="true">·</span>
          <span className="font-mono text-[10px] text-[#8E9690] tabular-nums whitespace-nowrap">
            Studio v16
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            triggerHaptic(6);
            onOpenMultiSongPoster();
          }}
          className="h-8 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-[11px] font-medium text-[#F4F7F4] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <Layers className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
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
        className={`w-full rounded-2xl p-3 border text-left transition-all duration-150 cursor-pointer ${
          aestheticVideoActive
            ? 'bg-[#161D18] border-[#38BDF8]'
            : 'bg-[#0F172A] border-white/[0.09] hover:border-white/[0.20]'
        }`}
      >
        <div className="flex items-center gap-3">
          {/* Editorial film frame mini-preview */}
          <div
            className="w-12 h-12 rounded-xl border border-white/[0.12] shrink-0 flex items-center justify-center relative overflow-hidden"
            style={{
              background:
                'radial-gradient(circle at 28% 24%, rgba(37, 99, 235,0.22), transparent 62%), linear-gradient(155deg, #1A221C 0%, #090C0A 100%)',
            }}
          >
            <Film className="w-4 h-4 text-[#38BDF8]" />
            <span className="absolute bottom-1 inset-x-1.5 h-[2px] rounded-full bg-white/30" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-bold text-[#F4F7F4] truncate">
                {AESTHETIC_USER_VIDEO_PRESET.label}
              </span>
              <span
                className={`font-mono text-[10px] font-semibold whitespace-nowrap shrink-0 ${
                  aestheticVideoActive ? 'text-[#38BDF8]' : 'text-[#8E9690]'
                }`}
              >
                {aestheticVideoActive ? 'Aktif' : AESTHETIC_USER_VIDEO_PRESET.badge}
              </span>
            </div>
            <p className="text-[11px] text-[#8E9690] mt-0.5 leading-snug line-clamp-2">
              {AESTHETIC_USER_VIDEO_PRESET.subtitle}
            </p>
          </div>
        </div>
      </button>

      {/* Curated Editorial Presets Grid with real tonal swatches */}
      <div className="grid grid-cols-2 gap-2">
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
              className={`group rounded-xl p-2.5 border text-left transition-all duration-150 cursor-pointer ${
                isActive
                  ? 'bg-[#171E19] border-[#38BDF8] text-[#F4F7F4]'
                  : 'bg-[#0F172A] border-white/[0.08] text-[#A2ABA5] hover:border-white/[0.18] hover:text-[#F4F7F4]'
              }`}
            >
              <div className="flex items-center gap-2">
                {/* Tactile tonal color swatch preview */}
                <span
                  aria-hidden="true"
                  className="w-6 h-6 rounded-md border border-white/15 shrink-0 relative overflow-hidden flex items-end justify-end p-0.5"
                  style={{ backgroundColor: preset.bgHex }}
                >
                  <span
                    className="w-2.5 h-1 rounded-sm"
                    style={{ backgroundColor: preset.accentHex }}
                  />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11.5px] font-semibold text-[#F4F7F4] truncate">
                      {preset.label}
                    </span>
                    {isActive && <Check className="w-3 h-3 text-[#38BDF8] shrink-0" />}
                  </div>
                  <p className="text-[10px] text-[#8E9690] truncate">{preset.badge}</p>
                </div>
              </div>
              <p className="text-[10px] text-[#7A847D] truncate mt-1.5">{preset.subtitle}</p>
            </button>
          );
        })}
      </div>

      {/* Visual Preset Shelf (14 Cinema & Viral Templates with Category Filter + Mini Previews) */}
      {templates && templates.length > 0 && onSelectTemplate && (
        <div className="space-y-2 pt-1 border-t border-white/[0.07]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold tracking-wide text-[#F4F7F4]/85 whitespace-nowrap">
              Preset Visual
            </p>
            <span className="font-mono text-[10px] text-[#8E9690] tabular-nums whitespace-nowrap">
              {filteredTemplates.length} / {templates.length} Preset
            </span>
          </div>

          {/* Segmented category filter bar */}
          <div
            role="tablist"
            aria-label="Kategori preset studio"
            className="flex items-center gap-1 p-1 rounded-xl bg-[#080D18] border border-white/[0.06] overflow-x-auto no-scrollbar"
          >
            {PRESET_CATEGORIES.map((cat) => {
              const selected = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => {
                    triggerHaptic(3);
                    setCategory(cat.id);
                  }}
                  className={`h-7 px-2.5 rounded-lg text-[10.5px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#1D241F] text-[#38BDF8]'
                      : 'text-[#8E9690] hover:text-[#F4F7F4]'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          {/* Horizontal visual cards with custom mini artwork thumbnails */}
          <div className="flex items-stretch gap-2 overflow-x-auto no-scrollbar pb-1">
            {filteredTemplates.map((tpl) => {
              const active = !aestheticVideoActive && activeTemplateId === tpl.id;
              const meta = STUDIO_TEMPLATE_VISUAL_META[tpl.id] || STUDIO_TEMPLATE_VISUAL_META['poster-3d'];
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic(5);
                    onSelectTemplate(tpl.id);
                  }}
                  className={`w-[126px] rounded-xl p-1.5 border text-left shrink-0 transition-all duration-150 cursor-pointer flex flex-col ${
                    active
                      ? 'bg-[#171E19] border-[#38BDF8] shadow-[0_0_0_1px_rgba(37, 99, 235,0.35)]'
                      : 'bg-[#0F172A] border-white/[0.08] hover:border-white/[0.20]'
                  }`}
                >
                  <div
                    className="w-full h-[54px] rounded-lg overflow-hidden border border-white/[0.08] mb-1.5 relative"
                    style={{ background: meta.swatchBg }}
                  >
                    <PresetMiniGlyph meta={meta} />
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[#2563EB] text-[#090C0A] flex items-center justify-center"
                      >
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </span>
                    )}
                  </div>
                  <p
                    className={`text-[11px] font-bold truncate px-0.5 ${
                      active ? 'text-[#38BDF8]' : 'text-[#F4F7F4]'
                    }`}
                  >
                    {tpl.label}
                  </p>
                  <p className="text-[9.5px] text-[#8E9690] truncate px-0.5 mt-0.5">
                    {tpl.subtitle}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
