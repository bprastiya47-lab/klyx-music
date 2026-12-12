import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Globe,
  GripVertical,
  Heart,
  Languages,
  Layers,
  ListMusic,
  Maximize2,
  Mic2,
  Pin,
  Trash2,
  X,
} from 'lucide-react';
import type { AudioPlayerController } from '../hooks/useAudioPlayer';
import type { Track } from '../types/music';
import { TrackArtwork } from './TrackArtwork';
import { cleanDisplayTrackTitle } from '../services/lyrics/match';
import {
  detectLyricScript,
  getPronunciationScriptLabel,
  useBilingualLyrics,
} from '../services/lyrics/bilingualEngine';
import {
  computeEffectiveLyricTimeSec,
  computeSeekTimeForLyricSec,
  findActiveLyricIndex,
} from '../services/lyricsEngine';
import { saveTimedMoment } from '../services/lyricsAndChords';
import { triggerHaptic } from '../utils/appPreferences';
import { formatDuration } from '../utils/dataTracker';
import { readSafeJson, writeSafeJson } from '../utils/safeStorage';

export type DesktopRightDockTab = 'lyrics' | 'queue';

export interface DesktopRightDockPrefs {
  open: boolean;
  activeTab: DesktopRightDockTab;
}

export const DESKTOP_RIGHT_DOCK_PREFS_KEY = 'rfx_desktop_right_dock_v13';

const DEFAULT_PREFS: DesktopRightDockPrefs = {
  open: false,
  activeTab: 'lyrics',
};

export function loadDesktopRightDockPrefs(): DesktopRightDockPrefs {
  const saved = readSafeJson<Partial<DesktopRightDockPrefs> | null>(
    DESKTOP_RIGHT_DOCK_PREFS_KEY,
    null
  );
  if (!saved || typeof saved !== 'object') return DEFAULT_PREFS;
  return {
    open: Boolean(saved.open),
    activeTab: saved.activeTab === 'queue' ? 'queue' : 'lyrics',
  };
}

export function saveDesktopRightDockPrefs(prefs: DesktopRightDockPrefs): void {
  writeSafeJson(DESKTOP_RIGHT_DOCK_PREFS_KEY, prefs);
}

export interface DesktopRightDockProps {
  open: boolean;
  activeTab: DesktopRightDockTab;
  onChangeTab: (tab: DesktopRightDockTab) => void;
  onClose: () => void;
  player: AudioPlayerController;
  extraDataSaver: boolean;
  isLiked: boolean;
  isOfflineSaved: boolean;
  onToggleLike: (track: Track) => void;
  onOpenFullscreenLyrics: () => void;
  onToast?: (message: string) => void;
}

/**
 * Collapsible Desktop Right Dock (344px, lg+ viewports only) featuring:
 * - Mini active-track card (cover, cleaned title, artist, Like, Pin moment)
 * - 2 persisted tabs:
 *   1. "Lirik": synced lyrics stream with active-line focus, click-to-seek, quick
 *      translation/pronunciation toggles, and Fullscreen Lyrics trigger
 *   2. "Antrean": Up Next list with HTML5 drag-to-reorder, quick remove, and
 *      Multi-Queue slot switcher
 */
export const DesktopRightDock: React.FC<DesktopRightDockProps> = ({
  open,
  activeTab,
  onChangeTab,
  onClose,
  player,
  extraDataSaver,
  isLiked,
  isOfflineSaved,
  onToggleLike,
  onOpenFullscreenLyrics,
  onToast,
}) => {
  const track = player.currentTrack;
  const [showTranslation, setShowTranslation] = useState(false);
  const [showPronunciation, setShowPronunciation] = useState(false);
  const [userScrollingLyrics, setUserScrollingLyrics] = useState(false);
  const [draggedQueueIdx, setDraggedQueueIdx] = useState<number | null>(null);
  const [dragOverQueueIdx, setDragOverQueueIdx] = useState<number | null>(null);

  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const scrollResumeTimerRef = useRef<number | null>(null);

  const syncedLines = useMemo(() => player.lyrics?.synced ?? [], [player.lyrics]);

  const { lines: bilingualLines } = useBilingualLyrics(syncedLines, {
    enabled: showTranslation || showPronunciation,
    showTranslation,
    showRomanization: showPronunciation,
    targetLang: 'id',
  });

  const detectedScript = useMemo(() => {
    for (const line of syncedLines) {
      const s = detectLyricScript(line.text);
      if (s !== 'latin') return s;
    }
    return 'latin' as const;
  }, [syncedLines]);

  const effectiveTimeSec = computeEffectiveLyricTimeSec(
    player.currentTime,
    player.lyricOffsetMs
  );

  const activeLyricIdx = useMemo(
    () => findActiveLyricIndex(syncedLines, effectiveTimeSec),
    [syncedLines, effectiveTimeSec]
  );

  useEffect(() => {
    if (!open || activeTab !== 'lyrics' || userScrollingLyrics) return;
    const node = activeLineRef.current;
    if (node && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [open, activeTab, activeLyricIdx, userScrollingLyrics]);

  useEffect(() => {
    return () => {
      if (scrollResumeTimerRef.current !== null) {
        window.clearTimeout(scrollResumeTimerRef.current);
      }
    };
  }, []);

  if (!open || !track) return null;

  const displayTitle = cleanDisplayTrackTitle(track.title, track.artist);
  const pronunciationLabel =
    detectedScript && detectedScript !== 'latin'
      ? getPronunciationScriptLabel(detectedScript)
      : 'Cara Baca';

  const upcomingEntries = player.queue
    .map((item, queueIndex) => ({ item, queueIndex }))
    .filter((entry) => entry.queueIndex > player.queueIndex);

  const handlePinMoment = () => {
    triggerHaptic(6);
    const activeText = syncedLines[activeLyricIdx]?.text || displayTitle;
    saveTimedMoment({
      trackId: track.id,
      title: displayTitle,
      artist: track.artist,
      positionSec: Math.round(player.currentTime),
      note: activeText,
    });
    onToast?.(`Momen disematkan di ${formatDuration(player.currentTime)}`);
  };

  const handleLyricManualScroll = () => {
    setUserScrollingLyrics(true);
    if (scrollResumeTimerRef.current !== null) {
      window.clearTimeout(scrollResumeTimerRef.current);
    }
    scrollResumeTimerRef.current = window.setTimeout(() => {
      setUserScrollingLyrics(false);
    }, 5500);
  };

  return (
    <aside
      aria-label="Panel Samping Lirik dan Antrean"
      className="hidden lg:flex fixed top-14 right-0 bottom-0 w-[344px] z-30 flex-col bg-[#0B0E0C]/92 backdrop-blur-2xl border-l border-white/[0.08] text-white shadow-[-12px_0_40px_rgba(0,0,0,0.45)]"
    >
      {/* 1. Mini Active Track Card */}
      <div className="shrink-0 p-4 border-b border-white/[0.07] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10.5px] font-mono uppercase tracking-[0.16em] text-white/50">
            Sedang Diputar
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel samping"
            className="w-7 h-7 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-white/75 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-3 min-w-0">
          <div className="w-12 h-12 rounded-xl overflow-hidden border border-white/10 bg-[#121614] shrink-0">
            <TrackArtwork
              track={track}
              extraDataSaver={extraDataSaver}
              isOfflineSaved={isOfflineSaved}
              isActive
              className="w-full h-full rounded-none"
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-white truncate leading-snug">{displayTitle}</p>
            <p className="text-xs text-white/60 truncate mt-0.5">{track.artist}</p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                onToggleLike(track);
              }}
              aria-label={isLiked ? 'Hapus dari Disukai' : 'Sukai lagu'}
              aria-pressed={isLiked}
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                isLiked
                  ? 'text-[#C4F135] bg-[#C4F135]/12'
                  : 'text-white/65 hover:text-white hover:bg-white/[0.08]'
              }`}
            >
              <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              onClick={handlePinMoment}
              aria-label="Sematkan momen lagu ini"
              title="Pin Momen"
              className="w-8 h-8 rounded-full text-white/65 hover:text-[#C4F135] hover:bg-white/[0.08] flex items-center justify-center transition-colors cursor-pointer"
            >
              <Pin className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 2. Two-Tab Switcher: Lirik & Antrean */}
        <div
          role="tablist"
          aria-label="Tab panel samping"
          className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-black/40 border border-white/[0.08]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'lyrics'}
            onClick={() => onChangeTab('lyrics')}
            className={`h-8 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === 'lyrics'
                ? 'bg-[#C4F135] text-[#080B09]'
                : 'text-white/70 hover:text-white'
            }`}
          >
            <Mic2 className="w-3.5 h-3.5" />
            <span>Lirik</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'queue'}
            onClick={() => onChangeTab('queue')}
            className={`h-8 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === 'queue'
                ? 'bg-[#C4F135] text-[#080B09]'
                : 'text-white/70 hover:text-white'
            }`}
          >
            <ListMusic className="w-3.5 h-3.5" />
            <span>Antrean ({upcomingEntries.length})</span>
          </button>
        </div>
      </div>

      {/* 3. Tab Body */}
      {activeTab === 'lyrics' ? (
        <div className="flex-1 min-h-0 flex flex-col">
          {/* Quick lyric action bar */}
          <div className="shrink-0 px-4 py-2.5 flex items-center justify-between gap-1.5 border-b border-white/[0.06]">
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                onClick={() => setShowTranslation((v) => !v)}
                aria-pressed={showTranslation}
                className={`h-7 px-2 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                  showTranslation
                    ? 'bg-white/16 text-white'
                    : 'bg-white/[0.05] text-white/65 hover:text-white'
                }`}
              >
                <Languages className="w-3 h-3" />
                <span>Terjemahan</span>
              </button>
              <button
                type="button"
                onClick={() => setShowPronunciation((v) => !v)}
                aria-pressed={showPronunciation}
                className={`h-7 px-2 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                  showPronunciation
                    ? 'bg-white/16 text-white'
                    : 'bg-white/[0.05] text-white/65 hover:text-white'
                }`}
              >
                <Globe className="w-3 h-3" />
                <span className="truncate max-w-[78px]">{pronunciationLabel}</span>
              </button>
            </div>
            <button
              type="button"
              onClick={onOpenFullscreenLyrics}
              title="Buka Lirik Layar Penuh"
              className="h-7 px-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-[11px] font-medium text-[#C4F135] inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Maximize2 className="w-3 h-3" />
              <span>Penuh</span>
            </button>
          </div>

          <div
            onWheel={handleLyricManualScroll}
            onTouchMove={handleLyricManualScroll}
            className="flex-1 overflow-y-auto no-scrollbar px-4 py-5 pb-24 space-y-3.5"
          >
            {player.lyricsLoading ? (
              <p className="text-xs text-white/55 text-center py-10">Memuat lirik sinkron…</p>
            ) : syncedLines.length > 0 ? (
              syncedLines.map((line, idx) => {
                const isActive = idx === activeLyricIdx;
                const dist = Math.abs(idx - activeLyricIdx);
                const bilingual = bilingualLines[idx];
                const opacityCls = isActive
                  ? 'opacity-100'
                  : dist === 1
                    ? 'opacity-60 hover:opacity-90'
                    : 'opacity-35 hover:opacity-80';
                return (
                  <button
                    key={`${line.time}-${idx}`}
                    ref={isActive ? activeLineRef : null}
                    type="button"
                    onClick={() => {
                      triggerHaptic(5);
                      setUserScrollingLyrics(false);
                      player.seekTo(computeSeekTimeForLyricSec(line.time, player.lyricOffsetMs));
                    }}
                    className={`block w-full text-left transition-all duration-300 cursor-pointer ${opacityCls}`}
                  >
                    <span
                      className={`block leading-snug ${
                        isActive
                          ? 'font-display text-lg font-bold text-white'
                          : 'text-[14.5px] font-medium text-white/85'
                      }`}
                    >
                      {line.text}
                    </span>
                    {showPronunciation && (bilingual?.pronunciation || bilingual?.romanized) && (
                      <span className="block mt-0.5 font-mono text-[11px] text-[#C4F135]/85">
                        {bilingual.pronunciation || bilingual.romanized}
                      </span>
                    )}
                    {showTranslation && bilingual?.translation && (
                      <span className="block mt-0.5 text-xs text-white/65">
                        {bilingual.translation}
                      </span>
                    )}
                  </button>
                );
              })
            ) : player.lyrics?.plain ? (
              <div className="space-y-2.5">
                {player.lyrics.plain
                  .split(/\r?\n/)
                  .map((l) => l.trim())
                  .filter(Boolean)
                  .map((line, idx) => (
                    <p key={idx} className="text-sm leading-relaxed text-white/80">
                      {line}
                    </p>
                  ))}
              </div>
            ) : (
              <div className="py-10 text-center space-y-2.5">
                <p className="text-xs text-white/60">
                  {player.lyrics?.instrumental
                    ? 'Trek instrumental — tidak memiliki lirik vokal.'
                    : 'Lirik belum tersedia untuk lagu ini.'}
                </p>
                <button
                  type="button"
                  onClick={onOpenFullscreenLyrics}
                  className="h-8 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-medium text-white cursor-pointer"
                >
                  Cari / Tambah Lirik
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ANTREAN TAB: Multi-Queue Slot Switcher + Drag-to-Reorder Up Next */
        <div className="flex-1 min-h-0 flex flex-col">
          {/* Multi-Queue Slot Switcher */}
          {player.queueSlots.length > 0 && (
            <div className="shrink-0 px-4 py-2.5 border-b border-white/[0.06] space-y-1.5">
              <div className="flex items-center gap-1.5 text-[10.5px] font-mono uppercase tracking-[0.14em] text-white/50">
                <Layers className="w-3 h-3 text-[#C4F135]" />
                <span>Slot Antrean</span>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {player.queueSlots.map((slot) => {
                  const active = slot.id === player.activeQueueSlotId;
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      onClick={() => void player.switchPlayQueueSlot(slot.id)}
                      className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                        active
                          ? 'bg-[#C4F135]/20 text-[#C4F135] border border-[#C4F135]/40'
                          : 'bg-white/[0.05] text-white/70 hover:text-white hover:bg-white/[0.1]'
                      }`}
                    >
                      {slot.name} ({slot.items.length})
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Up Next draggable list */}
          <div className="flex-1 overflow-y-auto no-scrollbar px-3 py-3 pb-24 space-y-1">
            {upcomingEntries.length === 0 ? (
              <p className="py-10 px-4 text-center text-xs text-white/55 leading-relaxed">
                Belum ada lagu berikutnya di antrean ini. Tambahkan lagu dari Beranda atau Pencarian.
              </p>
            ) : (
              upcomingEntries.map(({ item, queueIndex }) => {
                const isDragTarget =
                  dragOverQueueIdx === queueIndex && draggedQueueIdx !== queueIndex;
                return (
                  <div
                    key={`${item.id}-${queueIndex}`}
                    draggable
                    onDragStart={() => setDraggedQueueIdx(queueIndex)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverQueueIdx(queueIndex);
                    }}
                    onDragLeave={() => {
                      if (dragOverQueueIdx === queueIndex) setDragOverQueueIdx(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (draggedQueueIdx !== null && draggedQueueIdx !== queueIndex) {
                        player.moveQueueItem(draggedQueueIdx, queueIndex);
                      }
                      setDraggedQueueIdx(null);
                      setDragOverQueueIdx(null);
                    }}
                    onDragEnd={() => {
                      setDraggedQueueIdx(null);
                      setDragOverQueueIdx(null);
                    }}
                    className={`group flex items-center gap-2 rounded-xl px-2 py-2 transition-colors ${
                      isDragTarget
                        ? 'bg-[#C4F135]/14 ring-1 ring-[#C4F135]/50'
                        : 'hover:bg-white/[0.06]'
                    }`}
                  >
                    <span
                      title="Seret untuk ubah urutan"
                      className="text-white/30 group-hover:text-white/65 cursor-grab active:cursor-grabbing shrink-0"
                    >
                      <GripVertical className="w-3.5 h-3.5" />
                    </span>

                    <button
                      type="button"
                      onClick={() => void player.jumpToQueueIndex(queueIndex)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="w-9 h-9 rounded-lg overflow-hidden bg-[#141716] shrink-0">
                        <TrackArtwork
                          track={item}
                          extraDataSaver={extraDataSaver}
                          className="w-full h-full rounded-none"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-white truncate">
                          {cleanDisplayTrackTitle(item.title, item.artist)}
                        </p>
                        <p className="text-[11px] text-white/55 truncate">{item.artist}</p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => player.removeFromQueue(queueIndex)}
                      aria-label={`Hapus ${item.title} dari antrean`}
                      className="w-7 h-7 rounded-lg text-white/35 hover:text-rose-400 hover:bg-white/[0.06] flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </aside>
  );
};
