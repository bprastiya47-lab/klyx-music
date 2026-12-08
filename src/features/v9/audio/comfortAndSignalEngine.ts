import { safeJsonParse } from '../../../services/secureBackup';
import { LONG_TRACK_RESUME_MIN_SEC } from '../../../player/dspPro';
import { readSafeStorage, writeSafeStorage } from '../core/safeStorage';
import type { AcousticRoomPreset } from './proAudioDspEngine';

/**
 * KLYX v9 Audio — Comfort, Voice & Signal Path Engine (Features 16, 18, 19, 20):
 * - Feature 16: Smart Accelerometer Sleep Timer (gradual S-curve fade-out + motion reset)
 * - Feature 18: Long-Track (>15m) Chapter Bookmarks complementing Auto-Resume
 * - Feature 19: Hands-Free Driving Mode Voice Commands (Indonesian & English intents + Web Speech API)
 * - Feature 20: Audiophile Signal Path Inspector telemetry builder
 */

// ============================================================================
// FEATURE 16: SMART ACCELEROMETER SLEEP TIMER (FADE-OUT + MOTION DETECTION)
// ============================================================================

export const SLEEP_FADE_WINDOW_SEC = 30;
export const MOTION_WAKE_THRESHOLD_MPS2 = 2.4;

/**
 * Gradual S-curve fade-out multiplier during the final 30 seconds of the Sleep Timer.
 */
export function computeSleepTimerFadeMultiplier(
  remainingSec: number | null,
  fadeWindowSec = SLEEP_FADE_WINDOW_SEC
): number {
  if (remainingSec === null || !Number.isFinite(remainingSec) || remainingSec >= fadeWindowSec) {
    return 1;
  }
  if (remainingSec <= 0) return 0;
  const t = Math.max(0, Math.min(1, remainingSec / Math.max(1, fadeWindowSec)));
  return Number((t * t * (3 - 2 * t)).toFixed(4));
}

export interface AccelSample {
  x: number;
  y: number;
  z: number;
}

export function detectSignificantDeviceMotion(
  current: AccelSample,
  previous: AccelSample | null,
  threshold = MOTION_WAKE_THRESHOLD_MPS2
): boolean {
  if (!previous) return false;
  const dx = current.x - previous.x;
  const dy = current.y - previous.y;
  const dz = current.z - previous.z;
  const deltaMag = Math.sqrt(dx * dx + dy * dy + dz * dz);
  return Number.isFinite(deltaMag) && deltaMag >= threshold;
}

export function subscribeSleepAccelerometerWake(
  onSignificantMotion: () => void,
  threshold = MOTION_WAKE_THRESHOLD_MPS2
): () => void {
  if (typeof window === 'undefined') return () => {};
  let prev: AccelSample | null = null;
  let lastTriggeredMs = 0;

  const handler = (ev: DeviceMotionEvent) => {
    const acc = ev.accelerationIncludingGravity || ev.acceleration;
    if (!acc || acc.x === null || acc.y === null || acc.z === null) return;
    const sample: AccelSample = { x: acc.x, y: acc.y, z: acc.z };
    const moved = detectSignificantDeviceMotion(sample, prev, threshold);
    prev = sample;
    const now = Date.now();
    if (moved && now - lastTriggeredMs > 4000) {
      lastTriggeredMs = now;
      onSignificantMotion();
    }
  };

  window.addEventListener('devicemotion', handler);
  return () => window.removeEventListener('devicemotion', handler);
}

// ============================================================================
// FEATURE 18: LONG-TRACK (>15m) CHAPTER BOOKMARKS
// ============================================================================

const LONG_TRACK_BOOKMARKS_KEY = 'takt_long_track_bookmarks_v9';

export interface LongTrackChapterBookmark {
  id: string;
  trackId: string;
  positionSec: number;
  label: string;
  createdAt: number;
}

function loadAllBookmarkMaps(): Record<string, LongTrackChapterBookmark[]> {
  try {
    const raw = readSafeStorage(LONG_TRACK_BOOKMARKS_KEY);
    if (!raw) return {};
    const parsed = safeJsonParse<Record<string, LongTrackChapterBookmark[]>>(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function isLongFormTrack(durationSec: number): boolean {
  return Number.isFinite(durationSec) && durationSec >= LONG_TRACK_RESUME_MIN_SEC;
}

export function getLongTrackBookmarks(trackId: string): LongTrackChapterBookmark[] {
  if (!trackId) return [];
  const list = loadAllBookmarkMaps()[trackId];
  return Array.isArray(list)
    ? [...list].sort((a, b) => a.positionSec - b.positionSec)
    : [];
}

export function addLongTrackBookmark(
  trackId: string,
  positionSec: number,
  label?: string
): LongTrackChapterBookmark[] {
  if (!trackId) return [];
  const all = loadAllBookmarkMaps();
  const existing = Array.isArray(all[trackId]) ? all[trackId] : [];
  const cleanPos = Math.max(0, Math.floor(positionSec));
  const cleanLabel =
    (label || '').trim().slice(0, 60) ||
    `Chapter ${existing.length + 1}`;

  const item: LongTrackChapterBookmark = {
    id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    trackId,
    positionSec: cleanPos,
    label: cleanLabel,
    createdAt: Date.now(),
  };
  const next = [...existing, item]
    .sort((a, b) => a.positionSec - b.positionSec)
    .slice(0, 24);
  all[trackId] = next;
  try {
    writeSafeStorage(LONG_TRACK_BOOKMARKS_KEY, JSON.stringify(all));
  } catch {
    // Non-fatal
  }
  return next;
}

export function deleteLongTrackBookmark(
  trackId: string,
  bookmarkId: string
): LongTrackChapterBookmark[] {
  if (!trackId) return [];
  const all = loadAllBookmarkMaps();
  const next = (all[trackId] || []).filter((b) => b.id !== bookmarkId);
  all[trackId] = next;
  try {
    writeSafeStorage(LONG_TRACK_BOOKMARKS_KEY, JSON.stringify(all));
  } catch {
    // Non-fatal
  }
  return next;
}

// ============================================================================
// FEATURE 19: DRIVING MODE HANDS-FREE VOICE COMMANDS
// ============================================================================

export type DrivingVoiceAction =
  | 'play'
  | 'pause'
  | 'toggle'
  | 'next'
  | 'prev'
  | 'like'
  | 'close';

export function parseDrivingVoiceCommand(rawTranscript: string): DrivingVoiceAction | null {
  const text = (rawTranscript || '').trim().toLowerCase();
  if (!text) return null;

  if (/\b(lanjut|berikutnya|next|skip|ganti lagu|maju)\b/.test(text)) return 'next';
  if (/\b(sebelumnya|ulang|mundur|previous|back|kembali)\b/.test(text)) return 'prev';
  if (/\b(jeda|berhenti|stop|pause|diam)\b/.test(text)) return 'pause';
  if (/\b(putar|mainkan|lanjutkan|play|mulai|gas)\b/.test(text)) return 'play';
  if (/\b(suka|sukai|favorit|love|like)\b/.test(text)) return 'like';
  if (/\b(keluar|tutup|selesai|exit|close)\b/.test(text)) return 'close';
  return null;
}

export function isDrivingVoiceSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    SpeechRecognition?: unknown;
    webkitSpeechRecognition?: unknown;
  };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function startDrivingVoiceSession(callbacks: {
  lang?: string;
  onCommand: (action: DrivingVoiceAction, transcript: string) => void;
  onTranscript?: (transcript: string) => void;
  onError?: (message: string) => void;
  onEnd?: () => void;
}): (() => void) | null {
  if (!isDrivingVoiceSupported()) {
    callbacks.onError?.('Browser perangkat ini belum mendukung pengenalan suara langsung.');
    return null;
  }

  type SpeechRecInstance = {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
    onerror: ((ev: { error?: string }) => void) | null;
    onend: (() => void) | null;
    start: () => void;
    stop: () => void;
  };

  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecInstance;
    webkitSpeechRecognition?: new () => SpeechRecInstance;
  };
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor) return null;

  const rec = new Ctor();
  rec.lang = callbacks.lang || 'id-ID';
  rec.continuous = true;
  rec.interimResults = false;

  rec.onresult = (ev) => {
    const lastIdx = ev.results.length - 1;
    if (lastIdx < 0) return;
    const phrase = ev.results[lastIdx]?.[0]?.transcript || '';
    if (!phrase) return;
    callbacks.onTranscript?.(phrase);
    const action = parseDrivingVoiceCommand(phrase);
    if (action) {
      callbacks.onCommand(action, phrase);
    }
  };
  rec.onerror = (ev) => {
    callbacks.onError?.(
      ev.error === 'not-allowed'
        ? 'Izin mikrofon ditolak. Aktifkan izin mikrofon untuk perintah suara.'
        : `Perintah suara terhenti (${ev.error || 'gangguan audio'}).`
    );
  };
  rec.onend = () => {
    callbacks.onEnd?.();
  };

  try {
    rec.start();
    return () => {
      try {
        rec.stop();
      } catch {
        // Ignore already stopped
      }
    };
  } catch {
    callbacks.onError?.('Gagal memulai pendengar perintah suara.');
    return null;
  }
}

// ============================================================================
// FEATURE 20: AUDIOPHILE SIGNAL PATH INSPECTOR
// ============================================================================

export interface SignalPathStage {
  id: string;
  title: string;
  detail: string;
  badge: string;
  bypassed?: boolean;
}

export interface AudiophileSignalPathReport {
  qualityTier: 'Lossless / Hi-Res Ready' | 'High Precision 32-bit DSP' | 'Direct Hardware Path' | 'Standard Stream';
  codecLabel: string;
  sampleRateHz: number;
  processingBitDepth: string;
  activeEngineLabel: string;
  outputDeviceLabel: string;
  targetLufs: number;
  stages: SignalPathStage[];
}

export function inferCodecFromStreamUrl(
  streamUrl?: string | null,
  sourceTag?: string | null,
  isOfflineBlob?: boolean
): string {
  const url = (streamUrl || '').toLowerCase();
  if (url.includes('.flac') || url.includes('mime=audio%2fflac')) return 'FLAC Lossless';
  if (url.includes('.wav')) return 'PCM WAV';
  if (url.includes('opus') || url.includes('.webm') || url.includes('mime=audio%2fwebm')) return 'Opus VBR (WebM)';
  if (url.includes('mp4a') || url.includes('.m4a') || url.includes('mime=audio%2fmp4')) return 'AAC-LC (M4A)';
  if (url.includes('.mp3') || url.includes('mpeg')) return 'MP3 CBR/VBR';
  if (isOfflineBlob || url.startsWith('blob:')) return 'Cached Local Audio Container';
  if (sourceTag === 'youtube-iframe') return 'YouTube Adaptive Opus/AAC';
  return 'AAC / Opus Adaptive Stream';
}

export function buildAudiophileSignalPath(input: {
  streamUrl?: string | null;
  activeChannel: 'dsp' | 'direct' | 'youtube' | 'native';
  sampleRateHz?: number | null;
  eqEnabled: boolean;
  gains10: readonly number[];
  bassBoostDb: number;
  vocalDucking: number;
  reverbMix: number;
  reverbRoom: AcousticRoomPreset;
  smartLevelingEnabled: boolean;
  nightComfortActive: boolean;
  boostPercent: number;
  limiterActive: boolean;
  outputDeviceLabel: string;
  playbackRate?: number;
  preservePitch?: boolean;
}): AudiophileSignalPathReport {
  const sr = input.sampleRateHz && input.sampleRateHz > 0 ? input.sampleRateHz : 48000;
  const codec = inferCodecFromStreamUrl(
    input.streamUrl,
    input.activeChannel === 'youtube' ? 'youtube-iframe' : null
  );

  const isDsp = input.activeChannel === 'dsp';
  const isNative = input.activeChannel === 'native';
  const hasActiveEq = input.eqEnabled && input.gains10.some((g) => Math.abs(g) > 0.05);

  const stages: SignalPathStage[] = [
    {
      id: 'source',
      title: '1. Sumber & Dekoder Audio',
      detail: `${codec} · ${(sr / 1000).toFixed(1)} kHz`,
      badge: input.activeChannel === 'native' ? 'Media3 ExoPlayer' : 'HTML5 / WebAudio',
    },
    {
      id: 'lufs',
      title: '2. Smart Loudness Normalizer',
      detail: input.smartLevelingEnabled
        ? 'K-Weighted RMS → Target -14.0 LUFS'
        : 'Bypassed (Dinamika Asli)',
      badge: input.smartLevelingEnabled ? '-14 LUFS' : 'OFF',
      bypassed: !input.smartLevelingEnabled || !isDsp,
    },
    {
      id: 'eq10',
      title: '3. 10-Band Parametric EQ & Night Comfort',
      detail: input.eqEnabled
        ? `${hasActiveEq ? 'Kurva Aktif 32Hz–16kHz' : 'Flat Reference'}${
            input.nightComfortActive ? ' + Night Warmth (>22:00)' : ''
          }${input.bassBoostDb > 0 ? ` + Bass +${input.bassBoostDb}dB` : ''}`
        : 'EQ Nonaktif (Bit-Transparent)',
      badge: isNative ? '5-Band Hardware FX' : '64-bit Biquad',
      bypassed: !input.eqEnabled,
    },
    {
      id: 'karaoke-spatial',
      title: '4. Mid-Side Vocal & Acoustic Room Convolver',
      detail:
        input.vocalDucking > 0 || input.reverbMix > 0
          ? `${input.vocalDucking > 0 ? `Vocal Remover ${input.vocalDucking}% · ` : ''}Ruang ${input.reverbRoom.toUpperCase()} (${input.reverbMix}% wet)`
          : 'Zero Phase Shift (Dry Stereo)',
      badge: input.reverbMix > 0 || input.vocalDucking > 0 ? 'ACTIVE DSP' : 'CLEAN',
      bypassed: !isDsp || (input.vocalDucking === 0 && input.reverbMix === 0),
    },
    {
      id: 'booster-limiter',
      title: '5. Gain Stage & Brickwall True-Peak Limiter',
      detail: `Gain ${input.boostPercent}%${
        input.playbackRate && input.playbackRate !== 1
          ? ` · Speed ${input.playbackRate}x (${input.preservePitch !== false ? 'Pitch Locked' : 'Varispeed'})`
          : ''
      }${input.limiterActive ? ' · Limiter Melindungi Puncak (-1.0 dBFS)' : ' · Headroom Aman'}`,
      badge: `${input.boostPercent}%`,
    },
    {
      id: 'output',
      title: '6. Perangkat Keluaran Akhir',
      detail: input.outputDeviceLabel || 'Speaker Perangkat',
      badge: `${(sr / 1000).toFixed(1)} kHz`,
    },
  ];

  const qualityTier: AudiophileSignalPathReport['qualityTier'] = codec.includes('FLAC') || codec.includes('WAV')
    ? 'Lossless / Hi-Res Ready'
    : isDsp
      ? 'High Precision 32-bit DSP'
      : isNative
        ? 'Direct Hardware Path'
        : 'Standard Stream';

  return {
    qualityTier,
    codecLabel: codec,
    sampleRateHz: sr,
    processingBitDepth: isDsp ? '32-bit IEEE Float' : isNative ? '16/24-bit PCM Native' : '16-bit Browser Mixer',
    activeEngineLabel:
      input.activeChannel === 'dsp'
        ? 'KLYX WebAudio Pro DSP Graph'
        : input.activeChannel === 'native'
          ? 'Android Media3 ExoPlayer + Hardware AudioFX'
          : input.activeChannel === 'youtube'
            ? 'Cross-Origin Protected Stream'
            : 'Direct Low-Power HTMLAudio',
    outputDeviceLabel: input.outputDeviceLabel || 'Speaker Perangkat',
    targetLufs: -14,
    stages,
  };
}
