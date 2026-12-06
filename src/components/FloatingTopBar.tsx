import React from 'react';
import {
  AudioLines,
  Camera,
  Car,
  Command,
  Compass,
  Disc3,
  EyeOff,
  Flame,
  HardDrive,
  Image as ImageIcon,
  ListMusic,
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
import { TaktLogo } from './TaktLogo';

interface FloatingTopBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  searchInput: string;
  onQuickSearchChange: (val: string) => void;
  onQuickSearchFocus: () => void;
  isOnline: boolean;
  offlineCount: number;
  sessionBytes: number;
  extraDataSaver: boolean;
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

/**
 * Responsive Navigation Shell:
 * - Desktop (md+): Fixed Dark-Green Left Studio Rail (236px) with lime accent tokens.
 * - Mobile (<md): Hidden on Home (Home has its own dedicated dark-green glass mobile header)
 *   and compact sleek bar on sub-tabs to stay well under the mobile sticky height budget.
 */
export const FloatingTopBar: React.FC<FloatingTopBarProps> = ({
  activeTab,
  onSelectTab,
  searchInput,
  onQuickSearchChange,
  onQuickSearchFocus,
  isOnline,
  offlineCount,
  sessionBytes,
  extraDataSaver,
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
  onOpenSocial,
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
    { id: 'home', label: 'Beranda', icon: <Disc3 className="w-4 h-4" /> },
    { id: 'search', label: 'Eksplorasi', icon: <Compass className="w-4 h-4" /> },
    { id: 'playlists', label: 'Playlist', icon: <ListMusic className="w-4 h-4" /> },
    { id: 'social', label: 'Sosial & DM', icon: <Flame className="w-4 h-4" /> },
    {
      id: 'offline',
      label: 'Offline Deck',
      icon: <HardDrive className="w-4 h-4" />,
      count: offlineCount > 0 ? offlineCount : undefined,
    },
  ];

  return (
    <>
      {/* MOBILE TOP BAR (Shown on Search / Playlists / Offline; Home uses its own mobile header) */}
      {activeTab !== 'home' && (
        <header className="md:hidden sticky top-0 z-30 h-[56px] px-4 pt-safe bg-[#090909]/85 backdrop-blur-xl border-b border-white/[0.06] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            aria-label="Kembali ke Beranda KLYX"
            className="flex items-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--takt-accent)] rounded-full"
          >
            <TaktLogo compact />
          </button>

          <div className="flex items-center gap-1.5">
            {onOpenCommandPalette && (
              <button
                type="button"
                onClick={onOpenCommandPalette}
                aria-label="Buka KLYX Hub"
                className="w-9 h-9 rounded-full border border-white/[0.08] bg-[#141414] text-white/75 hover:text-white flex items-center justify-center active:scale-95 transition-all cursor-pointer"
              >
                <Command className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onOpenEq}
              aria-label="Buka Equalizer & DSP Pro"
              className={`w-9 h-9 rounded-full border flex items-center justify-center active:scale-95 transition-all cursor-pointer ${
                eqEnabled
                  ? 'border-[var(--takt-accent)]/40 bg-[#141414] text-[var(--takt-accent)]'
                  : 'border-white/[0.08] bg-[#141414] text-white/60'
              }`}
            >
              <Sliders className="w-4 h-4" />
            </button>

            {onOpenProfile && (
              <button
                type="button"
                onClick={onOpenProfile}
                aria-label="Buka Profil & Akun"
                className="h-9 pl-1 pr-2.5 rounded-full border border-white/[0.1] bg-[#141414] hover:bg-[#1C1C1C] text-white flex items-center gap-2 active:scale-95 transition-all cursor-pointer max-w-[148px]"
              >
                <span className="relative w-7 h-7 rounded-full bg-[#1F2923] border border-white/15 overflow-hidden flex items-center justify-center text-[10px] font-display font-bold shrink-0">
                  {userAvatarUrl ? (
                    <img
                      src={userAvatarUrl}
                      alt={listenerName}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    initials
                  )}
                  {isLoggedIn && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 right-0 w-2 h-2 rounded-full bg-[#1DB954] ring-1 ring-[#141414]"
                    />
                  )}
                </span>
                <span className="text-[11px] font-semibold truncate">{listenerName}</span>
                <span className="text-[10px] font-mono text-white/55 shrink-0">{regionCode}</span>
              </button>
            )}

            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                aria-label="Buka Pengaturan Aplikasi"
                className="w-9 h-9 rounded-full border border-white/[0.08] bg-[#141414] text-white/75 hover:text-white flex items-center justify-center active:scale-95 transition-all cursor-pointer"
              >
                <Settings className="w-4 h-4" />
              </button>
            )}
          </div>
        </header>
      )}

      {/* DESKTOP TOP-RIGHT PROFILE PILL + SETTINGS GEAR */}
      {(onOpenProfile || onOpenSettings) && (
        <div
          aria-label="Profil dan Pengaturan"
          className="hidden md:flex fixed top-3.5 right-6 z-30 items-center gap-2"
        >
          {onOpenProfile && (
            <button
              type="button"
              onClick={onOpenProfile}
              aria-label="Buka Profil & Akun"
              className="h-10 pl-1.5 pr-3.5 rounded-full bg-[#121212]/90 hover:bg-[#1B1B1B] backdrop-blur-xl border border-white/[0.1] hover:border-white/20 text-white flex items-center gap-2.5 shadow-lg transition-all cursor-pointer"
            >
              <span className="relative w-7 h-7 rounded-full bg-[#18211B] border border-white/15 overflow-hidden flex items-center justify-center text-[11px] font-display font-bold shrink-0">
                {userAvatarUrl ? (
                  <img
                    src={userAvatarUrl}
                    alt={listenerName}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  initials
                )}
                {isLoggedIn && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 right-0 w-2 h-2 rounded-full bg-[#1DB954] ring-1 ring-[#121212]"
                  />
                )}
              </span>
              <span className="text-xs font-semibold max-w-[120px] truncate">{listenerName}</span>
              <span className="px-1.5 py-0.5 rounded-full bg-white/[0.08] font-mono text-[10px] font-semibold text-white/80">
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
              className="w-10 h-10 rounded-full bg-[#121212]/90 hover:bg-[#1B1B1B] backdrop-blur-xl border border-white/[0.1] hover:border-white/20 text-white/75 hover:text-white flex items-center justify-center shadow-lg transition-all cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* DESKTOP STUDIO RAIL (Fixed 236px left rail) */}
      <aside
        aria-label="Studio Rail KLYX"
        className="hidden md:flex fixed inset-y-0 left-0 z-30 w-[236px] bg-[#0E0E0E] border-r border-white/[0.06] flex-col justify-between select-none"
      >
        <div className="flex flex-col min-h-0">
          {/* Brand Plate */}
          <div className="h-16 px-5 border-b border-white/[0.06] flex items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onSelectTab('home')}
              aria-label="Kembali ke Beranda KLYX"
              className="flex items-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--takt-accent)] rounded-full"
            >
              <TaktLogo compact />
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onReplayIntro}
                title="Putar ulang animasi intro"
                aria-label="Putar ulang animasi intro KLYX"
                className="w-8 h-8 rounded-full hover:bg-white/[0.06] text-white/50 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Quick Catalog Search Field */}
          <div className="px-4 pt-4 pb-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchInput}
                onFocus={onQuickSearchFocus}
                onChange={(e) => onQuickSearchChange(e.target.value)}
                placeholder="Cari katalog..."
                aria-label="Pencarian cepat katalog global"
                className="w-full h-10 pl-9 pr-8 rounded-full bg-[#141414] border border-white/[0.06] focus:border-[var(--takt-accent)] text-xs text-white placeholder:text-white/40 focus:outline-none transition-colors"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => onQuickSearchChange('')}
                  aria-label="Hapus pencarian"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/60 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Primary Navigation */}
          <nav aria-label="Navigasi utama" className="px-3 py-3 space-y-1">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`relative w-full h-10 px-3.5 rounded-full text-[13px] font-medium flex items-center justify-between gap-2 whitespace-nowrap transition-all cursor-pointer ${
                    active
                      ? 'bg-[var(--takt-accent)] text-[#090909] font-semibold'
                      : 'text-white/65 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  <span className="inline-flex items-center gap-3 min-w-0">
                    <span>{item.icon}</span>
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.count !== undefined && (
                    <span
                      className={`font-mono text-[11px] takt-tabular ${
                        active ? 'text-[#090909]/80 font-semibold' : 'text-white/50'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Hardware Instruments Section */}
          <div className="mx-4 my-2 border-t border-white/[0.06]" />

          <div className="px-3 py-2 space-y-1">
            <button
              type="button"
              onClick={onOpenListen}
              className="w-full h-10 px-3.5 rounded-full text-[13px] font-medium text-white hover:bg-white/[0.05] flex items-center justify-between gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span className="inline-flex items-center gap-3">
                <AudioLines className="w-4 h-4 text-[var(--takt-accent)]" />
                <span>KLYX Listen</span>
              </span>
              <span className="font-mono text-[10px] text-white/45">MIC</span>
            </button>

            {onOpenSocial && (
              <button
                type="button"
                onClick={onOpenSocial}
                className="w-full h-10 px-3.5 rounded-full text-[13px] font-medium text-white/85 hover:text-white hover:bg-white/[0.05] flex items-center justify-between gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span className="inline-flex items-center gap-3">
                  <Flame className="w-4 h-4 text-[var(--takt-accent)]" />
                  <span>KLYX Sosial &amp; DM</span>
                </span>
                <span className="font-mono text-[10px] text-[var(--takt-accent)]">🔥</span>
              </button>
            )}

            {onOpenStudio && (
              <button
                type="button"
                onClick={onOpenStudio}
                className="w-full h-10 px-3.5 rounded-full text-[13px] font-medium text-white/80 hover:text-white hover:bg-white/[0.05] flex items-center justify-between gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span className="inline-flex items-center gap-3">
                  <Sparkles className="w-4 h-4 text-[var(--takt-accent)]" />
                  <span>KLYX Studio</span>
                </span>
                <span className="font-mono text-[10px] text-white/45">9:16</span>
              </button>
            )}

            {onOpenCam && (
              <button
                type="button"
                onClick={onOpenCam}
                className="w-full h-10 px-3.5 rounded-full text-[13px] font-medium text-white/85 hover:text-white hover:bg-white/[0.05] flex items-center justify-between gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span className="inline-flex items-center gap-3">
                  <Camera className="w-4 h-4 text-[var(--takt-accent)]" />
                  <span>KLYX Cam</span>
                </span>
                <span className="font-mono text-[10px] text-[var(--takt-accent)]">HD</span>
              </button>
            )}

            {onOpenCommandPalette && (
              <button
                type="button"
                onClick={onOpenCommandPalette}
                className="w-full h-10 px-3.5 rounded-full text-[13px] font-medium text-white/75 hover:text-white hover:bg-white/[0.05] flex items-center justify-between gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span className="inline-flex items-center gap-3">
                  <Command className="w-4 h-4 text-white/60" />
                  <span>KLYX Hub</span>
                </span>
                <span className="font-mono text-[10px] text-white/40">Ctrl+K</span>
              </button>
            )}

            {onOpenDriving && (
              <button
                type="button"
                onClick={onOpenDriving}
                className="w-full h-10 px-3.5 rounded-full text-[13px] font-medium text-white/70 hover:text-white hover:bg-white/[0.05] flex items-center justify-between gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span className="inline-flex items-center gap-3">
                  <Car className="w-4 h-4 text-white/60" />
                  <span>Mode Berkendara</span>
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenEq}
              className="w-full h-10 px-3.5 rounded-full text-[13px] font-medium text-white/70 hover:text-white hover:bg-white/[0.05] flex items-center justify-between gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span className="inline-flex items-center gap-3">
                <Sliders
                  className={`w-4 h-4 ${eqEnabled ? 'text-[var(--takt-accent)]' : 'text-white/60'}`}
                />
                <span>Equalizer 10-Band</span>
              </span>
              <span
                className={`font-mono text-[10px] takt-tabular ${
                  eqEnabled ? 'text-[var(--takt-accent)]' : 'text-white/45'
                }`}
              >
                {eqEnabled ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleExtraDataSaver}
              aria-pressed={extraDataSaver}
              className="w-full h-10 px-3.5 rounded-full text-[13px] font-medium text-white/70 hover:text-white hover:bg-white/[0.05] flex items-center justify-between gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span className="inline-flex items-center gap-3">
                {extraDataSaver ? (
                  <EyeOff className="w-4 h-4 text-[var(--takt-accent)]" />
                ) : (
                  <ImageIcon className="w-4 h-4 text-white/60" />
                )}
                <span>Hemat Ekstra</span>
              </span>
              <span
                className={`font-mono text-[10px] takt-tabular ${
                  extraDataSaver ? 'text-[var(--takt-accent)]' : 'text-white/45'
                }`}
              >
                {extraDataSaver ? '0 KB' : 'STD'}
              </span>
            </button>
          </div>
        </div>

        {/* Bottom Pinned Settings + Quiet Session Info + Optional PWA Install */}
        <div className="p-4 border-t border-white/[0.06] space-y-3">
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Buka Pengaturan Aplikasi"
              className="w-full h-9 px-3 rounded-full bg-[#141414] hover:bg-white/[0.08] border border-white/[0.06] text-xs font-medium text-white/80 hover:text-white flex items-center justify-between gap-2 transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5">
                <Settings className="w-3.5 h-3.5 text-white/65" />
                <span>Pengaturan</span>
              </span>
              <span className="font-mono text-[10px] text-white/40">APP</span>
            </button>
          )}
          <div className="flex items-center justify-between text-[11px] font-mono takt-tabular">
            <span className="text-white/60">{isOnline ? 'Hemat Kuota' : 'Offline Mode'}</span>
            <span className="text-white">{formatBytes(sessionBytes)}</span>
          </div>
          <PWAInstallButton variant="header" />
        </div>
      </aside>
    </>
  );
};
