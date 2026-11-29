import React from 'react';
import { AudioLines, HardDrive, Home, ListMusic, Search } from 'lucide-react';
import type { NavTab } from '../types/music';
import { triggerHaptic, type AppLanguage, getTranslations } from '../utils/appPreferences';

interface MobileBottomNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenListen: () => void;
  offlineCount: number;
  language?: AppLanguage;
}

/**
 * Floating Dark-Green Glass Pill Bottom Navigation (5 slots):
 * Home · Search · Center Lime Glow Button (TAKT Listen) · Playlist · Offline
 */
export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectTab,
  onOpenListen,
  offlineCount,
  language = 'id',
}) => {
  const t = getTranslations(language);

  const handleSelect = (tab: NavTab) => {
    triggerHaptic(6);
    onSelectTab(tab);
  };

  return (
    <nav
      aria-label="Navigasi utama mobile"
      className="md:hidden fixed left-4 right-4 z-40 pointer-events-none"
      style={{ bottom: 'max(12px, env(safe-area-inset-bottom, 12px))' }}
    >
      <div className="pointer-events-auto h-[62px] px-2 rounded-full takt-glass shadow-[0_14px_40px_rgba(0,0,0,0.65)] grid grid-cols-5 items-center">
        {/* 1. Home */}
        <button
          type="button"
          onClick={() => handleSelect('home')}
          aria-label={t.navHome}
          aria-current={activeTab === 'home' ? 'page' : undefined}
          className={`min-h-[46px] min-w-[44px] rounded-full flex flex-col items-center justify-center gap-0.5 transition-all active:scale-95 cursor-pointer ${
            activeTab === 'home' ? 'text-[var(--takt-accent)]' : 'text-white/60 hover:text-white'
          }`}
        >
          <Home className="w-[20px] h-[20px]" strokeWidth={activeTab === 'home' ? 2.4 : 1.9} />
          <span className="text-[10px] font-medium leading-none">{t.navHome}</span>
        </button>

        {/* 2. Search */}
        <button
          type="button"
          onClick={() => handleSelect('search')}
          aria-label={t.navSearch}
          aria-current={activeTab === 'search' ? 'page' : undefined}
          className={`min-h-[46px] min-w-[44px] rounded-full flex flex-col items-center justify-center gap-0.5 transition-all active:scale-95 cursor-pointer ${
            activeTab === 'search' ? 'text-[var(--takt-accent)]' : 'text-white/60 hover:text-white'
          }`}
        >
          <Search className="w-[20px] h-[20px]" strokeWidth={activeTab === 'search' ? 2.4 : 1.9} />
          <span className="text-[10px] font-medium leading-none">{t.navSearch}</span>
        </button>

        {/* 3. Center Lime Circle with Glow (TAKT Listen) */}
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(10);
              onOpenListen();
            }}
            aria-label="TAKT Listen — Deteksi Lagu"
            className="w-12 h-12 rounded-full bg-[var(--takt-accent)] text-[#0B0F0C] takt-lime-glow flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
          >
            <AudioLines className="w-5 h-5" strokeWidth={2.4} />
          </button>
        </div>

        {/* 4. Playlists */}
        <button
          type="button"
          onClick={() => handleSelect('playlists')}
          aria-label={t.navPlaylists}
          aria-current={activeTab === 'playlists' ? 'page' : undefined}
          className={`min-h-[46px] min-w-[44px] rounded-full flex flex-col items-center justify-center gap-0.5 transition-all active:scale-95 cursor-pointer ${
            activeTab === 'playlists'
              ? 'text-[var(--takt-accent)]'
              : 'text-white/60 hover:text-white'
          }`}
        >
          <ListMusic
            className="w-[20px] h-[20px]"
            strokeWidth={activeTab === 'playlists' ? 2.4 : 1.9}
          />
          <span className="text-[10px] font-medium leading-none">{t.navPlaylists}</span>
        </button>

        {/* 5. Offline */}
        <button
          type="button"
          onClick={() => handleSelect('offline')}
          aria-label={t.navOffline}
          aria-current={activeTab === 'offline' ? 'page' : undefined}
          className={`relative min-h-[46px] min-w-[44px] rounded-full flex flex-col items-center justify-center gap-0.5 transition-all active:scale-95 cursor-pointer ${
            activeTab === 'offline'
              ? 'text-[var(--takt-accent)]'
              : 'text-white/60 hover:text-white'
          }`}
        >
          <div className="relative">
            <HardDrive
              className="w-[20px] h-[20px]"
              strokeWidth={activeTab === 'offline' ? 2.4 : 1.9}
            />
            {offlineCount > 0 && (
              <span className="absolute -top-1.5 -right-3 px-1 min-w-[16px] h-4 rounded-full bg-[var(--takt-accent)] text-[#0B0F0C] font-mono text-[9px] font-bold takt-tabular flex items-center justify-center">
                {offlineCount > 99 ? '99+' : offlineCount}
              </span>
            )}
          </div>
          <span className="text-[10px] font-medium leading-none">{t.navOffline}</span>
        </button>
      </div>
    </nav>
  );
};
