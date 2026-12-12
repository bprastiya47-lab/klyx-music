/**
 * Storage persistence helper (navigator.storage.persist), iOS storage quota warning,
 * and PII-free local diagnostic log ring buffer.
 */

export interface StorageHealth {
  persisted: boolean;
  usageMb: number;
  quotaMb: number;
  iosWarning: boolean;
}

export interface DetailedStorageEstimate extends StorageHealth {
  supported: boolean;
  usageBytes: number;
  quotaBytes: number;
  usagePercent: number;
}

export async function getDetailedStorageEstimate(
  requestPersist = false
): Promise<DetailedStorageEstimate> {
  let persisted = false;
  let usageBytes = 0;
  let quotaBytes = 0;
  let supported = false;

  try {
    if (typeof navigator !== 'undefined' && navigator.storage) {
      supported = true;
      if (typeof navigator.storage.persisted === 'function') {
        persisted = await navigator.storage.persisted();
      }
      if (requestPersist && !persisted && typeof navigator.storage.persist === 'function') {
        persisted = await navigator.storage.persist();
      }
      if (typeof navigator.storage.estimate === 'function') {
        const est = await navigator.storage.estimate();
        usageBytes = Math.max(0, Number(est.usage || 0));
        quotaBytes = Math.max(0, Number(est.quota || 0));
      }
    }
  } catch {
    // Graceful fallback on restricted WebViews
  }

  const usageMb = Math.round((usageBytes / (1024 * 1024)) * 10) / 10;
  const quotaMb = Math.round((quotaBytes / (1024 * 1024)) * 10) / 10;
  const usagePercent =
    quotaBytes > 0 ? Math.min(100, Math.round((usageBytes / quotaBytes) * 1000) / 10) : 0;

  const isIos =
    typeof navigator !== 'undefined' && /iPhone|iPad|iPod/i.test(navigator.userAgent || '');

  return {
    supported,
    persisted,
    usageBytes,
    quotaBytes,
    usageMb,
    quotaMb,
    usagePercent,
    iosWarning: isIos && !persisted,
  };
}

export async function checkAndRequestPersistentStorage(): Promise<StorageHealth> {
  const details = await getDetailedStorageEstimate(true);
  return {
    persisted: details.persisted,
    usageMb: details.usageMb,
    quotaMb: details.quotaMb,
    iosWarning: details.iosWarning,
  };
}

interface LocalLogEntry {
  ts: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  scope: string;
  message: string;
}

const LOG_BUFFER: LocalLogEntry[] = [];
const MAX_LOGS = 150;

function redactPii(text: string): string {
  return text
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/([?&](?:t|token|key|api_token)=)[^&\s]+/gi, '$1[REDACTED]');
}

export function appendLocalDiagnosticLog(
  level: 'INFO' | 'WARN' | 'ERROR',
  scope: string,
  message: string
): void {
  LOG_BUFFER.push({
    ts: new Date().toISOString(),
    level,
    scope: scope.slice(0, 32),
    message: redactPii(message).slice(0, 240),
  });
  if (LOG_BUFFER.length > MAX_LOGS) {
    LOG_BUFFER.shift();
  }
}

export function exportLocalDiagnosticLogsText(): string {
  return LOG_BUFFER.map((e) => `[${e.ts}] [${e.level}] [${e.scope}] ${e.message}`).join('\n');
}
