import React from 'react';
import { Compass, HardDrive, ListMusic, Sparkles } from 'lucide-react';
import type { NavTab } from '../types/music';

interface MobileBottomNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  offlineCount: number;
}

/**
 * Mobile Floating Pill Navigation for Spatial Acoustic Lounge:
 * Jelajah, Eksplorasi, Playlist, Offline.
 */
export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectTab,
  offlineCount,
}) => {
  const tabs: { id: NavTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'home', label: 'Jelajah', icon: <Sparkles className="w-[18px] h-[18px]" /> },
    { id: 'search', label: 'Eksplorasi', icon: <Compass className="w-[18px] h-[18px]" /> },
    { id: 'playlists', label: 'Playlist', icon: <ListMusic className="w-[18px] h-[18px]" /> },
    {
      id: 'offline',
      label: 'Offline',
      icon: <HardDrive className="w-[18px] h-[18px]" />,
      badge: offlineCount > 0 ? offlineCount : undefined,
    },
  ];

  return (
    <div className="md:hidden fixed bottom-3 left-3 right-3 z-40 pointer-events-none pb-safe">
      <nav
        aria-label="Navigasi utama mobile"
        className="pointer-events-auto mx-auto max-w-md rounded-full bg-[#13161E]/92 backdrop-blur-2xl border border-white/[0.08] shadow-[0_14px_40px_rgba(0,0,0,0.72)] px-2 py-1.5 grid grid-cols-4 gap-1"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`relative min-h-[46px] rounded-full flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
                active
                  ? 'bg-[#E5B980]/15 text-[#F1F5F9]'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              <div className="relative">
                <span className={active ? 'text-[#E5B980]' : ''}>{tab.icon}</span>
                {tab.badge !== undefined && (
                  <span className="absolute -top-1.5 -right-3 font-mono text-[9px] font-bold tabular-nums text-[#E5B980]">
                    {tab.badge}
                  </span>
                )}
              </div>
              <span className="text-[10px] font-semibold tracking-tight leading-none">
                {tab.label}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
