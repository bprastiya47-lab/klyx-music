import React from 'react';
import { CalendarDays, Check, Eye, Globe, Lock, Music2, Palette, Play, RotateCcw, Shield } from 'lucide-react';
import {
  APPEARANCE_DEFAULT_RESET_PATCH,
  clearLegacyAppearanceStorageKeys,
  triggerHaptic,
  type AccentTheme,
  type AppPreferences,
  type IntroMode,
} from '../../utils/appPreferences';
import {
  formatFestivalCalendarDate,
  getNextUpcomingFestival,
  resolveActiveFestivalTheme,
  type FestivalPreviewMode,
} from '../../utils/festivalThemes';
import { useI18n, type AppLocale } from '../../i18n';
import { SecurityAndBackupSection } from '../../features/v9/core/SecurityAndBackupSection';
import { BlockedTracksSettingsSection } from '../../features/v10/songBlocker/BlockedTracksSettingsSection';
import { VoiceScreenOffSettingsSection } from '../../features/v10/voiceBot/VoiceScreenOffSettingsSection';
import {
  KlyxConnectSettingsSection,
  WidgetEcosystemSettingsSection,
} from './ConnectAndWidgetSections';
import { SettingsToggleSwitch } from './SettingsToggleSwitch';

const THEME_OPTIONS: Array<{ id: NonNullable<AppPreferences['surfaceTheme']>; label: string }> = [
  { id: 'warm', label: 'Obsidian' },
  { id: 'amoled', label: 'AMOLED' },
  { id: 'high-contrast', label: 'Kontras' },
  { id: 'light', label: 'Light Editorial' },
];

const ACCENT_OPTIONS: Array<{ id: AccentTheme; label: string; dot: string }> = [
  { id: 'lime', label: 'ReFourX Lime', dot: '#C4F135' },
  { id: 'white', label: 'Bone White', dot: '#FFFFFF' },
];

export interface AppearancePrivacyTabProps {
  preferences: AppPreferences;
  onUpdatePreferences: (patch: Partial<AppPreferences>) => void;
  kidsEnabled: boolean;
  onToggleKidsMode: () => void;
  onNotify: (msg: string) => void;
  onClose: () => void;
  onSimulateBirthday?: () => void;
  onReplayIntro?: () => void;
  onReplayOnboarding?: () => void;
  isDesktop: boolean;
}

export const AppearancePrivacyTab: React.FC<AppearancePrivacyTabProps> = ({
  preferences,
  onUpdatePreferences,
  kidsEnabled,
  onToggleKidsMode,
  onNotify,
  onClose,
  onSimulateBirthday,
  onReplayIntro,
  onReplayOnboarding,
  isDesktop,
}) => {
  const { locale, setLocale, t } = useI18n();

  const handleLocaleChange = (nextLocale: AppLocale) => {
    if (nextLocale === locale) return;
    triggerHaptic(5);
    setLocale(nextLocale);
    onNotify(
      nextLocale === 'en'
        ? 'Language switched to English'
        : 'Bahasa aplikasi diubah ke Bahasa Indonesia'
    );
  };

  const handleResetAppearance = () => {
    triggerHaptic(8);
    clearLegacyAppearanceStorageKeys();
    onUpdatePreferences({ ...APPEARANCE_DEFAULT_RESET_PATCH });
    onNotify('Tampilan dikembalikan ke default (Standar Obsidian · ReFourX Lime).');
  };

  const nowDate = new Date();
  const todayCalendarLabel = formatFestivalCalendarDate(nowDate);
  const previewMode: FestivalPreviewMode = preferences.festivalThemePreview || 'auto';
  const isAutoCalendarMode = preferences.autoFestivalTheme !== false && previewMode === 'auto';
  const isAlbumDynamicMode = previewMode === 'album-dynamic';
  const isObsidianPlainMode =
    previewMode === 'none' || (previewMode === 'auto' && preferences.autoFestivalTheme === false);
  const autoDetectedToday = resolveActiveFestivalTheme({
    autoEnabled: true,
    previewMode: 'auto',
    birthDate: preferences.birthDate,
    listenerName: preferences.listenerName,
    now: nowDate,
  });
  const effectiveFestival = resolveActiveFestivalTheme({
    autoEnabled: preferences.autoFestivalTheme !== false,
    previewMode,
    birthDate: preferences.birthDate,
    listenerName: preferences.listenerName,
    now: nowDate,
  });
  const nextUpcomingFestival = getNextUpcomingFestival(nowDate, {
    birthDate: preferences.birthDate,
    listenerName: preferences.listenerName,
  });

  const handleEnableAutoCalendar = () => {
    triggerHaptic(5);
    onUpdatePreferences({
      autoFestivalTheme: true,
      festivalThemePreview: 'auto',
      festivalLiveAnimationsEnabled: true,
    });
    if (autoDetectedToday) {
      onNotify(`Kalender Auto aktif · Hari ini: ${autoDetectedToday.name}.`);
    } else if (nextUpcomingFestival) {
      onNotify(
        `Kalender Auto aktif · Otomatis menyala saat ${nextUpcomingFestival.spec.name} (${nextUpcomingFestival.dateLabel}).`
      );
    } else {
      onNotify('Tema Perayaan Otomatis mengikuti kalender perangkat.');
    }
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h3 className="font-display text-base sm:text-lg font-bold text-[#F4F7F4]">
            Tampilan, Aksesibilitas &amp; Privasi
          </h3>
          <p className="text-xs text-[#8E9690]">
            Permukaan obsidian, aksen, tema perayaan hidup, bahasa, mode anak, layar kunci &amp; keamanan
          </p>
        </div>
        <button
          type="button"
          onClick={handleResetAppearance}
          className="min-h-[36px] px-3.5 rounded-full bg-[#121613] hover:bg-[#171C18] border border-white/[0.10] hover:border-[#C4F135]/45 text-xs font-semibold text-[#C8D0CA] hover:text-[#F4F7F4] inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5 text-[#C4F135]" aria-hidden="true" />
          <span>Reset tampilan ke default</span>
        </button>
      </div>

      {/* 2-Column Wide Studio Grid matching Audio & DSP */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* LEFT COLUMN: Surface, Language, Intro & Accessibility Toggles */}
        <div className="space-y-4">
          {/* Permukaan & Aksen */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Palette className="w-4 h-4 text-[#C4F135] shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#F4F7F4] tracking-tight">Permukaan &amp; Aksen</p>
                  <p className="text-xs text-[#8E9690] mt-0.5">Dasar gelap obsidian dan sorotan kontrol aktif</p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {ACCENT_OPTIONS.map((ac) => (
                  <button
                    key={ac.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic(5);
                      onUpdatePreferences({ accentTheme: ac.id });
                    }}
                    aria-label={`Aksen ${ac.label}`}
                    className={`w-6 h-6 rounded-full flex items-center justify-center cursor-pointer transition-transform ${
                      preferences.accentTheme === ac.id
                        ? 'ring-2 ring-white ring-offset-2 ring-offset-[#121613] scale-105'
                        : 'opacity-70 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: ac.dot }}
                  />
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {THEME_OPTIONS.map((tm) => {
                const isSelected = (preferences.surfaceTheme || 'warm') === tm.id;
                const swatchBg =
                  tm.id === 'warm'
                    ? '#0B0F0C'
                    : tm.id === 'amoled'
                      ? '#000000'
                      : tm.id === 'light'
                        ? '#F6F5F2'
                        : '#050505';
                return (
                  <button
                    key={tm.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic(5);
                      onUpdatePreferences({ surfaceTheme: tm.id });
                    }}
                    className={`group flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#171C19] border-[#C4F135]/70 text-[#F4F7F4]'
                        : 'bg-[#0B0F0C] border-white/[0.07] text-[#A1A8A3] hover:text-[#F4F7F4] hover:border-white/20'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-md shrink-0 ${
                        tm.id === 'light' ? 'border border-black/15' : 'border border-white/20'
                      }`}
                      style={{ backgroundColor: swatchBg }}
                    />
                    <span className="text-xs font-medium truncate">{tm.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bahasa Aplikasi (Indonesia / English) */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Globe className="w-4 h-4 text-[#C4F135] shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F4F7F4]">{t('settings.language')}</p>
                <p className="text-xs text-[#8E9690] mt-0.5">{t('settings.languageDesc')}</p>
              </div>
            </div>
            <div
              className="inline-grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0B0F0C] border border-white/[0.07] shrink-0"
              role="radiogroup"
              aria-label={t('settings.language')}
            >
              {(
                [
                  { id: 'id' as AppLocale, label: 'Indonesia' },
                  { id: 'en' as AppLocale, label: 'English' },
                ] as const
              ).map((opt) => {
                const active = locale === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => handleLocaleChange(opt.id)}
                    className={`min-h-[36px] px-3.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#C4F135] text-[#0B0F0C]'
                        : 'text-[#A1A8A3] hover:text-[#F4F7F4]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Animasi Pembuka ReFourX */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] p-5 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F4F7F4]">Animasi Pembuka ReFourX</p>
                <p className="text-xs text-[#8E9690] mt-0.5">
                  Tampil saat membuka aplikasi (mendukung skip 1-ketuk &amp; mode hemat gerak)
                </p>
              </div>
              {(onReplayIntro || onReplayOnboarding) && (
                <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
                  {onReplayIntro && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        onClose();
                        onReplayIntro();
                      }}
                      className="shrink-0 min-h-[36px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-semibold text-[#F4F7F4] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Play className="w-3 h-3 text-[#C4F135]" aria-hidden="true" />
                      <span>Putar Ulang Intro</span>
                    </button>
                  )}
                  {onReplayOnboarding && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        onClose();
                        onReplayOnboarding();
                      }}
                      className="shrink-0 min-h-[36px] px-3.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.10] border border-white/[0.08] text-xs font-semibold text-[#C8D0CA] hover:text-[#F4F7F4] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <span>Lihat Onboarding</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <div
              className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0B0F0C] border border-white/[0.07]"
              role="radiogroup"
              aria-label="Mode Animasi Pembuka ReFourX"
            >
              {(
                [
                  { id: 'full' as IntroMode, label: 'Penuh 2.4d' },
                  { id: 'short' as IntroMode, label: 'Cepat 1.35d' },
                  { id: 'off' as IntroMode, label: 'Mati' },
                ] as const
              ).map((opt) => {
                const active = (preferences.introMode || 'full') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      triggerHaptic(5);
                      onUpdatePreferences({ introMode: opt.id });
                      onNotify(
                        opt.id === 'off'
                          ? 'Animasi pembuka dinonaktifkan.'
                          : `Animasi pembuka diatur ke ${opt.label}.`
                      );
                    }}
                    className={`min-h-[36px] px-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#C4F135] text-[#0B0F0C]'
                        : 'text-[#A1A8A3] hover:text-[#F4F7F4]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Kurangi Silau */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] px-5 py-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <Eye className="w-4 h-4 text-[#A1A8A3] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F4F7F4]">Kurangi Silau &amp; Jaga Kontras</p>
                <p className="text-xs text-[#8E9690] mt-0.5">
                  Redam cahaya latar dan pertahankan keterbacaan teks di ruang redup
                </p>
              </div>
            </div>
            <SettingsToggleSwitch
              checked={preferences.reduceGlare}
              onChange={() => onUpdatePreferences({ reduceGlare: !preferences.reduceGlare })}
              label="Kurangi Silau"
            />
          </div>

          {/* Mode Anak */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] px-5 py-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <Shield className="w-4 h-4 text-[#A1A8A3] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F4F7F4]">
                  Mode Anak &amp; Filter Konten Eksplisit
                </p>
                <p className="text-xs text-[#8E9690] mt-0.5">
                  Saring lagu eksplisit untuk pengalaman dengar ramah keluarga
                </p>
              </div>
            </div>
            <SettingsToggleSwitch
              checked={kidsEnabled}
              onChange={onToggleKidsMode}
              label="Mode Anak dan Filter Konten Eksplisit"
            />
          </div>
        </div>

        {/* RIGHT COLUMN: Festival Live Themes + Lockscreen Controls */}
        <div className="space-y-4">
          {/* Studio Tema Perayaan & Figuran Hidup */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] p-5 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white tracking-tight">
                  Tema Perayaan &amp; Figuran Hidup
                </p>
                <p className="text-xs text-white/50 mt-0.5">
                  Pilih tema musiman dengan palet obsidian terkurasi dan figuran hidup di seluruh layar
                </p>
              </div>
              <SettingsToggleSwitch
                checked={preferences.festivalLiveAnimationsEnabled !== false}
                onChange={() =>
                  onUpdatePreferences({
                    festivalLiveAnimationsEnabled: !(
                      preferences.festivalLiveAnimationsEnabled !== false
                    ),
                  })
                }
                label="Animasi Tema Hidup"
              />
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0C0F0D] border border-white/[0.06]">
              {(
                [
                  {
                    id: 'auto',
                    label: 'Otomatis',
                    active: isAutoCalendarMode,
                    onClick: handleEnableAutoCalendar,
                  },
                  {
                    id: 'album',
                    label: 'Sampul Album',
                    active: isAlbumDynamicMode,
                    onClick: () => {
                      onUpdatePreferences({
                        autoFestivalTheme: true,
                        festivalThemePreview: 'album-dynamic',
                      });
                      onNotify('Tema Dinamis Sampul Album diaktifkan.');
                    },
                  },
                  {
                    id: 'obsidian',
                    label: 'Obsidian Polos',
                    active: isObsidianPlainMode,
                    onClick: () => {
                      onUpdatePreferences({
                        autoFestivalTheme: false,
                        festivalThemePreview: 'none',
                      });
                      onNotify('Tema perayaan dimatikan (Obsidian Polos).');
                    },
                  },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic(5);
                    mode.onClick();
                  }}
                  className={`h-8 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                    mode.active
                      ? 'bg-[#1D241F] text-white border border-white/12'
                      : 'text-white/55 hover:text-white'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            {/* Live Device Calendar Status Strip */}
            <div
              data-festival-calendar-status="true"
              className="rounded-xl bg-[#0C0F0D] border border-white/[0.07] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5"
            >
              <div className="min-w-0 flex items-start gap-2.5">
                <CalendarDays
                  className="w-4 h-4 mt-0.5 shrink-0 text-[var(--klyx-accent-primary,#C4F135)]"
                  aria-hidden="true"
                />
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-white">
                    <span>Kalender · {todayCalendarLabel}</span>
                    {effectiveFestival && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white/[0.06] text-[10px] font-semibold text-white/90">
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: effectiveFestival.accentHex }}
                        />
                        {isAutoCalendarMode ? `Auto: ${effectiveFestival.name}` : `Aktif: ${effectiveFestival.name}`}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-white/55 leading-snug">
                    {isAutoCalendarMode
                      ? autoDetectedToday
                        ? nextUpcomingFestival
                          ? `Tema ${autoDetectedToday.name} aktif otomatis hari ini. Berikutnya: ${nextUpcomingFestival.spec.name} (${nextUpcomingFestival.dateLabel} · ${nextUpcomingFestival.daysUntil} hari lagi).`
                          : `Tema ${autoDetectedToday.name} aktif otomatis mengikuti kalender hari ini.`
                        : nextUpcomingFestival
                          ? `Hari biasa — otomatis menyala saat ${nextUpcomingFestival.spec.name} (${nextUpcomingFestival.dateLabel} · ${nextUpcomingFestival.daysUntil} hari lagi).`
                          : 'Mengikuti kalender perangkat secara otomatis setiap pergantian hari.'
                      : isAlbumDynamicMode
                        ? 'Warna latar menyesuaikan sampul lagu yang sedang diputar.'
                        : isObsidianPlainMode
                          ? autoDetectedToday
                            ? `Mode polos aktif. Hari ini sebenarnya ${autoDetectedToday.name} di kalender.`
                            : 'Mode Obsidian Polos aktif. Pilih Otomatis agar mengikuti kalender.'
                          : `Pratinjau manual ${effectiveFestival?.name ?? previewMode} aktif di seluruh aplikasi.`}
                  </p>
                  {preferences.surfaceTheme === 'light' && effectiveFestival && (
                    <p className="text-[10px] text-amber-300/85">
                      Mode Light Editorial aktif — ganti Permukaan ke Obsidian agar palet warna perayaan tampil penuh.
                    </p>
                  )}
                  {(preferences.festivalLiveAnimationsEnabled === false || preferences.ultraBatterySaver) &&
                    effectiveFestival && (
                      <p className="text-[10px] text-white/45">
                        Animasi figuran dijeda; palet warna &amp; aura statis tetap aktif.
                      </p>
                    )}
                </div>
              </div>
              {!isAutoCalendarMode && (
                <button
                  type="button"
                  onClick={handleEnableAutoCalendar}
                  className="h-7 px-2.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.10] text-[11px] font-semibold text-white shrink-0 transition-colors cursor-pointer"
                >
                  Ikuti Kalender
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {(
                [
                  {
                    id: 'christmas' as FestivalPreviewMode,
                    name: 'Natal',
                    figure: 'Kereta Santa',
                    bg: '#100B0B',
                    surface: '#1D1412',
                    accent: '#F5C451',
                    secondary: '#EF4444',
                  },
                  {
                    id: 'new-year' as FestivalPreviewMode,
                    name: 'Tahun Baru',
                    figure: 'Kembang Api',
                    bg: '#0A0D12',
                    surface: '#141B24',
                    accent: '#F5C451',
                    secondary: '#C4F135',
                  },
                  {
                    id: 'islamic' as FestivalPreviewMode,
                    name: 'Ramadan',
                    figure: 'Lentera Fanoos',
                    bg: '#08120E',
                    surface: '#11221B',
                    accent: '#F5C451',
                    secondary: '#34D399',
                  },
                  {
                    id: 'imlek' as FestivalPreviewMode,
                    name: 'Imlek',
                    figure: 'Lampion Emas',
                    bg: '#14090A',
                    surface: '#241112',
                    accent: '#F5C451',
                    secondary: '#DC2626',
                  },
                  {
                    id: 'independence-id' as FestivalPreviewMode,
                    name: '17 Agustus',
                    figure: 'Umbul-Umbul',
                    bg: '#120A0B',
                    surface: '#201314',
                    accent: '#EF4444',
                    secondary: '#F8FAFC',
                  },
                  {
                    id: 'nyepi-waisak' as FestivalPreviewMode,
                    name: 'Nyepi & Waisak',
                    figure: 'Lentera Teratai',
                    bg: '#0E0B14',
                    surface: '#1A1424',
                    accent: '#FBBF24',
                    secondary: '#C4B5FD',
                  },
                  {
                    id: 'birthday' as FestivalPreviewMode,
                    name: 'Ulang Tahun',
                    figure: 'Balon & Konfeti',
                    bg: '#0C100B',
                    surface: '#171E15',
                    accent: '#C4F135',
                    secondary: '#F5C451',
                  },
                  {
                    id: 'auto' as FestivalPreviewMode,
                    name: 'Kalender Auto',
                    figure: 'Ikuti Tanggal',
                    bg: '#0B0F0C',
                    surface: '#151C17',
                    accent: '#C4F135',
                    secondary: '#9BA89E',
                  },
                ]
              ).map((swatch) => {
                const isSelected =
                  swatch.id === 'auto' ? isAutoCalendarMode : previewMode === swatch.id;
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      if (swatch.id === 'auto') {
                        handleEnableAutoCalendar();
                        return;
                      }
                      onUpdatePreferences({
                        festivalThemePreview: swatch.id,
                        autoFestivalTheme: true,
                        festivalLiveAnimationsEnabled: true,
                      });
                      onNotify(`Tema ${swatch.name} diaktifkan di seluruh layar.`);
                      if (swatch.id === 'birthday' && onSimulateBirthday) {
                        onClose();
                        onSimulateBirthday();
                      }
                    }}
                    className={`group rounded-xl overflow-hidden border text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'border-[#C4F135] ring-1 ring-[#C4F135]/40 bg-[#141A16]'
                        : 'border-white/[0.08] hover:border-white/25 bg-[#0F1310]'
                    }`}
                  >
                    {/* Miniature Live Palette + Vector Figure Canvas */}
                    <div
                      className="relative h-14 w-full overflow-hidden border-b border-white/[0.06]"
                      style={{
                        background: `linear-gradient(135deg, ${swatch.bg} 0%, ${swatch.surface} 100%)`,
                      }}
                    >
                      <div
                        className="absolute bottom-2 left-2.5 h-1 w-8 rounded-full opacity-85"
                        style={{ backgroundColor: swatch.accent }}
                      />
                      <div
                        className="absolute bottom-2 left-12 h-1 w-3.5 rounded-full opacity-55"
                        style={{ backgroundColor: swatch.secondary }}
                      />
                      <svg
                        viewBox="0 0 64 36"
                        className="absolute right-1.5 top-1.5 w-14 h-9 opacity-95"
                        aria-hidden="true"
                      >
                        {swatch.id === 'christmas' && (
                          <g>
                            <path d="M2,4 Q32,12 62,4" fill="none" stroke="#15803D" strokeWidth="2.2" />
                            <circle cx="16" cy="7" r="1.4" fill="#F5C451" />
                            <circle cx="32" cy="8" r="1.4" fill="#EF4444" />
                            <circle cx="48" cy="7" r="1.4" fill="#FFF7DB" />
                            <path d="M5,27 L25,27 Q29,27 30,23" fill="none" stroke="#F5C451" strokeWidth="1.6" strokeLinecap="round" />
                            <path d="M8,24 L11,17 L23,19 L26,24 Z" fill="#DC2626" stroke="#F5C451" strokeWidth="0.8" />
                            <circle cx="18" cy="15" r="2.1" fill="#FFF7DB" />
                            <path d="M16,13 L19,9 L21,13 Z" fill="#EF4444" />
                            <ellipse cx="44" cy="18" rx="5.5" ry="2.4" fill="#FDE68A" transform="rotate(-8 44 18)" />
                            <circle cx="51" cy="14" r="1.5" fill="#EF4444" />
                            <circle cx="8" cy="12" r="1.1" fill="#FFF" opacity="0.85" />
                            <circle cx="34" cy="13" r="1.2" fill="#BAE6FD" opacity="0.75" />
                          </g>
                        )}
                        {swatch.id === 'new-year' && (
                          <g stroke={swatch.accent} strokeWidth="1.4" strokeLinecap="round">
                            <line x1="38" y1="18" x2="38" y2="6" />
                            <line x1="38" y1="18" x2="49" y2="10" stroke={swatch.secondary} />
                            <line x1="38" y1="18" x2="50" y2="21" />
                            <line x1="38" y1="18" x2="38" y2="30" stroke="#38BDF8" />
                            <line x1="38" y1="18" x2="27" y2="25" />
                            <line x1="38" y1="18" x2="26" y2="11" stroke={swatch.secondary} />
                            <circle cx="38" cy="18" r="2.6" fill="#FFFBEB" stroke="none" />
                            <circle cx="16" cy="12" r="1.4" fill="#F5C451" stroke="none" />
                            <circle cx="54" cy="27" r="1.3" fill="#C4F135" stroke="none" />
                          </g>
                        )}
                        {swatch.id === 'islamic' && (
                          <g>
                            <path d="M2,3 Q18,10 34,3 Q50,10 62,3" fill="none" stroke="rgba(245,196,81,0.55)" strokeWidth="1" />
                            <line x1="46" y1="0" x2="46" y2="9" stroke="#F5C451" strokeWidth="1.2" />
                            <path d="M46,9 L51,14 L50,24 L46,28 L42,24 L41,14 Z" fill="rgba(16,185,129,0.34)" stroke="#F5C451" strokeWidth="1.2" />
                            <ellipse cx="46" cy="19" rx="1.8" ry="3.2" fill="#FFFBEB" />
                            <path d="M24,9 A7,7 0 1,0 29,20 A5.5,5.5 0 1,1 24,9 Z" fill="#F5C451" />
                            <polygon points="33,12 34,14 36,15 34,16 33,18 32,16 30,15 32,14" fill="#FFFBEB" />
                          </g>
                        )}
                        {swatch.id === 'imlek' && (
                          <g>
                            <line x1="44" y1="0" x2="44" y2="6" stroke="#F5C451" strokeWidth="1.3" />
                            <rect x="39" y="6" width="10" height="2.4" rx="1" fill="#F5C451" />
                            <ellipse cx="44" cy="17" rx="9" ry="9.5" fill="rgba(220,38,38,0.88)" stroke="#F5C451" strokeWidth="1.2" />
                            <polygon points="44,12 48,17 44,22 40,17" fill="#F5C451" />
                            <line x1="44" y1="26.5" x2="44" y2="33" stroke="#F5C451" strokeWidth="1.5" />
                            <circle cx="18" cy="14" r="2.2" fill="#FDA4AF" />
                            <circle cx="25" cy="21" r="1.8" fill="#FB7185" />
                          </g>
                        )}
                        {swatch.id === 'independence-id' && (
                          <g>
                            <path d="M4,5 Q32,15 60,6" fill="none" stroke="rgba(245,196,81,0.65)" strokeWidth="1.2" />
                            <polygon points="10,8 20,10 15,21" fill="#DC2626" />
                            <polygon points="23,10 33,11 28,22" fill="#F8FAFC" />
                            <polygon points="36,11 46,10 41,22" fill="#DC2626" />
                            <polygon points="49,9 58,7 53,19" fill="#F8FAFC" />
                            <rect x="16" y="25" width="4" height="2.2" rx="0.5" fill="#F5C451" />
                            <rect x="44" y="26" width="4" height="2.2" rx="0.5" fill="#DC2626" />
                          </g>
                        )}
                        {swatch.id === 'nyepi-waisak' && (
                          <g>
                            <path d="M18,12 Q22,8 26,12 L27,23 Q22,26 17,23 Z" fill="rgba(251,191,36,0.85)" stroke="#FFFBEB" strokeWidth="0.8" />
                            <path d="M44,8 Q48,16 44,25 Q40,16 44,8 Z" fill="#FBBF24" />
                            <path d="M44,25 Q35,19 32,13 Q39,17 44,25 Z M44,25 Q53,19 56,13 Q49,17 44,25 Z" fill="#C4B5FD" opacity="0.9" />
                            <circle cx="34" cy="9" r="1.2" fill="#FFFBEB" />
                          </g>
                        )}
                        {swatch.id === 'birthday' && (
                          <g>
                            <path d="M4,5 Q32,11 60,5" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="1" />
                            <polygon points="10,6 17,7 13.5,13" fill="#F472B6" />
                            <polygon points="20,7 27,8 23.5,14" fill="#38BDF8" />
                            <ellipse cx="36" cy="15" rx="5.8" ry="7.4" fill="rgba(196,241,53,0.65)" stroke="#C4F135" strokeWidth="1.1" />
                            <ellipse cx="48" cy="18" rx="5.2" ry="6.8" fill="rgba(245,196,81,0.65)" stroke="#F5C451" strokeWidth="1.1" />
                            <path d="M36,22.5 L35,32 M48,25 L49,33" stroke="rgba(255,255,255,0.55)" strokeWidth="1" />
                          </g>
                        )}
                        {swatch.id === 'auto' && (
                          <g stroke="#C4F135" strokeWidth="1.3" fill="none">
                            <rect x="33" y="8" width="18" height="18" rx="4" opacity="0.85" />
                            <line x1="33" y1="14" x2="51" y2="14" opacity="0.55" />
                            <circle cx="42" cy="20" r="2" fill="#C4F135" stroke="none" />
                          </g>
                        )}
                      </svg>

                      {isSelected && (
                        <span className="absolute top-1.5 left-1.5 w-4 h-4 rounded-full bg-[#C4F135] text-[#0B0F0C] flex items-center justify-center">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </span>
                      )}
                    </div>

                    <div className="px-2.5 py-2">
                      <p className="text-xs font-semibold text-white truncate">{swatch.name}</p>
                      <p className="text-[10px] text-white/48 truncate">{swatch.figure}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Lirik & Pemutar Media di Semua Layar Kunci */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] px-5 py-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <Music2 className="w-4 h-4 text-[#C4F135] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F4F7F4]">Lirik &amp; Pemutar Media di Semua Layar Kunci</p>
                <p className="text-xs text-[#8E9690] mt-0.5">
                  Tampilkan baris lirik sinkron &amp; kontrol lengkap (Prev, Play/Pause, Next, Seek) di layar kunci Android, iOS, Windows, macOS, Linux &amp; Web/PWA
                </p>
              </div>
            </div>
            <SettingsToggleSwitch
              checked={preferences.lockscreenLyricsEnabled !== false}
              onChange={() =>
                onUpdatePreferences({
                  lockscreenLyricsEnabled: preferences.lockscreenLyricsEnabled === false,
                })
              }
              label="Lirik Sinkron di Layar Kunci"
            />
          </div>

          {/* Layar Kunci Penuh Android */}
          <div className="rounded-2xl bg-[#121613] border border-white/[0.08] px-5 py-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <Lock className="w-4 h-4 text-[#A1A8A3] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F4F7F4]">
                  Layar Kunci Penuh (Lirik + Media Player) <span className="text-[10px] font-mono uppercase text-[#8E9690] ml-1">Android</span>
                </p>
                <p className="text-xs text-[#8E9690] mt-0.5">
                  Opsional: buka pemutar layar kunci penuh dengan 5 baris lirik sinkron, Jam &amp; Tanggal, SeekBar interaktif, Shuffle/Repeat, -10d/+10d &amp; tombol cepat Mic Leo (bisa juga dibuka 1-ketuk dari tombol Lirik di notifikasi Media3)
                </p>
              </div>
            </div>
            <SettingsToggleSwitch
              checked={Boolean(preferences.androidLockscreenOverlayEnabled)}
              onChange={() =>
                onUpdatePreferences({
                  androidLockscreenOverlayEnabled: !preferences.androidLockscreenOverlayEnabled,
                })
              }
              label="Layar Lirik Penuh saat Terkunci Android"
            />
          </div>
        </div>
      </div>

      {/* Lower 2-Column Ecosystem & Security Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start pt-1">
        <div className="space-y-4 min-w-0">
          <div className="space-y-2.5">
            <h4 className="px-1 text-sm font-semibold text-[#F4F7F4]">
              Keamanan Privasi, Sesi Perangkat &amp; Cadangan .klyx
            </h4>
            <SecurityAndBackupSection />
          </div>
          <BlockedTracksSettingsSection onNotify={onNotify} />
        </div>

        <div className="space-y-4 min-w-0">
          <KlyxConnectSettingsSection />
          <VoiceScreenOffSettingsSection onNotify={onNotify} />
          <WidgetEcosystemSettingsSection isDesktop={isDesktop} />
        </div>
      </div>
    </section>
  );
};
