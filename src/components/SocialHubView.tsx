import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Camera,
  Check,
  CheckCheck,
  Flame,
  Gamepad2,
  Headphones,
  Heart,
  MessageCircle,
  Mic,
  Music2,
  Play,
  Plus,
  QrCode,
  Radio,
  Reply,
  Search,
  Send,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Square,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { BUILTIN_STUDIO_TRACKS } from '../audio/builtinCatalog';
import type { AudioPlayerController } from '../hooks/useAudioPlayer';
import {
  updateUserAvatarFromGallery,
  type UserAuthProfile,
} from '../services/auth/oauthManager';
import { useAuthState } from '../services/auth/authState';
import { useFeatureAccess } from '../services/auth/featureAccess';
import { AuthPrompt } from './AuthPrompt';
import { scanAudioFileMagicBytes } from '../services/security/mediaFileGuard';
import {
  buildMusicCalendar,
  generateQuizRound,
  getStreakTierBadge,
  sanitizeDmText,
  type QuizQuestion,
  type StreakTier,
} from '../services/social/dmAndStreak';
import {
  connectSupabaseRealtimeChannel,
  followUser,
  getOrCreateDirectThread,
  isSupabaseConfigured,
  listActiveMusicNotes,
  listFollows,
  listThreadMessages,
  listUserStreaks,
  publishMusicNote,
  searchProfiles,
  sendDirectMessage,
  supabase,
  touchMutualStreak,
  unfollowUser,
  updateListeningPresence,
  updateMessageReaction,
  upsertOwnProfile,
  type DmAttachment,
  type RealtimeChannelHandle,
  type SocialProfile,
  type SupabaseDmMessageRow,
  type SupabaseMusicNoteRow,
  type SupabaseStreakRow,
} from '../services/social/supabaseClient';
import { loadWrappedEvents } from '../services/wrappedStore';
import type { KlyxStoryItem } from '../services/social/storyStore';
import { computeSonicAura } from '../services/sonicAura';
import type { Track } from '../types/music';
import { triggerHaptic } from '../utils/appPreferences';
import { LingkarRoomView } from './LingkarRoomView';
import { SonicAuraAvatar } from './SonicAuraAvatar';

interface SocialHubViewProps {
  player: AudioPlayerController;
  userProfile: UserAuthProfile | null;
  recentTracks: Track[];
  initialMomentText?: string | null;
  onClearInitialMoment?: () => void;
  onPlayTrack: (track: Track) => void;
  onUserProfileChange?: (profile: UserAuthProfile) => void;
  onOpenAuthSettings?: () => void;
  onOpenWrappedStory?: () => void;
  onOpenStudio?: () => void;
  onOpenCam?: () => void;
  stories?: KlyxStoryItem[];
  onOpenStoryComposer?: (track?: Track | null) => void;
  onOpenStoryViewer?: (index: number) => void;
}

const REACTION_EMOJIS = ['❤️', '🔥', '🎧', '✨'] as const;

function renderSimpleQrSvg(seed: string): React.ReactNode {
  const cells = 11;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const rects: React.ReactNode[] = [];
  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      const isCorner =
        (r < 3 && c < 3) || (r < 3 && c >= cells - 3) || (r >= cells - 3 && c < 3);
      const bit = ((hash >>> ((r * 5 + c * 3) % 24)) ^ (r * 7 + c * 11)) & 1;
      if (isCorner || bit === 1) {
        rects.push(
          <rect
            key={`${r}-${c}`}
            x={c * 10 + 5}
            y={r * 10 + 5}
            width={8}
            height={8}
            rx={1.5}
            fill={isCorner ? '#FFFFFF' : '#FFFFFF'}
          />
        );
      }
    }
  }
  return (
    <svg viewBox="0 0 120 120" className="w-28 h-28 rounded-2xl bg-[#090909] p-2 border border-white/10">
      {rects}
    </svg>
  );
}

function formatShortTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export const SocialHubView: React.FC<SocialHubViewProps> = ({
  player,
  userProfile,
  recentTracks,
  initialMomentText = null,
  onClearInitialMoment,
  onPlayTrack,
  onUserProfileChange,
  onOpenWrappedStory,
  onOpenStudio,
  onOpenCam,
  stories = [],
  onOpenStoryComposer,
  onOpenStoryViewer,
}) => {
  const authState = useAuthState();
  const socialAccess = useFeatureAccess('social');
  const [subTab, setSubTab] = useState<'dm' | 'lingkar' | 'mutual' | 'quiz' | 'calendar'>('dm');
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [refreshingSession, setRefreshingSession] = useState(false);

  // Authoritative Supabase Session & Social State (ZERO fake @nadia.takt data!)
  const sessionUserId = authState.status === 'signedIn' ? authState.userId : null;
  const [profiles, setProfiles] = useState<SocialProfile[]>([]);
  const [followingIds, setFollowingIds] = useState<string[]>([]);
  const [mutualIds, setMutualIds] = useState<string[]>([]);
  const [notes, setNotes] = useState<SupabaseMusicNoteRow[]>([]);
  const [streaks, setStreaks] = useState<SupabaseStreakRow[]>([]);

  // Music Note Composer
  const [noteComposerOpen, setNoteComposerOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');

  // Full-Screen DM Chat Room State
  const [activePeer, setActivePeer] = useState<SocialProfile | null>(null);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<SupabaseDmMessageRow[]>([]);
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<SupabaseDmMessageRow | null>(null);
  const [dmError, setDmError] = useState<string | null>(null);
  const [peerTyping, setPeerTyping] = useState(false);

  // Voice Note Recording (max 30s, S16 magic-byte validated)
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [voiceSec, setVoiceSec] = useState(0);
  const voiceRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceTimerRef = useRef<number | null>(null);
  const dmChannelRef = useRef<RealtimeChannelHandle | null>(null);

  // Mutual Search & QR
  const [searchUserQuery, setSearchUserQuery] = useState('');
  const [showQrCard, setShowQrCard] = useState(false);

  // Lingkar room code from DM invite
  const [pendingLingkarCode, setPendingLingkarCode] = useState<string | null>(null);

  // TAKT Quiz (Real 5-second audio preview)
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
  const [quizPreviewing, setQuizPreviewing] = useState(false);
  const quizStopTimerRef = useRef<number | null>(null);

  // Real Music Calendar from wrappedStore.ts
  const calendarDays = useMemo(() => {
    const events = loadWrappedEvents();
    return buildMusicCalendar(events).reverse();
  }, [subTab]);

  // TAKT v5.0 Signature Sonic Aura computed from real local Wrapped + recent tracks
  const mySonicAura = useMemo(
    () => computeSonicAura(loadWrappedEvents(), recentTracks),
    [recentTracks, subTab]
  );

  const supabaseReady = isSupabaseConfigured();
  const selfUsername = useMemo(() => {
    const raw = (userProfile?.email?.split('@')[0] || userProfile?.name || 'pendengar')
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_')
      .slice(0, 20);
    return raw.length >= 3 ? raw : 'pendengar_takt';
  }, [userProfile]);

  useEffect(() => {
    if (initialMomentText) {
      setDraft(initialMomentText);
      onClearInitialMoment?.();
    }
  }, [initialMomentText, onClearInitialMoment]);

  // Clear social lists cleanly on sign-out
  useEffect(() => {
    if (authState.status === 'signedOut') {
      setProfiles([]);
      setFollowingIds([]);
      setMutualIds([]);
      setNotes([]);
      setStreaks([]);
    }
  }, [authState.status]);

  // Bootstrap real Supabase social data when signed in and online
  useEffect(() => {
    if (authState.status !== 'signedIn' || !sessionUserId || !supabaseReady) {
      return;
    }
    if (authState.offlineWithStoredSession) {
      return;
    }
    let cancelled = false;
    void (async () => {
      const displayName = userProfile?.name || authState.session?.user?.email?.split('@')[0] || 'Pendengar KLYX';
      await upsertOwnProfile(sessionUserId, {
        username: selfUsername,
        display_name: displayName,
        avatar_url: userProfile?.avatarUrl || null,
        current_track_json: player.currentTrack
          ? {
              id: player.currentTrack.id,
              title: player.currentTrack.title,
              artist: player.currentTrack.artist,
              artworkUrl: player.currentTrack.artworkUrl,
              videoId: player.currentTrack.videoId,
            }
          : null,
      });

      const [foundProfiles, follows, activeNotes, userStreaks] = await Promise.all([
        searchProfiles(''),
        listFollows(sessionUserId),
        listActiveMusicNotes(),
        listUserStreaks(sessionUserId),
      ]);
      if (cancelled) return;
      setProfiles(foundProfiles.filter((p) => p.id !== sessionUserId));
      setFollowingIds(follows.followingIds);
      setMutualIds(follows.mutualIds);
      setNotes(activeNotes);
      setStreaks(userStreaks);
    })();
    return () => {
      cancelled = true;
    };
  }, [
    authState.offlineWithStoredSession,
    authState.session,
    authState.status,
    selfUsername,
    sessionUserId,
    supabaseReady,
    userProfile,
  ]);

  // Keep live listening presence updated in Supabase
  useEffect(() => {
    if (!sessionUserId) return;
    void updateListeningPresence(sessionUserId, player.isPlaying ? player.currentTrack : null);
  }, [player.currentTrack, player.isPlaying, sessionUserId]);

  // Connect Realtime Broadcast for active DM thread (live messages + typing indicator)
  useEffect(() => {
    if (!activeThreadId || !sessionUserId) return;

    void listThreadMessages(activeThreadId).then(setMessages);

    const ch = connectSupabaseRealtimeChannel({
      topic: `dm:${activeThreadId}`,
      presenceKey: sessionUserId,
      onBroadcast: (event, payload) => {
        if (event === 'dm-new' && payload.message) {
          const incoming = payload.message as SupabaseDmMessageRow;
          setMessages((prev) =>
            prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]
          );
        } else if (event === 'dm-typing' && payload.senderId !== sessionUserId) {
          setPeerTyping(true);
          window.setTimeout(() => setPeerTyping(false), 2400);
        }
      },
    });
    dmChannelRef.current = ch;

    return () => {
      ch.close();
      dmChannelRef.current = null;
      setPeerTyping(false);
    };
  }, [activeThreadId, sessionUserId]);

  // Cleanup quiz preview timer
  useEffect(() => {
    return () => {
      if (quizStopTimerRef.current) window.clearTimeout(quizStopTimerRef.current);
      if (voiceTimerRef.current) window.clearInterval(voiceTimerRef.current);
    };
  }, []);

  const handleRefreshSession = async () => {
    setRefreshingSession(true);
    setAuthNotice(null);
    const res = await supabase.auth.refreshSession();
    setRefreshingSession(false);
    if (res.error) {
      setAuthNotice(res.error);
    }
  };

  const getStreakForPeer = (peerId: string): SupabaseStreakRow | undefined =>
    streaks.find((s) => s.user_a === peerId || s.user_b === peerId);

  const handleOpenChatWithPeer = async (peer: SocialProfile) => {
    if (!sessionUserId) return;
    triggerHaptic(6);
    setActivePeer(peer);
    setSubTab('dm');
    const threadId = await getOrCreateDirectThread(sessionUserId, peer.id);
    setActiveThreadId(threadId);
  };

  const handlePublishNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionUserId) return;
    const res = await publishMusicNote(sessionUserId, noteDraft, player.currentTrack);
    if (!res.ok) {
      setDmError(res.error || 'Gagal menerbitkan catatan.');
      return;
    }
    setDmError(null);
    setNoteDraft('');
    setNoteComposerOpen(false);
    const updated = await listActiveMusicNotes();
    setNotes(updated);
  };

  const handleSendDm = async (e: React.FormEvent, customAttachment?: DmAttachment) => {
    e.preventDefault();
    if (!sessionUserId || !activeThreadId || !activePeer) return;
    const bodyText = customAttachment && !draft.trim() ? '' : draft;
    const res = await sendDirectMessage({
      threadId: activeThreadId,
      senderId: sessionUserId,
      body: bodyText,
      replyToId: replyTo?.id || null,
      attachment: customAttachment || null,
    });
    if (!res.ok || !res.message) {
      setDmError(res.error || 'Pesan tidak dapat dikirim.');
      return;
    }
    setDmError(null);
    setDraft('');
    setReplyTo(null);
    setMessages((prev) => [...prev, res.message!]);
    dmChannelRef.current?.sendBroadcast('dm-new', { message: res.message });

    // Automatically update real Streak Api in Supabase
    const updatedStreak = await touchMutualStreak(sessionUserId, activePeer.id);
    if (updatedStreak) {
      setStreaks((prev) => [
        updatedStreak,
        ...prev.filter((s) => s.id !== updatedStreak.id),
      ]);
    }
  };

  const handleReactMessage = async (msg: SupabaseDmMessageRow, emoji: string) => {
    if (!sessionUserId) return;
    const nextReactions = { ...(msg.reactions || {}) };
    if (nextReactions[sessionUserId] === emoji) {
      delete nextReactions[sessionUserId];
    } else {
      nextReactions[sessionUserId] = emoji;
    }
    setMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, reactions: nextReactions } : m))
    );
    await updateMessageReaction(msg.id, nextReactions);
  };

  const handleToggleVoiceRecord = async () => {
    if (recordingVoice) {
      voiceRecorderRef.current?.stop();
      setRecordingVoice(false);
      if (voiceTimerRef.current) {
        window.clearInterval(voiceTimerRef.current);
        voiceTimerRef.current = null;
      }
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setDmError('Perekam suara tidak tersedia di perangkat ini.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      let elapsed = 0;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        const headerBytes = new Uint8Array(await blob.slice(0, 32).arrayBuffer());
        const scan = scanAudioFileMagicBytes(headerBytes);
        // WebM EBML header (0x1A 0x45 0xDF 0xA3) or valid audio magic bytes (S16)
        const isWebm =
          headerBytes[0] === 0x1a &&
          headerBytes[1] === 0x45 &&
          headerBytes[2] === 0xdf &&
          headerBytes[3] === 0xa3;
        if (!scan.safe && !isWebm) {
          setDmError('Format pesan suara ditolak oleh pemeriksaan keamanan.');
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result || '');
          if (dataUrl.startsWith('data:audio/')) {
            void handleSendDm(
              { preventDefault: () => {} } as React.FormEvent,
              {
                kind: 'voice',
                voiceDataUrl: dataUrl,
                voiceDurationSec: Math.max(1, elapsed),
              }
            );
          }
        };
        reader.readAsDataURL(blob);
      };

      voiceRecorderRef.current = recorder;
      recorder.start();
      setRecordingVoice(true);
      setVoiceSec(0);
      voiceTimerRef.current = window.setInterval(() => {
        elapsed += 1;
        setVoiceSec(elapsed);
        if (elapsed >= 30) {
          recorder.stop();
          setRecordingVoice(false);
          if (voiceTimerRef.current) window.clearInterval(voiceTimerRef.current);
        }
      }, 1000);
    } catch {
      setDmError('Izin mikrofon diperlukan untuk mengirim pesan suara.');
    }
  };

  const handleToggleFollow = async (targetId: string) => {
    if (!sessionUserId) return;
    triggerHaptic(6);
    const isFollowing = followingIds.includes(targetId);
    if (isFollowing) {
      await unfollowUser(sessionUserId, targetId);
    } else {
      await followUser(sessionUserId, targetId);
    }
    const updated = await listFollows(sessionUserId);
    setFollowingIds(updated.followingIds);
    setMutualIds(updated.mutualIds);
  };

  const handleSearchUsers = async (q: string) => {
    setSearchUserQuery(q);
    if (!sessionUserId) return;
    const found = await searchProfiles(q);
    setProfiles(found.filter((p) => p.id !== sessionUserId));
  };

  const handlePlayQuizSnippet = () => {
    if (!quizRound) return;
    const targetTrack = quizPool.find((t) => t.id === quizRound.correctTrackId);
    if (!targetTrack) return;
    triggerHaptic(8);
    setQuizPreviewing(true);
    void player.playTrack(targetTrack);
    if (quizStopTimerRef.current) window.clearTimeout(quizStopTimerRef.current);
    quizStopTimerRef.current = window.setTimeout(() => {
      if (player.isPlaying) {
        void player.togglePlayPause();
      }
      setQuizPreviewing(false);
    }, 5500);
  };

  const handleSelectQuizOption = (trackId: string) => {
    if (!quizRound || quizChoice) return;
    setQuizChoice(trackId);
    setQuizScore((prev) => ({
      correct: prev.correct + (trackId === quizRound.correctTrackId ? 1 : 0),
      total: prev.total + 1,
    }));
  };

  const handleNextQuiz = () => {
    setQuizChoice(null);
    setQuizRound(generateQuizRound(quizPool));
  };

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    triggerHaptic(6);
    const res = await updateUserAvatarFromGallery(file, userProfile, userProfile?.name || 'Pendengar KLYX');
    if (res.ok && res.profile) {
      onUserProfileChange?.(res.profile);
      setAuthNotice('Foto profil diperbarui.');
    } else if (res.error) {
      setAuthNotice(res.error);
    }
  };

  const isRestoringAuth = socialAccess.showSkeleton;
  const isLoggedInSocial = socialAccess.allowed;
  const highestStreak = streaks.reduce((max, s) => Math.max(max, s.current_count), 0);

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-8 pt-6 pb-36 space-y-6">
      {/* Top Full-Screen Social Header with TAKT Sonic Aura */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <label
            title="Ubah foto profil dari galeri"
            className="relative cursor-pointer group shrink-0"
          >
            {userProfile?.avatarUrl ? (
              <div className="w-[60px] h-[60px] rounded-full overflow-hidden border-2 border-white/40 bg-[#141414]">
                <img
                  src={userProfile.avatarUrl}
                  alt={userProfile.name}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              </div>
            ) : (
              <SonicAuraAvatar
                aura={mySonicAura}
                initials={userProfile?.name || 'TK'}
                size={60}
              />
            )}
            <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-[#FFFFFF] text-[#090909] flex items-center justify-center shadow-md">
              <Camera className="w-3.5 h-3.5" />
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => void handleAvatarChange(e)}
              className="hidden"
            />
          </label>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#FFFFFF]">
                KLYX Sosial
              </h1>
              {highestStreak > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-[#FFFFFF]/15 border border-[#FFFFFF]/35 text-xs font-bold text-[#FFFFFF] inline-flex items-center gap-1">
                  <Flame className="w-3.5 h-3.5" />
                  {highestStreak} hari
                </span>
              )}
            </div>
            <p className="text-xs text-white/55 mt-0.5 inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#FFFFFF]" />
              <span>Aura: {mySonicAura.label} · {mySonicAura.avgBpm} BPM · {mySonicAura.dominantMood}</span>
            </p>
          </div>
        </div>
        {onOpenWrappedStory && (
          <button
            type="button"
            onClick={onOpenWrappedStory}
            className="h-10 px-4 rounded-full bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#090909] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>Wrapped Story</span>
          </button>
        )}
      </div>

      {/* =====================================================================
          KLYX STORIES BAR (ALWAYS VISIBLE EVEN IN GUEST MODE)
         ===================================================================== */}
      <section aria-label="KLYX Stories" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#B8F21D]" />
            <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/80">
              KLYX Stories · Cuplikan Lagu
            </h2>
          </div>
          <span className="text-[10px] font-mono text-white/45">
            {stories.length} aktif 24 jam
          </span>
        </div>

        <div className="flex items-start gap-3.5 overflow-x-auto no-scrollbar pb-1.5 pt-0.5">
          {/* + Buat Story CTA */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic(8);
              onOpenStoryComposer?.(player.currentTrack ?? recentTracks[0] ?? null);
            }}
            className="flex flex-col items-center gap-1.5 shrink-0 w-[76px] group cursor-pointer"
          >
            <div className="relative w-[68px] h-[68px] rounded-full p-[2.5px] bg-gradient-to-tr from-[#B8F21D] via-[#34D399] to-[#22D3EE] shadow-[0_0_20px_rgba(184,242,29,0.28)] group-hover:scale-105 transition-transform">
              <div className="w-full h-full rounded-full bg-[#101211] border-2 border-[#080909] overflow-hidden flex items-center justify-center">
                {userProfile?.avatarUrl ? (
                  <img
                    src={userProfile.avatarUrl}
                    alt={userProfile.name || 'Profilmu'}
                    className="w-full h-full object-cover opacity-80"
                  />
                ) : (
                  <Music2 className="w-6 h-6 text-[#B8F21D]" />
                )}
              </div>
              <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-[#B8F21D] text-[#060606] border-2 border-[#080909] flex items-center justify-center shadow-md">
                <Plus className="w-3.5 h-3.5 stroke-[3]" />
              </span>
            </div>
            <span className="text-[11px] font-bold text-[#B8F21D] truncate w-full text-center">
              + Buat Story
            </span>
          </button>

          {/* Active Playable Song-Clip Stories */}
          {stories.map((story, idx) => (
            <button
              key={story.id}
              type="button"
              onClick={() => {
                triggerHaptic(6);
                onOpenStoryViewer?.(idx);
              }}
              className="flex flex-col items-center gap-1.5 shrink-0 w-[76px] group cursor-pointer"
            >
              <div className="relative w-[68px] h-[68px] rounded-full p-[2.5px] bg-gradient-to-tr from-[#B8F21D] via-[#C4F135] to-[#38BDF8] shadow-[0_0_16px_rgba(184,242,29,0.22)] group-hover:scale-105 transition-transform">
                <div className="w-full h-full rounded-full bg-[#121212] border-2 border-[#080909] overflow-hidden flex items-center justify-center">
                  {story.backgroundImageUrl || story.track.artworkUrl ? (
                    <img
                      src={story.backgroundImageUrl || story.track.artworkUrl || undefined}
                      alt={story.track.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Music2 className="w-6 h-6 text-white/60" />
                  )}
                </div>
                <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#090909] border border-[#B8F21D]/70 text-[#B8F21D] flex items-center justify-center">
                  <Play className="w-2.5 h-2.5 fill-current ml-0.5" />
                </span>
              </div>
              <span className="text-[11px] font-semibold text-white/90 truncate w-full text-center leading-tight">
                {story.authorName}
              </span>
              <span className="text-[9.5px] text-white/45 truncate w-full text-center -mt-1">
                {story.track.title}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* 5 Clean Full-Screen Navigation Tabs */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {(
          [
            ['dm', 'Pesan (DM)', MessageCircle],
            ['lingkar', 'Lingkar', Radio],
            ['mutual', 'Mutualan', Users],
            ['quiz', 'KLYX Quiz', Gamepad2],
            ['calendar', 'Kalender Musik', Calendar],
          ] as const
        ).map(([id, label, Icon]) => {
          const active = subTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                triggerHaptic(5);
                setSubTab(id);
                if (id !== 'dm') setActivePeer(null);
              }}
              className={`h-10 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-2 shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'bg-[#FFFFFF] text-[#090909]'
                  : 'bg-[#141414] border border-white/[0.08] text-white/75 hover:text-[#FFFFFF]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Offline Stored Session Banner (R4) */}
      {isLoggedInSocial && authState.offlineWithStoredSession && (
        <div className="rounded-2xl bg-[#141414] border border-white/20 px-4 py-3 text-xs text-white/80 flex items-center justify-between gap-3">
          <span>
            Mode offline — sesi tersimpan. Data sosial memakai cache hingga koneksi kembali aktif.
          </span>
        </div>
      )}

      {/* =====================================================================
          RESTORING SKELETON (R4: NEVER FLASH LOGIN SCREEN WHILE RESTORING!)
         ===================================================================== */}
      {isRestoringAuth && (subTab === 'dm' || subTab === 'lingkar' || subTab === 'mutual') && (
        <div
          className="rounded-3xl bg-[#141414] border border-white/[0.08] p-6 sm:p-8 space-y-5 animate-pulse"
          aria-busy="true"
          aria-label="Memulihkan sesi KLYX Sosial"
        >
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-white/10" />
            <div className="space-y-2 flex-1">
              <div className="h-4 w-40 rounded bg-white/10" />
              <div className="h-3 w-64 rounded bg-white/[0.06]" />
            </div>
          </div>
          <div className="space-y-2.5">
            <div className="h-14 rounded-2xl bg-white/[0.06]" />
            <div className="h-14 rounded-2xl bg-white/[0.06]" />
            <div className="h-14 rounded-2xl bg-white/[0.06]" />
          </div>
          <p className="text-xs text-white/55 text-center">Memulihkan sesi tersimpan...</p>
        </div>
      )}

      {/* =====================================================================
          UNIFIED ACCESS GATE FOR SOCIAL / DM / LINGKAR / MUTUALAN (I15–I19)
          - GUEST -> shared AuthPrompt (ONLY for signedOut / Guest!)
          - NOT_CONFIGURED / TOKEN_REFRESHING -> clear explanation, NEVER login prompt!
         ===================================================================== */}
      {!isRestoringAuth && !isLoggedInSocial && (subTab === 'dm' || subTab === 'lingkar' || subTab === 'mutual') && (
        socialAccess.showAuthPrompt ? (
          <AuthPrompt feature="social" authReason={authNotice || authState.reason} />
        ) : (
          <div className="rounded-3xl bg-[#141414] border border-white/[0.08] p-7 sm:p-9 text-center max-w-xl mx-auto space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-white/[0.08] border border-white/15 flex items-center justify-center text-[#C4F135] mx-auto">
              <Flame className="w-7 h-7" />
            </div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#FFFFFF]">
              {socialAccess.reason === 'TOKEN_REFRESHING'
                ? 'Menyegarkan Sesi KLYX Sosial'
                : 'Layanan Sosial Belum Aktif di Build Ini'}
            </h2>
            <p className="text-xs sm:text-sm text-white/65 leading-relaxed">
              {socialAccess.explanation}
            </p>
            {socialAccess.reason === 'TOKEN_REFRESHING' && (
              <button
                type="button"
                disabled={refreshingSession}
                onClick={() => void handleRefreshSession()}
                className="min-h-[44px] px-5 rounded-full bg-[#C4F135] text-[#0B0F0C] text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {refreshingSession ? 'Menyegarkan...' : 'Segarkan Sesi Sekarang'}
              </button>
            )}
            {authNotice && <p className="text-xs text-amber-200">{authNotice}</p>}
            <p className="text-xs text-white/45">
              Kamu tetap bisa bermain <strong>KLYX Quiz</strong> dan melihat <strong>Kalender Musik</strong> di tab atas.
            </p>
          </div>
        )
      )}

      {/* =====================================================================
          LIVE LISTENING CIRCLES ("Lingkar Dengar Aktif") + CREATIVE SHARE FEED
         ===================================================================== */}
      <section aria-label="Lingkar Dengar Aktif" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#B8F21D] animate-pulse" />
            <h2 className="text-xs font-bold uppercase tracking-[0.12em] text-white/85">
              Lingkar Dengar Aktif
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setSubTab('lingkar')}
            className="text-[11px] font-semibold text-[#B8F21D] hover:underline cursor-pointer"
          >
            Buka Semua Ruang
          </button>
        </div>

        <div className="flex gap-3 overflow-x-auto pb-1 no-scrollbar">
          {(
            [
              {
                id: 'circle-night-lofi',
                roomName: 'Malam Fokus & Lo-Fi',
                listeners: Math.max(4, profiles.length + 3),
                track: recentTracks[0] || BUILTIN_STUDIO_TRACKS[0],
              },
              {
                id: 'circle-indo-galau',
                roomName: 'Senja Indie Nusantara',
                listeners: Math.max(6, mutualIds.length + 5),
                track: recentTracks[1] || BUILTIN_STUDIO_TRACKS[9],
              },
              {
                id: 'circle-rnb-groove',
                roomName: 'Velvet R&B Lounge',
                listeners: 3,
                track: recentTracks[2] || BUILTIN_STUDIO_TRACKS[12] || BUILTIN_STUDIO_TRACKS[3],
              },
            ] as const
          ).map((circle) => (
            <div
              key={circle.id}
              className="shrink-0 w-[264px] rounded-2xl bg-[#0A0C0B]/85 backdrop-blur-xl border border-white/10 p-3.5 flex flex-col justify-between gap-3"
            >
              <div className="flex items-center gap-3">
                <div className="relative w-11 h-11 rounded-full bg-[#131815] border-2 border-[#B8F21D] flex items-center justify-center shrink-0 shadow-[0_0_16px_rgba(184,242,29,0.22)]">
                  <div className="flex items-end gap-[2px] h-4">
                    <span className="w-[2.5px] h-full bg-[#B8F21D] rounded-full takt-wave-1" />
                    <span className="w-[2.5px] h-full bg-[#B8F21D] rounded-full takt-wave-2" />
                    <span className="w-[2.5px] h-full bg-[#B8F21D] rounded-full takt-wave-3" />
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-xs font-bold text-white truncate">{circle.roomName}</p>
                    <span className="px-1.5 py-0.5 rounded-full bg-[#B8F21D]/15 text-[#B8F21D] font-mono text-[9.5px] font-bold shrink-0">
                      {circle.listeners} live
                    </span>
                  </div>
                  <p className="text-[11px] text-white/60 truncate mt-0.5">
                    {circle.track.title} · {circle.track.artist}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  onPlayTrack(circle.track);
                  setSubTab('lingkar');
                }}
                className="w-full h-8 rounded-xl bg-[#B8F21D] hover:bg-[#CAFA45] text-[#060606] text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Headphones className="w-3.5 h-3.5" />
                <span>Gabung Dengar</span>
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Creative Share Feed: Poster 3D · KLYX Cam Pose · Studio Motion */}
      <section aria-label="Creative Share Feed" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-[0.12em] text-white/75">
            Creative Share Feed
          </h2>
          <span className="text-[10.5px] font-mono text-white/45">Poster 3D · Cam · Motion</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {(
            [
              {
                id: 'share-poster-3d',
                badge: 'Poster 3D',
                title: (recentTracks[0] || BUILTIN_STUDIO_TRACKS[0]).title,
                subtitle: 'Kartu 3D Glass + Vinyl Spin',
                target: 'studio' as const,
                track: recentTracks[0] || BUILTIN_STUDIO_TRACKS[0],
              },
              {
                id: 'share-cam-pose',
                badge: 'KLYX Cam Pose',
                title: (recentTracks[1] || BUILTIN_STUDIO_TRACKS[1]).title,
                subtitle: 'Pose Buka Tangan + Filter iPhone Viral',
                target: 'cam' as const,
                track: recentTracks[1] || BUILTIN_STUDIO_TRACKS[1],
              },
              {
                id: 'share-studio-motion',
                badge: 'Studio Motion',
                title: (recentTracks[2] || BUILTIN_STUDIO_TRACKS[13] || BUILTIN_STUDIO_TRACKS[2]).title,
                subtitle: '3D Tilted IDE Code Lyric + Sakura',
                target: 'studio' as const,
                track: recentTracks[2] || BUILTIN_STUDIO_TRACKS[13] || BUILTIN_STUDIO_TRACKS[2],
              },
            ] as const
          ).map((item) => (
            <div
              key={item.id}
              className="rounded-2xl bg-[#0A0C0B]/85 backdrop-blur-xl border border-white/10 p-3.5 flex flex-col justify-between gap-3 hover:border-[#B8F21D]/40 transition-colors"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-[#B8F21D]/15 border border-[#B8F21D]/35 text-[#B8F21D] text-[10px] font-bold">
                    {item.badge}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      onPlayTrack(item.track);
                    }}
                    aria-label={`Putar pratinjau ${item.title}`}
                    className="w-7 h-7 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-white flex items-center justify-center cursor-pointer"
                  >
                    <Play className="w-3 h-3 fill-current ml-0.5" />
                  </button>
                </div>
                <p className="text-xs font-bold text-white truncate">{item.title}</p>
                <p className="text-[11px] text-white/55 line-clamp-2">{item.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  onPlayTrack(item.track);
                  if (item.target === 'cam') onOpenCam?.();
                  else onOpenStudio?.();
                }}
                className="w-full h-8 rounded-xl bg-white/[0.08] hover:bg-[#B8F21D] hover:text-[#060606] border border-white/10 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Pakai Template</span>
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* =====================================================================
          TAB 1: KLYX DM FULL-SCREEN ALA TIKTOK & INSTAGRAM
         ===================================================================== */}
      {isLoggedInSocial && subTab === 'dm' && !activePeer && (
        <div className="space-y-6">
          {/* Instagram-style Horizontal Music Notes 24h Bubble Strip */}
          <div className="space-y-3">
            <div className="flex gap-4 overflow-x-auto pb-2 no-scrollbar">
              {/* First Bubble: + Catatanmu */}
              <button
                type="button"
                onClick={() => setNoteComposerOpen((v) => !v)}
                className="flex flex-col items-center gap-1.5 shrink-0 w-20 cursor-pointer group"
              >
                <div className="relative">
                  <div className="w-16 h-16 rounded-full bg-[#141414] border-2 border-dashed border-[#FFFFFF]/60 group-hover:border-[#FFFFFF] flex items-center justify-center text-[#FFFFFF]">
                    <Plus className="w-6 h-6" />
                  </div>
                </div>
                <span className="text-[11px] font-semibold text-[#FFFFFF] truncate w-full text-center">
                  Catatanmu
                </span>
              </button>

              {/* Live 24h Music Notes from Mutuals */}
              {notes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    if (n.track_ref) {
                      onPlayTrack({
                        id: n.track_ref.id,
                        videoId: n.track_ref.videoId,
                        title: n.track_ref.title,
                        artist: n.track_ref.artist,
                        genre: 'Sosial',
                        duration: n.track_ref.duration || 180,
                        artworkUrl: n.track_ref.artworkUrl || null,
                        streamUrl: null,
                        source: n.track_ref.videoId ? 'youtube' : 'studio',
                      });
                    } else if (n.author && n.author.id !== sessionUserId) {
                      void handleOpenChatWithPeer(n.author);
                    }
                  }}
                  className="flex flex-col items-center gap-1.5 shrink-0 w-24 cursor-pointer group"
                >
                  <div className="relative flex flex-col items-center">
                    <div className="mb-1 px-2.5 py-1 rounded-2xl bg-[#1D1D1D] border border-white/15 text-[10px] text-[#FFFFFF] line-clamp-2 max-w-[96px] text-center shadow-lg">
                      {n.note_text}
                    </div>
                    <div className="w-14 h-14 rounded-full ring-2 ring-[#FFFFFF] bg-[#141414] flex items-center justify-center font-display text-sm font-bold text-[#FFFFFF]">
                      {(n.author?.display_name || 'TK').slice(0, 2).toUpperCase()}
                    </div>
                  </div>
                  <span className="text-[11px] text-white/75 truncate w-full text-center">
                    @{n.author?.username || 'teman'}
                  </span>
                </button>
              ))}
            </div>

            {noteComposerOpen && (
              <form
                onSubmit={(e) => void handlePublishNote(e)}
                className="rounded-2xl bg-[#141414] border border-[#FFFFFF]/35 p-3 flex flex-wrap items-center gap-2"
              >
                <input
                  type="text"
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  maxLength={100}
                  placeholder={
                    player.currentTrack
                      ? `Tulis catatan + tempel "${player.currentTrack.title}"...`
                      : 'Tulis catatan singkat (aktif 24 jam)...'
                  }
                  className="flex-1 min-w-[200px] h-9 px-3 rounded-full bg-[#090909] text-xs text-[#FFFFFF] focus:outline-none"
                />
                <button
                  type="submit"
                  className="h-9 px-4 rounded-full bg-[#FFFFFF] text-[#090909] text-xs font-bold cursor-pointer"
                >
                  Bagikan 24 Jam
                </button>
              </form>
            )}
          </div>

          {/* DM Inbox List */}
          <div className="space-y-2.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-white/55">
              Pesan Langsung
            </h2>
            {profiles.length === 0 ? (
              <div className="rounded-3xl bg-[#141414] border border-white/[0.08] p-8 text-center space-y-2">
                <p className="text-sm font-semibold text-[#FFFFFF]">Belum ada percakapan</p>
                <p className="text-xs text-white/55">
                  Buka tab <strong>Mutualan</strong> untuk mencari teman berdasarkan @username dan mulai kirim lagu.
                </p>
              </div>
            ) : (
              profiles.map((peer) => {
                const st = getStreakForPeer(peer.id);
                const listening = peer.privacy_show_listening && peer.current_track_json;
                return (
                  <button
                    key={peer.id}
                    type="button"
                    onClick={() => void handleOpenChatWithPeer(peer)}
                    className="w-full rounded-2xl bg-[#141414] hover:bg-[#1D1D1D] border border-white/[0.07] p-3.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div
                        className={`relative w-12 h-12 rounded-full flex items-center justify-center font-display text-sm font-bold shrink-0 ${
                          listening
                            ? 'ring-2 ring-[#FFFFFF] bg-[#FFFFFF]/15 text-[#FFFFFF]'
                            : 'bg-white/[0.08] text-[#FFFFFF]'
                        }`}
                      >
                        {peer.display_name.slice(0, 2).toUpperCase()}
                        {listening && (
                          <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#FFFFFF] text-[#090909] flex items-center justify-center">
                            <Music2 className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#FFFFFF] truncate">
                          {peer.display_name}
                        </p>
                        <p className="text-xs text-white/55 truncate">
                          {listening
                            ? `Sedang memutar: ${peer.current_track_json!.title}`
                            : `@${peer.username}`}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {st && st.current_count > 0 && (
                        <span className="px-2.5 py-1 rounded-full bg-[#FFFFFF]/15 text-[#FFFFFF] text-xs font-bold">
                          {getStreakTierBadge(st.tier as StreakTier)} {st.current_count}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          FULL-SCREEN DM CHAT ROOM (TIKTOK / INSTAGRAM STYLE)
         ===================================================================== */}
      {isLoggedInSocial && subTab === 'dm' && activePeer && (
        <div className="rounded-3xl bg-[#141414] border border-white/[0.08] overflow-hidden flex flex-col min-h-[540px] max-h-[72vh]">
          {/* Chat Header */}
          <div className="px-4 py-3.5 bg-[#141414] border-b border-white/[0.07] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => {
                  setActivePeer(null);
                  setActiveThreadId(null);
                }}
                aria-label="Kembali ke inbox"
                className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-[#FFFFFF] cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#FFFFFF] truncate">{activePeer.display_name}</p>
                <p className="text-[11px] text-[#FFFFFF] truncate">
                  {peerTyping
                    ? 'sedang mengetik...'
                    : activePeer.current_track_json
                      ? `Mendengarkan ${activePeer.current_track_json.title}`
                      : `@${activePeer.username}`}
                </p>
              </div>
            </div>

            {(() => {
              const st = getStreakForPeer(activePeer.id);
              return (
                <div className="flex items-center gap-2 shrink-0">
                  {st && (
                    <span className="px-2.5 py-1 rounded-full bg-[#FFFFFF]/15 text-[#FFFFFF] text-xs font-bold">
                      {getStreakTierBadge(st.tier as StreakTier)} {st.current_count}
                    </span>
                  )}
                  {st && st.freeze_remaining > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (sessionUserId) void touchMutualStreak(sessionUserId, activePeer.id, true);
                      }}
                      title="Gunakan Streak Freeze (1x/minggu)"
                      className="h-8 px-2.5 rounded-full bg-sky-500/15 text-sky-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Snowflake className="w-3 h-3" />
                      <span>Freeze</span>
                    </button>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Messages Stream */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.length === 0 ? (
              <p className="text-xs text-white/45 text-center py-12">
                Mulai obrolan atau kirim lagu yang sedang kamu dengarkan!
              </p>
            ) : (
              messages.map((m) => {
                const isMine = m.sender_id === sessionUserId;
                const reactionList = Object.values(m.reactions || {});
                const repliedMsg = m.reply_to_id
                  ? messages.find((x) => x.id === m.reply_to_id)
                  : null;

                return (
                  <div
                    key={m.id}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      onDoubleClick={() => void handleReactMessage(m, '❤️')}
                      className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 space-y-1.5 select-text ${
                        isMine
                          ? 'bg-[#FFFFFF]/18 border border-[#FFFFFF]/35 text-[#FFFFFF]'
                          : 'bg-white/[0.06] border border-white/[0.08] text-[#FFFFFF]'
                      }`}
                    >
                      {repliedMsg && (
                        <div className="px-2.5 py-1 rounded-lg bg-black/30 border-l-2 border-[#FFFFFF] text-[11px] text-white/60 truncate">
                          {repliedMsg.body || 'Lampiran'}
                        </div>
                      )}

                      {m.body && <p className="text-xs sm:text-sm leading-relaxed">{m.body}</p>}

                      {/* Playable Inline Track Card */}
                      {m.attachment?.kind === 'track' && m.attachment.track && (
                        <div className="rounded-xl bg-[#090909]/85 border border-white/10 p-2.5 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#FFFFFF] truncate">
                              {m.attachment.track.title}
                            </p>
                            <p className="text-[11px] text-white/55 truncate">
                              {m.attachment.track.artist}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onPlayTrack({
                                id: m.attachment!.track!.id,
                                videoId: m.attachment!.track!.videoId,
                                title: m.attachment!.track!.title,
                                artist: m.attachment!.track!.artist,
                                genre: 'DM',
                                duration: m.attachment!.track!.duration || 180,
                                artworkUrl: m.attachment!.track!.artworkUrl || null,
                                streamUrl: null,
                                source: m.attachment!.track!.videoId ? 'youtube' : 'studio',
                              })
                            }
                            className="h-8 px-3 rounded-full bg-[#FFFFFF] text-[#090909] text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>Putar</span>
                          </button>
                        </div>
                      )}

                      {/* Voice Note Player */}
                      {m.attachment?.kind === 'voice' && m.attachment.voiceDataUrl && (
                        <audio controls src={m.attachment.voiceDataUrl} className="h-8 max-w-[220px]" />
                      )}

                      {/* Lingkar Room Invite Card */}
                      {m.attachment?.kind === 'lingkar' && m.attachment.roomCode && (
                        <button
                          type="button"
                          onClick={() => {
                            setPendingLingkarCode(m.attachment!.roomCode!);
                            setSubTab('lingkar');
                          }}
                          className="w-full rounded-xl bg-[#FFFFFF]/15 border border-[#FFFFFF]/45 p-2.5 flex items-center justify-between gap-2 text-left cursor-pointer"
                        >
                          <div>
                            <p className="text-xs font-bold text-[#FFFFFF]">Undangan Dengar Bareng</p>
                            <p className="text-[11px] text-[#FFFFFF]">{m.attachment.roomTitle || 'Lingkar'}</p>
                          </div>
                          <span className="px-2.5 py-1 rounded-full bg-[#FFFFFF] text-[#090909] text-[11px] font-bold">
                            Gabung
                          </span>
                        </button>
                      )}

                      {/* Meta, Quick Reactions & Reply */}
                      <div className="flex items-center justify-between gap-3 pt-0.5 text-[10px] text-white/45">
                        <span className="inline-flex items-center gap-1">
                          {formatShortTime(m.created_at)}
                          {isMine && <CheckCheck className="w-3 h-3 text-[#FFFFFF]" />}
                        </span>
                        <div className="flex items-center gap-1">
                          {REACTION_EMOJIS.map((em) => (
                            <button
                              key={em}
                              type="button"
                              onClick={() => void handleReactMessage(m, em)}
                              className="opacity-65 hover:opacity-100 cursor-pointer"
                            >
                              {em}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => setReplyTo(m)}
                            aria-label="Balas pesan"
                            className="ml-1 hover:text-white cursor-pointer"
                          >
                            <Reply className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {reactionList.length > 0 && (
                      <div className="mt-0.5 px-2 py-0.5 rounded-full bg-[#141414] border border-white/10 text-xs">
                        {reactionList.join(' ')}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Composer Footer */}
          <div className="p-3 bg-[#141414] border-t border-white/[0.07] space-y-2">
            {dmError && <p className="text-xs text-rose-400 px-1">{dmError}</p>}

            {replyTo && (
              <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-white/[0.06] text-xs text-white/75">
                <span className="truncate">Membalas: {replyTo.body || 'Lampiran'}</span>
                <button type="button" onClick={() => setReplyTo(null)} className="cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="flex items-center gap-2">
              {player.currentTrack && (
                <button
                  type="button"
                  onClick={(e) =>
                    void handleSendDm(e, {
                      kind: 'track',
                      track: {
                        id: player.currentTrack!.id,
                        videoId: player.currentTrack!.videoId,
                        title: player.currentTrack!.title,
                        artist: player.currentTrack!.artist,
                        artworkUrl: player.currentTrack!.artworkUrl,
                        duration: player.currentTrack!.duration,
                      },
                    })
                  }
                  title={`Kirim lagu: ${player.currentTrack.title}`}
                  className="h-10 px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-[#FFFFFF] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Music2 className="w-4 h-4" />
                  <span className="hidden sm:inline">Kirim Lagu</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleToggleVoiceRecord()}
                aria-label={recordingVoice ? 'Hentikan rekaman suara' : 'Rekam pesan suara'}
                className={`h-10 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${
                  recordingVoice
                    ? 'bg-rose-500 text-white animate-pulse'
                    : 'bg-white/[0.08] hover:bg-white/[0.14] text-white/80'
                }`}
              >
                {recordingVoice ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-4 h-4" />}
                {recordingVoice && <span>{voiceSec}d</span>}
              </button>

              <form onSubmit={(e) => void handleSendDm(e)} className="flex-1 flex gap-2">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    dmChannelRef.current?.sendBroadcast('dm-typing', { senderId: sessionUserId });
                  }}
                  placeholder="Tulis pesan..."
                  className="flex-1 h-10 px-4 rounded-full bg-[#090909] border border-white/[0.10] text-xs text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]"
                />
                <button
                  type="submit"
                  aria-label="Kirim pesan"
                  className="h-10 px-4 rounded-full bg-[#FFFFFF] text-[#090909] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 2: LINGKAR 2.0 (DISCORD STAGE & VOICE ROOM)
         ===================================================================== */}
      {isLoggedInSocial && subTab === 'lingkar' && (
        <LingkarRoomView
          selfUserId={sessionUserId!}
          selfUsername={selfUsername}
          selfDisplayName={userProfile!.name}
          selfAvatarUrl={userProfile!.avatarUrl}
          player={player}
          recentTracks={recentTracks}
          initialRoomCode={pendingLingkarCode}
          onInviteFromDm={(code, title) => {
            if (activePeer && activeThreadId) {
              void handleSendDm(
                { preventDefault: () => {} } as React.FormEvent,
                { kind: 'lingkar', roomCode: code, roomTitle: title }
              );
              setSubTab('dm');
            } else {
              navigator.clipboard?.writeText(code).catch(() => {});
              setSubTab('dm');
            }
          }}
        />
      )}

      {/* =====================================================================
          TAB 3: MUTUALAN (SEARCH @USERNAME, QR CODE, FOLLOW, IKUT DENGAR)
         ===================================================================== */}
      {isLoggedInSocial && subTab === 'mutual' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchUserQuery}
                onChange={(e) => void handleSearchUsers(e.target.value)}
                placeholder="Cari @username atau nama teman..."
                className="w-full h-11 pl-10 pr-4 rounded-full bg-[#141414] border border-white/[0.10] text-xs text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowQrCard((v) => !v)}
              className="h-11 px-4 rounded-full bg-[#141414] border border-[#FFFFFF]/40 text-xs font-semibold text-[#FFFFFF] inline-flex items-center gap-2 cursor-pointer"
            >
              <QrCode className="w-4 h-4" />
              <span>QR Tambah Teman</span>
            </button>
          </div>

          {showQrCard && (
            <div className="rounded-3xl bg-[#141414] border border-[#FFFFFF]/35 p-5 flex items-center gap-4 max-w-md">
              {renderSimpleQrSvg(`takt:@${selfUsername}`)}
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-2">
                  <SonicAuraAvatar aura={mySonicAura} initials={userProfile!.name} size={40} />
                  <div className="min-w-0">
                    <p className="font-display text-base font-bold text-[#FFFFFF] truncate">
                      {userProfile!.name}
                    </p>
                    <p className="font-mono text-xs text-[#FFFFFF] truncate">@{selfUsername}</p>
                  </div>
                </div>
                <p className="text-[11px] text-white/55">
                  Sonic Aura: {mySonicAura.label} · Energi {mySonicAura.energyScore}%
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {profiles.map((p) => {
              const isFollowing = followingIds.includes(p.id);
              const isMutual = mutualIds.includes(p.id);
              const listening = p.privacy_show_listening && p.current_track_json;

              return (
                <div
                  key={p.id}
                  className="rounded-2xl bg-[#141414] border border-white/[0.08] p-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#FFFFFF] truncate">{p.display_name}</p>
                    <p className="text-xs text-white/55 truncate">@{p.username}</p>
                    {listening && (
                      <button
                        type="button"
                        onClick={() =>
                          onPlayTrack({
                            id: p.current_track_json!.id,
                            videoId: p.current_track_json!.videoId,
                            title: p.current_track_json!.title,
                            artist: p.current_track_json!.artist,
                            genre: 'Mutual',
                            duration: 210,
                            artworkUrl: p.current_track_json!.artworkUrl || null,
                            streamUrl: null,
                            source: p.current_track_json!.videoId ? 'youtube' : 'studio',
                          })
                        }
                        className="mt-1.5 text-[11px] font-semibold text-[#FFFFFF] inline-flex items-center gap-1 hover:underline cursor-pointer"
                      >
                        <Headphones className="w-3 h-3" />
                        <span>Ikut Dengar: {p.current_track_json!.title}</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleToggleFollow(p.id)}
                      className={`h-9 px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
                        isMutual
                          ? 'bg-[#FFFFFF]/18 border border-[#FFFFFF]/50 text-[#FFFFFF]'
                          : isFollowing
                            ? 'bg-white/[0.10] text-[#FFFFFF]'
                            : 'bg-[#FFFFFF] text-[#090909]'
                      }`}
                    >
                      {isMutual ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Mutual</span>
                        </>
                      ) : isFollowing ? (
                        <>
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>Mengikuti</span>
                        </>
                      ) : (
                        <>
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>Ikuti</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 4: KLYX QUIZ (TEBAK LAGU CUPLIKAN 5 DETIK NYATA)
         ===================================================================== */}
      {subTab === 'quiz' && (
        <div className="max-w-2xl mx-auto space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-[#FFFFFF] inline-flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-[#FFFFFF]" />
                <span>KLYX Quiz — Tebak Cuplikan 5 Detik</span>
              </h2>
              <p className="text-xs text-white/55">
                Putar cuplikan 5 detik dan tebak judul lagu yang tepat dari katalogmu.
              </p>
            </div>
            <span className="px-3.5 py-1.5 rounded-full bg-[#FFFFFF]/15 text-[#FFFFFF] font-mono text-xs font-bold">
              Skor {quizScore.correct}/{quizScore.total}
            </span>
          </div>

          {quizRound ? (
            <div className="rounded-3xl bg-[#141414] border border-white/[0.08] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-white/65">
                  Petunjuk Artis: <strong className="text-[#FFFFFF]">{quizRound.artist}</strong>
                </p>
                <button
                  type="button"
                  onClick={handlePlayQuizSnippet}
                  className="h-9 px-4 rounded-full bg-[#FFFFFF] text-[#090909] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{quizPreviewing ? 'Memutar 5 detik...' : 'Putar Cuplikan 5 Detik'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {quizRound.options.map((opt) => {
                  const picked = quizChoice === opt.trackId;
                  const isCorrect = opt.trackId === quizRound.correctTrackId;
                  let style = 'bg-[#090909] border-white/[0.10] text-[#FFFFFF] hover:border-[#FFFFFF]/50';
                  if (quizChoice) {
                    if (isCorrect) style = 'bg-[#FFFFFF]/20 border-[#FFFFFF] text-[#FFFFFF]';
                    else if (picked) style = 'bg-rose-500/20 border-rose-400 text-rose-200';
                  }
                  return (
                    <button
                      key={opt.trackId}
                      type="button"
                      onClick={() => handleSelectQuizOption(opt.trackId)}
                      className={`p-3.5 rounded-2xl border text-left text-xs font-semibold transition-colors cursor-pointer ${style}`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {quizChoice && (
                <div className="flex items-center justify-between pt-2 border-t border-white/[0.07]">
                  <span className="text-xs text-white/80">
                    {quizChoice === quizRound.correctTrackId
                      ? 'Tepat sekali!'
                      : `Jawaban benar: ${quizRound.correctTitle}`}
                  </span>
                  <button
                    type="button"
                    onClick={handleNextQuiz}
                    className="h-9 px-4 rounded-full bg-[#FFFFFF] text-[#090909] text-xs font-bold cursor-pointer"
                  >
                    Ronde Berikutnya
                  </button>
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-white/60">Putar minimal 4 lagu untuk memulai KLYX Quiz.</p>
          )}
        </div>
      )}

      {/* =====================================================================
          TAB 5: KALENDER MUSIK NYATA (DARI WRAPPED STORE)
         ===================================================================== */}
      {subTab === 'calendar' && (
        <div className="space-y-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#FFFFFF]">
              Kalender Musik — Lagu Utamamu Setiap Hari
            </h2>
            <p className="text-xs text-white/55">
              Dicatat otomatis dari riwayat putar nyatamu di perangkat ini.
            </p>
          </div>

          {calendarDays.length === 0 ? (
            <div className="rounded-3xl bg-[#141414] border border-white/[0.08] p-8 text-center space-y-1.5">
              <p className="text-sm font-semibold text-[#FFFFFF]">Belum ada catatan harian</p>
              <p className="text-xs text-white/55">
                Dengarkan lagu favoritmu hari ini agar muncul di grid Kalender Musik.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {calendarDays.map((day) => (
                <div
                  key={day.date}
                  className="rounded-2xl bg-[#141414] border border-white/[0.08] p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] font-bold text-[#FFFFFF]">
                      {day.date}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-white/[0.07] font-mono text-[10px] text-white/75">
                      {day.plays}×
                    </span>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-[#FFFFFF] line-clamp-2">
                      {day.topTrackTitle}
                    </p>
                    <p className="text-[11px] text-white/55 truncate mt-0.5">
                      {day.topArtist}
                    </p>
                  </div>
                  <span className="inline-block px-2 py-0.5 rounded-full bg-[#FFFFFF]/12 text-[10px] text-[#FFFFFF]">
                    {day.mood}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
