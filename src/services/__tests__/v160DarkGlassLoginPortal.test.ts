import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ENTRY_BG_VIDEO_LOCAL,
  resolveEntryBackgroundVideoSources,
} from '../auth/entryGate';

const ROOT = path.resolve(__dirname, '../../..');
const UNICODE_EMOJI_RE = /\p{Extended_Pictographic}/u;

describe('ReFourX Dark-Glass Editorial Login Portal (Pintu Login)', () => {
  it('resolves /assets/onboarding/login-bg.mp4 as default ambient video and ships the asset on disk', () => {
    expect(DEFAULT_ENTRY_BG_VIDEO_LOCAL).toBe('/assets/onboarding/login-bg.mp4');
    const sources = resolveEntryBackgroundVideoSources();
    expect(sources[0]).toBe('/assets/onboarding/login-bg.mp4');

    const videoPath = path.join(ROOT, 'public/assets/onboarding/login-bg.mp4');
    expect(fs.existsSync(videoPath)).toBe(true);
    expect(fs.statSync(videoPath).size).toBeGreaterThan(100_000);
  });

  it('implements floating smoked-glass monolith, ambient mesh fallback, compact Preset Cepat accordion, and zero emoji', () => {
    const entrySrc = fs.readFileSync(
      path.join(ROOT, 'src/components/EntryGateScreen.tsx'),
      'utf8'
    );

    expect(UNICODE_EMOJI_RE.test(entrySrc)).toBe(false);
    expect(entrySrc).not.toContain('window.alert');
    expect(entrySrc).not.toContain('Musik tanpa batas. Bebas iklan.');

    // Ambient video + fallback mesh + radial vignette + noise
    expect(entrySrc).toContain('rfx-login-mesh');
    expect(entrySrc).toContain('rgba(5, 6, 8, 0.52)');
    expect(entrySrc).toContain('rgba(5, 6, 8, 0.86)');
    expect(entrySrc).toContain('opacity-[0.03]');

    // Floating smoked-glass monolith + desktop spotlight border
    expect(entrySrc).toContain('max-w-[420px]');
    expect(entrySrc).toContain('rounded-[28px]');
    expect(entrySrc).toContain('bg-[rgba(12,14,18,0.72)]');
    expect(entrySrc).toContain('backdrop-blur-2xl');
    expect(entrySrc).toContain('rfx-login-spotlight-border');
    expect(entrySrc).toContain('--spot-x');

    // Editorial corner chrome & copy
    expect(entrySrc).toContain('Lihat Panduan');
    expect(entrySrc).toContain('Web • Desktop • Mobile');
    expect(entrySrc).toContain('Masuk ke ruang ReFourX.');
    expect(entrySrc).toContain('Sinkronkan musik, studio 3D, dan Leo AI di semua perangkat.');
    expect(entrySrc).toContain('Lanjut sebagai Tamu (Guest)');

    // Compact 1-line Preset Cepat accordion preserving ONBOARDING_PRESETS
    expect(entrySrc).toContain('ONBOARDING_PRESETS');
    expect(entrySrc).toContain('applyOnboardingPreset');
    expect(entrySrc).toContain('getSavedOnboardingPreset');
    expect(entrySrc).toContain('Preset Cepat:');
    expect(entrySrc).toContain('data-testid="login-preset-toggle"');

    // Staggered spring entrance & smooth exit transition
    expect(entrySrc).toContain('rfx-login-card-enter');
    expect(entrySrc).toContain('rfx-login-stagger');
    expect(entrySrc).toContain('rfx-login-card-exit');
  });

  it('upgrades AuthPrompt front_door with Google, Discord, Email & Password hierarchy, loading spinners, and inline error retry', () => {
    const authSrc = fs.readFileSync(path.join(ROOT, 'src/components/AuthPrompt.tsx'), 'utf8');

    expect(UNICODE_EMOJI_RE.test(authSrc)).toBe(false);
    expect(authSrc).not.toContain('window.alert');

    // Clean 3-button auth hierarchy & loading states
    expect(authSrc).toContain('Continue with Google');
    expect(authSrc).toContain('Menghubungkan ke Google...');
    expect(authSrc).toContain('rfx-discord-cta');
    expect(authSrc).toContain('Masuk dengan Discord');
    expect(authSrc).toContain('Menghubungkan ke Discord...');
    expect(authSrc).toContain('Sign in with Email &amp; Password');
    expect(authSrc).toContain("handleOAuth('discord')");
    expect(authSrc).toContain("handleOAuth('google')");
    expect(authSrc).toContain('startOAuthLogin');

    // Inline error banner with retry
    expect(authSrc).toContain('bg-[rgba(255,77,79,0.12)]');
    expect(authSrc).toContain('border-[#FF4D4F]/30');
    expect(authSrc).toContain('Coba Lagi');
    expect(authSrc).toContain('data-testid="auth-inline-error"');
  });

  it('wires OAuth callback error banner, onboarding replay button, and entrance epoch in App.tsx', () => {
    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
    expect(appSrc).toContain('oauthError={oauthCallbackError}');
    expect(appSrc).toContain('onOpenOnboarding={handleReplayOnboarding}');
    expect(appSrc).toContain('entranceEpoch={loginEntranceEpoch}');
    expect(appSrc).toContain('setOauthCallbackError(');
    expect(appSrc).toContain('setLoginEntranceEpoch((n) => n + 1)');
  });
});
