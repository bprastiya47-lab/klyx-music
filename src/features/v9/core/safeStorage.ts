/**
 * Thin re-export of the canonical `src/utils/safeStorage.ts` module
 * to eliminate duplicated storage wrappers while preserving v9 imports.
 */
export {
  readSafeStorage,
  writeSafeStorage,
  removeSafeStorage,
  readMigratedStorage,
  readSafeJson,
  writeSafeJson,
  clearSafeMemoryStorage,
} from '../../../utils/safeStorage';
