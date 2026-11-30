import { afterEach, describe, expect, it } from 'vitest';
import { apiUrl, DEFAULT_CLOUD_API_BASE, getApiBaseUrl, isDesktopElectronRuntime, isNativeOrStaticRuntime } from '../api';

const originalWindow = globalThis.window;

function mockWindow(location: Partial<Location>, extra?: Record<string, unknown>) {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      location: {
        protocol: 'https:',
        hostname: 'takt-music.vercel.app',
        href: 'https://takt-music.vercel.app/',
        ...location,
      },
      ...extra,
    },
  });
}

afterEach(() => {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: originalWindow,
  });
});

describe('api.ts — runtime API base resolution', () => {
  it('uses same-origin empty base on desktop Electron even on localhost', () => {
    mockWindow(
      { protocol: 'http:', hostname: '127.0.0.1', href: 'http://127.0.0.1:54321/' },
      { taktDesktop: { platform: 'win32', version: '1.0.0', apiBase: '' } }
    );
    expect(isDesktopElectronRuntime()).toBe(true);
    expect(isNativeOrStaticRuntime()).toBe(false);
    expect(getApiBaseUrl()).toBe('');
    expect(apiUrl('/api/catalog/search?q=test')).toBe('/api/catalog/search?q=test');
  });

  it('routes capacitor:// native runtime to cloud API base', () => {
    mockWindow({ protocol: 'capacitor:', hostname: 'localhost', href: 'capacitor://localhost/' });
    expect(isDesktopElectronRuntime()).toBe(false);
    expect(isNativeOrStaticRuntime()).toBe(true);
    expect(getApiBaseUrl()).toBe(DEFAULT_CLOUD_API_BASE);
    expect(apiUrl('/api/catalog/search')).toBe(`${DEFAULT_CLOUD_API_BASE}/api/catalog/search`);
  });

  it('uses same-origin on hosted HTTPS web', () => {
    mockWindow({ protocol: 'https:', hostname: 'takt-music.vercel.app' });
    expect(isDesktopElectronRuntime()).toBe(false);
    expect(isNativeOrStaticRuntime()).toBe(false);
    expect(getApiBaseUrl()).toBe('');
  });
});
