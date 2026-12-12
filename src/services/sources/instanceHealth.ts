import { fetchJsonWithTimeout } from './timeout';
import { readSafeStorage, writeSafeStorage } from '../../utils/safeStorage';

const HEALTH_STORAGE_KEY = 'takt_instance_health_v1';
const DISCOVERY_STORAGE_KEY = 'takt_instance_discovery_v1';
const DISCOVERY_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
export const CIRCUIT_FAILURE_THRESHOLD = 3;
export const CIRCUIT_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes after 3 consecutive failures

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export const DEFAULT_PIPED_INSTANCES: readonly string[] = [
  'https://api.piped.private.coffee',
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.tokhmi.xyz',
  'https://api.piped.projectsegfau.lt',
  'https://pipedapi.leptons.xyz',
  'https://pipedapi.adminforge.de',
  'https://pipedapi.smnz.de',
];

export const DEFAULT_INVIDIOUS_INSTANCES: readonly string[] = [
  'https://inv.nadeko.net',
  'https://invidious.nerdvpn.de',
  'https://yewtu.be',
  'https://invidious.jing.rocks',
  'https://yt.chocolatemoo53.com',
  'https://inv.tux.pizza',
  'https://invidious.perennialte.ch',
];

export interface InstanceMetric {
  avgLatencyMs: number;
  consecutiveFailures: number;
  cooldownUntil: number;
  lastSuccessAt: number;
  circuitState?: CircuitState;
  openedAt?: number;
}

type HealthMap = Record<string, InstanceMetric>;

interface DiscoveryCache {
  updatedAt: number;
  piped: string[];
  invidious: string[];
}

let memoryHealth: HealthMap | null = null;
let discoveryInFlight: Promise<void> | null = null;

function loadHealthMap(): HealthMap {
  if (memoryHealth) return memoryHealth;
  try {
    const raw = readSafeStorage(HEALTH_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as HealthMap;
      if (parsed && typeof parsed === 'object') {
        memoryHealth = parsed;
        return memoryHealth;
      }
    }
  } catch {
    // Ignore storage errors
  }
  memoryHealth = {};
  return memoryHealth;
}

function saveHealthMap(map: HealthMap): void {
  memoryHealth = map;
  writeSafeStorage(HEALTH_STORAGE_KEY, JSON.stringify(map));
}

export function getInstanceCircuitState(url: string, now = Date.now()): CircuitState {
  const map = loadHealthMap();
  const m = map[url];
  if (!m) return 'CLOSED';
  if (m.cooldownUntil > now) return 'OPEN';
  if (m.consecutiveFailures >= CIRCUIT_FAILURE_THRESHOLD || m.circuitState === 'OPEN') {
    return 'HALF_OPEN';
  }
  return 'CLOSED';
}

export function isInstanceAllowed(url: string, now = Date.now()): boolean {
  return getInstanceCircuitState(url, now) !== 'OPEN';
}

export function getInstanceHealthSnapshot(
  url: string,
  now = Date.now()
): { state: CircuitState; consecutiveFailures: number; avgLatencyMs: number; cooldownRemainingMs: number } {
  const map = loadHealthMap();
  const m = map[url];
  const state = getInstanceCircuitState(url, now);
  return {
    state,
    consecutiveFailures: m?.consecutiveFailures || 0,
    avgLatencyMs: m?.avgLatencyMs || 900,
    cooldownRemainingMs: m && m.cooldownUntil > now ? m.cooldownUntil - now : 0,
  };
}

export function recordInstanceSuccess(url: string, latencyMs: number, now = Date.now()): void {
  const map = loadHealthMap();
  const prev = map[url];
  const clampedLatency = Math.max(20, Math.min(10_000, Math.round(latencyMs)));
  map[url] = {
    avgLatencyMs: prev ? Math.round(prev.avgLatencyMs * 0.6 + clampedLatency * 0.4) : clampedLatency,
    consecutiveFailures: 0,
    cooldownUntil: 0,
    lastSuccessAt: now,
    circuitState: 'CLOSED',
    openedAt: 0,
  };
  saveHealthMap(map);
}

export function isGeoBlockError(errOrStatus: unknown): boolean {
  if (typeof errOrStatus === 'number') {
    return errOrStatus === 403 || errOrStatus === 451;
  }
  const msg =
    errOrStatus instanceof Error ? errOrStatus.message : String(errOrStatus || '');
  return /\b(403|451|geo.?block|geo.?restrict|not available in your country|blocked in your country|region.?restrict|unavailable in your region)\b/i.test(
    msg
  );
}

export function recordInstanceFailure(url: string, now = Date.now()): void {
  const map = loadHealthMap();
  const prev = map[url];
  const prevState = getInstanceCircuitState(url, now);
  const failures = (prev?.consecutiveFailures || 0) + 1;
  const shouldOpen = prevState === 'HALF_OPEN' || failures >= CIRCUIT_FAILURE_THRESHOLD;
  map[url] = {
    avgLatencyMs: prev?.avgLatencyMs || 2200,
    consecutiveFailures: failures,
    cooldownUntil: shouldOpen ? now + CIRCUIT_COOLDOWN_MS : prev?.cooldownUntil || 0,
    lastSuccessAt: prev?.lastSuccessAt || 0,
    circuitState: shouldOpen ? 'OPEN' : 'CLOSED',
    openedAt: shouldOpen ? now : prev?.openedAt || 0,
  };
  saveHealthMap(map);
}

/**
 * Opens the 5-minute circuit breaker immediately when an instance signals geo-blocking (403/451).
 */
export function recordInstanceGeoBlock(url: string, now = Date.now()): void {
  const map = loadHealthMap();
  const prev = map[url];
  map[url] = {
    avgLatencyMs: prev?.avgLatencyMs || 2500,
    consecutiveFailures: Math.max(CIRCUIT_FAILURE_THRESHOLD, (prev?.consecutiveFailures || 0) + 1),
    cooldownUntil: now + CIRCUIT_COOLDOWN_MS,
    lastSuccessAt: prev?.lastSuccessAt || 0,
    circuitState: 'OPEN',
    openedAt: now,
  };
  saveHealthMap(map);
}

export function getDisabledInstances(urls: readonly string[], now = Date.now()): string[] {
  return urls.filter((url) => !isInstanceAllowed(url, now));
}

function isHttpsOrigin(raw: string): string | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.username || u.password) return null;
    if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.)/i.test(u.hostname)) {
      return null;
    }
    return u.origin;
  } catch {
    return null;
  }
}

function loadDiscoveryCache(): DiscoveryCache | null {
  try {
    const raw = readSafeStorage(DISCOVERY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DiscoveryCache;
    if (parsed && typeof parsed.updatedAt === 'number') {
      return parsed;
    }
  } catch {
    // Ignore
  }
  return null;
}

/**
 * Background refresh of healthy public Piped & Invidious instances (cached 6h, 3s timeout).
 */
export function triggerInstanceDiscovery(): void {
  if (typeof window === 'undefined' || discoveryInFlight) return;
  const cached = loadDiscoveryCache();
  if (cached && Date.now() - cached.updatedAt < DISCOVERY_TTL_MS) return;

  discoveryInFlight = (async () => {
    const pipedFound: string[] = [];
    const invidiousFound: string[] = [];

    const [invRes, pipedRes] = await Promise.allSettled([
      fetchJsonWithTimeout<Array<[string, { api?: boolean; type?: string; uri?: string; cors?: boolean }]>>(
        'https://api.invidious.io/instances.json?sort_by=health',
        3000
      ),
      fetchJsonWithTimeout<Array<{ api_url?: string; up_to_date?: boolean }>>(
        'https://piped-instances.kavin.rocks/',
        3000
      ),
    ]);

    if (invRes.status === 'fulfilled' && Array.isArray(invRes.value)) {
      for (const entry of invRes.value) {
        const meta = Array.isArray(entry) ? entry[1] : null;
        if (meta && meta.api && meta.type === 'https' && meta.cors !== false && meta.uri) {
          const clean = isHttpsOrigin(meta.uri);
          if (clean) invidiousFound.push(clean);
        }
        if (invidiousFound.length >= 8) break;
      }
    }

    if (pipedRes.status === 'fulfilled' && Array.isArray(pipedRes.value)) {
      for (const entry of pipedRes.value) {
        if (entry?.api_url) {
          const clean = isHttpsOrigin(entry.api_url);
          if (clean) pipedFound.push(clean);
        }
        if (pipedFound.length >= 8) break;
      }
    }

    if (pipedFound.length > 0 || invidiousFound.length > 0) {
      const next: DiscoveryCache = {
        updatedAt: Date.now(),
        piped: Array.from(new Set([...pipedFound, ...DEFAULT_PIPED_INSTANCES])).slice(0, 10),
        invidious: Array.from(new Set([...invidiousFound, ...DEFAULT_INVIDIOUS_INSTANCES])).slice(0, 10),
      };
      writeSafeStorage(DISCOVERY_STORAGE_KEY, JSON.stringify(next));
    }
  })().finally(() => {
    discoveryInFlight = null;
  });
}

function rankInstances(list: readonly string[]): string[] {
  const now = Date.now();
  const map = loadHealthMap();
  const unique = Array.from(new Set(list));

  const closed: string[] = [];
  const halfOpen: string[] = [];
  const open: string[] = [];

  for (const url of unique) {
    const state = getInstanceCircuitState(url, now);
    if (state === 'CLOSED') {
      closed.push(url);
    } else if (state === 'HALF_OPEN') {
      halfOpen.push(url);
    } else {
      open.push(url);
    }
  }

  const score = (url: string): number => {
    const m = map[url];
    if (!m) return 900; // Neutral baseline for untested instance
    return m.avgLatencyMs + m.consecutiveFailures * 1200;
  };

  closed.sort((a, b) => score(a) - score(b));
  halfOpen.sort((a, b) => (map[a]?.openedAt || 0) - (map[b]?.openedAt || 0));
  open.sort((a, b) => (map[a]?.cooldownUntil || 0) - (map[b]?.cooldownUntil || 0));

  // Order: CLOSED (fastest first) -> HALF_OPEN (ready to probe) -> OPEN (cooling, skipped by isInstanceAllowed)
  return [...closed, ...halfOpen, ...open];
}

export function getHealthyPipedInstances(now = Date.now()): string[] {
  return getRankedPipedInstances().filter((url) => isInstanceAllowed(url, now));
}

export function getHealthyInvidiousInstances(now = Date.now()): string[] {
  return getRankedInvidiousInstances().filter((url) => isInstanceAllowed(url, now));
}

export function getRankedPipedInstances(): string[] {
  const cached = loadDiscoveryCache();
  const base = cached?.piped?.length ? cached.piped : DEFAULT_PIPED_INSTANCES;
  return rankInstances(base);
}

export function getRankedInvidiousInstances(): string[] {
  const cached = loadDiscoveryCache();
  const base = cached?.invidious?.length ? cached.invidious : DEFAULT_INVIDIOUS_INSTANCES;
  return rankInstances(base);
}

export function resetInstanceHealthForTest(): void {
  memoryHealth = {};
}
