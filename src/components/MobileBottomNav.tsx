import React from 'react';
import { Compass, Disc3, HardDrive, ListMusic } from 'lucide-react';
import type { NavTab } from '../types/music';

interface MobileBottomNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  offlineCount: number;
}

/**
 * Mobile Fixed Studio Bottom Dock (56px height, crisp hairline border, Signal Vermilion active indicator).
 */
export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectTab,
  offlineCount,
}) => {
  const tabs: { id: NavTab; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: 'home', label: 'Jelajah', icon: <Disc3 className="w-[18px] h-[18px]" /> },
    { id: 'search', label: 'Eksplorasi', icon: <Compass className="w-[18px] h-[18px]" /> },
    { id: 'playlists', label: 'Playlist', icon: <ListMusic className="w-[18px] h-[18px]" /> },
    {
      id: 'offline',
      label: 'Offline',
      icon: <HardDrive className="w-[18px] h-[18px]" />,
      count: offlineCount > 0 ? offlineCount : undefined,
    },
  ];

  return (
    <nav
      aria-label="Navigasi utama mobile"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#111114] border-t border-white/[0.08] pb-safe"
    >
      <div className="h-[56px] grid grid-cols-4">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`relative min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                active ? 'text-[#F4F3EF]' : 'text-[#8E8D8A]'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-4 right-4 h-[2px] bg-[#FF4D2D]"
                />
              )}
              <div className="relative flex items-center justify-center">
                <span className={active ? 'text-[#FF4D2D]' : ''}>{tab.icon}</span>
                {tab.count !== undefined && (
                  <span className="absolute -top-1 -right-3 font-mono text-[9px] tabular-nums text-[#FF4D2D]">
                    {tab.count}
                  </span>
                )}
              </div>
              <span className="text-[10px] font-medium tracking-tight leading-none whitespace-nowrap">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
