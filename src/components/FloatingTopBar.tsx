import React, { useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  Camera,
  Car,
  Command,
  Compass,
  Disc3,
  EyeOff,
  FileText,
  Flame,
  HardDrive,
  Image as ImageIcon,
  ListMusic,
  Mic,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Search,
  Settings,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react';
import type { NavTab } from '../types/music';
import type { RegionCode } from '../utils/appPreferences';
import { formatBytes } from '../utils/dataTracker';
import { PWAInstallButton } from './PWAInstallButton';
import { KlyxLogo, KlyxMark } from './KlyxLogo';

export type TopBarCategory = 'all' | 'music' | 'indie' | 'podcast' | 'radio';

interface FloatingTopBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  searchInput: string;
  onQuickSearchChange: (val: string) => void;
  onQuickSearchFocus: () => void;
  onSubmitSearch?: () => void;
  lyricMode?: boolean;
  onToggleLyricMode?: () => void;
  activeCategory?: TopBarCategory;
  onSelectCategory?: (cat: TopBarCategory) => void;
  sidebarCollapsed?: boolean;
  onToggleSidebarCollapse?: () => void;
  isOnline: boolean;
  offlineCount: number;
  sessionBytes: number;
  extraDataSaver: boolean;
  batterySaver?: boolean;
  eqEnabled: boolean;
  listenerName?: string;
  userAvatarUrl?: string | null;
  regionCode?: RegionCode;
  isLoggedIn?: boolean;
  onToggleExtraDataSaver: () => void;
  onOpenEq: () => void;
  onOpenListen: () => void;
  onOpenProfile?: () => void;
  onOpenSettings?: () => void;
  onOpenCommandPalette?: () => void;
  onOpenSocial?: () => void;
  onOpenStudio?: () => void;
  onOpenCam?: () => void;
  onOpenDriving?: () => void;
  onReplayIntro: () => void;
}

const TOP_CATEGORIES: ReadonlyArray<{ id: TopBarCategory; label: string }> = [
  { id: 'all', label: 'Semua' },
  { id: 'music', label: 'Musik' },
  { id: 'indie', label: 'Indie/SoundCloud' },
  { id: 'podcast', label: 'Podcast' },
  { id: 'radio', label: 'Radio' },
];

/**
 * Responsive Navigation Shell (100% Zoom Desktop Fit + Mobile Sub-Tab Header):
 * - Desktop Sidebar (`hidden lg:flex`): fixed `h-screen flex-col overflow-hidden` (`w-[230px]` / `w-[68px]` collapsible)
 *   so every item fits cleanly at 100% browser zoom (`1366x768` & `1920x1080`) without vertical clipping.
 * - Desktop Top Bar (`h-14`): search input + category pills (`Semua`, `Musik`, `Podcast`, `Radio`) + Profile Pill + Settings Gear.
 * - Mobile Top Bar (`<lg`): compact bar with Profile Pill + Search + Listen + EQ.
 */
export const FloatingTopBar: React.FC<FloatingTopBarProps> = ({
  activeTab,
  onSelectTab,
  searchInput,
  onQuickSearchChange,
  onQuickSearchFocus,
  onSubmitSearch,
  lyricMode = false,
  onToggleLyricMode,
  activeCategory = 'all',
  onSelectCategory,
  sidebarCollapsed = false,
  onToggleSidebarCollapse,
  isOnline,
  offlineCount,
  sessionBytes,
  extraDataSaver,
  batterySaver = false,
  eqEnabled,
  listenerName = 'Pendengar',
  userAvatarUrl = null,
  regionCode = 'ID',
  isLoggedIn = false,
  onToggleExtraDataSaver,
  onOpenEq,
  onOpenListen,
  onOpenProfile,
  onOpenSettings,
  onOpenCommandPalette,
  onOpenStudio,
  onOpenCam,
  onOpenDriving,
  onReplayIntro,
}) => {
  const initials =
    listenerName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join('') || 'KL';

  const navItems: { id: NavTab; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: 'home', label: 'Beranda', icon: <Disc3 className="w-4 h-4 shrink-0" /> },
    { id: 'search', label: 'Eksplorasi', icon: <Compass className="w-4 h-4 shrink-0" /> },
    { id: 'playlists', label: 'Playlist', icon: <ListMusic className="w-4 h-4 shrink-0" /> },
    { id: 'social', label: 'Sosial & DM', icon: <Flame className="w-4 h-4 shrink-0" /> },
    {
      id: 'offline',
      label: 'Offline Deck',
      icon: <HardDrive className="w-4 h-4 shrink-0" />,
      count: offlineCount > 0 ? offlineCount : undefined,
    },
  ];

  const studioTools: Array<{
    id: string;
    label: string;
    icon: React.ReactNode;
    onClick: () => void;
    active?: boolean;
  }> = [
    {
      id: 'listen',
      label: 'Listen',
      icon: <AudioLines className="w-4 h-4 text-[#C4F135]" />,
      onClick: onOpenListen,
    },
    ...(onOpenStudio
      ? [
          {
            id: 'studio',
            label: 'Studio',
            icon: <Sparkles className="w-4 h-4 text-[#C4F135]" />,
            onClick: onOpenStudio,
          },
        ]
      : []),
    ...(onOpenCam
      ? [
          {
            id: 'cam',
            label: 'ReFourX Cam',
            icon: <Camera className="w-4 h-4 text-[#C4F135]" />,
            onClick: onOpenCam,
          },
        ]
      : []),
    ...(onOpenCommandPalette
      ? [
          {
            id: 'hub',
            label: 'ReFourX Hub',
            icon: <Command className="w-4 h-4 text-[#8E9690]" />,
            onClick: onOpenCommandPalette,
          },
        ]
      : []),
    ...(onOpenDriving
      ? [
          {
            id: 'driving',
            label: 'Berkendara',
            icon: <Car className="w-4 h-4 text-[#8E9690]" />,
            onClick: onOpenDriving,
          },
        ]
      : []),
    {
      id: 'eq',
      label: 'Equalizer',
      icon: <Sliders className={`w-4 h-4 ${eqEnabled ? 'text-[#C4F135]' : 'text-[#8E9690]'}`} />,
      onClick: onOpenEq,
      active: eqEnabled,
    },
  ];

  const [desktopSearchExpanded, setDesktopSearchExpanded] = useState(false);
  const [mobileSearchExpanded, setMobileSearchExpanded] = useState(false);
  const desktopInputRef = useRef<HTMLInputElement | null>(null);
  const mobileInputRef = useRef<HTMLInputElement | null>(null);
  const isDesktopSearchExpanded = desktopSearchExpanded || searchInput.trim().length > 0;

  // Never show a duplicate mobile top-bar search input when already on the Explore/Search tab
  useEffect(() => {
    if (activeTab === 'search' && mobileSearchExpanded) {
      setMobileSearchExpanded(false);
    }
  }, [activeTab, mobileSearchExpanded]);

  // Quick "/" keyboard shortcut to expand and focus the top search bar from anywhere
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== '/' || ev.metaKey || ev.ctrlKey || ev.altKey) return;
      const target = ev.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || target?.isContentEditable) return;
      ev.preventDefault();
      setDesktopSearchExpanded(true);
      onQuickSearchFocus();
      window.setTimeout(() => desktopInputRef.current?.focus(), 30);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onQuickSearchFocus]);

  const headerGlassClass =
    batterySaver || extraDataSaver ? 'takt-glass' : 'rfx-liquid-glass rfx-liquid-glass-surface';

  return (
    <>
      {/* MOBILE TOP BAR (<lg: Single unified header across Home, Search, Playlists, Social, Offline) */}
      <header
        className={`lg:hidden sticky top-0 z-30 h-[56px] px-3 pt-safe ${headerGlassClass} !border-x-0 !border-t-0 flex items-center justify-between gap-1.5 min-w-0 overflow-x-clip transition-colors`}
        style={{
          borderColor: 'var(--klyx-border-subtle, rgba(255,255,255,0.08))',
        }}
      >
          {mobileSearchExpanded && activeTab !== 'search' ? (
            <div className="flex items-center gap-1.5 flex-1 min-w-0 animate-[fadeIn_160ms_ease-out]">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-[#C4F135] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={mobileInputRef}
                  type="search"
                  value={searchInput}
                  onChange={(e) => onQuickSearchChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      setMobileSearchExpanded(false);
                      onQuickSearchFocus();
                      onSubmitSearch?.();
                    } else if (e.key === 'Escape') {
                      setMobileSearchExpanded(false);
                    }
                  }}
                  placeholder={lyricMode ? 'Ketik penggalan lirik...' : 'Cari lagu, artis, lirik...'}
                  aria-label="Pencarian cepat mobile"
                  className="w-full h-9 pl-8 pr-8 rounded-full bg-[#121713] border border-[#C4F135]/55 text-xs text-[#F4F7F4] placeholder:text-[#636C66] focus:outline-none focus:border-[#C4F135]"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => onQuickSearchChange('')}
                    aria-label="Hapus teks pencarian"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E9690] hover:text-[#F4F7F4] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  if (searchInput.trim()) {
                    setMobileSearchExpanded(false);
                    onQuickSearchFocus();
                    onSubmitSearch?.();
                  } else {
                    setMobileSearchExpanded(false);
                  }
                }}
                aria-label={searchInput.trim() ? 'Jalankan pencarian' : 'Tutup kolom pencarian'}
                className={`h-8 px-2.5 rounded-full text-[11px] font-semibold shrink-0 cursor-pointer ${
                  searchInput.trim()
                    ? 'bg-[#C4F135] text-[#0B0F0C]'
                    : 'bg-[#121713] border border-white/[0.08] text-[#8E9690] hover:text-[#F4F7F4]'
                }`}
              >
                {searchInput.trim() ? 'Cari' : 'Tutup'}
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onSelectTab('home')}
                aria-label="Kembali ke Beranda ReFourX"
                className="flex items-center shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4F135] rounded-full"
              >
                <KlyxLogo compact />
              </button>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onOpenListen}
                  aria-label="ReFourX Listen — Deteksi Lagu dengan Mikrofon"
                  className="w-9 h-9 shrink-0 rounded-full border border-white/[0.08] bg-[#121713] text-[#F4F7F4]/85 hover:text-[#C4F135] hover:border-[#C4F135]/40 flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                >
                  <Mic className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={onOpenEq}
                  aria-label="Buka Equalizer & DSP Pro"
                  className={`w-9 h-9 shrink-0 rounded-full border flex items-center justify-center active:scale-95 transition-all cursor-pointer ${
                    eqEnabled
                      ? 'border-[#C4F135]/50 bg-[#121713] text-[#C4F135]'
                      : 'border-white/[0.08] bg-[#121713] text-[#F4F7F4]/85 hover:text-[#C4F135]'
                  }`}
                >
                  <Sliders className="w-4 h-4" />
                </button>

                {onOpenProfile && (
                  <button
                    type="button"
                    onClick={onOpenProfile}
                    aria-label="Buka Profil & Akun"
                    className="relative w-9 h-9 shrink-0 rounded-full border border-white/[0.14] bg-[#121713] hover:border-[#C4F135]/50 overflow-hidden flex items-center justify-center text-xs font-display font-bold text-[#F4F7F4] active:scale-95 transition-all cursor-pointer"
                  >
                    {userAvatarUrl ? (
                      <img
                        src={userAvatarUrl}
                        alt={listenerName}
                        className="w-full h-full object-cover object-top"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <span>{initials}</span>
                    )}
                    {isLoggedIn && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-0.5 right-0.5 w-2 h-2 rounded-full bg-[#C4F135] ring-1 ring-[#0B0F0C]"
                      />
                    )}
                  </button>
                )}
              </div>
            </>
          )}
        </header>

      {/* DESKTOP TOP BAR (lg+: h-14 Airy Editorial Search on Beranda + Category Pills on Eksplorasi) */}
      <header
        aria-label="Bilah Atas ReFourX"
        style={{
          borderColor: 'var(--klyx-border-subtle, rgba(255,255,255,0.08))',
        }}
        className={`hidden lg:flex fixed top-0 right-0 z-30 h-14 px-6 ${headerGlassClass} !border-x-0 !border-t-0 items-center justify-between gap-4 transition-[left,background-color] duration-200 ${
          sidebarCollapsed ? 'left-[68px]' : 'left-[230px]'
        }`}
      >
        {/* Expandable Desktop Liquid-Glass Search Field + Cari Lirik + Listen + Synchronized Category Pills */}
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div
            className={`flex items-center gap-2 min-w-0 transition-all duration-300 ease-out ${
              isDesktopSearchExpanded
                ? 'flex-1 max-w-[680px]'
                : activeTab === 'search'
                  ? 'shrink-0'
                  : 'flex-1 max-w-[440px]'
            }`}
          >
            <div
              className={`relative transition-all duration-300 ease-out ${
                isDesktopSearchExpanded
                  ? 'flex-1 min-w-[280px]'
                  : activeTab === 'search'
                    ? 'w-[225px] lg:w-[260px] xl:w-[290px] shrink-0'
                    : 'w-full'
              }`}
            >
              <Search
                className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors ${
                  isDesktopSearchExpanded ? 'text-[#C4F135]' : 'text-[#8E9690]'
                }`}
              />
              <input
                ref={desktopInputRef}
                type="search"
                value={searchInput}
                onFocus={() => {
                  setDesktopSearchExpanded(true);
                  onQuickSearchFocus();
                }}
                onBlur={() => {
                  if (!searchInput.trim()) {
                    setDesktopSearchExpanded(false);
                  }
                }}
                onChange={(e) => onQuickSearchChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    onSubmitSearch?.();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    if (searchInput) {
                      onQuickSearchChange('');
                    }
                    setDesktopSearchExpanded(false);
                    desktopInputRef.current?.blur();
                  }
                }}
                placeholder={
                  lyricMode
                    ? 'Ketik penggalan lirik lalu tekan Enter...'
                    : 'Cari musik, artis, podcast...'
                }
                aria-label="Pencarian cepat katalog global"
                className={`w-full h-9 pl-10 rounded-full border text-[13px] text-[#F4F7F4] placeholder:text-[#636C66] focus:outline-none transition-all duration-300 ${
                  searchInput ? 'pr-20' : 'pr-10'
                } ${
                  lyricMode
                    ? 'bg-[#121713] border-[#C4F135]/70'
                    : isDesktopSearchExpanded
                      ? 'bg-[#121713] border-[#C4F135]/55'
                      : 'bg-[#121713] border-white/[0.08] hover:border-white/[0.14]'
                }`}
              />
              {searchInput ? (
                <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      onQuickSearchChange('');
                      desktopInputRef.current?.focus();
                    }}
                    aria-label="Hapus pencarian"
                    className="w-6 h-6 rounded-full hover:bg-white/[0.1] text-[#8E9690] hover:text-[#F4F7F4] flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onSubmitSearch?.()}
                    className="h-6 px-2.5 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-[10.5px] font-bold cursor-pointer"
                  >
                    Cari
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={onOpenListen}
                  title="ReFourX Listen — Deteksi Lagu"
                  aria-label="Cari lewat suara ReFourX Listen"
                  className="w-7 h-7 rounded-full hover:bg-white/[0.08] text-[#8E9690] hover:text-[#C4F135] flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2 transition-colors cursor-pointer"
                >
                  <Mic className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {onToggleLyricMode && (activeTab === 'search' || isDesktopSearchExpanded) && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onToggleLyricMode}
                aria-pressed={lyricMode}
                title="Cari lagu lewat penggalan lirik"
                aria-label="Cari Lirik"
                className={`h-9 px-3 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                  lyricMode
                    ? 'bg-[#C4F135] text-[#0B0F0C] border-transparent'
                    : 'bg-[#121713] border-white/[0.08] text-[#8E9690] hover:border-white/[0.14] hover:text-[#F4F7F4]'
                }`}
              >
                <FileText className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden xl:inline whitespace-nowrap">Cari Lirik</span>
              </button>
            )}
          </div>

          {activeTab === 'search' && (
            <div
              role="tablist"
              aria-label="Kategori cepat"
              style={{
                WebkitMaskImage: isDesktopSearchExpanded
                  ? undefined
                  : 'linear-gradient(to right, black 88%, transparent 100%)',
                maskImage: isDesktopSearchExpanded
                  ? undefined
                  : 'linear-gradient(to right, black 88%, transparent 100%)',
              }}
              className={`flex items-center gap-1.5 overflow-x-auto no-scrollbar transition-all duration-300 ease-out ${
                isDesktopSearchExpanded
                  ? 'max-w-0 opacity-0 pointer-events-none overflow-hidden'
                  : 'min-w-0 flex-1 pr-4 opacity-100'
              }`}
            >
              {TOP_CATEGORIES.map((cat) => {
                const active = activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    tabIndex={isDesktopSearchExpanded ? -1 : 0}
                    onClick={() => onSelectCategory?.(cat.id)}
                    className={`h-8 px-3 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--klyx-accent-primary,#C4F135)] text-[var(--takt-accent-fg,#0B0F0C)] border-transparent'
                        : 'bg-[#121713] border-white/[0.08] text-[#8E9690] hover:bg-[#171D19] hover:text-[#F4F7F4]'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Top-Right Profile Pill + Separate Settings Gear */}
        {(onOpenProfile || onOpenSettings) && (
          <div aria-label="Profil dan Pengaturan" className="flex items-center gap-2 shrink-0">
            {onOpenProfile && (
              <button
                type="button"
                onClick={onOpenProfile}
                aria-label="Buka Profil & Akun"
                className="h-9 pl-1.5 pr-3 rounded-full bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] hover:border-white/[0.14] text-[#F4F7F4] flex items-center gap-2 transition-all cursor-pointer"
              >
                <span className="relative w-6 h-6 rounded-full bg-[#0F1410] border border-white/15 overflow-hidden flex items-center justify-center text-[10px] font-display font-bold shrink-0">
                  {userAvatarUrl ? (
                    <img
                      src={userAvatarUrl}
                      alt={listenerName}
                      className="w-full h-full object-cover object-top"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    initials
                  )}
                  {isLoggedIn && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 right-0 w-2 h-2 rounded-full bg-[#C4F135] ring-1 ring-[#121713]"
                    />
                  )}
                </span>
                <span className="text-xs font-semibold max-w-[110px] truncate">{listenerName}</span>
                <span className="px-1.5 py-0.5 rounded-full bg-[#0F1410] border border-white/[0.08] font-mono text-[10px] font-semibold text-[#8E9690]">
                  {regionCode}
                </span>
              </button>
            )}

            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                title="Pengaturan Aplikasi"
                aria-label="Buka Pengaturan Aplikasi"
                className="w-9 h-9 rounded-full bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] hover:border-white/[0.14] text-[#8E9690] hover:text-[#F4F7F4] flex items-center justify-center transition-all cursor-pointer"
              >
                <Settings className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </header>

      {/* DESKTOP COMPACT SIDEBAR (lg+: Fixed h-screen flex-col overflow-hidden, 230px expanded / 68px collapsed) */}
      <aside
        aria-label="Studio Rail ReFourX"
        className={`hidden lg:flex fixed inset-y-0 left-0 z-30 h-screen bg-[var(--klyx-bg-panel,#0F1410)] border-r border-white/[0.08] flex-col overflow-hidden select-none transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[68px]' : 'w-[230px]'
        }`}
      >
        {/* Brand Plate */}
        <div
          className={`h-14 border-b border-white/[0.08] flex items-center shrink-0 ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-3.5'
          }`}
        >
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            aria-label="Kembali ke Beranda ReFourX"
            className="flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4F135] rounded-full"
          >
            {sidebarCollapsed ? <KlyxMark size={24} /> : <KlyxLogo compact />}
          </button>

          {!sidebarCollapsed && (
            <div className="flex items-center gap-1">
              <span
                title={isOnline ? 'Online' : 'Offline'}
                aria-label={isOnline ? 'Status Online' : 'Status Offline'}
                className={`w-2 h-2 rounded-full mr-1 ${
                  isOnline ? 'bg-[#C4F135]' : 'bg-[#F59E0B]'
                }`}
              />
              <button
                type="button"
                onClick={onReplayIntro}
                title="Putar ulang animasi intro"
                aria-label="Putar ulang animasi intro ReFourX"
                className="w-7 h-7 rounded-full hover:bg-white/[0.06] text-[#8E9690] hover:text-[#F4F7F4] flex items-center justify-center transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              {onToggleSidebarCollapse && (
                <button
                  type="button"
                  onClick={onToggleSidebarCollapse}
                  title="Ciutkan sidebar"
                  aria-label="Ciutkan sidebar"
                  className="w-7 h-7 rounded-full hover:bg-white/[0.06] text-[#8E9690] hover:text-[#F4F7F4] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <PanelLeftClose className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Scrollable Middle: Primary Navigation + 2-Column Studio & Audio Grid */}
        <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar py-2.5 px-2.5 space-y-3">
          {sidebarCollapsed && onToggleSidebarCollapse && (
            <button
              type="button"
              onClick={onToggleSidebarCollapse}
              title="Perluas sidebar"
              aria-label="Perluas sidebar"
              className="w-full h-9 rounded-xl hover:bg-white/[0.06] text-[#8E9690] hover:text-[#F4F7F4] flex items-center justify-center transition-colors cursor-pointer"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          )}

          {/* Primary Navigation */}
          <nav aria-label="Navigasi utama" className="space-y-1">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={sidebarCollapsed ? item.label : undefined}
                  onClick={() => onSelectTab(item.id)}
                  className={`relative w-full h-9 rounded-xl text-[13px] font-medium flex items-center transition-all cursor-pointer overflow-hidden ${
                    sidebarCollapsed ? 'justify-center px-0' : 'justify-between px-3 gap-2'
                  } ${
                    active
                      ? 'bg-white/[0.04] text-[#C4F135] font-semibold'
                      : 'text-[#8E9690] hover:text-[#F4F7F4] hover:bg-white/[0.04]'
                  }`}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[#C4F135]"
                    />
                  )}
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    {item.icon}
                    {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                  </span>
                  {!sidebarCollapsed && item.count !== undefined && (
                    <span
                      className={`font-mono text-[10px] tabular-nums ${
                        active ? 'text-[#C4F135] font-bold' : 'text-[#636C66]'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="border-t border-white/[0.08]" />

          {/* Editorial Vertical Studio & Audio List (matches Dark Editorial Industrial mockup) */}
          <div className="space-y-1">
            {!sidebarCollapsed && (
              <p className="px-3 pt-1 pb-1 text-[10px] font-mono uppercase tracking-[0.16em] text-[#636C66]">
                Studio &amp; Audio
              </p>
            )}
            <div className="space-y-0.5">
              {studioTools.map((tool) => (
                <button
                  key={tool.id}
                  type="button"
                  title={tool.label}
                  onClick={tool.onClick}
                  className={`w-full h-9 rounded-xl transition-colors cursor-pointer flex items-center ${
                    sidebarCollapsed
                      ? 'justify-center px-0'
                      : 'px-3 gap-2.5 text-left'
                  } ${
                    tool.active
                      ? 'bg-[#C4F135]/10 text-[#C4F135] font-semibold'
                      : 'text-[#8E9690] hover:text-[#F4F7F4] hover:bg-white/[0.04]'
                  }`}
                >
                  <span className="shrink-0 opacity-85">{tool.icon}</span>
                  {!sidebarCollapsed && (
                    <span className="text-[13px] font-medium truncate">
                      {tool.label}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Bottom Pinned: Quiet Single-Row Utility Footer */}
        <div className="shrink-0 border-t border-white/[0.08] px-3 py-2.5 bg-[#0B0F0C]/90 space-y-2">
          <div className={`flex items-center ${sidebarCollapsed ? 'flex-col gap-1.5' : 'justify-between gap-1'}`}>
            <div className={`flex items-center ${sidebarCollapsed ? 'flex-col gap-1.5' : 'gap-1'}`}>
              <button
                type="button"
                onClick={() => onSelectTab('offline')}
                title="Offline Deck"
                aria-label="Buka Offline Deck"
                className="w-8 h-8 rounded-lg hover:bg-white/[0.06] text-[#8E9690] hover:text-[#F4F7F4] flex items-center justify-center transition-colors cursor-pointer"
              >
                <HardDrive className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onToggleExtraDataSaver}
                aria-pressed={extraDataSaver}
                title={extraDataSaver ? 'Hemat Kuota Aktif' : 'Aktifkan Mode Hemat Kuota'}
                aria-label="Mode Hemat Kuota"
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                  extraDataSaver
                    ? 'bg-[#C4F135]/15 text-[#C4F135]'
                    : 'hover:bg-white/[0.06] text-[#8E9690] hover:text-[#F4F7F4]'
                }`}
              >
                {extraDataSaver ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <ImageIcon className="w-4 h-4" />
                )}
              </button>
            </div>

            {!sidebarCollapsed && (
              <span
                title={isOnline ? `Sesi aktif · ${formatBytes(sessionBytes)}` : 'Offline'}
                className="text-[10px] font-mono tabular-nums text-[#636C66]"
              >
                {formatBytes(sessionBytes)}
              </span>
            )}

            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                title="Pengaturan Aplikasi"
                aria-label="Buka Pengaturan Aplikasi"
                className="w-8 h-8 rounded-lg hover:bg-white/[0.06] text-[#8E9690] hover:text-[#F4F7F4] flex items-center justify-center transition-colors cursor-pointer"
              >
                <Settings className="w-4 h-4" />
              </button>
            )}
          </div>

          {!sidebarCollapsed && <PWAInstallButton variant="header" />}
        </div>
      </aside>
    </>
  );
};
