import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  AlertTriangle,
  Camera,
  Download,
  FileText,
  FlipHorizontal2,
  Grid3X3,
  Mic,
  MicOff,
  Music2,
  RefreshCw,
  RotateCcw,
  ScanFace,
  ShieldCheck,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
  Zap,
  ZapOff,
} from 'lucide-react';
import type { AudioPlayerController } from '../hooks/useAudioPlayer';
import type { Track } from '../types/music';
import type { EnhancedLyricLine } from '../services/cam/lyricFilters';
import {
  getEffectiveTrackLyrics,
  saveAutoTrackLyrics,
  saveUserTrackLyrics,
} from '../services/lyrics/lyricsStore';
import { resolveLyrics } from '../services/lyrics/providers';
import {
  formatLyricOriginLabel,
  type LyricLine,
  type LyricOrigin,
} from '../services/lyrics/types';
import { formatOffsetLabel } from '../services/lyricsEngine';
import {
  buildExportFileName,
  loadExportAudioPreference,
  prepareStudioExportAudio,
  saveExportAudioPreference,
  type PreparedStudioAudio,
  type StudioAudioExportMode,
} from '../services/studioAudioSource';
import {
  CAM_COLOR_PRESETS,
  CamWebGLColorGrader,
  renderCamFrame,
  type CamColorPresetId,
} from '../services/cam/camCompositor';
import {
  CAM_ASPECT_RATIOS,
  camRecordReducer,
  classifyCameraError,
  computeLipSyncLyricClockMs,
  computeLipSyncMuxStartSec,
  computeLipSyncWallDurationSec,
  detectAudioOutputLatencyEstimate,
  evaluateCamPerformance,
  getCamAspectDimensions,
  inspectCameraCapabilities,
  LIP_SYNC_SPEEDS,
  LIVE_PHOTO_POST_MS,
  LivePhotoRingBuffer,
  openCameraWithLadder,
  stopMediaStream,
  type BluetoothLatencyEstimate,
  type CamAspectRatio,
  type CameraCapabilitiesInfo,
  type CameraFacingMode,
  type ClassifiedCameraError,
  type LipSyncSpeedRate,
} from '../services/cam/cameraCapture';
import { searchAllSources } from '../services/sources/registry';
import { BUILTIN_STUDIO_TRACKS } from '../audio/builtinCatalog';
import {
  getOnDeviceFaceTrackerStatus,
  LocalFaceTracker,
} from '../services/cam/faceTracker';
import {
  AR_LYRIC_PLACEMENTS,
  getFilterAvailability,
  LYRIC_FILTERS,
  selectActiveLyricInput,
  type ArLyricPlacementMode,
  type FaceAnchorPoint,
  type LyricFilterId,
  type LyricFontStyle,
} from '../services/cam/lyricFilters';
import { triggerHaptic } from '../utils/appPreferences';
import {
  StudioLyricsEditorModal,
  type StudioLyricsEditorMode,
} from './StudioLyricsEditorModal';
import {
  disposeKlyxCamSession,
  loadCalibratedBluetoothLatencyMs,
  saveCalibratedBluetoothLatencyMs,
} from '../features/v9/cam/klyxCamProEngine';
import {
  applyCameraExposure,
  applyCameraTorch,
  CAM_NATURAL_FILM_FILTERS,
  captureCamPhotoWithLyricBlob,
  computeMicVuLevel,
  stopAllCameraTracks,
  type CamMultiClipSegment,
  type CamNaturalFilmFilter,
  type CamProCaptureMode,
} from '../services/cam/camProControls';
import { ObjectUrlRegistry, shareStudioExportBlob } from '../services/studio/webCodecsPipeline';
import { CamControlsBar } from './cam/CamControlsBar';
import { CamFilterPicker } from './cam/CamFilterPicker';
import { CamRecordingPreview } from './cam/CamRecordingPreview';

interface KlyxCamModalProps {
  open: boolean;
  onClose: () => void;
  player: AudioPlayerController;
  fallbackTrack?: Track | null;
}

const CLIP_DURATIONS = [15, 30, 60] as const;

function pickSupportedRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return 'video/webm';
  }
  const candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return 'video/webm';
}

function toEnhancedLines(lines: readonly LyricLine[]): EnhancedLyricLine[] {
  return lines.map((l) => ({
    time: l.time,
    text: l.text,
    words: l.words?.map((w) => ({
      time: w.startSec,
      endTime: w.endSec,
      text: w.word,
    })),
  }));
}

export const KlyxCamModal: React.FC<KlyxCamModalProps> = ({
  open,
  onClose,
  player,
  fallbackTrack = null,
}) => {
  const [selectedCamTrack, setSelectedCamTrack] = useState<Track | null>(null);
  const activeTrack = selectedCamTrack || player.currentTrack || fallbackTrack;
  const [recordState, dispatchRecord] = useReducer(camRecordReducer, 'idle');

  // Aspect ratio, integrated song picker, Hand Pose trigger & Viral iPhone Auto-Filter
  const [aspectRatio, setAspectRatio] = useState<CamAspectRatio>('9:16');
  const [songPickerOpen, setSongPickerOpen] = useState(false);
  const [songSearchQuery, setSongSearchQuery] = useState('');
  const [songSearchResults, setSongSearchResults] = useState<Track[]>([]);
  const [songSearching, setSongSearching] = useState(false);
  const [viralIphoneFilter, setViralIphoneFilter] = useState(false);
  const [poseLineOffset, setPoseLineOffset] = useState(0);
  const [poseFeedback, setPoseFeedback] = useState<string | null>(null);
  const poseBurstRef = useRef<{ kind: 'palm' | 'point'; triggeredAt: number } | null>(null);

  // Camera state (1080p HD with 60fps / 30fps toggle)
  const [facingMode, setFacingMode] = useState<CameraFacingMode>('user');
  const [prefer60Fps, setPrefer60Fps] = useState<boolean>(false);
  const [qualityLabel, setQualityLabel] = useState<string>('Menyiapkan kamera...');
  const [capabilities, setCapabilities] = useState<CameraCapabilitiesInfo>({
    torchSupported: false,
    focusSupported: false,
    zoomRange: null,
  });
  const [torchOn, setTorchOn] = useState(false);
  const [cameraError, setCameraError] = useState<ClassifiedCameraError | null>(null);
  const [showGrid, setShowGrid] = useState(false);
  const [mirrorExport, setMirrorExport] = useState(false); // default OFF (K25)

  // Capture mode: Video, Lip-Sync Studio (0.5x / 1x / 1.5x + Bluetooth latency), or HD Live Photo (1.5s + 1.5s)
  const [captureMode, setCaptureMode] = useState<'video' | 'lipsync' | 'livephoto'>('video');
  const [lipSyncSpeed, setLipSyncSpeed] = useState<LipSyncSpeedRate>(1);
  const [btLatencyInfo, setBtLatencyInfo] = useState<BluetoothLatencyEstimate>({
    latencyMs: 35,
    source: 'default',
    isLikelyBluetooth: false,
    label: 'Speaker / Kabel (~35 ms)',
  });
  const [btLatencyMs, setBtLatencyMs] = useState<number>(() =>
    loadCalibratedBluetoothLatencyMs(35)
  );
  useEffect(() => {
    saveCalibratedBluetoothLatencyMs(btLatencyMs);
  }, [btLatencyMs]);
  const [livePhotoCapturing, setLivePhotoCapturing] = useState<boolean>(false);
  const [livePhotoPreview, setLivePhotoPreview] = useState<{
    stillDataUrl: string;
    videoUrl: string;
    videoMime: string;
    preDurationMs: number;
    postDurationMs: number;
  } | null>(null);
  const [arPlacementMode, setArPlacementMode] = useState<ArLyricPlacementMode>('static');

  // Audio & clip settings
  const [clipSec, setClipSec] = useState<(typeof CLIP_DURATIONS)[number]>(15);
  const [exportAudioMode, setExportAudioMode] = useState<StudioAudioExportMode>(
    loadExportAudioPreference
  );
  const [includeMic, setIncludeMic] = useState(false); // default OFF (K28)
  const [countdownVal, setCountdownVal] = useState<number>(0);
  const [timerSeconds, setTimerSeconds] = useState<0 | 3 | 5 | 10>(3);
  const [photoFlash, setPhotoFlash] = useState(false);
  const [recordedSec, setRecordedSec] = useState<number>(0);
  const [recordedBlobUrl, setRecordedBlobUrl] = useState<string | null>(null);
  const [recordedMime, setRecordedMime] = useState<string>('video/webm');
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [perfWarning, setPerfWarning] = useState<string | null>(null);

  // Strategy C explicit audio failure dialog (NEVER silent fallback!)
  const [audioFailureModal, setAudioFailureModal] = useState<{
    message: string;
    details: string;
  } | null>(null);

  // Lyrics + 12 Filters + Face Tracking
  const [lyricLines, setLyricLines] = useState<LyricLine[]>([]);
  const [lyricOrigin, setLyricOrigin] = useState<LyricOrigin | null>(null);
  const [lyricUserEdited, setLyricUserEdited] = useState(false);
  const [lyricHasAutoSource, setLyricHasAutoSource] = useState(false);
  const [lyricLoading, setLyricLoading] = useState(false);
  const [lyricEditorOpen, setLyricEditorOpen] = useState(false);
  const [lyricEditorMode, setLyricEditorMode] = useState<StudioLyricsEditorMode>('paste');

  const [activeFilter, setActiveFilter] = useState<LyricFilterId>('melayang');
  const [colorPreset, setColorPreset] = useState<CamColorPresetId>('natural');
  const [activeFilmFilterId, setActiveFilmFilterId] = useState<string>(
    CAM_NATURAL_FILM_FILTERS[0].id
  );
  const [proMode, setProMode] = useState<CamProCaptureMode>('video');
  const [exposureEv, setExposureEv] = useState<number>(0);
  const [micVuLevel, setMicVuLevel] = useState<number>(0);
  const [capturedPhoto, setCapturedPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [multiClipSegments, setMultiClipSegments] = useState<CamMultiClipSegment[]>([]);
  const camUrlRegistryRef = useRef<ObjectUrlRegistry | null>(null);
  if (!camUrlRegistryRef.current) {
    camUrlRegistryRef.current = new ObjectUrlRegistry();
  }
  const [fontStyle, setFontStyle] = useState<LyricFontStyle>('grotesque');
  const [sizeScale, setSizeScale] = useState<number>(1);
  const [faceTrackingEnabled, setFaceTrackingEnabled] = useState<boolean>(false);
  const [faceAnchor, setFaceAnchor] = useState<FaceAnchorPoint | null>(null);
  const faceTrackerStatus = useMemo(() => getOnDeviceFaceTrackerStatus(), []);

  // Refs for real-time compositor, recorder, and cleanup
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const preparedAudioRef = useRef<PreparedStudioAudio | null>(null);
  const mixCtxRef = useRef<AudioContext | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const rafRef = useRef<number | null>(null);
  const recordStartPerfRef = useRef<number>(0);
  const recordAbortRef = useRef<AbortController | null>(null);
  const countdownTimerRef = useRef<number | null>(null);
  const faceTrackerRef = useRef<LocalFaceTracker | null>(null);
  const faceAnchorRef = useRef<FaceAnchorPoint | null>(null);
  faceAnchorRef.current = faceAnchor;
  const webglGraderRef = useRef<CamWebGLColorGrader | null>(null);
  const livePhotoBufferRef = useRef<LivePhotoRingBuffer | null>(null);
  const livePhotoRecorderRef = useRef<MediaRecorder | null>(null);
  const livePhotoStreamRef = useRef<MediaStream | null>(null);
  const livePhotoPostTimerRef = useRef<number | null>(null);
  const transientTimersRef = useRef<Set<number>>(new Set());

  const scheduleTransientTimer = useCallback((fn: () => void, delayMs: number) => {
    const id = window.setTimeout(() => {
      transientTimersRef.current.delete(id);
      fn();
    }, delayMs);
    transientTimersRef.current.add(id);
    return id;
  }, []);

  const clearAllTransientTimers = useCallback(() => {
    for (const id of transientTimersRef.current) {
      window.clearTimeout(id);
    }
    transientTimersRef.current.clear();
  }, []);

  const enhancedLines = useMemo(() => toEnhancedLines(lyricLines), [lyricLines]);
  const filterAvailability = useMemo(
    () => getFilterAvailability(activeFilter, faceAnchor, faceTrackingEnabled),
    [activeFilter, faceAnchor, faceTrackingEnabled]
  );

  const triggerHandPose = useCallback((kind: 'palm' | 'point') => {
    triggerHaptic(10);
    poseBurstRef.current = { kind, triggeredAt: performance.now() };
    if (kind === 'palm') {
      setViralIphoneFilter(true);
      setPoseFeedback('Pose Buka Tangan: Lirik burst + Filter iPhone Viral aktif');
    } else {
      setPoseLineOffset((v) => v + 1);
      setPoseFeedback('Pose Menunjuk: Lanjut baris lirik berikutnya');
    }
    scheduleTransientTimer(() => setPoseFeedback(null), 2200);
  }, [scheduleTransientTimer]);

  const handleCamSongSearch = useCallback(async (q: string) => {
    setSongSearchQuery(q);
    const trimmed = q.trim();
    if (trimmed.length < 2) {
      setSongSearchResults([]);
      return;
    }
    setSongSearching(true);
    try {
      const res = await searchAllSources(trimmed, { limit: 8, expandUnofficial: false });
      setSongSearchResults(res.tracks.length > 0 ? res.tracks : BUILTIN_STUDIO_TRACKS.slice(0, 6));
    } catch {
      setSongSearchResults(BUILTIN_STUDIO_TRACKS.slice(0, 6));
    } finally {
      setSongSearching(false);
    }
  }, []);

  const stopRecording = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (preparedAudioRef.current) {
      preparedAudioRef.current.dispose();
      preparedAudioRef.current = null;
    }
    if (mixCtxRef.current && mixCtxRef.current.state !== 'closed') {
      void mixCtxRef.current.close().catch(() => {});
      mixCtxRef.current = null;
    }
    stopMediaStream(micStreamRef.current);
    micStreamRef.current = null;
    dispatchRecord({ type: 'STOP_RECORD' });
  }, []);

  // Persist audio export preference
  const handleToggleExportAudioMode = (mode: StudioAudioExportMode) => {
    setExportAudioMode(mode);
    saveExportAudioPreference(mode);
  };

  // Load lyrics via v5.1 pipeline when track changes
  useEffect(() => {
    if (!open || !activeTrack) return;
    let cancelled = false;
    setLyricLoading(true);
    void (async () => {
      try {
        const stored = await getEffectiveTrackLyrics(activeTrack.id, activeTrack.duration);
        if (!cancelled && stored && stored.snapshot.lines.length > 0) {
          setLyricLines(stored.snapshot.lines);
          setLyricOrigin(stored.snapshot.origin);
          setLyricUserEdited(stored.isUserEdited);
          setLyricHasAutoSource(stored.hasAutoSource);
          setLyricLoading(false);
          return;
        }
        const { result } = await resolveLyrics({
          trackId: activeTrack.id,
          title: activeTrack.title,
          artist: activeTrack.artist,
          durationSec: activeTrack.duration,
        });
        if (cancelled) return;
        if (result && result.lines.length > 0) {
          await saveAutoTrackLyrics(activeTrack.id, activeTrack.duration, {
            lines: result.lines,
            plainText: result.plainText,
            syncedRaw: result.syncedRaw,
            origin: result.origin,
            originLabel: result.originLabel,
            confidence: result.confidence,
            isSynced: result.isSynced,
            isApproximate: result.isApproximate,
          });
          setLyricLines(result.lines);
          setLyricOrigin(result.origin);
          setLyricUserEdited(false);
          setLyricHasAutoSource(true);
        } else {
          setLyricLines([]);
          setLyricOrigin(null);
          setLyricUserEdited(false);
          setLyricHasAutoSource(false);
        }
      } catch {
        if (!cancelled) {
          setLyricLines([]);
          setLyricOrigin(null);
          setLyricHasAutoSource(false);
        }
      } finally {
        if (!cancelled) setLyricLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, activeTrack?.id, activeTrack?.title, activeTrack?.artist, activeTrack?.duration]);

  const cleanupRecordingResources = useCallback(() => {
    if (countdownTimerRef.current) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    if (recordAbortRef.current) {
      recordAbortRef.current.abort();
      recordAbortRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // Ignore already stopped
      }
    }
    recorderRef.current = null;
    if (preparedAudioRef.current) {
      preparedAudioRef.current.dispose();
      preparedAudioRef.current = null;
    }
    if (mixCtxRef.current && mixCtxRef.current.state !== 'closed') {
      void mixCtxRef.current.close().catch(() => {});
      mixCtxRef.current = null;
    }
    stopMediaStream(micStreamRef.current);
    micStreamRef.current = null;
  }, []);

  const stopLivePhotoRing = useCallback(() => {
    if (livePhotoPostTimerRef.current) {
      window.clearTimeout(livePhotoPostTimerRef.current);
      livePhotoPostTimerRef.current = null;
    }
    if (livePhotoRecorderRef.current && livePhotoRecorderRef.current.state !== 'inactive') {
      try {
        livePhotoRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    livePhotoRecorderRef.current = null;
    stopMediaStream(livePhotoStreamRef.current);
    livePhotoStreamRef.current = null;
    if (livePhotoBufferRef.current) {
      livePhotoBufferRef.current.dispose();
      livePhotoBufferRef.current = null;
    }
    setLivePhotoCapturing(false);
  }, []);

  const stopCamera = useCallback(() => {
    stopLivePhotoRing();
    cleanupRecordingResources();
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    stopMediaStream(streamRef.current);
    streamRef.current = null;
    if (faceTrackerRef.current) {
      faceTrackerRef.current.dispose();
      faceTrackerRef.current = null;
    }
    if (webglGraderRef.current) {
      webglGraderRef.current.dispose();
      webglGraderRef.current = null;
    }
    disposeKlyxCamSession({
      livePhotoRing: livePhotoBufferRef.current,
      canvas: canvasRef.current,
    });
    livePhotoBufferRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchOn(false);
  }, [cleanupRecordingResources, stopLivePhotoRing]);

  const startCamera = useCallback(
    async (targetFacing: CameraFacingMode, target60Fps = prefer60Fps) => {
      stopCamera();
      setCameraError(null);
      setQualityLabel('Membuka kamera 1080p HD...');
      dispatchRecord({ type: 'RESET' });

      const secure = typeof window === 'undefined' ? true : window.isSecureContext !== false;
      if (!secure) {
        setCameraError(classifyCameraError(new Error('Insecure context'), false));
        return;
      }

      try {
        // Request full 1080p HD first (falls back cleanly to 720p -> default)
        const result = await openCameraWithLadder(targetFacing, false, undefined, '1080p', target60Fps);
        streamRef.current = result.stream;
        setQualityLabel(result.qualityLabel);

        if (!webglGraderRef.current) {
          webglGraderRef.current = new CamWebGLColorGrader();
        }

        const videoTrack = result.stream.getVideoTracks()[0];
        setCapabilities(inspectCameraCapabilities(videoTrack));

        const videoEl = videoRef.current;
        if (videoEl) {
          videoEl.srcObject = result.stream;
          videoEl.muted = true;
          videoEl.playsInline = true;
          await videoEl.play().catch(() => {});
        }
        dispatchRecord({ type: 'CAMERA_READY' });
      } catch (err) {
        setCameraError(classifyCameraError(err, true));
        setQualityLabel('Kamera tidak aktif');
      }
    },
    [prefer60Fps, stopCamera]
  );

  // Detect Bluetooth / audio output latency automatically when modal opens
  useEffect(() => {
    if (!open) return;
    let active = true;
    void detectAudioOutputLatencyEstimate().then((est) => {
      if (!active) return;
      setBtLatencyInfo(est);
      setBtLatencyMs(est.latencyMs);
    });
    return () => {
      active = false;
    };
  }, [open]);

  // Open camera on modal open; stop tracks & WebGL textures immediately on close or visibilitychange (K24)
  useEffect(() => {
    if (!open) {
      stopCamera();
      if (recordedBlobUrl) {
        URL.revokeObjectURL(recordedBlobUrl);
        setRecordedBlobUrl(null);
      }
      if (livePhotoPreview?.videoUrl) {
        URL.revokeObjectURL(livePhotoPreview.videoUrl);
        setLivePhotoPreview(null);
      }
      camUrlRegistryRef.current?.revokeAll();
      setCapturedPhoto(null);
      setMultiClipSegments([]);
      setMicVuLevel(0);
      return;
    }
    void startCamera(facingMode, prefer60Fps);

    const onVisibility = () => {
      if (document.hidden) {
        stopAllCameraTracks(streamRef.current);
        stopAllCameraTracks(micStreamRef.current);
        stopCamera();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      clearAllTransientTimers();
      stopAllCameraTracks(streamRef.current);
      stopAllCameraTracks(micStreamRef.current);
      stopCamera();
      camUrlRegistryRef.current?.revokeAll();
    };
  }, [open, facingMode, prefer60Fps, startCamera, stopCamera, clearAllTransientTimers]);

  // Real-time Microphone VU meter when "Suara saya" mic toggle is enabled
  useEffect(() => {
    if (!open || !includeMic || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMicVuLevel(0);
      return;
    }
    let cancelled = false;
    let vuStream: MediaStream | null = null;
    let vuCtx: AudioContext | null = null;
    let vuSourceNode: MediaStreamAudioSourceNode | null = null;
    let vuAnalyserNode: AnalyserNode | null = null;
    let vuRaf = 0;

    void navigator.mediaDevices
      .getUserMedia({ audio: true, video: false })
      .then((stream) => {
        if (cancelled) {
          stopAllCameraTracks(stream);
          return;
        }
        vuStream = stream;
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        vuCtx = new AudioCtx();
        const analyser = vuCtx.createAnalyser();
        analyser.fftSize = 256;
        const src = vuCtx.createMediaStreamSource(stream);
        src.connect(analyser);
        vuSourceNode = src;
        vuAnalyserNode = analyser;
        const buf = new Uint8Array(analyser.fftSize);
        const tick = () => {
          if (cancelled) return;
          analyser.getByteTimeDomainData(buf);
          setMicVuLevel(computeMicVuLevel(buf));
          vuRaf = window.requestAnimationFrame(tick);
        };
        vuRaf = window.requestAnimationFrame(tick);
      })
      .catch(() => {
        if (!cancelled) setMicVuLevel(0);
      });

    return () => {
      cancelled = true;
      if (vuRaf) window.cancelAnimationFrame(vuRaf);
      try {
        vuSourceNode?.disconnect();
        vuAnalyserNode?.disconnect();
      } catch {
        // Ignore AudioNode disconnect errors
      }
      stopAllCameraTracks(vuStream);
      if (vuCtx) {
        void vuCtx.close().catch(() => {});
      }
      setMicVuLevel(0);
    };
  }, [includeMic, open]);

  // Maintain rolling 1.5s pre-shutter buffer while in HD Live Photo mode
  useEffect(() => {
    if (!open || captureMode !== 'livephoto' || recordState !== 'ready' || Boolean(livePhotoPreview)) {
      stopLivePhotoRing();
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
      return;
    }
    try {
      const mimeType = pickSupportedRecorderMime();
      const ring = new LivePhotoRingBuffer(mimeType, 1500, LIVE_PHOTO_POST_MS);
      livePhotoBufferRef.current = ring;
      const cStream = canvas.captureStream(30);
      const tracks: MediaStreamTrack[] = [...cStream.getVideoTracks()];
      const liveAudioStream = player.getAudioCaptureStream?.();
      if (liveAudioStream) {
        for (const t of liveAudioStream.getAudioTracks()) {
          tracks.push(t);
        }
      }
      const combined = new MediaStream(tracks);
      livePhotoStreamRef.current = cStream;
      const rec = new MediaRecorder(combined, {
        mimeType,
        videoBitsPerSecond: 6_000_000,
      });
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          ring.pushChunk(ev.data, performance.now());
        }
      };
      livePhotoRecorderRef.current = rec;
      rec.start(250);
    } catch {
      stopLivePhotoRing();
    }
    return () => {
      stopLivePhotoRing();
    };
  }, [open, captureMode, recordState, livePhotoPreview, player, stopLivePhotoRing]);

  // Unified preview + export compositor RAF loop (K25, K27, K31)
  useEffect(() => {
    if (!open) return;
    if (faceTrackingEnabled && !faceTrackerRef.current) {
      faceTrackerRef.current = new LocalFaceTracker();
    } else if (!faceTrackingEnabled && faceTrackerRef.current) {
      faceTrackerRef.current.dispose();
      faceTrackerRef.current = null;
      setFaceAnchor(null);
    }

    let frameCounter = 0;
    let fpsWindowStart = performance.now();
    let measuredFps = 30;
    const freqData = new Uint8Array(64);

    const drawLoop = (now: number) => {
      rafRef.current = requestAnimationFrame(drawLoop);
      const canvas = canvasRef.current;
      const video = videoRef.current;
      if (!canvas || !video || recordState === 'preview') return;

      frameCounter++;
      if (now - fpsWindowStart >= 1500) {
        measuredFps = Math.round((frameCounter * 1000) / Math.max(1, now - fpsWindowStart));
        frameCounter = 0;
        fpsWindowStart = now;
      }

      const elapsedRecSec =
        recordState === 'recording' ? (now - recordStartPerfRef.current) / 1000 : 0;
      const perf = evaluateCamPerformance(measuredFps, elapsedRecSec);
      if (perf.warningMessage !== perfWarning) {
        setPerfWarning(perf.warningMessage);
      }

      const targetDims = getCamAspectDimensions(aspectRatio, perf.level);
      if (canvas.width !== targetDims.width || canvas.height !== targetDims.height) {
        canvas.width = targetDims.width;
        canvas.height = targetDims.height;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Determine master clock tMs (Lip-Sync latency-compensated & speed-scaled when in Lip-Sync mode)
      let tMs = 0;
      const effectiveTargetDurationSec =
        captureMode === 'lipsync' ? computeLipSyncWallDurationSec(clipSec, lipSyncSpeed) : clipSec;
      if (recordState === 'recording') {
        const rawElapsedMs = preparedAudioRef.current
          ? preparedAudioRef.current.getElapsedMs()
          : Math.max(0, now - recordStartPerfRef.current);
        tMs =
          captureMode === 'lipsync'
            ? computeLipSyncLyricClockMs(rawElapsedMs, btLatencyMs, lipSyncSpeed)
            : rawElapsedMs;
        const wallSec = Math.max(0, (now - recordStartPerfRef.current) / 1000);
        setRecordedSec(wallSec);
        if (wallSec >= effectiveTargetDurationSec) {
          stopRecording();
          return;
        }
      } else {
        tMs = player.isPlaying
          ? Math.max(0, player.getPlaybackTime() * 1000 - (player.lyricOffsetMs || 0))
          : (now % 15000);
      }

      // Compute beat energy from active analyser
      let beatEnergy = 0;
      const analyser = preparedAudioRef.current?.analyser || player.getAnalyserNode();
      if (analyser) {
        try {
          analyser.getByteFrequencyData(freqData);
          let bassSum = 0;
          for (let i = 0; i < 8; i++) bassSum += freqData[i];
          beatEnergy = Math.min(1, bassSum / (8 * 255));
        } catch {
          beatEnergy = 0;
        }
      }

      // Mirror behavior (K25): preview mirrors front cam; recording mirrors ONLY if user toggled mirrorExport
      const shouldMirror =
        recordState === 'recording'
          ? facingMode === 'user' && mirrorExport
          : facingMode === 'user';

      if (faceTrackingEnabled && faceTrackerRef.current?.isSupported() && video.readyState >= 2) {
        void faceTrackerRef.current
          .detectFrame(video, canvas.width, canvas.height, shouldMirror, now, beatEnergy)
          .then((res) => {
            if (res.anchor) setFaceAnchor(res.anchor);
            else if (res.lost) setFaceAnchor(null);
          });
      }

      const baseLyricInput = selectActiveLyricInput(enhancedLines, tMs);
      const offsetIdx =
        poseLineOffset > 0 && enhancedLines.length > 0
          ? poseLineOffset % enhancedLines.length
          : -1;
      const lyricInput =
        offsetIdx >= 0
          ? {
              ...baseLyricInput,
              activeLine: enhancedLines[offsetIdx]?.text || baseLyricInput.activeLine,
              nextLine: enhancedLines[(offsetIdx + 1) % enhancedLines.length]?.text || baseLyricInput.nextLine,
            }
          : baseLyricInput;

      const burst = poseBurstRef.current;
      const poseBurst =
        burst && now - burst.triggeredAt < 750
          ? { kind: burst.kind, ageMs: now - burst.triggeredAt }
          : null;

      renderCamFrame(
        ctx,
        canvas.width,
        canvas.height,
        {
          videoSource: video.readyState >= 2 ? video : null,
          sourceWidth: video.videoWidth || 1920,
          sourceHeight: video.videoHeight || 1080,
          mirror: shouldMirror,
          colorPreset: viralIphoneFilter ? 'iphone-vivid-warm' : colorPreset,
          enableGrainAndVignette: perf.enableBloomAndGrain || viralIphoneFilter,
          showGridGuide: showGrid && recordState !== 'recording',
          lyricFilter: activeFilter,
          lyricInput,
          lyricSizeScale: sizeScale,
          lyricFontStyle: fontStyle,
          beatEnergy,
          faceAnchor: faceAnchorRef.current,
          arPlacementMode,
          webglGrader: webglGraderRef.current,
          particleMultiplier: perf.particleMultiplier,
          viralIphoneBanner: {
            active: viralIphoneFilter,
            title: activeTrack?.title || 'ReFourX Cam',
            artist: activeTrack?.artist || 'Viral iPhone Mode',
          },
          poseBurst,
        },
        tMs
      );
    };

    rafRef.current = requestAnimationFrame(drawLoop);
    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [
    open,
    recordState,
    facingMode,
    mirrorExport,
    colorPreset,
    showGrid,
    activeFilter,
    sizeScale,
    fontStyle,
    enhancedLines,
    faceTrackingEnabled,
    arPlacementMode,
    captureMode,
    lipSyncSpeed,
    btLatencyMs,
    clipSec,
    player,
    perfWarning,
    aspectRatio,
    viralIphoneFilter,
    poseLineOffset,
    activeTrack?.title,
    activeTrack?.artist,
    stopRecording,
  ]);

  const beginMediaRecording = useCallback(
    async (modeOverride?: StudioAudioExportMode) => {
      const effectiveMode = modeOverride ?? exportAudioMode;
      const canvas = canvasRef.current;
      if (!canvas) return;

      setStatusBanner(null);
      setAudioFailureModal(null);
      recordedChunksRef.current = [];
      if (recordedBlobUrl) {
        URL.revokeObjectURL(recordedBlobUrl);
        setRecordedBlobUrl(null);
      }

      const abort = new AbortController();
      recordAbortRef.current = abort;

      let preparedAudio: PreparedStudioAudio | null = null;
      if (effectiveMode === 'with-audio') {
        setStatusBanner(
          captureMode === 'lipsync'
            ? `Menyiapkan Lip-Sync ${lipSyncSpeed}x (kompensasi ${btLatencyMs}ms)...`
            : 'Menyiapkan audio lagu...'
        );
        const isWebPlatform = !Capacitor.isNativePlatform();
        const startSec =
          captureMode === 'lipsync'
            ? computeLipSyncMuxStartSec(Math.max(0, player.getPlaybackTime()), btLatencyMs, lipSyncSpeed)
            : Math.max(0, player.getPlaybackTime());
        const res = await prepareStudioExportAudio({
          startSec,
          lenSec: captureMode === 'lipsync' ? computeLipSyncWallDurationSec(clipSec, lipSyncSpeed) : clipSec,
          audioUrl: player.getActiveAudioUrl(),
          activeChannel: player.getActiveChannel(),
          videoId: activeTrack?.videoId || null,
          monitorAudio: true,
          preferWebStreamFallback: isWebPlatform,
          signal: abort.signal,
          getLiveCaptureStream: player.getAudioCaptureStream,
          getLiveAnalyserNode: player.getAnalyserNode,
          getLivePlaybackTime: player.getPlaybackTime,
          onStatus: (msg) => setStatusBanner(msg),
        });
        if (!res.ok) {
          setStatusBanner(null);
          dispatchRecord({ type: 'CANCEL_COUNTDOWN' });
          // Strategy C: NEVER silently fallback to muted video!
          setAudioFailureModal({ message: res.message, details: res.details });
          return;
        }
        if (res.strategy === 'web-fallback') {
          setStatusBanner('Menggunakan Audio Web aktif...');
        }
        preparedAudio = res;
        preparedAudioRef.current = res;
      }

      // Optional "Suara saya" microphone capture (default OFF, K28)
      let micStream: MediaStream | null = null;
      if (includeMic && navigator.mediaDevices?.getUserMedia) {
        try {
          micStream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
            video: false,
          });
          micStreamRef.current = micStream;
        } catch {
          setStatusBanner('Mikrofon tidak diizinkan — merekam tanpa suara mikrofon.');
        }
      }

      // Assemble final video + audio MediaStream (supports 60fps or 30fps HD capture)
      const canvasStream = canvas.captureStream(prefer60Fps ? 60 : 30);
      const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

      const songAudioTracks = preparedAudio?.stream.getAudioTracks() || [];
      const micAudioTracks = micStream?.getAudioTracks() || [];

      if (songAudioTracks.length > 0 && micAudioTracks.length > 0) {
        // Mix song + microphone into a single destination stream via WebAudio
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const mixCtx = new AudioCtx();
        mixCtxRef.current = mixCtx;
        const dest = mixCtx.createMediaStreamDestination();
        const songSrc = mixCtx.createMediaStreamSource(new MediaStream(songAudioTracks));
        const micSrc = mixCtx.createMediaStreamSource(new MediaStream(micAudioTracks));
        const songGain = mixCtx.createGain();
        const micGain = mixCtx.createGain();
        songGain.gain.value = 0.85;
        micGain.gain.value = 1.0;
        songSrc.connect(songGain);
        songGain.connect(dest);
        micSrc.connect(micGain);
        micGain.connect(dest);
        tracks.push(...dest.stream.getAudioTracks());
      } else if (songAudioTracks.length > 0) {
        tracks.push(...songAudioTracks);
      } else if (micAudioTracks.length > 0) {
        tracks.push(...micAudioTracks);
      }

      const combinedStream = new MediaStream(tracks);
      const mimeType = pickSupportedRecorderMime();
      setRecordedMime(mimeType);
      const perf = evaluateCamPerformance(30, clipSec);

      const recorder = new MediaRecorder(combinedStream, {
        mimeType,
        videoBitsPerSecond: perf.videoBitsPerSecond,
        audioBitsPerSecond: tracks.some((t) => t.kind === 'audio') ? 128_000 : undefined,
      });

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const blob = new Blob(recordedChunksRef.current, { type: mimeType });
        const url = URL.createObjectURL(blob);
        if (proMode === 'multi-clip') {
          const segUrl = camUrlRegistryRef.current?.create(blob) || url;
          const dur = Math.max(1, (performance.now() - recordStartPerfRef.current) / 1000);
          setMultiClipSegments((prev) => [
            ...prev,
            {
              id: `seg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              objectUrl: segUrl,
              blob,
              durationSec: dur,
              mimeType,
            },
          ]);
        }
        setRecordedBlobUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
        setStatusBanner(null);
      };

      recorderRef.current = recorder;
      recordStartPerfRef.current = performance.now();
      setRecordedSec(0);
      setStatusBanner(null);
      dispatchRecord({ type: 'COUNTDOWN_DONE' });

      if (preparedAudio) {
        preparedAudio.setMonitorEnabled(true);
        preparedAudio.start();
      }
      recorder.start(250);
    },
    [
      exportAudioMode,
      recordedBlobUrl,
      player,
      clipSec,
      activeTrack?.videoId,
      includeMic,
      captureMode,
      lipSyncSpeed,
      btLatencyMs,
      prefer60Fps,
    ]
  );

  const handleCaptureLivePhoto = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || livePhotoCapturing) return;
    triggerHaptic(12);
    setPhotoFlash(true);
    scheduleTransientTimer(() => setPhotoFlash(false), 180);

    let stillDataUrl = '';
    try {
      stillDataUrl = canvas.toDataURL('image/png');
    } catch {
      setStatusBanner('Gagal menangkap bingkai HD Live Photo.');
      return;
    }

    const shutterMs = performance.now();
    setLivePhotoCapturing(true);
    setStatusBanner('LIVE · Merekam 1.5d sebelum + 1.5d sesudah rana...');

    livePhotoPostTimerRef.current = window.setTimeout(() => {
      livePhotoPostTimerRef.current = null;
      const ring = livePhotoBufferRef.current;
      if (ring) {
        const assembled = ring.assembleWindow(shutterMs);
        const videoMime = ring.getMimeType();
        const videoUrl = URL.createObjectURL(assembled.blob);
        setLivePhotoPreview((prev) => {
          if (prev?.videoUrl) URL.revokeObjectURL(prev.videoUrl);
          return {
            stillDataUrl,
            videoUrl,
            videoMime,
            preDurationMs: assembled.preDurationMs,
            postDurationMs: assembled.postDurationMs,
          };
        });
      } else {
        setLivePhotoPreview({
          stillDataUrl,
          videoUrl: '',
          videoMime: 'video/webm',
          preDurationMs: 0,
          postDurationMs: 0,
        });
      }
      setLivePhotoCapturing(false);
      setStatusBanner('Live Photo HD siap disimpan (Foto PNG + Loop 3d)!');
      scheduleTransientTimer(() => setStatusBanner(null), 2400);
    }, LIVE_PHOTO_POST_MS);
  }, [livePhotoCapturing, scheduleTransientTimer]);

  const handleCapturePhoto = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    triggerHaptic(10);
    setPhotoFlash(true);
    scheduleTransientTimer(() => setPhotoFlash(false), 180);
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `refourx-cam-${Date.now()}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setStatusBanner('Foto tersimpan (PNG HD)!');
      scheduleTransientTimer(() => setStatusBanner(null), 2000);
    } catch {
      setStatusBanner('Gagal mengambil foto dari kanvas.');
    }
  }, [scheduleTransientTimer]);

  const handleStartCountdown = (modeOverride?: StudioAudioExportMode) => {
    if (recordState !== 'ready') return;
    triggerHaptic(10);
    if (timerSeconds === 0) {
      dispatchRecord({ type: 'START_COUNTDOWN' });
      dispatchRecord({ type: 'COUNTDOWN_DONE' });
      void beginMediaRecording(modeOverride);
      return;
    }
    dispatchRecord({ type: 'START_COUNTDOWN' });
    setCountdownVal(timerSeconds);
    let remaining = timerSeconds;
    countdownTimerRef.current = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        if (countdownTimerRef.current) {
          window.clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
        }
        setCountdownVal(0);
        void beginMediaRecording(modeOverride);
      } else {
        setCountdownVal(remaining);
      }
    }, 850);
  };

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !capabilities.torchSupported) return;
    const next = !torchOn;
    const ok = await applyCameraTorch(track, next);
    if (ok) {
      setTorchOn(next);
    } else {
      setStatusBanner('Lampu kilat tidak dapat diubah saat ini.');
    }
  };

  const handleChangeExposure = useCallback((ev: number) => {
    setExposureEv(ev);
    const track = streamRef.current?.getVideoTracks()[0];
    void applyCameraExposure(track, ev);
  }, []);

  const handleSelectNaturalFilmFilter = useCallback((filter: CamNaturalFilmFilter) => {
    setActiveFilmFilterId(filter.id);
    setColorPreset(filter.colorPresetId);
    handleChangeExposure(filter.exposureBias);
  }, [handleChangeExposure]);

  const handleCaptureSinglePhotoOverlay = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    triggerHaptic(10);
    setPhotoFlash(true);
    scheduleTransientTimer(() => setPhotoFlash(false), 180);
    const blob = await captureCamPhotoWithLyricBlob(canvas);
    if (!blob) {
      setStatusBanner('Gagal mengambil foto + lirik dari kanvas.');
      return;
    }
    const registry = camUrlRegistryRef.current;
    if (capturedPhoto?.url) {
      registry?.revoke(capturedPhoto.url);
    }
    const url = registry ? registry.create(blob) : URL.createObjectURL(blob);
    setCapturedPhoto({ blob, url });
    setStatusBanner('Foto + Overlay Lirik siap dibagikan atau diunduh.');
  }, [capturedPhoto?.url, scheduleTransientTimer]);

  const handleDownloadRecorded = () => {
    if (!recordedBlobUrl) return;
    triggerHaptic(12);
    const ext = recordedMime.includes('mp4') ? 'mp4' : 'webm';
    const fileName = buildExportFileName(
      activeTrack?.title || 'klyx-cam',
      clipSec,
      exportAudioMode === 'with-audio',
      ext
    );
    const a = document.createElement('a');
    a.href = recordedBlobUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  if (!open) return null;

  const currentAspectMeta =
    CAM_ASPECT_RATIOS.find((a) => a.id === aspectRatio) ?? CAM_ASPECT_RATIOS[0];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ReFourX Cam — Kamera Lirik Mengambang"
      className="fixed inset-0 z-[90] w-full max-w-[100vw] bg-[#0B0F0C] text-[#F4F7F4] flex flex-col overflow-hidden overflow-x-hidden"
    >
      {/* Always-mounted raw camera video source fed into unified renderCamFrame compositor */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className="sr-only w-px h-px opacity-0 pointer-events-none"
      />

      {/* Top HUD */}
      <div className="relative z-20 flex items-center justify-between gap-2 px-4 py-3 bg-[#0F1410]/95 border-b border-white/[0.08]">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label="Tutup ReFourX Cam"
            className="w-9 h-9 rounded-full bg-[#121713] border border-white/[0.08] hover:bg-[#171D19] flex items-center justify-center text-[#F4F7F4] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-display text-sm font-extrabold tracking-tight text-[#F4F7F4]">ReFourX Cam</span>
              <span className="px-2 py-0.5 rounded-full bg-[#121713] border border-white/[0.08] font-mono tabular-nums text-[10px] text-[#C4F135]">
                {qualityLabel}
              </span>
            </div>
            <p className="text-[11px] font-mono text-[#8E9690] truncate flex items-center gap-1">
              <ShieldCheck className="w-3 h-3 text-[#C4F135] shrink-0" />
              <span>100% lokal · {btLatencyMs}ms sync</span>
            </p>
          </div>
        </div>

        {/* Right camera utility controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={recordState === 'recording'}
            onClick={() => {
              triggerHaptic(5);
              setPrefer60Fps((v) => !v);
            }}
            aria-label="Ubah frame rate 1080p 60fps atau 30fps"
            className={`h-10 px-2.5 rounded-full border font-mono text-[10.5px] font-bold flex items-center justify-center cursor-pointer disabled:opacity-40 ${
              prefer60Fps
                ? 'bg-[#C4F135] border-[#C4F135] text-[#0B0F0C]'
                : 'bg-black/55 border-white/15 text-white'
            }`}
          >
            {prefer60Fps ? '60 FPS' : '30 FPS'}
          </button>
          <button
            type="button"
            onClick={() => setFacingMode((m) => (m === 'user' ? 'environment' : 'user'))}
            aria-label="Balik kamera depan/belakang"
            className="w-10 h-10 rounded-full bg-black/55 border border-white/15 flex items-center justify-center text-white cursor-pointer"
          >
            <FlipHorizontal2 className="w-4 h-4" />
          </button>
          {capabilities.torchSupported && (
            <button
              type="button"
              onClick={() => void handleToggleTorch()}
              aria-label={torchOn ? 'Matikan lampu kilat' : 'Nyalakan lampu kilat'}
              className={`w-10 h-10 rounded-full border flex items-center justify-center cursor-pointer ${
                torchOn
                  ? 'bg-[#C4F135] border-[#C4F135] text-[#0B0F0C]'
                  : 'bg-black/55 border-white/15 text-white'
              }`}
            >
              {torchOn ? <Zap className="w-4 h-4" /> : <ZapOff className="w-4 h-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowGrid((g) => !g)}
            aria-label="Tampilkan garis bantu 3x3"
            className={`w-10 h-10 rounded-full border flex items-center justify-center cursor-pointer ${
              showGrid
                ? 'bg-[#C4F135] border-[#C4F135] text-[#0B0F0C]'
                : 'bg-black/55 border-white/15 text-white'
            }`}
          >
            <Grid3X3 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Workspace: 2-Column Split on Desktop (lg+), Guaranteed Viewfinder + Scrollable Controls on Mobile */}
      <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-12 overflow-hidden">
      {/* Center Stage: Live Multi-Aspect Unified Canvas OR Recorded Preview Video */}
      <div className="relative flex-1 min-h-[38dvh] lg:min-h-0 lg:col-span-7 flex items-center justify-center p-3 sm:p-4 overflow-hidden">
        <div
          className={`relative w-full max-w-[360px] sm:max-w-[440px] lg:max-w-[520px] max-h-full rounded-3xl overflow-hidden bg-[#0B0F0C] border border-white/10 shadow-2xl transition-all ${currentAspectMeta.cssClass}`}
        >
          {livePhotoPreview ? (
            <div className="relative w-full h-full">
              {livePhotoPreview.videoUrl ? (
                <video
                  src={livePhotoPreview.videoUrl}
                  poster={livePhotoPreview.stillDataUrl}
                  autoPlay
                  loop
                  playsInline
                  controls
                  className="w-full h-full object-cover"
                />
              ) : (
                <img
                  src={livePhotoPreview.stillDataUrl}
                  alt="ReFourX Live Photo HD"
                  className="w-full h-full object-cover"
                />
              )}
              <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-amber-400/95 text-[#0B0F0C] font-mono text-[10px] font-extrabold tracking-wider shadow-lg">
                LIVE PHOTO HD · {((livePhotoPreview.preDurationMs + livePhotoPreview.postDurationMs) / 1000).toFixed(1)}s
              </div>
            </div>
          ) : recordState === 'preview' && recordedBlobUrl ? (
            <video
              src={recordedBlobUrl}
              controls
              autoPlay
              loop
              playsInline
              className="w-full h-full object-cover"
            />
          ) : (
            <canvas ref={canvasRef} className="w-full h-full object-cover" />
          )}

          {/* Top Floating Dynamic Song Pill + Live Sync Nudges — UI ONLY, never burned into exported video */}
          <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 z-10">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(5);
                setSongPickerOpen((v) => !v);
              }}
              aria-label="Ganti lagu di ReFourX Cam"
              className="pl-1.5 pr-3 py-1 rounded-full bg-black/75 hover:bg-black/90 backdrop-blur-xl border border-white/15 text-[10.5px] font-semibold text-white/95 truncate max-w-[66%] inline-flex items-center gap-1.5 cursor-pointer shadow-lg"
            >
              {activeTrack?.artworkUrl ? (
                <img
                  src={activeTrack.artworkUrl}
                  alt={activeTrack.title}
                  className="w-5 h-5 rounded-full object-cover shrink-0 border border-white/20"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <Music2 className="w-3.5 h-3.5 shrink-0 text-[#C4F135] ml-1" />
              )}
              <span className="truncate">
                {activeTrack ? `${activeTrack.title}` : 'Pilih Lagu'}
              </span>
              <span className="text-[9.5px] font-bold text-[#C4F135] shrink-0">Ganti Lagu</span>
            </button>

            <div className="inline-flex items-center gap-1 rounded-full bg-[#0F1410]/85 backdrop-blur-xl border border-white/[0.10] px-1.5 py-0.5 text-[10px] font-mono tabular-nums">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(4);
                  player.adjustLyricOffset(-500);
                }}
                aria-label="Majukan lirik 0.5 detik"
                className="px-1.5 py-0.5 rounded-full hover:bg-white/[0.12] text-[#F4F7F4]/85 cursor-pointer"
              >
                -0.5s
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(4);
                  player.resetLyricOffset();
                }}
                className={`px-1.5 py-0.5 rounded-full font-bold cursor-pointer ${
                  player.lyricOffsetMs !== 0 ? 'bg-[#C4F135] text-[#0B0F0C]' : 'text-[#8E9690]'
                }`}
              >
                {formatOffsetLabel(player.lyricOffsetMs)}
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(4);
                  player.adjustLyricOffset(500);
                }}
                aria-label="Tunda lirik 0.5 detik"
                className="px-1.5 py-0.5 rounded-full hover:bg-white/[0.12] text-[#F4F7F4]/85 cursor-pointer"
              >
                +0.5s
              </button>
            </div>
          </div>

          {/* Right Vertical Glassmorphic Creator Rail */}
          {recordState !== 'preview' && (
            <div className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => setFacingMode((m) => (m === 'user' ? 'environment' : 'user'))}
                title="Balik Kamera"
                aria-label="Balik kamera"
                className="w-9 h-9 rounded-full bg-[#0F1410]/80 hover:bg-[#171D19] backdrop-blur-xl border border-white/[0.12] text-[#F4F7F4] flex items-center justify-center cursor-pointer"
              >
                <FlipHorizontal2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(4);
                  const order: Array<0 | 3 | 5 | 10> = [0, 3, 5, 10];
                  setTimerSeconds(order[(order.indexOf(timerSeconds) + 1) % order.length]);
                }}
                title="Timer Hitung Mundur"
                aria-label="Ubah timer hitung mundur"
                className={`w-9 h-9 rounded-full backdrop-blur-xl border text-[10px] font-mono font-bold flex items-center justify-center cursor-pointer ${
                  timerSeconds > 0
                    ? 'bg-[#C4F135]/20 border-[#C4F135]/50 text-[#C4F135]'
                    : 'bg-[#0F1410]/80 border-white/[0.12] text-[#8E9690]'
                }`}
              >
                {timerSeconds === 0 ? 'OFF' : `${timerSeconds}s`}
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(5);
                  const idx = CAM_COLOR_PRESETS.findIndex((p) => p.id === colorPreset);
                  const next = CAM_COLOR_PRESETS[(idx + 1) % CAM_COLOR_PRESETS.length];
                  setColorPreset(next.id);
                  setViralIphoneFilter(next.id === 'viral-iphone');
                }}
                title="LUT Warna"
                aria-label="Ganti preset warna LUT"
                className={`w-9 h-9 rounded-full backdrop-blur-xl border flex items-center justify-center cursor-pointer ${
                  colorPreset !== 'natural' || viralIphoneFilter
                    ? 'bg-[#C4F135]/20 border-[#C4F135]/50 text-[#C4F135]'
                    : 'bg-[#0F1410]/80 border-white/[0.12] text-[#F4F7F4]'
                }`}
              >
                <Sparkles className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => triggerHandPose('palm')}
                title="Efek Gestur Tangan & Partikel Lirik"
                aria-label="Picu efek gestur tangan"
                className="w-9 h-9 rounded-full bg-[#0F1410]/80 hover:bg-[#C4F135]/20 backdrop-blur-xl border border-white/[0.12] text-[#F4F7F4] hover:text-[#C4F135] text-xs font-bold flex items-center justify-center cursor-pointer"
              >
                ✋
              </button>
              <button
                type="button"
                onClick={() => setIncludeMic((v) => !v)}
                title={includeMic ? 'Audio: Lagu + Mic' : 'Audio: Lagu Saja'}
                aria-label="Toggle mikrofon"
                className={`w-9 h-9 rounded-full backdrop-blur-xl border flex items-center justify-center cursor-pointer ${
                  includeMic
                    ? 'bg-[#C4F135] border-[#C4F135] text-[#0B0F0C]'
                    : 'bg-[#0F1410]/80 border-white/[0.12] text-[#F4F7F4]'
                }`}
              >
                {includeMic ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
              </button>
            </div>
          )}

          {/* Subtle shutter flash overlay on photo capture */}
          {photoFlash && (
            <div className="pointer-events-none absolute inset-0 z-30 bg-white/70 transition-opacity" />
          )}

          {/* Integrated Song Picker Overlay */}
          {songPickerOpen && (
            <div className="absolute inset-x-3 top-12 z-30 rounded-2xl bg-[#0F1410]/95 backdrop-blur-xl border border-white/[0.10] p-3 space-y-2 shadow-2xl">
              <div className="flex items-center gap-2">
                <input
                  type="search"
                  value={songSearchQuery}
                  onChange={(e) => void handleCamSongSearch(e.target.value)}
                  placeholder="Cari lagu untuk ReFourX Cam..."
                  className="flex-1 h-9 px-3 rounded-xl bg-[#121713] border border-white/[0.08] focus:border-[#C4F135] text-xs text-[#F4F7F4] placeholder:text-[#636C66] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setSongPickerOpen(false)}
                  className="w-8 h-8 rounded-full bg-[#121713] border border-white/[0.08] text-[#F4F7F4] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="max-h-44 overflow-y-auto space-y-1 no-scrollbar">
                {(songSearchResults.length > 0 ? songSearchResults : BUILTIN_STUDIO_TRACKS.slice(0, 6)).map(
                  (tr) => (
                    <button
                      key={tr.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        setSelectedCamTrack(tr);
                        setPoseLineOffset(0);
                        setSongPickerOpen(false);
                        void player.playTrack(tr);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-[#121713] hover:bg-[#171D19] text-left flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#F4F7F4] truncate">{tr.title}</p>
                        <p className="text-[10px] text-[#8E9690] truncate">{tr.artist}</p>
                      </div>
                      <span className="text-[10px] font-mono text-[#C4F135] shrink-0">Pilih</span>
                    </button>
                  )
                )}
                {songSearching && (
                  <p className="text-[10px] text-[#8E9690] text-center py-1">Mencari katalog...</p>
                )}
              </div>
            </div>
          )}

          {poseFeedback && (
            <div className="absolute bottom-14 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-[#C4F135] text-[#0B0F0C] text-[10.5px] font-bold shadow-lg whitespace-nowrap">
              {poseFeedback}
            </div>
          )}

          {/* Live Photo 1.5s post-shutter capture indicator */}
          {livePhotoCapturing && (
            <div className="absolute top-12 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-amber-400 text-[#0B0F0C] font-mono text-xs font-extrabold flex items-center gap-2 shadow-lg">
              <span className="w-2 h-2 rounded-full bg-[#0B0F0C] animate-ping" />
              <span>LIVE · 3.0s HD</span>
            </div>
          )}

          {/* Recording Progress Pill */}
          {recordState === 'recording' && (
            <div className="absolute top-12 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-red-600/90 text-white font-mono text-xs font-bold flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
              <span>
                {captureMode === 'lipsync' ? `LIP-SYNC ${lipSyncSpeed}x · ` : ''}
                {recordedSec.toFixed(1)}s /{' '}
                {captureMode === 'lipsync' ? computeLipSyncWallDurationSec(clipSec, lipSyncSpeed) : clipSec}s
              </span>
            </div>
          )}

          {/* Countdown 3-2-1 overlay */}
          {recordState === 'countdown' && countdownVal > 0 && (
            <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
              <span className="font-display text-7xl font-black text-[#C4F135] drop-shadow-xl">
                {countdownVal}
              </span>
            </div>
          )}

          {/* Classified Camera Error Overlay (K29) */}
          {cameraError && (
            <div className="absolute inset-0 bg-[#0B0F0C]/95 p-6 flex flex-col items-center justify-center text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-red-500/15 border border-red-400/30 flex items-center justify-center text-red-300">
                <Camera className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-display text-base font-bold text-white">{cameraError.title}</h3>
                <p className="text-xs text-white/70 leading-relaxed max-w-xs">
                  {cameraError.message}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void startCamera(facingMode)}
                className="min-h-[44px] px-5 rounded-full bg-[#C4F135] text-[#0B0F0C] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{cameraError.actionLabel}</span>
              </button>
            </div>
          )}

          {/* Empty Lyrics 3-Button Action State (K28 / v5.1) */}
          {!cameraError && !lyricLoading && lyricLines.length === 0 && recordState !== 'preview' && (
            <div className="absolute bottom-4 left-3 right-3 rounded-2xl bg-black/75 backdrop-blur-md border border-white/15 p-3 space-y-2">
              <p className="text-[11px] text-white/80 font-medium text-center">
                Belum ada lirik bertimestamp untuk lagu ini. Pilih cara cepat:
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setLyricEditorMode('transcribe');
                    setLyricEditorOpen(true);
                  }}
                  className="min-h-[38px] px-2 rounded-xl bg-[#C4F135] text-[#0B0F0C] text-[10.5px] font-bold cursor-pointer"
                >
                  Transkrip Otomatis
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLyricEditorMode('paste');
                    setLyricEditorOpen(true);
                  }}
                  className="min-h-[38px] px-2 rounded-xl bg-white/15 text-white text-[10.5px] font-semibold cursor-pointer"
                >
                  Tempel Lirik
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLyricEditorMode('tap');
                    setLyricEditorOpen(true);
                  }}
                  className="min-h-[38px] px-2 rounded-xl bg-white/15 text-white text-[10.5px] font-semibold cursor-pointer"
                >
                  Ketuk Manual
                </button>
              </div>
            </div>
          )}

          {/* Dekat Mulut unavailable friendly info (K26) */}
          {!filterAvailability.available && filterAvailability.reason && (
            <div className="absolute bottom-20 left-3 right-3 rounded-xl bg-amber-500/20 backdrop-blur-md border border-amber-300/40 px-3 py-2 text-[11px] text-amber-100 text-center">
              {filterAvailability.reason}
            </div>
          )}
        </div>
      </div>

      {/* Right Inspector (Desktop) / Scrollable Bottom Dock (Mobile) */}
      <div className="relative z-20 lg:col-span-5 block max-h-[46dvh] lg:max-h-none lg:h-full bg-[#0F1410] border-t lg:border-t-0 lg:border-l border-white/[0.08] overflow-y-auto overflow-x-hidden px-4 pt-3 pb-4 pb-safe space-y-2.5">
      {/* Warning / Status strip */}
      {(statusBanner || perfWarning) && (
        <div className="rounded-xl px-3 py-1.5 text-center text-[11px] text-amber-200 bg-amber-500/10 border border-amber-400/20">
          {statusBanner || perfWarning}
        </div>
      )}
        {livePhotoPreview ? (
          <div className="flex flex-wrap items-center justify-center gap-2 max-w-lg mx-auto">
            <button
              type="button"
              onClick={() => {
                if (livePhotoPreview.videoUrl) {
                  URL.revokeObjectURL(livePhotoPreview.videoUrl);
                }
                setLivePhotoPreview(null);
              }}
              className="min-h-[44px] px-4 rounded-full bg-white/10 hover:bg-white/15 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Ambil Ulang</span>
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                const a = document.createElement('a');
                a.href = livePhotoPreview.stillDataUrl;
                a.download = `klyx-live-photo-hd-${Date.now()}.png`;
                document.body.appendChild(a);
                a.click();
                a.remove();
              }}
              className="flex-1 min-h-[44px] px-4 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5 text-[#C4F135]" />
              <span>Simpan Foto HD (PNG)</span>
            </button>
            {livePhotoPreview.videoUrl && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(12);
                  const ext = livePhotoPreview.videoMime.includes('mp4') ? 'mp4' : 'webm';
                  const a = document.createElement('a');
                  a.href = livePhotoPreview.videoUrl;
                  a.download = `klyx-live-loop-3s-${Date.now()}.${ext}`;
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                }}
                className="flex-1 min-h-[44px] px-4 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Simpan Live Loop (3d)</span>
              </button>
            )}
          </div>
        ) : recordState === 'preview' ? (
          <div className="flex items-center justify-center gap-3 max-w-md mx-auto">
            <button
              type="button"
              onClick={() => {
                if (recordedBlobUrl) {
                  URL.revokeObjectURL(recordedBlobUrl);
                  setRecordedBlobUrl(null);
                }
                dispatchRecord({ type: 'RETAKE' });
              }}
              className="flex-1 min-h-[48px] rounded-full bg-white/10 hover:bg-white/15 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Rekam Ulang</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadRecorded}
              className="flex-1 min-h-[48px] rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Simpan Video</span>
            </button>
          </div>
        ) : (
          <>
            {/* Capture Mode Selector: Video | Lip-Sync Studio | Live Photo HD */}
            <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
              <div className="inline-flex items-center rounded-full bg-white/[0.06] p-0.5 border border-white/10 shrink-0">
                {(
                  [
                    { id: 'video', label: 'Video HD' },
                    { id: 'lipsync', label: 'Lip-Sync Studio' },
                    { id: 'livephoto', label: 'Live Photo 3d' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={recordState === 'recording' || livePhotoCapturing}
                    onClick={() => {
                      triggerHaptic(5);
                      setCaptureMode(m.id);
                      if (m.id === 'lipsync' && timerSeconds === 0) {
                        setTimerSeconds(3);
                      }
                    }}
                    className={`px-3 py-1 rounded-full text-[10.5px] font-bold cursor-pointer transition-colors ${
                      captureMode === m.id
                        ? m.id === 'livephoto'
                          ? 'bg-amber-400 text-[#0B0F0C]'
                          : 'bg-[#C4F135] text-[#0B0F0C]'
                        : 'text-white/70 hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {/* Lip-Sync Studio speed & Bluetooth latency compensation controls */}
              {captureMode === 'lipsync' && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <div className="inline-flex items-center rounded-full bg-white/[0.06] p-0.5 border border-white/10">
                    {LIP_SYNC_SPEEDS.map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        disabled={recordState === 'recording'}
                        onClick={() => {
                          triggerHaptic(4);
                          setLipSyncSpeed(spd);
                        }}
                        className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-bold cursor-pointer ${
                          lipSyncSpeed === spd ? 'bg-[#C4F135] text-[#0B0F0C]' : 'text-white/75'
                        }`}
                      >
                        {spd}x
                      </button>
                    ))}
                  </div>
                  <div className="inline-flex items-center gap-1 rounded-full bg-black/50 border border-white/12 px-2 py-0.5 text-[10px] font-mono text-white/85">
                    <button
                      type="button"
                      onClick={() => setBtLatencyMs((v) => Math.max(0, v - 25))}
                      aria-label="Kurangi kompensasi latensi 25ms"
                      className="px-1 hover:text-[#C4F135] cursor-pointer"
                    >
                      -
                    </button>
                    <span title={btLatencyInfo.label}>
                      {btLatencyInfo.isLikelyBluetooth ? 'BT' : 'Sync'} {btLatencyMs}ms
                    </span>
                    <button
                      type="button"
                      onClick={() => setBtLatencyMs((v) => Math.min(450, v + 25))}
                      aria-label="Tambah kompensasi latensi 25ms"
                      className="px-1 hover:text-[#C4F135] cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Viral iPhone & Cinema WebGL LUT Color Grading Presets */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <span className="text-[10px] font-mono uppercase tracking-wider text-white/45 shrink-0 pr-1">
                LUT HD
              </span>
              {CAM_COLOR_PRESETS.map((preset) => {
                const active = (viralIphoneFilter ? 'iphone-vivid-warm' : colorPreset) === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic(4);
                      setColorPreset(preset.id);
                      setViralIphoneFilter(preset.id === 'viral-iphone');
                    }}
                    className={`shrink-0 h-7 px-2.5 rounded-full text-[10.5px] font-semibold border cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#C4F135] text-[#0B0F0C] border-[#C4F135] font-bold'
                        : 'bg-white/[0.06] text-white/80 border-white/10 hover:bg-white/[0.12]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {/* Face-Tracked AR Motion Lyric Placement Modes (One-Euro Head Pose) */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <span className="text-[10px] font-mono uppercase tracking-wider text-white/45 shrink-0 pr-1">
                AR Lirik
              </span>
              {AR_LYRIC_PLACEMENTS.map((ar) => {
                const active = arPlacementMode === ar.id;
                return (
                  <button
                    key={ar.id}
                    type="button"
                    title={ar.description}
                    onClick={() => {
                      triggerHaptic(5);
                      setArPlacementMode(ar.id);
                      if (ar.id !== 'static' && faceTrackerStatus.supported && !faceTrackingEnabled) {
                        setFaceTrackingEnabled(true);
                      }
                    }}
                    className={`shrink-0 h-7 px-2.5 rounded-full text-[10.5px] font-semibold border cursor-pointer transition-colors ${
                      active
                        ? 'bg-emerald-400/20 text-[#C4F135] border-[#C4F135]/60 font-bold'
                        : 'bg-white/[0.05] text-white/75 border-white/10 hover:bg-white/[0.11]'
                    }`}
                  >
                    {ar.label}
                  </button>
                );
              })}
            </div>
            {/* Aspect Ratio Switcher + Hand Pose Triggers + Viral iPhone Auto-Filter */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {CAM_ASPECT_RATIOS.map((ar) => (
                <button
                  key={ar.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic(5);
                    setAspectRatio(ar.id);
                  }}
                  className={`shrink-0 h-7 px-2.5 rounded-full text-[10.5px] font-bold border cursor-pointer transition-colors ${
                    aspectRatio === ar.id
                      ? 'bg-[#C4F135] text-[#0B0F0C] border-[#C4F135]'
                      : 'bg-[#121713] text-[#8E9690] border-white/[0.08] hover:text-[#F4F7F4]'
                  }`}
                >
                  {ar.label}
                </button>
              ))}
              <span className="h-4 w-px bg-white/[0.10] shrink-0 mx-0.5" />
              <button
                type="button"
                onClick={() => triggerHandPose('palm')}
                className="shrink-0 h-7 px-2.5 rounded-full bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] text-[10.5px] font-semibold text-[#F4F7F4] cursor-pointer"
              >
                Buka Tangan
              </button>
              <button
                type="button"
                onClick={() => triggerHandPose('point')}
                className="shrink-0 h-7 px-2.5 rounded-full bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] text-[10.5px] font-semibold text-[#F4F7F4] cursor-pointer"
              >
                Menunjuk
              </button>
              <button
                type="button"
                aria-pressed={viralIphoneFilter}
                onClick={() => {
                  triggerHaptic(6);
                  setViralIphoneFilter((v) => !v);
                }}
                className={`shrink-0 h-7 px-2.5 rounded-full text-[10.5px] font-bold border cursor-pointer transition-colors ${
                  viralIphoneFilter
                    ? 'bg-[#C4F135] text-[#0B0F0C] border-[#C4F135]'
                    : 'bg-[#121713] text-[#8E9690] border-white/[0.08]'
                }`}
              >
                Filter iPhone Viral
              </button>
            </div>

            {/* 12 Floating Lyric Filter Picker */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              {LYRIC_FILTERS.map((f) => {
                const selected = activeFilter === f.id;
                const avail = getFilterAvailability(f.id, faceAnchor, faceTrackingEnabled);
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic(5);
                      setActiveFilter(f.id);
                    }}
                    className={`shrink-0 min-h-[36px] px-3.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#C4F135] text-[#0B0F0C] border-[#C4F135]'
                        : avail.available
                          ? 'bg-white/[0.06] text-white/80 border-white/10 hover:bg-white/[0.12]'
                          : 'bg-white/[0.03] text-white/40 border-white/10'
                    }`}
                  >
                    {f.name}
                  </button>
                );
              })}
            </div>

            {/* Compact Customization Row: Color, Duration, Audio Mode, Mic, Mirror Export, Face Tracking */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar text-[11px]">
              {/* Clip Duration 15/30/60s */}
              <div className="inline-flex items-center rounded-full bg-white/[0.06] p-0.5 shrink-0">
                {CLIP_DURATIONS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    disabled={recordState === 'recording'}
                    onClick={() => setClipSec(d)}
                    className={`px-2.5 py-1 rounded-full font-mono font-bold cursor-pointer ${
                      clipSec === d ? 'bg-[#C4F135] text-[#0B0F0C]' : 'text-white/70'
                    }`}
                  >
                    {d}d
                  </button>
                ))}
              </div>

              {/* With Song vs Silent */}
              <button
                type="button"
                disabled={recordState === 'recording'}
                onClick={() =>
                  handleToggleExportAudioMode(
                    exportAudioMode === 'with-audio' ? 'silent' : 'with-audio'
                  )
                }
                className={`shrink-0 min-h-[32px] px-3 rounded-full font-semibold inline-flex items-center gap-1.5 border cursor-pointer ${
                  exportAudioMode === 'with-audio'
                    ? 'bg-[#C4F135]/15 border-[#C4F135]/40 text-[#C4F135]'
                    : 'bg-white/[0.06] border-white/10 text-white/75'
                }`}
              >
                {exportAudioMode === 'with-audio' ? (
                  <>
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Dengan lagu</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="w-3.5 h-3.5" />
                    <span>Tanpa lagu</span>
                  </>
                )}
              </button>

              {/* Suara saya (Mic) — default OFF + echo warning */}
              <button
                type="button"
                disabled={recordState === 'recording'}
                onClick={() => {
                  const next = !includeMic;
                  setIncludeMic(next);
                  if (next) {
                    setStatusBanner('Tips: gunakan earphone agar lagu tidak menggema di mikrofon.');
                  } else {
                    setStatusBanner(null);
                  }
                }}
                className={`shrink-0 min-h-[32px] px-3 rounded-full font-semibold inline-flex items-center gap-1.5 border cursor-pointer ${
                  includeMic
                    ? 'bg-amber-400/20 border-amber-300/50 text-amber-200'
                    : 'bg-white/[0.06] border-white/10 text-white/70'
                }`}
              >
                {includeMic ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                <span>Suara saya</span>
              </button>

              {/* Mirror Export (default OFF) */}
              {facingMode === 'user' && (
                <button
                  type="button"
                  disabled={recordState === 'recording'}
                  onClick={() => setMirrorExport((m) => !m)}
                  className={`shrink-0 min-h-[32px] px-3 rounded-full font-semibold border cursor-pointer ${
                    mirrorExport
                      ? 'bg-[#C4F135]/15 border-[#C4F135]/40 text-[#C4F135]'
                      : 'bg-white/[0.06] border-white/10 text-white/70'
                  }`}
                >
                  Cermin hasil: {mirrorExport ? 'Ya' : 'Mati'}
                </button>
              )}

              {/* Optional On-Device Face Tracking */}
              <button
                type="button"
                onClick={() => {
                  if (!faceTrackerStatus.supported) {
                    setStatusBanner(faceTrackerStatus.reason || 'Pelacakan wajah tidak tersedia.');
                    return;
                  }
                  setFaceTrackingEnabled((v) => !v);
                }}
                className={`shrink-0 min-h-[32px] px-3 rounded-full font-semibold inline-flex items-center gap-1.5 border cursor-pointer ${
                  faceTrackingEnabled
                    ? 'bg-[#C4F135]/15 border-[#C4F135]/40 text-[#C4F135]'
                    : 'bg-white/[0.06] border-white/10 text-white/70'
                }`}
              >
                <ScanFace className="w-3.5 h-3.5" />
                <span>Wajah: {faceTrackingEnabled ? 'Aktif' : 'Mati'}</span>
              </button>

              {/* Color preset cycler */}
              <button
                type="button"
                onClick={() => {
                  const idx = CAM_COLOR_PRESETS.findIndex((p) => p.id === colorPreset);
                  const next = CAM_COLOR_PRESETS[(idx + 1) % CAM_COLOR_PRESETS.length];
                  setColorPreset(next.id);
                }}
                className="shrink-0 min-h-[32px] px-3 rounded-full bg-white/[0.06] border border-white/10 text-white/80 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#C4F135]" />
                <span>
                  {CAM_COLOR_PRESETS.find((p) => p.id === colorPreset)?.label || 'Asli'}
                </span>
              </button>

              {/* Font style & size */}
              <button
                type="button"
                onClick={() => {
                  const order: LyricFontStyle[] = ['grotesque', 'mono', 'script'];
                  setFontStyle(order[(order.indexOf(fontStyle) + 1) % order.length]);
                }}
                className="shrink-0 min-h-[32px] px-3 rounded-full bg-white/[0.06] border border-white/10 text-white/80 font-semibold cursor-pointer"
              >
                Font: {fontStyle}
              </button>

              <button
                type="button"
                onClick={() => setSizeScale((s) => (s >= 1.25 ? 0.85 : Number((s + 0.2).toFixed(2))))}
                className="shrink-0 min-h-[32px] px-3 rounded-full bg-white/[0.06] border border-white/10 text-white/80 font-semibold cursor-pointer"
              >
                Ukuran: {Math.round(sizeScale * 100)}%
              </button>

              {/* Edit Lyrics shortcut */}
              <button
                type="button"
                onClick={() => {
                  setLyricEditorMode('editor');
                  setLyricEditorOpen(true);
                }}
                className="shrink-0 min-h-[32px] px-3 rounded-full bg-white/[0.06] border border-white/10 text-white/80 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Edit Lirik</span>
              </button>
            </div>

            {/* v13 Sprint 4B Modular Cam Pro Controls, 6 Natural Film Filters & Multi-Clip/Photo Preview */}
            <div className="space-y-2">
              <CamControlsBar
                facingMode={facingMode}
                torchSupported={capabilities.torchSupported}
                torchOn={torchOn}
                timerSeconds={timerSeconds}
                exposureEv={exposureEv}
                proMode={proMode}
                mirrorPreview={mirrorExport}
                includeMic={includeMic}
                micVuLevel={micVuLevel}
                recording={recordState === 'recording'}
                onFlipCamera={() =>
                  setFacingMode((m) => (m === 'user' ? 'environment' : 'user'))
                }
                onToggleTorch={() => void handleToggleTorch()}
                onCycleTimer={(next) => setTimerSeconds(next)}
                onChangeExposure={handleChangeExposure}
                onChangeProMode={setProMode}
                onToggleMirror={() => setMirrorExport((m) => !m)}
                onCaptureSinglePhoto={() => void handleCaptureSinglePhotoOverlay()}
              />
              <CamFilterPicker
                activeFilmFilterId={activeFilmFilterId}
                onSelectFilmFilter={handleSelectNaturalFilmFilter}
              />
              <CamRecordingPreview
                capturedPhotoUrl={capturedPhoto?.url ?? null}
                multiClipSegments={multiClipSegments}
                onDownloadPhoto={() => {
                  if (!capturedPhoto) return;
                  const a = document.createElement('a');
                  a.href = capturedPhoto.url;
                  a.download = `refourx-cam-photo-${Date.now()}.png`;
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                }}
                onSharePhoto={() => {
                  if (!capturedPhoto) return;
                  void shareStudioExportBlob({
                    blob: capturedPhoto.blob,
                    filename: `refourx-cam-photo-${Date.now()}.png`,
                    title: activeTrack?.title || 'ReFourX Cam',
                  });
                }}
                onDiscardPhoto={() => {
                  if (capturedPhoto?.url) {
                    camUrlRegistryRef.current?.revoke(capturedPhoto.url);
                  }
                  setCapturedPhoto(null);
                }}
                onRemoveSegment={(segId) => {
                  setMultiClipSegments((prev) => {
                    const target = prev.find((s) => s.id === segId);
                    if (target) camUrlRegistryRef.current?.revoke(target.objectUrl);
                    return prev.filter((s) => s.id !== segId);
                  });
                }}
                onClearSegments={() => {
                  for (const seg of multiClipSegments) {
                    camUrlRegistryRef.current?.revoke(seg.objectUrl);
                  }
                  setMultiClipSegments([]);
                }}
                onDownloadSegment={(seg) => {
                  const ext = seg.mimeType.includes('mp4') ? 'mp4' : 'webm';
                  const a = document.createElement('a');
                  a.href = seg.objectUrl;
                  a.download = `refourx-cam-clip-${seg.id}.${ext}`;
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                }}
              />
            </div>

            {/* Animated Shutter Row: Tap-to-Photo + Circular SVG Progress Shutter + Duration Selector */}
            <div className="flex items-center justify-center gap-6 pt-1">
              <button
                type="button"
                disabled={recordState === 'recording' || Boolean(cameraError)}
                onClick={handleCapturePhoto}
                aria-label="Ambil Foto PNG"
                className="h-10 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.16] disabled:opacity-40 border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5 text-[#C4F135]" />
                <span>Foto</span>
              </button>

              {captureMode === 'livephoto' ? (
                <button
                  type="button"
                  disabled={recordState !== 'ready' || Boolean(cameraError) || livePhotoCapturing}
                  onClick={handleCaptureLivePhoto}
                  aria-label="Ambil Live Photo HD 3 detik"
                  className={`w-[72px] h-[72px] rounded-full border-4 flex items-center justify-center shadow-xl transition-transform active:scale-95 cursor-pointer disabled:opacity-50 ${
                    livePhotoCapturing
                      ? 'bg-amber-400 border-amber-200 animate-pulse'
                      : 'bg-amber-400 hover:bg-amber-300 border-white/95'
                  }`}
                >
                  <span className="font-mono text-[11px] font-black text-[#0B0F0C]">LIVE</span>
                </button>
              ) : recordState === 'recording' ? (
                <button
                  type="button"
                  onClick={stopRecording}
                  aria-label="Hentikan rekaman"
                  className="relative w-[72px] h-[72px] rounded-full bg-black/60 flex items-center justify-center shadow-lg cursor-pointer"
                >
                  <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 72 72">
                    <circle
                      cx="36"
                      cy="36"
                      r="32"
                      fill="none"
                      stroke="rgba(255,255,255,0.22)"
                      strokeWidth="4"
                    />
                    <circle
                      cx="36"
                      cy="36"
                      r="32"
                      fill="none"
                      stroke="#C4F135"
                      strokeWidth="4"
                      strokeLinecap="round"
                      strokeDasharray={2 * Math.PI * 32}
                      strokeDashoffset={
                        2 *
                        Math.PI *
                        32 *
                        (1 -
                          Math.min(
                            1,
                            recordedSec /
                              Math.max(
                                1,
                                captureMode === 'lipsync'
                                  ? computeLipSyncWallDurationSec(clipSec, lipSyncSpeed)
                                  : clipSec
                              )
                          ))
                      }
                    />
                  </svg>
                  <span className="w-6 h-6 rounded-md bg-red-500 shadow" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={recordState !== 'ready' || Boolean(cameraError)}
                  onClick={() => handleStartCountdown()}
                  aria-label="Mulai rekam ReFourX Cam"
                  className="w-[72px] h-[72px] rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] disabled:opacity-40 border-4 border-white/90 flex items-center justify-center shadow-xl transition-transform active:scale-95 cursor-pointer"
                >
                  <span className="w-6 h-6 rounded-full bg-[#0B0F0C]" />
                </button>
              )}

              <button
                type="button"
                disabled={recordState === 'recording'}
                onClick={() => {
                  triggerHaptic(4);
                  const durs: Array<15 | 30 | 60> = [15, 30, 60];
                  setClipSec(durs[(durs.indexOf(clipSec) + 1) % durs.length]);
                }}
                aria-label="Ubah durasi klip"
                className="h-10 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.16] disabled:opacity-40 border border-white/15 font-mono text-xs font-bold text-[#C4F135] cursor-pointer"
              >
                {clipSec}d
              </button>
            </div>
          </>
        )}
      </div>
      </div>

      {/* Strategy C Explicit Audio Failure Modal (NEVER silent fallback!) */}
      {audioFailureModal && (
        <div className="fixed inset-0 z-[95] bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-[#121713] border border-amber-400/35 p-5 space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-base font-bold text-white">
                  Audio lagu gagal disiapkan
                </h3>
                <p className="mt-1 text-xs text-white/75 leading-relaxed">
                  {audioFailureModal.message}
                </p>
              </div>
            </div>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  setAudioFailureModal(null);
                  handleStartCountdown('with-audio');
                }}
                className="w-full min-h-[44px] rounded-full bg-[#C4F135] text-[#0B0F0C] text-xs font-bold cursor-pointer"
              >
                {!Capacitor.isNativePlatform()
                  ? 'Lanjutkan dengan Audio Web'
                  : 'Coba Lagi Dengan Lagu'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAudioFailureModal(null);
                  handleToggleExportAudioMode('silent');
                  handleStartCountdown('silent');
                }}
                className="w-full min-h-[44px] rounded-full bg-white/12 text-white text-xs font-semibold cursor-pointer"
              >
                Lanjut Tanpa Lagu
              </button>
              <button
                type="button"
                onClick={() => setAudioFailureModal(null)}
                className="w-full min-h-[40px] rounded-full text-white/60 hover:text-white text-xs cursor-pointer"
              >
                Batal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* v5.1 Lyrics Editor Modal integration */}
      <StudioLyricsEditorModal
        open={lyricEditorOpen}
        initialMode={lyricEditorMode}
        trackTitle={activeTrack?.title || 'Lagu'}
        artist={activeTrack?.artist || 'Artis'}
        clipStartSec={0}
        clipEndSec={clipSec}
        lines={lyricLines}
        origin={lyricOrigin ?? 'fallback-unsynced'}
        isUserEdited={lyricUserEdited}
        hasAutoSource={lyricHasAutoSource}
        playback={{
          isPlaying: player.isPlaying,
          getPlaybackTime: player.getPlaybackTime,
          seekTo: player.seekTo,
          togglePlayPause: player.togglePlayPause,
          getActiveAudioUrl: player.getActiveAudioUrl,
        }}
        onApply={(nextLines, nextOrigin, plainText) => {
          setLyricLines(nextLines);
          setLyricOrigin(nextOrigin);
          setLyricUserEdited(true);
          if (activeTrack) {
            void saveUserTrackLyrics(activeTrack.id, activeTrack.duration, {
              lines: nextLines,
              plainText: plainText ?? null,
              syncedRaw: null,
              origin: nextOrigin,
              originLabel: formatLyricOriginLabel(nextOrigin),
              confidence: nextOrigin === 'manual' ? 'high' : 'medium',
              isSynced: nextLines.length > 0,
              isApproximate: nextOrigin === 'whisper-auto' || nextOrigin === 'pasted-aligned',
            });
          }
          setLyricEditorOpen(false);
        }}
        onClose={() => setLyricEditorOpen(false)}
      />
    </div>
  );
};
