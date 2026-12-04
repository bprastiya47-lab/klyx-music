/**
 * Resilient microphone capture helpers for TAKT Listen (Milestone 1.1).
 * Handles OverconstrainedError fallback to `{ audio: true }`, device enumeration,
 * and mutable peak dB / duration tracking immune to React stale closures.
 */

export interface AudioInputDevice {
  deviceId: string;
  label: string;
}

export interface MicCaptureMetrics {
  peakDb: number;
  durationSec: number;
}

export function createMicMetricsTracker() {
  let peakDb = -60;
  let startedAtMs = 0;

  return {
    start(nowMs = Date.now()) {
      peakDb = -60;
      startedAtMs = nowMs;
    },
    recordSampleDb(db: number) {
      if (Number.isFinite(db) && db > peakDb) {
        peakDb = Math.min(0, Math.max(-60, db));
      }
    },
    snapshot(nowMs = Date.now()): MicCaptureMetrics {
      const durationSec = startedAtMs > 0 ? Math.max(0, (nowMs - startedAtMs) / 1000) : 0;
      return {
        peakDb: Number(peakDb.toFixed(1)),
        durationSec: Number(durationSec.toFixed(2)),
      };
    },
  };
}

export async function acquireMicStreamWithFallback(
  deviceId?: string,
  mediaDevices?: Pick<MediaDevices, 'getUserMedia'>
): Promise<{ stream: MediaStream; usedFallback: boolean }> {
  const md =
    mediaDevices ||
    (typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined);
  if (!md || typeof md.getUserMedia !== 'function') {
    throw new Error('MEDIA_DEVICES_UNAVAILABLE');
  }

  const preferredAudio: MediaTrackConstraints = {
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: true,
    ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
  };

  try {
    const stream = await md.getUserMedia({ audio: preferredAudio });
    return { stream, usedFallback: false };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (
      name === 'OverconstrainedError' ||
      name === 'ConstraintNotSatisfiedError' ||
      name === 'NotReadableError' ||
      name === 'TypeError'
    ) {
      const fallbackStream = await md.getUserMedia({ audio: true });
      return { stream: fallbackStream, usedFallback: true };
    }
    throw err;
  }
}

export async function listAudioInputDevices(): Promise<AudioInputDevice[]> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return [];
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((d) => d.kind === 'audioinput' && Boolean(d.deviceId))
      .map((d, idx) => ({
        deviceId: d.deviceId,
        label: d.label?.trim() || `Mikrofon ${idx + 1}`,
      }));
  } catch {
    return [];
  }
}
