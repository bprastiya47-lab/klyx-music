/**
 * KLYX v6 Volume Booster (K19–K23).
 *
 * Pure audio math, WebAudio gain+limiter chain builder, safety confirmation rules,
 * and optional per-track boost persistence in IndexedDB.
 */

export const BOOST_MIN_PERCENT = 100;
export const BOOST_MAX_PERCENT = 400;
export const BOOST_STEP_PERCENT = 10;
export const BOOST_WARNING_THRESHOLD_PERCENT = 200;
export const BOOST_MAX_MILLIBELS = 1200; // +12 dB hardware-safe ceiling (~400%)
export const BOOSTER_PRESETS = [100, 150, 200, 300] as const;
export const BOOSTER_RAMP_SEC = 0.15;

export const BOOSTER_LIMITER_CONFIG = {
  threshold: -3,
  knee: 0,
  ratio: 20,
  attack: 0.003,
  release: 0.1,
} as const;

export const BOOST_SAVED_LEVEL_STORAGE_KEY = 'takt_boost_last_percent_v1';
const BOOST_IDB_NAME = 'takt-boost-store';
const BOOST_IDB_VERSION = 1;
const BOOST_IDB_STORE = 'track_boosts';

export function clampBoostPercent(percent: number): number {
  if (!Number.isFinite(percent)) return BOOST_MIN_PERCENT;
  const stepped = Math.round(percent / BOOST_STEP_PERCENT) * BOOST_STEP_PERCENT;
  return Math.max(BOOST_MIN_PERCENT, Math.min(BOOST_MAX_PERCENT, stepped));
}

export function boostPercentToLinearGain(percent: number): number {
  return clampBoostPercent(percent) / 100;
}

export function boostPercentToDecibels(percent: number): number {
  const clamped = clampBoostPercent(percent);
  if (clamped <= 100) return 0;
  return 20 * Math.log10(clamped / 100);
}

/**
 * Converts booster percentage (100..400%) into Android LoudnessEnhancer millibels (0..1200 mB).
 */
export function boostPercentToMillibels(percent: number): number {
  const db = boostPercentToDecibels(percent);
  const mb = Math.round(db * 100);
  return Math.max(0, Math.min(BOOST_MAX_MILLIBELS, mb));
}

/**
 * Safety UX (K22): levels above 200% require an explicit hold-to-confirm once per app session.
 */
export function requiresHighBoostConfirmation(
  targetPercent: number,
  sessionConfirmed: boolean
): boolean {
  return clampBoostPercent(targetPercent) > BOOST_WARNING_THRESHOLD_PERCENT && !sessionConfirmed;
}

/**
 * Safety UX (K22): reset boost to 100% on app launch unless the user explicitly enabled `boostRemember`.
 */
export function resolveStartupBoostPercent(savedPercent: number | null, rememberBoost: boolean): number {
  if (!rememberBoost || savedPercent === null || !Number.isFinite(savedPercent)) {
    return BOOST_MIN_PERCENT;
  }
  return clampBoostPercent(savedPercent);
}

export function loadLastSavedBoostPercent(storage?: Pick<Storage, 'getItem'> | null): number | null {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!store) return null;
    const raw = store.getItem(BOOST_SAVED_LEVEL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? clampBoostPercent(parsed) : null;
  } catch {
    return null;
  }
}

export function saveLastBoostPercent(
  percent: number,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    store?.setItem(BOOST_SAVED_LEVEL_STORAGE_KEY, String(clampBoostPercent(percent)));
  } catch {
    // Ignore storage restriction
  }
}

export interface BoosterAudioParamLike {
  value: number;
  setValueAtTime?: (value: number, startTime: number) => void;
  linearRampToValueAtTime?: (value: number, endTime: number) => void;
  cancelScheduledValues?: (cancelTime: number) => void;
}

export interface BoosterNodeLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  connect: (destination: any) => unknown;
}

export interface BoosterGainNodeLike extends BoosterNodeLike {
  gain: BoosterAudioParamLike;
}

export interface BoosterCompressorNodeLike extends BoosterNodeLike {
  threshold: { value: number };
  knee: { value: number };
  ratio: { value: number };
  attack: { value: number };
  release: { value: number };
  reduction?: number;
}

export interface BoosterAnalyserNodeLike extends BoosterNodeLike {
  fftSize: number;
  smoothingTimeConstant: number;
}

export interface BoosterAudioContextLike {
  currentTime: number;
  createGain: () => BoosterGainNodeLike;
  createDynamicsCompressor: () => BoosterCompressorNodeLike;
  createAnalyser: () => BoosterAnalyserNodeLike;
}

export interface BoosterChainHandles {
  gainNode: BoosterGainNodeLike;
  limiterNode: BoosterCompressorNodeLike;
  meterAnalyser: BoosterAnalyserNodeLike;
}

/**
 * Inserts KLYX Volume Booster cleanly at the tail of the existing DSP chain:
 * `inputNode → GainNode (boost) → DynamicsCompressorNode (brickwall limiter) → AnalyserNode → destination`
 *
 * Guarantees (K19):
 * - Never wraps `HTMLAudioElement` twice (takes an existing upstream AudioNode).
 * - Hard-limits output at -3 dB (ratio 20:1, attack 3 ms, release 100 ms) to avoid speaker clipping.
 */
export function attachBoosterChain(
  ctx: BoosterAudioContextLike,
  inputNode: BoosterNodeLike,
  destination: unknown,
  initialPercent = BOOST_MIN_PERCENT
): BoosterChainHandles {
  const gainNode = ctx.createGain();
  gainNode.gain.value = boostPercentToLinearGain(initialPercent);

  const limiterNode = ctx.createDynamicsCompressor();
  limiterNode.threshold.value = BOOSTER_LIMITER_CONFIG.threshold;
  limiterNode.knee.value = BOOSTER_LIMITER_CONFIG.knee;
  limiterNode.ratio.value = BOOSTER_LIMITER_CONFIG.ratio;
  limiterNode.attack.value = BOOSTER_LIMITER_CONFIG.attack;
  limiterNode.release.value = BOOSTER_LIMITER_CONFIG.release;

  const meterAnalyser = ctx.createAnalyser();
  meterAnalyser.fftSize = 256;
  meterAnalyser.smoothingTimeConstant = 0.82;

  inputNode.connect(gainNode);
  gainNode.connect(limiterNode);
  limiterNode.connect(meterAnalyser);
  meterAnalyser.connect(destination);

  return { gainNode, limiterNode, meterAnalyser };
}

/**
 * Smoothly ramps boost gain over 150ms (K19) to avoid audible pops/clicks.
 */
export function applyBoosterGainRamp(
  gainNode: BoosterGainNodeLike,
  currentTime: number,
  targetPercent: number
): number {
  const targetGain = boostPercentToLinearGain(targetPercent);
  const param = gainNode.gain;
  if (
    typeof param.cancelScheduledValues === 'function' &&
    typeof param.setValueAtTime === 'function' &&
    typeof param.linearRampToValueAtTime === 'function'
  ) {
    param.cancelScheduledValues(currentTime);
    param.setValueAtTime(param.value, currentTime);
    param.linearRampToValueAtTime(targetGain, currentTime + BOOSTER_RAMP_SEC);
  } else {
    param.value = targetGain;
  }
  return targetGain;
}

/**
 * Returns true when the DynamicsCompressorNode is actively reducing peaks to prevent clipping.
 */
export function isLimiterActivelyReducing(
  limiterNode: Pick<BoosterCompressorNodeLike, 'reduction'> | null | undefined
): boolean {
  if (!limiterNode || typeof limiterNode.reduction !== 'number') return false;
  return limiterNode.reduction < -0.5;
}

// ─── Optional Per-Track Boost Persistence (IndexedDB with in-memory fallback) ───

const memoryFallbackStore = new Map<string, number>();

function openBoostDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(BOOST_IDB_NAME, BOOST_IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(BOOST_IDB_STORE)) {
          db.createObjectStore(BOOST_IDB_STORE, { keyPath: 'trackId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getTrackBoostPercent(trackId: string): Promise<number | null> {
  if (!trackId) return null;
  const db = await openBoostDb();
  if (!db) {
    return memoryFallbackStore.get(trackId) ?? null;
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(BOOST_IDB_STORE, 'readonly');
      const store = tx.objectStore(BOOST_IDB_STORE);
      const req = store.get(trackId);
      req.onsuccess = () => {
        const row = req.result as { trackId: string; percent: number } | undefined;
        resolve(row && typeof row.percent === 'number' ? clampBoostPercent(row.percent) : null);
      };
      req.onerror = () => resolve(memoryFallbackStore.get(trackId) ?? null);
    } catch {
      resolve(memoryFallbackStore.get(trackId) ?? null);
    }
  });
}

export async function saveTrackBoostPercent(trackId: string, percent: number): Promise<void> {
  if (!trackId) return;
  const clamped = clampBoostPercent(percent);
  memoryFallbackStore.set(trackId, clamped);
  const db = await openBoostDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(BOOST_IDB_STORE, 'readwrite');
      tx.objectStore(BOOST_IDB_STORE).put({ trackId, percent: clamped, updatedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearTrackBoostPercent(trackId: string): Promise<void> {
  if (!trackId) return;
  memoryFallbackStore.delete(trackId);
  const db = await openBoostDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(BOOST_IDB_STORE, 'readwrite');
      tx.objectStore(BOOST_IDB_STORE).delete(trackId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
