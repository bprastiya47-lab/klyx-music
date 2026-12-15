import React, { useState } from 'react';
import {
  Activity,
  Bookmark,
  Camera,
  ChevronDown,
  ChevronUp,
  Cpu,
  Palette,
  RotateCcw,
  Sparkles,
  Trash2,
  Type,
} from 'lucide-react';
import {
  DEFAULT_STUDIO_COLOR_GRADE,
  STUDIO_CINEMATIC_GRADE_PRESETS,
  STUDIO_FONT_PAIRINGS,
  STUDIO_PLATFORM_EXPORT_PRESETS,
  STUDIO_VIRAL_STICKERS,
  type SavedStudioProRecipe,
  type StudioPlatformExportPreset,
  type StudioProConfig,
  type StudioProgressBarStyle,
  type StudioSafeZonePlatform,
  type StudioVisualizerStyle,
  type StudioWatermarkPosition,
  type StudioWatermarkStyle,
} from '../../services/studio/studioProFeatures';
import type { StudioPerformanceMode } from '../../services/studio/studioStabilityEngine';

type ProSubTab = 'perf' | 'color' | 'lyric' | 'export';

interface StudioProToolboxPanelProps {
  config: StudioProConfig;
  onChange: (updater: (prev: StudioProConfig) => StudioProConfig) => void;
  liveFps: number;
  lowPowerActive: boolean;
  savedRecipes: SavedStudioProRecipe[];
  onSaveRecipe: (name: string) => void;
  onLoadRecipe: (recipe: SavedStudioProRecipe) => void;
  onDeleteRecipe: (id: string) => void;
  onApplyPlatformPreset: (preset: StudioPlatformExportPreset) => void;
  onSnapToBpmBeat: () => void;
  onExportSmartThumbnail: () => void;
  disabled?: boolean;
}

const PERF_MODES: readonly { id: StudioPerformanceMode; label: string }[] = [
  { id: 'auto', label: 'Otomatis' },
  { id: 'smooth-30', label: 'Halus 30fps' },
  { id: 'eco-ram', label: 'Hemat RAM' },
  { id: 'pro-60', label: 'Pro 60fps' },
];

const SAFE_ZONES: readonly { id: StudioSafeZonePlatform; label: string }[] = [
  { id: 'off', label: 'Off' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'reels', label: 'Reels' },
  { id: 'shorts', label: 'Shorts' },
  { id: 'whatsapp', label: 'WA' },
];

const VISUALIZERS: readonly { id: StudioVisualizerStyle; label: string }[] = [
  { id: 'off', label: 'Off' },
  { id: 'neon-bars', label: 'Neon Bars' },
  { id: 'circular-halo', label: 'Halo' },
  { id: 'wave-ribbon', label: 'Wave' },
  { id: 'pulse-dots', label: 'Dots' },
  { id: 'mirror-eq', label: 'Mirror EQ' },
];

const PROGRESS_STYLES: readonly { id: StudioProgressBarStyle; label: string }[] = [
  { id: 'off', label: 'Off' },
  { id: 'top-thin', label: 'Atas Tipis' },
  { id: 'bottom-pill', label: 'Pil Bawah' },
  { id: 'corner-ring', label: 'Cincin Sudut' },
];

const WATERMARK_POSITIONS: readonly { id: StudioWatermarkPosition; label: string }[] = [
  { id: 'top-left', label: 'Kiri Atas' },
  { id: 'top-right', label: 'Kanan Atas' },
  { id: 'bottom-left', label: 'Kiri Bawah' },
  { id: 'bottom-right', label: 'Kanan Bawah' },
];

const WATERMARK_STYLES: readonly { id: StudioWatermarkStyle; label: string }[] = [
  { id: 'pill-glass', label: 'Pill Glass' },
  { id: 'minimal', label: 'Minimal' },
  { id: 'editorial', label: 'Editorial' },
];

export const StudioProToolboxPanel: React.FC<StudioProToolboxPanelProps> = ({
  config,
  onChange,
  liveFps,
  lowPowerActive,
  savedRecipes,
  onSaveRecipe,
  onLoadRecipe,
  onDeleteRecipe,
  onApplyPlatformPreset,
  onSnapToBpmBeat,
  onExportSmartThumbnail,
  disabled = false,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [subTab, setSubTab] = useState<ProSubTab>('perf');
  const [recipeName, setRecipeName] = useState('');

  const pillBtn = (active: boolean) =>
    `px-2 py-1 rounded-lg text-[10.5px] font-semibold border transition-colors cursor-pointer ${
      active
        ? 'bg-[#C4F135] text-[#070A08] border-[#C4F135]'
        : 'bg-white/[0.04] text-zinc-300 border-white/[0.08] hover:bg-white/[0.09]'
    }`;

  return (
    <div className="rounded-xl bg-[#0B100D] border border-[#C4F135]/25 overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-white/[0.03] cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-3.5 h-3.5 text-[#C4F135] shrink-0" />
          <div className="min-w-0">
            <div className="text-[11.5px] font-bold text-white flex items-center gap-1.5">
              <span>Studio Pro Lab</span>
              <span className="px-1.5 py-0.5 rounded-full bg-[#C4F135]/15 text-[#C4F135] text-[9.5px] font-mono">
                15 Fitur
              </span>
            </div>
            <p className="text-[10px] text-zinc-400 truncate">
              Anti-Lag {liveFps > 0 ? `${liveFps} FPS` : 'Stabil'}
              {lowPowerActive ? ' · Hemat RAM Aktif' : ' · GPU Optimal'} · Safe-Zone · Visualizer · Grade
            </p>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-zinc-400 shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="px-3 pb-3 pt-1 space-y-3 border-t border-white/[0.07]">
          {/* 4 Sub-Tabs */}
          <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-black/50 border border-white/[0.06]">
            {(
              [
                ['perf', 'Performa', Cpu],
                ['color', 'Warna', Palette],
                ['lyric', 'Lirik & FX', Type],
                ['export', 'Export', Bookmark],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`h-7 rounded-md text-[10px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer ${
                  subTab === id
                    ? 'bg-[#C4F135] text-[#070A08]'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Icon className="w-3 h-3" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {subTab === 'perf' && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-bold">
                  1. Mode Performa Anti-Lag & Anti-Force-Close
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {PERF_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => onChange((p) => ({ ...p, performanceMode: m.id }))}
                      className={pillBtn(config.performanceMode === m.id)}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-bold">
                  2. Panduan Safe-Zone Sosmed (Preview Only)
                </span>
                <div className="flex flex-wrap gap-1">
                  {SAFE_ZONES.map((z) => (
                    <button
                      key={z.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => onChange((p) => ({ ...p, safeZonePlatform: z.id }))}
                      className={pillBtn(config.safeZonePlatform === z.id)}
                    >
                      {z.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-bold">
                  15. BPM Beat-Snap & Loop Mulus
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={onSnapToBpmBeat}
                    className="flex-1 h-8 rounded-lg bg-[#C4F135]/15 hover:bg-[#C4F135]/25 border border-[#C4F135]/40 text-[#C4F135] text-[10.5px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Activity className="w-3.5 h-3.5" />
                    <span>Snap Awal Klip ke Beat BPM</span>
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onChange((p) => ({ ...p, abLoopEnabled: !p.abLoopEnabled }))}
                    className={pillBtn(config.abLoopEnabled)}
                  >
                    A-B Loop {config.abLoopEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {subTab === 'color' && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-bold">
                    6. 8 Resep Cinematic Grade Instan
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onChange((p) => ({
                        ...p,
                        activeGradePresetId: 'studio-clean',
                        colorGrade: { ...DEFAULT_STUDIO_COLOR_GRADE },
                      }))
                    }
                    className="text-[10px] text-zinc-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-2.5 h-2.5" />
                    Reset
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {STUDIO_CINEMATIC_GRADE_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={disabled}
                      onClick={() =>
                        onChange((p) => ({
                          ...p,
                          activeGradePresetId: preset.id,
                          colorGrade: { ...preset.grade },
                        }))
                      }
                      className={`${pillBtn(config.activeGradePresetId === preset.id)} flex items-center gap-1.5`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/30"
                        style={{ backgroundColor: preset.swatch }}
                      />
                      <span className="truncate">{preset.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-bold">
                  5. Color Grading Pro Sliders
                </span>
                {(
                  [
                    ['exposure', 'Exposure', -30, 30],
                    ['contrast', 'Contrast', -30, 40],
                    ['saturation', 'Saturation', -50, 50],
                    ['warmth', 'Warmth', -30, 30],
                    ['fade', 'Analog Fade', 0, 35],
                  ] as const
                ).map(([field, label, min, max]) => (
                  <label key={field} className="block space-y-0.5">
                    <div className="flex justify-between text-[10px] text-zinc-300">
                      <span>{label}</span>
                      <span className="font-mono text-[#C4F135]">{config.colorGrade[field]}</span>
                    </div>
                    <input
                      type="range"
                      min={min}
                      max={max}
                      value={config.colorGrade[field]}
                      disabled={disabled}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        onChange((p) => ({
                          ...p,
                          activeGradePresetId: 'custom',
                          colorGrade: { ...p.colorGrade, [field]: val },
                        }));
                      }}
                      className="w-full accent-[#C4F135] h-1.5 cursor-pointer"
                    />
                  </label>
                ))}
              </div>

              <div className="space-y-1.5">
                <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-bold">
                  3. Audio-Reactive Visualizer (6 Gaya)
                </span>
                <div className="flex flex-wrap gap-1">
                  {VISUALIZERS.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => onChange((p) => ({ ...p, visualizerStyle: v.id }))}
                      className={pillBtn(config.visualizerStyle === v.id)}
                    >
                      {v.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {subTab === 'lyric' && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-bold">
                  7. Tipografi Lirik & 8. Dual-Subtitle Lokal
                </span>
                <div className="flex flex-wrap gap-1">
                  {STUDIO_FONT_PAIRINGS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => onChange((p) => ({ ...p, fontPairing: f.id }))}
                      className={pillBtn(config.fontPairing === f.id)}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      onChange((p) => ({ ...p, dualSubtitleEnabled: !p.dualSubtitleEnabled }))
                    }
                    className={pillBtn(config.dualSubtitleEnabled)}
                  >
                    Dual-Subtitle Terjemahan {config.dualSubtitleEnabled ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onChange((p) => ({ ...p, lyricGlow: !p.lyricGlow }))}
                    className={pillBtn(config.lyricGlow)}
                  >
                    Glow Lirik {config.lyricGlow ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-bold">
                  10. Progress Bar Lagu & 11. Stiker Viral
                </span>
                <div className="flex flex-wrap gap-1">
                  {PROGRESS_STYLES.map((ps) => (
                    <button
                      key={ps.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => onChange((p) => ({ ...p, progressBarStyle: ps.id }))}
                      className={pillBtn(config.progressBarStyle === ps.id)}
                    >
                      {ps.label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1 pt-1">
                  {STUDIO_VIRAL_STICKERS.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => onChange((p) => ({ ...p, viralSticker: st.id }))}
                      className={pillBtn(config.viralSticker === st.id)}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-bold">
                  4. Watermark Kreator (@handle)
                </span>
                <input
                  type="text"
                  maxLength={28}
                  value={config.watermarkText}
                  disabled={disabled}
                  onChange={(e) => onChange((p) => ({ ...p, watermarkText: e.target.value }))}
                  placeholder="@namakamu (opsional)"
                  className="w-full h-8 px-2.5 rounded-lg bg-black/50 border border-white/[0.12] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#C4F135]"
                />
                <div className="flex flex-wrap gap-1">
                  {WATERMARK_POSITIONS.map((pos) => (
                    <button
                      key={pos.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => onChange((p) => ({ ...p, watermarkPosition: pos.id }))}
                      className={pillBtn(config.watermarkPosition === pos.id)}
                    >
                      {pos.label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1">
                  {WATERMARK_STYLES.map((ws) => (
                    <button
                      key={ws.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => onChange((p) => ({ ...p, watermarkStyle: ws.id }))}
                      className={pillBtn(config.watermarkStyle === ws.id)}
                    >
                      {ws.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-bold">
                  9. Intro/Outro Fade & Credit Card
                </span>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      onChange((p) => ({
                        ...p,
                        introFadeSec: p.introFadeSec === 0 ? 0.5 : p.introFadeSec === 0.5 ? 1 : 0,
                      }))
                    }
                    className={pillBtn(config.introFadeSec > 0)}
                  >
                    Intro Fade: {config.introFadeSec}s
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      onChange((p) => ({
                        ...p,
                        outroFadeSec: p.outroFadeSec === 0 ? 0.8 : p.outroFadeSec === 0.8 ? 1.5 : 0,
                      }))
                    }
                    className={pillBtn(config.outroFadeSec > 0)}
                  >
                    Outro Fade: {config.outroFadeSec}s
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      onChange((p) => ({ ...p, outroCreditEnabled: !p.outroCreditEnabled }))
                    }
                    className={pillBtn(config.outroCreditEnabled)}
                  >
                    Outro Card {config.outroCreditEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {subTab === 'export' && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-bold">
                  13. Preset Multi-Platform Instan (1-Klik)
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {STUDIO_PLATFORM_EXPORT_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => onApplyPlatformPreset(preset)}
                      title={preset.description}
                      className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-[#C4F135]/15 border border-white/[0.09] hover:border-[#C4F135]/40 text-left cursor-pointer"
                    >
                      <div className="text-[10.5px] font-bold text-white">{preset.label}</div>
                      <div className="text-[9.5px] text-zinc-400">
                        {preset.recommendedDurationSec}s · {preset.aspect}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={disabled}
                onClick={onExportSmartThumbnail}
                className="w-full h-8 rounded-lg bg-[#C4F135]/15 hover:bg-[#C4F135]/25 border border-[#C4F135]/45 text-[#C4F135] text-[10.5px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>12. Ekspor Cover Thumbnail HD PNG (1-Klik)</span>
              </button>

              <div className="space-y-1.5">
                <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-bold">
                  14. Vault Resep Studio Favorit (Lokal)
                </span>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    maxLength={32}
                    value={recipeName}
                    disabled={disabled}
                    onChange={(e) => setRecipeName(e.target.value)}
                    placeholder="Nama resep (mis. Neon Reels)"
                    className="flex-1 h-8 px-2.5 rounded-lg bg-black/50 border border-white/[0.12] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#C4F135]"
                  />
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      onSaveRecipe(recipeName);
                      setRecipeName('');
                    }}
                    className="h-8 px-3 rounded-lg bg-[#C4F135] text-[#070A08] text-[10.5px] font-bold cursor-pointer"
                  >
                    Simpan
                  </button>
                </div>
                {savedRecipes.length > 0 && (
                  <div className="space-y-1 max-h-28 overflow-y-auto pr-0.5">
                    {savedRecipes.map((rec) => (
                      <div
                        key={rec.id}
                        className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg bg-white/[0.04] border border-white/[0.07]"
                      >
                        <button
                          type="button"
                          onClick={() => onLoadRecipe(rec)}
                          className="text-left text-[10.5px] text-zinc-200 hover:text-[#C4F135] truncate flex-1 cursor-pointer"
                        >
                          {rec.name}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteRecipe(rec.id)}
                          aria-label="Hapus resep"
                          className="text-zinc-500 hover:text-rose-400 p-0.5 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
