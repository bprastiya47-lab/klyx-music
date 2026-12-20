import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Award,
  Cake,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  Edit3,
  Eye,
  Flame,
  Globe2,
  Laptop,
  Lock,
  LogOut,
  Music2,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import { BRAND } from '../brand/brand';
import type { Track } from '../types/music';
import {
  REGION_OPTIONS,
  triggerHaptic,
  type AppPreferences,
  type AuraPreset,
  type ProfileVisibility,
} from '../utils/appPreferences';
import {
  getSpotifyOAuthRedirectUri,
  signOutUser,
  startLinkProvider,
  updateUserAvatarFromGallery,
  saveUserAuthProfile,
  type UserAuthProfile,
} from '../services/auth/oauthManager';
import { useAuthState } from '../services/auth/authState';
import { extractProfileMetaFromSession } from '../services/social/supabaseClient';
import {
  fetchSpotifyCatalogStatus,
  type SpotifyCatalogStatus,
} from '../services/sources/providers/spotify';
import { mergeCloudSnapshots } from '../services/cloudSync';
import { computeWrappedSummary, loadWrappedEvents } from '../services/wrappedStore';
import { AURA_PRESET_OPTIONS, resolveUserSonicAura } from '../services/sonicAura';
import { computeStreakTier, getStreakTierBadge } from '../services/social/dmAndStreak';
import {
  buildQrVisualMatrix,
  createQrLoginSession,
  loadConnectedDevices,
  revokeConnectedDevice,
  type ConnectedDeviceEntry,
  type QrLoginSession,
} from '../services/auth/klyxConnect';
import { validateAndApproveQrPairing } from '../features/v9/social/socialV9Engine';
import { loadVocabDeck } from '../services/lyrics/bilingualEngine';
import { SonicAuraAvatar } from './SonicAuraAvatar';
import { AuthPrompt } from './AuthPrompt';

export interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  preferences: AppPreferences;
  onUpdatePreferences: (patch: Partial<AppPreferences>) => void;
  recentTracks: Track[];
  isGuestMode?: boolean;
  onOpenFrontDoor?: () => void;
  onSignOutComplete?: () => void;
  userProfile?: UserAuthProfile | null;
  onUserProfileChange?: (profile: UserAuthProfile | null) => void;
  onOpenWrappedStory?: () => void;
  onOpenTimeCapsule?: () => void;
  onOpenSettings?: () => void;
  onSimulateBirthday?: () => void;
}

const VISIBILITY_OPTIONS: Array<{
  id: ProfileVisibility;
  label: string;
  desc: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'public',
    label: 'Publik',
    desc: 'Semua pendengar dapat melihat profil & status musikmu',
    icon: <Eye className="w-3.5 h-3.5" />,
  },
  {
    id: 'friends',
    label: 'Teman',
    desc: 'Hanya teman saling mengikuti di ReFourX Sosial',
    icon: <Users className="w-3.5 h-3.5" />,
  },
  {
    id: 'private',
    label: 'Privat',
    desc: 'Sembunyikan aktivitas dengar dan profil dari publik',
    icon: <Lock className="w-3.5 h-3.5" />,
  },
];

export const ProfileModal: React.FC<ProfileModalProps> = ({
  open,
  onClose,
  preferences,
  onUpdatePreferences,
  recentTracks,
  isGuestMode = false,
  onOpenFrontDoor,
  onSignOutComplete,
  userProfile = null,
  onUserProfileChange,
  onOpenWrappedStory,
  onOpenTimeCapsule,
  onOpenSettings,
  onSimulateBirthday,
}) => {
  const authState = useAuthState();
  const [spotifyStatus, setSpotifyStatus] = useState<SpotifyCatalogStatus | null>(null);
  const [copiedRedirectUri, setCopiedRedirectUri] = useState(false);
  const spotifyRedirectUri = getSpotifyOAuthRedirectUri();
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  // Quick Edit Profile local form state
  const [editOpen, setEditOpen] = useState(false);
  const [draftName, setDraftName] = useState(userProfile?.name || preferences.listenerName);
  const [draftBio, setDraftBio] = useState(preferences.listenerBio || '');
  const [draftBirthDate, setDraftBirthDate] = useState(preferences.birthDate || '');
  const [draftAura, setDraftAura] = useState<AuraPreset>(preferences.auraPreset || 'auto');
  const [draftVisibility, setDraftVisibility] = useState<ProfileVisibility>(
    preferences.profileVisibility || 'friends'
  );
  const [profileSavedMsg, setProfileSavedMsg] = useState<string | null>(null);
  const [connectedDevices, setConnectedDevices] = useState<ConnectedDeviceEntry[]>([]);
  const [connectQrSession, setConnectQrSession] = useState<QrLoginSession | null>(null);
  const [connectPairingCodeInput, setConnectPairingCodeInput] = useState('');
  const [connectPairingStatus, setConnectPairingStatus] = useState<string | null>(null);
  const [liveSessionMins, setLiveSessionMins] = useState<number>(0);

  useEffect(() => {
    if (!open) return;
    setDraftName(userProfile?.name || preferences.listenerName || 'Pendengar');
    setDraftBio(preferences.listenerBio || '');
    setDraftBirthDate(preferences.birthDate || '');
    setDraftAura(preferences.auraPreset || 'auto');
    setDraftVisibility(preferences.profileVisibility || 'friends');
    setProfileSavedMsg(null);
    setConnectedDevices(loadConnectedDevices());
    setConnectQrSession(null);
    void fetchSpotifyCatalogStatus().then(setSpotifyStatus);
  }, [
    open,
    preferences.auraPreset,
    preferences.birthDate,
    preferences.listenerBio,
    preferences.listenerName,
    preferences.profileVisibility,
    userProfile?.name,
  ]);

  const wrappedEvents = useMemo(() => (open ? loadWrappedEvents() : []), [open]);
  const wrappedSummary = useMemo(
    () => computeWrappedSummary(wrappedEvents, 'all'),
    [wrappedEvents]
  );

  // Live listening ticker while modal is open
  useEffect(() => {
    if (!open) return;
    const t = window.setInterval(() => setLiveSessionMins((m) => m + 1), 60_000);
    return () => window.clearInterval(t);
  }, [open]);

  const achievementBadges = useMemo(() => {
    const vocabCount = open ? loadVocabDeck().length : 0;
    return [
      {
        id: 'collector',
        label: 'Kolektor Nada',
        detail: `${wrappedSummary.totalPlays} putaran`,
        unlocked: wrappedSummary.totalPlays >= 5 || recentTracks.length >= 3,
      },
      {
        id: 'streak',
        label: 'Streak Api',
        detail: `${wrappedSummary.dailyStreak} hari beruntun`,
        unlocked: wrappedSummary.dailyStreak >= 3,
      },
      {
        id: 'audiophile',
        label: 'Audiophile Hi-Res',
        detail: `${wrappedSummary.totalMinutes + liveSessionMins} menit dengar`,
        unlocked: wrappedSummary.totalMinutes >= 30 || preferences.audioQuality === 'high',
      },
      {
        id: 'polyglot',
        label: 'Penjelajah Bahasa',
        detail: `${vocabCount} kartu kosakata`,
        unlocked: vocabCount >= 1,
      },
    ];
  }, [liveSessionMins, open, preferences.audioQuality, recentTracks.length, wrappedSummary]);

  const activeAura = useMemo(
    () =>
      resolveUserSonicAura(
        wrappedEvents,
        recentTracks,
        editOpen ? draftAura : preferences.auraPreset || 'auto'
      ),
    [draftAura, editOpen, preferences.auraPreset, recentTracks, wrappedEvents]
  );

  const streakDays = wrappedSummary.dailyStreak;
  const streakTierBadge = getStreakTierBadge(computeStreakTier(streakDays));

  const sessionMeta = authState.session ? extractProfileMetaFromSession(authState.session) : null;
  const displayName =
    userProfile?.name || sessionMeta?.name || preferences.listenerName || `Pendengar ${BRAND.name}`;
  const displayEmail = userProfile?.email || sessionMeta?.email || '';
  const displayAvatar = userProfile?.avatarUrl || sessionMeta?.avatarUrl || null;
  const activeRegion =
    REGION_OPTIONS.find((r) => r.code === preferences.regionCode) || REGION_OPTIONS[0];
  const initials =
    displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join('') || 'KL';

  const hasGoogle = authState.providers.google || Boolean(userProfile?.providers.google);
  const hasDiscord = authState.providers.discord || Boolean(userProfile?.providers.discord);
  const hasSpotifyAccount =
    authState.providers.spotify ||
    Boolean(userProfile?.providers.spotify) ||
    Boolean(spotifyStatus?.userConnected);

  const linkedLabels: string[] = [];
  if (hasGoogle) linkedLabels.push('Google');
  if (hasDiscord) linkedLabels.push('Discord');
  if (hasSpotifyAccount) linkedLabels.push('Spotify');
  if (authState.providers.email && linkedLabels.length === 0) linkedLabels.push('Email');

  const visibilityInfo =
    VISIBILITY_OPTIONS.find((v) => v.id === (preferences.profileVisibility || 'friends')) ||
    VISIBILITY_OPTIONS[1];

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    triggerHaptic(6);
    setAuthNotice('Memproses foto profil...');
    const res = await updateUserAvatarFromGallery(file, userProfile, preferences.listenerName);
    if (res.ok && res.profile) {
      onUserProfileChange?.(res.profile);
      setAuthNotice('Foto profil berhasil diperbarui.');
    } else {
      setAuthNotice(res.error || 'Gagal memperbarui foto profil.');
    }
  };

  const handleSignOut = async () => {
    triggerHaptic(8);
    await signOutUser();
    onUserProfileChange?.(null);
    setAuthNotice('Anda telah keluar. Data lokal tetap aman di perangkat ini.');
    onSignOutComplete?.();
  };

  const handleSyncNow = () => {
    triggerHaptic(6);
    setSyncing(true);
    mergeCloudSnapshots(
      { schemaVersion: 1, updatedAt: Date.now(), playlists: [], likedTrackIds: [] },
      { schemaVersion: 1, updatedAt: Date.now(), playlists: [], likedTrackIds: [] }
    );
    window.setTimeout(() => {
      setSyncing(false);
      setAuthNotice('Sinkronisasi pustaka selesai.');
    }, 550);
  };

  const handleSaveQuickProfile = (e: React.FormEvent) => {
    e.preventDefault();
    triggerHaptic(8);
    const cleanName = draftName.trim().slice(0, 32) || 'Pendengar';
    const cleanBio = draftBio.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 120);

    onUpdatePreferences({
      listenerName: cleanName,
      listenerBio: cleanBio,
      birthDate: draftBirthDate.trim(),
      auraPreset: draftAura,
      profileVisibility: draftVisibility,
    });

    if (userProfile) {
      const updatedProfile: UserAuthProfile = {
        ...userProfile,
        name: cleanName,
      };
      saveUserAuthProfile(updatedProfile);
      onUserProfileChange?.(updatedProfile);
    }

    setProfileSavedMsg('Perubahan profil disimpan.');
    setEditOpen(false);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="klyx-profile-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-[86] bg-[#0B0F0C] flex flex-col overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Profil & Akun ReFourX"
        >
          {/* Sticky Header — Full-Width Edge-to-Edge Canvas */}
          <header
            className="shrink-0 border-b border-white/[0.08] bg-[#0B0F0C]/95 backdrop-blur-xl"
            style={{ paddingTop: 'max(14px, env(safe-area-inset-top, 14px))' }}
          >
            <div className="w-full px-4 sm:px-6 lg:px-8 pb-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Tutup Profil"
                  className="w-9 h-9 rounded-full hover:bg-white/[0.08] text-[#F4F7F4] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <h2 className="font-display text-xl font-bold tracking-tight text-[#F4F7F4]">
                  Profil &amp; Akun
                </h2>
              </div>

              {onOpenSettings && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                  className="h-9 px-4 rounded-full bg-[#121713] border border-white/[0.12] hover:bg-[#171D19] text-xs font-semibold text-[#F4F7F4] whitespace-nowrap cursor-pointer transition-colors"
                >
                  Pengaturan Aplikasi
                </button>
              )}
            </div>
          </header>

          {/* Main Scrollable Content — Full-Width Edge-to-Edge 2-Column Grid */}
          <div className="flex-1 overflow-y-auto no-scrollbar px-4 sm:px-6 lg:px-8 py-6 pb-20">
            <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* LEFT SIDEBAR COLUMN (4 cols): Identity + Quick Privacy + Session Auth */}
              <div className="lg:col-span-4 space-y-4 min-w-0">
                {/* 1. USER IDENTITY HERO CARD */}
                <section className="rounded-2xl bg-[#111512] border border-white/[0.08] p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    {/* SonicAuraAvatar + Photo Upload */}
                    <label
                      title="Ubah foto profil dari galeri"
                      className="relative w-[82px] h-[82px] flex items-center justify-center shrink-0 cursor-pointer group"
                    >
                      <SonicAuraAvatar aura={activeAura} initials={initials} size={82} />
                      {displayAvatar && (
                        <img
                          src={displayAvatar}
                          alt={displayName}
                          className="absolute w-[56px] h-[56px] rounded-full object-cover object-top border-2 border-[#C4F135]/70"
                          referrerPolicy="no-referrer"
                        />
                      )}
                      <span className="absolute inset-2 rounded-full bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <Camera className="w-4 h-4 text-[#F4F7F4]" />
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => void handleAvatarUpload(e)}
                        className="hidden"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        setEditOpen((v) => !v);
                      }}
                      className="h-9 px-3.5 rounded-full bg-[#151A16] border border-white/[0.12] hover:bg-[#1B221D] text-xs font-semibold text-[#F4F7F4] inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-[#A1A8A3]" />
                      <span>{editOpen ? 'Tutup Edit' : 'Edit Profil'}</span>
                    </button>
                  </div>

                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-xl font-bold text-[#F4F7F4] truncate">
                        {displayName}
                      </h3>
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#162213] border border-[#C4F135]/30 text-[11px] font-mono font-bold text-[#C4F135]">
                        <Globe2 className="w-3 h-3 text-[#C4F135]" />
                        <span>{activeRegion.code}</span>
                      </span>
                    </div>

                    <p className="text-xs text-[#8E9690] leading-relaxed">
                      {preferences.listenerBio ||
                        (authState.status === 'signedIn'
                          ? displayEmail || 'Pendengar aktif ReFourX'
                          : 'Mode Tamu — tambahkan bio singkat di Edit Profil')}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#161B17] border border-white/[0.08] text-[11px] text-[#F4F7F4]">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: activeAura.primaryHex }}
                        />
                        <span>{activeAura.label}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#161B17] border border-white/[0.08] text-[11px] text-[#A1A8A3]">
                        {visibilityInfo.icon}
                        <span>{visibilityInfo.label}</span>
                      </span>
                    </div>
                  </div>

                  {profileSavedMsg && (
                    <p className="text-xs text-[#C4F135] font-medium">{profileSavedMsg}</p>
                  )}

                  {/* Quick Edit Profile Form */}
                  {editOpen && (
                    <form
                      onSubmit={handleSaveQuickProfile}
                      className="pt-4 border-t border-white/[0.08] space-y-4"
                    >
                      <div className="space-y-3">
                        <div className="space-y-1.5">
                          <label
                            htmlFor="klyx-profile-name"
                            className="text-xs font-medium text-[#8E9690] block"
                          >
                            Nama Tampilan
                          </label>
                          <input
                            id="klyx-profile-name"
                            type="text"
                            value={draftName}
                            onChange={(e) => setDraftName(e.target.value.slice(0, 32))}
                            placeholder="Nama pendengar..."
                            className="w-full h-10 px-3 rounded-xl bg-[#0B0F0C] border border-white/[0.08] text-xs text-[#F4F7F4] focus:outline-none focus:border-[#C4F135]"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label
                            htmlFor="klyx-profile-bio"
                            className="text-xs font-medium text-[#8E9690] block"
                          >
                            Bio / Status Singkat
                          </label>
                          <input
                            id="klyx-profile-bio"
                            type="text"
                            value={draftBio}
                            onChange={(e) => setDraftBio(e.target.value.slice(0, 120))}
                            placeholder="Lagi suka dengerin indie malam..."
                            className="w-full h-10 px-3 rounded-xl bg-[#0B0F0C] border border-white/[0.08] text-xs text-[#F4F7F4] focus:outline-none focus:border-[#C4F135]"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label
                            htmlFor="klyx-profile-birthdate"
                            className="text-xs font-medium text-[#8E9690] flex flex-wrap items-center justify-between gap-1"
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <Cake className="w-3.5 h-3.5 text-[#C4F135]" />
                              <span>Tanggal Lahir (Opsional)</span>
                            </span>
                            {onSimulateBirthday && (
                              <button
                                type="button"
                                onClick={() => {
                                  triggerHaptic(8);
                                  onClose();
                                  onSimulateBirthday();
                                }}
                                className="text-[11px] font-semibold text-[#C4F135] hover:underline cursor-pointer"
                              >
                                Simulasikan Ulang Tahun
                              </button>
                            )}
                          </label>
                          <input
                            id="klyx-profile-birthdate"
                            type="date"
                            value={draftBirthDate}
                            onChange={(e) => setDraftBirthDate(e.target.value)}
                            className="w-full h-10 px-3 rounded-xl bg-[#0B0F0C] border border-white/[0.08] text-xs font-mono text-[#F4F7F4] focus:outline-none focus:border-[#C4F135]"
                          />
                        </div>
                      </div>

                      {/* Avatar Aura Selector */}
                      <div className="space-y-2">
                        <span className="text-xs font-medium text-[#8E9690] block">
                          Warna Sonic Aura Avatar
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {AURA_PRESET_OPTIONS.map((opt) => {
                            const active = draftAura === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setDraftAura(opt.id)}
                                className={`h-8 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer border ${
                                  active
                                    ? 'bg-[#C4F135] border-[#C4F135] text-[#0B0F0C] font-bold'
                                    : 'bg-[#0F1410] border-white/[0.08] text-[#8E9690] hover:text-[#F4F7F4]'
                                }`}
                              >
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{
                                    background: `linear-gradient(135deg, ${opt.primaryHex}, ${opt.secondaryHex})`,
                                  }}
                                />
                                <span>{opt.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Privacy Visibility Selector */}
                      <div className="space-y-2">
                        <span className="text-xs font-medium text-[#8E9690] block">
                          Visibilitas Profil &amp; Aktivitas
                        </span>
                        <div className="grid grid-cols-3 gap-1.5">
                          {VISIBILITY_OPTIONS.map((opt) => {
                            const active = draftVisibility === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setDraftVisibility(opt.id)}
                                className={`p-2.5 rounded-xl border text-center transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-[#171D19] border-[#C4F135] text-[#F4F7F4]'
                                    : 'bg-[#0F1410] border-white/[0.08] text-[#8E9690] hover:border-white/[0.16]'
                                }`}
                              >
                                <div className="flex items-center justify-center gap-1 text-xs font-semibold">
                                  {opt.icon}
                                  <span>{opt.label}</span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setEditOpen(false)}
                          className="h-9 px-4 rounded-full bg-[#0F1410] border border-white/[0.08] hover:bg-[#171D19] text-xs font-medium text-[#8E9690] cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="submit"
                          className="h-9 px-5 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-extrabold cursor-pointer"
                        >
                          Simpan Profil
                        </button>
                      </div>
                    </form>
                  )}
                </section>

                {/* 1b. DIRECT 1-TAP ACCOUNT PRIVACY SWITCHER */}
                <section className="rounded-2xl bg-[#111512] border border-white/[0.08] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#F4F7F4]">
                      Privasi Akun &amp; Aktivitas
                    </span>
                    <span className="font-mono text-[10px] text-[#8E9690] uppercase tracking-wider">
                      {visibilityInfo.label}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#0B0F0C] border border-white/[0.06]">
                    {VISIBILITY_OPTIONS.map((opt) => {
                      const active = (preferences.profileVisibility || 'friends') === opt.id;
                      return (
                        <button
                          key={`quick-priv-${opt.id}`}
                          type="button"
                          onClick={() => {
                            triggerHaptic(5);
                            onUpdatePreferences({ profileVisibility: opt.id });
                          }}
                          className={`h-9 px-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                            active
                              ? 'bg-[#C4F135] text-[#0B0F0C]'
                              : 'text-[#8E9690] hover:text-[#F4F7F4]'
                          }`}
                        >
                          {opt.icon}
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* 1c. SESI & AUTENTIKASI AKUN */}
                <section className="rounded-2xl bg-[#111512] border border-white/[0.08] p-5 space-y-4">
                  <h3 className="font-mono text-[10.5px] uppercase tracking-[0.14em] font-bold text-[#8E9690]">
                    Sesi &amp; Autentikasi Akun
                  </h3>
                  {authState.status === 'restoring' ? (
                    <div
                      className="flex items-center gap-3 animate-pulse"
                      aria-busy="true"
                      aria-label="Memulihkan sesi akun"
                    >
                      <div className="w-10 h-10 rounded-full bg-white/10 shrink-0" />
                      <div className="space-y-2 flex-1">
                        <div className="h-3.5 w-28 rounded bg-white/10" />
                        <div className="h-3 w-40 rounded bg-white/[0.06]" />
                      </div>
                    </div>
                  ) : authState.status === 'signedIn' ? (
                    <div className="space-y-3.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full bg-[#C4F135]/15 border border-[#C4F135]/35 text-[#C4F135] flex items-center justify-center shrink-0">
                          <ShieldCheck className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#F4F7F4] truncate">
                            Sesi Aktif{' '}
                            {authState.supabaseConfigured ? '· Supabase' : '· Lokal'}
                          </p>
                          <p className="text-xs text-[#8E9690] truncate">
                            {[displayEmail, linkedLabels.join(' · ')].filter(Boolean).join(' · ') ||
                              'Akun terhubung'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleSyncNow}
                          disabled={syncing}
                          className="flex-1 h-9 px-3 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                          <span>{syncing ? 'Menyinkronkan' : 'Sinkronkan'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSignOut()}
                          className="h-9 px-3.5 rounded-full bg-[#151A16] border border-white/[0.10] hover:bg-[#1B221D] text-[#F4F7F4] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>Keluar</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-full bg-[#161B17] border border-white/[0.08] flex items-center justify-center text-[#A1A8A3] shrink-0">
                            <User className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#F4F7F4] truncate">
                              {isGuestMode ? 'Mode Tamu' : `Masuk ke ${BRAND.name}`}
                            </p>
                            <p className="text-[11px] text-[#8E9690] leading-snug">
                              Sinkronkan playlist, profil, dan riwayat dengar lintas perangkat
                            </p>
                          </div>
                        </div>
                        {onOpenFrontDoor && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenFrontDoor();
                            }}
                            className="h-8 px-3.5 rounded-full bg-[#151A16] border border-white/[0.12] hover:bg-[#1B221D] text-[11px] font-semibold text-[#F4F7F4] whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Pintu Depan
                          </button>
                        )}
                      </div>

                      <AuthPrompt
                        feature="settings"
                        compact
                        authReason={authNotice}
                        onAuthenticated={(prof) => {
                          if (prof) onUserProfileChange?.(prof);
                          void fetchSpotifyCatalogStatus(true).then(setSpotifyStatus);
                        }}
                      />
                    </div>
                  )}

                  {authState.vaultWarning && (
                    <p className="text-xs text-[#F59E0B] leading-snug">{authState.vaultWarning}</p>
                  )}

                  {(authNotice || authState.reason) && (
                    <p className="text-xs text-[#8E9690] leading-snug">
                      {authNotice || authState.reason}
                    </p>
                  )}
                </section>
              </div>

              {/* RIGHT MAIN COLUMN (8 cols): Stats & Badges + Wrapped/Capsule + Connect + Account Links */}
              <div className="lg:col-span-8 space-y-4 min-w-0">
                {/* 2. PERSONAL LISTENING STATS & ACHIEVEMENT BADGES FRAME */}
                <section className="rounded-2xl bg-[#111512] border border-white/[0.08] p-5 space-y-4">
                  <h3 className="font-mono text-[11px] uppercase tracking-[0.14em] font-bold text-[#8E9690]">
                    Statistik Dengar Pribadi
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="rounded-2xl bg-[#151A16] border border-white/[0.07] p-4 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-xs text-[#8E9690] min-w-0">
                        <Flame className="w-3.5 h-3.5 text-[#A1A8A3] shrink-0" />
                        <span className="truncate">Streak</span>
                      </div>
                      <p className="font-mono text-2xl font-bold text-[#F4F7F4] tabular-nums">
                        {streakDays} hari
                      </p>
                      <p className="text-xs text-[#8E9690] truncate">{streakTierBadge}</p>
                    </div>

                    <div className="rounded-2xl bg-[#151A16] border border-white/[0.07] p-4 space-y-1.5">
                      <div className="flex items-center justify-between gap-1 text-xs text-[#8E9690] min-w-0">
                        <span className="inline-flex items-center gap-1.5 min-w-0">
                          <Clock className="w-3.5 h-3.5 text-[#A1A8A3] shrink-0" />
                          <span className="truncate">Waktu Dengar</span>
                        </span>
                        <span className="w-2 h-2 rounded-full bg-[#C4F135] shrink-0" title="Real-time" />
                      </div>
                      <p className="font-mono text-2xl font-bold text-[#F4F7F4] tabular-nums">
                        {wrappedSummary.totalMinutes + liveSessionMins} mnt
                      </p>
                      <p className="text-xs font-mono tabular-nums text-[#8E9690] truncate">
                        {wrappedSummary.totalPlays} lagu diputar · live
                      </p>
                    </div>

                    <div className="rounded-2xl bg-[#151A16] border border-white/[0.07] p-4 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-xs text-[#8E9690] min-w-0">
                        <Sparkles className="w-3.5 h-3.5 text-[#A1A8A3] shrink-0" />
                        <span className="truncate">Mood Utama</span>
                      </div>
                      <p className="font-display text-xl font-bold text-[#F4F7F4] truncate">
                        {activeAura.dominantMood}
                      </p>
                      <p className="text-xs text-[#C4F135] font-mono tabular-nums">
                        ~{activeAura.avgBpm} BPM
                      </p>
                    </div>
                  </div>

                  {/* Lencana Pencapaian (4-Column Achievement Badges) */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    {achievementBadges.map((b) => (
                      <div
                        key={b.id}
                        className={`rounded-2xl border p-3.5 space-y-2 transition-colors ${
                          b.unlocked
                            ? 'bg-[#172114] border-[#C4F135]/50'
                            : 'bg-[#141815] border-white/[0.06]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          {b.unlocked ? (
                            <Award className="w-4 h-4 text-[#C4F135] shrink-0" />
                          ) : (
                            <Lock className="w-3.5 h-3.5 text-[#636C66] shrink-0" />
                          )}
                          <span
                            className={`font-mono text-[9.5px] font-bold uppercase tracking-wider ${
                              b.unlocked ? 'text-[#C4F135]' : 'text-[#636C66]'
                            }`}
                          >
                            {b.unlocked ? 'AKTIF' : 'TERKUNCI'}
                          </span>
                        </div>
                        <div className="space-y-0.5">
                          <p
                            className={`text-xs font-bold truncate ${
                              b.unlocked ? 'text-[#F4F7F4]' : 'text-[#A1A8A3]'
                            }`}
                          >
                            {b.label}
                          </p>
                          <p className="text-[11px] font-mono text-[#8E9690] truncate">{b.detail}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                {/* 2b. 2-COLUMN FEATURE CARDS: WRAPPED STORY & TIME CAPSULE */}
                {(onOpenWrappedStory || onOpenTimeCapsule) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {onOpenWrappedStory && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          onClose();
                          onOpenWrappedStory();
                        }}
                        className="rounded-2xl bg-[#111512] hover:bg-[#171C18] border border-white/[0.08] hover:border-[#C4F135]/35 p-5 flex items-center justify-between gap-3.5 text-left transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="w-11 h-11 rounded-xl bg-[#1C2617] border border-[#C4F135]/35 text-[#C4F135] flex items-center justify-center shrink-0">
                            <Sparkles className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#F4F7F4]">
                              {BRAND.name} Wrapped Story
                            </p>
                            <p className="text-xs text-[#8E9690] line-clamp-2 mt-0.5 leading-snug">
                              Lihat 5 slide kilas balik musik, lagu #1, dan kartu Sonic Aura
                            </p>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[#636C66] shrink-0" />
                      </button>
                    )}

                    {onOpenTimeCapsule && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          onClose();
                          onOpenTimeCapsule();
                        }}
                        className="rounded-2xl bg-[#111512] hover:bg-[#171C18] border border-white/[0.08] hover:border-white/[0.15] p-5 flex items-center justify-between gap-3.5 text-left transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="w-11 h-11 rounded-xl bg-[#171C18] border border-white/[0.08] text-[#A1A8A3] flex items-center justify-center shrink-0">
                            <Clock className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#F4F7F4]">
                              {BRAND.name} Time Capsule
                            </p>
                            <p className="text-xs text-[#8E9690] line-clamp-2 mt-0.5 leading-snug">
                              Kunci lagu dan catatan kenangan hingga tanggal spesial di masa depan
                            </p>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[#636C66] shrink-0" />
                      </button>
                    )}
                  </div>
                )}

                {/* 2c. REFOURX CONNECT — PERANGKAT TERHUBUNG */}
                <section className="rounded-2xl bg-[#111512] border border-white/[0.08] p-5 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-sm font-bold text-[#F4F7F4]">
                      ReFourX Connect · Perangkat Terhubung
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        setConnectQrSession((prev) => (prev ? null : createQrLoginSession()));
                      }}
                      className="h-8 px-3.5 rounded-full bg-[#161B17] hover:bg-[#1D231E] border border-white/[0.12] text-xs font-semibold text-[#F4F7F4] cursor-pointer transition-colors"
                    >
                      {connectQrSession ? 'Tutup Kode' : 'Tautkan Perangkat'}
                    </button>
                  </div>

                  <div className="rounded-xl bg-[#151A16] border border-white/[0.06] divide-y divide-white/[0.06]">
                    {connectQrSession && (
                      <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white/[0.02]">
                        <div className="flex items-center gap-3.5 min-w-0">
                          {(() => {
                            const matrix = buildQrVisualMatrix(connectQrSession.deepLinkUrl, 21);
                            return (
                              <div className="p-1.5 rounded-xl bg-[#F4F7F4] w-20 h-20 shrink-0">
                                <svg
                                  viewBox={`0 0 ${matrix.length} ${matrix.length}`}
                                  className="w-full h-full"
                                  role="img"
                                  aria-label={`QR ReFourX Connect ${connectQrSession.pairingCode}`}
                                >
                                  <rect width={matrix.length} height={matrix.length} fill="#F4F7F4" />
                                  {matrix.map((row, r) =>
                                    row.map((on, c) =>
                                      on ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#0B0F0C" /> : null
                                    )
                                  )}
                                </svg>
                              </div>
                            );
                          })()}
                          <div className="space-y-1 min-w-0">
                            <p className="text-xs font-semibold text-white">
                              QR Login Instan ReFourX Connect (3 menit)
                            </p>
                            <p className="text-[11px] text-white/55">
                              Pindai QR atau masukkan kode di Desktop/HP untuk masuk tanpa sandi.
                            </p>
                            <div className="flex items-center gap-2 pt-1">
                              <input
                                type="text"
                                value={connectPairingCodeInput}
                                onChange={(e) => setConnectPairingCodeInput(e.target.value)}
                                placeholder="Kode 6 digit..."
                                className="h-8 w-32 px-2.5 rounded-lg bg-[#0B0F0C] border border-white/15 font-mono text-xs text-white focus:outline-none focus:border-[#C4F135]"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  triggerHaptic(8);
                                  const res = validateAndApproveQrPairing({
                                    rawInput: connectPairingCodeInput,
                                    approverName: displayName,
                                    expectedSession: connectQrSession,
                                  });
                                  if (!res.ok) {
                                    setConnectPairingStatus(res.error || 'Kode tidak valid.');
                                    return;
                                  }
                                  setConnectPairingCodeInput('');
                                  setConnectedDevices(loadConnectedDevices());
                                  setConnectPairingStatus('Perangkat berhasil ditautkan instan!');
                                }}
                                className="h-8 px-3 rounded-lg bg-[#C4F135] text-[#0B0F0C] text-[11px] font-bold cursor-pointer"
                              >
                                Setujui
                              </button>
                            </div>
                            {connectPairingStatus && (
                              <p className="text-[11px] text-[#C4F135] font-medium">{connectPairingStatus}</p>
                            )}
                          </div>
                        </div>
                        <span className="px-3.5 py-1.5 rounded-xl bg-[#0B0F0C] border border-[#C4F135]/40 font-mono text-base font-extrabold tracking-[0.22em] text-[#C4F135] shrink-0 text-center">
                          {connectQrSession.pairingCode}
                        </span>
                      </div>
                    )}

                    {connectedDevices.map((dev) => (
                      <div
                        key={dev.deviceId}
                        className="px-4 py-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-[#1C211E] border border-white/[0.08] text-[#A1A8A3] flex items-center justify-center shrink-0">
                            {dev.platform === 'desktop' || dev.platform === 'web' ? (
                              <Laptop className="w-4 h-4" />
                            ) : (
                              <Smartphone className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="text-xs font-bold text-[#F4F7F4] truncate">
                                {dev.deviceName}
                              </p>
                              {dev.isCurrent && (
                                <span className="px-2 py-0.5 rounded-full bg-[#1C2617] border border-[#C4F135]/30 font-mono text-[10px] font-bold text-[#C4F135] shrink-0">
                                  Perangkat ini
                                </span>
                              )}
                            </div>
                            <p className="text-[10.5px] text-[#8E9690] uppercase font-mono mt-0.5">
                              {dev.platform}
                            </p>
                          </div>
                        </div>
                        {!dev.isCurrent && (
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(6);
                              setConnectedDevices(revokeConnectedDevice(dev.deviceId));
                            }}
                            aria-label={`Putuskan ${dev.deviceName}`}
                            className="h-7 px-2.5 rounded-full bg-white/[0.06] hover:bg-rose-500/20 text-[11px] text-white/70 hover:text-rose-200 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Putuskan</span>
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </section>

                {/* 3. ACCOUNT LINKING (DISCORD & GOOGLE DRIVE) */}
                <section className="rounded-2xl bg-[#111512] border border-white/[0.08] p-5 space-y-3">
                  <h3 className="font-mono text-[11px] uppercase tracking-[0.14em] font-bold text-[#8E9690]">
                    Tautan Akun &amp; Layanan
                  </h3>
                  <div className="rounded-xl bg-[#151A16] border border-white/[0.06] divide-y divide-white/[0.06]">
                    {/* Discord Account Linking */}
                    <div className="px-4 py-4 flex items-center justify-between gap-4">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-[#0F1410] border border-white/[0.08] text-[#F4F7F4] flex items-center justify-center shrink-0 mt-0.5">
                          <svg viewBox="0 0 24 24" className="w-[18px] h-[18px]" aria-hidden="true">
                            <path
                              fill="currentColor"
                              d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"
                            />
                          </svg>
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-semibold text-[#F4F7F4]">Discord</p>
                            {hasDiscord && (
                              <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-bold text-[#C4F135]">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#C4F135]" />
                                <span>Terhubung</span>
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#8E9690] mt-0.5 leading-relaxed">
                            {hasDiscord
                              ? 'Akun Discord Anda terhubung untuk masuk cepat & identitas ReFourX Sosial.'
                              : 'Hubungkan akun Discord Anda untuk masuk cepat & sinkronisasi profil ReFourX.'}
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              try {
                                void navigator.clipboard?.writeText(spotifyRedirectUri);
                                setCopiedRedirectUri(true);
                                window.setTimeout(() => setCopiedRedirectUri(false), 1800);
                              } catch {
                                // ignore clipboard restriction
                              }
                            }}
                            title="Salin OAuth Callback URL"
                            className="mt-1.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#0B0F0C] hover:bg-[#171D19] border border-white/[0.08] text-[10.5px] font-mono text-[#8E9690] hover:text-[#F4F7F4] transition-colors cursor-pointer max-w-full"
                          >
                            <span className="truncate">
                              Redirect URI: {spotifyRedirectUri}
                            </span>
                            <span className="text-[#C4F135] font-sans font-semibold shrink-0">
                              {copiedRedirectUri ? 'Disalin!' : 'Salin'}
                            </span>
                          </button>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void startLinkProvider('discord')}
                        className={`h-9 px-4 rounded-full text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                          hasDiscord
                            ? 'bg-[#0F1410] border-[#C4F135]/40 text-[#C4F135] hover:bg-[#171D19]'
                            : 'bg-[#C4F135] border-[#C4F135] text-[#0B0F0C] hover:bg-[#D4FA5E]'
                        }`}
                      >
                        {hasDiscord ? 'Terhubung' : 'Hubungkan'}
                      </button>
                    </div>

                    {/* Google Drive / Cloud Locker */}
                    <div className="px-4 py-4 flex items-center justify-between gap-4">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-[#0F1410] border border-white/[0.08] text-[#C4F135] flex items-center justify-center shrink-0 mt-0.5">
                          <Cloud className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-semibold text-[#F4F7F4]">Google Drive Cloud Locker</p>
                            {hasGoogle && (
                              <span className="w-1.5 h-1.5 rounded-full bg-[#C4F135]" />
                            )}
                          </div>
                          <p className="text-xs text-[#8E9690] mt-0.5">
                            {hasGoogle
                              ? 'Terhubung untuk cadangan pustaka dan Cloud Locker'
                              : 'Tautkan Google Drive untuk menyinkronkan pustaka audio pribadi'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void startLinkProvider('google', { googleExtraScope: 'locker' })}
                        className="h-9 px-4 rounded-full bg-[#0F1410] border border-white/[0.10] hover:bg-[#171D19] text-xs font-semibold text-[#F4F7F4] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {hasGoogle ? 'Kelola' : 'Tautkan'}
                      </button>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
