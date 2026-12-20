import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Laptop,
  Pause,
  Play,
  QrCode,
  RefreshCw,
  SkipForward,
  Smartphone,
  Sparkles,
  Trash2,
  Wifi,
} from 'lucide-react';
import { BUILTIN_STUDIO_TRACKS } from '../../../audio/builtinCatalog';
import {
  loadConnectedDevices,
  revokeConnectedDevice,
  type ConnectedDeviceEntry,
  type QrLoginSession,
} from '../../../services/auth/klyxConnect';
import type { Track } from '../../../types/music';
import { triggerHaptic } from '../../../utils/appPreferences';
import {
  buildKlyxBlendPlaylist,
  buildQrVisualMatrix,
  createKlyxConnectBridge,
  createQrLoginSession,
  type KlyxConnectBridge,
  type KlyxConnectRemoteCommand,
} from './socialV9Engine';

interface KlyxBlendAndConnectPanelProps {
  listenerName: string;
  peerName?: string;
  recentTracks: Track[];
  peerTracks?: Track[];
  currentTrack?: Track | null;
  isPlaying?: boolean;
  onPlayTrack: (track: Track) => void;
  onRemotePlaybackAction?: (action: KlyxConnectRemoteCommand['action']) => void;
  showBlend?: boolean;
  showConnect?: boolean;
}

/**
 * Editorial Obsidian Panel for:
 * 1) KLYX Blend (Taste Match % + interleaved playlist from two listeners)
 * 2) KLYX Connect QR Instant Desktop Login & Cross-Device Remote Control
 */
export const KlyxBlendAndConnectPanel: React.FC<KlyxBlendAndConnectPanelProps> = ({
  listenerName,
  peerName = 'Teman Mutual',
  recentTracks,
  peerTracks,
  currentTrack = null,
  isPlaying = false,
  onPlayTrack,
  onRemotePlaybackAction,
  showBlend = true,
  showConnect = true,
}) => {
  const [qrSession, setQrSession] = useState<QrLoginSession>(() => createQrLoginSession());
  const [secondsLeft, setSecondsLeft] = useState(180);
  const [pairingInput, setPairingInput] = useState('');
  const [connectStatus, setConnectStatus] = useState<string | null>(null);
  const [devices, setDevices] = useState<ConnectedDeviceEntry[]>(() => loadConnectedDevices());
  const [lastRemoteCmd, setLastRemoteCmd] = useState<string | null>(null);
  const bridgeRef = useRef<KlyxConnectBridge | null>(null);

  // KLYX Blend computation
  const blend = useMemo(() => {
    const mine = recentTracks.length > 0 ? recentTracks : BUILTIN_STUDIO_TRACKS.slice(0, 6);
    const friend =
      peerTracks && peerTracks.length > 0
        ? peerTracks
        : BUILTIN_STUDIO_TRACKS.slice(3, 10);
    return buildKlyxBlendPlaylist({
      userAName: listenerName || 'Kamu',
      userBName: peerName,
      userATracks: mine,
      userBTracks: friend,
      maxTracks: 12,
    });
  }, [listenerName, peerName, peerTracks, recentTracks]);

  // On-device 21x21 QR matrix (zero external CDN calls)
  const qrMatrix = useMemo(
    () => buildQrVisualMatrix(qrSession.deepLinkUrl, 21),
    [qrSession.deepLinkUrl]
  );

  // Live QR countdown
  useEffect(() => {
    if (!showConnect) return;
    const tick = () => {
      const rem = Math.max(0, Math.ceil((qrSession.expiresAtMs - Date.now()) / 1000));
      setSecondsLeft(rem);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [qrSession.expiresAtMs, showConnect]);

  // Hybrid Supabase Realtime + BroadcastChannel Connect Bridge
  useEffect(() => {
    if (!showConnect) return;
    const bridge = createKlyxConnectBridge({
      channelKey: listenerName || 'klyx-guest',
      onRemoteCommand: (cmd) => {
        setLastRemoteCmd(`${cmd.senderDeviceName} · ${cmd.action.toUpperCase()}`);
        onRemotePlaybackAction?.(cmd.action);
      },
      onQrApproved: (approval) => {
        setDevices(loadConnectedDevices());
        setConnectStatus(
          `Terhubung instan dengan ${approval.approvedByDeviceName} (${approval.approvedByUserName}).`
        );
      },
    });
    bridgeRef.current = bridge;
    return () => {
      bridge.close();
      bridgeRef.current = null;
    };
  }, [listenerName, onRemotePlaybackAction, showConnect]);

  const handleApprovePairing = (e: React.FormEvent) => {
    e.preventDefault();
    triggerHaptic(8);
    if (!bridgeRef.current) return;
    const res = bridgeRef.current.approveQrSession(pairingInput, listenerName, qrSession);
    if (!res.ok) {
      setConnectStatus(res.error || 'Kode tidak valid.');
      return;
    }
    setPairingInput('');
    setDevices(loadConnectedDevices());
  };

  const handleRemoteAction = (action: KlyxConnectRemoteCommand['action']) => {
    triggerHaptic(6);
    bridgeRef.current?.sendRemoteCommand(action, {
      trackId: currentTrack?.id ?? null,
      trackTitle: currentTrack?.title,
    });
    onRemotePlaybackAction?.(action);
    setLastRemoteCmd(`Terkirim: ${action.toUpperCase()}`);
  };

  const formatTimer = (sec: number) =>
    `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

  return (
    <div className="space-y-6">
      {/* KLYX BLEND — EDITORIAL TASTE MATCH */}
      {showBlend && (
        <section
          aria-label="ReFourX Blend"
          className="rounded-2xl bg-[#121713] border border-white/[0.08] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-4">
            <div className="space-y-1 min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#C4F135]">
                ReFourX BLEND · TASTE MATCH
              </p>
              <h3 className="font-display text-xl font-bold tracking-tight text-[#F4F7F4] truncate">
                {blend.blendTitle}
              </h3>
              <p className="text-xs text-[#8E9690]">{blend.blendSubtitle}</p>
            </div>

            <div className="text-right shrink-0">
              <p className="font-display text-4xl font-black tracking-tighter tabular-nums text-[#C4F135] leading-none">
                {blend.tasteMatchPct}%
              </p>
              <p className="font-mono text-[10px] uppercase tracking-wider text-[#8E9690] mt-1">
                {blend.compatibilityLabel}
              </p>
            </div>
          </div>

          <div className="h-1.5 w-full rounded-full bg-[#0B0F0C] overflow-hidden border border-white/[0.06]">
            <div
              className="h-full rounded-full bg-[#C4F135]"
              style={{ width: `${Math.min(100, Math.max(8, blend.tasteMatchPct))}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-white/70 space-y-0.5">
              {blend.sharedArtists.length > 0 && (
                <p>
                  <span className="text-white/45 font-mono uppercase text-[10px] mr-2">
                    Artis Selaras
                  </span>
                  <span className="text-[#F4F7F4] font-semibold">
                    {blend.sharedArtists.slice(0, 3).join(' · ')}
                  </span>
                </p>
              )}
              {blend.sharedGenres.length > 0 && (
                <p>
                  <span className="text-white/45 font-mono uppercase text-[10px] mr-2">
                    Warna Suara
                  </span>
                  <span className="text-white/80">{blend.sharedGenres.join(' · ')}</span>
                </p>
              )}
            </div>

            {blend.tracks[0] && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  onPlayTrack(blend.tracks[0]);
                }}
                className="min-h-[44px] px-5 rounded-full bg-[#C4F135] hover:bg-[#D2FA52] text-[#0B0F0C] text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Putar Blend ({blend.tracks.length} Lagu)</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* KLYX CONNECT QR INSTANT LOGIN & CROSS-DEVICE REMOTE CONTROL */}
      {showConnect && (
        <section
          aria-label="ReFourX Connect QR & Remote"
          className="rounded-2xl bg-[#121713] border border-white/[0.08] p-5 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3.5">
            <div className="space-y-0.5">
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#C4F135] inline-flex items-center gap-1.5">
                <QrCode className="w-3.5 h-3.5" />
                <span>ReFourX CONNECT · QR LOGIN &amp; REMOTE</span>
              </p>
              <h3 className="font-display text-lg font-bold text-[#F4F7F4]">
                Masuk Instan Desktop &amp; Kendali Lintas Perangkat
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                setQrSession(createQrLoginSession());
                setConnectStatus(null);
              }}
              className="min-h-[40px] px-3.5 rounded-full border border-white/15 hover:bg-white/[0.08] text-xs font-semibold text-[#F4F7F4] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>QR Baru ({formatTimer(secondsLeft)})</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[156px_1fr] gap-5 items-center">
            {/* On-device 21x21 Vector QR Matrix */}
            <div className="mx-auto sm:mx-0 p-2.5 rounded-2xl bg-[#F4F7F4] w-[148px] h-[148px] flex items-center justify-center">
              <svg
                viewBox={`0 0 ${qrMatrix.length} ${qrMatrix.length}`}
                className="w-full h-full"
                role="img"
                aria-label={`QR ReFourX Connect kode ${qrSession.pairingCode}`}
              >
                <rect width={qrMatrix.length} height={qrMatrix.length} fill="#F4F7F4" />
                {qrMatrix.map((row, r) =>
                  row.map((on, c) =>
                    on ? (
                      <rect
                        key={`${r}-${c}`}
                        x={c}
                        y={r}
                        width={1}
                        height={1}
                        fill="#0B0F0C"
                      />
                    ) : null
                  )
                )}
              </svg>
            </div>

            <div className="space-y-3 min-w-0">
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-wider text-white/50">
                    Kode Pairing 3 Menit
                  </p>
                  <p className="font-mono text-2xl font-black tracking-[0.22em] text-[#C4F135] tabular-nums">
                    {qrSession.pairingCode}
                  </p>
                </div>
                <span className="text-[11px] font-mono text-white/55 inline-flex items-center gap-1">
                  <Wifi className="w-3.5 h-3.5 text-[#C4F135]" />
                  <span>{bridgeRef.current?.mode === 'supabase+local' ? 'Realtime Cloud' : 'Sinkron Lokal'}</span>
                </span>
              </div>

              {/* Mobile Scan / Manual Pairing Code Approval */}
              <form onSubmit={handleApprovePairing} className="flex gap-2">
                <input
                  type="text"
                  value={pairingInput}
                  onChange={(e) => setPairingInput(e.target.value)}
                  placeholder="Masukkan kode 6 digit atau tautan QR..."
                  className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl bg-[#0B0F0C] border border-white/12 text-xs font-mono text-[#F4F7F4] focus:outline-none focus:border-[#C4F135]"
                />
                <button
                  type="submit"
                  className="min-h-[44px] px-4 rounded-xl bg-[#C4F135] hover:bg-[#D2FA52] text-[#0B0F0C] text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Tautkan</span>
                </button>
              </form>

              {connectStatus && (
                <p className="text-xs text-[#C4F135] font-medium">{connectStatus}</p>
              )}

              {/* Cross-Device Remote Playback Bar */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleRemoteAction(isPlaying ? 'pause' : 'play')}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#0B0F0C] border border-white/12 hover:border-[#C4F135]/50 text-xs font-semibold text-[#F4F7F4] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5 text-[#C4F135]" /> : <Play className="w-3.5 h-3.5 text-[#C4F135]" />}
                  <span>{isPlaying ? 'Jeda Perangkat' : 'Putar Perangkat'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoteAction('next')}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#0B0F0C] border border-white/12 hover:border-[#C4F135]/50 text-xs font-semibold text-[#F4F7F4] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <SkipForward className="w-3.5 h-3.5 text-[#C4F135]" />
                  <span>Lagu Berikutnya</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoteAction('handoff')}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#0B0F0C] border border-white/12 hover:border-[#C4F135]/50 text-xs font-semibold text-[#F4F7F4] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#C4F135]" />
                  <span>Handoff Audio</span>
                </button>
                {lastRemoteCmd && (
                  <span className="font-mono text-[10px] text-white/50 ml-auto">
                    {lastRemoteCmd}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Connected Devices Hairline List */}
          <div className="divide-y divide-white/[0.07] border-t border-white/[0.08] pt-2">
            {devices.map((dev) => (
              <div
                key={dev.deviceId}
                className="py-2.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {dev.platform === 'desktop' || dev.platform === 'web' ? (
                    <Laptop className="w-4 h-4 text-white/70 shrink-0" />
                  ) : (
                    <Smartphone className="w-4 h-4 text-white/70 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#F4F7F4] truncate">
                      {dev.deviceName}
                      {dev.isCurrent && (
                        <span className="ml-1.5 font-mono text-[10px] text-[#C4F135]">
                          · AKTIF
                        </span>
                      )}
                    </p>
                    <p className="font-mono text-[10px] uppercase text-white/45">{dev.platform}</p>
                  </div>
                </div>
                {!dev.isCurrent && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      setDevices(revokeConnectedDevice(dev.deviceId));
                    }}
                    className="min-h-[36px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-rose-500/20 text-[11px] text-white/70 hover:text-rose-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Putuskan</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
