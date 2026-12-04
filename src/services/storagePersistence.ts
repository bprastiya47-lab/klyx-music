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

export async function checkAndRequestPersistentStorage(): Promise<StorageHealth> {
  let persisted = false;
  let usageMb = 0;
  let quotaMb = 0;

  try {
    if (typeof navigator !== 'undefined' && navigator.storage) {
      if (typeof navigator.storage.persisted === 'function') {
        persisted = await navigator.storage.persisted();
      }
      if (!persisted && typeof navigator.storage.persist === 'function') {
        persisted = await navigator.storage.persist();
      }
      if (typeof navigator.storage.estimate === 'function') {
        const est = await navigator.storage.estimate();
        usageMb = Math.round(((est.usage || 0) / (1024 * 1024)) * 10) / 10;
        quotaMb = Math.round(((est.quota || 0) / (1024 * 1024)) * 10) / 10;
      }
    }
  } catch {
    // Graceful fallback on restricted WebViews
  }

  const isIos =
    typeof navigator !== 'undefined' && /iPhone|iPad|iPod/i.test(navigator.userAgent || '');

  return {
    persisted,
    usageMb,
    quotaMb,
    iosWarning: isIos && !persisted,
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
