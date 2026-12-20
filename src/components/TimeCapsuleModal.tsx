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
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-3xl bg-[#0F1410] border border-white/[0.08] p-5 sm:p-6 space-y-5 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#121713] border border-[#C4F135]/35 flex items-center justify-center text-[#C4F135]">
              <Gift className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-[#F4F7F4]">ReFourX Time Capsule</h2>
              <p className="text-xs text-[#8E9690]">
                Kunci lagu kenangan &amp; pesan pribadimu hingga tanggal spesial di masa depan
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Time Capsule"
            className="w-9 h-9 rounded-full bg-[#121713] border border-white/[0.08] hover:bg-[#171D19] flex items-center justify-center text-[#F4F7F4] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Celebratory Reveal Banner */}
        {revealedCapsule && (
          <div className="rounded-2xl bg-[#121713] border border-[#C4F135]/45 p-5 space-y-2">
            <p className="font-mono text-xs font-bold uppercase tracking-wider text-[#C4F135] inline-flex items-center gap-1.5">
              <Sparkles className="w-4 h-4" />
              <span>Kapsul Waktu Terbuka!</span>
            </p>
            <h3 className="font-display text-xl font-bold text-[#F4F7F4]">
              {revealedCapsule.track.title} — {revealedCapsule.track.artist}
            </h3>
            <p className="text-sm text-[#8E9690] italic">&ldquo;{revealedCapsule.note}&rdquo;</p>
          </div>
        )}

        {/* Create New Capsule Form */}
        <form
          onSubmit={handleCreate}
          className="rounded-2xl bg-[#121713] border border-white/[0.08] p-4 sm:p-5 space-y-3.5"
        >
          <p className="text-xs font-bold text-[#F4F7F4]">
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
              className="h-10 px-3.5 rounded-xl bg-[#0B0F0C] border border-white/[0.08] text-xs text-[#F4F7F4] focus:outline-none focus:border-[#C4F135]"
            />
            <div className="relative flex items-center">
              <Calendar className="w-3.5 h-3.5 text-[#8E9690] absolute left-3 pointer-events-none" />
              <input
                type="date"
                value={customDate}
                onChange={(e) => setCustomDate(e.target.value)}
                aria-label="Tanggal buka khusus"
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#0B0F0C] border border-white/[0.08] text-xs font-mono text-[#F4F7F4] focus:outline-none focus:border-[#C4F135]"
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
                className={`h-8 px-3.5 rounded-full text-xs font-bold cursor-pointer border ${
                  !customDate && presetMonths === Number(m)
                    ? 'bg-[#C4F135] border-[#C4F135] text-[#0B0F0C]'
                    : 'bg-[#0F1410] border-white/[0.08] text-[#8E9690] hover:text-[#F4F7F4]'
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
            className="w-full rounded-xl bg-[#0B0F0C] border border-white/[0.08] p-3 text-xs text-[#F4F7F4] placeholder:text-[#636C66] focus:outline-none focus:border-[#C4F135]"
          />

          <button
            type="submit"
            disabled={!currentTrack}
            className="w-full h-10 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] disabled:opacity-45 text-[#0B0F0C] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Kunci Kapsul Waktu</span>
          </button>
        </form>

        {/* Capsule List */}
        <div className="space-y-2.5">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] font-bold text-[#8E9690]">
            Kapsul Tersimpan ({capsules.length})
          </p>
          {capsules.length === 0 ? (
            <p className="text-xs text-[#636C66] py-4 text-center">
              Belum ada kapsul waktu. Kunci lagu favoritmu hari ini!
            </p>
          ) : (
            capsules.map((cap) => {
              const unlocked = isTimeCapsuleUnlocked(cap);
              return (
                <div
                  key={cap.id}
                  className="rounded-2xl bg-[#121713] border border-white/[0.08] p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#F4F7F4] truncate">
                      {unlocked ? `${cap.track.title} — ${cap.track.artist}` : 'Kapsul Terkunci'}
                    </p>
                    <p className="text-[11px] font-mono tabular-nums text-[#8E9690] inline-flex items-center gap-1.5 mt-0.5">
                      <Clock className="w-3 h-3 text-[#C4F135]" />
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
                        className="h-8 px-3 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>Buka</span>
                      </button>
                    ) : (
                      <span className="h-8 px-3 rounded-full bg-[#0F1410] border border-white/[0.08] text-[#8E9690] text-[11px] inline-flex items-center gap-1">
                        <Unlock className="w-3 h-3 opacity-55" />
                        <span>Terkunci</span>
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setCapsules(deleteTimeCapsule(cap.id))}
                      aria-label="Hapus kapsul"
                      className="w-8 h-8 rounded-full text-[#636C66] hover:text-rose-400 flex items-center justify-center cursor-pointer"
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
