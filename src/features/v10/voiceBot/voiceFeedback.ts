import type { VoiceCommandLanguage, VoiceIntentType } from './intentParser';
import { pickWakeGreeting } from './curhatEngine';
import {
  isAndroidScreenOffVoiceSupported,
  speakNativeAndroidTts,
  stopNativeAndroidTts,
} from './nativeVoiceBridge';

export interface VoiceFeedbackContext {
  trackTitle?: string;
  trackArtist?: string;
  playlistName?: string;
  moodKey?: string;
  volumePercent?: number;
  muted?: boolean;
  found?: boolean;
  sleepMinutes?: number | 'end-of-track' | null;
  lyricsOpened?: boolean;
}

/**
 * Generates concise, natural TTS confirmation copy matching the user's spoken language (ID / EN).
 */
export function buildVoiceConfirmationText(
  intent: VoiceIntentType,
  lang: VoiceCommandLanguage,
  ctx: VoiceFeedbackContext = {}
): string {
  const isEn = lang === 'en-US';
  switch (intent) {
    case 'wake_only':
      return pickWakeGreeting(lang);
    case 'next':
      return isEn ? 'Skipping to the next track.' : 'Lanjut ke lagu berikutnya.';
    case 'prev':
      return isEn ? 'Playing the previous track.' : 'Kembali ke lagu sebelumnya.';
    case 'repeat_track':
      return isEn ? 'Restarting this song.' : 'Mengulang lagu dari awal.';
    case 'pause':
      return isEn ? 'Music paused.' : 'Musik dijeda.';
    case 'play':
      return isEn ? 'Resuming playback.' : 'Melanjutkan pemutaran.';
    case 'volume_up':
      return isEn
        ? `Volume up${ctx.volumePercent !== undefined ? ` to ${ctx.volumePercent} percent` : ''}.`
        : `Volume dinaikkan${ctx.volumePercent !== undefined ? ` ke ${ctx.volumePercent} persen` : ''}.`;
    case 'volume_down':
      return isEn
        ? `Volume down${ctx.volumePercent !== undefined ? ` to ${ctx.volumePercent} percent` : ''}.`
        : `Volume diturunkan${ctx.volumePercent !== undefined ? ` ke ${ctx.volumePercent} persen` : ''}.`;
    case 'volume_mute':
      return ctx.muted
        ? isEn
          ? 'Audio muted.'
          : 'Suara dibisukan.'
        : isEn
          ? 'Audio unmuted.'
          : 'Suara diaktifkan kembali.';
    case 'like':
      return ctx.trackTitle
        ? isEn
          ? `Added ${ctx.trackTitle} to favorites.`
          : `${ctx.trackTitle} ditambahkan ke favorit.`
        : isEn
          ? 'Added to favorites.'
          : 'Ditambahkan ke favorit.';
    case 'block':
      return ctx.trackTitle
        ? isEn
          ? `Blocked ${ctx.trackTitle} and its duplicates. Skipping next.`
          : `${ctx.trackTitle} dan semua duplikatnya diblokir. Lanjut ke lagu berikutnya.`
        : isEn
          ? 'Track blocked. Skipping next.'
          : 'Lagu diblokir. Lanjut ke lagu berikutnya.';
    case 'identify_current':
      if (ctx.trackTitle) {
        return isEn
          ? `Now playing ${ctx.trackTitle}${ctx.trackArtist ? ` by ${ctx.trackArtist}` : ''}.`
          : `Sedang memutar ${ctx.trackTitle}${ctx.trackArtist ? ` oleh ${ctx.trackArtist}` : ''}.`;
      }
      return isEn ? 'No song is currently playing.' : 'Belum ada lagu yang sedang diputar.';
    case 'play_song':
    case 'search':
      if (ctx.found && ctx.trackTitle) {
        return isEn
          ? `Playing ${ctx.trackTitle}${ctx.trackArtist ? ` by ${ctx.trackArtist}` : ''}.`
          : `Memutar ${ctx.trackTitle}${ctx.trackArtist ? ` oleh ${ctx.trackArtist}` : ''}.`;
      }
      return isEn
        ? 'Sorry, I could not find an available match for that song.'
        : 'Maaf, lagu tersebut tidak ditemukan atau sedang diblokir.';
    case 'play_playlist':
      if (ctx.found && ctx.playlistName) {
        return isEn
          ? `Playing playlist ${ctx.playlistName}.`
          : `Memutar playlist ${ctx.playlistName}.`;
      }
      return isEn
        ? 'I could not find a playlist with that name.'
        : 'Playlist dengan nama tersebut tidak ditemukan.';
    case 'play_mood':
      return isEn
        ? `Playing ${ctx.moodKey || 'curated'} mood music.`
        : `Memutar lagu mood ${ctx.moodKey || 'pilihan'}.`;
    case 'tempo_slower':
      return ctx.found && ctx.trackTitle
        ? isEn
          ? `Switching to a calmer vibe: ${ctx.trackTitle}.`
          : `Oke, X ganti ke lagu yang lebih santai dan pelan: ${ctx.trackTitle}.`
        : isEn
          ? 'Looking for a calmer, slower song for you.'
          : 'X sedang mencarikan lagu yang lebih pelan buat kamu.';
    case 'tempo_faster':
      return ctx.found && ctx.trackTitle
        ? isEn
          ? `Turning up the energy with ${ctx.trackTitle}.`
          : `Siap, X naikin semangatnya dengan ${ctx.trackTitle}.`
        : isEn
          ? 'Looking for a more upbeat track for you.'
          : 'X sedang mencarikan lagu yang lebih kenceng dan semangat.';
    case 'sleep_timer':
      if (ctx.sleepMinutes === null) {
        return isEn ? 'Sleep timer turned off.' : 'Sleep timer dimatikan.';
      }
      if (ctx.sleepMinutes === 'end-of-track') {
        return isEn
          ? 'Sleep timer set to stop after this song.'
          : 'Sleep timer diatur berhenti setelah lagu ini selesai.';
      }
      return isEn
        ? `Sleep timer set for ${ctx.sleepMinutes ?? 30} minutes.`
        : `Sleep timer aktif untuk ${ctx.sleepMinutes ?? 30} menit.`;
    case 'lyrics_mode':
      return ctx.lyricsOpened === false
        ? isEn
          ? 'Closing lyrics view.'
          : 'Mode lirik ditutup.'
        : ctx.trackTitle
          ? isEn
            ? `Showing synced lyrics for ${ctx.trackTitle}.`
            : `Membuka mode lirik untuk ${ctx.trackTitle}.`
          : isEn
            ? 'Play a song first to view synced lyrics.'
            : 'Putar lagu dulu untuk membuka mode lirik.';
    case 'add_to_playlist':
      if (ctx.found && ctx.playlistName) {
        return isEn
          ? `Added ${ctx.trackTitle || 'this song'} to playlist ${ctx.playlistName}.`
          : `${ctx.trackTitle || 'Lagu ini'} ditambahkan ke playlist ${ctx.playlistName}.`;
      }
      return isEn
        ? 'No song is currently playing to add to a playlist.'
        : 'Belum ada lagu aktif untuk ditambahkan ke playlist.';
    case 'play_similar':
      if (ctx.found && ctx.trackTitle) {
        return isEn
          ? `Playing a similar vibe: ${ctx.trackTitle}.`
          : `Memutar lagu yang mirip: ${ctx.trackTitle}.`;
      }
      return isEn
        ? 'Could not find similar tracks right now.'
        : 'Belum menemukan lagu yang mirip saat ini.';
    case 'curhat':
      return isEn
        ? 'I am right here listening. Let me play something comforting for you.'
        : 'X di sini kok buat dengerin kamu. Biar X puterin lagu yang pas buat nemenin ya.';
    default:
      return isEn
        ? 'Sorry, I did not catch that command.'
        : 'Maaf, perintah belum dikenali. Coba ucapkan lanjut, jeda, atau cerita ke X.';
  }
}

export function isTtsSupported(): boolean {
  if (isAndroidScreenOffVoiceSupported()) return true;
  return typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined';
}

export function stopVoiceFeedback(): void {
  if (isAndroidScreenOffVoiceSupported()) {
    void stopNativeAndroidTts();
  }
  if (typeof window === 'undefined' || typeof window.speechSynthesis === 'undefined') return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore synth cancel errors
  }
}

function selectPreferredVoice(lang: VoiceCommandLanguage): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || typeof window.speechSynthesis === 'undefined') return null;
  try {
    const voices = window.speechSynthesis.getVoices() || [];
    if (voices.length === 0) return null;
    const prefix = lang.slice(0, 2).toLowerCase();
    const exact = voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase());
    if (exact) return exact;
    return voices.find((v) => v.lang.toLowerCase().startsWith(prefix)) || null;
  } catch {
    return null;
  }
}

/**
 * Speaks concise natural confirmation via Native Android TextToSpeech on APK
 * or browser SpeechSynthesis on Web/Desktop/iOS, invoking lifecycle callbacks
 * so Smart Audio Ducking stays active while X is speaking.
 */
export async function speakVoiceFeedback(
  text: string,
  lang: VoiceCommandLanguage,
  hooks: { onStart?: () => void; onEnd?: () => void } = {}
): Promise<void> {
  if (!text.trim()) {
    hooks.onEnd?.();
    return;
  }

  // Native Android APK TTS first (WebView speechSynthesis is frequently silent on Android)
  if (isAndroidScreenOffVoiceSupported()) {
    hooks.onStart?.();
    try {
      const spoken = await speakNativeAndroidTts(text, lang);
      if (spoken) {
        hooks.onEnd?.();
        return;
      }
    } catch {
      // Fall through to Web SpeechSynthesis fallback if available
    }
  }

  if (
    typeof window === 'undefined' ||
    typeof window.speechSynthesis === 'undefined' ||
    typeof SpeechSynthesisUtterance === 'undefined'
  ) {
    hooks.onEnd?.();
    return;
  }

  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      hooks.onEnd?.();
      resolve();
    };

    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = lang;
      utterance.rate = 1.04;
      utterance.pitch = 1.0;
      utterance.volume = 1.0;
      const voice = selectPreferredVoice(lang);
      if (voice) utterance.voice = voice;

      // Safety timer in case mobile Safari/WebView drops onend (supports warm curhat replies up to 14.5s)
      const maxMs = Math.min(14500, Math.max(2400, text.length * 95));
      const guard = window.setTimeout(done, maxMs);

      utterance.onstart = () => {
        hooks.onStart?.();
      };
      utterance.onend = () => {
        window.clearTimeout(guard);
        done();
      };
      utterance.onerror = () => {
        window.clearTimeout(guard);
        done();
      };

      hooks.onStart?.();
      window.speechSynthesis.speak(utterance);
    } catch {
      done();
    }
  });
}
