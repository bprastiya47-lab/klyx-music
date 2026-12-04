import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  Film,
  Image as ImageIcon,
  Layers,
  ListMusic,
  Loader2,
  Share2,
  ShieldCheck,
  Sparkles,
  Type,
  X,
} from 'lucide-react';
import {
  renderStudioPosterToCanvas,
  STUDIO_TEMPLATES,
  type StudioAspectRatio,
  type StudioCreationMode,
  type StudioTemplateId,
  type StudioTrackItem,
} from '../services/studioRenderer';
import type { Track } from '../types/music';
import { formatDuration } from '../utils/dataTracker';

interface TaktStudioModalProps {
  open: boolean;
  trackTitle: string;
  artist: string;
  currentTrack?: Track | null;
  availableTracks?: Track[];
  defaultLyrics?: string[];
  onClose: () => void;
}

function loadCorsImage(url: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * TAKT Studio v4.3 — 100% On-Device Creation Studio (S19):
 * 1) Mode Kartu Lirik (1–5 baris + cover HD)
 * 2) Mode Poster 1–5 Lagu (ala Auvalys)
 * 3) Mode Foto + 3-Layer Depth Cutout Effect
 * + 5 Template Premium, 9:16 / 1:1, Export PNG HD, 15s Animated Story Video (WebM) & Direct Share.
 */
export const TaktStudioModal: React.FC<TaktStudioModalProps> = ({
  open,
  trackTitle,
  artist,
  currentTrack,
  availableTracks = [],
  defaultLyrics = ['Dengarkan musik tanpa batas', 'Dengan ruang gelap hangat TAKT'],
  onClose,
}) => {
  const [mode, setMode] = useState<StudioCreationMode>('lyric-card');
  const [aspect, setAspect] = useState<StudioAspectRatio>('9:16');
  const [template, setTemplate] = useState<StudioTemplateId>('warm-charcoal');
  const [lyricsText, setLyricsText] = useState(defaultLyrics.slice(0, 5).join('\n'));

  // Multi-track selection (1..5 tracks)
  const trackPool = useMemo(() => {
    const map = new Map<string, Track>();
    if (currentTrack) map.set(currentTrack.id, currentTrack);
    for (const tr of availableTracks) {
      if (!map.has(tr.id)) map.set(tr.id, tr);
    }
    return Array.from(map.values()).slice(0, 20);
  }, [availableTracks, currentTrack]);

  const [selectedTrackIds, setSelectedTrackIds] = useState<string[]>(() =>
    trackPool.slice(0, Math.min(3, trackPool.length)).map((t) => t.id)
  );
  const [loadedCovers, setLoadedCovers] = useState<Record<string, HTMLImageElement | null>>({});

  // Photo + 3-Layer Depth Cutout state
  const [photoImg, setPhotoImg] = useState<HTMLImageElement | null>(null);
  const [depthCutout, setDepthCutout] = useState(true);
  const [cutoutSoftness, setCutoutSoftness] = useState(55);
  const [cardVerticalPos, setCardVerticalPos] = useState(54);

  // Export state
  const [recordingVideo, setRecordingVideo] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setLyricsText(defaultLyrics.slice(0, 5).join('\n'));
  }, [defaultLyrics, trackTitle, artist]);

  useEffect(() => {
    if (selectedTrackIds.length === 0 && trackPool.length > 0) {
      setSelectedTrackIds(trackPool.slice(0, Math.min(3, trackPool.length)).map((t) => t.id));
    }
  }, [selectedTrackIds.length, trackPool]);

  // Load HD album artwork safely with crossOrigin="anonymous" (falls back to GeometricCover on canvas)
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
      if (!url) continue;
      void loadCorsImage(url).then((img) => {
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
    return picked.map((t) => ({
      id: t.id,
      title: t.title,
      artist: t.artist,
      durationSec: t.duration || 0,
      artworkUrl: t.artworkHdUrl || t.artworkUrl,
      coverImage: loadedCovers[t.id] || null,
    }));
  }, [loadedCovers, selectedTrackIds, trackPool]);

  const parsedLines = useMemo(() => {
    const lines = lyricsText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 5);
    return lines.length > 0 ? lines : ['Dengarkan musik penuh warna di TAKT'];
  }, [lyricsText]);

  const activeCoverImg = currentTrack ? loadedCovers[currentTrack.id] || null : null;

  useEffect(() => {
    if (!open || !canvasRef.current || recordingVideo) return;
    renderStudioPosterToCanvas(canvasRef.current, {
      aspect,
      template,
      mode,
      trackTitle: trackTitle || 'TAKT Audio',
      artist: artist || 'Pendengar TAKT',
      lyricLines: parsedLines,
      tracks: selectedStudioTracks,
      coverImage: activeCoverImg,
      backgroundPhoto: photoImg,
      enableDepthCutout: depthCutout,
      cutoutSoftness,
      cardVerticalPos,
    });
  }, [
    activeCoverImg,
    artist,
    aspect,
    cardVerticalPos,
    cutoutSoftness,
    depthCutout,
    mode,
    open,
    parsedLines,
    photoImg,
    recordingVideo,
    selectedStudioTracks,
    template,
    trackTitle,
  ]);

  if (!open) return null;

  const toggleTrackSelection = (id: string) => {
    setSelectedTrackIds((prev) => {
      if (prev.includes(id)) {
        if (prev.length <= 1) return prev;
        return prev.filter((x) => x !== id);
      }
      if (prev.length >= 5) return prev;
      return [...prev, id];
    });
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        setPhotoImg(img);
        setMode('photo-depth');
        setStatusMessage('Foto dimuat lokal. Geser slider untuk mengatur efek Depth Cutout.');
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `takt-studio-${aspect.replace(':', 'x')}-${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    setStatusMessage('Gambar PNG HD berhasil disimpan.');
  };

  const handleSharePoster = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) return;
      const file = new File([blob], `takt-story-${Date.now()}.png`, { type: 'image/png' });
      const nav = navigator as Navigator & {
        canShare?: (data: { files?: File[] }) => boolean;
      };
      if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [file] }))) {
        await nav.share({
          title: `${trackTitle} — ${artist}`,
          text: `Dibuat di TAKT Studio · ${trackTitle}`,
          files: [file],
        });
        setStatusMessage('Berhasil dibagikan.');
      } else {
        handleExportPng();
      }
    } catch {
      handleExportPng();
    }
  };

  const handleExportVideoStory = async () => {
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
      setStatusMessage('Perangkat ini tidak mendukung ekspor video; gunakan Simpan PNG HD.');
      return;
    }

    const VIDEO_DURATION_MS = 15_000;
    setRecordingVideo(true);
    setRecordingSeconds(15);
    setStatusMessage('Merekam Video Story 15 detik dengan animasi spektrum & lirik...');

    try {
      const stream = canvas.captureStream(30);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const done = new Promise<void>((resolve) => {
        recorder.onstop = () => {
          const blob = new Blob(chunks, { type: 'video/webm' });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.download = `takt-story-15s-${Date.now()}.webm`;
          link.href = url;
          link.click();
          window.setTimeout(() => URL.revokeObjectURL(url), 4000);
          resolve();
        };
      });

      recorder.start();
      const startMs = performance.now();

      const animateFrame = () => {
        const elapsed = performance.now() - startMs;
        const remaining = Math.max(0, Math.ceil((VIDEO_DURATION_MS - elapsed) / 1000));
        setRecordingSeconds(remaining);

        if (elapsed >= VIDEO_DURATION_MS) {
          recorder.stop();
          return;
        }

        renderStudioPosterToCanvas(
          canvas,
          {
            aspect,
            template,
            mode,
            trackTitle: trackTitle || 'TAKT Audio',
            artist: artist || 'Pendengar TAKT',
            lyricLines: parsedLines,
            tracks: selectedStudioTracks,
            coverImage: activeCoverImg,
            backgroundPhoto: photoImg,
            enableDepthCutout: depthCutout,
            cutoutSoftness,
            cardVerticalPos,
          },
          elapsed
        );
        window.requestAnimationFrame(animateFrame);
      };
      window.requestAnimationFrame(animateFrame);
      await done;
      setStatusMessage('Video Story 15 detik berhasil disimpan (siap IG Story / WA Status / TikTok).');
    } catch {
      setStatusMessage('Gagal merekam video di perangkat ini.');
    } finally {
      setRecordingVideo(false);
      setRecordingSeconds(0);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="TAKT Studio"
      className="fixed inset-0 z-[92] flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-3xl bg-[#0C100D] border border-white/[0.10] p-5 sm:p-6 space-y-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-[#B8E04A]" />
            <div>
              <h2 className="font-display text-lg font-bold text-[#EDEBE3]">TAKT Studio</h2>
              <p className="text-[11px] text-white/55 inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#B8E04A]" />
                Diproses 100% di perangkat Anda — foto tetap pribadi
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup TAKT Studio"
            className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-white/75 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3 Creation Modes */}
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ['lyric-card', 'Kartu Lirik', Type],
              ['multi-track', 'Poster 1–5 Lagu', ListMusic],
              ['photo-depth', 'Foto Depth', Layers],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMode(id)}
              className={`h-10 px-3 rounded-2xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                mode === id
                  ? 'bg-[#B8E04A] text-[#0C100D]'
                  : 'bg-[#141B16] border border-white/[0.08] text-white/75 hover:text-[#EDEBE3]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
          {/* Live HD Canvas Preview */}
          <div className="flex flex-col items-center justify-center bg-[#080B09] rounded-2xl p-3 border border-white/[0.07] space-y-2">
            <canvas
              ref={canvasRef}
              className={`rounded-xl shadow-2xl ${aspect === '9:16' ? 'max-h-[460px] w-auto' : 'max-h-[360px] w-auto'}`}
            />
            <span className="text-[11px] text-white/45">
              {aspect === '9:16' ? '1080 × 1920 · Story & TikTok' : '1080 × 1080 · Feed Persegi'}
            </span>
          </div>

          {/* Studio Controls */}
          <div className="space-y-4">
            {/* Aspect Ratio */}
            <div className="flex gap-2">
              {(
                [
                  ['9:16', '9:16 Story / WA / TikTok'],
                  ['1:1', '1:1 Feed'],
                ] as Array<[StudioAspectRatio, string]>
              ).map(([r, label]) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setAspect(r)}
                  className={`flex-1 h-9 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                    aspect === r
                      ? 'bg-[#B8E04A] text-[#0C100D]'
                      : 'bg-white/[0.06] text-white/75 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* 5 Premium Templates */}
            <div className="space-y-1.5">
              <p className="text-xs text-white/60">Template</p>
              <div className="flex flex-wrap gap-1.5">
                {STUDIO_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setTemplate(tpl.id)}
                    className={`h-8 px-3 rounded-full text-[11px] font-medium cursor-pointer transition-colors ${
                      template === tpl.id
                        ? 'bg-white/20 text-[#EDEBE3] border border-[#B8E04A]'
                        : 'bg-[#141B16] border border-white/[0.07] text-white/65 hover:text-white'
                    }`}
                  >
                    {tpl.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Mode-Specific Controls */}
            {mode === 'lyric-card' && (
              <div className="space-y-1.5">
                <label className="text-xs text-white/65">Potongan Lirik (1–5 baris)</label>
                <textarea
                  rows={4}
                  value={lyricsText}
                  onChange={(e) => setLyricsText(e.target.value)}
                  className="w-full rounded-xl bg-[#141B16] border border-white/[0.10] p-3 text-xs text-[#EDEBE3] focus:outline-none focus:border-[#B8E04A]"
                />
              </div>
            )}

            {mode === 'multi-track' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-white/65">
                  <span>Pilih 1–5 lagu dari riwayat &amp; playlist</span>
                  <span className="text-[#B8E04A] font-semibold">{selectedTrackIds.length}/5</span>
                </div>
                <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                  {trackPool.length === 0 ? (
                    <p className="text-xs text-white/50 py-4 text-center">
                      Putar beberapa lagu dulu untuk membuat poster daftar lagu.
                    </p>
                  ) : (
                    trackPool.map((tr) => {
                      const picked = selectedTrackIds.includes(tr.id);
                      return (
                        <button
                          key={tr.id}
                          type="button"
                          onClick={() => toggleTrackSelection(tr.id)}
                          className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-xs transition-colors cursor-pointer ${
                            picked
                              ? 'bg-[#B8E04A]/15 border border-[#B8E04A]/50 text-[#EDEBE3]'
                              : 'bg-[#141B16] border border-white/[0.06] text-white/70 hover:text-white'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="font-semibold truncate">{tr.title}</p>
                            <p className="text-[11px] text-white/50 truncate">{tr.artist}</p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono text-[10px] text-white/45">
                              {formatDuration(tr.duration)}
                            </span>
                            <span
                              className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                                picked
                                  ? 'bg-[#B8E04A] border-[#B8E04A] text-[#0C100D]'
                                  : 'border-white/25'
                              }`}
                            >
                              {picked && <Check className="w-2.5 h-2.5" />}
                            </span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {mode === 'photo-depth' && (
              <div className="space-y-3 rounded-2xl bg-[#141B16] border border-white/[0.08] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="h-9 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-[#EDEBE3] inline-flex items-center gap-2 cursor-pointer">
                    <ImageIcon className="w-3.5 h-3.5 text-[#B8E04A]" />
                    <span>{photoImg ? 'Ganti Foto Pribadi' : 'Pilih Foto Pribadi'}</span>
                    <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs text-white/80 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={depthCutout}
                      onChange={(e) => setDepthCutout(e.target.checked)}
                      className="accent-[#B8E04A]"
                    />
                    <span>Depth Cutout</span>
                  </label>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-white/65">
                    <span>Kehalusan Cutout</span>
                    <span className="text-[#B8E04A] font-mono">{cutoutSoftness}%</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={cutoutSoftness}
                    onChange={(e) => setCutoutSoftness(Number(e.target.value))}
                    aria-label="Kehalusan Cutout"
                    className="w-full takt-range"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-white/65">
                    <span>Posisi Vertikal Kartu</span>
                    <span className="text-[#B8E04A] font-mono">{cardVerticalPos}%</span>
                  </div>
                  <input
                    type="range"
                    min={15}
                    max={85}
                    value={cardVerticalPos}
                    onChange={(e) => setCardVerticalPos(Number(e.target.value))}
                    aria-label="Posisi Vertikal Kartu"
                    className="w-full takt-range"
                  />
                </div>
              </div>
            )}

            {/* Export & Share Actions */}
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={handleExportPng}
                className="w-full h-11 rounded-full bg-[#B8E04A] hover:bg-[#C8EB63] text-[#0C100D] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Simpan PNG HD</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={recordingVideo}
                  onClick={() => void handleExportVideoStory()}
                  className="h-10 rounded-full bg-white/[0.08] hover:bg-white/[0.14] disabled:opacity-60 text-xs font-semibold text-[#EDEBE3] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {recordingVideo ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#B8E04A]" />
                  ) : (
                    <Film className="w-3.5 h-3.5 text-[#B8E04A]" />
                  )}
                  <span>
                    {recordingVideo ? `Merekam (${recordingSeconds}d)...` : 'Video Story 15 Detik'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSharePoster()}
                  className="h-10 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-[#EDEBE3] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5 text-[#B8E04A]" />
                  <span>Bagikan Langsung</span>
                </button>
              </div>
            </div>

            {statusMessage && (
              <p className="text-[11px] text-[#B8E04A] text-center">{statusMessage}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
