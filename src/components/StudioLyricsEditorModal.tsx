import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  FileText,
  Merge,
  Mic,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Scissors,
  Sparkles,
  Printer,
  Trash2,
  Undo2,
  Redo2,
  Upload,
  Wifi,
  X,
} from 'lucide-react';
import {
  alignPastedLyricsToWords,
  applyFineSyncOffset,
  autoSyncPastedLyricsWithRmsOnsets,
  cleanPastedLyricsLines,
} from '../services/lyrics/aligner';
import { extractAudioBufferForVocalSync } from '../services/studioAudioSource';
import {
  formatLrcTimestamp,
  MAX_LRC_IMPORT_BYTES,
  mergeLyricLines,
  parseAutoLyricsFile,
  parseLrcTimestamp,
  recordTapTimestamp,
  serializeLrc,
  serializeSrt,
  serializeVtt,
  shiftAllLyrics,
  shiftLineTime,
  splitLyricLine,
} from '../services/lyrics/lrcCodec';
import {
  clearWhisperModelCache,
  detectWhisperBackend,
  grantWhisperDownloadConsent,
  hasWhisperDownloadConsent,
  isOnCellularConnection,
  loadSavedWhisperModel,
  runClipTranscription,
  saveWhisperModelPreference,
} from '../services/lyrics/transcribeClient';
import { inferChordsForLine } from '../services/lyricsAndChords';
import {
  formatLyricOriginLabel,
  type LyricLine,
  type LyricOrigin,
  type LyricWord,
} from '../services/lyrics/types';
import {
  WHISPER_MODELS,
  type WhisperModelId,
} from '../services/lyrics/whisperPreprocess';

export type StudioLyricsEditorMode = 'transcribe' | 'paste' | 'tap' | 'editor';

interface PlaybackControlBridge {
  isPlaying: boolean;
  getPlaybackTime: () => number;
  seekTo: (sec: number) => void;
  togglePlayPause: () => Promise<void>;
  getActiveAudioUrl?: () => string | null;
}

interface StudioLyricsEditorModalProps {
  open: boolean;
  initialMode: StudioLyricsEditorMode;
  trackTitle: string;
  artist: string;
  clipStartSec: number;
  clipEndSec: number;
  lines: LyricLine[];
  origin: LyricOrigin;
  isUserEdited: boolean;
  hasAutoSource: boolean;
  playback?: PlaybackControlBridge;
  onApply: (lines: LyricLine[], origin: LyricOrigin, plainText?: string | null) => void;
  onResetToSource?: () => void;
  onClose: () => void;
}

const LANGUAGE_OPTIONS = [
  { code: 'auto', label: 'Deteksi otomatis' },
  { code: 'id', label: 'Indonesia (id)' },
  { code: 'jv', label: 'Jawa (jv/jw)' },
  { code: 'en', label: 'Inggris (en)' },
  { code: 'ms', label: 'Melayu (ms)' },
  { code: 'ja', label: 'Jepang (ja)' },
  { code: 'ko', label: 'Korea (ko)' },
] as const;

export const StudioLyricsEditorModal: React.FC<StudioLyricsEditorModalProps> = ({
  open,
  initialMode,
  trackTitle,
  artist,
  clipStartSec,
  clipEndSec,
  lines: initialLines,
  origin: initialOrigin,
  isUserEdited,
  hasAutoSource,
  playback,
  onApply,
  onResetToSource,
  onClose,
}) => {
  const [mode, setMode] = useState<StudioLyricsEditorMode>(initialMode);
  const [draftLines, setDraftLines] = useState<LyricLine[]>(initialLines);
  const [draftOrigin, setDraftOrigin] = useState<LyricOrigin>(initialOrigin);
  const [undoStack, setUndoStack] = useState<LyricLine[][]>([]);
  const [redoStack, setRedoStack] = useState<LyricLine[][]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Whisper transcription state (R37)
  const [modelId, setModelId] = useState<WhisperModelId>(() => loadSavedWhisperModel());
  const [whisperLang, setWhisperLang] = useState<string>('auto');
  const [vocalIsolation, setVocalIsolation] = useState(true);
  const [consentDialogOpen, setConsentDialogOpen] = useState(false);
  const [pendingActionAfterConsent, setPendingActionAfterConsent] = useState<'transcribe' | 'paste-align' | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const [transcribeStage, setTranscribeStage] = useState('');
  const [transcribePercent, setTranscribePercent] = useState<number>(0);
  const [whisperWarning, setWhisperWarning] = useState<string | null>(null);
  const [whisperBackend, setWhisperBackend] = useState<'webgpu' | 'wasm'>('wasm');
  const [cellularNotice, setCellularNotice] = useState<boolean>(false);
  const [partialPreviewCount, setPartialPreviewCount] = useState<number>(0);
  const [printSheetOpen, setPrintSheetOpen] = useState<boolean>(false);
  const [lastAsrWords, setLastAsrWords] = useState<LyricWord[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  // Paste + align state (R38) & One-Click RMS Vocal Onset Auto-Sync
  const [pastedText, setPastedText] = useState(() =>
    initialLines.map((l) => l.text).join('\n')
  );
  const [rmsSyncing, setRmsSyncing] = useState(false);
  const [rmsBaseLines, setRmsBaseLines] = useState<LyricLine[] | null>(null);
  const [rmsFineOffsetMs, setRmsFineOffsetMs] = useState(0);
  const [rmsDetectedPeaks, setRmsDetectedPeaks] = useState<number | null>(null);

  // Tap-to-sync state (R39)
  const [tapIndex, setTapIndex] = useState(0);
  const [tapRate, setTapRate] = useState<1 | 0.75>(1);
  const [tapLines, setTapLines] = useState<LyricLine[]>(() => initialLines);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setDraftLines(initialLines);
    setDraftOrigin(initialOrigin);
    setTapLines(initialLines);
    setTapIndex(0);
    setPastedText(initialLines.map((l) => l.text).join('\n'));
    setUndoStack([]);
    setRedoStack([]);
    setStatusMsg(null);
    setErrorMsg(null);
    setWhisperWarning(null);
    setPartialPreviewCount(0);
    setPrintSheetOpen(false);
    setCellularNotice(isOnCellularConnection().isCellular);
    void detectWhisperBackend().then((backend) => setWhisperBackend(backend));
  }, [open, initialMode, initialLines, initialOrigin]);

  const pushDraft = useCallback((next: LyricLine[], nextOrigin?: LyricOrigin) => {
    setUndoStack((prev) => [...prev.slice(-29), draftLines]);
    setRedoStack([]);
    setDraftLines(next);
    if (nextOrigin) setDraftOrigin(nextOrigin);
  }, [draftLines]);

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setRedoStack((r) => [...r, draftLines]);
    setUndoStack((u) => u.slice(0, -1));
    setDraftLines(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((u) => [...u, draftLines]);
    setRedoStack((r) => r.slice(0, -1));
    setDraftLines(next);
  };

  const executeWhisper = async (purpose: 'transcribe' | 'paste-align', forceConsentGranted = false) => {
    const consented = forceConsentGranted || hasWhisperDownloadConsent(modelId);
    if (!consented) {
      setPendingActionAfterConsent(purpose);
      setConsentDialogOpen(true);
      return;
    }

    setErrorMsg(null);
    setWhisperWarning(null);
    setTranscribing(true);
    setTranscribeStage('Menyiapkan audio klip...');
    setTranscribePercent(3);
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      const res = await runClipTranscription({
        audioUrl: playback?.getActiveAudioUrl?.() ?? null,
        startSec: clipStartSec,
        endSec: clipEndSec,
        modelId,
        language: whisperLang === 'auto' ? undefined : whisperLang,
        centerChannelIsolation: vocalIsolation,
        consentGranted: true,
        signal: ctrl.signal,
        onProgress: (stage, pct) => {
          setTranscribeStage(stage);
          if (typeof pct === 'number') setTranscribePercent(pct);
        },
        onPartialLines: (earlyLines) => {
          setPartialPreviewCount(earlyLines.length);
          setDraftLines(earlyLines);
        },
        onWarning: (_code, msg) => setWhisperWarning(msg),
      });

      setLastAsrWords(res.words);

      if (purpose === 'paste-align') {
        const aligned = alignPastedLyricsToWords(pastedText, res.words, {
          startSec: clipStartSec,
          endSec: clipEndSec,
        });
        if (aligned.length === 0) {
          setErrorMsg('Teks tempelan kosong. Tempel lirik terlebih dahulu.');
        } else {
          pushDraft(aligned, 'pasted-aligned');
          setMode('editor');
          setStatusMsg(
            `Berhasil menyelaraskan ${aligned.length} baris. Periksa dan sesuaikan di editor sebelum mengekspor.`
          );
        }
      } else {
        if (res.lines.length === 0) {
          setErrorMsg(
            'Tidak ada vokal yang terdeteksi pada klip ini. Coba matikan isolasi vokal atau gunakan Ketuk-sinkron.'
          );
        } else {
          pushDraft(res.lines, 'whisper-auto');
          setMode('editor');
          setStatusMsg(
            `Transkripsi otomatis — perkiraan (${res.lines.length} baris). Periksa dan perbaiki sebelum diekspor.`
          );
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Transkripsi otomatis gagal.';
      setErrorMsg(msg);
    } finally {
      abortRef.current = null;
      setTranscribing(false);
    }
  };

  const handleCancelWhisper = () => {
    abortRef.current?.abort();
    setTranscribing(false);
    setStatusMsg('Transkripsi dibatalkan.');
  };

  const handleConfirmConsentAndRun = () => {
    grantWhisperDownloadConsent(modelId);
    saveWhisperModelPreference(modelId);
    const target = pendingActionAfterConsent || 'transcribe';
    setConsentDialogOpen(false);
    setPendingActionAfterConsent(null);
    void executeWhisper(target, true);
  };

  const handleAutoSyncRmsVocalOnsets = async () => {
    const clean = cleanPastedLyricsLines(pastedText);
    if (clean.length === 0) {
      setErrorMsg('Tempel setidaknya satu baris lirik terlebih dahulu.');
      return;
    }
    setErrorMsg(null);
    setRmsSyncing(true);
    setRmsFineOffsetMs(0);

    try {
      const audioUrl = playback?.getActiveAudioUrl?.() ?? null;
      const extracted = await extractAudioBufferForVocalSync(
        audioUrl,
        clipStartSec,
        clipEndSec
      );
      const syncRes = autoSyncPastedLyricsWithRmsOnsets(
        pastedText,
        extracted?.pcm ?? null,
        extracted?.sampleRate ?? 44100,
        {
          startSec: clipStartSec,
          endSec: clipEndSec,
          fineOffsetMs: 0,
        }
      );
      if (syncRes.lines.length === 0) {
        setErrorMsg('Tidak ada baris lirik valid untuk disinkronkan.');
        return;
      }
      setRmsBaseLines(syncRes.lines);
      setRmsDetectedPeaks(syncRes.detectedOnsetsCount);
      pushDraft(syncRes.lines, 'pasted-aligned');
      setStatusMsg(
        syncRes.usedAudioEnergy
          ? `Auto-Sync RMS berhasil! ${syncRes.lines.length} baris dipetakan ke ${syncRes.detectedOnsetsCount} puncak energi vokal. Gunakan slider penyesuaian halus bila perlu.`
          : `Auto-Sync selesai (${syncRes.lines.length} baris dipetakan proporsional ke tempo klip). Gunakan slider penyesuaian halus untuk presisi ekstra.`
      );
    } catch {
      setErrorMsg('Gagal menganalisis puncak vokal audio. Coba lagi atau gunakan Ketuk-sinkron.');
    } finally {
      setRmsSyncing(false);
    }
  };

  const handleRmsFineOffsetChange = (nextOffsetMs: number) => {
    setRmsFineOffsetMs(nextOffsetMs);
    if (rmsBaseLines && rmsBaseLines.length > 0) {
      const adjusted = applyFineSyncOffset(rmsBaseLines, nextOffsetMs);
      setDraftLines(adjusted);
    }
  };

  const handleAlignWithCachedWordsOrFallback = () => {
    const clean = cleanPastedLyricsLines(pastedText);
    if (clean.length === 0) {
      setErrorMsg('Tempel setidaknya satu baris lirik terlebih dahulu.');
      return;
    }
    if (lastAsrWords.length > 0) {
      const aligned = alignPastedLyricsToWords(pastedText, lastAsrWords, {
        startSec: clipStartSec,
        endSec: clipEndSec,
      });
      pushDraft(aligned, 'pasted-aligned');
      setMode('editor');
      setStatusMsg('Lirik diselaraskan memakai hasil transkripsi klip.');
      return;
    }
    void executeWhisper('paste-align');
  };

  const handleUsePastedForTapSync = () => {
    const clean = cleanPastedLyricsLines(pastedText);
    if (clean.length === 0) {
      setErrorMsg('Tempel setidaknya satu baris lirik untuk mulai ketuk-sinkron.');
      return;
    }
    const step = Math.max(1, (clipEndSec - clipStartSec) / clean.length);
    const initial: LyricLine[] = clean.map((text, idx) => ({
      time: Number((clipStartSec + idx * step).toFixed(3)),
      text,
    }));
    setTapLines(initial);
    setTapIndex(0);
    setErrorMsg(null);
    setMode('tap');
  };

  const handleStartTapPlayback = async () => {
    if (!playback) {
      setErrorMsg('Pemutar tidak tersambung — waktu ketukan disimulasikan dari awal klip.');
      return;
    }
    try {
      const audioEl = document.querySelector('audio');
      if (audioEl) audioEl.playbackRate = tapRate;
      playback.seekTo(clipStartSec);
      if (!playback.isPlaying) await playback.togglePlayPause();
    } catch {
      setErrorMsg('Gagal memulai pemutaran untuk ketuk-sinkron.');
    }
  };

  const handleTapNextLine = useCallback(() => {
    if (tapLines.length === 0) return;
    const idx = Math.min(tapIndex, tapLines.length - 1);
    const nowSec = playback ? playback.getPlaybackTime() : clipStartSec + idx * 2.2;
    const updated = recordTapTimestamp(tapLines, idx, nowSec, {
      minSec: clipStartSec,
      maxSec: clipEndSec,
    });
    setTapLines(updated);
    if (idx + 1 < updated.length) {
      setTapIndex(idx + 1);
    } else {
      pushDraft(updated, 'manual');
      setMode('editor');
      setStatusMsg('Semua baris selesai ditandai! Periksa hasil di editor lalu klik Terapkan.');
    }
  }, [clipEndSec, clipStartSec, playback, pushDraft, tapIndex, tapLines]);

  // Spacebar keyboard shortcut for rhythmic Tap-to-Sync
  useEffect(() => {
    if (!open || mode !== 'tap' || tapLines.length === 0) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.code !== 'Space' && ev.key !== ' ') return;
      const tag = (ev.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      ev.preventDefault();
      handleTapNextLine();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, mode, tapLines.length, handleTapNextLine]);

  const handleTapRewind3s = () => {
    if (!playback) return;
    const target = Math.max(clipStartSec, playback.getPlaybackTime() - 3);
    playback.seekTo(target);
  };

  const handleTapRepeatLine = () => {
    const prevIdx = Math.max(0, tapIndex - 1);
    setTapIndex(prevIdx);
    if (playback) {
      const target = Math.max(clipStartSec, (tapLines[prevIdx]?.time ?? clipStartSec) - 0.5);
      playback.seekTo(target);
    }
  };

  const handleToggleTapRate = () => {
    const next: 1 | 0.75 = tapRate === 1 ? 0.75 : 1;
    setTapRate(next);
    const audioEl = document.querySelector('audio');
    if (audioEl) audioEl.playbackRate = next;
  };

  const handleImportLrcFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_LRC_IMPORT_BYTES) {
      setErrorMsg('Berkas lirik melebihi batas maksimum 256 KB.');
      return;
    }
    try {
      const text = await file.text();
      const parsed = parseAutoLyricsFile(text, file.name);
      if (parsed.error) {
        setErrorMsg(parsed.error);
        return;
      }
      if (parsed.lines.length === 0) {
        setErrorMsg('Tidak ditemukan baris bertimestamp (.lrc / .srt / .vtt / .ttml) di berkas ini.');
        return;
      }
      pushDraft(parsed.lines, 'manual');
      setErrorMsg(null);
      setStatusMsg(`Berhasil mengimpor ${parsed.lines.length} baris (${(parsed.format || 'lrc').toUpperCase()}) dari ${file.name}.`);
    } catch {
      setErrorMsg('Gagal membaca berkas lirik.');
    }
  };

  const triggerTextDownload = (content: string, ext: 'lrc' | 'srt' | 'vtt') => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeSlug = trackTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'lirik';
    a.download = `${safeSlug}.${ext}`;
    a.href = url;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
    setStatusMsg(`Berkas .${ext} berhasil diunduh.`);
  };

  const handleExportLrcFile = () => {
    if (draftLines.length === 0) {
      setErrorMsg('Belum ada baris lirik untuk diekspor.');
      return;
    }
    const content = serializeLrc(draftLines, {
      title: trackTitle,
      artist,
      originLabel: formatLyricOriginLabel(draftOrigin),
      includeWordTags: draftLines.some((l) => Boolean(l.words && l.words.length > 0)),
    });
    triggerTextDownload(content, 'lrc');
  };

  const handleExportSrtFile = () => {
    if (draftLines.length === 0) {
      setErrorMsg('Belum ada baris lirik untuk diekspor.');
      return;
    }
    triggerTextDownload(serializeSrt(draftLines), 'srt');
  };

  const handleExportVttFile = () => {
    if (draftLines.length === 0) {
      setErrorMsg('Belum ada baris lirik untuk diekspor.');
      return;
    }
    triggerTextDownload(serializeVtt(draftLines), 'vtt');
  };

  const handleClearWhisperCache = async () => {
    const res = await clearWhisperModelCache();
    setStatusMsg(
      res.deletedCaches > 0
        ? `Cache model Whisper (${res.deletedCaches} bucket) berhasil dibersihkan.`
        : 'Cache model Whisper sudah kosong.'
    );
  };

  const handleApplyAndClose = () => {
    const clean = draftLines
      .map((l) => ({ ...l, text: l.text.trim() }))
      .filter((l) => l.text.length > 0)
      .sort((a, b) => a.time - b.time);
    onApply(clean, draftOrigin, clean.map((l) => l.text).join('\n'));
    onClose();
  };

  const activeSpec = useMemo(() => WHISPER_MODELS[modelId], [modelId]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Editor Lirik ReFourX Studio"
      className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-4"
    >
      <div className="w-full max-w-2xl max-h-[90vh] rounded-2xl bg-[#111111] border border-white/[0.12] text-[#FFFFFF] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm font-bold truncate">Lirik Klip Studio</h2>
            <p className="text-xs text-white/55 truncate">
              {trackTitle} · {artist} · {formatLrcTimestamp(clipStartSec)}–{formatLrcTimestamp(clipEndSec)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Editor Lirik"
            className="min-w-[40px] min-h-[40px] rounded-xl bg-white/[0.06] hover:bg-white/[0.14] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Segmented Bar */}
        <div className="px-4 pt-3 pb-2 border-b border-white/[0.06] flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0">
          {(
            [
              { id: 'transcribe', label: 'Transkripsi otomatis', icon: Mic },
              { id: 'paste', label: 'Tempel lirik', icon: FileText },
              { id: 'tap', label: 'Ketuk-sinkron', icon: Play },
              { id: 'editor', label: `Editor (${draftLines.length})`, icon: Scissors },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id)}
                className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#FFFFFF] text-[#090909]'
                    : 'bg-white/[0.05] text-white/75 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Origin & Honest Warning Strip */}
        <div className="px-4 py-2 bg-white/[0.02] border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs text-white/65 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span>Asal: <strong className="text-white">{formatLyricOriginLabel(draftOrigin)}</strong></span>
            {isUserEdited && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-white/80">Disunting pengguna</span>
              </>
            )}
          </div>
          {isUserEdited && hasAutoSource && onResetToSource && (
            <button
              type="button"
              onClick={() => {
                onResetToSource();
                setStatusMsg('Dikembalikan ke sumber otomatis.');
              }}
              className="text-xs font-semibold text-white/80 hover:text-white underline underline-offset-2 cursor-pointer"
            >
              Reset ke sumber
            </button>
          )}
        </div>

        {/* Status / Error Feedback */}
        {(errorMsg || statusMsg || whisperWarning) && (
          <div className="px-4 pt-2 space-y-1.5 shrink-0">
            {errorMsg && (
              <div className="p-2.5 rounded-xl bg-red-500/15 border border-red-400/30 text-xs text-red-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}
            {whisperWarning && (
              <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-400/30 text-xs text-amber-200">
                {whisperWarning}
              </div>
            )}
            {statusMsg && !errorMsg && (
              <div className="p-2.5 rounded-xl bg-white/[0.06] border border-white/[0.10] text-xs text-white/85">
                {statusMsg}
              </div>
            )}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* TAB 1: ON-DEVICE WHISPER TRANSCRIPTION (R37) */}
          {mode === 'transcribe' && (
            <div className="space-y-4">
              <div className="p-3 rounded-xl bg-white/[0.04] border border-white/[0.08] text-xs text-white/75 space-y-1">
                <p className="font-semibold text-white">
                  Transkripsi otomatis — perkiraan. Periksa dan perbaiki sebelum diekspor.
                </p>
                <p>
                  Model berjalan lokal di perangkat Anda (Web Worker) hanya pada jendela klip terpilih.
                  Untuk nyanyian cepat atau bahasa daerah, hasil dapat mengandung salah-dengar; gunakan Editor setelah selesai.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 text-xs">
                  <span className="text-white/65 block">Ukuran Model Whisper (ONNX)</span>
                  <select
                    value={modelId}
                    onChange={(e) => {
                      const next = e.target.value as WhisperModelId;
                      setModelId(next);
                      saveWhisperModelPreference(next);
                    }}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#090909] border border-white/[0.14] text-xs text-white"
                  >
                    {Object.values(WHISPER_MODELS).map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  <span className="text-[11px] text-white/45 block">{activeSpec.note}</span>
                </label>

                <label className="space-y-1 text-xs">
                  <span className="text-white/65 block">Bahasa Vokal</span>
                  <select
                    value={whisperLang}
                    onChange={(e) => setWhisperLang(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#090909] border border-white/[0.14] text-xs text-white"
                  >
                    {LANGUAGE_OPTIONS.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                  <span className="text-[11px] text-white/45 block">
                    Bahasa Jawa memakai kode tokenizer Whisper (jw).
                  </span>
                </label>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-white/80 cursor-pointer">
                <input
                  type="checkbox"
                  checked={vocalIsolation}
                  onChange={(e) => setVocalIsolation(e.target.checked)}
                  className="accent-white w-4 h-4"
                />
                <span>Tekankan vokal tengah (mid/side) &amp; normalisasi volume sebelum transkripsi</span>
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-white/70 bg-white/[0.03] px-3 py-2 rounded-xl border border-white/[0.08]">
                <span>
                  Mesin Lokal:{' '}
                  <strong className="text-white">
                    {whisperBackend === 'webgpu' ? 'WebGPU (Akselerasi GPU)' : 'WASM (CPU Fallback)'}
                  </strong>
                  {' · '}Auto-tidur setelah 2 menit idle
                </span>
                <button
                  type="button"
                  onClick={() => void handleClearWhisperCache()}
                  className="text-xs font-semibold text-white/75 hover:text-white underline underline-offset-2 cursor-pointer"
                >
                  Hapus Cache Model
                </button>
              </div>

              {cellularNotice && (
                <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-400/30 text-xs text-amber-200 flex items-center gap-2">
                  <Wifi className="w-4 h-4 shrink-0" />
                  <span>
                    Terdeteksi jaringan seluler / hemat data. Pengunduhan model Whisper ({activeSpec.sizeMb} MB) disarankan memakai Wi-Fi.
                  </span>
                </div>
              )}

              {transcribing ? (
                <div className="p-3.5 rounded-xl bg-[#090909] border border-white/[0.12] space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-white/85">
                      {transcribeStage || 'Memproses...'}
                      {partialPreviewCount > 0 ? ` · ${partialPreviewCount} baris awal siap` : ''}
                    </span>
                    <span className="font-mono tabular-nums text-white">{transcribePercent}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-white transition-all"
                      style={{ width: `${Math.max(4, Math.min(100, transcribePercent))}%` }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleCancelWhisper}
                    className="min-h-[40px] px-4 rounded-xl bg-white/[0.10] hover:bg-white/[0.18] text-xs font-semibold text-white cursor-pointer"
                  >
                    Batalkan Transkripsi
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void executeWhisper('transcribe')}
                    className="min-h-[44px] px-4 rounded-xl bg-[#FFFFFF] text-[#090909] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Mic className="w-4 h-4" />
                    <span>Mulai Transkripsi Klip ({Math.round(clipEndSec - clipStartSec)} dtk)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('editor')}
                    className="min-h-[44px] px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white cursor-pointer"
                  >
                    Buka editor
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: PASTE LYRICS + ONE-CLICK RMS VOCAL ONSET AUTO-SYNC & DP ALIGNMENT */}
          {mode === 'paste' && (
            <div className="space-y-3">
              <p className="text-xs text-white/65">
                Tempel teks lirik polos (satu baris per kalimat). Klik <strong className="text-white">Tempel Lirik &amp; Sinkronkan Otomatis</strong> untuk mendeteksi puncak energi vokal (RMS onset) dari audio secara instan tanpa mengunduh model, lalu geser slider penyesuaian halus jika diperlukan.
              </p>
              <textarea
                rows={8}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder="Tempel lirik polos di sini, satu baris per kalimat..."
                className="w-full rounded-xl bg-[#090909] border border-white/[0.14] p-3 text-xs leading-relaxed text-white placeholder:text-white/35 focus:outline-none focus:border-white"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={rmsSyncing || transcribing}
                  onClick={() => void handleAutoSyncRmsVocalOnsets()}
                  className="min-h-[44px] px-4 rounded-xl bg-[#B8F21D] hover:bg-[#c8ff34] text-[#060606] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {rmsSyncing
                      ? 'Mendeteksi Puncak Vokal...'
                      : 'Tempel Lirik & Sinkronkan Otomatis'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={transcribing || rmsSyncing}
                  onClick={handleAlignWithCachedWordsOrFallback}
                  className="min-h-[44px] px-4 rounded-xl bg-[#FFFFFF] text-[#090909] text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  Selaraskan (Whisper DP)
                </button>
                <button
                  type="button"
                  onClick={handleUsePastedForTapSync}
                  className="min-h-[44px] px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white cursor-pointer"
                >
                  Lanjut ke Ketuk-sinkron
                </button>
              </div>

              {/* Fine-Tuning Offset Slider after One-Click RMS Auto-Sync */}
              {rmsBaseLines && rmsBaseLines.length > 0 && (
                <div className="p-3.5 rounded-xl bg-[#090909] border border-[#B8F21D]/35 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-white">
                      Penyesuaian Halus Timestamp
                      {rmsDetectedPeaks !== null && rmsDetectedPeaks > 0
                        ? ` · ${rmsDetectedPeaks} puncak vokal`
                        : ''}
                    </span>
                    <span className="font-mono tabular-nums font-bold text-[#B8F21D]">
                      {rmsFineOffsetMs >= 0 ? '+' : ''}
                      {(rmsFineOffsetMs / 1000).toFixed(2)}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-3000}
                    max={3000}
                    step={50}
                    value={rmsFineOffsetMs}
                    onChange={(e) => handleRmsFineOffsetChange(Number(e.target.value))}
                    aria-label="Penyesuaian halus sinkronisasi lirik"
                    className="w-full accent-[#B8F21D] cursor-pointer"
                  />
                  <div className="flex items-center justify-between text-[11px] text-white/50">
                    <span>Lebih awal (-3.0s)</span>
                    <button
                      type="button"
                      onClick={() => handleRmsFineOffsetChange(0)}
                      className="text-white/75 hover:text-white underline cursor-pointer"
                    >
                      Reset 0.00s
                    </button>
                    <span>Lebih lambat (+3.0s)</span>
                  </div>
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => setMode('editor')}
                      className="h-9 px-3.5 rounded-xl bg-white/[0.12] hover:bg-white/[0.18] text-xs font-bold text-white cursor-pointer"
                    >
                      Tinjau {draftLines.length} Baris di Editor
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: TAP-TO-SYNC (R39 — always available, zero model needed) */}
          {mode === 'tap' && (
            <div className="space-y-4">
              {tapLines.length === 0 ? (
                <div className="p-4 rounded-xl bg-white/[0.04] border border-white/[0.08] text-xs text-white/70 space-y-2">
                  <p>Belum ada daftar baris lirik untuk diketuk. Tempel lirik terlebih dahulu agar bisa ditandai waktunya.</p>
                  <button
                    type="button"
                    onClick={() => setMode('paste')}
                    className="min-h-[40px] px-3.5 rounded-xl bg-[#FFFFFF] text-[#090909] text-xs font-bold cursor-pointer"
                  >
                    Tempel Lirik Dulu
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleStartTapPlayback()}
                        className="min-h-[40px] px-3.5 rounded-xl bg-white/[0.10] hover:bg-white/[0.18] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {playback?.isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        <span>{playback?.isPlaying ? 'Jeda' : 'Putar Klip'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleTapRewind3s}
                        className="min-h-[40px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] text-xs font-semibold cursor-pointer"
                      >
                        Mundur 3 dtk
                      </button>
                      <button
                        type="button"
                        onClick={handleTapRepeatLine}
                        className="min-h-[40px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Ulang baris</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={handleToggleTapRate}
                      className="min-h-[40px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] text-xs font-mono tabular-nums cursor-pointer"
                    >
                      Kecepatan {tapRate}×
                    </button>
                  </div>

                  {/* Active Tap Preview */}
                  <div className="p-4 rounded-2xl bg-[#090909] border border-white/[0.12] space-y-2 text-center">
                    <p className="text-[11px] text-white/50 font-mono tabular-nums">
                      Baris {Math.min(tapIndex + 1, tapLines.length)} / {tapLines.length}
                    </p>
                    <p className="text-base font-bold text-white">
                      {tapLines[Math.min(tapIndex, tapLines.length - 1)]?.text}
                    </p>
                    {tapLines[tapIndex + 1] && (
                      <p className="text-xs text-white/45">
                        Berikutnya: {tapLines[tapIndex + 1].text}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleTapNextLine}
                    className="w-full min-h-[56px] rounded-2xl bg-[#FFFFFF] text-[#090909] text-sm font-extrabold active:scale-[0.99] transition-transform cursor-pointer"
                  >
                    Ketuk / Tekan Spasi: Baris Berikutnya
                  </button>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        pushDraft(tapLines, 'manual');
                        setMode('editor');
                      }}
                      className="min-h-[40px] px-3.5 rounded-xl bg-white/[0.08] text-xs font-semibold cursor-pointer"
                    >
                      Selesai &amp; Buka Editor
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 4: TIMESTAMPED LRC EDITOR (R39) */}
          {mode === 'editor' && (
            <div className="space-y-3">
              {/* Global Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => pushDraft(shiftAllLyrics(draftLines, -0.1), 'manual')}
                    className="min-h-[38px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-xs font-mono tabular-nums cursor-pointer"
                  >
                    Global −0.1d
                  </button>
                  <button
                    type="button"
                    onClick={() => pushDraft(shiftAllLyrics(draftLines, 0.1), 'manual')}
                    className="min-h-[38px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-xs font-mono tabular-nums cursor-pointer"
                  >
                    Global +0.1d
                  </button>
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={undoStack.length === 0}
                    aria-label="Urungkan"
                    className="min-h-[38px] min-w-[38px] rounded-lg bg-white/[0.06] hover:bg-white/[0.14] disabled:opacity-35 inline-flex items-center justify-center cursor-pointer"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleRedo}
                    disabled={redoStack.length === 0}
                    aria-label="Ulangi"
                    className="min-h-[38px] min-w-[38px] rounded-lg bg-white/[0.06] hover:bg-white/[0.14] disabled:opacity-35 inline-flex items-center justify-center cursor-pointer"
                  >
                    <Redo2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <label className="min-h-[38px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Impor</span>
                    <input
                      type="file"
                      accept=".lrc,.srt,.vtt,.ttml,.xml,.txt,text/plain"
                      onChange={handleImportLrcFile}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handleExportLrcFile}
                    className="min-h-[38px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>.LRC</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportSrtFile}
                    className="min-h-[38px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-xs font-semibold cursor-pointer"
                  >
                    .SRT
                  </button>
                  <button
                    type="button"
                    onClick={handleExportVttFile}
                    className="min-h-[38px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-xs font-semibold cursor-pointer"
                  >
                    .VTT
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintSheetOpen(true)}
                    disabled={draftLines.length === 0}
                    className="min-h-[38px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] disabled:opacity-35 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Cetak</span>
                  </button>
                </div>
              </div>

              {/* Lines List */}
              <div className="space-y-2">
                {draftLines.map((line, idx) => (
                  <div
                    key={`${idx}-${line.time}`}
                    className="p-2 rounded-xl bg-[#090909] border border-white/[0.08] flex flex-wrap sm:flex-nowrap items-center gap-2"
                  >
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => pushDraft(shiftLineTime(draftLines, idx, -0.1), 'manual')}
                        aria-label="Geser mundur 0,1 detik"
                        className="w-7 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-[11px] font-mono cursor-pointer"
                      >
                        −
                      </button>
                      <input
                        type="text"
                        defaultValue={formatLrcTimestamp(line.time)}
                        key={`ts-${idx}-${line.time}`}
                        onBlur={(e) => {
                          const parsed = parseLrcTimestamp(e.target.value);
                          if (parsed !== null && parsed !== line.time) {
                            const updated = draftLines
                              .map((l, i) => (i === idx ? { ...l, time: parsed } : l))
                              .sort((a, b) => a.time - b.time);
                            pushDraft(updated, 'manual');
                          }
                        }}
                        aria-label={`Waktu baris ${idx + 1}`}
                        className="w-20 h-8 rounded-lg bg-[#141414] border border-white/[0.12] px-2 text-xs font-mono tabular-nums text-center text-white"
                      />
                      <button
                        type="button"
                        onClick={() => pushDraft(shiftLineTime(draftLines, idx, 0.1), 'manual')}
                        aria-label="Geser maju 0,1 detik"
                        className="w-7 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-[11px] font-mono cursor-pointer"
                      >
                        +
                      </button>
                    </div>

                    <input
                      type="text"
                      value={line.text}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraftLines((prev) =>
                          prev.map((l, i) => (i === idx ? { ...l, text: val } : l))
                        );
                        setDraftOrigin('manual');
                      }}
                      aria-label={`Teks baris ${idx + 1}`}
                      className={`flex-1 min-w-[140px] h-8 rounded-lg bg-[#141414] border px-2.5 text-xs text-white ${
                        line.lowConfidence ? 'border-amber-400/50' : 'border-white/[0.12]'
                      }`}
                    />

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        title="Pisah baris"
                        onClick={() => pushDraft(splitLyricLine(draftLines, idx), 'manual')}
                        className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] inline-flex items-center justify-center cursor-pointer"
                      >
                        <Scissors className="w-3.5 h-3.5" />
                      </button>
                      {idx < draftLines.length - 1 && (
                        <button
                          type="button"
                          title="Gabung dengan baris bawah"
                          onClick={() => pushDraft(mergeLyricLines(draftLines, idx), 'manual')}
                          className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] inline-flex items-center justify-center cursor-pointer"
                        >
                          <Merge className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        title="Hapus baris"
                        onClick={() =>
                          pushDraft(
                            draftLines.filter((_, i) => i !== idx),
                            'manual'
                          )
                        }
                        className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-red-500/25 inline-flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() => {
                    const lastTime = draftLines[draftLines.length - 1]?.time ?? clipStartSec;
                    pushDraft(
                      [...draftLines, { time: Number((lastTime + 2).toFixed(3)), text: 'Baris baru' }],
                      'manual'
                    );
                  }}
                  className="w-full min-h-[40px] rounded-xl border border-dashed border-white/20 hover:border-white/40 text-xs text-white/75 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Baris</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer CTA */}
        <div className="px-4 py-3 border-t border-white/[0.08] flex items-center justify-between gap-2 shrink-0 bg-[#0d0d0d]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleApplyAndClose}
            className="min-h-[42px] px-5 rounded-xl bg-[#FFFFFF] text-[#090909] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>Simpan &amp; Terapkan ke Studio</span>
          </button>
        </div>
      </div>

      {/* Explicit Model Download Consent Modal (R37) */}
      {consentDialogOpen && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-label="Persetujuan Unduh Model Whisper"
          className="fixed inset-0 z-[120] bg-black/80 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#161616] border border-white/[0.14] p-5 space-y-3 text-white shadow-2xl">
            <h3 className="text-sm font-bold">Unduh Model Transkripsi ke Perangkat?</h3>
            <p className="text-xs text-white/75 leading-relaxed">
              ReFourX akan mengunduh <strong>{activeSpec.label}</strong> ({activeSpec.repoId}, lisensi {activeSpec.license}) dari Hugging Face ke Cache Storage browser.
              Disarankan memakai Wi-Fi. Model hanya diunduh sekali dan dapat dihapus kapan saja melalui <strong>Pengaturan → Penyimpanan &amp; Offline</strong>.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setConsentDialogOpen(false);
                  setPendingActionAfterConsent(null);
                  setErrorMsg('Unduhan model transkripsi dibatalkan oleh pengguna.');
                }}
                className="min-h-[40px] px-4 rounded-xl bg-white/[0.08] text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmConsentAndRun}
                className="min-h-[40px] px-4 rounded-xl bg-[#FFFFFF] text-[#090909] text-xs font-bold cursor-pointer"
              >
                Unduh &amp; Lanjutkan (~{activeSpec.sizeMb} MB)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clean Printable Lyrics + Chords View */}
      {printSheetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau Cetak Lirik & Akor"
          className="fixed inset-0 z-[125] bg-black/85 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-xl max-h-[88vh] rounded-2xl bg-white text-black flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-black/10 flex items-center justify-between gap-3 print:hidden">
              <div>
                <h3 className="text-sm font-bold">Pratinjau Cetak — Lirik &amp; Akor</h3>
                <p className="text-xs text-black/60">{trackTitle} · {artist}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[38px] px-3.5 rounded-xl bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Sekarang</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPrintSheetOpen(false)}
                  aria-label="Tutup Pratinjau Cetak"
                  className="min-w-[38px] min-h-[38px] rounded-xl bg-black/10 hover:bg-black/20 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-3">
              <div className="border-b border-black/15 pb-3">
                <h1 className="text-xl font-black tracking-tight">{trackTitle}</h1>
                <p className="text-sm text-black/70">{artist}</p>
              </div>
              <div className="space-y-2.5">
                {draftLines.map((ln, idx) => {
                  const chords = inferChordsForLine(idx, `${trackTitle}-${artist}`);
                  return (
                    <div key={`pr-${idx}-${ln.time}`} className="break-inside-avoid">
                      <p className="font-mono text-xs font-bold text-emerald-700 tracking-wide">
                        {chords.join('   ')}
                      </p>
                      <p className="text-sm leading-relaxed text-black">{ln.text}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
