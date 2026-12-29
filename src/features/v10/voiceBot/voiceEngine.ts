import { readSafeStorage, writeSafeStorage } from '../../../utils/safeStorage';
import {
  MAX_VOICE_STT_ALTERNATIVES,
  parseVoiceIntent,
  selectBestVoiceAlternative,
  type ParsedVoiceIntent,
  type VoiceCommandLanguage,
} from './intentParser';

export type VoiceEngineStatus =
  | 'idle'
  | 'standby'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'error';

export type VoiceAudioRouteKind = 'bluetooth_tws' | 'wired_headset' | 'speaker';

export interface VoiceAudioRouteInfo {
  kind: VoiceAudioRouteKind;
  label: string;
}

export const VOICE_HANDSFREE_STORAGE_KEY = 'refourx_v10_voice_x_handsfree_v1';
export const VOICE_TTS_STORAGE_KEY = 'refourx_v10_voice_x_tts_v1';
export const VOICE_AUTOLISTEN_STORAGE_KEY = 'refourx_v11_voice_x_autolisten_v1';
export const VOICE_NO_SLEEP_STORAGE_KEY = 'refourx_v157_leo_no_sleep_v1';
export const LEO_NO_SLEEP_CHANGED_EVENT = 'rfx-leo-no-sleep-changed';

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: string, listener: () => void) => void;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence?: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function isVoiceRecognitionSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

export function loadHandsFreeVoiceEnabled(): boolean {
  return readSafeStorage(VOICE_HANDSFREE_STORAGE_KEY) === '1';
}

export function saveHandsFreeVoiceEnabled(enabled: boolean): void {
  writeSafeStorage(VOICE_HANDSFREE_STORAGE_KEY, enabled ? '1' : '0');
}

export function loadVoiceTtsEnabled(): boolean {
  const raw = readSafeStorage(VOICE_TTS_STORAGE_KEY);
  return raw === null ? true : raw !== '0';
}

export function saveVoiceTtsEnabled(enabled: boolean): void {
  writeSafeStorage(VOICE_TTS_STORAGE_KEY, enabled ? '1' : '0');
}

export function loadAutoListenFollowUpEnabled(): boolean {
  const raw = readSafeStorage(VOICE_AUTOLISTEN_STORAGE_KEY);
  return raw === '1';
}

export function saveAutoListenFollowUpEnabled(enabled: boolean): void {
  writeSafeStorage(VOICE_AUTOLISTEN_STORAGE_KEY, enabled ? '1' : '0');
}

export function loadLeoNoSleepEnabled(): boolean {
  return readSafeStorage(VOICE_NO_SLEEP_STORAGE_KEY) === '1';
}

export function saveLeoNoSleepEnabled(enabled: boolean): boolean {
  const prev = loadLeoNoSleepEnabled();
  writeSafeStorage(VOICE_NO_SLEEP_STORAGE_KEY, enabled ? '1' : '0');
  if (prev !== enabled && typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent<boolean>(LEO_NO_SLEEP_CHANGED_EVENT, { detail: enabled }));
    } catch {
      // Ignore event dispatch errors in restricted environments
    }
  }
  return enabled;
}

/**
 * Classifies the active audio output / microphone route (Bluetooth TWS, Wired Headset, or Built-in Speaker).
 */
export async function detectVoiceAudioRoute(): Promise<VoiceAudioRouteInfo> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return { kind: 'speaker', label: 'Speaker Perangkat' };
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const audioDevices = devices.filter(
      (d) => d.kind === 'audiooutput' || d.kind === 'audioinput'
    );
    const btMatch = audioDevices.find((d) =>
      /\b(bluetooth|airpods|buds|tws|beats|sony\s+wf|sony\s+wh|jbl|bose|sennheiser|earbuds|hands-free)\b/i.test(
        d.label || ''
      )
    );
    if (btMatch) {
      return {
        kind: 'bluetooth_tws',
        label: btMatch.label?.trim() || 'Bluetooth TWS',
      };
    }
    const wiredMatch = audioDevices.find((d) =>
      /\b(headset|headphone|earphone|wired|usb\s+audio|aux|jack|external\s+mic)\b/i.test(
        d.label || ''
      )
    );
    if (wiredMatch) {
      return {
        kind: 'wired_headset',
        label: wiredMatch.label?.trim() || 'Headset Kabel',
      };
    }
    return { kind: 'speaker', label: 'Speaker Perangkat' };
  } catch {
    return { kind: 'speaker', label: 'Speaker Perangkat' };
  }
}

/**
 * Acquires a brief mic stream with echo cancellation & noise suppression so Bluetooth TWS,
 * wired headsets, and phone speakers cleanly route microphone input during voice commands.
 */
export async function primeVoiceMicRoute(): Promise<MediaStream | null> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return null;
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    });
  } catch {
    return null;
  }
}

export function releaseMicStream(stream: MediaStream | null): void {
  if (!stream) return;
  try {
    stream.getTracks().forEach((tr) => tr.stop());
  } catch {
    // Ignore track stop errors
  }
}

export interface VoiceXControllerCallbacks {
  onStatusChange: (status: VoiceEngineStatus) => void;
  onTranscript: (text: string, isFinal: boolean) => void;
  onIntent: (intent: ParsedVoiceIntent) => void | Promise<void>;
  onDuckAudio: (ducked: boolean) => void;
  onError: (message: string) => void;
}

export interface VoiceXController {
  startStandby: () => void;
  stopStandby: () => void;
  setNoSleep: (enabled: boolean) => void;
  triggerActiveListening: (preferredLang?: VoiceCommandLanguage) => void;
  cancelListening: () => void;
  notifyTtsSpeaking: (speaking: boolean) => void;
  submitTextCommand: (text: string) => Promise<void>;
  dispose: () => void;
}

/**
 * Global Hands-Free Voice Assistant "Leo" Controller:
 * - Standby mode listens continuously for wake-word ("Leo", "Halo Leo", "Hey Leo", plus alias "Halo X") anytime globally.
 * - Optional "Leo No Sleep" mode acquires a Screen Wake Lock and eliminates standby backoff delays.
 * - Active listening mode (via wake-word, TWS/wired hardware button, or Orb tap) immediately
 *   ducks music to 15% in 150ms, captures the command, runs intentParser, and restores audio cleanly.
 */
export function createVoiceXController(callbacks: VoiceXControllerCallbacks): VoiceXController {
  let recognition: SpeechRecognitionLike | null = null;
  let standbyEnabled = false;
  let noSleepEnabled = loadLeoNoSleepEnabled();
  let wakeLockSentinel: WakeLockSentinelLike | null = null;
  let activeSession = false;
  let sessionGen = 0;
  let disposed = false;
  let restartTimer: number | null = null;
  let activeSilenceTimer: number | null = null;
  let consecutiveErrors = 0;
  let activeStartedAtMs = 0;
  let activeNoSpeechRetried = false;
  let activeTransientRetried = false;
  let activeHadTranscript = false;
  let echoGuardUntilMs = 0;

  const isElectronDesktopRuntime = (): boolean =>
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { taktDesktop?: unknown }).taktDesktop);

  const acquireScreenWakeLock = () => {
    if (disposed || !noSleepEnabled || !standbyEnabled) return;
    if (typeof navigator === 'undefined') return;
    const wl = (
      navigator as unknown as {
        wakeLock?: { request?: (type: 'screen') => Promise<WakeLockSentinelLike> };
      }
    ).wakeLock;
    if (!wl?.request || (wakeLockSentinel && !wakeLockSentinel.released)) return;
    void wl
      .request('screen')
      .then((sentinel) => {
        if (disposed || !noSleepEnabled || !standbyEnabled) {
          void sentinel.release().catch(() => {});
          return;
        }
        wakeLockSentinel = sentinel;
        sentinel.addEventListener?.('release', () => {
          if (wakeLockSentinel === sentinel) {
            wakeLockSentinel = null;
          }
        });
      })
      .catch(() => {
        // Wake Lock may be unavailable in background tabs or unsupported browsers
      });
  };

  const releaseScreenWakeLock = () => {
    const sentinel = wakeLockSentinel;
    wakeLockSentinel = null;
    if (!sentinel) return;
    try {
      void sentinel.release().catch(() => {});
    } catch {
      // Ignore Wake Lock release errors
    }
  };

  const handleVisibilityChange = () => {
    if (disposed || typeof document === 'undefined') return;
    if (document.visibilityState === 'visible' && noSleepEnabled && standbyEnabled) {
      acquireScreenWakeLock();
      if (!activeSession && !recognition) {
        scheduleStandbyRestart();
      }
    }
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }

  const clearTimers = () => {
    if (restartTimer !== null) {
      window.clearTimeout(restartTimer);
      restartTimer = null;
    }
    if (activeSilenceTimer !== null) {
      window.clearTimeout(activeSilenceTimer);
      activeSilenceTimer = null;
    }
  };

  const stopRecognitionSafe = () => {
    if (!recognition) return;
    const inst = recognition;
    recognition = null;
    inst.onstart = null;
    inst.onresult = null;
    inst.onerror = null;
    inst.onend = null;
    try {
      inst.abort();
    } catch {
      try {
        inst.stop();
      } catch {
        // Ignore stop errors
      }
    }
  };

  const scheduleStandbyRestart = () => {
    if (disposed || !standbyEnabled || activeSession) return;
    clearTimers();
    const delayMs = noSleepEnabled
      ? 180
      : Math.min(4000, 350 * Math.pow(1.6, Math.min(consecutiveErrors, 5)));
    restartTimer = window.setTimeout(() => {
      if (!disposed && standbyEnabled && !activeSession) {
        launchRecognition('standby', 'id-ID');
      }
    }, delayMs);
  };

  const finishActiveSession = (expectedGen?: number) => {
    if (expectedGen !== undefined && expectedGen !== sessionGen) {
      return;
    }
    activeSession = false;
    activeNoSpeechRetried = false;
    activeTransientRetried = false;
    activeHadTranscript = false;
    clearTimers();
    if (standbyEnabled && !disposed) {
      callbacks.onStatusChange('standby');
      scheduleStandbyRestart();
    } else if (!disposed) {
      callbacks.onStatusChange('idle');
    }
  };

  const handleParsedIntent = async (intent: ParsedVoiceIntent, myGen: number) => {
    callbacks.onStatusChange('processing');
    try {
      await callbacks.onIntent(intent);
    } catch {
      callbacks.onDuckAudio(false);
    } finally {
      finishActiveSession(myGen);
    }
  };

  const launchRecognition = (mode: 'standby' | 'active', lang: VoiceCommandLanguage) => {
    if (disposed) return;
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      if (mode === 'active') {
        activeSession = false;
        clearTimers();
        callbacks.onDuckAudio(false);
        callbacks.onStatusChange('error');
        callbacks.onError(
          'Browser ini belum mendukung pengenalan suara. Gunakan kotak ketik perintah Leo di bawah.'
        );
      }
      return;
    }

    stopRecognitionSafe();
    let rec: SpeechRecognitionLike;
    try {
      rec = new Ctor();
    } catch {
      if (mode === 'active') {
        activeSession = false;
        clearTimers();
        callbacks.onDuckAudio(false);
        callbacks.onStatusChange('error');
        callbacks.onError(
          'Pengenalan suara gagal dibuka di perangkat ini. Gunakan Chat Ketik Leo di bawah.'
        );
      }
      return;
    }
    recognition = rec;
    try {
      rec.lang = lang;
      rec.continuous = mode === 'standby';
      rec.interimResults = true;
      rec.maxAlternatives = MAX_VOICE_STT_ALTERNATIVES;
    } catch {
      // Some strict mobile WebKit / WebView engines reject maxAlternatives or continuous overrides
    }

    rec.onstart = () => {
      consecutiveErrors = 0;
      if (mode === 'active') {
        callbacks.onStatusChange('listening');
      } else {
        callbacks.onStatusChange('standby');
      }
    };

    rec.onresult = (ev) => {
      let isFinal = false;
      let maxAltCount = 1;
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        if (res.isFinal) isFinal = true;
        if (res.length > maxAltCount) {
          maxAltCount = Math.min(MAX_VOICE_STT_ALTERNATIVES, res.length);
        }
      }

      const candidates: string[] = [];
      const seen = new Set<string>();
      for (let altIdx = 0; altIdx < maxAltCount; altIdx++) {
        let joined = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const res = ev.results[i];
          const chunk = res[altIdx]?.transcript || res[0]?.transcript || '';
          joined += chunk;
        }
        const normalized = joined.trim();
        if (normalized && !seen.has(normalized.toLowerCase())) {
          seen.add(normalized.toLowerCase());
          candidates.push(normalized);
        }
      }

      if (candidates.length === 0) return;

      if (mode === 'standby') {
        // Echo-guard: ignore loudspeaker TTS self-echo while Leo is speaking (+450ms tail)
        if (Date.now() < echoGuardUntilMs) return;
        const best = selectBestVoiceAlternative(candidates, 'standby');
        if (!best) return;
        const { transcript: clean, intent: parsed } = best;
        // Immediate ducking when wake-word is heard
        callbacks.onDuckAudio(true);
        callbacks.onTranscript(clean, isFinal);

        if (activeSilenceTimer !== null) {
          window.clearTimeout(activeSilenceTimer);
          activeSilenceTimer = null;
        }

        const commitStandby = () => {
          stopRecognitionSafe();
          activeSession = true;
          sessionGen += 1;
          const myGen = sessionGen;
          void handleParsedIntent(parsed, myGen);
        };

        if (isFinal) {
          commitStandby();
          return;
        }

        // Fast-settle 550ms for wake_only ("Halo Leo" / "Hey Leo") and crisp offline transport controls;
        // 1200ms settle for one-breath song/mood/chat commands ("Halo Leo setel lagu ...") so continuous STT
        // never stalls waiting forever for isFinal=true.
        const isFastStandbyCommand =
          parsed.type === 'wake_only' ||
          (parsed.type !== 'curhat' &&
            parsed.type !== 'play_song' &&
            parsed.type !== 'search' &&
            parsed.isOfflineCapable);
        const standbySettleMs = isFastStandbyCommand ? 550 : 1200;
        activeSilenceTimer = window.setTimeout(() => {
          if (disposed || activeSession) return;
          commitStandby();
        }, standbySettleMs);
        return;
      }

      const best = selectBestVoiceAlternative(candidates, 'active');
      if (!best) return;
      const { transcript: clean, intent: parsed } = best;

      // Active listening mode: ignore single-character accidental mic pops unless explicit wake "x"
      if (clean.length < 2 && clean.toLowerCase() !== 'x') return;

      activeHadTranscript = true;
      callbacks.onTranscript(clean, isFinal);
      if (activeSilenceTimer !== null) {
        window.clearTimeout(activeSilenceTimer);
        activeSilenceTimer = null;
      }

      if (isFinal) {
        stopRecognitionSafe();
        const myGen = sessionGen;
        void handleParsedIntent(parsed, myGen);
      } else {
        // 550ms for instant transport controls (skip/pause/next), 1500ms for song search / curhat / free chat
        const isInstantTransport =
          parsed.isOfflineCapable &&
          parsed.type !== 'curhat' &&
          parsed.type !== 'unknown' &&
          parsed.type !== 'wake_only';
        const settleMs = isInstantTransport ? 550 : 1500;
        const myGen = sessionGen;
        activeSilenceTimer = window.setTimeout(() => {
          if (!activeSession || disposed || myGen !== sessionGen) return;
          stopRecognitionSafe();
          void handleParsedIntent(parsed, myGen);
        }, settleMs);
      }
    };

    rec.onerror = (ev) => {
      const code = ev?.error || 'unknown';
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        standbyEnabled = false;
        saveHandsFreeVoiceEnabled(false);
        callbacks.onDuckAudio(false);
        callbacks.onStatusChange('error');
        callbacks.onError(
          code === 'service-not-allowed'
            ? 'Layanan pengenalan suara dibatasi oleh browser/sistem. Coba izinkan mikrofon atau pakai Chat Ketik Leo.'
            : 'Izin mikrofon ditolak. Aktifkan izin mikrofon di pengaturan browser lalu coba lagi, atau pakai Chat Ketik Leo.'
        );
        activeSession = false;
        return;
      }
      if (code === 'audio-capture') {
        if (mode === 'active') {
          callbacks.onDuckAudio(false);
          callbacks.onStatusChange('error');
          callbacks.onError(
            'Mikrofon tidak terdeteksi atau sedang dipakai aplikasi lain. Tutup aplikasi perekam lain lalu coba Mic lagi.'
          );
          activeSession = false;
        } else {
          consecutiveErrors += 1;
        }
        return;
      }
      if (code === 'network') {
        consecutiveErrors += 1;
        if (mode === 'active') {
          if (isElectronDesktopRuntime()) {
            callbacks.onDuckAudio(false);
            callbacks.onStatusChange('error');
            callbacks.onError(
              'Mikrofon Speech API Chromium desktop sedang tidak tersedia di Electron. Gunakan Chat Ketik atau tombol cepat Leo di bawah.'
            );
            activeSession = false;
            return;
          }
          if (!activeTransientRetried && !activeHadTranscript && activeSession && !disposed) {
            activeTransientRetried = true;
            const myGen = sessionGen;
            stopRecognitionSafe();
            restartTimer = window.setTimeout(() => {
              if (!disposed && activeSession && myGen === sessionGen) {
                launchRecognition('active', lang);
              }
            }, 220);
            return;
          }
          callbacks.onDuckAudio(false);
          callbacks.onStatusChange('error');
          callbacks.onError(
            'Koneksi layanan suara terganggu. Periksa internet lalu coba Mic lagi, atau pakai Chat Ketik Leo.'
          );
          activeSession = false;
        }
        return;
      }
      if (code === 'no-speech' || code === 'aborted') {
        if (mode === 'active') {
          const elapsedMs = Date.now() - activeStartedAtMs;
          if (
            code === 'no-speech' &&
            !activeNoSpeechRetried &&
            !activeHadTranscript &&
            elapsedMs < 2000 &&
            activeSession &&
            !disposed
          ) {
            activeNoSpeechRetried = true;
            const myGen = sessionGen;
            stopRecognitionSafe();
            restartTimer = window.setTimeout(() => {
              if (!disposed && activeSession && myGen === sessionGen) {
                launchRecognition('active', lang);
              }
            }, 120);
            return;
          }
          if (
            code === 'aborted' &&
            !activeTransientRetried &&
            !activeHadTranscript &&
            elapsedMs < 2500 &&
            activeSession &&
            !disposed
          ) {
            activeTransientRetried = true;
            const myGen = sessionGen;
            stopRecognitionSafe();
            restartTimer = window.setTimeout(() => {
              if (!disposed && activeSession && myGen === sessionGen) {
                launchRecognition('active', lang);
              }
            }, 180);
            return;
          }
          if (code === 'no-speech' && !activeHadTranscript) {
            callbacks.onError(
              'Leo belum menangkap suaramu, coba bicara sedikit lebih dekat atau ketik di bawah'
            );
          }
          callbacks.onDuckAudio(false);
          finishActiveSession();
        } else if (noSleepEnabled) {
          consecutiveErrors = 0;
        }
        return;
      }
      consecutiveErrors += 1;
      if (mode === 'active') {
        callbacks.onDuckAudio(false);
        callbacks.onStatusChange('error');
        callbacks.onError('Pengenalan suara sempat terganggu. Coba Mic lagi atau pakai Chat Ketik Leo.');
        activeSession = false;
      }
    };

    rec.onend = () => {
      if (recognition === rec) {
        recognition = null;
      }
      if (disposed) return;
      if (mode === 'active' && activeSession) {
        // Keep session alive if an early no-speech auto-retry timer is pending
        if (restartTimer !== null) return;
        callbacks.onDuckAudio(false);
        finishActiveSession();
      } else if (mode === 'standby' && standbyEnabled && !activeSession) {
        scheduleStandbyRestart();
      }
    };

    try {
      rec.start();
    } catch {
      if (mode === 'standby') {
        consecutiveErrors += 1;
        scheduleStandbyRestart();
      } else {
        callbacks.onDuckAudio(false);
        finishActiveSession();
      }
    }
  };

  return {
    startStandby() {
      if (disposed) return;
      standbyEnabled = true;
      saveHandsFreeVoiceEnabled(true);
      if (noSleepEnabled) {
        acquireScreenWakeLock();
      }
      if (!activeSession) {
        launchRecognition('standby', 'id-ID');
      }
    },

    stopStandby() {
      standbyEnabled = false;
      saveHandsFreeVoiceEnabled(false);
      releaseScreenWakeLock();
      clearTimers();
      if (!activeSession) {
        stopRecognitionSafe();
        callbacks.onStatusChange('idle');
      }
    },

    setNoSleep(enabled: boolean) {
      noSleepEnabled = Boolean(enabled);
      writeSafeStorage(VOICE_NO_SLEEP_STORAGE_KEY, noSleepEnabled ? '1' : '0');
      if (noSleepEnabled) {
        consecutiveErrors = 0;
        if (standbyEnabled && !disposed) {
          acquireScreenWakeLock();
        }
      } else {
        releaseScreenWakeLock();
      }
    },

    triggerActiveListening(preferredLang: VoiceCommandLanguage = 'id-ID') {
      if (disposed) return;
      clearTimers();
      stopRecognitionSafe();
      echoGuardUntilMs = 0;
      sessionGen += 1;
      const myGen = sessionGen;
      activeSession = true;
      activeStartedAtMs = Date.now();
      activeNoSpeechRetried = false;
      activeTransientRetried = false;
      activeHadTranscript = false;
      // Immediately duck music volume to 15% in 150ms across TWS/wired/speaker
      callbacks.onDuckAudio(true);
      callbacks.onStatusChange('listening');
      callbacks.onTranscript('', false);

      // Non-blocking microphone permission pre-check in Web/PWA browsers
      if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
        void navigator.permissions
          .query({ name: 'microphone' as PermissionName })
          .then((permStatus) => {
            if (disposed || !activeSession || myGen !== sessionGen) return;
            if (permStatus.state === 'denied') {
              stopRecognitionSafe();
              clearTimers();
              activeSession = false;
              callbacks.onDuckAudio(false);
              callbacks.onStatusChange('error');
              callbacks.onError(
                'Izin mikrofon browser diblokir. Aktifkan izin mikrofon di pengaturan situs lalu coba lagi, atau pakai Chat Ketik Leo.'
              );
            }
          })
          .catch(() => {
            // Some browsers (Safari/Firefox) throw on permissions.query('microphone') — proceed normally
          });
      }

      // Start SpeechRecognition directly without opening a parallel getUserMedia stream
      // (avoids mic device contention / no-speech / aborted errors in browsers & WebView)
      launchRecognition('active', preferredLang);

      // Auto-close if user stays silent (extended to 18s in Leo No Sleep mode vs 9s default)
      const silenceTimeoutMs = noSleepEnabled ? 18_000 : 9_000;
      activeSilenceTimer = window.setTimeout(() => {
        if (!activeSession || disposed || myGen !== sessionGen) return;
        stopRecognitionSafe();
        callbacks.onDuckAudio(false);
        finishActiveSession(myGen);
      }, silenceTimeoutMs);
    },

    cancelListening() {
      sessionGen += 1;
      echoGuardUntilMs = 0;
      clearTimers();
      stopRecognitionSafe();
      activeSession = false;
      activeNoSpeechRetried = false;
      activeTransientRetried = false;
      activeHadTranscript = false;
      callbacks.onDuckAudio(false);
      if (standbyEnabled && !disposed) {
        callbacks.onStatusChange('standby');
        scheduleStandbyRestart();
      } else if (!disposed) {
        callbacks.onStatusChange('idle');
      }
    },

    notifyTtsSpeaking(speaking: boolean) {
      // Hard 18s ceiling prevents permanent wake-word deafness if browser/WebView drops TTS onend
      echoGuardUntilMs = speaking ? Date.now() + 18_000 : Date.now() + 450;
    },

    async submitTextCommand(text: string) {
      const clean = (text || '').trim();
      if (!clean || disposed) return;
      clearTimers();
      stopRecognitionSafe();
      echoGuardUntilMs = 0;
      sessionGen += 1;
      const myGen = sessionGen;
      activeSession = true;
      callbacks.onDuckAudio(true);
      callbacks.onTranscript(clean, true);
      const parsed = parseVoiceIntent(clean);
      try {
        await handleParsedIntent(parsed, myGen);
      } finally {
        if (myGen === sessionGen) {
          callbacks.onDuckAudio(false);
        }
      }
    },

    dispose() {
      disposed = true;
      standbyEnabled = false;
      activeSession = false;
      releaseScreenWakeLock();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      clearTimers();
      stopRecognitionSafe();
      callbacks.onDuckAudio(false);
    },
  };
}
