import express from 'express';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { registerApiRoutes } from '../core';

export interface TestServerHandle {
  url: string;
  port: number;
  close: () => Promise<void>;
}

/**
 * Boots the TAKT Express API routes on an ephemeral loopback port (127.0.0.1:0)
 * for isolated security and integration tests without touching external networks.
 */
export async function startTestApiServer(options?: {
  configureApp?: (app: express.Express) => void;
}): Promise<TestServerHandle> {
  const app = express();
  app.set('trust proxy', false);
  if (options?.configureApp) {
    options.configureApp(app);
  }
  registerApiRoutes(app);

  const server = http.createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const addr = server.address() as AddressInfo;
  const url = `http://127.0.0.1:${addr.port}`;

  return {
    url,
    port: addr.port,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

/**
 * Temporarily stubs globalThis.fetch while allowing loopback requests to pass through
 * to the local test server undisturbed.
 */
export function stubExternalFetch(
  handler: (input: string, init?: RequestInit) => Promise<Response> | Response
): () => void {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(urlStr)) {
      return originalFetch(input, init);
    }
    return handler(urlStr, init);
  }) as typeof fetch;

  return () => {
    globalThis.fetch = originalFetch;
  };
}
