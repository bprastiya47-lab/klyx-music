import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  Eraser,
  Film,
  Image as ImageIcon,
  Layers,
  ListMusic,
  Loader2,
  Paintbrush,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Shuffle,
  SlidersHorizontal,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { mediaProxyUrl } from '../lib/api';
import {
  applyCardTransformDelta,
  computeSmartSnap,
  createForegroundCutoutCanvas,
  DEFAULT_STUDIO_STAMPS,
  formatCameraDate,
  getDefaultCardTransforms,
  getStudioDimensions,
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
  BEAT_SYNC_EFFECTS,
  BODY_MOTION_FILTERS,
  buildPseudoWaveform,
  clampClipWindow,
  CODING_PARTICLE_STYLES,
  DEFAULT_LOCKSCREEN_NOTIFICATIONS,
  extractClipLyrics,
  formatClipTime,
  getLyricPreviewAt,
  REELS_TEMPLATES,
  renderReelsVideoFrame,
  SCENE_TRANSITIONS,
  type BeatSyncEffectId,
  type BodyMotionFilterId,
  type CodingParticleStyle,
  type CustomNotificationItem,
  type ReelsSceneItem,
  type ReelsTemplateId,
  type SceneTransitionId,
  type StudioVideoAspect,
} from '../services/studioVideoEngine';
import type { SyncedLyricLine, Track } from '../types/music';
import { triggerHaptic } from '../utils/appPreferences';
import { analyzeTrackPsychology } from '../utils/musicPsychology';
import { formatDuration } from '../utils/dataTracker';
import { TrackArtwork } from './TrackArtwork';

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
}

interface TaktStudioModalProps {
  open: boolean;
  trackTitle: string;
  artist: string;
  currentTrack?: Track | null;
  availableTracks?: Track[];
  defaultLyrics?: string[];
  streakDays?: number;
  playback?: StudioPlaybackBridge;
  onClose: () => void;
}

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

/**
 * Loads HD album artwork safely onto Canvas without CORS taint:
 * 1) mediaProxyUrl(url) first (guaranteed CORS-safe for Canvas export)
 * 2) Direct URL fallback
 * 3) YouTube hqdefault / sddefault via mediaProxyUrl when videoId is available
 * 4) null -> GeometricCover monochrome fallback drawn natively on Canvas
 */
async function loadCanvasSafeCover(
  url: string | null | undefined,
  videoId?: string | null
): Promise<HTMLImageElement | null> {
  if (url) {
    if (url.startsWith('data:image/') || url.startsWith('blob:')) {
      const localImg = await loadImageOnce(url);
      if (localImg) return localImg;
    } else {
      const viaProxy = await loadImageOnce(mediaProxyUrl(url));
      if (viaProxy) return viaProxy;
      const direct = await loadImageOnce(url);
      if (direct) return direct;
    }
  }

  const resolvedVid = videoId || extractVideoIdFromArtwork(url);
  if (resolvedVid) {
    const ytCandidates = [
      `https://i.ytimg.com/vi/${resolvedVid}/hqdefault.jpg`,
      `https://i.ytimg.com/vi/${resolvedVid}/sddefault.jpg`,
    ];
    for (const ytUrl of ytCandidates) {
      const viaProxy = await loadImageOnce(mediaProxyUrl(ytUrl));
      if (viaProxy) return viaProxy;
      const direct = await loadImageOnce(ytUrl);
      if (direct) return direct;
    }
  }
  return null;
}

/**
 * TAKT Studio Pro Max v5.3 — Full-Screen Pure Monochrome (#090909 + #FFFFFF)
 * Creative Poster & Video Story Editor.
 */
export const TaktStudioModal: React.FC<TaktStudioModalProps> = ({
  open,
  trackTitle,
  artist,
  currentTrack,
  availableTracks = [],
  defaultLyrics = ['Dengarkan musik tanpa batas', 'Dalam ruang monokrom TAKT'],
  streakDays = 7,
  playback,
  onClose,
}) => {
  const [dockTab, setDockTab] = useState<StudioDockTab>('media');
  const [aspect, setAspect] = useState<StudioAspectRatio>('9:16');
  const [videoAspect, setVideoAspect] = useState<StudioVideoAspect>('9:16');

  // v6.0 Viral Reels Studio State
  const [reelsTemplate, setReelsTemplate] = useState<ReelsTemplateId>('poster-3d');
  const [beatEffect, setBeatEffect] = useState<BeatSyncEffectId>('zoom-punch');
  const [beatIntensity, setBeatIntensity] = useState(65);
  const [sceneTransition, setSceneTransition] = useState<SceneTransitionId>('zoom-whip');
  const [bodyMotionFilter, setBodyMotionFilter] = useState<BodyMotionFilterId>('none');
  const [particleStyle, setParticleStyle] = useState<CodingParticleStyle>('hearts');
  const [customNotifs, setCustomNotifs] = useState<CustomNotificationItem[]>(
    DEFAULT_LOCKSCREEN_NOTIFICATIONS
  );
  const [extraScenes, setExtraScenes] = useState<ReelsSceneItem[]>([]);

  // Layer 1: Photo / Video + 6 Analog Film LUTs + Blur/Vignette/Grain
  const [photoImg, setPhotoImg] = useState<HTMLImageElement | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoReady, setVideoReady] = useState(false);
  const [filmLut, setFilmLut] = useState<StudioFilmLutId>('original');
  const [bgBlur, setBgBlur] = useState(14);
  const [vignette, setVignette] = useState(50);
  const [filmGrain, setFilmGrain] = useState(26);

  // Layer 2: Tracks, Lyrics, 4 Card Formats, 5 Layout Presets & Interactive Transforms
  const trackPool = useMemo(() => {
    const map = new Map<string, Track>();
    if (currentTrack) map.set(currentTrack.id, currentTrack);
    for (const tr of availableTracks) {
      if (!map.has(tr.id)) map.set(tr.id, tr);
    }
    return Array.from(map.values()).slice(0, 24);
  }, [availableTracks, currentTrack]);

  const [selectedTrackIds, setSelectedTrackIds] = useState<string[]>(() =>
    trackPool.slice(0, Math.min(4, Math.max(1, trackPool.length))).map((t) => t.id)
  );
  const [loadedCovers, setLoadedCovers] = useState<Record<string, HTMLImageElement | null>>({});
  const [lyricsText, setLyricsText] = useState(defaultLyrics.slice(0, 4).join('\n'));
  const [cardFormat, setCardFormat] = useState<StudioCardFormat>('glass');
  const [layoutPreset, setLayoutPreset] = useState<StudioLayoutPresetId>('hero-center');
  const [cardTransforms, setCardTransforms] = useState<StudioCardTransform[]>(() =>
    getDefaultCardTransforms('hero-center', '9:16', 1)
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

  // Export & Interaction Refs
  const [recordingVideo, setRecordingVideo] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [exportProgress, setExportProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Chorus clip window ("Ambil Part Enak / Reff")
  const [clipLength, setClipLength] = useState<15 | 30>(15);
  const [clipStartSec, setClipStartSec] = useState(0);
  const [partMode, setPartMode] = useState(false);
  const playheadRef = useRef<HTMLDivElement | null>(null);
  const simBaseRef = useRef(0);
  const lastSeekRef = useRef(0);
  const trimDragRef = useRef<{ active: boolean; pending: number }>({ active: false, pending: 0 });
  const initClipKeyRef = useRef<string | null>(null);

  const songDuration = Math.max(
    30,
    playback?.duration || currentTrack?.duration || 210
  );
  const clipWindow = useMemo(
    () => clampClipWindow(clipStartSec, clipLength, songDuration),
    [clipLength, clipStartSec, songDuration]
  );
  const startSec = clipWindow.startSec;
  const endSec = clipWindow.endSec;
  const syncedLyrics = playback?.syncedLyrics;
  const clipLines = useMemo(
    () => extractClipLyrics(syncedLyrics, startSec, endSec),
    [endSec, startSec, syncedLyrics]
  );
  const previewLyric = useMemo(
    () => getLyricPreviewAt(syncedLyrics, startSec),
    [startSec, syncedLyrics]
  );
  const waveform = useMemo(
    () => buildPseudoWaveform(currentTrack?.id || trackTitle, 96, syncedLyrics, songDuration),
    [currentTrack?.id, songDuration, syncedLyrics, trackTitle]
  );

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
    if (currentTrack) targets.push(currentTrack);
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
  }, [currentTrack, loadedCovers, open, selectedTrackIds, trackPool]);

  const selectedStudioTracks = useMemo<StudioTrackItem[]>(() => {
    const picked = selectedTrackIds
      .map((id) => trackPool.find((t) => t.id === id))
      .filter((t): t is Track => Boolean(t))
      .slice(0, 5);
    if (picked.length === 0) {
      return [
        {
          id: currentTrack?.id || 'current',
          title: trackTitle || 'TAKT Audio',
          artist: artist || 'Pendengar TAKT',
          durationSec: currentTrack?.duration || 214,
          coverImage: currentTrack ? loadedCovers[currentTrack.id] || null : null,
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
  }, [artist, currentTrack, loadedCovers, selectedTrackIds, trackPool, trackTitle]);

  const parsedLines = useMemo(() => {
    const lines = lyricsText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 4);
    return lines.length > 0 ? lines : ['Dengarkan musik tanpa batas'];
  }, [lyricsText]);

  const activeCoverImg = currentTrack ? loadedCovers[currentTrack.id] || null : null;
  const trackBpm = useMemo(
    () => (currentTrack ? analyzeTrackPsychology(currentTrack).estimatedBpm : 116),
    [currentTrack]
  );

  // Build Viral Reels config helper
  const buildReelsConfig = useCallback(
    () => ({
      template: reelsTemplate,
      aspect: videoAspect,
      trackTitle: trackTitle || 'TAKT Audio',
      artist: artist || 'Pendengar TAKT',
      bpm: trackBpm,
      lyricLines: parsedLines,
      coverImage: activeCoverImg,
      backgroundMedia: videoReady && videoElRef.current ? videoElRef.current : photoImg,
      scenes: extraScenes,
      notifications: customNotifs,
      particleStyle,
      beatEffect,
      beatIntensity,
      transition: sceneTransition,
      bodyMotionFilter,
      startSec,
      clipDurationSec: endSec - startSec,
      songDurationSec: songDuration,
      clipLines,
      beatTimeOffsetMs: startSec * 1000,
    }),
    [
      activeCoverImg,
      artist,
      beatEffect,
      beatIntensity,
      bodyMotionFilter,
      clipLines,
      customNotifs,
      endSec,
      extraScenes,
      parsedLines,
      particleStyle,
      photoImg,
      reelsTemplate,
      sceneTransition,
      songDuration,
      startSec,
      trackBpm,
      trackTitle,
      videoAspect,
      videoReady,
    ]
  );

  // Apply preset helper
  const applyLayoutPreset = useCallback(
    (preset: StudioLayoutPresetId, nextAspect: StudioAspectRatio = aspect, count?: number) => {
      const effectiveCount = count ?? Math.max(1, selectedStudioTracks.length);
      setLayoutPreset(preset);
      const nextTransforms = getDefaultCardTransforms(preset, nextAspect, effectiveCount);
      setCardTransforms(nextTransforms);
      setSelectedCardIndex(0);
    },
    [aspect, selectedStudioTracks.length]
  );

  // Precompute foreground cutout canvas for static photos (60fps card drag!)
  const cachedPhotoCutout = useMemo<HTMLCanvasElement | null>(() => {
    if (!photoImg || !depthCutout) return null;
    const { width, height } = getStudioDimensions(aspect);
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
    (forExport = false): StudioPosterConfig => ({
      aspect,
      trackTitle: trackTitle || 'TAKT Audio',
      artist: artist || 'Pendengar TAKT',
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
      cardTransforms,
      selectedCardIndex: forExport || brushMode !== 'off' ? -1 : selectedCardIndex,
      activeSnapGuides: forExport ? null : activeSnapGuides,
      isExporting: forExport,
      enableDepthCutout: depthCutout,
      cutoutSensitivity,
      cutoutFeather,
      refineStrokes,
      externalCutoutCanvas: videoReady ? null : cachedPhotoCutout,
      stamps,
    }),
    [
      activeCoverImg,
      activeSnapGuides,
      artist,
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
      parsedLines,
      photoImg,
      refineStrokes,
      selectedCardIndex,
      selectedStudioTracks,
      stamps,
      trackTitle,
      videoReady,
    ]
  );

  // Keep the latest builders/state reachable from the 60fps loop without restarting it
  const liveRef = useRef({
    buildReelsConfig,
    buildRenderConfig,
    playback,
    startSec,
    clipLength,
    partMode,
    reelsTemplate,
    videoReady,
    songDuration,
  });
  useEffect(() => {
    liveRef.current = {
      buildReelsConfig,
      buildRenderConfig,
      playback,
      startSec,
      clipLength,
      partMode,
      reelsTemplate,
      videoReady,
      songDuration,
    };
  });

  // LIVE 60FPS PREVIEW: real audio clock when the part is playing, simulated clock otherwise
  useEffect(() => {
    if (!open || recordingVideo) return;
    let rafId = 0;
    simBaseRef.current = performance.now();
    const loop = () => {
      const canvas = canvasRef.current;
      const L = liveRef.current;
      const nowMs = performance.now();
      const len = L.clipLength;
      const pb = L.playback;
      let elapsedSec = ((nowMs - simBaseRef.current) / 1000) % len;
      let live = false;

      if (pb?.isPlaying) {
        const t = pb.getPlaybackTime();
        const inRange = t >= L.startSec - 0.25 && t < L.startSec + len;
        if (inRange) {
          elapsedSec = Math.max(0, t - L.startSec);
          live = true;
        } else if (L.partMode && nowMs - lastSeekRef.current > 900) {
          // Auto-loop the chosen part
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
        if (L.reelsTemplate !== 'poster-3d') {
          renderReelsVideoFrame(
            canvas,
            { ...L.buildReelsConfig(), analyserNode: live ? pb?.getAnalyserNode() ?? null : null },
            elapsedSec * 1000
          );
        } else if (live || L.videoReady) {
          renderStudioPosterToCanvas(canvas, L.buildRenderConfig(false), elapsedSec * 1000);
        }
      }
      rafId = window.requestAnimationFrame(loop);
    };
    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, [open, recordingVideo]);

  // Static poster frame when idle
  useEffect(() => {
    if (!open || !canvasRef.current || recordingVideo) return;
    if (reelsTemplate === 'poster-3d' && !videoReady) {
      renderStudioPosterToCanvas(canvasRef.current, buildRenderConfig(false), 0);
    }
  }, [buildRenderConfig, open, recordingVideo, reelsTemplate, videoReady]);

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
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          setPhotoImg(img);
          setRefineStrokes([]);
          setDepthCutout(true);
          if (selectedStudioTracks.length >= 2 && layoutPreset === 'hero-center') {
            applyLayoutPreset('four-corners-3d', aspect, selectedStudioTracks.length);
          }
          setStatusMessage('Foto dimuat lokal. Depth 3D aktif — geser kartu langsung di layar!');
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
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

  const toggleTrackSelection = (id: string) => {
    triggerHaptic(5);
    setSelectedTrackIds((prev) => {
      let next: string[];
      if (prev.includes(id)) {
        if (prev.length <= 1) return prev;
        next = prev.filter((x) => x !== id);
      } else {
        if (prev.length >= 5) return prev;
        next = [...prev, id];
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

  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    triggerHaptic(8);
    if (reelsTemplate !== 'poster-3d') {
      renderReelsVideoFrame(canvas, buildReelsConfig(), 4200);
    } else {
      renderStudioPosterToCanvas(canvas, buildRenderConfig(true), 0);
    }
    const link = document.createElement('a');
    link.download = `takt-studio-${videoAspect.replace(':', 'x')}-${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    if (reelsTemplate === 'poster-3d') {
      renderStudioPosterToCanvas(canvas, buildRenderConfig(false), 0);
    }
    setStatusMessage('Poster PNG HD berhasil disimpan.');
  };

  const handleSharePoster = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    triggerHaptic(8);
    renderStudioPosterToCanvas(canvas, buildRenderConfig(true), 0);
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      renderStudioPosterToCanvas(canvas, buildRenderConfig(false), 0);
      if (!blob) return;
      const file = new File([blob], `takt-story-${Date.now()}.png`, { type: 'image/png' });
      const nav = navigator as Navigator & {
        canShare?: (data: { files?: File[] }) => boolean;
      };
      if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [file] }))) {
        await nav.share({
          title: `${trackTitle} — ${artist}`,
          text: `LISTEN ON TAKT · ${trackTitle}`,
          files: [file],
        });
        setStatusMessage('Berhasil dibagikan ke Story / Status!');
      } else {
        handleExportPng();
      }
    } catch {
      handleExportPng();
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

  const handleExportVideoStory = async () => {
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
      setStatusMessage('Perangkat tidak mendukung rekam video; gunakan Simpan PNG HD.');
      return;
    }

    const lenSec = clipLength;
    const VIDEO_DURATION_MS = lenSec * 1000;
    const pb = playback;
    const wasPlaying = Boolean(pb?.isPlaying);
    setRecordingVideo(true);
    setRecordingSeconds(lenSec);
    setExportProgress(0);
    setBrushMode('off');
    setPartMode(false);
    setStatusMessage(`Menyiapkan ekspor ${lenSec} detik (${formatClipTime(startSec)} – ${formatClipTime(endSec)})...`);

    let audioStarted = false;
    try {
      // Enforce full HD 1080p canvas resolution before capturing stream
      const dims = getStudioDimensions(aspect);
      canvas.width = dims.width;
      canvas.height = dims.height;

      // Start the song exactly at startSec
      if (pb) {
        pb.seekTo(startSec);
        if (!pb.isPlaying) {
          await pb.togglePlayPause();
          audioStarted = true;
        }
        await new Promise((r) => window.setTimeout(r, 450));
      }

      const videoStream = canvas.captureStream(60);
      const audioStream = pb?.getAudioCaptureStream() ?? null;
      const audioTracks = audioStream ? audioStream.getAudioTracks() : [];
      const stream =
        audioTracks.length > 0
          ? new MediaStream([...videoStream.getVideoTracks(), ...audioTracks])
          : videoStream;
      const hasAudio = audioTracks.length > 0;

      const codecPriority = hasAudio
        ? [
            'video/mp4;codecs=avc1.640028,mp4a.40.2',
            'video/mp4;codecs=avc1,mp4a.40.2',
            'video/webm;codecs=vp9,opus',
            'video/webm;codecs=vp8,opus',
            'video/webm',
          ]
        : [
            'video/mp4;codecs=avc1.640028',
            'video/mp4;codecs=avc1',
            'video/webm;codecs=vp9',
            'video/webm;codecs=vp8',
            'video/webm',
          ];
      const mimeType = codecPriority.find((t) => MediaRecorder.isTypeSupported(t)) || 'video/webm';
      const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(stream, {
          mimeType,
          videoBitsPerSecond: 14_000_000,
          ...(hasAudio ? { audioBitsPerSecond: 192_000 } : {}),
        });
      } catch {
        recorder = new MediaRecorder(stream, { mimeType });
      }
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const fileName = `takt-story-${lenSec}s-1080p60-${Date.now()}.${ext}`;
      const done = new Promise<void>((resolve) => {
        recorder.onstop = () => {
          void (async () => {
            const blob = new Blob(chunks, { type: mimeType });
            const file = new File([blob], fileName, { type: mimeType });
            const nav = navigator as Navigator & { canShare?: (data: { files?: File[] }) => boolean };
            let shared = false;
            if (typeof nav.share === 'function' && nav.canShare?.({ files: [file] })) {
              try {
                await nav.share({
                  title: `${trackTitle} — ${artist}`,
                  text: `LISTEN ON TAKT · ${trackTitle}`,
                  files: [file],
                });
                shared = true;
              } catch {
                shared = false;
              }
            }
            if (!shared) {
              const url = URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.download = fileName;
              link.href = url;
              link.click();
              window.setTimeout(() => URL.revokeObjectURL(url), 4000);
            }
            resolve();
          })();
        };
      });

      const reelsExportConfig = {
        ...buildReelsConfig(),
        analyserNode: hasAudio ? pb?.getAnalyserNode() ?? null : null,
      };
      const exportConfig = buildRenderConfig(true);
      setStatusMessage(
        hasAudio
          ? `Merekam Full HD 1080p 60FPS + audio · ${lenSec} detik...`
          : `Merekam Full HD 1080p 60FPS (video saja — audio sumber ini tidak bisa ditangkap) · ${lenSec} detik...`
      );

      recorder.start(250);
      const startMs = performance.now();

      const animateFrame = () => {
        const wall = performance.now() - startMs;
        // Prefer the audio clock so lyrics stay locked to the song
        let elapsed = wall;
        if (pb && hasAudio) {
          const t = pb.getPlaybackTime();
          if (t >= startSec - 0.2 && t <= endSec + 0.5) elapsed = Math.max(0, (t - startSec) * 1000);
        }
        const pct = Math.min(100, Math.round((wall / VIDEO_DURATION_MS) * 100));
        setExportProgress(pct);
        setRecordingSeconds(Math.max(0, Math.ceil((VIDEO_DURATION_MS - wall) / 1000)));
        if (wall >= VIDEO_DURATION_MS) {
          recorder.stop();
          return;
        }
        if (reelsTemplate !== 'poster-3d') {
          renderReelsVideoFrame(canvas, reelsExportConfig, elapsed);
        } else {
          renderStudioPosterToCanvas(canvas, exportConfig, elapsed);
        }
        window.requestAnimationFrame(animateFrame);
      };
      window.requestAnimationFrame(animateFrame);
      await done;
      setExportProgress(100);
      setStatusMessage(
        `Video Full HD 1080p 60FPS (${ext.toUpperCase()}${hasAudio ? ' + audio' : ''}) siap dibagikan!`
      );
    } catch {
      setStatusMessage('Gagal merekam video di perangkat ini.');
    } finally {
      if (pb && audioStarted && !wasPlaying) {
        try {
          await pb.togglePlayPause();
        } catch {
          /* ignore */
        }
      }
      setRecordingVideo(false);
      setRecordingSeconds(0);
      window.setTimeout(() => setExportProgress(0), 2500);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="TAKT Studio Pro Max"
      className="fixed inset-0 z-[92] bg-[#090909] text-[#FFFFFF] flex flex-col pt-safe pb-safe overflow-hidden select-none"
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

      {/* THIN TOP BAR */}
      <header className="h-12 px-3 sm:px-5 flex items-center justify-between gap-2 shrink-0 border-b border-white/[0.08] bg-[#090909]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup TAKT Studio"
            className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center text-[#FFFFFF] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
          <span className="text-xs font-extrabold tracking-[0.18em] uppercase text-white/90">
            TAKT STUDIO
          </span>
        </div>

        {/* Aspect Ratio Toggle (9:16 · 1:1 · 16:9) */}
        <div className="flex items-center rounded-full bg-white/[0.07] p-0.5 border border-white/[0.08]">
          {(['9:16', '1:1', '16:9'] as StudioVideoAspect[]).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => {
                triggerHaptic(4);
                setVideoAspect(r);
                if (r === '9:16' || r === '1:1') {
                  setAspect(r);
                  applyLayoutPreset(layoutPreset, r);
                } else if (reelsTemplate === 'poster-3d') {
                  setReelsTemplate('lockscreen-lyrics');
                }
              }}
              className={`h-7 px-2.5 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
                videoAspect === r ? 'bg-[#FFFFFF] text-[#090909]' : 'text-white/65 hover:text-[#FFFFFF]'
              }`}
            >
              {r}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            triggerHaptic(6);
            setDockTab('export');
          }}
          className="h-8 px-3.5 rounded-full bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#090909] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Ekspor</span>
        </button>
      </header>

      {/* CENTER INTERACTIVE PREVIEW STAGE (~65%) */}
      <div className="relative flex-1 min-h-0 flex items-center justify-center p-3 sm:p-5 bg-[#090909] overflow-hidden">
        {/* Brush Mode Floating Pill */}
        {brushMode !== 'off' && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#141414]/95 border border-white/25 text-[11px] font-semibold">
            <span>{brushMode === 'add' ? 'Kuas: Tambah Subjek' : 'Kuas: Hapus Area'}</span>
            <button
              type="button"
              onClick={() => setBrushMode('off')}
              className="px-2 py-0.5 rounded-full bg-[#FFFFFF] text-[#090909] font-bold cursor-pointer"
            >
              Selesai
            </button>
          </div>
        )}

        <canvas
          ref={canvasRef}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
          className={`max-h-full max-w-full w-auto h-auto rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.9)] border border-white/[0.12] touch-none ${
            brushMode !== 'off' ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
          }`}
        />
      </div>

      {/* CLEAN BOTTOM DOCK (~35%): 5 ICON TABS */}
      <div className="shrink-0 max-h-[46vh] bg-[#111111] border-t border-white/[0.10] rounded-t-[24px] flex flex-col">
        {/* AUDIO CLIP TRIMMER — "Ambil Part Enak / Reff" (always visible on every template) */}
        <div className="px-3.5 pt-2.5 pb-2 border-b border-white/[0.07] shrink-0 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-mono text-[12px] font-extrabold text-[#FFFFFF] shrink-0">
                {formatClipTime(startSec)} – {formatClipTime(endSec)}
              </span>
              <span className="text-[10px] text-white/45 truncate">Pilih part enak / reff</span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {([15, 30] as const).map((len) => (
                <button
                  key={len}
                  type="button"
                  onClick={() => {
                    triggerHaptic(4);
                    setClipLength(len);
                  }}
                  className={`h-6 px-2 rounded-full text-[10.5px] font-bold border cursor-pointer ${
                    clipLength === len
                      ? 'bg-[#FFFFFF] text-[#090909] border-[#FFFFFF]'
                      : 'bg-[#090909] text-white/70 border-white/[0.12]'
                  }`}
                >
                  {len}d
                </button>
              ))}
              <button
                type="button"
                onClick={() => void handlePlayPart()}
                disabled={recordingVideo}
                className="h-6 px-2.5 rounded-full bg-[#FFFFFF] text-[#090909] text-[10.5px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                {partMode && playback?.isPlaying ? (
                  <Pause className="w-3 h-3" />
                ) : (
                  <Play className="w-3 h-3" />
                )}
                <span>{partMode && playback?.isPlaying ? 'Jeda' : 'Putar Part Ini'}</span>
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
            className="relative h-11 rounded-lg bg-[#090909] border border-white/[0.10] overflow-hidden touch-none cursor-ew-resize"
          >
            <div className="absolute inset-0 flex items-center gap-[1.5px] px-1">
              {waveform.map((v, i) => {
                const barSec = (i / waveform.length) * songDuration;
                const inside = barSec >= startSec - 0.5 && barSec < endSec;
                return (
                  <div
                    key={i}
                    style={{ height: `${Math.round(v * 100)}%` }}
                    className={`flex-1 rounded-full ${inside ? 'bg-[#FFFFFF]' : 'bg-white/25'}`}
                  />
                );
              })}
            </div>
            <div
              className="absolute top-0 bottom-0 border-x-2 border-[#FFFFFF] bg-white/[0.10] pointer-events-none"
              style={{
                left: `${(startSec / songDuration) * 100}%`,
                width: `${((endSec - startSec) / songDuration) * 100}%`,
              }}
            />
            <div
              ref={playheadRef}
              className="absolute top-0 bottom-0 w-[2px] bg-[#F472B6] pointer-events-none opacity-0"
            />
          </div>

          <p className="text-[10.5px] text-white/65 truncate">
            <span className="font-mono text-white/40 mr-1.5">♪ {formatClipTime(startSec)}</span>
            {previewLyric ||
              (syncedLyrics && syncedLyrics.length > 0
                ? '…'
                : 'Lirik tersinkron belum tersedia untuk lagu ini')}
          </p>
        </div>

        {/* 5-Tab Navigation Bar */}
        <div className="grid grid-cols-5 gap-1 px-2.5 pt-2 pb-1.5 border-b border-white/[0.07] shrink-0">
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
                className={`h-9 rounded-full text-[11px] font-bold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#FFFFFF] text-[#090909]'
                    : 'text-white/60 hover:text-[#FFFFFF] hover:bg-white/[0.06]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>

        {/* Dock Body */}
        <div className="overflow-y-auto min-h-0 px-4 py-3 space-y-3">
          {/* TAB 1: REELS STUDIO TEMPLATES + MEDIA & 6 ANALOG FILM LUTS */}
          {dockTab === 'media' && (
            <div className="max-w-2xl mx-auto space-y-3">
              {/* 4 Viral Reels / Poster Templates */}
              <div className="grid grid-cols-4 gap-1.5">
                {REELS_TEMPLATES.map((tpl) => {
                  const active = reelsTemplate === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic(5);
                        setReelsTemplate(tpl.id);
                      }}
                      className={`rounded-xl px-2 py-1.5 border text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#FFFFFF] text-[#090909] border-[#FFFFFF]'
                          : 'bg-[#090909] text-white/80 border-white/[0.10] hover:border-white/30'
                      }`}
                    >
                      <p className="text-[11px] font-extrabold truncate">{tpl.label}</p>
                      <p
                        className={`text-[9.5px] truncate ${
                          active ? 'text-[#090909]/70' : 'text-white/45'
                        }`}
                      >
                        {tpl.subtitle}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Viral Reels Template-Specific Controls */}
              {reelsTemplate === 'lockscreen-lyrics' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 rounded-xl bg-[#090909] border border-white/[0.10]">
                  <input
                    type="text"
                    value={customNotifs[0]?.sender || ''}
                    onChange={(e) =>
                      setCustomNotifs((prev) =>
                        prev.map((n, i) => (i === 0 ? { ...n, sender: e.target.value } : n))
                      )
                    }
                    placeholder="Pengirim notifikasi..."
                    className="h-8 rounded-lg bg-[#141414] border border-white/[0.12] px-2.5 text-xs text-[#FFFFFF]"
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
                    className="h-8 rounded-lg bg-[#141414] border border-white/[0.12] px-2.5 text-xs text-[#FFFFFF]"
                  />
                </div>
              )}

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
                          ? 'bg-[#FFFFFF] text-[#090909] border-[#FFFFFF]'
                          : 'bg-[#090909] text-white/70 border-white/[0.12]'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              )}

              {reelsTemplate === 'multi-scene-reels' && (
                <div className="space-y-2 p-2.5 rounded-xl bg-[#090909] border border-white/[0.10]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="h-7 px-3 rounded-full bg-[#FFFFFF] text-[#090909] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer">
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
                              ? 'bg-[#FFFFFF] text-[#090909] border-[#FFFFFF]'
                              : 'bg-[#141414] text-white/70 border-white/[0.10]'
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
                            ? 'bg-white/20 text-[#FFFFFF] border-[#FFFFFF]'
                            : 'bg-[#141414] text-white/60 border-white/[0.10]'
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
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10.5px] font-semibold text-white/65">
                      Beat-Sync Jedag-Jedug ({trackBpm} BPM)
                    </span>
                    <span className="font-mono text-[10.5px] text-[#FFFFFF]">{beatIntensity}%</span>
                  </div>
                  <div className="flex gap-1 overflow-x-auto no-scrollbar">
                    {BEAT_SYNC_EFFECTS.map((fx) => (
                      <button
                        key={fx.id}
                        type="button"
                        onClick={() => setBeatEffect(fx.id)}
                        className={`shrink-0 h-7 px-2.5 rounded-full text-[10.5px] font-bold border cursor-pointer ${
                          beatEffect === fx.id
                            ? 'bg-[#FFFFFF] text-[#090909] border-[#FFFFFF]'
                            : 'bg-[#090909] text-white/70 border-white/[0.12]'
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
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <label className="h-8 px-3.5 rounded-full bg-[#FFFFFF] text-[#090909] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer">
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
                          ? 'border-[#FFFFFF] bg-white/[0.12]'
                          : 'border-white/[0.10] bg-[#090909]'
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
                    <span className="font-mono text-[#FFFFFF]">{bgBlur}%</span>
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
                    <span className="font-mono text-[#FFFFFF]">{vignette}%</span>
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
                    <span className="font-mono text-[#FFFFFF]">{filmGrain}%</span>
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
            </div>
          )}

          {/* TAB 2: LAGU (1–5 VISUAL PICKER + KUTIPAN LIRIK) */}
          {dockTab === 'tracks' && (
            <div className="max-w-2xl mx-auto space-y-2.5">
              <div className="flex items-center justify-between text-[11px] text-white/60">
                <span>Pilih 1–5 Lagu ({selectedTrackIds.length}/5)</span>
                <span className="font-mono text-white/80">Tap untuk pilih</span>
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                {trackPool.map((tr) => {
                  const picked = selectedTrackIds.includes(tr.id);
                  return (
                    <button
                      key={tr.id}
                      type="button"
                      onClick={() => toggleTrackSelection(tr.id)}
                      className={`shrink-0 w-44 rounded-xl p-2 flex items-center gap-2 text-left border transition-colors cursor-pointer ${
                        picked
                          ? 'bg-white/[0.14] border-[#FFFFFF]'
                          : 'bg-[#090909] border-white/[0.10]'
                      }`}
                    >
                      <TrackArtwork
                        track={tr}
                        extraDataSaver={false}
                        className="w-9 h-9 rounded-lg shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-bold text-[#FFFFFF] truncate">{tr.title}</p>
                        <p className="text-[10px] text-white/55 truncate">
                          {tr.artist} · {formatDuration(tr.duration)}
                        </p>
                      </div>
                      {picked && <Check className="w-3.5 h-3.5 text-[#FFFFFF] shrink-0" />}
                    </button>
                  );
                })}
              </div>

              <textarea
                rows={2}
                value={lyricsText}
                onChange={(e) => setLyricsText(e.target.value)}
                placeholder="Kutipan lirik Editorial (aktif saat Lirik Editorial dicentang)..."
                className="w-full rounded-xl bg-[#090909] border border-white/[0.12] px-3 py-2 text-xs text-[#FFFFFF] placeholder:text-white/35 focus:outline-none focus:border-[#FFFFFF]"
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
                          ? 'bg-[#FFFFFF] text-[#090909] border-[#FFFFFF]'
                          : 'bg-[#090909] text-white/75 border-white/[0.10] hover:border-white/30'
                      }`}
                    >
                      {fmt.shortLabel}
                    </button>
                  );
                })}
              </div>

              {/* 5 One-Click Layout Presets + Acak Komposisi Keren */}
              <div className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                <button
                  type="button"
                  onClick={handleRandomizeComposition}
                  className="shrink-0 h-8 px-3 rounded-full bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#090909] text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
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
                          ? 'bg-white/[0.16] text-[#FFFFFF] border-[#FFFFFF]'
                          : 'bg-[#090909] text-white/65 border-white/[0.10]'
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
                      <span className="font-mono text-[#FFFFFF]">{activeTransform.tiltDeg}°</span>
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
                      <span className="font-mono text-[#FFFFFF]">{activeTransform.scale.toFixed(2)}x</span>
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
                    <span className="font-mono text-[#FFFFFF]">{cutoutSensitivity}%</span>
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
                    <span className="font-mono text-[#FFFFFF]">{cutoutFeather}%</span>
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

              {/* Refine Mask Brush Controls */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setBrushMode((m) => (m === 'add' ? 'off' : 'add'))}
                  className={`h-8 px-3 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5 border cursor-pointer ${
                    brushMode === 'add'
                      ? 'bg-[#FFFFFF] text-[#090909] border-[#FFFFFF]'
                      : 'bg-[#090909] text-white/80 border-white/[0.12]'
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
                      ? 'bg-[#FFFFFF] text-[#090909] border-[#FFFFFF]'
                      : 'bg-[#090909] text-white/80 border-white/[0.12]'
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
                  className="h-8 px-3 rounded-full text-[11px] font-semibold bg-white/[0.06] text-white/70 hover:text-[#FFFFFF] inline-flex items-center gap-1 cursor-pointer"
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
                    ['showListenTag', 'LISTEN ON TAKT'],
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
                          ? 'bg-[#FFFFFF] text-[#090909] border-[#FFFFFF]'
                          : 'bg-[#090909] text-white/65 border-white/[0.12]'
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
                      className="h-8 rounded-lg bg-[#090909] border border-white/[0.14] px-2.5 text-xs text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]"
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
                      className="h-8 rounded-lg bg-[#090909] border border-white/[0.14] px-2.5 text-xs text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]"
                    />
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 5: EKSPOR & BAGIKAN */}
          {dockTab === 'export' && (
            <div className="max-w-2xl mx-auto space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={handleExportPng}
                  className="h-10 rounded-full bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#090909] text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Simpan PNG HD</span>
                </button>
                <button
                  type="button"
                  disabled={recordingVideo}
                  onClick={() => void handleExportVideoStory()}
                  className="h-10 rounded-full bg-white/[0.10] hover:bg-white/[0.18] disabled:opacity-55 text-[#FFFFFF] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {recordingVideo ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#FFFFFF]" />
                  ) : (
                    <Film className="w-4 h-4 text-[#FFFFFF]" />
                  )}
                  <span>
                    {recordingVideo
                      ? `Merekam ${recordingSeconds}d · ${exportProgress}%`
                      : `Ekspor Video ${clipLength} dtk`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSharePoster()}
                  className="h-10 rounded-full bg-white/[0.10] hover:bg-white/[0.18] text-[#FFFFFF] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Share2 className="w-4 h-4 text-[#FFFFFF]" />
                  <span>Bagikan IG / TikTok / WA</span>
                </button>
              </div>
              {(recordingVideo || exportProgress > 0) && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[10.5px] text-white/65">
                    <span>{exportProgress >= 100 ? 'Selesai' : 'Mengekspor video + audio'}</span>
                    <span className="font-mono text-[#FFFFFF]">{exportProgress}%</span>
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
    </div>
  );
};
