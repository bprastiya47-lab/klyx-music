import type { AuthStatus } from './authState';

export type EntryChoice = 'unset' | 'account' | 'guest';
export type EntryView = 'splash_skeleton' | 'front_door' | 'app';

// Internal storage keys intentionally keep the frozen `takt_` prefix for upgrade continuity.
export const ENTRY_CHOICE_STORAGE_KEY = 'takt_entry_choice_v1';
export const GUEST_BACKUP_PROMPT_KEY = 'takt_guest_backup_prompted_v1';

/**
 * Pure decision table combining authoritative `authState.status` with persistent `entryChoice`.
 *
 * Guarantees (K14):
 * - During `restoring`, NEVER flashes `front_door` (always returns `splash_skeleton`).
 * - When `signedIn`, ALWAYS enters `app` regardless of stale `entryChoice`.
 * - When `signedOut` + `guest`, enters `app` directly in Guest Mode.
 * - When `signedOut` + `unset` (first launch or after Sign Out) or stale `account`, shows `front_door`.
 */
export function resolveEntryView(authStatus: AuthStatus, entryChoice: EntryChoice): EntryView {
  if (authStatus === 'restoring') {
    return 'splash_skeleton';
  }
  if (authStatus === 'signedIn') {
    return 'app';
  }
  if (entryChoice === 'guest') {
    return 'app';
  }
  return 'front_door';
}

export function loadEntryChoice(storage?: Pick<Storage, 'getItem'> | null): EntryChoice {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!store) return 'unset';
    const raw = store.getItem(ENTRY_CHOICE_STORAGE_KEY);
    if (raw === 'guest' || raw === 'account' || raw === 'unset') {
      return raw;
    }
    return 'unset';
  } catch {
    return 'unset';
  }
}

export function saveEntryChoice(
  choice: EntryChoice,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    store?.setItem(ENTRY_CHOICE_STORAGE_KEY, choice);
  } catch {
    // Ignore storage quota / private mode restriction
  }
}

export function clearEntryChoice(storage?: Pick<Storage, 'removeItem' | 'setItem'> | null): void {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    store?.setItem(ENTRY_CHOICE_STORAGE_KEY, 'unset');
  } catch {
    // Ignore storage restriction
  }
}

/**
 * Determines whether we should show the one-time opt-in local backup dialog
 * when transitioning from Guest Mode into an authenticated account (K16).
 */
export function shouldOfferGuestBackup(
  previousChoice: EntryChoice,
  nextAuthStatus: AuthStatus,
  alreadyPrompted: boolean
): boolean {
  return previousChoice === 'guest' && nextAuthStatus === 'signedIn' && !alreadyPrompted;
}

export function hasHandledGuestBackupPrompt(storage?: Pick<Storage, 'getItem'> | null): boolean {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    return store?.getItem(GUEST_BACKUP_PROMPT_KEY) === '1';
  } catch {
    return false;
  }
}

export function markGuestBackupPromptHandled(storage?: Pick<Storage, 'setItem'> | null): void {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    store?.setItem(GUEST_BACKUP_PROMPT_KEY, '1');
  } catch {
    // Ignore storage restriction
  }
}

export interface OtpValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

/**
 * Normalizes pasted or typed 6-digit email OTP codes (strips spaces/dashes).
 */
export function validateOtpCode(raw: string): OtpValidationResult {
  const digits = String(raw || '').replace(/[\s-]+/g, '').trim();
  if (!digits) {
    return { valid: false, normalized: '', error: 'Masukkan kode 6 digit dari email Anda.' };
  }
  if (!/^\d{6}$/.test(digits)) {
    return { valid: false, normalized: digits, error: 'Kode verifikasi harus terdiri dari 6 angka.' };
  }
  return { valid: true, normalized: digits };
}
