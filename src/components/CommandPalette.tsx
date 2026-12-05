import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Car,
  Command,
  Disc3,
  Flame,
  Gamepad2,
  Headphones,
  MessageCircle,
  Mic,
  Music2,
  Palette,
  Radio,
  Search,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react';

export interface CommandAction {
  id: string;
  label: string;
  subtitle: string;
  category: 'Pemutar & Audio' | 'Studio & Lirik' | 'Sosial & Lingkar' | 'Pengaturan';
  shortcut?: string;
  icon: React.ReactNode;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  actions: CommandAction[];
}

/**
 * TAKT v4.0 OMEGA Command Palette (Ctrl+K / Cmd+K) — Progressive Disclosure Hub.
 * Keeps the main screen calm and uncluttered while giving instant 1-keystroke access
 * to DSP Pro, TAKT Studio, Chords, Ambience Mixer, Driving Mode, DM, Quiz, and Settings.
 */
export const CommandPalette: React.FC<CommandPaletteProps> = ({ open, onClose, actions }) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.subtitle.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
    );
  }, [actions, query]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="KLYX Hub & Command Palette"
      className="fixed inset-0 z-[90] flex items-start justify-center pt-[12vh] px-4 bg-black/70 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-3xl bg-[#141414] border border-white/[0.10] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/[0.08]">
          <Search className="w-4 h-4 text-[var(--takt-accent,#FFFFFF)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari fitur KLYX (EQ 10-Band, KLYX Studio, DM, Driving Mode, Quiz)..."
            className="flex-1 bg-transparent text-sm text-[var(--bone,#FFFFFF)] placeholder:text-white/40 focus:outline-none"
          />
          <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.06] font-mono text-[10px] text-white/50">
            <Command className="w-3 h-3" /> K
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup KLYX Hub"
            className="w-8 h-8 rounded-full flex items-center justify-center text-white/60 hover:text-white hover:bg-white/[0.08] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-xs text-white/45">
              Tidak ada fitur yang cocok dengan "{query}".
            </p>
          ) : (
            filtered.map((action) => (
              <button
                key={action.id}
                type="button"
                onClick={() => {
                  onClose();
                  action.onSelect();
                }}
                className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-left hover:bg-white/[0.06] transition-colors cursor-pointer group"
              >
                <div className="w-9 h-9 rounded-xl bg-white/[0.05] group-hover:bg-[var(--takt-accent,#FFFFFF)]/15 text-[var(--takt-accent,#FFFFFF)] flex items-center justify-center shrink-0">
                  {action.icon}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-[var(--bone,#FFFFFF)] truncate">
                    {action.label}
                  </p>
                  <p className="text-[11px] text-white/50 truncate">{action.subtitle}</p>
                </div>
                <span className="text-[10px] font-mono text-white/40 shrink-0">
                  {action.shortcut || action.category}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export const TAKT_HUB_ICONS = {
  Sliders,
  Sparkles,
  Music2,
  Headphones,
  Car,
  MessageCircle,
  Flame,
  Gamepad2,
  Mic,
  Radio,
  Disc3,
  Palette,
};
