import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Camera,
  Check,
  CheckCheck,
  FileAudio,
  Flame,
  Gamepad2,
  Headphones,
  Heart,
  Image as ImageIcon,
  MessageCircle,
  Mic,
  Music2,
  Paperclip,
  Play,
  Plus,
  QrCode,
  Radio,
  Reply,
  Search,
  Send,
  Share2,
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
import {
  scanAudioFileMagicBytes,
  scanImageFileMagicBytes,
} from '../services/security/mediaFileGuard';
import {
  blobToDataUrl,
  exportAudioTrackFile,
  shareMediaFileOnly,
} from '../services/social/audioShareExporter';
import {
  buildMusicCalendar,
  formatRichPresenceLabel,
  generateQuizRound,
  getStreakTierBadge,
  loadChatWallpaper,
  sanitizeDmText,
  saveChatWallpaper,
  type ChatWallpaperConfig,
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
import { KlyxBlendAndConnectPanel } from '../features/v9/social/KlyxBlendAndConnectPanel';
import { computeVoiceWaveformPeaks, resolveSwipeReplyGesture } from '../features/v9/social/socialV9Engine';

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

const REACTION_EMOJIS = ['❤️', '🔥', '🎧', '✨', '😂', '👏'] as const;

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
    <svg viewBox="0 0 120 120" className="w-28 h-28 rounded-2xl bg-[#0B0F0C] p-2 border border-white/[0.08]">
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

  // Voice Note Recording (max 30s, S16 magic-byte validated + waveform)
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [voiceSec, setVoiceSec] = useState(0);
  const voiceRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceTimerRef = useRef<number | null>(null);
  const dmChannelRef = useRef<RealtimeChannelHandle | null>(null);

  // WhatsApp-style Custom Chat Wallpaper (gallery photo + blur & brightness) + Swipe-to-Reply + Audio File Export
  const [chatWallpaper, setChatWallpaper] = useState<ChatWallpaperConfig>(() => loadChatWallpaper());
  const [wallpaperDrawerOpen, setWallpaperDrawerOpen] = useState(false);
  const [sendingMediaBusy, setSendingMediaBusy] = useState(false);
  const swipeStartRef = useRef<{ msgId: string; x: number; y: number } | null>(null);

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
      const displayName = userProfile?.name || authState.session?.user?.email?.split('@')[0] || 'Pendengar ReFourX';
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

  const handleSendDm = async (e?: React.FormEvent, customAttachment?: DmAttachment) => {
    e?.preventDefault();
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
                voiceWaveform: computeVoiceWaveformPeaks(
                  Array.from({ length: 72 }, (_, i) => Math.sin(i * 0.45 + elapsed) * (0.4 + 0.6 * ((i * 13) % 7) / 6)),
                  20
                ),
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

  /** Picks an HD photo from gallery, validates magic bytes, downscales cleanly, and sends in DM. */
  const handleSendHdPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeThreadId || !sessionUserId) return;
    setDmError(null);
    setSendingMediaBusy(true);
    try {
      const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
      const scan = scanImageFileMagicBytes(head);
      if (!scan.safe) {
        setDmError(scan.reason || 'Format foto tidak didukung.');
        return;
      }
      const objUrl = URL.createObjectURL(file);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Gagal memuat foto.'));
          el.src = objUrl;
        });
        const maxDim = 1080;
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const cw = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
        const ch = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, cw, ch);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
        await handleSendDm(undefined, {
          kind: 'photo',
          photoDataUrl: dataUrl,
          photoCaption: draft.trim() || undefined,
        });
      } finally {
        URL.revokeObjectURL(objUrl);
      }
    } catch {
      setDmError('Gagal mengirim foto HD.');
    } finally {
      setSendingMediaBusy(false);
    }
  };

  /** Picks a local audio file (.mp3/.m4a/.wav) and sends it as a real audio file attachment in DM. */
  const handleSendLocalAudioFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeThreadId || !sessionUserId) return;
    setDmError(null);
    if (file.size > 12 * 1024 * 1024) {
      setDmError('Ukuran file audio maksimal 12 MB.');
      return;
    }
    setSendingMediaBusy(true);
    try {
      const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
      const scan = scanAudioFileMagicBytes(head);
      if (!scan.safe) {
        setDmError(scan.reason || 'Format audio tidak valid.');
        return;
      }
      const dataUrl = await blobToDataUrl(file);
      await handleSendDm(undefined, {
        kind: 'audio-file',
        audioDataUrl: dataUrl,
        audioFileName: file.name,
        audioMime: file.type || 'audio/mpeg',
        audioSizeBytes: file.size,
        audioMode: 'full',
      });
    } catch {
      setDmError('Gagal mengirim file audio.');
    } finally {
      setSendingMediaBusy(false);
    }
  };

  /** Exports active playing song as a real audio clip/full file (with ID3 metadata) and sends in DM (NO links!). */
  const handleSendCurrentTrackAsRealAudio = async (mode: 'clip' | 'full') => {
    if (!player.currentTrack || !activeThreadId || !sessionUserId) return;
    setDmError(null);
    setSendingMediaBusy(true);
    try {
      const tr = player.currentTrack;
      const exported = await exportAudioTrackFile({
        track: tr,
        mode,
        startSec: Math.max(0, Math.floor(player.currentTime || 0)),
        clipDurationSec: 20,
        fadeSec: 1.2,
      });
      if (exported && exported.sizeBytes <= 8 * 1024 * 1024) {
        const dataUrl = await blobToDataUrl(exported.blob);
        await handleSendDm(undefined, {
          kind: 'audio-file',
          audioDataUrl: dataUrl,
          audioFileName: exported.file.name,
          audioMime: exported.mimeType,
          audioDurationSec: exported.durationSec,
          audioSizeBytes: exported.sizeBytes,
          audioMode: mode,
          track: {
            id: tr.id,
            videoId: tr.videoId,
            title: tr.title,
            artist: tr.artist,
            artworkUrl: tr.artworkUrl,
            duration: tr.duration,
          },
        });
      } else {
        // Fallback to inline playable track card if stream is not locally decodable yet (still zero external URL links!)
        await handleSendDm(undefined, {
          kind: 'track',
          track: {
            id: tr.id,
            videoId: tr.videoId,
            title: tr.title,
            artist: tr.artist,
            artworkUrl: tr.artworkUrl,
            duration: tr.duration,
          },
        });
      }
    } catch {
      setDmError('Gagal mengekspor audio lagu saat ini.');
    } finally {
      setSendingMediaBusy(false);
    }
  };

  /** Picks a custom gallery photo for the DM Chat Wallpaper. */
  const handleSelectWallpaperFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
    const scan = scanImageFileMagicBytes(head);
    if (!scan.safe) {
      setDmError(scan.reason || 'Format gambar wallpaper tidak valid.');
      return;
    }
    const objUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Gagal memuat gambar.'));
        el.src = objUrl;
      });
      const maxDim = 960;
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
      canvas.height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
      const next = saveChatWallpaper({ ...chatWallpaper, imageDataUrl: dataUrl });
      setChatWallpaper(next);
    } catch {
      setDmError('Gagal menerapkan wallpaper chat.');
    } finally {
      URL.revokeObjectURL(objUrl);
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
    const res = await updateUserAvatarFromGallery(file, userProfile, userProfile?.name || 'Pendengar ReFourX');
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
    <section className="w-full px-0 sm:px-2 lg:px-2 pt-4 pb-36 space-y-5">
      {/* Top Full-Screen Social Header + Inline Desktop Navigation Pills (matching Desktop Mockup) */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-3 border-b border-white/[0.08]">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <label
              title="Ubah foto profil dari galeri"
              className="relative cursor-pointer group shrink-0"
            >
              {userProfile?.avatarUrl ? (
                <div className="w-[54px] h-[54px] rounded-full overflow-hidden border-2 border-[#C4F135]/70 bg-[#121713]">
                  <img
                    src={userProfile.avatarUrl}
                    alt={userProfile.name}
                    className="w-full h-full object-cover object-top"
                    referrerPolicy="no-referrer"
                  />
                </div>
              ) : (
                <SonicAuraAvatar
                  aura={mySonicAura}
                  initials={userProfile?.name || 'RX'}
                  size={54}
                />
              )}
              <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#C4F135] text-[#0B0F0C] flex items-center justify-center border-2 border-[#0B0F0C]">
                <Camera className="w-3 h-3" />
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => void handleAvatarChange(e)}
                className="hidden"
              />
            </label>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <h1 className="font-display text-2xl font-bold tracking-tight text-[#F4F7F4] truncate">
                  ReFourX Sosial
                </h1>
                {highestStreak > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#C4F135]/15 border border-[#C4F135]/35 font-mono text-[11px] font-bold tabular-nums text-[#C4F135] inline-flex items-center gap-1 shrink-0">
                    <Flame className="w-3 h-3" />
                    {highestStreak} hari
                  </span>
                )}
              </div>
              <p className="text-xs text-[#8E9690] mt-0.5 inline-flex items-center gap-1.5 font-mono tabular-nums truncate">
                <span className="w-2 h-2 rounded-full bg-[#C4F135] shrink-0" />
                <span className="truncate">
                  Aura: {mySonicAura.label} · {mySonicAura.avgBpm} BPM · {mySonicAura.dominantMood}
                </span>
              </p>
            </div>
          </div>

          {onOpenWrappedStory && (
            <button
              type="button"
              onClick={onOpenWrappedStory}
              className="xl:hidden h-9 px-3.5 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Wrapped</span>
            </button>
          )}
        </div>

        {/* Inline Pill Navigation Tabs + Wrapped Story CTA */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 xl:pb-0">
          {(
            [
              ['dm', 'Pesan (DM)', MessageCircle],
              ['lingkar', 'Lingkar', Radio],
              ['mutual', 'Mutualan', Users],
              ['quiz', 'ReFourX Quiz', Gamepad2],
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
                className={`h-9 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer border ${
                  active
                    ? 'bg-[#172213] border-[#C4F135]/45 text-[#C4F135]'
                    : 'bg-[#121713] border-white/[0.08] text-[#A1A8A3] hover:text-[#F4F7F4] hover:bg-[#171D19]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            );
          })}

          {onOpenWrappedStory && (
            <button
              type="button"
              onClick={onOpenWrappedStory}
              className="hidden xl:inline-flex h-9 px-4 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-extrabold items-center gap-1.5 shrink-0 transition-colors cursor-pointer shadow-[0_0_24px_rgba(196,241,53,0.22)]"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Wrapped Story</span>
            </button>
          )}
        </div>
      </div>

      {/* Offline Stored Session Banner (R4) */}
      {isLoggedInSocial && authState.offlineWithStoredSession && (
        <div className="rounded-2xl bg-[#121713] border border-white/[0.10] px-4 py-3 text-xs text-[#F4F7F4]/85 flex items-center justify-between gap-3">
          <span>
            Mode offline — sesi tersimpan. Data sosial memakai cache hingga koneksi kembali aktif.
          </span>
        </div>
      )}

      {/* =====================================================================
          DESKTOP 2-COLUMN ASYMMETRIC LAYOUT (8 cols main + 4 cols right rail)
         ===================================================================== */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT MAIN COLUMN (8 cols) */}
        <div className="xl:col-span-8 space-y-5 min-w-0">
          {/* RESTORING SKELETON (R4: NEVER FLASH LOGIN SCREEN WHILE RESTORING!) */}
          {isRestoringAuth && (subTab === 'dm' || subTab === 'lingkar' || subTab === 'mutual') && (
            <div
              className="rounded-2xl bg-[#121713] border border-white/[0.08] p-6 sm:p-8 space-y-5 animate-pulse"
              aria-busy="true"
              aria-label="Memulihkan sesi ReFourX Sosial"
            >
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-white/[0.08]" />
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-40 rounded bg-white/[0.08]" />
                  <div className="h-3 w-64 rounded bg-white/[0.05]" />
                </div>
              </div>
              <div className="space-y-2.5">
                <div className="h-14 rounded-2xl bg-white/[0.05]" />
                <div className="h-14 rounded-2xl bg-white/[0.05]" />
              </div>
              <p className="text-xs text-[#8E9690] text-center">Memulihkan sesi tersimpan...</p>
            </div>
          )}

          {/* UNIFIED ACCESS GATE FOR SOCIAL / DM / LINGKAR / MUTUALAN (I15–I19) */}
          {!isRestoringAuth && !isLoggedInSocial && (subTab === 'dm' || subTab === 'lingkar' || subTab === 'mutual') && (
            socialAccess.showAuthPrompt ? (
              <AuthPrompt feature="social" authReason={authNotice || authState.reason} />
            ) : (
              <div className="rounded-2xl bg-[#1A160D]/85 border border-[#F59E0B]/30 px-5 py-4 flex items-center justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#F59E0B]/12 border border-[#F59E0B]/30 flex items-center justify-center text-[#F59E0B] shrink-0">
                    <AlertCircle className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <h2 className="font-display text-sm font-bold text-[#F4F7F4]">
                      {socialAccess.reason === 'TOKEN_REFRESHING'
                        ? 'Menyegarkan Sesi ReFourX Sosial'
                        : 'Layanan Sosial Belum Aktif di Build Ini'}
                    </h2>
                    <p className="text-xs text-[#A9A69C] leading-relaxed">
                      {socialAccess.explanation}{' '}
                      <span className="text-[#D4D8D5]">
                        Lingkar lokal, ReFourX Blend, ReFourX Quiz &amp; Kalender Musik tetap siap dipakai.
                      </span>
                    </p>
                    {authNotice && <p className="text-xs text-[#F59E0B]">{authNotice}</p>}
                  </div>
                </div>
                {socialAccess.reason === 'TOKEN_REFRESHING' ? (
                  <button
                    type="button"
                    disabled={refreshingSession}
                    onClick={() => void handleRefreshSession()}
                    className="min-h-[38px] px-4 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-extrabold cursor-pointer disabled:opacity-60 shrink-0"
                  >
                    {refreshingSession ? 'Menyegarkan...' : 'Segarkan Sesi'}
                  </button>
                ) : (
                  <span
                    aria-hidden="true"
                    className="w-2.5 h-2.5 rounded-full bg-[#F59E0B] shrink-0 shadow-[0_0_12px_rgba(245,158,11,0.7)]"
                  />
                )}
              </div>
            )
          )}

          {/* LIVE LISTENING CIRCLES ("Lingkar · Dengar Bareng Real-Time") Framed Panel */}
          <section
            aria-label="Lingkar Dengar Aktif"
            className="rounded-2xl bg-[#111512] border border-white/[0.08] p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#C4F135]" />
                <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#C8D0CA]">
                  Lingkar · Dengar Bareng Real-Time
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSubTab('lingkar')}
                className="text-xs font-bold text-[#C4F135] hover:underline cursor-pointer"
              >
                Buka Semua Ruang
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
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
                  className="rounded-2xl bg-[#151A16] hover:bg-[#19201B] border border-white/[0.08] hover:border-white/[0.15] p-4 flex flex-col justify-between gap-4 transition-colors"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start gap-2.5">
                      <div className="w-10 h-10 rounded-xl bg-[#1C2617] border border-[#C4F135]/30 flex items-center justify-center shrink-0">
                        <div className="flex items-end gap-[2.5px] h-4">
                          <span className="w-[2.5px] h-full bg-[#C4F135] rounded-full takt-wave-1" />
                          <span className="w-[2.5px] h-full bg-[#C4F135] rounded-full takt-wave-2" />
                          <span className="w-[2.5px] h-full bg-[#C4F135] rounded-full takt-wave-3" />
                        </div>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-1.5">
                          <p className="text-[13px] font-bold text-[#F4F7F4] leading-snug line-clamp-2">
                            {circle.roomName}
                          </p>
                          <span className="px-2 py-0.5 rounded-full bg-[#1C2617] border border-[#C4F135]/35 text-[#C4F135] font-mono text-[9.5px] font-bold uppercase tabular-nums shrink-0 inline-flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#C4F135]" />
                            {circle.listeners} LIVE
                          </span>
                        </div>
                        <p className="text-[11px] text-[#8E9690] line-clamp-2 mt-1 leading-snug">
                          {circle.track.title} · {circle.track.artist}
                        </p>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      onPlayTrack(circle.track);
                      setSubTab('lingkar');
                    }}
                    className="w-full h-9 rounded-xl bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Headphones className="w-3.5 h-3.5" />
                    <span>Gabung Dengar</span>
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* CREATIVE SHARE FEED Framed Panel */}
          <section
            aria-label="Creative Share Feed"
            className="rounded-2xl bg-[#111512] border border-white/[0.08] p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#A1A8A3]">
                Creative Share Feed
              </h2>
              <span className="px-2.5 py-1 rounded-full bg-[#161B17] border border-white/[0.08] text-[10.5px] font-mono text-[#8E9690]">
                Poster 3D · Cam · Motion
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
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
                    badge: 'ReFourX Cam Pose',
                    title: (recentTracks[1] || BUILTIN_STUDIO_TRACKS[1]).title,
                    subtitle: 'Pose Buka Tangan + Filter Studio',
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
                  className="rounded-2xl bg-[#151A16] hover:bg-[#19201B] border border-white/[0.08] hover:border-white/[0.15] p-4 flex flex-col justify-between gap-3.5 transition-colors"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#1C2617] border border-[#C4F135]/30 text-[#C4F135] font-mono text-[10px] font-bold">
                        {item.badge}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          onPlayTrack(item.track);
                        }}
                        aria-label={`Putar pratinjau ${item.title}`}
                        className="w-7 h-7 rounded-full bg-[#0F1410] border border-white/[0.10] hover:border-[#C4F135]/50 text-[#F4F7F4] flex items-center justify-center cursor-pointer"
                      >
                        <Play className="w-3 h-3 fill-current ml-0.5" />
                      </button>
                    </div>
                    <p className="text-[13px] font-bold text-[#F4F7F4] line-clamp-2 leading-snug">
                      {item.title}
                    </p>
                    <p className="text-[11px] text-[#8E9690] line-clamp-2">{item.subtitle}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      onPlayTrack(item.track);
                      if (item.target === 'cam') onOpenCam?.();
                      else onOpenStudio?.();
                    }}
                    className="w-full h-9 rounded-xl bg-[#0F1410] hover:bg-[#C4F135] hover:text-[#0B0F0C] border border-white/[0.10] text-[#F4F7F4] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Pakai Template</span>
                  </button>
                </div>
              ))}
            </div>
          </section>

      {/* =====================================================================
          TAB 1: ReFourX DM FULL-SCREEN ALA TIKTOK & INSTAGRAM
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
                  <div className="w-16 h-16 rounded-full bg-[#121713] border-2 border-dashed border-[#C4F135]/60 group-hover:border-[#C4F135] flex items-center justify-center text-[#C4F135]">
                    <Plus className="w-6 h-6" />
                  </div>
                </div>
                <span className="text-[11px] font-semibold text-[#F4F7F4] truncate w-full text-center">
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
                    <div className="mb-1 px-2.5 py-1 rounded-xl bg-[#171D19] border border-white/[0.10] text-[10px] text-[#F4F7F4] line-clamp-2 max-w-[96px] text-center">
                      {n.note_text}
                    </div>
                    <div className="w-14 h-14 rounded-full ring-2 ring-[#C4F135] bg-[#121713] flex items-center justify-center font-display text-sm font-bold text-[#F4F7F4]">
                      {(n.author?.display_name || 'RX').slice(0, 2).toUpperCase()}
                    </div>
                  </div>
                  <span className="text-[11px] text-[#8E9690] truncate w-full text-center">
                    @{n.author?.username || 'teman'}
                  </span>
                </button>
              ))}
            </div>

            {noteComposerOpen && (
              <form
                onSubmit={(e) => void handlePublishNote(e)}
                className="rounded-2xl bg-[#121713] border border-[#C4F135]/35 p-3 flex flex-wrap items-center gap-2"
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
                  className="flex-1 min-w-[200px] h-9 px-3 rounded-full bg-[#0B0F0C] border border-white/[0.08] text-xs text-[#F4F7F4] focus:outline-none focus:border-[#C4F135]"
                />
                <button
                  type="submit"
                  className="h-9 px-4 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-extrabold cursor-pointer"
                >
                  Bagikan 24 Jam
                </button>
              </form>
            )}
          </div>

          {/* DM Inbox List */}
          <div className="space-y-2.5">
            <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#8E9690]">
              Pesan Langsung
            </h2>
            {profiles.length === 0 ? (
              <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-8 text-center space-y-2">
                <p className="text-sm font-semibold text-[#F4F7F4]">Belum ada percakapan</p>
                <p className="text-xs text-[#8E9690]">
                  Buka tab <strong className="text-[#F4F7F4]">Mutualan</strong> untuk mencari teman berdasarkan @username dan mulai kirim lagu.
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
                    className="w-full rounded-2xl bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] hover:border-white/[0.14] p-3.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div
                        className={`relative w-12 h-12 rounded-full flex items-center justify-center font-display text-sm font-bold shrink-0 ${
                          listening
                            ? 'ring-2 ring-[#C4F135] bg-[#C4F135]/15 text-[#C4F135]'
                            : 'bg-[#0F1410] border border-white/[0.08] text-[#F4F7F4]'
                        }`}
                      >
                        {peer.display_name.slice(0, 2).toUpperCase()}
                        {listening && (
                          <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#C4F135] text-[#0B0F0C] flex items-center justify-center">
                            <Music2 className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#F4F7F4] truncate">
                          {peer.display_name}
                        </p>
                        <p className="text-xs text-[#8E9690] truncate">
                          {listening
                            ? formatRichPresenceLabel(
                                peer.current_track_json!.title,
                                peer.current_track_json!.positionSec ?? 0,
                                peer.current_track_json!.isPlaying !== false
                              )
                            : `@${peer.username}`}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {st && st.current_count > 0 && (
                        <span className="px-2.5 py-1 rounded-full bg-[#C4F135]/15 border border-[#C4F135]/30 text-[#C4F135] font-mono text-xs font-bold tabular-nums">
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
          FULL-SCREEN DM CHAT ROOM (WHATSAPP + DISCORD GRADE, CUSTOM WALLPAPER)
         ===================================================================== */}
      {isLoggedInSocial && subTab === 'dm' && activePeer && (
        <div className="relative rounded-2xl bg-[#0B0F0C] border border-white/[0.08] overflow-hidden flex flex-col min-h-[560px] max-h-[75vh]">
          {/* Chat Header + Rich Presence + Custom Wallpaper Trigger */}
          <div className="relative z-10 px-4 py-3.5 bg-[#0F1410] border-b border-white/[0.08] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => {
                  setActivePeer(null);
                  setActiveThreadId(null);
                  setWallpaperDrawerOpen(false);
                }}
                aria-label="Kembali ke inbox"
                className="w-9 h-9 rounded-full bg-[#121713] border border-white/[0.08] hover:bg-[#171D19] flex items-center justify-center text-[#F4F7F4] cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#F4F7F4] truncate">{activePeer.display_name}</p>
                <p className="text-[11px] text-[#C4F135] font-mono font-medium truncate">
                  {peerTyping
                    ? 'sedang mengetik...'
                    : activePeer.current_track_json
                      ? formatRichPresenceLabel(
                          activePeer.current_track_json.title,
                          activePeer.current_track_json.positionSec ?? 0,
                          activePeer.current_track_json.isPlaying !== false
                        )
                      : `@${activePeer.username}`}
                </p>
              </div>
            </div>

            {(() => {
              const st = getStreakForPeer(activePeer.id);
              return (
                <div className="flex items-center gap-1.5 shrink-0">
                  {st && (
                    <span className="px-2.5 py-1 rounded-full bg-[#C4F135]/12 border border-[#C4F135]/30 text-[#C4F135] font-mono text-xs font-bold tabular-nums">
                      {getStreakTierBadge(st.tier as StreakTier)} {st.current_count}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setWallpaperDrawerOpen((v) => !v)}
                    title="Atur Wallpaper Ruang Obrolan"
                    aria-label="Atur wallpaper chat"
                    className={`w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer transition-colors ${
                      wallpaperDrawerOpen || chatWallpaper.imageDataUrl
                        ? 'bg-[#C4F135]/15 border-[#C4F135]/45 text-[#C4F135]'
                        : 'bg-[#121713] border-white/[0.08] text-[#8E9690] hover:text-[#F4F7F4]'
                    }`}
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                  </button>
                  {st && st.freeze_remaining > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (sessionUserId) void touchMutualStreak(sessionUserId, activePeer.id, true);
                      }}
                      title="Gunakan Streak Freeze (1x/minggu)"
                      className="h-8 px-2.5 rounded-full bg-[#121713] border border-white/[0.08] text-[#F4F7F4] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Snowflake className="w-3 h-3 text-[#C4F135]" />
                      <span>Freeze</span>
                    </button>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Custom Chat Wallpaper Settings Drawer (Gallery Photo + Blur + Brightness) */}
          {wallpaperDrawerOpen && (
            <div className="relative z-10 px-4 py-3 bg-[#121713] border-b border-white/[0.08] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#F4F7F4]">Custom Chat Wallpaper</span>
                <div className="flex items-center gap-2">
                  <label className="h-8 px-3 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer">
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>Pilih Foto Galeri</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleSelectWallpaperFile(e)}
                      className="hidden"
                    />
                  </label>
                  {chatWallpaper.imageDataUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        const cleared = saveChatWallpaper({
                          ...chatWallpaper,
                          imageDataUrl: null,
                        });
                        setChatWallpaper(cleared);
                      }}
                      className="h-8 px-3 rounded-full bg-[#0F1410] border border-white/[0.08] text-[11px] font-semibold text-[#8E9690] hover:text-[#F4F7F4] cursor-pointer"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
                <label className="space-y-1">
                  <div className="flex justify-between text-[#8E9690]">
                    <span>Blur Latar</span>
                    <span className="font-mono tabular-nums text-[#C4F135]">{chatWallpaper.blurPx}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={24}
                    value={chatWallpaper.blurPx}
                    onChange={(e) => {
                      const next = saveChatWallpaper({
                        ...chatWallpaper,
                        blurPx: Number(e.target.value),
                      });
                      setChatWallpaper(next);
                    }}
                    className="w-full accent-[#C4F135] cursor-pointer"
                  />
                </label>
                <label className="space-y-1">
                  <div className="flex justify-between text-[#8E9690]">
                    <span>Kecerahan</span>
                    <span className="font-mono tabular-nums text-[#C4F135]">{chatWallpaper.brightnessPct}%</span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={100}
                    value={chatWallpaper.brightnessPct}
                    onChange={(e) => {
                      const next = saveChatWallpaper({
                        ...chatWallpaper,
                        brightnessPct: Number(e.target.value),
                      });
                      setChatWallpaper(next);
                    }}
                    className="w-full accent-[#C4F135] cursor-pointer"
                  />
                </label>
              </div>
            </div>
          )}

          {/* Messages Stream with Optional Custom Chat Wallpaper Layer */}
          <div className="relative flex-1 overflow-y-auto p-4 space-y-3">
            {chatWallpaper.imageDataUrl && (
              <div
                aria-hidden="true"
                className="pointer-events-none sticky top-0 h-0 overflow-visible"
              >
                <img
                  src={chatWallpaper.imageDataUrl}
                  alt=""
                  className="fixed sm:absolute inset-0 w-full h-[520px] object-cover -z-0 opacity-90"
                  style={{
                    filter: `blur(${chatWallpaper.blurPx}px) brightness(${chatWallpaper.brightnessPct / 100})`,
                  }}
                />
              </div>
            )}
            <div className="relative z-10 space-y-3">
            {messages.length === 0 ? (
              <p className="text-xs text-[#8E9690] text-center py-12">
                Mulai obrolan, kirim foto HD, voice note, atau kirim file audio asli!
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
                    onTouchStart={(e) => {
                      const t = e.touches[0];
                      if (t) swipeStartRef.current = { msgId: m.id, x: t.clientX, y: t.clientY };
                    }}
                    onTouchEnd={(e) => {
                      const st = swipeStartRef.current;
                      swipeStartRef.current = null;
                      const t = e.changedTouches[0];
                      if (!st || st.msgId !== m.id || !t) return;
                      const dx = t.clientX - st.x;
                      const dy = t.clientY - st.y;
                      if (resolveSwipeReplyGesture(dx, dy, 48)) {
                        triggerHaptic(6);
                        setReplyTo(m);
                      }
                    }}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      onDoubleClick={() => void handleReactMessage(m, '❤️')}
                      className={`max-w-[84%] rounded-2xl px-3.5 py-2.5 space-y-1.5 select-text backdrop-blur-md ${
                        isMine
                          ? 'bg-[#171D19]/95 border border-[#C4F135]/30 text-[#F4F7F4]'
                          : 'bg-[#121713]/95 border border-white/[0.08] text-[#F4F7F4]'
                      }`}
                    >
                      {repliedMsg && (
                        <div className="px-2.5 py-1 rounded-lg bg-[#0B0F0C]/70 border-l-2 border-[#C4F135] text-[11px] text-[#8E9690] truncate">
                          {repliedMsg.body || 'Lampiran Media'}
                        </div>
                      )}

                      {m.body && <p className="text-xs sm:text-sm leading-relaxed">{m.body}</p>}

                      {/* HD Photo Bubble */}
                      {m.attachment?.kind === 'photo' && m.attachment.photoDataUrl && (
                        <div className="overflow-hidden rounded-xl border border-white/10 bg-black/40">
                          <img
                            src={m.attachment.photoDataUrl}
                            alt={m.attachment.photoCaption || 'Foto HD'}
                            className="max-h-64 w-full object-cover"
                          />
                        </div>
                      )}

                      {/* Real Audio File Bubble (Playable + Shareable as Real Audio File — ZERO Links!) */}
                      {m.attachment?.kind === 'audio-file' && m.attachment.audioDataUrl && (
                        <div className="rounded-xl bg-[#0B0F0C]/95 border border-[#C4F135]/30 p-2.5 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <FileAudio className="w-4 h-4 text-[#C4F135] shrink-0" />
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-[#F4F7F4] truncate">
                                  {m.attachment.track?.title || m.attachment.audioFileName || 'Audio ReFourX'}
                                </p>
                                <p className="text-[10.5px] font-mono text-[#8E9690] truncate">
                                  {m.attachment.track?.artist || 'File Audio Asli'}
                                  {m.attachment.audioMode === 'clip' ? ' · Potongan Audio' : ' · Full Audio'}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await fetch(m.attachment!.audioDataUrl!);
                                const blob = await res.blob();
                                const fname = m.attachment!.audioFileName || 'klyx-audio.wav';
                                const file = new File([blob], fname, {
                                  type: m.attachment!.audioMime || blob.type || 'audio/mp4',
                                });
                                await shareMediaFileOnly(file, m.attachment!.track?.title || fname);
                              }}
                              aria-label="Bagikan file audio asli"
                              className="h-7 px-2.5 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-[10.5px] font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                            >
                              <Share2 className="w-3 h-3" />
                              <span>Kirim File</span>
                            </button>
                          </div>
                          <audio controls src={m.attachment.audioDataUrl} className="h-8 w-full max-w-[260px]" />
                        </div>
                      )}

                      {/* Playable Inline Track Card */}
                      {m.attachment?.kind === 'track' && m.attachment.track && (
                        <div className="rounded-xl bg-[#0B0F0C] border border-white/[0.08] p-2.5 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#F4F7F4] truncate">
                              {m.attachment.track.title}
                            </p>
                            <p className="text-[11px] text-[#8E9690] truncate">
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
                            className="h-8 px-3 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>Putar</span>
                          </button>
                        </div>
                      )}

                      {/* Voice Note Player with Visual Waveform */}
                      {m.attachment?.kind === 'voice' && m.attachment.voiceDataUrl && (
                        <div className="space-y-1.5">
                          <div className="flex items-end gap-[2px] h-5 px-1" aria-hidden="true">
                            {(
                              m.attachment.voiceWaveform ||
                              [0.35, 0.7, 0.5, 0.9, 0.6, 0.85, 0.45, 0.75, 0.55, 0.9, 0.5, 0.4]
                            ).map((bar, bi) => (
                              <span
                                key={bi}
                                style={{ height: `${Math.round(bar * 100)}%` }}
                                className="w-1 rounded-full bg-[#C4F135]"
                              />
                            ))}
                            {m.attachment.voiceDurationSec && (
                              <span className="ml-2 font-mono tabular-nums text-[10px] text-[#8E9690]">
                                {m.attachment.voiceDurationSec}d
                              </span>
                            )}
                          </div>
                          <audio controls src={m.attachment.voiceDataUrl} className="h-8 max-w-[230px]" />
                        </div>
                      )}

                      {/* Lingkar Room Invite Card */}
                      {m.attachment?.kind === 'lingkar' && m.attachment.roomCode && (
                        <button
                          type="button"
                          onClick={() => {
                            setPendingLingkarCode(m.attachment!.roomCode!);
                            setSubTab('lingkar');
                          }}
                          className="w-full rounded-xl bg-[#0F1410] border border-[#C4F135]/40 p-2.5 flex items-center justify-between gap-2 text-left cursor-pointer"
                        >
                          <div>
                            <p className="font-mono text-[10px] uppercase tracking-wider font-bold text-[#C4F135] inline-flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#C4F135]" />
                              Ruang Lingkar LIVE
                            </p>
                            <p className="text-xs font-bold text-[#F4F7F4]">{m.attachment.roomTitle || 'Lingkar'}</p>
                          </div>
                          <span className="px-3 py-1 rounded-full bg-[#C4F135] text-[#0B0F0C] text-[11px] font-extrabold">
                            Gabung
                          </span>
                        </button>
                      )}

                      {/* Meta, Read Receipts, Quick Reactions & Reply */}
                      <div className="flex items-center justify-between gap-3 pt-0.5 font-mono text-[10px] text-[#636C66]">
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          {formatShortTime(m.created_at)}
                          {isMine && <CheckCheck className="w-3 h-3 text-[#C4F135]" />}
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
                            className="ml-1 hover:text-[#F4F7F4] cursor-pointer"
                          >
                            <Reply className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {reactionList.length > 0 && (
                      <div className="mt-0.5 px-2 py-0.5 rounded-full bg-[#121713] border border-white/[0.08] text-xs">
                        {reactionList.join(' ')}
                      </div>
                    )}
                  </div>
                );
              })
            )}
            </div>
          </div>

          {/* Composer Footer (HD Photo · Local Audio/Doc · Real Song Clip Audio · Voice Note Waveform · Text) */}
          <div className="relative z-10 p-3 bg-[#0F1410] border-t border-white/[0.08] space-y-2">
            {dmError && <p className="text-xs text-rose-400 px-1">{dmError}</p>}

            {replyTo && (
              <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-[#121713] border-l-2 border-[#C4F135] text-xs text-[#F4F7F4]/85">
                <span className="truncate">Membalas: {replyTo.body || 'Lampiran Media'}</span>
                <button type="button" onClick={() => setReplyTo(null)} className="cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="flex items-center gap-1.5">
              {/* HD Photo Upload */}
              <label
                title="Kirim Foto HD"
                className="w-9 h-9 rounded-full bg-[#121713] border border-white/[0.08] hover:bg-[#171D19] text-[#F4F7F4] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <ImageIcon className="w-4 h-4" />
                <input
                  type="file"
                  accept="image/*"
                  disabled={sendingMediaBusy}
                  onChange={(e) => void handleSendHdPhoto(e)}
                  className="hidden"
                />
              </label>

              {/* Local Audio / Document File */}
              <label
                title="Kirim File Audio / Dokumen (.mp3/.m4a/.wav)"
                className="w-9 h-9 rounded-full bg-[#121713] border border-white/[0.08] hover:bg-[#171D19] text-[#F4F7F4] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <Paperclip className="w-4 h-4" />
                <input
                  type="file"
                  accept="audio/*"
                  disabled={sendingMediaBusy}
                  onChange={(e) => void handleSendLocalAudioFile(e)}
                  className="hidden"
                />
              </label>

              {/* Send Active Track as Real Audio File (Clip 20d) */}
              {player.currentTrack && (
                <button
                  type="button"
                  disabled={sendingMediaBusy}
                  onClick={() => void handleSendCurrentTrackAsRealAudio('clip')}
                  title={`Kirim file audio asli: ${player.currentTrack.title}`}
                  className="h-9 px-2.5 rounded-full bg-[#121713] border border-white/[0.08] hover:bg-[#C4F135] hover:text-[#0B0F0C] text-[#F4F7F4] text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors disabled:opacity-50"
                >
                  <FileAudio className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Audio</span>
                </button>
              )}

              {/* Voice Note Recorder */}
              <button
                type="button"
                onClick={() => void handleToggleVoiceRecord()}
                aria-label={recordingVoice ? 'Hentikan rekaman suara' : 'Rekam pesan suara'}
                className={`h-9 px-2.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer border ${
                  recordingVoice
                    ? 'bg-rose-500 border-rose-500 text-white animate-pulse'
                    : 'bg-[#121713] border-white/[0.08] hover:bg-[#171D19] text-[#F4F7F4]'
                }`}
              >
                {recordingVoice ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-4 h-4" />}
                {recordingVoice && <span className="font-mono tabular-nums">{voiceSec}d</span>}
              </button>

              <form onSubmit={(e) => void handleSendDm(e)} className="flex-1 flex gap-1.5 min-w-0">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    dmChannelRef.current?.sendBroadcast('dm-typing', { senderId: sessionUserId });
                  }}
                  placeholder={sendingMediaBusy ? 'Memproses file media...' : 'Tulis pesan...'}
                  className="flex-1 min-w-0 h-9 px-3.5 rounded-full bg-[#0B0F0C] border border-white/[0.08] text-xs text-[#F4F7F4] focus:outline-none focus:border-[#C4F135]"
                />
                <button
                  type="submit"
                  aria-label="Kirim pesan"
                  className="h-9 px-3.5 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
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
              <Search className="w-4 h-4 text-[#8E9690] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchUserQuery}
                onChange={(e) => void handleSearchUsers(e.target.value)}
                placeholder="Cari @username atau nama teman..."
                className="w-full h-11 pl-10 pr-4 rounded-full bg-[#121713] border border-white/[0.08] text-xs text-[#F4F7F4] placeholder:text-[#636C66] focus:outline-none focus:border-[#C4F135]"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowQrCard((v) => !v)}
              className="h-11 px-4 rounded-full bg-[#121713] border border-[#C4F135]/40 hover:bg-[#171D19] text-xs font-bold text-[#F4F7F4] inline-flex items-center gap-2 cursor-pointer"
            >
              <QrCode className="w-4 h-4 text-[#C4F135]" />
              <span>QR Tambah Teman</span>
            </button>
          </div>

          {showQrCard && (
            <div className="rounded-2xl bg-[#121713] border border-[#C4F135]/35 p-5 flex items-center gap-4 max-w-md">
              {renderSimpleQrSvg(`takt:@${selfUsername}`)}
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-2">
                  <SonicAuraAvatar aura={mySonicAura} initials={userProfile!.name} size={40} />
                  <div className="min-w-0">
                    <p className="font-display text-base font-bold text-[#F4F7F4] truncate">
                      {userProfile!.name}
                    </p>
                    <p className="font-mono text-xs text-[#C4F135] truncate">@{selfUsername}</p>
                  </div>
                </div>
                <p className="text-[11px] font-mono text-[#8E9690]">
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
                  className="rounded-2xl bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] p-4 flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#F4F7F4] truncate">{p.display_name}</p>
                    <p className="text-xs font-mono text-[#8E9690] truncate">@{p.username}</p>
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
                        className="mt-1.5 text-[11px] font-semibold text-[#C4F135] inline-flex items-center gap-1 hover:underline cursor-pointer"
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
                      className={`h-9 px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1 cursor-pointer border ${
                        isMutual
                          ? 'bg-[#C4F135]/15 border-[#C4F135]/40 text-[#C4F135]'
                          : isFollowing
                            ? 'bg-[#0F1410] border-white/[0.12] text-[#F4F7F4]'
                            : 'bg-[#C4F135] border-[#C4F135] text-[#0B0F0C]'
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
          TAB 4: ReFourX QUIZ (TEBAK LAGU CUPLIKAN 5 DETIK NYATA)
         ===================================================================== */}
      {subTab === 'quiz' && (
        <div className="w-full space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-[#F4F7F4] inline-flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-[#C4F135]" />
                <span>ReFourX Quiz — Tebak Cuplikan 5 Detik</span>
              </h2>
              <p className="text-xs text-[#8E9690]">
                Putar cuplikan 5 detik dan tebak judul lagu yang tepat dari katalogmu.
              </p>
            </div>
            <span className="px-3.5 py-1.5 rounded-full bg-[#C4F135]/15 border border-[#C4F135]/35 text-[#C4F135] font-mono tabular-nums text-xs font-bold">
              Skor {quizScore.correct}/{quizScore.total}
            </span>
          </div>

          {quizRound ? (
            <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-[#8E9690]">
                  Petunjuk Artis: <strong className="text-[#F4F7F4]">{quizRound.artist}</strong>
                </p>
                <button
                  type="button"
                  onClick={handlePlayQuizSnippet}
                  className="h-9 px-4 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{quizPreviewing ? 'Memutar 5 detik...' : 'Putar Cuplikan 5 Detik'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {quizRound.options.map((opt) => {
                  const picked = quizChoice === opt.trackId;
                  const isCorrect = opt.trackId === quizRound.correctTrackId;
                  let style = 'bg-[#0B0F0C] border-white/[0.08] text-[#F4F7F4] hover:border-[#C4F135]/40';
                  if (quizChoice) {
                    if (isCorrect) style = 'bg-[#C4F135]/15 border-[#C4F135] text-[#C4F135]';
                    else if (picked) style = 'bg-rose-500/20 border-rose-400 text-rose-200';
                  }
                  return (
                    <button
                      key={opt.trackId}
                      type="button"
                      onClick={() => handleSelectQuizOption(opt.trackId)}
                      className={`p-3.5 rounded-xl border text-left text-xs font-semibold transition-colors cursor-pointer ${style}`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {quizChoice && (
                <div className="flex items-center justify-between pt-2 border-t border-white/[0.08]">
                  <span className="text-xs text-[#F4F7F4]">
                    {quizChoice === quizRound.correctTrackId
                      ? 'Tepat sekali!'
                      : `Jawaban benar: ${quizRound.correctTitle}`}
                  </span>
                  <button
                    type="button"
                    onClick={handleNextQuiz}
                    className="h-9 px-4 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-extrabold cursor-pointer"
                  >
                    Ronde Berikutnya
                  </button>
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-[#8E9690]">Putar minimal 4 lagu untuk memulai ReFourX Quiz.</p>
          )}
        </div>
      )}

      {/* =====================================================================
          TAB 5: KALENDER MUSIK NYATA (DARI WRAPPED STORE)
         ===================================================================== */}
      {subTab === 'calendar' && (
        <div className="space-y-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#F4F7F4]">
              Kalender Musik — Lagu Utamamu Setiap Hari
            </h2>
            <p className="text-xs text-[#8E9690]">
              Dicatat otomatis dari riwayat putar nyatamu di perangkat ini.
            </p>
          </div>

          {calendarDays.length === 0 ? (
            <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-8 text-center space-y-1.5">
              <p className="text-sm font-semibold text-[#F4F7F4]">Belum ada catatan harian</p>
              <p className="text-xs text-[#8E9690]">
                Dengarkan lagu favoritmu hari ini agar muncul di grid Kalender Musik.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {calendarDays.map((day) => (
                <div
                  key={day.date}
                  className="rounded-2xl bg-[#121713] border border-white/[0.08] p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] font-bold tabular-nums text-[#F4F7F4]">
                      {day.date}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[#0F1410] border border-white/[0.08] font-mono tabular-nums text-[10px] text-[#C4F135]">
                      {day.plays}×
                    </span>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-[#F4F7F4] line-clamp-2">
                      {day.topTrackTitle}
                    </p>
                    <p className="text-[11px] text-[#8E9690] truncate mt-0.5">
                      {day.topArtist}
                    </p>
                  </div>
                  <span className="inline-block px-2 py-0.5 rounded-full bg-[#0F1410] border border-white/[0.08] font-mono text-[10px] text-[#8E9690]">
                    {day.mood}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
        </div>

        {/* RIGHT SIDEBAR RAIL (4 cols on xl+): Song Clip Stories + Blend Taste Match + Mini Quiz & Calendar */}
        <aside className="xl:col-span-4 space-y-5 min-w-0">
          {/* SONG CLIP STORIES */}
          <section
            aria-label="ReFourX Stories"
            className="rounded-2xl bg-[#111512] border border-white/[0.08] p-4 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#C4F135]" />
                <h2 className="font-mono text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#C8D0CA]">
                  Song Clip Stories
                </h2>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-[#171C18] border border-white/[0.08] text-[10.5px] font-mono tabular-nums text-[#8E9690]">
                {stories.length} aktif 24j
              </span>
            </div>

            <div className="flex items-start gap-3 overflow-x-auto no-scrollbar pb-1 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  onOpenStoryComposer?.(player.currentTrack ?? recentTracks[0] ?? null);
                }}
                className="flex flex-col items-center gap-1.5 shrink-0 w-[72px] group cursor-pointer"
              >
                <div className="relative w-[60px] h-[60px] rounded-full p-[2px] border-2 border-dashed border-[#C4F135]/70 group-hover:border-[#C4F135] transition-colors">
                  <div className="w-full h-full rounded-full bg-[#162013] overflow-hidden flex items-center justify-center">
                    {userProfile?.avatarUrl ? (
                      <img
                        src={userProfile.avatarUrl}
                        alt={userProfile.name || 'Profilmu'}
                        className="w-full h-full object-cover object-top opacity-80"
                      />
                    ) : (
                      <Music2 className="w-5 h-5 text-[#C4F135]" />
                    )}
                  </div>
                  <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#C4F135] text-[#0B0F0C] border-2 border-[#111512] flex items-center justify-center">
                    <Plus className="w-3 h-3 stroke-[3]" />
                  </span>
                </div>
                <span className="text-[11px] font-bold text-[#C4F135] truncate w-full text-center">
                  + Story
                </span>
              </button>

              {stories.map((story, idx) => (
                <button
                  key={story.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    onOpenStoryViewer?.(idx);
                  }}
                  className="flex flex-col items-center gap-1.5 shrink-0 w-[72px] group cursor-pointer"
                >
                  <div className="relative w-[60px] h-[60px] rounded-full p-[2px] border-2 border-[#C4F135] group-hover:border-[#D4FA5E] transition-colors">
                    <div className="w-full h-full rounded-full bg-[#0B0F0C] overflow-hidden flex items-center justify-center">
                      {story.backgroundImageUrl || story.track.artworkUrl ? (
                        <img
                          src={story.backgroundImageUrl || story.track.artworkUrl || undefined}
                          alt={story.track.title}
                          className="w-full h-full object-cover object-top"
                        />
                      ) : (
                        <Music2 className="w-5 h-5 text-[#8E9690]" />
                      )}
                    </div>
                    <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#0B0F0C] border border-[#C4F135] text-[#C4F135] flex items-center justify-center">
                      <Play className="w-2.5 h-2.5 fill-current ml-0.5" />
                    </span>
                  </div>
                  <span className="text-[11px] font-semibold text-[#F4F7F4] truncate w-full text-center leading-tight">
                    {story.authorName}
                  </span>
                  <span className="text-[9.5px] text-[#8E9690] truncate w-full text-center -mt-1">
                    {story.track.title}
                  </span>
                </button>
              ))}
            </div>
          </section>

          {/* REFOURX BLEND · TASTE MATCH + COMPACT CONNECT */}
          <KlyxBlendAndConnectPanel
            compactRail
            listenerName={userProfile?.name || 'Pendengar ReFourX'}
            peerName={profiles[0]?.display_name || 'Teman Mutual'}
            recentTracks={recentTracks}
            currentTrack={player.currentTrack}
            isPlaying={player.isPlaying}
            onPlayTrack={onPlayTrack}
            onRemotePlaybackAction={(action) => {
              if (action === 'play' || action === 'pause') void player.togglePlayPause();
              else if (action === 'next') player.nextTrack();
              else if (action === 'prev') player.prevTrack();
            }}
          />

          {/* MINI QUIZ LEADERBOARD & KALENDER MUSIK QUICK WIDGETS */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(5);
                setSubTab('quiz');
              }}
              className="rounded-2xl bg-[#111512] hover:bg-[#171C18] border border-white/[0.08] p-4 text-left space-y-2.5 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#F4F7F4]">
                <Gamepad2 className="w-3.5 h-3.5 text-[#C4F135] shrink-0" />
                <span className="truncate">ReFourX Quiz</span>
              </div>
              <p className="font-mono text-[10px] text-[#8E9690] uppercase tracking-wider">
                Skor Sesi
              </p>
              <div className="space-y-1.5 text-[11px] font-mono tabular-nums">
                <div className="flex items-center justify-between text-[#F4F7F4]">
                  <span className="text-[#8E9690]">1 Benar</span>
                  <span className="font-bold text-[#C4F135]">
                    {quizScore.correct}/{Math.max(quizScore.total, 1)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[#F4F7F4]">
                  <span className="text-[#8E9690]">2 Katalog</span>
                  <span className="font-bold">{quizPool.length} lagu</span>
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic(5);
                setSubTab('calendar');
              }}
              className="rounded-2xl bg-[#111512] hover:bg-[#171C18] border border-white/[0.08] p-4 text-left space-y-2.5 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#F4F7F4]">
                <Calendar className="w-3.5 h-3.5 text-[#C4F135] shrink-0" />
                <span className="truncate">Kalender Musik</span>
              </div>
              <div className="space-y-2">
                {calendarDays.length > 0 ? (
                  calendarDays.slice(0, 2).map((day) => (
                    <div key={`mini-cal-${day.date}`} className="min-w-0">
                      <p className="text-[11px] font-semibold text-[#F4F7F4] truncate">
                        • {day.topTrackTitle}
                      </p>
                      <p className="text-[10px] font-mono text-[#8E9690] truncate pl-2">
                        {day.date} · {day.plays}×
                      </p>
                    </div>
                  ))
                ) : (
                  <div className="space-y-1.5">
                    <div>
                      <p className="text-[11px] font-semibold text-[#F4F7F4] truncate">
                        • Riwayat Harian
                      </p>
                      <p className="text-[10px] text-[#8E9690] pl-2 truncate">
                        Putar lagu hari ini
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold text-[#F4F7F4] truncate">
                        • Rekap Otomatis
                      </p>
                      <p className="text-[10px] text-[#8E9690] pl-2 truncate">
                        100% lokal di perangkat
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </button>
          </div>
        </aside>
      </div>
    </section>
  );
};
