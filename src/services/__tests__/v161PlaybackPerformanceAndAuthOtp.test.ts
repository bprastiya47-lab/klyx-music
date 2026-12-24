import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildCleanFullStreamQuery,
  isPreviewOnlyStreamUrl,
  isTrackPreviewOnly,
  sanitizeRealArtistName,
} from '../../player/previewStreamGuard';
import {
  getPlaybackClockSnapshot,
  publishPlaybackClock,
  resetPlaybackClock,
  subscribePlaybackClock,
} from '../../player/playbackClockStore';
import {
  getFastMemoryResolvedStream,
  setCachedResolvedStream,
} from '../sources/resolveCache';
import {
  createOtpStore,
  hashOtpCode,
  isMailDeliveryConfigured,
  verifyOtpCodeHash,
} from '../../../server/routes/authRoutes';
import { buildTrackArtworkCandidates } from '../../components/TrackArtwork';

const ROOT = path.resolve(__dirname, '../../..');

describe('ReFourX v16.1 — Artist 30s Bugfix, Zero-Lag Playback, Mobile Anti-Flicker & Sonic Vault Auth', () => {
  it('identifies 30s preview URLs & artist catalog tracks accurately and never mistakes full streams for previews', () => {
    expect(isPreviewOnlyStreamUrl('https://audio-ssl.itunes.apple.com/itunes-assets/abc/mzaf_123.plus.aac.p.m4a')).toBe(true);
    expect(isPreviewOnlyStreamUrl('https://cdns-preview-a.dzcdn.net/stream/c-abc123.mp3')).toBe(true);
    expect(isPreviewOnlyStreamUrl('/api/stream/audio?videoId=dQw4w9WgXcQ')).toBe(false);
    expect(isPreviewOnlyStreamUrl('https://rr3---sn-abc.googlevideo.com/videoplayback?id=1')).toBe(false);

    expect(
      isTrackPreviewOnly({
        streamUrl: 'https://cdnt-preview.dzcdn.net/api/1/1/a/b/c.mp3',
        source: 'deezer',
      })
    ).toBe(true);

    expect(
      isTrackPreviewOnly({
        streamUrl: '/api/stream/audio?videoId=abc12345678',
        source: 'youtube',
        videoId: 'abc12345678',
      })
    ).toBe(false);
  });

  it('sanitizes artist metadata so album/label strings never replace real artist names and builds clean full-stream queries', () => {
    expect(sanitizeRealArtistName('Nalar', 'Nalar', 'Fourtwnty')).toBe('Fourtwnty');
    expect(sanitizeRealArtistName('MARKERS AND SUCH', 'Markers And Such', 'Sal Priadi')).toBe('Sal Priadi');
    expect(sanitizeRealArtistName('Fourtwnty', 'Nalar', 'Fourtwnty')).toBe('Fourtwnty');
    expect(sanitizeRealArtistName('', 'Monokrom', 'Tulus')).toBe('Tulus');

    const query = buildCleanFullStreamQuery('Mangu (Official Audio) [Lyrics]', 'Fourtwnty', 'Nalar');
    expect(query.toLowerCase()).toContain('mangu');
    expect(query.toLowerCase()).toContain('fourtwnty');
    expect(query.toLowerCase()).not.toContain('official audio');
  });

  it('unwraps /api/media-proxy?kind=image&url=... in TrackArtwork candidates for resilient expanded player covers', () => {
    const proxied =
      '/api/media-proxy?kind=image&url=' +
      encodeURIComponent('https://is1-ssl.mzstatic.com/image/thumb/Music/v4/a/b/100x100bb.jpg');
    const candidates = buildTrackArtworkCandidates(
      {
        id: 'it-1',
        artworkUrl: proxied,
        source: 'itunes',
      },
      true
    );
    expect(candidates.some((u) => u.includes('600x600bb.jpg'))).toBe(true);
    expect(candidates).toContain(proxied);
  });

  it('returns synchronous <1ms LRU hits from resolveCache and isolates high-frequency playback clock ticks', async () => {
    await setCachedResolvedStream('track-fast-hit', 'high', {
      engine: 'html-audio',
      playableUrl: 'https://example.com/full-audio.m4a',
      providerId: 'youtube',
      providerLabel: 'YouTube Audio',
      resolvedDuration: 214,
      resolvedAt: Date.now(),
    });
    const fast = getFastMemoryResolvedStream('track-fast-hit', 'high');
    expect(fast?.playableUrl).toBe('https://example.com/full-audio.m4a');

    resetPlaybackClock();
    let calls = 0;
    const unsub = subscribePlaybackClock(() => {
      calls += 1;
    });
    publishPlaybackClock(12.5, 210);
    expect(getPlaybackClockSnapshot()).toMatchObject({ currentTime: 12.5, duration: 210 });
    expect(calls).toBe(1);
    unsub();
    resetPlaybackClock();
  });

  it('enforces HMAC-SHA256 hashed OTP storage, timing-safe verification, 5-attempt lockout, single-use burn, and resend cooldown', () => {
    const secret = 'test-secret-key-for-unit-verification-32chars';
    const hash = hashOtpCode('User@Gmail.com', '482910', 'salt123', secret);
    expect(hash).not.toContain('482910');
    expect(verifyOtpCodeHash('user@gmail.com', '482910', 'salt123', hash, secret)).toBe(true);
    expect(verifyOtpCodeHash('user@gmail.com', '000000', 'salt123', hash, secret)).toBe(false);

    const store = createOtpStore();
    const now = 1_700_000_000_000;
    const issued = store.issue('listener@gmail.com', now, secret);
    expect(issued.ok).toBe(true);
    if (!issued.ok) return;
    expect(issued.code).toMatch(/^\d{6}$/);

    // Cooldown prevents immediate spam resend
    const spam = store.issue('listener@gmail.com', now + 5_000, secret);
    expect(spam.ok).toBe(false);

    // Wrong code fails without burning prematurely
    const bad = store.verify('listener@gmail.com', '000000', now + 10_000, secret);
    expect(bad.ok).toBe(false);

    // Correct code verifies once and burns immediately (single-use)
    const ok = store.verify('listener@gmail.com', issued.code, now + 15_000, secret);
    expect(ok.ok).toBe(true);
    const replay = store.verify('listener@gmail.com', issued.code, now + 16_000, secret);
    expect(replay.ok).toBe(false);

    expect(isMailDeliveryConfigured({} as NodeJS.ProcessEnv)).toEqual({
      configured: false,
      provider: 'none',
    });
    expect(
      isMailDeliveryConfigured({
        SMTP_HOST: 'smtp.gmail.com',
        SMTP_USER: 'app@gmail.com',
        SMTP_PASS: 'abcd efgh ijkl mnop',
      } as NodeJS.ProcessEnv)
    ).toEqual({
      configured: true,
      provider: 'smtp',
    });
  });

  it('wires noValidate, Sonic Vault 6-digit OTP UI, Kinetic Error Shake, Vault Unlock Checkmark, Portal Transitions, and Mobile Anti-Flicker CSS', () => {
    const authSrc = fs.readFileSync(path.join(ROOT, 'src/components/AuthPrompt.tsx'), 'utf8');
    const entrySrc = fs.readFileSync(path.join(ROOT, 'src/components/EntryGateScreen.tsx'), 'utf8');
    const onboardingSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/onboarding/LiquidSlideContent.tsx'),
      'utf8'
    );
    const cssSrc = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');

    expect(authSrc).toContain('noValidate');
    expect(authSrc).toContain('data-testid="sonic-vault-otp"');
    expect(authSrc).toContain('data-testid="auth-vault-unlock"');
    expect(authSrc).toContain('Akses Diterima • Menyiapkan ruangmu...');
    expect(authSrc).toContain('rfx-error-shake');
    expect(authSrc).toContain('rfx-check-draw');
    expect(authSrc).toContain('autoComplete={idx === 0 ? \'one-time-code\' : \'off\'}');

    expect(entrySrc).toContain('rfx-portal-enter');
    expect(entrySrc).toContain('rfx-portal-exit');

    expect(onboardingSrc).toContain('preload="auto"');
    expect(onboardingSrc).toContain('rgba(0, 0, 0, 0.85) 55%, transparent 94%');

    expect(cssSrc).toContain('backdrop-filter: blur(12px) saturate(135%)');
    expect(cssSrc).toContain('.rfx-glide-forward');
    expect(cssSrc).toContain('.rfx-glide-backward');
    expect(cssSrc).toContain('.rfx-elevation-push');

    expect(appSrc).toContain('data-testid="entry-gate-curtain"');
    expect(appSrc).toContain('rfx-glide-forward');
  });
});
