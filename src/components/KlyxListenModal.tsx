import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AudioLines,
  Check,
  Download,
  Loader2,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { openAndroidAppSettings } from '../lib/mediaLifecycle';
import { isNativeAndroidPlayerAvailable } from '../player/engine/nativeAndroid';
import { recognizeAudioSample, recognizeByLyrics } from '../services/musicEngine';
import {
  formatMicPermissionError,
  probeListenCapabilities,
  runThreeLayerListen,
  validateAudioSample,
  type ListenCapabilities,
  type ListenDiagnosticEntry,
} from '../services/listenEngine';
import {
  acquireMicStreamWithFallback,
  createMicMetricsTracker,
  listAudioInputDevices,
  type AudioInputDevice,
} from '../services/micCapture';
import {
  addListenHistoryEntry,
  loadListenHistory,
  type ListenHistoryEntry,
} from '../services/listenHistory';
import type { DownloadState, RecognitionMatch, Track } from '../types/music';
import { formatDuration } from '../utils/dataTracker';
import { TrackArtwork } from './TrackArtwork';

interface KlyxListenModalProps {
  open: boolean;
  extraDataSaver: boolean;
  currentTrack: Track | null;
  isPlaying: boolean;
  offlineIds: Set<string>;
  downloads: Record<string, DownloadState>;
  onClose: () => void;
  onPlayTrack: (track: Track, contextList?: Track[]) => void;
  onTogglePlayPause: () => void;
  onDownloadTrack: (track: Track) => void;
  onPauseCurrentBeforeListen?: () => void;
}

type ListenPhase = 'idle' | 'listening' | 'analyzing' | 'matched' | 'not-found' | 'error';

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

const LISTEN_DURATION_SEC = 6;
const VU_SEGMENTS = 28;

export const KlyxListenModal: React.FC<KlyxListenModalProps> = ({
  open,
  extraDataSaver,
  currentTrack,
  isPlaying,
  offlineIds,
  downloads,
  onClose,
  onPlayTrack,
  onTogglePlayPause,
  onDownloadTrack,
  onPauseCurrentBeforeListen,
}) => {
  const [phase, setPhase] = useState<ListenPhase>('idle');
  const [secondsLeft, setSecondsLeft] = useState(LISTEN_DURATION_SEC);
  const [micLevel, setMicLevel] = useState(0);
  const [peakLevel, setPeakLevel] = useState(0);
  const [dbReadout, setDbReadout] = useState(-60);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [manualLyricInput, setManualLyricInput] = useState('');
  const [statusDetail, setStatusDetail] = useState('');
  const [matchResult, setMatchResult] = useState<RecognitionMatch | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [micPermanentlyDenied, setMicPermanentlyDenied] = useState(false);
  const [pauseBeforeListen, setPauseBeforeListen] = useState(true);
  const [listenDiagnostics, setListenDiagnostics] = useState<ListenDiagnosticEntry[]>([]);
  const [audioDevices, setAudioDevices] = useState<AudioInputDevice[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [listenHistory, setListenHistory] = useState<ListenHistoryEntry[]>(() => loadListenHistory());
  const [capabilities, setCapabilities] = useState<ListenCapabilities>({
    acoustIdServerReady: false,
    auddServerReady: false,
    speechRecognitionAvailable: false,
    chromaprintWasmAvailable: false,
  });

  useEffect(() => {
    if (!open) return;
    let active = true;
    void probeListenCapabilities().then((caps) => {
      if (active) setCapabilities(caps);
    });
    void listAudioInputDevices().then((devs) => {
      if (active) setAudioDevices(devs);
    });
    setListenHistory(loadListenHistory());
    return () => {
      active = false;
    };
  }, [open]);

  const metricsTrackerRef = useRef(createMicMetricsTracker());

  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number>(0);
  const countdownTimerRef = useRef<number | null>(null);
  const stopTimeoutRef = useRef<number | null>(null);
  const speechRef = useRef<BrowserSpeechRecognition | null>(null);
  const transcriptRef = useRef<string>('');
  const cancelledRef = useRef<boolean>(false);

  const releaseCaptureResources = useCallback(() => {
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (countdownTimerRef.current) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    if (stopTimeoutRef.current) {
      window.clearTimeout(stopTimeoutRef.current);
      stopTimeoutRef.current = null;
    }
    if (speechRef.current) {
      try {
        speechRef.current.onresult = null;
        speechRef.current.onerror = null;
        speechRef.current.stop();
      } catch {
        // Ignore
      }
      speechRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // Ignore
      }
    }
    recorderRef.current = null;

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setMicLevel(0);
    setPeakLevel(0);
    setDbReadout(-60);
  }, []);

  const drawOscilloscopeFrame = useCallback(
    (samples: Uint8Array | null, analyzingMode: boolean) => {
      const canvas = scopeCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(200, Math.floor(rect.width));
      const h = Math.max(100, Math.floor(rect.height));

      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      // Matte dark-green instrument screen
      ctx.fillStyle = '#0D0D0D';
      ctx.fillRect(0, 0, w, h);

      // Precision vertical & horizontal graticule grid
      ctx.strokeStyle = 'rgba(245, 247, 245, 0.05)';
      ctx.lineWidth = 1;
      const cols = 8;
      for (let c = 1; c < cols; c++) {
        const x = Math.round((w * c) / cols) + 0.5;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      const rows = 4;
      for (let r = 1; r < rows; r++) {
        const y = Math.round((h * r) / rows) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // Center 0V axis line
      const midY = Math.round(h / 2) + 0.5;
      ctx.strokeStyle = 'rgba(245, 247, 245, 0.14)';
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(w, midY);
      ctx.stroke();

      // Waveform trace (Lime accent)
      ctx.lineWidth = 2;
      ctx.strokeStyle = analyzingMode ? '#A1A1AA' : '#FFFFFF';
      ctx.beginPath();

      if (samples && samples.length > 0 && !analyzingMode) {
        const sliceW = w / (samples.length - 1);
        for (let i = 0; i < samples.length; i++) {
          const normalized = (samples[i] - 128) / 128;
          const amplified = Math.max(-0.92, Math.min(0.92, normalized * 2.2));
          const x = i * sliceW;
          const y = midY + amplified * (h * 0.44);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
      } else {
        ctx.moveTo(0, midY);
        ctx.lineTo(w, midY);
      }

      ctx.stroke();
      ctx.restore();
    },
    []
  );

  const runLyricFallbackSearch = useCallback(async (phrase: string) => {
    const clean = phrase.trim();
    if (clean.length < 3) return false;
    setStatusDetail('Mencocokkan potongan lirik melalui LRCLIB & katalog ReFourX...');
    try {
      const lrcRes = await recognizeByLyrics(clean);
      if (cancelledRef.current) return false;
      if (lrcRes.matched && lrcRes.title) {
        setMatchResult({
          title: lrcRes.title,
          artist: lrcRes.artist || 'Unknown Artist',
          album: lrcRes.album,
          method: lrcRes.method || 'lrclib',
          confidenceLabel: lrcRes.confidenceLabel || 'Pencocokan Lirik · LRCLIB',
          matchedSnippet: lrcRes.matchedSnippet,
          tracks: lrcRes.tracks,
        });
        setPhase('matched');
        return true;
      }
    } catch {
      // Handled by caller
    }
    return false;
  }, []);

  const analyzeCapturedSample = useCallback(
    async (
      audioBlob: Blob | null,
      heardLyrics: string,
      capturedDurationSec: number,
      capturedPeakDb: number
    ) => {
      if (cancelledRef.current) return;
      setPhase('analyzing');
      drawOscilloscopeFrame(null, true);
      setStatusDetail('Menjalankan analisis 3 lapis (AcoustID · Lirik LRCLIB · AudD opsional)...');

      const sampleCheck = validateAudioSample(capturedDurationSec, capturedPeakDb);
      const pipeline = await runThreeLayerListen({
        transcript: heardLyrics,
        capabilities,
        runAudD:
          capabilities.auddServerReady && audioBlob && audioBlob.size > 1200 && sampleCheck.valid
            ? async () => {
                const res = await recognizeAudioSample(audioBlob);
                return {
                  matched: Boolean(res.matched),
                  title: res.title,
                  artist: res.artist,
                  tracks: res.tracks,
                };
              }
            : undefined,
      });

      if (cancelledRef.current) return;
      setListenDiagnostics(pipeline.diagnostics);

      if (pipeline.matched && pipeline.topCandidates[0]) {
        const best = pipeline.topCandidates[0];
        const methodKey = pipeline.matchedMethod === 'audd' ? 'audd' : 'lrclib';
        setListenHistory(
          addListenHistoryEntry({
            title: best.title,
            artist: best.artist,
            album: best.album,
            method: methodKey,
            videoId: pipeline.tracks[0]?.videoId,
          })
        );
        if (pipeline.tracks.length > 0) {
          setMatchResult({
            title: best.title,
            artist: best.artist,
            album: best.album,
            method: methodKey,
            confidenceLabel:
              methodKey === 'audd'
                ? 'Sidik Jari Akustik · AudD'
                : 'Pencocokan Lirik · LRCLIB',
            matchedSnippet: best.snippet,
            tracks: pipeline.tracks,
          });
          setPhase('matched');
          return;
        }
        const hit = await runLyricFallbackSearch(`${best.title} ${best.artist}`);
        if (hit || cancelledRef.current) return;
      }

      const cleanedTranscript = heardLyrics.trim();
      if (cleanedTranscript.length >= 3) {
        const hit = await runLyricFallbackSearch(cleanedTranscript);
        if (hit || cancelledRef.current) return;
        setManualLyricInput(cleanedTranscript);
      }

      if (!cancelledRef.current) {
        setPhase('not-found');
        setStatusDetail(
          !sampleCheck.valid && !cleanedTranscript
            ? sampleCheck.reason || 'Sinyal input terlalu rendah.'
            : cleanedTranscript
              ? `Belum ditemukan kecocokan presisi untuk "${cleanedTranscript}". Koreksi lirik di bawah atau rekam lebih dekat.`
              : 'Belum dikenali. Dekatkan ke speaker atau masukkan penggalan lirik di bawah.'
        );
      }
    },
    [capabilities, drawOscilloscopeFrame, runLyricFallbackSearch]
  );

  const startListening = useCallback(async () => {
    cancelledRef.current = false;
    releaseCaptureResources();
    if (pauseBeforeListen) {
      onPauseCurrentBeforeListen?.();
    }

    setErrorMsg(null);
    setMicPermanentlyDenied(false);
    setMatchResult(null);
    setLiveTranscript('');
    transcriptRef.current = '';
    setSecondsLeft(LISTEN_DURATION_SEC);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setPhase('error');
      setErrorMsg(
        'Perangkat ini tidak menyediakan akses mikrofon langsung. Anda dapat mencari lewat sepenggal lirik di bawah.'
      );
      return;
    }

    try {
      const { stream } = await acquireMicStreamWithFallback(selectedDeviceId || undefined);
      if (cancelledRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      mediaStreamRef.current = stream;
      metricsTrackerRef.current.start(Date.now());
      setPhase('listening');
      setStatusDetail('Merekam sampel akustik & transkripsi lirik langsung...');

      // Refresh labeled device list after mic permission granted
      void listAudioInputDevices().then(setAudioDevices);

      // Real-time Web Audio AnalyserNode feeding oscilloscope canvas & VU peak meter
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        if (ctx.state === 'suspended') {
          void ctx.resume().catch(() => {});
        }
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.72;
        source.connect(analyser);
        audioCtxRef.current = ctx;

        const data = new Uint8Array(analyser.fftSize);
        let smoothLevel = 0;
        let heldPeak = 0;
        let frameCount = 0;

        const pump = () => {
          analyser.getByteTimeDomainData(data);
          drawOscilloscopeFrame(data, false);

          let sumSq = 0;
          for (let i = 0; i < data.length; i++) {
            const v = (data[i] - 128) / 128;
            sumSq += v * v;
          }
          const rms = Math.sqrt(sumSq / data.length);
          const db = rms > 0.0005 ? Math.max(-60, Math.min(0, 20 * Math.log10(rms))) : -60;
          metricsTrackerRef.current.recordSampleDb(db);
          const boosted = Math.min(1, rms * 4.5);
          smoothLevel = smoothLevel * 0.7 + boosted * 0.3;
          heldPeak = smoothLevel > heldPeak ? smoothLevel : Math.max(0, heldPeak - 0.008);

          frameCount++;
          if (frameCount % 2 === 0) {
            setMicLevel(smoothLevel);
            setPeakLevel(heldPeak);
            setDbReadout(db);
          }

          rafRef.current = window.requestAnimationFrame(pump);
        };
        rafRef.current = window.requestAnimationFrame(pump);
      }

      // Layer 2 Web Speech API Listener (skip concurrent launch on Android WebView to avoid mic contention)
      const SpeechCtor =
        !isNativeAndroidPlayerAvailable()
          ? (
              window as unknown as {
                SpeechRecognition?: new () => BrowserSpeechRecognition;
                webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
              }
            ).SpeechRecognition ||
            (
              window as unknown as {
                webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
              }
            ).webkitSpeechRecognition
          : undefined;

      if (SpeechCtor) {
        try {
          const recog = new SpeechCtor();
          recog.continuous = true;
          recog.interimResults = true;
          recog.lang = navigator.language || 'en-US';
          recog.onresult = (event) => {
            const parts: string[] = [];
            for (let i = 0; i < event.results.length; i++) {
              const seg = event.results[i]?.[0]?.transcript;
              if (seg) parts.push(seg.trim());
            }
            const joined = parts.join(' ').trim();
            if (joined) {
              transcriptRef.current = joined;
              setLiveTranscript(joined);
            }
          };
          recog.onerror = () => {};
          recog.start();
          speechRef.current = recog;
        } catch {
          // Optional
        }
      }

      // Layer 1 MediaRecorder
      chunksRef.current = [];
      let recorder: MediaRecorder | null = null;
      if (typeof MediaRecorder !== 'undefined') {
        const mimeCandidates = [
          'audio/webm;codecs=opus',
          'audio/webm',
          'audio/mp4',
          'audio/ogg',
        ];
        const chosenMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m));
        recorder = chosenMime
          ? new MediaRecorder(stream, { mimeType: chosenMime })
          : new MediaRecorder(stream);

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
        };

        recorder.onstop = () => {
          const blob =
            chunksRef.current.length > 0
              ? new Blob(chunksRef.current, { type: recorder?.mimeType || 'audio/webm' })
              : null;
          const heard = transcriptRef.current;
          const metrics = metricsTrackerRef.current.snapshot(Date.now());
          releaseCaptureResources();
          if (!cancelledRef.current) {
            void analyzeCapturedSample(blob, heard, metrics.durationSec, metrics.peakDb);
          }
        };

        recorder.start(500);
        recorderRef.current = recorder;
      }

      const startedAt = Date.now();
      countdownTimerRef.current = window.setInterval(() => {
        const elapsed = (Date.now() - startedAt) / 1000;
        setSecondsLeft(Math.max(0, Math.ceil(LISTEN_DURATION_SEC - elapsed)));
      }, 200);

      stopTimeoutRef.current = window.setTimeout(() => {
        if (recorderRef.current && recorderRef.current.state === 'recording') {
          recorderRef.current.stop();
        } else {
          const heard = transcriptRef.current;
          const metrics = metricsTrackerRef.current.snapshot(Date.now());
          releaseCaptureResources();
          if (!cancelledRef.current) {
            void analyzeCapturedSample(null, heard, metrics.durationSec, metrics.peakDb);
          }
        }
      }, LISTEN_DURATION_SEC * 1000);
    } catch (err) {
      releaseCaptureResources();
      setPhase('error');
      const formatted = formatMicPermissionError(err);
      setMicPermanentlyDenied(formatted.permanentlyDenied);
      setErrorMsg(formatted.message);
      return;
    }
  }, [analyzeCapturedSample, drawOscilloscopeFrame, onPauseCurrentBeforeListen, pauseBeforeListen, releaseCaptureResources, selectedDeviceId]);

  const stopEarlyAndAnalyze = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
    } else {
      const heard = transcriptRef.current;
      const metrics = metricsTrackerRef.current.snapshot(Date.now());
      releaseCaptureResources();
      void analyzeCapturedSample(null, heard, metrics.durationSec, metrics.peakDb);
    }
  }, [analyzeCapturedSample, releaseCaptureResources]);

  const handleManualLyricSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = manualLyricInput.trim();
    if (clean.length < 3) return;
    cancelledRef.current = false;
    setErrorMsg(null);
    setPhase('analyzing');
    const hit = await runLyricFallbackSearch(clean);
    if (!hit && !cancelledRef.current) {
      setPhase('not-found');
      setStatusDetail(
        `Tidak ditemukan lagu dengan potongan lirik "${clean}". Coba gunakan frasa chorus yang lebih dikenal.`
      );
    }
  };

  useEffect(() => {
    if (open) {
      startListening();
    } else {
      cancelledRef.current = true;
      releaseCaptureResources();
      setPhase('idle');
      setMatchResult(null);
      setLiveTranscript('');
      setErrorMsg(null);
    }
    return () => {
      cancelledRef.current = true;
      releaseCaptureResources();
    };
  }, [open, releaseCaptureResources, startListening]);

  const activeSegments = Math.round(micLevel * VU_SEGMENTS);
  const peakSegment = Math.min(VU_SEGMENTS - 1, Math.round(peakLevel * VU_SEGMENTS));

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="takt-listen-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label="ReFourX Listen — Pendeteksi Lagu"
          className="fixed inset-0 z-[74] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4"
        >
          <motion.div
            key="takt-listen-panel"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg rounded-t-[28px] sm:rounded-[28px] bg-[#0F1410] border-t sm:border border-white/[0.08] shadow-[0_30px_90px_rgba(0,0,0,0.85)] overflow-hidden"
          >
            <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
              <div className="w-10 h-1 rounded-full bg-white/15" />
            </div>

            {/* Instrument Header */}
            <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#C4F135]" aria-hidden="true" />
                  <h2 className="font-display text-xl font-bold tracking-tight text-[#F4F7F4]">
                    ReFourX Listen
                  </h2>
                </div>
                <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-[#8E9690] mt-0.5">
                  Radar Akustik · Osiloskop · AudD &amp; LRCLIB
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup pendeteksi lagu"
                className="w-10 h-10 rounded-full bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] text-[#8E9690] hover:text-[#F4F7F4] flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="px-6 py-6 space-y-6 max-h-[80vh] overflow-y-auto">
              {/* Real-Time Concentric Acoustic Radar + Hardware Oscilloscope + Segmented VU-Meter */}
              {(phase === 'listening' || phase === 'analyzing' || phase === 'idle') && (
                <div className="space-y-4">
                  {/* Top Metering Readout Strip */}
                  <div className="flex items-center justify-between font-mono text-[11px] tabular-nums">
                    <div className="flex items-center gap-2 text-[#F4F7F4]">
                      {phase === 'analyzing' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C4F135]" />
                      ) : (
                        <span className="inline-block w-2 h-2 rounded-full bg-[#C4F135] animate-pulse" />
                      )}
                      <span>
                        {phase === 'analyzing'
                          ? 'Menganalisis sinyal...'
                          : `Sampling · 0${secondsLeft}.0 s`}
                      </span>
                    </div>
                    <span className="text-[#8E9690]">
                      {dbReadout <= -59 ? '-∞ dBFS' : `${dbReadout.toFixed(1)} dBFS`}
                    </span>
                  </div>

                  {/* Concentric Acoustic Radar + Live Oscilloscope Well */}
                  <div className="relative rounded-2xl border border-white/[0.08] bg-[#0B0F0C] overflow-hidden">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 flex items-center justify-center"
                    >
                      <span className="absolute w-24 h-24 rounded-full border border-white/[0.06]" />
                      <span className="absolute w-44 h-44 rounded-full border border-white/[0.05]" />
                      <span className="absolute w-64 h-64 rounded-full border border-white/[0.04]" />
                      <span className="absolute inset-x-0 top-1/2 h-px bg-white/[0.05]" />
                      <span className="absolute inset-y-0 left-1/2 w-px bg-white/[0.05]" />
                    </div>
                    <canvas
                      ref={scopeCanvasRef}
                      className="relative z-10 w-full h-[144px] block"
                      aria-label="Osiloskop gelombang input mikrofon real-time"
                    />
                  </div>

                  {/* Precision Horizontal VU-Meter with dB Scale */}
                  <div className="space-y-1.5">
                    <div
                      className="grid gap-[2px] h-4 bg-[#0B0F0C] p-1 border border-white/[0.08] rounded-full overflow-hidden"
                      style={{ gridTemplateColumns: `repeat(${VU_SEGMENTS}, minmax(0, 1fr))` }}
                      aria-label="VU-meter level input mikrofon"
                    >
                      {Array.from({ length: VU_SEGMENTS }).map((_, i) => {
                        const isLit = i < activeSegments;
                        const isPeak = peakLevel > 0.04 && i === peakSegment;
                        const isHotZone = i >= Math.floor(VU_SEGMENTS * 0.78);
                        const isMidZone = i >= Math.floor(VU_SEGMENTS * 0.5);

                        let bg = 'rgba(244, 247, 244, 0.07)';
                        if (isPeak) {
                          bg = '#F59E0B';
                        } else if (isLit) {
                          bg = isHotZone ? '#F59E0B' : isMidZone ? '#C4F135' : '#6D7771';
                        }

                        return (
                          <span
                            key={i}
                            className="h-full rounded-[2px]"
                            style={{ backgroundColor: bg }}
                          />
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between font-mono text-[10px] tabular-nums text-[#636C66] px-1">
                      <span>-48</span>
                      <span>-24</span>
                      <span>-12</span>
                      <span>-6</span>
                      <span className="text-[#C4F135]">0 dB</span>
                    </div>
                  </div>

                  <p className="text-xs text-[#8E9690] leading-relaxed">{statusDetail}</p>

                  {/* Live Captured Lyric Transcript */}
                  {liveTranscript && (
                    <div className="border-t border-white/[0.08] pt-3">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-[#8E9690]">
                        Transkripsi Langsung
                      </p>
                      <p className="font-display text-lg italic text-[#F4F7F4] mt-1">
                        &ldquo;{liveTranscript}&rdquo;
                      </p>
                    </div>
                  )}

                  {phase === 'listening' && (
                    <div className="pt-1 flex justify-end">
                      <button
                        type="button"
                        onClick={stopEarlyAndAnalyze}
                        className="min-h-[42px] px-5 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-bold transition-colors cursor-pointer"
                      >
                        Analisis Sekarang
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Matched Result View */}
              {phase === 'matched' && matchResult && (
                <div className="space-y-5">
                  <div className="border-b border-white/[0.08] pb-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-[#C4F135]">
                        {matchResult.confidenceLabel}
                      </span>
                      <button
                        type="button"
                        onClick={startListening}
                        className="inline-flex items-center gap-1.5 text-xs text-[#8E9690] hover:text-[#F4F7F4] cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Dengar Lagi</span>
                      </button>
                    </div>

                    <h3 className="font-display text-2xl font-bold text-[#F4F7F4]">
                      {matchResult.title}
                    </h3>
                    <p className="text-sm text-[#8E9690]">
                      {matchResult.artist}
                      {matchResult.album ? ` · ${matchResult.album}` : ''}
                    </p>

                    {matchResult.matchedSnippet && (
                      <p className="pt-1 font-display text-base italic text-[#F4F7F4]/80">
                        &ldquo;{matchResult.matchedSnippet}&rdquo;
                      </p>
                    )}
                  </div>

                  {matchResult.tracks.length > 0 ? (
                    <div className="space-y-2">
                      <p className="font-mono text-[11px] text-[#8E9690] pb-1">
                        Siap Diputar Durasi Penuh
                      </p>
                      {matchResult.tracks.slice(0, 3).map((track) => {
                        const active = currentTrack?.id === track.id;
                        const saved = offlineIds.has(track.id);
                        const dl = downloads[track.id];

                        return (
                          <div
                            key={track.id}
                            className="p-2.5 rounded-2xl bg-[#121713] border border-white/[0.08] flex items-center gap-3"
                          >
                            <TrackArtwork
                              track={track}
                              extraDataSaver={extraDataSaver}
                              isOfflineSaved={saved}
                              isActive={active}
                              className="w-11 h-11 rounded-xl shrink-0"
                            />

                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold text-[#F4F7F4] truncate">
                                {track.title}
                              </p>
                              <p className="text-xs text-[#8E9690] truncate">
                                {track.artist} ·{' '}
                                <span className="font-mono tabular-nums">
                                  {formatDuration(track.duration)}
                                </span>
                              </p>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  if (active) onTogglePlayPause();
                                  else onPlayTrack(track, matchResult.tracks);
                                }}
                                className="min-h-[38px] px-4 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                              >
                                {active && isPlaying ? (
                                  <>
                                    <Pause className="w-3.5 h-3.5 fill-current" />
                                    <span>Jeda</span>
                                  </>
                                ) : (
                                  <>
                                    <Play className="w-3.5 h-3.5 fill-current" />
                                    <span>Putar</span>
                                  </>
                                )}
                              </button>

                              {saved ? (
                                <span
                                  title="Tersimpan Offline"
                                  className="w-9 h-9 rounded-full bg-[var(--takt-accent-soft)] border border-[var(--takt-accent)]/35 text-[var(--takt-accent)] flex items-center justify-center"
                                >
                                  <Check className="w-4 h-4" />
                                </span>
                              ) : dl?.status === 'downloading' ? (
                                <span className="w-9 h-9 rounded-full border border-white/[0.08] text-[var(--takt-accent)] font-mono text-[10px] tabular-nums flex items-center justify-center">
                                  {dl.progress}%
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onDownloadTrack(track)}
                                  title="Simpan Offline"
                                  aria-label={`Simpan offline ${track.title}`}
                                  className="w-9 h-9 rounded-full border border-white/[0.08] hover:border-[var(--takt-accent)] text-white/60 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                                >
                                  <Download className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-[#A1A1AA]">
                      Lagu teridentifikasi, namun belum ada stream langsung yang cocok. Coba cari
                      judulnya di menu Eksplorasi.
                    </p>
                  )}
                </div>
              )}

              {/* Error or Not-Found Feedback */}
              {(phase === 'error' || phase === 'not-found') && (
                <div className="py-2 space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-full border border-[var(--takt-accent)]/25 bg-[var(--takt-accent-soft)] flex items-center justify-center text-[var(--takt-accent)] shrink-0">
                      {phase === 'error' ? (
                        <MicOff className="w-4 h-4" />
                      ) : (
                        <AudioLines className="w-4 h-4" />
                      )}
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-[#FFFFFF]">
                        {phase === 'error'
                          ? 'Akses Mikrofon Tidak Aktif'
                          : 'Lagu Belum Terdeteksi'}
                      </p>
                      <p className="text-xs text-[#A1A1AA] leading-relaxed">
                        {errorMsg || statusDetail}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={startListening}
                      className="min-h-[42px] px-5 rounded-full bg-[var(--takt-accent)] text-[#090909] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Rekam Ulang</span>
                    </button>
                    {phase === 'error' && isNativeAndroidPlayerAvailable() && (
                      <button
                        type="button"
                        onClick={openAndroidAppSettings}
                        className="min-h-[42px] px-4 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                      >
                        <Settings className="w-3.5 h-3.5 text-[var(--takt-accent)]" />
                        <span>{micPermanentlyDenied ? 'Buka Pengaturan' : 'Pengaturan Izin'}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Listen Controls, Mic Picker, History & 3-Layer Diagnostics Panel */}
              <div className="pt-4 border-t border-white/[0.06] space-y-2.5">
                <label className="flex items-center justify-between gap-2 text-xs text-[#A1A1AA] cursor-pointer">
                  <span>Jeda musik saat mendengarkan</span>
                  <input
                    type="checkbox"
                    checked={pauseBeforeListen}
                    onChange={(e) => setPauseBeforeListen(e.target.checked)}
                    className="accent-[var(--takt-accent)] w-4 h-4 cursor-pointer"
                  />
                </label>
                {audioDevices.length > 1 && (
                  <label className="flex items-center justify-between gap-2 text-xs text-[#A1A1AA]">
                    <span>Input Mikrofon</span>
                    <select
                      value={selectedDeviceId}
                      onChange={(e) => setSelectedDeviceId(e.target.value)}
                      className="max-w-[200px] h-8 px-2.5 rounded-lg bg-[#141414] border border-white/[0.10] text-xs text-[#FFFFFF]"
                    >
                      <option value="">Default Sistem</option>
                      {audioDevices.map((d) => (
                        <option key={d.deviceId} value={d.deviceId}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {listenHistory.length > 0 && (
                  <div className="rounded-xl bg-[#0D130E] border border-white/[0.07] p-2.5 space-y-1">
                    <p className="text-[10px] font-mono uppercase tracking-wider text-white/45">
                      Riwayat ReFourX Listen ({listenHistory.length})
                    </p>
                    {listenHistory.slice(0, 3).map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-white/85 truncate">{item.title} — {item.artist}</span>
                        <span className="font-mono text-[10px] text-white/40 shrink-0">{item.method}</span>
                      </div>
                    ))}
                  </div>
                )}
                {listenDiagnostics.length > 0 && (
                  <div className="rounded-xl bg-[#0D130E] border border-white/[0.07] p-2.5 space-y-1.5">
                    <p className="text-[10px] font-mono uppercase tracking-wider text-white/45">
                      Diagnostik ReFourX Listen
                    </p>
                    {listenDiagnostics.map((d) => (
                      <div key={d.layer} className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-white/80 truncate">{d.label}</span>
                        <span className="font-mono text-[10px] text-white/50 shrink-0">
                          {d.status} · {d.elapsedMs}ms
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Always-Available Layer 2 Lyric Matcher */}
              <form
                onSubmit={handleManualLyricSubmit}
                className="pt-5 border-t border-white/[0.06] space-y-2.5"
              >
                <label
                  htmlFor="takt-listen-lyric-input"
                  className="block text-xs font-medium text-[#A1A1AA]"
                >
                  Atau cocokkan lewat sepenggal lirik (LRCLIB)
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="takt-listen-lyric-input"
                      type="text"
                      value={manualLyricInput}
                      onChange={(e) => setManualLyricInput(e.target.value)}
                      placeholder="Ketik penggalan lirik yang terdengar..."
                      maxLength={180}
                      className="w-full h-10 pl-10 pr-3 rounded-full bg-[#141414] border border-white/[0.08] focus:border-[var(--takt-accent)] text-xs text-[#FFFFFF] placeholder:text-white/35 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={manualLyricInput.trim().length < 3 || phase === 'analyzing'}
                    className="h-10 px-4 rounded-full bg-[#FFFFFF] hover:bg-white disabled:opacity-35 text-[#090909] text-xs font-semibold transition-colors cursor-pointer shrink-0"
                  >
                    Cocokkan
                  </button>
                </div>
              </form>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
