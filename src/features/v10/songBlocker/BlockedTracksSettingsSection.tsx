import React from 'react';
import { ShieldBan, Trash2, Unlock, UserX } from 'lucide-react';
import { useBlockedTracks, type BlockMode } from './blockerEngine';

function formatBlockModeLabel(mode: BlockMode): string {
  if (mode === 'artist') return 'Blokir Artis';
  if (mode === 'exact_only') return 'Versi Ini Saja';
  return 'Lagu & Semua Duplikat';
}

interface BlockedTracksSettingsSectionProps {
  onNotify?: (message: string) => void;
}

/**
 * SettingsModal management panel: "Daftar Lagu & Artis Diblokir"
 * Shows each blocked track/artist, auto-blocked duplicate count (tabular-nums), and 1-tap Buka Blokir.
 */
export const BlockedTracksSettingsSection: React.FC<BlockedTracksSettingsSectionProps> = ({
  onNotify,
}) => {
  const { entries, totalDuplicateHits, unblockEntry, clearAllBlockedEntries } = useBlockedTracks();

  return (
    <section
      aria-label="Daftar Lagu dan Artis Diblokir"
      className="rounded-2xl bg-[#121713] border border-white/[0.08] p-4 space-y-3.5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <ShieldBan className="w-4 h-4 text-[#C4F135] shrink-0" />
            <h3 className="text-sm font-semibold text-[#F4F7F4]">
              Daftar Lagu &amp; Artis Diblokir
            </h3>
          </div>
          <p className="text-xs text-[#A1A8A3] mt-1">
            Lagu terblokir dan seluruh duplikat otomatisnya (kemiripan &ge;88%, selisih durasi &le;4d) disembunyikan dari Beranda, Pencarian, dan dilewati otomatis saat diputar.
          </p>
        </div>
        {entries.length > 0 && (
          <button
            type="button"
            onClick={() => {
              clearAllBlockedEntries();
              onNotify?.('Seluruh daftar blokir lagu dan artis telah dibersihkan.');
            }}
            className="min-h-[40px] px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-rose-300 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Bersihkan</span>
          </button>
        )}
      </div>

      {/* Clean unboxed editorial metrics line */}
      <div className="flex flex-wrap items-center gap-2 text-xs text-[#A1A8A3] font-mono tabular-nums">
        <span>{entries.length} entri diblokir</span>
        <span aria-hidden="true">·</span>
        <span className="text-[#C4F135]">{totalDuplicateHits} duplikat ikut terblokir</span>
      </div>

      {entries.length === 0 ? (
        <div className="rounded-xl bg-[#0B0F0C] border border-white/[0.06] px-4 py-5 text-center">
          <p className="text-xs text-[#A1A8A3]">
            Belum ada lagu atau artis yang diblokir. Gunakan menu opsi lagu atau ucapkan{' '}
            <span className="text-[#F4F7F4] font-medium">&ldquo;X, blokir lagu ini&rdquo;</span>.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-white/[0.06] rounded-xl bg-[#0B0F0C] border border-white/[0.06] overflow-hidden max-h-72 overflow-y-auto">
          {entries.map((entry) => (
            <div
              key={entry.id}
              className="px-3.5 py-3 flex items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 min-w-0">
                  {entry.mode === 'artist' ? (
                    <UserX className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  ) : (
                    <ShieldBan className="w-3.5 h-3.5 text-[#C4F135] shrink-0" />
                  )}
                  <p className="text-sm font-medium text-[#F4F7F4] truncate">
                    {entry.mode === 'artist' ? entry.artist : entry.title}
                  </p>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#A1A8A3]">
                  {entry.mode !== 'artist' && (
                    <>
                      <span className="truncate max-w-[160px]">{entry.artist}</span>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
                  <span>{formatBlockModeLabel(entry.mode)}</span>
                  {entry.mode === 'track_and_duplicates' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-[#C4F135]">
                        {entry.matchedDuplicateCount} duplikat terblokir
                      </span>
                    </>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  const ok = unblockEntry(entry.id);
                  if (ok) {
                    onNotify?.(
                      `Blokir dibuka untuk ${entry.mode === 'artist' ? entry.artist : entry.title}.`
                    );
                  }
                }}
                className="min-h-[44px] px-3 rounded-xl bg-white/[0.06] hover:bg-[#C4F135] hover:text-[#0B0F0C] border border-white/[0.08] text-xs font-semibold text-[#F4F7F4] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>Buka Blokir</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
