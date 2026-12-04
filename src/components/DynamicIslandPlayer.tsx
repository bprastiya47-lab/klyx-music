import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  AudioLines,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  FastForward,
  Gauge,
  Heart,
  ListMusic,
  Loader2,
  Maximize2,
  Moon,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Repeat,
  Repeat1,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Trash2,
  Tv,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import type { AudioPlayerController } from '../hooks/useAudioPlayer';
import type { DownloadState, SleepTimerMinutes, Track } from '../types/music';
import {
  getTranslations,
  triggerHaptic,
  type AppLanguage,
  type VideoModePreference,
} from '../utils/appPreferences';
import { formatDuration } from '../utils/dataTracker';
import { ensureAccessibleColor } from '../utils/contrastGuard';
import { analyzeTrackPsychology } from '../utils/musicPsychology';
import {
  computeCapoFret,
  parseEnhancedLrc,
  saveTimedMoment,
  transposeChord,
} from '../services/lyricsAndChords';
import {
  dismissIosScreenNote,
  hasDismissedIosScreenNote,
  isIosSafariOrStandalone,
  shouldForceVisibleYouTubeIframe,
} from '../player/iosPlayback';
import { TrackArtwork } from './TrackArtwork';

const SpectrumVisualizer = lazy(() =>
  import('./SpectrumVisualizer').then((m) => ({ default: m.SpectrumVisualizer }))
);

interface DynamicIslandPlayerProps {
  player: AudioPlayerController;
  expanded: boolean;
  onSetExpanded: (open: boolean) => void;
  extraDataSaver: boolean;
  isOfflineSaved: boolean;
  isLiked?: boolean;
  offlineIds?: Set<string>;
  downloadState?: DownloadState;
  language?: AppLanguage;
  videoMode?: VideoModePreference;
  onUpdateVideoMode?: (mode: VideoModePreference) => void;
  onDownloadTrack: (track: Track) => void;
  onCancelDownload?: (trackId: string) => void;
  onToggleLike?: (track: Track) => void;
  onOpenQueue: () => void;
  onOpenEq: () => void;
  onOpenContextMenu: (track: Track) => void;
  onFindSimilarByPsychology: (track: Track) => void;
  onShareTrack?: (track: Track) => void;
  onOpenStudio?: () => void;
  onOpenSocial?: () => void;
  onOpenDriving?: () => void;
}

const SLEEP_CYCLE: SleepTimerMinutes[] = [null, 15, 30, 60];
const SPEED_CYCLE = [0.75, 1, 1.25, 1.5];

function readConnectionBadge(): string | null {
  if (typeof navigator === 'undefined') return null;
  const conn = (
    navigator as Navigator & {
      connection?: { effectiveType?: string; saveData?: boolean };
    }
  ).connection;
  if (!conn) return null;
  if (conn.saveData) return 'Hemat Data';
  const eff = conn.effectiveType?.toLowerCase();
  if (eff === '4g') return '4G';
  if (eff === '3g') return '3G';
  if (eff === '2g' || eff === 'slow-2g') return '2G';
  return null;
}

type VideoCorner = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';

function getViewportBucket(): 'mobile' | 'tablet' | 'desktop' {
  if (typeof window === 'undefined') return 'desktop';
  if (window.innerWidth < 768) return 'mobile';
  if (window.innerWidth < 1024) return 'tablet';
  return 'desktop';
}

function loadSavedVideoCorner(bucket: 'mobile' | 'tablet' | 'desktop'): VideoCorner {
  try {
    const raw = localStorage.getItem(`takt_video_corner_${bucket}`);
    if (
      raw === 'bottom-right' ||
      raw === 'bottom-left' ||
      raw === 'top-right' ||
      raw === 'top-left'
    ) {
      return raw;
    }
  } catch {
    // Default
  }
  return 'bottom-right';
}

function isCoarsePointerDevice(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(pointer: coarse)').matches;
}

export const DynamicIslandPlayer: React.FC<DynamicIslandPlayerProps> = ({
  player,
  expanded,
  onSetExpanded,
  extraDataSaver,
  isOfflineSaved,
  isLiked = false,
  offlineIds = new Set<string>(),
  downloadState,
  language = 'id',
  videoMode = 'auto',
  onUpdateVideoMode,
  onDownloadTrack,
  onCancelDownload,
  onToggleLike,
  onOpenQueue,
  onOpenEq,
  onOpenContextMenu,
  onFindSimilarByPsychology,
  onShareTrack,
  onOpenStudio,
  onOpenSocial,
  onOpenDriving,
}) => {
  const t = getTranslations(language);
  const [activeSubTab, setActiveSubTab] = useState<'lyrics' | 'queue' | 'mood'>('lyrics');
  const [playerVisualMode, setPlayerVisualMode] = useState<'modern' | 'vinyl' | 'cinema'>('modern');
  const [chordTranspose, setChordTranspose] = useState(0);
  const [momentSavedNote, setMomentSavedNote] = useState<string | null>(null);
  const [visualizerFullscreen, setVisualizerFullscreen] = useState(false);
  const [lyricsFullscreen, setLyricsFullscreen] = useState(false);
  const [connectionBadge, setConnectionBadge] = useState<string | null>(() => readConnectionBadge());
  const [miniPopoutOpen, setMiniPopoutOpen] = useState(false);
  const [viewportBucket, setViewportBucket] = useState<'mobile' | 'tablet' | 'desktop'>(
    getViewportBucket
  );
  const [videoCorner, setVideoCorner] = useState<VideoCorner>(() =>
    loadSavedVideoCorner(getViewportBucket())
  );
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(isCoarsePointerDevice);
  const [isIosDevice] = useState<boolean>(() => isIosSafariOrStandalone());
  const [showIosScreenNote, setShowIosScreenNote] = useState<boolean>(
    () => isIosSafariOrStandalone() && !hasDismissedIosScreenNote()
  );

  const activeLyricRef = useRef<HTMLButtonElement | null>(null);
  const miniTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  const expandedTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  const ytExpandedHostRef = useRef<HTMLDivElement | null>(null);
  const ytMobilePillHostRef = useRef<HTMLDivElement | null>(null);
  const ytDesktopPillHostRef = useRef<HTMLDivElement | null>(null);
  const ytPopoutHostRef = useRef<HTMLDivElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);

  const playActionVerb = isTouchDevice ? 'Ketuk' : 'Klik';

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => {
      const nextBucket = getViewportBucket();
      setViewportBucket(nextBucket);
      setVideoCorner(loadSavedVideoCorner(nextBucket));
      setIsTouchDevice(isCoarsePointerDevice());
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // K10: Subscribe to Network Information changes when available
  useEffect(() => {
    if (typeof navigator === 'undefined') return;
    const conn = (
      navigator as Navigator & {
        connection?: EventTarget & { effectiveType?: string; saveData?: boolean };
      }
    ).connection;
    if (!conn || typeof conn.addEventListener !== 'function') return;
    const onChange = () => setConnectionBadge(readConnectionBadge());
    conn.addEventListener('change', onChange);
    return () => conn.removeEventListener('change', onChange);
  }, []);

  // Attach YouTube IFrame cleanly based on Video Mode preference & viewport (NEVER hidden on iOS when active!)
  useEffect(() => {
    const forceIosVisible = shouldForceVisibleYouTubeIframe(isIosDevice, player.youtubeVideoActive);
    if (!player.youtubeVideoActive || (videoMode === 'hidden' && !forceIosVisible)) {
      player.attachYouTubeHost(null);
      return;
    }

    if (expanded) {
      if (ytExpandedHostRef.current) {
        player.attachYouTubeHost(ytExpandedHostRef.current);
      }
      return;
    }

    if (videoMode === 'now-playing' && !forceIosVisible) {
      player.attachYouTubeHost(null);
      return;
    }

    // videoMode === 'auto' (or iOS forced visible) while minimized: mount in popout OR mini pill
    if ((miniPopoutOpen || forceIosVisible) && ytPopoutHostRef.current) {
      player.attachYouTubeHost(ytPopoutHostRef.current);
      return;
    }

    const isMobileViewport = viewportBucket === 'mobile';
    const pillHost = isMobileViewport ? ytMobilePillHostRef.current : ytDesktopPillHostRef.current;
    if (pillHost) {
      player.attachYouTubeHost(pillHost);
    } else {
      player.attachYouTubeHost(null);
    }
  }, [expanded, isIosDevice, miniPopoutOpen, player, player.youtubeVideoActive, videoMode, viewportBucket]);

  const snapVideoCornerFromPoint = (clientX: number, clientY: number) => {
    if (typeof window === 'undefined') return;
    const horiz = clientX < window.innerWidth / 2 ? 'left' : 'right';
    const vert = clientY < window.innerHeight / 2 ? 'top' : 'bottom';
    const nextCorner = `${vert}-${horiz}` as VideoCorner;
    setVideoCorner(nextCorner);
    try {
      localStorage.setItem(`takt_video_corner_${viewportBucket}`, nextCorner);
    } catch {
      // Ignore
    }
  };

  const handleRequestDesktopPip = async () => {
    const win = window as Window & {
      documentPictureInPicture?: {
        requestWindow: (opts: { width: number; height: number }) => Promise<Window>;
      };
    };
    if (!win.documentPictureInPicture || !ytExpandedHostRef.current) return;
    try {
      const pipWin = await win.documentPictureInPicture.requestWindow({ width: 340, height: 220 });
      const slot = pipWin.document.createElement('div');
      slot.style.width = '100vw';
      slot.style.height = '100vh';
      slot.style.background = '#0B0F0C';
      pipWin.document.body.style.margin = '0';
      pipWin.document.body.appendChild(slot);
      player.attachYouTubeHost(slot);
      pipWin.addEventListener('pagehide', () => {
        const target = expanded
          ? ytExpandedHostRef.current
          : viewportBucket === 'mobile'
            ? ytMobilePillHostRef.current
            : ytDesktopPillHostRef.current;
        player.attachYouTubeHost(target);
      });
    } catch {
      // Fallback: open draggable mini popout
      setMiniPopoutOpen(true);
    }
  };

  const track = player.currentTrack;

  const psychProfile = useMemo(
    () => (track ? analyzeTrackPsychology(track) : null),
    [track]
  );

  const activeLyricIndex = useMemo(() => {
    const synced = player.lyrics?.synced;
    if (!synced || synced.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < synced.length; i++) {
      if (player.currentTime + 0.25 >= synced[i].time) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [player.currentTime, player.lyrics?.synced]);

  const safeAccentColor = useMemo(
    () => ensureAccessibleColor('#B8E04A', '#0C100D'),
    []
  );

  const enhancedSampleLineCount = useMemo(() => {
    const raw = player.lyrics?.plain || '';
    return raw.includes('<') ? parseEnhancedLrc(raw).length : 0;
  }, [player.lyrics?.plain]);

  const lastArtworkTapRef = useRef<number>(0);
  const artworkSwipeRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if ((!expanded && !lyricsFullscreen) || activeLyricIndex < 0) return;
    activeLyricRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
  }, [activeLyricIndex, expanded, lyricsFullscreen]);

  if (!track) return null;

  const progressPct =
    player.duration > 0 ? Math.min(100, (player.currentTime / player.duration) * 100) : 0;

  const cycleSleepTimer = () => {
    triggerHaptic(6);
    const idx = SLEEP_CYCLE.indexOf(player.sleepTimerMinutes);
    player.setSleepTimer(SLEEP_CYCLE[(idx + 1) % SLEEP_CYCLE.length]);
  };

  const cyclePlaybackSpeed = () => {
    triggerHaptic(6);
    const currentRate = player.playbackRate ?? 1;
    const idx = SPEED_CYCLE.findIndex((r) => Math.abs(r - currentRate) < 0.05);
    const nextRate = SPEED_CYCLE[(idx + 1) % SPEED_CYCLE.length];
    player.setPlaybackRate?.(nextRate);
  };

  const handleShare = () => {
    triggerHaptic(8);
    if (onShareTrack) {
      onShareTrack(track);
      return;
    }
    const shareUrl = track.videoId
      ? `${window.location.origin}${window.location.pathname}?v=${encodeURIComponent(track.videoId)}`
      : `${window.location.origin}${window.location.pathname}?q=${encodeURIComponent(
          `${track.title} ${track.artist}`
        )}`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      navigator
        .share({
          title: `${track.title} — ${track.artist}`,
          text: `Dengarkan "${track.title}" oleh ${track.artist} di TAKT`,
          url: shareUrl,
        })
        .catch(() => {});
    }
  };

  const qualityLabel =
    player.playbackOrigin === 'offline'
      ? 'Offline 0KB'
      : player.playbackOrigin === 'studio'
        ? 'Studio WAV'
        : player.providerLabel
          ? player.providerLabel.slice(0, 11)
          : '128 kbps';

  const shortMood = psychProfile
    ? psychProfile.quadrantLabel.split(/\s+/)[0]
    : track.genre || 'Netral';

  const sleepBadgeText =
    player.sleepRemainingSec !== null
      ? formatDuration(player.sleepRemainingSec)
      : player.sleepTimerMinutes
        ? `${player.sleepTimerMinutes}m`
        : 'Sleep';

  // Mini player touch gestures: swipe left/right = next/prev, swipe up = expand
  const onMiniTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (touch) miniTouchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const onMiniTouchEnd = (e: React.TouchEvent) => {
    const start = miniTouchStartRef.current;
    miniTouchStartRef.current = null;
    const touch = e.changedTouches[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (dy < -42 && Math.abs(dy) > Math.abs(dx)) {
      triggerHaptic(8);
      onSetExpanded(true);
    } else if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy)) {
      triggerHaptic(8);
      if (dx < 0) player.nextTrack();
      else player.prevTrack();
    }
  };

  // Expanded Now Playing swipe-down to dismiss
  const onExpandedHeaderTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (touch) expandedTouchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const onExpandedHeaderTouchEnd = (e: React.TouchEvent) => {
    const start = expandedTouchStartRef.current;
    expandedTouchStartRef.current = null;
    const touch = e.changedTouches[0];
    if (!start || !touch) return;
    const dy = touch.clientY - start.y;
    if (dy > 65) {
      triggerHaptic(6);
      onSetExpanded(false);
    }
  };

  const popoutCornerClass: Record<VideoCorner, string> = {
    'bottom-right': 'right-4 bottom-[164px] md:bottom-[92px]',
    'bottom-left': 'left-4 md:left-[252px] bottom-[164px] md:bottom-[92px]',
    'top-right': 'right-4 top-20 md:top-6',
    'top-left': 'left-4 md:left-[252px] top-20 md:top-6',
  };

  const supportsDocumentPip =
    typeof window !== 'undefined' && 'documentPictureInPicture' in window;

  return (
    <>
      {/* OPTIONAL USER-OPENED DRAGGABLE VIDEO POPOUT (z-25: strictly BELOW nav, sidebar, mini player, modals, toast) */}
      {!expanded && player.youtubeVideoActive && videoMode === 'auto' && miniPopoutOpen && (
        <div
          className={`fixed z-[25] w-[220px] rounded-2xl overflow-hidden bg-[#0B0F0C] border border-[var(--takt-accent)]/40 shadow-[0_14px_40px_rgba(0,0,0,0.75)] ${popoutCornerClass[videoCorner]}`}
          aria-label="Mode Video YouTube (Pop-out)"
        >
          <div
            onPointerDown={(e) => {
              dragStartRef.current = { x: e.clientX, y: e.clientY };
            }}
            onPointerUp={(e) => {
              if (!dragStartRef.current) return;
              const dx = Math.abs(e.clientX - dragStartRef.current.x);
              const dy = Math.abs(e.clientY - dragStartRef.current.y);
              dragStartRef.current = null;
              if (dx > 24 || dy > 24) {
                snapVideoCornerFromPoint(e.clientX, e.clientY);
              }
            }}
            title="Geser ke sudut layar mana pun"
            className="px-2.5 py-1.5 flex items-center justify-between gap-1.5 bg-[#141B16] border-b border-white/[0.06] cursor-grab active:cursor-grabbing select-none"
          >
            <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-[0.1em] text-[var(--takt-accent)]">
              <Tv className="w-3 h-3" />
              <span>Geser</span>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onSetExpanded(true)}
                className="text-[10px] text-white/75 hover:text-white cursor-pointer"
              >
                Perbesar
              </button>
              <button
                type="button"
                onClick={() => setMiniPopoutOpen(false)}
                className="text-[10px] text-white/60 hover:text-[var(--takt-accent)] cursor-pointer"
              >
                Perkecil
              </button>
            </div>
          </div>
          <div className="relative w-[220px] h-[200px] bg-black">
            <div ref={ytPopoutHostRef} className="w-full h-full" />
            {player.youtubeAutoplayBlocked && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(10);
                  player.triggerManualYouTubePlay();
                }}
                className="absolute inset-0 z-10 bg-black/55 hover:bg-black/45 flex items-center justify-center p-3 cursor-pointer"
              >
                <span className="px-3.5 py-2 rounded-full bg-[var(--takt-accent)] text-[#0B0F0C] text-[11.5px] font-bold inline-flex items-center gap-1.5 takt-lime-glow">
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{playActionVerb} untuk memutar</span>
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 1A. MOBILE FLOATING GLASS MINI PLAYER PILL (12px above floating bottom nav) */}
      <AnimatePresence>
        {!expanded && (
          <motion.div
            key="takt-mobile-mini-pill"
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 16, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            onTouchStart={onMiniTouchStart}
            onTouchEnd={onMiniTouchEnd}
            style={{ bottom: 'calc(max(12px, env(safe-area-inset-bottom, 12px)) + 74px)' }}
            className="md:hidden fixed left-4 right-4 z-40 rounded-full takt-glass shadow-[0_12px_36px_rgba(0,0,0,0.65)] overflow-hidden"
          >
            <div className="h-[62px] pl-1.5 pr-2 flex items-center justify-between gap-2.5">
              {/* 56x56px mini video pill attached to left of mobile mini player when YouTube Mode Video is active */}
              {player.youtubeVideoActive && videoMode === 'auto' && !miniPopoutOpen ? (
                <div className="relative w-[56px] h-[56px] rounded-full overflow-hidden border border-[var(--takt-accent)]/45 bg-black shrink-0">
                  <div ref={ytMobilePillHostRef} className="w-full h-full" />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerHaptic(6);
                      if (player.youtubeAutoplayBlocked) {
                        player.triggerManualYouTubePlay();
                      } else {
                        setMiniPopoutOpen(true);
                      }
                    }}
                    aria-label={
                      player.youtubeAutoplayBlocked
                        ? `${playActionVerb} untuk memutar`
                        : 'Perbesar Mode Video'
                    }
                    className="absolute inset-0 bg-black/25 hover:bg-black/40 flex items-end justify-center pb-0.5 cursor-pointer"
                  >
                    <span className="px-1.5 py-0.2 rounded-full bg-black/75 text-[8.5px] font-mono text-[var(--takt-accent)]">
                      {player.youtubeAutoplayBlocked ? 'PUTAR' : 'VIDEO'}
                    </span>
                  </button>
                </div>
              ) : (
                <div
                  onClick={() => {
                    triggerHaptic(6);
                    onSetExpanded(true);
                  }}
                  className="w-11 h-11 ml-1 rounded-full overflow-hidden border border-white/15 bg-[#0B0F0C] shrink-0 cursor-pointer"
                >
                  <TrackArtwork
                    track={track}
                    extraDataSaver={extraDataSaver}
                    isOfflineSaved={isOfflineSaved}
                    isActive
                    className="w-full h-full rounded-none"
                  />
                </div>
              )}

              <div
                onClick={() => {
                  triggerHaptic(6);
                  onSetExpanded(true);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSetExpanded(true);
                  }
                }}
                aria-label={`Buka layar penuh ${track.title}`}
                className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-white truncate leading-tight">
                    {track.title}
                  </p>
                  <p className="text-[11px] text-white/60 truncate mt-0.5 leading-tight">
                    {player.isLoading
                      ? `${player.playbackStatusText || 'Menyiapkan...'}${
                          player.loadingRemainingSec !== null
                            ? ` (${player.loadingRemainingSec}d)`
                            : ''
                        }`
                      : track.artist}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {player.isLoading ? (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      player.cancelPlaybackLoading();
                    }}
                    className="h-9 px-3 rounded-full bg-white/[0.1] hover:bg-white/[0.18] border border-white/[0.12] text-white text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Loader2 className="w-3 h-3 animate-spin text-[var(--takt-accent)]" />
                    <span>Batal</span>
                  </button>
                ) : player.youtubeAutoplayBlocked ? (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(10);
                      player.triggerManualYouTubePlay();
                    }}
                    className="h-9 px-3 rounded-full bg-[var(--takt-accent)] text-[#0B0F0C] text-[11px] font-bold inline-flex items-center gap-1 active:scale-95 transition-transform cursor-pointer"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    <span>Putar</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      player.togglePlayPause();
                    }}
                    aria-label={player.isPlaying ? 'Jeda' : 'Putar'}
                    className="w-11 h-11 rounded-full bg-[var(--takt-accent)] text-[#0B0F0C] flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
                  >
                    {player.isPlaying ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    )}
                  </button>
                )}
                {player.youtubeVideoActive && videoMode === 'hidden' && onUpdateVideoMode && (
                  <button
                    type="button"
                    onClick={() => onUpdateVideoMode('auto')}
                    className="h-8 px-2 rounded-full bg-white/[0.08] text-[10px] font-medium text-[var(--takt-accent)] cursor-pointer"
                  >
                    Tampilkan
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    player.nextTrack();
                  }}
                  aria-label="Lagu berikutnya"
                  className="w-10 h-10 rounded-full text-white/80 hover:text-white flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Razor-thin lime progress bar along bottom of pill */}
            <div className="h-[2.5px] w-full bg-white/[0.08]">
              <div
                className="h-full bg-[var(--takt-accent)] transition-[width] duration-150 ease-linear"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 1B. DESKTOP DOCKED TRANSPORT CONSOLE (md+) */}
      <AnimatePresence>
        {!expanded && (
          <motion.div
            key="takt-desktop-transport"
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 16, opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="hidden md:block fixed left-[236px] right-0 bottom-0 z-40 bg-[#141B16]/95 backdrop-blur-xl border-t border-white/[0.06]"
          >
            <div
              onClick={(e) => {
                if (player.duration <= 0) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                player.seekTo(ratio * player.duration);
              }}
              className="relative h-[3px] w-full bg-white/[0.08] cursor-pointer"
              role="presentation"
            >
              <div
                className="h-full bg-[var(--takt-accent)] transition-[width] duration-150 ease-linear"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="h-[76px] px-6 flex items-center justify-between gap-6">
              <div className="flex items-center gap-3.5 min-w-0 w-[30%] group">
                {/* 56x56px mini video pill docked near cover on desktop transport bar (never blocks lists!) */}
                {player.youtubeVideoActive && videoMode === 'auto' && !miniPopoutOpen ? (
                  <div className="relative w-[56px] h-[56px] rounded-2xl overflow-hidden border border-[var(--takt-accent)]/45 bg-black shrink-0">
                    <div ref={ytDesktopPillHostRef} className="w-full h-full" />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (player.youtubeAutoplayBlocked) {
                          player.triggerManualYouTubePlay();
                        } else {
                          setMiniPopoutOpen(true);
                        }
                      }}
                      title="Perbesar Mode Video (pintasan V)"
                      className="absolute inset-0 bg-black/20 hover:bg-black/45 flex items-end justify-center pb-0.5 cursor-pointer"
                    >
                      <span className="px-1.5 rounded-full bg-black/75 text-[8.5px] font-mono text-[var(--takt-accent)]">
                        {player.youtubeAutoplayBlocked ? 'KLIK' : 'VIDEO'}
                      </span>
                    </button>
                  </div>
                ) : (
                  <div
                    onClick={() => onSetExpanded(true)}
                    className="w-12 h-12 rounded-2xl overflow-hidden border border-white/10 bg-[#0B0F0C] shrink-0 cursor-pointer"
                  >
                    <TrackArtwork
                      track={track}
                      extraDataSaver={extraDataSaver}
                      isOfflineSaved={isOfflineSaved}
                      isActive
                      className="w-full h-full rounded-none"
                    />
                  </div>
                )}
                <div
                  onClick={() => onSetExpanded(true)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSetExpanded(true);
                    }
                  }}
                  className="min-w-0 flex-1 cursor-pointer"
                >
                  <p className="text-sm font-semibold text-white truncate group-hover:text-[var(--takt-accent)] transition-colors">
                    {track.title}
                  </p>
                  <p className="text-xs text-white/60 truncate mt-0.5">
                    {player.isLoading
                      ? `${player.playbackStatusText || 'Menyiapkan...'}${
                          player.loadingRemainingSec !== null
                            ? ` (${player.loadingRemainingSec} dtk)`
                            : ''
                        }`
                      : track.artist}
                  </p>
                </div>
              </div>

              <div className="flex flex-col items-center justify-center flex-1 max-w-[440px]">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={player.toggleShuffle}
                    aria-label="Mode acak"
                    aria-pressed={player.shuffle}
                    className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                      player.shuffle ? 'text-[var(--takt-accent)]' : 'text-white/60 hover:text-white'
                    }`}
                  >
                    <Shuffle className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={player.prevTrack}
                    aria-label="Trek sebelumnya"
                    className="w-9 h-9 rounded-full text-white hover:bg-white/[0.06] flex items-center justify-center cursor-pointer"
                  >
                    <SkipBack className="w-4 h-4 fill-current" />
                  </button>
                  {player.isLoading ? (
                    <button
                      type="button"
                      onClick={player.cancelPlaybackLoading}
                      className="h-10 px-4 rounded-full bg-white/[0.1] hover:bg-white/[0.16] border border-white/[0.14] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--takt-accent)]" />
                      <span>
                        Batal
                        {player.loadingRemainingSec !== null
                          ? ` (${player.loadingRemainingSec}d)`
                          : ''}
                      </span>
                    </button>
                  ) : player.youtubeAutoplayBlocked ? (
                    <button
                      type="button"
                      onClick={() => player.triggerManualYouTubePlay()}
                      className="h-10 px-4 rounded-full bg-[var(--takt-accent)] text-[#0B0F0C] takt-lime-glow text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>{playActionVerb} untuk memutar</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={player.togglePlayPause}
                      aria-label={player.isPlaying ? 'Jeda' : 'Putar'}
                      className="w-11 h-11 rounded-full bg-[var(--takt-accent)] text-[#0B0F0C] takt-lime-glow active:scale-95 transition-all flex items-center justify-center cursor-pointer"
                    >
                      {player.isPlaying ? (
                        <Pause className="w-4 h-4 fill-current" />
                      ) : (
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={player.nextTrack}
                    aria-label="Trek berikutnya"
                    className="w-9 h-9 rounded-full text-white hover:bg-white/[0.06] flex items-center justify-center cursor-pointer"
                  >
                    <SkipForward className="w-4 h-4 fill-current" />
                  </button>
                  <button
                    type="button"
                    onClick={player.cycleRepeat}
                    aria-label={`Ulang: ${player.repeat}`}
                    className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                      player.repeat !== 'off'
                        ? 'text-[var(--takt-accent)]'
                        : 'text-white/60 hover:text-white'
                    }`}
                  >
                    {player.repeat === 'one' ? (
                      <Repeat1 className="w-4 h-4" />
                    ) : (
                      <Repeat className="w-4 h-4" />
                    )}
                  </button>
                </div>
                <div className="flex items-center gap-2 font-mono text-[10px] takt-tabular text-white/60 mt-0.5">
                  <span className="text-white">{formatDuration(player.currentTime)}</span>
                  <span aria-hidden="true">/</span>
                  <span>{formatDuration(player.duration)}</span>
                  {connectionBadge && (
                    <span className="ml-1 inline-flex items-center gap-1 text-[var(--takt-accent)]/85">
                      <Wifi className="w-2.5 h-2.5" />
                      {connectionBadge}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 w-[30%]">
                <div className="hidden xl:flex items-center gap-2 w-28">
                  <button
                    type="button"
                    onClick={() => player.setVolume(player.volume > 0 ? 0 : 0.9)}
                    aria-label={player.volume > 0 ? 'Bisukan' : 'Aktifkan suara'}
                    className="text-white/60 hover:text-white cursor-pointer"
                  >
                    {player.volume === 0 ? (
                      <VolumeX className="w-4 h-4 text-[var(--takt-accent)]" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={player.volume}
                    onChange={(e) => player.setVolume(parseFloat(e.target.value))}
                    aria-label="Volume"
                    className="takt-range w-full"
                  />
                </div>

                <button
                  type="button"
                  onClick={onOpenEq}
                  aria-label="Buka Equalizer 5-Band"
                  className={`h-9 px-3 rounded-full border text-[11px] font-mono inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    player.eqEnabled
                      ? 'border-[var(--takt-accent)]/40 text-white bg-[var(--takt-accent)]/10'
                      : 'border-white/[0.08] text-white/60 hover:text-white'
                  }`}
                >
                  <Sliders className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
                  <span>EQ</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenQueue}
                  aria-label="Buka antrean putar"
                  className="w-9 h-9 rounded-full border border-white/[0.08] text-white/70 hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <ListMusic className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => onSetExpanded(true)}
                  aria-label="Perluas Now Playing"
                  className="w-9 h-9 rounded-full border border-white/[0.08] text-white hover:border-[var(--takt-accent)]/50 hover:text-[var(--takt-accent)] flex items-center justify-center cursor-pointer"
                >
                  <ChevronUp className="w-4 h-4" />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 2. B4 EXPANDED FULL-SCREEN NOW PLAYING ("Sedang Diputar") */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            key="takt-now-playing-expanded"
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 40 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-0 z-50 bg-[#0B0F0C] flex flex-col overflow-hidden"
            role="dialog"
            aria-modal="true"
            aria-label={t.nowPlayingTitle}
          >
            <div className="flex-1 overflow-y-auto no-scrollbar pb-28">
              <div className="max-w-[1100px] mx-auto lg:grid lg:grid-cols-12 lg:gap-10 lg:px-10 lg:py-8">
                {/* HERO FULL-BLEED COVER COLUMN */}
                <div className="lg:col-span-5 space-y-5">
                  <div
                    className={`relative w-full ${
                      playerVisualMode === 'cinema'
                        ? 'aspect-[4/4.6] sm:aspect-[16/10]'
                        : 'aspect-[4/4.2] sm:aspect-square'
                    } lg:rounded-[28px] overflow-hidden bg-[#141B16] transition-all duration-300`}
                    style={{
                      boxShadow: `0 20px 60px -24px ${safeAccentColor}40`,
                    }}
                    onDoubleClick={() => {
                      if (onToggleLike) {
                        triggerHaptic(10);
                        onToggleLike(track);
                      }
                    }}
                    onTouchStart={(e) => {
                      onExpandedHeaderTouchStart(e);
                      const touch = e.touches[0];
                      if (touch) artworkSwipeRef.current = { x: touch.clientX, y: touch.clientY };
                    }}
                    onTouchEnd={(e) => {
                      onExpandedHeaderTouchEnd(e);
                      const start = artworkSwipeRef.current;
                      artworkSwipeRef.current = null;
                      const touch = e.changedTouches[0];
                      if (!start || !touch) return;
                      const dx = touch.clientX - start.x;
                      const dy = touch.clientY - start.y;
                      if (Math.abs(dx) > 62 && Math.abs(dx) > Math.abs(dy) * 1.4) {
                        triggerHaptic(8);
                        if (dx < 0) player.nextTrack();
                        else player.prevTrack();
                        return;
                      }
                      const now = Date.now();
                      if (now - lastArtworkTapRef.current < 300 && onToggleLike) {
                        triggerHaptic(10);
                        onToggleLike(track);
                      }
                      lastArtworkTapRef.current = now;
                    }}
                  >
                    {(!player.youtubeVideoActive || videoMode === 'hidden') && (
                      playerVisualMode === 'vinyl' ? (
                        <div className="w-full h-full flex items-center justify-center bg-[radial-gradient(circle_at_center,rgba(184,224,74,0.16),#0C100D_72%)] p-8">
                          <div
                            className={`relative w-full max-w-[260px] aspect-square rounded-full p-6 bg-[repeating-radial-gradient(circle_at_center,#141B16_0px,#141B16_3px,#0B0F0C_4px,#0B0F0C_7px)] border border-white/15 shadow-[0_18px_50px_rgba(0,0,0,0.85)] ${
                              player.isPlaying ? 'animate-[spin_14s_linear_infinite]' : ''
                            }`}
                          >
                            <div className="w-full h-full rounded-full overflow-hidden border-2 border-[var(--takt-accent)]/40">
                              <TrackArtwork
                                track={track}
                                extraDataSaver={extraDataSaver}
                                isOfflineSaved={isOfflineSaved}
                                isActive
                                preferHd
                                size="lg"
                                className="w-full h-full rounded-full"
                              />
                            </div>
                            <span
                              aria-hidden="true"
                              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-[#0C100D] border-2 border-white/30"
                            />
                          </div>
                        </div>
                      ) : (
                        <TrackArtwork
                          track={track}
                          extraDataSaver={extraDataSaver}
                          isOfflineSaved={isOfflineSaved}
                          isActive
                          preferHd
                          size="lg"
                          className="w-full h-full rounded-none"
                        />
                      )
                    )}

                    {/* Visible >=200x200px YouTube Mode Video embedded cleanly in Now Playing cover area */}
                    {player.youtubeVideoActive && videoMode !== 'hidden' && (
                      <div className="w-full h-full min-h-[240px] bg-black relative">
                        <div ref={ytExpandedHostRef} className="w-full h-full" />
                        <div className="absolute left-4 right-4 bottom-4 flex items-center justify-between gap-2 pointer-events-none">
                          <span className="px-2.5 py-1 rounded-full bg-black/75 border border-[var(--takt-accent)]/40 text-[10.5px] font-mono text-[var(--takt-accent)] inline-flex items-center gap-1.5">
                            <Tv className="w-3 h-3" />
                            <span>Mode Video</span>
                          </span>
                          <div className="flex items-center gap-1.5 pointer-events-auto">
                            {supportsDocumentPip && (
                              <button
                                type="button"
                                onClick={() => void handleRequestDesktopPip()}
                                className="px-2.5 py-1 rounded-full bg-black/75 border border-white/15 text-[10.5px] text-white hover:border-[var(--takt-accent)]/50 cursor-pointer"
                              >
                                PiP
                              </button>
                            )}
                            {onUpdateVideoMode && (
                              <button
                                type="button"
                                onClick={() => onUpdateVideoMode('hidden')}
                                className="px-2.5 py-1 rounded-full bg-black/75 border border-white/15 text-[10.5px] text-white/80 hover:text-white cursor-pointer"
                              >
                                Sembunyikan
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Show "Tampilkan Video" pill when videoMode is hidden while YouTube engine is active */}
                    {player.youtubeVideoActive && videoMode === 'hidden' && onUpdateVideoMode && (
                      <button
                        type="button"
                        onClick={() => onUpdateVideoMode('auto')}
                        className="absolute left-4 bottom-4 z-10 px-3.5 py-1.5 rounded-full bg-black/75 border border-[var(--takt-accent)]/45 text-xs font-semibold text-[var(--takt-accent)] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Tv className="w-3.5 h-3.5" />
                        <span>Tampilkan Video</span>
                      </button>
                    )}

                    {/* Universal autoplay-blocked transparent overlay directly over YouTube iframe */}
                    {player.youtubeAutoplayBlocked && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(10);
                          player.triggerManualYouTubePlay();
                        }}
                        className="absolute inset-0 z-20 bg-black/55 hover:bg-black/45 backdrop-blur-xs flex items-center justify-center p-4 cursor-pointer"
                      >
                        <span className="px-5 py-3 rounded-full bg-[var(--takt-accent)] text-[#0B0F0C] font-bold text-sm inline-flex items-center gap-2 takt-lime-glow active:scale-95 transition-transform">
                          <Play className="w-4 h-4 fill-current" />
                          <span>{playActionVerb} untuk memutar</span>
                        </span>
                      </button>
                    )}

                    {/* Measured Gradient Scrim Top & Bottom */}
                    {!player.youtubeVideoActive && (
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-b from-[#0B0F0C]/65 via-transparent to-[#0B0F0C] pointer-events-none"
                      />
                    )}

                    {/* Top Floating Overlay Bar (Back · "Sedang Diputar" · Share & More) */}
                    <div
                      className="absolute top-0 inset-x-0 z-10 px-4 flex items-center justify-between gap-2"
                      style={{ paddingTop: 'max(14px, env(safe-area-inset-top, 14px))' }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          onSetExpanded(false);
                        }}
                        aria-label="Kembali"
                        className="w-11 h-11 rounded-full takt-glass-light text-white flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
                      >
                        <ChevronDown className="w-5 h-5" />
                      </button>

                      <span className="px-3.5 py-1.5 rounded-full takt-glass-light text-xs font-semibold text-white tracking-tight">
                        {t.nowPlayingTitle}
                      </span>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleShare}
                          aria-label="Bagikan lagu"
                          className="w-11 h-11 rounded-full takt-glass-light text-white flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
                        >
                          <Share2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenContextMenu(track)}
                          aria-label="Opsi lainnya"
                          className="w-11 h-11 rounded-full takt-glass-light text-white flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Centered Glass Pill Badge over Cover: Mode Switcher + "Visualizer" */}
                    {!player.youtubeVideoActive && (
                      <div className="absolute left-1/2 bottom-8 -translate-x-1/2 flex items-center gap-1.5 z-10">
                        <div className="inline-flex items-center p-0.5 rounded-full takt-glass border border-white/10">
                          {(
                            [
                              ['modern', 'Modern'],
                              ['vinyl', 'Vinyl'],
                              ['cinema', 'Cinema'],
                            ] as const
                          ).map(([mode, label]) => (
                            <button
                              key={mode}
                              type="button"
                              onClick={() => {
                                triggerHaptic(6);
                                setPlayerVisualMode(mode);
                              }}
                              className={`px-2.5 py-1 rounded-full text-[10.5px] font-semibold transition-colors cursor-pointer ${
                                playerVisualMode === mode
                                  ? 'bg-[var(--takt-accent)] text-[#0B0F0C]'
                                  : 'text-white/75 hover:text-white'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic(8);
                            setVisualizerFullscreen(true);
                          }}
                          aria-label="Buka Spectrum Visualizer layar penuh"
                          className="px-3.5 py-1.5 rounded-full takt-glass text-[11px] font-semibold text-white inline-flex items-center gap-1.5 hover:border-[var(--takt-accent)]/60 active:scale-95 transition-all cursor-pointer shadow-xl"
                        >
                          <AudioLines className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
                          <span>Visualizer</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Track Title, Artist, Heart & Live Status */}
                  <div className="px-5 lg:px-1 -mt-3 relative z-10 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight line-clamp-2">
                          {track.title}
                        </h2>
                        <div className="flex flex-wrap items-center gap-2 mt-1">
                          <p className="text-sm text-white/60 truncate">{track.artist}</p>
                          {connectionBadge && (
                            <span className="px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.08] font-mono text-[10px] text-white/70 inline-flex items-center gap-1">
                              <Wifi className="w-2.5 h-2.5 text-[var(--takt-accent)]" />
                              {connectionBadge}
                            </span>
                          )}
                        </div>
                        {(player.playbackStatusText || player.isLoading) && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-2">
                            <p className="text-[11.5px] text-[var(--takt-accent)] flex items-center gap-1.5">
                              {player.isLoading && <Loader2 className="w-3 h-3 animate-spin" />}
                              <span>
                                {player.playbackStatusText || 'Menyiapkan audio...'}
                                {player.isLoading && player.loadingRemainingSec !== null
                                  ? ` · ${player.loadingRemainingSec} dtk`
                                  : ''}
                              </span>
                            </p>
                            {player.isLoading && (
                              <button
                                type="button"
                                onClick={() => {
                                  triggerHaptic(6);
                                  player.cancelPlaybackLoading();
                                }}
                                className="px-2.5 py-0.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-[10.5px] font-medium text-white/85 cursor-pointer"
                              >
                                Batal
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {onToggleLike && (
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(8);
                              onToggleLike(track);
                            }}
                            aria-label={isLiked ? 'Hapus dari Disukai' : 'Tambahkan ke Disukai'}
                            className={`w-11 h-11 rounded-full border flex items-center justify-center transition-all cursor-pointer ${
                              isLiked
                                ? 'bg-[var(--takt-accent)]/15 border-[var(--takt-accent)]/50 text-[var(--takt-accent)]'
                                : 'bg-[#141B16] border-white/[0.08] text-white/70 hover:text-white'
                            }`}
                          >
                            <Heart className={`w-5 h-5 ${isLiked ? 'fill-current' : ''}`} />
                          </button>
                        )}
                        <div className="text-right">
                          <span className="font-display text-lg font-bold takt-tabular text-[var(--takt-accent)] block">
                            {formatDuration(player.duration)}
                          </span>
                          <span className="font-mono text-[10px] takt-tabular text-white/50">
                            {formatDuration(player.currentTime)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* One-time honest iPhone YouTube screen-on note (F1) */}
                    {showIosScreenNote && player.youtubeVideoActive && (
                      <div className="rounded-2xl bg-white/[0.04] border border-white/[0.10] px-3.5 py-2.5 flex items-center justify-between gap-2.5">
                        <p className="text-[11.5px] text-white/80 leading-snug">
                          Di iPhone, YouTube hanya berputar saat layar menyala. Sumber langsung (Audius, Jamendo, Radio) tetap berjalan saat layar mati.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            dismissIosScreenNote();
                            setShowIosScreenNote(false);
                          }}
                          className="shrink-0 h-7 px-2.5 rounded-full bg-white/[0.08] text-[11px] font-medium text-white/80 hover:text-white cursor-pointer"
                        >
                          Mengerti
                        </button>
                      </div>
                    )}

                    {/* Inline Actionable Playback Error Card */}
                    {player.error && (
                      <div className="rounded-2xl bg-amber-500/10 border border-amber-400/30 p-3.5 space-y-2.5">
                        <p className="text-xs text-amber-100 leading-relaxed">{player.error}</p>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(8);
                              player.retryCurrentTrack();
                            }}
                            className="h-8 px-3 rounded-full bg-[var(--takt-accent)] text-[#0B0F0C] text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>Coba lagi</span>
                          </button>
                          {player.loadingTimedOut && (
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic(8);
                                void player.extendLoadingTimeout(30);
                              }}
                              className="h-8 px-3 rounded-full bg-white/[0.10] hover:bg-white/[0.16] border border-[var(--takt-accent)]/35 text-[var(--takt-accent)] text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Clock className="w-3 h-3" />
                              <span>Tambah waktu +30 dtk</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(8);
                              player.playAlternateVersion();
                            }}
                            className="h-8 px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-white text-[11.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Radio className="w-3 h-3 text-[var(--takt-accent)]" />
                            <span>Putar versi lain</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* B4. ROW OF 4 INFO CARDS (BPM, Mood, Kualitas, Durasi) */}
                    <div className="grid grid-cols-4 gap-2">
                      <div className="rounded-[20px] bg-[#141B16] border border-white/[0.06] p-2.5 text-center space-y-1">
                        <Activity className="w-4 h-4 text-[var(--takt-accent)] mx-auto" />
                        <p className="font-mono text-xs font-semibold takt-tabular text-white truncate">
                          {psychProfile ? psychProfile.estimatedBpm : '—'}
                        </p>
                        <p className="text-[10px] text-white/55">BPM</p>
                      </div>

                      <div className="rounded-[20px] bg-[#141B16] border border-white/[0.06] p-2.5 text-center space-y-1">
                        <Heart className="w-4 h-4 text-[var(--takt-accent)] mx-auto" />
                        <p className="text-xs font-semibold text-white truncate">{shortMood}</p>
                        <p className="text-[10px] text-white/55">Mood</p>
                      </div>

                      <div className="rounded-[20px] bg-[#141B16] border border-white/[0.06] p-2.5 text-center space-y-1">
                        <Sparkles className="w-4 h-4 text-[var(--takt-accent)] mx-auto" />
                        <p className="text-[11px] font-semibold text-white truncate">
                          {qualityLabel}
                        </p>
                        <p className="text-[10px] text-white/55">Kualitas</p>
                      </div>

                      <div className="rounded-[20px] bg-[#141B16] border border-white/[0.06] p-2.5 text-center space-y-1">
                        <Clock className="w-4 h-4 text-[var(--takt-accent)] mx-auto" />
                        <p className="font-mono text-xs font-semibold takt-tabular text-white truncate">
                          {formatDuration(player.duration)}
                        </p>
                        <p className="text-[10px] text-white/55">Durasi</p>
                      </div>
                    </div>

                    {/* B4. SEEKBAR (Synced with Part A timing) */}
                    <div className="space-y-2 pt-1">
                      <div className="relative h-6 flex items-center">
                        <div className="w-full h-1.5 rounded-full bg-white/[0.12] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[var(--takt-accent)] transition-[width] duration-100 ease-linear"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={player.duration || 100}
                          step={0.5}
                          value={Math.min(player.currentTime, player.duration || 100)}
                          onChange={(e) => player.seekTo(parseFloat(e.target.value))}
                          aria-label="Geser posisi waktu lagu"
                          className="takt-range absolute inset-0 w-full h-full opacity-90"
                        />
                      </div>

                      <div className="flex items-center justify-between font-mono text-[11px] takt-tabular text-white/60">
                        <span className="text-white">{formatDuration(player.currentTime)}</span>
                        <span>{formatDuration(player.duration)}</span>
                      </div>
                    </div>

                    {/* B4. TRANSPORT CONTROLS (Shuffle · Prev · Large Lime Play/Pause · Next · Repeat) */}
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          player.toggleShuffle();
                        }}
                        aria-label="Mode acak"
                        aria-pressed={player.shuffle}
                        className={`min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                          player.shuffle
                            ? 'text-[var(--takt-accent)] bg-[var(--takt-accent)]/12'
                            : 'text-white/60 hover:text-white'
                        }`}
                      >
                        <Shuffle className="w-5 h-5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(8);
                          player.prevTrack();
                        }}
                        aria-label="Trek sebelumnya"
                        className="w-12 h-12 rounded-full bg-[#141B16] border border-white/[0.08] text-white active:scale-95 flex items-center justify-center transition-transform cursor-pointer"
                      >
                        <SkipBack className="w-5 h-5 fill-current" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(10);
                          player.togglePlayPause();
                        }}
                        aria-label={player.isPlaying ? 'Jeda' : 'Putar'}
                        className="w-16 h-16 rounded-full bg-[var(--takt-accent)] text-[#0B0F0C] takt-lime-glow active:scale-95 transition-transform flex items-center justify-center cursor-pointer"
                      >
                        {player.isLoading ? (
                          <Loader2 className="w-7 h-7 animate-spin" />
                        ) : player.isPlaying ? (
                          <Pause className="w-7 h-7 fill-current" />
                        ) : (
                          <Play className="w-7 h-7 fill-current ml-1" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(8);
                          player.nextTrack();
                        }}
                        aria-label="Trek berikutnya"
                        className="w-12 h-12 rounded-full bg-[#141B16] border border-white/[0.08] text-white active:scale-95 flex items-center justify-center transition-transform cursor-pointer"
                      >
                        <SkipForward className="w-5 h-5 fill-current" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          player.cycleRepeat();
                        }}
                        aria-label={`Ulang: ${player.repeat}`}
                        className={`min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                          player.repeat !== 'off'
                            ? 'text-[var(--takt-accent)] bg-[var(--takt-accent)]/12'
                            : 'text-white/60 hover:text-white'
                        }`}
                      >
                        {player.repeat === 'one' ? (
                          <Repeat1 className="w-5 h-5" />
                        ) : (
                          <Repeat className="w-5 h-5" />
                        )}
                      </button>
                    </div>

                    {/* Compact Utility Icons Row (EQ · Speed · +15s Intro · Sleep · Serupa) */}
                    <div className="grid grid-cols-5 gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          onOpenEq();
                        }}
                        aria-label="Equalizer 5-Band"
                        className={`min-h-[40px] px-2 rounded-full border text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                          player.eqEnabled
                            ? 'border-[var(--takt-accent)]/40 bg-[var(--takt-accent)]/10 text-[var(--takt-accent)]'
                            : 'border-white/[0.06] bg-[#141B16] text-white/70'
                        }`}
                      >
                        <Sliders className="w-3.5 h-3.5 shrink-0" />
                        <span>EQ</span>
                      </button>

                      <button
                        type="button"
                        onClick={cyclePlaybackSpeed}
                        aria-label="Kecepatan putar"
                        className={`min-h-[40px] px-2 rounded-full border text-[11px] font-mono takt-tabular font-medium inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                          (player.playbackRate ?? 1) !== 1
                            ? 'border-[var(--takt-accent)]/40 bg-[var(--takt-accent)]/10 text-[var(--takt-accent)]'
                            : 'border-white/[0.06] bg-[#141B16] text-white/70'
                        }`}
                      >
                        <Gauge className="w-3.5 h-3.5 shrink-0" />
                        <span>{player.playbackRate ?? 1}×</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          player.skipIntro(15);
                        }}
                        aria-label="Lewati intro 15 detik"
                        title="Lewati intro (+15 detik)"
                        className="min-h-[40px] px-2 rounded-full border border-white/[0.06] bg-[#141B16] hover:border-[var(--takt-accent)]/50 text-[11px] font-mono text-white/75 inline-flex items-center justify-center gap-1 transition-colors cursor-pointer"
                      >
                        <FastForward className="w-3.5 h-3.5 text-[var(--takt-accent)] shrink-0" />
                        <span>+15s</span>
                      </button>

                      <button
                        type="button"
                        onClick={cycleSleepTimer}
                        aria-label="Timer tidur"
                        className={`min-h-[40px] px-2 rounded-full border text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                          player.sleepTimerMinutes !== null
                            ? 'border-[var(--takt-accent)]/40 bg-[var(--takt-accent)]/10 text-[var(--takt-accent)]'
                            : 'border-white/[0.06] bg-[#141B16] text-white/70'
                        }`}
                      >
                        <Moon className="w-3.5 h-3.5 shrink-0" />
                        <span className="takt-tabular truncate">{sleepBadgeText}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(8);
                          onSetExpanded(false);
                          onFindSimilarByPsychology(track);
                        }}
                        aria-label="Cari lagu serupa"
                        className="min-h-[40px] px-2 rounded-full border border-white/[0.06] bg-[#141B16] hover:border-[var(--takt-accent)]/50 text-[11px] font-medium text-white/80 inline-flex items-center justify-center gap-1 transition-colors cursor-pointer"
                      >
                        <Radio className="w-3.5 h-3.5 text-[var(--takt-accent)] shrink-0" />
                        <span className="truncate">Serupa</span>
                      </button>
                    </div>

                    {/* OMEGA Live Quick Actions (TAKT Studio · Kirim DM · Mode Berkendara) */}
                    {(onOpenStudio || onOpenSocial || onOpenDriving) && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {onOpenStudio && (
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(6);
                              onOpenStudio();
                            }}
                            className="flex-1 min-h-[34px] px-3 rounded-full bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.08] text-[11px] font-medium text-[var(--takt-accent)] cursor-pointer"
                          >
                            Buat Poster / Story
                          </button>
                        )}
                        {onOpenSocial && (
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(6);
                              onOpenSocial();
                            }}
                            className="flex-1 min-h-[34px] px-3 rounded-full bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.08] text-[11px] font-medium text-white/85 cursor-pointer"
                          >
                            Kirim ke TAKT DM
                          </button>
                        )}
                        {onOpenDriving && (
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(6);
                              onOpenDriving();
                            }}
                            className="min-h-[34px] px-3 rounded-full bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.08] text-[11px] font-medium text-white/75 cursor-pointer"
                          >
                            Berkendara
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* RIGHT / LOWER COLUMN: SEGMENTED TABS (Lirik | Antrean | Mood) */}
                <div className="lg:col-span-7 px-5 lg:px-0 mt-6 lg:mt-0 flex flex-col space-y-4">
                  {/* B4. Segmented Pill Tabs */}
                  <div
                    role="tablist"
                    aria-label="Detail lagu"
                    className="grid grid-cols-3 gap-1 p-1 rounded-full bg-[#141B16] border border-white/[0.06]"
                  >
                    {(
                      [
                        { id: 'lyrics', label: 'Lirik' },
                        { id: 'queue', label: `Antrean (${player.queue.length})` },
                        { id: 'mood', label: 'Mood' },
                      ] as const
                    ).map((tab) => {
                      const active = activeSubTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => {
                            triggerHaptic(6);
                            setActiveSubTab(tab.id);
                          }}
                          className={`min-h-[40px] rounded-full text-xs font-semibold transition-all duration-200 cursor-pointer ${
                            active
                              ? 'bg-[var(--takt-accent)] text-[#0B0F0C]'
                              : 'text-white/60 hover:text-white'
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* TAB CONTENT CARD */}
                  <div className="rounded-[26px] bg-[#141B16] border border-white/[0.06] p-5 min-h-[280px] lg:min-h-[460px] flex flex-col">
                    {activeSubTab === 'lyrics' && (
                      <div className="flex-1 flex flex-col">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
                          <span className="text-xs font-medium text-white/70">
                            {player.lyrics?.fromOffline
                              ? 'Lirik Offline Tersimpan'
                              : player.lyrics?.synced?.length
                                ? `${player.lyrics.synced.length} baris tersinkron${enhancedSampleLineCount > 0 ? ' · Karaoke' : ''}`
                                : 'LRCLIB'}
                          </span>
                          <div className="flex items-center gap-2">
                            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/[0.08] text-[10.5px] font-mono text-white/75">
                              <span>Kunci {transposeChord('C', chordTranspose)}</span>
                              <button
                                type="button"
                                onClick={() => setChordTranspose((v) => v - 1)}
                                className="px-1 hover:text-[var(--takt-accent)] cursor-pointer"
                                aria-label="Turunkan nada chord"
                              >
                                −
                              </button>
                              <button
                                type="button"
                                onClick={() => setChordTranspose((v) => v + 1)}
                                className="px-1 hover:text-[var(--takt-accent)] cursor-pointer"
                                aria-label="Naikkan nada chord"
                              >
                                +
                              </button>
                              <span className="text-white/45">
                                Capo {computeCapoFret(chordTranspose)}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic(6);
                                saveTimedMoment({
                                  trackId: track.id,
                                  title: track.title,
                                  artist: track.artist,
                                  positionSec: Math.floor(player.currentTime),
                                  note: `Momen favorit di ${formatDuration(player.currentTime)}`,
                                });
                                setMomentSavedNote(`Tersimpan di ${formatDuration(player.currentTime)}`);
                                window.setTimeout(() => setMomentSavedNote(null), 2400);
                              }}
                              className="px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[10.5px] font-medium text-white/80 cursor-pointer"
                            >
                              {momentSavedNote || 'Tandai Momen'}
                            </button>
                            {(player.lyrics?.synced?.length || player.lyrics?.plain) && (
                              <button
                                type="button"
                                onClick={() => {
                                  triggerHaptic(6);
                                  setLyricsFullscreen(true);
                                }}
                                aria-label="Buka lirik layar penuh"
                                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--takt-accent)] hover:underline cursor-pointer"
                              >
                                <Maximize2 className="w-3.5 h-3.5" />
                                <span>Layar Penuh</span>
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="flex-1 max-h-[340px] lg:max-h-[420px] overflow-y-auto py-4 space-y-4 no-scrollbar">
                          {player.lyricsLoading ? (
                            <div className="h-48 flex flex-col items-center justify-center gap-2 text-center">
                              <Loader2 className="w-5 h-5 animate-spin text-[var(--takt-accent)]" />
                              <p className="text-xs text-white/60">Memuat lirik tersinkron...</p>
                            </div>
                          ) : player.lyrics?.synced && player.lyrics.synced.length > 0 ? (
                            player.lyrics.synced.map((line, idx) => {
                              const isActive = idx === activeLyricIndex;
                              const isPast = idx < activeLyricIndex;
                              return (
                                <button
                                  key={`${line.time}-${idx}`}
                                  ref={isActive ? activeLyricRef : null}
                                  type="button"
                                  onClick={() => {
                                    triggerHaptic(6);
                                    player.seekTo(line.time);
                                  }}
                                  className="w-full text-left flex items-baseline gap-3.5 transition-all duration-200 cursor-pointer group"
                                >
                                  <span
                                    className={`font-mono text-[10px] takt-tabular shrink-0 w-9 ${
                                      isActive ? 'text-[var(--takt-accent)] font-semibold' : 'text-white/35'
                                    }`}
                                  >
                                    {formatDuration(line.time)}
                                  </span>
                                  <span
                                    className={`block leading-snug transition-all duration-200 ${
                                      isActive
                                        ? 'font-display text-xl sm:text-2xl font-bold text-[var(--takt-accent)]'
                                        : isPast
                                          ? 'text-base text-white/35 group-hover:text-white/65'
                                          : 'text-base text-white/65 group-hover:text-white'
                                    }`}
                                  >
                                    {line.text}
                                  </span>
                                </button>
                              );
                            })
                          ) : player.lyrics?.plain ? (
                            <div className="whitespace-pre-line text-sm sm:text-base leading-relaxed text-white/80">
                              {player.lyrics.plain}
                            </div>
                          ) : (
                            <div className="h-48 flex flex-col items-center justify-center text-center px-4">
                              <p className="font-display text-lg font-semibold text-white">
                                {player.lyrics?.instrumental
                                  ? 'Komposisi Instrumental'
                                  : 'Lirik belum tersedia'}
                              </p>
                              <p className="mt-1.5 text-xs text-white/55 max-w-xs">
                                Nikmati audio penuh melalui jalur 5-Band Equalizer &amp; Visualizer.
                              </p>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {activeSubTab === 'queue' && (
                      <div className="flex-1 flex flex-col space-y-3">
                        <div className="flex items-center justify-between pb-2 border-b border-white/[0.06]">
                          <span className="text-xs font-medium text-white/70 takt-tabular">
                            {player.queue.length} trek dalam antrean
                          </span>
                          {player.queue.length > 1 && (
                            <button
                              type="button"
                              onClick={player.clearQueue}
                              className="text-xs font-medium text-white/60 hover:text-[var(--takt-accent)] cursor-pointer"
                            >
                              Bersihkan
                            </button>
                          )}
                        </div>

                        <div className="max-h-[340px] lg:max-h-[420px] overflow-y-auto divide-y divide-white/[0.06] no-scrollbar">
                          {player.queue.length === 0 ? (
                            <p className="py-10 text-center text-xs text-white/55">
                              Antrean kosong.
                            </p>
                          ) : (
                            player.queue.map((qTrack, idx) => {
                              const isCurrent = idx === player.queueIndex;
                              const saved = offlineIds.has(qTrack.id);
                              return (
                                <div
                                  key={`${qTrack.id}-${idx}`}
                                  className="flex items-center gap-3 py-2.5"
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      isCurrent
                                        ? player.togglePlayPause()
                                        : player.jumpToQueueIndex(idx)
                                    }
                                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                                  >
                                    <span
                                      className={`font-mono text-xs takt-tabular w-6 shrink-0 ${
                                        isCurrent ? 'text-[var(--takt-accent)]' : 'text-white/40'
                                      }`}
                                    >
                                      {isCurrent ? (
                                        player.isPlaying ? (
                                          <Pause className="w-3.5 h-3.5 fill-current" />
                                        ) : (
                                          <Play className="w-3.5 h-3.5 fill-current" />
                                        )
                                      ) : (
                                        String(idx + 1).padStart(2, '0')
                                      )}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                      <p
                                        className={`text-sm font-medium truncate ${
                                          isCurrent ? 'text-[var(--takt-accent)]' : 'text-white'
                                        }`}
                                      >
                                        {qTrack.title}
                                      </p>
                                      <p className="text-xs text-white/55 truncate">
                                        {qTrack.artist}
                                        {saved ? ' · Offline' : ''}
                                      </p>
                                    </div>
                                  </button>

                                  <span className="font-mono text-[11px] takt-tabular text-white/55 shrink-0">
                                    {formatDuration(qTrack.duration)}
                                  </span>

                                  {!isCurrent && (
                                    <button
                                      type="button"
                                      onClick={() => player.removeFromQueue(idx)}
                                      aria-label={`Hapus ${qTrack.title}`}
                                      className="w-8 h-8 rounded-full hover:bg-red-500/10 text-white/45 hover:text-red-400 flex items-center justify-center cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}

                    {activeSubTab === 'mood' && psychProfile && (
                      <div className="flex-1 flex flex-col justify-between space-y-5">
                        <div className="space-y-4">
                          <div>
                            <p className="text-xs text-white/55">Analisis Psikologi Musik</p>
                            <h3 className="font-display text-2xl font-bold text-white mt-0.5">
                              {psychProfile.quadrantLabel}
                            </h3>
                            <p className="text-xs text-white/60 mt-1">
                              Estimasi tempo {psychProfile.estimatedBpm} BPM · Genre {track.genre}
                            </p>
                          </div>

                          <div className="space-y-3">
                            <div className="space-y-1.5">
                              <div className="flex justify-between text-xs">
                                <span className="text-white/60">Valensi (Positivitas Mood)</span>
                                <span className="font-mono takt-tabular text-[var(--takt-accent)] font-semibold">
                                  {Math.round(psychProfile.valence * 100)}%
                                </span>
                              </div>
                              <div className="h-2 rounded-full bg-white/[0.08] overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-[var(--takt-accent)]"
                                  style={{ width: `${Math.round(psychProfile.valence * 100)}%` }}
                                />
                              </div>
                            </div>

                            <div className="space-y-1.5">
                              <div className="flex justify-between text-xs">
                                <span className="text-white/60">Arousal (Intensitas Energi)</span>
                                <span className="font-mono takt-tabular text-white font-semibold">
                                  {Math.round(psychProfile.arousal * 100)}%
                                </span>
                              </div>
                              <div className="h-2 rounded-full bg-white/[0.08] overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-white/80"
                                  style={{ width: `${Math.round(psychProfile.arousal * 100)}%` }}
                                />
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="space-y-3">
                          <Suspense
                            fallback={
                              <div className="h-[54px] w-full rounded-2xl bg-white/[0.04] animate-pulse" />
                            }
                          >
                            <SpectrumVisualizer
                              getAnalyserNode={player.getAnalyserNode}
                              isPlaying={player.isPlaying}
                              dspMode={player.dspMode}
                              eqGains={player.eqGains}
                              eqEnabled={player.eqEnabled}
                              height={54}
                              barCount={36}
                            />
                          </Suspense>

                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(8);
                              onSetExpanded(false);
                              onFindSimilarByPsychology(track);
                            }}
                            className="w-full min-h-[44px] rounded-full bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-semibold text-white inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                          >
                            <Radio className="w-4 h-4 text-[var(--takt-accent)]" />
                            <span>Mulai Radio Serupa ({psychProfile.quadrantLabel})</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* B4. STICKY BOTTOM TWO WIDE ACTION BUTTONS ("Tambah ke Playlist" + "Simpan Offline") */}
            <div
              className="fixed bottom-0 inset-x-0 z-10 px-4 pt-3 bg-gradient-to-t from-[#0B0F0C] via-[#0B0F0C]/95 to-transparent"
              style={{ paddingBottom: 'max(14px, env(safe-area-inset-bottom, 14px))' }}
            >
              <div className="max-w-[1100px] mx-auto grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    onOpenContextMenu(track);
                  }}
                  className="min-h-[50px] px-4 rounded-full bg-[#141B16] hover:bg-[#1B241E] border border-white/[0.1] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.97] transition-all cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4 text-[var(--takt-accent)] shrink-0" />
                  <span className="truncate">{t.addToPlaylist}</span>
                </button>

                {isOfflineSaved ? (
                  <button
                    type="button"
                    disabled
                    className="min-h-[50px] px-4 rounded-full bg-[var(--takt-accent)]/15 border border-[var(--takt-accent)]/40 text-[var(--takt-accent)] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    <Check className="w-4 h-4 shrink-0" />
                    <span className="truncate">{t.savedOffline}</span>
                  </button>
                ) : downloadState?.status === 'downloading' ? (
                  <button
                    type="button"
                    onClick={() => onCancelDownload?.(track.id)}
                    className="min-h-[50px] px-4 rounded-full bg-[#141B16] border border-[var(--takt-accent)]/50 text-[var(--takt-accent)] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span className="font-mono takt-tabular">
                      {downloadState.progress}% · Batal
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(10);
                      onDownloadTrack(track);
                    }}
                    className="min-h-[50px] px-4 rounded-full bg-[var(--takt-accent)] text-[#0B0F0C] takt-lime-glow text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 active:scale-[0.97] transition-all cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span className="truncate">{t.saveOffline}</span>
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* FULL-SCREEN SPECTRUM VISUALIZER MODAL (from "Visualizer" badge on cover) */}
      <AnimatePresence>
        {visualizerFullscreen && (
          <motion.div
            key="takt-fullscreen-visualizer"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[60] bg-[#0B0F0C]/98 backdrop-blur-2xl flex flex-col justify-between p-5 pt-safe pb-safe"
            role="dialog"
            aria-modal="true"
            aria-label="Spectrum Visualizer Layar Penuh"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs text-[var(--takt-accent)] font-medium">Live Spectrum</p>
                <h3 className="font-display text-lg font-bold text-white truncate">
                  {track.title}
                </h3>
                <p className="text-xs text-white/60 truncate">{track.artist}</p>
              </div>
              <button
                type="button"
                onClick={() => setVisualizerFullscreen(false)}
                aria-label="Tutup Visualizer"
                className="w-11 h-11 rounded-full bg-[#141B16] border border-white/10 text-white flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="my-auto py-8">
              <Suspense
                fallback={
                  <div className="h-[260px] w-full rounded-3xl bg-white/[0.04] animate-pulse" />
                }
              >
                <SpectrumVisualizer
                  getAnalyserNode={player.getAnalyserNode}
                  isPlaying={player.isPlaying}
                  dspMode={player.dspMode}
                  eqGains={player.eqGains}
                  eqEnabled={player.eqEnabled}
                  height={260}
                  barCount={48}
                />
              </Suspense>
            </div>

            <div className="flex items-center justify-center gap-5 pb-4">
              <button
                type="button"
                onClick={player.prevTrack}
                aria-label="Sebelumnya"
                className="w-12 h-12 rounded-full bg-[#141B16] border border-white/10 text-white flex items-center justify-center cursor-pointer"
              >
                <SkipBack className="w-5 h-5 fill-current" />
              </button>
              <button
                type="button"
                onClick={player.togglePlayPause}
                aria-label={player.isPlaying ? 'Jeda' : 'Putar'}
                className="w-16 h-16 rounded-full bg-[var(--takt-accent)] text-[#0B0F0C] takt-lime-glow flex items-center justify-center cursor-pointer"
              >
                {player.isPlaying ? (
                  <Pause className="w-7 h-7 fill-current" />
                ) : (
                  <Play className="w-7 h-7 fill-current ml-1" />
                )}
              </button>
              <button
                type="button"
                onClick={player.nextTrack}
                aria-label="Berikutnya"
                className="w-12 h-12 rounded-full bg-[#141B16] border border-white/10 text-white flex items-center justify-center cursor-pointer"
              >
                <SkipForward className="w-5 h-5 fill-current" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* C3. FULL-SCREEN SYNCHRONIZED LYRICS OVERLAY (Tap line to seek) */}
      <AnimatePresence>
        {lyricsFullscreen && (
          <motion.div
            key="takt-fullscreen-lyrics"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ duration: 0.22 }}
            className="fixed inset-0 z-[60] bg-[#0B0F0C]/98 backdrop-blur-2xl flex flex-col p-5 pt-safe pb-safe"
            role="dialog"
            aria-modal="true"
            aria-label="Lirik Tersinkron Layar Penuh"
          >
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/[0.06] shrink-0">
              <div className="min-w-0">
                <p className="text-xs text-[var(--takt-accent)] font-medium">Lirik Tersinkron</p>
                <h3 className="font-display text-xl font-bold text-white truncate">
                  {track.title}
                </h3>
                <p className="text-xs text-white/60 truncate">{track.artist}</p>
              </div>
              <button
                type="button"
                onClick={() => setLyricsFullscreen(false)}
                aria-label="Tutup lirik layar penuh"
                className="w-11 h-11 rounded-full bg-[#141B16] border border-white/10 text-white flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-8 space-y-6 no-scrollbar max-w-2xl mx-auto w-full">
              {player.lyrics?.synced && player.lyrics.synced.length > 0 ? (
                player.lyrics.synced.map((line, idx) => {
                  const isActive = idx === activeLyricIndex;
                  const isPast = idx < activeLyricIndex;
                  return (
                    <button
                      key={`fs-${line.time}-${idx}`}
                      ref={isActive ? activeLyricRef : null}
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        player.seekTo(line.time);
                      }}
                      className="w-full text-left flex items-baseline gap-4 transition-all duration-200 cursor-pointer"
                    >
                      <span
                        className={`font-mono text-xs takt-tabular w-11 shrink-0 ${
                          isActive ? 'text-[var(--takt-accent)] font-semibold' : 'text-white/30'
                        }`}
                      >
                        {formatDuration(line.time)}
                      </span>
                      <span
                        className={`font-display leading-snug transition-all duration-200 ${
                          isActive
                            ? 'text-3xl sm:text-4xl font-bold text-[var(--takt-accent)]'
                            : isPast
                              ? 'text-xl sm:text-2xl font-medium text-white/30 hover:text-white/60'
                              : 'text-xl sm:text-2xl font-medium text-white/60 hover:text-white'
                        }`}
                      >
                        {line.text}
                      </span>
                    </button>
                  );
                })
              ) : (
                <div className="whitespace-pre-line font-display text-2xl leading-relaxed text-white/85">
                  {player.lyrics?.plain || 'Lirik belum tersedia.'}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-white/[0.06] flex items-center justify-between gap-4 max-w-2xl mx-auto w-full shrink-0">
              <span className="font-mono text-xs takt-tabular text-white/60">
                {formatDuration(player.currentTime)} / {formatDuration(player.duration)}
              </span>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  player.togglePlayPause();
                }}
                aria-label={player.isPlaying ? 'Jeda' : 'Putar'}
                className="w-12 h-12 rounded-full bg-[var(--takt-accent)] text-[#0B0F0C] takt-lime-glow flex items-center justify-center cursor-pointer"
              >
                {player.isPlaying ? (
                  <Pause className="w-5 h-5 fill-current" />
                ) : (
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                )}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
