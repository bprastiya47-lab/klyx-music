export interface DurationCandidates {
  engineDurationSec?: number | null;
  audioDurationSec?: number | null;
  youtubeDurationSec?: number | null;
  resolvedDurationSec?: number | null;
  trackDurationSec?: number | null;
}

const MAX_REASONABLE_DURATION_SEC = 24 * 60 * 60; // 24 hours sanity cap

export function isValidDurationSec(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value > 0 &&
    value <= MAX_REASONABLE_DURATION_SEC
  );
}

/**
 * Pure authoritative duration resolver.
 * Returns null when no valid finite positive duration is known (never fabricates 0).
 */
export function resolveDuration(candidates: DurationCandidates): number | null {
  const ordered = [
    candidates.engineDurationSec,
    candidates.audioDurationSec,
    candidates.youtubeDurationSec,
    candidates.resolvedDurationSec,
    candidates.trackDurationSec,
  ];
  for (const val of ordered) {
    if (isValidDurationSec(val)) {
      return val;
    }
  }
  return null;
}

/**
 * Formats seconds as mm:ss (or h:mm:ss for >= 1 hour).
 * Returns '--:--' when duration is null, NaN, Infinity, or <= 0 (for duration display).
 */
export function formatDurationLabel(seconds: number | null | undefined): string {
  if (!isValidDurationSec(seconds)) {
    return '--:--';
  }
  const totalSec = Math.floor(seconds);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Formats current playback position as mm:ss (clamped to >= 0).
 */
export function formatPositionLabel(seconds: number | null | undefined): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
    return '00:00';
  }
  const totalSec = Math.floor(seconds);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
