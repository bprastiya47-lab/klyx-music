import React, { useState } from 'react';
import { Calendar, Flame, Gamepad2, MessageCircle, Send, ShieldCheck, Users, X } from 'lucide-react';
import {
  getStreakTierBadge,
  sanitizeDmText,
  type MutualStreak,
} from '../services/social/dmAndStreak';

interface SocialHubViewProps {
  open: boolean;
  onClose: () => void;
}

interface LocalDmMessage {
  id: string;
  sender: string;
  text: string;
  sentAt: string;
}

/**
 * TAKT v4.0 OMEGA Social Hub: Mutualan, Music Notes 24h, TAKT DM (TikTok/IG style),
 * Streak Api (🔥), TAKT Quiz & Music Calendar. Works gracefully in local/demo mode without Supabase keys.
 */
export const SocialHubView: React.FC<SocialHubViewProps> = ({ open, onClose }) => {
  const [tab, setTab] = useState<'dm' | 'mutual' | 'quiz' | 'calendar'>('dm');
  const [draft, setDraft] = useState('');
  const [dmError, setDmError] = useState<string | null>(null);
  const [messages, setMessages] = useState<LocalDmMessage[]>([
    {
      id: 'm1',
      sender: 'TAKT Social',
      text: 'Selamat datang di TAKT DM! Pesan di sini 100% plain-text anti-phishing (S17) & dukung Streak Api.',
      sentAt: 'Baru saja',
    },
  ]);

  const sampleStreak: MutualStreak = {
    pairId: 'demo',
    currentCount: 7,
    longestCount: 14,
    lastInteractionDay: new Date().toISOString().slice(0, 10),
    freezeRemaining: 1,
    tier: 'blue-flame',
    atRisk: false,
  };

  if (!open) return null;

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const checked = sanitizeDmText(draft);
    if (!checked.ok) {
      setDmError(checked.reason || 'Pesan ditolak.');
      return;
    }
    setDmError(null);
    setMessages((prev) => [
      ...prev,
      { id: `m-${Date.now()}`, sender: 'Kamu', text: checked.text, sentAt: 'Sekarang' },
    ]);
    setDraft('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="TAKT Sosial, DM & Lingkar"
      className="fixed inset-0 z-[92] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-3xl bg-[#111713] border border-white/[0.10] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <Flame className="w-5 h-5 text-[#B8E04A]" />
            <div>
              <h2 className="font-display text-base font-bold text-[#EDEBE3]">TAKT Sosial & DM</h2>
              <p className="text-[11px] text-white/55 inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#6BCB77]" />
                Zero-Trust DM (S17) · Streak {getStreakTierBadge(sampleStreak.tier)} {sampleStreak.currentCount} hari
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup TAKT Sosial"
            className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-white/70 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex gap-1.5 px-5 pt-3">
          {(
            [
              ['dm', 'TAKT DM', MessageCircle],
              ['mutual', 'Mutualan', Users],
              ['quiz', 'TAKT Quiz', Gamepad2],
              ['calendar', 'Kalender', Calendar],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`h-9 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                tab === id ? 'bg-[#B8E04A] text-[#0C100D]' : 'bg-white/[0.06] text-white/70 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {tab === 'dm' && (
            <div className="space-y-3">
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-2xl px-3.5 py-2.5 text-xs ${
                      m.sender === 'Kamu'
                        ? 'bg-[#B8E04A]/15 border border-[#B8E04A]/30 ml-8 text-[#EDEBE3]'
                        : 'bg-white/[0.05] border border-white/[0.07] mr-8 text-white/85'
                    }`}
                  >
                    <p className="text-[10px] font-mono text-white/45 mb-0.5">{m.sender} · {m.sentAt}</p>
                    <p>{m.text}</p>
                  </div>
                ))}
              </div>
              {dmError && <p className="text-xs text-[#E56B6F]">{dmError}</p>}
              <form onSubmit={handleSend} className="flex gap-2">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Tulis pesan polos atau kirim ID lagu..."
                  className="flex-1 h-10 px-4 rounded-full bg-[#0C100D] border border-white/[0.10] text-xs text-[#EDEBE3] focus:outline-none focus:border-[#B8E04A]"
                />
                <button
                  type="submit"
                  aria-label="Kirim DM"
                  className="h-10 px-4 rounded-full bg-[#B8E04A] text-[#0C100D] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Kirim</span>
                </button>
              </form>
            </div>
          )}

          {tab === 'mutual' && (
            <p className="text-xs text-white/65 leading-relaxed">
              Hubungkan proyek Supabase gratis Anda (`VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY`, lihat `docs/SOCIAL_SETUP.md`) untuk mengaktifkan profil `@username`, Mutualan real-time, Music Notes 24 jam, dan tombol 1-klik <strong>Ikut Dengar (Lingkar 2.0)</strong>.
            </p>
          )}

          {tab === 'quiz' && (
            <p className="text-xs text-white/65 leading-relaxed">
              <strong>TAKT Quiz (Tebak Lagu)</strong>: Mainkan tebak judul & artis dari cuplikan 5 detik koleksi playlist Anda sendiri — mendukung mode Solo lokal maupun tantangan bersama mutual lewat Lingkar.
            </p>
          )}

          {tab === 'calendar' && (
            <p className="text-xs text-white/65 leading-relaxed">
              <strong>Music Calendar</strong>: Menampilkan lagu yang paling sering Anda putar setiap hari beserta catatan suasana dari TAKT Psychology Engine & Wrapped Lokal — 100% tersimpan di perangkat.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
