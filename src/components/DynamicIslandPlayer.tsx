import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  AudioLines,
  Ban,
  Car,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Disc3,
  Download,
  FastForward,
  FileText,
  Gauge,
  Headphones,
  Heart,
  ListMusic,
  ListPlus,
  Loader2,
  Maximize2,
  MessageCircle,
  MessageSquareQuote,
  Moon,
  MoreHorizontal,
  Music2,
  PanelRight,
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
  SlidersHorizontal,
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
import { XKilatLoader } from './XKilatLoader';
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
  buildKaraokeLinesFromLyrics,
  computeCapoFret,
  getTrackTimedMoments,
  parseEnhancedLrc,
  saveTimedMoment,
  transposeChord,
  type TimedMoment,
} from '../services/lyricsAndChords';
import {
  cleanLyricQueryTitle,
  computeSeekTimeForLyricSec,
  findActiveLyricIndex,
  formatOffsetLabel,
  isLikelyRemixTrack,
} from '../services/lyricsEngine';
import { LyricsFullscreenView } from './LyricsFullscreenView';
import { SmartStudyPomodoroBar } from './player/SmartStudyPomodoroBar';
import { KaraokeSingleLineStrip } from './player/KaraokeSingleLineStrip';
import { AdaptiveAmbientBackdrop } from './lyrics/AdaptiveAmbientBackdrop';
import { cleanDisplayTrackTitle } from '../services/lyrics/match';
import { extractPrimaryArtistName } from '../services/metadataEnricher';
import {
  dismissIosScreenNote,
  hasDismissedIosScreenNote,
  isIosSafariOrStandalone,
  shouldForceVisibleYouTubeIframe,
} from '../player/iosPlayback';
import { TrackArtwork } from './TrackArtwork';
import {
  getElasticArtworkMotionProps,
  getElasticPlayerMotionProps,
  isReducedMotionPreferred,
} from './transitions/RefourxPageTransition';
import { BeatMicroAura, LiveMiniWaveform } from './BeatReactiveVisuals';
import {
  LiquidGlassSurface,
  shouldDisableLiquidGlass,
  usePrefersReducedMotion,
} from './LiquidGlassSurface';
import { blockTrack, type BlockMode } from '../features/v10/songBlocker/blockerEngine';
import { BlockTrackChoiceMenu } from '../features/v10/songBlocker/BlockTrackChoicePopover';
import {
  PRECISION_SPEED_STEPS,
  clampMiniSwipeOffset,
  computeAbLoopBarPercentages,
  computeMiniSwipeOutcome,
  computeNextAbLoopStep,
  formatSpeedLabel,
} from '../player/playbackControls';
import { usePlaybackClock } from '../player/playbackClockStore';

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
  onOpenBooster?: () => void;
  onOpenContextMenu: (track: Track) => void;
  onFindSimilarByPsychology: (track: Track) => void;
  onShareTrack?: (track: Track) => void;
  onOpenSongClipStory?: (track: Track) => void;
  onOpenStudio?: (initialLyrics?: string[]) => void;
  onOpenSocial?: () => void;
  onShareMomentToDm?: (moment: TimedMoment) => void;
  onOpenDriving?: () => void;
  onOpenArtist?: (artistName: string) => void;
  onBlockTrack?: (track: Track, mode: BlockMode) => void;
  /** Desktop collapsible Right Dock (Lirik & Antrean) controls */
  rightDockOpen?: boolean;
  onToggleRightDock?: () => void;
  /** Desktop left sidebar collapsed state so floating dock centers inside main workspace */
  sidebarCollapsed?: boolean;
  /** Battery saver flag to pause animated ambient backdrop */
  batterySaver?: boolean;
}

const SLEEP_CYCLE: SleepTimerMinutes[] = [null, 15, 30, 60];
const SPEED_CYCLE: readonly number[] = PRECISION_SPEED_STEPS;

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
  onOpenBooster,
  onOpenContextMenu,
  onFindSimilarByPsychology,
  onShareTrack,
  onOpenSongClipStory,
  onOpenStudio,
  onOpenSocial,
  onShareMomentToDm,
  onOpenDriving,
  onOpenArtist,
  onBlockTrack,
  rightDockOpen = false,
  onToggleRightDock,
  sidebarCollapsed = false,
  batterySaver = false,
}) => {
  const t = getTranslations(language);
  const reducedMotion = usePrefersReducedMotion();
  const isGlassFallback = shouldDisableLiquidGlass({
    batterySaver,
    extraDataSaver,
    reducedMotion,
  });
  const [activeSubTab, setActiveSubTab] = useState<'lyrics' | 'queue' | 'mood'>('lyrics');
  const [playerVisualMode, setPlayerVisualMode] = useState<'modern' | 'edge' | 'vinyl'>('modern');
  const [inlineTunerOpen, setInlineTunerOpen] = useState(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [moreSheetBlockPicker, setMoreSheetBlockPicker] = useState(false);
  const [momentSavedNote, setMomentSavedNote] = useState<string | null>(null);
  const [momentsVersion, setMomentsVersion] = useState(0);
  const [visualizerFullscreen, setVisualizerFullscreen] = useState(false);
  const [lyricsFullscreen, setLyricsFullscreen] = useState(false);
  const [showExpandedVideo, setShowExpandedVideo] = useState(false);
  const [showInlineChords, setShowInlineChords] = useState(false);
  const [chordTranspose, setChordTranspose] = useState(0);
  const [connectionBadge, setConnectionBadge] = useState<string | null>(() => readConnectionBadge());
  const [miniPopoutOpen, setMiniPopoutOpen] = useState(false);
  const [miniDismissed, setMiniDismissed] = useState(false);
  const [speedPopoverOpen, setSpeedPopoverOpen] = useState(false);
  const [miniSwipeX, setMiniSwipeX] = useState(0);
  const [miniSwipeDragging, setMiniSwipeDragging] = useState(false);
  const [heartBurstId, setHeartBurstId] = useState(0);

  useEffect(() => {
    setMiniDismissed(false);
  }, [player.currentTrack?.id, player.isPlaying]);

  useEffect(() => {
    if (!expanded) setSpeedPopoverOpen(false);
  }, [expanded]);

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
  const [showRemainingTime, setShowRemainingTime] = useState(true);

  const activeLyricRef = useRef<HTMLButtonElement | null>(null);
  const miniTouchStartRef = useRef<{ x: number; y: number; axis: 'none' | 'x' | 'y' } | null>(null);
  const miniSwipedRef = useRef(false);
  const expandedTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  const speedPopoverRef = useRef<HTMLDivElement | null>(null);
  const heartBurstTimerRef = useRef<number | null>(null);
  const ytExpandedHostRef = useRef<HTMLDivElement | null>(null);
  const ytMobilePillHostRef = useRef<HTMLDivElement | null>(null);
  const ytDesktopPillHostRef = useRef<HTMLDivElement | null>(null);
  const ytPopoutHostRef = useRef<HTMLDivElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);

  // Close precision speed popover on outside click or Escape key
  useEffect(() => {
    if (!speedPopoverOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (speedPopoverRef.current && !speedPopoverRef.current.contains(e.target as Node)) {
        setSpeedPopoverOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSpeedPopoverOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [speedPopoverOpen]);

  useEffect(() => {
    return () => {
      if (heartBurstTimerRef.current !== null) {
        window.clearTimeout(heartBurstTimerRef.current);
      }
    };
  }, []);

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

  // Lock underlying page scroll while Expanded Now Playing is open
  useEffect(() => {
    if (!expanded || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [expanded]);

  // Reset to clean Audio Mode if global videoMode preference is switched to hidden
  useEffect(() => {
    if (videoMode === 'hidden') {
      setShowExpandedVideo(false);
    }
  }, [videoMode]);

  // Attach YouTube IFrame cleanly based on Video Mode preference & viewport (NEVER hidden on iOS when active!)
  const { attachYouTubeHost } = player;
  useEffect(() => {
    const forceIosVisible = shouldForceVisibleYouTubeIframe(isIosDevice, player.youtubeVideoActive);
    if (!player.youtubeVideoActive || (videoMode === 'hidden' && !forceIosVisible)) {
      attachYouTubeHost(null);
      return;
    }

    if (expanded) {
      // Strictly isolate video rendering to explicit Video Mode toggle (except iOS foreground requirement)
      if ((showExpandedVideo || forceIosVisible) && ytExpandedHostRef.current) {
        attachYouTubeHost(ytExpandedHostRef.current);
      } else {
        attachYouTubeHost(null);
      }
      return;
    }

    if (videoMode === 'now-playing' && !forceIosVisible) {
      attachYouTubeHost(null);
      return;
    }

    // videoMode === 'auto' (or iOS forced visible) while minimized: mount in popout OR mini pill
    if ((miniPopoutOpen || forceIosVisible) && ytPopoutHostRef.current) {
      attachYouTubeHost(ytPopoutHostRef.current);
      return;
    }

    const isMobileViewport = viewportBucket !== 'desktop';
    const pillHost = isMobileViewport ? ytMobilePillHostRef.current : ytDesktopPillHostRef.current;
    if (pillHost) {
      attachYouTubeHost(pillHost);
    } else {
      attachYouTubeHost(null);
    }
  }, [
    attachYouTubeHost,
    expanded,
    isIosDevice,
    miniPopoutOpen,
    player.youtubeVideoActive,
    showExpandedVideo,
    videoMode,
    viewportBucket,
  ]);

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
      slot.style.background = '#080D18';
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
  const clock = usePlaybackClock();
  const liveCurrentTime =
    track && clock.trackId === track.id ? clock.currentTime : player.currentTime;
  const liveDuration =
    (track && clock.trackId === track.id && clock.duration > 0
      ? clock.duration
      : player.duration) ||
    track?.duration ||
    0;

  const psychProfile = useMemo(
    () => (track ? analyzeTrackPsychology(track) : null),
    [track]
  );

  const [inlineLyricUserScrolling, setInlineLyricUserScrolling] = useState(false);
  const inlineScrollTimerRef = useRef<number | null>(null);
  const [inlineManualQuery, setInlineManualQuery] = useState('');
  const [inlineManualFeedback, setInlineManualFeedback] = useState<string | null>(null);
  const liveLyricTimeSec = liveCurrentTime;

  useEffect(() => {
    return () => {
      if (inlineScrollTimerRef.current) window.clearTimeout(inlineScrollTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!track) return;
    setInlineManualQuery(cleanLyricQueryTitle(track.title, track.artist));
    setInlineManualFeedback(null);
  }, [track]);

  const activeLyricIndex = useMemo(() => {
    const synced = player.lyrics?.synced;
    if (!synced || synced.length === 0) return -1;
    return findActiveLyricIndex(synced, liveLyricTimeSec, player.lyricOffsetMs);
  }, [liveLyricTimeSec, player.lyricOffsetMs, player.lyrics?.synced]);

  const safeAccentColor = useMemo(
    () => ensureAccessibleColor('#FFFFFF', '#080D18'),
    []
  );

  const trackMoments = useMemo(
    () => (track ? getTrackTimedMoments(track.id) : []),
    [track, momentsVersion]
  );

  const enhancedSampleLineCount = useMemo(() => {
    const raw = player.lyrics?.plain || '';
    return raw.includes('<') ? parseEnhancedLrc(raw).length : 0;
  }, [player.lyrics?.plain]);

  const inlineKaraokeLines = useMemo(() => {
    if (!track) return [];
    return buildKaraokeLinesFromLyrics(player.lyrics, player.duration, `${track.id}-${track.title}`);
  }, [player.duration, player.lyrics, track]);

  const currentChordKeyLabel = useMemo(
    () => transposeChord('C', chordTranspose),
    [chordTranspose]
  );

  const currentCapoFret = useMemo(() => computeCapoFret(chordTranspose), [chordTranspose]);

  const lastArtworkTapRef = useRef<number>(0);
  const artworkSwipeRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if ((!expanded && !lyricsFullscreen) || activeLyricIndex < 0 || inlineLyricUserScrolling) return;
    activeLyricRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
  }, [activeLyricIndex, expanded, inlineLyricUserScrolling, lyricsFullscreen]);

  if (!track) return null;

  const progressPct =
    liveDuration > 0 ? Math.min(100, (liveCurrentTime / liveDuration) * 100) : 0;

  const actualSampleRateHz = player.getAnalyserNode?.()?.context?.sampleRate;
  const sampleRateLabel =
    typeof actualSampleRateHz === 'number' && Number.isFinite(actualSampleRateHz) && actualSampleRateHz > 0
      ? `${(actualSampleRateHz / 1000).toFixed(actualSampleRateHz % 1000 === 0 ? 0 : 1)}kHz`
      : '48kHz';

  const peekLyricStartIdx = Math.max(0, activeLyricIndex >= 0 ? activeLyricIndex : 0);
  const mobilePeekLines = inlineKaraokeLines.slice(peekLyricStartIdx, peekLyricStartIdx + 3);
  const mobilePeekChords = Array.from(
    new Set(
      mobilePeekLines
        .flatMap((line) => line.chords || [])
        .map((c) => transposeChord(c, chordTranspose))
    )
  ).slice(0, 4);

  const cycleSleepTimer = () => {
    triggerHaptic(6);
    const idx = SLEEP_CYCLE.indexOf(player.sleepTimerMinutes);
    player.setSleepTimer(SLEEP_CYCLE[(idx + 1) % SLEEP_CYCLE.length]);
  };

  const cyclePlaybackSpeed = () => {
    triggerHaptic(6);
    const currentRate = player.playbackRate ?? 1;
    const idx = SPEED_CYCLE.findIndex((r) => Math.abs(r - currentRate) < 0.03);
    const nextRate = SPEED_CYCLE[(idx + 1) % SPEED_CYCLE.length];
    player.setPlaybackRate?.(nextRate);
  };

  const handleSelectPrecisionSpeed = (rate: number) => {
    triggerHaptic(6);
    player.setPlaybackRate?.(rate);
    setSpeedPopoverOpen(false);
  };

  const handleAbLoopTap = () => {
    triggerHaptic(8);
    const step = computeNextAbLoopStep(player.abLoop, liveCurrentTime, liveDuration);
    if (step.action === 'clear') {
      player.clearAbLoop();
    } else if (step.action === 'set-a') {
      player.setAbPointA(step.pointASec);
      player.setAbPointB(null);
    } else {
      player.setAbPointA(step.pointASec);
      player.setAbPointB(step.pointBSec);
    }
  };

  const triggerArtworkDoubleTapLike = () => {
    if (!onToggleLike) return;
    triggerHaptic(10);
    if (!isLiked) {
      onToggleLike(track);
    }
    setHeartBurstId((prev) => prev + 1);
    if (heartBurstTimerRef.current !== null) {
      window.clearTimeout(heartBurstTimerRef.current);
    }
    heartBurstTimerRef.current = window.setTimeout(() => {
      setHeartBurstId(0);
      heartBurstTimerRef.current = null;
    }, 540);
  };

  const abBarGeometry = computeAbLoopBarPercentages(player.abLoop, player.duration);
  const abLoopButtonLabel =
    player.abLoop.enabled &&
    player.abLoop.pointASec !== null &&
    player.abLoop.pointBSec !== null
      ? `A–B ${formatDuration(player.abLoop.pointASec)}–${formatDuration(player.abLoop.pointBSec)}`
      : player.abLoop.pointASec !== null
        ? `A ${formatDuration(player.abLoop.pointASec)} · Tandai B`
        : 'A-B Loop';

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
          text: `Dengarkan "${track.title}" oleh ${track.artist} di ReFourX`,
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

  const displayTrackTitle = cleanDisplayTrackTitle(track.title, track.artist);

  const shortMood = psychProfile
    ? psychProfile.quadrantLabel.split(/\s+/)[0]
    : track.genre || 'Netral';

  const sleepBadgeText =
    player.sleepRemainingSec !== null
      ? formatDuration(player.sleepRemainingSec)
      : player.sleepTimerMinutes === 'end-of-track'
        ? 'Akhir Lagu'
        : player.sleepTimerMinutes
          ? `${player.sleepTimerMinutes}m`
          : 'Sleep';

  // Mini player touch gestures: live horizontal swipe left/right = next/prev, up = expand, down = dismiss
  const onMiniTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (!touch) return;
    miniTouchStartRef.current = { x: touch.clientX, y: touch.clientY, axis: 'none' };
    miniSwipedRef.current = false;
  };

  const onMiniTouchMove = (e: React.TouchEvent) => {
    const start = miniTouchStartRef.current;
    const touch = e.touches[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (start.axis === 'none') {
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        start.axis = 'x';
        setMiniSwipeDragging(true);
      } else if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        start.axis = 'y';
      }
    }
    if (start.axis === 'x') {
      miniSwipedRef.current = true;
      setMiniSwipeX(clampMiniSwipeOffset(dx, 76));
    }
  };

  const resetMiniSwipe = () => {
    miniTouchStartRef.current = null;
    setMiniSwipeDragging(false);
    setMiniSwipeX(0);
  };

  const onMiniTouchEnd = (e: React.TouchEvent) => {
    const start = miniTouchStartRef.current;
    const touch = e.changedTouches[0];
    resetMiniSwipe();
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    const outcome = computeMiniSwipeOutcome(dx, dy, 52);
    if (outcome === 'expand') {
      miniSwipedRef.current = true;
      triggerHaptic(8);
      onSetExpanded(true);
    } else if (outcome === 'dismiss') {
      miniSwipedRef.current = true;
      triggerHaptic(6);
      if (player.isPlaying) player.togglePlayPause();
      setMiniDismissed(true);
    } else if (outcome === 'next') {
      miniSwipedRef.current = true;
      triggerHaptic(8);
      player.nextTrack();
    } else if (outcome === 'prev') {
      miniSwipedRef.current = true;
      triggerHaptic(8);
      player.prevTrack();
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
    'bottom-right': 'right-4 bottom-[164px] lg:bottom-[92px]',
    'bottom-left': 'left-4 lg:left-[252px] bottom-[164px] lg:bottom-[92px]',
    'top-right': 'right-4 top-20 lg:top-6',
    'top-left': 'left-4 lg:left-[252px] top-20 lg:top-6',
  };

  const supportsDocumentPip =
    typeof window !== 'undefined' && 'documentPictureInPicture' in window;

  return (
    <>
      {/* OPTIONAL USER-OPENED DRAGGABLE VIDEO POPOUT (z-25: strictly BELOW nav, sidebar, mini player, modals, toast) */}
      {!expanded && player.youtubeVideoActive && videoMode === 'auto' && miniPopoutOpen && (
        <div
          className={`fixed z-[25] w-[220px] rounded-2xl overflow-hidden bg-[#080D18] border border-[var(--takt-accent)]/40 shadow-[0_14px_40px_rgba(0,0,0,0.75)] ${popoutCornerClass[videoCorner]}`}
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
            className="px-2.5 py-1.5 flex items-center justify-between gap-1.5 bg-[#0F172A] border-b border-white/[0.06] cursor-grab active:cursor-grabbing select-none"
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
                <span className="px-3.5 py-2 rounded-full bg-[var(--takt-accent)] text-[#080D18] text-[11.5px] font-bold inline-flex items-center gap-1.5 ">
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{playActionVerb} untuk memutar</span>
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 1A. MOBILE FLOATING GLASS MINI PLAYER PILL (swipe left/right = prev/next, up = expand, down = close) */}
      <AnimatePresence>
        {!expanded && !miniDismissed && (
          <motion.div
            key="takt-mobile-mini-pill"
            data-liquid-glass={isGlassFallback ? 'fallback' : 'active'}
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 20, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            onTouchStart={onMiniTouchStart}
            onTouchMove={onMiniTouchMove}
            onTouchEnd={onMiniTouchEnd}
            onTouchCancel={resetMiniSwipe}
            style={{
              bottom: 'calc(max(6px, env(safe-area-inset-bottom, 6px)) + 86px - 20px)',
              borderColor:
                Math.abs(miniSwipeX) >= 44
                  ? 'rgba(37, 99, 235, 0.48)'
                  : 'rgba(255, 255, 255, 0.09)',
            }}
            className={`lg:hidden fixed left-3 right-3 z-40 rounded-2xl ${
              isGlassFallback ? 'takt-glass' : 'rfx-liquid-glass rfx-liquid-glass-surface'
            } overflow-hidden touch-pan-y`}
          >
            {/* Razor-thin 2px #38BDF8 top progress hairline */}
            <div className="h-[2px] w-full bg-white/[0.08] overflow-hidden">
              <div
                className="h-full bg-[#2563EB] transition-[width] duration-150 ease-linear"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            {/* Subtle directional edge cues during horizontal track swipe */}
            {miniSwipeX > 20 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 z-10 flex items-center gap-1 text-[#38BDF8] opacity-90"
              >
                <ChevronLeft className="w-4 h-4" />
              </div>
            )}
            {miniSwipeX < -20 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 z-10 flex items-center gap-1 text-[#38BDF8] opacity-90"
              >
                <ChevronRight className="w-4 h-4" />
              </div>
            )}
            <div
              style={{
                transform: `translate3d(${miniSwipeX}px, 0, 0)`,
                transition: miniSwipeDragging
                  ? 'none'
                  : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
              className="relative z-10 h-[60px] pl-2 pr-2.5 flex items-center justify-between gap-2 will-change-transform"
            >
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
                    if (miniSwipedRef.current) {
                      miniSwipedRef.current = false;
                      return;
                    }
                    triggerHaptic(6);
                    onSetExpanded(true);
                  }}
                  className="w-11 h-11 ml-0.5 rounded-lg overflow-hidden border border-white/[0.12] bg-[#0F172A] shrink-0 cursor-pointer"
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
                  if (miniSwipedRef.current) {
                    miniSwipedRef.current = false;
                    return;
                  }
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
                  <p className="text-[13.5px] font-semibold text-[#F4F7F4] truncate leading-tight">
                    {displayTrackTitle}
                  </p>
                  <p className="text-[11.5px] text-[#8E9690] truncate mt-0.5 leading-tight">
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

              <div className="flex items-center gap-0.5 shrink-0 pr-0.5">
                {player.isLoading ? (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      player.cancelPlaybackLoading();
                    }}
                    aria-label="Batal memuat"
                    className="h-9 px-3 rounded-full bg-[#0F172A] hover:bg-[#141E33] border border-white/[0.10] text-[#F4F7F4] text-[11px] font-semibold inline-flex items-center gap-1.5 active:scale-90 transition-transform cursor-pointer"
                  >
                    <XKilatLoader variant="mini" size={14} />
                    <span>Batal</span>
                  </button>
                ) : player.youtubeAutoplayBlocked ? (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(10);
                      player.triggerManualYouTubePlay();
                    }}
                    aria-label="Putar"
                    className="h-9 px-3 rounded-full bg-[#2563EB] hover:bg-[#3B82F6] text-white text-[11px] font-bold inline-flex items-center gap-1 active:scale-90 transition-transform cursor-pointer"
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
                    className="w-10 h-10 rounded-full hover:bg-white/[0.08] text-[#F4F7F4] flex items-center justify-center active:scale-90 transition-all cursor-pointer"
                  >
                    {player.isPlaying ? (
                      <Pause className="w-5 h-5 fill-current" />
                    ) : (
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    )}
                  </button>
                )}
                {player.youtubeVideoActive && videoMode === 'hidden' && onUpdateVideoMode && (
                  <button
                    type="button"
                    onClick={() => onUpdateVideoMode('auto')}
                    aria-label="Tampilkan video"
                    className="h-9 px-2.5 rounded-full bg-[#0F172A] border border-white/[0.08] text-[10px] font-medium text-[#38BDF8] active:scale-90 transition-transform cursor-pointer"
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
                  className="w-10 h-10 rounded-full hover:bg-white/[0.08] text-[#F4F7F4]/85 hover:text-[#F4F7F4] flex items-center justify-center active:scale-90 transition-all cursor-pointer"
                >
                  <SkipForward className="w-5 h-5 fill-current" />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 1B. DESKTOP FLOATING TRANSPARENT DOCK ISLAND (lg+) — 3-Column Anti-Overlap Grid */}
      <AnimatePresence>
        {!expanded && (
          <div
            className={`hidden lg:flex fixed bottom-4 z-40 pointer-events-none justify-center px-3 transition-[left,right] duration-200 ${
              sidebarCollapsed ? 'lg:left-[68px]' : 'lg:left-[230px]'
            } ${rightDockOpen ? 'right-0 lg:right-[344px]' : 'right-0'}`}
          >
            <motion.div
              key="takt-desktop-transport"
              data-liquid-glass={isGlassFallback ? 'fallback' : 'active'}
              initial={{ y: 24, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 16, opacity: 0 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className={`relative pointer-events-auto w-[min(920px,calc(100vw-260px))] ${
                rightDockOpen ? 'xl:min-w-[600px]' : 'lg:min-w-[600px]'
              } max-w-full rounded-2xl ${
                isGlassFallback ? 'takt-glass' : 'rfx-liquid-glass rfx-liquid-glass-surface'
              } overflow-hidden`}
            >
              <div
                onClick={(e) => {
                  if (player.duration <= 0) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  player.seekTo(ratio * player.duration);
                }}
                className="relative z-10 h-[2px] w-full bg-white/[0.08] cursor-pointer"
                role="presentation"
              >
                <div
                  className="h-full bg-[#2563EB] transition-[width] duration-150 ease-linear"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              <div className="relative z-10 h-[62px] px-4 grid grid-cols-[minmax(140px,1fr)_auto_minmax(150px,1fr)] lg:grid-cols-[minmax(170px,1fr)_auto_minmax(190px,1fr)] items-center gap-4">
                {/* Left Zone: Cover + Clickable Track Title & Clickable Artist Name */}
                <div className="flex items-center gap-3 min-w-0 group">
                  {player.youtubeVideoActive && videoMode === 'auto' && !miniPopoutOpen ? (
                    <div className="relative w-10 h-10 rounded-lg overflow-hidden border border-[#38BDF8]/40 bg-black shrink-0">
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
                        <span className="px-1.5 rounded-full bg-black/75 text-[8px] font-mono text-[#38BDF8]">
                          {player.youtubeAutoplayBlocked ? 'KLIK' : 'VIDEO'}
                        </span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onSetExpanded(true)}
                      aria-label="Perluas pemutar"
                      className="w-10 h-10 rounded-lg overflow-hidden border border-white/[0.10] bg-[#0F172A] shrink-0 cursor-pointer"
                    >
                      <TrackArtwork
                        track={track}
                        extraDataSaver={extraDataSaver}
                        isOfflineSaved={isOfflineSaved}
                        isActive
                        className="w-full h-full rounded-none"
                      />
                    </button>
                  )}
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onSetExpanded(true)}
                      className="block max-w-full text-left text-sm font-semibold text-white truncate group-hover:text-[var(--takt-accent)] transition-colors cursor-pointer"
                      title={displayTrackTitle}
                    >
                      {displayTrackTitle}
                    </button>
                    {player.isLoading ? (
                      <p className="text-xs text-white/60 truncate mt-0.5">
                        {`${player.playbackStatusText || 'Menyiapkan...'}${
                          player.loadingRemainingSec !== null
                            ? ` (${player.loadingRemainingSec} dtk)`
                            : ''
                        }`}
                      </p>
                    ) : onOpenArtist ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          triggerHaptic(5);
                          onOpenArtist(extractPrimaryArtistName(track.artist));
                        }}
                        title={`Buka profil artis ${extractPrimaryArtistName(track.artist)}`}
                        className="block max-w-full text-left text-xs text-white/65 hover:text-[#38BDF8] hover:underline truncate mt-0.5 transition-colors cursor-pointer"
                      >
                        {track.artist}
                      </button>
                    ) : (
                      <p className="text-xs text-white/60 truncate mt-0.5">{track.artist}</p>
                    )}
                  </div>
                </div>

                {/* Center Zone: Locked Transport Controls + Tabular Time */}
                <div className="flex flex-col items-center justify-center shrink-0">
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={player.toggleShuffle}
                      aria-label="Mode acak"
                      aria-pressed={player.shuffle}
                      className={`w-9 h-9 rounded-full shrink-0 flex items-center justify-center transition-colors cursor-pointer ${
                        player.shuffle ? 'text-[var(--takt-accent)]' : 'text-white/60 hover:text-white'
                      }`}
                    >
                      <Shuffle className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={player.prevTrack}
                      aria-label="Trek sebelumnya"
                      className="w-9 h-9 rounded-full shrink-0 text-white hover:bg-white/[0.06] flex items-center justify-center cursor-pointer"
                    >
                      <SkipBack className="w-4 h-4 fill-current" />
                    </button>
                    {player.isLoading ? (
                      <button
                        type="button"
                        onClick={player.cancelPlaybackLoading}
                        className="h-10 px-4 rounded-full shrink-0 bg-white/[0.1] hover:bg-white/[0.16] border border-white/[0.14] text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                      >
                        <XKilatLoader variant="mini" size={15} />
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
                        className="h-10 px-4 rounded-full shrink-0 bg-[var(--takt-accent)] text-[#080D18] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>{playActionVerb} untuk memutar</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={player.togglePlayPause}
                        aria-label={player.isPlaying ? 'Jeda' : 'Putar'}
                        className="w-9 h-9 rounded-full shrink-0 bg-[#F4F7F4] hover:bg-[#2563EB] text-white active:scale-95 transition-all flex items-center justify-center cursor-pointer"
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
                      className="w-9 h-9 rounded-full shrink-0 text-white hover:bg-white/[0.06] flex items-center justify-center cursor-pointer"
                    >
                      <SkipForward className="w-4 h-4 fill-current" />
                    </button>
                    <button
                      type="button"
                      onClick={player.cycleRepeat}
                      aria-label={`Ulang: ${player.repeat}`}
                      className={`w-9 h-9 rounded-full shrink-0 flex items-center justify-center transition-colors cursor-pointer ${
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
                  <div className="flex items-center gap-2 font-mono text-[10px] takt-tabular tabular-nums text-white/60 mt-0.5 shrink-0">
                    <span className="text-white">{formatDuration(liveCurrentTime)}</span>
                    <span aria-hidden="true">/</span>
                    <span>{formatDuration(liveDuration)}</span>
                    {connectionBadge && (
                      <span className="ml-1 inline-flex items-center gap-1 text-[var(--takt-accent)]/85">
                        <Wifi className="w-2.5 h-2.5" />
                        {connectionBadge}
                      </span>
                    )}
                  </div>
                </div>

                {/* Right Zone: Quiet Borderless Audio Actions & Adaptive Volume Control */}
                <div className="flex items-center justify-end gap-1 min-w-0">
                  <div className="hidden 2xl:flex items-center gap-1.5 w-24 shrink-0 mr-1">
                    <button
                      type="button"
                      onClick={() => player.setVolume(player.volume > 0 ? 0 : 0.9)}
                      aria-label={player.volume > 0 ? 'Bisukan' : 'Aktifkan suara'}
                      className="shrink-0 text-[#8E9690] hover:text-[#F4F7F4] cursor-pointer"
                    >
                      {player.volume === 0 ? (
                        <VolumeX className="w-4 h-4 text-[#38BDF8]" />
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
                    onClick={() => player.setVolume(player.volume > 0 ? 0 : 0.9)}
                    aria-label={player.volume > 0 ? 'Bisukan' : 'Aktifkan suara'}
                    title={player.volume > 0 ? 'Bisukan suara' : 'Aktifkan suara'}
                    className="flex 2xl:hidden w-8 h-8 rounded-full shrink-0 hover:bg-white/[0.08] text-[#8E9690] hover:text-[#F4F7F4] items-center justify-center transition-colors cursor-pointer"
                  >
                    {player.volume === 0 ? (
                      <VolumeX className="w-4 h-4 text-[#38BDF8]" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                  </button>

                  {onOpenBooster && (
                    <button
                      type="button"
                      onClick={onOpenBooster}
                      aria-label={`Buka Volume Booster (${player.boostPercent}%)`}
                      className={`h-8 px-2 rounded-full shrink-0 text-[11px] font-mono inline-flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
                        player.boostPercent > 100
                          ? 'text-[#38BDF8] bg-[#2563EB]/12 font-bold'
                          : 'text-[#8E9690] hover:text-[#F4F7F4] hover:bg-white/[0.08]'
                      }`}
                    >
                      <Volume2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{player.boostPercent > 100 ? `${player.boostPercent}%` : '+'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onOpenEq}
                    aria-label="Buka Equalizer 10-Band"
                    className={`h-8 px-2 rounded-full shrink-0 text-[11px] font-mono inline-flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
                      player.eqEnabled
                        ? 'text-[#38BDF8] bg-[#2563EB]/10'
                        : 'text-[#8E9690] hover:text-[#F4F7F4] hover:bg-white/[0.08]'
                    }`}
                  >
                    <Sliders className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden xl:inline">EQ</span>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenQueue}
                    aria-label="Buka antrean putar"
                    className="w-8 h-8 rounded-full shrink-0 hover:bg-white/[0.08] text-[#8E9690] hover:text-[#F4F7F4] flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ListMusic className="w-4 h-4" />
                  </button>

                  {onToggleRightDock && (
                    <button
                      type="button"
                      onClick={onToggleRightDock}
                      aria-label={
                        rightDockOpen ? 'Tutup panel lirik & antrean' : 'Buka panel lirik & antrean'
                      }
                      aria-pressed={rightDockOpen}
                      title={rightDockOpen ? 'Tutup Panel Samping' : 'Panel Lirik & Antrean'}
                      className={`hidden lg:flex w-8 h-8 rounded-full shrink-0 items-center justify-center transition-colors cursor-pointer ${
                        rightDockOpen
                          ? 'bg-[#2563EB]/14 text-[#38BDF8]'
                          : 'hover:bg-white/[0.08] text-[#8E9690] hover:text-[#F4F7F4]'
                      }`}
                    >
                      <PanelRight className="w-4 h-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onSetExpanded(true)}
                    aria-label="Perluas Now Playing"
                    className="w-8 h-8 rounded-full shrink-0 hover:bg-white/[0.08] text-[#8E9690] hover:text-[#38BDF8] flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronUp className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 2. SPOTIFY-GRADE EXPANDED FULL-SCREEN NOW PLAYING ("Sedang Diputar") — Elastic Spring Morph */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            key="takt-now-playing-expanded"
            {...getElasticPlayerMotionProps(isReducedMotionPreferred())}
            className="fixed inset-0 z-50 isolate bg-[#050912] opacity-100 flex flex-col overflow-hidden overflow-x-hidden max-w-[100vw] w-full overscroll-contain overscroll-x-none"
            role="dialog"
            aria-modal="true"
            aria-label={t.nowPlayingTitle}
          >
            {/* Adaptive Editorial Ambient Backdrop (auto-pauses on batterySaver / reduced motion) */}
            <AdaptiveAmbientBackdrop
              ambientColor={player.ambientColor}
              batterySaver={batterySaver || extraDataSaver}
              isPlaying={player.isPlaying}
              coverUrl={track.artworkUrl ?? undefined}
            />

            {/* 1. Minimalist Top Context Header: Minimize · ReFourX Audio · Sedang Diputar • · Menu */}
            <header
              onTouchStart={onExpandedHeaderTouchStart}
              onTouchEnd={onExpandedHeaderTouchEnd}
              className="relative z-20 shrink-0 px-4 sm:px-6 pb-2.5 bg-gradient-to-b from-[#080D18]/80 via-[#080D18]/35 to-transparent flex items-center justify-between gap-2"
              style={{ paddingTop: 'max(14px, env(safe-area-inset-top, 14px))' }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    onSetExpanded(false);
                  }}
                  aria-label="Perkecil pemutar"
                  className="w-10 h-10 rounded-full hover:bg-white/[0.1] text-white/90 flex items-center justify-center active:scale-95 transition-transform cursor-pointer shrink-0"
                >
                  <ChevronDown className="w-5 h-5" />
                </button>
                <span className="hidden sm:inline text-xs font-medium text-white/75 tracking-tight whitespace-nowrap">
                  ReFourX Audio
                </span>
              </div>

              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[12px] font-medium text-white/85 truncate">
                  {t.nowPlayingTitle}
                </span>
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-full bg-[#38BDF8] shadow-[0_0_8px_rgba(56,189,248,0.85)] shrink-0"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  setMoreSheetOpen(true);
                }}
                aria-label="Menu lainnya"
                className="w-10 h-10 rounded-full hover:bg-white/[0.1] text-white/90 flex items-center justify-center active:scale-95 transition-transform cursor-pointer shrink-0"
              >
                <MoreHorizontal className="w-5 h-5" />
              </button>
            </header>

            <div className="relative z-10 flex-1 overflow-y-auto overflow-x-hidden overscroll-x-none max-w-full w-full no-scrollbar px-5 sm:px-6 lg:py-6 pb-10">
              <div className="max-w-[460px] lg:max-w-[1100px] mx-auto w-full min-w-0 lg:grid lg:grid-cols-12 lg:gap-10 lg:items-start space-y-5 lg:space-y-0">
                {/* LEFT COLUMN: Full-Bleed Deep-Blue Artwork + Best Part Pill + Title/Actions + Karaoke Strip + Blue Scrubber + Hero Controls + Bottom Utility Row */}
                <div className="lg:col-span-5 space-y-4 sm:space-y-5">
                  {/* 2. Full-Bleed Edge-to-Edge Artwork (Mobile) / Framed Theater Artwork (Desktop) + Multi-Stop Deep-Blue Dissolve */}
                  <div className="relative -mx-5 sm:-mx-6 -mt-14 lg:mx-0 lg:mt-0 w-[calc(100%+2.5rem)] sm:w-[calc(100%+3rem)] lg:w-full lg:max-w-[380px] lg:mx-auto">
                    <BeatMicroAura
                      getAnalyserNode={player.getAnalyserNode}
                      isPlaying={player.isPlaying}
                      extraDataSaver={extraDataSaver}
                      accentColor={player.ambientColor || '#2563EB'}
                    />
                    <motion.div
                      {...getElasticArtworkMotionProps(isReducedMotionPreferred())}
                      className="relative z-10 h-[50dvh] min-h-[310px] max-h-[460px] lg:h-auto lg:min-h-0 lg:max-h-none lg:aspect-square w-full overflow-hidden select-none lg:rounded-[26px] lg:border lg:border-white/[0.1] lg:shadow-[0_28px_80px_rgba(0,0,0,0.75)] bg-[#080D18]"
                    onDoubleClick={() => {
                      triggerArtworkDoubleTapLike();
                    }}
                    onTouchStart={(e) => {
                      const touch = e.touches[0];
                      if (touch) artworkSwipeRef.current = { x: touch.clientX, y: touch.clientY };
                    }}
                    onTouchEnd={(e) => {
                      const start = artworkSwipeRef.current;
                      artworkSwipeRef.current = null;
                      const touch = e.changedTouches[0];
                      if (!start || !touch) return;
                      const dx = touch.clientX - start.x;
                      const dy = touch.clientY - start.y;
                      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.4) {
                        triggerHaptic(8);
                        if (dx < 0) player.nextTrack();
                        else player.prevTrack();
                        return;
                      }
                      const now = Date.now();
                      if (now - lastArtworkTapRef.current < 300) {
                        triggerArtworkDoubleTapLike();
                        lastArtworkTapRef.current = 0;
                        return;
                      }
                      lastArtworkTapRef.current = now;
                    }}
                  >
                    {/* Minimalist double-tap heart burst feedback (GPU transform/opacity only) */}
                    <AnimatePresence>
                      {heartBurstId > 0 && (
                        <motion.div
                          key={`artwork-heart-burst-${heartBurstId}`}
                          initial={{ scale: 0.55, opacity: 0 }}
                          animate={{ scale: [0.55, 1.16, 1], opacity: [0, 1, 0] }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.48, ease: [0.16, 1, 0.3, 1] }}
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
                        >
                          <div className="w-20 h-20 rounded-full bg-[#080D18]/65 backdrop-blur-md border border-[#38BDF8]/40 flex items-center justify-center shadow-[0_12px_32px_rgba(0,0,0,0.65)]">
                            <Heart className="w-10 h-10 text-[#38BDF8] fill-[#38BDF8]" />
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                    {!(
                      player.youtubeVideoActive &&
                      videoMode !== 'hidden' &&
                      showExpandedVideo
                    ) &&
                      (playerVisualMode === 'vinyl' ? (
                        <div className="w-full h-full flex items-center justify-center bg-[#080D18] p-6">
                          <div
                            className={`relative w-full h-full rounded-full p-6 bg-[repeating-radial-gradient(circle_at_center,#1A201C_0px,#1A201C_3px,#080D18_4px,#080D18_7px)] border border-white/15 shadow-2xl ${
                              player.isPlaying && !batterySaver && !extraDataSaver
                                ? 'animate-[spin_14s_linear_infinite]'
                                : ''
                            }`}
                          >
                            <div className="w-full h-full rounded-full overflow-hidden border-2 border-[#FFFFFF]/35">
                              <TrackArtwork
                                track={track}
                                extraDataSaver={false}
                                isOfflineSaved={isOfflineSaved}
                                isActive
                                preferHd
                                size="lg"
                                className="w-full h-full rounded-full"
                              />
                            </div>
                            <span
                              aria-hidden="true"
                              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-[#0C1322] border-2 border-white/30"
                            />
                          </div>
                        </div>
                      ) : (
                        <TrackArtwork
                          track={track}
                          extraDataSaver={false}
                          isOfflineSaved={isOfflineSaved}
                          isActive
                          preferHd
                          size="lg"
                          className={`w-full h-full ${
                            playerVisualMode === 'edge' ? 'rounded-[28px]' : 'rounded-2xl'
                          }`}
                        />
                      ))}

                    {/* Video Mode strictly isolated to explicit Mode Video toggle */}
                    {player.youtubeVideoActive &&
                      videoMode !== 'hidden' &&
                      showExpandedVideo && (
                        <div className="w-full h-full bg-black relative">
                          <div ref={ytExpandedHostRef} className="w-full h-full" />
                          <div className="absolute right-3 bottom-3 z-[52] flex items-center gap-1.5">
                            {supportsDocumentPip && (
                              <button
                                type="button"
                                onClick={() => void handleRequestDesktopPip()}
                                className="px-2.5 py-1 rounded-lg bg-[#0C1322]/90 border border-white/15 text-[11px] font-medium text-white cursor-pointer"
                              >
                                PiP
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic(6);
                                setShowExpandedVideo(false);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#0C1322]/90 border border-white/15 text-[11px] font-medium text-zinc-200 hover:text-white cursor-pointer"
                            >
                              Sampul
                            </button>
                          </div>
                        </div>
                      )}

                    {player.youtubeAutoplayBlocked && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(10);
                          player.triggerManualYouTubePlay();
                        }}
                        className="absolute inset-0 z-20 bg-black/70 flex items-center justify-center p-4 cursor-pointer"
                      >
                        <span className="px-5 py-3 rounded-full bg-[#2563EB] text-white font-bold text-sm inline-flex items-center gap-2 shadow-xl">
                          <Play className="w-4 h-4 fill-current" />
                          <span>{playActionVerb} untuk memutar</span>
                        </span>
                      </button>
                    )}

                    {/* Seamless Multi-Stop Deep-Blue Dissolve into #080D18 */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 z-20 lg:hidden"
                      style={{
                        background:
                          'linear-gradient(to bottom, rgba(8,13,24,0.42) 0%, rgba(8,13,24,0.0) 24%, rgba(8,13,24,0.18) 56%, rgba(8,13,24,0.88) 84%, #080D18 100%)',
                      }}
                    />
                  </motion.div>

                  {/* Floating "♪ Best Part" Highlight Jump Pill right at the artwork-to-control seam */}
                  <div className="relative z-30 -mt-5 lg:mt-3 flex justify-center">
                    <button
                      type="button"
                      data-testid="best-part-pill"
                      onClick={() => {
                        triggerHaptic(8);
                        const targetSec =
                          trackMoments.length > 0
                            ? trackMoments[0].positionSec
                            : liveDuration > 0
                              ? Math.round(liveDuration * 0.35)
                              : 30;
                        player.seekTo(targetSec);
                        if (!player.isPlaying) player.togglePlayPause();
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white/[0.11] hover:bg-white/[0.18] backdrop-blur-md border border-sky-400/30 text-[12.5px] font-semibold text-white shadow-[0_8px_24px_rgba(0,0,0,0.45)] active:scale-95 transition-all cursor-pointer"
                    >
                      <Music2 className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
                      <span>{trackMoments.length > 0 ? 'Sorotan' : 'Best Part'}</span>
                    </button>
                  </div>
                  </div>

                  {/* 3. Title + Artist left, Heart (Like) right */}
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <h2 className="font-display text-2xl font-bold tracking-tight text-[#FFFFFF] truncate">
                        {displayTrackTitle}
                      </h2>
                      <button
                        type="button"
                        onClick={() => {
                          if (onOpenArtist) {
                            onSetExpanded(false);
                            onOpenArtist(extractPrimaryArtistName(track.artist));
                          }
                        }}
                        className="text-sm text-zinc-400 hover:text-[#38BDF8] hover:underline truncate mt-0.5 text-left block max-w-full cursor-pointer transition-colors"
                      >
                        {track.artist}
                      </button>
                      <div className="flex items-center gap-1.5 mt-2.5 overflow-x-auto no-scrollbar flex-nowrap">
                        <div
                          role="group"
                          aria-label="Mode Audio atau Video"
                          className="inline-flex items-center rounded-xl bg-[#0F172A] border border-white/10 p-0.5 shrink-0"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(6);
                              setShowExpandedVideo(false);
                              void player.switchAudioVideoMode('audio');
                            }}
                            aria-pressed={!showExpandedVideo}
                            className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                              !showExpandedVideo
                                ? 'bg-[#2563EB] text-white'
                                : 'text-zinc-300 hover:text-white'
                            }`}
                          >
                            <Disc3 className="w-3.5 h-3.5" />
                            <span>Mode Audio</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(6);
                              if (videoMode === 'hidden' && onUpdateVideoMode) {
                                onUpdateVideoMode('auto');
                              }
                              setShowExpandedVideo(true);
                              void player.switchAudioVideoMode('video');
                            }}
                            aria-pressed={showExpandedVideo}
                            disabled={!player.youtubeVideoActive && !track.videoId}
                            title={
                              player.youtubeVideoActive || track.videoId
                                ? 'Tampilkan video YouTube tanpa mengulang detik'
                                : 'Video hanya tersedia untuk sumber YouTube'
                            }
                            className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                              showExpandedVideo && (player.youtubeVideoActive || track.videoId)
                                ? 'bg-[#2563EB] text-white cursor-pointer'
                                : player.youtubeVideoActive || track.videoId
                                  ? 'text-zinc-300 hover:text-white cursor-pointer'
                                  : 'text-zinc-600 cursor-not-allowed'
                            }`}
                          >
                            <Tv className="w-3.5 h-3.5" />
                            <span>Mode Video</span>
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic(6);
                            void player.playAlternateVersion();
                          }}
                          className="h-8 px-3 rounded-xl bg-[#0F172A] hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-zinc-200 hover:text-[#FFFFFF] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <RefreshCw className="w-3.5 h-3.5 text-zinc-300" />
                          <span>Ganti Sumber</span>
                        </button>
                        <SmartStudyPomodoroBar
                          onEnsureChillPlayback={() => {
                            if (!player.isPlaying) {
                              player.togglePlayPause();
                            }
                          }}
                        />
                        <button
                          type="button"
                          disabled={
                            downloadState?.status === 'downloading' ||
                            downloadState?.status === 'queued'
                          }
                          onClick={() => {
                            triggerHaptic(6);
                            if (!isOfflineSaved) onDownloadTrack(track);
                          }}
                          aria-label={
                            downloadState?.status === 'downloading' ||
                            downloadState?.status === 'queued'
                              ? 'Menyiapkan unduhan offline'
                              : isOfflineSaved
                                ? 'Tersimpan Offline'
                                : 'Simpan Offline'
                          }
                          className={`h-8 px-3 rounded-xl border text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-75 ${
                            isOfflineSaved
                              ? 'bg-[#2563EB]/15 border-[#38BDF8]/40 text-[#38BDF8]'
                              : downloadState?.status === 'downloading' ||
                                  downloadState?.status === 'queued'
                                ? 'bg-white/[0.10] border-white/20 text-white'
                                : 'bg-[#0F172A] hover:bg-white/10 border-white/10 text-zinc-200 hover:text-[#FFFFFF]'
                          }`}
                        >
                          {downloadState?.status === 'downloading' ||
                          downloadState?.status === 'queued' ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#38BDF8]" />
                              <span>
                                Menyiapkan... {downloadState.progress > 0 ? `${downloadState.progress}%` : ''}
                              </span>
                            </>
                          ) : isOfflineSaved ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-[#38BDF8]" />
                              <span>Tersimpan Offline</span>
                            </>
                          ) : (
                            <>
                              <Download className="w-3.5 h-3.5 text-zinc-300" />
                              <span>Simpan Offline</span>
                            </>
                          )}
                        </button>
                      </div>
                      {player.isLoading && (
                        <p className="text-xs text-zinc-300 mt-2 inline-flex items-center gap-1.5">
                          <XKilatLoader variant="mini" size={15} />
                          <span>Menyiapkan audio...</span>
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {onToggleLike && (
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic(8);
                            onToggleLike(track);
                          }}
                          aria-label={isLiked ? 'Hapus dari Disukai' : 'Sukai lagu'}
                          className={`w-10 h-10 rounded-full flex items-center justify-center transition-all active:scale-90 cursor-pointer ${
                            isLiked
                              ? 'text-[#3B82F6] drop-shadow-[0_0_10px_rgba(37,99,235,0.6)]'
                              : 'text-white/65 hover:text-white'
                          }`}
                        >
                          <Heart className={`w-6 h-6 ${isLiked ? 'fill-[#2563EB] text-[#3B82F6]' : ''}`} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          onOpenContextMenu(track);
                        }}
                        aria-label="Tambah ke Playlist atau Antrean"
                        className="w-10 h-10 rounded-full flex items-center justify-center text-white/70 hover:text-white active:scale-90 transition-all cursor-pointer"
                      >
                        <ListPlus className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          setMoreSheetOpen(true);
                        }}
                        aria-label="Opsi lagu lainnya"
                        className="w-10 h-10 rounded-full flex items-center justify-center text-white/70 hover:text-white active:scale-90 transition-all cursor-pointer"
                      >
                        <MoreHorizontal className="w-5 h-5" />
                      </button>
                    </div>
                  </div>

                  {/* 3B. Signature Single-Line Interactive Synced Karaoke Lyric Strip */}
                  <KaraokeSingleLineStrip
                    lines={inlineKaraokeLines}
                    activeIndex={activeLyricIndex}
                    currentTimeSec={liveLyricTimeSec}
                    offsetMs={player.lyricOffsetMs}
                    instrumental={Boolean(player.lyrics?.instrumental)}
                    onOpenFullLyrics={() => {
                      triggerHaptic(6);
                      setLyricsFullscreen(true);
                    }}
                  />

                  {showIosScreenNote && player.youtubeVideoActive && (
                    <div className="rounded-xl bg-white/[0.05] px-3.5 py-2.5 flex items-center justify-between gap-2 text-[11px] text-white/75">
                      <span>Di iPhone, YouTube berputar saat layar menyala.</span>
                      <button
                        type="button"
                        onClick={() => {
                          dismissIosScreenNote();
                          setShowIosScreenNote(false);
                        }}
                        className="px-2.5 py-1 rounded-full bg-white/10 text-white cursor-pointer"
                      >
                        Oke
                      </button>
                    </div>
                  )}

                  {player.error && (
                    <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 p-3 flex items-center justify-between gap-2">
                      <p className="text-xs text-amber-100 line-clamp-2">{player.error}</p>
                      <button
                        type="button"
                        onClick={() => player.retryCurrentTrack()}
                        className="h-8 px-3 rounded-full bg-[#FFFFFF] text-[#080D18] text-xs font-semibold shrink-0 cursor-pointer"
                      >
                        Coba lagi
                      </button>
                    </div>
                  )}

                  {/* 4. Blue Gradient Progress Bar (#2563EB -> #38BDF8) + Glowing Thumb + Toggleable Remaining Time */}
                  <div className="space-y-1.5">
                    <div className="group relative h-6 flex items-center">
                      <div className="relative w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
                        {/* A-B Loop active segment highlight */}
                        {abBarGeometry.aPct !== null && abBarGeometry.spanWidthPct > 0 && (
                          <div
                            aria-hidden="true"
                            className="absolute top-0 bottom-0 bg-[#38BDF8]/35"
                            style={{
                              left: `${abBarGeometry.aPct}%`,
                              width: `${abBarGeometry.spanWidthPct}%`,
                            }}
                          />
                        )}
                        <div
                          className="relative h-full rounded-full bg-gradient-to-r from-[#2563EB] to-[#38BDF8] transition-[width] duration-100 ease-linear"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                      {/* Glowing Circular Blue Thumb */}
                      <span
                        aria-hidden="true"
                        style={{ left: `${progressPct}%` }}
                        className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 group-hover:scale-125 rounded-full bg-[#38BDF8] ring-2 ring-white/80 shadow-[0_0_14px_rgba(56,189,248,0.85)] transition-transform z-10"
                      />
                      {/* Crisp A & B loop pins */}
                      {abBarGeometry.aPct !== null && (
                        <span
                          aria-hidden="true"
                          style={{ left: `${abBarGeometry.aPct}%` }}
                          className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-1.5 h-3.5 rounded-full bg-[#38BDF8] shadow-[0_0_8px_rgba(56,189,248,0.75)] z-10"
                        />
                      )}
                      {abBarGeometry.bPct !== null && (
                        <span
                          aria-hidden="true"
                          style={{ left: `${abBarGeometry.bPct}%` }}
                          className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-1.5 h-3.5 rounded-full bg-[#38BDF8] shadow-[0_0_8px_rgba(56,189,248,0.75)] z-10"
                        />
                      )}
                      {player.duration > 0 &&
                        trackMoments.map((m) => {
                          const pct = Math.max(0, Math.min(100, (m.positionSec / player.duration) * 100));
                          return (
                            <button
                              key={`np-mk-${m.id}`}
                              type="button"
                              onClick={() => player.seekTo(m.positionSec)}
                              title={`${formatDuration(m.positionSec)} — ${m.note}`}
                              style={{ left: `${pct}%` }}
                              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rotate-45 bg-[#FFFFFF] border border-[#080D18] z-10 cursor-pointer"
                            />
                          );
                        })}
                      <input
                        type="range"
                        min={0}
                        max={liveDuration || 100}
                        step={0.5}
                        value={Math.min(liveCurrentTime, liveDuration || 100)}
                        onChange={(e) => player.seekTo(parseFloat(e.target.value))}
                        aria-label="Geser posisi waktu lagu"
                        className="takt-range absolute inset-0 w-full h-full opacity-0 cursor-pointer z-20"
                      />
                    </div>
                    <div className="flex items-center justify-between font-mono text-[11.5px] takt-tabular text-slate-400">
                      <span>{formatDuration(liveCurrentTime)}</span>
                      <span
                        className={`inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.12em] ${
                          player.isPreviewFallback ? 'text-amber-300 font-semibold' : 'text-slate-500'
                        }`}
                      >
                        {player.isPreviewFallback ? (
                          <span className="px-1.5 py-0.5 rounded border border-amber-400/40 bg-amber-500/15 text-amber-200 text-[9px] font-semibold">
                            Preview 30s
                          </span>
                        ) : (
                          <span className="hidden sm:inline">{sampleRateLabel} · GAPLESS</span>
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowRemainingTime((v) => !v)}
                        title="Ketuk untuk ganti sisa waktu / total durasi"
                        className="font-mono text-[11.5px] takt-tabular text-slate-400 hover:text-white cursor-pointer transition-colors"
                      >
                        {showRemainingTime && liveDuration > 0
                          ? `-${formatDuration(Math.max(0, liveDuration - liveCurrentTime))}`
                          : formatDuration(liveDuration)}
                      </button>
                    </div>

                    {/* 4B. Precision Control Row: 3-Tap A-B Loop & Anchored Speed Quick-Picker Popover */}
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleAbLoopTap}
                        aria-label={
                          player.abLoop.enabled
                            ? 'Lepas A-B Loop'
                            : player.abLoop.pointASec !== null
                              ? 'Tandai titik B untuk mengulang segmen'
                              : 'Tandai titik A untuk mulai A-B Loop'
                        }
                        aria-pressed={player.abLoop.pointASec !== null}
                        className={`min-h-[40px] px-3 rounded-xl border text-[12px] font-medium takt-tabular inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                          player.abLoop.enabled
                            ? 'bg-[#2563EB]/15 border-[#38BDF8]/55 text-[#38BDF8]'
                            : player.abLoop.pointASec !== null
                              ? 'bg-white/[0.08] border-[#38BDF8]/40 text-white'
                              : 'bg-white/[0.04] border-white/[0.10] text-white/75 hover:text-white hover:bg-white/[0.08]'
                        }`}
                      >
                        <Repeat className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{abLoopButtonLabel}</span>
                      </button>

                      <div ref={speedPopoverRef} className="relative">
                        <AnimatePresence>
                          {speedPopoverOpen && (
                            <motion.div
                              key="precision-speed-popover"
                              initial={{ opacity: 0, y: 6, scale: 0.97 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0, y: 4, scale: 0.97 }}
                              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                              role="menu"
                              aria-label="Pilih kecepatan putar"
                              className="absolute bottom-full right-0 mb-2 z-40 w-[236px] rounded-2xl bg-[#0C1322]/96 border border-white/15 backdrop-blur-xl p-2 shadow-[0_16px_40px_rgba(0,0,0,0.75)]"
                            >
                              <div className="flex items-center justify-between px-2 pb-1.5 mb-1.5 border-b border-white/[0.08]">
                                <span className="text-[11px] font-medium text-white/65">
                                  Kecepatan Putar
                                </span>
                                <span className="font-mono text-[11px] takt-tabular text-[#38BDF8]">
                                  {formatSpeedLabel(player.playbackRate ?? 1)}
                                </span>
                              </div>
                              <div className="grid grid-cols-3 gap-1.5">
                                {PRECISION_SPEED_STEPS.map((rate) => {
                                  const active =
                                    Math.abs((player.playbackRate ?? 1) - rate) < 0.02;
                                  return (
                                    <button
                                      key={rate}
                                      type="button"
                                      role="menuitemradio"
                                      aria-checked={active}
                                      onClick={() => handleSelectPrecisionSpeed(rate)}
                                      className={`min-h-[38px] rounded-xl font-mono text-[12px] font-semibold takt-tabular transition-colors cursor-pointer ${
                                        active
                                          ? 'bg-[#2563EB] text-white'
                                          : 'bg-white/[0.05] text-white/80 hover:bg-white/[0.12] hover:text-white'
                                      }`}
                                    >
                                      {formatSpeedLabel(rate)}
                                    </button>
                                  );
                                })}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>

                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic(6);
                            setSpeedPopoverOpen((v) => !v);
                          }}
                          aria-label="Atur kecepatan putar"
                          aria-expanded={speedPopoverOpen}
                          aria-haspopup="menu"
                          className={`min-h-[40px] px-3 rounded-xl border text-[12px] font-mono font-semibold takt-tabular inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                            Math.abs((player.playbackRate ?? 1) - 1) >= 0.02 || speedPopoverOpen
                              ? 'bg-[#2563EB]/15 border-[#38BDF8]/55 text-[#38BDF8]'
                              : 'bg-white/[0.04] border-white/[0.10] text-white/75 hover:text-white hover:bg-white/[0.08]'
                          }`}
                        >
                          <Gauge className="w-3.5 h-3.5 shrink-0" />
                          <span>{formatSpeedLabel(player.playbackRate ?? 1)}</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* 5. Dark Editorial Industrial Transport Controls (#38BDF8 Play/Pause) */}
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        player.toggleShuffle();
                      }}
                      aria-label="Mode acak"
                      aria-pressed={player.shuffle}
                      className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                        player.shuffle ? 'text-[#38BDF8]' : 'text-[#8E9690] hover:text-[#F4F7F4]'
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
                      aria-label="Lagu sebelumnya"
                      className="w-12 h-12 rounded-full text-[#F4F7F4] active:scale-90 flex items-center justify-center transition-transform cursor-pointer"
                    >
                      <SkipBack className="w-7 h-7 fill-current" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(10);
                        player.togglePlayPause();
                      }}
                      aria-label={player.isPlaying ? 'Jeda' : 'Putar'}
                      style={{
                        boxShadow:
                          '0 0 28px rgba(37, 99, 235, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.25)',
                      }}
                      className="w-[68px] h-[68px] rounded-full bg-gradient-to-b from-[#3B82F6] to-[#2563EB] hover:from-[#60A5FA] hover:to-[#3B82F6] text-white active:scale-95 transition-all flex items-center justify-center cursor-pointer"
                    >
                      {player.isLoading ? (
                        <XKilatLoader variant="mini" size={26} />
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
                      aria-label="Lagu berikutnya"
                      className="w-12 h-12 rounded-full text-[#F4F7F4] active:scale-90 flex items-center justify-center transition-transform cursor-pointer"
                    >
                      <SkipForward className="w-7 h-7 fill-current" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        player.cycleRepeat();
                      }}
                      aria-label={`Ulang: ${player.repeat}`}
                      className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                        player.repeat !== 'off' ? 'text-[#38BDF8]' : 'text-[#8E9690] hover:text-[#F4F7F4]'
                      }`}
                    >
                      {player.repeat === 'one' ? (
                        <Repeat1 className="w-5 h-5" />
                      ) : (
                        <Repeat className="w-5 h-5" />
                      )}
                    </button>
                  </div>

                  {/* 6. Clean Bottom Utility Row: Full Lyrics · Glassmorphic Audio Output / Spatial Pill · Queue */}
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        setLyricsFullscreen(true);
                      }}
                      aria-label="Buka Lirik Penuh"
                      className="relative w-11 h-11 rounded-full hover:bg-white/[0.08] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <MessageSquareQuote className="w-5 h-5" />
                      {inlineKaraokeLines.length > 0 && (
                        <span
                          aria-hidden="true"
                          className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#38BDF8] shadow-[0_0_6px_rgba(56,189,248,0.85)]"
                        />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        onOpenEq();
                      }}
                      aria-label="Output Audio dan Equalizer Spatial"
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] backdrop-blur-md text-xs font-semibold text-white/95 active:scale-95 transition-all cursor-pointer"
                    >
                      <Headphones className="w-4 h-4 text-[#3B82F6] shrink-0" aria-hidden="true" />
                      <span className="truncate max-w-[160px]">
                        ReFourX Audio · {sampleRateLabel}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        onOpenQueue();
                      }}
                      aria-label="Buka Antrean"
                      className="w-11 h-11 rounded-full hover:bg-white/[0.08] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <ListMusic className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                {/* 7. BORDERLESS EDITORIAL LYRICS & CHORD STREAM (Right Column) */}
                <div className="lg:col-span-7 min-w-0 max-w-full w-full">
                  <LiquidGlassSurface
                    batterySaver={batterySaver}
                    extraDataSaver={extraDataSaver}
                    showBubble={false}
                    className="rounded-3xl p-4 sm:p-6 flex flex-col min-w-0 max-w-full w-full overflow-hidden"
                  >
                    {/* Editorial Header with Progressive Disclosure Tuner & Sync */}
                    <div className="relative z-10 flex flex-col gap-3 pb-3.5 mb-3.5 border-b border-white/[0.07] min-w-0 w-full">
                      <div className="flex justify-between items-center gap-2 min-w-0 w-full">
                        <div className="flex items-center gap-2 min-w-0">
                          <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-zinc-200 whitespace-nowrap">
                            Lirik &amp; Chord
                          </h3>
                          {enhancedSampleLineCount > 0 && (
                            <span className="text-[11px] font-medium text-[#38BDF8]/80 whitespace-nowrap truncate">
                              · Karaoke
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(5);
                              setInlineTunerOpen((v) => !v);
                            }}
                            aria-expanded={inlineTunerOpen}
                            aria-label="Buka atau tutup Tuner dan Sinkronisasi Lirik"
                            className={`h-8 px-2.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                              inlineTunerOpen || player.lyricOffsetMs !== 0 || showInlineChords
                                ? 'bg-[#2563EB]/18 text-[#38BDF8]'
                                : 'bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 hover:text-white'
                            }`}
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            <span>Tuner &amp; Sync</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(6);
                              setVisualizerFullscreen(true);
                            }}
                            aria-label="Buka Visualizer"
                            className="h-8 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-semibold text-zinc-200 hover:text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                          >
                            <AudioLines className="w-3.5 h-3.5 text-[#38BDF8]" />
                            <span className="hidden sm:inline">Visualizer</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(6);
                              setLyricsFullscreen(true);
                            }}
                            aria-label="Perluas lirik layar penuh"
                            className="h-8 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-semibold text-zinc-200 hover:text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                          >
                            <Maximize2 className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Layar Penuh</span>
                          </button>
                        </div>
                      </div>

                      {/* Collapsible Technical Controls (Hidden by default for clean reading canvas) */}
                      {inlineTunerOpen && (
                        <div
                          className="flex items-center gap-2 overflow-x-auto no-scrollbar overscroll-x-contain w-full min-w-0 pb-0.5"
                          style={{ touchAction: 'pan-x' }}
                          role="toolbar"
                          aria-label="Kontrol sinkronisasi lirik dan chord"
                        >
                          <div className="inline-flex items-center gap-1 rounded-xl bg-black/35 border border-white/10 px-1.5 py-1 text-[11px] font-mono tabular-nums shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic(5);
                                player.adjustLyricOffset(-500);
                              }}
                              aria-label="Majukan lirik 0.5 detik"
                              className="px-1.5 h-6 rounded-md bg-white/[0.06] hover:bg-white/15 text-zinc-200 hover:text-white font-semibold cursor-pointer shrink-0"
                            >
                              -0.5s
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic(5);
                                player.resetLyricOffset();
                              }}
                              title="Reset offset lirik ke 0.0s"
                              aria-label="Reset offset lirik"
                              className={`px-2 h-6 rounded-md font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                                player.lyricOffsetMs !== 0
                                  ? 'bg-[#2563EB] text-white'
                                  : 'text-zinc-200 hover:text-white'
                              }`}
                            >
                              Sync {formatOffsetLabel(player.lyricOffsetMs)}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic(5);
                                player.adjustLyricOffset(500);
                              }}
                              aria-label="Tunda lirik 0.5 detik"
                              className="px-1.5 h-6 rounded-md bg-white/[0.06] hover:bg-white/15 text-zinc-200 hover:text-white font-semibold cursor-pointer shrink-0"
                            >
                              +0.5s
                            </button>
                          </div>

                          <div className="inline-flex items-center gap-1 rounded-xl bg-black/35 border border-white/10 px-2 py-1 text-[11px] font-mono tabular-nums shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic(6);
                                setShowInlineChords((v) => !v);
                              }}
                              aria-pressed={showInlineChords}
                              aria-label="Tampilkan atau sembunyikan chord gitar"
                              className={`px-2 py-0.5 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                                showInlineChords
                                  ? 'bg-[#2563EB] text-white'
                                  : 'text-zinc-200 hover:text-white'
                              }`}
                            >
                              Chord {currentChordKeyLabel}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic(6);
                                setShowInlineChords(true);
                                setChordTranspose((v) => Math.max(-6, v - 1));
                              }}
                              aria-label="Turunkan setengah nada"
                              className="w-6 h-6 rounded-md bg-white/[0.06] hover:bg-white/15 text-zinc-200 hover:text-white flex items-center justify-center font-bold cursor-pointer shrink-0"
                            >
                              −
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic(6);
                                setShowInlineChords(true);
                                setChordTranspose((v) => Math.min(6, v + 1));
                              }}
                              aria-label="Naikkan setengah nada"
                              className="w-6 h-6 rounded-md bg-white/[0.06] hover:bg-white/15 text-zinc-200 hover:text-white flex items-center justify-center font-bold cursor-pointer shrink-0"
                            >
                              +
                            </button>
                            <span className="px-1.5 text-zinc-400 whitespace-nowrap shrink-0">
                              Capo {currentCapoFret}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Scrollable Borderless Editorial Lyrics Stream */}
                    <div
                      onWheel={() => {
                        setInlineLyricUserScrolling(true);
                        if (inlineScrollTimerRef.current) window.clearTimeout(inlineScrollTimerRef.current);
                        inlineScrollTimerRef.current = window.setTimeout(() => {
                          setInlineLyricUserScrolling(false);
                        }, 6000);
                      }}
                      onTouchMove={() => {
                        setInlineLyricUserScrolling(true);
                        if (inlineScrollTimerRef.current) window.clearTimeout(inlineScrollTimerRef.current);
                        inlineScrollTimerRef.current = window.setTimeout(() => {
                          setInlineLyricUserScrolling(false);
                        }, 6000);
                      }}
                      className="relative z-10 max-h-[320px] lg:max-h-[430px] overflow-y-auto space-y-3.5 pr-2 no-scrollbar"
                    >
                      {player.lyricsLoading ? (
                        <div className="py-12 flex items-center justify-center gap-2 text-xs text-zinc-400">
                          <XKilatLoader variant="mini" size={16} />
                          <span>Memuat lirik...</span>
                        </div>
                      ) : player.lyrics?.synced && player.lyrics.synced.length > 0 ? (
                        player.lyrics.synced.map((line, realIdx) => {
                          const isActive = realIdx === activeLyricIndex;
                          const dist = Math.abs(realIdx - activeLyricIndex);
                          const karaokeMatch = inlineKaraokeLines[realIdx];
                          const chords =
                            showInlineChords && karaokeMatch?.chords?.length
                              ? karaokeMatch.chords.map((c) => transposeChord(c, chordTranspose))
                              : [];
                          const depthOpacity = isActive
                            ? 'opacity-100'
                            : dist === 1
                              ? 'opacity-60 hover:opacity-90'
                              : dist === 2
                                ? 'opacity-38 hover:opacity-80'
                                : 'opacity-25 hover:opacity-75';
                          return (
                            <button
                              key={`${line.time}-${realIdx}`}
                              ref={isActive ? activeLyricRef : null}
                              type="button"
                              onClick={() => {
                                triggerHaptic(6);
                                setInlineLyricUserScrolling(false);
                                player.seekTo(
                                  computeSeekTimeForLyricSec(line.time, player.lyricOffsetMs)
                                );
                              }}
                              className={`block w-full text-left py-1 transition-all duration-300 cursor-pointer ${depthOpacity}`}
                            >
                              {chords.length > 0 && (
                                <span className="block font-mono text-[11px] font-semibold tracking-wide text-[#38BDF8] mb-0.5">
                                  {chords.join('   ')}
                                </span>
                              )}
                              <span
                                className={`block leading-snug transition-all duration-300 ${
                                  isActive
                                    ? 'font-display text-xl sm:text-2xl font-bold text-[#FFFFFF]'
                                    : 'text-base sm:text-lg font-semibold text-white/80'
                                }`}
                              >
                                {line.text}
                              </span>
                            </button>
                          );
                        })
                      ) : player.lyrics?.plain ? (
                        <div className="space-y-3">
                          {player.lyrics.plain
                            .split(/\r?\n/)
                            .map((raw) => raw.trim())
                            .filter(Boolean)
                            .map((line, idx) => (
                              <p
                                key={`plain-${idx}`}
                                className="text-sm sm:text-base font-medium leading-relaxed text-zinc-300"
                              >
                                {line}
                              </p>
                            ))}
                        </div>
                      ) : (
                        <div className="py-8 text-center space-y-3 max-w-sm mx-auto">
                          <p className="text-sm text-zinc-300 leading-relaxed">
                            {player.lyrics?.instrumental
                              ? 'Trek instrumental — nikmati spektrum audio penuh.'
                              : isLikelyRemixTrack(track.title, track.artist)
                                ? 'Lirik tidak tersedia untuk versi remix ini — Cari Lirik Manual'
                                : 'Lirik belum tersedia untuk lagu ini — Cari Lirik Manual'}
                          </p>
                          {!player.lyrics?.instrumental && (
                            <form
                              onSubmit={async (e) => {
                                e.preventDefault();
                                setInlineManualFeedback(null);
                                const ok = await player.searchLyricsManual(inlineManualQuery);
                                if (!ok) {
                                  setInlineManualFeedback('Lirik tidak ditemukan untuk judul tersebut.');
                                }
                              }}
                              className="flex items-center gap-2"
                            >
                              <input
                                type="text"
                                value={inlineManualQuery}
                                onChange={(e) => setInlineManualQuery(e.target.value)}
                                placeholder="Ketik judul lagu asli..."
                                className="flex-1 h-9 px-3 rounded-xl bg-[#0C1322] border border-white/15 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#38BDF8]"
                              />
                              <button
                                type="submit"
                                disabled={player.lyricsLoading || inlineManualQuery.trim().length < 2}
                                className="h-9 px-3.5 rounded-xl bg-[#2563EB] text-white text-xs font-bold disabled:opacity-50 cursor-pointer shrink-0"
                              >
                                Cari
                              </button>
                            </form>
                          )}
                          {inlineManualFeedback && (
                            <p className="text-xs text-amber-300">{inlineManualFeedback}</p>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Card Footer Actions */}
                    <div className="relative z-10 flex items-center justify-between gap-3 pt-4 mt-4 border-t border-white/10">
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          saveTimedMoment({
                            trackId: track.id,
                            title: track.title,
                            artist: track.artist,
                            positionSec: Math.floor(player.currentTime),
                            note: `Momen di ${formatDuration(player.currentTime)}`,
                          });
                          setMomentsVersion((v) => v + 1);
                          setMomentSavedNote(`Tersimpan (${formatDuration(player.currentTime)})`);
                          window.setTimeout(() => setMomentSavedNote(null), 2200);
                        }}
                        className="text-xs font-semibold text-[#FFFFFF] hover:text-[#38BDF8] transition-colors cursor-pointer"
                      >
                        {momentSavedNote || 'Tandai Momen Ini'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          setLyricsFullscreen(true);
                        }}
                        className="text-xs font-medium text-zinc-400 hover:text-white transition-colors cursor-pointer"
                      >
                        Layar Penuh
                      </button>
                    </div>
                  </LiquidGlassSurface>
                </div>
              </div>
            </div>

            {/* CLEAN SPOTIFY-STYLE BOTTOM ACTION SHEET (from ••• button) */}
            <AnimatePresence>
              {moreSheetOpen && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => {
                    setMoreSheetOpen(false);
                    setMoreSheetBlockPicker(false);
                  }}
                  className="fixed inset-0 z-[55] bg-black/65 backdrop-blur-xs flex items-end justify-center"
                >
                  <motion.div
                    initial={{ y: '100%' }}
                    animate={{ y: 0 }}
                    exit={{ y: '100%' }}
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    onClick={(e) => e.stopPropagation()}
                    className="w-full max-w-lg rounded-t-3xl bg-[#161616] border-t border-white/10 p-5 pb-safe space-y-2"
                  >
                    <div className="w-10 h-1 rounded-full bg-white/20 mx-auto mb-3" />
                    <div className="pb-2 border-b border-white/[0.07]">
                      <p className="text-sm font-bold text-[#FFFFFF] truncate">{track.title}</p>
                      <p className="text-xs text-white/55 truncate">{track.artist}</p>
                    </div>

                    {moreSheetBlockPicker ? (
                      <BlockTrackChoiceMenu
                        track={track}
                        onCancel={() => setMoreSheetBlockPicker(false)}
                        onSelectMode={(mode) => {
                          triggerHaptic(10);
                          if (onBlockTrack) {
                            onBlockTrack(track, mode);
                          } else {
                            blockTrack(track, mode);
                          }
                          setMoreSheetBlockPicker(false);
                          setMoreSheetOpen(false);
                        }}
                      />
                    ) : (
                      [
                      {
                        label: 'Equalizer & DSP Pro',
                        icon: <Sliders className="w-4 h-4 text-[#FFFFFF]" />,
                        onClick: () => {
                          setMoreSheetOpen(false);
                          onOpenEq();
                        },
                      },
                      ...(onOpenBooster
                        ? [
                            {
                              label: `Volume Booster (${player.boostPercent}%)`,
                              icon: <Volume2 className="w-4 h-4 text-[#38BDF8]" />,
                              onClick: () => {
                                setMoreSheetOpen(false);
                                onOpenBooster();
                              },
                            },
                          ]
                        : []),
                      ...(onOpenSongClipStory
                        ? [
                            {
                              label: 'Buat Story Cuplikan Lagu',
                              icon: <Sparkles className="w-4 h-4 text-[#38BDF8]" />,
                              onClick: () => {
                                setMoreSheetOpen(false);
                                onOpenSongClipStory(track);
                              },
                            },
                          ]
                        : []),
                      ...(onOpenStudio
                        ? [
                            {
                              label: 'Buat Poster / Story (ReFourX Studio)',
                              icon: <Sparkles className="w-4 h-4 text-[#FFFFFF]" />,
                              onClick: () => {
                                setMoreSheetOpen(false);
                                onOpenStudio();
                              },
                            },
                          ]
                        : []),
                      ...(onOpenSocial
                        ? [
                            {
                              label: 'Kirim ke ReFourX DM',
                              icon: <MessageCircle className="w-4 h-4 text-[#FFFFFF]" />,
                              onClick: () => {
                                setMoreSheetOpen(false);
                                onOpenSocial();
                              },
                            },
                          ]
                        : []),
                      ...(onOpenDriving
                        ? [
                            {
                              label: 'Mode Berkendara',
                              icon: <Car className="w-4 h-4 text-[#FFFFFF]" />,
                              onClick: () => {
                                setMoreSheetOpen(false);
                                onOpenDriving();
                              },
                            },
                          ]
                        : []),
                      {
                        label: t.addToPlaylist,
                        icon: <Plus className="w-4 h-4 text-white/80" />,
                        onClick: () => {
                          setMoreSheetOpen(false);
                          onOpenContextMenu(track);
                        },
                      },
                      {
                        label:
                          downloadState?.status === 'downloading' ||
                          downloadState?.status === 'queued'
                            ? `Menyiapkan... ${downloadState.progress > 0 ? `${downloadState.progress}%` : ''}`
                            : isOfflineSaved
                              ? 'Tersimpan Offline'
                              : t.saveOffline,
                        icon:
                          downloadState?.status === 'downloading' ||
                          downloadState?.status === 'queued' ? (
                            <Loader2 className="w-4 h-4 animate-spin text-[#38BDF8]" />
                          ) : isOfflineSaved ? (
                            <Check className="w-4 h-4 text-[#38BDF8]" />
                          ) : (
                            <Download className="w-4 h-4 text-white/80" />
                          ),
                        onClick: () => {
                          setMoreSheetOpen(false);
                          if (
                            !isOfflineSaved &&
                            downloadState?.status !== 'downloading' &&
                            downloadState?.status !== 'queued'
                          ) {
                            onDownloadTrack(track);
                          }
                        },
                      },
                      {
                        label: `Timer Tidur (${sleepBadgeText})`,
                        icon: <Moon className="w-4 h-4 text-white/80" />,
                        onClick: () => {
                          cycleSleepTimer();
                        },
                      },
                      {
                        label: `Kecepatan Putar (${player.playbackRate ?? 1}×)`,
                        icon: <Gauge className="w-4 h-4 text-white/80" />,
                        onClick: () => {
                          cyclePlaybackSpeed();
                        },
                      },
                      {
                        label: 'Cari Lagu Serupa',
                        icon: <Radio className="w-4 h-4 text-white/80" />,
                        onClick: () => {
                          setMoreSheetOpen(false);
                          onSetExpanded(false);
                          onFindSimilarByPsychology(track);
                        },
                      },
                      {
                        label: 'Blokir Lagu',
                        icon: <Ban className="w-4 h-4 text-rose-400" />,
                        onClick: () => {
                          triggerHaptic(8);
                          setMoreSheetBlockPicker(true);
                        },
                      },
                    ].map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        onClick={item.onClick}
                        className={`w-full min-h-[44px] px-3 rounded-xl hover:bg-white/[0.06] flex items-center gap-3 text-left text-sm font-medium cursor-pointer ${
                          item.label === 'Blokir Lagu' ? 'text-rose-300 hover:bg-rose-500/[0.10]' : 'text-[#FFFFFF]'
                        }`}
                      >
                        {item.icon}
                        <span className="truncate">{item.label}</span>
                      </button>
                    ))
                    )}
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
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
            className="fixed inset-0 z-[60] bg-[#0C1322] bg-gradient-to-b from-[#141A17] via-[#0D100F] to-[#080909] opacity-100 flex flex-col justify-between p-5 pt-safe pb-safe"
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
                className="w-11 h-11 rounded-full bg-[#0F172A] border border-white/10 text-white flex items-center justify-center cursor-pointer shrink-0"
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
                className="w-12 h-12 rounded-full bg-[#0F172A] border border-white/10 text-white flex items-center justify-center cursor-pointer"
              >
                <SkipBack className="w-5 h-5 fill-current" />
              </button>
              <button
                type="button"
                onClick={player.togglePlayPause}
                aria-label={player.isPlaying ? 'Jeda' : 'Putar'}
                className="w-16 h-16 rounded-full bg-[var(--takt-accent)] text-[#080D18]  flex items-center justify-center cursor-pointer"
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
                className="w-12 h-12 rounded-full bg-[#0F172A] border border-white/10 text-white flex items-center justify-center cursor-pointer"
              >
                <SkipForward className="w-5 h-5 fill-current" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* C3. FULL-SCREEN KARAOKE LYRICS, TRANSLATION, ROMANIZATION & GUITAR CHORDS */}
      <AnimatePresence>
        {lyricsFullscreen && (
          <LyricsFullscreenView
            open={lyricsFullscreen}
            player={player}
            initialTranspose={chordTranspose}
            batterySaver={batterySaver || extraDataSaver}
            isOfflineSaved={isOfflineSaved}
            onDownloadTrack={onDownloadTrack}
            onClose={() => setLyricsFullscreen(false)}
            onCreateLyricCard={(lines) => {
              setLyricsFullscreen(false);
              onOpenStudio?.(lines);
            }}
            onShareMomentToDm={(moment) => {
              setLyricsFullscreen(false);
              if (onShareMomentToDm) {
                onShareMomentToDm(moment);
              } else if (onOpenSocial) {
                onOpenSocial();
              }
            }}
            onMomentsChanged={() => setMomentsVersion((v) => v + 1)}
          />
        )}
      </AnimatePresence>
    </>
  );
};
