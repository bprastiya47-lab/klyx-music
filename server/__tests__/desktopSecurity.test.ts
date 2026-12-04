import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import http from 'node:http';
import path from 'node:path';
import { startDesktopServer, type DesktopServerHandle } from '../desktop';
import { findYtdlpBinary } from '../ytdlpResolver';

function rawHttpRequest(
  port: number,
  reqPath: string,
  headers: Record<string, string> = {}
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: reqPath,
        method: 'GET',
        headers,
      },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          resolve({ status: res.statusCode || 0, headers: res.headers, body });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

describe('Tahap 2 Desktop & Electron Security Regression Tests (S4, S6, S12)', () => {
  let handle: DesktopServerHandle;
  const origEnv = { ...process.env };

  beforeEach(async () => {
    process.env.PROXY_SIGNING_SECRET = 'desktop-test-secret-32-bytes-minimum!!';
    handle = await startDesktopServer({
      host: '127.0.0.1',
      port: 0,
      staticDir: path.resolve(process.cwd(), 'dist'),
    });
  });

  afterEach(async () => {
    await handle.close();
    process.env = { ...origEnv };
  });

  it('S4: rejects DNS rebinding with spoofed Host header', async () => {
    const res = await rawHttpRequest(handle.port, '/api/health', {
      Host: 'evil.example',
    });
    expect(res.status).toBe(403);
  });

  it('S4: requires per-launch desktopToken on /api/desktop/* and /api/media-proxy', async () => {
    const noToken = await rawHttpRequest(
      handle.port,
      '/api/desktop/resolve-ytdlp?videoId=dQw4w9WgXcQ',
      { Host: `127.0.0.1:${handle.port}` }
    );
    expect(noToken.status).toBe(401);

    const noTokenProxy = await rawHttpRequest(
      handle.port,
      `/api/media-proxy?url=${encodeURIComponent('https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg')}`,
      { Host: `127.0.0.1:${handle.port}` }
    );
    expect(noTokenProxy.status).toBe(401);
  });

  it('S4: desktop CSP does NOT allow script-src unsafe-inline or broad connect-src https:', async () => {
    const res = await rawHttpRequest(handle.port, '/api/health', {
      Host: `127.0.0.1:${handle.port}`,
    });
    const csp = String(res.headers['content-security-policy'] || '');
    expect(csp).not.toContain("script-src 'self' 'unsafe-inline'");
    expect(csp).not.toContain('connect-src \'self\' https:');
  });

  it('S6: findYtdlpBinary NEVER falls back to PATH or process.cwd()', () => {
    const found = findYtdlpBinary();
    expect(found).toBeNull();
  });

  it('S4/S12: electron/security.cjs rejects userinfo @, PORT0 prefix, javascript:, and foreign IPC frames', async () => {
    const sec = await import('../../electron/security.cjs');
    const origin = 'http://127.0.0.1:4123';
    const errPath = path.resolve(process.cwd(), 'electron', 'error.html');

    // Origin spoofing vectors
    expect(sec.isSameOrigin('http://127.0.0.1:4123/home', origin)).toBe(true);
    expect(sec.isSameOrigin('http://127.0.0.1:4123@evil.example/', origin)).toBe(false);
    expect(sec.isSameOrigin('http://127.0.0.1:41230/', origin)).toBe(false);
    expect(sec.isSameOrigin('javascript:alert(1)', origin)).toBe(false);
    expect(sec.isSameOrigin('file:///C:/Windows/win.ini', origin)).toBe(false);

    // External URL safety
    expect(sec.isSafeExternalHttpsUrl('https://github.com/bprastiya47-lab/takt-music')).toBe(true);
    expect(sec.isSafeExternalHttpsUrl('http://github.com/')).toBe(false);
    expect(sec.isSafeExternalHttpsUrl('https://user:pass@github.com/')).toBe(false);
    expect(sec.isSafeExternalHttpsUrl('https://127.0.0.1/secret')).toBe(false);

    // Exact error page match (S12)
    expect(sec.isExactErrorPageUrl('file:///C:/evil/error.html', errPath)).toBe(false);

    // IPC sender validation
    expect(
      sec.isValidIpcSender({ senderFrame: { url: 'http://127.0.0.1:4123/', parent: null } }, origin, errPath)
    ).toBe(true);
    expect(
      sec.isValidIpcSender({ senderFrame: { url: 'http://127.0.0.1:4123/', parent: {} } }, origin, errPath)
    ).toBe(false);
    expect(
      sec.isValidIpcSender({ senderFrame: { url: 'https://evil.example/', parent: null } }, origin, errPath)
    ).toBe(false);

    // Media command allowlist
    expect(sec.isAllowedMediaCommand('toggle')).toBe(true);
    expect(sec.isAllowedMediaCommand('eval(1)')).toBe(false);
  });
});
