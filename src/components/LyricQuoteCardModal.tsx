import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Layers, Share2, Sparkles, X } from 'lucide-react';
import type { Track } from '../types/music';
import { triggerHaptic } from '../utils/appPreferences';
import {
  buildLyricCardFilename,
  downloadPngBlob,
  EDITORIAL_QUOTE_TEMPLATES,
  exportCanvasToPngBlob,
  extractDominantColorFromImage,
  loadCorsImage,
  LYRIC_CARD_DIMENSIONS,
  LYRIC_CARD_EXTENDED_MAX_LINES,
  renderLyricQuoteCardCanvas,
  sanitizeLyricCardLines,
  shareLyricQuoteCardBlob,
  type LyricCardAspectRatio,
  type LyricCardTemplateId,
} from '../services/lyricQuoteCard';

interface LyricQuoteCardModalProps {
  open: boolean;
  track: Track;
  lines: string[];
  ambientColor?: string;
  onClose: () => void;
  onOpenFullStudio?: (lines: string[]) => void;
  onOpenMultiSongPoster?: () => void;
}

const RATIO_ORDER: readonly LyricCardAspectRatio[] = ['9:16', '4:5', '1:1'];

export const LyricQuoteCardModal: React.FC<LyricQuoteCardModalProps> = ({
  open,
  track,
  lines,
  ambientColor,
  onClose,
  onOpenFullStudio,
  onOpenMultiSongPoster,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [ratio, setRatio] = useState<LyricCardAspectRatio>('9:16');
  const [template, setTemplate] = useState<LyricCardTemplateId>('matte-dark');
  const [artworkImg, setArtworkImg] = useState<HTMLImageElement | null>(null);
  const [dominantHex, setDominantHex] = useState<string>(ambientColor || '#243528');
  const [busyAction, setBusyAction] = useState<'download' | 'share' | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const cleanLines = useMemo(
    () => sanitizeLyricCardLines(lines, LYRIC_CARD_EXTENDED_MAX_LINES),
    [lines]
  );

  useEffect(() => {
    if (!open) return;
    let active = true;
    setStatusNotice(null);
    void loadCorsImage(track.artworkUrl ?? undefined).then((img) => {
      if (!active) return;
      setArtworkImg(img);
      const extracted = extractDominantColorFromImage(img, ambientColor || '#243528');
      setDominantHex(extracted);
    });
    return () => {
      active = false;
    };
  }, [ambientColor, open, track.artworkUrl]);

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    renderLyricQuoteCardCanvas({
      canvas: canvasRef.current,
      track,
      lines: cleanLines,
      ratio,
      template,
      artworkImage: artworkImg,
      dominantHex,
    });
  }, [artworkImg, cleanLines, dominantHex, open, ratio, template, track]);

  if (!open) return null;

  const handleDownload = async () => {
    if (!canvasRef.current || busyAction) return;
    triggerHaptic(8);
    setBusyAction('download');
    try {
      const blob = await exportCanvasToPngBlob(canvasRef.current);
      if (!blob) {
        setStatusNotice('Gagal membuat PNG. Coba lagi.');
        return;
      }
      const filename = buildLyricCardFilename(track, ratio);
      downloadPngBlob(blob, filename);
      setStatusNotice('Poster PNG berhasil diunduh.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleShare = async () => {
    if (!canvasRef.current || busyAction) return;
    triggerHaptic(8);
    setBusyAction('share');
    try {
      const blob = await exportCanvasToPngBlob(canvasRef.current);
      if (!blob) {
        setStatusNotice('Gagal menyiapkan gambar untuk dibagikan.');
        return;
      }
      const filename = buildLyricCardFilename(track, ratio);
      const outcome = await shareLyricQuoteCardBlob({ blob, filename, track });
      setStatusNotice(
        outcome === 'shared'
          ? 'Kartu Lirik siap dibagikan ke WhatsApp atau IG Story.'
          : 'Browser tidak mendukung berbagi langsung — PNG otomatis diunduh.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[82] bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Kartu Lirik ReFourX"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[92dvh] rounded-t-3xl sm:rounded-3xl bg-[#0E120F] border border-white/12 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-white truncate">Kartu Lirik Editorial</h3>
            <p className="text-xs text-white/55 truncate">
              {cleanLines.length} baris (maks. 5) · {track.title}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Kartu Lirik"
            className="w-11 h-11 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-white flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Multi-Ratio Selector + Editorial Templates + Live Canvas Preview */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {/* Segmented Ratio Selector */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#151A16] border border-white/10">
            {RATIO_ORDER.map((r) => {
              const spec = LYRIC_CARD_DIMENSIONS[r];
              const active = ratio === r;
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    setRatio(r);
                  }}
                  className={`min-h-[42px] px-2 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#C4F135] text-[#0B0F0C]'
                      : 'text-white/75 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  {spec.label}
                </button>
              );
            })}
          </div>

          {/* 4 Editorial Templates */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {EDITORIAL_QUOTE_TEMPLATES.map((tpl) => {
              const active = template === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic(5);
                    setTemplate(tpl.id);
                  }}
                  className={`px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-[#C4F135]/70 bg-[#C4F135]/12 text-white'
                      : 'border-white/10 bg-[#151A16] text-white/70 hover:text-white hover:border-white/20'
                  }`}
                >
                  <div className="text-[11px] font-semibold truncate">{tpl.label}</div>
                  <div className="text-[10px] text-white/45 truncate">{tpl.subtitle}</div>
                </button>
              );
            })}
          </div>

          {/* Crisp Canvas Poster Preview */}
          <div className="w-full flex items-center justify-center rounded-2xl bg-[#070908] border border-white/[0.07] p-3">
            <canvas
              ref={canvasRef}
              aria-label={`Pratinjau Kartu Lirik ${ratio}`}
              className="max-h-[44vh] w-auto max-w-full rounded-xl shadow-2xl object-contain"
            />
          </div>

          {statusNotice && (
            <p role="status" className="text-xs text-center text-[#C4F135] font-medium">
              {statusNotice}
            </p>
          )}
        </div>

        {/* Bottom Primary Actions */}
        <div className="px-5 py-4 border-t border-white/10 bg-[#0B0F0C] flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleShare()}
            className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#C4F135] hover:bg-[#d3fa5c] disabled:opacity-60 text-[#0B0F0C] text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Share2 className="w-4 h-4 shrink-0" />
            <span>{busyAction === 'share' ? 'Menyiapkan...' : 'Bagikan Story / WA'}</span>
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleDownload()}
            className="flex-1 min-h-[46px] px-4 rounded-xl bg-white/[0.1] hover:bg-white/[0.16] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>{busyAction === 'download' ? 'Menyimpan...' : 'Unduh PNG'}</span>
          </button>

          {onOpenMultiSongPoster && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                onClose();
                onOpenMultiSongPoster();
              }}
              className="w-full sm:w-auto min-h-[44px] px-3.5 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.1] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 text-[#C4F135]" />
              <span>Poster 1–5 Lagu</span>
            </button>
          )}

          {onOpenFullStudio && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                onClose();
                onOpenFullStudio(cleanLines);
              }}
              className="w-full sm:w-auto min-h-[44px] px-3.5 rounded-xl border border-white/12 text-white/75 hover:text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Edit di Studio</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
