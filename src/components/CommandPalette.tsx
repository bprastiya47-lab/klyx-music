import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Command,
  Play,
  Search,
  X,
} from 'lucide-react';
import type { Track } from '../types/music';
import {
  TAKT_HUB_ICONS,
  type CommandAction,
} from '../features/v9/core/commandTypes';
import {
  loadRecentCommandIds,
  parseCommandPaletteQuery,
  recordRecentCommandId,
  scoreFuzzyCommandMatch,
} from '../features/v9/core/ergonomicsEngine';

export { TAKT_HUB_ICONS, type CommandAction };

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  actions: CommandAction[];
  searchableTracks?: Track[];
  onPlayTrack?: (track: Track) => void;
  onSearchCatalog?: (query: string) => void;
}

/**
 * KLYX Global Command Palette (Ctrl+K / Cmd+K) — Progressive Disclosure Hub.
 * Supports keyboard navigation (ArrowUp/ArrowDown/Enter/Esc), instant quick actions
 * (Audio/Video mode, EQ, Volume Booster, Lyrics, Profile, Settings), and instant track search.
 */
export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  actions,
  searchableTracks = [],
  onPlayTrack,
  onSearchCatalog,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const parsedQuery = useMemo(() => parseCommandPaletteQuery(query), [query]);
  const trimmedQuery = parsedQuery.cleanQuery;
  const recentIds = useMemo(() => new Set(loadRecentCommandIds()), [open]);

  const filteredActions = useMemo(() => {
    if (parsedQuery.mode === 'tracks') return [];
    const base =
      parsedQuery.mode === 'settings'
        ? actions.filter((a) => a.category === 'Pengaturan' || a.category === 'Pemutar & Audio')
        : actions;
    if (!trimmedQuery) {
      return [...base].sort(
        (a, b) => (recentIds.has(b.id) ? 1 : 0) - (recentIds.has(a.id) ? 1 : 0)
      );
    }
    return base
      .map((action) => ({
        action,
        score: scoreFuzzyCommandMatch(
          trimmedQuery,
          [action.label, action.subtitle, action.category, action.shortcut || ''],
          recentIds.has(action.id)
        ),
      }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.action);
  }, [actions, parsedQuery.mode, recentIds, trimmedQuery]);

  const matchedTracks = useMemo(() => {
    if (parsedQuery.mode === 'commands' || parsedQuery.mode === 'settings') return [];
    if (!trimmedQuery || !onPlayTrack || searchableTracks.length === 0) return [];
    const seen = new Set<string>();
    const scored: Array<{ track: Track; score: number }> = [];
    for (const tr of searchableTracks) {
      if (seen.has(tr.id)) continue;
      const sc = scoreFuzzyCommandMatch(trimmedQuery, [tr.title, tr.artist, tr.album || '']);
      if (sc > 0) {
        seen.add(tr.id);
        scored.push({ track: tr, score: sc });
      }
    }
    return scored
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map((s) => s.track);
  }, [onPlayTrack, parsedQuery.mode, searchableTracks, trimmedQuery]);

  const combinedItems = useMemo(() => {
    const items: Array<
      | { kind: 'action'; key: string; action: CommandAction }
      | { kind: 'track'; key: string; track: Track }
      | { kind: 'catalog-search'; key: string; searchTerm: string }
    > = [];

    for (const action of filteredActions) {
      items.push({ kind: 'action', key: action.id, action });
    }
    for (const track of matchedTracks) {
      items.push({ kind: 'track', key: `track-${track.id}`, track });
    }
    if (trimmedQuery.length >= 2 && onSearchCatalog) {
      items.push({ kind: 'catalog-search', key: 'catalog-search', searchTerm: trimmedQuery });
    }
    return items;
  }, [filteredActions, matchedTracks, onSearchCatalog, trimmedQuery]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [trimmedQuery, open]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setSelectedIndex(0);
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (combinedItems.length > 0 ? (prev + 1) % combinedItems.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          combinedItems.length > 0 ? (prev - 1 + combinedItems.length) % combinedItems.length : 0
        );
      } else if (e.key === 'Enter' && combinedItems.length > 0) {
        e.preventDefault();
        const item = combinedItems[Math.min(selectedIndex, combinedItems.length - 1)];
        if (!item) return;
        onClose();
        if (item.kind === 'action') {
          recordRecentCommandId(item.action.id);
          item.action.onSelect();
        } else if (item.kind === 'track') {
          onPlayTrack?.(item.track);
        } else {
          onSearchCatalog?.(item.searchTerm);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [combinedItems, onClose, onPlayTrack, onSearchCatalog, open, selectedIndex]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ReFourX Hub & Command Palette"
      className="fixed inset-0 z-[90] flex items-start justify-center pt-[10vh] px-4 bg-black/70 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-3xl bg-[#141414] border border-white/[0.10] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/[0.08]">
          <Search className="w-4 h-4 text-[var(--takt-accent,#FFFFFF)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ketik judul lagu, > perintah, @ artis, atau # pengaturan..."
            className="flex-1 bg-transparent text-sm text-[var(--bone,#FFFFFF)] placeholder:text-white/40 focus:outline-none"
          />
          <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.06] font-mono text-[10px] text-white/50">
            <Command className="w-3 h-3" /> K
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup ReFourX Hub"
            className="w-8 h-8 rounded-full flex items-center justify-center text-white/60 hover:text-white hover:bg-white/[0.08] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[62vh] overflow-y-auto p-2 space-y-1">
          {combinedItems.length === 0 ? (
            <p className="py-8 text-center text-xs text-white/45">
              Tidak ada fitur atau lagu yang cocok dengan "{query}".
            </p>
          ) : (
            combinedItems.map((item, idx) => {
              const active = idx === selectedIndex;
              if (item.kind === 'action') {
                const { action } = item;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => {
                      recordRecentCommandId(action.id);
                      onClose();
                      action.onSelect();
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-left transition-colors cursor-pointer group ${
                      active ? 'bg-white/[0.08]' : 'hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="w-9 h-9 rounded-xl bg-white/[0.05] group-hover:bg-[var(--takt-accent,#FFFFFF)]/15 text-[var(--takt-accent,#FFFFFF)] flex items-center justify-center shrink-0">
                      {action.icon}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-[var(--bone,#FFFFFF)] truncate">
                        {action.label}
                      </p>
                      <p className="text-[11px] text-white/50 truncate">{action.subtitle}</p>
                    </div>
                    <span className="text-[10px] font-mono text-white/45 px-2 py-0.5 rounded-md bg-white/[0.05] shrink-0">
                      {action.shortcut || action.category}
                    </span>
                  </button>
                );
              }

              if (item.kind === 'track') {
                const { track } = item;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => {
                      onClose();
                      onPlayTrack?.(track);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-left transition-colors cursor-pointer group ${
                      active ? 'bg-white/[0.08]' : 'hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="w-9 h-9 rounded-xl bg-[var(--takt-accent)]/15 text-[var(--takt-accent)] flex items-center justify-center shrink-0">
                      <Play className="w-4 h-4 fill-current" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-white truncate">{track.title}</p>
                      <p className="text-[11px] text-white/50 truncate">
                        Putar sekarang · {track.artist}
                      </p>
                    </div>
                    <span className="text-[10px] font-mono text-[var(--takt-accent)] shrink-0">
                      LAGU
                    </span>
                  </button>
                );
              }

              return (
                <button
                  key={item.key}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    onClose();
                    onSearchCatalog?.(item.searchTerm);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-left transition-colors cursor-pointer ${
                    active ? 'bg-white/[0.08]' : 'hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="w-9 h-9 rounded-xl bg-white/[0.06] text-white flex items-center justify-center shrink-0">
                    <Search className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-white truncate">
                      Cari "{item.searchTerm}" di Katalog Global
                    </p>
                    <p className="text-[11px] text-white/50 truncate">
                      Buka pencarian penuh ReFourX
                    </p>
                  </div>
                  <span className="text-[10px] font-mono text-white/45 shrink-0">Enter</span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
