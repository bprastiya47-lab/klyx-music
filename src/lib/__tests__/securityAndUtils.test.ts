import { describe, expect, it } from 'vitest';
import {
  createRateLimiter,
  isSafeMediaUrl,
  isValidRangeHeader,
  isValidVideoId,
  normalizeStreamQuality,
  selectAudioStreamByQuality,
} from '../proxySecurity';
import { exportPlaylistsToJson, parseImportedPlaylistsJson } from '../../utils/playlistsStorage';
import type { CustomPlaylist } from '../../types/music';

describe('proxySecurity — SSRF & input validation', () => {
  it('blocks non-HTTPS, private/loopback IPs, credentials, non-443 ports, and spoofed hostnames', () => {
    const blocked = [
      'http://i.ytimg.com/vi/abc/mqdefault.jpg',
      'https://localhost/secret',
      'https://127.0.0.1/secret',
      'https://169.254.169.254/latest/meta-data',
      'https://10.0.0.1/internal',
      'https://192.168.1.5/admin',
      'https://172.16.0.1/internal',
      'https://[::1]/secret',
      'https://user:pass@i.ytimg.com/vi/abc/mqdefault.jpg',
      'https://i.ytimg.com:8443/vi/abc/mqdefault.jpg',
      'https://evil-piped.attacker.com/stream',
      'https://audius.attacker.com/v1/stream',
      'https://creatornode.evil.org/file',
      'javascript:alert(1)',
    ];

    for (const url of blocked) {
      expect(isSafeMediaUrl(url), `expected blocked: ${url}`).toBeNull();
    }
  });

  it('allows legitimate HTTPS media CDN and Piped/Audius hosts', () => {
    const allowed = [
      'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg',
      'https://rr3---sn-abc.googlevideo.com/videoplayback?id=1',
      'https://api.audius.co/v1/tracks/123/stream',
      'https://api.piped.private.coffee/streams/abc123',
      'https://pipedapi.kavin.rocks/streams/abc123',
    ];

    for (const url of allowed) {
      expect(isSafeMediaUrl(url), `expected allowed: ${url}`).not.toBeNull();
    }
  });

  it('validates YouTube video IDs and Range headers strictly', () => {
    expect(isValidVideoId('dQw4w9WgXcQ')).toBe(true);
    expect(isValidVideoId('abc_123-XYZ')).toBe(true);
    expect(isValidVideoId('../etc/passwd')).toBe(false);
    expect(isValidVideoId('short')).toBe(false);

    expect(isValidRangeHeader('bytes=0-1023')).toBe(true);
    expect(isValidRangeHeader('bytes=1024-')).toBe(true);
    expect(isValidRangeHeader('items=0-5')).toBe(false);
    expect(isValidRangeHeader('bytes=0-10\r\nX-Injected: 1')).toBe(false);
  });

  it('selects appropriate audio bitrates for low, normal, and high quality', () => {
    const streams = [
      { url: 'https://a.googlevideo.com/48', mimeType: 'audio/mp4', bitrate: 48_000 },
      { url: 'https://a.googlevideo.com/128', mimeType: 'audio/mp4', bitrate: 128_000 },
      { url: 'https://a.googlevideo.com/256', mimeType: 'audio/mp4', bitrate: 256_000 },
    ];

    expect(selectAudioStreamByQuality(streams, 'low')?.bitrate).toBe(48_000);
    expect(selectAudioStreamByQuality(streams, 'normal')?.bitrate).toBe(128_000);
    expect(selectAudioStreamByQuality(streams, 'high')?.bitrate).toBe(256_000);
    expect(normalizeStreamQuality('invalid')).toBe('normal');
  });

  it('enforces sliding/fixed window rate limits cleanly', () => {
    const check = createRateLimiter(2, 60_000);
    expect(check('1.2.3.4').allowed).toBe(true);
    expect(check('1.2.3.4').allowed).toBe(true);
    expect(check('1.2.3.4').allowed).toBe(false);
    expect(check('5.6.7.8').allowed).toBe(true);
  });
});

describe('playlistsStorage — JSON export & import validation', () => {
  it('exports and re-imports valid playlists while sanitizing unsafe URLs', () => {
    const sample: CustomPlaylist[] = [
      {
        id: 'pl-1',
        name: 'Late Night Synth',
        description: 'Focus mix',
        createdAt: 1000,
        updatedAt: 2000,
        tracks: [
          {
            id: 'yt-abc123456',
            videoId: 'abc123456',
            title: 'Midnight Drive',
            artist: 'Analog Echo',
            genre: 'Synthwave',
            duration: 245,
            artworkUrl: 'https://i.ytimg.com/vi/abc123456/mqdefault.jpg',
            artworkHdUrl: 'javascript:alert(1)',
            streamUrl: null,
            source: 'youtube',
          },
        ],
      },
    ];

    const exported = exportPlaylistsToJson(sample);
    const imported = parseImportedPlaylistsJson(exported);
    expect(imported).toHaveLength(1);
    expect(imported[0].name).toBe('Late Night Synth');
    expect(imported[0].tracks).toHaveLength(1);
    expect(imported[0].tracks[0].artworkUrl).toBe('https://i.ytimg.com/vi/abc123456/mqdefault.jpg');
    expect(imported[0].tracks[0].artworkHdUrl).toBeNull();
  });

  it('throws on malformed or empty playlist JSON', () => {
    expect(() => parseImportedPlaylistsJson('not-json')).toThrow();
    expect(() => parseImportedPlaylistsJson('{"playlists": []}')).toThrow();
  });
});
