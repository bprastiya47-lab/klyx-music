import { fetchJsonWithTimeout } from './timeout';

const HEALTH_STORAGE_KEY = 'takt_instance_health_v1';
const DISCOVERY_STORAGE_KEY = 'takt_instance_discovery_v1';
const DISCOVERY_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes after 3 consecutive failures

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
    const raw = localStorage.getItem(HEALTH_STORAGE_KEY);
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
  try {
    localStorage.setItem(HEALTH_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore
  }
}

export function recordInstanceSuccess(url: string, latencyMs: number): void {
  const map = loadHealthMap();
  const prev = map[url];
  const clampedLatency = Math.max(20, Math.min(10_000, Math.round(latencyMs)));
  map[url] = {
    avgLatencyMs: prev ? Math.round(prev.avgLatencyMs * 0.6 + clampedLatency * 0.4) : clampedLatency,
    consecutiveFailures: 0,
    cooldownUntil: 0,
    lastSuccessAt: Date.now(),
  };
  saveHealthMap(map);
}

export function recordInstanceFailure(url: string): void {
  const map = loadHealthMap();
  const prev = map[url];
  const failures = (prev?.consecutiveFailures || 0) + 1;
  map[url] = {
    avgLatencyMs: prev?.avgLatencyMs || 2200,
    consecutiveFailures: failures,
    cooldownUntil: failures >= 3 ? Date.now() + COOLDOWN_MS : prev?.cooldownUntil || 0,
    lastSuccessAt: prev?.lastSuccessAt || 0,
  };
  saveHealthMap(map);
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
    const raw = localStorage.getItem(DISCOVERY_STORAGE_KEY);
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
      try {
        const next: DiscoveryCache = {
          updatedAt: Date.now(),
          piped: Array.from(new Set([...pipedFound, ...DEFAULT_PIPED_INSTANCES])).slice(0, 10),
          invidious: Array.from(new Set([...invidiousFound, ...DEFAULT_INVIDIOUS_INSTANCES])).slice(0, 10),
        };
        localStorage.setItem(DISCOVERY_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
    }
  })().finally(() => {
    discoveryInFlight = null;
  });
}

function rankInstances(list: readonly string[]): string[] {
  const now = Date.now();
  const map = loadHealthMap();
  const unique = Array.from(new Set(list));

  const healthy: string[] = [];
  const cooling: string[] = [];

  for (const url of unique) {
    const m = map[url];
    if (m && m.cooldownUntil > now) {
      cooling.push(url);
    } else {
      healthy.push(url);
    }
  }

  const score = (url: string): number => {
    const m = map[url];
    if (!m) return 900; // Neutral baseline for untested instance
    return m.avgLatencyMs + m.consecutiveFailures * 1200;
  };

  healthy.sort((a, b) => score(a) - score(b));
  cooling.sort((a, b) => (map[a]?.cooldownUntil || 0) - (map[b]?.cooldownUntil || 0));

  // Keep cooling instances only at the very end in case all healthy instances fail
  return [...healthy, ...cooling];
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
