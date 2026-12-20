/**
 * ReFourX v13.2 — Leo Mode Radio DJ (100% Local — Zero External API)
 *
 * Opt-in (default OFF) lightweight DJ announcer: every 3-4 tracks or on a mood/genre shift,
 * Leo introduces the next track in 1 natural sentence with local time awareness, male voice
 * calibration (leoVoiceProfile), and smooth 15% audio ducking.
 */

import type { Track } from '../../../types/music';
import { readSafeStorage, writeSafeStorage } from '../../../utils/safeStorage';
import type { VoiceCommandLanguage } from './intentParser';
import { speakVoiceFeedback } from './voiceFeedback';

const LEO_RADIO_DJ_STORAGE_ID = 'refourx_v132_leo_radio_dj_v1';
export const LEO_RADIO_DJ_MIN_COOLDOWN_MS = 75_000;
export const LEO_RADIO_DJ_TRACK_INTERVAL = 3;

export interface LeoRadioDjTurnInput {
  enabled: boolean;
  track: Track | null;
  prevTrack: Track | null;
  tracksSinceLastIntro: number;
  lastSpokenAtMs: number;
  now?: Date;
  listenerName?: string;
  language?: VoiceCommandLanguage;
  favoriteMoodHint?: string | null;
}

export interface LeoRadioDjTurnResult {
  shouldSpeak: boolean;
  script: string;
  reason: 'interval' | 'mood_shift' | 'none';
}

export function loadLeoRadioDjEnabled(): boolean {
  return readSafeStorage(LEO_RADIO_DJ_STORAGE_ID) === '1';
}

export function saveLeoRadioDjEnabled(enabled: boolean): boolean {
  writeSafeStorage(LEO_RADIO_DJ_STORAGE_ID, enabled ? '1' : '0');
  return enabled;
}

function getLocalTimeSalutation(now: Date, lang: VoiceCommandLanguage): string {
  const hour = now.getHours();
  if (lang === 'en-US') {
    if (hour >= 5 && hour < 12) return 'this morning';
    if (hour >= 12 && hour < 17) return 'this afternoon';
    if (hour >= 17 && hour < 21) return 'this evening';
    return 'tonight';
  }
  if (hour >= 4 && hour < 11) return 'pagi ini';
  if (hour >= 11 && hour < 15) return 'siang ini';
  if (hour >= 15 && hour < 19) return 'sore ini';
  return 'malam ini';
}

function normalizeMoodBucket(track: Track | null): string {
  if (!track) return '';
  const genre = String(track.genre || '').toLowerCase();
  if (/(lofi|chill|acoustic|indie|ambient|piano|sleep|santai)/.test(genre)) return 'chill';
  if (/(rock|metal|edm|dance|party|hip|rap|workout|electronic|pop)/.test(genre)) return 'upbeat';
  if (/(jazz|soul|r&b|rnb|ballad|galau|sad)/.test(genre)) return 'mellow';
  return genre.trim().slice(0, 24);
}

function cleanTrackLabel(raw: string): string {
  return raw
    .replace(/\s*[\(\[][^)\]]*[\)\]]/g, ' ')
    .replace(/\s*\|.*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function evaluateLeoRadioDjTurn(input: LeoRadioDjTurnInput): LeoRadioDjTurnResult {
  if (!input.enabled || !input.track) {
    return { shouldSpeak: false, script: '', reason: 'none' };
  }

  const now = input.now ?? new Date();
  const nowMs = now.getTime();
  if (
    input.lastSpokenAtMs > 0 &&
    nowMs - input.lastSpokenAtMs < LEO_RADIO_DJ_MIN_COOLDOWN_MS
  ) {
    return { shouldSpeak: false, script: '', reason: 'none' };
  }

  const prevBucket = normalizeMoodBucket(input.prevTrack);
  const nextBucket = normalizeMoodBucket(input.track);
  const isMoodShift = Boolean(
    input.prevTrack &&
      prevBucket &&
      nextBucket &&
      prevBucket !== nextBucket &&
      input.tracksSinceLastIntro >= 2
  );
  const isIntervalHit = input.tracksSinceLastIntro >= LEO_RADIO_DJ_TRACK_INTERVAL;

  if (!isMoodShift && !isIntervalHit) {
    return { shouldSpeak: false, script: '', reason: 'none' };
  }

  const lang: VoiceCommandLanguage = input.language ?? 'id-ID';
  const title = cleanTrackLabel(input.track.title || 'lagu pilihan');
  const artist = cleanTrackLabel(input.track.artist || '');
  const timeOfDay = getLocalTimeSalutation(now, lang);
  const nameSuffix =
    input.listenerName && input.listenerName.trim() && input.listenerName.trim().toLowerCase() !== 'pendengar'
      ? `, ${input.listenerName.trim()}`
      : '';

  if (lang === 'en-US') {
    const script = isMoodShift
      ? `Switching up the vibe ${timeOfDay}${nameSuffix}, here is ${title}${artist ? ` by ${artist}` : ''}.`
      : `Up next ${timeOfDay}${nameSuffix}, enjoy ${title}${artist ? ` from ${artist}` : ''}.`;
    return {
      shouldSpeak: true,
      script,
      reason: isMoodShift ? 'mood_shift' : 'interval',
    };
  }

  const moodHint = input.favoriteMoodHint?.trim();
  const script = isMoodShift
    ? `Biar suasana ${timeOfDay} makin dapet${nameSuffix}, lanjut ke ${title}${artist ? ` dari ${artist}` : ''}.`
    : moodHint
      ? `Nemenin suasana ${moodHint} ${timeOfDay}${nameSuffix}, berikutnya ada ${title}${artist ? ` oleh ${artist}` : ''}.`
      : `Nemenin ${timeOfDay}${nameSuffix}, berikutnya ada ${title}${artist ? ` oleh ${artist}` : ''}.`;

  return {
    shouldSpeak: true,
    script,
    reason: isMoodShift ? 'mood_shift' : 'interval',
  };
}

export async function speakLeoRadioDjIntro(
  script: string,
  lang: VoiceCommandLanguage = 'id-ID',
  hooks?: { onDuckAudio?: (ducked: boolean) => void }
): Promise<void> {
  if (!script.trim()) return;
  await speakVoiceFeedback(script, lang, {
    preserveFullText: true,
    onStart: () => hooks?.onDuckAudio?.(true),
    onEnd: () => hooks?.onDuckAudio?.(false),
  });
}
