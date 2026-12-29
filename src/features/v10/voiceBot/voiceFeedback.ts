import type {
  VoiceBoosterAction,
  VoiceCommandLanguage,
  VoiceEqAction,
  VoiceIntentType,
  VoiceMediaMode,
} from './intentParser';
import { pickWakeGreeting } from './curhatEngine';
import {
  isAndroidScreenOffVoiceSupported,
  speakNativeAndroidTts,
  stopNativeAndroidTts,
} from './nativeVoiceBridge';
import {
  loadLeoVoiceGender,
  prepareNaturalTtsText,
  resolveLeoVoicePitch,
  selectPreferredLeoVoice,
  type LeoVoiceGender,
} from './leoVoiceProfile';
import { readSafeStorage, writeSafeStorage } from '../../../utils/safeStorage';

export type VoiceFeedbackMode = 'auto' | 'normal' | 'concise' | 'night';

export const VOICE_FEEDBACK_MODE_STORAGE_KEY = 'refourx_v13_voice_feedback_mode_v1';
export const ALLOW_VOICE_RECORDING_DISK_PERSISTENCE = false as const;

export interface EffectiveVoiceFeedbackProfile {
  requestedMode: VoiceFeedbackMode;
  effectiveMode: 'normal' | 'concise' | 'night';
  isNightQuietHours: boolean;
  concise: boolean;
  volume: number;
  rate: number;
  pitch: number;
}

export interface VoiceFeedbackContext {
  trackTitle?: string;
  trackArtist?: string;
  playlistName?: string;
  moodKey?: string;
  volumePercent?: number;
  playbackRate?: number;
  shuffleEnabled?: boolean;
  repeatMode?: 'off' | 'all' | 'one';
  nextTrackTitle?: string;
  nextTrackArtist?: string;
  timeText?: string;
  muted?: boolean;
  found?: boolean;
  sleepMinutes?: number | 'end-of-track' | null;
  lyricsOpened?: boolean;
  eqAction?: VoiceEqAction;
  eqPresetName?: string;
  boosterAction?: VoiceBoosterAction;
  boosterPercent?: number;
  drivingOpened?: boolean;
  compoundSummary?: string;
  artistQuery?: string;
  seekDeltaSec?: number;
  mediaMode?: VoiceMediaMode;
  radioStationName?: string;
  trackCount?: number;
  focusMinutes?: number;
  ambienceLabel?: string;
  ambienceAction?: 'on' | 'off';
  chorusAnswer?: string;
  knowledgeAnswer?: string;
  statsAnswer?: string;
  explanationText?: string;
  quizText?: string;
  concise?: boolean;
}

export function loadVoiceFeedbackMode(): VoiceFeedbackMode {
  const raw = readSafeStorage(VOICE_FEEDBACK_MODE_STORAGE_KEY);
  if (raw === 'normal' || raw === 'concise' || raw === 'night' || raw === 'auto') {
    return raw;
  }
  return 'auto';
}

export function saveVoiceFeedbackMode(mode: VoiceFeedbackMode): void {
  writeSafeStorage(VOICE_FEEDBACK_MODE_STORAGE_KEY, mode);
}

/**
 * Returns true during local night quiet hours (22:00 - 05:59) so Leo speaks softer & more concisely.
 */
export function isNightQuietHours(now: Date = new Date()): boolean {
  const hour = now.getHours();
  return hour >= 22 || hour < 6;
}

/**
 * Computes effective TTS volume, rate, and verbosity based on user mode and local clock.
 */
export function resolveEffectiveVoiceFeedbackProfile(
  mode: VoiceFeedbackMode = loadVoiceFeedbackMode(),
  now: Date = new Date()
): EffectiveVoiceFeedbackProfile {
  const night = isNightQuietHours(now);
  if (mode === 'night' || (mode === 'auto' && night)) {
    return {
      requestedMode: mode,
      effectiveMode: 'night',
      isNightQuietHours: night,
      concise: true,
      volume: 0.46,
      rate: 0.99,
      pitch: 0.98,
    };
  }
  if (mode === 'concise') {
    return {
      requestedMode: mode,
      effectiveMode: 'concise',
      isNightQuietHours: night,
      concise: true,
      volume: 0.88,
      rate: 1.12,
      pitch: 1.02,
    };
  }
  return {
    requestedMode: mode,
    effectiveMode: 'normal',
    isNightQuietHours: night,
    concise: false,
    volume: 1.0,
    rate: 1.08,
    pitch: 1.01,
  };
}

/**
 * Shortens verbose responses to the first crisp sentence when Concise or Night mode is active.
 */
export function toConciseVoiceReply(text: string): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const firstSentenceMatch = clean.match(/^(.+?[.!?])(?:\s+|$)/);
  const candidate = firstSentenceMatch ? firstSentenceMatch[1].trim() : clean;
  if (candidate.length <= 96) return candidate;
  return `${candidate.slice(0, 92).replace(/\s+\S*$/, '').trim()}.`;
}

function cleanSpokenTitle(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/\s*[\(\[\{【（][^)\]}】）]*[\)\]\}】）]/g, ' ')
    .replace(/\s*[\(\[\{【（]\s*(?:official|video|klip|mv|lirik|lyrics|audio|live|hd|4k).*$/i, '')
    .replace(/\s*\|.*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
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
  const spokenTitle = cleanSpokenTitle(ctx.trackTitle);
  const spokenNextTitle = cleanSpokenTitle(ctx.nextTrackTitle);
  const concise = Boolean(ctx.concise);

  let full = '';
  switch (intent) {
    case 'wake_only':
      full = concise
        ? isEn
          ? 'Yes, Leo is listening.'
          : 'Iya, Leo mendengarkan.'
        : pickWakeGreeting(lang);
      break;
    case 'next':
      full = isEn ? 'Next track.' : 'Lanjut ke lagu berikutnya.';
      break;
    case 'prev':
      full = isEn ? 'Previous track.' : 'Kembali ke lagu sebelumnya.';
      break;
    case 'repeat_track':
      full = isEn ? 'Restarting song.' : 'Mengulang lagu dari awal.';
      break;
    case 'pause':
      full = isEn ? 'Music paused.' : 'Musik dijeda.';
      break;
    case 'play':
      full = isEn ? 'Resuming playback.' : 'Melanjutkan pemutaran.';
      break;
    case 'volume_up':
      full = isEn
        ? `Volume up${ctx.volumePercent !== undefined ? ` to ${ctx.volumePercent} percent` : ''}.`
        : `Volume dinaikkan${ctx.volumePercent !== undefined ? ` ke ${ctx.volumePercent} persen` : ''}.`;
      break;
    case 'volume_down':
      full = isEn
        ? `Volume down${ctx.volumePercent !== undefined ? ` to ${ctx.volumePercent} percent` : ''}.`
        : `Volume diturunkan${ctx.volumePercent !== undefined ? ` ke ${ctx.volumePercent} persen` : ''}.`;
      break;
    case 'volume_set':
      full = isEn
        ? `Volume set to ${ctx.volumePercent ?? 50} percent.`
        : `Volume diatur ke ${ctx.volumePercent ?? 50} persen.`;
      break;
    case 'volume_mute':
      full = ctx.muted
        ? isEn
          ? 'Audio muted.'
          : 'Suara dibisukan.'
        : isEn
          ? 'Audio unmuted.'
          : 'Suara diaktifkan kembali.';
      break;
    case 'set_speed': {
      const rate = ctx.playbackRate ?? 1;
      full = isEn
        ? rate === 1
          ? 'Playback speed back to normal.'
          : `Playback speed set to ${rate}x.`
        : rate === 1
          ? 'Kecepatan putar kembali normal.'
          : `Kecepatan putar diatur ke ${rate} kali.`;
      break;
    }
    case 'toggle_shuffle':
      full = ctx.shuffleEnabled
        ? isEn
          ? 'Shuffle turned on.'
          : 'Mode acak dinyalakan.'
        : isEn
          ? 'Shuffle turned off.'
          : 'Mode acak dimatikan.';
      break;
    case 'cycle_repeat':
      if (ctx.repeatMode === 'one') {
        full = isEn ? 'Repeat one song enabled.' : 'Mode ulang satu lagu aktif.';
      } else if (ctx.repeatMode === 'all') {
        full = isEn ? 'Repeat all queue enabled.' : 'Mode ulang semua antrean aktif.';
      } else {
        full = isEn ? 'Repeat turned off.' : 'Mode ulang dimatikan.';
      }
      break;
    case 'like':
      full = spokenTitle
        ? isEn
          ? `Added ${spokenTitle} to favorites.`
          : `${spokenTitle} ditambahkan ke favorit.`
        : isEn
          ? 'Added to favorites.'
          : 'Ditambahkan ke favorit.';
      break;
    case 'block':
      full = spokenTitle
        ? isEn
          ? `Blocked ${spokenTitle} and its duplicates. Skipping next.`
          : `${spokenTitle} dan semua duplikatnya diblokir. Lanjut ke lagu berikutnya.`
        : isEn
          ? 'Track blocked. Skipping next.'
          : 'Lagu diblokir. Lanjut ke lagu berikutnya.';
      break;
    case 'identify_current':
      if (spokenTitle) {
        full = isEn
          ? `Now playing ${spokenTitle}${ctx.trackArtist ? ` by ${ctx.trackArtist}` : ''}.`
          : `Sedang memutar ${spokenTitle}${ctx.trackArtist ? ` oleh ${ctx.trackArtist}` : ''}.`;
      } else {
        full = isEn ? 'No song is currently playing.' : 'Belum ada lagu yang sedang diputar.';
      }
      break;
    case 'whats_next':
      if (spokenNextTitle) {
        full = isEn
          ? `Up next is ${spokenNextTitle}${ctx.nextTrackArtist ? ` by ${ctx.nextTrackArtist}` : ''}.`
          : `Lagu berikutnya adalah ${spokenNextTitle}${ctx.nextTrackArtist ? ` oleh ${ctx.nextTrackArtist}` : ''}.`;
      } else {
        full = isEn
          ? 'No upcoming track queued yet — Auto-Radio will pick a matching song next.'
          : 'Antrean berikutnya masih kosong, nanti Antrean Pintar otomatis carikan lagu selaras.';
      }
      break;
    case 'tell_time':
      full = ctx.timeText || (isEn ? 'Checking local time.' : 'Mengecek waktu sekarang.');
      break;
    case 'eq_control':
      if (ctx.eqAction === 'bass_boost_on') {
        full = isEn ? 'Bass boost enabled.' : 'Bass boost dinyalakan.';
      } else if (ctx.eqAction === 'bass_boost_off') {
        full = isEn ? 'Bass boost turned off.' : 'Bass boost dimatikan.';
      } else if (ctx.eqAction === 'preset' && ctx.eqPresetName) {
        full = isEn
          ? `Equalizer preset set to ${ctx.eqPresetName}.`
          : `Equalizer diatur ke preset ${ctx.eqPresetName}.`;
      } else if (ctx.eqAction === 'close') {
        full = isEn ? 'Equalizer closed.' : 'Equalizer ditutup.';
      } else {
        full = isEn ? 'Opening equalizer.' : 'Membuka equalizer.';
      }
      break;
    case 'booster_control':
      if (ctx.boosterAction === 'off') {
        full = isEn ? 'Volume booster turned off.' : 'Volume booster dimatikan.';
      } else if (ctx.boosterAction === 'open') {
        full = isEn ? 'Opening volume booster.' : 'Membuka volume booster.';
      } else {
        const pct = ctx.boosterPercent ?? 175;
        full = isEn
          ? `Volume booster set to ${pct} percent.`
          : `Volume booster diatur ke ${pct} persen.`;
      }
      break;
    case 'driving_mode':
      full =
        ctx.drivingOpened === false
          ? isEn
            ? 'Closing driving mode.'
            : 'Mode berkendara ditutup.'
          : isEn
            ? 'Opening driving mode.'
            : 'Mode berkendara dibuka.';
      break;
    case 'compound':
      full =
        ctx.compoundSummary ||
        (isEn ? 'Done running your commands.' : 'Siap, semua perintah sudah dijalankan.');
      break;
    case 'play_song':
    case 'search':
      if (ctx.found && spokenTitle) {
        full = isEn
          ? `Playing ${spokenTitle}${ctx.trackArtist ? ` by ${ctx.trackArtist}` : ''}.`
          : `Memutar ${spokenTitle}${ctx.trackArtist ? ` oleh ${ctx.trackArtist}` : ''}.`;
      } else {
        full = isEn
          ? 'Sorry, I could not find an available match for that song.'
          : 'Maaf, lagu tersebut tidak ditemukan atau sedang diblokir.';
      }
      break;
    case 'play_playlist':
      if (ctx.found && ctx.playlistName) {
        full = isEn
          ? `Playing playlist ${ctx.playlistName}.`
          : `Memutar playlist ${ctx.playlistName}.`;
      } else {
        full = isEn
          ? 'I could not find a playlist with that name.'
          : 'Playlist dengan nama tersebut tidak ditemukan.';
      }
      break;
    case 'play_mood':
      full = isEn
        ? `Playing ${ctx.moodKey || 'curated'} mood music.`
        : `Memutar lagu mood ${ctx.moodKey || 'pilihan'}.`;
      break;
    case 'tempo_slower':
      full =
        ctx.found && ctx.trackTitle
          ? isEn
            ? `Switching to a calmer vibe: ${ctx.trackTitle}.`
            : `Oke, Leo ganti ke lagu yang lebih santai dan pelan: ${ctx.trackTitle}.`
          : isEn
            ? 'Looking for a calmer, slower song for you.'
            : 'Leo sedang mencarikan lagu yang lebih pelan buat kamu.';
      break;
    case 'tempo_faster':
      full =
        ctx.found && ctx.trackTitle
          ? isEn
            ? `Turning up the energy with ${ctx.trackTitle}.`
            : `Siap, Leo naikin semangatnya dengan ${ctx.trackTitle}.`
          : isEn
            ? 'Looking for a more upbeat track for you.'
            : 'Leo sedang mencarikan lagu yang lebih kenceng dan semangat.';
      break;
    case 'sleep_timer':
      if (ctx.sleepMinutes === null) {
        full = isEn ? 'Sleep timer turned off.' : 'Sleep timer dimatikan.';
      } else if (ctx.sleepMinutes === 'end-of-track') {
        full = isEn
          ? 'Sleep timer set to stop after this song.'
          : 'Sleep timer diatur berhenti setelah lagu ini selesai.';
      } else {
        full = isEn
          ? `Sleep timer set for ${ctx.sleepMinutes ?? 30} minutes.`
          : `Sleep timer aktif untuk ${ctx.sleepMinutes ?? 30} menit.`;
      }
      break;
    case 'lyrics_mode':
      full =
        ctx.lyricsOpened === false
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
      break;
    case 'add_to_playlist':
      if (ctx.found && ctx.playlistName) {
        full = isEn
          ? `Added ${ctx.trackTitle || 'this song'} to playlist ${ctx.playlistName}.`
          : `${ctx.trackTitle || 'Lagu ini'} ditambahkan ke playlist ${ctx.playlistName}.`;
      } else {
        full = isEn
          ? 'No song is currently playing to add to a playlist.'
          : 'Belum ada lagu aktif untuk ditambahkan ke playlist.';
      }
      break;
    case 'play_similar':
      if (ctx.found && ctx.trackTitle) {
        full = isEn
          ? `Playing a similar vibe: ${ctx.trackTitle}.`
          : `Memutar lagu yang mirip: ${ctx.trackTitle}.`;
      } else {
        full = isEn
          ? 'Could not find similar tracks right now.'
          : 'Belum menemukan lagu yang mirip saat ini.';
      }
      break;
    case 'open_artist':
      full = ctx.artistQuery
        ? isEn
          ? `Opening artist profile for ${ctx.artistQuery}.`
          : `Membuka profil artis ${ctx.artistQuery}.`
        : isEn
          ? 'Which artist profile should Leo open?'
          : 'Mau buka profil artis siapa nih?';
      break;
    case 'seek_relative': {
      const delta = ctx.seekDeltaSec ?? 15;
      const absSec = Math.abs(Math.round(delta));
      full = delta >= 0
        ? isEn
          ? `Skipped forward ${absSec} seconds.`
          : `Maju ${absSec} detik.`
        : isEn
          ? `Rewound ${absSec} seconds.`
          : `Mundur ${absSec} detik.`;
      break;
    }
    case 'queue_next':
      full = ctx.found && spokenTitle
        ? isEn
          ? `Queued ${spokenTitle} to play next.`
          : `${spokenTitle} sudah ditaruh di antrean berikutnya.`
        : isEn
          ? 'Could not find that track to queue next.'
          : 'Maaf, lagu itu belum ketemu untuk ditaruh di antrean berikutnya.';
      break;
    case 'save_offline':
      full = ctx.found && spokenTitle
        ? isEn
          ? `Saving ${spokenTitle} for offline playback.`
          : `Menyimpan ${spokenTitle} ke Offline Deck.`
        : isEn
          ? 'Play a song first so Leo can save it offline.'
          : 'Putar lagu dulu supaya Leo bisa simpan ke offline.';
      break;
    case 'switch_media_mode':
      if (ctx.mediaMode === 'video') {
        full = isEn ? 'Switched to video mode.' : 'Pindah ke mode video.';
      } else if (ctx.mediaMode === 'alternate_source') {
        full = isEn ? 'Switching to an alternate audio source.' : 'Mengganti ke sumber lagu alternatif.';
      } else {
        full = isEn ? 'Switched back to audio mode.' : 'Kembali ke mode audio hemat kuota.';
      }
      break;
    case 'play_radio':
      full = ctx.radioStationName
        ? isEn
          ? `Tuning into ${ctx.radioStationName} live radio.`
          : `Memutar siaran radio ${ctx.radioStationName}.`
        : isEn
          ? 'Opening live radio.'
          : 'Membuka siaran radio live.';
      break;
    case 'create_smart_playlist':
      full = ctx.found && ctx.playlistName
        ? isEn
          ? `Created playlist ${ctx.playlistName} with ${ctx.trackCount ?? 8} tracks and started playing.`
          : `Playlist ${ctx.playlistName} berisi ${ctx.trackCount ?? 8} lagu sudah Leo buat dan siap diputar.`
        : isEn
          ? 'Could not find enough tracks to build that smart playlist right now.'
          : 'Belum cukup lagu yang cocok untuk membuat smart playlist itu sekarang.';
      break;
    case 'start_focus_timer':
      full = isEn
        ? `Focus timer set for ${ctx.focusMinutes ?? 25} minutes. Starting your focus soundtrack.`
        : `Timer fokus ${ctx.focusMinutes ?? 25} menit aktif. Leo langsung putarkan musik fokus buatmu.`;
      break;
    case 'listening_stats':
      full = ctx.statsAnswer || (isEn ? 'Checking your listening stats.' : 'Mengecek statistik dengarmu.');
      break;
    case 'mini_knowledge':
      full = ctx.knowledgeAnswer || (isEn ? 'Here is what Leo found.' : 'Ini jawaban cepat dari Leo.');
      break;
    case 'explain_song':
      full = ctx.explanationText || (isEn ? 'Reading the vibe of this track.' : 'Leo sedang membedah tema lagu ini.');
      break;
    case 'artist_knowledge':
      full = ctx.knowledgeAnswer || (isEn ? 'Checking the catalog for that artist.' : 'Leo cek info artis itu di katalog ya.');
      break;
    case 'lyric_quiz':
      full = ctx.quizText || (isEn ? 'Starting Lyric Quiz!' : 'Yuk main Tebak Lirik bareng Leo!');
      break;
    case 'ambience_control':
      if (ctx.ambienceAction === 'off') {
        full = ctx.ambienceLabel
          ? isEn
            ? `Turned off ${ctx.ambienceLabel} ambience.`
            : `Suara ambience ${ctx.ambienceLabel} dimatikan.`
          : isEn
            ? 'All ambience sounds turned off.'
            : 'Semua suara ambience dimatikan.';
      } else {
        full = isEn
          ? `${ctx.ambienceLabel || 'Rain'} ambience turned on.`
          : `Ambience ${ctx.ambienceLabel || 'hujan'} dinyalakan.`;
      }
      break;
    case 'open_studio_clip':
      full = ctx.chorusAnswer
        ? ctx.chorusAnswer
        : isEn
          ? 'Opening ReFourX Studio and lining up the best chorus clip for you.'
          : 'Membuka ReFourX Studio dan langsung menyiapkan potongan bagian reff terbaik buatmu.';
      break;
    case 'chorus_timestamp':
      full = ctx.chorusAnswer || (isEn ? 'Checking the chorus timestamp for this track.' : 'Leo cek titik reff lagu ini ya.');
      break;
    case 'curhat':
      full = isEn
        ? 'Leo is right here listening. Let me play something comforting for you.'
        : 'Leo di sini kok buat dengerin kamu. Biar Leo puterin lagu yang pas buat nemenin ya.';
      break;
    default:
      full = isEn
        ? 'Sorry, Leo did not catch that command.'
        : 'Maaf, perintah belum dikenali. Coba ucapkan lanjut, jeda, atau cerita ke Leo.';
      break;
  }

  return concise ? toConciseVoiceReply(full) : full;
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

function selectPreferredVoice(
  lang: VoiceCommandLanguage,
  gender: LeoVoiceGender
): { voice: SpeechSynthesisVoice | null; matchedGender: boolean } {
  if (typeof window === 'undefined' || typeof window.speechSynthesis === 'undefined') {
    return { voice: null, matchedGender: false };
  }
  try {
    const voices = window.speechSynthesis.getVoices() || [];
    if (voices.length === 0) return { voice: null, matchedGender: false };
    return selectPreferredLeoVoice(voices, lang, gender);
  } catch {
    return { voice: null, matchedGender: false };
  }
}

export interface SpeakVoiceFeedbackHooks {
  onStart?: () => void;
  onEnd?: () => void;
  mode?: VoiceFeedbackMode;
  now?: Date;
  preserveFullText?: boolean;
  voiceGender?: LeoVoiceGender;
}

/**
 * Speaks concise natural confirmation via Native Android TextToSpeech on APK
 * or browser SpeechSynthesis on Web/Desktop/iOS, using Leo's selected voice profile
 * (default: male), automatically softening volume during night hours,
 * and guaranteeing audio-focus / ducking cleanup via onEnd.
 */
export async function speakVoiceFeedback(
  text: string,
  lang: VoiceCommandLanguage,
  hooks: SpeakVoiceFeedbackHooks = {}
): Promise<void> {
  const profile = resolveEffectiveVoiceFeedbackProfile(hooks.mode, hooks.now);
  const voiceGender = hooks.voiceGender ?? loadLeoVoiceGender();
  const baseText =
    profile.concise && !hooks.preserveFullText ? toConciseVoiceReply(text) : text.trim();
  const spokenText = prepareNaturalTtsText(baseText, lang);

  if (!spokenText) {
    hooks.onEnd?.();
    return;
  }

  let started = false;
  const fireStartOnce = () => {
    if (started) return;
    started = true;
    try {
      hooks.onStart?.();
    } catch {
      /* ignore hook error */
    }
  };

  // Native Android APK TTS first (WebView speechSynthesis is frequently silent on Android)
  if (isAndroidScreenOffVoiceSupported()) {
    fireStartOnce();
    try {
      const spoken = await speakNativeAndroidTts(spokenText, lang, {
        volume: profile.volume,
        rate: profile.rate,
        voiceGender,
      });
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
      try {
        hooks.onEnd?.();
      } catch {
        /* ignore hook error */
      }
      resolve();
    };

    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(spokenText);
      utterance.lang = lang;
      utterance.rate = profile.rate;
      utterance.volume = profile.volume;
      const { voice, matchedGender } = selectPreferredVoice(lang, voiceGender);
      if (voice) utterance.voice = voice;
      utterance.pitch = resolveLeoVoicePitch(voiceGender, matchedGender, profile.pitch);

      // Safety timer in case mobile Safari/WebView drops onend
      const maxMs = Math.min(14500, Math.max(2400, spokenText.length * 95));
      const guard = window.setTimeout(done, maxMs);

      utterance.onstart = () => {
        fireStartOnce();
      };
      utterance.onend = () => {
        window.clearTimeout(guard);
        done();
      };
      utterance.onerror = () => {
        window.clearTimeout(guard);
        done();
      };

      fireStartOnce();
      window.speechSynthesis.speak(utterance);
      // Workaround for Chrome/Chromium paused-speechSynthesis deadlock after cancel()
      try {
        if (window.speechSynthesis.paused && typeof window.speechSynthesis.resume === 'function') {
          window.speechSynthesis.resume();
        }
      } catch {
        /* ignore */
      }
    } catch {
      done();
    }
  });
}
