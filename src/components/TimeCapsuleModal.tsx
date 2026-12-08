import React, { useEffect, useState } from 'react';
import { Calendar, Clock, Gift, Lock, Play, Sparkles, Trash2, Unlock, X } from 'lucide-react';
import {
  createTimeCapsule,
  deleteTimeCapsule,
  formatCapsuleCountdown,
  isTimeCapsuleUnlocked,
  loadTimeCapsules,
  markTimeCapsuleOpened,
  type MusicTimeCapsule,
} from '../services/timeCapsule';
import type { Track } from '../types/music';
import { triggerHaptic } from '../utils/appPreferences';

interface TimeCapsuleModalProps {
  open: boolean;
  currentTrack: Track | null;
  onClose: () => void;
  onPlayTrack: (track: Track) => void;
}

export const TimeCapsuleModal: React.FC<TimeCapsuleModalProps> = ({
  open,
  currentTrack,
  onClose,
  onPlayTrack,
}) => {
  const [capsules, setCapsules] = useState<MusicTimeCapsule[]>([]);
  const [note, setNote] = useState('');
  const [recipient, setRecipient] = useState('Diri Sendiri');
  const [presetMonths, setPresetMonths] = useState<number>(1);
  const [customDate, setCustomDate] = useState('');
  const [revealedCapsule, setRevealedCapsule] = useState<MusicTimeCapsule | null>(null);

  useEffect(() => {
    if (open) setCapsules(loadTimeCapsules());
  }, [open]);

  if (!open) return null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentTrack) return;
    triggerHaptic(10);
    const unlockAtMs = customDate
      ? Date.parse(`${customDate}T00:00:00`) || Date.now() + 30 * 86_400_000
      : Date.now() + presetMonths * 30 * 86_400_000;

    createTimeCapsule({
      track: currentTrack,
      note: note.trim() || `Kenangan lagu "${currentTrack.title}" untuk masa depan.`,
      recipient,
      unlockAtMs,
    });
    setCapsules(loadTimeCapsules());
    setNote('');
    setCustomDate('');
  };

  const handleOpenCapsule = (cap: MusicTimeCapsule) => {
    if (!isTimeCapsuleUnlocked(cap)) return;
    triggerHaptic(12);
    setCapsules(markTimeCapsuleOpened(cap.id));
    setRevealedCapsule(cap);
    onPlayTrack({
      id: cap.track.id,
      videoId: cap.track.videoId,
      title: cap.track.title,
      artist: cap.track.artist,
      genre: 'Time Capsule',
      duration: cap.track.duration,
      artworkUrl: cap.track.artworkUrl,
      streamUrl: null,
      source: cap.track.videoId ? 'youtube' : 'studio',
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ReFourX Time Capsule"
      onClick={onClose}
      className="fixed inset-0 z-[92] bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-3xl bg-[#090909] border border-white/[0.10] p-5 sm:p-6 space-y-5 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Gift className="w-5 h-5 text-[#FFFFFF]" />
            <div>
              <h2 className="font-display text-lg font-bold text-[#FFFFFF]">ReFourX Time Capsule</h2>
              <p className="text-xs text-white/55">
                Kunci lagu kenangan &amp; pesan pribadimu hingga tanggal spesial di masa depan
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Time Capsule"
            className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-white/75 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Celebratory Reveal Banner */}
        {revealedCapsule && (
          <div className="rounded-3xl bg-gradient-to-br from-[#FFFFFF]/25 via-[#17231A] to-[#090909] border border-[#FFFFFF]/55 p-5 space-y-2">
            <p className="text-xs font-bold text-[#FFFFFF] inline-flex items-center gap-1.5">
              <Sparkles className="w-4 h-4" />
              <span>Kapsul Waktu Terbuka!</span>
            </p>
            <h3 className="font-display text-xl font-bold text-[#FFFFFF]">
              {revealedCapsule.track.title} — {revealedCapsule.track.artist}
            </h3>
            <p className="text-sm text-[#FFFFFF]/90 italic">"{revealedCapsule.note}"</p>
          </div>
        )}

        {/* Create New Capsule Form */}
        <form
          onSubmit={handleCreate}
          className="rounded-3xl bg-[#141414] border border-white/[0.08] p-4 sm:p-5 space-y-3.5"
        >
          <p className="text-xs font-bold text-[#FFFFFF]">
            {currentTrack
              ? `Kunci Lagu Aktif: ${currentTrack.title} — ${currentTrack.artist}`
              : 'Putar 1 lagu dulu untuk dikunci dalam Kapsul Waktu'}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder="Untuk (Diri Sendiri atau @username)"
              className="h-10 px-3.5 rounded-xl bg-[#090909] border border-white/10 text-xs text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]"
            />
            <div className="relative flex items-center">
              <Calendar className="w-3.5 h-3.5 text-white/45 absolute left-3 pointer-events-none" />
              <input
                type="date"
                value={customDate}
                onChange={(e) => setCustomDate(e.target.value)}
                aria-label="Tanggal buka khusus"
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#090909] border border-white/10 text-xs text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              [1, '1 Bulan'],
              [6, '6 Bulan'],
              [12, '1 Tahun'],
            ].map(([m, lbl]) => (
              <button
                key={String(m)}
                type="button"
                onClick={() => {
                  setPresetMonths(Number(m));
                  setCustomDate('');
                }}
                className={`h-8 px-3.5 rounded-full text-xs font-semibold cursor-pointer ${
                  !customDate && presetMonths === Number(m)
                    ? 'bg-[#FFFFFF] text-[#090909]'
                    : 'bg-white/[0.06] text-white/75'
                }`}
              >
                {lbl} Lagi
              </button>
            ))}
          </div>

          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Tulis pesan untuk masa depan saat lagu ini diputar lagi..."
            maxLength={300}
            className="w-full rounded-xl bg-[#090909] border border-white/10 p-3 text-xs text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]"
          />

          <button
            type="submit"
            disabled={!currentTrack}
            className="w-full h-10 rounded-full bg-[#FFFFFF] hover:bg-[#E4E4E7] disabled:opacity-45 text-[#090909] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Kunci Kapsul Waktu</span>
          </button>
        </form>

        {/* Capsule List */}
        <div className="space-y-2.5">
          <p className="text-xs font-bold text-white/60">Kapsul Tersimpan ({capsules.length})</p>
          {capsules.length === 0 ? (
            <p className="text-xs text-white/45 py-4 text-center">
              Belum ada kapsul waktu. Kunci lagu favoritmu hari ini!
            </p>
          ) : (
            capsules.map((cap) => {
              const unlocked = isTimeCapsuleUnlocked(cap);
              return (
                <div
                  key={cap.id}
                  className="rounded-2xl bg-[#141414] border border-white/[0.07] p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#FFFFFF] truncate">
                      {unlocked ? `${cap.track.title} — ${cap.track.artist}` : 'Kapsul Terkunci'}
                    </p>
                    <p className="text-[11px] text-white/55 inline-flex items-center gap-1.5 mt-0.5">
                      <Clock className="w-3 h-3 text-[#FFFFFF]" />
                      <span>
                        Untuk {cap.recipient} · {formatCapsuleCountdown(cap.unlockAtMs)}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {unlocked ? (
                      <button
                        type="button"
                        onClick={() => handleOpenCapsule(cap)}
                        className="h-8 px-3 rounded-full bg-[#FFFFFF] text-[#090909] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>Buka</span>
                      </button>
                    ) : (
                      <span className="h-8 px-3 rounded-full bg-white/[0.06] text-white/50 text-[11px] inline-flex items-center gap-1">
                        <Unlock className="w-3 h-3 opacity-45" />
                        <span>Terkunci</span>
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setCapsules(deleteTimeCapsule(cap.id))}
                      aria-label="Hapus kapsul"
                      className="w-8 h-8 rounded-full text-white/40 hover:text-rose-400 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
