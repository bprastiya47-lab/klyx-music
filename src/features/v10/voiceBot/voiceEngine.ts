import { readSafeStorage, writeSafeStorage } from '../../../utils/safeStorage';
import {
  hasWakeWord,
  parseVoiceIntent,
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

export const VOICE_HANDSFREE_STORAGE_KEY = 'takt_v10_voice_x_handsfree_v1';
export const VOICE_TTS_STORAGE_KEY = 'takt_v10_voice_x_tts_v1';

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
  triggerActiveListening: (preferredLang?: VoiceCommandLanguage) => void;
  cancelListening: () => void;
  submitTextCommand: (text: string) => Promise<void>;
  dispose: () => void;
}

/**
 * Global Hands-Free Voice Assistant "X" Controller:
 * - Standby mode listens continuously for wake-word ("Halo X" / "Hey X") anytime globally.
 * - Active listening mode (via wake-word, TWS/wired hardware button, or Orb tap) immediately
 *   ducks music to 15% in 150ms, captures the command, runs intentParser, and restores audio cleanly.
 */
export function createVoiceXController(callbacks: VoiceXControllerCallbacks): VoiceXController {
  let recognition: SpeechRecognitionLike | null = null;
  let standbyEnabled = false;
  let activeSession = false;
  let disposed = false;
  let restartTimer: number | null = null;
  let activeSilenceTimer: number | null = null;
  let micStream: MediaStream | null = null;
  let consecutiveErrors = 0;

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
    const delayMs = Math.min(4000, 350 * Math.pow(1.6, Math.min(consecutiveErrors, 5)));
    restartTimer = window.setTimeout(() => {
      if (!disposed && standbyEnabled && !activeSession) {
        launchRecognition('standby', 'id-ID');
      }
    }, delayMs);
  };

  const finishActiveSession = () => {
    activeSession = false;
    clearTimers();
    releaseMicStream(micStream);
    micStream = null;
    if (standbyEnabled && !disposed) {
      callbacks.onStatusChange('standby');
      scheduleStandbyRestart();
    } else if (!disposed) {
      callbacks.onStatusChange('idle');
    }
  };

  const handleParsedIntent = async (intent: ParsedVoiceIntent) => {
    callbacks.onStatusChange('processing');
    try {
      await callbacks.onIntent(intent);
    } finally {
      finishActiveSession();
    }
  };

  const launchRecognition = (mode: 'standby' | 'active', lang: VoiceCommandLanguage) => {
    if (disposed) return;
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      if (mode === 'active') {
        callbacks.onStatusChange('error');
        callbacks.onError(
          'Browser ini belum mendukung pengenalan suara. Gunakan kotak ketik perintah X di bawah.'
        );
      }
      return;
    }

    stopRecognitionSafe();
    const rec = new Ctor();
    recognition = rec;
    rec.lang = lang;
    rec.continuous = mode === 'standby';
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      consecutiveErrors = 0;
      if (mode === 'active') {
        callbacks.onStatusChange('listening');
      } else {
        callbacks.onStatusChange('standby');
      }
    };

    rec.onresult = (ev) => {
      let fullText = '';
      let isFinal = false;
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const alt = res[0]?.transcript || '';
        fullText += alt;
        if (res.isFinal) isFinal = true;
      }
      const clean = fullText.trim();
      if (!clean) return;

      if (mode === 'standby') {
        if (!hasWakeWord(clean)) return;
        const parsed = parseVoiceIntent(clean);
        // Immediate ducking when wake-word is heard
        callbacks.onDuckAudio(true);
        callbacks.onTranscript(clean, isFinal);

        if (parsed.type === 'wake_only') {
          if (isFinal) {
            // Wake-word alone -> switch into active listening for the command
            stopRecognitionSafe();
            activeSession = true;
            callbacks.onStatusChange('listening');
            launchRecognition('active', parsed.language);
          }
          return;
        }

        if (isFinal) {
          stopRecognitionSafe();
          activeSession = true;
          void handleParsedIntent(parsed);
        }
        return;
      }

      // Active listening mode
      callbacks.onTranscript(clean, isFinal);
      if (activeSilenceTimer !== null) {
        window.clearTimeout(activeSilenceTimer);
      }

      if (isFinal) {
        stopRecognitionSafe();
        const parsed = parseVoiceIntent(clean);
        void handleParsedIntent(parsed);
      } else {
        // Fallback settle if browser delays final flag
        activeSilenceTimer = window.setTimeout(() => {
          if (!activeSession || disposed) return;
          stopRecognitionSafe();
          const parsed = parseVoiceIntent(clean);
          void handleParsedIntent(parsed);
        }, 1800);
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
          'Izin mikrofon ditolak. Aktifkan izin mikrofon browser atau ketik perintah langsung ke X.'
        );
        activeSession = false;
        return;
      }
      if (code === 'no-speech' || code === 'aborted') {
        if (mode === 'active') {
          callbacks.onDuckAudio(false);
          finishActiveSession();
        }
        return;
      }
      consecutiveErrors += 1;
      if (mode === 'active') {
        callbacks.onDuckAudio(false);
        callbacks.onStatusChange('error');
        callbacks.onError('Koneksi suara terganggu. Ketuk Orb X atau ketik perintahmu.');
        activeSession = false;
      }
    };

    rec.onend = () => {
      if (recognition === rec) {
        recognition = null;
      }
      if (disposed) return;
      if (mode === 'active' && activeSession) {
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
      if (!activeSession) {
        launchRecognition('standby', 'id-ID');
      }
    },

    stopStandby() {
      standbyEnabled = false;
      saveHandsFreeVoiceEnabled(false);
      clearTimers();
      if (!activeSession) {
        stopRecognitionSafe();
        callbacks.onStatusChange('idle');
      }
    },

    triggerActiveListening(preferredLang: VoiceCommandLanguage = 'id-ID') {
      if (disposed) return;
      clearTimers();
      stopRecognitionSafe();
      activeSession = true;
      // Immediately duck music volume to 15% in 150ms across TWS/wired/speaker
      callbacks.onDuckAudio(true);
      callbacks.onStatusChange('listening');
      callbacks.onTranscript('', false);

      // Prime mic constraints (non-blocking) for Bluetooth TWS / wired headset clarity
      void primeVoiceMicRoute().then((stream) => {
        if (disposed || !activeSession) {
          releaseMicStream(stream);
          return;
        }
        releaseMicStream(micStream);
        micStream = stream;
      });

      launchRecognition('active', preferredLang);

      // Auto-close if user stays silent for 8 seconds
      activeSilenceTimer = window.setTimeout(() => {
        if (!activeSession || disposed) return;
        stopRecognitionSafe();
        callbacks.onDuckAudio(false);
        finishActiveSession();
      }, 8000);
    },

    cancelListening() {
      clearTimers();
      stopRecognitionSafe();
      releaseMicStream(micStream);
      micStream = null;
      activeSession = false;
      callbacks.onDuckAudio(false);
      if (standbyEnabled && !disposed) {
        callbacks.onStatusChange('standby');
        scheduleStandbyRestart();
      } else if (!disposed) {
        callbacks.onStatusChange('idle');
      }
    },

    async submitTextCommand(text: string) {
      const clean = (text || '').trim();
      if (!clean || disposed) return;
      clearTimers();
      stopRecognitionSafe();
      activeSession = true;
      callbacks.onDuckAudio(true);
      callbacks.onTranscript(clean, true);
      const parsed = parseVoiceIntent(clean);
      await handleParsedIntent(parsed);
    },

    dispose() {
      disposed = true;
      standbyEnabled = false;
      activeSession = false;
      clearTimers();
      stopRecognitionSafe();
      releaseMicStream(micStream);
      micStream = null;
      callbacks.onDuckAudio(false);
    },
  };
}
