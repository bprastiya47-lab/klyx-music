import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  EyeOff,
  Globe,
  HardDrive,
  Image as ImageIcon,
  Palette,
  RotateCcw,
  Settings,
  Sliders,
  Sparkles,
  Trash2,
  User,
  Volume2,
  X,
} from 'lucide-react';
import {
  triggerHaptic,
  type AccentTheme,
  type AppLanguage,
  type AppPreferences,
  type AudioQuality,
} from '../utils/appPreferences';
import { formatBytes } from '../utils/dataTracker';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  preferences: AppPreferences;
  onUpdatePreferences: (patch: Partial<AppPreferences>) => void;
  extraDataSaver: boolean;
  onToggleExtraDataSaver: () => void;
  offlineUsedBytes: number;
  sessionBytes: number;
  onClearApiCache: () => void;
  onClearSearchHistory: () => void;
  onReplayIntro: () => void;
}

const QUALITY_OPTIONS: { id: AudioQuality; label: string; desc: string }[] = [
  { id: 'low', label: 'Hemat', desc: '~64 kbps' },
  { id: 'normal', label: 'Normal', desc: '~128 kbps' },
  { id: 'high', label: 'Tinggi', desc: 'Terbaik' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  preferences,
  onUpdatePreferences,
  extraDataSaver,
  onToggleExtraDataSaver,
  offlineUsedBytes,
  sessionBytes,
  onClearApiCache,
  onClearSearchHistory,
  onReplayIntro,
}) => {
  const isEn = preferences.language === 'en';
  const limitBytes = preferences.offlineLimitMb * 1024 * 1024;
  const offlineUsagePct = Math.min(100, Math.round((offlineUsedBytes / Math.max(1, limitBytes)) * 100));

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[72] flex items-end md:items-center justify-center md:p-6">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/75 backdrop-blur-md"
          />

          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 40, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            role="dialog"
            aria-modal="true"
            aria-label={isEn ? 'Settings' : 'Pengaturan'}
            className="relative w-full md:max-w-[540px] max-h-[88vh] flex flex-col bg-[#101612] border-t md:border border-white/[0.10] rounded-t-[28px] md:rounded-[28px] shadow-[0_30px_90px_rgba(0,0,0,0.8)] overflow-hidden"
          >
            {/* Mobile Drag Handle */}
            <div className="md:hidden pt-2.5 pb-1 flex justify-center">
              <div className="w-10 h-1 rounded-full bg-white/20" />
            </div>

            {/* Header */}
            <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[var(--takt-accent-soft)] border border-[var(--takt-accent)]/30 flex items-center justify-center text-[var(--takt-accent)]">
                  <Settings className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-display text-[19px] font-bold text-[#F5F7F5] leading-tight">
                    {isEn ? 'Settings' : 'Pengaturan TAKT'}
                  </h2>
                  <p className="text-[12px] text-[#9EA89F]">
                    {isEn ? 'Audio, offline storage & personalization' : 'Audio, penyimpanan offline & personalisasi'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup pengaturan"
                className="w-10 h-10 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] flex items-center justify-center text-white/75 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Settings Body */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5 pb-8">
              {/* 1. Listener Profile */}
              <section className="rounded-[22px] bg-[#141B16] border border-white/[0.06] p-4">
                <div className="flex items-center gap-2 mb-2.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-[#9EA89F]">
                  <User className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
                  <span>{isEn ? 'Listener Name' : 'Nama Sapaan'}</span>
                </div>
                <input
                  type="text"
                  maxLength={32}
                  value={preferences.listenerName}
                  onChange={(e) => onUpdatePreferences({ listenerName: e.target.value })}
                  placeholder={isEn ? 'Your name...' : 'Nama panggilanmu...'}
                  className="w-full h-11 px-4 rounded-full bg-[#0B0F0C] border border-white/[0.08] focus:border-[var(--takt-accent)]/50 focus:outline-none text-[14px] text-[#F5F7F5] placeholder:text-white/35"
                />
              </section>

              {/* 2. Audio Quality */}
              <section className="rounded-[22px] bg-[#141B16] border border-white/[0.06] p-4 space-y-4">
                <div>
                  <div className="flex items-center gap-2 mb-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-[#9EA89F]">
                    <Volume2 className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
                    <span>{isEn ? 'Streaming Quality' : 'Kualitas Streaming'}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {QUALITY_OPTIONS.map((opt) => {
                      const active = preferences.audioQuality === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            triggerHaptic(6);
                            onUpdatePreferences({ audioQuality: opt.id });
                          }}
                          className={`py-2.5 px-2 rounded-2xl border text-center transition-all cursor-pointer ${
                            active
                              ? 'bg-[var(--takt-accent)] text-[#0B0F0C] border-transparent font-semibold'
                              : 'bg-[#0B0F0C]/70 border-white/[0.08] text-white/80 hover:border-white/20'
                          }`}
                        >
                          <div className="text-[13px] leading-tight">{opt.label}</div>
                          <div className={`text-[10px] font-mono mt-0.5 ${active ? 'text-[#0B0F0C]/75' : 'text-[#9EA89F]'}`}>
                            {opt.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Crossfade Slider */}
                <div className="pt-3 border-t border-white/[0.06]">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2 text-[13px] font-medium text-[#F5F7F5]">
                      <Sliders className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
                      <span>Crossfade</span>
                    </div>
                    <span className="font-mono text-[12px] text-[var(--takt-accent)]">
                      {preferences.crossfadeSec === 0
                        ? isEn
                          ? 'Off'
                          : 'Mati'
                        : `${preferences.crossfadeSec}s`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={12}
                    step={1}
                    value={preferences.crossfadeSec}
                    onChange={(e) => onUpdatePreferences({ crossfadeSec: Number(e.target.value) })}
                    className="takt-range w-full"
                    style={{
                      background: `linear-gradient(to right, var(--takt-accent) ${(preferences.crossfadeSec / 12) * 100}%, rgba(255,255,255,0.12) ${(preferences.crossfadeSec / 12) * 100}%)`,
                    }}
                  />
                  <div className="flex justify-between font-mono text-[10px] text-[#9EA89F] mt-1">
                    <span>0s</span>
                    <span>6s</span>
                    <span>12s</span>
                  </div>
                </div>

                {/* Smart Auto-Mix Toggle */}
                <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[13.5px] font-medium text-[#F5F7F5] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
                      <span>Auto-Mix Psikologi</span>
                    </p>
                    <p className="text-[11.5px] text-[#9EA89F]">
                      {isEn
                        ? 'Queue similar mood tracks automatically at queue end'
                        : 'Tambahkan lagu bermood selaras saat antrean hampir habis'}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={preferences.autoMixEnabled}
                    onClick={() => {
                      triggerHaptic(6);
                      onUpdatePreferences({ autoMixEnabled: !preferences.autoMixEnabled });
                    }}
                    className={`w-12 h-7 rounded-full p-1 transition-colors cursor-pointer shrink-0 ${
                      preferences.autoMixEnabled ? 'bg-[var(--takt-accent)]' : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-[#0B0F0C] transition-transform ${
                        preferences.autoMixEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </section>

              {/* 3. Appearance & Language */}
              <section className="rounded-[22px] bg-[#141B16] border border-white/[0.06] p-4 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-[13px] font-medium text-[#F5F7F5]">
                    <Palette className="w-4 h-4 text-[var(--takt-accent)]" />
                    <span>{isEn ? 'Accent Color' : 'Aksen Warna'}</span>
                  </div>
                  <div className="flex items-center gap-1.5 p-1 rounded-full bg-[#0B0F0C] border border-white/[0.08]">
                    {(['lime', 'white'] as AccentTheme[]).map((theme) => (
                      <button
                        key={theme}
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          onUpdatePreferences({ accentTheme: theme });
                        }}
                        className={`h-8 px-3.5 rounded-full text-[12px] font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                          preferences.accentTheme === theme
                            ? 'bg-white/[0.14] text-[#F5F7F5]'
                            : 'text-[#9EA89F] hover:text-white'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ background: theme === 'lime' ? '#C6F432' : '#F5F7F5' }}
                        />
                        <span>{theme === 'lime' ? 'Lime' : 'Clean White'}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-[13px] font-medium text-[#F5F7F5]">
                    <Globe className="w-4 h-4 text-[var(--takt-accent)]" />
                    <span>{isEn ? 'Language' : 'Bahasa'}</span>
                  </div>
                  <div className="flex items-center gap-1.5 p-1 rounded-full bg-[#0B0F0C] border border-white/[0.08]">
                    {(['id', 'en'] as AppLanguage[]).map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          onUpdatePreferences({ language: lang });
                        }}
                        className={`h-8 px-3.5 rounded-full text-[12px] font-medium transition-all cursor-pointer ${
                          preferences.language === lang
                            ? 'bg-[var(--takt-accent)] text-[#0B0F0C] font-semibold'
                            : 'text-[#9EA89F] hover:text-white'
                        }`}
                      >
                        {lang === 'id' ? 'Indonesia' : 'English'}
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              {/* 4. Data Saver & Offline Storage Limit */}
              <section className="rounded-[22px] bg-[#141B16] border border-white/[0.06] p-4 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[13.5px] font-medium text-[#F5F7F5] flex items-center gap-1.5">
                      {extraDataSaver ? (
                        <EyeOff className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
                      ) : (
                        <ImageIcon className="w-3.5 h-3.5 text-[#9EA89F]" />
                      )}
                      <span>{isEn ? 'Extra Data Saver' : 'Mode Hemat Ekstra'}</span>
                    </p>
                    <p className="text-[11.5px] text-[#9EA89F]">
                      {isEn
                        ? 'Replace album covers with 0-byte geometric art'
                        : 'Ganti sampul lagu dengan pola geometris 0-byte'}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={extraDataSaver}
                    onClick={() => {
                      triggerHaptic(6);
                      onToggleExtraDataSaver();
                    }}
                    className={`w-12 h-7 rounded-full p-1 transition-colors cursor-pointer shrink-0 ${
                      extraDataSaver ? 'bg-[var(--takt-accent)]' : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-[#0B0F0C] transition-transform ${
                        extraDataSaver ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="pt-3 border-t border-white/[0.06]">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[13px] font-medium text-[#F5F7F5] flex items-center gap-1.5">
                      <HardDrive className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
                      <span>{isEn ? 'Offline Quota Limit' : 'Batas Kuota Offline'}</span>
                    </span>
                    <span className="font-mono text-[12px] text-[var(--takt-accent)]">
                      {preferences.offlineLimitMb} MB
                    </span>
                  </div>
                  <input
                    type="range"
                    min={128}
                    max={2048}
                    step={64}
                    value={preferences.offlineLimitMb}
                    onChange={(e) => onUpdatePreferences({ offlineLimitMb: Number(e.target.value) })}
                    className="takt-range w-full"
                    style={{
                      background: `linear-gradient(to right, var(--takt-accent) ${((preferences.offlineLimitMb - 128) / (2048 - 128)) * 100}%, rgba(255,255,255,0.12) ${((preferences.offlineLimitMb - 128) / (2048 - 128)) * 100}%)`,
                    }}
                  />
                  <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-[#9EA89F]">
                    <span>
                      Terpakai: {formatBytes(offlineUsedBytes)} ({offlineUsagePct}%)
                    </span>
                    <span>Sesi: {formatBytes(sessionBytes)}</span>
                  </div>
                </div>

                {/* Quick Maintenance Actions */}
                <div className="pt-3 border-t border-white/[0.06] flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      onClearApiCache();
                    }}
                    className="h-9 px-3.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[12px] text-white/80 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Clear API Cache' : 'Bersihkan Cache API'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      onClearSearchHistory();
                    }}
                    className="h-9 px-3.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[12px] text-white/80 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Clear Search History' : 'Hapus Riwayat Cari'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onReplayIntro();
                    }}
                    className="h-9 px-3.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[12px] text-white/80 flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Replay Intro' : 'Putar Intro'}</span>
                  </button>
                </div>

                {/* PWA Install */}
                <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-3">
                  <span className="text-[12.5px] text-[#9EA89F]">
                    {isEn ? 'Install App (PWA)' : 'Pasang Aplikasi (PWA)'}
                  </span>
                  <PWAInstallButton variant="panel" />
                </div>
              </section>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
