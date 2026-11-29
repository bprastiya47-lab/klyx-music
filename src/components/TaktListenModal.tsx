import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AudioLines,
  Check,
  Download,
  Loader2,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Search,
  Sparkles,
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
  const [liveTranscript, setLiveTranscript] = useState('');
  const [manualLyricInput, setManualLyricInput] = useState('');
  const [statusDetail, setStatusDetail] = useState('');
  const [matchResult, setMatchResult] = useState<RecognitionMatch | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
  }, []);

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
          confidenceLabel: lrcRes.confidenceLabel || 'Pencocokan Lirik (LRCLIB)',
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
      setStatusDetail('Lapis 1 · Menganalisis sidik jari akustik (AudD)...');

      // Layer 1: AudD Public Trial Acoustic Fingerprinting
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
              confidenceLabel: auddRes.confidenceLabel || 'Sidik Jari Akustik (AudD)',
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

      // Layer 2: Speech-to-Lyric & Melody Phrase Fallback (Web Speech API -> LRCLIB)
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
            ? `Belum ditemukan kecocokan presisi untuk "${cleanedTranscript}". Coba koreksi lirik di bawah atau rekam lebih dekat ke sumber suara.`
            : 'Audio sekitar terlalu pelan atau belum dikenali. Dekatkan ke speaker, senandungkan lirik, atau ketik sepenggal lirik di bawah.'
        );
      }
    },
    [runLyricFallbackSearch]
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
        'Browser ini tidak mendukung akses mikrofon langsung. Anda tetap bisa mencari lewat sepenggal lirik di bawah.'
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
      setStatusDetail('Mendengarkan musik sekitar atau senandung lirik Anda...');

      // 1. Real-time Web Audio AnalyserNode for volume-reactive concentric pulse rings
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.72;
        source.connect(analyser);
        audioCtxRef.current = ctx;

        const data = new Uint8Array(analyser.fftSize);
        let smoothLevel = 0;

        const pump = () => {
          analyser.getByteTimeDomainData(data);
          let sumSq = 0;
          for (let i = 0; i < data.length; i++) {
            const v = (data[i] - 128) / 128;
            sumSq += v * v;
          }
          const rms = Math.sqrt(sumSq / data.length);
          const boosted = Math.min(1, rms * 4.2);
          smoothLevel = smoothLevel * 0.72 + boosted * 0.28;
          setMicLevel(smoothLevel);
          rafRef.current = window.requestAnimationFrame(pump);
        };
        rafRef.current = window.requestAnimationFrame(pump);
      }

      // 2. Layer 2 Simultaneous Web Speech API Listener (captures lyrics from speakers or humming)
      const SpeechCtor = (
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
          recog.onerror = () => {
            // Silent — Layer 1 audio sample continues uninterrupted
          };
          recog.start();
          speechRef.current = recog;
        } catch {
          // SpeechRecognition optional
        }
      }

      // 3. Layer 1 MediaRecorder (captures 6-second sample for AudD acoustic fingerprint)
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

      // 6-second countdown timer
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
          ? 'Izin mikrofon ditolak. Aktifkan izin mikrofon di browser, atau ketik sepenggal lirik di bawah.'
          : 'Mikrofon tidak terdeteksi. Gunakan pencarian potongan lirik (LRCLIB) di bawah ini.'
      );
    }
  }, [analyzeCapturedSample, onPauseCurrentBeforeListen, releaseCaptureResources]);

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

  // Auto-start listening when modal opens; strictly release mic on close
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

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="takt-listen-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label="TAKT Listen — Pendeteksi Lagu"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A0C10]/84 backdrop-blur-xl p-4"
        >
          <motion.div
            key="takt-listen-panel"
            initial={{ opacity: 0, scale: 0.94, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 14 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-lg rounded-3xl bg-[#13161E] border border-white/[0.08] shadow-[0_28px_80px_rgba(0,0,0,0.75)] overflow-hidden"
          >
            {/* Ambient Warm Champagne Radial Glow */}
            <div
              aria-hidden="true"
              className="absolute -top-24 left-1/2 -translate-x-1/2 w-80 h-80 rounded-full blur-[95px] pointer-events-none transition-opacity duration-300"
              style={{
                opacity: phase === 'listening' ? 0.25 + micLevel * 0.35 : 0.16,
                background: 'radial-gradient(circle, rgba(229,185,128,0.85), transparent 70%)',
              }}
            />

            {/* Header */}
            <div className="relative z-10 px-6 pt-5 pb-4 border-b border-white/[0.06] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-[#E5B980]/15 border border-[#E5B980]/35 flex items-center justify-center text-[#E5B980]">
                  <AudioLines className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold tracking-tight text-[#F1F5F9]">
                    TAKT Listen
                  </h2>
                  <p className="font-mono text-[10px] tracking-[0.14em] text-[#94A3B8] uppercase">
                    Audio &amp; Lyric Recognizer
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup pendeteksi lagu"
                className="w-9 h-9 rounded-full bg-white/[0.05] hover:bg-white/[0.12] text-[#94A3B8] hover:text-[#F1F5F9] flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="relative z-10 px-6 py-6 space-y-6 max-h-[78vh] overflow-y-auto">
              {/* Interactive Concentric Pulse Rings Stage */}
              {(phase === 'listening' || phase === 'analyzing' || phase === 'idle') && (
                <div className="flex flex-col items-center text-center py-3">
                  <div className="relative w-44 h-44 flex items-center justify-center">
                    {/* Ring 3 (Outer reactive wave) */}
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 rounded-full border border-[#E5B980]/20 transition-transform duration-75"
                      style={{
                        transform: `scale(${
                          phase === 'listening' ? 1 + micLevel * 0.42 : 1.06
                        })`,
                        opacity: phase === 'listening' ? 0.3 + micLevel * 0.5 : 0.2,
                      }}
                    />
                    {/* Ring 2 (Middle reactive wave) */}
                    <span
                      aria-hidden="true"
                      className="absolute inset-5 rounded-full border border-[#E5B980]/35 transition-transform duration-75"
                      style={{
                        transform: `scale(${
                          phase === 'listening' ? 1 + micLevel * 0.3 : 1.03
                        })`,
                        opacity: phase === 'listening' ? 0.45 + micLevel * 0.45 : 0.3,
                      }}
                    />
                    {/* Ring 1 (Inner warm glow ring) */}
                    <span
                      aria-hidden="true"
                      className="absolute inset-10 rounded-full bg-[#E5B980]/10 border border-[#E5B980]/55 transition-transform duration-75"
                      style={{
                        transform: `scale(${
                          phase === 'listening' ? 1 + micLevel * 0.18 : 1
                        })`,
                      }}
                    />

                    {/* Core Center Orb */}
                    <div className="relative z-10 w-20 h-20 rounded-full bg-[#0A0C10] border border-[#E5B980]/60 shadow-[0_0_32px_rgba(229,185,128,0.28)] flex items-center justify-center text-[#E5B980]">
                      {phase === 'analyzing' ? (
                        <Loader2 className="w-8 h-8 animate-spin" />
                      ) : (
                        <Mic className="w-8 h-8" />
                      )}
                    </div>
                  </div>

                  <div className="mt-4 space-y-1.5">
                    <p className="font-display text-lg font-bold text-[#F1F5F9]">
                      {phase === 'analyzing'
                        ? 'Mencocokkan Lagu...'
                        : `Mendengarkan (${secondsLeft} dtk)`}
                    </p>
                    <p className="text-xs text-[#94A3B8] max-w-sm mx-auto leading-relaxed">
                      {statusDetail}
                    </p>
                  </div>

                  {/* Live Captured Lyric Transcript (Layer 2 Web Speech API) */}
                  {liveTranscript && (
                    <div className="mt-4 w-full rounded-2xl bg-[#0A0C10]/80 border border-[#E5B980]/25 px-4 py-2.5 text-left">
                      <p className="font-mono text-[10px] text-[#E5B980] uppercase tracking-wider">
                        Lirik Terdeteksi Langsung
                      </p>
                      <p className="text-xs text-[#F1F5F9] mt-1 italic">
                        &ldquo;{liveTranscript}&rdquo;
                      </p>
                    </div>
                  )}

                  {phase === 'listening' && (
                    <button
                      type="button"
                      onClick={stopEarlyAndAnalyze}
                      className="mt-5 h-9 px-4 rounded-full bg-white/[0.06] hover:bg-[#E5B980]/15 border border-white/[0.08] text-xs font-semibold text-[#F1F5F9] transition-colors cursor-pointer"
                    >
                      Analisis Sekarang
                    </button>
                  )}
                </div>
              )}

              {/* Matched Result View */}
              {phase === 'matched' && matchResult && (
                <div className="space-y-4">
                  <div className="rounded-2xl bg-[#0A0C10]/85 border border-[#E5B980]/35 p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[10px] tracking-[0.14em] uppercase text-[#E5B980] font-semibold">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{matchResult.confidenceLabel}</span>
                      </span>
                      <button
                        type="button"
                        onClick={startListening}
                        className="inline-flex items-center gap-1 text-[11px] text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Dengar Lagi</span>
                      </button>
                    </div>

                    <h3 className="font-display text-xl font-bold text-[#F1F5F9]">
                      {matchResult.title}
                    </h3>
                    <p className="text-sm text-[#94A3B8]">
                      {matchResult.artist}
                      {matchResult.album ? ` · ${matchResult.album}` : ''}
                    </p>

                    {matchResult.matchedSnippet && (
                      <p className="pt-1 text-xs italic text-[#E5B980]/90">
                        &ldquo;{matchResult.matchedSnippet}&rdquo;
                      </p>
                    )}
                  </div>

                  {/* Playable Full-Length TAKT Tracks */}
                  {matchResult.tracks.length > 0 ? (
                    <div className="space-y-2">
                      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#94A3B8]">
                        Siap Diputar Durasi Penuh
                      </p>
                      {matchResult.tracks.slice(0, 3).map((track, idx) => {
                        const active = currentTrack?.id === track.id;
                        const saved = offlineIds.has(track.id);
                        const dl = downloads[track.id];

                        return (
                          <div
                            key={track.id}
                            className={`rounded-2xl p-3 border flex items-center gap-3 transition-colors ${
                              idx === 0
                                ? 'bg-[#E5B980]/10 border-[#E5B980]/35'
                                : 'bg-[#0A0C10]/60 border-white/[0.06]'
                            }`}
                          >
                            <TrackArtwork
                              track={track}
                              extraDataSaver={extraDataSaver}
                              isOfflineSaved={saved}
                              isActive={active}
                              className="w-12 h-12 rounded-xl shrink-0"
                            />

                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold text-[#F1F5F9] truncate">
                                {track.title}
                              </p>
                              <p className="text-xs text-[#94A3B8] truncate">
                                {track.artist} · {formatDuration(track.duration)}
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  if (active) onTogglePlayPause();
                                  else onPlayTrack(track, matchResult.tracks);
                                }}
                                className="h-9 px-3.5 rounded-full bg-[#E5B980] hover:bg-[#F0CCA0] text-[#0A0C10] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                {active && isPlaying ? (
                                  <>
                                    <Pause className="w-3.5 h-3.5 fill-[#0A0C10]" />
                                    <span>Jeda</span>
                                  </>
                                ) : (
                                  <>
                                    <Play className="w-3.5 h-3.5 fill-[#0A0C10]" />
                                    <span>Putar</span>
                                  </>
                                )}
                              </button>

                              {saved ? (
                                <span
                                  title="Tersimpan Offline"
                                  className="w-9 h-9 rounded-full bg-[#E5B980]/15 border border-[#E5B980]/40 text-[#E5B980] flex items-center justify-center"
                                >
                                  <Check className="w-4 h-4" />
                                </span>
                              ) : dl?.status === 'downloading' ? (
                                <span className="w-9 h-9 rounded-full bg-white/[0.06] text-[#E5B980] font-mono text-[10px] flex items-center justify-center">
                                  {dl.progress}%
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onDownloadTrack(track)}
                                  title="Simpan Offline"
                                  aria-label={`Simpan offline ${track.title}`}
                                  className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-[#F1F5F9] hover:text-[#E5B980] flex items-center justify-center transition-colors cursor-pointer"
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
                    <p className="text-xs text-[#94A3B8]">
                      Lagu teridentifikasi, namun belum ada stream langsung yang cocok. Coba cari
                      judulnya di kolom Eksplorasi.
                    </p>
                  )}
                </div>
              )}

              {/* Error or Not-Found Feedback */}
              {(phase === 'error' || phase === 'not-found') && (
                <div className="text-center space-y-3 py-2">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-[#E5B980]">
                    {phase === 'error' ? (
                      <MicOff className="w-5 h-5" />
                    ) : (
                      <AudioLines className="w-5 h-5" />
                    )}
                  </div>
                  <p className="text-sm font-semibold text-[#F1F5F9]">
                    {phase === 'error'
                      ? 'Akses Mikrofon Tidak Aktif'
                      : 'Lagu Belum Terdeteksi'}
                  </p>
                  <p className="text-xs text-[#94A3B8] max-w-sm mx-auto leading-relaxed">
                    {errorMsg || statusDetail}
                  </p>
                  <button
                    type="button"
                    onClick={startListening}
                    className="h-10 px-5 rounded-full bg-[#E5B980] hover:bg-[#F0CCA0] text-[#0A0C10] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Coba Dengarkan Lagi</span>
                  </button>
                </div>
              )}

              {/* Always-Available Layer 2 Lyric / Hum Phrase Matcher */}
              <form
                onSubmit={handleManualLyricSubmit}
                className="pt-4 border-t border-white/[0.06] space-y-2.5"
              >
                <label
                  htmlFor="takt-listen-lyric-input"
                  className="block font-mono text-[10px] uppercase tracking-[0.16em] text-[#94A3B8]"
                >
                  Atau Cari Lewat Sepenggal Lirik (LRCLIB)
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="takt-listen-lyric-input"
                      type="text"
                      value={manualLyricInput}
                      onChange={(e) => setManualLyricInput(e.target.value)}
                      placeholder="Ketik penggalan lirik yang terdengar..."
                      maxLength={180}
                      className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#0A0C10] border border-white/[0.08] focus:border-[#E5B980]/60 text-xs text-[#F1F5F9] placeholder:text-[#94A3B8]/60 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={manualLyricInput.trim().length < 3 || phase === 'analyzing'}
                    className="h-10 px-4 rounded-xl bg-white/[0.08] hover:bg-[#E5B980] hover:text-[#0A0C10] disabled:opacity-40 text-xs font-semibold text-[#F1F5F9] transition-colors cursor-pointer shrink-0"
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
