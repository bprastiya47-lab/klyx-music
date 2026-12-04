import React, { useEffect, useRef, useState } from 'react';
import { Download, Image as ImageIcon, ShieldCheck, Sparkles, X } from 'lucide-react';
import {
  renderStudioPosterToCanvas,
  type StudioAspectRatio,
  type StudioTemplateId,
} from '../services/studioRenderer';

interface TaktStudioModalProps {
  open: boolean;
  trackTitle: string;
  artist: string;
  defaultLyrics?: string[];
  onClose: () => void;
}

/**
 * TAKT Studio Modal — Create 9:16 / 1:1 lyric posters with 100% on-device privacy (S19).
 */
export const TaktStudioModal: React.FC<TaktStudioModalProps> = ({
  open,
  trackTitle,
  artist,
  defaultLyrics = ['Dengarkan musik tanpa batas', 'Dengan ruang gelap hangat TAKT'],
  onClose,
}) => {
  const [aspect, setAspect] = useState<StudioAspectRatio>('9:16');
  const [template, setTemplate] = useState<StudioTemplateId>('warm-charcoal');
  const [lyricsText, setLyricsText] = useState(defaultLyrics.slice(0, 5).join('\n'));
  const [photoImg, setPhotoImg] = useState<HTMLImageElement | null>(null);
  const [depthCutout, setDepthCutout] = useState(true);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    const lines = lyricsText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 5);
    renderStudioPosterToCanvas(canvasRef.current, {
      aspect,
      template,
      trackTitle: trackTitle || 'TAKT Audio',
      artist: artist || 'Pendengar TAKT',
      lyricLines: lines.length > 0 ? lines : ['TAKT · Spektrum Hidup'],
      backgroundPhoto: photoImg,
      enableDepthCutout: depthCutout,
    });
  }, [artist, aspect, depthCutout, lyricsText, open, photoImg, template, trackTitle]);

  if (!open) return null;

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => setPhotoImg(img);
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `takt-studio-${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="TAKT Studio"
      className="fixed inset-0 z-[92] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl bg-[#111713] border border-white/[0.10] p-5 sm:p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-[#B8E04A]" />
            <div>
              <h2 className="font-display text-lg font-bold text-[#EDEBE3]">TAKT Studio</h2>
              <p className="text-[11px] text-white/55 inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#6BCB77]" />
                Diproses 100% di perangkat (S19) — foto tidak pernah diunggah ke server
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup TAKT Studio"
            className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-white/70 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
          <div className="flex justify-center bg-black/40 rounded-2xl p-3 border border-white/[0.07]">
            <canvas
              ref={canvasRef}
              className={`rounded-xl shadow-xl ${aspect === '9:16' ? 'max-h-[420px] w-auto' : 'max-h-[340px] w-auto'}`}
            />
          </div>

          <div className="space-y-4">
            <div className="flex gap-2">
              {(['9:16', '1:1'] as StudioAspectRatio[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setAspect(r)}
                  className={`flex-1 h-9 rounded-full text-xs font-semibold cursor-pointer ${
                    aspect === r ? 'bg-[#B8E04A] text-[#0C100D]' : 'bg-white/[0.06] text-white/75'
                  }`}
                >
                  Rasio {r}
                </button>
              ))}
            </div>

            <div className="flex gap-2">
              {(
                [
                  ['warm-charcoal', 'Gelap Hangat'],
                  ['neon-spectrum', 'Spektrum'],
                  ['editorial-bone', 'Terang'],
                ] as Array<[StudioTemplateId, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTemplate(id)}
                  className={`flex-1 h-9 rounded-full text-xs font-medium cursor-pointer ${
                    template === id ? 'bg-white/20 text-white border border-[#B8E04A]' : 'bg-white/[0.06] text-white/65'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-white/65">Potongan Lirik (maks. 5 baris)</label>
              <textarea
                rows={4}
                value={lyricsText}
                onChange={(e) => setLyricsText(e.target.value)}
                className="w-full rounded-xl bg-[#0C100D] border border-white/[0.10] p-3 text-xs text-[#EDEBE3] focus:outline-none focus:border-[#B8E04A]"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <label className="h-9 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white inline-flex items-center gap-2 cursor-pointer">
                <ImageIcon className="w-3.5 h-3.5 text-[#B8E04A]" />
                <span>Pilih Foto Latar</span>
                <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-white/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={depthCutout}
                  onChange={(e) => setDepthCutout(e.target.checked)}
                  className="accent-[#B8E04A]"
                />
                <span>Efek Depth</span>
              </label>
            </div>

            <button
              type="button"
              onClick={handleExportPng}
              className="w-full h-11 rounded-full bg-[#B8E04A] hover:bg-[#C8EB63] text-[#0C100D] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Simpan Poster PNG (Siap Story / Status)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
