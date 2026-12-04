import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startTestApiServer, stubExternalFetch, type TestServerHandle } from './testServer';
import { buildSignedProxyPath } from '../proxyToken';
import { QuotaGuard } from '../limits';

describe('Tahap 1 Security Regression Tests (S1, S2, S3, S8, S13)', () => {
  let server: TestServerHandle;
  let restoreFetch: (() => void) | null = null;
  const origEnv = { ...process.env };

  beforeEach(async () => {
    process.env.PROXY_SIGNING_SECRET = 'test-signing-secret-32-bytes-minimum!!';
    process.env.YOUTUBE_API_KEY = 'fake-test-yt-key';
    delete process.env.VERCEL;
    delete process.env.TRUST_PROXY;
    server = await startTestApiServer();
  });

  afterEach(async () => {
    if (restoreFetch) {
      restoreFetch();
      restoreFetch = null;
    }
    await server.close();
    process.env = { ...origEnv };
  });

  it('S1: rejects text/html and image/svg+xml from allowlisted hosts with 415 UNSUPPORTED_MEDIA_TYPE', async () => {
    restoreFetch = stubExternalFetch(async (url) => {
      if (url.includes('html-payload')) {
        return new Response('<html><script>alert(1)</script></html>', {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        });
      }
      if (url.includes('svg-payload')) {
        return new Response('<svg onload="alert(1)"></svg>', {
          status: 200,
          headers: { 'content-type': 'image/svg+xml' },
        });
      }
      return new Response('alert(1)', {
        status: 200,
        headers: { 'content-type': 'application/javascript' },
      });
    });

    const htmlRes = await fetch(
      `${server.url}/api/media-proxy?url=${encodeURIComponent('https://i.ytimg.com/vi/html-payload/hqdefault.jpg')}`
    );
    expect(htmlRes.status).toBe(415);
    expect(htmlRes.headers.get('x-takt-reason')).toBe('UNSUPPORTED_MEDIA_TYPE');

    const svgRes = await fetch(
      `${server.url}/api/media-proxy?url=${encodeURIComponent('https://i.ytimg.com/vi/svg-payload/hqdefault.jpg')}`
    );
    expect(svgRes.status).toBe(415);
    expect(svgRes.headers.get('x-takt-reason')).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('S1: sets CSP sandbox, nosniff, strips set-cookie & refresh on valid image proxy', async () => {
    restoreFetch = stubExternalFetch(async () => {
      return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
        status: 200,
        headers: {
          'content-type': 'image/jpeg',
          'set-cookie': 'session=evil',
          refresh: '0;url=https://evil.example',
        },
      });
    });

    const res = await fetch(
      `${server.url}/api/media-proxy?url=${encodeURIComponent('https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg')}`
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-security-policy')).toContain('sandbox');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(res.headers.get('refresh')).toBeNull();
  });

  it('S3: rejects unsigned or tampered audio proxy requests', async () => {
    restoreFetch = stubExternalFetch(async () => {
      return new Response(new Uint8Array([0x49, 0x44, 0x33]), {
        status: 200,
        headers: { 'content-type': 'audio/mpeg' },
      });
    });

    const unsigned = await fetch(
      `${server.url}/api/media-proxy?url=${encodeURIComponent('https://rr1---sn-test.googlevideo.com/videoplayback')}`
    );
    expect(unsigned.status).toBe(401);

    const tampered = await fetch(
      `${server.url}/api/media-proxy?url=${encodeURIComponent('https://rr1---sn-test.googlevideo.com/videoplayback')}&t=invalidtoken&exp=${Math.floor(Date.now() / 1000) + 300}`
    );
    expect(tampered.status).toBe(403);
  });

  it('S2: /api/health/sources?fresh=1 NEVER invokes YouTube Data API search.list', async () => {
    let youtubeApiCalled = false;
    restoreFetch = stubExternalFetch(async (url) => {
      if (url.includes('googleapis.com/youtube/v3')) {
        youtubeApiCalled = true;
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const res = await fetch(`${server.url}/api/health/sources?fresh=1`);
    expect(res.status).toBe(200);
    expect(youtubeApiCalled).toBe(false);
  });

  it('S2: spoofing x-real-ip outside Vercel does NOT bypass rate limit', async () => {
    restoreFetch = stubExternalFetch(async () => {
      return new Response(JSON.stringify({ items: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    // /api/health/sources?fresh=1 is limited to 6/min/client
    let got429 = false;
    for (let i = 0; i < 8; i++) {
      const res = await fetch(`${server.url}/api/health/sources?fresh=1`, {
        headers: { 'x-real-ip': `198.51.100.${i + 1}`, 'x-forwarded-for': `203.0.113.${i + 1}` },
      });
      if (res.status === 429) {
        got429 = true;
        break;
      }
    }
    expect(got429).toBe(true);
  });

  it('S8: CORS rejects lookalike --takt-music.vercel.app origin', async () => {
    restoreFetch = stubExternalFetch(async () => {
      return new Response(new Uint8Array([0xff, 0xd8, 0xff]), {
        status: 200,
        headers: { 'content-type': 'image/jpeg' },
      });
    });

    const res = await fetch(
      `${server.url}/api/media-proxy?url=${encodeURIComponent('https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg')}`,
      { headers: { Origin: 'https://attacker--takt-music.vercel.app' } }
    );
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('S3: accepts validly signed audio token and enforces Content-Disposition: attachment + CSP sandbox', async () => {
    restoreFetch = stubExternalFetch(async () => {
      return new Response(new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x00]), {
        status: 200,
        headers: { 'content-type': 'audio/mpeg', 'content-length': '5' },
      });
    });

    const signedPath = buildSignedProxyPath('https://rr1---sn-test.googlevideo.com/videoplayback', {
      videoId: 'dQw4w9WgXcQ',
      kind: 'audio',
      ttlSec: 300,
    });
    expect(signedPath).not.toBeNull();

    const res = await fetch(`${server.url}${signedPath}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toBe('attachment');
    expect(res.headers.get('content-security-policy')).toContain('sandbox');
  });

  it('S1/S3: rejects oversized image > 8MB with 413 and blocks redirects to disallowed hosts', async () => {
    restoreFetch = stubExternalFetch(async (url) => {
      if (url.includes('huge-img')) {
        return new Response(new Uint8Array([0xff, 0xd8]), {
          status: 200,
          headers: { 'content-type': 'image/jpeg', 'content-length': String(12 * 1024 * 1024) },
        });
      }
      return new Response(null, {
        status: 302,
        headers: { location: 'https://evil.example/steal.jpg' },
      });
    });

    const huge = await fetch(
      `${server.url}/api/media-proxy?url=${encodeURIComponent('https://i.ytimg.com/vi/huge-img/hqdefault.jpg')}`
    );
    expect(huge.status).toBe(413);

    const redir = await fetch(
      `${server.url}/api/media-proxy?url=${encodeURIComponent('https://i.ytimg.com/vi/redirect-evil/hqdefault.jpg')}`
    );
    expect(redir.status).toBe(502);
  });

  it('S2: QuotaGuard opens circuit breaker at 80% of daily budget', () => {
    process.env.YOUTUBE_DAILY_UNIT_BUDGET = '1000';
    const qg = new QuotaGuard();
    expect(qg.consume('youtube', 700)).toBe(true);
    expect(qg.isCircuitOpen('youtube')).toBe(false);
    expect(qg.consume('youtube', 100)).toBe(true);
    expect(qg.isCircuitOpen('youtube')).toBe(true);
    expect(qg.consume('youtube', 100)).toBe(false);
  });
});
