import { describe, expect, it } from 'vitest';
import { isSafeMediaUrl, isSafePlaylistImportUrl, isValidRangeHeader, isValidVideoId } from '../../proxySecurity';

describe('S10: isSafeMediaUrl SSRF edge cases', () => {
  it('allows legitimate HTTPS media URLs from allowlisted hosts', () => {
    expect(isSafeMediaUrl('https://rr1---sn-4g5e6nsz.googlevideo.com/videoplayback?id=1')).not.toBeNull();
    expect(isSafeMediaUrl('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg')).not.toBeNull();
    expect(isSafeMediaUrl('https://api.audius.co/v1/tracks/abc/stream')).not.toBeNull();
  });

  it('rejects non-HTTPS schemes, credentials, and non-443 ports', () => {
    expect(isSafeMediaUrl('http://i.ytimg.com/vi/abc/hqdefault.jpg')).toBeNull();
    expect(isSafeMediaUrl('file:///etc/passwd')).toBeNull();
    expect(isSafeMediaUrl('javascript:alert(1)')).toBeNull();
    expect(isSafeMediaUrl('https://user:pass@i.ytimg.com/vi/abc/hqdefault.jpg')).toBeNull();
    expect(isSafeMediaUrl('https://i.ytimg.com:8443/vi/abc/hqdefault.jpg')).toBeNull();
  });

  it('rejects @ userinfo spoofing, trailing dots, IDN/punycode lookalikes, and IPv6 literals', () => {
    expect(isSafeMediaUrl('https://i.ytimg.com@evil.example/payload.mp3')).toBeNull();
    expect(isSafeMediaUrl('https://googlevideo.com./videoplayback')).toBeNull();
    expect(isSafeMediaUrl('https://xn--googlevideo-99a.com/videoplayback')).toBeNull();
    expect(isSafeMediaUrl('https://[::1]/secret')).toBeNull();
    expect(isSafeMediaUrl('https://[::ffff:127.0.0.1]/secret')).toBeNull();
    expect(isSafeMediaUrl('https://[fd00::1]/secret')).toBeNull();
    expect(isSafeMediaUrl('https://169.254.169.254/latest/meta-data/')).toBeNull();
    expect(isSafeMediaUrl('https://2130706433/secret')).toBeNull();
  });

  it('handles uppercase hosts safely and rejects URLs > 2048 chars', () => {
    expect(isSafeMediaUrl('https://I.YTIMG.COM/vi/dQw4w9WgXcQ/mqdefault.jpg')).not.toBeNull();
    const longUrl = `https://i.ytimg.com/vi/${'a'.repeat(2050)}.jpg`;
    expect(isSafeMediaUrl(longUrl)).toBeNull();
  });

  it('validates playlist import URLs, videoIds, and Range headers strictly', () => {
    expect(isSafePlaylistImportUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')?.videoId).toBe('dQw4w9WgXcQ');
    expect(isSafePlaylistImportUrl('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M')?.kind).toBe('spotify');
    expect(isSafePlaylistImportUrl('https://evil.example/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(isValidVideoId('dQw4w9WgXcQ')).toBe(true);
    expect(isValidVideoId('../etc/passwd')).toBe(false);
    expect(isValidRangeHeader('bytes=0-1023')).toBe(true);
    expect(isValidRangeHeader('bytes=0-1023\r\nX-Injected: 1')).toBe(false);
  });
});
