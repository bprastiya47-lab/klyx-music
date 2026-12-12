import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Image as ImageIcon,
  Plus,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Track } from '../types/music';
import {
  EDITORIAL_QUOTE_TEMPLATES,
  LYRIC_CARD_DIMENSIONS,
  downloadPngBlob,
  exportCanvasToPngBlob,
  loadCorsImage,
  shareLyricQuoteCardBlob,
  type LyricCardAspectRatio,
  type LyricCardTemplateId,
} from '../services/lyricQuoteCard';
import {
  MULTI_SONG_POSTER_MAX_TRACKS,
  clampMultiSongPosterTracks,
  renderMultiSongPosterCanvas,
  trackToPosterItem,
  type MultiSongPosterTrackItem,
} from '../services/studio/multiSongPosterEngine';
import { ObjectUrlRegistry } from '../services/studio/webCodecsPipeline';

export interface MultiSongPosterModalProps {
  open: boolean;
  /** Candidate tracks from library / recently played / active queue */
  availableTracks: Track[];
  initialTrack?: Track | null;
  onClose: () => void;
}

const RATIOS: readonly LyricCardAspectRatio[] = ['9:16', '4:5', '1:1'];

/**
 * Auvalys-style Multi-Song Poster Editor:
 * Combines 1 personal photo or video clip background with 1 to 5 selected song cards,
 * rendered with clean editorial templates (Swiss Minimal, Film 35mm, Matte Dark, Alabaster Light)
 * for instant TikTok & IG Story sharing.
 */
export const MultiSongPosterModal: React.FC<MultiSongPosterModalProps> = ({
  open,
  availableTracks,
  initialTrack,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const urlRegistryRef = useRef<ObjectUrlRegistry>(new ObjectUrlRegistry());
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedTracks, setSelectedTracks] = useState<MultiSongPosterTrackItem[]>([]);
  const [ratio, setRatio] = useState<LyricCardAspectRatio>('9:16');
  const [template, setTemplate] = useState<LyricCardTemplateId>('matte-dark');
  const [headline, setHeadline] = useState('Soundtrack Hari Ini');
  const [subtitle, setSubtitle] = useState('Pilihan lagu favorit di ReFourX');
  const [showWatermark, setShowWatermark] = useState(true);
  const [backdropDim, setBackdropDim] = useState(0.5);

  const [bgMediaElement, setBgMediaElement] = useState<
    HTMLImageElement | HTMLVideoElement | null
  >(null);
  const [bgMediaLabel, setBgMediaLabel] = useState<string | null>(null);
  const [artworkMap, setArtworkMap] = useState<Map<string, HTMLImageElement | null>>(new Map());
  const [busyAction, setBusyAction] = useState<'download' | 'share' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Initialize 1..3 starter songs when opened
  useEffect(() => {
    if (!open) return;
    setNotice(null);
    const seed: Track[] = [];
    if (initialTrack) seed.push(initialTrack);
    for (const t of availableTracks) {
      if (seed.length >= 3) break;
      if (!seed.some((s) => s.id === t.id)) seed.push(t);
    }
    setSelectedTracks(clampMultiSongPosterTracks(seed.map(trackToPosterItem)));
  }, [open, initialTrack, availableTracks]);

  // Strict ObjectURL cleanup on unmount / close
  useEffect(() => {
    const registry = urlRegistryRef.current;
    if (!open) {
      registry.revokeAll();
      setBgMediaElement(null);
      setBgMediaLabel(null);
    }
    return () => {
      registry.revokeAll();
    };
  }, [open]);

  // Load CORS-safe artwork thumbnails for selected songs
  useEffect(() => {
    if (!open || selectedTracks.length === 0) return;
    let active = true;
    void Promise.all(
      selectedTracks.map(async (item) => {
        const img = await loadCorsImage(item.artworkUrl ?? undefined);
        return [item.id, img] as const;
      })
    ).then((pairs) => {
      if (!active) return;
      setArtworkMap(new Map(pairs));
    });
    return () => {
      active = false;
    };
  }, [open, selectedTracks]);

  // Re-render poster canvas whenever config or loaded artwork changes
  useEffect(() => {
    if (!open || !canvasRef.current) return;
    renderMultiSongPosterCanvas({
      canvas: canvasRef.current,
      config: {
        tracks: selectedTracks,
        ratio,
        template,
        headline,
        subtitle,
        showWatermark,
        backdropDim,
      },
      backgroundMedia: bgMediaElement,
      trackArtworkMap: artworkMap,
    });
  }, [
    open,
    selectedTracks,
    ratio,
    template,
    headline,
    subtitle,
    showWatermark,
    backdropDim,
    bgMediaElement,
    artworkMap,
  ]);

  const unselectedCandidates = useMemo(
    () =>
      availableTracks.filter((t) => !selectedTracks.some((s) => s.id === t.id)).slice(0, 12),
    [availableTracks, selectedTracks]
  );

  if (!open) return null;

  const handleImportBackground = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    urlRegistryRef.current.revokeAll();
    const url = urlRegistryRef.current.create(file);
    setBgMediaLabel(file.name);

    if (file.type.startsWith('video/')) {
      const video = document.createElement('video');
      video.src = url;
      video.muted = true;
      video.playsInline = true;
      video.crossOrigin = 'anonymous';
      video.onloadeddata = () => {
        video.currentTime = Math.min(1, video.duration ? video.duration * 0.2 : 0);
      };
      video.onseeked = () => {
        setBgMediaElement(video);
      };
      video.load();
    } else {
      const img = new Image();
      img.onload = () => setBgMediaElement(img);
      img.src = url;
    }
  };

  const handleAddTrack = (t: Track) => {
    if (selectedTracks.length >= MULTI_SONG_POSTER_MAX_TRACKS) return;
    setSelectedTracks((prev) => clampMultiSongPosterTracks([...prev, trackToPosterItem(t)]));
  };

  const handleRemoveTrack = (id: string) => {
    setSelectedTracks((prev) => prev.filter((item) => item.id !== id));
  };

  const handleMoveTrack = (idx: number, dir: -1 | 1) => {
    setSelectedTracks((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const handleExport = async (mode: 'download' | 'share') => {
    if (!canvasRef.current || selectedTracks.length === 0) return;
    setBusyAction(mode);
    setNotice(null);
    try {
      const blob = await exportCanvasToPngBlob(canvasRef.current);
      if (!blob) {
        setNotice('Gagal mengekspor gambar poster.');
        return;
      }
      const filename = `refourx-poster-${ratio.replace(':', 'x')}.png`;
      if (mode === 'download') {
        downloadPngBlob(blob, filename);
        setNotice('Poster berhasil diunduh.');
      } else {
        const res = await shareLyricQuoteCardBlob({
          blob,
          filename,
          track: {
            title: headline || selectedTracks[0].title,
            artist: selectedTracks[0].artist,
          },
        });
        setNotice(res === 'shared' ? 'Siap dibagikan ke Story / TikTok.' : 'Poster diunduh.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[82] bg-black/80 backdrop-blur-xl flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Multi-Song Poster Editor"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl rounded-3xl bg-[#0D100E] border border-white/12 text-white shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        <header className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-[#C4F135]" />
            <div>
              <h2 className="font-display text-base font-bold leading-tight">
                Multi-Song Poster Editor
              </h2>
              <p className="text-[11px] text-white/55">
                Gabungkan 1 foto/klip pribadi dengan 1–5 kartu lagu bergaya editorial
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup editor poster"
            className="w-8 h-8 rounded-full bg-white/[0.07] hover:bg-white/[0.15] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-5 p-5">
          {/* Left: Live High-Res Canvas Preview */}
          <div className="lg:col-span-5 flex flex-col items-center justify-center rounded-2xl bg-black/45 border border-white/[0.07] p-4">
            <canvas
              ref={canvasRef}
              className="max-h-[56vh] w-auto max-w-full rounded-2xl shadow-[0_18px_50px_rgba(0,0,0,0.7)]"
            />
            <p className="mt-2.5 text-[11px] font-mono text-white/45">
              {LYRIC_CARD_DIMENSIONS[ratio].width}×{LYRIC_CARD_DIMENSIONS[ratio].height} ·{' '}
              {selectedTracks.length}/5 Lagu
            </p>
          </div>

          {/* Right: Controls */}
          <div className="lg:col-span-7 space-y-4">
            {/* 1. Background Photo / Video Import */}
            <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white/90 inline-flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-[#C4F135]" />
                  <span>Latar Foto / Klip Video Pribadi</span>
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/mp4,video/quicktime,video/webm"
                  onChange={handleImportBackground}
                  className="hidden"
                />
                <div className="flex items-center gap-1.5">
                  {bgMediaElement && (
                    <button
                      type="button"
                      onClick={() => {
                        urlRegistryRef.current.revokeAll();
                        setBgMediaElement(null);
                        setBgMediaLabel(null);
                      }}
                      className="h-7 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-white/70 cursor-pointer"
                    >
                      Hapus
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="h-7 px-3 rounded-lg bg-[#C4F135] text-[#080B09] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Upload className="w-3 h-3" />
                    <span>Pilih Media</span>
                  </button>
                </div>
              </div>
              {bgMediaLabel && (
                <p className="text-[11px] font-mono text-[#C4F135] truncate">
                  Terpasang: {bgMediaLabel}
                </p>
              )}
              <div className="flex items-center gap-3">
                <span className="text-[11px] text-white/60 shrink-0">Scrim Keterbacaan</span>
                <input
                  type="range"
                  min={0.2}
                  max={0.78}
                  step={0.02}
                  value={backdropDim}
                  onChange={(e) => setBackdropDim(parseFloat(e.target.value))}
                  className="takt-range flex-1"
                />
              </div>
            </div>

            {/* 2. Template & Aspect Ratio */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-3 space-y-2">
                <span className="text-[11px] font-mono uppercase tracking-wider text-white/55">
                  Template Editorial
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {EDITORIAL_QUOTE_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setTemplate(tpl.id)}
                      className={`px-2.5 py-2 rounded-xl text-left text-[11px] font-semibold transition-colors cursor-pointer ${
                        template === tpl.id
                          ? 'bg-[#C4F135] text-[#080B09]'
                          : 'bg-white/[0.05] text-white/80 hover:bg-white/[0.1]'
                      }`}
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-3 space-y-2">
                <span className="text-[11px] font-mono uppercase tracking-wider text-white/55">
                  Rasio Poster
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {RATIOS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRatio(r)}
                      className={`h-9 rounded-xl text-xs font-mono font-bold transition-colors cursor-pointer ${
                        ratio === r
                          ? 'bg-[#C4F135] text-[#080B09]'
                          : 'bg-white/[0.05] text-white/75 hover:bg-white/[0.1]'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <label className="flex items-center gap-2 pt-1 text-[11px] text-white/75 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showWatermark}
                    onChange={(e) => setShowWatermark(e.target.checked)}
                    className="accent-[#C4F135]"
                  />
                  <span>Tampilkan Watermark Halus ReFourX</span>
                </label>
              </div>
            </div>

            {/* 3. Headline & Subtitle */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder="Judul poster (mis. Late Night Drive)"
                className="h-9 rounded-xl bg-black/45 border border-white/12 px-3 text-xs text-white"
              />
              <input
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="Subjudul opsional"
                className="h-9 rounded-xl bg-black/45 border border-white/12 px-3 text-xs text-white"
              />
            </div>

            {/* 4. Selected Song Cards (1..5) */}
            <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">
                  Kartu Lagu Terpilih ({selectedTracks.length}/{MULTI_SONG_POSTER_MAX_TRACKS})
                </span>
              </div>

              <div className="space-y-1.5">
                {selectedTracks.map((item, idx) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-black/35 px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold truncate">{item.title}</p>
                      <p className="text-[11px] text-white/55 truncate">{item.artist}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveTrack(idx, -1)}
                        aria-label="Naikkan urutan"
                        className="w-7 h-7 rounded-lg bg-white/[0.06] disabled:opacity-30 flex items-center justify-center cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === selectedTracks.length - 1}
                        onClick={() => handleMoveTrack(idx, 1)}
                        aria-label="Turunkan urutan"
                        className="w-7 h-7 rounded-lg bg-white/[0.06] disabled:opacity-30 flex items-center justify-center cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={selectedTracks.length <= 1}
                        onClick={() => handleRemoveTrack(item.id)}
                        aria-label="Hapus kartu lagu"
                        className="w-7 h-7 rounded-lg text-white/55 hover:text-rose-400 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {selectedTracks.length < MULTI_SONG_POSTER_MAX_TRACKS &&
                unselectedCandidates.length > 0 && (
                  <div className="pt-2 border-t border-white/[0.07]">
                    <p className="text-[11px] text-white/55 mb-1.5">
                      Tambah dari Riwayat / Pustaka:
                    </p>
                    <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto no-scrollbar">
                      {unselectedCandidates.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => handleAddTrack(t)}
                          className="h-7 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-[11px] text-white/85 inline-flex items-center gap-1 max-w-[180px] cursor-pointer"
                        >
                          <Plus className="w-3 h-3 text-[#C4F135] shrink-0" />
                          <span className="truncate">{t.title}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
            </div>

            {notice && <p className="text-xs text-[#C4F135]">{notice}</p>}

            {/* Export Actions */}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={busyAction !== null || selectedTracks.length === 0}
                onClick={() => void handleExport('download')}
                className="h-10 px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                <Download className="w-4 h-4" />
                <span>Simpan PNG</span>
              </button>
              <button
                type="button"
                disabled={busyAction !== null || selectedTracks.length === 0}
                onClick={() => void handleExport('share')}
                className="h-10 px-4 rounded-xl bg-[#C4F135] text-[#080B09] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                <Share2 className="w-4 h-4" />
                <span>Bagikan ke Story / TikTok</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
