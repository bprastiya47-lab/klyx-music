import { readSafeStorage, writeSafeStorage } from '../utils/safeStorage';
import {
  getAudioOutputDeviceNative,
  getFloatingIslandPermissionNative,
  isNativeAndroidPlayerAvailable,
  requestFloatingIslandPermissionNative,
  setFloatingIslandConfigNative,
  setUsbDacBitPerfectNative,
  updateFloatingIslandStateNative,
} from '../player/engine/nativeAndroid';

export type FloatingIslandSize = 'compact' | 'standard';

export interface FloatingIslandConfig {
  enabled: boolean;
  size: FloatingIslandSize;
  x?: number;
  y?: number;
}

export type AudioOutputDeviceType = 'usb-dac' | 'wired' | 'bluetooth' | 'speaker';

export interface AudioOutputDeviceInfo {
  type: AudioOutputDeviceType;
  productName: string;
  isUsbDac: boolean;
  supportsDirectHiRes: boolean;
  maxSampleRateHz: number;
  usbDacBitPerfect: boolean;
}

const ISLAND_STORAGE_KEY = 'refourx_floating_island_cfg_v1';
const USB_DAC_STORAGE_KEY = 'refourx_usb_dac_bit_perfect_v1';

export const DEFAULT_FLOATING_ISLAND_CONFIG: FloatingIslandConfig = {
  enabled: false,
  size: 'compact',
};

export function normalizeFloatingIslandConfig(
  raw: Partial<FloatingIslandConfig> | null | undefined
): FloatingIslandConfig {
  const size: FloatingIslandSize = raw?.size === 'standard' ? 'standard' : 'compact';
  const cfg: FloatingIslandConfig = {
    enabled: Boolean(raw?.enabled),
    size,
  };
  if (typeof raw?.x === 'number' && Number.isFinite(raw.x)) {
    cfg.x = Math.max(0, Math.round(raw.x));
  }
  if (typeof raw?.y === 'number' && Number.isFinite(raw.y)) {
    cfg.y = Math.max(0, Math.round(raw.y));
  }
  return cfg;
}

export function loadFloatingIslandConfig(): FloatingIslandConfig {
  try {
    const raw = readSafeStorage(ISLAND_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_FLOATING_ISLAND_CONFIG };
    return normalizeFloatingIslandConfig(JSON.parse(raw) as Partial<FloatingIslandConfig>);
  } catch {
    return { ...DEFAULT_FLOATING_ISLAND_CONFIG };
  }
}

export function saveFloatingIslandConfig(
  patch: Partial<FloatingIslandConfig>
): FloatingIslandConfig {
  const next = normalizeFloatingIslandConfig({
    ...loadFloatingIslandConfig(),
    ...patch,
  });
  writeSafeStorage(ISLAND_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export async function applyFloatingIslandConfig(
  patch: Partial<FloatingIslandConfig>
): Promise<{
  config: FloatingIslandConfig;
  requiresPermission: boolean;
  nativeApplied: boolean;
}> {
  const config = saveFloatingIslandConfig(patch);
  if (!isNativeAndroidPlayerAvailable()) {
    return { config, requiresPermission: false, nativeApplied: false };
  }
  const res = await setFloatingIslandConfigNative({
    enabled: config.enabled,
    size: config.size,
    x: config.x,
    y: config.y,
  });
  if (res.requiresPermission) {
    const reverted = saveFloatingIslandConfig({ enabled: false });
    return { config: reverted, requiresPermission: true, nativeApplied: false };
  }
  return {
    config,
    requiresPermission: false,
    nativeApplied: true,
  };
}

export async function checkFloatingIslandPermission(): Promise<{
  supported: boolean;
  granted: boolean;
  running: boolean;
}> {
  if (!isNativeAndroidPlayerAvailable()) {
    return { supported: false, granted: false, running: false };
  }
  const res = await getFloatingIslandPermissionNative();
  return {
    supported: true,
    granted: Boolean(res.granted),
    running: Boolean(res.running),
  };
}

export async function requestFloatingIslandPermission(): Promise<{
  granted: boolean;
  openedSettings: boolean;
}> {
  if (!isNativeAndroidPlayerAvailable()) {
    return { granted: false, openedSettings: false };
  }
  return requestFloatingIslandPermissionNative();
}

export async function syncFloatingIslandPlayback(state: {
  title: string;
  artist: string;
  isPlaying: boolean;
  accentHex?: string;
}): Promise<boolean> {
  if (!isNativeAndroidPlayerAvailable()) return false;
  const cfg = loadFloatingIslandConfig();
  if (!cfg.enabled) return false;
  return updateFloatingIslandStateNative(state);
}

export function classifyAudioOutputDevice(
  raw: {
    type?: string;
    productName?: string;
    isUsbDac?: boolean;
    supportsDirectHiRes?: boolean;
    maxSampleRateHz?: number;
    usbDacBitPerfect?: boolean;
  } | null | undefined
): AudioOutputDeviceInfo {
  const rawType = (raw?.type || 'speaker').toLowerCase();
  let type: AudioOutputDeviceType = 'speaker';
  if (raw?.isUsbDac || rawType.includes('usb') || rawType === 'usb-dac') {
    type = 'usb-dac';
  } else if (rawType.includes('bluetooth') || rawType.includes('ble') || rawType.includes('airpods')) {
    type = 'bluetooth';
  } else if (rawType.includes('wired') || rawType.includes('headphone') || rawType.includes('headset')) {
    type = 'wired';
  }
  const fallbackName =
    type === 'usb-dac'
      ? 'USB-DAC Audio'
      : type === 'wired'
        ? 'Headset Kabel'
        : type === 'bluetooth'
          ? 'Audio Bluetooth'
          : 'Speaker Perangkat';

  const maxSampleRateHz =
    typeof raw?.maxSampleRateHz === 'number' && raw.maxSampleRateHz > 0
      ? Math.round(raw.maxSampleRateHz)
      : 48000;

  return {
    type,
    productName: raw?.productName?.trim() || fallbackName,
    isUsbDac: type === 'usb-dac' || Boolean(raw?.isUsbDac),
    supportsDirectHiRes: Boolean(raw?.supportsDirectHiRes) || (type === 'usb-dac' && maxSampleRateHz >= 48000),
    maxSampleRateHz,
    usbDacBitPerfect: Boolean(raw?.usbDacBitPerfect),
  };
}

export function getAudioOutputDeviceBadge(info: AudioOutputDeviceInfo): string {
  switch (info.type) {
    case 'usb-dac':
      return info.usbDacBitPerfect
        ? `USB-DAC Bit-Perfect · ${Math.round(info.maxSampleRateHz / 1000)} kHz`
        : `USB-DAC Hi-Res · ${Math.round(info.maxSampleRateHz / 1000)} kHz`;
    case 'wired':
      return `Headset Kabel · ${info.productName}`;
    case 'bluetooth':
      return `Bluetooth · ${info.productName}`;
    default:
      return info.productName || 'Speaker Perangkat';
  }
}

export function loadUsbDacBitPerfectPref(): boolean {
  return readSafeStorage(USB_DAC_STORAGE_KEY) === '1';
}

export async function setUsbDacBitPerfectPref(enabled: boolean): Promise<boolean> {
  writeSafeStorage(USB_DAC_STORAGE_KEY, enabled ? '1' : '0');
  if (!isNativeAndroidPlayerAvailable()) return enabled;
  const res = await setUsbDacBitPerfectNative(enabled);
  return Boolean(res.enabled);
}

export async function detectActiveAudioOutputDevice(): Promise<AudioOutputDeviceInfo> {
  const prefBitPerfect = loadUsbDacBitPerfectPref();
  if (!isNativeAndroidPlayerAvailable()) {
    return classifyAudioOutputDevice({
      type: 'speaker',
      productName: 'Output Sistem',
      usbDacBitPerfect: prefBitPerfect,
    });
  }
  const native = await getAudioOutputDeviceNative();
  return classifyAudioOutputDevice({
    ...native,
    usbDacBitPerfect: native?.usbDacBitPerfect ?? prefBitPerfect,
  });
}
