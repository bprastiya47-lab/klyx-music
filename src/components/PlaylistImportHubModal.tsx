import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ClipboardPaste,
  FileSpreadsheet,
  Link2,
  Loader2,
  Music2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useFeatureAccess } from '../services/auth/featureAccess';
import { startLinkProvider } from '../services/auth/oauthManager';
import { parseFreeTextPlaylist, parseImportFile } from '../services/importers/parsers';
import {
  fetchSpotifyPlaylistItems,
  listUserOwnedSpotifyPlaylists,
  type SpotifyPlaylistSummary,
} from '../services/importers/spotifyApi';
import type { ParsedPlaylistBundle } from '../services/importers/types';
import { AuthPrompt } from './AuthPrompt';
import { triggerHaptic } from '../utils/appPreferences';

export type ImportHubTab = 'file' | 'text' | 'link' | 'spotify';

export interface PublicLinkImportFeedback {
  ok: boolean;
  message: string;
  fetchedCount?: number;
  totalAvailable?: number;
  truncated?: boolean;
  sourceNote?: string;
}

interface PlaylistImportHubModalProps {
  open: boolean;
  onClose: () => void;
  onImportBundles: (bundles: ParsedPlaylistBundle[]) => void;
  onImportPublicUrl?: (url: string) => Promise<PublicLinkImportFeedback>;
}

const HUB_CARDS: Array<{
  id: ImportHubTab;
  title: string;
  subtitle: string;
  badge?: string;
}> = [
  {
    id: 'link',
    title: 'Tempel Link Playlist Spotify (Tanpa Login)',
    subtitle: 'Impor instan playlist/album publik Spotify atau YouTube + tombol Sinkronkan Ulang 1-klik.',
    badge: 'Tercepat · Tanpa Login',
  },
  {
    id: 'file',
    title: 'Berkas (CSV / JSON / M3U / TXT)',
    subtitle: 'Exportify, unduhan data Spotify (>100 lagu), atau berkas playlist lokal — 100% di perangkat.',
  },
  {
    id: 'text',
    title: 'Tempel Teks',
    subtitle: 'Tempel daftar lagu "Artis - Judul" satu baris per lagu.',
  },
  {
    id: 'spotify',
    title: 'Spotify (Mode Pribadi)',
    subtitle: 'Opsional: khusus akun pengembang/uji terdaftar (kebijakan Spotify 2026).',
  },
];

export const PlaylistImportHubModal: React.FC<PlaylistImportHubModalProps> = ({
  open,
  onClose,
  onImportBundles,
  onImportPublicUrl,
}) => {
  const [activeTab, setActiveTab] = useState<ImportHubTab>('link');

  // File import state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileBusy, setFileBusy] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [fileWarnings, setFileWarnings] = useState<string[]>([]);
  const [parsedBundles, setParsedBundles] = useState<ParsedPlaylistBundle[] | null>(null);
  const [selectedBundleIndexes, setSelectedBundleIndexes] = useState<number[]>([]);

  // Text paste state
  const [textName, setTextName] = useState('');
  const [textBody, setTextBody] = useState('');
  const [textError, setTextError] = useState<string | null>(null);

  // Public link state
  const [linkUrl, setLinkUrl] = useState('');
  const [linkLoading, setLinkLoading] = useState(false);
  const [linkResult, setLinkResult] = useState<PublicLinkImportFeedback | null>(null);

  // Spotify private mode state
  const spotifyAccess = useFeatureAccess('spotifyImport');
  const [spotifyLoading, setSpotifyLoading] = useState(false);
  const [spotifyLinking, setSpotifyLinking] = useState(false);
  const [spotifyError, setSpotifyError] = useState<string | null>(null);
  const [spotifyPlaylists, setSpotifyPlaylists] = useState<SpotifyPlaylistSummary[] | null>(null);
  const [importingSpotifyId, setImportingSpotifyId] = useState<string | null>(null);
  const [spotifyProgress, setSpotifyProgress] = useState<{ fetched: number; total: number } | null>(null);
  const [syncedSpotifyIds, setSyncedSpotifyIds] = useState<Record<string, number>>({});

  if (!open) return null;

  const handleFilePicked = async (file: File) => {
    setFileBusy(true);
    setFileError(null);
    setFileWarnings([]);
    setParsedBundles(null);
    try {
      const raw = await file.text();
      const parsed = parseImportFile(file.name, raw, file.size);
      if (!parsed.ok || parsed.playlists.length === 0) {
        setFileError(parsed.error || 'Berkas tidak dapat dibaca sebagai daftar lagu.');
        return;
      }
      setParsedBundles(parsed.playlists);
      setSelectedBundleIndexes(parsed.playlists.map((_, idx) => idx));
      setFileWarnings(
        Array.from(
          new Set([...parsed.warnings, ...parsed.playlists.flatMap((p) => p.warnings)])
        )
      );
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Gagal membaca berkas dari perangkat.');
    } finally {
      setFileBusy(false);
    }
  };

  const handleConfirmFileImport = () => {
    if (!parsedBundles || selectedBundleIndexes.length === 0) return;
    const chosen = selectedBundleIndexes
      .map((i) => parsedBundles[i])
      .filter((b): b is ParsedPlaylistBundle => Boolean(b));
    if (chosen.length === 0) return;
    triggerHaptic(8);
    onImportBundles(chosen);
    setParsedBundles(null);
    setFileWarnings([]);
    onClose();
  };

  const handleTextImportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTextError(null);
    const parsed = parseFreeTextPlaylist(textBody, textName.trim() || 'Playlist Tempel Teks');
    if (!parsed.ok || parsed.playlists.length === 0) {
      setTextError(parsed.error || 'Daftar teks kosong atau tidak valid.');
      return;
    }
    triggerHaptic(8);
    onImportBundles(parsed.playlists);
    setTextName('');
    setTextBody('');
    onClose();
  };

  const handleLinkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onImportPublicUrl || !linkUrl.trim() || linkLoading) return;
    setLinkLoading(true);
    setLinkResult(null);
    try {
      const res = await onImportPublicUrl(linkUrl.trim());
      setLinkResult(res);
      if (res.ok && !res.truncated) {
        setLinkUrl('');
        onClose();
      }
    } catch (err) {
      setLinkResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Gagal mengimpor tautan publik.',
      });
    } finally {
      setLinkLoading(false);
    }
  };

  const handleLoadSpotifyPlaylists = async () => {
    setSpotifyLoading(true);
    setSpotifyError(null);
    const res = await listUserOwnedSpotifyPlaylists();
    setSpotifyLoading(false);
    if (!res.ok) {
      setSpotifyError(res.error?.message || 'Gagal memuat playlist dari Spotify.');
      return;
    }
    setSpotifyPlaylists(res.playlists);
  };

  const handleImportSpotifyPlaylist = async (pl: SpotifyPlaylistSummary, isResync = false) => {
    if (!pl.ownedOrCollaborative || importingSpotifyId) return;
    setImportingSpotifyId(pl.id);
    setSpotifyProgress({ fetched: 0, total: pl.totalItems });
    setSpotifyError(null);
    const res = await fetchSpotifyPlaylistItems(pl.id, pl.name, {
      onProgress: (fetched, total) => setSpotifyProgress({ fetched, total }),
    });
    setImportingSpotifyId(null);
    setSpotifyProgress(null);
    if (!res.ok || !res.bundle) {
      setSpotifyError(res.error?.message || 'Gagal mengambil daftar lagu playlist Spotify.');
      return;
    }
    setSyncedSpotifyIds((prev) => ({ ...prev, [pl.id]: Date.now() }));
    triggerHaptic(8);
    onImportBundles([
      {
        ...res.bundle,
        originLabel: isResync
          ? 'Disinkronkan Ulang dari Spotify (ISRC + Metadata)'
          : res.bundle.originLabel,
      },
    ]);
    if (!isResync) onClose();
  };

  const handleLinkSpotifyAccount = async () => {
    triggerHaptic(8);
    setSpotifyLinking(true);
    setSpotifyError(null);
    const res = await startLinkProvider('spotify');
    setSpotifyLinking(false);
    if (!res.started && res.message) {
      setSpotifyError(res.message);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Hub Impor Playlist"
      className="fixed inset-0 z-[82] bg-black/80 backdrop-blur-md flex items-end md:items-center justify-center md:p-6"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-2xl max-h-[90vh] rounded-t-[28px] md:rounded-[28px] bg-[#0F1410] border border-white/[0.08] flex flex-col overflow-hidden shadow-[0_24px_80px_rgba(0,0,0,0.85)]"
      >
        {/* Header */}
        <div className="shrink-0 px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div>
            <p className="text-[10.5px] font-mono uppercase tracking-[0.18em] text-[#C4F135]">
              REFOURX HUB · IMPOR PLAYLIST
            </p>
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#F4F7F4]">
              Pindahkan Playlist ke ReFourX
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Hub Impor"
            className="w-10 h-10 rounded-full bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] text-[#8E9690] hover:text-[#F4F7F4] flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 4-Card Method Selector (I1) */}
        <div className="shrink-0 px-5 pt-4 pb-3 grid grid-cols-2 sm:grid-cols-4 gap-2 border-b border-white/[0.08]">
          {HUB_CARDS.map((card) => {
            const active = activeTab === card.id;
            const Icon =
              card.id === 'file'
                ? FileSpreadsheet
                : card.id === 'text'
                  ? ClipboardPaste
                  : card.id === 'link'
                    ? Link2
                    : Music2;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => {
                  triggerHaptic(5);
                  setActiveTab(card.id);
                }}
                className={`rounded-2xl p-3 text-left border transition-colors cursor-pointer space-y-1 ${
                  active
                    ? 'bg-[#C4F135]/10 border-[#C4F135]/55 text-[#F4F7F4]'
                    : 'bg-[#121713] border-white/[0.08] hover:bg-[#171D19] hover:border-white/[0.14] text-[#8E9690]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <Icon className={`w-4 h-4 ${active ? 'text-[#C4F135]' : 'text-[#8E9690]'}`} />
                  {card.badge && (
                    <span className="text-[9px] font-mono font-bold uppercase tracking-wider text-[#C4F135]">
                      Utama
                    </span>
                  )}
                </div>
                <p className="text-[11.5px] font-bold leading-snug line-clamp-2 text-[#F4F7F4]">{card.title}</p>
              </button>
            );
          })}
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* 1. BERKAS (CSV / JSON / M3U / TXT) */}
          {activeTab === 'file' && (
            <div className="space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.tsv,.json,.m3u,.m3u8,.txt,text/csv,application/json,text/plain"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void handleFilePicked(f);
                }}
              />

              <div className="rounded-2xl bg-[#121713] border border-dashed border-white/[0.16] p-5 text-center space-y-3">
                <Upload className="w-7 h-7 text-[#C4F135] mx-auto" />
                <div>
                  <p className="text-sm font-bold text-[#F4F7F4]">
                    Pilih berkas CSV (Exportify), JSON (Spotify Data), M3U8, atau TXT
                  </p>
                  <p className="text-xs text-[#8E9690] mt-1">
                    Diproses 100% di perangkatmu (maks. 5 MB · maks. 5.000 baris). Berkas tidak pernah diunggah ke server.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={fileBusy}
                  onClick={() => fileInputRef.current?.click()}
                  className="h-11 px-5 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] text-[#0B0F0C] text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  {fileBusy ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Membaca berkas...</span>
                    </>
                  ) : (
                    <>
                      <FileSpreadsheet className="w-4 h-4" />
                      <span>Pilih Berkas Playlist</span>
                    </>
                  )}
                </button>
              </div>

              {fileError && (
                <div
                  role="alert"
                  className="rounded-2xl bg-rose-500/10 border border-rose-400/25 p-3.5 text-xs text-rose-200"
                >
                  {fileError}
                </div>
              )}

              {parsedBundles && (
                <div className="rounded-2xl bg-[#121713] border border-[#C4F135]/35 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-[#C4F135]">
                      Siap diimpor ({parsedBundles.length} playlist terbaca)
                    </p>
                    <span className="text-[11px] font-mono text-white/60">
                      Pencocokan malas (instan)
                    </span>
                  </div>

                  <div className="space-y-1.5 max-h-44 overflow-y-auto">
                    {parsedBundles.map((bundle, idx) => {
                      const checked = selectedBundleIndexes.includes(idx);
                      return (
                        <label
                          key={`${bundle.name}-${idx}`}
                          className="flex items-center justify-between gap-3 rounded-xl bg-black/35 px-3 py-2 cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedBundleIndexes((prev) =>
                                  prev.includes(idx)
                                    ? prev.filter((i) => i !== idx)
                                    : [...prev, idx]
                                )
                              }
                              className="accent-[#C4F135]"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-white truncate">
                                {bundle.name}
                              </p>
                              <p className="text-[11px] text-white/50 truncate">
                                {bundle.originLabel}
                              </p>
                            </div>
                          </div>
                          <span className="font-mono text-[11px] text-[#C4F135] shrink-0">
                            {bundle.entries.length} lagu
                          </span>
                        </label>
                      );
                    })}
                  </div>

                  {fileWarnings.length > 0 && (
                    <ul className="text-[11px] text-amber-300 space-y-1">
                      {fileWarnings.map((w, i) => (
                        <li key={i}>• {w}</li>
                      ))}
                    </ul>
                  )}

                  <button
                    type="button"
                    disabled={selectedBundleIndexes.length === 0}
                    onClick={handleConfirmFileImport}
                    className="w-full h-11 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] disabled:opacity-50 text-[#0B0F0C] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    <span>
                      Simpan ke Playlist ({selectedBundleIndexes.length} dipilih)
                    </span>
                  </button>
                </div>
              )}

              <div className="rounded-2xl bg-white/[0.03] border border-white/[0.06] p-4 space-y-2 text-[11.5px] text-white/65 leading-relaxed">
                <p className="font-semibold text-white/90">Cara ekspor dari Spotify (tanpa login di ReFourX):</p>
                <p>
                  1. <strong className="text-white/85">Exportify (CSV, tercepat):</strong> Ekspor playlist Spotify menjadi berkas <code>.csv</code> (kolom <code>Track Name</code>, <code>Artist Name(s)</code>, <code>ISRC</code>), lalu pilih berkasnya di atas.
                </p>
                <p>
                  2. <strong className="text-white/85">Unduhan Data Resmi Spotify (JSON):</strong> Buka Akun Spotify → Pengaturan Privasi → <em>Download your data</em> (Account data), tunggu berkas <code>Playlist1.json</code>, lalu unggah di atas.
                </p>
              </div>
            </div>
          )}

          {/* 2. TEMPEL TEKS */}
          {activeTab === 'text' && (
            <form onSubmit={handleTextImportSubmit} className="space-y-3">
              <div>
                <label htmlFor="klyx-import-text-name" className="block text-xs text-white/70 mb-1">
                  Nama Playlist
                </label>
                <input
                  id="klyx-import-text-name"
                  type="text"
                  maxLength={80}
                  value={textName}
                  onChange={(e) => setTextName(e.target.value)}
                  placeholder="Mis. Favorit Malam Minggu"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#121713] border border-white/12 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#C4F135]"
                />
              </div>
              <div>
                <label htmlFor="klyx-import-text-body" className="block text-xs text-white/70 mb-1">
                  Daftar Lagu (satu lagu per baris)
                </label>
                <textarea
                  id="klyx-import-text-body"
                  rows={7}
                  required
                  value={textBody}
                  onChange={(e) => setTextBody(e.target.value)}
                  placeholder={
                    'Tulus - Hati-Hati di Jalan\nNadin Amizah - Bertaut\n1. Sheila On 7 — Dan\n# Baris diawali # diabaikan'
                  }
                  className="w-full p-3.5 rounded-xl bg-[#121713] border border-white/12 text-xs font-mono text-white placeholder:text-white/35 focus:outline-none focus:border-[#C4F135]"
                />
              </div>
              {textError && (
                <p role="alert" className="text-xs text-rose-300">
                  {textError}
                </p>
              )}
              <button
                type="submit"
                disabled={!textBody.trim()}
                className="w-full h-11 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] disabled:opacity-50 text-[#0B0F0C] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Buat Playlist Sekarang</span>
              </button>
            </form>
          )}

          {/* 1. TEMPEL LINK PLAYLIST SPOTIFY (TANPA LOGIN) */}
          {activeTab === 'link' && (
            <form onSubmit={(e) => void handleLinkSubmit(e)} className="space-y-3.5">
              <div className="rounded-2xl bg-[#C4F135]/[0.07] border border-[#C4F135]/25 p-3.5 space-y-2">
                <p className="text-xs font-bold text-[#C4F135] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Impor Instan Playlist / Album Publik Spotify (Tanpa Login)</span>
                </p>
                <ol className="text-[11.5px] text-white/80 space-y-1 list-decimal list-inside leading-relaxed">
                  <li>
                    Buka playlist di Spotify → ubah ke <strong className="text-white">Publik</strong>
                  </li>
                  <li>
                    Ketuk <strong className="text-white">Bagikan → Salin Link</strong> (<code>open.spotify.com/playlist/...</code> atau <code>/album/...</code>)
                  </li>
                  <li>
                    <strong className="text-white">Tempel di bawah</strong> — tautan tersimpan untuk tombol <strong className="text-[#C4F135]">Sinkronkan Ulang</strong> 1-klik kapan saja!
                  </li>
                </ol>
              </div>
              <input
                type="url"
                required
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="https://open.spotify.com/playlist/... atau https://open.spotify.com/album/..."
                className="w-full h-11 px-4 rounded-xl bg-[#121713] border border-white/12 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-[#C4F135]"
              />

              {linkResult && (
                <div
                  className={`rounded-2xl p-3.5 text-xs space-y-2 border ${
                    linkResult.ok
                      ? 'bg-amber-500/10 border-amber-400/30 text-amber-100'
                      : 'bg-rose-500/10 border-rose-400/30 text-rose-200'
                  }`}
                >
                  <p className="font-semibold">
                    {linkResult.sourceNote || linkResult.message}
                  </p>
                  {typeof linkResult.fetchedCount === 'number' &&
                    typeof linkResult.totalAvailable === 'number' && (
                      <p className="font-mono text-[11px] text-white/75">
                        Terambil: {linkResult.fetchedCount} dari {linkResult.totalAvailable} lagu
                      </p>
                    )}
                  {(linkResult.truncated || !linkResult.ok) && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('file')}
                      className="h-9 px-3.5 rounded-full bg-white text-[#0B0F0C] text-[11.5px] font-bold cursor-pointer"
                    >
                      Impor lengkap lewat berkas (CSV / JSON)
                    </button>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={linkLoading || !linkUrl.trim() || !onImportPublicUrl}
                className="w-full h-11 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] disabled:opacity-50 text-[#0B0F0C] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {linkLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Membaca tautan publik...</span>
                  </>
                ) : (
                  <>
                    <Link2 className="w-4 h-4" />
                    <span>Impor Tautan Publik</span>
                  </>
                )}
              </button>
            </form>
          )}

          {/* 4. SPOTIFY MODE PRIBADI (I7, I18, I19, I20) */}
          {activeTab === 'spotify' && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-amber-500/10 border border-amber-400/25 p-3.5 flex items-start gap-2.5 text-[11.5px] text-amber-100/90 leading-relaxed">
                <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-amber-200">
                    Kebijakan Spotify Web API 2026 (Mode Pribadi / Development Mode)
                  </p>
                  <p className="mt-0.5">
                    Hanya tersedia untuk pemilik aplikasi (wajib Spotify Premium) dan maksimal 5 akun uji terdaftar, serta hanya dapat membaca isi playlist milik sendiri atau kolaborasi. Untuk semua pengguna lain, gunakan tab{' '}
                    <button
                      type="button"
                      onClick={() => setActiveTab('file')}
                      className="underline font-semibold text-white cursor-pointer"
                    >
                      Berkas (CSV/JSON)
                    </button>
                    .
                  </p>
                </div>
              </div>

              {spotifyAccess.showSkeleton ? (
                <div className="rounded-2xl bg-[#121713] p-5 space-y-3 animate-pulse">
                  <div className="h-4 w-40 rounded bg-white/10" />
                  <div className="h-10 rounded-xl bg-white/[0.06]" />
                  <p className="text-xs text-white/50">Memulihkan sesi tersimpan...</p>
                </div>
              ) : spotifyAccess.showAuthPrompt ? (
                /* Guest ONLY -> Single AuthPrompt component (I18) */
                <AuthPrompt feature="spotifyImport" showEmailButton={false} />
              ) : spotifyAccess.reason === 'PROVIDER_LINK_NEEDED' ? (
                /* Signed-in Google/Email user -> 1-tap Link Spotify, NOT re-login (I20) */
                <div className="rounded-2xl bg-[#121713] border border-white/10 p-5 space-y-3 text-center">
                  <p className="text-sm font-bold text-white">Tautkan Akun Spotify (1 Ketukan)</p>
                  <p className="text-xs text-white/65 leading-relaxed">
                    {spotifyAccess.explanation}
                  </p>
                  <button
                    type="button"
                    disabled={spotifyLinking}
                    onClick={() => void handleLinkSpotifyAccount()}
                    className="h-11 px-5 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-[#0B0F0C] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    {spotifyLinking ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Membuka izin Spotify...</span>
                      </>
                    ) : (
                      <>
                        <Music2 className="w-4 h-4" />
                        <span>Hubungkan Spotify</span>
                      </>
                    )}
                  </button>
                  {spotifyError && <p className="text-xs text-rose-300">{spotifyError}</p>}
                </div>
              ) : !spotifyAccess.allowed ? (
                /* Signed in but NOT_CONFIGURED / OFFLINE / TOKEN_REFRESHING (I19) */
                <div className="rounded-2xl bg-[#121713] border border-white/10 p-5 space-y-3 text-center">
                  <p className="text-sm font-bold text-white">
                    {spotifyAccess.reason === 'OFFLINE'
                      ? 'Sedang Offline'
                      : spotifyAccess.reason === 'TOKEN_REFRESHING'
                        ? 'Menyegarkan Sesi'
                        : 'Mode Pribadi Spotify Belum Dikonfigurasi'}
                  </p>
                  <p className="text-xs text-white/65 leading-relaxed">
                    {spotifyAccess.explanation}
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('file')}
                    className="h-10 px-4 rounded-full bg-white text-[#0B0F0C] text-xs font-bold cursor-pointer"
                  >
                    Gunakan Impor Berkas (CSV / JSON)
                  </button>
                </div>
              ) : (
                /* Signed in with active Spotify token -> reuse tokenVault directly (I7, I20) */
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-white/75">
                      Memakai token sesi Spotify aktif (tanpa masuk ulang).
                    </p>
                    <button
                      type="button"
                      disabled={spotifyLoading}
                      onClick={() => void handleLoadSpotifyPlaylists()}
                      className="h-9 px-3.5 rounded-full bg-[#C4F135] text-[#0B0F0C] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${spotifyLoading ? 'animate-spin' : ''}`} />
                      <span>{spotifyPlaylists ? 'Muat Ulang' : 'Muat Playlist Saya'}</span>
                    </button>
                  </div>

                  {spotifyError && (
                    <div
                      role="alert"
                      className="rounded-2xl bg-rose-500/10 border border-rose-400/25 p-3.5 text-xs text-rose-200 space-y-2"
                    >
                      <p>{spotifyError}</p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('file')}
                        className="h-8 px-3 rounded-full bg-white text-[#0B0F0C] text-[11px] font-bold cursor-pointer"
                      >
                        Pindah ke Impor Berkas (CSV/JSON)
                      </button>
                    </div>
                  )}

                  {spotifyPlaylists && (
                    <div className="space-y-2 max-h-60 overflow-y-auto">
                      {spotifyPlaylists.length === 0 ? (
                        <p className="text-xs text-white/55 text-center py-6">
                          Tidak ada playlist ditemukan pada akun Spotify ini.
                        </p>
                      ) : (
                        spotifyPlaylists.map((pl) => (
                          <div
                            key={pl.id}
                            className="rounded-2xl bg-[#121713] border border-white/[0.08] p-3 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-white truncate">{pl.name}</p>
                              <p className="text-[11px] text-white/50 truncate">
                                {pl.unavailableReason
                                  ? pl.unavailableReason
                                  : `${pl.totalItems} lagu · ${pl.collaborative ? 'Kolaborasi' : 'Milikmu'}`}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {pl.ownedOrCollaborative && (
                                <button
                                  type="button"
                                  disabled={importingSpotifyId !== null}
                                  onClick={() => void handleImportSpotifyPlaylist(pl, true)}
                                  title="Sinkronkan perubahan lagu terbaru dari Spotify"
                                  className="h-9 px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/10 disabled:opacity-35 text-[11px] font-semibold text-white/85 inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <RefreshCw
                                    className={`w-3 h-3 ${importingSpotifyId === pl.id ? 'animate-spin' : ''}`}
                                  />
                                  <span>Sinkronkan Ulang</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={!pl.ownedOrCollaborative || importingSpotifyId !== null}
                                onClick={() => void handleImportSpotifyPlaylist(pl, false)}
                                className="h-9 px-3.5 rounded-full bg-white/10 hover:bg-[#C4F135] hover:text-[#0B0F0C] disabled:opacity-35 text-xs font-bold text-white shrink-0 inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                {importingSpotifyId === pl.id ? (
                                  <>
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    {spotifyProgress && spotifyProgress.total > 0 && (
                                      <span className="font-mono text-[10px]">
                                        {spotifyProgress.fetched}/{spotifyProgress.total}
                                      </span>
                                    )}
                                  </>
                                ) : (
                                  <span>
                                    {!pl.ownedOrCollaborative
                                      ? 'Terkunci'
                                      : syncedSpotifyIds[pl.id]
                                        ? 'Tersinkron'
                                        : 'Impor'}
                                  </span>
                                )}
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Privacy / Copyright Note (I12) */}
        <div className="shrink-0 px-5 py-3 border-t border-white/[0.06] bg-black/30 flex items-center gap-2 text-[11px] text-white/50">
          <ShieldCheck className="w-4 h-4 text-[#C4F135] shrink-0" />
          <span>
            Hanya metadata (judul, artis, album, durasi, ISRC). ReFourX tidak mengunduh atau menyimpan audio Spotify.
          </span>
        </div>
      </div>
    </div>
  );
};
