import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  EyeOff,
  Fingerprint,
  KeyRound,
  Lock,
  LockOpen,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import { deleteAccountAndCloudData } from '../../../services/auth/oauthManager';
import { exportBackupPlaylistsOpenFormat } from '../../../services/secureBackup';
import {
  isIncognitoListeningEnabled,
  setIncognitoListeningEnabled,
} from '../../../services/social/dmAndStreak';
import {
  applyImportedKlyxArchiveToStorage,
  clearPrivacyVault,
  collectLocalKlyxArchiveSnapshot,
  enrollVaultBiometricPasskey,
  exportEncryptedKlyxArchive,
  importEncryptedKlyxArchive,
  isBiometricUnlockSupported,
  isPrivacyVaultUnlocked,
  listActiveDeviceSessions,
  loadPrivacyVaultConfig,
  lockPrivacyVaultNow,
  registerOrHeartbeatDeviceSession,
  revokeAllOtherDeviceSessions,
  revokeDeviceSession,
  setPrivateChatVaultLock,
  setupPrivacyVaultPin,
  unlockPrivacyVaultWithBiometric,
  unlockPrivacyVaultWithPin,
  type ActiveDeviceSession,
} from './securityVaultAndBackup';
import { triggerHapticPattern } from './ergonomicsEngine';

interface SecurityAndBackupSectionProps {
  onArchiveRestored?: () => void;
}

/**
 * KLYX v9 Modular Settings Section (Features 5 & 6):
 * - PIN / Biometric Privacy Vault Lock (Chat & Private Playlists)
 * - Active Session & Device Manager
 * - Encrypted `.klyx` Single-File Full Backup & Restore
 */
export const SecurityAndBackupSection: React.FC<SecurityAndBackupSectionProps> = ({
  onArchiveRestored,
}) => {
  const [vaultCfg, setVaultCfg] = useState(() => loadPrivacyVaultConfig());
  const [unlocked, setUnlocked] = useState(() => isPrivacyVaultUnlocked());
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [vaultMsg, setVaultMsg] = useState<string | null>(null);

  const [sessions, setSessions] = useState<ActiveDeviceSession[]>(() =>
    registerOrHeartbeatDeviceSession()
  );

  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [incognitoEnabled, setIncognitoEnabled] = useState(() => isIncognitoListeningEnabled());
  const [confirmDeleteStep, setConfirmDeleteStep] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteMsg, setDeleteMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void isBiometricUnlockSupported().then(setBiometricAvailable);
    setSessions(registerOrHeartbeatDeviceSession());
  }, []);

  const refreshVaultState = () => {
    setVaultCfg(loadPrivacyVaultConfig());
    setUnlocked(isPrivacyVaultUnlocked());
  };

  const handleSetupOrUnlockPin = async () => {
    void triggerHapticPattern('light');
    try {
      if (!vaultCfg) {
        await setupPrivacyVaultPin(pinInput);
        setPinInput('');
        refreshVaultState();
        setVaultMsg('PIN Brankas berhasil diaktifkan untuk Chat & Playlist Privat.');
      } else if (!unlocked) {
        const ok = await unlockPrivacyVaultWithPin(pinInput);
        if (!ok) {
          void triggerHapticPattern('warning');
          setVaultMsg('PIN salah. Periksa kembali angka PIN Anda.');
          return;
        }
        setPinInput('');
        refreshVaultState();
        void triggerHapticPattern('success');
        setVaultMsg('Brankas terbuka.');
      }
    } catch (err) {
      setVaultMsg(err instanceof Error ? err.message : 'Gagal memproses PIN.');
    }
  };

  const handleBiometricAction = async () => {
    void triggerHapticPattern('medium');
    try {
      if (!vaultCfg) {
        setVaultMsg('Atur PIN 4–8 angka terlebih dahulu sebelum menautkan Biometrik.');
        return;
      }
      if (!vaultCfg.biometricEnabled) {
        const ok = await enrollVaultBiometricPasskey();
        refreshVaultState();
        setVaultMsg(
          ok
            ? 'Sidik jari / Face ID berhasil ditautkan ke Brankas ReFourX.'
            : 'Biometrik tidak diselesaikan pada perangkat ini.'
        );
      } else {
        const ok = await unlockPrivacyVaultWithBiometric();
        refreshVaultState();
        setVaultMsg(ok ? 'Brankas dibuka dengan Biometrik.' : 'Verifikasi Biometrik dibatalkan.');
      }
    } catch (err) {
      setVaultMsg(err instanceof Error ? err.message : 'Biometrik gagal dijalankan.');
    }
  };

  const handleExportKlyx = async () => {
    void triggerHapticPattern('medium');
    setBackupBusy(true);
    setBackupMsg(null);
    try {
      const snapshot = collectLocalKlyxArchiveSnapshot();
      const encrypted = await exportEncryptedKlyxArchive(snapshot, backupPassphrase);
      const blob = new Blob([encrypted], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateTag = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `klyx-backup-${dateTag}.klyx`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      void triggerHapticPattern('success');
      setBackupMsg('Berkas cadangan terenkripsi (.klyx) berhasil diunduh.');
    } catch (err) {
      void triggerHapticPattern('warning');
      setBackupMsg(err instanceof Error ? err.message : 'Gagal mengekspor berkas .klyx.');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleImportKlyxFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupBusy(true);
    setBackupMsg(null);
    try {
      const raw = await file.text();
      const restored = await importEncryptedKlyxArchive(raw, backupPassphrase);
      applyImportedKlyxArchiveToStorage(restored);
      void triggerHapticPattern('success');
      setBackupMsg(
        `Berhasil memulihkan ${restored.playlists.length} playlist, pengaturan EQ, lirik, & riwayat!`
      );
      onArchiveRestored?.();
    } catch (err) {
      void triggerHapticPattern('warning');
      setBackupMsg(err instanceof Error ? err.message : 'Gagal membuka berkas .klyx.');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleToggleIncognito = () => {
    void triggerHapticPattern('light');
    const next = setIncognitoListeningEnabled(!incognitoEnabled);
    setIncognitoEnabled(next);
  };

  const handleExportOpenFormat = (format: 'm3u8' | 'json' | 'csv') => {
    void triggerHapticPattern('light');
    const snapshot = collectLocalKlyxArchiveSnapshot();
    const tracks = snapshot.playlists.flatMap((pl) => {
      const playlistName = typeof pl.name === 'string' ? pl.name : 'Pustaka';
      const list = Array.isArray(pl.tracks) ? pl.tracks : [];
      return list.map((t: Record<string, unknown>, idx: number) => ({
        id: String(t.id || `${playlistName}-${idx}`),
        title: String(t.title || 'Tanpa Judul'),
        artist: String(t.artist || 'Unknown Artist'),
        album: typeof t.album === 'string' ? t.album : '',
        durationSec: Number(t.duration || 0),
        playlistName,
      }));
    });
    const content = exportBackupPlaylistsOpenFormat(tracks, format);
    const mime =
      format === 'json'
        ? 'application/json'
        : format === 'csv'
          ? 'text/csv;charset=utf-8'
          : 'application/vnd.apple.mpegurl';
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `refourx-playlists-${new Date().toISOString().slice(0, 10)}.${format}`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    setBackupMsg(`Playlist berhasil diekspor ke format terbuka (.${format}).`);
  };

  const handleConfirmDeleteAccount = async () => {
    void triggerHapticPattern('warning');
    setDeleteBusy(true);
    setDeleteMsg(null);
    try {
      const res = await deleteAccountAndCloudData();
      setDeleteMsg(res.message);
      setConfirmDeleteStep(false);
    } catch {
      setDeleteMsg('Gagal memproses penghapusan akun. Silakan coba lagi.');
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. PIN & Biometric Privacy Vault */}
      <div className="rounded-2xl bg-[var(--klyx-surface-card,#151B16)] border border-[var(--klyx-border-subtle,rgba(255,255,255,0.09))] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {vaultCfg && !unlocked ? (
              <Lock className="w-4 h-4 text-[var(--klyx-accent-primary,#C4F135)]" />
            ) : (
              <LockOpen className="w-4 h-4 text-[var(--klyx-accent-primary,#C4F135)]" />
            )}
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#F4F7F4]">
                Brankas PIN &amp; Biometrik
              </h4>
              <p className="text-[11px] text-white/55">
                Kunci Chat DM &amp; Playlist Privat di perangkat ini
              </p>
            </div>
          </div>
          {vaultCfg && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-white/[0.07] text-[#F4F7F4]">
              {unlocked ? 'TERBUKA' : 'TERKUNCI'}
            </span>
          )}
        </div>

        {(!vaultCfg || !unlocked) && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
              placeholder={vaultCfg ? 'Masukkan PIN Brankas' : 'Buat PIN baru (4–8 angka)'}
              aria-label="PIN Brankas Privasi"
              className="flex-1 min-w-[160px] h-9 px-3 rounded-xl bg-[#0B0F0C] border border-white/12 text-xs font-mono text-[#F4F7F4] placeholder:text-white/40 focus:outline-none focus:border-[var(--klyx-accent-primary,#C4F135)]"
            />
            <button
              type="button"
              onClick={() => void handleSetupOrUnlockPin()}
              className="h-9 px-3.5 rounded-xl bg-[var(--klyx-accent-primary,#C4F135)] text-[#0B0F0C] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{vaultCfg ? 'Buka PIN' : 'Aktifkan PIN'}</span>
            </button>
            {biometricAvailable && vaultCfg?.biometricEnabled && (
              <button
                type="button"
                onClick={() => void handleBiometricAction()}
                className="h-9 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/12 text-xs font-semibold text-[#F4F7F4] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Fingerprint className="w-3.5 h-3.5 text-[var(--klyx-accent-primary,#C4F135)]" />
                <span>Biometrik</span>
              </button>
            )}
          </div>
        )}

        {vaultCfg && unlocked && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                lockPrivacyVaultNow();
                refreshVaultState();
                setVaultMsg('Brankas dikunci sekarang.');
              }}
              className="h-8 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 text-xs font-semibold text-[#F4F7F4] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Kunci Sekarang</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const next = setPrivateChatVaultLock(!vaultCfg.lockPrivateChats);
                setVaultCfg(next);
              }}
              className={`h-8 px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                vaultCfg.lockPrivateChats
                  ? 'bg-[var(--klyx-accent-primary,#C4F135)]/15 border-[var(--klyx-accent-primary,#C4F135)]/40 text-[var(--klyx-accent-primary,#C4F135)]'
                  : 'bg-white/[0.05] border-white/10 text-white/70'
              }`}
            >
              Chat Privat: {vaultCfg.lockPrivateChats ? 'Dikunci' : 'Bebas'}
            </button>
            {biometricAvailable && !vaultCfg.biometricEnabled && (
              <button
                type="button"
                onClick={() => void handleBiometricAction()}
                className="h-8 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 text-xs font-semibold text-[#F4F7F4] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Fingerprint className="w-3.5 h-3.5 text-[var(--klyx-accent-primary,#C4F135)]" />
                <span>Tautkan Biometrik</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                clearPrivacyVault();
                refreshVaultState();
                setVaultMsg('PIN Brankas dihapus.');
              }}
              className="h-8 px-2.5 rounded-xl bg-white/[0.05] hover:bg-red-500/15 border border-white/10 text-xs text-white/65 hover:text-red-300 inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Hapus PIN</span>
            </button>
          </div>
        )}

        {vaultMsg && <p className="text-[11px] text-white/75">{vaultMsg}</p>}
      </div>

      {/* 2. Active Session & Device Manager */}
      <div className="rounded-2xl bg-[var(--klyx-surface-card,#151B16)] border border-[var(--klyx-border-subtle,rgba(255,255,255,0.09))] p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-[var(--klyx-accent-primary,#C4F135)]" />
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#F4F7F4]">
                Sesi &amp; Perangkat Aktif ({sessions.length})
              </h4>
              <p className="text-[11px] text-white/55">Pantau dan cabut akses sesi perangkat lain</p>
            </div>
          </div>
          {sessions.length > 1 && (
            <button
              type="button"
              onClick={() => {
                void triggerHapticPattern('medium');
                setSessions(revokeAllOtherDeviceSessions());
              }}
              className="h-7 px-2.5 rounded-lg bg-white/[0.08] hover:bg-red-500/20 text-[11px] font-semibold text-white/80 hover:text-red-200 cursor-pointer"
            >
              Cabut Sesi Lain
            </button>
          )}
        </div>

        <div className="space-y-1.5">
          {sessions.map((sess) => (
            <div
              key={sess.sessionId}
              className="flex items-center justify-between gap-2 rounded-xl bg-[#0B0F0C] border border-white/[0.07] px-3 py-2"
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#F4F7F4] truncate">
                  {sess.deviceName}{' '}
                  {sess.isCurrentDevice && (
                    <span className="ml-1 text-[10px] font-mono text-[var(--klyx-accent-primary,#C4F135)]">
                      · Perangkat Ini
                    </span>
                  )}
                </p>
                <p className="text-[10.5px] text-white/50 font-mono">
                  {sess.platform} · Aktif {new Date(sess.lastActiveAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>
              {!sess.isCurrentDevice && (
                <button
                  type="button"
                  onClick={() => setSessions(revokeDeviceSession(sess.sessionId))}
                  className="h-7 px-2.5 rounded-lg bg-white/[0.06] hover:bg-red-500/20 text-[11px] text-white/75 hover:text-red-200 cursor-pointer shrink-0"
                >
                  Cabut
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* 3. Encrypted `.klyx` Single-File Backup & Restore */}
      <div className="rounded-2xl bg-[var(--klyx-surface-card,#151B16)] border border-[var(--klyx-border-subtle,rgba(255,255,255,0.09))] p-4 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[var(--klyx-accent-primary,#C4F135)]" />
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#F4F7F4]">
              Cadangan Terenkripsi 1-Berkas (.klyx)
            </h4>
            <p className="text-[11px] text-white/55">
              AES-256-GCM · Playlist, lirik tersinkron, kurva EQ, flashcard &amp; riwayat
            </p>
          </div>
        </div>

        <input
          type="password"
          value={backupPassphrase}
          onChange={(e) => setBackupPassphrase(e.target.value)}
          placeholder="Kata sandi enkripsi .klyx (min. 8 karakter)"
          aria-label="Kata sandi cadangan .klyx"
          className="w-full h-9 px-3 rounded-xl bg-[#0B0F0C] border border-white/12 text-xs text-[#F4F7F4] placeholder:text-white/40 focus:outline-none focus:border-[var(--klyx-accent-primary,#C4F135)]"
        />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={backupBusy || backupPassphrase.trim().length < 8}
            onClick={() => void handleExportKlyx()}
            className="h-9 px-3.5 rounded-xl bg-[var(--klyx-accent-primary,#C4F135)] disabled:opacity-45 text-[#0B0F0C] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Ekspor .klyx</span>
          </button>

          <button
            type="button"
            disabled={backupBusy || backupPassphrase.trim().length < 8}
            onClick={() => fileInputRef.current?.click()}
            className="h-9 px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] disabled:opacity-45 border border-white/12 text-xs font-semibold text-[#F4F7F4] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Pulihkan .klyx</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".klyx,.json,application/json,application/octet-stream"
            onChange={(e) => void handleImportKlyxFile(e)}
            className="hidden"
          />
        </div>

        <div className="pt-1 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-white/50 mr-1">Ekspor format terbuka:</span>
          {(['m3u8', 'json', 'csv'] as const).map((fmt) => (
            <button
              key={fmt}
              type="button"
              onClick={() => handleExportOpenFormat(fmt)}
              className="h-7 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] font-mono text-white/80 cursor-pointer"
            >
              .{fmt}
            </button>
          ))}
        </div>

        {backupMsg && <p className="text-[11px] text-white/75">{backupMsg}</p>}
      </div>

      {/* 4. Incognito Listening (Sesi Privat) */}
      <div className="rounded-2xl bg-[var(--klyx-surface-card,#151B16)] border border-[var(--klyx-border-subtle,rgba(255,255,255,0.09))] p-4 flex items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <EyeOff className="w-4 h-4 mt-0.5 text-[var(--klyx-accent-primary,#C4F135)] shrink-0" />
          <div className="min-w-0">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#F4F7F4]">
              Sesi Privat (Incognito Listening)
            </h4>
            <p className="text-[11px] text-white/55">
              Lagu yang diputar tidak direkam ke Wrapped dan tidak ditampilkan ke teman
            </p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={incognitoEnabled}
          onClick={handleToggleIncognito}
          className={`h-8 px-3 rounded-xl text-xs font-bold border shrink-0 cursor-pointer ${
            incognitoEnabled
              ? 'bg-[var(--klyx-accent-primary,#C4F135)] text-[#0B0F0C] border-transparent'
              : 'bg-white/[0.06] text-white/75 border-white/12'
          }`}
        >
          {incognitoEnabled ? 'Aktif' : 'Nonaktif'}
        </button>
      </div>

      {/* 5. Permanent Account & Cloud Data Deletion */}
      <div className="rounded-2xl bg-[#1A1111] border border-red-500/25 p-4 space-y-2.5">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 mt-0.5 text-red-400 shrink-0" />
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-red-200">
              Hapus Akun &amp; Data Cloud Permanen
            </h4>
            <p className="text-[11px] text-red-200/70">
              Menghapus profil, catatan musik, relasi pengikut, token tersimpan, dan keluar dari akun.
            </p>
          </div>
        </div>

        {!confirmDeleteStep ? (
          <button
            type="button"
            onClick={() => setConfirmDeleteStep(true)}
            className="h-8 px-3 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-xs font-semibold text-red-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Hapus Akun &amp; Data Cloud</span>
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={deleteBusy}
              onClick={() => void handleConfirmDeleteAccount()}
              className="h-8 px-3 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-xs font-bold text-white cursor-pointer"
            >
              {deleteBusy ? 'Menghapus...' : 'Konfirmasi Hapus Permanen'}
            </button>
            <button
              type="button"
              disabled={deleteBusy}
              onClick={() => setConfirmDeleteStep(false)}
              className="h-8 px-3 rounded-xl bg-white/[0.08] text-xs font-semibold text-white/80 cursor-pointer"
            >
              Batal
            </button>
          </div>
        )}

        {deleteMsg && <p className="text-[11px] text-red-200/90">{deleteMsg}</p>}
      </div>
    </div>
  );
};
