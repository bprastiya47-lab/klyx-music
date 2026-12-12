import { readSafeStorage, writeSafeStorage } from '../../utils/safeStorage';

const SCROBBLER_CONFIG_KEY = 'refourx_scrobbler_config_v1';
const SCROBBLE_QUEUE_KEY = 'refourx_scrobble_queue_v1';
const MAX_OFFLINE_QUEUE = 250;

export const LISTENBRAINZ_SUBMIT_URL = 'https://api.listenbrainz.org/1/submit-listens';
export const LASTFM_API_URL = 'https://ws.audioscrobbler.com/2.0/';

export interface ScrobblerConfig {
  enabled: boolean;
  listenBrainzEnabled: boolean;
  listenBrainzToken: string;
  lastFmEnabled: boolean;
  lastFmApiKey: string;
  lastFmSessionKey: string;
  lastFmSignature: string;
}

export interface ScrobbleTrackEntry {
  id: string;
  title: string;
  artist: string;
  album?: string;
  durationSec?: number;
  listenedAtSec: number;
  targets?: Array<'listenbrainz' | 'lastfm'>;
  attempts?: number;
}

export interface ListenBrainzSubmitBody {
  listen_type: 'single';
  payload: Array<{
    listened_at: number;
    track_metadata: {
      artist_name: string;
      track_name: string;
      release_name?: string;
      additional_info: {
        media_player: string;
        submission_client: string;
        duration?: number;
      };
    };
  }>;
}

const DEFAULT_SCROBBLER_CONFIG: ScrobblerConfig = {
  enabled: false,
  listenBrainzEnabled: false,
  listenBrainzToken: '',
  lastFmEnabled: false,
  lastFmApiKey: '',
  lastFmSessionKey: '',
  lastFmSignature: '',
};

function sanitizeScrobbleText(raw: string | undefined, maxLen = 180): string {
  return String(raw || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Standard scrobble eligibility rule:
 * track duration >= 30s (or unknown > 0), and user listened at least 50% or 240 seconds.
 */
export function shouldScrobbleTrack(playedSec: number, durationSec: number): boolean {
  const played = Number(playedSec) || 0;
  const duration = Number(durationSec) || 0;
  if (played < 20) return false;
  if (duration > 0 && duration < 30) return false;
  if (duration <= 0) return played >= 30;
  return played >= Math.min(240, duration * 0.5);
}

export function loadScrobblerConfig(): ScrobblerConfig {
  try {
    const raw = readSafeStorage(SCROBBLER_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_SCROBBLER_CONFIG };
    const parsed = JSON.parse(raw) as Partial<ScrobblerConfig>;
    return {
      enabled: Boolean(parsed.enabled),
      listenBrainzEnabled: Boolean(parsed.listenBrainzEnabled),
      listenBrainzToken: String(parsed.listenBrainzToken || '').trim(),
      lastFmEnabled: Boolean(parsed.lastFmEnabled),
      lastFmApiKey: String(parsed.lastFmApiKey || '').trim(),
      lastFmSessionKey: String(parsed.lastFmSessionKey || '').trim(),
      lastFmSignature: String(parsed.lastFmSignature || '').trim(),
    };
  } catch {
    return { ...DEFAULT_SCROBBLER_CONFIG };
  }
}

export function saveScrobblerConfig(patch: Partial<ScrobblerConfig>): ScrobblerConfig {
  const current = loadScrobblerConfig();
  const next: ScrobblerConfig = {
    ...current,
    ...patch,
    listenBrainzToken: String(patch.listenBrainzToken ?? current.listenBrainzToken).trim(),
    lastFmApiKey: String(patch.lastFmApiKey ?? current.lastFmApiKey).trim(),
    lastFmSessionKey: String(patch.lastFmSessionKey ?? current.lastFmSessionKey).trim(),
    lastFmSignature: String(patch.lastFmSignature ?? current.lastFmSignature).trim(),
  };
  writeSafeStorage(SCROBBLER_CONFIG_KEY, JSON.stringify(next));

  // Mirror tokens to OS-encrypted Electron vault when available
  if (typeof window !== 'undefined' && window.taktDesktop?.vaultSet) {
    if (next.listenBrainzToken) {
      void window.taktDesktop.vaultSet('listenbrainz', JSON.stringify({ token: next.listenBrainzToken }));
    }
    if (next.lastFmSessionKey) {
      void window.taktDesktop.vaultSet(
        'lastfm',
        JSON.stringify({ apiKey: next.lastFmApiKey, sessionKey: next.lastFmSessionKey })
      );
    }
  }
  return next;
}

export function buildListenBrainzPayload(entry: ScrobbleTrackEntry): ListenBrainzSubmitBody {
  const title = sanitizeScrobbleText(entry.title, 180) || 'Unknown Track';
  const artist = sanitizeScrobbleText(entry.artist, 180) || 'Unknown Artist';
  const album = sanitizeScrobbleText(entry.album, 180);
  const listenedAt = Math.max(1, Math.floor(Number(entry.listenedAtSec) || Date.now() / 1000));
  const duration =
    typeof entry.durationSec === 'number' && entry.durationSec > 0
      ? Math.round(entry.durationSec)
      : undefined;

  return {
    listen_type: 'single',
    payload: [
      {
        listened_at: listenedAt,
        track_metadata: {
          artist_name: artist,
          track_name: title,
          ...(album ? { release_name: album } : {}),
          additional_info: {
            media_player: 'ReFourX Music',
            submission_client: 'ReFourX',
            ...(duration ? { duration } : {}),
          },
        },
      },
    ],
  };
}

export function buildLastFmScrobbleParams(
  entry: ScrobbleTrackEntry,
  config: Pick<ScrobblerConfig, 'lastFmApiKey' | 'lastFmSessionKey' | 'lastFmSignature'>
): Record<string, string> {
  const params: Record<string, string> = {
    method: 'track.scrobble',
    artist: sanitizeScrobbleText(entry.artist, 180) || 'Unknown Artist',
    track: sanitizeScrobbleText(entry.title, 180) || 'Unknown Track',
    timestamp: String(Math.max(1, Math.floor(Number(entry.listenedAtSec) || Date.now() / 1000))),
    api_key: config.lastFmApiKey.trim(),
    sk: config.lastFmSessionKey.trim(),
    format: 'json',
  };
  const album = sanitizeScrobbleText(entry.album, 180);
  if (album) params.album = album;
  if (config.lastFmSignature.trim()) params.api_sig = config.lastFmSignature.trim();
  return params;
}

export function loadOfflineScrobbleQueue(): ScrobbleTrackEntry[] {
  try {
    const raw = readSafeStorage(SCROBBLE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ScrobbleTrackEntry =>
        Boolean(item && typeof item === 'object' && typeof item.title === 'string' && typeof item.artist === 'string')
    );
  } catch {
    return [];
  }
}

function saveOfflineScrobbleQueue(entries: ScrobbleTrackEntry[]): void {
  const trimmed = entries.slice(-MAX_OFFLINE_QUEUE);
  writeSafeStorage(SCROBBLE_QUEUE_KEY, JSON.stringify(trimmed));
}

export function queueOfflineScrobble(entry: ScrobbleTrackEntry): ScrobbleTrackEntry[] {
  const current = loadOfflineScrobbleQueue();
  const dedupKey = `${entry.artist.toLowerCase()}::${entry.title.toLowerCase()}::${entry.listenedAtSec}`;
  const exists = current.some(
    (item) => `${item.artist.toLowerCase()}::${item.title.toLowerCase()}::${item.listenedAtSec}` === dedupKey
  );
  if (exists) return current;
  const next = [...current, { ...entry, attempts: (entry.attempts ?? 0) + 1 }];
  saveOfflineScrobbleQueue(next);
  return next;
}

export function clearOfflineScrobbleQueue(): void {
  saveOfflineScrobbleQueue([]);
}

async function sendToListenBrainz(
  entry: ScrobbleTrackEntry,
  token: string,
  fetchFn: typeof fetch
): Promise<boolean> {
  if (!token) return false;
  const body = buildListenBrainzPayload(entry);
  const res = await fetchFn(LISTENBRAINZ_SUBMIT_URL, {
    method: 'POST',
    headers: {
      Authorization: `Token ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  return res.ok;
}

async function sendToLastFm(
  entry: ScrobbleTrackEntry,
  config: ScrobblerConfig,
  fetchFn: typeof fetch
): Promise<boolean> {
  if (!config.lastFmApiKey || !config.lastFmSessionKey) return false;
  const params = buildLastFmScrobbleParams(entry, config);
  const res = await fetchFn(LASTFM_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
    body: new URLSearchParams(params).toString(),
  });
  return res.ok;
}

export async function submitTrackScrobble(
  entry: Omit<ScrobbleTrackEntry, 'id'> & { id?: string },
  opts?: {
    config?: ScrobblerConfig;
    fetchFn?: typeof fetch;
    isOnline?: boolean;
  }
): Promise<{ submitted: number; queued: boolean; failedTargets: Array<'listenbrainz' | 'lastfm'> }> {
  const config = opts?.config ?? loadScrobblerConfig();
  if (!config.enabled) {
    return { submitted: 0, queued: false, failedTargets: [] };
  }

  const targets: Array<'listenbrainz' | 'lastfm'> = entry.targets ?? [];
  if (targets.length === 0) {
    if (config.listenBrainzEnabled && config.listenBrainzToken) targets.push('listenbrainz');
    if (config.lastFmEnabled && config.lastFmApiKey && config.lastFmSessionKey) targets.push('lastfm');
  }
  if (targets.length === 0) {
    return { submitted: 0, queued: false, failedTargets: [] };
  }

  const fullEntry: ScrobbleTrackEntry = {
    id: entry.id || `scr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: sanitizeScrobbleText(entry.title, 180),
    artist: sanitizeScrobbleText(entry.artist, 180),
    album: sanitizeScrobbleText(entry.album, 180) || undefined,
    durationSec: entry.durationSec,
    listenedAtSec: Math.floor(Number(entry.listenedAtSec) || Date.now() / 1000),
    targets,
  };

  const online =
    opts?.isOnline ?? (typeof navigator === 'undefined' ? true : navigator.onLine !== false);
  if (!online) {
    queueOfflineScrobble(fullEntry);
    return { submitted: 0, queued: true, failedTargets: targets };
  }

  const fetchFn = opts?.fetchFn ?? fetch;
  const failedTargets: Array<'listenbrainz' | 'lastfm'> = [];
  let submitted = 0;

  for (const target of targets) {
    try {
      const ok =
        target === 'listenbrainz'
          ? await sendToListenBrainz(fullEntry, config.listenBrainzToken, fetchFn)
          : await sendToLastFm(fullEntry, config, fetchFn);
      if (ok) submitted += 1;
      else failedTargets.push(target);
    } catch {
      failedTargets.push(target);
    }
  }

  if (failedTargets.length > 0) {
    queueOfflineScrobble({ ...fullEntry, targets: failedTargets });
    return { submitted, queued: true, failedTargets };
  }

  return { submitted, queued: false, failedTargets: [] };
}

export async function flushOfflineScrobbleQueue(opts?: {
  config?: ScrobblerConfig;
  fetchFn?: typeof fetch;
  isOnline?: boolean;
}): Promise<{ flushed: number; remaining: number }> {
  const queue = loadOfflineScrobbleQueue();
  if (queue.length === 0) return { flushed: 0, remaining: 0 };

  const online =
    opts?.isOnline ?? (typeof navigator === 'undefined' ? true : navigator.onLine !== false);
  if (!online) return { flushed: 0, remaining: queue.length };

  const config = opts?.config ?? loadScrobblerConfig();
  if (!config.enabled) return { flushed: 0, remaining: queue.length };

  const remainingEntries: ScrobbleTrackEntry[] = [];
  let flushed = 0;

  // Clear queue before re-adding only still-failing entries
  saveOfflineScrobbleQueue([]);

  for (const item of queue) {
    const res = await submitTrackScrobble(item, {
      config,
      fetchFn: opts?.fetchFn,
      isOnline: true,
    });
    if (res.failedTargets.length === 0 && res.submitted > 0) {
      flushed += 1;
    } else if (res.failedTargets.length > 0) {
      remainingEntries.push({
        ...item,
        targets: res.failedTargets,
        attempts: (item.attempts ?? 0) + 1,
      });
    }
  }

  saveOfflineScrobbleQueue(remainingEntries);
  return { flushed, remaining: remainingEntries.length };
}
