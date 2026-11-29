import React from 'react';
import {
  Compass,
  EyeOff,
  HardDrive,
  Image as ImageIcon,
  ListMusic,
  RotateCcw,
  Search,
  Sliders,
  Sparkles,
  Wifi,
  WifiOff,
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
  onReplayIntro: () => void;
}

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
  onReplayIntro,
}) => {
  const navItems: { id: NavTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'home', label: 'Jelajah', icon: <Sparkles className="w-4 h-4" /> },
    { id: 'search', label: 'Eksplorasi', icon: <Compass className="w-4 h-4" /> },
    { id: 'playlists', label: 'Playlist', icon: <ListMusic className="w-4 h-4" /> },
    {
      id: 'offline',
      label: 'Offline Deck',
      icon: <HardDrive className="w-4 h-4" />,
      badge: offlineCount > 0 ? offlineCount : undefined,
    },
  ];

  return (
    <header className="sticky top-3 z-30 px-3 sm:px-6 pt-3 pointer-events-none">
      <div className="pointer-events-auto max-w-[1400px] mx-auto rounded-2xl bg-[#13161E]/85 backdrop-blur-2xl border border-white/[0.06] shadow-[0_14px_40px_rgba(0,0,0,0.48)] px-3 sm:px-4 h-15 flex items-center justify-between gap-2 sm:gap-4">
        {/* Left: TAKT Brand + Replay Intro trigger */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            className="flex items-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5B980] rounded-lg"
            aria-label="Kembali ke Jelajah TAKT"
          >
            <TaktLogo compact />
          </button>

          <button
            type="button"
            onClick={onReplayIntro}
            title="Putar ulang animasi intro"
            aria-label="Putar ulang animasi intro TAKT"
            className="w-7 h-7 rounded-lg bg-white/[0.04] hover:bg-[#E5B980]/15 border border-white/[0.06] text-[#94A3B8] hover:text-[#E5B980] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Center: 4 Main Navigation Tabs (Desktop) */}
        <nav aria-label="Navigasi utama" className="hidden md:flex items-center gap-1 shrink-0">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative px-3.5 py-2 rounded-xl text-[13px] font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  active
                    ? 'bg-[#E5B980]/14 text-[#F1F5F9] border border-[#E5B980]/30'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-white/[0.04] border border-transparent'
                }`}
              >
                <span className={active ? 'text-[#E5B980]' : 'text-[#94A3B8]'}>{item.icon}</span>
                <span>{item.label}</span>
                {item.badge !== undefined && (
                  <span className="font-mono text-[10px] tabular-nums px-1.5 py-0.5 rounded-md bg-[#E5B980]/15 text-[#E5B980] font-semibold">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Quick Search Input (Desktop XL/LG) */}
        <div className="hidden lg:flex items-center relative flex-1 max-w-[270px]">
          <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 pointer-events-none" />
          <input
            type="search"
            value={searchInput}
            onFocus={onQuickSearchFocus}
            onChange={(e) => onQuickSearchChange(e.target.value)}
            placeholder="Cari lagu global, genre, remix, akustik..."
            aria-label="Pencarian cepat katalog global penuh"
            className="w-full h-9 pl-8 pr-7 rounded-xl bg-[#0A0C10]/75 border border-white/[0.07] focus:border-[#E5B980]/60 text-xs text-[#F1F5F9] placeholder-[#94A3B8]/70 focus:outline-none transition-colors"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => onQuickSearchChange('')}
              aria-label="Hapus pencarian"
              className="absolute right-2 text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Right: Data Saver Telemetry, Status & Quick Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Hemat Kuota / Session Telemetry */}
          <div
            title={`Mode Hemat Kuota Aktif · Pemakaian sesi ini: ${formatBytes(sessionBytes)}`}
            className="flex items-center gap-1.5 h-8 px-2.5 rounded-xl bg-[#0A0C10]/70 border border-white/[0.06] whitespace-nowrap"
          >
            {isOnline ? (
              <Wifi className="w-3 h-3 text-[#E5B980] shrink-0" />
            ) : (
              <WifiOff className="w-3 h-3 text-[#94A3B8] shrink-0" />
            )}
            <span className="hidden sm:inline font-mono text-[10px] text-[#94A3B8]">
              {isOnline ? 'Hemat Kuota' : 'OFFLINE'}
            </span>
            <span className="hidden sm:inline text-white/15">·</span>
            <span className="font-mono text-[10px] sm:text-[11px] tabular-nums text-[#E5B980] font-semibold">
              {formatBytes(sessionBytes)}
            </span>
          </div>

          {/* Extra Data Saver (0-byte SVG cover toggle) */}
          <button
            type="button"
            onClick={onToggleExtraDataSaver}
            aria-pressed={extraDataSaver}
            title={
              extraDataSaver
                ? 'Mode Hemat Ekstra aktif (sampul SVG 0-byte)'
                : 'Aktifkan Mode Hemat Ekstra (sembunyikan gambar)'
            }
            className={`h-8 px-2.5 rounded-xl border text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              extraDataSaver
                ? 'bg-[#E5B980]/15 border-[#E5B980]/45 text-[#E5B980]'
                : 'bg-white/[0.03] border-white/[0.06] text-[#94A3B8] hover:text-[#F1F5F9] hover:border-white/15'
            }`}
          >
            {extraDataSaver ? (
              <EyeOff className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <ImageIcon className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="hidden xl:inline">{extraDataSaver ? '0-Byte SVG' : 'Hemat Ekstra'}</span>
          </button>

          {/* 5-Band Studio EQ Trigger */}
          <button
            type="button"
            onClick={onOpenEq}
            title="Equalizer 5-Band & Statistik Kuota"
            aria-label="Buka Equalizer 5-Band"
            className={`h-8 px-2.5 rounded-xl border text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              eqEnabled
                ? 'bg-[#E5B980]/12 border-[#E5B980]/35 text-[#F1F5F9]'
                : 'bg-white/[0.03] border-white/[0.06] text-[#94A3B8] hover:text-[#F1F5F9]'
            }`}
          >
            <Sliders className="w-3.5 h-3.5 text-[#E5B980] shrink-0" />
            <span className="hidden sm:inline font-mono text-[10px]">EQ</span>
          </button>

          {/* PWA Install Button */}
          <div className="hidden sm:block">
            <PWAInstallButton variant="header" />
          </div>
        </div>
      </div>
    </header>
  );
};
