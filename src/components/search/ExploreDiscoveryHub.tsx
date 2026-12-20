import React, { useEffect, useMemo, useState } from 'react';
import {
  AudioLines,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CloudRain,
  Coffee,
  Compass,
  Disc3,
  Flame,
  Headphones,
  Moon,
  Play,
  Radio,
  Shuffle,
  Sparkles,
  Sun,
  Zap,
} from 'lucide-react';
import type { SearchFilterMode, Track } from '../../types/music';
import { CURATED_RADIO_STATIONS } from '../../services/sources/providers/radioAndPodcast';
import { triggerHaptic, type AppLanguage } from '../../utils/appPreferences';
import { apiUrl, mediaProxyUrl } from '../../lib/api';
import { readSafeJson, writeSafeJson } from '../../utils/safeStorage';

export interface ExploreCurationCard {
  tag: string;
  title: string;
  subtitle: string;
  query: string;
  mode: SearchFilterMode;
}

export interface ExploreSpotlightArtist {
  name: string;
  genre: string;
}

const ARTIST_PHOTO_CACHE_STORAGE_ID = 'rfx_explore_artist_photos_v1';
const ARTIST_PHOTO_CACHE_TTL_MS = 48 * 60 * 60 * 1000;

interface CachedArtistPhotos {
  updatedAt: number;
  urls: Record<string, string>;
}

function loadCachedArtistPhotos(): Record<string, string> {
  const cached = readSafeJson<CachedArtistPhotos | null>(ARTIST_PHOTO_CACHE_STORAGE_ID, null);
  if (!cached || typeof cached !== 'object' || !cached.urls) return {};
  if (Date.now() - (cached.updatedAt || 0) > ARTIST_PHOTO_CACHE_TTL_MS) return {};
  return cached.urls;
}

function saveCachedArtistPhotos(urls: Record<string, string>): void {
  writeSafeJson(ARTIST_PHOTO_CACHE_STORAGE_ID, {
    updatedAt: Date.now(),
    urls,
  });
}

function resolveSafeArtistImageUrl(raw: string | null | undefined): string | null {
  const clean = (raw || '').trim();
  if (!clean) return null;
  if (clean.startsWith('/api/') || clean.startsWith('data:') || clean.startsWith('blob:')) {
    return clean;
  }
  if (clean.startsWith('https://') || clean.startsWith('http://')) {
    return mediaProxyUrl(clean);
  }
  return null;
}

export const EXPLORE_CURATED_COLLECTIONS: readonly ExploreCurationCard[] = [
  {
    tag: 'GLOBAL',
    title: 'Pop Global & Viral',
    subtitle: 'Chart dunia, single terbaru, dan anthem paling banyak diputar minggu ini.',
    query: 'global pop viral hits 2026',
    mode: 'official',
  },
  {
    tag: 'R&B · HIP-HOP',
    title: 'Hip-Hop & R&B Global',
    subtitle: 'Groove malam, bass dalam, dan vokal velvet dari seluruh dunia.',
    query: 'rnb hip hop smooth chill hits',
    mode: 'official',
  },
  {
    tag: 'INDONESIA',
    title: 'Indie & Pop Indonesia',
    subtitle: 'Lagu puitis, akustik hangat, dan karya terbaik musisi tanah air.',
    query: 'lagu pop indie indonesia terbaru hits',
    mode: 'official',
  },
  {
    tag: 'FOKUS',
    title: 'Deep Focus & Lo-Fi',
    subtitle: 'Beat instrumental hangat tanpa lirik untuk kerja, coding, dan belajar.',
    query: 'lofi hip hop instrumental study focus beats',
    mode: 'instrumental',
  },
  {
    tag: 'MALAM & BALADA',
    title: 'Hujan & Balada Malam',
    subtitle: 'Lagu akustik pelan yang menemani renungan larut malam.',
    query: 'lagu galau akustik sedih indonesia ballad',
    mode: 'acoustic',
  },
  {
    tag: 'ENERGI',
    title: 'Workout, Phonk & Club',
    subtitle: 'Tempo cepat, drop kuat, dan remix pembakar adrenalin.',
    query: 'workout edm phonk energetic remix hits',
    mode: 'remix',
  },
  {
    tag: 'ASIA',
    title: 'J-Pop, Anime & K-Pop',
    subtitle: 'Rilisan ikonik Tokyo & Seoul yang mendominasi playlist global.',
    query: 'jpop anime opening kpop hits',
    mode: 'official',
  },
  {
    tag: 'LIVE SESSION',
    title: 'Akustik & Live Stage',
    subtitle: 'Penampilan panggung live dan sesi studio intim beresolusi tinggi.',
    query: 'acoustic live session unplugged concert',
    mode: 'live',
  },
];

export const EXPLORE_MOOD_ACTIVITIES = [
  { label: 'Fokus & Kerja', query: 'lofi instrumental study focus', mode: 'instrumental' as SearchFilterMode, icon: Headphones },
  { label: 'Santai & Kopi', query: 'chill acoustic indie coffee shop', mode: 'acoustic' as SearchFilterMode, icon: Coffee },
  { label: 'Workout & Hype', query: 'energetic workout gym phonk hits', mode: 'remix' as SearchFilterMode, icon: Zap },
  { label: 'Galau & Hujan', query: 'lagu galau sedih pop indonesia', mode: 'all' as SearchFilterMode, icon: CloudRain },
  { label: 'Perjalanan Malam', query: 'late night drive synthwave rnb', mode: 'all' as SearchFilterMode, icon: Moon },
  { label: 'Party & DJ', query: 'dj party remix club viral', mode: 'remix' as SearchFilterMode, icon: Flame },
  { label: 'Tidur & Relaks', query: 'soft calm piano ambient sleep music', mode: 'instrumental' as SearchFilterMode, icon: Sparkles },
  { label: 'Pagi Cerah', query: 'happy upbeat morning feel good pop', mode: 'official' as SearchFilterMode, icon: Sun },
] as const;

export const EXPLORE_SPOTLIGHT_ARTISTS: readonly ExploreSpotlightArtist[] = [
  { name: 'Sal Priadi', genre: 'Indie Pop' },
  { name: 'Bernadya', genre: 'Pop Balada' },
  { name: 'Nadin Amizah', genre: 'Folk Indie' },
  { name: 'Tulus', genre: 'Pop Jazz' },
  { name: 'Hindia', genre: 'Alt Rock' },
  { name: 'Lyodra', genre: 'Pop Vocal' },
  { name: 'Mahalini', genre: 'Pop Indonesia' },
  { name: 'Raim Laode', genre: 'Indie Folk' },
  { name: 'Pamungkas', genre: 'Indie Soul' },
  { name: 'Juicy Luicy', genre: 'Pop Balada' },
  { name: 'The Weeknd', genre: 'Synth R&B' },
  { name: 'Billie Eilish', genre: 'Alt Pop' },
  { name: 'Bruno Mars', genre: 'Funk Pop' },
  { name: 'SZA', genre: 'Alt R&B' },
  { name: 'YOASOBI', genre: 'J-Pop' },
  { name: 'Fujii Kaze', genre: 'J-Soul' },
  { name: 'Taylor Swift', genre: 'Pop' },
  { name: 'Frank Ocean', genre: 'Alt R&B' },
  { name: 'Coldplay', genre: 'Alt Rock' },
  { name: 'NewJeans', genre: 'K-Pop' },
];

export const EXPLORE_ERA_SCENES: readonly { label: string; query: string; mode: SearchFilterMode }[] = [
  { label: 'Indo Pop 2020s', query: 'pop indonesia hits 2020 2025', mode: 'official' },
  { label: 'Nostalgia 2000s', query: 'lagu nostalgia indonesia 2000an', mode: 'all' },
  { label: '90s Classic Hits', query: '90s classic pop rock hits', mode: 'official' },
  { label: 'J-Pop & Anime', query: 'anime opening jpop viral', mode: 'all' },
  { label: 'K-Pop Viral', query: 'kpop hits top chart', mode: 'official' },
  { label: 'Lo-Fi & Chillhop', query: 'lofi chillhop beats relaxing', mode: 'instrumental' },
  { label: 'DJ & Phonk', query: 'dj viral tiktok remix bass', mode: 'remix' },
  { label: 'Jazz & Soul', query: 'smooth jazz neo soul chill', mode: 'all' },
  { label: 'Rock Alternatif', query: 'alternative rock indie anthems', mode: 'official' },
  { label: 'Soundtrack Film', query: 'epic movie soundtrack ost', mode: 'all' },
];

export function resolveExploreTimeVibe(hour: number, language: AppLanguage = 'id'): {
  badge: string;
  headline: string;
  subtitle: string;
  quickQuery: string;
  quickMode: SearchFilterMode;
} {
  const isEn = language === 'en';
  if (hour >= 5 && hour < 11) {
    return {
      badge: isEn ? 'MORNING DISCOVERY' : 'EKSPLORASI PAGI',
      headline: isEn ? 'Fresh tracks to kickstart your morning' : 'Awali pagi dengan ritme segar & penuh energi',
      subtitle: isEn ? 'Curated pop, acoustic, and upbeat hits ready in one tap.' : 'Pilihan pop cerah, akustik hangat, dan semangat pagi siap diputar.',
      quickQuery: 'morning upbeat acoustic pop feel good',
      quickMode: 'official',
    };
  }
  if (hour >= 11 && hour < 17) {
    return {
      badge: isEn ? 'FOCUS & FLOW' : 'ALIRAN SIANG',
      headline: isEn ? 'Stay in the zone with curated soundtracks' : 'Teman fokus kerja, kuliah, dan santai siang hari',
      subtitle: isEn ? 'Seamless lo-fi, indie pop, and global chart gems.' : 'Perpaduan lo-fi fokus, indie segar, dan chart populer tanpa gangguan.',
      quickQuery: 'lofi focus indie pop chill afternoon',
      quickMode: 'all',
    };
  }
  if (hour >= 17 && hour < 21) {
    return {
      badge: isEn ? 'GOLDEN HOUR' : 'SORE SANTAI',
      headline: isEn ? 'Sunset grooves for your evening wind-down' : 'Lagu sore santai buat pulang & ngopi tenang',
      subtitle: isEn ? 'Warm R&B, Indonesian indie, and sunset acoustic mixes.' : 'R&B lembut, indie Indonesia, dan akustik hangat pelepas penat.',
      quickQuery: 'sore santai indie pop rnb indonesia',
      quickMode: 'acoustic',
    };
  }
  return {
    badge: isEn ? 'LATE NIGHT RADIO' : 'SESI LARUT MALAM',
    headline: isEn ? 'Midnight vibes, deep vocals & ambient calm' : 'Suasana malam syahdu, balada tenang & lo-fi lembut',
    subtitle: isEn ? 'Soft ballads, late-night R&B, and atmospheric chill tracks.' : 'Lagu pelan, R&B malam, dan melodi menenangkan untuk istirahat.',
    quickQuery: 'late night chill rnb acoustic ballad',
    quickMode: 'all',
  };
}

interface ExploreDiscoveryHubProps {
  language?: AppLanguage;
  onQuickExploreMood: (query: string, mode: SearchFilterMode) => void;
  onOpenArtist?: (artistName: string) => void;
  onOpenListen?: () => void;
  onPlayTrack?: (track: Track, contextList?: Track[]) => void;
  onOpenRadioTab?: () => void;
}

const SPEED_DIAL_PRESETS: ReadonlyArray<{
  code: string;
  label: string;
  query: string;
  mode: SearchFilterMode;
}> = [
  { code: '01', label: 'Indie ID', query: 'indie pop indonesia terbaru', mode: 'official' },
  { code: '02', label: 'Pop Global', query: 'global pop hits 2026', mode: 'official' },
  { code: '03', label: 'Lo-Fi Fokus', query: 'lofi instrumental study focus', mode: 'instrumental' },
  { code: '04', label: 'Akustik', query: 'acoustic unplugged live session', mode: 'acoustic' },
  { code: '05', label: 'R&B Malam', query: 'late night rnb chill smooth', mode: 'official' },
  { code: '06', label: 'Live Stage', query: 'live concert performance session', mode: 'live' },
  { code: '07', label: 'J-Pop / Anime', query: 'jpop anime opening hits', mode: 'official' },
  { code: '08', label: 'Remix Club', query: 'electronic remix phonk workout', mode: 'remix' },
  { code: '09', label: 'Balada', query: 'lagu galau balada akustik indonesia', mode: 'acoustic' },
];

export const ExploreDiscoveryHub: React.FC<ExploreDiscoveryHubProps> = ({
  language = 'id',
  onQuickExploreMood,
  onOpenArtist,
  onOpenListen,
  onPlayTrack,
  onOpenRadioTab,
}) => {
  const vibe = useMemo(() => resolveExploreTimeVibe(new Date().getHours(), language), [language]);
  const [showAllArtists, setShowAllArtists] = useState(false);
  const [tunerIdx, setTunerIdx] = useState(0);
  const [artistPhotos, setArtistPhotos] = useState<Record<string, string>>(() =>
    loadCachedArtistPhotos()
  );
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const activeStation = CURATED_RADIO_STATIONS[tunerIdx % CURATED_RADIO_STATIONS.length];

  // Progressively hydrate real artist portraits via /api/artist/:name with 48h local cache
  useEffect(() => {
    let cancelled = false;
    const missing = EXPLORE_SPOTLIGHT_ARTISTS.map((a) => a.name).filter(
      (name) => !artistPhotos[name]
    );
    if (missing.length === 0) return;

    const loadBatch = async () => {
      const updated: Record<string, string> = { ...artistPhotos };
      let changed = false;
      const batchSize = 4;

      for (let i = 0; i < missing.length; i += batchSize) {
        if (cancelled) return;
        const slice = missing.slice(i, i + batchSize);
        const results = await Promise.all(
          slice.map(async (name) => {
            try {
              const res = await fetch(apiUrl(`/api/artist/${encodeURIComponent(name)}`), {
                method: 'GET',
                headers: { Accept: 'application/json' },
              });
              if (!res.ok) return null;
              const data = (await res.json()) as {
                avatarUrl?: string | null;
                imageUrl?: string | null;
                topTracks?: Array<{ artworkUrl?: string | null }>;
              };
              const candidate =
                resolveSafeArtistImageUrl(data.avatarUrl) ||
                resolveSafeArtistImageUrl(data.imageUrl) ||
                resolveSafeArtistImageUrl(data.topTracks?.[0]?.artworkUrl);
              return candidate ? { name, url: candidate } : null;
            } catch {
              return null;
            }
          })
        );
        if (cancelled) return;
        for (const item of results) {
          if (item && item.url) {
            updated[item.name] = item.url;
            changed = true;
          }
        }
        if (changed) {
          setArtistPhotos({ ...updated });
          saveCachedArtistPhotos(updated);
        }
      }
    };

    void loadBatch();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const visibleArtists = showAllArtists
    ? EXPLORE_SPOTLIGHT_ARTISTS
    : EXPLORE_SPOTLIGHT_ARTISTS.slice(0, 12);

  const handleSurpriseExplore = () => {
    triggerHaptic(8);
    const pick =
      EXPLORE_CURATED_COLLECTIONS[Math.floor(Math.random() * EXPLORE_CURATED_COLLECTIONS.length)];
    onQuickExploreMood(pick.query, pick.mode);
  };

  return (
    <div className="space-y-8">
      {/* 0. Hardware Discovery Deck: Speed Dial 3x3 · Radio Live Tuner · ReFourX Listen Radar */}
      <section
        aria-label="Speed Dial, Radio Live Tuner, dan ReFourX Listen"
        className="grid grid-cols-1 lg:grid-cols-3 gap-3.5"
      >
        {/* Card 1: Speed Dial 3x3 */}
        <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold text-[#F4F7F4] tracking-tight">
              Speed Dial 3×3
            </h2>
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#636C66]">
              9 Jalur Cepat
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {SPEED_DIAL_PRESETS.map((item) => (
              <button
                key={item.code}
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  onQuickExploreMood(item.query, item.mode);
                }}
                className="group rounded-xl bg-[#0F1410] hover:bg-[#171D19] border border-white/[0.08] hover:border-[#C4F135]/45 px-2.5 py-2 text-left transition-colors cursor-pointer"
              >
                <span className="block font-mono text-[9.5px] tabular-nums text-[#636C66] group-hover:text-[#C4F135]">
                  {item.code}
                </span>
                <span className="block text-[11px] font-semibold text-[#F4F7F4] truncate mt-0.5">
                  {item.label}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Card 2: Radio Live Tuner */}
        <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Radio className="w-4 h-4 text-[#C4F135] shrink-0" />
              <h2 className="font-display text-sm font-bold text-[#F4F7F4] tracking-tight truncate">
                Radio Live Tuner
              </h2>
            </div>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#C4F135]/12 border border-[#C4F135]/35 font-mono text-[9.5px] font-bold uppercase tracking-wider text-[#C4F135] shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-[#C4F135]" aria-hidden="true" />
              LIVE
            </span>
          </div>

          {/* Hardware Frequency Scale Dial */}
          <div className="rounded-xl bg-[#0B0F0C] border border-white/[0.08] px-3 py-2.5 space-y-2">
            <div className="relative h-8 flex items-center justify-between px-0.5 overflow-hidden">
              {Array.from({ length: 29 }).map((_, idx) => {
                const needleIdx = Math.round(
                  ((tunerIdx % CURATED_RADIO_STATIONS.length) /
                    Math.max(1, CURATED_RADIO_STATIONS.length - 1)) *
                    28
                );
                const isNeedle = idx === needleIdx;
                const isMajor = idx % 4 === 0;
                return (
                  <span
                    key={`dial-${idx}`}
                    aria-hidden="true"
                    className={`w-[2px] rounded-full transition-colors ${
                      isNeedle
                        ? 'h-7 bg-[#C4F135]'
                        : isMajor
                          ? 'h-4 bg-white/30'
                          : 'h-2.5 bg-white/12'
                    }`}
                  />
                );
              })}
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] min-w-0">
              <p className="font-semibold text-[#F4F7F4] truncate">{activeStation.name}</p>
              <span className="font-mono text-[10px] tabular-nums text-[#8E9690] shrink-0">
                {activeStation.country} · {activeStation.bitrateKbps} kbps
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(5);
                  setTunerIdx(
                    (prev) =>
                      (prev - 1 + CURATED_RADIO_STATIONS.length) % CURATED_RADIO_STATIONS.length
                  );
                }}
                aria-label="Stasiun radio sebelumnya"
                className="w-8 h-8 rounded-full bg-[#0F1410] hover:bg-[#171D19] border border-white/[0.08] text-[#C8D0CA] hover:text-[#F4F7F4] flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(5);
                  setTunerIdx((prev) => (prev + 1) % CURATED_RADIO_STATIONS.length);
                }}
                aria-label="Stasiun radio berikutnya"
                className="w-8 h-8 rounded-full bg-[#0F1410] hover:bg-[#171D19] border border-white/[0.08] text-[#C8D0CA] hover:text-[#F4F7F4] flex items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              {onOpenRadioTab && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(5);
                    onOpenRadioTab();
                  }}
                  className="h-8 px-2.5 rounded-full bg-[#0F1410] hover:bg-[#171D19] border border-white/[0.08] text-[10.5px] font-medium text-[#8E9690] hover:text-[#F4F7F4] cursor-pointer"
                >
                  Semua Stasiun
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                triggerHaptic(8);
                if (onPlayTrack) {
                  onPlayTrack({
                    id: activeStation.id,
                    title: activeStation.name,
                    artist: `Radio ${activeStation.country} · ${activeStation.bitrateKbps} kbps`,
                    genre: activeStation.tags[0] || 'Radio Live',
                    duration: 3600,
                    artworkUrl: null,
                    streamUrl: activeStation.streamUrl,
                    source: 'radio',
                  });
                } else {
                  onOpenRadioTab?.();
                }
              }}
              aria-label={`Putar ${activeStation.name}`}
              className="h-8 px-3.5 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Play className="w-3 h-3 fill-current" />
              <span>Dengar</span>
            </button>
          </div>
        </div>

        {/* Card 3: ReFourX Listen Concentric Radar */}
        <button
          type="button"
          onClick={() => {
            triggerHaptic(8);
            onOpenListen?.();
          }}
          className="group relative overflow-hidden rounded-2xl bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] hover:border-[#C4F135]/45 p-4 text-left flex flex-col justify-between min-h-[178px] transition-colors cursor-pointer"
        >
          <svg
            viewBox="0 0 220 140"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 w-full h-full opacity-75"
          >
            <g stroke="rgba(244,247,244,0.08)" fill="none" strokeWidth="1">
              <circle cx="136" cy="78" r="22" />
              <circle cx="136" cy="78" r="44" />
              <circle cx="136" cy="78" r="66" />
              <circle cx="136" cy="78" r="88" />
              <line x1="48" y1="78" x2="220" y2="78" />
              <line x1="136" y1="0" x2="136" y2="140" />
            </g>
            <path
              d="M136,78 L190,26 A76,76 0 0,1 210,78 Z"
              fill="rgba(196,241,53,0.12)"
            />
            <line x1="136" y1="78" x2="190" y2="26" stroke="#C4F135" strokeWidth="1.4" opacity="0.85" />
            <circle cx="136" cy="78" r="4.5" fill="#C4F135" />
          </svg>

          <div className="relative z-10 space-y-1">
            <div className="flex items-center gap-1.5">
              <AudioLines className="w-4 h-4 text-[#C4F135]" />
              <h2 className="font-display text-sm font-bold text-[#F4F7F4] tracking-tight">
                ReFourX Listen
              </h2>
            </div>
            <p className="text-[11px] text-[#8E9690] max-w-[180px]">
              Radar akustik aktif · Deteksi judul lagu dari suara sekitar
            </p>
          </div>

          <div className="relative z-10 flex items-center justify-between pt-4">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#C4F135]">
              Ketuk untuk pindai
            </span>
            <span className="w-8 h-8 rounded-full bg-[#0F1410] group-hover:bg-[#C4F135] border border-white/[0.1] text-[#C4F135] group-hover:text-[#0B0F0C] flex items-center justify-center transition-colors">
              <AudioLines className="w-4 h-4" />
            </span>
          </div>
        </button>
      </section>

      {/* 1. Monochrome Genre & Mood Photo Grid (Matches 02-eksplorasi-listen.jpg & 03-mobile/02-eksplorasi-genre.jpg) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold tracking-tight text-[#F4F7F4]">
            {language === 'en' ? 'Genres' : 'Genre'}
          </h2>
          <button
            type="button"
            onClick={handleSurpriseExplore}
            className="text-xs font-medium text-[#8E9690] hover:text-[#C4F135] inline-flex items-center gap-1 cursor-pointer transition-colors"
          >
            <span>{language === 'en' ? 'Surprise' : 'Lihat Semua'}</span>
            <Shuffle className="w-3 h-3" />
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {EXPLORE_CURATED_COLLECTIONS.map((item, idx) => {
            const artistSeed = EXPLORE_SPOTLIGHT_ARTISTS[idx % EXPLORE_SPOTLIGHT_ARTISTS.length];
            const photoUrl = artistSeed ? artistPhotos[artistSeed.name] : null;
            const showPhoto = Boolean(photoUrl && artistSeed && !failedImages[artistSeed.name]);
            return (
              <button
                key={item.title}
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  onQuickExploreMood(item.query, item.mode);
                }}
                className="group relative aspect-[16/10] overflow-hidden rounded-2xl bg-[#121713] border border-white/[0.08] hover:border-[#C4F135]/45 text-left transition-all cursor-pointer"
              >
                {showPhoto ? (
                  <img
                    src={photoUrl!}
                    alt={item.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover grayscale contrast-125 opacity-55 group-hover:opacity-75 group-hover:scale-105 transition-all duration-300"
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-[#171D19] opacity-80"
                    style={{
                      backgroundImage: 'radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)',
                      backgroundSize: '14px 14px',
                    }}
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B0F0C]/90 via-[#0B0F0C]/40 to-transparent" />
                <div className="relative z-10 h-full p-3.5 flex flex-col justify-between">
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[#C4F135]/90">
                    {item.tag}
                  </span>
                  <p className="font-display text-base sm:text-lg font-bold text-[#F4F7F4] tracking-tight leading-tight line-clamp-1 group-hover:text-[#C4F135] transition-colors">
                    {item.title}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Compact Spotlight Artists Horizontal Row */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold text-[#F4F7F4] tracking-tight">
            {language === 'en' ? 'Spotlight Artists' : 'Artis Sorotan'}
          </h3>
          <button
            type="button"
            onClick={() => setShowAllArtists((v) => !v)}
            className="text-xs font-medium text-[#8E9690] hover:text-[#C4F135] inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
          >
            <span>{showAllArtists ? 'Ringkas' : `Semua (${EXPLORE_SPOTLIGHT_ARTISTS.length})`}</span>
            {showAllArtists ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        <div className={showAllArtists ? 'grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-8 gap-3' : 'flex items-start gap-4 overflow-x-auto pb-1 no-scrollbar'}>
          {visibleArtists.map((artist) => {
            const photoUrl = artistPhotos[artist.name];
            const showPhoto = Boolean(photoUrl && !failedImages[artist.name]);
            const initials = artist.name
              .split(/\s+/)
              .slice(0, 2)
              .map((w) => w[0])
              .join('')
              .toUpperCase();
            return (
              <button
                key={artist.name}
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  if (onOpenArtist) {
                    onOpenArtist(artist.name);
                  } else {
                    onQuickExploreMood(artist.name, 'official');
                  }
                }}
                className="group flex flex-col items-center text-center gap-1.5 w-[74px] shrink-0 cursor-pointer"
              >
                <div className="relative w-16 h-16 rounded-full overflow-hidden bg-[#121713] ring-1 ring-white/[0.1] group-hover:ring-[#C4F135]/65 transition-all shrink-0">
                  {showPhoto ? (
                    <img
                      src={photoUrl}
                      alt={artist.name}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [artist.name]: true }))
                      }
                      className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <span className="w-full h-full flex items-center justify-center font-display text-xs font-bold text-[#9BA39D]">
                      {initials}
                    </span>
                  )}
                </div>
                <p className="text-[11px] font-medium text-[#8E9690] truncate w-full group-hover:text-[#F4F7F4] transition-colors">
                  {artist.name}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Compact Mood, Era & Scene Strip */}
      <section className="space-y-2.5">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {EXPLORE_MOOD_ACTIVITIES.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  onQuickExploreMood(item.query, item.mode);
                }}
                className="group h-8 px-3 rounded-full bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] hover:border-[#C4F135]/40 text-xs font-medium text-[#C8D0CA] hover:text-[#F4F7F4] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                <Icon className="w-3.5 h-3.5 shrink-0 text-[#8E9690] group-hover:text-[#C4F135]" />
                <span>{item.label}</span>
              </button>
            );
          })}
          {EXPLORE_ERA_SCENES.map((scene) => (
            <button
              key={scene.label}
              type="button"
              onClick={() => {
                triggerHaptic(5);
                onQuickExploreMood(scene.query, scene.mode);
              }}
              className="h-8 px-3 rounded-full bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] hover:border-[#C4F135]/40 text-xs font-medium text-[#8E9690] hover:text-[#F4F7F4] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              {scene.label}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
