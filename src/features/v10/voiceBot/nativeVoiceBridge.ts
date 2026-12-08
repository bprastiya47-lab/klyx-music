/**
 * ReFourX v10 Native Android Screen-Off Voice Bridge
 *
 * Bridges JavaScript <-> Capacitor TaktPlayerPlugin <-> ReFourXVoiceService (Foreground Microphone Service)
 * so Android APK users can say "Hello X" / "Halo X" or press TWS/headset voice buttons while the screen is off.
 * Safely degrades on Web/Desktop/iOS with honest platform capability reporting.
 */

import { Capacitor } from '@capacitor/core';
import type { VoiceAudioRouteInfo } from './voiceEngine';

const SCREEN_OFF_VOICE_KEY = 'takt_voice_screen_off_v1';

export interface NativeScreenOffVoiceStatus {
  supported: boolean;
  standbyEnabled: boolean;
  standbyRunning: boolean;
  listening: boolean;
  hasMicPermission: boolean;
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

interface TaktPlayerVoicePlugin {
  startScreenOffVoiceStandby?: (opts: { language?: string }) => Promise<{
    started?: boolean;
    permissionRequested?: boolean;
    hasMicPermission?: boolean;
    standbyRunning?: boolean;
    audioRoute?: string;
  }>;
  stopScreenOffVoiceStandby?: () => Promise<{ stopped?: boolean; standbyRunning?: boolean }>;
  triggerNativeVoiceListening?: (opts: {
    source?: string;
    language?: string;
  }) => Promise<{ triggered?: boolean; permissionRequested?: boolean; audioRoute?: string }>;
  getScreenOffVoiceStatus?: () => Promise<{
    supported?: boolean;
    standbyEnabled?: boolean;
    standbyRunning?: boolean;
    listening?: boolean;
    hasMicPermission?: boolean;
    audioRoute?: string;
  }>;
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
  try {
    return localStorage.getItem(SCREEN_OFF_VOICE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveScreenOffVoiceEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SCREEN_OFF_VOICE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage quota / private mode failures
  }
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

export async function startNativeScreenOffVoiceStandby(
  language: 'id-ID' | 'en-US' = 'id-ID'
): Promise<{
  supported: boolean;
  started: boolean;
  permissionRequested: boolean;
  error?: string;
}> {
  const plugin = getNativeTaktPlayerPlugin();
  if (!plugin?.startScreenOffVoiceStandby) {
    return { supported: false, started: false, permissionRequested: false };
  }
  try {
    const res = await plugin.startScreenOffVoiceStandby({ language });
    const started = Boolean(res?.started || res?.standbyRunning);
    if (started) saveScreenOffVoiceEnabled(true);
    return {
      supported: true,
      started,
      permissionRequested: Boolean(res?.permissionRequested),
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
): Promise<boolean> {
  const plugin = getNativeTaktPlayerPlugin();
  if (!plugin?.triggerNativeVoiceListening) return false;
  try {
    const res = await plugin.triggerNativeVoiceListening({ source, language });
    return Boolean(res?.triggered);
  } catch {
    return false;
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
      handler({
        standbyRunning: Boolean(payload?.standbyRunning),
        listening: Boolean(payload?.listening),
        audioRoute,
        phase: String(payload?.phase || 'idle'),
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
