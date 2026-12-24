import React, { useState } from 'react';
import {
  AudioLines,
  Camera,
  Car,
  Compass,
  EyeOff,
  Flame,
  HardDrive,
  Home,
  Image as ImageIcon,
  LayoutGrid,
  ListMusic,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react';
import type { NavTab } from '../types/music';
import { triggerHaptic, type AppLanguage, getTranslations } from '../utils/appPreferences';
import { LiquidGlassSurface } from './LiquidGlassSurface';

interface MobileBottomNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenListen: () => void;
  offlineCount: number;
  language?: AppLanguage;
  eqEnabled?: boolean;
  extraDataSaver?: boolean;
  batterySaver?: boolean;
  onOpenStudio?: () => void;
  onOpenCam?: () => void;
  onOpenEq?: () => void;
  onOpenDriving?: () => void;
  onToggleExtraDataSaver?: () => void;
}

/**
 * 5-Slot Mobile Bottom Navigation with Elevated Center "Listen" Hero Action:
 * Beranda · Eksplorasi · [Center Elevated #B8F21D Listen] · Playlist · Fitur (Bottom Sheet)
 */
export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectTab,
  onOpenListen,
  offlineCount,
  language = 'id',
  eqEnabled = false,
  extraDataSaver = false,
  batterySaver = false,
  onOpenStudio,
  onOpenCam,
  onOpenEq,
  onOpenDriving,
  onToggleExtraDataSaver,
}) => {
  const t = getTranslations(language);
  const [featuresOpen, setFeaturesOpen] = useState(false);

  const handleSelect = (tab: NavTab) => {
    triggerHaptic(6);
    setFeaturesOpen(false);
    onSelectTab(tab);
  };

  const handleSelectSlotByDrag = (slotIndex: number) => {
    if (slotIndex === 0) {
      handleSelect('home');
    } else if (slotIndex === 1) {
      handleSelect('search');
    } else if (slotIndex === 3) {
      handleSelect('playlists');
    } else if (slotIndex === 4) {
      triggerHaptic(6);
      setFeaturesOpen(true);
    }
  };

  const isFeatureTabActive = activeTab === 'social' || activeTab === 'offline';
  const activeSlotIndex =
    featuresOpen || isFeatureTabActive
      ? 4
      : activeTab === 'home'
        ? 0
        : activeTab === 'search'
          ? 1
          : activeTab === 'playlists'
            ? 3
            : null;

  return (
    <>
      {/* Smooth Bottom Edge Fade Scrim (cross-WebView safe gradient) so scrolling content dissolves beneath floating nav */}
      <div
        aria-hidden="true"
        className="lg:hidden pointer-events-none fixed inset-x-0 bottom-0 h-[96px] z-[35]"
        style={{
          background:
            'linear-gradient(to top, var(--klyx-bg-base, #0B0F0C) 0%, rgba(11, 15, 12, 0.92) 48%, rgba(11, 15, 12, 0.55) 76%, transparent 100%)',
        }}
      />

      <nav
        aria-label="Navigasi utama mobile"
        className="lg:hidden fixed left-3 right-[112px] z-40 pointer-events-none"
        style={{
          bottom: 'max(8px, env(safe-area-inset-bottom, 8px))',
          right: '78px',
        }}
      >
        <LiquidGlassSurface
          batterySaver={batterySaver}
          extraDataSaver={extraDataSaver}
          activeSlotIndex={activeSlotIndex}
          slotCount={5}
          onSelectSlotByDrag={handleSelectSlotByDrag}
          className="pointer-events-auto relative h-[62px] p-1.5 rounded-full shadow-[0_14px_40px_rgba(0,0,0,0.65)] grid grid-cols-5 items-center"
        >
          {/* Slot 1: Beranda */}
          <button
            type="button"
            onClick={() => handleSelect('home')}
            aria-label={t.navHome}
            aria-current={activeTab === 'home' ? 'page' : undefined}
            className={`relative z-10 min-h-[46px] min-w-[44px] rounded-full flex flex-col items-center justify-center gap-0.5 transition-colors active:scale-95 cursor-pointer touch-manipulation select-none ${
              activeTab === 'home' ? 'text-[var(--klyx-accent-primary,#C4F135)] font-semibold' : 'text-[#8E9690] hover:text-[#F4F7F4]'
            }`}
          >
            <Home className="w-[20px] h-[20px]" strokeWidth={activeTab === 'home' ? 2.4 : 1.9} />
            {activeTab === 'home' && (
              <span className="text-[9.5px] font-semibold leading-none">{t.navHome}</span>
            )}
          </button>

          {/* Slot 2: Eksplorasi */}
          <button
            type="button"
            onClick={() => handleSelect('search')}
            aria-label="Eksplorasi"
            aria-current={activeTab === 'search' ? 'page' : undefined}
            className={`relative z-10 min-h-[46px] min-w-[44px] rounded-full flex flex-col items-center justify-center gap-0.5 transition-colors active:scale-95 cursor-pointer touch-manipulation select-none ${
              activeTab === 'search' ? 'text-[var(--klyx-accent-primary,#C4F135)] font-semibold' : 'text-[#8E9690] hover:text-[#F4F7F4]'
            }`}
          >
            <Compass className="w-[20px] h-[20px]" strokeWidth={activeTab === 'search' ? 2.4 : 1.9} />
            {activeTab === 'search' && (
              <span className="text-[9.5px] font-semibold leading-none">Cari</span>
            )}
          </button>

          {/* Slot 3: Integrated Liquid Glass Listen Action (Flush inside Capsule — zero protruding balloon) */}
          <div className="relative z-20 flex flex-col items-center justify-center">
            <button
              type="button"
              data-nav-center-action="true"
              onClick={() => {
                triggerHaptic(10);
                setFeaturesOpen(false);
                onOpenListen();
              }}
              aria-label="ReFourX Listen — Deteksi Lagu"
              className="relative min-h-[46px] min-w-[44px] rounded-full flex flex-col items-center justify-center gap-0.5 text-[#8E9690] hover:text-[#C4F135] active:scale-95 transition-colors cursor-pointer touch-manipulation select-none"
            >
              <AudioLines className="w-[20px] h-[20px]" strokeWidth={2.1} />
            </button>
          </div>

          {/* Slot 4: Playlist */}
          <button
            type="button"
            onClick={() => handleSelect('playlists')}
            aria-label={t.navPlaylists}
            aria-current={activeTab === 'playlists' ? 'page' : undefined}
            className={`relative z-10 min-h-[46px] min-w-[44px] rounded-full flex flex-col items-center justify-center gap-0.5 transition-colors active:scale-95 cursor-pointer touch-manipulation select-none ${
              activeTab === 'playlists' ? 'text-[var(--klyx-accent-primary,#C4F135)] font-semibold' : 'text-[#8E9690] hover:text-[#F4F7F4]'
            }`}
          >
            <ListMusic
              className="w-[20px] h-[20px]"
              strokeWidth={activeTab === 'playlists' ? 2.4 : 1.9}
            />
            {activeTab === 'playlists' && (
              <span className="text-[9.5px] font-semibold leading-none">{t.navPlaylists}</span>
            )}
          </button>

          {/* Slot 5: Fitur (Bottom Sheet) */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic(6);
              setFeaturesOpen((prev) => !prev);
            }}
            aria-label="Buka menu Fitur"
            aria-expanded={featuresOpen}
            className={`relative z-10 min-h-[46px] min-w-[44px] rounded-full flex flex-col items-center justify-center gap-0.5 transition-colors active:scale-95 cursor-pointer touch-manipulation select-none ${
              featuresOpen || isFeatureTabActive ? 'text-[var(--klyx-accent-primary,#C4F135)] font-semibold' : 'text-[#8E9690] hover:text-[#F4F7F4]'
            }`}
          >
            <div className="relative">
              <LayoutGrid
                className="w-[20px] h-[20px]"
                strokeWidth={featuresOpen || isFeatureTabActive ? 2.4 : 1.9}
              />
              {offlineCount > 0 && (
                <span className="absolute -top-1.5 -right-2.5 px-1 min-w-[15px] h-[15px] rounded-full bg-[#C4F135] text-[#0B0F0C] font-mono text-[8.5px] font-bold tabular-nums flex items-center justify-center">
                  {offlineCount > 99 ? '99+' : offlineCount}
                </span>
              )}
            </div>
            {(featuresOpen || isFeatureTabActive) && (
              <span className="text-[9.5px] font-semibold leading-none">Fitur</span>
            )}
          </button>
        </LiquidGlassSurface>
      </nav>

      {/* Mobile "Fitur" Bottom Sheet — Dark Editorial Industrial */}
      {featuresOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menu Fitur ReFourX"
          className="lg:hidden fixed inset-0 z-[72] bg-black/75 backdrop-blur-sm flex items-end"
          onClick={() => setFeaturesOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-3xl bg-[#0F1410] border-t border-white/[0.08] p-5 pb-[max(1.5rem,env(safe-area-inset-bottom,1.5rem))] space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-sm font-bold text-[#F4F7F4]">Fitur &amp; Studio ReFourX</h2>
                <p className="text-[11px] text-[#8E9690]">Akses cepat sosial, offline, dan alat audio</p>
              </div>
              <button
                type="button"
                onClick={() => setFeaturesOpen(false)}
                aria-label="Tutup menu Fitur"
                className="w-9 h-9 rounded-full bg-[#121713] border border-white/[0.08] hover:bg-[#171D19] text-[#8E9690] hover:text-[#F4F7F4] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleSelect('social')}
                className={`p-3 rounded-2xl border text-left flex items-center gap-3 cursor-pointer transition-colors ${
                  activeTab === 'social'
                    ? 'bg-[#C4F135]/12 border-[#C4F135]/45 text-[#F4F7F4]'
                    : 'bg-[#121713] border-white/[0.08] text-[#F4F7F4] hover:bg-[#171D19]'
                }`}
              >
                <Flame className="w-5 h-5 text-[#C4F135] shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold truncate">Sosial &amp; DM</p>
                  <p className="text-[10px] text-[#8E9690] truncate">Streak &amp; Lingkar</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleSelect('offline')}
                className={`p-3 rounded-2xl border text-left flex items-center gap-3 cursor-pointer transition-colors ${
                  activeTab === 'offline'
                    ? 'bg-[#C4F135]/12 border-[#C4F135]/45 text-[#F4F7F4]'
                    : 'bg-[#121713] border-white/[0.08] text-[#F4F7F4] hover:bg-[#171D19]'
                }`}
              >
                <HardDrive className="w-5 h-5 text-[#C4F135] shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold truncate">Offline Deck</p>
                  <p className="font-mono text-[10px] tabular-nums text-[#8E9690] truncate">{offlineCount} lagu lokal</p>
                </div>
              </button>

              {onOpenStudio && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    setFeaturesOpen(false);
                    onOpenStudio();
                  }}
                  className="p-3 rounded-2xl bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] text-left flex items-center gap-3 text-[#F4F7F4] cursor-pointer transition-colors"
                >
                  <Sparkles className="w-5 h-5 text-[#C4F135] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">ReFourX Studio</p>
                    <p className="text-[10px] text-[#8E9690] truncate">Reels &amp; Poster 9:16</p>
                  </div>
                </button>
              )}

              {onOpenCam && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    setFeaturesOpen(false);
                    onOpenCam();
                  }}
                  className="p-3 rounded-2xl bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] text-left flex items-center gap-3 text-[#F4F7F4] cursor-pointer transition-colors"
                >
                  <Camera className="w-5 h-5 text-[#C4F135] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">ReFourX Cam</p>
                    <p className="text-[10px] text-[#8E9690] truncate">Filter Kamera HD</p>
                  </div>
                </button>
              )}

              {onOpenEq && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    setFeaturesOpen(false);
                    onOpenEq();
                  }}
                  className="p-3 rounded-2xl bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] text-left flex items-center gap-3 text-[#F4F7F4] cursor-pointer transition-colors"
                >
                  <Sliders
                    className={`w-5 h-5 shrink-0 ${eqEnabled ? 'text-[#C4F135]' : 'text-[#8E9690]'}`}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">Equalizer 10-Band</p>
                    <p className="text-[10px] text-[#8E9690] truncate">{eqEnabled ? 'Aktif' : 'Nonaktif'}</p>
                  </div>
                </button>
              )}

              {onOpenDriving && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    setFeaturesOpen(false);
                    onOpenDriving();
                  }}
                  className="p-3 rounded-2xl bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] text-left flex items-center gap-3 text-[#F4F7F4] cursor-pointer transition-colors"
                >
                  <Car className="w-5 h-5 text-[#8E9690] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">Mode Berkendara</p>
                    <p className="text-[10px] text-[#8E9690] truncate">Tombol ekstra besar</p>
                  </div>
                </button>
              )}
            </div>

            {onToggleExtraDataSaver && (
              <button
                type="button"
                aria-pressed={extraDataSaver}
                onClick={() => {
                  triggerHaptic(6);
                  onToggleExtraDataSaver();
                }}
                className={`w-full h-12 px-4 rounded-2xl border flex items-center justify-between text-xs font-semibold cursor-pointer transition-colors ${
                  extraDataSaver
                    ? 'bg-[#C4F135]/12 border-[#C4F135]/45 text-[#F4F7F4]'
                    : 'bg-[#121713] border-white/[0.08] text-[#F4F7F4]'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  {extraDataSaver ? (
                    <EyeOff className="w-4 h-4 text-[#C4F135]" />
                  ) : (
                    <ImageIcon className="w-4 h-4 text-[#8E9690]" />
                  )}
                  <span>Mode Hemat Kuota</span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full font-mono text-[10px] ${
                    extraDataSaver
                      ? 'bg-[#C4F135] text-[#0B0F0C] font-bold'
                      : 'bg-[#0F1410] border border-white/[0.08] text-[#8E9690]'
                  }`}
                >
                  {extraDataSaver ? 'AKTIF' : 'OFF'}
                </span>
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
};
