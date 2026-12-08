import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  CloudRain,
  Play,
  Radio,
  Sun,
  Trash2,
  Wifi,
} from 'lucide-react';
import type { SearchFilterMode, Track } from '../../../types/music';
import {
  buildInfiniteAcousticSeedRadio,
  deleteSongMemoryPin,
  getSongMemoryPin,
  loadPredictiveWifiCacheEnabled,
  MOOD_WEATHER_GREETINGS,
  orchestrateOptInPredictiveWifiCache,
  resolveActiveMoodWeatherGreeting,
  savePredictiveWifiCacheEnabled,
  saveSongMemoryPin,
  type MoodWeatherPreset,
} from './smartDiscoveryEngine';
import { TrackArtwork } from '../../../components/TrackArtwork';

/**
 * Warm Obsidian Editorial Mood & Weather 1-Tap Strip + Opt-in Predictive Wi-Fi Top-10 Cache
 * (Features 38, 40) — Anti-AI Slop: hairline borders, unboxed metadata, tabular numerals.
 */
export const MoodWeatherGreetingStrip: React.FC<{
  recentTracks: Track[];
  offlineIds: Set<string>;
  onSelectMoodPreset: (query: string, mode: SearchFilterMode) => void;
  onDownloadTrack: (track: Track) => void;
}> = ({ recentTracks, offlineIds, onSelectMoodPreset, onDownloadTrack }) => {
  const recommended = useMemo(() => resolveActiveMoodWeatherGreeting(), []);
  const [activeId, setActiveId] = useState<string>(recommended.id);
  const [wifiOptIn, setWifiOptIn] = useState<boolean>(() => loadPredictiveWifiCacheEnabled());
  const [wifiStatus, setWifiStatus] = useState<string | null>(null);
  const [cachingNow, setCachingNow] = useState(false);

  const handleSelectMood = (preset: MoodWeatherPreset) => {
    setActiveId(preset.id);
    onSelectMoodPreset(preset.query, preset.mode);
  };

  const handleToggleWifiCache = async () => {
    const next = !wifiOptIn;
    setWifiOptIn(savePredictiveWifiCacheEnabled(next));
    if (!next) {
      setWifiStatus('Cache Wi-Fi prediktif dimatikan.');
      return;
    }
    setCachingNow(true);
    try {
      const report = await orchestrateOptInPredictiveWifiCache({
        recentTracks,
        offlineIds,
        forceOptIn: true,
        downloadTrack: async (track) => {
          onDownloadTrack(track);
          return true;
        },
      });
      if (report.started) {
        setWifiStatus(
          report.cachedTrackIds.length > 0
            ? `Mengunduh ${report.cachedTrackIds.length} lagu teratas di Wi-Fi.`
            : `10 lagu teratas sudah siap offline.`
        );
      } else if (report.skippedReason === 'not-wifi') {
        setWifiStatus('Aktif · Menunggu jaringan Wi-Fi tanpa batas kuota.');
      } else {
        setWifiStatus('Aktif · Otomatis menyimpan 10 lagu teratas saat Wi-Fi.');
      }
    } finally {
      setCachingNow(false);
    }
  };

  const activePreset =
    MOOD_WEATHER_GREETINGS.find((p) => p.id === activeId) ?? recommended;

  return (
    <section
      aria-label="Sapaan Mood dan Cuaca"
      className="rounded-2xl border border-white/[0.08] bg-[#111512]/80 backdrop-blur-md px-3.5 py-2.5 flex flex-col gap-2"
    >
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#C4F135]/12 border border-[#C4F135]/25 flex items-center justify-center shrink-0">
            {activePreset.id === 'hujan-sore' ? (
              <CloudRain className="w-4 h-4 text-[#C4F135]" />
            ) : (
              <Sun className="w-4 h-4 text-[#C4F135]" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#A1A8A3]">
              <span className="truncate">{activePreset.weatherLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#C4F135] shrink-0">Kurasi 1-Ketuk</span>
            </div>
            <p className="text-[13px] font-semibold text-[#F4F7F4] truncate leading-tight">
              {activePreset.title}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={cachingNow}
          onClick={() => void handleToggleWifiCache()}
          className={`h-8 px-3 rounded-xl border text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            wifiOptIn
              ? 'bg-[#C4F135] text-[#0B0F0C] border-[#C4F135]'
              : 'bg-white/[0.04] text-[#F4F7F4] border-white/[0.12] hover:border-white/[0.25]'
          }`}
        >
          <Wifi className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">
            {wifiOptIn ? 'Auto-Cache Wi-Fi: Aktif' : 'Auto-Cache Top 10'}
          </span>
          <span className="sm:hidden">{wifiOptIn ? 'Wi-Fi ON' : 'Top 10'}</span>
        </button>
      </div>

      {wifiStatus && (
        <p className="text-[11px] font-mono tabular-nums text-[#A1A8A3]">{wifiStatus}</p>
      )}

      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {MOOD_WEATHER_GREETINGS.map((preset) => {
          const selected = preset.id === activeId;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleSelectMood(preset)}
              className={`h-7 px-2.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                selected
                  ? 'bg-[#1E2620] text-[#C4F135] border-[#C4F135]/50'
                  : 'bg-transparent text-[#A1A8A3] border-white/[0.07] hover:text-[#F4F7F4] hover:border-white/[0.18]'
              }`}
            >
              {preset.title}
            </button>
          );
        })}
      </div>
    </section>
  );
};

/**
 * Infinite Acoustic Seed Radio Panel (Feature 41) for Search / Explore view.
 */
export const AcousticSeedRadioPanel: React.FC<{
  seedTrack: Track | null;
  candidatePool: Track[];
  onPlayRadio: (tracks: Track[]) => void;
}> = ({ seedTrack, candidatePool, onPlayRadio }) => {
  const radio = useMemo(() => {
    if (!seedTrack) return null;
    return buildInfiniteAcousticSeedRadio(seedTrack, candidatePool, 12);
  }, [seedTrack, candidatePool]);

  if (!seedTrack || !radio) return null;

  return (
    <section
      aria-label="Infinite Acoustic Seed Radio"
      className="border border-white/[0.09] bg-[#151B16] rounded-xl p-5 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-xs text-[#A1A8A3]">
            <Radio className="w-3.5 h-3.5 text-[#C4F135]" />
            <span>Infinite Acoustic Seed Radio</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-[#F4F7F4]">
              {radio.seedSignature.bpm} BPM
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-[#C4F135]">
              {radio.seedSignature.camelotCode} ({radio.seedSignature.musicalKey})
            </span>
          </div>
          <h3 className="font-display text-lg font-semibold text-[#F4F7F4] truncate">
            Benih Harmoni: {seedTrack.title}
          </h3>
        </div>
        <button
          type="button"
          disabled={radio.tracks.length === 0}
          onClick={() => onPlayRadio([seedTrack, ...radio.tracks])}
          className="min-h-[44px] px-4 py-2 rounded-lg bg-[#C4F135] hover:bg-[#D4FA5E] disabled:opacity-40 text-[#0B0F0C] text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          <span>Putar Radio Harmonis ({radio.tracks.length})</span>
        </button>
      </div>

      {radio.matches.length === 0 ? (
        <p className="text-xs text-[#A1A8A3]">
          Putar atau cari lebih banyak lagu untuk membangun antrean radio akustik otomatis.
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2">
          {radio.matches.slice(0, 6).map((m) => (
            <button
              key={m.track.id}
              type="button"
              onClick={() => onPlayRadio([m.track, ...radio.tracks.filter((t) => t.id !== m.track.id)])}
              className="min-h-[48px] py-2 border-b border-white/[0.06] flex items-center justify-between gap-3 text-left hover:bg-white/[0.03] px-2 rounded-md transition-colors cursor-pointer"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#F4F7F4] truncate">{m.track.title}</p>
                <p className="text-xs text-[#A1A8A3] truncate">
                  {m.track.artist} · {m.reasonLabel}
                </p>
              </div>
              <span className="font-mono tabular-nums text-xs text-[#C4F135] shrink-0">
                {m.compatibilityScore}%
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
};

/**
 * Editorial Song Memory Pin Bar (Feature 42) — lets users attach a personal memory note
 * directly to their current track and syncs with Cloud Sync v9.
 */
export const SongMemoryPinInlineBar: React.FC<{
  track: Track | null;
}> = ({ track }) => {
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState('');
  const [savedPin, setSavedPin] = useState<string | null>(null);

  useEffect(() => {
    if (!track?.id) {
      setSavedPin(null);
      setNote('');
      setEditing(false);
      return;
    }
    const existing = getSongMemoryPin(track.id);
    setSavedPin(existing?.note ?? null);
    setNote(existing?.note ?? '');
    setEditing(false);
  }, [track?.id]);

  if (!track) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const res = saveSongMemoryPin(track.id, note);
    if (res) {
      setSavedPin(res.note);
      setEditing(false);
    }
  };

  const handleDelete = () => {
    deleteSongMemoryPin(track.id);
    setSavedPin(null);
    setNote('');
    setEditing(false);
  };

  return (
    <div className="border border-white/[0.08] bg-[#111512]/80 backdrop-blur-md rounded-2xl px-3 py-2 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="relative w-8 h-8 rounded-lg overflow-hidden bg-[#090909] border border-white/[0.1] shrink-0">
            <TrackArtwork track={track} extraDataSaver={false} size="sm" className="w-full h-full object-cover" />
            <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-[#0B0F0C] flex items-center justify-center">
              <Bookmark className="w-2.5 h-2.5 text-[#C4F135]" />
            </span>
          </div>
          <div className="min-w-0">
            <p className="text-[10.5px] text-[#A1A8A3] truncate leading-tight">
              Kenangan Lagu · <span className="text-white/80 font-medium">{track.title}</span>
            </p>
            {savedPin && !editing ? (
              <p className="text-xs font-medium text-[#F4F7F4] truncate leading-tight mt-0.5">{savedPin}</p>
            ) : (
              <p className="text-[11px] text-white/45 truncate leading-tight mt-0.5">
                Simpan catatan momen pribadi untuk lagu ini
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="h-8 px-2.5 rounded-lg border border-white/[0.12] bg-white/[0.04] text-[11px] font-semibold text-[#F4F7F4] hover:border-[#C4F135]/60 cursor-pointer whitespace-nowrap"
          >
            {editing ? 'Batal' : savedPin ? 'Ubah' : 'Sematkan'}
          </button>
          {savedPin && !editing && (
            <button
              type="button"
              onClick={handleDelete}
              aria-label="Hapus Song Memory Pin"
              className="h-8 w-8 rounded-lg border border-white/[0.1] flex items-center justify-center text-[#A1A8A3] hover:text-rose-400 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {editing && (
        <form onSubmit={handleSave} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={240}
            placeholder="Tulis kenangan pribadi untuk lagu ini..."
            className="flex-1 h-9 px-3 rounded-lg bg-[#0B0F0C] border border-white/[0.12] text-xs text-[#F4F7F4] placeholder:text-[#717A74] focus:outline-none focus:border-[#C4F135]"
          />
          <button
            type="submit"
            disabled={!note.trim()}
            className="h-9 px-3.5 rounded-lg bg-[#C4F135] disabled:opacity-40 text-[#0B0F0C] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            Simpan Pin
          </button>
        </form>
      )}
    </div>
  );
};
