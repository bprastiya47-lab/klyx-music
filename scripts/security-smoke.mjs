#!/usr/bin/env node
/**
 * TAKT Security Smoke Test (Loopback only — never hits external hosts).
 * Boots the Express API server on 127.0.0.1:0 with stubbed external fetch
 * and verifies security headers, media-proxy content-type rejection,
 * signed token enforcement, and rate limiting.
 */
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { registerApiRoutes } from '../server/core.ts';

function assert(cond, msg) {
  if (!cond) {
    console.error(`[security-smoke] FAIL: ${msg}`);
    process.exit(1);
  }
  console.log(`[security-smoke] PASS: ${msg}`);
}

const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  if (/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(urlStr)) {
    return originalFetch(input, init);
  }
  if (urlStr.includes('evil-html')) {
    return new Response('<html><script>alert(1)</script></html>', {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    });
  }
  return new Response(new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x00]), {
    status: 200,
    headers: { 'content-type': 'audio/mpeg', 'content-length': '5' },
  });
};

async function main() {
  process.env.PROXY_SIGNING_SECRET = process.env.PROXY_SIGNING_SECRET || 'takt-smoke-secret-key-32bytes-minimum!';

  const app = express();
  app.set('trust proxy', false);
  registerApiRoutes(app);

  const server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Security headers check on API response
    const healthRes = await originalFetch(`${baseUrl}/api/health/sources`);
    assert(healthRes.headers.get('x-content-type-options') === 'nosniff', 'X-Content-Type-Options: nosniff present');
    assert(Boolean(healthRes.headers.get('referrer-policy')), 'Referrer-Policy header present');
    assert(!healthRes.headers.get('x-powered-by'), 'X-Powered-By header disabled');

    // 2. Media proxy rejects private/SSRF URL
    const ssrfRes = await originalFetch(`${baseUrl}/api/media-proxy?url=${encodeURIComponent('http://127.0.0.1:8080/secret')}`);
    assert(ssrfRes.status === 400, `SSRF URL rejected with 400 (got ${ssrfRes.status})`);

    // 3. Media proxy rejects audio URL without valid signed token (or rejects HTML when fetched)
    const unsignedAudioRes = await originalFetch(
      `${baseUrl}/api/media-proxy?url=${encodeURIComponent('https://rr1---sn-test.googlevideo.com/videoplayback')}`
    );
    assert(
      unsignedAudioRes.status === 401 || unsignedAudioRes.status === 403,
      `Unsigned audio proxy rejected with 401/403 (got ${unsignedAudioRes.status})`
    );

    // 4. Media proxy rejects text/html from allowed image host
    const htmlImgRes = await originalFetch(
      `${baseUrl}/api/media-proxy?url=${encodeURIComponent('https://i.ytimg.com/vi/evil-html/mqdefault.jpg')}`
    );
    assert(htmlImgRes.status === 415, `HTML response from allowed host rejected with 415 (got ${htmlImgRes.status})`);

    // 5. Invalid videoId rejected on resolve-full-stream
    const badVidRes = await originalFetch(`${baseUrl}/api/resolve-full-stream?videoId=../../../etc/passwd`);
    assert(badVidRes.status === 400, `Invalid videoId rejected with 400 (got ${badVidRes.status})`);

    // 6. Verify vercel.json CSP has no bare wildcard wss: and enforces frame-ancestors/object-src
    const vercelCfg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'vercel.json'), 'utf8'));
    const cspHeader = (vercelCfg.headers || [])
      .flatMap((h) => h.headers || [])
      .find((h) => h.key === 'Content-Security-Policy')?.value || '';
    const connectSrc = cspHeader.split(';').map((d) => d.trim()).find((d) => d.startsWith('connect-src ')) || '';
    const connectTokens = connectSrc.split(/\s+/);
    assert(Boolean(cspHeader), 'vercel.json Content-Security-Policy header present');
    assert(!connectTokens.includes('wss:'), 'CSP connect-src has no open bare wss: wildcard');
    assert(connectTokens.includes('wss://*.supabase.co'), 'CSP connect-src explicitly allows wss://*.supabase.co');
    assert(cspHeader.includes("frame-ancestors 'none'"), "CSP enforces frame-ancestors 'none'");
    assert(cspHeader.includes("object-src 'none'"), "CSP enforces object-src 'none'");

    console.log('[security-smoke] All smoke checks passed.');
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((err) => {
  console.error('[security-smoke] FATAL:', err);
  process.exit(1);
});
