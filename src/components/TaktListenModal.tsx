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
  X,
} from 'lucide-react';
import { recognizeAudioSample, recognizeByLyrics } from '../services/musicEngine';
import type { DownloadState, RecognitionMatch, Track } from '../types/music';
import { formatDuration } from '../utils/dataTracker';
import { TrackArtwork } from './TrackArtwork';

interface TaktListenModalProps {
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

export const TaktListenModal: React.FC<TaktListenModalProps> = ({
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

      // Matte instrument screen
      ctx.fillStyle = '#09090B';
      ctx.fillRect(0, 0, w, h);

      // Precision vertical & horizontal graticule grid
      ctx.strokeStyle = 'rgba(244, 243, 239, 0.05)';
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
      ctx.strokeStyle = 'rgba(244, 243, 239, 0.14)';
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(w, midY);
      ctx.stroke();

      // Waveform trace
      ctx.lineWidth = 1.75;
      ctx.strokeStyle = analyzingMode ? '#8E8D8A' : '#FF4D2D';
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
    setStatusDetail('Mencocokkan potongan lirik melalui LRCLIB & katalog TAKT...');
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
    async (audioBlob: Blob | null, heardLyrics: string) => {
      if (cancelledRef.current) return;
      setPhase('analyzing');
      drawOscilloscopeFrame(null, true);
      setStatusDetail('Lapis 1 · Menganalisis sidik jari akustik (AudD)...');

      if (audioBlob && audioBlob.size > 1200) {
        try {
          const auddRes = await recognizeAudioSample(audioBlob);
          if (cancelledRef.current) return;
          if (auddRes.matched && auddRes.title) {
            setMatchResult({
              title: auddRes.title,
              artist: auddRes.artist || 'Unknown Artist',
              album: auddRes.album,
              method: 'audd',
              confidenceLabel: auddRes.confidenceLabel || 'Sidik Jari Akustik · AudD',
              tracks: auddRes.tracks,
            });
            setPhase('matched');
            return;
          }
          if (auddRes.quotaLimited) {
            setStatusDetail('Kuota trial publik sedang padat · Beralih ke Lapis 2 (LRCLIB)...');
          }
        } catch {
          // Proceed cleanly to Layer 2
        }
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
          cleanedTranscript
            ? `Belum ditemukan kecocokan presisi untuk "${cleanedTranscript}". Koreksi lirik di bawah atau rekam lebih dekat ke sumber suara.`
            : 'Sinyal input terlalu rendah atau belum dikenali. Dekatkan ke speaker atau masukkan penggalan lirik di bawah.'
        );
      }
    },
    [drawOscilloscopeFrame, runLyricFallbackSearch]
  );

  const startListening = useCallback(async () => {
    cancelledRef.current = false;
    releaseCaptureResources();
    onPauseCurrentBeforeListen?.();

    setErrorMsg(null);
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
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: true,
        },
      });
      if (cancelledRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      mediaStreamRef.current = stream;
      setPhase('listening');
      setStatusDetail('Merekam sampel akustik & transkripsi lirik langsung...');

      // Real-time Web Audio AnalyserNode feeding oscilloscope canvas & VU peak meter
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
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

      // Layer 2 Web Speech API Listener
      const SpeechCtor =
        (
          window as unknown as {
            SpeechRecognition?: new () => BrowserSpeechRecognition;
            webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
          }
        ).SpeechRecognition ||
        (
          window as unknown as {
            webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
          }
        ).webkitSpeechRecognition;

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
          releaseCaptureResources();
          if (!cancelledRef.current) {
            analyzeCapturedSample(blob, heard);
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
          releaseCaptureResources();
          if (!cancelledRef.current) {
            analyzeCapturedSample(null, heard);
          }
        }
      }, LISTEN_DURATION_SEC * 1000);
    } catch (err) {
      releaseCaptureResources();
      setPhase('error');
      const denied =
        err instanceof DOMException &&
        (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError');
      setErrorMsg(
        denied
          ? 'Izin mikrofon ditolak. Aktifkan izin mikrofon di perangkat, atau masukkan sepenggal lirik di bawah.'
          : 'Mikrofon tidak terdeteksi. Gunakan pencarian potongan lirik (LRCLIB) di bawah.'
      );
    }
  }, [
    analyzeCapturedSample,
    drawOscilloscopeFrame,
    onPauseCurrentBeforeListen,
    releaseCaptureResources,
  ]);

  const stopEarlyAndAnalyze = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
    } else {
      const heard = transcriptRef.current;
      releaseCaptureResources();
      analyzeCapturedSample(null, heard);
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
          aria-label="TAKT Listen — Pendeteksi Lagu"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <motion.div
            key="takt-listen-panel"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-[6px] bg-[#141417] border border-white/[0.1] shadow-2xl overflow-hidden"
          >
            {/* Instrument Header */}
            <div className="px-6 py-4 border-b border-white/[0.07] flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl font-semibold tracking-tight text-[#F4F3EF]">
                  TAKT Listen
                </h2>
                <p className="font-mono text-[11px] text-[#8E8D8A] mt-0.5">
                  Osiloskop Input · AudD &amp; LRCLIB
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup pendeteksi lagu"
                className="w-10 h-10 rounded-[4px] border border-white/[0.07] hover:border-white/[0.18] text-[#8E8D8A] hover:text-[#F4F3EF] flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="px-6 py-6 space-y-6 max-h-[80vh] overflow-y-auto">
              {/* Real-Time Hardware Oscilloscope + Segmented VU-Meter */}
              {(phase === 'listening' || phase === 'analyzing' || phase === 'idle') && (
                <div className="space-y-4">
                  {/* Top Metering Readout Strip */}
                  <div className="flex items-center justify-between font-mono text-[11px] tabular-nums">
                    <div className="flex items-center gap-2 text-[#F4F3EF]">
                      {phase === 'analyzing' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF4D2D]" />
                      ) : (
                        <span className="inline-block w-2 h-2 rounded-full bg-[#FF4D2D]" />
                      )}
                      <span>
                        {phase === 'analyzing'
                          ? 'Menganalisis sinyal...'
                          : `Sampling · 0${secondsLeft}.0 s`}
                      </span>
                    </div>
                    <span className="text-[#8E8D8A]">
                      {dbReadout <= -59 ? '-∞ dBFS' : `${dbReadout.toFixed(1)} dBFS`}
                    </span>
                  </div>

                  {/* Live Oscilloscope Well */}
                  <div className="rounded-[4px] border border-white/[0.08] bg-[#09090B] overflow-hidden">
                    <canvas
                      ref={scopeCanvasRef}
                      className="w-full h-[132px] block"
                      aria-label="Osiloskop gelombang input mikrofon real-time"
                    />
                  </div>

                  {/* Precision Horizontal VU-Meter with dB Scale */}
                  <div className="space-y-1.5">
                    <div
                      className="grid gap-[2px] h-3.5 bg-[#09090B] p-1 border border-white/[0.07] rounded-[3px]"
                      style={{ gridTemplateColumns: `repeat(${VU_SEGMENTS}, minmax(0, 1fr))` }}
                      aria-label="VU-meter level input mikrofon"
                    >
                      {Array.from({ length: VU_SEGMENTS }).map((_, i) => {
                        const isLit = i < activeSegments;
                        const isPeak = peakLevel > 0.04 && i === peakSegment;
                        const isHotZone = i >= Math.floor(VU_SEGMENTS * 0.78);
                        const isMidZone = i >= Math.floor(VU_SEGMENTS * 0.5);

                        let bg = 'rgba(244, 243, 239, 0.07)';
                        if (isPeak) {
                          bg = '#FF4D2D';
                        } else if (isLit) {
                          bg = isHotZone ? '#FF4D2D' : isMidZone ? '#F4F3EF' : '#8E8D8A';
                        }

                        return (
                          <span
                            key={i}
                            className="h-full rounded-[1px]"
                            style={{ backgroundColor: bg }}
                          />
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between font-mono text-[10px] tabular-nums text-[#5E5D5A] px-0.5">
                      <span>-48</span>
                      <span>-24</span>
                      <span>-12</span>
                      <span>-6</span>
                      <span className="text-[#FF4D2D]">0 dB</span>
                    </div>
                  </div>

                  <p className="text-xs text-[#8E8D8A] leading-relaxed">{statusDetail}</p>

                  {/* Live Captured Lyric Transcript */}
                  {liveTranscript && (
                    <div className="border-t border-white/[0.07] pt-3">
                      <p className="font-mono text-[10px] text-[#8E8D8A]">
                        Transkripsi Langsung
                      </p>
                      <p className="font-display text-lg italic text-[#F4F3EF] mt-1">
                        &ldquo;{liveTranscript}&rdquo;
                      </p>
                    </div>
                  )}

                  {phase === 'listening' && (
                    <div className="pt-1 flex justify-end">
                      <button
                        type="button"
                        onClick={stopEarlyAndAnalyze}
                        className="min-h-[40px] px-4 rounded-[4px] bg-[#F4F3EF] hover:bg-white text-[#0D0D0F] text-xs font-semibold transition-colors cursor-pointer"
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
                  <div className="border-b border-white/[0.07] pb-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-[#FF4D2D]">
                        {matchResult.confidenceLabel}
                      </span>
                      <button
                        type="button"
                        onClick={startListening}
                        className="inline-flex items-center gap-1.5 text-xs text-[#8E8D8A] hover:text-[#F4F3EF] cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Dengar Lagi</span>
                      </button>
                    </div>

                    <h3 className="font-display text-2xl font-semibold text-[#F4F3EF]">
                      {matchResult.title}
                    </h3>
                    <p className="text-sm text-[#8E8D8A]">
                      {matchResult.artist}
                      {matchResult.album ? ` · ${matchResult.album}` : ''}
                    </p>

                    {matchResult.matchedSnippet && (
                      <p className="pt-1 font-display text-base italic text-[#F4F3EF]/80">
                        &ldquo;{matchResult.matchedSnippet}&rdquo;
                      </p>
                    )}
                  </div>

                  {matchResult.tracks.length > 0 ? (
                    <div className="space-y-1">
                      <p className="font-mono text-[11px] text-[#8E8D8A] pb-1">
                        Siap Diputar Durasi Penuh
                      </p>
                      {matchResult.tracks.slice(0, 3).map((track) => {
                        const active = currentTrack?.id === track.id;
                        const saved = offlineIds.has(track.id);
                        const dl = downloads[track.id];

                        return (
                          <div
                            key={track.id}
                            className="py-2.5 border-b border-white/[0.07] last:border-b-0 flex items-center gap-3"
                          >
                            <TrackArtwork
                              track={track}
                              extraDataSaver={extraDataSaver}
                              isOfflineSaved={saved}
                              isActive={active}
                              className="w-11 h-11 rounded-[3px] border border-white/[0.08] shrink-0"
                            />

                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium text-[#F4F3EF] truncate">
                                {track.title}
                              </p>
                              <p className="text-xs text-[#8E8D8A] truncate">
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
                                className="min-h-[38px] px-3.5 rounded-[4px] bg-[#FF4D2D] hover:bg-[#FF6245] text-[#0D0D0F] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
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
                                  className="w-9 h-9 rounded-[4px] border border-[#FF4D2D]/40 text-[#FF4D2D] flex items-center justify-center"
                                >
                                  <Check className="w-4 h-4" />
                                </span>
                              ) : dl?.status === 'downloading' ? (
                                <span className="w-9 h-9 rounded-[4px] border border-white/[0.08] text-[#FF4D2D] font-mono text-[10px] tabular-nums flex items-center justify-center">
                                  {dl.progress}%
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onDownloadTrack(track)}
                                  title="Simpan Offline"
                                  aria-label={`Simpan offline ${track.title}`}
                                  className="w-9 h-9 rounded-[4px] border border-white/[0.08] hover:border-[#FF4D2D] text-[#8E8D8A] hover:text-[#F4F3EF] flex items-center justify-center transition-colors cursor-pointer"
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
                    <p className="text-xs text-[#8E8D8A]">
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
                    <div className="w-10 h-10 rounded-[4px] border border-white/[0.08] bg-[#09090B] flex items-center justify-center text-[#FF4D2D] shrink-0">
                      {phase === 'error' ? (
                        <MicOff className="w-4 h-4" />
                      ) : (
                        <AudioLines className="w-4 h-4" />
                      )}
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-[#F4F3EF]">
                        {phase === 'error'
                          ? 'Akses Mikrofon Tidak Aktif'
                          : 'Lagu Belum Terdeteksi'}
                      </p>
                      <p className="text-xs text-[#8E8D8A] leading-relaxed">
                        {errorMsg || statusDetail}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={startListening}
                    className="min-h-[40px] px-4 rounded-[4px] bg-[#FF4D2D] hover:bg-[#FF6245] text-[#0D0D0F] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Rekam Ulang</span>
                  </button>
                </div>
              )}

              {/* Always-Available Layer 2 Lyric Matcher */}
              <form
                onSubmit={handleManualLyricSubmit}
                className="pt-5 border-t border-white/[0.07] space-y-2.5"
              >
                <label
                  htmlFor="takt-listen-lyric-input"
                  className="block text-xs font-medium text-[#8E8D8A]"
                >
                  Atau cocokkan lewat sepenggal lirik (LRCLIB)
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-[#5E5D5A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="takt-listen-lyric-input"
                      type="text"
                      value={manualLyricInput}
                      onChange={(e) => setManualLyricInput(e.target.value)}
                      placeholder="Ketik penggalan lirik yang terdengar..."
                      maxLength={180}
                      className="w-full h-10 pl-9 pr-3 rounded-[4px] bg-[#09090B] border border-white/[0.08] focus:border-[#FF4D2D] text-xs text-[#F4F3EF] placeholder:text-[#5E5D5A] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={manualLyricInput.trim().length < 3 || phase === 'analyzing'}
                    className="h-10 px-4 rounded-[4px] bg-[#F4F3EF] hover:bg-white disabled:opacity-35 text-[#0D0D0F] text-xs font-semibold transition-colors cursor-pointer shrink-0"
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
