import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUp,
  Check,
  Copy,
  Crown,
  Headphones,
  ListMusic,
  MessageCircle,
  Mic,
  MicOff,
  Pause,
  Play,
  Plus,
  Radio,
  Send,
  Share2,
  SkipForward,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import type { AudioPlayerController } from '../hooks/useAudioPlayer';
import { formatRichPresenceLabel } from '../services/social/dmAndStreak';
import { generateLingkarRoomCode } from '../services/lingkarProtocol';
import {
  addCollaborativeQueueItem,
  computeAutoDuckedVolume,
  computeSyncedPositionSec,
  createLingkarRoomClient,
  EXPANDED_LINGKAR_REACTIONS,
  removeCollaborativeQueueItem,
  toggleVoteSkip,
  upvoteQueueItem,
  type LingkarChatMessage,
  type LingkarFloatingReaction,
  type LingkarMemberPresence,
  type LingkarQueueItem,
  type LingkarRoomClient,
  type LingkarVoteSkipState,
} from '../services/social/lingkarRealtime';
import { createLingkarRoomDb } from '../services/social/supabaseClient';
import type { Track } from '../types/music';
import { triggerHaptic } from '../utils/appPreferences';

interface LingkarRoomViewProps {
  selfUserId: string;
  selfUsername: string;
  selfDisplayName: string;
  selfAvatarUrl: string | null;
  player: AudioPlayerController;
  recentTracks: Track[];
  initialRoomCode?: string | null;
  onInviteFromDm?: (roomCode: string, roomTitle: string) => void;
}

const FLOAT_EMOJIS = EXPANDED_LINGKAR_REACTIONS;

export const LingkarRoomView: React.FC<LingkarRoomViewProps> = ({
  selfUserId,
  selfUsername,
  selfDisplayName,
  selfAvatarUrl,
  player,
  recentTracks,
  initialRoomCode = null,
  onInviteFromDm,
}) => {
  const [roomCode, setRoomCode] = useState<string | null>(initialRoomCode);
  const [roomTitle, setRoomTitle] = useState('Sesi Dengar Bareng');
  const [visibility, setVisibility] = useState<'public' | 'mutual' | 'invite'>('mutual');
  const [joinInput, setJoinInput] = useState('');
  const [isHost, setIsHost] = useState(!initialRoomCode);
  const [connStatus, setConnStatus] = useState<'connecting' | 'connected' | 'offline'>('offline');

  const [members, setMembers] = useState<LingkarMemberPresence[]>([]);
  const [sharedQueue, setSharedQueue] = useState<LingkarQueueItem[]>([]);
  const [voteSkipState, setVoteSkipState] = useState<LingkarVoteSkipState | null>(null);
  const [chatMessages, setChatMessages] = useState<LingkarChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState('');
  const [chatError, setChatError] = useState<string | null>(null);
  const [floatingReactions, setFloatingReactions] = useState<LingkarFloatingReaction[]>([]);
  const [copiedCode, setCopiedCode] = useState(false);

  // Voice Chat (WebRTC Mic / Push-to-Talk + Auto-Ducking 35%)
  const [micActive, setMicActive] = useState(false);
  const [pushToTalkMode, setPushToTalkMode] = useState(true);
  const [micError, setMicError] = useState<string | null>(null);
  const baseVolumeRef = useRef<number>(player.volume);
  const duckedRef = useRef<boolean>(false);
  const micStreamRef = useRef<MediaStream | null>(null);
  const clientRef = useRef<LingkarRoomClient | null>(null);

  useEffect(() => {
    if (!duckedRef.current) {
      baseVolumeRef.current = player.volume;
    }
  }, [player.volume]);

  // Connect to Supabase Realtime Broadcast + Presence when in a room
  useEffect(() => {
    if (!roomCode) return;

    const selfPresence: LingkarMemberPresence = {
      userId: selfUserId,
      username: selfUsername,
      displayName: selfDisplayName,
      avatarUrl: selfAvatarUrl,
      role: isHost ? 'host' : 'listener',
      speaking: micActive,
      listening: true,
      currentTrackTitle: player.currentTrack?.title,
      positionSec: Math.floor(player.currentTime || 0),
    };

    setMembers([selfPresence]);

    const client = createLingkarRoomClient({
      roomCode,
      self: selfPresence,
      onStatus: setConnStatus,
      onPresence: (list) => {
        const hasSelf = list.some((m) => m.userId === selfUserId);
        const merged = hasSelf ? list : [selfPresence, ...list];
        setMembers(merged);

        // Auto-ducking: smoothly lower music by 35% when any member is speaking
        const anyoneSpeaking = merged.some((m) => m.speaking);
        if (anyoneSpeaking && !duckedRef.current) {
          duckedRef.current = true;
          player.setVolume(computeAutoDuckedVolume(baseVolumeRef.current, true));
        } else if (!anyoneSpeaking && duckedRef.current) {
          duckedRef.current = false;
          player.setVolume(computeAutoDuckedVolume(baseVolumeRef.current, false));
        }
      },
      onPlaybackSync: (payload) => {
        if (payload.hostId === selfUserId) return;
        const clockOffsetMs = clientRef.current?.getClockOffsetMs?.() ?? 0;
        const targetPos = computeSyncedPositionSec(
          payload.positionSec,
          payload.sentAtMs,
          Date.now(),
          clockOffsetMs,
          payload.playing
        );
        const sameTrack = player.currentTrack?.id === payload.track.id;
        if (!sameTrack) {
          void player.playTrack({
            id: payload.track.id,
            videoId: payload.track.videoId,
            title: payload.track.title,
            artist: payload.track.artist,
            genre: 'Lingkar',
            duration: payload.track.duration,
            artworkUrl: payload.track.artworkUrl,
            streamUrl: null,
            source: payload.track.videoId ? 'youtube' : 'studio',
          });
        } else if (Math.abs(player.currentTime - targetPos) > 0.25) {
          player.seekTo(targetPos);
        }
        if (payload.playing !== player.isPlaying) {
          void player.togglePlayPause();
        }
      },
      onQueueSync: setSharedQueue,
      onVoteSkip: (nextSkip) => {
        setVoteSkipState(nextSkip);
        if (nextSkip.triggered && isHost) {
          player.nextTrack();
          setVoteSkipState(null);
        }
      },
      onChat: (msg) => {
        setChatMessages((prev) => [...prev.slice(-60), msg]);
      },
      onReaction: (rx) => {
        setFloatingReactions((prev) => [...prev.slice(-12), rx]);
        window.setTimeout(() => {
          setFloatingReactions((prev) => prev.filter((item) => item.id !== rx.id));
        }, 2200);
      },
    });

    clientRef.current = client;

    return () => {
      client.disconnect();
      clientRef.current = null;
      if (duckedRef.current) {
        duckedRef.current = false;
        player.setVolume(baseVolumeRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomCode, isHost, selfUserId]);

  // Host broadcasts playback state changes automatically
  useEffect(() => {
    if (!roomCode || !isHost || !clientRef.current || !player.currentTrack) return;
    clientRef.current.broadcastPlayback({
      track: {
        id: player.currentTrack.id,
        videoId: player.currentTrack.videoId,
        title: player.currentTrack.title,
        artist: player.currentTrack.artist,
        duration: player.duration || player.currentTrack.duration || 180,
        artworkUrl: player.currentTrack.artworkUrl,
      },
      positionSec: player.currentTime,
      playing: player.isPlaying,
      sentAtMs: Date.now(),
      hostId: selfUserId,
    });
  }, [isHost, player.currentTrack, player.isPlaying, roomCode, selfUserId]);

  // Clean up mic stream on unmount
  useEffect(() => {
    return () => {
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const toggleMic = async (forceState?: boolean) => {
    const nextState = typeof forceState === 'boolean' ? forceState : !micActive;
    setMicError(null);
    if (nextState) {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setMicError('Mikrofon tidak tersedia di perangkat ini.');
        return;
      }
      try {
        if (!micStreamRef.current) {
          micStreamRef.current = await navigator.mediaDevices.getUserMedia({ audio: true });
        }
        micStreamRef.current.getAudioTracks().forEach((t) => {
          t.enabled = true;
        });
        setMicActive(true);
        clientRef.current?.updatePresence({
          userId: selfUserId,
          username: selfUsername,
          displayName: selfDisplayName,
          avatarUrl: selfAvatarUrl,
          role: isHost ? 'host' : 'listener',
          speaking: true,
          listening: true,
        });
        if (!duckedRef.current) {
          duckedRef.current = true;
          player.setVolume(computeAutoDuckedVolume(baseVolumeRef.current, true));
        }
      } catch {
        setMicError('Izin mikrofon ditolak.');
      }
    } else {
      micStreamRef.current?.getAudioTracks().forEach((t) => {
        t.enabled = false;
      });
      setMicActive(false);
      clientRef.current?.updatePresence({
        userId: selfUserId,
        username: selfUsername,
        displayName: selfDisplayName,
        avatarUrl: selfAvatarUrl,
        role: isHost ? 'host' : 'listener',
        speaking: false,
        listening: true,
      });
      if (duckedRef.current) {
        duckedRef.current = false;
        player.setVolume(baseVolumeRef.current);
      }
    }
  };

  const handleCreateRoom = async () => {
    triggerHaptic(8);
    const code = generateLingkarRoomCode();
    setIsHost(true);
    setRoomCode(code);
    await createLingkarRoomDb({
      roomCode: code,
      hostId: selfUserId,
      title: roomTitle,
      visibility,
    });
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = joinInput.trim();
    if (clean.length < 16) return;
    triggerHaptic(8);
    setIsHost(false);
    setRoomCode(clean);
  };

  const handleAddTrackToRoomQueue = (track: Track) => {
    const next = addCollaborativeQueueItem(sharedQueue, track, selfDisplayName);
    setSharedQueue(next);
    clientRef.current?.broadcastQueue(next);
  };

  const handleUpvote = (itemId: string) => {
    triggerHaptic(5);
    const next = upvoteQueueItem(sharedQueue, itemId, selfUserId);
    setSharedQueue(next);
    clientRef.current?.broadcastQueue(next);
  };

  const handlePlayNextFromQueue = () => {
    if (sharedQueue.length === 0) return;
    const [top, ...rest] = sharedQueue;
    setSharedQueue(rest);
    clientRef.current?.broadcastQueue(rest);
    void player.playTrack({
      id: top.track.id,
      videoId: top.track.videoId,
      title: top.track.title,
      artist: top.track.artist,
      genre: 'Lingkar',
      duration: top.track.duration,
      artworkUrl: top.track.artworkUrl,
      streamUrl: null,
      source: top.track.videoId ? 'youtube' : 'studio',
    });
  };

  const handleSendRoomChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatDraft.trim() || !clientRef.current) return;
    const res = clientRef.current.sendChat(selfDisplayName, chatDraft);
    if (!res.ok) {
      setChatError(res.error || 'Pesan ditolak.');
      return;
    }
    setChatError(null);
    setChatDraft('');
  };

  // =========================================================================
  // LOBBY: CREATE OR JOIN DISCORD-STYLE STAGE ROOM
  // =========================================================================
  if (!roomCode) {
    return (
      <div className="max-w-2xl mx-auto space-y-5">
        <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#0F1410] border border-[#C4F135]/35 flex items-center justify-center text-[#C4F135]">
              <Radio className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-lg font-bold text-[#F4F7F4]">
                Buat Ruang Dengar Bersama
              </h3>
              <p className="text-xs text-[#8E9690]">
                Putar musik sinkron real-time lengkap dengan antrean bersama &amp; obrolan suara
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <input
              type="text"
              value={roomTitle}
              onChange={(e) => setRoomTitle(e.target.value)}
              maxLength={60}
              placeholder="Nama ruang (mis. Begadang Santai)..."
              className="w-full h-11 px-4 rounded-xl bg-[#0B0F0C] border border-white/[0.08] text-sm text-[#F4F7F4] focus:outline-none focus:border-[#C4F135]"
            />

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['public', 'Publik'],
                  ['mutual', 'Khusus Mutual'],
                  ['invite', 'Kode Undangan'],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setVisibility(v)}
                  className={`h-9 rounded-xl text-xs font-bold cursor-pointer transition-colors border ${
                    visibility === v
                      ? 'bg-[#C4F135] border-[#C4F135] text-[#0B0F0C]'
                      : 'bg-[#0F1410] border-white/[0.08] text-[#8E9690] hover:text-[#F4F7F4]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void handleCreateRoom()}
              className="w-full h-11 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Headphones className="w-4 h-4" />
              <span>Buka Ruang Lingkar Sekarang</span>
            </button>
          </div>
        </div>

        <form
          onSubmit={handleJoinRoom}
          className="rounded-2xl bg-[#121713] border border-white/[0.08] p-5 space-y-3"
        >
          <p className="text-xs font-bold text-[#F4F7F4]">Gabung dengan Kode Undangan</p>
          <div className="flex gap-2">
            <input
              type="text"
              value={joinInput}
              onChange={(e) => setJoinInput(e.target.value)}
              placeholder="Tempel kode ruang dari teman..."
              className="flex-1 h-10 px-4 rounded-full bg-[#0B0F0C] border border-white/[0.08] text-xs font-mono text-[#F4F7F4] focus:outline-none focus:border-[#C4F135]"
            />
            <button
              type="submit"
              className="h-10 px-5 rounded-full bg-[#0F1410] border border-white/[0.12] hover:bg-[#C4F135] hover:text-[#0B0F0C] hover:border-[#C4F135] text-xs font-bold text-[#F4F7F4] transition-colors cursor-pointer"
            >
              Gabung
            </button>
          </div>
        </form>
      </div>
    );
  }

  // =========================================================================
  // ACTIVE DISCORD-STYLE VOICE & STAGE ROOM
  // =========================================================================
  return (
    <div className="relative space-y-5">
      {/* Floating Emoji Reactions Layer */}
      <div className="pointer-events-none fixed inset-x-0 bottom-32 z-50 flex justify-center gap-3">
        <AnimatePresence>
          {floatingReactions.map((rx) => (
            <motion.div
              key={rx.id}
              initial={{ opacity: 0, y: 24, scale: 0.7 }}
              animate={{ opacity: 1, y: -64, scale: 1.2 }}
              exit={{ opacity: 0, y: -120, scale: 0.9 }}
              transition={{ duration: 1.6, ease: 'easeOut' }}
              className="px-3 py-1 rounded-full bg-[#0F1410]/90 border border-[#C4F135]/40 text-lg flex items-center gap-1.5"
            >
              <span>{rx.emoji}</span>
              <span className="text-[10px] font-semibold text-[#F4F7F4]">{rx.senderName}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Room Stage Header */}
      <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full ${
                connStatus === 'connected' ? 'bg-[#C4F135]' : 'bg-[#F59E0B]'
              }`}
            />
            <h3 className="font-display text-lg font-bold text-[#F4F7F4] truncate">{roomTitle}</h3>
            <span className="px-2.5 py-0.5 rounded-full bg-[#C4F135]/15 border border-[#C4F135]/35 font-mono text-[10.5px] font-bold tabular-nums text-[#C4F135] inline-flex items-center gap-1">
              <Users className="w-3 h-3" />
              {members.length} LIVE
            </span>
          </div>
          <p className="text-xs text-[#8E9690] truncate">
            {player.currentTrack
              ? `Sedang diputar: ${player.currentTrack.title} — ${player.currentTrack.artist}`
              : 'Pilih lagu untuk mulai mendengarkan bersama'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(roomCode).catch(() => {});
              setCopiedCode(true);
              window.setTimeout(() => setCopiedCode(false), 1800);
            }}
            className="h-9 px-3.5 rounded-full bg-[#0F1410] border border-white/[0.08] hover:bg-[#171D19] text-xs font-semibold text-[#F4F7F4] inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copiedCode ? <Check className="w-3.5 h-3.5 text-[#C4F135]" /> : <Copy className="w-3.5 h-3.5 text-[#8E9690]" />}
            <span>{copiedCode ? 'Kode Disalin' : 'Salin Kode'}</span>
          </button>

          {onInviteFromDm && (
            <button
              type="button"
              onClick={() => onInviteFromDm(roomCode, roomTitle)}
              className="h-9 px-3.5 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Undang dari DM</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              void toggleMic(false);
              setRoomCode(null);
            }}
            className="h-9 px-3.5 rounded-full bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-semibold text-rose-300 inline-flex items-center gap-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </div>

      {/* Discord-Style Voice & Listening Stage Avatar Grid + Rich Presence */}
      <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="font-mono text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#8E9690]">
              Voice &amp; Listening Stage
            </span>
            {player.currentTrack && (
              <p className="text-xs font-mono font-semibold text-[#C4F135] truncate mt-0.5">
                {formatRichPresenceLabel(
                  player.currentTrack.title,
                  player.currentTime,
                  player.isPlaying
                )}
              </p>
            )}
          </div>
          {duckedRef.current && (
            <span className="text-[11px] font-mono font-semibold text-[#C4F135] inline-flex items-center gap-1">
              <Volume2 className="w-3.5 h-3.5" />
              Volume musik diturunkan otomatis saat berbicara
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {members.map((m) => (
            <div
              key={m.userId}
              className={`rounded-2xl p-3.5 flex flex-col items-center text-center gap-2 border transition-colors ${
                m.speaking
                  ? 'bg-[#171D19] border-[#C4F135]'
                  : 'bg-[#0F1410] border-white/[0.08]'
              }`}
            >
              <div
                className={`relative w-14 h-14 rounded-full flex items-center justify-center font-display text-lg font-bold transition-colors ${
                  m.speaking
                    ? 'ring-2 ring-[#C4F135] bg-[#C4F135]/15 text-[#C4F135]'
                    : 'ring-1 ring-white/[0.12] bg-[#121713] text-[#F4F7F4]'
                }`}
              >
                {m.displayName.slice(0, 2).toUpperCase()}
                {m.role === 'host' && (
                  <span
                    title="Host / DJ"
                    className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-[#C4F135] text-[#0B0F0C] flex items-center justify-center"
                  >
                    <Crown className="w-3 h-3" />
                  </span>
                )}
              </div>
              <div className="min-w-0 w-full">
                <p className="text-xs font-bold text-[#F4F7F4] truncate">{m.displayName}</p>
                <p className="text-[10px] font-mono text-[#8E9690] truncate">
                  {m.role === 'host' ? 'Host · DJ' : m.speaking ? 'Sedang berbicara' : 'Mendengarkan'}
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* Stage Transport, Voice Mic / Push-to-Talk & Emoji Reactions */}
        <div className="pt-3 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {pushToTalkMode ? (
              <button
                type="button"
                onPointerDown={() => void toggleMic(true)}
                onPointerUp={() => void toggleMic(false)}
                onPointerLeave={() => {
                  if (micActive) void toggleMic(false);
                }}
                className={`h-10 px-4 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 select-none cursor-pointer transition-colors border ${
                  micActive
                    ? 'bg-[#C4F135] border-[#C4F135] text-[#0B0F0C]'
                    : 'bg-[#0F1410] border-white/[0.10] text-[#F4F7F4] hover:bg-[#171D19]'
                }`}
              >
                {micActive ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                <span>{micActive ? 'Berbicara...' : 'Tahan untuk Bicara'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void toggleMic()}
                className={`h-10 px-4 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors border ${
                  micActive
                    ? 'bg-[#C4F135] border-[#C4F135] text-[#0B0F0C]'
                    : 'bg-[#0F1410] border-white/[0.10] text-[#F4F7F4] hover:bg-[#171D19]'
                }`}
              >
                {micActive ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                <span>{micActive ? 'Mikrofon Aktif' : 'Buka Mikrofon'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setPushToTalkMode((v) => !v)}
              className="h-9 px-3 rounded-full bg-[#0F1410] border border-white/[0.08] text-[11px] text-[#8E9690] hover:text-[#F4F7F4] cursor-pointer"
            >
              {pushToTalkMode ? 'Mode: Tahan Bicara' : 'Mode: Bebas'}
            </button>

            {isHost && (
              <button
                type="button"
                onClick={() => void player.togglePlayPause()}
                className="h-10 w-10 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] flex items-center justify-center cursor-pointer"
                aria-label={player.isPlaying ? 'Jeda untuk semua' : 'Putar untuk semua'}
              >
                {player.isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                )}
              </button>
            )}
          </div>

          {/* Floating Reaction Triggers */}
          <div className="flex items-center gap-1.5">
            {FLOAT_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => {
                  triggerHaptic(5);
                  clientRef.current?.sendReaction(em, selfDisplayName);
                }}
                className="w-9 h-9 rounded-full bg-[#0F1410] border border-white/[0.08] hover:bg-[#171D19] text-base flex items-center justify-center active:scale-90 transition-transform cursor-pointer"
                aria-label={`Kirim reaksi ${em}`}
              >
                {em}
              </button>
            ))}
          </div>
        </div>
        {micError && <p className="text-xs text-rose-400">{micError}</p>}
      </div>

      {/* Bottom Grid: Shared Queue + Voting & Live Room Chat */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Shared Queue with Upvote */}
        <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#F4F7F4] inline-flex items-center gap-1.5">
              <ListMusic className="w-4 h-4 text-[#C4F135]" />
              Antrean Bersama ({sharedQueue.length})
            </span>
            <div className="flex items-center gap-1.5">
              {player.currentTrack && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    const nextSkip = toggleVoteSkip(
                      voteSkipState,
                      player.currentTrack!.id,
                      selfUserId,
                      Math.max(1, members.length)
                    );
                    setVoteSkipState(nextSkip);
                    clientRef.current?.broadcastVoteSkip(nextSkip);
                    if (nextSkip.triggered && isHost) {
                      player.nextTrack();
                      setVoteSkipState(null);
                    }
                  }}
                  className={`h-7 px-2.5 rounded-full font-mono text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors border ${
                    voteSkipState?.voterIds.includes(selfUserId)
                      ? 'bg-[#C4F135] border-[#C4F135] text-[#0B0F0C]'
                      : 'bg-[#0F1410] border-white/[0.08] text-[#8E9690] hover:text-[#F4F7F4]'
                  }`}
                >
                  <SkipForward className="w-3 h-3" />
                  <span>
                    Vote Skip ({voteSkipState?.trackId === player.currentTrack.id ? voteSkipState.voterIds.length : 0}/{Math.max(1, Math.ceil(Math.max(1, members.length) / 2))})
                  </span>
                </button>
              )}
              {isHost && sharedQueue.length > 0 && (
                <button
                  type="button"
                  onClick={handlePlayNextFromQueue}
                  className="h-7 px-3 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                >
                  <SkipForward className="w-3 h-3" />
                  <span>Putar Teratas</span>
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
            {sharedQueue.length === 0 ? (
              <p className="text-xs text-[#8E9690] py-4 text-center">
                Belum ada lagu di antrean ruang. Tambahkan dari riwayat di bawah.
              </p>
            ) : (
              sharedQueue.map((item) => {
                const voted = item.votes.includes(selfUserId);
                return (
                  <div
                    key={item.id}
                    className="rounded-xl bg-[#0B0F0C] border border-white/[0.08] px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#F4F7F4] truncate">
                        {item.track.title}
                      </p>
                      <p className="text-[10.5px] text-[#8E9690] truncate">
                        {item.track.artist} · oleh {item.addedBy}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleUpvote(item.id)}
                        className={`h-8 px-2.5 rounded-full font-mono text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer border ${
                          voted
                            ? 'bg-[#C4F135] border-[#C4F135] text-[#0B0F0C]'
                            : 'bg-[#121713] border-white/[0.08] text-[#8E9690] hover:text-[#F4F7F4]'
                        }`}
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                        <span>{item.votes.length}</span>
                      </button>
                      {(isHost || item.addedBy === selfDisplayName) && (
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic(5);
                            setSharedQueue((prev) => {
                              const next = removeCollaborativeQueueItem(prev, item.id);
                              clientRef.current?.broadcastQueue(next);
                              return next;
                            });
                          }}
                          aria-label={`Hapus ${item.track.title} dari antrean`}
                          className="w-7 h-7 rounded-full bg-[#121713] border border-white/[0.08] hover:bg-rose-500/20 text-[#8E9690] hover:text-rose-300 flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {recentTracks.length > 0 && (
            <div className="pt-2 border-t border-white/[0.08] space-y-1.5">
              <p className="text-[11px] text-[#8E9690]">Tambah cepat ke antrean:</p>
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {recentTracks.slice(0, 6).map((tr) => (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => handleAddTrackToRoomQueue(tr)}
                    className="shrink-0 h-8 px-3 rounded-full bg-[#0F1410] border border-white/[0.08] hover:border-[#C4F135]/40 text-[11px] text-[#F4F7F4] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3 text-[#C4F135]" />
                    <span className="max-w-[130px] truncate">{tr.title}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Live Room Chat */}
        <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-4 flex flex-col justify-between gap-3">
          <span className="text-xs font-bold text-[#F4F7F4] inline-flex items-center gap-1.5">
            <MessageCircle className="w-4 h-4 text-[#C4F135]" />
            Obrolan Ruang Langsung
          </span>

          <div className="space-y-2 max-h-48 overflow-y-auto pr-1 flex-1">
            {chatMessages.length === 0 ? (
              <p className="text-xs text-[#636C66] py-6 text-center">
                Sapa teman-teman di ruang ini atau kirim reaksi emoji!
              </p>
            ) : (
              chatMessages.map((msg) => (
                <div key={msg.id} className="text-xs leading-relaxed">
                  <span className="font-bold text-[#C4F135] mr-1.5">{msg.senderName}:</span>
                  <span className="text-[#F4F7F4]">{msg.text}</span>
                </div>
              ))
            )}
          </div>

          {chatError && <p className="text-[11px] text-rose-400">{chatError}</p>}

          <form onSubmit={handleSendRoomChat} className="flex gap-2">
            <input
              type="text"
              value={chatDraft}
              onChange={(e) => setChatDraft(e.target.value)}
              placeholder="Tulis pesan di ruang..."
              className="flex-1 h-9 px-3.5 rounded-full bg-[#0B0F0C] border border-white/[0.08] text-xs text-[#F4F7F4] focus:outline-none focus:border-[#C4F135]"
            />
            <button
              type="submit"
              aria-label="Kirim pesan ruang"
              className="h-9 px-3.5 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
