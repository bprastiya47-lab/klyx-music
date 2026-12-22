import React, { useEffect, useMemo, useState } from 'react';
import {
  Brain,
  Cpu,
  Download,
  Globe,
  Radio,
  RotateCcw,
  Sparkles,
  Trash2,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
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
  LEO_LOCAL_SLM_MODELS,
  loadLeoSlmModelTier,
  recommendLeoSlmModelTier,
  saveLeoSlmModelTier,
  type LeoLocalSlmModelTier,
} from './leoSlmClient';
import {
  clearLeoUserFacts,
  loadLeoMemory,
  removeLeoUserFact,
  resetLeoMemory,
  updateLeoPersonaStyle,
  type LeoMemoryState,
  type LeoPersonaStyle,
  type LeoUserFactCategory,
} from './leoMemory';
import {
  loadLeoOnlineKnowledgeEnabled,
  saveLeoOnlineKnowledgeEnabled,
} from './leoKnowledgeGrounding';
import {
  getLeoVoiceSampleText,
  loadLeoVoiceGender,
  saveLeoVoiceGender,
  type LeoVoiceGender,
} from './leoVoiceProfile';
import { loadLeoRadioDjEnabled, saveLeoRadioDjEnabled } from './leoRadioDj';
import { setNativeAndroidVoiceGender, setNativeAndroidVoiceNoSleep } from './nativeVoiceBridge';
import {
  LEO_NO_SLEEP_CHANGED_EVENT,
  loadLeoNoSleepEnabled,
  saveLeoNoSleepEnabled,
} from './voiceEngine';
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

const MODEL_TIER_ORDER: LeoLocalSlmModelTier[] = ['qwen25-0.5b', 'qwen25-1.5b', 'smollm2-360m'];

const FACT_CATEGORY_STYLE: Record<LeoUserFactCategory, { label: string; dotClass: string }> = {
  identity: { label: 'Profil', dotClass: 'bg-sky-400' },
  preference: { label: 'Suka', dotClass: 'bg-emerald-400' },
  dislike: { label: 'Hindari', dotClass: 'bg-rose-400' },
  life_context: { label: 'Konteks', dotClass: 'bg-amber-400' },
};

export const LeoBrainSettingsCard: React.FC<LeoBrainSettingsCardProps> = ({
  onBrainModeChange,
  onNotify,
}) => {
  const [brainMode, setBrainMode] = useState<LeoBrainMode>(() => loadLeoBrainMode());
  const [modelState, setModelState] = useState<LeoLocalModelStatus>(() => getLeoLocalModelState());
  const [selectedTier, setSelectedTier] = useState<LeoLocalSlmModelTier>(() => loadLeoSlmModelTier());
  const [memory, setMemory] = useState<LeoMemoryState>(() => loadLeoMemory());
  const [voiceGender, setVoiceGender] = useState<LeoVoiceGender>(() => loadLeoVoiceGender());
  const [testingVoice, setTestingVoice] = useState(false);
  const [radioDjEnabled, setRadioDjEnabled] = useState<boolean>(() => loadLeoRadioDjEnabled());
  const [noSleepEnabled, setNoSleepEnabled] = useState<boolean>(() => loadLeoNoSleepEnabled());
  const [onlineKnowledgeEnabled, setOnlineKnowledgeEnabled] = useState<boolean>(() =>
    loadLeoOnlineKnowledgeEnabled()
  );

  const deviceRecommendation = useMemo(() => recommendLeoSlmModelTier(), []);

  useEffect(() => {
    return subscribeLeoLocalModelState((next) => {
      setModelState(next);
      if (next.modelTier) {
        setSelectedTier(next.modelTier);
      }
    });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onNoSleepChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<boolean>).detail;
      setNoSleepEnabled(typeof detail === 'boolean' ? detail : loadLeoNoSleepEnabled());
    };
    window.addEventListener(LEO_NO_SLEEP_CHANGED_EVENT, onNoSleepChanged);
    return () => window.removeEventListener(LEO_NO_SLEEP_CHANGED_EVENT, onNoSleepChanged);
  }, []);

  const slmEnabled = brainMode === 'on-device-slm';
  const activeModelSpec = LEO_LOCAL_SLM_MODELS[selectedTier];

  const handleToggleSlm = () => {
    const nextMode: LeoBrainMode = slmEnabled ? 'smart-local' : 'on-device-slm';
    saveLeoBrainMode(nextMode);
    setBrainMode(nextMode);
    onBrainModeChange?.(nextMode);
    onNotify?.(
      nextMode === 'on-device-slm'
        ? `Otak Generatif Lokal (Beta) diaktifkan (${activeModelSpec.label}). Unduh model di bawah jika belum terpasang.`
        : 'Leo kembali ke mode Pintar Lokal (0 KB · 0ms).'
    );
  };

  const handleSelectModelTier = (tier: LeoLocalSlmModelTier) => {
    saveLeoSlmModelTier(tier);
    setSelectedTier(tier);
    const spec = LEO_LOCAL_SLM_MODELS[tier];
    onNotify?.(`Model lokal Leo dipilih: ${spec.label} (${spec.sizeLabel}).`);
  };

  const handleSelectPersona = (style: LeoPersonaStyle) => {
    const next = updateLeoPersonaStyle(style);
    setMemory(next);
    onNotify?.(
      `Gaya bicara default Leo diatur ke "${PERSONA_OPTIONS.find((p) => p.id === style)?.label || style}".`
    );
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

  const handleToggleNoSleep = () => {
    const next = saveLeoNoSleepEnabled(!noSleepEnabled);
    setNoSleepEnabled(next);
    void setNativeAndroidVoiceNoSleep(next);
    onNotify?.(
      next
        ? 'Leo No Sleep aktif — cukup panggil "Leo" kapan saja tanpa masuk mode tidur.'
        : 'Leo No Sleep dimatikan — mode hemat daya siaga kembali normal.'
    );
  };

  const handleToggleOnlineKnowledge = () => {
    const next = saveLeoOnlineKnowledgeEnabled(!onlineKnowledgeEnabled);
    setOnlineKnowledgeEnabled(next);
    onNotify?.(
      next
        ? 'Pengetahuan Online Gratis (Wikipedia) aktif — otomatis nonaktif saat Offline atau Hemat Kuota.'
        : 'Pengetahuan Online Gratis (Wikipedia) dimatikan. Leo hanya menggunakan memori & kamus lokal.'
    );
  };

  const handleRemoveFact = (factId: string) => {
    const next = removeLeoUserFact(factId);
    setMemory(next);
  };

  const handleClearFacts = () => {
    const next = clearLeoUserFacts();
    setMemory(next);
    onNotify?.('Semua fakta memori pengguna berhasil dihapus.');
  };

  const handleResetMemory = () => {
    const fresh = resetLeoMemory(true);
    setMemory(fresh);
    onNotify?.('Memori percakapan & fakta lokal Leo berhasil direset.');
  };

  const handleDownloadLocal = async () => {
    const ok = await downloadLeoLocalModel(selectedTier);
    if (ok) {
      onNotify?.(`Model on-device Leo (${activeModelSpec.label} q4) siap dipakai tanpa API key.`);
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
        Seluruh kecerdasan Leo berjalan mandiri tanpa API key eksternal: perencana aksi multi-langkah,
        bedah lagu &amp; lirik aktif, pengetahuan gratis Wikipedia, konversi satuan &amp; kalkulator aman,
        serta otak generatif lokal Qwen2.5 di perangkatmu.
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

      {/* Leo No Sleep (Siaga Tanpa Tidur) Switch */}
      <div className="rounded-xl bg-black/25 border border-white/10 p-3 flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <p className="text-[11.5px] font-semibold text-white inline-flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-amber-400" />
            <span>Leo No Sleep (Siaga Tanpa Tidur)</span>
          </p>
          <p className="text-[10.5px] text-zinc-400 leading-relaxed">
            Jaga Leo tetap terjaga penuh tanpa jeda tidur agar panggilan langsung &ldquo;Leo&rdquo; selalu instan di layar hidup maupun mati (menyalakan Wake Lock; konsumsi baterai sedikit lebih tinggi).
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={noSleepEnabled}
          aria-label="Aktifkan Leo No Sleep (Siaga Tanpa Tidur)"
          onClick={handleToggleNoSleep}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
            noSleepEnabled
              ? 'bg-amber-400 border-amber-400'
              : 'bg-white/10 border-white/15'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
              noSleepEnabled ? 'translate-x-6 bg-[#0B0F0C]' : 'translate-x-1 bg-white/80'
            }`}
          />
        </button>
      </div>

      {/* Pengetahuan Online Gratis (Wikipedia) Switch */}
      <div className="rounded-xl bg-black/25 border border-white/10 p-3 flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <p className="text-[11.5px] font-semibold text-white inline-flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
            <span>Pengetahuan Online Gratis (Wikipedia)</span>
          </p>
          <p className="text-[10.5px] text-zinc-400 leading-relaxed">
            Jawab pertanyaan faktual (&ldquo;siapa itu...&rdquo;, &ldquo;apa itu...&rdquo;, &ldquo;sejarah...&rdquo;)
            langsung dari Wikipedia ID/EN tanpa API key. Otomatis dilewati saat Offline atau Hemat Kuota aktif.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={onlineKnowledgeEnabled}
          aria-label="Aktifkan Pengetahuan Online Gratis Wikipedia"
          onClick={handleToggleOnlineKnowledge}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
            onlineKnowledgeEnabled
              ? 'bg-[var(--takt-accent)] border-[var(--takt-accent)]'
              : 'bg-white/10 border-white/15'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
              onlineKnowledgeEnabled ? 'translate-x-6 bg-[#0B0F0C]' : 'translate-x-1 bg-white/80'
            }`}
          />
        </button>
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

      {/* Memori Fakta Leo (Long-Term Episodic Memory) */}
      <div className="rounded-xl bg-black/25 border border-white/10 p-3 space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11.5px] font-semibold text-white">Memori Fakta Leo</p>
            <p className="text-[10.5px] text-zinc-400 leading-relaxed">
              {memory.recentTurns.length} giliran · {memory.favoriteArtists.length} artis ·{' '}
              {(memory.userFacts || []).length} fakta diingat
              {memory.nickname ? ` · Panggilan: ${memory.nickname}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {(memory.userFacts || []).length > 0 && (
              <button
                type="button"
                onClick={handleClearFacts}
                className="h-7 px-2 rounded-lg text-[10.5px] font-semibold bg-white/5 text-zinc-300 hover:bg-white/10 cursor-pointer"
              >
                Hapus Fakta
              </button>
            )}
            <button
              type="button"
              onClick={handleResetMemory}
              className="h-7 px-2.5 rounded-lg text-[10.5px] font-semibold bg-white/10 text-zinc-200 hover:bg-white/15 inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Memori</span>
            </button>
          </div>
        </div>

        {(memory.userFacts || []).length > 0 ? (
          <div className="flex flex-wrap gap-1.5" aria-label="Daftar fakta yang diingat Leo">
            {memory.userFacts.map((fact) => {
              const style = FACT_CATEGORY_STYLE[fact.category] || FACT_CATEGORY_STYLE.preference;
              return (
                <span
                  key={fact.id}
                  className="inline-flex items-center gap-1.5 pl-2 pr-1 py-1 rounded-lg bg-white/[0.05] border border-white/10 text-[10.5px] text-zinc-200"
                >
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.dotClass}`} />
                  <span className="max-w-[200px] truncate" title={`${style.label}: ${fact.text}`}>
                    {fact.text}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveFact(fact.id)}
                    aria-label={`Hapus fakta ${fact.text}`}
                    className="w-4 h-4 rounded-md hover:bg-white/15 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </span>
              );
            })}
          </div>
        ) : (
          <p className="text-[10px] text-zinc-500">
            Belum ada fakta tersimpan. Ceritakan selera musikmu (mis. &ldquo;aku suka indie pop&rdquo; atau
            &ldquo;aku gak suka heavy metal&rdquo;) agar kurasi Leo makin personal.
          </p>
        )}
      </div>

      {/* Opt-in On-Device Generative SLM Toggle + Multi-Tier Qwen2.5 Selector (Zero API Key) */}
      <div className="rounded-xl bg-black/25 border border-white/10 p-3 space-y-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11.5px] font-semibold text-white inline-flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
              <span>Otak Generatif Lokal (Beta)</span>
            </p>
            <p className="text-[10.5px] text-zinc-400 leading-relaxed">
              Pilih model ONNX lokal (<span className="font-mono text-zinc-300">Qwen2.5</span> /{' '}
              <span className="font-mono text-zinc-300">SmolLM2</span>) via WebGPU/WASM dengan live token streaming tanpa API key.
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

        {/* Auto Device Hardware Recommendation */}
        <div className="rounded-lg bg-white/[0.03] border border-white/[0.07] px-2.5 py-1.5 text-[10px] text-zinc-300 flex items-center justify-between gap-2">
          <span className="truncate">{deviceRecommendation.reason}</span>
          <span className="shrink-0 font-mono text-[9.5px] px-1.5 py-0.5 rounded bg-white/10 text-[var(--takt-accent)]">
            {deviceRecommendation.hasWebGpu ? 'WebGPU' : 'WASM'}
          </span>
        </div>

        {/* 3-Tier Local AI Model Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5" role="group" aria-label="Pilihan model AI lokal Leo">
          {MODEL_TIER_ORDER.map((tier) => {
            const spec = LEO_LOCAL_SLM_MODELS[tier];
            const active = selectedTier === tier;
            const isAutoRec = deviceRecommendation.recommendedTier === tier;
            return (
              <button
                key={tier}
                type="button"
                onClick={() => handleSelectModelTier(tier)}
                className={`rounded-lg p-2 text-left border transition-colors cursor-pointer space-y-1 ${
                  active
                    ? 'border-[var(--takt-accent)] bg-[var(--takt-accent)]/15 text-white'
                    : 'border-white/10 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.07]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-bold truncate">{spec.label}</span>
                  <span className="text-[9px] font-mono text-zinc-400 shrink-0">{spec.sizeLabel}</span>
                </div>
                <p className="text-[9.5px] font-semibold text-[var(--takt-accent)]">
                  {isAutoRec ? `${spec.badge} · Cocok Perangkatmu` : spec.badge}
                </p>
                <p className="text-[9.5px] text-zinc-400 leading-snug line-clamp-2">{spec.description}</p>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
          <p className="text-[10.5px] text-zinc-400">
            {modelState.downloaded
              ? `${activeModelSpec.label} siap${modelState.device ? ` (${modelState.device.toUpperCase()})` : ''}`
              : `${activeModelSpec.label} belum diunduh · 100% opsional`}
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
                  ? 'Muat Model'
                  : `Unduh ${activeModelSpec.label}`}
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
