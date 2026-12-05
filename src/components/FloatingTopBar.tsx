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
  onToggleExtraDataSaver: () => void;
  onOpenEq: () => void;
  onOpenListen: () => void;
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
  onToggleExtraDataSaver,
  onOpenEq,
  onOpenListen,
  onOpenSettings,
  onOpenCommandPalette,
  onOpenSocial,
  onOpenStudio,
  onOpenCam,
  onOpenDriving,
  onReplayIntro,
}) => {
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

          <div className="flex items-center gap-2">
            {onOpenSocial && (
              <button
                type="button"
                onClick={onOpenSocial}
                aria-label="Buka KLYX Sosial & DM"
                className="w-10 h-10 rounded-full border border-white/[0.08] bg-[#141414] text-[#FFFFFF] flex items-center justify-center active:scale-95 transition-all cursor-pointer"
              >
                <Flame className="w-4 h-4" />
              </button>
            )}
            {onOpenCommandPalette && (
              <button
                type="button"
                onClick={onOpenCommandPalette}
                aria-label="Buka KLYX Hub"
                className="w-10 h-10 rounded-full border border-white/[0.08] bg-[#141414] text-white/75 hover:text-white flex items-center justify-center active:scale-95 transition-all cursor-pointer"
              >
                <Command className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onOpenEq}
              aria-label="Buka Equalizer & DSP Pro"
              className={`w-10 h-10 rounded-full border flex items-center justify-center active:scale-95 transition-all cursor-pointer ${
                eqEnabled
                  ? 'border-[var(--takt-accent)]/40 bg-[#141414] text-[var(--takt-accent)]'
                  : 'border-white/[0.08] bg-[#141414] text-white/60'
              }`}
            >
              <Sliders className="w-4 h-4" />
            </button>

            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                aria-label="Buka Pengaturan"
                className="w-10 h-10 rounded-full border border-white/[0.08] bg-[#141414] text-white/70 hover:text-white flex items-center justify-center active:scale-95 transition-all cursor-pointer"
              >
                <Settings className="w-4 h-4" />
              </button>
            )}
          </div>
        </header>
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
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  title="Pengaturan"
                  aria-label="Buka Pengaturan"
                  className="w-8 h-8 rounded-full hover:bg-white/[0.06] text-white/50 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" />
                </button>
              )}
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

        {/* Bottom Quiet Session Info + Optional PWA Install */}
        <div className="p-4 border-t border-white/[0.06] space-y-3">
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
