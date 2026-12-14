import React, { useEffect, useRef, useState } from 'react';
import {
  GripHorizontal,
  Heart,
  Maximize2,
  Mic,
  Pause,
  Pin,
  PinOff,
  Play,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import {
  dispatchWidgetAction,
  getCurrentWidgetSnapshot,
  useWidgetPrefs,
  useWidgetSnapshot,
  type WidgetActionType,
  type WidgetSnapshot,
} from '../features/v10/widgets/widgetBridge';

interface DesktopMiniWidgetProps {
  mode: 'electron-window' | 'web-floating';
  onClose?: () => void;
  onFocusMain?: () => void;
}

const MiniWidgetArtwork: React.FC<{ src: string; title: string }> = ({ src, title }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#151C17] select-none">
        <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true">
          <path
            d="M5 5L19 19M19 5L5 19"
            stroke="#C4F135"
            strokeWidth="2.6"
            strokeLinecap="square"
          />
        </svg>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={title || 'Cover Album ReFourX'}
      onError={() => setFailed(true)}
      className="h-12 w-12 shrink-0 rounded-xl border border-white/10 object-cover select-none"
      draggable={false}
    />
  );
};

export const DesktopMiniWidget: React.FC<DesktopMiniWidgetProps> = ({
  mode,
  onClose,
  onFocusMain,
}) => {
  const storeSnapshot = useWidgetSnapshot();
  const [electronSnapshot, setElectronSnapshot] = useState<WidgetSnapshot>(() =>
    getCurrentWidgetSnapshot()
  );
  const [prefs] = useWidgetPrefs();

  // Floating position state for Web preview mode (bottom-right default, draggable via pointer capture)
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragOriginRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const [webPos, setWebPos] = useState<{ x: number; y: number } | null>(null);
  const [alwaysOnTop, setAlwaysOnTop] = useState(true);

  const snapshot = mode === 'electron-window' ? electronSnapshot : storeSnapshot;

  useEffect(() => {
    if (mode !== 'electron-window') return;
    document.documentElement.classList.add('rfx-mini-widget-transparent');
    document.body.classList.add('rfx-mini-widget-transparent');

    const unsub = window.taktDesktop?.onWidgetState?.((next) => {
      if (next && typeof next === 'object') {
        setElectronSnapshot(next as WidgetSnapshot);
      }
    });
    return () => {
      unsub?.();
      document.documentElement.classList.remove('rfx-mini-widget-transparent');
      document.body.classList.remove('rfx-mini-widget-transparent');
    };
  }, [mode]);

  const triggerAction = (action: WidgetActionType) => {
    if (mode === 'electron-window' && window.taktDesktop?.sendWidgetAction) {
      void window.taktDesktop.sendWidgetAction({
        action,
        source: 'desktop_widget',
        timestamp: Date.now(),
      });
      return;
    }
    dispatchWidgetAction({
      action,
      source: 'web_preview',
      timestamp: Date.now(),
    });
  };

  const handleClose = () => {
    if (mode === 'electron-window') {
      void window.taktDesktop?.setMiniWidgetOpen?.(false);
      return;
    }
    onClose?.();
  };

  const handleFocusMain = () => {
    if (mode === 'electron-window') {
      void window.taktDesktop?.focusMainWindow?.();
      return;
    }
    onFocusMain?.();
  };

  const handleToggleAlwaysOnTop = () => {
    const next = !alwaysOnTop;
    setAlwaysOnTop(next);
    if (mode === 'electron-window') {
      void window.taktDesktop?.setMiniWidgetAlwaysOnTop?.(next);
    } else {
      void window.taktDesktop?.setAlwaysOnTop?.(next);
    }
  };

  const handleDragPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (mode !== 'web-floating') return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('button')) return;

    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    dragOriginRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      origX: rect.left,
      origY: rect.top,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleDragPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (mode !== 'web-floating' || !dragOriginRef.current) return;
    const el = containerRef.current;
    if (!el) return;
    const { startX, startY, origX, origY } = dragOriginRef.current;
    const maxX = Math.max(8, window.innerWidth - el.offsetWidth - 8);
    const maxY = Math.max(8, window.innerHeight - el.offsetHeight - 8);
    const nextX = Math.max(8, Math.min(maxX, origX + (event.clientX - startX)));
    const nextY = Math.max(8, Math.min(maxY, origY + (event.clientY - startY)));
    setWebPos({ x: nextX, y: nextY });
  };

  const handleDragPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragOriginRef.current) {
      dragOriginRef.current = null;
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore if pointer already released
      }
    }
  };

  const coverSrc = snapshot.artworkThumbnailBase64
    ? snapshot.artworkThumbnailBase64.startsWith('data:')
      ? snapshot.artworkThumbnailBase64
      : `data:image/jpeg;base64,${snapshot.artworkThumbnailBase64}`
    : snapshot.artworkUrl || '';
  const showLyricStrip = prefs.desktopMiniWidgetShowLyrics && Boolean(snapshot.activeLyricLine?.trim());
  const accentColor = snapshot.accentHex || '#C4F135';
  const webOpacity = Math.max(0.65, Math.min(1, prefs.desktopMiniWidgetOpacity || 0.94));

  const wrapperClasses =
    mode === 'electron-window'
      ? 'h-screen w-screen p-1.5 select-none overflow-hidden bg-transparent'
      : 'fixed z-[75] w-[356px] max-w-[calc(100vw-24px)] select-none';

  const cardClasses =
    'relative flex flex-col justify-between rounded-2xl border border-white/15 bg-[#0B0F0C]/95 text-[#F4F7F5] shadow-[0_18px_48px_rgba(0,0,0,0.68)] backdrop-blur-xl overflow-hidden';

  return (
    <div
      ref={containerRef}
      className={wrapperClasses}
      style={
        mode === 'web-floating'
          ? webPos
            ? { left: `${webPos.x}px`, top: `${webPos.y}px`, opacity: webOpacity }
            : { right: '20px', bottom: '104px', opacity: webOpacity }
          : undefined
      }
      data-testid="desktop-mini-widget"
    >
      <div className={cardClasses}>
        {/* Subtle 2px top aura accent line */}
        <div
          className="h-[2px] w-full shrink-0"
          style={{ backgroundColor: accentColor }}
          aria-hidden="true"
        />

        {/* Drag header bar */}
        <div
          onPointerDown={handleDragPointerDown}
          onPointerMove={handleDragPointerMove}
          onPointerUp={handleDragPointerUp}
          onPointerCancel={handleDragPointerUp}
          className={`flex items-center justify-between px-3 pt-2 pb-1 ${
            mode === 'electron-window' ? 'rfx-drag-region' : 'cursor-grab active:cursor-grabbing'
          }`}
        >
          <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.14em] uppercase text-zinc-400">
            <GripHorizontal className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
            <span>ReFourX Mini</span>
          </div>
          <div className="rfx-no-drag flex items-center gap-1">
            <button
              type="button"
              onClick={handleToggleAlwaysOnTop}
              className={`flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
                alwaysOnTop
                  ? 'text-[#C4F135] hover:bg-white/10'
                  : 'text-zinc-400 hover:bg-white/10 hover:text-white'
              }`}
              title={alwaysOnTop ? 'Selalu di Atas Aktif (Klik untuk lepas)' : 'Sematkan Selalu di Atas'}
              aria-label={alwaysOnTop ? 'Lepas Selalu di Atas' : 'Sematkan Selalu di Atas'}
              aria-pressed={alwaysOnTop}
            >
              {alwaysOnTop ? <Pin className="h-3 w-3" /> : <PinOff className="h-3 w-3" />}
            </button>
            <button
              type="button"
              onClick={handleFocusMain}
              className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
              title="Buka Jendela Utama ReFourX"
              aria-label="Buka Jendela Utama ReFourX"
            >
              <Maximize2 className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
              title="Tutup Mini-Widget"
              aria-label="Tutup Mini-Widget"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Main track + controls row */}
        <div className="flex items-center gap-2.5 px-3 pb-2.5">
          <MiniWidgetArtwork src={coverSrc} title={snapshot.title} />

          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-bold leading-tight text-white">
              {snapshot.title || 'ReFourX Music'}
            </p>
            <p
              className={`mt-0.5 truncate text-[11px] leading-tight ${
                snapshot.voiceListening ? 'font-semibold text-[#C4F135]' : 'text-zinc-400'
              }`}
            >
              {snapshot.voiceListening
                ? 'Asisten Leo mendengarkan...'
                : snapshot.artist || 'Siap diputar'}
            </p>
          </div>

          {/* Transport + Like + Mic Leo */}
          <div className="rfx-no-drag flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => triggerAction('ACTION_LIKE')}
              className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                snapshot.isLiked
                  ? 'text-[#C4F135] hover:bg-white/10'
                  : 'text-zinc-400 hover:bg-white/10 hover:text-white'
              }`}
              title={snapshot.isLiked ? 'Hapus dari Favorit' : 'Simpan ke Favorit'}
              aria-label={snapshot.isLiked ? 'Hapus dari Favorit' : 'Simpan ke Favorit'}
            >
              <Heart className="h-3.5 w-3.5" fill={snapshot.isLiked ? 'currentColor' : 'none'} />
            </button>

            <button
              type="button"
              onClick={() => triggerAction('ACTION_PREV')}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-200 transition-colors hover:bg-white/10 hover:text-white"
              title="Lagu Sebelumnya"
              aria-label="Lagu Sebelumnya"
            >
              <SkipBack className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => triggerAction('ACTION_PLAY_PAUSE')}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#171F1A] text-white transition-colors hover:bg-[#202B24]"
              title={snapshot.isPlaying ? 'Jeda' : 'Putar'}
              aria-label={snapshot.isPlaying ? 'Jeda' : 'Putar'}
            >
              {snapshot.isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 translate-x-[1px] fill-current" />
              )}
            </button>

            <button
              type="button"
              onClick={() => triggerAction('ACTION_NEXT')}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-200 transition-colors hover:bg-white/10 hover:text-white"
              title="Lagu Berikutnya"
              aria-label="Lagu Berikutnya"
            >
              <SkipForward className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => triggerAction('ACTION_SUMMON_X')}
              className={`ml-0.5 flex h-9 w-9 items-center justify-center rounded-xl bg-[#C4F135] text-[#0B0F0C] font-bold transition-transform active:scale-95 ${
                snapshot.voiceListening ? 'ring-2 ring-white/80' : 'hover:brightness-105'
              }`}
              title="Panggil Asisten Suara Leo (Ctrl+Shift+X)"
              aria-label="Panggil Asisten Suara Leo"
            >
              <Mic className="h-4 w-4 stroke-[2.4]" />
            </button>
          </div>
        </div>

        {/* Optional Live Synced Lyric Strip */}
        {showLyricStrip && (
          <div className="border-t border-white/10 bg-[#111713] px-3 py-1.5">
            <p className="truncate text-[11px] font-medium text-[#C4F135]">
              {snapshot.activeLyricLine}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default DesktopMiniWidget;
