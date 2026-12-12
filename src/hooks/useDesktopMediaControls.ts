import { useEffect } from 'react';

export interface DesktopMediaControlCallbacks {
  onTogglePlay: () => void;
  onPlay?: () => void;
  onPause?: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onStop: () => void;
  onSeekBy: (deltaSec: number) => void;
  onAdjustVolume: (delta: number) => void;
  onToggleMute: () => void;
  onToggleQueue?: () => void;
}

/**
 * Connects Electron tray/thumbar/globalShortcut + Linux MPRIS2 + Windows SMTC media commands
 * AND standard desktop keyboard shortcuts (Space, ArrowLeft/Right, Shift+Arrow, Up/Down, M, Q).
 */
export function useDesktopMediaControls(callbacks: DesktopMediaControlCallbacks): void {
  useEffect(() => {
    const unsubscribeDesktop = window.taktDesktop?.onMediaCommand?.((cmd) => {
      switch (cmd) {
        case 'toggle':
          callbacks.onTogglePlay();
          break;
        case 'play':
          if (callbacks.onPlay) callbacks.onPlay();
          else callbacks.onTogglePlay();
          break;
        case 'pause':
          if (callbacks.onPause) callbacks.onPause();
          else callbacks.onTogglePlay();
          break;
        case 'next':
          callbacks.onNext();
          break;
        case 'prev':
          callbacks.onPrevious();
          break;
        case 'stop':
          callbacks.onStop();
          break;
        default:
          break;
      }
    });

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      switch (e.key) {
        case ' ':
          e.preventDefault();
          callbacks.onTogglePlay();
          break;
        case 'ArrowRight':
          e.preventDefault();
          if (e.shiftKey) callbacks.onNext();
          else callbacks.onSeekBy(5);
          break;
        case 'ArrowLeft':
          e.preventDefault();
          if (e.shiftKey) callbacks.onPrevious();
          else callbacks.onSeekBy(-5);
          break;
        case 'ArrowUp':
          e.preventDefault();
          callbacks.onAdjustVolume(0.05);
          break;
        case 'ArrowDown':
          e.preventDefault();
          callbacks.onAdjustVolume(-0.05);
          break;
        case 'm':
        case 'M':
          callbacks.onToggleMute();
          break;
        case 'q':
        case 'Q':
          callbacks.onToggleQueue?.();
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      unsubscribeDesktop?.();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [callbacks]);
}
