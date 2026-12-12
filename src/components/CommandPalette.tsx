import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Command,
  ListMusic,
  Play,
  Search,
  Sliders,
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

export interface CommandPalettePlaylist {
  id: string;
  name: string;
  trackCount?: number;
}

export interface CommandPaletteEqPreset {
  id: string;
  label: string;
  subtitle?: string;
}

export type CommandPaletteResultItem =
  | { kind: 'action'; key: string; action: CommandAction }
  | { kind: 'playlist'; key: string; playlist: CommandPalettePlaylist }
  | { kind: 'eq-preset'; key: string; preset: CommandPaletteEqPreset }
  | { kind: 'track'; key: string; track: Track }
  | { kind: 'catalog-search'; key: string; searchTerm: string };

/**
 * Pure unified search helper for CommandPalette (Ctrl/Cmd+K):
 * searches quick actions, settings, playlists, EQ presets, and tracks in one box.
 */
export function searchCommandPaletteItems(params: {
  query: string;
  actions: CommandAction[];
  tracks?: Track[];
  playlists?: CommandPalettePlaylist[];
  eqPresets?: CommandPaletteEqPreset[];
  recentIds?: Set<string>;
  includeCatalogFallback?: boolean;
}): CommandPaletteResultItem[] {
  const {
    query,
    actions,
    tracks = [],
    playlists = [],
    eqPresets = [],
    recentIds = new Set<string>(),
    includeCatalogFallback = false,
  } = params;

  const parsed = parseCommandPaletteQuery(query);
  const trimmed = parsed.cleanQuery;
  const items: CommandPaletteResultItem[] = [];

  // 1. Actions & Settings
  if (parsed.mode !== 'tracks') {
    const baseActions =
      parsed.mode === 'settings'
        ? actions.filter((a) => a.category === 'Pengaturan' || a.category === 'Pemutar & Audio')
        : actions;
    const matchedActions = !trimmed
      ? [...baseActions].sort(
          (a, b) => (recentIds.has(b.id) ? 1 : 0) - (recentIds.has(a.id) ? 1 : 0)
        )
      : baseActions
          .map((action) => ({
            action,
            score: scoreFuzzyCommandMatch(
              trimmed,
              [action.label, action.subtitle, action.category, action.shortcut || ''],
              recentIds.has(action.id)
            ),
          }))
          .filter((entry) => entry.score > 0)
          .sort((a, b) => b.score - a.score)
          .map((entry) => entry.action);

    for (const action of matchedActions) {
      items.push({ kind: 'action', key: action.id, action });
    }
  }

  // 2. EQ Presets (matched when query is non-empty or in settings/all mode)
  if (trimmed && parsed.mode !== 'tracks' && eqPresets.length > 0) {
    const matchedEq = eqPresets
      .map((preset) => ({
        preset,
        score: scoreFuzzyCommandMatch(trimmed, [
          preset.label,
          preset.subtitle || '',
          'equalizer eq preset audio',
        ]),
      }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);

    for (const entry of matchedEq) {
      items.push({ kind: 'eq-preset', key: `eq-${entry.preset.id}`, preset: entry.preset });
    }
  }

  // 3. Playlists
  if (trimmed && parsed.mode !== 'commands' && parsed.mode !== 'settings' && playlists.length > 0) {
    const matchedPlaylists = playlists
      .map((playlist) => ({
        playlist,
        score: scoreFuzzyCommandMatch(trimmed, [playlist.name, 'playlist daftar putar']),
      }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);

    for (const entry of matchedPlaylists) {
      items.push({ kind: 'playlist', key: `playlist-${entry.playlist.id}`, playlist: entry.playlist });
    }
  }

  // 4. Tracks
  if (trimmed && parsed.mode !== 'commands' && parsed.mode !== 'settings' && tracks.length > 0) {
    const seen = new Set<string>();
    const scored: Array<{ track: Track; score: number }> = [];
    for (const tr of tracks) {
      if (seen.has(tr.id)) continue;
      const sc = scoreFuzzyCommandMatch(trimmed, [tr.title, tr.artist, tr.album || '']);
      if (sc > 0) {
        seen.add(tr.id);
        scored.push({ track: tr, score: sc });
      }
    }
    for (const entry of scored.sort((a, b) => b.score - a.score).slice(0, 6)) {
      items.push({ kind: 'track', key: `track-${entry.track.id}`, track: entry.track });
    }
  }

  // 5. Global catalog search fallback
  if (includeCatalogFallback && trimmed.length >= 2) {
    items.push({ kind: 'catalog-search', key: 'catalog-search', searchTerm: trimmed });
  }

  return items;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  actions: CommandAction[];
  searchableTracks?: Track[];
  searchablePlaylists?: CommandPalettePlaylist[];
  eqPresets?: CommandPaletteEqPreset[];
  onPlayTrack?: (track: Track) => void;
  onSelectPlaylist?: (playlistId: string) => void;
  onApplyEqPreset?: (presetId: string) => void;
  onSearchCatalog?: (query: string) => void;
}

/**
 * ReFourX Global Command Palette (Ctrl+K / Cmd+K) — Power-User Hub.
 * Searches tracks, playlists, EQ presets, settings, and quick actions in one box.
 */
export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  actions,
  searchableTracks = [],
  searchablePlaylists = [],
  eqPresets = [],
  onPlayTrack,
  onSelectPlaylist,
  onApplyEqPreset,
  onSearchCatalog,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const recentIds = useMemo(() => new Set(loadRecentCommandIds()), [open]);

  const combinedItems = useMemo(
    () =>
      searchCommandPaletteItems({
        query,
        actions,
        tracks: onPlayTrack ? searchableTracks : [],
        playlists: onSelectPlaylist ? searchablePlaylists : [],
        eqPresets: onApplyEqPreset ? eqPresets : [],
        recentIds,
        includeCatalogFallback: Boolean(onSearchCatalog),
      }),
    [
      actions,
      eqPresets,
      onApplyEqPreset,
      onPlayTrack,
      onSearchCatalog,
      onSelectPlaylist,
      query,
      recentIds,
      searchablePlaylists,
      searchableTracks,
    ]
  );

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, open]);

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
        } else if (item.kind === 'playlist') {
          onSelectPlaylist?.(item.playlist.id);
        } else if (item.kind === 'eq-preset') {
          onApplyEqPreset?.(item.preset.id);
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
  }, [
    combinedItems,
    onApplyEqPreset,
    onClose,
    onPlayTrack,
    onSearchCatalog,
    onSelectPlaylist,
    open,
    selectedIndex,
  ]);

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
            placeholder="Cari lagu, playlist, preset EQ, > perintah, atau # pengaturan..."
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
              Tidak ada fitur, playlist, EQ, atau lagu yang cocok dengan "{query}".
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

              if (item.kind === 'eq-preset') {
                const { preset } = item;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => {
                      onClose();
                      onApplyEqPreset?.(preset.id);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-left transition-colors cursor-pointer group ${
                      active ? 'bg-white/[0.08]' : 'hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="w-9 h-9 rounded-xl bg-amber-400/15 text-amber-300 flex items-center justify-center shrink-0">
                      <Sliders className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-white truncate">EQ: {preset.label}</p>
                      <p className="text-[11px] text-white/50 truncate">
                        {preset.subtitle || 'Terapkan profil Equalizer sekarang'}
                      </p>
                    </div>
                    <span className="text-[10px] font-mono text-amber-300 shrink-0">EQ</span>
                  </button>
                );
              }

              if (item.kind === 'playlist') {
                const { playlist } = item;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => {
                      onClose();
                      onSelectPlaylist?.(playlist.id);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-left transition-colors cursor-pointer group ${
                      active ? 'bg-white/[0.08]' : 'hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="w-9 h-9 rounded-xl bg-sky-400/15 text-sky-300 flex items-center justify-center shrink-0">
                      <ListMusic className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-white truncate">{playlist.name}</p>
                      <p className="text-[11px] text-white/50 truncate">
                        Buka playlist{typeof playlist.trackCount === 'number' ? ` · ${playlist.trackCount} lagu` : ''}
                      </p>
                    </div>
                    <span className="text-[10px] font-mono text-sky-300 shrink-0">PLAYLIST</span>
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
