/**
 * ReFourX v11 Native Android Voice, TTS & Standalone On-Device Bridge
 *
 * Bridges JavaScript <-> Capacitor TaktPlayerPlugin <-> ReFourXVoiceService & TaktStreamResolver:
 * - Screen-off & foreground hands-free voice ("Halo Leo" / "Hey Leo" + alias "Halo X" + TWS button + Orb tap)
 * - Native Android TextToSpeech with automatic 15% audio ducking
 * - On-device NewPipeExtractor catalog search & direct OkHttp LRCLIB lyrics (zero Vercel server)
 */

import { Capacitor } from '@capacitor/core';
import { readSafeStorage, writeSafeStorage } from '../../../utils/safeStorage';
import { loadLeoNoSleepEnabled, type VoiceAudioRouteInfo } from './voiceEngine';
import { loadLeoVoiceGender, type LeoVoiceGender } from './leoVoiceProfile';

const SCREEN_OFF_VOICE_KEY = 'refourx_voice_screen_off_v1';

export interface NativeScreenOffVoiceStatus {
  supported: boolean;
  standbyEnabled: boolean;
  standbyRunning: boolean;
  listening: boolean;
  hasMicPermission: boolean;
  ignoringBatteryOptimizations?: boolean;
  noSleepEnabled?: boolean;
  audioRoute: 'bluetooth_tws' | 'wired_headset' | 'speaker';
  phase?: string;
}

export interface NativeVoiceCommandEvent {
  rawTranscript: string;
  commandType: string;
  query: string;
  language: 'id-ID' | 'en-US';
  handledNatively: boolean;
  timestamp: number;
}

export interface NativeAndroidCatalogItem {
  videoId: string;
  title: string;
  artist: string;
  channelName?: string;
  duration?: number;
  artworkUrl?: string;
}

export interface NativeAndroidLyricsCandidate {
  id?: number;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  syncedLyrics?: string;
  plainLyrics?: string;
}

export interface NativeAndroidLyricsResult {
  found: boolean;
  source?: string;
  syncedLyrics?: string;
  plainLyrics?: string;
  instrumental?: boolean;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  candidates?: NativeAndroidLyricsCandidate[];
}

interface TaktPlayerVoicePlugin {
  startScreenOffVoiceStandby?: (opts: {
    language?: string;
    voiceGender?: LeoVoiceGender;
    noSleep?: boolean;
  }) => Promise<{
    started?: boolean;
    permissionRequested?: boolean;
    hasMicPermission?: boolean;
    standbyRunning?: boolean;
    ignoringBatteryOptimizations?: boolean;
    noSleepEnabled?: boolean;
    audioRoute?: string;
  }>;
  setNativeVoiceGender?: (opts: { voiceGender: LeoVoiceGender }) => Promise<{
    ok?: boolean;
    voiceGender?: string;
  }>;
  setNativeVoiceNoSleep?: (opts: { enabled: boolean }) => Promise<{
    ok?: boolean;
    noSleepEnabled?: boolean;
  }>;
  stopScreenOffVoiceStandby?: () => Promise<{ stopped?: boolean; standbyRunning?: boolean }>;
  triggerNativeVoiceListening?: (opts: {
    source?: string;
    language?: string;
  }) => Promise<{ triggered?: boolean; permissionRequested?: boolean; audioRoute?: string }>;
  cancelNativeVoiceListening?: () => Promise<{ cancelled?: boolean }>;
  getScreenOffVoiceStatus?: () => Promise<{
    supported?: boolean;
    standbyEnabled?: boolean;
    standbyRunning?: boolean;
    listening?: boolean;
    hasMicPermission?: boolean;
    ignoringBatteryOptimizations?: boolean;
    noSleepEnabled?: boolean;
    audioRoute?: string;
  }>;
  isIgnoringBatteryOptimizations?: () => Promise<{ ignoring?: boolean }>;
  requestBatteryOptimizationExemption?: () => Promise<{ requested?: boolean; ignoring?: boolean }>;
  openAppSettings?: () => Promise<void>;
  speakNativeTts?: (opts: {
    text: string;
    language?: string;
    volume?: number;
    rate?: number;
    voiceGender?: LeoVoiceGender;
  }) => Promise<{ spoken?: boolean; reason?: string }>;
  stopNativeTts?: () => Promise<{ stopped?: boolean }>;
  searchNativeCatalog?: (opts: {
    query: string;
    limit?: number;
  }) => Promise<{ items?: NativeAndroidCatalogItem[]; source?: string; error?: string }>;
  fetchNativeLyrics?: (opts: {
    title: string;
    artist?: string;
    album?: string;
    durationSec?: number;
  }) => Promise<NativeAndroidLyricsResult>;
  addListener?: (
    eventName: string,
    listenerFunc: (payload: Record<string, unknown>) => void
  ) => Promise<{ remove: () => Promise<void> }>;
}

function getNativeTaktPlayerPlugin(): TaktPlayerVoicePlugin | null {
  try {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
      return null;
    }
    const plugins = (
      Capacitor as unknown as { Plugins?: Record<string, TaktPlayerVoicePlugin> }
    ).Plugins;
    return plugins?.TaktPlayer ?? null;
  } catch {
    return null;
  }
}

export function isAndroidScreenOffVoiceSupported(): boolean {
  return getNativeTaktPlayerPlugin() !== null;
}

export function loadScreenOffVoiceEnabled(): boolean {
  return readSafeStorage(SCREEN_OFF_VOICE_KEY) === '1';
}

export function saveScreenOffVoiceEnabled(enabled: boolean): void {
  writeSafeStorage(SCREEN_OFF_VOICE_KEY, enabled ? '1' : '0');
}

export function mapNativeRouteToVoiceAudioRoute(route: string | undefined): VoiceAudioRouteInfo {
  if (route === 'bluetooth_tws') {
    return { kind: 'bluetooth_tws', label: 'Bluetooth TWS / Headset' };
  }
  if (route === 'wired_headset') {
    return { kind: 'wired_headset', label: 'Earphone / Headset Kabel' };
  }
  return { kind: 'speaker', label: 'Mikrofon & Speaker Perangkat' };
}

export async function getNativeScreenOffVoiceStatus(): Promise<NativeScreenOffVoiceStatus> {
  const plugin = getNativeTaktPlayerPlugin();
  if (!plugin?.getScreenOffVoiceStatus) {
    return {
      supported: false,
      standbyEnabled: false,
      standbyRunning: false,
      listening: false,
      hasMicPermission: false,
      audioRoute: 'speaker',
    };
  }
  try {
    const res = await plugin.getScreenOffVoiceStatus();
    const rawRoute = res?.audioRoute;
    const audioRoute: NativeScreenOffVoiceStatus['audioRoute'] =
      rawRoute === 'bluetooth_tws' || rawRoute === 'wired_headset' ? rawRoute : 'speaker';
    return {
      supported: Boolean(res?.supported ?? true),
      standbyEnabled: Boolean(res?.standbyEnabled),
      standbyRunning: Boolean(res?.standbyRunning),
      listening: Boolean(res?.listening),
      hasMicPermission: Boolean(res?.hasMicPermission),
      ignoringBatteryOptimizations:
        typeof res?.ignoringBatteryOptimizations === 'boolean'
          ? res.ignoringBatteryOptimizations
          : undefined,
      noSleepEnabled:
        typeof res?.noSleepEnabled === 'boolean' ? res.noSleepEnabled : loadLeoNoSleepEnabled(),
      audioRoute,
    };
  } catch {
    return {
      supported: true,
      standbyEnabled: loadScreenOffVoiceEnabled(),
      standbyRunning: false,
      listening: false,
      hasMicPermission: false,
      audioRoute: 'speaker',
    };
  }
}

export async function requestAndroidBatteryOptimizationExemption(): Promise<{
  supported: boolean;
  requested: boolean;
  ignoring: boolean;
}> {
  const plugin = getNativeTaktPlayerPlugin();
  if (!plugin?.requestBatteryOptimizationExemption) {
    return { supported: false, requested: false, ignoring: false };
  }
  try {
    const res = await plugin.requestBatteryOptimizationExemption();
    return {
      supported: true,
      requested: Boolean(res?.requested ?? true),
      ignoring: Boolean(res?.ignoring),
    };
  } catch {
    return { supported: true, requested: false, ignoring: false };
  }
}

export async function openNativeAppSettings(): Promise<boolean> {
  const plugin = getNativeTaktPlayerPlugin();
  if (!plugin?.openAppSettings) return false;
  try {
    await plugin.openAppSettings();
    return true;
  } catch {
    return false;
  }
}

export async function startNativeScreenOffVoiceStandby(
  language: 'id-ID' | 'en-US' = 'id-ID'
): Promise<{
  supported: boolean;
  started: boolean;
  permissionRequested: boolean;
  ignoringBatteryOptimizations?: boolean;
  error?: string;
}> {
  const plugin = getNativeTaktPlayerPlugin();
  if (!plugin?.startScreenOffVoiceStandby) {
    return { supported: false, started: false, permissionRequested: false };
  }
  try {
    const res = await plugin.startScreenOffVoiceStandby({
      language,
      voiceGender: loadLeoVoiceGender(),
      noSleep: loadLeoNoSleepEnabled(),
    });
    const started = Boolean(res?.started || res?.standbyRunning);
    if (started) saveScreenOffVoiceEnabled(true);
    return {
      supported: true,
      started,
      permissionRequested: Boolean(res?.permissionRequested),
      ignoringBatteryOptimizations:
        typeof res?.ignoringBatteryOptimizations === 'boolean'
          ? res.ignoringBatteryOptimizations
          : undefined,
    };
  } catch (err) {
    return {
      supported: true,
      started: false,
      permissionRequested: false,
      error: err instanceof Error ? err.message : 'Gagal menyalakan layanan mikrofon latar belakang.',
    };
  }
}

export async function stopNativeScreenOffVoiceStandby(): Promise<boolean> {
  saveScreenOffVoiceEnabled(false);
  const plugin = getNativeTaktPlayerPlugin();
  if (!plugin?.stopScreenOffVoiceStandby) return false;
  try {
    await plugin.stopScreenOffVoiceStandby();
    return true;
  } catch {
    return false;
  }
}

export async function triggerNativeScreenOffVoiceListening(
  source = 'app_button',
  language: 'id-ID' | 'en-US' = 'id-ID'
): Promise<{ triggered: boolean; permissionRequested: boolean; audioRoute?: string }> {
  const plugin = getNativeTaktPlayerPlugin();
  if (!plugin?.triggerNativeVoiceListening) {
    return { triggered: false, permissionRequested: false };
  }
  try {
    const res = await plugin.triggerNativeVoiceListening({ source, language });
    return {
      triggered: Boolean(res?.triggered),
      permissionRequested: Boolean(res?.permissionRequested),
      audioRoute: res?.audioRoute,
    };
  } catch {
    return { triggered: false, permissionRequested: false };
  }
}

export async function cancelNativeVoiceListening(): Promise<boolean> {
  const plugin = getNativeTaktPlayerPlugin();
  if (!plugin?.cancelNativeVoiceListening) return false;
  try {
    const res = await plugin.cancelNativeVoiceListening();
    return Boolean(res?.cancelled ?? true);
  } catch {
    return false;
  }
}

export async function setNativeAndroidVoiceGender(gender: LeoVoiceGender): Promise<boolean> {
  const plugin = getNativeTaktPlayerPlugin();
  if (!plugin?.setNativeVoiceGender) return false;
  try {
    const res = await plugin.setNativeVoiceGender({ voiceGender: gender });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function setNativeAndroidVoiceNoSleep(enabled: boolean): Promise<boolean> {
  const plugin = getNativeTaktPlayerPlugin();
  if (!plugin?.setNativeVoiceNoSleep) return false;
  try {
    const res = await plugin.setNativeVoiceNoSleep({ enabled: Boolean(enabled) });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function speakNativeAndroidTts(
  text: string,
  language: 'id-ID' | 'en-US' = 'id-ID',
  options?: { volume?: number; rate?: number; voiceGender?: LeoVoiceGender }
): Promise<boolean> {
  const plugin = getNativeTaktPlayerPlugin();
  if (!plugin?.speakNativeTts || !text.trim()) return false;
  try {
    const res = await plugin.speakNativeTts({
      text: text.trim(),
      language,
      volume: options?.volume,
      rate: options?.rate,
      voiceGender: options?.voiceGender ?? loadLeoVoiceGender(),
    });
    return Boolean(res?.spoken);
  } catch {
    return false;
  }
}

export async function stopNativeAndroidTts(): Promise<boolean> {
  const plugin = getNativeTaktPlayerPlugin();
  if (!plugin?.stopNativeTts) return false;
  try {
    await plugin.stopNativeTts();
    return true;
  } catch {
    return false;
  }
}

export async function searchNativeAndroidCatalog(
  query: string,
  limit = 18
): Promise<NativeAndroidCatalogItem[]> {
  const plugin = getNativeTaktPlayerPlugin();
  if (!plugin?.searchNativeCatalog || !query.trim()) return [];
  try {
    const res = await plugin.searchNativeCatalog({ query: query.trim(), limit });
    return Array.isArray(res?.items) ? res.items : [];
  } catch {
    return [];
  }
}

export async function fetchNativeAndroidLyrics(params: {
  title: string;
  artist?: string;
  album?: string;
  durationSec?: number;
}): Promise<NativeAndroidLyricsResult | null> {
  const plugin = getNativeTaktPlayerPlugin();
  if (!plugin?.fetchNativeLyrics || !params.title.trim()) return null;
  try {
    const res = await plugin.fetchNativeLyrics({
      title: params.title.trim(),
      artist: params.artist?.trim() || '',
      album: params.album?.trim() || '',
      durationSec: Math.round(params.durationSec || 0),
    });
    return res && res.found ? res : null;
  } catch {
    return null;
  }
}

export function subscribeNativeVoiceCommands(
  handler: (event: NativeVoiceCommandEvent) => void
): () => void {
  const plugin = getNativeTaktPlayerPlugin();
  if (!plugin?.addListener) return () => {};
  let disposed = false;
  let removeFn: (() => Promise<void>) | null = null;
  void plugin
    .addListener('nativeVoiceCommand', (payload) => {
      if (disposed) return;
      const rawTranscript = String(payload?.rawTranscript || '').trim();
      if (!rawTranscript) return;
      const lang: 'id-ID' | 'en-US' = payload?.language === 'en-US' ? 'en-US' : 'id-ID';
      handler({
        rawTranscript,
        commandType: String(payload?.commandType || 'delegate'),
        query: String(payload?.query || ''),
        language: lang,
        handledNatively: Boolean(payload?.handledNatively),
        timestamp: Number(payload?.timestamp || Date.now()),
      });
    })
    .then((handle) => {
      if (disposed) {
        void handle.remove();
      } else {
        removeFn = handle.remove;
      }
    })
    .catch(() => {});

  return () => {
    disposed = true;
    if (removeFn) void removeFn();
  };
}

export function subscribeNativeVoiceStatus(
  handler: (status: {
    standbyRunning: boolean;
    listening: boolean;
    audioRoute: 'bluetooth_tws' | 'wired_headset' | 'speaker';
    phase: string;
    message?: string;
  }) => void
): () => void {
  const plugin = getNativeTaktPlayerPlugin();
  if (!plugin?.addListener) return () => {};
  let disposed = false;
  let removeFn: (() => Promise<void>) | null = null;
  void plugin
    .addListener('nativeVoiceStatus', (payload) => {
      if (disposed) return;
      const rawRoute = String(payload?.audioRoute || 'speaker');
      const audioRoute: 'bluetooth_tws' | 'wired_headset' | 'speaker' =
        rawRoute === 'bluetooth_tws' || rawRoute === 'wired_headset' ? rawRoute : 'speaker';
      const rawMessage = typeof payload?.message === 'string' ? payload.message.trim() : '';
      handler({
        standbyRunning: Boolean(payload?.standbyRunning),
        listening: Boolean(payload?.listening),
        audioRoute,
        phase: String(payload?.phase || 'idle'),
        message: rawMessage || undefined,
      });
    })
    .then((handle) => {
      if (disposed) {
        void handle.remove();
      } else {
        removeFn = handle.remove;
      }
    })
    .catch(() => {});

  return () => {
    disposed = true;
    if (removeFn) void removeFn();
  };
}

export function subscribeNativeVoicePartial(
  handler: (event: { transcript: string; isFinal: boolean; timestamp: number }) => void
): () => void {
  const plugin = getNativeTaktPlayerPlugin();
  if (!plugin?.addListener) return () => {};
  let disposed = false;
  let removeFn: (() => Promise<void>) | null = null;
  void plugin
    .addListener('nativeVoicePartial', (payload) => {
      if (disposed) return;
      const transcript = String(payload?.transcript || '').trim();
      if (!transcript) return;
      handler({
        transcript,
        isFinal: Boolean(payload?.isFinal),
        timestamp: Number(payload?.timestamp || Date.now()),
      });
    })
    .then((handle) => {
      if (disposed) {
        void handle.remove();
      } else {
        removeFn = handle.remove;
      }
    })
    .catch(() => {});

  return () => {
    disposed = true;
    if (removeFn) void removeFn();
  };
}
