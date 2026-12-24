/**
 * First-Time Liquid Swipe Onboarding persistence & query-override helpers.
 * Uses `refourx_onboarding_v1_done` in localStorage so returning users skip
 * straight from Intro -> Login/App while `?onboarding=1` allows instant QA replay.
 */

export const LIQUID_ONBOARDING_STORAGE_KEY = 'refourx_onboarding_v1_done';

type MinimalStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function getSafeLocalStorage(storage?: Partial<MinimalStorage> | null): Partial<MinimalStorage> | null {
  if (storage !== undefined) return storage;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function isOnboardingForceQuery(search?: string): boolean {
  try {
    const rawSearch =
      search !== undefined ? search : typeof window !== 'undefined' ? window.location.search : '';
    if (!rawSearch) return false;
    const params = new URLSearchParams(rawSearch);
    const val = (params.get('onboarding') || '').trim().toLowerCase();
    return val === '1' || val === 'true' || val === 'yes';
  } catch {
    return false;
  }
}

export function hasCompletedLiquidOnboarding(storage?: Pick<Storage, 'getItem'> | null): boolean {
  try {
    const store = getSafeLocalStorage(storage);
    return store?.getItem?.(LIQUID_ONBOARDING_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function markLiquidOnboardingDone(storage?: Pick<Storage, 'setItem'> | null): void {
  try {
    const store = getSafeLocalStorage(storage);
    store?.setItem?.(LIQUID_ONBOARDING_STORAGE_KEY, 'true');
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function resetLiquidOnboarding(storage?: Pick<Storage, 'removeItem'> | null): void {
  try {
    const store = getSafeLocalStorage(storage);
    store?.removeItem?.(LIQUID_ONBOARDING_STORAGE_KEY);
  } catch {
    // Ignore storage restriction
  }
}

export interface LiquidOnboardingDecisionInput {
  isDemoMode?: boolean;
  isSourceStatus?: boolean;
  search?: string;
  storage?: Pick<Storage, 'getItem'> | null;
}

/**
 * Determines whether the First-Time Liquid Swipe Onboarding should render
 * right after the ReFourX Splash Intro completes.
 */
export function shouldShowLiquidOnboarding(input: LiquidOnboardingDecisionInput = {}): boolean {
  if (isOnboardingForceQuery(input.search)) {
    return true;
  }
  if (input.isDemoMode || input.isSourceStatus) {
    return false;
  }
  return !hasCompletedLiquidOnboarding(input.storage);
}
