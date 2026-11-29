import React from 'react';
import {
  AudioLines,
  Compass,
  Disc3,
  EyeOff,
  HardDrive,
  Image as ImageIcon,
  ListMusic,
  RotateCcw,
  Search,
  Sliders,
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
  onReplayIntro: () => void;
}

/**
 * Responsive Navigation Shell:
 * - Desktop (md+): Fixed Matte Charcoal Left Studio Rail (236px) with clean typography,
 *   hairline dividers, hardware utility triggers, and integrated search.
 * - Mobile (<md): Compact 52px solid Matte Obsidian top bar strictly within mobile sticky cap.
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
  onReplayIntro,
}) => {
  const navItems: { id: NavTab; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: 'home', label: 'Jelajah', icon: <Disc3 className="w-4 h-4" /> },
    { id: 'search', label: 'Eksplorasi', icon: <Compass className="w-4 h-4" /> },
    { id: 'playlists', label: 'Playlist', icon: <ListMusic className="w-4 h-4" /> },
    {
      id: 'offline',
      label: 'Offline Deck',
      icon: <HardDrive className="w-4 h-4" />,
      count: offlineCount > 0 ? offlineCount : undefined,
    },
  ];

  return (
    <>
      {/* MOBILE TOP BAR (Compact 52px solid bar) */}
      <header className="md:hidden sticky top-0 z-30 h-[52px] px-4 bg-[#0D0D0F] border-b border-white/[0.07] flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          aria-label="Kembali ke Jelajah TAKT"
          className="flex items-center cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF4D2D] rounded-sm"
        >
          <TaktLogo compact />
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenListen}
            aria-label="Buka TAKT Listen — Pendeteksi Lagu"
            className="w-10 h-10 rounded-[4px] border border-white/[0.07] bg-[#141417] text-[#FF4D2D] flex items-center justify-center cursor-pointer"
          >
            <AudioLines className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onToggleExtraDataSaver}
            aria-pressed={extraDataSaver}
            aria-label={extraDataSaver ? 'Matikan mode hemat ekstra' : 'Aktifkan mode hemat ekstra'}
            className={`w-10 h-10 rounded-[4px] border flex items-center justify-center cursor-pointer ${
              extraDataSaver
                ? 'border-[#FF4D2D]/50 bg-[#FF4D2D]/10 text-[#FF4D2D]'
                : 'border-white/[0.07] bg-[#141417] text-[#8E8D8A]'
            }`}
          >
            {extraDataSaver ? <EyeOff className="w-4 h-4" /> : <ImageIcon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenEq}
            aria-label="Buka Equalizer 5-Band"
            className={`w-10 h-10 rounded-[4px] border flex items-center justify-center cursor-pointer ${
              eqEnabled
                ? 'border-[#FF4D2D]/40 bg-[#141417] text-[#F4F3EF]'
                : 'border-white/[0.07] bg-[#141417] text-[#8E8D8A]'
            }`}
          >
            <Sliders className="w-4 h-4 text-[#FF4D2D]" />
          </button>
        </div>
      </header>

      {/* DESKTOP STUDIO RAIL (Fixed 236px left rail) */}
      <aside
        aria-label="Studio Rail TAKT"
        className="hidden md:flex fixed inset-y-0 left-0 z-30 w-[236px] bg-[#111114] border-r border-white/[0.07] flex-col justify-between select-none"
      >
        <div className="flex flex-col min-h-0">
          {/* Brand Plate */}
          <div className="h-16 px-5 border-b border-white/[0.07] flex items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onSelectTab('home')}
              aria-label="Kembali ke Jelajah TAKT"
              className="flex items-center cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF4D2D] rounded-sm"
            >
              <TaktLogo compact />
            </button>

            <button
              type="button"
              onClick={onReplayIntro}
              title="Putar ulang animasi intro"
              aria-label="Putar ulang animasi intro TAKT"
              className="w-8 h-8 rounded-[4px] hover:bg-white/[0.05] text-[#5E5D5A] hover:text-[#F4F3EF] flex items-center justify-center transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Quick Catalog Search Field */}
          <div className="px-4 pt-4 pb-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#5E5D5A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchInput}
                onFocus={onQuickSearchFocus}
                onChange={(e) => onQuickSearchChange(e.target.value)}
                placeholder="Cari katalog..."
                aria-label="Pencarian cepat katalog global"
                className="w-full h-9 pl-8 pr-7 rounded-[4px] bg-[#09090B] border border-white/[0.07] focus:border-[#FF4D2D] text-xs text-[#F4F3EF] placeholder:text-[#5E5D5A] focus:outline-none transition-colors"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => onQuickSearchChange('')}
                  aria-label="Hapus pencarian"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8E8D8A] hover:text-[#F4F3EF] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Primary Navigation */}
          <nav aria-label="Navigasi utama" className="px-3 py-3 space-y-0.5">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`relative w-full h-10 px-3 rounded-[4px] text-[13px] font-medium flex items-center justify-between gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-white/[0.05] text-[#F4F3EF]'
                      : 'text-[#8E8D8A] hover:text-[#F4F3EF] hover:bg-white/[0.025]'
                  }`}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-2 bottom-2 w-[2px] bg-[#FF4D2D]"
                    />
                  )}
                  <span className="inline-flex items-center gap-3 min-w-0">
                    <span className={active ? 'text-[#FF4D2D]' : 'text-[#8E8D8A]'}>
                      {item.icon}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.count !== undefined && (
                    <span className="font-mono text-[11px] tabular-nums text-[#8E8D8A]">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Hardware Instruments Section */}
          <div className="mx-4 my-2 border-t border-white/[0.07]" />

          <div className="px-3 py-2 space-y-1">
            <button
              type="button"
              onClick={onOpenListen}
              className="w-full h-10 px-3 rounded-[4px] text-[13px] font-medium text-[#F4F3EF] hover:bg-white/[0.04] flex items-center justify-between gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span className="inline-flex items-center gap-3">
                <AudioLines className="w-4 h-4 text-[#FF4D2D]" />
                <span>TAKT Listen</span>
              </span>
              <span className="font-mono text-[10px] text-[#5E5D5A]">MIC</span>
            </button>

            <button
              type="button"
              onClick={onOpenEq}
              className="w-full h-10 px-3 rounded-[4px] text-[13px] font-medium text-[#8E8D8A] hover:text-[#F4F3EF] hover:bg-white/[0.04] flex items-center justify-between gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span className="inline-flex items-center gap-3">
                <Sliders className={`w-4 h-4 ${eqEnabled ? 'text-[#FF4D2D]' : 'text-[#8E8D8A]'}`} />
                <span>Equalizer 5-Band</span>
              </span>
              <span
                className={`font-mono text-[10px] tabular-nums ${
                  eqEnabled ? 'text-[#FF4D2D]' : 'text-[#5E5D5A]'
                }`}
              >
                {eqEnabled ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleExtraDataSaver}
              aria-pressed={extraDataSaver}
              className="w-full h-10 px-3 rounded-[4px] text-[13px] font-medium text-[#8E8D8A] hover:text-[#F4F3EF] hover:bg-white/[0.04] flex items-center justify-between gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span className="inline-flex items-center gap-3">
                {extraDataSaver ? (
                  <EyeOff className="w-4 h-4 text-[#FF4D2D]" />
                ) : (
                  <ImageIcon className="w-4 h-4 text-[#8E8D8A]" />
                )}
                <span>Hemat Ekstra</span>
              </span>
              <span
                className={`font-mono text-[10px] tabular-nums ${
                  extraDataSaver ? 'text-[#FF4D2D]' : 'text-[#5E5D5A]'
                }`}
              >
                {extraDataSaver ? '0 KB' : 'STD'}
              </span>
            </button>
          </div>
        </div>

        {/* Bottom Quiet Session Info + Optional PWA Install */}
        <div className="p-4 border-t border-white/[0.07] space-y-3">
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
            <span className="text-[#8E8D8A]">{isOnline ? 'Hemat Kuota' : 'Offline Mode'}</span>
            <span className="text-[#F4F3EF]">{formatBytes(sessionBytes)}</span>
          </div>
          <PWAInstallButton variant="header" />
        </div>
      </aside>
    </>
  );
};
