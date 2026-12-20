import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  createR2PresignedReadUrl,
  createR2PresignedUploadUrl,
  getR2Config,
  isR2Configured,
  R2_SCOPE_POLICIES,
  sanitizeR2ObjectKey,
  validateR2UploadRequest,
} from '../services/r2Storage';

const VALID_R2_ENV: Record<string, string> = {
  R2_ACCOUNT_ID: 'abcdef1234567890abcdef1234567890',
  R2_ACCESS_KEY_ID: 'r2testaccesskey123456',
  R2_SECRET_ACCESS_KEY: 'r2testsecretkey9876543210abcdef',
  R2_BUCKET_NAME: 'refourx-media',
  R2_PUBLIC_BASE_URL: 'https://media.refourx.example/',
};

function readRepo(relPath: string): string {
  return readFileSync(resolve(process.cwd(), relPath), 'utf8');
}

describe('Fase 5 — Cloudflare R2 Optional Adapter, Rp0 Docs & Runtime Hardening', () => {
  describe('1. Optional Config & Safe Guest/Supabase Fallback', () => {
    it('returns null and R2_NOT_CONFIGURED cleanly when env vars are unset', () => {
      const emptyEnv: Record<string, string> = {
        R2_ACCOUNT_ID: '',
        R2_ACCESS_KEY_ID: '',
        R2_SECRET_ACCESS_KEY: '',
        R2_BUCKET_NAME: '',
        R2_PUBLIC_BASE_URL: '',
      };
      expect(getR2Config(emptyEnv)).toBeNull();
      expect(isR2Configured(emptyEnv)).toBe(false);

      const upload = createR2PresignedUploadUrl(
        {
          scope: 'avatar',
          userId: 'user_12345',
          fileName: 'profile.webp',
          contentType: 'image/webp',
          sizeBytes: 120_000,
        },
        emptyEnv
      );
      expect(upload.ok).toBe(false);
      if (!upload.ok) {
        expect(upload.code).toBe('R2_NOT_CONFIGURED');
      }
    });

    it('rejects non-HTTPS public base URLs while still allowing valid private R2 signing', () => {
      const cfg = getR2Config({
        ...VALID_R2_ENV,
        R2_PUBLIC_BASE_URL: 'http://insecure.example.com',
      });
      expect(cfg).not.toBeNull();
      expect(cfg?.publicBaseUrl).toBeNull();
    });
  });

  describe('2. Strict Security Validation (MIME Whitelist, Size Cap & Anti-Traversal)', () => {
    it('blocks dangerous MIME types (HTML, SVG, JS) and oversized payloads', () => {
      const svgAttempt = validateR2UploadRequest({
        scope: 'avatar',
        userId: 'user_999',
        fileName: 'xss.svg',
        contentType: 'image/svg+xml',
        sizeBytes: 4096,
      });
      expect(svgAttempt.ok).toBe(false);
      expect(svgAttempt.code).toBe('INVALID_MIME');

      const htmlAttempt = validateR2UploadRequest({
        scope: 'story-clip',
        userId: 'user_999',
        fileName: 'evil.html',
        contentType: 'text/html',
        sizeBytes: 1024,
      });
      expect(htmlAttempt.ok).toBe(false);
      expect(htmlAttempt.code).toBe('INVALID_MIME');

      const tooBigAvatar = validateR2UploadRequest({
        scope: 'avatar',
        userId: 'user_999',
        fileName: 'huge.png',
        contentType: 'image/png',
        sizeBytes: R2_SCOPE_POLICIES.avatar.maxBytes + 1,
      });
      expect(tooBigAvatar.ok).toBe(false);
      expect(tooBigAvatar.code).toBe('FILE_TOO_LARGE');

      const zeroSize = validateR2UploadRequest({
        scope: 'backup-klyx',
        userId: 'user_999',
        fileName: 'vault.klyx',
        contentType: 'application/octet-stream',
        sizeBytes: 0,
      });
      expect(zeroSize.ok).toBe(false);
      expect(zeroSize.code).toBe('INVALID_SIZE');
    });

    it('blocks path traversal, backslashes, encoded slashes, null bytes, and unknown roots', () => {
      expect(sanitizeR2ObjectKey('../etc/passwd')).toBeNull();
      expect(sanitizeR2ObjectKey('avatars/user_1/../../secret.klyx')).toBeNull();
      expect(sanitizeR2ObjectKey('avatars/user_1/%2e%2e/a.png')).toBeNull();
      expect(sanitizeR2ObjectKey('avatars\\user_1\\a.png')).toBeNull();
      expect(sanitizeR2ObjectKey('avatars/user_1/file\0.png')).toBeNull();
      expect(sanitizeR2ObjectKey('https://evil.com/avatars/user_1/a.png')).toBeNull();
      expect(sanitizeR2ObjectKey('private/user_1/file.bin')).toBeNull();

      expect(sanitizeR2ObjectKey('avatars/user_1/1700000000000-abcd1234.webp')).toBe(
        'avatars/user_1/1700000000000-abcd1234.webp'
      );
    });
  });

  describe('3. AWS SigV4 Presigned Upload & Read URL Generation', () => {
    it('creates valid SigV4 PUT upload URL and public CDN URL for avatars/stories', () => {
      const fixedNow = new Date('2026-12-20T08:00:00.000Z');
      const res = createR2PresignedUploadUrl(
        {
          scope: 'story-clip',
          userId: 'u_listener01',
          fileName: 'chorus-clip.mp4',
          contentType: 'video/mp4',
          sizeBytes: 3_500_000,
          expiresInSec: 300,
          now: fixedNow,
        },
        VALID_R2_ENV
      );

      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.data.method).toBe('PUT');
      expect(res.data.objectKey).toMatch(/^stories\/u_listener01\/\d+-[a-f0-9]+\.mp4$/);
      expect(res.data.uploadUrl).toContain(
        `https://${VALID_R2_ENV.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/refourx-media/`
      );
      expect(res.data.uploadUrl).toContain('X-Amz-Algorithm=AWS4-HMAC-SHA256');
      expect(res.data.uploadUrl).toContain('X-Amz-Date=20261220T080000Z');
      expect(res.data.uploadUrl).toContain('X-Amz-Expires=300');
      expect(res.data.uploadUrl).toMatch(/X-Amz-Signature=[a-f0-9]{64}$/);
      expect(res.data.publicUrl).toBe(`https://media.refourx.example/${res.data.objectKey}`);
      expect(res.data.requiredHeaders['Content-Type']).toBe('video/mp4');
    });

    it('keeps encrypted .klyx backups strictly private even if preferPublicUrl is true', () => {
      const readRes = createR2PresignedReadUrl(
        {
          objectKey: 'backups/u_listener01/1700000000000-deadbeef.klyx',
          preferPublicUrl: true,
          expiresInSec: 600,
        },
        VALID_R2_ENV
      );
      expect(readRes.ok).toBe(true);
      if (!readRes.ok) return;
      expect(readRes.data.isPublicUrl).toBe(false);
      expect(readRes.data.readUrl).toContain('X-Amz-Signature=');
      expect(readRes.data.readUrl).not.toContain('media.refourx.example');
    });
  });

  describe('4. .env.example, Rp0 Docs & Heavy Modal Runtime Hardening', () => {
    it('registers all 5 optional R2 env vars empty by default and provides FREE_STACK_UPGRADE.md', () => {
      const envExample = readRepo('.env.example');
      for (const key of [
        'R2_ACCOUNT_ID=',
        'R2_ACCESS_KEY_ID=',
        'R2_SECRET_ACCESS_KEY=',
        'R2_BUCKET_NAME=',
        'R2_PUBLIC_BASE_URL=',
      ]) {
        expect(envExample).toContain(key);
      }

      const docs = readRepo('docs/FREE_STACK_UPGRADE.md');
      expect(docs).toContain('Cloudflare R2');
      expect(docs).toContain('Resend');
      expect(docs).toContain('smtp.resend.com');
      expect(docs).toContain('3.000 email/bulan');
      expect(docs).toContain('10 GB');
    });

    it('protects heavy modals with ErrorBoundary, strict resource cleanup & 360px overflow guards', () => {
      const appSrc = readRepo('src/App.tsx');
      const registrySrc = readRepo('src/components/AppModalRegistry.tsx');
      const studioSrc = readRepo('src/components/KlyxStudioModal.tsx');
      const camSrc = readRepo('src/components/KlyxCamModal.tsx');
      const eqSrc = readRepo('src/components/EqualizerModal.tsx');
      const orbSrc = readRepo('src/features/v10/voiceBot/VoiceOrbOverlay.tsx');

      expect(appSrc).toContain('featureName="Asisten AI Leo"');
      expect(registrySrc).toContain('featureName="Mode Berkendara"');
      expect(registrySrc).toContain('featureName="Equalizer Pro"');
      expect(registrySrc).toContain('featureName={BRAND.features.studio}');
      expect(registrySrc).toContain('featureName={BRAND.features.cam}');

      expect(studioSrc).toContain('exportRafIdRef');
      expect(studioSrc).toContain('exportResetTimerRef');
      expect(studioSrc).toContain('overflow-x-hidden');

      expect(camSrc).toContain('transientTimersRef');
      expect(camSrc).toContain('vuSourceNode?.disconnect()');
      expect(camSrc).toContain('overflow-x-hidden');

      expect(eqSrc).toContain('btNoticeTimerRef');
      expect(eqSrc).toContain('overflow-x-hidden');

      expect(orbSrc).toContain('max-w-[100vw]');
      expect(orbSrc).toContain('overflow-x-hidden');
    });
  });
});
