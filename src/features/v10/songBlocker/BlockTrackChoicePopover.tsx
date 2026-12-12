import React from 'react';
import { Ban, Clock, Disc3, Radio, ShieldBan, UserX } from 'lucide-react';
import type { Track } from '../../../types/music';
import type { BlockMode } from './blockerEngine';

interface BlockTrackChoiceMenuProps {
  track: Track;
  onSelectMode: (mode: BlockMode) => void;
  onCancel?: () => void;
}

/**
 * Quick mode choice list rendered inside TrackContextMenu & DynamicIslandPlayer
 * when the user taps "Blokir Lagu" (including 30-day Snooze & Channel block).
 */
export const BlockTrackChoiceMenu: React.FC<BlockTrackChoiceMenuProps> = ({
  track,
  onSelectMode,
  onCancel,
}) => {
  const channelName = (track.channelName || '').trim();
  const showChannelOption =
    channelName.length > 0 && channelName.toLowerCase() !== track.artist.trim().toLowerCase();

  return (
    <div className="p-3.5 space-y-2.5" role="group" aria-label={`Pilih mode blokir ${track.title}`}>
      <div className="flex items-center justify-between gap-2 px-1">
        <div>
          <p className="text-xs font-semibold text-[#F4F7F4]">Pilih Mode Blokir</p>
          <p className="text-[11px] text-[#A1A8A3] mt-0.5 truncate max-w-[260px]">
            {track.title} · {track.artist}
          </p>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[36px] px-2.5 text-xs font-medium text-[#C4F135] hover:underline cursor-pointer whitespace-nowrap"
          >
            Kembali
          </button>
        )}
      </div>

      <div className="space-y-1.5">
        <button
          type="button"
          onClick={() => onSelectMode('snooze_30d')}
          className="w-full min-h-[52px] px-3.5 py-2.5 rounded-2xl bg-amber-400/[0.1] hover:bg-amber-400/[0.18] border border-amber-300/30 text-left flex items-center gap-3 transition-colors cursor-pointer"
        >
          <Clock className="w-4 h-4 text-amber-300 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-amber-100">Snooze Lagu 30 Hari</p>
            <p className="text-[11px] text-amber-200/75 mt-0.5">
              Istirahatkan lagu ini sementara selama 30 hari dari antrean &amp; pencarian
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onSelectMode('track_and_duplicates')}
          className="w-full min-h-[54px] px-3.5 py-2.5 rounded-2xl bg-[#C4F135]/12 hover:bg-[#C4F135]/20 border border-[#C4F135]/35 text-left flex items-center gap-3 transition-colors cursor-pointer"
        >
          <ShieldBan className="w-4 h-4 text-[#C4F135] shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[#F4F7F4]">
              Blokir Lagu &amp; Semua Duplikat
            </p>
            <p className="text-[11px] text-[#A1A8A3] mt-0.5">
              Bawaan · Sembunyikan unggahan ulang, Official Video, Lyrics, &amp; Remastered
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onSelectMode('exact_only')}
          className="w-full min-h-[52px] px-3.5 py-2.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-left flex items-center gap-3 transition-colors cursor-pointer"
        >
          <Disc3 className="w-4 h-4 text-[#A1A8A3] shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-[#F4F7F4]">Versi Ini Saja</p>
            <p className="text-[11px] text-[#A1A8A3] mt-0.5">
              Hanya blokir ID/ISRC trek ini tanpa menyaring versi lain
            </p>
          </div>
        </button>

        {showChannelOption && (
          <button
            type="button"
            onClick={() => onSelectMode('channel')}
            className="w-full min-h-[52px] px-3.5 py-2.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-left flex items-center gap-3 transition-colors cursor-pointer"
          >
            <Radio className="w-4 h-4 text-[#A1A8A3] shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-[#F4F7F4] truncate">
                Blokir Kanal ({channelName})
              </p>
              <p className="text-[11px] text-[#A1A8A3] mt-0.5">
                Lewati semua unggahan dari kanal ini di pencarian &amp; antrean otomatis
              </p>
            </div>
          </button>
        )}

        <button
          type="button"
          onClick={() => onSelectMode('artist')}
          className="w-full min-h-[52px] px-3.5 py-2.5 rounded-2xl bg-rose-500/[0.08] hover:bg-rose-500/[0.15] border border-rose-400/20 text-left flex items-center gap-3 transition-colors cursor-pointer"
        >
          <UserX className="w-4 h-4 text-rose-400 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-rose-200 truncate">
              Blokir Artis ({track.artist})
            </p>
            <p className="text-[11px] text-rose-200/70 mt-0.5">
              Sembunyikan dan lewati seluruh lagu dari artis ini
            </p>
          </div>
        </button>
      </div>
    </div>
  );
};

export const BlockTrackIcon = Ban;
