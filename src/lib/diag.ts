export type DiagLevel = 'info' | 'warn' | 'error';

export interface DiagEvent {
  ts: string;
  module: string;
  level: DiagLevel;
  code: string;
  detail?: string;
}

export interface DiagReportContext {
  appVersion: string;
  engineKind: string;
  platform: string;
  sources?: Array<{ name: string; status: string }>;
}

export const MAX_DIAG_EVENTS = 200;
const ring: DiagEvent[] = [];

function redactSensitive(text: string): string {
  return text
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/([?&](?:api_?key|token|sig|signature|auth|password)=)[^&\s]+/gi, '$1[REDACTED]');
}

export function diagLog(
  module: string,
  level: DiagLevel,
  code: string,
  detail?: string
): void {
  const entry: DiagEvent = {
    ts: new Date().toISOString(),
    module,
    level,
    code,
    detail: detail ? redactSensitive(detail.slice(0, 320)) : undefined,
  };
  if (ring.length >= MAX_DIAG_EVENTS) {
    ring.shift();
  }
  ring.push(entry);
}

export function getDiagEvents(): readonly DiagEvent[] {
  return ring.slice();
}

export function clearDiagEvents(): void {
  ring.length = 0;
}

export function exportDiagReport(ctx: DiagReportContext): string {
  const lines: string[] = [
    '=== TAKT DIAGNOSTIC REPORT ===',
    `Generated : ${new Date().toISOString()}`,
    `Version   : ${ctx.appVersion}`,
    `Engine    : ${ctx.engineKind}`,
    `Platform  : ${ctx.platform}`,
  ];

  if (ctx.sources && ctx.sources.length > 0) {
    lines.push('', '--- Sources ---');
    for (const s of ctx.sources) {
      lines.push(`  ${s.name}: ${s.status}`);
    }
  }

  lines.push('', `--- Recent Events (${ring.length}/${MAX_DIAG_EVENTS}) ---`);
  for (const ev of ring.slice(-80)) {
    const det = ev.detail ? ` — ${ev.detail}` : '';
    lines.push(`[${ev.ts}] [${ev.level.toUpperCase()}] [${ev.module}] ${ev.code}${det}`);
  }

  return lines.join('\n');
}
