import type { Track } from '../types/music';

export type IosPlaybackStage = 'searching' | 'awaiting-tap' | 'loading' | 'playing' | 'error';

const IOS_NOTE_STORAGE_KEY = 'takt_ios_youtube_screen_note_v1';

export function isIosSafariOrStandalone(userAgent?: string): boolean {
  const ua =
    userAgent ??
    (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  if (!ua) return false;
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  // iPadOS 13+ desktop Safari UA
  if (
    typeof navigator !== 'undefined' &&
    /Macintosh/i.test(ua) &&
    navigator.maxTouchPoints > 1
  ) {
    return true;
  }
  return false;
}

export function shouldForceVisibleYouTubeIframe(
  isIos: boolean,
  youtubeVideoActive: boolean
): boolean {
  return isIos && youtubeVideoActive;
}

export function shouldSuppressTimeoutForStage(stage: IosPlaybackStage): boolean {
  return stage === 'awaiting-tap';
}

export function getIosStageLabel(stage: IosPlaybackStage): string {
  switch (stage) {
    case 'searching':
      return 'Mencari sumber…';
    case 'awaiting-tap':
      return 'Menunggu ketukan';
    case 'loading':
      return 'Memuat audio…';
    case 'playing':
      return 'Memutar';
    case 'error':
      return 'Gagal memuat';
  }
}

export function hasDismissedIosScreenNote(): boolean {
  try {
    return localStorage.getItem(IOS_NOTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function dismissIosScreenNote(): void {
  try {
    localStorage.setItem(IOS_NOTE_STORAGE_KEY, '1');
  } catch {
    // Ignore storage quota errors
  }
}

const IOS_FULL_NATIVE_WEB_SOURCES = new Set(['audius', 'jamendo', 'archive', 'radio', 'local']);

/**
 * On iOS Web App, prioritizes sources that play full background audio via native HTMLAudioElement
 * (Audius, Jamendo, Internet Archive, Radio, Local) ahead of YouTube IFrame.
 */
export function prioritizeIosPlayableTracks(tracks: Track[], isIos: boolean): Track[] {
  if (!isIos || tracks.length <= 1) return tracks;
  return [...tracks].sort((a, b) => {
    const aDirect = IOS_FULL_NATIVE_WEB_SOURCES.has(a.source) && Boolean(a.streamUrl) ? 0 : 1;
    const bDirect = IOS_FULL_NATIVE_WEB_SOURCES.has(b.source) && Boolean(b.streamUrl) ? 0 : 1;
    return aDirect - bDirect;
  });
}
