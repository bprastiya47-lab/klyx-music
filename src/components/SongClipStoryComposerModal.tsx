import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Disc3,
  Download,
  FileAudio,
  Image as ImageIcon,
  Music2,
  Pause,
  Play,
  Search,
  Send,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import {
  exportAudioTrackFile,
  shareMediaFileOnly,
} from '../services/social/audioShareExporter';
import {
  postKlyxStory,
  type KlyxStoryItem,
  type StoryCardTemplateId,
} from '../services/social/storyStore';
import { searchAllSources } from '../services/sources/registry';
import type { Track } from '../types/music';
import { triggerHaptic } from '../utils/appPreferences';
import { formatDuration } from '../utils/dataTracker';
import { TrackArtwork } from './TrackArtwork';
import { StudioAudioTrimmerBar } from './studio/StudioAudioTrimmerBar';

interface SongClipStoryComposerModalProps {
  open: boolean;
  initialTrack: Track | null;
  initialWrappedBadge?: string | null;
  recentTracks: Track[];
  authorName: string;
  authorAvatarUrl?: string | null;
  isPlaying?: boolean;
  onPreviewTrackClip?: (track: Track, startSec: number) => void;
  onTogglePlayPause?: () => void;
  onStoryPosted: (story: KlyxStoryItem) => void;
  onClose: () => void;
}

const TEMPLATES: ReadonlyArray<{ id: StoryCardTemplateId; label: string; desc: string }> = [
  { id: 'album-glass', label: 'Album Glass', desc: 'Sampul + Lirik' },
  { id: 'vinyl-turntable', label: 'Vinyl Spin', desc: 'Piringan + Wave' },
  { id: 'ios-island', label: 'iOS Island', desc: 'Dynamic Pill' },
  { id: 'wrapped-stats', label: 'Wrapped Card', desc: 'Badge Statistik' },
];

const STICKERS = ['🔥 On Repeat', '🌙 Malam Ini', '✨ Anthem', '🎧 Night Drive', '💚 Favorit'];

export const SongClipStoryComposerModal: React.FC<SongClipStoryComposerModalProps> = ({
  open,
  initialTrack,
  initialWrappedBadge = null,
  recentTracks,
  authorName,
  authorAvatarUrl = null,
  isPlaying = false,
  onPreviewTrackClip,
  onTogglePlayPause,
  onStoryPosted,
  onClose,
}) => {
  const [selectedTrack, setSelectedTrack] = useState<Track | null>(initialTrack);
  const [clipDurationSec, setClipDurationSec] = useState<15 | 30>(15);
  const [clipStartSec, setClipStartSec] = useState(35);
  const [fadeInSec, setFadeInSec] = useState(0.8);
  const [fadeOutSec, setFadeOutSec] = useState(1.2);
  const [template, setTemplate] = useState<StoryCardTemplateId>(
    initialWrappedBadge ? 'wrapped-stats' : 'album-glass'
  );
  const [caption, setCaption] = useState('');
  const [sticker, setSticker] = useState<string>('🔥 On Repeat');
  const [lyricHighlight, setLyricHighlight] = useState('');
  const [bgImageUrl, setBgImageUrl] = useState<string | null>(null);
  const [songSearchOpen, setSongSearchOpen] = useState(false);
  const [songQuery, setSongQuery] = useState('');
  const [songResults, setSongResults] = useState<Track[]>([]);
  const [searching, setSearching] = useState(false);
  const [exportingAudio, setExportingAudio] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const searchTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    const base = initialTrack || recentTracks[0] || null;
    setSelectedTrack(base);
    const dur = Math.max(30, base?.duration || 210);
    setClipStartSec(Math.max(0, Math.min(dur - 15, Math.round(dur * 0.35))));
    setTemplate(initialWrappedBadge ? 'wrapped-stats' : 'album-glass');
    setCaption('');
    setLyricHighlight('');
    setBgImageUrl(null);
    setSongSearchOpen(false);
    setSongQuery('');
    setSongResults([]);
    setFeedback(null);
  }, [initialTrack, initialWrappedBadge, open, recentTracks]);

  useEffect(() => {
    return () => {
      if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
    };
  }, []);

  const songDur = Math.max(30, selectedTrack?.duration || 210);
  const maxStart = Math.max(0, songDur - clipDurationSec);
  const safeStart = Math.min(maxStart, Math.max(0, clipStartSec));

  const poolTracks = useMemo(
    () => (songResults.length > 0 ? songResults : recentTracks.slice(0, 12)),
    [recentTracks, songResults]
  );

  if (!open) return null;

  const handleSearchChange = (q: string) => {
    setSongQuery(q);
    if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
    if (q.trim().length < 2) {
      setSongResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    searchTimerRef.current = window.setTimeout(() => {
      void searchAllSources(q.trim(), { limit: 8, excludeArchive: true })
        .then((res) => setSongResults(res.tracks))
        .catch(() => setSongResults([]))
        .finally(() => setSearching(false));
    }, 320);
  };

  const handleUploadBg = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setBgImageUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleDownload916 = async () => {
    if (!selectedTrack) return;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1920;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const grad = ctx.createLinearGradient(0, 0, 1080, 1920);
      grad.addColorStop(0, '#121713');
      grad.addColorStop(0.55, '#0F1410');
      grad.addColorStop(1, '#0B0F0C');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1080, 1920);

      ctx.fillStyle = '#C4F135';
      ctx.font = '800 32px monospace';
      ctx.fillText(`ReFourX STORY · ${clipDurationSec}D CLIP`, 90, 140);

      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(90, 480, 900, 680);

      ctx.fillStyle = '#F4F7F4';
      ctx.font = '900 58px system-ui, -apple-system, sans-serif';
      ctx.fillText(selectedTrack.title.slice(0, 26), 140, 620);

      ctx.fillStyle = '#8E9690';
      ctx.font = '600 38px system-ui, -apple-system, sans-serif';
      ctx.fillText(selectedTrack.artist.slice(0, 32), 140, 690);

      if (lyricHighlight || caption) {
        ctx.fillStyle = '#C4F135';
        ctx.font = '700 40px system-ui, -apple-system, sans-serif';
        ctx.fillText(`"${(lyricHighlight || caption).slice(0, 44)}"`, 140, 860);
      }

      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '600 28px monospace';
      ctx.fillText(
        `${formatDuration(safeStart)} – ${formatDuration(safeStart + clipDurationSec)} · ${sticker || 'ReFourX'}`,
        140,
        1060
      );
      ctx.fillText(`@${authorName} · ReFourX STORY MEDIA`, 90, 1790);

      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) {
        setFeedback('Gagal merender file gambar Story.');
        return;
      }
      const fileName = `klyx-story-${selectedTrack.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24)}.png`;
      const file = new File([blob], fileName, { type: 'image/png' });
      const res = await shareMediaFileOnly(file, `${selectedTrack.title} — ReFourX Story`);
      setFeedback(res.message);
    } catch {
      setFeedback('Gagal membagikan file kartu Story.');
    }
  };

  const handleShareRealAudioFile = async (mode: 'clip' | 'full') => {
    if (!selectedTrack) return;
    setExportingAudio(true);
    setFeedback(
      mode === 'clip'
        ? `Menyiapkan file audio ${clipDurationSec}d (fade-in/out + metadata ID3)...`
        : 'Menyiapkan file audio penuh + metadata ID3...'
    );
    try {
      const exported = await exportAudioTrackFile({
        track: selectedTrack,
        mode,
        startSec: safeStart,
        clipDurationSec,
        fadeSec: 1.2,
      });
      if (!exported) {
        setFeedback('Audio lagu perlu diunduh/diputar dulu agar bisa diekspor sebagai file asli.');
        return;
      }
      const res = await shareMediaFileOnly(
        exported.file,
        `${selectedTrack.title} — ${selectedTrack.artist}`
      );
      setFeedback(res.message);
    } catch {
      setFeedback('Gagal mengekspor file audio asli.');
    } finally {
      setExportingAudio(false);
    }
  };

  const handlePost = () => {
    if (!selectedTrack) return;
    triggerHaptic(10);
    const posted = postKlyxStory({
      authorName,
      authorAvatarUrl,
      track: selectedTrack,
      clipStartSec: safeStart,
      clipDurationSec,
      template,
      caption: caption.trim() || `Lagi muter ${selectedTrack.title}`,
      sticker,
      backgroundImageUrl: bgImageUrl,
      lyricHighlight: lyricHighlight.trim() || undefined,
      wrappedSummaryBadge: initialWrappedBadge || undefined,
    });
    onStoryPosted(posted);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Buat Story Cuplikan Lagu"
      onClick={onClose}
      className="fixed inset-0 z-[96] bg-black/85 backdrop-blur-xl flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl rounded-3xl bg-[#0F1410] border border-white/[0.08] shadow-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-[320px_1fr] max-h-[92vh]"
      >
        {/* LEFT: Live 9:16 Story Preview */}
        <div className="p-4 bg-[#0B0F0C] border-b lg:border-b-0 lg:border-r border-white/[0.08] flex flex-col items-center justify-center gap-3">
          <div className="relative w-full max-w-[260px] aspect-[9/16] rounded-[24px] overflow-hidden border border-white/[0.10] bg-[#121713] shadow-2xl flex flex-col justify-between p-4">
            {(bgImageUrl || selectedTrack?.artworkUrl) && (
              <img
                src={bgImageUrl || selectedTrack?.artworkUrl || ''}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${
                  bgImageUrl ? 'opacity-65' : 'scale-125 blur-2xl opacity-45'
                }`}
              />
            )}
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/35 to-black/90 pointer-events-none"
            />

            {/* Top Author Pill */}
            <div className="relative z-10 flex items-center justify-between gap-2">
              <span className="px-2 py-0.5 rounded-full bg-[#0B0F0C]/75 border border-white/[0.10] text-[10px] font-bold text-[#F4F7F4] truncate">
                {authorName}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-[#C4F135] text-[#0B0F0C] font-mono tabular-nums text-[9.5px] font-black">
                {clipDurationSec}D
              </span>
            </div>

            {/* Center Template Card */}
            <div className="relative z-10 my-auto space-y-2.5">
              {template === 'ios-island' && selectedTrack && (
                <div className="rounded-full bg-[#0B0F0C]/90 border border-white/[0.14] px-3 py-2 flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full overflow-hidden shrink-0">
                    <TrackArtwork track={selectedTrack} extraDataSaver={false} size="sm" className="w-full h-full object-cover" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-bold text-[#F4F7F4] truncate">{selectedTrack.title}</p>
                    <p className="text-[9.5px] text-[#8E9690] truncate">{selectedTrack.artist}</p>
                  </div>
                  <span className="w-2 h-2 rounded-full bg-[#C4F135] shrink-0" />
                </div>
              )}

              {template === 'vinyl-turntable' && selectedTrack && (
                <div className="flex flex-col items-center gap-2">
                  <div className="w-32 h-32 rounded-full bg-[#0B0F0C] border border-white/[0.14] flex items-center justify-center animate-spin" style={{ animationDuration: '10s' }}>
                    <div className="w-20 h-20 rounded-full overflow-hidden border border-[#C4F135]/70">
                      <TrackArtwork track={selectedTrack} extraDataSaver={false} size="sm" className="w-full h-full object-cover" />
                    </div>
                  </div>
                  <p className="text-xs font-extrabold text-[#F4F7F4] text-center line-clamp-1">{selectedTrack.title}</p>
                </div>
              )}

              {(template === 'album-glass' || template === 'wrapped-stats') && selectedTrack && (
                <div className="rounded-2xl bg-[#0F1410]/80 backdrop-blur-xl border border-white/[0.12] p-3 space-y-2">
                  {template === 'wrapped-stats' && (
                    <span className="inline-block px-2 py-0.5 rounded bg-[#C4F135] text-[#0B0F0C] font-mono text-[9px] font-black uppercase">
                      {initialWrappedBadge || 'ReFourX WRAPPED 2026'}
                    </span>
                  )}
                  <div className="flex items-center gap-2.5">
                    <div className="w-12 h-12 rounded-xl overflow-hidden shrink-0">
                      <TrackArtwork track={selectedTrack} extraDataSaver={false} size="sm" className="w-full h-full object-cover" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-[#F4F7F4] line-clamp-2 leading-tight">
                        {selectedTrack.title}
                      </p>
                      <p className="text-[10px] text-[#8E9690] truncate">{selectedTrack.artist}</p>
                    </div>
                  </div>
                </div>
              )}

              {lyricHighlight && (
                <p className="text-center font-display text-sm font-black text-[#F4F7F4] leading-snug">
                  “{lyricHighlight}”
                </p>
              )}
            </div>

            {/* Bottom Caption & Sticker */}
            <div className="relative z-10 space-y-1">
              {sticker && (
                <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#0F1410]/80 border border-white/[0.10] text-[10px] font-bold text-[#F4F7F4]">
                  {sticker}
                </span>
              )}
              {caption && (
                <p className="text-[11px] text-[#F4F7F4]/90 line-clamp-2 leading-snug">{caption}</p>
              )}
            </div>
          </div>

          {selectedTrack && onPreviewTrackClip && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                if (isPlaying && onTogglePlayPause) {
                  onTogglePlayPause();
                } else {
                  onPreviewTrackClip(selectedTrack, safeStart);
                }
              }}
              className="h-9 px-4 rounded-full bg-[#121713] hover:bg-[#171D19] border border-white/[0.08] font-mono tabular-nums text-xs font-bold text-[#F4F7F4] inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5 text-[#C4F135]" /> : <Play className="w-3.5 h-3.5 text-[#C4F135]" />}
              <span>
                Pratinjau {formatDuration(safeStart)} – {formatDuration(safeStart + clipDurationSec)}
              </span>
            </button>
          )}
        </div>

        {/* RIGHT: Composer Controls */}
        <div className="p-5 overflow-y-auto space-y-4 no-scrollbar">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#C4F135]">
                ReFourX STORY COMPOSER
              </p>
              <h2 className="font-display text-lg font-black text-[#F4F7F4]">
                Buat Story Cuplikan Lagu
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pembuat Story"
              className="w-8 h-8 rounded-full bg-[#121713] border border-white/[0.08] hover:bg-[#171D19] text-[#F4F7F4] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 1. Song Picker */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#8E9690]">Lagu Cuplikan</span>
              <button
                type="button"
                onClick={() => setSongSearchOpen((v) => !v)}
                className="text-xs font-bold text-[#C4F135] hover:underline cursor-pointer"
              >
                {songSearchOpen ? 'Tutup Pencarian' : 'Ganti Lagu'}
              </button>
            </div>
            {selectedTrack && (
              <div className="rounded-xl bg-[#121713] border border-white/[0.08] p-2.5 flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0">
                  <TrackArtwork track={selectedTrack} extraDataSaver={false} size="sm" className="w-full h-full object-cover" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-[#F4F7F4] truncate">{selectedTrack.title}</p>
                  <p className="text-[11px] text-[#8E9690] truncate">{selectedTrack.artist}</p>
                </div>
                <Music2 className="w-4 h-4 text-[#C4F135] shrink-0" />
              </div>
            )}

            {songSearchOpen && (
              <div className="rounded-xl bg-[#0B0F0C] border border-white/[0.08] p-2.5 space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#636C66] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={songQuery}
                    onChange={(e) => handleSearchChange(e.target.value)}
                    placeholder="Cari lagu apa pun dari katalog ReFourX..."
                    className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#121713] border border-white/[0.08] text-xs text-[#F4F7F4] focus:outline-none focus:border-[#C4F135]"
                  />
                </div>
                <div className="max-h-36 overflow-y-auto space-y-1 no-scrollbar">
                  {poolTracks.map((tr) => (
                    <button
                      key={tr.id}
                      type="button"
                      onClick={() => {
                        setSelectedTrack(tr);
                        setClipStartSec(Math.round((tr.duration || 210) * 0.35));
                        setSongSearchOpen(false);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#121713] hover:bg-[#171D19] text-left cursor-pointer"
                    >
                      <p className="text-xs font-bold text-[#F4F7F4] truncate">{tr.title}</p>
                      <p className="text-[10px] text-[#8E9690] truncate">{tr.artist}</p>
                    </button>
                  ))}
                  {searching && <p className="text-[11px] text-[#8E9690] px-1">Mencari...</p>}
                </div>
              </div>
            )}
          </div>

          {/* 2. Shared Studio Audio Trimmer + Fade-In/Out (0.5-2.0s) */}
          <StudioAudioTrimmerBar
            songDurationSec={songDur}
            clipStartSec={safeStart}
            clipDurationSec={clipDurationSec}
            fadeInSec={fadeInSec}
            fadeOutSec={fadeOutSec}
            durationOptions={[15, 30]}
            onChangeStartSec={(nextStart) => setClipStartSec(nextStart)}
            onChangeDurationSec={(nextDur) => setClipDurationSec(nextDur === 30 ? 30 : 15)}
            onChangeFadeInSec={setFadeInSec}
            onChangeFadeOutSec={setFadeOutSec}
            compact
          />

          {/* 3. Visual Template & Optional Photo */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#8E9690]">Gaya Kartu Story</span>
              <label className="text-xs font-semibold text-[#F4F7F4] hover:text-[#C4F135] inline-flex items-center gap-1 cursor-pointer">
                <ImageIcon className="w-3.5 h-3.5 text-[#C4F135]" />
                <span>{bgImageUrl ? 'Ganti Foto Latar' : 'Tambah Foto Latar'}</span>
                <input type="file" accept="image/*" onChange={handleUploadBg} className="hidden" />
              </label>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => setTemplate(tpl.id)}
                  className={`rounded-xl px-2.5 py-2 border text-left cursor-pointer transition-colors ${
                    template === tpl.id
                      ? 'bg-[#C4F135] text-[#0B0F0C] border-[#C4F135]'
                      : 'bg-[#121713] text-[#F4F7F4] border-white/[0.08] hover:border-white/[0.16]'
                  }`}
                >
                  <p className="text-[11px] font-extrabold truncate">{tpl.label}</p>
                  <p className={`text-[9.5px] truncate ${template === tpl.id ? 'text-[#0B0F0C]/70' : 'text-[#8E9690]'}`}>
                    {tpl.desc}
                  </p>
                </button>
              ))}
            </div>
          </div>

          {/* 4. Caption, Lyric Quote & Sticker */}
          <div className="space-y-2">
            <input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Tulis caption singkat untuk Story-mu..."
              maxLength={140}
              className="w-full h-9 px-3 rounded-xl bg-[#121713] border border-white/[0.08] text-xs text-[#F4F7F4] placeholder:text-[#636C66] focus:outline-none focus:border-[#C4F135]"
            />
            <input
              type="text"
              value={lyricHighlight}
              onChange={(e) => setLyricHighlight(e.target.value)}
              placeholder="Kutipan lirik favorit (opsional)..."
              maxLength={120}
              className="w-full h-9 px-3 rounded-xl bg-[#121713] border border-white/[0.08] text-xs text-[#F4F7F4] placeholder:text-[#636C66] focus:outline-none focus:border-[#C4F135]"
            />
            <div className="flex flex-wrap gap-1.5">
              {STICKERS.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setSticker(sticker === st ? '' : st)}
                  className={`h-7 px-2.5 rounded-full text-[11px] font-semibold border cursor-pointer ${
                    sticker === st
                      ? 'bg-[#C4F135]/15 border-[#C4F135] text-[#C4F135]'
                      : 'bg-[#121713] border-white/[0.08] text-[#8E9690]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {feedback && <p className="text-xs font-semibold text-[#C4F135]">{feedback}</p>}

          {/* Primary Actions: Story + Media-Only File Share + Real Audio File Share (ZERO Links!) */}
          <div className="space-y-2 pt-1">
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                disabled={!selectedTrack}
                onClick={handlePost}
                className="flex-1 h-11 rounded-full bg-[#C4F135] hover:bg-[#D4FA5E] disabled:opacity-45 text-[#0B0F0C] text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>Posting ke ReFourX Story</span>
              </button>
              <button
                type="button"
                disabled={!selectedTrack}
                onClick={() => void handleDownload916()}
                className="h-11 px-4 rounded-full bg-[#121713] hover:bg-[#171D19] disabled:opacity-45 border border-white/[0.08] text-[#F4F7F4] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-4 h-4 text-[#C4F135]" />
                <span>Bagikan PNG 9:16 (WA/IG)</span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!selectedTrack || exportingAudio}
                onClick={() => void handleShareRealAudioFile('clip')}
                className="h-10 px-3 rounded-full bg-[#121713] hover:bg-[#171D19] disabled:opacity-45 border border-white/[0.08] text-[#F4F7F4] text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FileAudio className="w-3.5 h-3.5 text-[#C4F135]" />
                <span>Kirim Klip Audio {clipDurationSec}d</span>
              </button>
              <button
                type="button"
                disabled={!selectedTrack || exportingAudio}
                onClick={() => void handleShareRealAudioFile('full')}
                className="h-10 px-3 rounded-full bg-[#121713] hover:bg-[#171D19] disabled:opacity-45 border border-white/[0.08] text-[#F4F7F4] text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#C4F135]" />
                <span>Kirim Full Lagu (File)</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
