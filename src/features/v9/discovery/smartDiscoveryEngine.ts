/**
 * KLYX v9 Smart Discovery, Acoustic Radio, Predictive Wi-Fi Cache, Song Memory Pins
 * & 100% Spotify Sync Engine (Features 38–42).
 */

import type { SearchFilterMode, Track } from '../../../types/music';
import { analyzeTrackPsychology } from '../../../utils/musicPsychology';
import {
  isWifiOrUnmeteredConnection,
  type PredictiveCacheResult,
} from '../../../services/offlineCache';
import {
  fetchSpotifyPlaylistItems,
  resyncSpotifyPlaylist,
  type FetchLike,
  type SpotifyResyncDiffResult,
} from '../../../services/importers/spotifyApi';
import { readSafeStorage, writeSafeStorage } from '../core/safeStorage';

// =============================================================================
// FEATURE 40A — 1-TAP MOOD & WEATHER GREETINGS
// =============================================================================

export interface MoodWeatherPreset {
  id: string;
  title: string;
  weatherLabel: string;
  subtitle: string;
  query: string;
  mode: SearchFilterMode;
  targetHours: [number, number]; // inclusive start..end (wraps if start > end)
}

export const MOOD_WEATHER_GREETINGS: readonly MoodWeatherPreset[] = [
  {
    id: 'pagi-cerah',
    title: 'Pagi Cerah',
    weatherLabel: 'Cerah · 26°C',
    subtitle: 'Ritme akustik & pop hangat untuk memulai hari',
    query: 'morning acoustic pop indie sunny chill',
    mode: 'acoustic',
    targetHours: [5, 10],
  },
  {
    id: 'fokus-siang',
    title: 'Fokus Produktif',
    weatherLabel: 'Terang · Studio',
    subtitle: 'Instrumental bersih tanpa distraksi vokal',
    query: 'lofi focus instrumental ambient study beats',
    mode: 'instrumental',
    targetHours: [11, 14],
  },
  {
    id: 'hujan-sore',
    title: 'Hujan Sore',
    weatherLabel: 'Gerimis · 22°C',
    subtitle: 'Pop melankolis & R&B lembut teman kopi sore',
    query: 'lagu hujan sore pop indonesia santai rnb',
    mode: 'all',
    targetHours: [15, 18],
  },
  {
    id: 'senja-perjalanan',
    title: 'Perjalanan Senja',
    weatherLabel: 'Berawan · Kota',
    subtitle: 'Synthwave & pop berkendara menuju malam',
    query: 'night drive road trip synthwave pop hits',
    mode: 'all',
    targetHours: [19, 21],
  },
  {
    id: 'tengah-malam',
    title: 'Larut Malam',
    weatherLabel: 'Hening · 20°C',
    subtitle: 'Balada tenang dengan kenyamanan audio malam',
    query: 'late night calm ballad chill pop slow',
    mode: 'all',
    targetHours: [22, 4],
  },
  {
    id: 'energi-gerak',
    title: 'Pacu Adrenalin',
    weatherLabel: 'Aktif · 128+ BPM',
    subtitle: 'Electronic, hip-hop & remix bertenaga tinggi',
    query: 'workout high energy electronic remix hits',
    mode: 'remix',
    targetHours: [6, 20],
  },
];

export function resolveActiveMoodWeatherGreeting(
  hour = new Date().getHours()
): MoodWeatherPreset {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  for (const preset of MOOD_WEATHER_GREETINGS) {
    const [start, end] = preset.targetHours;
    if (start <= end) {
      if (h >= start && h <= end) return preset;
    } else if (h >= start || h <= end) {
      return preset;
    }
  }
  return MOOD_WEATHER_GREETINGS[0];
}

// =============================================================================
// FEATURE 40B — OPT-IN PREDICTIVE WI-FI OFFLINE CACHE (TOP 10 TRACKS)
// =============================================================================

const PREDICTIVE_WIFI_OPTIN_KEY = 'klyx_predictive_wifi_cache_optin_v9';

export function loadPredictiveWifiCacheEnabled(): boolean {
  return readSafeStorage(PREDICTIVE_WIFI_OPTIN_KEY) === 'true';
}

export function savePredictiveWifiCacheEnabled(enabled: boolean): boolean {
  writeSafeStorage(PREDICTIVE_WIFI_OPTIN_KEY, enabled ? 'true' : 'false');
  return enabled;
}

export interface OptInPredictiveWifiCacheReport extends Omit<PredictiveCacheResult, 'skippedReason'> {
  optInEnabled: boolean;
  skippedReason?: PredictiveCacheResult['skippedReason'] | 'disabled';
}

export async function orchestrateOptInPredictiveWifiCache(options: {
  recentTracks: readonly Track[];
  offlineIds: ReadonlySet<string>;
  downloadTrack: (track: Track) => Promise<boolean>;
  maxTracks?: number;
  forceOptIn?: boolean;
  networkOverride?: {
    onLine: boolean;
    connection?: { type?: string; effectiveType?: string; saveData?: boolean };
  };
}): Promise<OptInPredictiveWifiCacheReport> {
  const optInEnabled = options.forceOptIn ?? loadPredictiveWifiCacheEnabled();
  if (!optInEnabled) {
    return {
      optInEnabled: false,
      started: false,
      skippedReason: 'disabled',
      evaluatedCount: 0,
      cachedTrackIds: [],
      alreadyCachedIds: [],
      failedTrackIds: [],
    };
  }

  if (!isWifiOrUnmeteredConnection(options.networkOverride)) {
    return {
      optInEnabled: true,
      started: false,
      skippedReason: 'not-wifi',
      evaluatedCount: Math.min(10, options.recentTracks.length),
      cachedTrackIds: [],
      alreadyCachedIds: [],
      failedTrackIds: [],
    };
  }

  const maxLimit = Math.max(1, Math.min(10, options.maxTracks ?? 10));
  const candidates = options.recentTracks.slice(0, maxLimit);
  const cachedTrackIds: string[] = [];
  const alreadyCachedIds: string[] = [];
  const failedTrackIds: string[] = [];

  for (const track of candidates) {
    if (options.offlineIds.has(track.id)) {
      alreadyCachedIds.push(track.id);
      continue;
    }
    try {
      const ok = await options.downloadTrack(track);
      if (ok) cachedTrackIds.push(track.id);
      else failedTrackIds.push(track.id);
    } catch {
      failedTrackIds.push(track.id);
    }
  }

  return {
    optInEnabled: true,
    started: candidates.length > 0,
    evaluatedCount: candidates.length,
    cachedTrackIds,
    alreadyCachedIds,
    failedTrackIds,
  };
}

// =============================================================================
// FEATURE 41 — INFINITE ACOUSTIC SEED RADIO (BPM & CAMELOT MUSICAL KEY)
// =============================================================================

const CAMELOT_WHEEL: ReadonlyArray<{ keyLabel: string; camelot: string; number: number; letter: 'A' | 'B' }> = [
  { keyLabel: 'A Minor', camelot: '8A', number: 8, letter: 'A' },
  { keyLabel: 'C Major', camelot: '8B', number: 8, letter: 'B' },
  { keyLabel: 'E Minor', camelot: '9A', number: 9, letter: 'A' },
  { keyLabel: 'G Major', camelot: '9B', number: 9, letter: 'B' },
  { keyLabel: 'B Minor', camelot: '10A', number: 10, letter: 'A' },
  { keyLabel: 'D Major', camelot: '10B', number: 10, letter: 'B' },
  { keyLabel: 'F# Minor', camelot: '11A', number: 11, letter: 'A' },
  { keyLabel: 'A Major', camelot: '11B', number: 11, letter: 'B' },
  { keyLabel: 'C# Minor', camelot: '12A', number: 12, letter: 'A' },
  { keyLabel: 'E Major', camelot: '12B', number: 12, letter: 'B' },
  { keyLabel: 'Ab Minor', camelot: '1A', number: 1, letter: 'A' },
  { keyLabel: 'B Major', camelot: '1B', number: 1, letter: 'B' },
  { keyLabel: 'Eb Minor', camelot: '2A', number: 2, letter: 'A' },
  { keyLabel: 'F# Major', camelot: '2B', number: 2, letter: 'B' },
  { keyLabel: 'Bb Minor', camelot: '3A', number: 3, letter: 'A' },
  { keyLabel: 'Db Major', camelot: '3B', number: 3, letter: 'B' },
  { keyLabel: 'F Minor', camelot: '4A', number: 4, letter: 'A' },
  { keyLabel: 'Ab Major', camelot: '4B', number: 4, letter: 'B' },
  { keyLabel: 'C Minor', camelot: '5A', number: 5, letter: 'A' },
  { keyLabel: 'Eb Major', camelot: '5B', number: 5, letter: 'B' },
  { keyLabel: 'G Minor', camelot: '6A', number: 6, letter: 'A' },
  { keyLabel: 'Bb Major', camelot: '6B', number: 6, letter: 'B' },
  { keyLabel: 'D Minor', camelot: '7A', number: 7, letter: 'A' },
  { keyLabel: 'F Major', camelot: '7B', number: 7, letter: 'B' },
];

export interface AcousticSignature {
  bpm: number;
  musicalKey: string;
  camelotCode: string;
  energy: number; // 0..1
  moodLabel: string;
}

export interface AcousticRadioMatch {
  track: Track;
  signature: AcousticSignature;
  compatibilityScore: number; // 0..100
  bpmDelta: number;
  harmonicMatch: boolean;
  reasonLabel: string;
}

function stableHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function extractTrackAcousticSignature(track: Track): AcousticSignature {
  const psych = analyzeTrackPsychology(track);
  const hash = stableHash(`${track.title}|${track.artist}|${track.genre || ''}`);
  const keySlot = CAMELOT_WHEEL[hash % CAMELOT_WHEEL.length];
  const bpm = Math.max(66, Math.min(176, Math.round(psych.estimatedBpm || 96 + (hash % 44))));
  const energyNorm = Math.max(0.15, Math.min(1, Number(((psych.arousal + 1) / 2).toFixed(2))));
  return {
    bpm,
    musicalKey: keySlot.keyLabel,
    camelotCode: keySlot.camelot,
    energy: energyNorm,
    moodLabel: psych.moodDescriptor || psych.quadrantLabel || 'Editorial',
  };
}

export function areCamelotKeysCompatible(codeA: string, codeB: string): boolean {
  const parse = (code: string) => {
    const m = /^(\d{1,2})([AB])$/i.exec(code.trim());
    if (!m) return null;
    return { num: Number(m[1]), letter: m[2].toUpperCase() };
  };
  const a = parse(codeA);
  const b = parse(codeB);
  if (!a || !b) return false;
  if (a.num === b.num) return true; // Exact key or relative major/minor
  if (a.letter === b.letter) {
    const diff = Math.abs(a.num - b.num);
    return diff === 1 || diff === 11; // Adjacent +/-1 on Camelot wheel
  }
  return false;
}

/**
 * Generates an Infinite Acoustic Seed Radio queue ranked by BPM proximity,
 * Camelot harmonic key compatibility, and energy continuity.
 */
export function buildInfiniteAcousticSeedRadio(
  seedTrack: Track,
  candidatePool: readonly Track[],
  limit = 20
): {
  seedSignature: AcousticSignature;
  matches: AcousticRadioMatch[];
  tracks: Track[];
} {
  const seedSig = extractTrackAcousticSignature(seedTrack);
  const seen = new Set<string>([seedTrack.id]);
  const matches: AcousticRadioMatch[] = [];

  for (const cand of candidatePool) {
    if (!cand?.id || seen.has(cand.id)) continue;
    seen.add(cand.id);
    const sig = extractTrackAcousticSignature(cand);
    const bpmDelta = Math.abs(sig.bpm - seedSig.bpm);
    const harmonicMatch = areCamelotKeysCompatible(seedSig.camelotCode, sig.camelotCode);
    const energyDelta = Math.abs(sig.energy - seedSig.energy);

    // Weighted acoustic score (0..100)
    const bpmScore = Math.max(0, 50 - bpmDelta * 1.6);
    const keyScore = harmonicMatch ? 32 : 8;
    const energyScore = Math.max(0, 18 - energyDelta * 28);
    const compatibilityScore = Math.max(
      12,
      Math.min(100, Math.round(bpmScore + keyScore + energyScore))
    );

    const reasonLabel = harmonicMatch
      ? `${sig.bpm} BPM · Harmoni ${sig.camelotCode} (${sig.musicalKey})`
      : `${sig.bpm} BPM · ${sig.musicalKey}`;

    matches.push({
      track: cand,
      signature: sig,
      compatibilityScore,
      bpmDelta,
      harmonicMatch,
      reasonLabel,
    });
  }

  matches.sort((a, b) => b.compatibilityScore - a.compatibilityScore || a.bpmDelta - b.bpmDelta);
  const sliced = matches.slice(0, Math.max(1, limit));
  return {
    seedSignature: seedSig,
    matches: sliced,
    tracks: sliced.map((m) => m.track),
  };
}

// =============================================================================
// SPRINT 5B — YOUTUBE MUSIC-STYLE RADIO TUNER (FAMILIAR <-> DISCOVERY + ENERGY)
// =============================================================================

export interface RadioTunerConfig {
  /** 0 = 100% Eksplorasi Baru (Discovery), 50 = Seimbang, 100 = 100% Lagu Familiar */
  familiarityRatio: number;
  /** 0 = Sangat Tenang/Santai, 50 = Sedang, 100 = Energi Tinggi / Upbeat */
  energyLevel: number;
  /** Optional anchor track for harmonic & mood affinity */
  seedTrack?: Track | null;
  /** Target queue length (default 18) */
  limit?: number;
}

export interface TunedRadioResult {
  tracks: Track[];
  familiarCount: number;
  discoveryCount: number;
  avgEnergy: number; // 0..100
  summaryLabel: string;
}

/**
 * Builds an instant smart radio queue tuned by the user's Familiarity vs Discovery slider
 * and Energy Level slider while honoring Taste Profile exclusions.
 */
export function buildTunedRadioQueue(
  config: RadioTunerConfig,
  pools: {
    familiarPool: readonly Track[];
    discoveryPool: readonly Track[];
    excludedFromTasteIds?: ReadonlySet<string>;
  }
): TunedRadioResult {
  const familiarityPct = Math.max(0, Math.min(100, Math.round(config.familiarityRatio)));
  const targetEnergyNorm = Math.max(0, Math.min(1, config.energyLevel / 100));
  const limit = Math.max(4, Math.min(40, Math.round(config.limit ?? 18)));
  const excluded = pools.excludedFromTasteIds ?? new Set<string>();
  const seedSig = config.seedTrack ? extractTrackAcousticSignature(config.seedTrack) : null;

  const scoreCandidate = (track: Track): { track: Track; energy: number; score: number } => {
    const sig = extractTrackAcousticSignature(track);
    const energyDiff = Math.abs(sig.energy - targetEnergyNorm);
    let score = Math.max(0, 100 - energyDiff * 120);
    if (seedSig) {
      if (areCamelotKeysCompatible(seedSig.camelotCode, sig.camelotCode)) {
        score += 18;
      }
      const bpmDelta = Math.abs(sig.bpm - seedSig.bpm);
      score += Math.max(0, 14 - bpmDelta * 0.35);
    }
    return { track, energy: sig.energy, score };
  };

  const familiarIds = new Set<string>();
  const cleanFamiliar = pools.familiarPool
    .filter((t) => {
      if (!t?.id || excluded.has(t.id) || familiarIds.has(t.id)) return false;
      familiarIds.add(t.id);
      return true;
    })
    .map(scoreCandidate)
    .sort((a, b) => b.score - a.score);

  const discoveryIds = new Set<string>();
  const cleanDiscovery = pools.discoveryPool
    .filter((t) => {
      if (!t?.id || excluded.has(t.id) || familiarIds.has(t.id) || discoveryIds.has(t.id)) {
        return false;
      }
      discoveryIds.add(t.id);
      return true;
    })
    .map(scoreCandidate)
    .sort((a, b) => b.score - a.score);

  const desiredFamiliar = Math.round((limit * familiarityPct) / 100);
  const desiredDiscovery = limit - desiredFamiliar;

  const pickedFamiliar = cleanFamiliar.slice(0, desiredFamiliar);
  const pickedDiscovery = cleanDiscovery.slice(0, desiredDiscovery);

  // Backfill if either bucket had fewer tracks than requested
  if (pickedFamiliar.length + pickedDiscovery.length < limit) {
    const remaining = limit - (pickedFamiliar.length + pickedDiscovery.length);
    if (pickedFamiliar.length < desiredFamiliar) {
      pickedDiscovery.push(
        ...cleanDiscovery.slice(pickedDiscovery.length, pickedDiscovery.length + remaining)
      );
    } else {
      pickedFamiliar.push(
        ...cleanFamiliar.slice(pickedFamiliar.length, pickedFamiliar.length + remaining)
      );
    }
  }

  // Interleave familiar & discovery smoothly so the radio feels organic
  const combined: Array<{ track: Track; energy: number; isFamiliar: boolean }> = [];
  let fi = 0;
  let di = 0;
  while (fi < pickedFamiliar.length || di < pickedDiscovery.length) {
    const famShare =
      combined.length === 0 ? familiarityPct / 100 : fi / Math.max(1, combined.length);
    const shouldPickFamiliar =
      fi < pickedFamiliar.length &&
      (di >= pickedDiscovery.length || famShare <= familiarityPct / 100);
    if (shouldPickFamiliar) {
      combined.push({ ...pickedFamiliar[fi++], isFamiliar: true });
    } else if (di < pickedDiscovery.length) {
      combined.push({ ...pickedDiscovery[di++], isFamiliar: false });
    }
  }

  const avgEnergy =
    combined.length > 0
      ? Math.round(
          (combined.reduce((acc, item) => acc + item.energy, 0) / combined.length) * 100
        )
      : Math.round(config.energyLevel);

  const famLabel =
    familiarityPct >= 75
      ? 'Dominan Familiar'
      : familiarityPct <= 25
        ? 'Eksplorasi Baru'
        : 'Campuran Seimbang';
  const energyLabel =
    config.energyLevel >= 70
      ? 'Energi Tinggi'
      : config.energyLevel <= 35
        ? 'Santai & Tenang'
        : 'Ritme Sedang';

  return {
    tracks: combined.map((c) => c.track),
    familiarCount: pickedFamiliar.length,
    discoveryCount: pickedDiscovery.length,
    avgEnergy,
    summaryLabel: `${famLabel} · ${energyLabel}`,
  };
}

// =============================================================================
// FEATURE 42 — SONG MEMORY PINS (SYNCED WITH CLOUD SYNC v9)
// =============================================================================

export interface SongMemoryPinEntry {
  trackId: string;
  note: string;
  moodTag?: string;
  updatedAt: number;
}

const SONG_MEMORY_PINS_KEY = 'takt_song_memory_pins_v1';

export function loadAllSongMemoryPins(): Record<string, SongMemoryPinEntry> {
  const raw = readSafeStorage(SONG_MEMORY_PINS_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, Partial<SongMemoryPinEntry>>;
    const out: Record<string, SongMemoryPinEntry> = {};
    for (const [trackId, val] of Object.entries(parsed || {})) {
      if (val && typeof val.note === 'string' && val.note.trim()) {
        out[trackId] = {
          trackId,
          note: val.note.trim().slice(0, 240),
          moodTag: typeof val.moodTag === 'string' ? val.moodTag.slice(0, 32) : undefined,
          updatedAt: typeof val.updatedAt === 'number' ? val.updatedAt : Date.now(),
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function getSongMemoryPin(trackId: string): SongMemoryPinEntry | null {
  if (!trackId) return null;
  const all = loadAllSongMemoryPins();
  return all[trackId] ?? null;
}

export function saveSongMemoryPin(
  trackId: string,
  note: string,
  moodTag?: string
): SongMemoryPinEntry | null {
  const cleanNote = (note || '').trim().slice(0, 240);
  if (!trackId || !cleanNote) return null;
  const all = loadAllSongMemoryPins();
  const entry: SongMemoryPinEntry = {
    trackId,
    note: cleanNote,
    moodTag: moodTag?.trim().slice(0, 32) || undefined,
    updatedAt: Date.now(),
  };
  all[trackId] = entry;
  writeSafeStorage(SONG_MEMORY_PINS_KEY, JSON.stringify(all));
  return entry;
}

export function deleteSongMemoryPin(trackId: string): void {
  if (!trackId) return;
  const all = loadAllSongMemoryPins();
  if (trackId in all) {
    delete all[trackId];
    writeSafeStorage(SONG_MEMORY_PINS_KEY, JSON.stringify(all));
  }
}

/**
 * Formats Song Memory Pins into the compact schema expected by `cloudSync.ts` v9.
 */
export function exportSongMemoryPinsForCloudSync(): Record<
  string,
  { note: string; moodTag?: string; updatedAt: number }
> {
  const all = loadAllSongMemoryPins();
  const out: Record<string, { note: string; moodTag?: string; updatedAt: number }> = {};
  for (const [id, entry] of Object.entries(all)) {
    out[id] = {
      note: entry.note,
      ...(entry.moodTag ? { moodTag: entry.moodTag } : {}),
      updatedAt: entry.updatedAt,
    };
  }
  return out;
}

export function applyCloudSyncedSongMemoryPins(
  synced: Record<string, { note: string; moodTag?: string; updatedAt: number }> | undefined
): void {
  if (!synced) return;
  const local = loadAllSongMemoryPins();
  for (const [id, remote] of Object.entries(synced)) {
    if (!remote?.note?.trim()) continue;
    const cur = local[id];
    if (!cur || remote.updatedAt >= cur.updatedAt) {
      local[id] = {
        trackId: id,
        note: remote.note.trim().slice(0, 240),
        moodTag: remote.moodTag?.slice(0, 32),
        updatedAt: remote.updatedAt,
      };
    }
  }
  writeSafeStorage(SONG_MEMORY_PINS_KEY, JSON.stringify(local));
}

// =============================================================================
// FEATURE 39 — SPOTIFY 100% FULL-PLAYLIST (>500 TRACKS) SYNC & RE-SYNC WRAPPER
// =============================================================================

export interface SpotifyFullSyncReport {
  ok: boolean;
  playlistName: string;
  totalReported: number;
  fetchedCount: number;
  isrcMatchedCount: number;
  coveragePct: number;
  resyncDiff?: SpotifyResyncDiffResult;
  summaryText: string;
  errorMessage?: string;
}

/**
 * Orchestrates 100% full-playlist pagination (supporting >500 tracks via offset/next)
 * and ISRC-backed Re-Sync diffing (`Sinkronkan Ulang`).
 */
export async function runSpotifyFullSync100(options: {
  playlistId: string;
  playlistName: string;
  existingTracks?: ReadonlyArray<{
    id: string;
    title: string;
    artist: string;
    duration?: number;
    importMeta?: { isrc?: string; externalUri?: string };
  }>;
  accessToken?: string;
  fetchFn?: FetchLike;
  signal?: AbortSignal;
  onProgress?: (fetched: number, totalReported: number) => void;
}): Promise<SpotifyFullSyncReport> {
  if (options.existingTracks && options.existingTracks.length > 0) {
    const diff = await resyncSpotifyPlaylist(
      options.playlistId,
      options.playlistName,
      options.existingTracks,
      {
        accessToken: options.accessToken,
        fetchFn: options.fetchFn,
        signal: options.signal,
        onProgress: options.onProgress,
      }
    );
    if (!diff.ok) {
      return {
        ok: false,
        playlistName: options.playlistName,
        totalReported: diff.totalReported,
        fetchedCount: diff.fetchedCount,
        isrcMatchedCount: 0,
        coveragePct: 0,
        resyncDiff: diff,
        summaryText: diff.error?.message || 'Sinkronisasi ulang Spotify gagal.',
        errorMessage: diff.error?.message,
      };
    }
    const isrcMatchedCount = (diff.bundle?.entries || []).filter((e) => Boolean(e.isrc)).length;
    const denom = Math.max(1, diff.totalReported);
    const coveragePct = Math.min(100, Math.round((diff.fetchedCount / denom) * 100));
    return {
      ok: true,
      playlistName: options.playlistName,
      totalReported: diff.totalReported,
      fetchedCount: diff.fetchedCount,
      isrcMatchedCount,
      coveragePct,
      resyncDiff: diff,
      summaryText: `Sinkron 100%: ${diff.fetchedCount}/${diff.totalReported} lagu (+${diff.addedEntries.length} baru, -${diff.removedTrackIds.length} dihapus, ${diff.unchangedCount} tetap).`,
    };
  }

  const fetched = await fetchSpotifyPlaylistItems(options.playlistId, options.playlistName, {
    accessToken: options.accessToken,
    fetchFn: options.fetchFn,
    signal: options.signal,
    onProgress: options.onProgress,
  });

  if (!fetched.ok || !fetched.bundle) {
    return {
      ok: false,
      playlistName: options.playlistName,
      totalReported: fetched.totalReported,
      fetchedCount: fetched.fetchedCount,
      isrcMatchedCount: 0,
      coveragePct: 0,
      summaryText: fetched.error?.message || 'Gagal memuat playlist Spotify.',
      errorMessage: fetched.error?.message,
    };
  }

  const isrcMatchedCount = fetched.bundle.entries.filter((e) => Boolean(e.isrc)).length;
  const denom = Math.max(1, fetched.totalReported - fetched.skippedEpisodes - fetched.skippedLocal);
  const coveragePct = Math.min(100, Math.round((fetched.fetchedCount / denom) * 100));

  return {
    ok: true,
    playlistName: options.playlistName,
    totalReported: fetched.totalReported,
    fetchedCount: fetched.fetchedCount,
    isrcMatchedCount,
    coveragePct,
    summaryText: `${fetched.fetchedCount} lagu tersinkronisasi (${isrcMatchedCount} cocok ISRC).`,
  };
}
