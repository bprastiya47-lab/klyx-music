import React, { useState } from 'react';
import { Clock, Filter, Plus, Radio, ShieldBan, Timer, Trash2, Unlock, UserX } from 'lucide-react';
import {
  DEFAULT_KEYWORD_BLOCK_PRESETS,
  getSnoozeRemainingDays,
  useBlockedTracks,
  type BlockMode,
} from './blockerEngine';

function formatBlockModeLabel(mode: BlockMode, snoozeDaysLeft?: number | null): string {
  if (mode === 'artist') return 'Blokir Artis';
  if (mode === 'channel') return 'Blokir Kanal';
  if (mode === 'keyword') return 'Pola Kata Kunci Judul';
  if (mode === 'duration_range') return 'Filter Durasi Ekstrem';
  if (mode === 'snooze_30d') {
    return typeof snoozeDaysLeft === 'number'
      ? `Snooze · sisa ${snoozeDaysLeft} hari`
      : 'Snooze 30 Hari';
  }
  if (mode === 'exact_only') return 'Versi Ini Saja';
  return 'Lagu & Semua Duplikat';
}

interface BlockedTracksSettingsSectionProps {
  onNotify?: (message: string) => void;
}

/**
 * SettingsModal management panel: "Daftar Lagu & Artis Diblokir"
 * Supports tracks/duplicates, 30-day Snooze, artists, channels, title keyword patterns,
 * and extreme duration range filters.
 */
export const BlockedTracksSettingsSection: React.FC<BlockedTracksSettingsSectionProps> = ({
  onNotify,
}) => {
  const {
    entries,
    totalDuplicateHits,
    blockByKeyword,
    blockByChannel,
    blockByDurationRange,
    unblockEntry,
    clearAllBlockedEntries,
  } = useBlockedTracks();

  const [ruleType, setRuleType] = useState<'keyword' | 'channel'>('keyword');
  const [ruleInput, setRuleInput] = useState('');

  const extremeDurationActive = entries.some((e) => e.mode === 'duration_range');

  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = ruleInput.trim();
    if (!trimmed) return;
    if (ruleType === 'keyword') {
      const added = blockByKeyword(trimmed);
      if (added) {
        onNotify?.(`Kata kunci "${added.title}" ditambahkan ke filter blokir.`);
        setRuleInput('');
      }
    } else {
      const added = blockByChannel(trimmed);
      if (added) {
        onNotify?.(`Kanal "${added.title}" diblokir dari pencarian & antrean.`);
        setRuleInput('');
      }
    }
  };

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
              Daftar Lagu, Kata Kunci &amp; Artis Diblokir
            </h3>
          </div>
          <p className="text-xs text-[#A1A8A3] mt-1">
            Aturan blokir dan Snooze 30 hari diterapkan seragam di Pencarian, Antrean Otomatis, Beranda, dan Mode Anak.
          </p>
        </div>
        {entries.length > 0 && (
          <button
            type="button"
            onClick={() => {
              clearAllBlockedEntries();
              onNotify?.('Seluruh daftar blokir lagu, kata kunci, dan artis telah dibersihkan.');
            }}
            className="min-h-[40px] px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-rose-300 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Bersihkan</span>
          </button>
        )}
      </div>

      {/* Quick Keyword Pattern Presets & Extreme Duration Toggle */}
      <div className="rounded-xl bg-[#0B0F0C] border border-white/[0.06] p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A1A8A3] inline-flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-[#C4F135]" />
            Filter Cepat Pola Judul &amp; Durasi
          </span>
          <button
            type="button"
            onClick={() => {
              const existingDur = entries.find((e) => e.mode === 'duration_range');
              if (existingDur) {
                unblockEntry(existingDur.id);
                onNotify?.('Filter durasi ekstrem dimatikan.');
              } else {
                blockByDurationRange(60, 900, 'Durasi ekstrem (< 1 mnt atau > 15 mnt)');
                onNotify?.('Filter durasi ekstrem (< 1 menit atau > 15 menit) diaktifkan.');
              }
            }}
            className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              extremeDurationActive
                ? 'bg-[#C4F135]/15 border-[#C4F135]/40 text-[#C4F135]'
                : 'bg-white/[0.04] border-white/[0.08] text-[#A1A8A3] hover:text-[#F4F7F4]'
            }`}
          >
            <Timer className="w-3.5 h-3.5" />
            <span>
              {extremeDurationActive ? 'Durasi Ekstrem: Aktif' : 'Blokir Durasi <1m / >15m'}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {DEFAULT_KEYWORD_BLOCK_PRESETS.map((preset) => {
            const activeEntry = entries.find(
              (e) =>
                e.mode === 'keyword' &&
                (e.keywordPattern || e.title).toLowerCase() === preset.toLowerCase()
            );
            return (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  if (activeEntry) {
                    unblockEntry(activeEntry.id);
                    onNotify?.(`Filter kata kunci "${preset}" dinonaktifkan.`);
                  } else {
                    blockByKeyword(preset);
                    onNotify?.(`Lagu dengan kata kunci "${preset}" kini diblokir otomatis.`);
                  }
                }}
                className={`min-h-[32px] px-2.5 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                  activeEntry
                    ? 'bg-[#C4F135]/15 border-[#C4F135]/40 text-[#C4F135]'
                    : 'bg-white/[0.04] border-white/[0.08] text-[#A1A8A3] hover:text-[#F4F7F4]'
                }`}
              >
                {activeEntry ? `✓ ${preset}` : `+ ${preset}`}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleAddRule} className="flex flex-wrap sm:flex-nowrap items-center gap-2 pt-1">
          <div className="inline-flex rounded-xl bg-white/[0.04] border border-white/[0.08] p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setRuleType('keyword')}
              className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                ruleType === 'keyword'
                  ? 'bg-[#C4F135] text-[#0B0F0C]'
                  : 'text-[#A1A8A3] hover:text-[#F4F7F4]'
              }`}
            >
              Kata Kunci
            </button>
            <button
              type="button"
              onClick={() => setRuleType('channel')}
              className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                ruleType === 'channel'
                  ? 'bg-[#C4F135] text-[#0B0F0C]'
                  : 'text-[#A1A8A3] hover:text-[#F4F7F4]'
              }`}
            >
              Kanal
            </button>
          </div>
          <input
            type="text"
            value={ruleInput}
            onChange={(e) => setRuleInput(e.target.value)}
            placeholder={
              ruleType === 'keyword'
                ? 'Tambah pola judul (mis. karaoke, 8d audio)...'
                : 'Tambah nama kanal untuk diblokir...'
            }
            className="flex-1 min-w-[160px] min-h-[38px] px-3 rounded-xl bg-[#121713] border border-white/[0.1] text-xs text-[#F4F7F4] placeholder:text-[#A1A8A3]/70 focus:outline-none focus:border-[#C4F135]"
          />
          <button
            type="submit"
            disabled={!ruleInput.trim()}
            className="min-h-[38px] px-3 rounded-xl bg-[#C4F135] text-[#0B0F0C] disabled:opacity-40 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah</span>
          </button>
        </form>
      </div>

      {/* Clean unboxed editorial metrics line */}
      <div className="flex flex-wrap items-center gap-2 text-xs text-[#A1A8A3] font-mono tabular-nums">
        <span>{entries.length} aturan &amp; entri aktif</span>
        <span aria-hidden="true">·</span>
        <span className="text-[#C4F135]">{totalDuplicateHits} duplikat ikut terblokir</span>
      </div>

      {entries.length === 0 ? (
        <div className="rounded-xl bg-[#0B0F0C] border border-white/[0.06] px-4 py-5 text-center">
          <p className="text-xs text-[#A1A8A3]">
            Belum ada lagu, kata kunci, atau artis yang diblokir. Gunakan menu opsi lagu atau ucapkan{' '}
            <span className="text-[#F4F7F4] font-medium">&ldquo;X, blokir lagu ini&rdquo;</span>.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-white/[0.06] rounded-xl bg-[#0B0F0C] border border-white/[0.06] overflow-hidden max-h-72 overflow-y-auto">
          {entries.map((entry) => {
            const snoozeDaysLeft = getSnoozeRemainingDays(entry);
            return (
              <div
                key={entry.id}
                className="px-3.5 py-3 flex items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    {entry.mode === 'artist' ? (
                      <UserX className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    ) : entry.mode === 'snooze_30d' ? (
                      <Clock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    ) : entry.mode === 'channel' ? (
                      <Radio className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                    ) : entry.mode === 'keyword' ? (
                      <Filter className="w-3.5 h-3.5 text-[#C4F135] shrink-0" />
                    ) : entry.mode === 'duration_range' ? (
                      <Timer className="w-3.5 h-3.5 text-[#C4F135] shrink-0" />
                    ) : (
                      <ShieldBan className="w-3.5 h-3.5 text-[#C4F135] shrink-0" />
                    )}
                    <p className="text-sm font-medium text-[#F4F7F4] truncate">
                      {entry.mode === 'artist' ? entry.artist : entry.title}
                    </p>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#A1A8A3]">
                    {entry.mode !== 'artist' &&
                      entry.mode !== 'channel' &&
                      entry.mode !== 'keyword' &&
                      entry.mode !== 'duration_range' && (
                        <>
                          <span className="truncate max-w-[160px]">{entry.artist}</span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                    <span>{formatBlockModeLabel(entry.mode, snoozeDaysLeft)}</span>
                    {(entry.mode === 'track_and_duplicates' || entry.mode === 'snooze_30d') &&
                      entry.matchedDuplicateCount > 0 && (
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
            );
          })}
        </div>
      )}
    </section>
  );
};
