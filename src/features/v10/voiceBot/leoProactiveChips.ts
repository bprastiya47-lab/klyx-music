import type { Track } from '../../../types/music';
import { getTimeSlotFavoriteMood, type LeoMemoryState } from './leoMemory';

export interface ProactiveLeoChipsInput {
  memory?: LeoMemoryState | null;
  currentTrack?: Track | null;
  hasSyncedLyrics?: boolean;
  activeQuizActive?: boolean;
  curhatQuickChips?: readonly string[];
  defaultTrackChips?: readonly string[];
  now?: Date;
}

const QUIZ_QUICK_CHIPS = [
  'Kasih petunjuk',
  'Nyerah, kasih tau jawabannya',
  'Main tebak lirik',
];

const DEFAULT_TRACK_CHIPS = [
  'Lagu ini tentang apa?',
  'Profil artis ini',
  'Bikin playlist mirip',
  'Main tebak lirik',
];

const DEFAULT_IDLE_CHIPS = [
  'Putar lagu santai',
  'Statistikku',
  'Bikin playlist mirip',
  'Main tebak lirik',
];

/**
 * Generates contextual proactive smart chips for Leo's drawer (100% local, zero API):
 * - Active Lyric Quiz -> hint/give-up controls
 * - 3+ consecutive skips -> instant mood pivot suggestions
 * - Late night (>= 23:00 or < 05:00) -> Night Mode Sleep Timer + rain ambience
 * - Active track with lyrics -> lyric meaning, chorus timestamp & Studio clip shortcut
 * - Time-slot learned favorite mood -> personalized 1-tap mood chip
 */
export function buildProactiveLeoChips(input: ProactiveLeoChipsInput): string[] {
  if (input.activeQuizActive) {
    return [...QUIZ_QUICK_CHIPS];
  }

  const out: string[] = [];
  const seen = new Set<string>();
  const pushChip = (label: string) => {
    const clean = label.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  };

  const memory = input.memory ?? null;
  const now = input.now ?? new Date();
  const hour = now.getHours();
  const isLateNight = hour >= 23 || hour < 5;

  // 1. High-priority proactive trigger: 3+ consecutive skips -> suggest fresh mood pivot
  if (memory && memory.consecutiveSkipCount >= 3) {
    pushChip('Ganti mood lebih tenang');
    pushChip('Ganti yang lebih ngebeat');
  }

  // 2. Late-night proactive care (>= 23:00 or < 05:00) -> Sleep Timer + Rain Ambience
  if (isLateNight) {
    pushChip('Pasang sleep timer 30 menit');
    pushChip('Nyalain ambience hujan');
  }

  // 3. Curhat companion contextual chips (if active)
  if (input.curhatQuickChips && input.curhatQuickChips.length > 0) {
    for (const chip of input.curhatQuickChips) {
      pushChip(chip);
    }
  }

  const trackFallbackChips = input.defaultTrackChips?.length
    ? input.defaultTrackChips
    : DEFAULT_TRACK_CHIPS;

  // 4. Active track with lyrics -> lyric meaning, chorus peak & Studio clip launch
  if (input.currentTrack && input.hasSyncedLyrics) {
    pushChip('Makna lagu ini');
    pushChip('Reff mulai detik berapa?');
    pushChip('Potong bagian reff buat Studio');
  } else if (input.currentTrack) {
    for (const chip of trackFallbackChips) {
      pushChip(chip);
    }
  }

  // 5. Learned time-slot favorite mood (if available)
  if (memory) {
    const favMood = getTimeSlotFavoriteMood(memory, now);
    if (favMood) {
      pushChip(`Putar lagu ${favMood}`);
    }
  }

  // 6. Clean fallbacks
  for (const chip of input.currentTrack ? trackFallbackChips : DEFAULT_IDLE_CHIPS) {
    pushChip(chip);
  }

  return out.slice(0, 5);
}
