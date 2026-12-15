import React, { useEffect, useMemo, useState } from 'react';
import {
  AudioLines,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Coffee,
  Compass,
  Disc3,
  Flame,
  Headphones,
  Moon,
  Play,
  Shuffle,
  Sparkles,
  Sun,
  Zap,
} from 'lucide-react';
import type { SearchFilterMode } from '../../types/music';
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
}

export const ExploreDiscoveryHub: React.FC<ExploreDiscoveryHubProps> = ({
  language = 'id',
  onQuickExploreMood,
  onOpenArtist,
  onOpenListen,
}) => {
  const vibe = useMemo(() => resolveExploreTimeVibe(new Date().getHours(), language), [language]);
  const [showAllArtists, setShowAllArtists] = useState(false);
  const [artistPhotos, setArtistPhotos] = useState<Record<string, string>>(() =>
    loadCachedArtistPhotos()
  );
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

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
      {/* 1. Anti-Slop Matte Obsidian Time-of-Day Spotlight Banner (Zero blurred neon blobs) */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#121513] p-5 sm:p-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1.5 max-w-xl">
            <span className="inline-flex items-center gap-1.5 text-[10.5px] font-mono font-semibold uppercase tracking-[0.16em] text-[#C4F135]">
              <Compass className="w-3.5 h-3.5" />
              <span>{vibe.badge}</span>
            </span>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#F4F6F4] tracking-tight leading-snug">
              {vibe.headline}
            </h2>
            <p className="text-xs sm:text-[13px] text-[#8E9590] leading-relaxed">{vibe.subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                onQuickExploreMood(vibe.quickQuery, vibe.quickMode);
              }}
              className="h-10 px-4 rounded-full bg-[#C4F135] hover:bg-[#d3fa52] text-[#0B0F0C] text-xs font-extrabold inline-flex items-center gap-2 transition-transform active:scale-95 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>{language === 'en' ? 'Explore Vibe' : 'Jelajahi Vibe Ini'}</span>
            </button>
            <button
              type="button"
              onClick={handleSurpriseExplore}
              className="h-10 px-4 rounded-full bg-[#1B1F1C] hover:bg-[#242925] border border-white/[0.1] text-[#F4F6F4] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5 text-[#A1A8A3]" />
              <span>{language === 'en' ? 'Surprise Me' : 'Kejutan Acak'}</span>
            </button>
            {onOpenListen && (
              <button
                type="button"
                onClick={onOpenListen}
                className="h-10 px-3.5 rounded-full bg-[#161917] hover:bg-[#202421] border border-white/[0.09] text-[#D8DFDA] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <AudioLines className="w-3.5 h-3.5 text-[#C4F135]" />
                <span>Listen</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 2. Quick Mood & Activity Chips (Anti-Slop Monochrome Obsidian + Subtle Lime Hover) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-[#F4F6F4] tracking-tight">
            {language === 'en' ? 'Mood & Activities' : 'Suasana & Aktivitas Cepat'}
          </h3>
          <span className="font-mono text-[11px] text-[#7D857F]">8 Vibe</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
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
                className="group h-11 px-3.5 rounded-xl bg-[#131614] hover:bg-[#1B1F1C] border border-white/[0.08] hover:border-[#C4F135]/40 text-xs font-semibold text-[#E2E6E3] hover:text-white inline-flex items-center gap-2.5 transition-all active:scale-[0.98] cursor-pointer"
              >
                <Icon className="w-4 h-4 shrink-0 text-[#8E9590] group-hover:text-[#C4F135] transition-colors" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Spotlight Artists Grid with REAL Artist Portrait Photos (20 Artists!) */}
      <section className="space-y-3.5">
        <div className="flex items-end justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-[#F4F6F4] tracking-tight">
              {language === 'en' ? 'Spotlight Artists' : 'Artis Sorotan & Viral'}
            </h3>
            <p className="text-[11.5px] text-[#8E9590]">
              {language === 'en'
                ? 'Tap any artist to open their profile & top tracks'
                : 'Ketuk artis untuk langsung buka profil & lagu terpopulernya'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAllArtists((v) => !v)}
            className="h-8 px-3 rounded-full bg-[#151816] hover:bg-[#1E221F] border border-white/[0.08] text-[11px] font-semibold text-[#C8D0CA] hover:text-white inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
          >
            <span>
              {showAllArtists
                ? 'Ringkas'
                : `Lihat Semua (${EXPLORE_SPOTLIGHT_ARTISTS.length})`}
            </span>
            {showAllArtists ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5 sm:gap-3">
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
                className="group rounded-2xl bg-[#121513] hover:bg-[#191D1A] border border-white/[0.07] hover:border-white/[0.18] p-3 flex flex-col items-center text-center gap-2.5 transition-all cursor-pointer"
              >
                <div className="relative w-16 h-16 sm:w-[74px] sm:h-[74px] rounded-full overflow-hidden bg-[#1B1F1C] border border-white/[0.1] group-hover:border-[#C4F135]/55 transition-colors shrink-0">
                  {showPhoto ? (
                    <img
                      src={photoUrl}
                      alt={artist.name}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [artist.name]: true }))
                      }
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <span className="w-full h-full flex items-center justify-center font-display text-sm font-bold text-[#9BA39D]">
                      {initials}
                    </span>
                  )}
                </div>
                <div className="w-full min-w-0">
                  <p className="text-xs font-semibold text-[#F4F6F4] truncate group-hover:text-[#C4F135] transition-colors">
                    {artist.name}
                  </p>
                  <p className="text-[10.5px] text-[#7D857F] truncate mt-0.5">{artist.genre}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Anti-Slop Monochrome Editorial Curated Moods & Genres */}
      <section className="space-y-4">
        <div className="flex items-end justify-between border-b border-white/[0.08] pb-2.5">
          <div>
            <span className="text-xs text-[#8E9590] block">Indeks Editorial ReFourX</span>
            <h2 className="font-display text-xl font-semibold tracking-tight text-[#F4F7F4] mt-0.5 [text-wrap:balance]">
              {language === 'en' ? 'Curated Moods & Genres' : 'Kurasi Mood & Genre'}
            </h2>
          </div>
          <span className="font-mono text-xs text-[#8E9590] tabular-nums">
            0{EXPLORE_CURATED_COLLECTIONS.length} Koleksi
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
          {EXPLORE_CURATED_COLLECTIONS.map((item, idx) => {
            const spanClass =
              idx === 0
                ? 'md:col-span-7 bg-[#151816]'
                : idx === 1
                  ? 'md:col-span-5 bg-[#111412]'
                  : 'md:col-span-4 bg-[#141715]';
            return (
              <button
                key={item.title}
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  onQuickExploreMood(item.query, item.mode);
                }}
                className={`group relative overflow-hidden text-left rounded-2xl ${spanClass} hover:bg-[#1B1F1C] border border-white/[0.08] hover:border-[#C4F135]/40 p-5 flex flex-col justify-between min-h-[148px] transition-all cursor-pointer`}
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-1 -bottom-3 font-display text-[68px] font-black leading-none text-white/[0.03] group-hover:text-white/[0.05] transition-colors select-none"
                >
                  0{idx + 1}
                </span>

                <div className="relative flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono font-semibold tracking-[0.12em] uppercase text-[#C4F135]">
                    {item.tag}
                  </span>
                  <span className="w-8 h-8 rounded-full bg-white/[0.07] group-hover:bg-[#C4F135] text-white/70 group-hover:text-[#0B0F0C] flex items-center justify-center transition-colors">
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  </span>
                </div>

                <div className="relative pt-4 pr-6">
                  <p
                    className={`font-display font-semibold text-[#F4F7F4] leading-snug tracking-tight ${
                      idx === 0 ? 'text-xl sm:text-2xl' : 'text-base'
                    }`}
                  >
                    {item.title}
                  </p>
                  <p className="text-xs text-[#8E9590] mt-1.5 leading-relaxed line-clamp-2">
                    {item.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 5. Explore by Era, Region & Scene */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Disc3 className="w-4 h-4 text-[#C4F135]" />
          <h3 className="font-display text-base font-bold text-[#F4F6F4] tracking-tight">
            {language === 'en' ? 'Explore by Era & Scene' : 'Jelajah Era, Wilayah & Skena'}
          </h3>
        </div>
        <div className="flex flex-wrap gap-2">
          {EXPLORE_ERA_SCENES.map((scene) => (
            <button
              key={scene.label}
              type="button"
              onClick={() => {
                triggerHaptic(5);
                onQuickExploreMood(scene.query, scene.mode);
              }}
              className="h-9 px-3.5 rounded-full bg-[#131614] hover:bg-[#1B1F1C] border border-white/[0.08] hover:border-[#C4F135]/40 text-xs font-semibold text-[#D5DCD7] hover:text-white transition-colors cursor-pointer"
            >
              {scene.label}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
