import { beforeEach, describe, expect, it } from 'vitest';
import { clearDiagEvents, diagLog, exportDiagReport, getDiagEvents } from '../diag';

beforeEach(() => {
  clearDiagEvents();
});

describe('diag.ts — 500-event ring buffer & redaction', () => {
  it('enforces a strict 500-event FIFO cap', () => {
    for (let i = 0; i < 540; i++) {
      diagLog('player', 'info', `EV_${i}`);
    }
    const events = getDiagEvents();
    expect(events).toHaveLength(500);
    expect(events[0].code).toBe('EV_40');
    expect(events[499].code).toBe('EV_539');
  });

  it('redacts bearer tokens and query secrets in detail strings', () => {
    diagLog(
      'network',
      'error',
      'PROXY_403',
      'Authorization: Bearer secretToken123 https://api.example.com/x?api_key=abc999&token=xyz'
    );
    const report = exportDiagReport({
      appVersion: '1.0.32',
      engineKind: 'native-android',
      platform: 'android',
      sources: [{ name: 'NewPipeExtractor', status: 'OK' }],
    });
    expect(report).not.toContain('secretToken123');
    expect(report).not.toContain('abc999');
    expect(report).not.toContain('xyz');
    expect(report).toContain('[REDACTED]');
    expect(report).toContain('NewPipeExtractor: OK');
  });
});
