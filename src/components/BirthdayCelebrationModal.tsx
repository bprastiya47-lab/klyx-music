import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Cake, Download, Music2, Play, Sparkles, X } from 'lucide-react';
import { computeWrappedSummary, loadWrappedEvents } from '../services/wrappedStore';
import type { Track } from '../types/music';
import { triggerHaptic } from '../utils/appPreferences';
import { computeBirthdayAge } from '../utils/festivalThemes';
import { TrackArtwork } from './TrackArtwork';

interface BirthdayCelebrationModalProps {
  open: boolean;
  listenerName: string;
  birthDate?: string;
  recentTracks: Track[];
  onClose: () => void;
  onPlayTrack?: (track: Track) => void;
}

const CONFETTI_PIECES = Array.from({ length: 28 }).map((_, i) => ({
  id: i,
  left: `${(i * 3.7 + 2) % 96}%`,
  color: i % 3 === 0 ? '#B8F21D' : i % 3 === 1 ? '#F5C451' : '#FFFFFF',
  width: i % 2 === 0 ? 8 : 6,
  height: i % 3 === 0 ? 14 : 9,
  delay: `${(i % 7) * 0.25}s`,
  dur: `${3.2 + (i % 5) * 0.55}s`,
  dx: `${(i % 2 === 0 ? 1 : -1) * (16 + (i % 4) * 14)}px`,
}));

export const BirthdayCelebrationModal: React.FC<BirthdayCelebrationModalProps> = ({
  open,
  listenerName,
  birthDate,
  recentTracks,
  onClose,
  onPlayTrack,
}) => {
  const [downloadMsg, setDownloadMsg] = useState<string | null>(null);
  const autoPlayedRef = useRef(false);

  const age = useMemo(() => computeBirthdayAge(birthDate), [birthDate]);

  const birthdayAnthem: Track | null = useMemo(() => {
    if (!open) return null;
    const events = loadWrappedEvents();
    const summary = computeWrappedSummary(events, 'all');
    const top = summary.topTracks[0];
    if (top) {
      const match = recentTracks.find(
        (t) =>
          t.id === top.trackId ||
          t.title.toLowerCase() === top.title.toLowerCase()
      );
      return (
        match || {
          id: top.trackId,
          title: top.title,
          artist: top.artist,
          genre: summary.topGenres[0]?.genre || 'Pop',
          duration: 210,
          artworkUrl: recentTracks[0]?.artworkUrl || null,
          streamUrl: null,
          source: 'youtube',
        }
      );
    }
    return recentTracks[0] || null;
  }, [open, recentTracks]);

  // Queue/play #1 track automatically when birthday modal opens
  useEffect(() => {
    if (!open) {
      autoPlayedRef.current = false;
      setDownloadMsg(null);
      return;
    }
    if (birthdayAnthem && onPlayTrack && !autoPlayedRef.current) {
      autoPlayedRef.current = true;
      onPlayTrack(birthdayAnthem);
    }
  }, [birthdayAnthem, onPlayTrack, open]);

  if (!open) return null;

  const safeName = listenerName.trim() || 'Pendengar';

  const handleDownloadBirthdayCard = () => {
    triggerHaptic(10);
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1920;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#060606';
    ctx.fillRect(0, 0, 1080, 1920);

    const glow = ctx.createRadialGradient(540, 480, 40, 540, 480, 620);
    glow.addColorStop(0, 'rgba(184,242,29,0.34)');
    glow.addColorStop(0.5, 'rgba(245,196,81,0.18)');
    glow.addColorStop(1, 'rgba(6,6,6,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 1080, 1920);

    // Confetti dots on card
    for (let i = 0; i < 42; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#B8F21D' : '#F5C451';
      ctx.globalAlpha = 0.7;
      ctx.fillRect((i * 97) % 1020 + 24, (i * 173) % 1820 + 30, 14, 24);
    }
    ctx.globalAlpha = 1;

    ctx.fillStyle = '#B8F21D';
    ctx.font = '800 32px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ReFourX BIRTHDAY EDITION', 540, 260);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 84px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('Selamat Ulang Tahun,', 540, 420);
    ctx.fillStyle = '#B8F21D';
    ctx.fillText(`${safeName.slice(0, 18)}!`, 540, 520);

    if (age) {
      ctx.fillStyle = 'rgba(245,196,81,0.18)';
      ctx.beginPath();
      ctx.roundRect(350, 585, 380, 82, 41);
      ctx.fill();
      ctx.strokeStyle = '#F5C451';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#F5C451';
      ctx.font = '800 36px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(`Milestone Ke-${age} Tahun`, 540, 639);
    }

    // Soundtrack Box
    ctx.fillStyle = 'rgba(18,22,18,0.92)';
    ctx.beginPath();
    ctx.roundRect(110, 820, 860, 360, 44);
    ctx.fill();
    ctx.strokeStyle = 'rgba(184,242,29,0.45)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '700 26px monospace';
    ctx.fillText('SOUNDTRACK ULANG TAHUN #1 KAMU', 540, 910);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 48px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      (birthdayAnthem?.title || 'Birthday Mix Spesial').slice(0, 28),
      540,
      1005
    );
    ctx.fillStyle = '#B8F21D';
    ctx.font = '600 34px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      (birthdayAnthem?.artist || 'ReFourX Curated').slice(0, 34),
      540,
      1075
    );

    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '600 28px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('ReFourX Music · Semoga harimu penuh harmoni', 540, 1780);

    const a = document.createElement('a');
    a.download = `klyx-birthday-card-${Date.now()}.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
    setDownloadMsg('Kartu Ulang Tahun PNG 9:16 berhasil diunduh!');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Perayaan Ulang Tahun ReFourX"
      onClick={onClose}
      className="fixed inset-0 z-[96] bg-black/88 backdrop-blur-2xl flex items-center justify-center p-4 overflow-hidden"
    >
      {/* Animated #B8F21D + Gold Confetti Particle Burst */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        {CONFETTI_PIECES.map((c) => (
          <span
            key={c.id}
            className="klyx-confetti-piece absolute top-0 rounded-sm"
            style={{
              left: c.left,
              width: `${c.width}px`,
              height: `${c.height}px`,
              backgroundColor: c.color,
              ['--confetti-delay' as string]: c.delay,
              ['--confetti-dur' as string]: c.dur,
              ['--confetti-dx' as string]: c.dx,
            }}
          />
        ))}
      </div>

      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background:
            'radial-gradient(ellipse 95% 60% at 50% 0%, rgba(184,242,29,0.26), rgba(245,196,81,0.12) 45%, #060606 78%)',
        }}
        className="relative z-10 w-full max-w-md rounded-[32px] border border-[#B8F21D]/40 shadow-[0_24px_80px_rgba(0,0,0,0.85)] p-6 text-center space-y-5 overflow-hidden"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup ucapan ulang tahun"
          className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="w-16 h-16 rounded-2xl bg-[#B8F21D]/15 border border-[#B8F21D]/45 flex items-center justify-center mx-auto shadow-[0_0_32px_rgba(184,242,29,0.28)]">
          <Cake className="w-8 h-8 text-[#B8F21D]" />
        </div>

        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F5C451]/15 border border-[#F5C451]/40 text-[11px] font-bold uppercase tracking-widest text-[#F5C451]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{age ? `Milestone Ke-${age} Tahun` : 'Hari Spesialmu'}</span>
          </div>
          <h2 className="font-display text-3xl font-black text-white leading-tight">
            Selamat Ulang Tahun, <span className="text-[#B8F21D]">{safeName}!</span>
          </h2>
          <p className="text-xs text-white/70 leading-relaxed max-w-xs mx-auto">
            Semoga tahun barumu dipenuhi melodi terbaik, kesehatan, dan momen indah bersama ReFourX.
          </p>
        </div>

        {/* #1 Most Played Personal Birthday Soundtrack */}
        <div className="rounded-2xl bg-[#0D100D]/90 border border-white/12 p-3.5 flex items-center gap-3 text-left">
          <div className="w-14 h-14 rounded-xl overflow-hidden bg-[#161916] shrink-0">
            {birthdayAnthem ? (
              <TrackArtwork track={birthdayAnthem} extraDataSaver={false} className="w-full h-full" />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <Music2 className="w-6 h-6 text-[#B8F21D]" />
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#B8F21D]">
              Soundtrack Ulang Tahun #1 Kamu
            </p>
            <p className="text-sm font-bold text-white truncate">
              {birthdayAnthem ? birthdayAnthem.title : 'Birthday Mix Spesial Untukmu'}
            </p>
            <p className="text-xs text-white/60 truncate">
              {birthdayAnthem ? birthdayAnthem.artist : 'Diputar otomatis untukmu'}
            </p>
          </div>
          {birthdayAnthem && onPlayTrack && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic(8);
                onPlayTrack(birthdayAnthem);
              }}
              aria-label="Putar soundtrack ulang tahun"
              className="w-10 h-10 rounded-full bg-[#B8F21D] text-[#060606] flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current ml-0.5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={handleDownloadBirthdayCard}
            className="h-11 rounded-full bg-[#B8F21D] hover:bg-[#c8f845] text-[#060606] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Unduh Kartu PNG</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-11 rounded-full bg-white/[0.10] hover:bg-white/[0.16] border border-white/15 text-white text-xs font-bold cursor-pointer"
          >
            Lanjut ke Beranda
          </button>
        </div>

        {downloadMsg && (
          <p className="text-[11px] text-[#B8F21D] font-medium">{downloadMsg}</p>
        )}
      </div>
    </div>
  );
};
