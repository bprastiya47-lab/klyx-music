import { Capacitor, registerPlugin } from '@capacitor/core';
import type { Track } from '../types/music';
import {
  cleanMediaDisplayArtist,
  cleanMediaDisplayTitle,
  resolveCleanAlbumLabel,
} from '../lib/mediaLifecycle';

export interface KlyxIosNativeAudioPlugin {
  updateNowPlaying(options: {
    title: string;
    artist: string;
    album?: string;
    artworkThumbnailBase64?: string;
    durationSec: number;
    positionSec: number;
    isPlaying: boolean;
    rate?: number;
  }): Promise<{ ok: boolean }>;
  updateLockscreenLyric?(options: {
    activeLine: string;
    prevLine?: string;
    nextLine?: string;
    enabled?: boolean;
  }): Promise<{ ok: boolean }>;
  setEq(options: { enabled: boolean; gains: number[] }): Promise<{ ok: boolean; enabled: boolean; bands?: number }>;
  setBoostPercent(options: { percent: number }): Promise<{
    supported: boolean;
    percent: number;
    gainDb: number;
    limiterThresholdDb?: number;
  }>;
  setAudioSessionActive(options: { active: boolean }): Promise<{ ok: boolean; active: boolean }>;
  getState(): Promise<{
    engine: string;
    isRunning: boolean;
    eqBands?: number;
    boostPercent: number;
    limiterThresholdDb?: number;
    rate: number;
    positionSec: number;
    durationSec: number;
  }>;
  getAudioRoute?(): Promise<{
    type: string;
    productName: string;
    portType?: string;
    isAirPlay?: boolean;
    isUsbDac?: boolean;
  }>;
  presentAirPlayPicker?(): Promise<{ presented: boolean }>;
  addListener(
    eventName: 'remoteCommand' | 'audioRouteChanged',
    listenerFunc: (event: {
      command?: string;
      positionSec?: number;
      reason?: string;
      type?: string;
      productName?: string;
      isAirPlay?: boolean;
      isUsbDac?: boolean;
    }) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

const KlyxIosAudioPlugin = registerPlugin<KlyxIosNativeAudioPlugin>('KlyxAudioEngine');

/**
 * Returns true when running inside a native iOS Capacitor shell with KlyxAudioEnginePlugin available.
 */
export function isNativeIosAudioAvailable(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';
  } catch {
    return false;
  }
}

export function getIosNativeAudioPlugin(): KlyxIosNativeAudioPlugin | null {
  return isNativeIosAudioAvailable() ? KlyxIosAudioPlugin : null;
}

export async function syncIosNativeNowPlaying(params: {
  track: Track;
  positionSec: number;
  durationSec: number;
  isPlaying: boolean;
  rate?: number;
}): Promise<boolean> {
  const plugin = getIosNativeAudioPlugin();
  if (!plugin) return false;
  try {
    const res = await plugin.updateNowPlaying({
      title: cleanMediaDisplayTitle(params.track.title),
      artist: cleanMediaDisplayArtist(params.track.artist),
      album: resolveCleanAlbumLabel(params.track),
      durationSec: Math.max(0, params.durationSec || params.track.duration || 0),
      positionSec: Math.max(0, params.positionSec || 0),
      isPlaying: params.isPlaying,
      rate: params.rate ?? 1,
    });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function updateIosLockscreenLyric(params: {
  activeLine: string;
  prevLine?: string;
  nextLine?: string;
  enabled?: boolean;
}): Promise<boolean> {
  const plugin = getIosNativeAudioPlugin();
  if (!plugin?.updateLockscreenLyric) return false;
  try {
    const res = await plugin.updateLockscreenLyric({
      activeLine: params.activeLine,
      prevLine: params.prevLine || '',
      nextLine: params.nextLine || '',
      enabled: params.enabled !== false,
    });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function applyIosNativeEq(enabled: boolean, gains: readonly number[]): Promise<boolean> {
  const plugin = getIosNativeAudioPlugin();
  if (!plugin) return false;
  try {
    const res = await plugin.setEq({ enabled, gains: [...gains] });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function setIosNativeBoostPercent(
  percent: number
): Promise<{ supported: boolean; percent: number; gainDb: number; limiterThresholdDb?: number } | null> {
  const plugin = getIosNativeAudioPlugin();
  if (!plugin) return null;
  try {
    return await plugin.setBoostPercent({ percent });
  } catch {
    return { supported: false, percent: 100, gainDb: 0 };
  }
}

export async function presentIosAirPlayPicker(): Promise<boolean> {
  const plugin = getIosNativeAudioPlugin();
  if (!plugin?.presentAirPlayPicker) return false;
  try {
    const res = await plugin.presentAirPlayPicker();
    return Boolean(res?.presented);
  } catch {
    return false;
  }
}

export async function getIosAudioRoute(): Promise<{
  type: string;
  productName: string;
  isAirPlay?: boolean;
  isUsbDac?: boolean;
} | null> {
  const plugin = getIosNativeAudioPlugin();
  if (!plugin?.getAudioRoute) return null;
  try {
    return await plugin.getAudioRoute();
  } catch {
    return null;
  }
}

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
