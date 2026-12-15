import React, { useEffect, useState } from 'react';
import { Brain, Cpu, Download, Radio, RotateCcw, Sparkles, Trash2, Volume2 } from 'lucide-react';
import {
  clearLeoLocalModelCache,
  downloadLeoLocalModel,
  getLeoBrainBadgeLabel,
  getLeoLocalModelState,
  loadLeoBrainMode,
  saveLeoBrainMode,
  subscribeLeoLocalModelState,
  type LeoBrainMode,
  type LeoLocalModelStatus,
} from './leoMiddleBrain';
import {
  loadLeoMemory,
  resetLeoMemory,
  updateLeoPersonaStyle,
  type LeoMemoryState,
  type LeoPersonaStyle,
} from './leoMemory';
import {
  getLeoVoiceSampleText,
  loadLeoVoiceGender,
  saveLeoVoiceGender,
  type LeoVoiceGender,
} from './leoVoiceProfile';
import { loadLeoRadioDjEnabled, saveLeoRadioDjEnabled } from './leoRadioDj';
import { setNativeAndroidVoiceGender } from './nativeVoiceBridge';
import { speakVoiceFeedback } from './voiceFeedback';

interface LeoBrainSettingsCardProps {
  onBrainModeChange?: (mode: LeoBrainMode) => void;
  onNotify?: (message: string) => void;
}

const PERSONA_OPTIONS: Array<{ id: LeoPersonaStyle; label: string; hint: string }> = [
  { id: 'akrab', label: 'Akrab', hint: 'Santai & luwes seperti teman dekat' },
  { id: 'ringkas', label: 'Ringkas', hint: 'Cepat, padat, langsung ke inti' },
  { id: 'hangat', label: 'Hangat', hint: 'Lembut, empatik, penuh perhatian' },
];

const VOICE_GENDER_OPTIONS: Array<{ id: LeoVoiceGender; label: string; hint: string }> = [
  { id: 'male', label: 'Pria Enteng', hint: 'Ringan, santai & jernih (Default)' },
  { id: 'female', label: 'Wanita', hint: 'Lembut & natural' },
  { id: 'system', label: 'Bawaan Perangkat', hint: 'Ikuti suara asli HP/OS' },
];

export const LeoBrainSettingsCard: React.FC<LeoBrainSettingsCardProps> = ({
  onBrainModeChange,
  onNotify,
}) => {
  const [brainMode, setBrainMode] = useState<LeoBrainMode>(() => loadLeoBrainMode());
  const [modelState, setModelState] = useState<LeoLocalModelStatus>(() => getLeoLocalModelState());
  const [memory, setMemory] = useState<LeoMemoryState>(() => loadLeoMemory());
  const [voiceGender, setVoiceGender] = useState<LeoVoiceGender>(() => loadLeoVoiceGender());
  const [testingVoice, setTestingVoice] = useState(false);
  const [radioDjEnabled, setRadioDjEnabled] = useState<boolean>(() => loadLeoRadioDjEnabled());

  useEffect(() => {
    return subscribeLeoLocalModelState(setModelState);
  }, []);

  const slmEnabled = brainMode === 'on-device-slm';

  const handleToggleSlm = () => {
    const nextMode: LeoBrainMode = slmEnabled ? 'smart-local' : 'on-device-slm';
    saveLeoBrainMode(nextMode);
    setBrainMode(nextMode);
    onBrainModeChange?.(nextMode);
    onNotify?.(
      nextMode === 'on-device-slm'
        ? 'Otak Generatif Lokal (Beta) diaktifkan. Unduh model on-device di bawah jika belum terpasang.'
        : 'Leo kembali ke mode Pintar Lokal (0 KB · 0ms).'
    );
  };

  const handleSelectPersona = (style: LeoPersonaStyle) => {
    const next = updateLeoPersonaStyle(style);
    setMemory(next);
    onNotify?.(`Gaya bicara default Leo diatur ke "${PERSONA_OPTIONS.find((p) => p.id === style)?.label || style}".`);
  };

  const handleSelectVoiceGender = (gender: LeoVoiceGender) => {
    const saved = saveLeoVoiceGender(gender);
    setVoiceGender(saved);
    void setNativeAndroidVoiceGender(saved);
    const label = VOICE_GENDER_OPTIONS.find((v) => v.id === saved)?.label || saved;
    onNotify?.(`Suara Leo diatur ke "${label}".`);
  };

  const handleTestVoice = async () => {
    if (testingVoice) return;
    setTestingVoice(true);
    try {
      await speakVoiceFeedback(getLeoVoiceSampleText('id-ID'), 'id-ID', {
        voiceGender,
        preserveFullText: true,
      });
    } finally {
      setTestingVoice(false);
    }
  };

  const handleToggleRadioDj = () => {
    const next = saveLeoRadioDjEnabled(!radioDjEnabled);
    setRadioDjEnabled(next);
    onNotify?.(
      next
        ? 'Mode Radio DJ Leo aktif — Leo akan menyapa singkat setiap 3–4 lagu atau saat suasana berubah.'
        : 'Mode Radio DJ Leo dimatikan.'
    );
  };

  const handleResetMemory = () => {
    const fresh = resetLeoMemory(true);
    setMemory(fresh);
    onNotify?.('Memori percakapan lokal Leo berhasil direset.');
  };

  const handleDownloadLocal = async () => {
    const ok = await downloadLeoLocalModel();
    if (ok) {
      onNotify?.('Model on-device Leo (SmolLM2-360M q4) siap dipakai tanpa API key.');
    }
  };

  const handleClearLocal = async () => {
    await clearLeoLocalModelCache();
    if (brainMode === 'on-device-slm') {
      saveLeoBrainMode('smart-local');
      setBrainMode('smart-local');
      onBrainModeChange?.('smart-local');
    }
    onNotify?.('Cache model on-device Leo dihapus.');
  };

  return (
    <div className="mt-4 pt-4 border-t border-white/10 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Brain className="w-4 h-4 text-[var(--takt-accent)]" />
          <span className="text-[12.5px] font-bold text-white">
            Kecerdasan Leo (100% Tanpa API)
          </span>
        </div>
        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--takt-accent)]/15 text-[var(--takt-accent)] border border-[var(--takt-accent)]/30">
          {getLeoBrainBadgeLabel(brainMode)}
        </span>
      </div>

      <p className="text-[11px] text-zinc-400 leading-relaxed">
        Seluruh kecerdasan Leo berjalan mandiri tanpa API key eksternal: NLU multi-perintah, bedah lagu &amp; lirik,
        info artis katalog ReFourX, statistik dengar, tebak lirik, kalkulator aman, dan memori percakapan lokal.
      </p>

      {/* Default Persona Style Selector */}
      <div className="rounded-xl bg-black/25 border border-white/10 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-white">
            <Sparkles className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
            Gaya Bicara Default Leo
          </span>
        </div>
        <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Gaya bicara default Leo">
          {PERSONA_OPTIONS.map((opt) => {
            const active = memory.personaStyle === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectPersona(opt.id)}
                className={`rounded-lg px-2.5 py-2 text-left border transition-colors cursor-pointer ${
                  active
                    ? 'border-[var(--takt-accent)] bg-[var(--takt-accent)]/15 text-white'
                    : 'border-white/10 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.07]'
                }`}
              >
                <p className="text-[11.5px] font-bold">{opt.label}</p>
                <p className="text-[9.5px] text-zinc-400 leading-snug mt-0.5">{opt.hint}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Leo TTS Voice Gender Selector */}
      <div className="rounded-xl bg-black/25 border border-white/10 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-white">
            <Volume2 className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
            Suara Leo
          </span>
          <button
            type="button"
            disabled={testingVoice}
            onClick={() => void handleTestVoice()}
            className="h-7 px-2.5 rounded-lg text-[10.5px] font-semibold bg-white/10 text-zinc-200 hover:bg-white/15 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Volume2 className="w-3 h-3 text-[var(--takt-accent)]" />
            <span>{testingVoice ? 'Berbicara...' : 'Tes Suara Leo'}</span>
          </button>
        </div>
        <p className="text-[10px] text-zinc-400 leading-relaxed">
          Memprioritaskan suara Neural/Natural berkualitas tinggi dengan tempo santai dan pitch ringan agar tetap jernih &amp; bebas kesan robotik.
        </p>
        <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Pilihan suara Leo">
          {VOICE_GENDER_OPTIONS.map((opt) => {
            const active = voiceGender === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectVoiceGender(opt.id)}
                className={`rounded-lg px-2.5 py-2 text-left border transition-colors cursor-pointer ${
                  active
                    ? 'border-[var(--takt-accent)] bg-[var(--takt-accent)]/15 text-white'
                    : 'border-white/10 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.07]'
                }`}
              >
                <p className="text-[11.5px] font-bold">{opt.label}</p>
                <p className="text-[9.5px] text-zinc-400 leading-snug mt-0.5">{opt.hint}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Mode Radio DJ Leo (Opt-in, Default OFF) */}
      <div className="rounded-xl bg-black/25 border border-white/10 p-3 flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <p className="text-[11.5px] font-semibold text-white inline-flex items-center gap-1.5">
            <Radio className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
            <span>Mode Radio DJ Leo</span>
          </p>
          <p className="text-[10.5px] text-zinc-400 leading-relaxed">
            Opsional (default mati). Setiap 3–4 lagu atau saat suasana berubah, Leo menyisipkan narasi singkat 1 kalimat dengan audio ducking 15%.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={radioDjEnabled}
          aria-label="Aktifkan Mode Radio DJ Leo"
          onClick={handleToggleRadioDj}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
            radioDjEnabled
              ? 'bg-[var(--takt-accent)] border-[var(--takt-accent)]'
              : 'bg-white/10 border-white/15'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
              radioDjEnabled ? 'translate-x-6 bg-[#0B0F0C]' : 'translate-x-1 bg-white/80'
            }`}
          />
        </button>
      </div>

      {/* Local Memory Status */}
      <div className="rounded-xl bg-black/25 border border-white/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="min-w-0 space-y-0.5">
          <p className="text-[11.5px] font-semibold text-white">Status Memori Lokal</p>
          <p className="text-[10.5px] text-zinc-400 leading-relaxed">
            {memory.recentTurns.length} giliran percakapan · {memory.favoriteArtists.length} artis dipelajari
            {memory.nickname ? ` · Panggilan: ${memory.nickname}` : ''}
            {memory.favoriteArtists.length > 0
              ? ` (${memory.favoriteArtists.slice(0, 3).join(', ')})`
              : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={handleResetMemory}
          className="h-8 px-2.5 rounded-lg text-[11px] font-semibold bg-white/10 text-zinc-200 hover:bg-white/15 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Memori</span>
        </button>
      </div>

      {/* Opt-in On-Device Generative SLM Toggle (Zero API Key) */}
      <div className="rounded-xl bg-black/25 border border-white/10 p-3 space-y-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11.5px] font-semibold text-white inline-flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
              <span>Otak Generatif Lokal (Beta)</span>
            </p>
            <p className="text-[10.5px] text-zinc-400 leading-relaxed">
              Model on-device <span className="font-mono text-zinc-300">SmolLM2-360M q4</span> via WebGPU/WASM tanpa API key.
              Otomatis nonaktif saat offline belum terunduh, Hemat Baterai, Hemat Kuota, atau RAM &lt; 4 GB.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={slmEnabled}
            aria-label="Aktifkan Otak Generatif Lokal Beta"
            onClick={handleToggleSlm}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
              slmEnabled
                ? 'bg-[var(--takt-accent)] border-[var(--takt-accent)]'
                : 'bg-white/10 border-white/15'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                slmEnabled ? 'translate-x-6 bg-[#0B0F0C]' : 'translate-x-1 bg-white/80'
              }`}
            />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
          <p className="text-[10.5px] text-zinc-400">
            {modelState.downloaded
              ? `Cache siap${modelState.device ? ` (${modelState.device.toUpperCase()})` : ''}`
              : 'Belum diunduh · 100% opsional'}
          </p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={modelState.loading}
              onClick={() => void handleDownloadLocal()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[var(--takt-accent)] text-[#0A0E0C] hover:brightness-110 disabled:opacity-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {modelState.loading
                ? `${modelState.progress}%`
                : modelState.downloaded
                  ? 'Muat Ulang'
                  : 'Unduh Model'}
            </button>
            {modelState.downloaded && (
              <button
                type="button"
                disabled={modelState.loading}
                onClick={() => void handleClearLocal()}
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-white/10 text-zinc-200 hover:bg-red-500/20 hover:text-red-200 disabled:opacity-50 cursor-pointer"
                title="Hapus Cache Model"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus Cache</span>
              </button>
            )}
          </div>
        </div>

        {(modelState.loading || (modelState.progress > 0 && modelState.progress < 100)) && (
          <div className="space-y-1">
            <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[var(--takt-accent)] transition-all duration-300"
                style={{ width: `${Math.max(4, Math.min(100, modelState.progress))}%` }}
              />
            </div>
            {modelState.stage && (
              <p className="text-[10px] text-zinc-400 truncate">{modelState.stage}</p>
            )}
          </div>
        )}
        {modelState.error && (
          <p className="text-[10.5px] text-amber-300">{modelState.error}</p>
        )}
      </div>
    </div>
  );
};
