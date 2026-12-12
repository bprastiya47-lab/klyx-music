import React, { useMemo, useState } from 'react';
import { Play, Plus, Sliders, Sparkles, Trash2, X } from 'lucide-react';
import type { CustomPlaylist, Track } from '../../types/music';
import {
  buildPlayHistoryMetricMap,
  deleteCustomSmartPlaylist,
  evaluateSmartPlaylist,
  getAllSmartPlaylists,
  saveCustomSmartPlaylist,
  summarizeSmartPlaylistRules,
  type SmartPlaylistDefinition,
  type SmartPlaylistRules,
} from '../../services/smartPlaylists';
import { loadWrappedEvents } from '../../services/wrappedStore';
import { triggerHaptic } from '../../utils/appPreferences';

export interface SmartDynamicPlaylistsSectionProps {
  playlists: readonly CustomPlaylist[];
  offlineIds: ReadonlySet<string>;
  onPlayTrack: (track: Track, contextList?: Track[]) => void;
}

export const SmartDynamicPlaylistsSection: React.FC<SmartDynamicPlaylistsSectionProps> = ({
  playlists,
  offlineIds,
  onPlayTrack,
}) => {
  const [definitions, setDefinitions] = useState<SmartPlaylistDefinition[]>(() =>
    getAllSmartPlaylists()
  );
  const [builderOpen, setBuilderOpen] = useState(false);

  // Custom rule builder form state
  const [ruleName, setRuleName] = useState('');
  const [unplayedDays, setUnplayedDays] = useState('');
  const [yearMin, setYearMin] = useState('');
  const [yearMax, setYearMax] = useState('');
  const [genresText, setGenresText] = useState('');
  const [excludeArtistsText, setExcludeArtistsText] = useState('');
  const [minMin, setMinMin] = useState('');
  const [maxMin, setMaxMin] = useState('');
  const [offlineOnly, setOfflineOnly] = useState(false);
  const [instrumentalOnly, setInstrumentalOnly] = useState(false);

  const libraryPool = useMemo(() => {
    const map = new Map<string, Track>();
    for (const pl of playlists) {
      for (const tr of pl.tracks) {
        if (tr?.id && !map.has(tr.id)) {
          map.set(tr.id, tr);
        }
      }
    }
    return Array.from(map.values());
  }, [playlists]);

  const likedIds = useMemo(() => {
    const liked = playlists.find((p) => p.isSystemLiked);
    return new Set<string>((liked?.tracks || []).map((t) => t.id));
  }, [playlists]);

  const historyMap = useMemo(() => {
    return buildPlayHistoryMetricMap(loadWrappedEvents());
  }, [playlists.length]);

  const evaluated = useMemo(() => {
    return definitions.map((def) => ({
      definition: def,
      tracks: evaluateSmartPlaylist(def, {
        libraryTracks: libraryPool,
        playHistory: historyMap,
        offlineIds,
        likedIds,
      }),
    }));
  }, [definitions, libraryPool, historyMap, offlineIds, likedIds]);

  const handleSaveCustomRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleName.trim()) return;
    const rules: SmartPlaylistRules = {
      ...(unplayedDays ? { unplayedDaysMin: Math.max(1, Number(unplayedDays)) } : {}),
      ...(yearMin ? { releaseYearMin: Number(yearMin) } : {}),
      ...(yearMax ? { releaseYearMax: Number(yearMax) } : {}),
      ...(genresText.trim()
        ? {
            includeGenresOrMoods: genresText
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
          }
        : {}),
      ...(excludeArtistsText.trim()
        ? {
            excludeArtists: excludeArtistsText
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
          }
        : {}),
      ...(minMin ? { minDurationSec: Math.max(0, Number(minMin) * 60) } : {}),
      ...(maxMin ? { maxDurationSec: Math.max(30, Number(maxMin) * 60) } : {}),
      offlineOnly,
      instrumentalOnly,
      sortBy: 'recently-played',
      limit: 50,
    };

    saveCustomSmartPlaylist({
      name: ruleName.trim(),
      description: summarizeSmartPlaylistRules(rules),
      accentColor: '#C4F135',
      rules,
    });
    setDefinitions(getAllSmartPlaylists());
    setRuleName('');
    setUnplayedDays('');
    setYearMin('');
    setYearMax('');
    setGenresText('');
    setExcludeArtistsText('');
    setMinMin('');
    setMaxMin('');
    setOfflineOnly(false);
    setInstrumentalOnly(false);
    setBuilderOpen(false);
  };

  return (
    <section aria-label="Smart Dynamic Playlists" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#C4F135]" />
          <div>
            <h2 className="font-display text-base font-bold text-white leading-tight">
              Smart Dynamic Playlists
            </h2>
            <p className="text-[11px] text-white/55">
              Dievaluasi otomatis dari pustaka, riwayat putar &amp; koleksi offline
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            triggerHaptic(6);
            setBuilderOpen((prev) => !prev);
          }}
          className="h-8 px-3 rounded-full bg-[#141716] border border-[#C4F135]/40 hover:border-[#C4F135] text-[11.5px] font-semibold text-[#C4F135] inline-flex items-center gap-1.5 cursor-pointer"
        >
          {builderOpen ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          <span>{builderOpen ? 'Tutup Pembuat' : 'Aturan Kustom'}</span>
        </button>
      </div>

      {builderOpen && (
        <form
          onSubmit={handleSaveCustomRule}
          className="rounded-2xl bg-[#121614] border border-[#C4F135]/25 p-4 space-y-3"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Sliders className="w-3.5 h-3.5 text-[#C4F135]" />
            <span>Buat Smart Playlist Berbasis Aturan</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            <input
              type="text"
              required
              placeholder="Nama playlist (mis. Indie 2020-an)"
              value={ruleName}
              onChange={(e) => setRuleName(e.target.value)}
              className="h-9 px-3 rounded-xl bg-[#0B0F0C] border border-white/12 text-xs text-white placeholder:text-white/35"
            />
            <input
              type="text"
              placeholder="Genre / mood (pisahkan koma: pop, lofi)"
              value={genresText}
              onChange={(e) => setGenresText(e.target.value)}
              className="h-9 px-3 rounded-xl bg-[#0B0F0C] border border-white/12 text-xs text-white placeholder:text-white/35"
            />
            <input
              type="text"
              placeholder="Kecualikan artis (pisahkan koma)"
              value={excludeArtistsText}
              onChange={(e) => setExcludeArtistsText(e.target.value)}
              className="h-9 px-3 rounded-xl bg-[#0B0F0C] border border-white/12 text-xs text-white placeholder:text-white/35"
            />
            <input
              type="number"
              min={1}
              max={365}
              placeholder="Belum diputar > N hari (mis. 30)"
              value={unplayedDays}
              onChange={(e) => setUnplayedDays(e.target.value)}
              className="h-9 px-3 rounded-xl bg-[#0B0F0C] border border-white/12 text-xs text-white placeholder:text-white/35"
            />
            <div className="flex gap-2">
              <input
                type="number"
                min={1950}
                max={2035}
                placeholder="Tahun min"
                value={yearMin}
                onChange={(e) => setYearMin(e.target.value)}
                className="w-1/2 h-9 px-3 rounded-xl bg-[#0B0F0C] border border-white/12 text-xs text-white placeholder:text-white/35"
              />
              <input
                type="number"
                min={1950}
                max={2035}
                placeholder="Tahun maks"
                value={yearMax}
                onChange={(e) => setYearMax(e.target.value)}
                className="w-1/2 h-9 px-3 rounded-xl bg-[#0B0F0C] border border-white/12 text-xs text-white placeholder:text-white/35"
              />
            </div>
            <div className="flex gap-2">
              <input
                type="number"
                min={0}
                max={60}
                placeholder="Durasi min (mnt)"
                value={minMin}
                onChange={(e) => setMinMin(e.target.value)}
                className="w-1/2 h-9 px-3 rounded-xl bg-[#0B0F0C] border border-white/12 text-xs text-white placeholder:text-white/35"
              />
              <input
                type="number"
                min={1}
                max={120}
                placeholder="Durasi maks (mnt)"
                value={maxMin}
                onChange={(e) => setMaxMin(e.target.value)}
                className="w-1/2 h-9 px-3 rounded-xl bg-[#0B0F0C] border border-white/12 text-xs text-white placeholder:text-white/35"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-4 text-xs text-white/80">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={offlineOnly}
                  onChange={(e) => setOfflineOnly(e.target.checked)}
                  className="accent-[#C4F135]"
                />
                <span>Hanya tersedia offline</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={instrumentalOnly}
                  onChange={(e) => setInstrumentalOnly(e.target.checked)}
                  className="accent-[#C4F135]"
                />
                <span>Fokus tanpa vokal / instrumental</span>
              </label>
            </div>
            <button
              type="submit"
              className="h-9 px-4 rounded-full bg-[#C4F135] text-[#0B0D0C] text-xs font-bold cursor-pointer"
            >
              Simpan Smart Playlist
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {evaluated.map(({ definition, tracks }) => (
          <div
            key={definition.id}
            className="rounded-2xl bg-[#141414] border border-white/[0.07] hover:border-white/20 p-3.5 flex flex-col justify-between gap-3 transition-colors"
          >
            <div className="space-y-1">
              <div className="flex items-start justify-between gap-2">
                <span
                  className="inline-block w-2 h-2 rounded-full mt-1.5 shrink-0"
                  style={{ backgroundColor: definition.accentColor }}
                />
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-bold text-white truncate">{definition.name}</h3>
                  <p className="text-[11px] text-white/55 line-clamp-2 mt-0.5">
                    {definition.description}
                  </p>
                </div>
                {!definition.isPreset && (
                  <button
                    type="button"
                    aria-label={`Hapus ${definition.name}`}
                    onClick={() => {
                      deleteCustomSmartPlaylist(definition.id);
                      setDefinitions(getAllSmartPlaylists());
                    }}
                    className="p-1 text-white/40 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <p className="text-[10px] font-mono text-white/45 truncate pt-1">
                {summarizeSmartPlaylistRules(definition.rules)}
              </p>
            </div>

            <div className="flex items-center justify-between pt-1 border-t border-white/[0.06]">
              <span className="font-mono text-[11px] text-white/65">{tracks.length} lagu</span>
              <button
                type="button"
                disabled={tracks.length === 0}
                onClick={() => {
                  if (tracks[0]) {
                    triggerHaptic(8);
                    onPlayTrack(tracks[0], tracks);
                  }
                }}
                className="h-8 px-3 rounded-full bg-[#C4F135]/15 hover:bg-[#C4F135] text-[#C4F135] hover:text-[#0B0D0C] text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-35 transition-colors cursor-pointer"
              >
                <Play className="w-3 h-3 fill-current" />
                <span>Putar</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
