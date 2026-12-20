import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  AlertTriangle,
  Camera,
  Check,
  ChevronDown,
  Download,
  Eraser,
  FileText,
  Film,
  Image as ImageIcon,
  Layers,
  ListMusic,
  Mic,
  Paintbrush,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import { mediaProxyUrl } from '../lib/api';
import {
  getEffectiveTrackLyrics,
  resetTrackLyricsToSource,
  saveAutoTrackLyrics,
  saveUserTrackLyrics,
} from '../services/lyrics/lyricsStore';
import { resolveLyrics } from '../services/lyrics/providers';
import {
  cleanLyricQueryTitle,
  computeEffectiveLyricTimeSec,
  formatOffsetLabel,
  isLikelyRemixTrack,
  loadTrackLyricOffsetMs,
  saveTrackLyricOffsetMs,
} from '../services/lyricsEngine';
import {
  formatLyricOriginLabel,
  isApproximateOrigin,
  type LyricLine,
  type LyricOrigin,
} from '../services/lyrics/types';
import {
  StudioLyricsEditorModal,
  type StudioLyricsEditorMode,
} from './StudioLyricsEditorModal';
import {
  buildExportFileName,
  estimateExportSizeMb,
  loadExportAudioPreference,
  prepareStudioExportAudio,
  saveExportAudioPreference,
  selectAdaptiveBitrate,
  type PreparedStudioAudio,
  type StudioAudioErrorCode,
  type StudioAudioExportMode,
} from '../services/studioAudioSource';
import {
  applyCardTransformDelta,
  computeSmartSnap,
  computeStudioPosterSafeLayout,
  createForegroundCutoutCanvas,
  DEFAULT_STUDIO_STAMPS,
  formatCameraDate,
  getDefaultCardTransforms,
  getStudioExportDimensions,
  getStudioSharpPreviewDimensions,
  hitTestStudioCard,
  renderStudioPosterToCanvas,
  STUDIO_CARD_FORMATS,
  STUDIO_FILM_LUTS,
  STUDIO_LAYOUT_PRESETS,
  type StudioAspectRatio,
  type StudioBrushMode,
  type StudioCardFormat,
  type StudioCardTransform,
  type StudioFilmLutId,
  type StudioLayoutPresetId,
  type StudioPosterConfig,
  type StudioRefineStroke,
  type StudioStampsConfig,
  type StudioTrackItem,
} from '../services/studioRenderer';
import {
  ensureValidCanvasSize,
  STUDIO_DEFAULT_CANVAS_HEIGHT,
  STUDIO_DEFAULT_CANVAS_WIDTH,
} from '../services/studioCanvasGuard';
import {
  BEAT_SYNC_EFFECTS,
  BODY_MOTION_FILTERS,
  buildPseudoWaveform,
  clampClipWindow,
  CODING_PARTICLE_STYLES,
  DEFAULT_LOCKSCREEN_NOTIFICATIONS,
  disposeStudioResources,
  extractClipLyrics,
  formatClipTime,
  getLyricPreviewAt,
  getVideoExportCanvasDimensions,
  ALL_REELS_TEMPLATES,
  MOTION_LYRIC_STYLES,
  renderReelsVideoFrame,
  SCENE_TRANSITIONS,
  type BeatSyncEffectId,
  type BodyMotionFilterId,
  type CodingParticleStyle,
  type CustomNotificationItem,
  type MotionLyricStyleId,
  type ReelsSceneItem,
  type ReelsStudioConfig,
  type ReelsTemplateId,
  type SceneTransitionId,
  type StudioVideoAspect,
} from '../services/studioVideoEngine';
import {
  buildStudioDraftId,
  loadStudioDraft,
  saveStudioDraft,
} from '../db/offlineStore';
import type { SyncedLyricLine, Track } from '../types/music';
import { triggerHaptic } from '../utils/appPreferences';
import { analyzeTrackPsychology } from '../utils/musicPsychology';
import { formatDuration } from '../utils/dataTracker';
import { TrackArtwork } from './TrackArtwork';
import { searchAllSources } from '../services/sources/registry';
import { BUILTIN_STUDIO_TRACKS } from '../audio/builtinCatalog';
import {
  detectTransparentAlphaExportCapability,
  exportTransparentLyricOverlay,
  sanitizeStudioLyricLines,
  type AlphaOverlayExportMode,
} from '../features/v9/studio/studioUltraHdEngine';
import { shareMediaFileOnly } from '../services/social/audioShareExporter';
import type { BeatIntensityLevel } from '../features/v9/studio/beatSyncAutoCut';
import type { EditorialStudioPresetId } from '../services/studioViralPresets';
import {
  createDefaultAestheticUserVideoConfig,
  getAestheticAspectDimensions,
  type AestheticUserMediaClip,
  type AestheticUserVideoConfig,
} from '../services/studio/aestheticUserVideoEngine';
import { renderAestheticUserVideoFrame } from '../services/studio/aestheticFrameRenderer';
import {
  loadRecentStudioExports,
  ObjectUrlRegistry,
  pickBestSocialExportMime,
  recordRecentStudioExport,
  resolveExportResolutionFallback,
  shareStudioExportBlob,
  type RecentStudioExportItem,
} from '../services/studio/webCodecsPipeline';
import {
  canRedoStudioHistory,
  canUndoStudioHistory,
  createStudioHistory,
  loadStudioDraft as loadV13StudioDraft,
  pushStudioHistory,
  redoStudioHistory,
  saveStudioDraft as saveV13StudioDraft,
  undoStudioHistory,
  type StudioHistoryStack,
} from '../services/studio/studioDraftStore';
import { StudioPresetGallery } from './studio/StudioPresetGallery';
import { AestheticUserVideoInspector } from './studio/AestheticUserVideoInspector';
import { StudioAudioTrimmerBar } from './studio/StudioAudioTrimmerBar';
import { StudioExportPanel } from './studio/StudioExportPanel';
import { MultiSongPosterModal } from './MultiSongPosterModal';
import {
  suggestLeoStudioClip,
  type LeoStudioClipSuggestion,
} from '../features/v10/voiceBot/leoStudioHelper';
import {
  computeStudioPreviewBudget,
  createThrottledProgressReporter,
  downscaleImageForStudio,
  resolveSafeStudioExportPlan,
  safeStudioRenderFrame,
  STUDIO_MAX_VIDEO_FILE_BYTES,
} from '../services/studio/studioStabilityEngine';
import {
  deleteStudioRecipeFromVault,
  loadSavedStudioRecipes,
  loadStudioProConfig,
  saveStudioProConfig,
  saveStudioRecipeToVault,
  snapTimeToBpmBeat,
  type SavedStudioProRecipe,
  type StudioPlatformExportPreset,
  type StudioProConfig,
} from '../services/studio/studioProFeatures';
import { renderStudioProOverlays } from '../services/studio/studioProOverlayRenderer';
import { StudioErrorBoundary } from './studio/StudioErrorBoundary';
import { StudioProToolboxPanel } from './studio/StudioProToolboxPanel';

/** Live bridge to the app's audio player so Studio can play, sync & record the chosen part. */
export interface StudioPlaybackBridge {
  isPlaying: boolean;
  duration: number;
  syncedLyrics: SyncedLyricLine[];
  getPlaybackTime: () => number;
  seekTo: (sec: number) => void;
  togglePlayPause: () => Promise<void>;
  getAnalyserNode: () => AnalyserNode | null;
  getAudioCaptureStream: () => MediaStream | null;
  getActiveAudioUrl?: () => string | null;
  getActiveChannel?: () => 'dsp' | 'direct' | 'youtube' | 'native';
}

interface KlyxStudioModalProps {
  open: boolean;
  trackTitle: string;
  artist: string;
  currentTrack?: Track | null;
  availableTracks?: Track[];
  defaultLyrics?: string[];
  streakDays?: number;
  playback?: StudioPlaybackBridge;
  onOpenCam?: () => void;
  onClose: () => void;
}

const StudioFold: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[var(--takt-surface)]">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="w-full h-11 px-3.5 flex items-center justify-between text-[13px] font-semibold text-[var(--takt-text)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--takt-accent)] rounded-2xl"
      >
        <span>{title}</span>
        <ChevronDown className={`w-4 h-4 text-[var(--takt-text-muted)] transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="px-3.5 pb-3.5 space-y-3">{children}</div>}
    </div>
  );
};

type StudioDockTab = 'media' | 'tracks' | 'style' | 'cutout' | 'export';

function loadImageOnce(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img.naturalWidth > 0 ? img : null);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function extractVideoIdFromArtwork(url?: string | null): string | null {
  if (!url) return null;
  const m = url.match(/ytimg\.com\/vi(?:_webp)?\/([a-zA-Z0-9_-]{11})\//i);
  return m ? m[1] : null;
}

function upgradeArtworkUrlToHd(url: string): string {
  // iTunes / Apple Music small thumbnails (100x100bb -> 600x600bb)
  if (/\/\d{2,3}x\d{2,3}(bb)?\./i.test(url)) {
    return url.replace(/\/\d{2,3}x\d{2,3}(bb)?\./i, '/600x600$1.');
  }
  // Spotify CDN low-res 64px / 300px -> 640px HD
  if (url.includes('i.scdn.co/image/ab67616d00004851')) {
    return url.replace('ab67616d00004851', 'ab67616d0000b273');
  }
  // Deezer CDN 250x250 -> 1000x1000
  if (url.includes('e-cdns-images.dzcdn.net') && /250x250/.test(url)) {
    return url.replace('250x250', '1000x1000');
  }
  // YouTube low-res default/mqdefault -> maxresdefault
  if (/ytimg\.com\/vi\/([a-zA-Z0-9_-]{11})\/(default|mqdefault|hqdefault)\.jpg/i.test(url)) {
    return url.replace(/\/(default|mqdefault|hqdefault)\.jpg/i, '/maxresdefault.jpg');
  }
  return url;
}

/**
 * Loads highest-resolution album artwork safely onto Canvas without CORS taint:
 * 1) Upgraded HD artwork URL (>= 300px naturalWidth preferred) via mediaProxyUrl / direct
 * 2) YouTube maxresdefault -> sddefault -> hqdefault via mediaProxyUrl when videoId is available
 * 3) Original small thumbnail only as last resort if all HD candidates fail
 * 4) null -> GeometricCover monochrome fallback drawn natively on Canvas
 */
async function loadCanvasSafeCover(
  url: string | null | undefined,
  videoId?: string | null
): Promise<HTMLImageElement | null> {
  let smallFallback: HTMLImageElement | null = null;

  const tryLoadHd = async (src: string): Promise<HTMLImageElement | null> => {
    const img = await loadImageOnce(src);
    if (!img) return null;
    if (img.naturalWidth >= 300 && img.naturalHeight >= 300) return img;
    if (!smallFallback || img.naturalWidth > smallFallback.naturalWidth) {
      smallFallback = img;
    }
    return null;
  };

  if (url) {
    if (url.startsWith('data:image/') || url.startsWith('blob:')) {
      const localImg = await loadImageOnce(url);
      if (localImg) return localImg;
    } else {
      const hdUrl = upgradeArtworkUrlToHd(url);
      const candidates = hdUrl !== url ? [hdUrl, url] : [url];
      for (const candidate of candidates) {
        const viaProxy = await tryLoadHd(mediaProxyUrl(candidate));
        if (viaProxy) return viaProxy;
        const direct = await tryLoadHd(candidate);
        if (direct) return direct;
      }
    }
  }

  const resolvedVid = videoId || extractVideoIdFromArtwork(url);
  if (resolvedVid) {
    const ytCandidates = [
      `https://i.ytimg.com/vi/${resolvedVid}/maxresdefault.jpg`,
      `https://i.ytimg.com/vi/${resolvedVid}/sddefault.jpg`,
      `https://i.ytimg.com/vi/${resolvedVid}/hqdefault.jpg`,
    ];
    for (const ytUrl of ytCandidates) {
      const viaProxy = await tryLoadHd(mediaProxyUrl(ytUrl));
      if (viaProxy) return viaProxy;
      const direct = await tryLoadHd(ytUrl);
      if (direct) return direct;
    }
  }
  return smallFallback;
}

interface StudioPreviewLiveSnapshot {
  buildReelsConfig: (forExport?: boolean) => ReelsStudioConfig;
  buildRenderConfig: (forExport?: boolean) => StudioPosterConfig;
  playback?: StudioPlaybackBridge;
  startSec: number;
  actualClipLenSec: number;
  partMode: boolean;
  reelsTemplate: ReelsTemplateId;
  aestheticVideoMode: boolean;
  paintAestheticFrame: (canvas: HTMLCanvasElement, elapsedMs: number, forExport?: boolean) => void;
  paintProOverlays: (canvas: HTMLCanvasElement, elapsedMs: number, isExporting: boolean, lowPower: boolean, analyser?: AnalyserNode | null) => void;
  studioProConfig: StudioProConfig;
  videoReady: boolean;
  songDuration: number;
  onPerformanceSample?: (fps: number, lowPowerActive: boolean) => void;
}

interface StudioPreviewCanvasProps {
  open: boolean;
  recordingVideo: boolean;
  reelsTemplate: ReelsTemplateId;
  aspect: StudioAspectRatio;
  videoAspect: StudioVideoAspect;
  brushMode: StudioBrushMode;
  canvasRef: React.MutableRefObject<HTMLCanvasElement | null>;
  previewHostRef: React.MutableRefObject<HTMLDivElement | null>;
  containerSizeRef: React.MutableRefObject<{ width: number; height: number } | null>;
  playheadRef: React.MutableRefObject<HTMLDivElement | null>;
  liveRef: React.MutableRefObject<StudioPreviewLiveSnapshot>;
  simBaseRef: React.MutableRefObject<number>;
  lastSeekRef: React.MutableRefObject<number>;
  staticDrawNonce: number;
  onPointerDown: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onPointerMove: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onPointerUp: (e: React.PointerEvent<HTMLCanvasElement>) => void;
}

/**
 * Isolated 60fps Studio Preview Canvas (`React.memo`).
 * - Attaches ResizeObserver on the preview host container and computes DPR (clamped <= 2)
 *   for crisp HD preview resolution (9:16 -> 720x1280, 1:1 -> 1080x1080, 16:9 -> 1280x720).
 * - Never zeroes the canvas when switching aspect ratios or presets (eliminates black flash),
 *   and strictly calls `disposeStudioResources()` when the modal closes or unmounts.
 */
const StudioPreviewCanvas = React.memo<StudioPreviewCanvasProps>(
  ({
    open,
    recordingVideo,
    reelsTemplate,
    aspect,
    videoAspect,
    brushMode,
    canvasRef,
    previewHostRef,
    containerSizeRef,
    playheadRef,
    liveRef,
    simBaseRef,
    lastSeekRef,
    staticDrawNonce,
    onPointerDown,
    onPointerMove,
    onPointerUp,
  }) => {
    const playbackTimeRef = useRef(0);
    const lowPowerAutoRef = useRef(false);
    const activeRafIdRef = useRef<number>(0);

    const paintCurrentFrameSync = useCallback(
      (elapsedMs = 0) => {
        const canvas = canvasRef.current;
        if (!canvas || recordingVideo) return;
        ensureValidCanvasSize(canvas, canvas.width || STUDIO_DEFAULT_CANVAS_WIDTH, canvas.height || STUDIO_DEFAULT_CANVAS_HEIGHT);
        const L = liveRef.current;
        const isNativeMobile = Capacitor.isNativePlatform();
        const budget = computeStudioPreviewBudget({
          mode: L.studioProConfig.performanceMode,
          isNativeMobile,
          isHidden: typeof document !== 'undefined' && document.hidden,
          isStaticPoster: !L.aestheticVideoMode && L.reelsTemplate === 'poster-3d' && !L.videoReady,
          autoLowPowerTriggered: lowPowerAutoRef.current,
        });
        const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, budget.maxDpr);
        const containerSize = containerSizeRef.current;
        safeStudioRenderFrame(() => {
          if (L.aestheticVideoMode) {
            L.paintAestheticFrame(canvas, elapsedMs, false);
          } else if (L.reelsTemplate !== 'poster-3d') {
            const reelsCfg = L.buildReelsConfig(false);
            renderReelsVideoFrame(
              canvas,
              {
                ...reelsCfg,
                previewMode: true,
                previewContainerSize: containerSize,
                dpr,
                lowPowerPreview: budget.useLowPowerPreview || reelsCfg.lowPowerPreview,
              },
              elapsedMs
            );
          } else {
            renderStudioPosterToCanvas(
              canvas,
              {
                ...L.buildRenderConfig(false),
                previewMode: true,
                previewContainerSize: containerSize,
                dpr,
              },
              elapsedMs
            );
          }
          L.paintProOverlays(canvas, elapsedMs, false, budget.useLowPowerPreview, null);
        });
      },
      [canvasRef, containerSizeRef, liveRef, recordingVideo]
    );

    // ResizeObserver on preview container + immediate sharp redraw on resize or aspectRatio change
    useEffect(() => {
      if (!open || recordingVideo) return;
      const host = previewHostRef.current;
      const measureAndPaint = () => {
        if (host) {
          const rect = host.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            containerSizeRef.current = { width: Math.round(rect.width), height: Math.round(rect.height) };
          }
        }
        paintCurrentFrameSync(0);
      };

      measureAndPaint();

      if (!host || typeof ResizeObserver === 'undefined') return;
      const ro = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (entry && entry.contentRect.width > 0 && entry.contentRect.height > 0) {
          containerSizeRef.current = {
            width: Math.round(entry.contentRect.width),
            height: Math.round(entry.contentRect.height),
          };
          paintCurrentFrameSync(0);
        }
      });
      ro.observe(host);
      return () => ro.disconnect();
    }, [open, recordingVideo, aspect, videoAspect, reelsTemplate, previewHostRef, containerSizeRef, paintCurrentFrameSync]);

    // Adaptive, memory-safe preview render loop — paces FPS on Android WebView, pauses when hidden,
    // zero parent React state updates per frame, and exception-guarded so it never force-closes.
    useEffect(() => {
      if (!open || recordingVideo) return;
      const isNativeMobile = Capacitor.isNativePlatform();
      let lastPaintMs = performance.now();
      let lastFpsSampleMs = lastPaintMs;
      let framesInSampleWindow = 0;
      let slowFrames = 0;
      simBaseRef.current = lastPaintMs;

      // Paint first frame synchronously before scheduling rAF to guarantee zero black flash
      paintCurrentFrameSync(0);

      const loop = () => {
        const canvas = canvasRef.current;
        const L = liveRef.current;
        const nowMs = performance.now();
        const isHidden = typeof document !== 'undefined' && document.hidden;
        const budget = computeStudioPreviewBudget({
          mode: L.studioProConfig.performanceMode,
          isNativeMobile,
          isHidden,
          isStaticPoster: !L.aestheticVideoMode && L.reelsTemplate === 'poster-3d' && !L.videoReady,
          autoLowPowerTriggered: lowPowerAutoRef.current,
        });

        if (budget.shouldPauseLoop) {
          activeRafIdRef.current = window.requestAnimationFrame(loop);
          return;
        }

        const sinceLastPaint = nowMs - lastPaintMs;
        if (sinceLastPaint < budget.minFrameIntervalMs) {
          activeRafIdRef.current = window.requestAnimationFrame(loop);
          return;
        }

        const paintStartMs = performance.now();
        lastPaintMs = nowMs;

        const len = Math.max(1, L.actualClipLenSec);
        const pb = L.playback;
        let elapsedSec = ((nowMs - simBaseRef.current) / 1000) % len;
        let live = false;

        if (pb?.isPlaying) {
          const t = pb.getPlaybackTime();
          playbackTimeRef.current = t;
          const inRange = t >= L.startSec - 0.25 && t < L.startSec + len;
          if (inRange) {
            elapsedSec = Math.max(0, t - L.startSec);
            live = true;
          } else if (L.partMode && L.studioProConfig.abLoopEnabled && nowMs - lastSeekRef.current > 900) {
            lastSeekRef.current = nowMs;
            pb.seekTo(L.startSec);
          }
        }

        if (playheadRef.current) {
          playheadRef.current.style.opacity = live ? '1' : '0';
          if (live) {
            playheadRef.current.style.left = `${((L.startSec + elapsedSec) / L.songDuration) * 100}%`;
          }
        }

        if (canvas) {
          const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, budget.maxDpr);
          const analyser = live ? pb?.getAnalyserNode() ?? null : null;
          safeStudioRenderFrame(() => {
            if (L.aestheticVideoMode) {
              L.paintAestheticFrame(canvas, elapsedSec * 1000, false);
            } else if (L.reelsTemplate !== 'poster-3d') {
              const reelsCfg = L.buildReelsConfig(false);
              renderReelsVideoFrame(
                canvas,
                {
                  ...reelsCfg,
                  previewMode: true,
                  previewContainerSize: containerSizeRef.current,
                  dpr,
                  lowPowerPreview: budget.useLowPowerPreview || reelsCfg.lowPowerPreview,
                  analyserNode: analyser,
                },
                elapsedSec * 1000
              );
            } else {
              renderStudioPosterToCanvas(
                canvas,
                {
                  ...L.buildRenderConfig(false),
                  previewMode: true,
                  previewContainerSize: containerSizeRef.current,
                  dpr,
                },
                elapsedSec * 1000
              );
            }
            L.paintProOverlays(canvas, elapsedSec * 1000, false, budget.useLowPowerPreview, analyser);
          });
        }

        const renderCostMs = performance.now() - paintStartMs;
        if (renderCostMs > 28) {
          slowFrames += 1;
          if (slowFrames >= 10) {
            lowPowerAutoRef.current = true;
            slowFrames = 0;
          }
        } else {
          slowFrames = Math.max(0, slowFrames - 1);
        }

        framesInSampleWindow += 1;
        if (nowMs - lastFpsSampleMs >= 1200) {
          const measuredFps = Math.round((framesInSampleWindow * 1000) / Math.max(1, nowMs - lastFpsSampleMs));
          framesInSampleWindow = 0;
          lastFpsSampleMs = nowMs;
          L.onPerformanceSample?.(measuredFps, budget.useLowPowerPreview);
        }

        activeRafIdRef.current = window.requestAnimationFrame(loop);
      };

      activeRafIdRef.current = window.requestAnimationFrame(loop);

      return () => {
        const rafToCancel = activeRafIdRef.current;
        activeRafIdRef.current = 0;
        // Only cancel rAF on preset/aspect transition — keep canvas pixels intact so zero black flash occurs!
        disposeStudioResources({ rafIds: [rafToCancel] });
      };
    }, [open, recordingVideo, reelsTemplate, aspect, videoAspect, canvasRef, containerSizeRef, liveRef, playheadRef, simBaseRef, lastSeekRef, paintCurrentFrameSync]);

    // Strict full GPU/Canvas disposal ONLY when modal closes or component unmounts
    useEffect(() => {
      if (open) {
        return () => {
          const rafToCancel = activeRafIdRef.current;
          activeRafIdRef.current = 0;
          disposeStudioResources({
            rafIds: [rafToCancel],
            canvas: canvasRef.current,
          });
        };
      }
      return undefined;
    }, [open, canvasRef]);

    // Static poster redraw when idle (sharp HD preview resolution)
    useEffect(() => {
      if (!open || !canvasRef.current || recordingVideo) return;
      const L = liveRef.current;
      if (L.reelsTemplate === 'poster-3d' && !L.videoReady) {
        paintCurrentFrameSync(0);
      }
    }, [open, recordingVideo, reelsTemplate, aspect, staticDrawNonce, canvasRef, liveRef, paintCurrentFrameSync]);

    return (
      <canvas
        ref={canvasRef}
        width={STUDIO_DEFAULT_CANVAS_WIDTH}
        height={STUDIO_DEFAULT_CANVAS_HEIGHT}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className={`max-h-full max-w-full w-auto h-auto object-contain rounded-xl shadow-[0_24px_80px_rgba(0,0,0,0.9)] border border-white/[0.12] touch-none ${
          brushMode !== 'off' ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
        }`}
      />
    );
  }
);
StudioPreviewCanvas.displayName = 'StudioPreviewCanvas';

/**
 * TAKT Studio Pro Max v5.3 — Full-Screen Pure Monochrome (#0B0F0C + #FFFFFF)
 * Creative Poster & Video Story Editor.
 */
export const KlyxStudioModal: React.FC<KlyxStudioModalProps> = ({
  open,
  trackTitle,
  artist,
  currentTrack,
  availableTracks = [],
  defaultLyrics = [],
  streakDays = 7,
  playback,
  onOpenCam,
  onClose,
}) => {
  const [dockTab, setDockTab] = useState<StudioDockTab>('media');
  const [aspect, setAspect] = useState<StudioAspectRatio>('9:16');
  const [videoAspect, setVideoAspect] = useState<StudioVideoAspect>('9:16');

  // v6.0 Viral Reels Studio State
  const [reelsTemplate, setReelsTemplate] = useState<ReelsTemplateId>('poster-3d');
  const [beatEffect, setBeatEffect] = useState<BeatSyncEffectId>('zoom-punch');
  const [beatIntensity, setBeatIntensity] = useState(65);
  const [beatAutoCut, setBeatAutoCut] = useState(true);
  const [exportingAlpha, setExportingAlpha] = useState(false);
  const [sceneTransition, setSceneTransition] = useState<SceneTransitionId>('zoom-whip');
  const [bodyMotionFilter, setBodyMotionFilter] = useState<BodyMotionFilterId>('none');
  const [particleStyle, setParticleStyle] = useState<CodingParticleStyle>('petals');
  const [motionLyricStyle, setMotionLyricStyle] = useState<MotionLyricStyleId>('blur-focus');
  const [customNotifs, setCustomNotifs] = useState<CustomNotificationItem[]>(
    DEFAULT_LOCKSCREEN_NOTIFICATIONS
  );
  const [customClockText, setCustomClockText] = useState('');
  const [customDateLabel, setCustomDateLabel] = useState('');
  const [lockscreenIntroSec, setLockscreenIntroSec] = useState<2 | 4>(2);
  const [extraScenes, setExtraScenes] = useState<ReelsSceneItem[]>([]);

  // v13 Sprint 4B: Aesthetic User Video + Lirik, 20-step Undo/Redo, Recent Exports & Multi-Song Poster
  const [aestheticVideoMode, setAestheticVideoMode] = useState(false);
  const [activeEditorialPresetId, setActiveEditorialPresetId] =
    useState<EditorialStudioPresetId | null>(null);
  const [aestheticHistory, setAestheticHistory] = useState<
    StudioHistoryStack<AestheticUserVideoConfig>
  >(() => createStudioHistory(createDefaultAestheticUserVideoConfig()));
  const aestheticConfig = aestheticHistory.present;
  const [beatIntensityLevel, setBeatIntensityLevel] = useState<BeatIntensityLevel>('medium');
  const [multiSongPosterOpen, setMultiSongPosterOpen] = useState(false);
  const [recentExports, setRecentExports] = useState<RecentStudioExportItem[]>(() =>
    loadRecentStudioExports()
  );
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null);
  const objectUrlRegistryRef = useRef<ObjectUrlRegistry | null>(null);
  if (!objectUrlRegistryRef.current) {
    objectUrlRegistryRef.current = new ObjectUrlRegistry();
  }
  const aestheticMediaElementsRef = useRef<
    Map<string, HTMLVideoElement | HTMLImageElement>
  >(new Map());
  const lastExportArtifactRef = useRef<{ blob: Blob; fileName: string } | null>(null);

  // Layer 1: Photo / Video + 6 Analog Film LUTs + Blur/Vignette/Grain
  const [photoImg, setPhotoImg] = useState<HTMLImageElement | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoReady, setVideoReady] = useState(false);
  const [filmLut, setFilmLut] = useState<StudioFilmLutId>('original');
  const [bgBlur, setBgBlur] = useState(14);
  const [vignette, setVignette] = useState(50);
  const [filmGrain, setFilmGrain] = useState(26);

  // Integrated Studio Song Picker + Song Section Chopper
  const [studioSongPickerOpen, setStudioSongPickerOpen] = useState(false);
  const [studioSongQuery, setStudioSongQuery] = useState('');
  const [studioSongResults, setStudioSongResults] = useState<Track[]>([]);
  const [studioSongSearching, setStudioSongSearching] = useState(false);
  const [pickedStudioTracks, setPickedStudioTracks] = useState<Track[]>([]);
  const [activeSegment, setActiveSegment] = useState<'intro' | 'verse' | 'chorus' | 'bridge' | 'outro'>('chorus');

  // Layer 2: Tracks, Lyrics, 4 Card Formats, 5 Layout Presets & Interactive Transforms
  const trackPool = useMemo(() => {
    const map = new Map<string, Track>();
    for (const tr of pickedStudioTracks) {
      if (!map.has(tr.id)) map.set(tr.id, tr);
    }
    if (currentTrack && !map.has(currentTrack.id)) map.set(currentTrack.id, currentTrack);
    for (const tr of availableTracks) {
      if (!map.has(tr.id)) map.set(tr.id, tr);
    }
    if (map.size < 4) {
      for (const tr of BUILTIN_STUDIO_TRACKS) {
        if (!map.has(tr.id)) map.set(tr.id, tr);
        if (map.size >= 4) break;
      }
    }
    return Array.from(map.values());
  }, [availableTracks, currentTrack, pickedStudioTracks]);

  const [selectedTrackIds, setSelectedTrackIds] = useState<string[]>(() =>
    trackPool.slice(0, Math.min(4, Math.max(1, trackPool.length))).map((t) => t.id)
  );
  const [loadedCovers, setLoadedCovers] = useState<Record<string, HTMLImageElement | null>>({});

  const primaryStudioTrack = useMemo(
    () =>
      pickedStudioTracks[0] ||
      trackPool.find((t) => t.id === selectedTrackIds[0]) ||
      currentTrack ||
      trackPool[0] ||
      null,
    [currentTrack, pickedStudioTracks, selectedTrackIds, trackPool]
  );

  const activeStudioTitle = primaryStudioTrack?.title || trackTitle || 'ReFourX Audio';
  const activeStudioArtist = primaryStudioTrack?.artist || artist || 'Pendengar ReFourX';
  const [nameplateText, setNameplateText] = useState('');
  const [lyricsText, setLyricsText] = useState(defaultLyrics.slice(0, 4).join('\n'));
  const [cardFormat, setCardFormat] = useState<StudioCardFormat>('glass');
  const [layoutPreset, setLayoutPreset] = useState<StudioLayoutPresetId>('four-corners-3d');
  const [cardTransforms, setCardTransforms] = useState<StudioCardTransform[]>(() =>
    getDefaultCardTransforms('four-corners-3d', '9:16', 4)
  );
  const [selectedCardIndex, setSelectedCardIndex] = useState(0);
  const [activeSnapGuides, setActiveSnapGuides] = useState<{
    verticalLines: number[];
    horizontalLines: number[];
  } | null>(null);

  // Layer 3: Real Depth 3D Cutout + Refine Mask Brush
  const [depthCutout, setDepthCutout] = useState(true);
  const [cutoutSensitivity, setCutoutSensitivity] = useState(52);
  const [cutoutFeather, setCutoutFeather] = useState(25);
  const [brushMode, setBrushMode] = useState<StudioBrushMode>('off');
  const [refineStrokes, setRefineStrokes] = useState<StudioRefineStroke[]>([]);

  // Editorial Stamps
  const [stamps, setStamps] = useState<StudioStampsConfig>(() => ({
    ...DEFAULT_STUDIO_STAMPS,
    dateText: formatCameraDate(),
    streakDays,
  }));

  // Export & Interaction State (TAKT v5)
  const [recordingVideo, setRecordingVideo] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [exportProgress, setExportProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [exportAudioMode, setExportAudioMode] = useState<StudioAudioExportMode>(() =>
    loadExportAudioPreference()
  );
  const [monitorDuringExport, setMonitorDuringExport] = useState(false);
  const [wakeLockWarning, setWakeLockWarning] = useState(false);
  const [audioExportError, setAudioExportError] = useState<{
    code: StudioAudioErrorCode;
    message: string;
    details: string;
  } | null>(null);
  const [lowPowerPreview, setLowPowerPreview] = useState(() => Capacitor.isNativePlatform());
  const [studioProConfig, setStudioProConfig] = useState<StudioProConfig>(() => loadStudioProConfig());
  const [savedProRecipes, setSavedProRecipes] = useState<SavedStudioProRecipe[]>(() =>
    loadSavedStudioRecipes()
  );
  const [livePreviewFps, setLivePreviewFps] = useState(30);
  const [liveLowPowerActive, setLiveLowPowerActive] = useState(() => Capacitor.isNativePlatform());
  const exportAbortRef = useRef<AbortController | null>(null);
  const activeRecorderRef = useRef<MediaRecorder | null>(null);
  const exportCancelledRef = useRef(false);
  const exportRafIdRef = useRef<number | null>(null);
  const exportResetTimerRef = useRef<number | null>(null);

  // Clean up any in-flight export rAF, progress timer, or recorder on close/unmount
  useEffect(() => {
    if (open) return;
    if (exportRafIdRef.current !== null) {
      window.cancelAnimationFrame(exportRafIdRef.current);
      exportRafIdRef.current = null;
    }
    if (exportResetTimerRef.current !== null) {
      window.clearTimeout(exportResetTimerRef.current);
      exportResetTimerRef.current = null;
    }
  }, [open]);

  useEffect(() => {
    return () => {
      exportAbortRef.current?.abort();
      if (exportRafIdRef.current !== null) {
        window.cancelAnimationFrame(exportRafIdRef.current);
        exportRafIdRef.current = null;
      }
      if (exportResetTimerRef.current !== null) {
        window.clearTimeout(exportResetTimerRef.current);
        exportResetTimerRef.current = null;
      }
    };
  }, []);

  const reducedMotion = useMemo(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  // Chorus clip window ("Ambil Part Enak / Reff") — supports 15s, 30s, 60s (1m)
  const [clipLength, setClipLength] = useState<15 | 30 | 60>(15);
  const [clipStartSec, setClipStartSec] = useState(0);
  const [leoSuggestion, setLeoSuggestion] = useState<LeoStudioClipSuggestion | null>(null);
  const [copiedLeoCaptionIdx, setCopiedLeoCaptionIdx] = useState<number | null>(null);
  const [partMode, setPartMode] = useState(false);
  const playheadRef = useRef<HTMLDivElement | null>(null);
  const previewHostRef = useRef<HTMLDivElement | null>(null);
  const containerSizeRef = useRef<{ width: number; height: number } | null>(null);
  const hasUserDraggedCardRef = useRef(false);
  const simBaseRef = useRef(0);
  const lastSeekRef = useRef(0);
  const trimDragRef = useRef<{ active: boolean; pending: number }>({ active: false, pending: 0 });
  const initClipKeyRef = useRef<string | null>(null);

  const isSameAsPlayerTrack = Boolean(
    primaryStudioTrack && currentTrack && primaryStudioTrack.id === currentTrack.id
  );
  const songDuration = Math.max(
    10,
    (isSameAsPlayerTrack ? playback?.duration : undefined) ||
      primaryStudioTrack?.duration ||
      currentTrack?.duration ||
      210
  );
  const clipWindow = useMemo(
    () => clampClipWindow(clipStartSec, clipLength, songDuration),
    [clipLength, clipStartSec, songDuration]
  );
  const startSec = clipWindow.startSec;
  const endSec = clipWindow.endSec;

  // TAKT v5.1: Per-track resolved + cached + user-editable lyrics with explicit origin (R40, R41, R42)
  const [studioLyricsLines, setStudioLyricsLines] = useState<LyricLine[]>([]);
  const [studioLyricsOrigin, setStudioLyricsOrigin] = useState<LyricOrigin>('fallback-unsynced');
  const [studioLyricsUserEdited, setStudioLyricsUserEdited] = useState(false);
  const [studioLyricsHasAuto, setStudioLyricsHasAuto] = useState(false);
  const [studioLyricsResolving, setStudioLyricsResolving] = useState(false);
  const [lyricsEditorOpen, setLyricsEditorOpen] = useState(false);
  const [lyricsEditorMode, setLyricsEditorMode] = useState<StudioLyricsEditorMode>('editor');

  const activeTrackId = primaryStudioTrack?.id || currentTrack?.id || `${trackTitle}::${artist}`;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const ctrl = new AbortController();

    const loadLyrics = async () => {
      setStudioLyricsResolving(true);
      try {
        // 1) Check IndexedDB local cache first (user edits ALWAYS win over all automatic sources)
        const cached = await getEffectiveTrackLyrics(activeTrackId, songDuration);
        if (cancelled) return;
        if (cached && (cached.snapshot.lines.length > 0 || cached.snapshot.plainText)) {
          setStudioLyricsLines(cached.snapshot.lines);
          setStudioLyricsOrigin(cached.snapshot.origin);
          setStudioLyricsUserEdited(cached.isUserEdited);
          setStudioLyricsHasAuto(cached.hasAutoSource);
          if (cached.snapshot.plainText) {
            setLyricsText(cached.snapshot.plainText.split('\n').slice(0, 6).join('\n'));
          }
          setStudioLyricsResolving(false);
          return;
        }

        // 2) Use player's already-synced LRCLIB lines ONLY when Studio track matches active player track
        if (isSameAsPlayerTrack && playback?.syncedLyrics && playback.syncedLyrics.length > 0) {
          const mapped: LyricLine[] = playback.syncedLyrics.map((l) => ({
            time: l.time,
            text: l.text,
          }));
          setStudioLyricsLines(mapped);
          setStudioLyricsOrigin('lrclib-synced');
          setStudioLyricsUserEdited(false);
          setStudioLyricsHasAuto(true);
          void saveAutoTrackLyrics(activeTrackId, songDuration, {
            lines: mapped,
            plainText: mapped.map((l) => l.text).join('\n'),
            syncedRaw: null,
            origin: 'lrclib-synced',
            originLabel: formatLyricOriginLabel('lrclib-synced'),
            confidence: 'high',
            isSynced: true,
            isApproximate: false,
          });
          setStudioLyricsResolving(false);
          return;
        }

        // 3) Run multi-provider lyrics ladder (LRCLIB scored with strict >= 0.6 title gate -> YouTube Captions -> Lyrics.ovh)
        const rawStudioTitle = primaryStudioTrack?.title || currentTrack?.title || trackTitle;
        const rawStudioArtist = primaryStudioTrack?.artist || currentTrack?.artist || artist;
        const cleanedQueryTitle = cleanLyricQueryTitle(rawStudioTitle, rawStudioArtist) || rawStudioTitle;
        const { result } = await resolveLyrics(
          {
            trackId: activeTrackId,
            title: cleanedQueryTitle,
            artist: rawStudioArtist,
            album: primaryStudioTrack?.album || currentTrack?.album,
            durationSec: songDuration,
            videoId: primaryStudioTrack?.videoId || currentTrack?.videoId,
          },
          { signal: ctrl.signal }
        );
        if (cancelled) return;

        if (result) {
          setStudioLyricsLines(result.lines);
          setStudioLyricsOrigin(result.origin);
          setStudioLyricsUserEdited(false);
          setStudioLyricsHasAuto(true);
          if (result.plainText) {
            setLyricsText(result.plainText.split('\n').slice(0, 6).join('\n'));
          }
          void saveAutoTrackLyrics(activeTrackId, songDuration, {
            lines: result.lines,
            plainText: result.plainText,
            syncedRaw: result.syncedRaw,
            origin: result.origin,
            originLabel: result.originLabel,
            confidence: result.confidence,
            isSynced: result.isSynced,
            isApproximate: result.isApproximate,
          });
        } else {
          setStudioLyricsLines([]);
          setStudioLyricsOrigin('fallback-unsynced');
          setStudioLyricsUserEdited(false);
          setStudioLyricsHasAuto(false);
        }
      } catch {
        if (!cancelled) {
          setStudioLyricsLines([]);
          setStudioLyricsOrigin('fallback-unsynced');
        }
      } finally {
        if (!cancelled) setStudioLyricsResolving(false);
      }
    };

    void loadLyrics();
    return () => {
      cancelled = true;
      ctrl.abort();
    };
  }, [open, activeTrackId, isSameAsPlayerTrack, songDuration, primaryStudioTrack?.title, primaryStudioTrack?.artist, primaryStudioTrack?.album, primaryStudioTrack?.videoId, currentTrack?.title, currentTrack?.artist, currentTrack?.album, currentTrack?.videoId, trackTitle, artist, playback?.syncedLyrics]);

  const effectiveSyncedLyrics: SyncedLyricLine[] = useMemo(() => {
    if (studioLyricsLines.length > 0) {
      return studioLyricsLines.map((l) => ({ time: l.time, text: l.text }));
    }
    return playback?.syncedLyrics ?? [];
  }, [studioLyricsLines, playback?.syncedLyrics]);

  const syncedLyrics = effectiveSyncedLyrics;
  const hasTimestampedLyrics = effectiveSyncedLyrics.length > 0;

  const [studioLyricOffsetMs, setStudioLyricOffsetMs] = useState<number>(() =>
    loadTrackLyricOffsetMs(activeTrackId)
  );

  useEffect(() => {
    setStudioLyricOffsetMs(loadTrackLyricOffsetMs(activeTrackId));
  }, [activeTrackId]);

  const adjustStudioLyricOffset = useCallback(
    (deltaMs: number) => {
      setStudioLyricOffsetMs((prev) => saveTrackLyricOffsetMs(activeTrackId, prev + deltaMs));
    },
    [activeTrackId]
  );

  const resetStudioLyricOffset = useCallback(() => {
    setStudioLyricOffsetMs(saveTrackLyricOffsetMs(activeTrackId, 0));
  }, [activeTrackId]);

  const clipLines = useMemo(
    () =>
      extractClipLyrics(
        syncedLyrics,
        Math.max(0, computeEffectiveLyricTimeSec(startSec, studioLyricOffsetMs)),
        Math.max(0, computeEffectiveLyricTimeSec(endSec, studioLyricOffsetMs))
      ),
    [studioLyricOffsetMs, endSec, startSec, syncedLyrics]
  );
  const previewLyric = useMemo(
    () =>
      getLyricPreviewAt(
        syncedLyrics,
        Math.max(0, computeEffectiveLyricTimeSec(startSec, studioLyricOffsetMs))
      ),
    [studioLyricOffsetMs, startSec, syncedLyrics]
  );
  const waveform = useMemo(
    () => buildPseudoWaveform(currentTrack?.id || trackTitle, 96, syncedLyrics, songDuration),
    [currentTrack?.id, songDuration, syncedLyrics, trackTitle]
  );

  const handleApplyEditorLyrics = useCallback(
    (nextLines: LyricLine[], nextOrigin: LyricOrigin, nextPlain?: string | null) => {
      setStudioLyricsLines(nextLines);
      setStudioLyricsOrigin(nextOrigin);
      setStudioLyricsUserEdited(true);
      if (nextPlain) {
        setLyricsText(nextPlain.split('\n').slice(0, 6).join('\n'));
      }
      void saveUserTrackLyrics(activeTrackId, songDuration, {
        lines: nextLines,
        plainText: nextPlain ?? nextLines.map((l) => l.text).join('\n'),
        syncedRaw: null,
        origin: nextOrigin,
        originLabel: formatLyricOriginLabel(nextOrigin),
        confidence: nextOrigin === 'manual' ? 'high' : 'medium',
        isSynced: nextLines.length > 0,
        isApproximate: isApproximateOrigin(nextOrigin),
      });
      setStatusMessage(
        `Lirik diterapkan (${formatLyricOriginLabel(nextOrigin)} · ${nextLines.length} baris).`
      );
    },
    [activeTrackId, songDuration]
  );

  const handleResetLyricsToSource = useCallback(async () => {
    const restored = await resetTrackLyricsToSource(activeTrackId, songDuration);
    if (restored) {
      setStudioLyricsLines(restored.lines);
      setStudioLyricsOrigin(restored.origin);
      setStudioLyricsUserEdited(false);
      setStatusMessage(`Lirik dikembalikan ke sumber (${restored.originLabel}).`);
    } else {
      setStudioLyricsLines([]);
      setStudioLyricsOrigin('fallback-unsynced');
      setStudioLyricsUserEdited(false);
      setStatusMessage('Suntingan lokal dihapus.');
    }
  }, [activeTrackId, songDuration]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    cardIndex: number;
    offsetX: number;
    offsetY: number;
  }>({ active: false, cardIndex: -1, offsetX: 0, offsetY: 0 });
  const brushActiveRef = useRef(false);

  // Pick a sensible default part once per track: current playback position, else ~30% in
  useEffect(() => {
    if (!open) return;
    const key = currentTrack?.id || trackTitle;
    if (initClipKeyRef.current === key) return;
    initClipKeyRef.current = key;
    const live = playback?.getPlaybackTime() ?? 0;
    const guess = live > 5 ? live : songDuration * 0.3;
    setClipStartSec(Math.max(0, Math.floor(guess)));
  }, [currentTrack?.id, open, playback, songDuration, trackTitle]);

  // Restart simulated preview clock whenever the window changes
  useEffect(() => {
    simBaseRef.current = performance.now();
  }, [clipLength, startSec]);

  // Sync default lyrics when track changes
  useEffect(() => {
    setLyricsText(defaultLyrics.slice(0, 4).join('\n'));
  }, [defaultLyrics, trackTitle, artist]);

  // Ensure at least 1 track selected when pool loads
  useEffect(() => {
    if (selectedTrackIds.length === 0 && trackPool.length > 0) {
      setSelectedTrackIds(trackPool.slice(0, Math.min(4, trackPool.length)).map((t) => t.id));
    }
  }, [selectedTrackIds.length, trackPool]);

  // Revoke video object URL on unmount or replace
  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  // Load CORS-safe HD album covers via mediaProxyUrl -> direct -> GeometricCover
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const targets: Track[] = [];
    if (primaryStudioTrack) targets.push(primaryStudioTrack);
    if (currentTrack && !targets.some((x) => x.id === currentTrack.id)) targets.push(currentTrack);
    for (const id of selectedTrackIds) {
      const found = trackPool.find((t) => t.id === id);
      if (found && !targets.some((x) => x.id === found.id)) targets.push(found);
    }

    for (const tr of targets) {
      if (loadedCovers[tr.id] !== undefined) continue;
      const url = tr.artworkHdUrl || tr.artworkUrl;
      if (!url && !tr.videoId) continue;
      void loadCanvasSafeCover(url, tr.videoId).then((img) => {
        if (!cancelled) {
          setLoadedCovers((prev) => ({ ...prev, [tr.id]: img }));
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [currentTrack, loadedCovers, open, primaryStudioTrack, selectedTrackIds, trackPool]);

  const selectedStudioTracks = useMemo<StudioTrackItem[]>(() => {
    const picked = selectedTrackIds
      .map((id) => trackPool.find((t) => t.id === id))
      .filter((t): t is Track => Boolean(t));
    if (picked.length === 0) {
      return [
        {
          id: primaryStudioTrack?.id || currentTrack?.id || 'current',
          title: activeStudioTitle,
          artist: activeStudioArtist,
          durationSec: primaryStudioTrack?.duration || currentTrack?.duration || 214,
          coverImage:
            (primaryStudioTrack && loadedCovers[primaryStudioTrack.id]) ||
            (currentTrack && loadedCovers[currentTrack.id]) ||
            null,
        },
      ];
    }
    return picked.map((t) => ({
      id: t.id,
      title: t.title,
      artist: t.artist,
      durationSec: t.duration || 210,
      artworkUrl: t.artworkHdUrl || t.artworkUrl,
      coverImage: loadedCovers[t.id] || null,
    }));
  }, [activeStudioArtist, activeStudioTitle, currentTrack, loadedCovers, primaryStudioTrack, selectedTrackIds, trackPool]);

  const parsedLines = useMemo(() => {
    const lines = lyricsText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 4);
    if (lines.length > 0) return lines;
    return [activeStudioTitle, activeStudioArtist].filter(Boolean);
  }, [activeStudioArtist, activeStudioTitle, lyricsText]);

  const activeCoverImg =
    (primaryStudioTrack && loadedCovers[primaryStudioTrack.id]) ||
    (currentTrack && loadedCovers[currentTrack.id]) ||
    null;
  const trackBpm = useMemo(
    () =>
      primaryStudioTrack
        ? analyzeTrackPsychology(primaryStudioTrack).estimatedBpm
        : currentTrack
          ? analyzeTrackPsychology(currentTrack).estimatedBpm
          : 116,
    [currentTrack, primaryStudioTrack]
  );

  const actualClipLenSec = Math.max(1, endSec - startSec);
  const hasSyncedLyrics = Boolean(syncedLyrics && syncedLyrics.length > 0 && clipLines.length > 0);

  // Build Viral Reels config helper — single source of truth for preview AND export (R18)
  const buildReelsConfig = useCallback(
    (forExport = false) => ({
      template: reelsTemplate,
      aspect: videoAspect,
      trackTitle: activeStudioTitle,
      artist: activeStudioArtist,
      bpm: trackBpm,
      lyricLines: parsedLines,
      coverImage: activeCoverImg,
      backgroundMedia: videoReady && videoElRef.current ? videoElRef.current : photoImg,
      scenes: extraScenes,
      notifications: customNotifs,
      clockText: customClockText.trim() || undefined,
      dateLabel: customDateLabel.trim() || undefined,
      lockscreenTiming: {
        clipDurationSec: actualClipLenSec,
        lockscreenEndMs: lockscreenIntroSec * 1000,
        morphDurationMs: 2000,
      },
      hasSyncedLyrics,
      particleStyle,
      beatEffect,
      beatIntensity,
      beatAutoCut,
      transition: sceneTransition,
      bodyMotionFilter,
      motionLyricStyle,
      startSec,
      clipDurationSec: actualClipLenSec,
      songDurationSec: songDuration,
      clipLines,
      beatTimeOffsetMs: startSec * 1000,
      reducedMotion: forExport ? false : reducedMotion,
      lowPowerPreview: forExport ? false : lowPowerPreview,
      isExporting: forExport,
      previewMode: !forExport,
      previewContainerSize: forExport ? null : containerSizeRef.current,
      dpr: Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2),
    }),
    [
      activeCoverImg,
      activeStudioArtist,
      activeStudioTitle,
      actualClipLenSec,
      beatAutoCut,
      beatEffect,
      beatIntensity,
      bodyMotionFilter,
      clipLines,
      customClockText,
      customDateLabel,
      customNotifs,
      extraScenes,
      hasSyncedLyrics,
      lockscreenIntroSec,
      lowPowerPreview,
      motionLyricStyle,
      parsedLines,
      particleStyle,
      photoImg,
      reducedMotion,
      reelsTemplate,
      sceneTransition,
      songDuration,
      startSec,
      trackBpm,
      videoAspect,
      videoReady,
    ]
  );

  // Apply preset helper (uses responsive non-overlapping safe layout when editorial lyrics are shown)
  const computeResponsiveTransforms = useCallback(
    (
      preset: StudioLayoutPresetId,
      nextAspect: StudioAspectRatio,
      effectiveCount: number,
      nextFormat: StudioCardFormat = cardFormat
    ): StudioCardTransform[] => {
      const base = getDefaultCardTransforms(preset, nextAspect, effectiveCount);
      const hasMediaLocal = Boolean(photoImg || videoReady);
      const showLyricOverlay = Boolean(
        stamps.showEditorialLyric || (preset === 'hero-center' && parsedLines.length > 0 && !hasMediaLocal)
      );
      if (
        showLyricOverlay &&
        (preset === 'hero-center' || preset === 'top5-stack') &&
        base.length === 1
      ) {
        const safe = computeStudioPosterSafeLayout(nextAspect, nextFormat, preset, true);
        return [
          {
            ...base[0],
            x: safe.cardZone.centerX,
            y: safe.cardZone.centerY,
            scale: safe.cardZone.scale,
          },
        ];
      }
      return base;
    },
    [cardFormat, parsedLines.length, photoImg, stamps.showEditorialLyric, videoReady]
  );

  const applyLayoutPreset = useCallback(
    (preset: StudioLayoutPresetId, nextAspect: StudioAspectRatio = aspect, count?: number) => {
      const effectiveCount = count ?? Math.max(1, selectedStudioTracks.length);
      hasUserDraggedCardRef.current = false;
      setLayoutPreset(preset);
      const nextTransforms = computeResponsiveTransforms(preset, nextAspect, effectiveCount);
      setCardTransforms(nextTransforms);
      setSelectedCardIndex(0);
      return nextTransforms;
    },
    [aspect, computeResponsiveTransforms, selectedStudioTracks.length]
  );

  // Precompute foreground cutout canvas at crisp HD preview resolution
  const cachedPhotoCutout = useMemo<HTMLCanvasElement | null>(() => {
    if (!photoImg || !depthCutout) return null;
    const { width, height } = getStudioSharpPreviewDimensions(aspect);
    return createForegroundCutoutCanvas(
      photoImg,
      width,
      height,
      cutoutFeather,
      cutoutSensitivity,
      refineStrokes,
      filmLut
    );
  }, [aspect, cutoutFeather, cutoutSensitivity, depthCutout, filmLut, photoImg, refineStrokes]);

  const buildRenderConfig = useCallback(
    (forExport = false): StudioPosterConfig => {
      const hasMediaLocal = Boolean(photoImg || videoReady);
      const showLyricOverlay = Boolean(
        stamps.showEditorialLyric ||
          (layoutPreset === 'hero-center' && parsedLines.length > 0 && !hasMediaLocal)
      );
      // Let responsive safeLayout position single Polaroid/Hero card cleanly unless user manually dragged it
      const effectiveTransforms =
        !hasUserDraggedCardRef.current &&
        showLyricOverlay &&
        (layoutPreset === 'hero-center' || layoutPreset === 'top5-stack') &&
        cardTransforms.length <= 1
          ? undefined
          : cardTransforms;
      return {
        aspect,
        trackTitle: activeStudioTitle,
        artist: activeStudioArtist,
        lyricLines: parsedLines,
        tracks: selectedStudioTracks,
        coverImage: activeCoverImg,
        backgroundMedia: videoReady && videoElRef.current ? videoElRef.current : photoImg,
        filmLut,
        bgBlur,
        vignette,
        filmGrain,
        cardFormat,
        layoutPreset,
        cardTransforms: effectiveTransforms,
        selectedCardIndex: forExport || brushMode !== 'off' ? -1 : selectedCardIndex,
        activeSnapGuides: forExport ? null : activeSnapGuides,
        isExporting: forExport,
        previewMode: !forExport,
        previewContainerSize: forExport ? null : containerSizeRef.current,
        dpr: Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2),
        ultraHdVortex: true,
        motionLyricStyle,
        enableDepthCutout: depthCutout,
        cutoutSensitivity,
        cutoutFeather,
        refineStrokes,
        externalCutoutCanvas: videoReady || forExport ? null : cachedPhotoCutout,
        stamps,
        nameplateText: nameplateText.trim() || undefined,
      };
    },
    [
      activeCoverImg,
      activeSnapGuides,
      activeStudioArtist,
      activeStudioTitle,
      aspect,
      bgBlur,
      brushMode,
      cachedPhotoCutout,
      cardFormat,
      cardTransforms,
      cutoutFeather,
      cutoutSensitivity,
      depthCutout,
      filmGrain,
      filmLut,
      layoutPreset,
      motionLyricStyle,
      nameplateText,
      parsedLines,
      photoImg,
      refineStrokes,
      selectedCardIndex,
      selectedStudioTracks,
      stamps,
      videoReady,
    ]
  );

  const updateAestheticConfig = useCallback(
    (updater: (prev: AestheticUserVideoConfig) => AestheticUserVideoConfig) => {
      setAestheticHistory((prev) => pushStudioHistory(prev, updater(prev.present)));
    },
    []
  );

  const handleUndoStudio = useCallback(() => {
    setAestheticHistory((prev) => undoStudioHistory(prev));
  }, []);

  const handleRedoStudio = useCallback(() => {
    setAestheticHistory((prev) => redoStudioHistory(prev));
  }, []);

  const handleAddAestheticMediaFiles = useCallback(
    (files: FileList) => {
      const registry = objectUrlRegistryRef.current;
      if (!registry) return;
      const addedClips: AestheticUserMediaClip[] = [];
      for (const file of Array.from(files)) {
        const isVideo = file.type.startsWith('video/');
        const isImage = file.type.startsWith('image/');
        if (!isVideo && !isImage) continue;
        const url = registry.create(file);
        const clipId = `clip-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        if (isVideo) {
          const vid = document.createElement('video');
          vid.src = url;
          vid.muted = aestheticConfig.grade.muteOriginalAudio;
          vid.loop = true;
          vid.playsInline = true;
          vid.playbackRate = aestheticConfig.grade.playbackRate || 1;
          void vid.play().catch(() => {});
          aestheticMediaElementsRef.current.set(clipId, vid);
        } else {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.src = url;
          aestheticMediaElementsRef.current.set(clipId, img);
        }
        addedClips.push({
          id: clipId,
          kind: isVideo ? 'video' : 'image',
          name: file.name || (isVideo ? 'Video Galeri' : 'Foto Galeri'),
          objectUrl: url,
          durationSec: isVideo ? 8 : 5,
          width: 1080,
          height: 1920,
        });
      }
      if (addedClips.length > 0) {
        setAestheticVideoMode(true);
        setActiveEditorialPresetId('aesthetic-user-video');
        updateAestheticConfig((prev) => ({
          ...prev,
          clips: [...prev.clips, ...addedClips],
        }));
        setStatusMessage(`${addedClips.length} klip galeri siap untuk Aesthetic Video + Lirik.`);
      }
    },
    [aestheticConfig.grade.muteOriginalAudio, aestheticConfig.grade.playbackRate, updateAestheticConfig]
  );

  const handleRemoveAestheticClip = useCallback(
    (clipId: string) => {
      const target = aestheticConfig.clips.find((c) => c.id === clipId);
      if (target) {
        objectUrlRegistryRef.current?.revoke(target.objectUrl);
      }
      const el = aestheticMediaElementsRef.current.get(clipId);
      if (el instanceof HTMLVideoElement) {
        el.pause();
        el.removeAttribute('src');
        el.load();
      }
      aestheticMediaElementsRef.current.delete(clipId);
      updateAestheticConfig((prev) => ({
        ...prev,
        clips: prev.clips.filter((c) => c.id !== clipId),
      }));
    },
    [aestheticConfig.clips, updateAestheticConfig]
  );

  const handleSelectEditorialPreset = useCallback(
    (presetId: EditorialStudioPresetId) => {
      setActiveEditorialPresetId(presetId);
      if (presetId === 'aesthetic-user-video') {
        setAestheticVideoMode(true);
        return;
      }
      setAestheticVideoMode(false);
      if (presetId === 'film-35mm') {
        setFilmLut('warm-film');
        setReelsTemplate('poster-3d');
      } else if (presetId === 'swiss-minimal') {
        setFilmLut('noir-bw');
        setReelsTemplate('lockscreen-lyrics');
      } else {
        setReelsTemplate('poster-3d');
      }
    },
    []
  );

  // Strict cleanup of user media Object URLs & offscreen video elements on close/unmount
  useEffect(() => {
    if (open) return;
    for (const el of aestheticMediaElementsRef.current.values()) {
      if (el instanceof HTMLVideoElement) {
        el.pause();
        el.removeAttribute('src');
        el.load();
      }
    }
    aestheticMediaElementsRef.current.clear();
    objectUrlRegistryRef.current?.revokeAll();
  }, [open]);

  useEffect(() => {
    return () => {
      for (const el of aestheticMediaElementsRef.current.values()) {
        if (el instanceof HTMLVideoElement) {
          el.pause();
          el.removeAttribute('src');
          el.load();
        }
      }
      aestheticMediaElementsRef.current.clear();
      objectUrlRegistryRef.current?.revokeAll();
    };
  }, []);

  // Sync mute & playbackRate to imported user video elements
  useEffect(() => {
    for (const el of aestheticMediaElementsRef.current.values()) {
      if (el instanceof HTMLVideoElement) {
        el.muted = aestheticConfig.grade.muteOriginalAudio;
        el.playbackRate = aestheticConfig.grade.playbackRate || 1;
      }
    }
  }, [aestheticConfig.grade.muteOriginalAudio, aestheticConfig.grade.playbackRate]);

  // IndexedDB Auto-Save & Restore for Aesthetic Studio configuration
  useEffect(() => {
    if (!open || !activeTrackId) return;
    let cancelled = false;
    void loadV13StudioDraft<{
      grade?: AestheticUserVideoConfig['grade'];
      overlay?: AestheticUserVideoConfig['overlay'];
      aspect?: AestheticUserVideoConfig['aspect'];
    }>(`v13-aesthetic-${activeTrackId}`).then((saved) => {
      if (cancelled || !saved?.payload) return;
      setAestheticHistory((prev) =>
        createStudioHistory({
          ...prev.present,
          aspect: saved.payload.aspect || prev.present.aspect,
          grade: saved.payload.grade ? { ...prev.present.grade, ...saved.payload.grade } : prev.present.grade,
          overlay: saved.payload.overlay
            ? { ...prev.present.overlay, ...saved.payload.overlay }
            : prev.present.overlay,
        })
      );
      setDraftSavedAt(saved.updatedAt);
    });
    return () => {
      cancelled = true;
    };
  }, [activeTrackId, open]);

  useEffect(() => {
    if (!open || !activeTrackId) return;
    const timer = window.setTimeout(() => {
      void saveV13StudioDraft(`v13-aesthetic-${activeTrackId}`, {
        aspect: aestheticConfig.aspect,
        grade: aestheticConfig.grade,
        overlay: aestheticConfig.overlay,
      }).then(() => setDraftSavedAt(Date.now()));
    }, 800);
    return () => window.clearTimeout(timer);
  }, [activeTrackId, aestheticConfig.aspect, aestheticConfig.grade, aestheticConfig.overlay, open]);

  const syncedLyricTimestampsSec = useMemo(
    () =>
      studioLyricsLines
        .filter((l) => typeof l.time === 'number' && Number.isFinite(l.time))
        .map((l) => l.time),
    [studioLyricsLines]
  );

  const paintAestheticFrame = useCallback(
    (canvas: HTMLCanvasElement, elapsedMs: number, forExport = false) => {
      const clipTimeSec = startSec + elapsedMs / 1000;
      const synced = studioLyricsLines.filter(
        (l) => typeof l.time === 'number' && Number.isFinite(l.time)
      );
      let activeLine = parsedLines[0] || activeStudioTitle;
      let nextLine: string | undefined = parsedLines[1];
      let lineProgress = ((elapsedMs / 1000) % 3.5) / 3.5;

      if (synced.length > 0) {
        let activeIdx = 0;
        for (let i = 0; i < synced.length; i++) {
          if (synced[i].time <= clipTimeSec) activeIdx = i;
        }
        activeLine = synced[activeIdx]?.text || activeLine;
        nextLine = synced[activeIdx + 1]?.text;
        const curStart = synced[activeIdx]?.time ?? startSec;
        const nextStart = synced[activeIdx + 1]?.time ?? curStart + 3.5;
        const span = Math.max(0.8, nextStart - curStart);
        lineProgress = Math.max(0, Math.min(1, (clipTimeSec - curStart) / span));
      } else if (parsedLines.length > 1) {
        const idx = Math.floor((elapsedMs / 1000) / 3.2) % parsedLines.length;
        activeLine = parsedLines[idx];
        nextLine = parsedLines[(idx + 1) % parsedLines.length];
      }

      // Select active user clip (cycles smoothly across multi-clip list)
      let activeMedia: HTMLVideoElement | HTMLImageElement | null = null;
      if (aestheticConfig.clips.length > 0) {
        const segLenSec = Math.max(2.5, actualClipLenSec / aestheticConfig.clips.length);
        const clipIdx =
          Math.floor((elapsedMs / 1000) / segLenSec) % aestheticConfig.clips.length;
        const clip = aestheticConfig.clips[clipIdx];
        activeMedia = aestheticMediaElementsRef.current.get(clip.id) ?? null;
      } else if (videoReady && videoElRef.current) {
        activeMedia = videoElRef.current;
      } else if (photoImg) {
        activeMedia = photoImg;
      }

      renderAestheticUserVideoFrame({
        canvas,
        config: aestheticConfig,
        mediaSource: activeMedia,
        fallbackCover: activeCoverImg,
        activeLyricText: activeLine,
        nextLyricText: nextLine,
        lineProgress,
        trackTitle: activeStudioTitle,
        artist: activeStudioArtist,
        elapsedMs,
        forExport,
      });
    },
    [
      activeCoverImg,
      activeStudioArtist,
      activeStudioTitle,
      actualClipLenSec,
      aestheticConfig,
      parsedLines,
      photoImg,
      startSec,
      studioLyricsLines,
      videoReady,
    ]
  );

  useEffect(() => {
    saveStudioProConfig(studioProConfig);
    setLowPowerPreview(
      studioProConfig.performanceMode === 'eco-ram' ||
        (studioProConfig.performanceMode === 'auto' && Capacitor.isNativePlatform())
    );
  }, [studioProConfig]);

  const paintProOverlays = useCallback(
    (
      canvas: HTMLCanvasElement,
      elapsedMs: number,
      isExporting: boolean,
      lowPower: boolean,
      analyser?: AnalyserNode | null
    ) => {
      const activeLyric =
        getLyricPreviewAt(studioLyricsLines, startSec + elapsedMs / 1000) ||
        parsedLines[0] ||
        activeStudioTitle;
      renderStudioProOverlays({
        canvas,
        config: studioProConfig,
        elapsedMs,
        clipDurationSec: actualClipLenSec,
        trackTitle: activeStudioTitle,
        artist: activeStudioArtist,
        bpm: currentTrack?.bpm || 116,
        activeLyricText: activeLyric,
        analyserNode: analyser,
        isExporting,
        lowPowerPreview: lowPower,
      });
    },
    [
      activeStudioArtist,
      activeStudioTitle,
      actualClipLenSec,
      currentTrack?.bpm,
      parsedLines,
      startSec,
      studioLyricsLines,
      studioProConfig,
    ]
  );

  const handlePerformanceSample = useCallback((fps: number, lowPower: boolean) => {
    setLivePreviewFps(fps);
    setLiveLowPowerActive(lowPower);
  }, []);

  // Keep the latest builders/state reachable from the adaptive loop without restarting it
  const liveRef = useRef<StudioPreviewLiveSnapshot>({
    buildReelsConfig,
    buildRenderConfig,
    playback,
    startSec,
    actualClipLenSec,
    partMode,
    reelsTemplate,
    aestheticVideoMode,
    paintAestheticFrame,
    paintProOverlays,
    studioProConfig,
    videoReady,
    songDuration,
    onPerformanceSample: handlePerformanceSample,
  });
  useEffect(() => {
    liveRef.current = {
      buildReelsConfig,
      buildRenderConfig,
      playback,
      startSec,
      actualClipLenSec,
      partMode,
      reelsTemplate,
      aestheticVideoMode,
      paintAestheticFrame,
      paintProOverlays,
      studioProConfig,
      videoReady,
      songDuration,
      onPerformanceSample: handlePerformanceSample,
    };
  });

  // Restore saved Studio project draft when opening for a track
  const draftHydratedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!open || !activeTrackId) return;
    if (draftHydratedRef.current === activeTrackId) return;
    draftHydratedRef.current = activeTrackId;
    let cancelled = false;
    void loadStudioDraft(activeTrackId).then((draft) => {
      if (cancelled || !draft) return;
      if (draft.reelsTemplate) setReelsTemplate(draft.reelsTemplate as ReelsTemplateId);
      if (draft.aspect === '9:16' || draft.aspect === '1:1' || draft.aspect === '16:9') {
        setAspect(draft.aspect);
      }
      if (
        draft.videoAspect === '9:16' ||
        draft.videoAspect === '16:9' ||
        draft.videoAspect === '1:1' ||
        draft.videoAspect === '4:3'
      ) {
        setVideoAspect(draft.videoAspect);
      }
      if (draft.cardFormat) setCardFormat(draft.cardFormat as StudioCardFormat);
      if (draft.layoutPreset) setLayoutPreset(draft.layoutPreset as StudioLayoutPresetId);
      if (draft.filmLut) setFilmLut(draft.filmLut as StudioFilmLutId);
      if (typeof draft.bgBlur === 'number') setBgBlur(draft.bgBlur);
      if (typeof draft.vignette === 'number') setVignette(draft.vignette);
      if (typeof draft.filmGrain === 'number') setFilmGrain(draft.filmGrain);
      if (draft.beatEffect) setBeatEffect(draft.beatEffect as BeatSyncEffectId);
      if (typeof draft.beatIntensity === 'number') setBeatIntensity(draft.beatIntensity);
      if (typeof draft.beatAutoCut === 'boolean') setBeatAutoCut(draft.beatAutoCut);
      if (draft.motionLyricStyle) setMotionLyricStyle(draft.motionLyricStyle as MotionLyricStyleId);
      if (draft.clipLength === 15 || draft.clipLength === 30 || draft.clipLength === 60) {
        setClipLength(draft.clipLength);
      }
      if (typeof draft.clipStartSec === 'number' && draft.clipStartSec >= 0) {
        setClipStartSec(draft.clipStartSec);
      }
      if (draft.lyricsText && draft.lyricsText.trim()) {
        setLyricsText(draft.lyricsText);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, activeTrackId]);

  // Debounced Auto-Save Studio Draft into IndexedDB (`studio_drafts`)
  useEffect(() => {
    if (!open || !activeTrackId) return;
    const timer = window.setTimeout(() => {
      void saveStudioDraft({
        id: buildStudioDraftId(activeTrackId),
        trackId: activeTrackId,
        trackTitle: activeStudioTitle,
        artist: activeStudioArtist,
        reelsTemplate,
        aspect,
        videoAspect,
        cardFormat,
        layoutPreset,
        filmLut,
        bgBlur,
        vignette,
        filmGrain,
        beatEffect,
        beatIntensity,
        beatAutoCut,
        motionLyricStyle,
        clipLength,
        clipStartSec,
        lyricsText,
        updatedAt: Date.now(),
      });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [
    open,
    activeTrackId,
    activeStudioTitle,
    activeStudioArtist,
    reelsTemplate,
    aspect,
    videoAspect,
    cardFormat,
    layoutPreset,
    filmLut,
    bgBlur,
    vignette,
    filmGrain,
    beatEffect,
    beatIntensity,
    beatAutoCut,
    motionLyricStyle,
    clipLength,
    clipStartSec,
    lyricsText,
  ]);

  // Trigger a single static poster redraw whenever buildRenderConfig changes while idle
  const [staticDrawNonce, setStaticDrawNonce] = useState(0);
  useEffect(() => {
    if (!open || recordingVideo) return;
    if (reelsTemplate === 'poster-3d' && !videoReady) {
      setStaticDrawNonce((n) => n + 1);
    }
  }, [buildRenderConfig, open, recordingVideo, reelsTemplate, videoReady]);

  // Dispose offscreen cutout canvas when replaced or modal closed
  useEffect(() => {
    return () => {
      if (cachedPhotoCutout) {
        disposeStudioResources({ extraCanvases: [cachedPhotoCutout] });
      }
    };
  }, [cachedPhotoCutout]);

  if (!open) return null;

  const activeTransform = cardTransforms[selectedCardIndex] || cardTransforms[0];
  const effectiveFormat: StudioCardFormat = layoutPreset === 'top5-stack' ? 'ticket' : cardFormat;
  const hasMedia = Boolean(photoImg || videoReady);

  const getNormalizedCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getNormalizedCanvasPoint(e);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);

    if (brushMode !== 'off' && hasMedia) {
      brushActiveRef.current = true;
      setRefineStrokes((prev) => [
        ...prev.slice(-180),
        { mode: brushMode, x: pt.x, y: pt.y, radius: 0.048 },
      ]);
      return;
    }

    const hitIdx = hitTestStudioCard(cardTransforms, pt.x, pt.y, effectiveFormat, aspect);
    if (hitIdx >= 0) {
      triggerHaptic(4);
      setSelectedCardIndex(hitIdx);
      const t = cardTransforms[hitIdx];
      dragStateRef.current = {
        active: true,
        cardIndex: hitIdx,
        offsetX: pt.x - t.x,
        offsetY: pt.y - t.y,
      };
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getNormalizedCanvasPoint(e);
    if (!pt) return;

    if (brushMode !== 'off' && brushActiveRef.current && hasMedia) {
      setRefineStrokes((prev) => [
        ...prev.slice(-180),
        { mode: brushMode, x: pt.x, y: pt.y, radius: 0.048 },
      ]);
      return;
    }

    if (dragStateRef.current.active && dragStateRef.current.cardIndex >= 0) {
      hasUserDraggedCardRef.current = true;
      const { cardIndex, offsetX, offsetY } = dragStateRef.current;
      const snap = computeSmartSnap(pt.x - offsetX, pt.y - offsetY);
      setActiveSnapGuides(
        snap.verticalLines.length > 0 || snap.horizontalLines.length > 0
          ? { verticalLines: snap.verticalLines, horizontalLines: snap.horizontalLines }
          : null
      );
      setCardTransforms((prev) =>
        applyCardTransformDelta(prev, cardIndex, {
          x: snap.x,
          y: snap.y,
        })
      );
    }
  };

  const handleCanvasPointerUp = () => {
    dragStateRef.current.active = false;
    brushActiveRef.current = false;
    setActiveSnapGuides(null);
  };

  const handleRandomizeComposition = () => {
    triggerHaptic(8);
    const formats: StudioCardFormat[] = ['glass', 'cd', 'polaroid', 'vinyl', 'cassette', 'ticket'];
    const nextFormat = formats[Math.floor(Math.random() * formats.length)];
    const presets: StudioLayoutPresetId[] =
      nextFormat === 'ticket'
        ? ['top5-stack', 'hero-center']
        : selectedStudioTracks.length >= 3
          ? ['four-corners-3d', 'diagonal-cascade', 'twin-split', 'hero-center']
          : ['hero-center', 'twin-split', 'diagonal-cascade'];
    const nextPreset = presets[Math.floor(Math.random() * presets.length)];
    const luts: StudioFilmLutId[] = [
      'original',
      'noir-bw',
      'warm-film',
      'matte-editorial',
      'midnight-cool',
      'faded-vintage',
    ];
    const nextLut = luts[Math.floor(Math.random() * luts.length)];
    const useMasthead = Math.random() > 0.35;

    setCardFormat(nextFormat);
    setFilmLut(nextLut);
    setStamps((prev) => ({
      ...prev,
      showMagazineMasthead: useMasthead,
      showEditorialLyric: !useMasthead && Math.random() > 0.5,
    }));
    const baseTransforms = getDefaultCardTransforms(
      nextPreset,
      aspect,
      Math.max(1, selectedStudioTracks.length)
    ).map((t) => ({
      ...t,
      tiltDeg: Math.round((t.tiltDeg + (Math.random() * 6 - 3)) * 2) / 2,
    }));
    setLayoutPreset(nextPreset);
    setCardTransforms(baseTransforms);
    setSelectedCardIndex(0);
    setStatusMessage('Komposisi editorial acak diterapkan!');
  };

  const handleMediaUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type.startsWith('video/')) {
      if (file.size > STUDIO_MAX_VIDEO_FILE_BYTES) {
        setStatusMessage('Ukuran video melebihi batas aman 180 MB agar aplikasi tidak force-close.');
        return;
      }
      const nextUrl = URL.createObjectURL(file);
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      setPhotoImg(null);
      setVideoUrl(nextUrl);
      setVideoReady(false);
      setRefineStrokes([]);
      setDepthCutout(true);
      setStatusMessage('Video latar dimuat lokal (100% di perangkat).');
      return;
    }

    if (file.type.startsWith('image/')) {
      if (videoUrl) {
        URL.revokeObjectURL(videoUrl);
        setVideoUrl(null);
        setVideoReady(false);
      }
      setStatusMessage('Mengoptimalkan resolusi foto agar ringan & bebas lag...');
      void downscaleImageForStudio(file, { isNativeMobile: Capacitor.isNativePlatform() })
        .then(({ image, width, height, downscaled }) => {
          setPhotoImg(image);
          setRefineStrokes([]);
          setDepthCutout(true);
          if (selectedStudioTracks.length >= 2 && layoutPreset === 'hero-center') {
            applyLayoutPreset('four-corners-3d', aspect, selectedStudioTracks.length);
          }
          setStatusMessage(
            downscaled
              ? `Foto dioptimalkan ke ${width}×${height} (Anti-OOM). Depth 3D aktif!`
              : 'Foto dimuat lokal. Depth 3D aktif — geser kartu langsung di layar!'
          );
        })
        .catch(() => {
          setStatusMessage('Gagal memuat foto. Coba pilih format JPG/PNG lain.');
        });
    }
  };

  const clearBackgroundMedia = () => {
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setVideoUrl(null);
    setVideoReady(false);
    setPhotoImg(null);
    setRefineStrokes([]);
    setBrushMode('off');
    setStatusMessage('Latar media dihapus. Kembali ke kanvas monokrom.');
  };

  const handleStudioCatalogSearch = (q: string) => {
    setStudioSongQuery(q);
    const trimmed = q.trim();
    if (trimmed.length < 2) {
      setStudioSongResults([]);
      return;
    }
    setStudioSongSearching(true);
    void searchAllSources(trimmed, { limit: 16, expandUnofficial: false })
      .then((res) =>
        setStudioSongResults(
          res.tracks.length > 0 ? res.tracks : BUILTIN_STUDIO_TRACKS.slice(0, 8)
        )
      )
      .catch(() => setStudioSongResults(BUILTIN_STUDIO_TRACKS.slice(0, 8)))
      .finally(() => setStudioSongSearching(false));
  };

  const selectPrimaryStudioTrack = (tr: Track) => {
    triggerHaptic(6);
    setPickedStudioTracks((prev) => [tr, ...prev.filter((x) => x.id !== tr.id)]);
    setSelectedTrackIds((prev) => {
      const next = [tr.id, ...prev.filter((x) => x !== tr.id)];
      setCardTransforms(getDefaultCardTransforms(layoutPreset, aspect, next.length));
      setSelectedCardIndex(0);
      return next;
    });
    initClipKeyRef.current = null;
    setStatusMessage(`Lagu dipilih: ${tr.title} — ${tr.artist}`);
  };

  const toggleTrackSelection = (id: string) => {
    triggerHaptic(5);
    const found = trackPool.find((t) => t.id === id);
    if (found) {
      setPickedStudioTracks((prev) => [found, ...prev.filter((x) => x.id !== found.id)]);
    }
    setSelectedTrackIds((prev) => {
      let next: string[];
      if (prev.includes(id)) {
        if (prev.length <= 1) return prev;
        next = prev.filter((x) => x !== id);
      } else {
        next = [id, ...prev];
      }
      setCardTransforms(getDefaultCardTransforms(layoutPreset, aspect, next.length));
      setSelectedCardIndex(0);
      return next;
    });
  };

  const handleAddExtraScenes = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 5);
    e.target.value = '';
    for (const file of files) {
      if (!file.type.startsWith('image/')) continue;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          setExtraScenes((prev) =>
            [...prev, { id: `sc-${Date.now()}-${Math.random()}`, media: img, label: file.name }].slice(0, 5)
          );
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    }
  };

  // Synchronous immediate first-frame draw on aspect/preset change (eliminates black flash!)
  const drawImmediatePreviewFrame = (overrides?: {
    nextTemplate?: ReelsTemplateId;
    nextAspect?: StudioAspectRatio;
    nextVideoAspect?: StudioVideoAspect;
    nextCardTransforms?: StudioCardTransform[];
  }) => {
    const canvas = canvasRef.current;
    if (!canvas || recordingVideo) return;
    const effTemplate = overrides?.nextTemplate ?? reelsTemplate;
    const effAspect = overrides?.nextAspect ?? aspect;
    const effVideoAspect = overrides?.nextVideoAspect ?? videoAspect;
    const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
    if (effTemplate !== 'poster-3d') {
      renderReelsVideoFrame(
        canvas,
        {
          ...buildReelsConfig(false),
          template: effTemplate,
          aspect: effVideoAspect,
          previewMode: true,
          previewContainerSize: containerSizeRef.current,
          dpr,
        },
        0
      );
    } else {
      renderStudioPosterToCanvas(
        canvas,
        {
          ...buildRenderConfig(false),
          aspect: effAspect,
          cardTransforms: overrides?.nextCardTransforms,
          previewMode: true,
          previewContainerSize: containerSizeRef.current,
          dpr,
        },
        0
      );
    }
  };

  const renderCompositeExportSnapshot = (canvas: HTMLCanvasElement, elapsedMs: number) => {
    if (aestheticVideoMode) {
      paintAestheticFrame(canvas, elapsedMs, true);
    } else if (reelsTemplate !== 'poster-3d') {
      renderReelsVideoFrame(canvas, buildReelsConfig(true), elapsedMs);
    } else {
      renderStudioPosterToCanvas(canvas, buildRenderConfig(true), elapsedMs);
    }
    paintProOverlays(canvas, elapsedMs, true, false, null);
  };

  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    triggerHaptic(8);
    safeStudioRenderFrame(() => {
      renderCompositeExportSnapshot(canvas, reelsTemplate !== 'poster-3d' ? 4200 : 0);
      const link = document.createElement('a');
      link.download = `refourx-studio-${videoAspect.replace(':', 'x')}-${Date.now()}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    });
    drawImmediatePreviewFrame();
    setStatusMessage('Poster PNG HD berhasil disimpan.');
  };

  const handleExportSmartThumbnail = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    triggerHaptic(8);
    const peakElapsedMs = Math.round(Math.min(actualClipLenSec * 450, 5200));
    safeStudioRenderFrame(() => {
      renderCompositeExportSnapshot(canvas, peakElapsedMs);
      const link = document.createElement('a');
      link.download = `refourx-thumbnail-${videoAspect.replace(':', 'x')}-${Date.now()}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    });
    drawImmediatePreviewFrame();
    setStatusMessage('Cover Thumbnail HD PNG berhasil disimpan (siap untuk TikTok/Reels/Shorts).');
  };

  const handleApplyPlatformPreset = (preset: StudioPlatformExportPreset) => {
    triggerHaptic(6);
    setVideoAspect(preset.aspect);
    if (preset.aspect === '9:16' || preset.aspect === '1:1' || preset.aspect === '16:9') {
      setAspect(preset.aspect);
    }
    setClipLength(preset.recommendedDurationSec);
    setStudioProConfig((prev) => ({
      ...prev,
      safeZonePlatform: preset.safeZone,
      performanceMode: preset.ecoRamPreferred ? 'eco-ram' : prev.performanceMode,
    }));
    setStatusMessage(`Preset ${preset.label} diterapkan (${preset.description}).`);
  };

  const handleSnapToBpmBeat = () => {
    triggerHaptic(6);
    const bpm = currentTrack?.bpm || 116;
    const maxStart = Math.max(0, songDuration - clipLength);
    const snapped = snapTimeToBpmBeat(startSec, bpm, maxStart, 2);
    setClipStartSec(snapped);
    playback?.seekTo(snapped);
    setStatusMessage(`Awal klip di-snap ke ketukan ${Math.round(bpm)} BPM (${formatClipTime(snapped)}).`);
  };

  const handleSharePoster = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    triggerHaptic(8);
    safeStudioRenderFrame(() => {
      renderCompositeExportSnapshot(canvas, reelsTemplate !== 'poster-3d' ? 4200 : 0);
    });
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      drawImmediatePreviewFrame();
      if (!blob) return;
      const file = new File([blob], `refourx-story-${Date.now()}.png`, { type: 'image/png' });
      const res = await shareMediaFileOnly(file, `${trackTitle} — ${artist}`);
      setStatusMessage(res.message);
    } catch {
      handleExportPng();
    }
  };

  const handleExportTransparentAlpha = async (mode: AlphaOverlayExportMode) => {
    if (exportingAlpha || recordingVideo) return;
    triggerHaptic(8);
    setExportingAlpha(true);
    setExportProgress(5);
    const cap = detectTransparentAlphaExportCapability();
    const targetAspect =
      videoAspect === '16:9' || videoAspect === '1:1' ? videoAspect : '9:16';
    const cleanLines = sanitizeStudioLyricLines(parsedLines, activeStudioTitle, activeStudioArtist);
    try {
      const result = await exportTransparentLyricOverlay({
        mode,
        aspect: targetAspect,
        trackTitle: activeStudioTitle,
        lines: cleanLines,
        motionStyle: motionLyricStyle,
        durationSec: Math.min(8, Math.max(4, Math.round(actualClipLenSec * 0.4))),
        onProgress: (pct) => setExportProgress(pct),
      });
      if (result.ok && result.blob) {
        const file = new File([result.blob], result.fileName, { type: result.mimeType });
        await shareMediaFileOnly(file, `Overlay Lirik Alpha — ${activeStudioTitle}`);
        setStatusMessage(
          result.modeUsed === 'png-sequence' && mode === 'webm-alpha'
            ? `${cap.reason} (${result.frames?.length ?? 1} frame PNG)`
            : result.message
        );
      } else {
        setStatusMessage(result.message);
      }
    } catch {
      setStatusMessage('Gagal mengekspor overlay lirik transparan.');
    } finally {
      setExportingAlpha(false);
    }
  };

  const handlePlayPart = async () => {
    if (!playback) {
      setStatusMessage('Pemutar lagu belum aktif — preview berjalan dalam mode simulasi.');
      return;
    }
    triggerHaptic(6);
    if (partMode && playback.isPlaying) {
      setPartMode(false);
      await playback.togglePlayPause();
      return;
    }
    setPartMode(true);
    simBaseRef.current = performance.now();
    lastSeekRef.current = performance.now();
    playback.seekTo(startSec);
    if (!playback.isPlaying) await playback.togglePlayPause();
  };

  const setTrimFromPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const next = clampClipWindow(
      Math.round(frac * songDuration - clipLength / 2),
      clipLength,
      songDuration
    ).startSec;
    trimDragRef.current.pending = next;
    setClipStartSec(next);
  };

  const handleTrimPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    trimDragRef.current.active = true;
    setTrimFromPointer(e);
  };

  const handleTrimPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (trimDragRef.current.active) setTrimFromPointer(e);
  };

  const handleTrimPointerUp = () => {
    if (!trimDragRef.current.active) return;
    trimDragRef.current.active = false;
    if (partMode && playback?.isPlaying) {
      lastSeekRef.current = performance.now();
      playback.seekTo(trimDragRef.current.pending);
    }
  };

  const handleCancelExport = () => {
    exportCancelledRef.current = true;
    try {
      exportAbortRef.current?.abort();
    } catch {
      /* ignore */
    }
    try {
      if (activeRecorderRef.current && activeRecorderRef.current.state !== 'inactive') {
        activeRecorderRef.current.stop();
      }
    } catch {
      /* ignore */
    }
    setStatusMessage('Ekspor video dibatalkan.');
  };

  const handleExportVideoStory = async (overrideMode?: StudioAudioExportMode) => {
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
      setStatusMessage('Perangkat tidak mendukung rekam video; gunakan Simpan PNG HD.');
      return;
    }

    const mode: StudioAudioExportMode = overrideMode ?? exportAudioMode;
    const includeAudio = mode === 'with-audio';
    const lenSec = Math.max(1, actualClipLenSec);
    const VIDEO_DURATION_MS = lenSec * 1000;
    const pb = playback;
    const wasPlaying = Boolean(pb?.isPlaying);
    const abortCtrl = new AbortController();
    exportAbortRef.current = abortCtrl;
    exportCancelledRef.current = false;
    setAudioExportError(null);
    setRecordingVideo(true);
    setRecordingSeconds(Math.ceil(lenSec));
    setExportProgress(0);
    setBrushMode('off');
    setPartMode(false);
    setStatusMessage(
      `Menyiapkan ekspor ${Math.round(lenSec)} detik (${includeAudio ? 'Dengan lagu' : 'Tanpa lagu'})...`
    );

    let preparedAudio: PreparedStudioAudio | null = null;
    let pausedMainPlayer = false;
    let wakeLock: { release?: () => Promise<void> } | null = null;

    try {
      // Acquire Screen Wake Lock during long exports (R17)
      const navWithWake = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<{ release?: () => Promise<void> }> };
      };
      if (navWithWake.wakeLock?.request) {
        try {
          wakeLock = await navWithWake.wakeLock.request('screen');
          setWakeLockWarning(false);
        } catch {
          setWakeLockWarning(true);
        }
      } else {
        setWakeLockWarning(true);
      }

      // Export resolution with hardware + Android mobile anti-OOM fallback
      const requestedDims = aestheticVideoMode
        ? getAestheticAspectDimensions(aestheticConfig.aspect)
        : reelsTemplate !== 'poster-3d'
          ? getVideoExportCanvasDimensions(videoAspect)
          : getStudioExportDimensions(aspect);
      const baseExportProfile = resolveExportResolutionFallback(
        requestedDims.width,
        requestedDims.height,
        Capacitor.isNativePlatform() ? 30 : 60
      );
      const safeExportPlan = resolveSafeStudioExportPlan({
        width: baseExportProfile.width,
        height: baseExportProfile.height,
        requestedFps: baseExportProfile.fps,
        performanceMode: studioProConfig.performanceMode,
        isNativeMobile: Capacitor.isNativePlatform(),
      });
      const dims = { width: safeExportPlan.width, height: safeExportPlan.height };
      ensureValidCanvasSize(canvas, dims.width, dims.height);

      // Prepare audio source ONLY when "Dengan lagu" is selected (R14, R15, R16)
      if (includeAudio) {
        const isWebPlatform = !Capacitor.isNativePlatform();
        const activeUrl = pb?.getActiveAudioUrl?.() ?? null;
        const hasLiveCapture = Boolean(pb?.getAudioCaptureStream?.()?.getAudioTracks?.().length);
        // Only pause main player if we have a direct URL to decode AND no live WebAudio capture
        if (pb?.isPlaying && activeUrl && !hasLiveCapture) {
          await pb.togglePlayPause();
          pausedMainPlayer = true;
        }

        const audioRes = await prepareStudioExportAudio({
          startSec,
          lenSec,
          audioUrl: activeUrl,
          activeChannel: pb?.getActiveChannel?.(),
          videoId: currentTrack?.videoId ?? null,
          monitorAudio: monitorDuringExport,
          preferWebStreamFallback: isWebPlatform,
          signal: abortCtrl.signal,
          getLiveCaptureStream: pb?.getAudioCaptureStream,
          getLiveAnalyserNode: pb?.getAnalyserNode,
          getLivePlaybackTime: pb?.getPlaybackTime,
          onStatus: (m) => setStatusMessage(m),
        });

        if (!audioRes.ok) {
          if (audioRes.code === 'ABORTED' || exportCancelledRef.current) {
            setStatusMessage('Ekspor video dibatalkan.');
            return;
          }
          // Strategy C: NEVER silently export without audio — prompt user with explicit options
          setAudioExportError({
            code: audioRes.code,
            message: audioRes.message,
            details: audioRes.details,
          });
          setStatusMessage(`Audio gagal disiapkan (${audioRes.code}). Pilih tindakan di bawah.`);
          return;
        }
        if (audioRes.strategy === 'web-fallback') {
          setStatusMessage('Melanjutkan ekspor dengan Audio Web aktif...');
        }
        preparedAudio = audioRes;
      }

      if (exportCancelledRef.current || abortCtrl.signal.aborted) {
        return;
      }

      const targetFps = safeExportPlan.fps;
      const videoStream = canvas.captureStream(targetFps);
      const audioTracks =
        includeAudio && preparedAudio ? preparedAudio.stream.getAudioTracks() : [];
      const stream =
        includeAudio && audioTracks.length > 0
          ? new MediaStream([...videoStream.getVideoTracks(), ...audioTracks])
          : videoStream;
      const hasAudio = includeAudio && audioTracks.length > 0;

      const mimeType = pickBestSocialExportMime();
      const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
      const bitratePlan = selectAdaptiveBitrate(lenSec, 0);

      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(stream, {
          mimeType,
          videoBitsPerSecond: bitratePlan.videoBitsPerSecond,
          ...(hasAudio ? { audioBitsPerSecond: bitratePlan.audioBitsPerSecond } : {}),
        });
      } catch {
        recorder = new MediaRecorder(stream, { mimeType });
      }
      activeRecorderRef.current = recorder;

      const chunks: BlobPart[] = [];
      let totalChunkBytes = 0;
      recorder.ondataavailable = (ev) => {
        if (exportCancelledRef.current) return;
        if (ev.data.size > 0) {
          chunks.push(ev.data);
          totalChunkBytes += ev.data.size;
          if (totalChunkBytes > safeExportPlan.maxBytes) {
            stalledError =
              'Batas memori aman tercapai untuk mencegah force-close. Gunakan durasi lebih singkat atau mode Hemat RAM.';
            if (recorder.state !== 'inactive') recorder.stop();
          }
        }
      };

      const fileName = buildExportFileName(trackTitle, lenSec, hasAudio, ext);
      let stalledError: string | null = null;

      const done = new Promise<void>((resolve) => {
        recorder.onstop = () => {
          void (async () => {
            if (exportCancelledRef.current || stalledError) {
              chunks.length = 0;
              resolve();
              return;
            }
            const blob = new Blob(chunks, { type: mimeType });
            lastExportArtifactRef.current = { blob, fileName };
            setRecentExports(
              recordRecentStudioExport({
                title: activeStudioTitle,
                artist: activeStudioArtist,
                presetName: aestheticVideoMode ? 'Aesthetic Video + Lirik' : reelsTemplate,
                mimeType,
                sizeBytes: blob.size,
                durationSec: lenSec,
                aspect: aestheticVideoMode ? aestheticConfig.aspect : videoAspect,
              })
            );
            const outcome = await shareStudioExportBlob({
              blob,
              filename: fileName,
              title: `${trackTitle} — ${artist}`,
              text: `LISTEN ON ReFourX · ${trackTitle}`,
            });
            if (outcome !== 'shared') {
              const url = URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.download = fileName;
              link.href = url;
              link.click();
              window.setTimeout(() => URL.revokeObjectURL(url), 4000);
            }
            videoStream.getTracks().forEach((tr) => tr.stop());
            resolve();
          })();
        };
      });

      const reelsExportConfig = {
        ...buildReelsConfig(true),
        analyserNode: hasAudio ? preparedAudio?.analyser ?? null : null,
      };
      const exportConfig = buildRenderConfig(true);

      setStatusMessage(
        hasAudio
          ? `Merekam ${dims.width}×${dims.height} ${targetFps}FPS + audio · ${Math.round(lenSec)} detik...`
          : `Merekam ${dims.width}×${dims.height} ${targetFps}FPS (tanpa lagu) · ${Math.round(lenSec)} detik...`
      );

      // Render frame 0 synchronously before MediaRecorder starts so HD export is never blank
      safeStudioRenderFrame(() => {
        if (aestheticVideoMode) {
          paintAestheticFrame(canvas, 0, true);
        } else if (reelsTemplate !== 'poster-3d') {
          renderReelsVideoFrame(canvas, reelsExportConfig, 0);
        } else {
          renderStudioPosterToCanvas(canvas, exportConfig, 0);
        }
        paintProOverlays(canvas, 0, true, false, reelsExportConfig.analyserNode ?? null);
      });

      // 1-second timeslice keeps memory bounded on 60s exports (R17)
      recorder.start(1000);
      preparedAudio?.start();

      const startMs = performance.now();
      let lastTickMs = startMs;
      let lastRenderedMs = startMs;
      const exportMinFrameIntervalMs = Math.max(15, Math.floor(1000 / Math.max(24, targetFps)));
      const progressReporter = createThrottledProgressReporter((pct, remSec) => {
        setExportProgress(pct);
        setRecordingSeconds(remSec);
      }, 220);

      const animateFrame = () => {
        if (exportCancelledRef.current || abortCtrl.signal.aborted) {
          if (recorder.state !== 'inactive') recorder.stop();
          return;
        }
        const now = performance.now();
        const gap = now - lastTickMs;
        lastTickMs = now;
        // Detect tab backgrounding / severe stall (> 2.4s frame freeze)
        if (gap > 2400) {
          stalledError =
            'Ekspor terhenti karena tab berpindah ke latar belakang. Tetap buka halaman ini saat merekam lalu coba lagi.';
          if (recorder.state !== 'inactive') recorder.stop();
          return;
        }

        const wall = now - startMs;
        // Anchor video timeline to the audio clock when recording with audio (R15)
        const elapsed =
          hasAudio && preparedAudio && preparedAudio.strategy === 'fetch-decode'
            ? preparedAudio.getElapsedMs()
            : wall;

        const progressTime = Math.max(wall, elapsed);
        const pct = Math.min(100, Math.round((progressTime / VIDEO_DURATION_MS) * 100));
        const remSec = Math.max(0, Math.ceil((VIDEO_DURATION_MS - progressTime) / 1000));
        progressReporter.report(pct, remSec, pct >= 100);

        if (wall >= VIDEO_DURATION_MS || elapsed >= VIDEO_DURATION_MS) {
          if (recorder.state !== 'inactive') recorder.stop();
          return;
        }

        if (now - lastRenderedMs >= exportMinFrameIntervalMs) {
          lastRenderedMs = now;
          safeStudioRenderFrame(() => {
            if (aestheticVideoMode) {
              paintAestheticFrame(canvas, elapsed, true);
            } else if (reelsTemplate !== 'poster-3d') {
              renderReelsVideoFrame(canvas, reelsExportConfig, elapsed);
            } else {
              renderStudioPosterToCanvas(canvas, exportConfig, elapsed);
            }
            paintProOverlays(canvas, elapsed, true, false, reelsExportConfig.analyserNode ?? null);
          });
        }
        exportRafIdRef.current = window.requestAnimationFrame(animateFrame);
      };
      exportRafIdRef.current = window.requestAnimationFrame(animateFrame);
      await done;

      if (stalledError) {
        setStatusMessage(stalledError);
        return;
      }
      if (exportCancelledRef.current) {
        setStatusMessage('Ekspor dibatalkan; berkas sementara telah dibersihkan.');
        return;
      }

      const finalMb = (totalChunkBytes / (1024 * 1024)).toFixed(1);
      setExportProgress(100);
      setStatusMessage(
        `Selesai! ${fileName} (${finalMb} MB · ${hasAudio ? 'Dengan lagu' : 'Tanpa lagu'}) siap dibagikan.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Galat tidak diketahui';
      setStatusMessage(`Gagal merekam video: ${msg}`);
    } finally {
      activeRecorderRef.current = null;
      exportAbortRef.current = null;
      preparedAudio?.dispose();
      if (wakeLock?.release) {
        void wakeLock.release().catch(() => {});
      }
      setWakeLockWarning(false);
      if (pb && pausedMainPlayer && wasPlaying && !pb.isPlaying) {
        try {
          await pb.togglePlayPause();
        } catch {
          /* ignore */
        }
      }
      setRecordingVideo(false);
      setRecordingSeconds(0);
      if (exportRafIdRef.current !== null) {
        window.cancelAnimationFrame(exportRafIdRef.current);
        exportRafIdRef.current = null;
      }
      if (exportResetTimerRef.current !== null) {
        window.clearTimeout(exportResetTimerRef.current);
      }
      exportResetTimerRef.current = window.setTimeout(() => {
        exportResetTimerRef.current = null;
        setExportProgress(0);
      }, 2500);
    }
  };

  return (
    <StudioErrorBoundary
      onClose={onClose}
      onResetSafeMode={() => {
        setStudioProConfig((prev) => ({ ...prev, performanceMode: 'eco-ram' }));
        setLowPowerPreview(true);
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="ReFourX Studio Pro Max"
        className="fixed inset-0 z-[92] w-full max-w-[100vw] h-[100dvh] min-h-[100dvh] bg-[#0B0F0C] text-[#F4F7F4] flex flex-col pt-safe overflow-hidden overflow-x-hidden select-none"
      >
      {/* Hidden looping video source for Video Story backgrounds */}
      {videoUrl && (
        <video
          ref={videoElRef}
          src={videoUrl}
          muted
          loop
          playsInline
          autoPlay
          onLoadedData={() => {
            setVideoReady(true);
            void videoElRef.current?.play();
          }}
          className="hidden"
        />
      )}

      {/* THIN TOP BAR — Dark Editorial Studio | Cam Switcher + #C4F135 Ekspor */}
      <header className="h-12 px-3 sm:px-5 flex items-center justify-between gap-2 shrink-0 border-b border-white/[0.08] bg-[#0F1410]">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup ReFourX Studio"
            className="w-8 h-8 rounded-full bg-[#121713] border border-white/[0.08] hover:bg-[#171D19] flex items-center justify-center text-[#F4F7F4] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
          <span className="hidden sm:inline font-mono text-xs font-extrabold tracking-[0.18em] uppercase text-[#F4F7F4] whitespace-nowrap">
            ReFourX STUDIO
          </span>
          <span className="hidden sm:inline-block text-[11px] text-[#8E9690] truncate max-w-[240px]">
            · {pickedStudioTracks[0]?.title || trackTitle || 'Pilih Lagu'}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onOpenCam && (
            <div className="inline-flex items-center rounded-full bg-[#0B0F0C] border border-white/[0.08] p-0.5">
              <span className="h-7 px-3 rounded-full bg-[#171D19] text-[#F4F7F4] text-[11px] font-bold inline-flex items-center">
                Studio
              </span>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  onClose();
                  onOpenCam();
                }}
                className="h-7 px-3 rounded-full text-[#8E9690] hover:text-[#C4F135] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Camera className="w-3 h-3" />
                <span>Cam</span>
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              triggerHaptic(6);
              setDockTab('export');
            }}
            className="h-8 px-3.5 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Ekspor</span>
          </button>
        </div>
      </header>

      {/* FULL-BLEED 2-COLUMN STUDIO WORKSPACE (Desktop: Left 360px Sidebar + Full-Height Stage; Mobile: Full-Bleed Hero Stage + Scrollable Controls) */}
      <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-[360px_1fr] overflow-y-auto lg:overflow-hidden">
        {/* RIGHT / TOP: FULL-VIEWPORT PREVIEW STAGE + COMPACT BOTTOM TIMELINE */}
        <section
          className="order-1 lg:order-2 flex-1 flex flex-col justify-between p-2 sm:p-3 lg:p-5 bg-[#0B0F0C] min-w-0 min-h-[72dvh] lg:min-h-0 lg:h-full lg:overflow-hidden gap-2.5"
          style={{
            backgroundImage: 'radial-gradient(rgba(255,255,255,0.05) 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        >
          {/* Full-Height Hero Preview Canvas */}
          <div
            ref={previewHostRef}
            className="relative flex-1 min-h-[54dvh] lg:min-h-0 w-full flex items-center justify-center overflow-hidden"
          >
            {/* Brush Mode Floating Pill */}
            {brushMode !== 'off' && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#121713]/95 border border-white/[0.12] text-[11px] font-semibold">
                <span>{brushMode === 'add' ? 'Kuas: Tambah Subjek' : 'Kuas: Hapus Area'}</span>
                <button
                  type="button"
                  onClick={() => setBrushMode('off')}
                  className="px-2 py-0.5 rounded-full bg-[#C4F135] text-[#0B0F0C] font-bold cursor-pointer"
                >
                  Selesai
                </button>
              </div>
            )}

            <StudioPreviewCanvas
              open={open}
              recordingVideo={recordingVideo}
              reelsTemplate={reelsTemplate}
              aspect={aspect}
              videoAspect={videoAspect}
              brushMode={brushMode}
              canvasRef={canvasRef}
              previewHostRef={previewHostRef}
              containerSizeRef={containerSizeRef}
              playheadRef={playheadRef}
              liveRef={liveRef}
              simBaseRef={simBaseRef}
              lastSeekRef={lastSeekRef}
              staticDrawNonce={staticDrawNonce}
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
            />
          </div>

          {/* Clean Compact Bottom Timeline Strip (Waveform + Synced Lyric Preview + Edit Lirik + Primary Ekspor CTA) */}
          <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-3 space-y-2.5 shrink-0">
            {/* Mockup-aligned Studio Bottom Sheet Header: Saran Leo + 4-Tab Quick Strip (Preset | Lirik | Potong | Filter) */}
            <div className="flex items-center justify-between gap-2 pb-1">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-display text-sm font-bold text-[#F4F7F4] truncate">
                  ReFourX Studio
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#C4F135]/15 border border-[#C4F135]/30 font-mono text-[9.5px] font-bold uppercase text-[#C4F135] shrink-0">
                  {activeSegment === 'chorus' ? 'Reff' : activeSegment}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  const curIdx = ALL_REELS_TEMPLATES.findIndex((x) => x.id === reelsTemplate);
                  const nextTpl =
                    ALL_REELS_TEMPLATES[(curIdx + 1) % ALL_REELS_TEMPLATES.length]?.id ??
                    'lockscreen-lyrics';
                  setAestheticVideoMode(false);
                  drawImmediatePreviewFrame({ nextTemplate: nextTpl });
                  setReelsTemplate(nextTpl);
                }}
                className="h-7 px-3 rounded-full bg-[#0F1410] hover:bg-[#171D19] border border-[#C4F135]/35 text-[#C4F135] text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
              >
                <Sparkles className="w-3 h-3" />
                <span>Saran Leo</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono tabular-nums text-xs font-extrabold text-[#F4F7F4] shrink-0">
                  {formatClipTime(startSec)} – {formatClipTime(endSec)}
                </span>
                <span className="hidden sm:inline text-[11px] text-[#8E9690] truncate">
                  Geser jendela part lagu
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {/* Per-track lyric offset calibration right on timeline */}
                <div className="inline-flex items-center gap-0.5 rounded-full bg-[#0B0F0C] border border-white/[0.08] px-1 py-0.5 text-[10px] font-mono tabular-nums">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(4);
                      adjustStudioLyricOffset(-500);
                    }}
                    aria-label="Majukan lirik Studio 0.5 detik"
                    className="px-1.5 py-0.5 rounded-full hover:bg-white/[0.10] text-[#F4F7F4]/80 cursor-pointer"
                  >
                    -0.5s
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(4);
                      resetStudioLyricOffset();
                    }}
                    title="Reset offset lirik ke 0.0s"
                    className={`px-1.5 py-0.5 rounded-full font-bold cursor-pointer ${
                      studioLyricOffsetMs !== 0 ? 'bg-[#C4F135] text-[#0B0F0C]' : 'text-[#8E9690]'
                    }`}
                  >
                    Sync {formatOffsetLabel(studioLyricOffsetMs)}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(4);
                      adjustStudioLyricOffset(500);
                    }}
                    aria-label="Tunda lirik Studio 0.5 detik"
                    className="px-1.5 py-0.5 rounded-full hover:bg-white/[0.10] text-[#F4F7F4]/80 cursor-pointer"
                  >
                    +0.5s
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setLyricsEditorMode(hasTimestampedLyrics ? 'editor' : 'paste');
                    setLyricsEditorOpen(true);
                  }}
                  className="h-7 px-2.5 rounded-full bg-[#0F1410] hover:bg-[#171D19] border border-white/[0.08] text-[11px] font-semibold text-[#F4F7F4] inline-flex items-center gap-1 cursor-pointer"
                >
                  <FileText className="w-3 h-3 text-[#C4F135]" />
                  <span>Edit Lirik</span>
                </button>
                <button
                  type="button"
                  disabled={recordingVideo}
                  onClick={() => {
                    triggerHaptic(6);
                    if (dockTab === 'export') {
                      void handleExportVideoStory();
                    } else {
                      setDockTab('export');
                    }
                  }}
                  className="h-7 px-3 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] disabled:opacity-50 text-[#0B0F0C] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  <span>{recordingVideo ? `${exportProgress}%` : 'Ekspor'}</span>
                </button>
              </div>
            </div>

            <div
              role="slider"
              aria-label="Geser jendela part lagu"
              aria-valuemin={0}
              aria-valuemax={Math.round(songDuration)}
              aria-valuenow={Math.round(startSec)}
              tabIndex={0}
              onPointerDown={handleTrimPointerDown}
              onPointerMove={handleTrimPointerMove}
              onPointerUp={handleTrimPointerUp}
              onPointerCancel={handleTrimPointerUp}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft') setClipStartSec(Math.max(0, startSec - 1));
                if (e.key === 'ArrowRight') setClipStartSec(startSec + 1);
              }}
              className="relative h-11 rounded-lg bg-[#0B0F0C] border border-white/[0.08] overflow-hidden touch-none cursor-ew-resize"
            >
              <div className="absolute inset-0 flex items-center gap-[1.5px] px-1">
                {waveform.map((v, i) => {
                  const barSec = (i / waveform.length) * songDuration;
                  const inside = barSec >= startSec - 0.5 && barSec < endSec;
                  return (
                    <div
                      key={i}
                      style={{ height: `${Math.round(v * 100)}%` }}
                      className={`flex-1 rounded-full ${inside ? 'bg-[#C4F135]' : 'bg-white/20'}`}
                    />
                  );
                })}
              </div>
              <div
                className="absolute top-0 bottom-0 border-x-2 border-[#C4F135] bg-[#C4F135]/[0.10] pointer-events-none"
                style={{
                  left: `${(startSec / songDuration) * 100}%`,
                  width: `${((endSec - startSec) / songDuration) * 100}%`,
                }}
              />
              <div
                ref={playheadRef}
                className="absolute top-0 bottom-0 w-[2px] bg-[#F4F7F4] pointer-events-none opacity-0"
              />
            </div>

            {/* R41 & R42: Synced Lyric Preview + Origin Label + 3-button empty state */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <p className="text-[#F4F7F4]/80 truncate min-w-0 flex-1">
                  <span className="font-mono tabular-nums text-[#C4F135] mr-1.5">♪ {formatClipTime(startSec)}</span>
                  {previewLyric ||
                    (studioLyricsResolving
                      ? 'Mencari lirik bertimestamp...'
                      : hasTimestampedLyrics
                        ? '…'
                        : isLikelyRemixTrack(
                              primaryStudioTrack?.title || currentTrack?.title || trackTitle,
                              primaryStudioTrack?.artist || currentTrack?.artist || artist
                            )
                          ? 'Lirik tidak tersedia untuk versi remix ini — klik Edit Lirik'
                          : 'Belum ada lirik bertimestamp untuk lagu ini')}
                </p>
                <div className="flex items-center gap-2 shrink-0 text-[10.5px] text-[#8E9690]">
                  <span>
                    {studioLyricsResolving
                      ? 'Memeriksa sumber…'
                      : hasTimestampedLyrics
                        ? formatLyricOriginLabel(studioLyricsOrigin)
                        : 'Tidak tersinkron'}
                  </span>
                  {studioLyricsUserEdited && studioLyricsHasAuto && (
                    <>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => void handleResetLyricsToSource()}
                        className="text-[#F4F7F4]/75 hover:text-[#F4F7F4] underline underline-offset-2 cursor-pointer"
                      >
                        Reset ke sumber
                      </button>
                    </>
                  )}
                </div>
              </div>

              {!studioLyricsResolving && !hasTimestampedLyrics && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setLyricsEditorMode('transcribe');
                      setLyricsEditorOpen(true);
                    }}
                    className="h-7 px-2.5 rounded-lg bg-[#C4F135] text-[#0B0F0C] text-[10.5px] font-extrabold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    <Mic className="w-3 h-3" />
                    <span>Transkripsi otomatis</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLyricsEditorMode('paste');
                      setLyricsEditorOpen(true);
                    }}
                    className="h-7 px-2.5 rounded-lg bg-[#0F1410] border border-white/[0.08] hover:bg-[#171D19] text-[#F4F7F4] text-[10.5px] font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    <FileText className="w-3 h-3" />
                    <span>Tempel lirik</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLyricsEditorMode('tap');
                      setLyricsEditorOpen(true);
                    }}
                    className="h-7 px-2.5 rounded-lg bg-[#0F1410] border border-white/[0.08] hover:bg-[#171D19] text-[#F4F7F4] text-[10.5px] font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    <Play className="w-3 h-3" />
                    <span>Ketuk-sinkron</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* LEFT CONTROL SIDEBAR (Desktop: 360px scrollable column; Mobile: full-width control sheet below stage) */}
        <aside className="order-2 lg:order-1 w-full lg:w-[360px] border-t lg:border-t-0 lg:border-r border-white/[0.08] bg-[#0F1410] flex flex-col lg:h-full lg:overflow-y-auto px-4 pt-4 pb-[max(env(safe-area-inset-bottom),20px)] space-y-4 no-scrollbar">
          {/* 1. Active Song Picker & Camera Switcher */}
          <div className="space-y-2">
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#8E9690]">
              Lagu Aktif &amp; Sumber
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(5);
                  setStudioSongPickerOpen((v) => !v);
                }}
                aria-label="Pilih lagu di ReFourX Studio"
                className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] text-xs font-semibold text-[#F4F7F4] inline-flex items-center gap-2 cursor-pointer"
              >
                <ListMusic className="w-3.5 h-3.5 text-[#C4F135] shrink-0" />
                <span className="truncate">{pickedStudioTracks[0]?.title || trackTitle || 'Pilih Lagu'}</span>
              </button>
              {onOpenCam && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    onClose();
                    onOpenCam();
                  }}
                  className="h-9 px-3 rounded-xl bg-[#121713] hover:bg-[#171D19] border border-[#C4F135]/35 text-[#C4F135] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Kamera</span>
                </button>
              )}
            </div>

            {studioSongPickerOpen && (
              <div className="rounded-xl bg-[#0B0F0C] border border-white/[0.08] p-2.5 space-y-2">
                <div className="flex items-center gap-1.5">
                  <input
                    type="search"
                    value={studioSongQuery}
                    onChange={(e) => handleStudioCatalogSearch(e.target.value)}
                    placeholder="Cari lagu dari seluruh katalog ReFourX..."
                    className="flex-1 h-8 px-2.5 rounded-lg bg-[#121713] border border-white/[0.08] focus:border-[#C4F135] text-xs text-[#F4F7F4] placeholder:text-[#636C66] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setStudioSongPickerOpen(false)}
                    className="w-7 h-7 rounded-lg bg-[#121713] border border-white/[0.08] text-[#F4F7F4] flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="max-h-36 overflow-y-auto space-y-1 no-scrollbar">
                  {(studioSongResults.length > 0 ? studioSongResults : trackPool).map((tr) => (
                    <button
                      key={tr.id}
                      type="button"
                      onClick={() => {
                        selectPrimaryStudioTrack(tr);
                        setStudioSongPickerOpen(false);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#121713] hover:bg-[#171D19] border border-white/[0.06] text-left cursor-pointer"
                    >
                      <p className="text-[11px] font-bold text-[#F4F7F4] truncate">{tr.title}</p>
                      <p className="text-[10px] text-[#8E9690] truncate">{tr.artist}</p>
                    </button>
                  ))}
                  {studioSongSearching && (
                    <p className="text-[11px] text-[#8E9690] px-1">Mencari...</p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 2. Canvas Aspect Ratio (9:16 · 4:3 · 1:1 · 16:9) */}
          <div className="space-y-1.5">
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#8E9690]">
              Rasio Kanvas
            </p>
            <div className="grid grid-cols-4 gap-1 rounded-xl bg-[#0B0F0C] p-1 border border-white/[0.08]">
              {(['9:16', '4:3', '1:1', '16:9'] as StudioVideoAspect[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    triggerHaptic(4);
                    const nextPosterAspect: StudioAspectRatio =
                      r === '9:16' || r === '1:1' || r === '16:9' ? r : '1:1';
                    const nextTemplate: ReelsTemplateId =
                      r === '4:3' && reelsTemplate === 'poster-3d'
                        ? 'lockscreen-lyrics'
                        : reelsTemplate;
                    const nextTransforms =
                      r === '9:16' || r === '1:1' || r === '16:9'
                        ? applyLayoutPreset(layoutPreset, nextPosterAspect)
                        : undefined;
                    // Draw first frame synchronously BEFORE React commits state to prevent black flash
                    drawImmediatePreviewFrame({
                      nextTemplate,
                      nextAspect: nextPosterAspect,
                      nextVideoAspect: r,
                      nextCardTransforms: nextTransforms,
                    });
                    setVideoAspect(r);
                    if (r === '9:16' || r === '1:1' || r === '16:9') {
                      setAspect(nextPosterAspect);
                    } else if (reelsTemplate === 'poster-3d') {
                      setReelsTemplate('lockscreen-lyrics');
                    }
                  }}
                  className={`h-8 rounded-lg font-mono text-[11px] font-bold transition-colors cursor-pointer ${
                    videoAspect === r
                      ? 'bg-[#C4F135] text-[#0B0F0C]'
                      : 'text-[#8E9690] hover:text-[#F4F7F4]'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          {/* 3. Studio Mode / Editorial Preset Gallery + Aesthetic User Video Inspector */}
          <StudioPresetGallery
            aestheticVideoActive={aestheticVideoMode}
            activeEditorialPresetId={activeEditorialPresetId}
            onSelectAestheticUserVideo={() => {
              setAestheticVideoMode(true);
              setActiveEditorialPresetId('aesthetic-user-video');
            }}
            onSelectEditorialPreset={handleSelectEditorialPreset}
            onOpenMultiSongPoster={() => setMultiSongPosterOpen(true)}
          />

          {aestheticVideoMode && (
            <AestheticUserVideoInspector
              config={aestheticConfig}
              beatIntensityLevel={beatIntensityLevel}
              onChangeConfig={updateAestheticConfig}
              onChangeBeatIntensityLevel={(lvl) => {
                setBeatIntensityLevel(lvl);
                setBeatIntensity(lvl === 'subtle' ? 35 : lvl === 'bold' ? 88 : 65);
              }}
              onAddMediaFiles={handleAddAestheticMediaFiles}
              onRemoveClip={handleRemoveAestheticClip}
            />
          )}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#8E9690]">
                Mode Studio &amp; Preset
              </p>
              <span className="font-mono text-[10px] font-bold text-[#C4F135]">
                {ALL_REELS_TEMPLATES.length} Preset
              </span>
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
              {ALL_REELS_TEMPLATES.map((tpl) => {
                const active = !aestheticVideoMode && reelsTemplate === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic(5);
                      setAestheticVideoMode(false);
                      // Synchronous immediate first-frame draw on preset switch (zero black flash)
                      drawImmediatePreviewFrame({ nextTemplate: tpl.id });
                      setReelsTemplate(tpl.id);
                    }}
                    className={`rounded-xl px-3 py-2 border text-left shrink-0 min-w-[116px] transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#C4F135] text-[#0B0F0C] border-[#C4F135]'
                        : 'bg-[#121713] text-[#F4F7F4] border-white/[0.08] hover:border-white/[0.16]'
                    }`}
                  >
                    <p className="text-[11px] font-extrabold truncate">{tpl.label}</p>
                    <p
                      className={`text-[9.5px] truncate ${
                        active ? 'text-[#0B0F0C]/75' : 'text-[#8E9690]'
                      }`}
                    >
                      {tpl.subtitle}
                    </p>
                  </button>
                );
              })}
            </div>
            {reelsTemplate === 'poster-3d' && (
              <div className="pt-1.5 flex items-center gap-1.5">
                <input
                  type="text"
                  value={nameplateText}
                  onChange={(e) => setNameplateText(e.target.value)}
                  maxLength={24}
                  placeholder={`Nameplate (${activeStudioArtist.slice(0, 14)})`}
                  className="flex-1 min-w-0 h-8 rounded-lg bg-[#0B0F0C] border border-white/[0.08] px-2.5 text-[11px] text-[#F4F7F4] placeholder:text-[#636C66] focus:outline-none focus:border-[#C4F135]"
                />
                {photoImg && (
                  <button
                    type="button"
                    onClick={() => setPhotoImg(null)}
                    className="h-8 px-2.5 rounded-lg bg-[#121713] border border-white/[0.08] hover:bg-[#171D19] text-[10.5px] font-semibold text-[#F4F7F4] whitespace-nowrap cursor-pointer"
                  >
                    Avatar Default
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 4. Shared Audio Trimmer (Snap ke Awal Baris Lirik + Fade-In/Out 0.5-2.0s) */}
          <StudioAudioTrimmerBar
            songDurationSec={songDuration}
            clipStartSec={startSec}
            clipDurationSec={clipLength}
            fadeInSec={aestheticConfig.overlay.fadeInSec}
            fadeOutSec={aestheticConfig.overlay.fadeOutSec}
            lyricTimestampsSec={syncedLyricTimestampsSec}
            durationOptions={[15, 30, 60]}
            onChangeStartSec={(nextStart) => setClipStartSec(nextStart)}
            onChangeDurationSec={(d) => setClipLength(d === 60 ? 60 : d === 30 ? 30 : 15)}
            onChangeFadeInSec={(sec) =>
              updateAestheticConfig((prev) => ({
                ...prev,
                overlay: { ...prev.overlay, fadeInSec: sec },
              }))
            }
            onChangeFadeOutSec={(sec) =>
              updateAestheticConfig((prev) => ({
                ...prev,
                overlay: { ...prev.overlay, fadeOutSec: sec },
              }))
            }
            compact
          />

          {/* Song Section / Segment Chopper + Duration + Play Part */}
          <div className="space-y-2 rounded-xl bg-[#121713] border border-white/[0.08] p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#8E9690]">
                Potong Bagian Lagu
              </p>
              <div className="flex items-center gap-1">
                {([
                  [15, '15d'],
                  [30, '30d'],
                  [60, '1m'],
                ] as const).map(([len, label]) => (
                  <button
                    key={len}
                    type="button"
                    disabled={recordingVideo}
                    onClick={() => {
                      triggerHaptic(4);
                      setClipLength(len);
                    }}
                    className={`h-6 px-2 rounded-full font-mono text-[10px] font-bold border cursor-pointer disabled:opacity-45 ${
                      clipLength === len
                        ? 'bg-[#C4F135] text-[#0B0F0C] border-[#C4F135]'
                        : 'bg-[#0B0F0C] text-[#8E9690] border-white/[0.08]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  ['intro', 'Intro', 0.0],
                  ['verse', 'Verse', 0.18],
                  ['chorus', 'Reff', 0.38],
                  ['bridge', 'Bridge', 0.62],
                  ['outro', 'Outro', 0.8],
                ] as const
              ).map(([segId, segLabel, ratio]) => (
                <button
                  key={segId}
                  type="button"
                  disabled={recordingVideo}
                  onClick={() => {
                    triggerHaptic(4);
                    setActiveSegment(segId);
                    const targetSec = Math.max(
                      0,
                      Math.min(Math.max(0, songDuration - clipLength), Math.round(songDuration * ratio))
                    );
                    setClipStartSec(targetSec);
                    playback?.seekTo(targetSec);
                  }}
                  className={`h-7 px-2.5 rounded-full text-[10.5px] font-bold border transition-colors cursor-pointer ${
                    activeSegment === segId
                      ? 'bg-[#C4F135] text-[#0B0F0C] border-[#C4F135]'
                      : 'bg-[#0B0F0C] text-[#8E9690] border-white/[0.08] hover:text-[#F4F7F4]'
                  }`}
                >
                  {segLabel}
                </button>
              ))}
              <button
                type="button"
                disabled={recordingVideo}
                onClick={() => {
                  triggerHaptic(6);
                  const suggestion = suggestLeoStudioClip({
                    trackTitle,
                    artist: currentTrack?.artist || '',
                    genre: currentTrack?.genre,
                    durationSec: songDuration,
                    preferredLengthSec: clipLength === 30 ? 30 : 15,
                    syncedLyrics,
                    plainLyrics: lyricsText,
                  });
                  setLeoSuggestion(suggestion);
                  setCopiedLeoCaptionIdx(null);
                  setActiveSegment('chorus');
                  setClipLength(suggestion.clipLength);
                  setClipStartSec(suggestion.startSec);
                  playback?.seekTo(suggestion.startSec);
                }}
                className="h-7 px-2.5 rounded-full text-[10.5px] font-bold border border-[#C4F135]/40 bg-[#C4F135]/12 text-[#C4F135] hover:bg-[#C4F135]/20 inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-45"
              >
                <Sparkles className="w-3 h-3" />
                <span>Saran Leo (Momen Terbaik)</span>
              </button>
            </div>

            {leoSuggestion && (
              <div className="rounded-lg bg-[#0F1410] border border-[#C4F135]/25 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10.5px] font-semibold text-[#C4F135] leading-snug">
                    {leoSuggestion.reason}
                  </p>
                  <button
                    type="button"
                    onClick={() => setLeoSuggestion(null)}
                    className="text-[10px] text-[#8E9690] hover:text-[#F4F7F4] cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 rounded-md bg-[#121713] border border-white/[0.06] px-2 py-1.5">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold text-[#F4F7F4] truncate">
                      Preset Visual: {leoSuggestion.recommendedPresetLabel}
                    </p>
                    <p className="text-[9.5px] text-[#8E9690] truncate">
                      {leoSuggestion.recommendedPresetReason}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      handleSelectEditorialPreset(leoSuggestion.recommendedPresetId);
                      setReelsTemplate(leoSuggestion.recommendedTemplateId);
                      setStatusMessage(`Preset ${leoSuggestion.recommendedPresetLabel} diterapkan oleh Leo.`);
                    }}
                    className="shrink-0 h-6 px-2 rounded-full bg-[#C4F135] text-[#0B0F0C] text-[9.5px] font-bold hover:bg-[#D4FA5E] transition-colors cursor-pointer"
                  >
                    Terapkan
                  </button>
                </div>
                <div className="space-y-1">
                  {leoSuggestion.captions.map((cap, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                          void navigator.clipboard.writeText(cap).catch(() => {});
                        }
                        setCopiedLeoCaptionIdx(idx);
                      }}
                      className="w-full text-left px-2 py-1.5 rounded-md bg-[#121713] hover:bg-[#171D19] border border-white/[0.06] text-[10px] text-[#F4F7F4] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="line-clamp-1">{cap}</span>
                      <span className="shrink-0 font-mono text-[9.5px] text-[#C4F135]">
                        {copiedLeoCaptionIdx === idx ? 'Tersalin' : 'Salin'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => void handlePlayPart()}
              disabled={recordingVideo}
              className="w-full h-8 rounded-lg bg-[#0F1410] hover:bg-[#171D19] border border-white/[0.08] text-[#F4F7F4] text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {partMode && playback?.isPlaying ? (
                <Pause className="w-3.5 h-3.5 text-[#C4F135]" />
              ) : (
                <Play className="w-3.5 h-3.5 text-[#C4F135]" />
              )}
              <span>{partMode && playback?.isPlaying ? 'Jeda Part Ini' : 'Putar Part Ini'}</span>
            </button>
          </div>

          <StudioProToolboxPanel
            config={studioProConfig}
            onChange={setStudioProConfig}
            liveFps={livePreviewFps}
            lowPowerActive={liveLowPowerActive}
            savedRecipes={savedProRecipes}
            onSaveRecipe={(name) => {
              const next = saveStudioRecipeToVault(name, studioProConfig);
              setSavedProRecipes(next);
              setStatusMessage(`Resep "${next[0]?.name || 'Studio'}" disimpan lokal.`);
            }}
            onLoadRecipe={(recipe) => {
              setStudioProConfig({
                ...recipe.config,
                colorGrade: { ...recipe.config.colorGrade },
              });
              setStatusMessage(`Resep "${recipe.name}" diterapkan.`);
            }}
            onDeleteRecipe={(id) => {
              setSavedProRecipes(deleteStudioRecipeFromVault(id));
              setStatusMessage('Resep dihapus dari vault lokal.');
            }}
            onApplyPlatformPreset={handleApplyPlatformPreset}
            onSnapToBpmBeat={handleSnapToBpmBeat}
            onExportSmartThumbnail={handleExportSmartThumbnail}
            disabled={recordingVideo}
          />

          {/* 5. Tool Tabs & Sub-Controls */}
          <div className="space-y-3 flex-1 min-h-0">
            <div className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-[#0B0F0C] border border-white/[0.08]">
              {(
                [
                  ['media', 'Media', ImageIcon],
                  ['tracks', 'Lagu', ListMusic],
                  ['style', 'Gaya', Layers],
                  ['cutout', 'Cutout', Wand2],
                  ['export', 'Ekspor', Share2],
                ] as const
              ).map(([id, label, Icon]) => {
                const active = dockTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      triggerHaptic(4);
                      setDockTab(id);
                      if (id !== 'cutout') setBrushMode('off');
                    }}
                    className={`h-9 rounded-lg text-[10px] font-bold flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#C4F135] text-[#0B0F0C]'
                        : 'text-[#8E9690] hover:text-[#F4F7F4] hover:bg-[#121713]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>

            {/* Sidebar Tool Body */}
            <div className="space-y-3 pb-4">
              {/* TAB 1: MEDIA & 6 ANALOG FILM LUTS */}
              {dockTab === 'media' && (
                <div className="space-y-3">

              {/* Viral Reels Template-Specific Controls */}
              {reelsTemplate === 'lockscreen-lyrics' && (
                <div className="space-y-2 p-2.5 rounded-xl bg-[#0B0F0C] border border-white/[0.10]">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={customNotifs[0]?.sender || ''}
                      onChange={(e) =>
                        setCustomNotifs((prev) =>
                          prev.map((n, i) => (i === 0 ? { ...n, sender: e.target.value } : n))
                        )
                      }
                      placeholder="Pengirim notifikasi..."
                      className="h-8 rounded-lg bg-[#121713] border border-white/[0.12] px-2.5 text-xs text-[var(--takt-text)]"
                    />
                    <input
                      type="text"
                      value={customNotifs[0]?.message || ''}
                      onChange={(e) =>
                        setCustomNotifs((prev) =>
                          prev.map((n, i) => (i === 0 ? { ...n, message: e.target.value } : n))
                        )
                      }
                      placeholder="Isi notifikasi custom..."
                      className="h-8 rounded-lg bg-[#121713] border border-white/[0.12] px-2.5 text-xs text-[var(--takt-text)]"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={customClockText}
                      onChange={(e) => setCustomClockText(e.target.value)}
                      placeholder="Jam (mis. 22:30)"
                      className="h-8 rounded-lg bg-[#121713] border border-white/[0.12] px-2.5 text-xs text-[var(--takt-text)]"
                    />
                    <input
                      type="text"
                      value={customDateLabel}
                      onChange={(e) => setCustomDateLabel(e.target.value)}
                      placeholder="Tanggal custom..."
                      className="h-8 rounded-lg bg-[#121713] border border-white/[0.12] px-2.5 text-xs text-[var(--takt-text)]"
                    />
                    <button
                      type="button"
                      onClick={() => setLockscreenIntroSec((v) => (v === 2 ? 4 : 2))}
                      className="h-8 rounded-lg bg-[#121713] border border-white/[0.14] px-2 text-[11px] font-bold text-white/85 cursor-pointer"
                    >
                      Intro: {lockscreenIntroSec}d
                    </button>
                  </div>
                </div>
              )}

              {/* 8 Motion Lyric Styles Picker */}
              <div className="space-y-1.5 p-2.5 rounded-xl bg-[#121713] border border-white/[0.08]">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#8E9690]">
                    Motion Lyric ({MOTION_LYRIC_STYLES.length} Gaya)
                  </span>
                  <span className="text-[10px] text-[#C4F135] font-semibold">
                    {MOTION_LYRIC_STYLES.find((m) => m.id === motionLyricStyle)?.label}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {MOTION_LYRIC_STYLES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic(4);
                        setMotionLyricStyle(m.id);
                      }}
                      title={m.description}
                      className={`h-8 px-2.5 rounded-lg text-[10.5px] font-bold border text-left truncate transition-colors cursor-pointer ${
                        motionLyricStyle === m.id
                          ? 'bg-[#C4F135] text-[#0B0F0C] border-[#C4F135]'
                          : 'bg-[#0B0F0C] text-[#8E9690] border-white/[0.08] hover:text-[#F4F7F4]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {reelsTemplate === 'coding-lyrics-3d' && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10.5px] text-white/55 mr-1">Partikel:</span>
                  {CODING_PARTICLE_STYLES.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setParticleStyle(p.id)}
                      className={`h-7 px-2.5 rounded-full text-[10.5px] font-bold border cursor-pointer ${
                        particleStyle === p.id
                          ? 'bg-[var(--takt-accent)] text-[var(--takt-accent-fg)] border-[var(--takt-accent)]'
                          : 'bg-[#0B0F0C] text-white/70 border-white/[0.12]'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              )}

              {reelsTemplate === 'multi-scene-reels' && (
                <div className="space-y-2 p-2.5 rounded-xl bg-[#0B0F0C] border border-white/[0.10]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="h-7 px-3 rounded-full bg-[var(--takt-accent)] text-[var(--takt-accent-fg)] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer">
                      <span>+ Tambah Foto Klip ({extraScenes.length}/5)</span>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        onChange={handleAddExtraScenes}
                        className="hidden"
                      />
                    </label>
                    <div className="flex gap-1 overflow-x-auto no-scrollbar">
                      {BODY_MOTION_FILTERS.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setBodyMotionFilter(f.id)}
                          className={`h-7 px-2.5 rounded-full text-[10px] font-bold border cursor-pointer ${
                            bodyMotionFilter === f.id
                              ? 'bg-[var(--takt-accent)] text-[var(--takt-accent-fg)] border-[var(--takt-accent)]'
                              : 'bg-[#121713] text-white/70 border-white/[0.10]'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex gap-1 overflow-x-auto no-scrollbar">
                    {SCENE_TRANSITIONS.map((tr) => (
                      <button
                        key={tr.id}
                        type="button"
                        onClick={() => setSceneTransition(tr.id)}
                        className={`shrink-0 h-7 px-2.5 rounded-full text-[10px] font-semibold border cursor-pointer ${
                          sceneTransition === tr.id
                            ? 'bg-white/20 text-[var(--takt-text)] border-[var(--takt-accent)]'
                            : 'bg-[#121713] text-white/60 border-white/[0.10]'
                        }`}
                      >
                        {tr.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Beat-Sync Jedag-Jedug Bar (active on Viral Reels templates) */}
              {reelsTemplate !== 'poster-3d' && (
                <StudioFold title="Beat-sync & adegan">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-semibold text-white/65">
                        Beat-Sync Jedag-Jedug ({trackBpm} BPM)
                      </span>
                      <span className="font-mono text-[10.5px] text-[var(--takt-text)]">{beatIntensity}%</span>
                    </div>
                    <div className="flex gap-1 overflow-x-auto no-scrollbar">
                      {BEAT_SYNC_EFFECTS.map((fx) => (
                        <button
                          key={fx.id}
                          type="button"
                          onClick={() => setBeatEffect(fx.id)}
                          className={`shrink-0 h-7 px-2.5 rounded-full text-[10.5px] font-bold border cursor-pointer ${
                            beatEffect === fx.id
                              ? 'bg-[var(--takt-accent)] text-[var(--takt-accent-fg)] border-[var(--takt-accent)]'
                              : 'bg-[#0B0F0C] text-white/70 border-white/[0.12]'
                          }`}
                        >
                          {fx.label}
                        </button>
                      ))}
                    </div>
                    {beatEffect !== 'none' && (
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={beatIntensity}
                        onChange={(e) => setBeatIntensity(Number(e.target.value))}
                        aria-label="Intensitas Beat-Sync"
                        className="w-full takt-range"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => setBeatAutoCut((v) => !v)}
                      className={`mt-1 w-full h-8 px-3 rounded-lg border text-[11px] font-semibold flex items-center justify-between cursor-pointer transition-colors ${
                        beatAutoCut
                          ? 'bg-[#C4F135]/15 border-[#C4F135]/60 text-[#F4F7F4]'
                          : 'bg-[#0B0F0C] border-white/[0.12] text-white/65'
                      }`}
                    >
                      <span>Beat-Sync Auto Cut (Puncak Drum)</span>
                      <span className="font-mono text-[10px]">
                        {beatAutoCut ? 'AKTIF' : 'MATI'}
                      </span>
                    </button>
                  </div>
                </StudioFold>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <label className="h-8 px-3.5 rounded-full bg-[var(--takt-accent)] text-[var(--takt-accent-fg)] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer">
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>{hasMedia ? 'Ganti Foto / Video' : 'Pilih Foto / Video'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,image/*,video/*"
                      onChange={handleMediaUpload}
                      className="hidden"
                    />
                  </label>
                  {hasMedia && (
                    <button
                      type="button"
                      onClick={clearBackgroundMedia}
                      aria-label="Hapus latar media"
                      className="h-8 w-8 rounded-full bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center text-white/80 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <label className="inline-flex items-center gap-2 text-xs font-semibold text-white/90 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={depthCutout}
                    onChange={(e) => setDepthCutout(e.target.checked)}
                    className="accent-[#FFFFFF]"
                  />
                  <span>Depth 3D</span>
                </label>
              </div>

              <StudioFold title="Film, blur & efek">
                {/* 6 Analog Film LUTs */}
                <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                  {STUDIO_FILM_LUTS.map((lut) => {
                    const active = filmLut === lut.id;
                    return (
                      <button
                        key={lut.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic(4);
                          setFilmLut(lut.id);
                        }}
                        className={`shrink-0 w-20 rounded-xl p-1.5 border text-center space-y-1 transition-all cursor-pointer ${
                          active
                            ? 'border-[var(--takt-accent)] bg-white/[0.12]'
                            : 'border-white/[0.10] bg-[#0B0F0C]'
                        }`}
                      >
                        <div
                          style={{ background: lut.previewGradient }}
                          className="h-8 w-full rounded-lg border border-white/10"
                        />
                        <p className="text-[10px] font-semibold text-white/90 truncate">{lut.name}</p>
                      </button>
                    );
                  })}
                </div>

                {/* Blur / Vignette / Film Grain Sliders */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] text-white/60">
                      <span>Blur</span>
                      <span className="font-mono text-[var(--takt-text)]">{bgBlur}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={bgBlur}
                      onChange={(e) => setBgBlur(Number(e.target.value))}
                      aria-label="Background Blur"
                      className="w-full takt-range"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] text-white/60">
                      <span>Vignette</span>
                      <span className="font-mono text-[var(--takt-text)]">{vignette}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={vignette}
                      onChange={(e) => setVignette(Number(e.target.value))}
                      aria-label="Vignette"
                      className="w-full takt-range"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] text-white/60">
                      <span>Grain</span>
                      <span className="font-mono text-[var(--takt-text)]">{filmGrain}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={filmGrain}
                      onChange={(e) => setFilmGrain(Number(e.target.value))}
                      aria-label="Film Grain"
                      className="w-full takt-range"
                    />
                  </div>
                </div>
              </StudioFold>
            </div>
          )}

          {/* TAB 2: LAGU (FULL CATALOG SEARCH + ALL HOME/HISTORY/PLAYLIST TRACKS + KUTIPAN LIRIK) */}
          {dockTab === 'tracks' && (
            <div className="max-w-2xl mx-auto space-y-2.5">
              <div className="flex items-center gap-2">
                <input
                  type="search"
                  value={studioSongQuery}
                  onChange={(e) => handleStudioCatalogSearch(e.target.value)}
                  placeholder="Cari lagu di seluruh katalog atau filter Beranda / Riwayat / Playlist..."
                  className="flex-1 h-9 px-3 rounded-xl bg-[#0B0F0C] border border-white/[0.14] focus:border-[#C4F135] text-xs text-white placeholder:text-white/40 focus:outline-none"
                />
                {studioSongQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setStudioSongQuery('');
                      setStudioSongResults([]);
                    }}
                    className="h-9 px-2.5 rounded-xl bg-white/[0.08] text-[11px] font-semibold text-white/80 cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>
              <div className="flex items-center justify-between text-[11px] text-white/60">
                <span>
                  {studioSongSearching
                    ? 'Mencari katalog langsung...'
                    : studioSongQuery.trim().length >= 2
                      ? `Hasil katalog (${studioSongResults.length} lagu)`
                      : `Katalog & Pustaka (${trackPool.length} lagu · ${selectedTrackIds.length} aktif)`}
                </span>
                <span className="font-mono text-white/80">Tap untuk muat sampul &amp; lirik</span>
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                {(() => {
                  const qLower = studioSongQuery.trim().toLowerCase();
                  const localMatches = qLower
                    ? trackPool.filter(
                        (t) =>
                          t.title.toLowerCase().includes(qLower) ||
                          t.artist.toLowerCase().includes(qLower)
                      )
                    : trackPool;
                  const mergedMap = new Map<string, Track>();
                  for (const tr of studioSongResults) {
                    if (!mergedMap.has(tr.id)) mergedMap.set(tr.id, tr);
                  }
                  for (const tr of localMatches) {
                    if (!mergedMap.has(tr.id)) mergedMap.set(tr.id, tr);
                  }
                  const displayList = Array.from(mergedMap.values());
                  return displayList.map((tr) => {
                    const isPrimary = primaryStudioTrack?.id === tr.id;
                    const picked = selectedTrackIds.includes(tr.id);
                    return (
                      <button
                        key={tr.id}
                        type="button"
                        onClick={() =>
                          studioSongResults.some((r) => r.id === tr.id)
                            ? selectPrimaryStudioTrack(tr)
                            : toggleTrackSelection(tr.id)
                        }
                        className={`shrink-0 w-48 rounded-xl p-2 flex items-center gap-2 text-left border transition-colors cursor-pointer ${
                          isPrimary
                            ? 'bg-[#C4F135]/15 border-[#C4F135]'
                            : picked
                              ? 'bg-white/[0.14] border-[var(--takt-accent)]'
                              : 'bg-[#0B0F0C] border-white/[0.10] hover:border-white/25'
                        }`}
                      >
                        <TrackArtwork
                          track={tr}
                          extraDataSaver={false}
                          className="w-9 h-9 rounded-lg shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-bold text-[var(--takt-text)] truncate">
                            {tr.title}
                          </p>
                          <p className="text-[10px] text-white/55 truncate">
                            {tr.artist} · {formatDuration(tr.duration)}
                          </p>
                        </div>
                        {picked && <Check className="w-3.5 h-3.5 text-[#C4F135] shrink-0" />}
                      </button>
                    );
                  });
                })()}
              </div>

              <textarea
                rows={2}
                value={lyricsText}
                onChange={(e) => setLyricsText(e.target.value)}
                placeholder="Kutipan lirik Editorial (aktif saat Lirik Editorial dicentang)..."
                className="w-full rounded-xl bg-[#0B0F0C] border border-white/[0.12] px-3 py-2 text-xs text-[var(--takt-text)] placeholder:text-white/35 focus:outline-none focus:border-[var(--takt-accent)]"
              />
            </div>
          )}

          {/* TAB 3: GAYA & LAYOUT (6 FORMAT KARTU + 5 PRESET + ACAK KOMPOSISI + TILT/SCALE) */}
          {dockTab === 'style' && (
            <div className="max-w-2xl mx-auto space-y-3">
              {/* 6 Original Card Formats */}
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                {STUDIO_CARD_FORMATS.map((fmt) => {
                  const active = cardFormat === fmt.id;
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic(4);
                        setCardFormat(fmt.id);
                      }}
                      className={`h-8 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--takt-accent)] text-[var(--takt-accent-fg)] border-[var(--takt-accent)]'
                          : 'bg-[#0B0F0C] text-white/75 border-white/[0.10] hover:border-white/30'
                      }`}
                    >
                      {fmt.shortLabel}
                    </button>
                  );
                })}
              </div>

              <StudioFold title="Tata letak & transformasi">
                {/* 5 One-Click Layout Presets + Acak Komposisi Keren */}
                <div className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                  <button
                    type="button"
                    onClick={handleRandomizeComposition}
                    className="shrink-0 h-8 px-3 rounded-full bg-[var(--takt-accent)] hover:bg-[var(--takt-accent-hover)] text-[var(--takt-accent-fg)] text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Shuffle className="w-3 h-3" />
                    <span>Acak Komposisi Keren</span>
                  </button>
                  {STUDIO_LAYOUT_PRESETS.map((preset) => {
                    const active = layoutPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic(5);
                          applyLayoutPreset(preset.id);
                        }}
                        className={`shrink-0 h-8 px-3 rounded-full text-[11px] font-semibold border cursor-pointer ${
                          active
                            ? 'bg-white/[0.16] text-[var(--takt-text)] border-[var(--takt-accent)]'
                            : 'bg-[#0B0F0C] text-white/65 border-white/[0.10]'
                        }`}
                      >
                        {preset.name}
                      </button>
                    );
                  })}
                </div>

                {/* Tilt & Scale Sliders for Selected Card */}
                {activeTransform && (
                  <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-3">
                    <div className="space-y-1">
                      <div className="flex justify-between text-[10px] text-white/60">
                        <span>Kemiringan #{selectedCardIndex + 1}</span>
                        <span className="font-mono text-[var(--takt-text)]">{activeTransform.tiltDeg}°</span>
                      </div>
                      <input
                        type="range"
                        min={-25}
                        max={25}
                        step={0.5}
                        value={activeTransform.tiltDeg}
                        onChange={(e) =>
                          setCardTransforms((prev) =>
                            applyCardTransformDelta(prev, selectedCardIndex, {
                              tiltDeg: Number(e.target.value),
                            })
                          )
                        }
                        aria-label="Kemiringan Kartu"
                        className="w-full takt-range"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[10px] text-white/60">
                        <span>Skala</span>
                        <span className="font-mono text-[var(--takt-text)]">{activeTransform.scale.toFixed(2)}x</span>
                      </div>
                      <input
                        type="range"
                        min={0.6}
                        max={1.35}
                        step={0.02}
                        value={activeTransform.scale}
                        onChange={(e) =>
                          setCardTransforms((prev) =>
                            applyCardTransformDelta(prev, selectedCardIndex, {
                              scale: Number(e.target.value),
                            })
                          )
                        }
                        aria-label="Skala Kartu"
                        className="w-full takt-range"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => applyLayoutPreset(layoutPreset)}
                      title="Reset Posisi Layout"
                      className="h-8 w-8 rounded-full bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center text-white/80 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </StudioFold>
            </div>
          )}

          {/* TAB 4: CUTOUT REFINE BRUSH & EDITORIAL STAMPS */}
          {dockTab === 'cutout' && (
            <div className="max-w-2xl mx-auto space-y-3">
              {/* Sensitivity & Feathering + Refine Brush */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] text-white/60">
                    <span>Sensitivitas Cutout</span>
                    <span className="font-mono text-[var(--takt-text)]">{cutoutSensitivity}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={cutoutSensitivity}
                    onChange={(e) => setCutoutSensitivity(Number(e.target.value))}
                    aria-label="Sensitivitas Cutout"
                    className="w-full takt-range"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] text-white/60">
                    <span>Kehalusan Tepi</span>
                    <span className="font-mono text-[var(--takt-text)]">{cutoutFeather}%</span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={100}
                    value={cutoutFeather}
                    onChange={(e) => setCutoutFeather(Number(e.target.value))}
                    aria-label="Kehalusan Tepi"
                    className="w-full takt-range"
                  />
                </div>
              </div>

              <StudioFold title="Kuas halus & stempel">
                {/* Refine Mask Brush Controls */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setBrushMode((m) => (m === 'add' ? 'off' : 'add'))}
                    className={`h-8 px-3 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5 border cursor-pointer ${
                      brushMode === 'add'
                        ? 'bg-[var(--takt-accent)] text-[var(--takt-accent-fg)] border-[var(--takt-accent)]'
                        : 'bg-[#0B0F0C] text-white/80 border-white/[0.12]'
                    }`}
                  >
                    <Paintbrush className="w-3 h-3" />
                    <span>Tambah Subjek</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBrushMode((m) => (m === 'erase' ? 'off' : 'erase'))}
                    className={`h-8 px-3 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5 border cursor-pointer ${
                      brushMode === 'erase'
                        ? 'bg-[var(--takt-accent)] text-[var(--takt-accent-fg)] border-[var(--takt-accent)]'
                        : 'bg-[#0B0F0C] text-white/80 border-white/[0.12]'
                    }`}
                  >
                    <Eraser className="w-3 h-3" />
                    <span>Hapus Area</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRefineStrokes([]);
                      setBrushMode('off');
                    }}
                    className="h-8 px-3 rounded-full text-[11px] font-semibold bg-white/[0.06] text-white/70 hover:text-[var(--takt-text)] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                </div>

                {/* Editorial Stamp Toggles */}
                <div className="flex flex-wrap gap-1.5 pt-1 border-t border-white/[0.07]">
                  {(
                    [
                      ['showMagazineMasthead', 'Cover Majalah'],
                      ['showEditorialLyric', 'Lirik Editorial'],
                      ['showDate', 'Tanggal'],
                      ['showMoodBpm', 'Mood & BPM'],
                      ['showLocation', 'Lokasi'],
                      ['showStreak', `Streak 🔥 ${stamps.streakDays ?? 7}`],
                      ['showListenTag', 'LISTEN ON ReFourX'],
                    ] as const
                  ).map(([key, label]) => {
                    const active = Boolean(stamps[key]);
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          triggerHaptic(4);
                          setStamps((prev) => ({ ...prev, [key]: !prev[key] }));
                        }}
                        className={`h-7 px-2.5 rounded-full text-[10.5px] font-bold border cursor-pointer ${
                          active
                            ? 'bg-[var(--takt-accent)] text-[var(--takt-accent-fg)] border-[var(--takt-accent)]'
                            : 'bg-[#0B0F0C] text-white/65 border-white/[0.12]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                {(stamps.showLocation || stamps.showMoodBpm) && (
                  <div className="grid grid-cols-2 gap-2">
                    {stamps.showLocation && (
                      <input
                        type="text"
                        value={stamps.locationText || ''}
                        onChange={(e) =>
                          setStamps((prev) => ({ ...prev, locationText: e.target.value }))
                        }
                        placeholder="Kota / Lokasi..."
                        className="h-8 rounded-lg bg-[#0B0F0C] border border-white/[0.14] px-2.5 text-xs text-[var(--takt-text)] focus:outline-none focus:border-[var(--takt-accent)]"
                      />
                    )}
                    {stamps.showMoodBpm && (
                      <input
                        type="text"
                        value={stamps.moodBpmText || ''}
                        onChange={(e) =>
                          setStamps((prev) => ({ ...prev, moodBpmText: e.target.value }))
                        }
                        placeholder="NOIR · 118 BPM"
                        className="h-8 rounded-lg bg-[#0B0F0C] border border-white/[0.14] px-2.5 text-xs text-[var(--takt-text)] focus:outline-none focus:border-[var(--takt-accent)]"
                      />
                    )}
                  </div>
                )}
              </StudioFold>
            </div>
          )}

          {/* TAB 5: EKSPOR & BAGIKAN (TAKT v5 + v13 Undo/Redo, Estimator & Recent Exports) */}
          {dockTab === 'export' && (
            <div className="max-w-2xl mx-auto space-y-2.5">
              <StudioExportPanel
                width={
                  aestheticVideoMode
                    ? getAestheticAspectDimensions(aestheticConfig.aspect).width
                    : getVideoExportCanvasDimensions(videoAspect).width
                }
                height={
                  aestheticVideoMode
                    ? getAestheticAspectDimensions(aestheticConfig.aspect).height
                    : getVideoExportCanvasDimensions(videoAspect).height
                }
                fps={resolveExportResolutionFallback(1080, 1920, 60).fps}
                durationSec={actualClipLenSec}
                includeAudio={exportAudioMode === 'with-audio'}
                canUndo={canUndoStudioHistory(aestheticHistory)}
                canRedo={canRedoStudioHistory(aestheticHistory)}
                draftSavedAt={draftSavedAt}
                recentExports={recentExports}
                onUndo={handleUndoStudio}
                onRedo={handleRedoStudio}
                hasShareableLastBlob={Boolean(lastExportArtifactRef.current)}
                onShareLastExport={() => {
                  const last = lastExportArtifactRef.current;
                  if (!last) return;
                  void shareStudioExportBlob({
                    blob: last.blob,
                    filename: last.fileName,
                    title: `${activeStudioTitle} — ${activeStudioArtist}`,
                  });
                }}
              />
              <StudioFold title="Mode audio">
                {/* Explicit Audio Mode Toggle (R14) */}
                <div className="rounded-xl bg-[#0B0F0C] border border-white/[0.10] p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-white/85">Isi audio</span>
                    <div
                      role="radiogroup"
                      aria-label="Mode audio ekspor video"
                      className="inline-flex rounded-full bg-white/[0.06] p-0.5 border border-white/[0.10]"
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={exportAudioMode === 'with-audio'}
                        disabled={recordingVideo}
                        onClick={() => {
                          triggerHaptic(4);
                          setExportAudioMode('with-audio');
                          saveExportAudioPreference('with-audio');
                          setAudioExportError(null);
                        }}
                        className={`h-8 px-3 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                          exportAudioMode === 'with-audio'
                            ? 'bg-[var(--takt-accent)] text-[var(--takt-accent-fg)]'
                            : 'text-white/70 hover:text-[var(--takt-text)]'
                        }`}
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>Dengan lagu</span>
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={exportAudioMode === 'silent'}
                        disabled={recordingVideo}
                        onClick={() => {
                          triggerHaptic(4);
                          setExportAudioMode('silent');
                          saveExportAudioPreference('silent');
                          setAudioExportError(null);
                        }}
                        className={`h-8 px-3 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                          exportAudioMode === 'silent'
                            ? 'bg-[var(--takt-accent)] text-[var(--takt-accent-fg)]'
                            : 'text-white/70 hover:text-[var(--takt-text)]'
                        }`}
                      >
                        <VolumeX className="w-3.5 h-3.5" />
                        <span>Tanpa lagu</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-white/55">
                    <span>
                      {exportAudioMode === 'with-audio'
                        ? 'Audio lagu ditanamkan langsung ke berkas video (sinkron dari dekoder terpisah).'
                        : 'Video murni tanpa trek audio — siap diisi ulang audio di TikTok / Reels.'}
                    </span>
                    <span className="font-mono text-white/75 shrink-0">
                      ~
                      {estimateExportSizeMb(
                        actualClipLenSec,
                        selectAdaptiveBitrate(actualClipLenSec).videoBitsPerSecond,
                        exportAudioMode === 'with-audio'
                      )}{' '}
                      MB · {Math.round(actualClipLenSec)}d
                    </span>
                  </div>

                  {exportAudioMode === 'with-audio' && (
                    <label className="inline-flex items-center gap-2 text-[11px] text-white/75 cursor-pointer pt-0.5">
                      <input
                        type="checkbox"
                        checked={monitorDuringExport}
                        disabled={recordingVideo}
                        onChange={(e) => setMonitorDuringExport(e.target.checked)}
                        className="accent-[#FFFFFF]"
                      />
                      <span>Dengarkan audio saat merekam (default senyap)</span>
                    </label>
                  )}
                </div>
              </StudioFold>

              {/* Strategy C: Explicit Classified Audio Failure Dialog (NEVER silent fallback!) */}
              {audioExportError && (
                <div
                  role="alert"
                  className="rounded-xl bg-[#1A1113] border border-rose-400/40 p-3 space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-rose-100">
                        Audio tidak dapat diekspor ({audioExportError.code})
                      </p>
                      <p className="text-[11px] text-rose-200/80 mt-0.5">
                        {audioExportError.message}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAudioExportError(null);
                        void handleExportVideoStory('with-audio');
                      }}
                      className="h-9 px-3 rounded-full bg-[var(--takt-accent)] text-[var(--takt-accent-fg)] text-[11px] font-extrabold cursor-pointer"
                    >
                      {!Capacitor.isNativePlatform() ? 'Lanjutkan dengan Audio Web' : 'Coba lagi'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAudioExportError(null);
                        void handleExportVideoStory('silent');
                      }}
                      className="h-9 px-3 rounded-full bg-white/[0.12] hover:bg-white/[0.20] text-[var(--takt-text)] text-[11px] font-bold cursor-pointer"
                    >
                      Lanjut tanpa lagu
                    </button>
                    <button
                      type="button"
                      onClick={() => setAudioExportError(null)}
                      className="h-9 px-3 rounded-full bg-white/[0.06] text-white/75 text-[11px] font-semibold cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={handleExportPng}
                  className="h-11 rounded-full bg-[var(--takt-accent)] hover:bg-[var(--takt-accent-hover)] text-[var(--takt-accent-fg)] text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Simpan PNG HD</span>
                </button>
                {recordingVideo ? (
                  <button
                    type="button"
                    onClick={handleCancelExport}
                    className="h-11 rounded-full bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/50 text-rose-100 text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                    <span>Batal ({recordingSeconds}d · {exportProgress}%)</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleExportVideoStory()}
                    className="h-11 rounded-full bg-white/[0.12] hover:bg-white/[0.20] text-[var(--takt-text)] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Film className="w-4 h-4 text-[var(--takt-text)]" />
                    <span>
                      Ekspor {Math.round(actualClipLenSec)}d (
                      {exportAudioMode === 'with-audio' ? 'Audio' : 'Senyap'})
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={recordingVideo || exportingAlpha}
                  onClick={() => void handleSharePoster()}
                  className="h-11 rounded-full bg-white/[0.10] hover:bg-white/[0.18] disabled:opacity-45 text-[var(--takt-text)] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Share2 className="w-4 h-4 text-[var(--takt-text)]" />
                  <span>Bagikan File Asli (IG / TikTok / WA)</span>
                </button>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    disabled={recordingVideo || exportingAlpha}
                    onClick={() => void handleExportTransparentAlpha('png')}
                    className="h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.12] disabled:opacity-45 text-[var(--takt-text)] text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5 text-[#C4F135]" />
                    <span>Alpha PNG</span>
                  </button>
                  <button
                    type="button"
                    disabled={recordingVideo || exportingAlpha}
                    onClick={() => void handleExportTransparentAlpha('webm-alpha')}
                    className="h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.12] disabled:opacity-45 text-[var(--takt-text)] text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Film className="w-3.5 h-3.5 text-[#C4F135]" />
                    <span>{exportingAlpha ? 'Merender...' : 'WebM Alpha'}</span>
                  </button>
                </div>
              </div>

              {recordingVideo && wakeLockWarning && (
                <p className="text-[10.5px] text-amber-200/90 text-center">
                  Jangan matikan layar atau pindah tab selama perekaman berlangsung.
                </p>
              )}

              {(recordingVideo || exportProgress > 0) && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[10.5px] text-white/65">
                    <span>
                      {exportProgress >= 100
                        ? 'Selesai'
                        : `Mengekspor video ${exportAudioMode === 'with-audio' ? '+ audio' : '(tanpa lagu)'}`}
                    </span>
                    <span className="font-mono text-[var(--takt-text)]">{exportProgress}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-white/[0.12] overflow-hidden">
                    <div
                      className="h-full bg-[#FFFFFF] transition-[width] duration-150"
                      style={{ width: `${exportProgress}%` }}
                    />
                  </div>
                </div>
              )}
              <p className="text-[11px] text-white/55 text-center flex items-center justify-center gap-1.5">
                <SlidersHorizontal className="w-3 h-3" />
                <span>
                  {statusMessage ||
                    '100% diproses lokal di perangkat · Geser kartu langsung di preview'}
                </span>
              </p>
            </div>
          )}
            </div>
          </div>
        </aside>
      </div>
      <StudioLyricsEditorModal
        open={lyricsEditorOpen}
        initialMode={lyricsEditorMode}
        trackTitle={currentTrack?.title || trackTitle}
        artist={currentTrack?.artist || artist}
        clipStartSec={startSec}
        clipEndSec={endSec}
        lines={studioLyricsLines}
        origin={studioLyricsOrigin}
        isUserEdited={studioLyricsUserEdited}
        hasAutoSource={studioLyricsHasAuto}
        playback={playback}
        onApply={handleApplyEditorLyrics}
        onResetToSource={() => void handleResetLyricsToSource()}
        onClose={() => setLyricsEditorOpen(false)}
      />
      <MultiSongPosterModal
        open={multiSongPosterOpen}
        availableTracks={trackPool}
        initialTrack={primaryStudioTrack}
        onClose={() => setMultiSongPosterOpen(false)}
      />
      </div>
    </StudioErrorBoundary>
  );
};
