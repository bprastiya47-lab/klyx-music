import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Copy,
  Flame,
  Gamepad2,
  Heart,
  Link2,
  MessageCircle,
  Music2,
  Play,
  Reply,
  Send,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import type { Track } from '../types/music';
import { BUILTIN_STUDIO_TRACKS } from '../audio/builtinCatalog';
import { generateLingkarRoomCode } from '../services/lingkarProtocol';
import { loadWrappedEvents } from '../services/wrappedStore';
import {
  buildMusicCalendar,
  generateQuizRound,
  getStreakTierBadge,
  isMusicNoteActive,
  sanitizeDmText,
  updateMutualStreak,
  type MusicNote,
  type MutualStreak,
  type QuizQuestion,
} from '../services/social/dmAndStreak';

interface SocialHubViewProps {
  open: boolean;
  onClose: () => void;
  currentTrack?: Track | null;
  recentTracks?: Track[];
  onPlayTrack?: (track: Track) => void;
}

interface LocalDmMessage {
  id: string;
  sender: string;
  text: string;
  sentAt: string;
  replyTo?: string;
  liked?: boolean;
  reaction?: string;
  sharedTrack?: Track;
}

const REACTION_EMOJIS = ['❤️', '🔥', '🎧', '✨'] as const;

/**
 * TAKT v4.1 OMEGA LIVE Social Hub:
 * - Music Notes 24h bar
 * - Zero-Trust TAKT DM (S17) with Reply/Quote, Double-Tap Heart, Reactions & inline Playable Track Card
 * - Streak Api (🔥) + Streak Freeze
 * - Mutualan & Lingkar 2.0 128-bit cryptographic room code
 * - Interactive TAKT Quiz (Tebak Lagu)
 * - Music Calendar from Local Wrapped Store
 */
export const SocialHubView: React.FC<SocialHubViewProps> = ({
  open,
  onClose,
  currentTrack = null,
  recentTracks = [],
  onPlayTrack,
}) => {
  const [tab, setTab] = useState<'dm' | 'mutual' | 'quiz' | 'calendar'>('dm');
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [dmError, setDmError] = useState<string | null>(null);

  // Music Notes 24h bar
  const [noteDraft, setNoteDraft] = useState('');
  const [notes, setNotes] = useState<MusicNote[]>(() => {
    const now = Date.now();
    return [
      {
        id: 'n1',
        authorHandle: '@nadia.wav',
        text: 'Lagi fokus malam sambil dengar ambient 🎧',
        trackTitle: 'Midnight Resonance',
        createdAtMs: now - 3600_000,
        expiresAtMs: now + 20 * 3600_000,
      },
      {
        id: 'n2',
        authorHandle: '@rafi.takt',
        text: 'Ada rekomendasi lagu buat kerja?',
        createdAtMs: now - 1800_000,
        expiresAtMs: now + 22 * 3600_000,
      },
    ];
  });

  // Streak Api state
  const [streak, setStreak] = useState<MutualStreak>(() => ({
    pairId: 'mutual-takt',
    currentCount: 7,
    longestCount: 14,
    lastInteractionDay: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10),
    freezeRemaining: 1,
    tier: 'blue-flame',
    atRisk: false,
  }));

  // DM Messages
  const [messages, setMessages] = useState<LocalDmMessage[]>([
    {
      id: 'm1',
      sender: 'TAKT Social',
      text: 'Selamat datang di TAKT DM! Pesan di sini 100% plain-text anti-phishing (S17), mendukung kartu lagu interaktif & Streak Api.',
      sentAt: 'Baru saja',
    },
  ]);

  // Lingkar 2.0 Room Code & Handle
  const [handle, setHandle] = useState('@pendengar.takt');
  const [roomCode, setRoomCode] = useState<string>(() => generateLingkarRoomCode());
  const [copiedRoom, setCopiedRoom] = useState(false);

  // Interactive TAKT Quiz
  const quizPool = useMemo(() => {
    const merged = [...recentTracks, ...BUILTIN_STUDIO_TRACKS];
    const seen = new Set<string>();
    return merged.filter((t) => {
      if (seen.has(t.id)) return false;
      seen.add(t.id);
      return true;
    });
  }, [recentTracks]);

  const [quizRound, setQuizRound] = useState<QuizQuestion | null>(() =>
    generateQuizRound(quizPool)
  );
  const [quizChoice, setQuizChoice] = useState<string | null>(null);
  const [quizScore, setQuizScore] = useState({ correct: 0, total: 0 });

  // Music Calendar from real local Wrapped events
  const calendarDays = useMemo(() => {
    const events = loadWrappedEvents();
    return buildMusicCalendar(events).slice(-14).reverse();
  }, [open, tab]);

  const hasSupabaseConfig = Boolean(
    import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY
  );

  if (!open) return null;

  const activeNotes = notes.filter((n) => isMusicNoteActive(n));

  const bumpStreakToday = () => {
    const today = new Date().toISOString().slice(0, 10);
    setStreak((prev) => updateMutualStreak(prev, today));
  };

  const handlePostNote = (e: React.FormEvent) => {
    e.preventDefault();
    const checked = sanitizeDmText(noteDraft, 120);
    if (!checked.ok) {
      setDmError(checked.reason || 'Catatan ditolak.');
      return;
    }
    setDmError(null);
    const now = Date.now();
    setNotes((prev) => [
      {
        id: `n-${now}`,
        authorHandle: handle,
        text: checked.text,
        trackId: currentTrack?.id,
        trackTitle: currentTrack?.title,
        createdAtMs: now,
        expiresAtMs: now + 24 * 3600_000,
      },
      ...prev,
    ]);
    setNoteDraft('');
    bumpStreakToday();
  };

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
      {
        id: `m-${Date.now()}`,
        sender: 'Kamu',
        text: checked.text,
        sentAt: 'Sekarang',
        replyTo: replyTo || undefined,
      },
    ]);
    setDraft('');
    setReplyTo(null);
    bumpStreakToday();
  };

  const handleSendCurrentTrack = () => {
    if (!currentTrack) return;
    setDmError(null);
    setMessages((prev) => [
      ...prev,
      {
        id: `m-track-${Date.now()}`,
        sender: 'Kamu',
        text: `Coba dengarkan "${currentTrack.title}" — ${currentTrack.artist}`,
        sentAt: 'Sekarang',
        sharedTrack: currentTrack,
      },
    ]);
    bumpStreakToday();
  };

  const handleNextQuiz = () => {
    setQuizChoice(null);
    setQuizRound(generateQuizRound(quizPool));
  };

  const handleSelectQuizOption = (trackId: string) => {
    if (!quizRound || quizChoice) return;
    setQuizChoice(trackId);
    setQuizScore((prev) => ({
      correct: prev.correct + (trackId === quizRound.correctTrackId ? 1 : 0),
      total: prev.total + 1,
    }));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="TAKT Sosial, DM & Lingkar"
      className="fixed inset-0 z-[92] flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-3xl bg-[#111713] border border-white/[0.10] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5 min-w-0">
            <Flame className="w-5 h-5 text-[#B8E04A] shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-base font-bold text-[#EDEBE3] truncate">
                  TAKT Sosial & DM
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-white/[0.06] text-white/65">
                  {hasSupabaseConfig ? 'Supabase Live' : 'Mode Lokal'}
                </span>
              </div>
              <p className="text-[11px] text-white/55 inline-flex items-center gap-1.5 flex-wrap">
                <ShieldCheck className="w-3.5 h-3.5 text-[#6BCB77]" />
                <span>Zero-Trust DM (S17)</span>
                <span>·</span>
                <span className="text-[#B8E04A] font-semibold">
                  {getStreakTierBadge(streak.tier)} {streak.currentCount} hari
                </span>
                <span className="inline-flex items-center gap-0.5 text-sky-300">
                  <Snowflake className="w-3 h-3" /> {streak.freezeRemaining} Freeze
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup TAKT Sosial"
            className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-white/70 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex gap-1.5 px-5 pt-3 overflow-x-auto no-scrollbar">
          {(
            [
              ['dm', 'TAKT DM', MessageCircle],
              ['mutual', 'Mutual & Lingkar', Users],
              ['quiz', 'TAKT Quiz', Gamepad2],
              ['calendar', 'Kalender Musik', Calendar],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`h-9 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                tab === id
                  ? 'bg-[#B8E04A] text-[#0C100D]'
                  : 'bg-white/[0.06] text-white/70 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {tab === 'dm' && (
            <div className="space-y-4">
              {/* Music Notes 24h Bar */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
                    Music Notes 24 Jam
                  </span>
                  <span className="text-[10px] font-mono text-white/40">
                    {activeNotes.length} aktif
                  </span>
                </div>
                <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                  {activeNotes.map((n) => (
                    <div
                      key={n.id}
                      className="min-w-[180px] max-w-[210px] rounded-2xl bg-white/[0.04] border border-white/[0.08] p-2.5 shrink-0 space-y-1"
                    >
                      <p className="text-[10px] font-mono text-[#B8E04A] truncate">
                        {n.authorHandle}
                      </p>
                      <p className="text-[11.5px] text-white/85 line-clamp-2 leading-snug">
                        {n.text}
                      </p>
                      {n.trackTitle && (
                        <p className="text-[10px] text-white/50 inline-flex items-center gap-1 truncate max-w-full">
                          <Music2 className="w-3 h-3 text-[#B8E04A] shrink-0" />
                          <span className="truncate">{n.trackTitle}</span>
                        </p>
                      )}
                    </div>
                  ))}
                </div>
                <form onSubmit={handlePostNote} className="flex gap-2">
                  <input
                    type="text"
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder={
                      currentTrack
                        ? `Tulis Music Note + lampirkan "${currentTrack.title}"...`
                        : 'Tulis Music Note 24 jam...'
                    }
                    className="flex-1 h-8 px-3 rounded-full bg-[#0C100D] border border-white/[0.08] text-[11.5px] text-[#EDEBE3] focus:outline-none focus:border-[#B8E04A]"
                  />
                  <button
                    type="submit"
                    className="h-8 px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-[11px] font-semibold text-[#B8E04A] cursor-pointer"
                  >
                    Terbitkan
                  </button>
                </form>
              </div>

              {/* DM Chat Stream */}
              <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    onDoubleClick={() =>
                      setMessages((prev) =>
                        prev.map((x) => (x.id === m.id ? { ...x, liked: !x.liked } : x))
                      )
                    }
                    className={`rounded-2xl px-3.5 py-2.5 text-xs space-y-1.5 select-text ${
                      m.sender === 'Kamu'
                        ? 'bg-[#B8E04A]/15 border border-[#B8E04A]/30 ml-6 text-[#EDEBE3]'
                        : 'bg-white/[0.05] border border-white/[0.07] mr-6 text-white/85'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] font-mono text-white/45">
                        {m.sender} · {m.sentAt}
                      </p>
                      <div className="flex items-center gap-1">
                        {REACTION_EMOJIS.map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() =>
                              setMessages((prev) =>
                                prev.map((x) =>
                                  x.id === m.id
                                    ? { ...x, reaction: x.reaction === em ? undefined : em }
                                    : x
                                )
                              )
                            }
                            className="text-[11px] opacity-60 hover:opacity-100 cursor-pointer"
                            aria-label={`Reaksi ${em}`}
                          >
                            {em}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setReplyTo(m.text.slice(0, 60))}
                          aria-label="Balas pesan"
                          className="p-1 text-white/45 hover:text-white cursor-pointer"
                        >
                          <Reply className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {m.replyTo && (
                      <div className="px-2.5 py-1 rounded-lg bg-black/25 border-l-2 border-[#B8E04A] text-[10.5px] text-white/60 truncate">
                        Membalas: {m.replyTo}
                      </div>
                    )}

                    <p className="leading-relaxed">{m.text}</p>

                    {/* Inline Playable Track Card */}
                    {m.sharedTrack && (
                      <div className="flex items-center justify-between gap-2.5 p-2 rounded-xl bg-[#0C100D]/80 border border-white/[0.08]">
                        <div className="min-w-0">
                          <p className="text-[11.5px] font-semibold text-white truncate">
                            {m.sharedTrack.title}
                          </p>
                          <p className="text-[10px] text-white/55 truncate">
                            {m.sharedTrack.artist}
                          </p>
                        </div>
                        {onPlayTrack && (
                          <button
                            type="button"
                            onClick={() => onPlayTrack(m.sharedTrack!)}
                            className="h-8 px-3 rounded-full bg-[#B8E04A] text-[#0C100D] text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>Putar</span>
                          </button>
                        )}
                      </div>
                    )}

                    {(m.liked || m.reaction) && (
                      <div className="flex items-center gap-1.5 text-[11px]">
                        {m.liked && (
                          <span className="inline-flex items-center gap-0.5 text-rose-400">
                            <Heart className="w-3 h-3 fill-current" /> Disukai
                          </span>
                        )}
                        {m.reaction && <span>{m.reaction}</span>}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {dmError && <p className="text-xs text-[#E56B6F]">{dmError}</p>}

              {replyTo && (
                <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-white/[0.05] text-[11px] text-white/70">
                  <span className="truncate">Membalas: "{replyTo}"</span>
                  <button
                    type="button"
                    onClick={() => setReplyTo(null)}
                    className="text-white/50 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="space-y-2">
                {currentTrack && (
                  <button
                    type="button"
                    onClick={handleSendCurrentTrack}
                    className="w-full h-9 px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-medium text-[#B8E04A] inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Music2 className="w-3.5 h-3.5" />
                    <span className="truncate">
                      Kirim Lagu Saat Ini: {currentTrack.title}
                    </span>
                  </button>
                )}
                <form onSubmit={handleSend} className="flex gap-2">
                  <input
                    type="text"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="Tulis pesan polos (double-tap pesan untuk ❤️)..."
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
            </div>
          )}

          {tab === 'mutual' && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">Profil Mutualan Anda</span>
                  <span className="text-[10.5px] font-mono text-[#B8E04A]">{handle}</span>
                </div>
                <input
                  type="text"
                  value={handle}
                  onChange={(e) => setHandle(e.target.value.replace(/[^a-zA-Z0-9._@-]/g, '').slice(0, 28))}
                  className="w-full h-9 px-3 rounded-xl bg-[#0C100D] border border-white/[0.10] text-xs text-white focus:outline-none focus:border-[#B8E04A]"
                  aria-label="Username TAKT"
                />
              </div>

              <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-[#B8E04A]" />
                  <h3 className="text-xs font-semibold text-white">
                    Lingkar 2.0 · Dengar Bareng (128-bit Room Code)
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <code className="flex-1 px-3 py-2 rounded-xl bg-[#0C100D] border border-white/[0.08] font-mono text-xs text-[#B8E04A] truncate">
                    {roomCode}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(roomCode).catch(() => {});
                      setCopiedRoom(true);
                      window.setTimeout(() => setCopiedRoom(false), 1800);
                    }}
                    className="h-9 px-3 rounded-xl bg-[#B8E04A] text-[#0C100D] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedRoom ? 'Disalin' : 'Salin'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRoomCode(generateLingkarRoomCode())}
                    className="h-9 px-3 rounded-xl bg-white/[0.08] text-xs text-white/80 hover:text-white cursor-pointer"
                  >
                    Acak
                  </button>
                </div>
                <p className="text-[11px] text-white/55 leading-relaxed">
                  {hasSupabaseConfig
                    ? 'Supabase Realtime terhubung — mutual dapat bergabung dengan kode ruang di atas.'
                    : 'Hubungkan Supabase gratis Anda (VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY, lihat docs/SOCIAL_SETUP.md) untuk sinkronisasi realtime antar perangkat.'}
                </p>
              </div>
            </div>
          )}

          {tab === 'quiz' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white inline-flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[#B8E04A]" />
                    <span>TAKT Quiz — Tebak Lagu</span>
                  </h3>
                  <p className="text-[11px] text-white/55">
                    Tebak judul yang tepat dari koleksi lagu TAKT Anda.
                  </p>
                </div>
                <span className="px-3 py-1 rounded-full bg-[#B8E04A]/15 text-[#B8E04A] font-mono text-xs font-bold">
                  Skor {quizScore.correct}/{quizScore.total}
                </span>
              </div>

              {quizRound ? (
                <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-4 space-y-3">
                  <p className="text-xs text-white/60">
                    Petunjuk Artis: <strong className="text-white">{quizRound.artist}</strong>
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {quizRound.options.map((opt) => {
                      const picked = quizChoice === opt.trackId;
                      const isCorrect = opt.trackId === quizRound.correctTrackId;
                      let btnStyle = 'bg-[#0C100D] border-white/[0.10] text-white/85 hover:border-[#B8E04A]/50';
                      if (quizChoice) {
                        if (isCorrect) btnStyle = 'bg-[#B8E04A]/20 border-[#B8E04A] text-[#B8E04A]';
                        else if (picked) btnStyle = 'bg-rose-500/20 border-rose-400 text-rose-200';
                      }
                      return (
                        <button
                          key={opt.trackId}
                          type="button"
                          onClick={() => handleSelectQuizOption(opt.trackId)}
                          className={`p-3 rounded-xl border text-left text-xs font-medium transition-colors cursor-pointer ${btnStyle}`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  {quizChoice && (
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-xs text-white/75">
                        {quizChoice === quizRound.correctTrackId
                          ? 'Tepat! Telinga emas.'
                          : `Jawaban benar: ${quizRound.correctTitle}`}
                      </span>
                      <button
                        type="button"
                        onClick={handleNextQuiz}
                        className="h-8 px-4 rounded-full bg-[#B8E04A] text-[#0C100D] text-xs font-bold cursor-pointer"
                      >
                        Ronde Berikutnya
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-white/60">
                  Putar minimal 4 lagu untuk memulai TAKT Quiz.
                </p>
              )}
            </div>
          )}

          {tab === 'calendar' && (
            <div className="space-y-3">
              <p className="text-xs text-white/65">
                Lagu paling sering diputar setiap hari (100% dari Wrapped lokal di perangkat Anda):
              </p>
              {calendarDays.length === 0 ? (
                <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-5 text-center space-y-1">
                  <p className="text-xs font-semibold text-white">Belum ada riwayat harian</p>
                  <p className="text-[11px] text-white/55">
                    Putar lagu minimal 30 detik agar otomatis tercatat di Kalender Musik TAKT.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {calendarDays.map((day) => (
                    <div
                      key={day.date}
                      className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-[10px] font-mono text-[#B8E04A]">{day.date}</p>
                        <p className="text-xs font-semibold text-white truncate">
                          {day.topTrackTitle}
                        </p>
                        <p className="text-[11px] text-white/55 truncate">
                          {day.topArtist} · {day.mood}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-white/[0.07] font-mono text-[10px] text-white/75 shrink-0">
                        {day.plays}×
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
