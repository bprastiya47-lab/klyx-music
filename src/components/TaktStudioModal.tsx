import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  Film,
  Image as ImageIcon,
  Layers,
  ListMusic,
  Loader2,
  Palette,
  Share2,
  ShieldCheck,
  Sparkles,
  Type,
  X,
} from 'lucide-react';
import { mediaProxyUrl } from '../lib/api';
import {
  renderStudioPosterToCanvas,
  STUDIO_TEMPLATES,
  type StudioAspectRatio,
  type StudioCreationMode,
  type StudioTemplateId,
  type StudioTrackItem,
} from '../services/studioRenderer';
import type { Track } from '../types/music';
import { triggerHaptic } from '../utils/appPreferences';
import { formatDuration } from '../utils/dataTracker';
import { TrackArtwork } from './TrackArtwork';

interface TaktStudioModalProps {
  open: boolean;
  trackTitle: string;
  artist: string;
  currentTrack?: Track | null;
  availableTracks?: Track[];
  defaultLyrics?: string[];
  onClose: () => void;
}

type StudioDockTab = 'content' | 'style' | 'photo' | 'export';

function loadImageOnce(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img.naturalWidth > 0 ? img : null);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Loads HD album artwork safely onto Canvas without CORS taint:
 * 1) mediaProxyUrl(url) first (guaranteed Access-Control-Allow-Origin for Canvas export!)
 * 2) Direct URL fallback
 * 3) null -> GeometricCover fallback drawn natively on Canvas
 */
async function loadCanvasSafeCover(url: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!url) return null;
  if (url.startsWith('data:image/') || url.startsWith('blob:')) {
    return loadImageOnce(url);
  }
  const proxied = mediaProxyUrl(url);
  const viaProxy = await loadImageOnce(proxied);
  if (viaProxy) return viaProxy;
  return loadImageOnce(url);
}

/**
 * TAKT Studio v5.1 — Full-Screen Visual Story Studio ala IG Story / Spotify Share / Auvalys.
 * Top ~62%: Live HD Canvas Preview stage.
 * Bottom ~38%: Clean 4-Tab Dock (Mode & Lagu, Gaya, Foto & Depth, Ekspor).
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
  const [dockTab, setDockTab] = useState<StudioDockTab>('content');
  const [mode, setMode] = useState<StudioCreationMode>('lyric-card');
  const [aspect, setAspect] = useState<StudioAspectRatio>('9:16');
  const [template, setTemplate] = useState<StudioTemplateId>('warm-charcoal');
  const [lyricsText, setLyricsText] = useState(defaultLyrics.slice(0, 5).join('\n'));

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

  // Photo + 3-Layer Depth Cutout
  const [photoImg, setPhotoImg] = useState<HTMLImageElement | null>(null);
  const [depthCutout, setDepthCutout] = useState(true);
  const [cutoutSoftness, setCutoutSoftness] = useState(55);
  const [cardVerticalPos, setCardVerticalPos] = useState(54);

  // Export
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
      if (!url) continue;
      void loadCanvasSafeCover(url).then((img) => {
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
    triggerHaptic(5);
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
        setDockTab('photo');
        setStatusMessage('Foto dimuat lokal. Atur kehalusan cutout di bawah.');
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    triggerHaptic(8);
    const link = document.createElement('a');
    link.download = `takt-studio-${aspect.replace(':', 'x')}-${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    setStatusMessage('Poster PNG HD berhasil disimpan!');
  };

  const handleSharePoster = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    triggerHaptic(8);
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
        setStatusMessage('Berhasil dibagikan!');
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
      setStatusMessage('Perangkat ini tidak mendukung ekspor video WebM; gunakan Simpan PNG HD.');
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
        setRecordingSeconds(Math.max(0, Math.ceil((VIDEO_DURATION_MS - elapsed) / 1000)));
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
      setStatusMessage('Video Story 15 detik siap diunggah ke IG Story / WA Status / TikTok!');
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
      className="fixed inset-0 z-[92] bg-[#090909] flex flex-col pt-safe pb-safe overflow-hidden"
    >
      {/* Top Minimal Floating Bar */}
      <header className="h-14 px-4 sm:px-6 flex items-center justify-between gap-3 shrink-0 border-b border-white/[0.06] bg-[#090909]/90 backdrop-blur-xl">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 text-[#FFFFFF] shrink-0" />
          <h2 className="font-display text-base font-bold text-[#F5F5F2] truncate">TAKT Studio</h2>
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-white/45 ml-2">
            <ShieldCheck className="w-3.5 h-3.5 text-[#FFFFFF]" />
            100% di perangkat
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAspect((a) => (a === '9:16' ? '1:1' : '9:16'))}
            className="h-8 px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-[#F5F5F2] cursor-pointer"
          >
            {aspect}
          </button>
          <button
            type="button"
            onClick={handleExportPng}
            className="h-8 px-3.5 rounded-full bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#090909] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Simpan</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup TAKT Studio"
            className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center text-white/80 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* TOP STAGE (~60%): LARGE SHARP LIVE CANVAS PREVIEW */}
      <div className="flex-1 min-h-0 flex items-center justify-center p-4 sm:p-6 bg-[radial-gradient(ellipse_at_center,rgba(255, 255, 255,0.08)_0%,#090909_70%)] overflow-hidden">
        <canvas
          ref={canvasRef}
          className="max-h-full max-w-full w-auto h-auto rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.85)] border border-white/[0.10]"
        />
      </div>

      {/* BOTTOM CONTROL DOCK (~38%): 4 CLEAN TABS */}
      <div className="shrink-0 max-h-[42vh] bg-[#141414] border-t border-white/[0.08] rounded-t-[26px] flex flex-col">
        {/* Dock Tab Bar */}
        <div className="grid grid-cols-4 gap-1 px-3 pt-2.5 pb-2 border-b border-white/[0.06] shrink-0">
          {(
            [
              ['content', 'Mode & Lagu', ListMusic],
              ['style', 'Gaya', Palette],
              ['photo', 'Foto & Depth', Layers],
              ['export', 'Ekspor', Share2],
            ] as const
          ).map(([id, label, Icon]) => {
            const active = dockTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  triggerHaptic(5);
                  setDockTab(id);
                }}
                className={`h-9 rounded-full text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#FFFFFF] text-[#090909]'
                    : 'text-white/65 hover:text-[#F5F5F2] hover:bg-white/[0.05]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>

        {/* Dock Body */}
        <div className="overflow-y-auto px-4 sm:px-6 py-3.5 space-y-3">
          {/* TAB 1: MODE & LAGU */}
          {dockTab === 'content' && (
            <div className="max-w-2xl mx-auto space-y-3">
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['lyric-card', 'Kartu Lirik', Type],
                    ['multi-track', 'Poster 1–5 Lagu', ListMusic],
                    ['photo-depth', 'Foto + Depth', ImageIcon],
                  ] as const
                ).map(([mId, lbl, Icon]) => (
                  <button
                    key={mId}
                    type="button"
                    onClick={() => {
                      setMode(mId);
                      if (mId === 'photo-depth') setDockTab('photo');
                    }}
                    className={`h-9 px-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                      mode === mId
                        ? 'bg-white/15 border border-[#FFFFFF] text-[#F5F5F2]'
                        : 'bg-[#090909] border border-white/[0.08] text-white/65'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 text-[#FFFFFF]" />
                    <span className="truncate">{lbl}</span>
                  </button>
                ))}
              </div>

              {mode === 'lyric-card' && (
                <textarea
                  rows={3}
                  value={lyricsText}
                  onChange={(e) => setLyricsText(e.target.value)}
                  placeholder="Tulis 1–5 baris lirik favoritmu..."
                  className="w-full rounded-2xl bg-[#090909] border border-white/[0.10] p-3 text-xs text-[#F5F5F2] focus:outline-none focus:border-[#FFFFFF]"
                />
              )}

              {mode === 'multi-track' && (
                <div className="flex gap-2.5 overflow-x-auto pb-1 no-scrollbar">
                  {trackPool.map((tr) => {
                    const picked = selectedTrackIds.includes(tr.id);
                    return (
                      <button
                        key={tr.id}
                        type="button"
                        onClick={() => toggleTrackSelection(tr.id)}
                        className={`shrink-0 w-44 rounded-2xl p-2 flex items-center gap-2.5 text-left border transition-colors cursor-pointer ${
                          picked
                            ? 'bg-[#FFFFFF]/15 border-[#FFFFFF]'
                            : 'bg-[#090909] border-white/[0.08]'
                        }`}
                      >
                        <TrackArtwork
                          track={tr}
                          extraDataSaver={false}
                          className="w-10 h-10 rounded-lg shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-bold text-[#F5F5F2] truncate">{tr.title}</p>
                          <p className="text-[10px] text-white/55 truncate">
                            {tr.artist} · {formatDuration(tr.duration)}
                          </p>
                        </div>
                        {picked && <Check className="w-3.5 h-3.5 text-[#FFFFFF] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: GAYA (5 VISUAL TEMPLATE THUMBNAILS + RATIO) */}
          {dockTab === 'style' && (
            <div className="max-w-2xl mx-auto space-y-3">
              <div className="flex gap-2.5 overflow-x-auto pb-1 no-scrollbar">
                {STUDIO_TEMPLATES.map((tpl) => {
                  const active = template === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic(5);
                        setTemplate(tpl.id);
                      }}
                      className={`shrink-0 w-24 rounded-2xl p-2 border text-center space-y-1.5 transition-all cursor-pointer ${
                        active
                          ? 'border-[#FFFFFF] bg-white/[0.08] scale-[1.03]'
                          : 'border-white/[0.08] bg-[#090909]'
                      }`}
                    >
                      <div
                        style={{
                          background: `linear-gradient(135deg, ${tpl.bg} 0%, ${tpl.bgSecondary} 100%)`,
                          borderColor: tpl.cardBorder,
                        }}
                        className="h-12 w-full rounded-xl border flex flex-col justify-between p-1.5"
                      >
                        <span
                          style={{ backgroundColor: tpl.accent }}
                          className="w-6 h-1.5 rounded-full"
                        />
                        <span
                          style={{ backgroundColor: tpl.fg, opacity: 0.7 }}
                          className="w-12 h-1.5 rounded-full"
                        />
                      </div>
                      <p className="text-[10.5px] font-semibold text-[#F5F5F2] truncate">
                        {tpl.name}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="flex gap-2">
                {(
                  [
                    ['9:16', '9:16 Story / WA / TikTok'],
                    ['1:1', '1:1 Feed Persegi'],
                  ] as Array<[StudioAspectRatio, string]>
                ).map(([r, label]) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setAspect(r)}
                    className={`flex-1 h-9 rounded-full text-xs font-semibold cursor-pointer ${
                      aspect === r
                        ? 'bg-[#FFFFFF] text-[#090909]'
                        : 'bg-[#090909] border border-white/[0.08] text-white/75'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: FOTO & DEPTH CUTOUT */}
          {dockTab === 'photo' && (
            <div className="max-w-2xl mx-auto space-y-3">
              <div className="flex items-center justify-between gap-3">
                <label className="h-9 px-4 rounded-full bg-[#FFFFFF] text-[#090909] text-xs font-bold inline-flex items-center gap-2 cursor-pointer">
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>{photoImg ? 'Ganti Foto Galeri' : 'Pilih Foto dari Galeri'}</span>
                  <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-[#F5F5F2] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={depthCutout}
                    onChange={(e) => setDepthCutout(e.target.checked)}
                    className="accent-[#FFFFFF]"
                  />
                  <span>Depth Cutout</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-white/65">
                    <span>Kehalusan Cutout</span>
                    <span className="font-mono text-[#FFFFFF]">{cutoutSoftness}%</span>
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
                    <span>Posisi Kartu</span>
                    <span className="font-mono text-[#FFFFFF]">{cardVerticalPos}%</span>
                  </div>
                  <input
                    type="range"
                    min={15}
                    max={85}
                    value={cardVerticalPos}
                    onChange={(e) => setCardVerticalPos(Number(e.target.value))}
                    aria-label="Posisi Kartu"
                    className="w-full takt-range"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: EKSPOR */}
          {dockTab === 'export' && (
            <div className="max-w-2xl mx-auto space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={handleExportPng}
                  className="h-11 rounded-full bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#090909] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Simpan PNG HD</span>
                </button>
                <button
                  type="button"
                  disabled={recordingVideo}
                  onClick={() => void handleExportVideoStory()}
                  className="h-11 rounded-full bg-white/[0.10] hover:bg-white/[0.16] disabled:opacity-55 text-[#F5F5F2] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {recordingVideo ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#FFFFFF]" />
                  ) : (
                    <Film className="w-4 h-4 text-[#FFFFFF]" />
                  )}
                  <span>{recordingVideo ? `Merekam ${recordingSeconds}d...` : 'Rekam Video 15 dtk'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSharePoster()}
                  className="h-11 rounded-full bg-white/[0.10] hover:bg-white/[0.16] text-[#F5F5F2] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Share2 className="w-4 h-4 text-[#FFFFFF]" />
                  <span>Bagikan IG / WA / TikTok</span>
                </button>
              </div>
              {statusMessage && (
                <p className="text-xs text-[#FFFFFF] text-center">{statusMessage}</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
