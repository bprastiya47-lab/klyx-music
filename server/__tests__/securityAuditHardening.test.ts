import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateBearerJwt } from '../limits';

const ROOT = path.resolve(__dirname, '../..');

function makeJwt(header: Record<string, unknown>, payload: Record<string, unknown>, secret?: string): string {
  const h = Buffer.from(JSON.stringify(header)).toString('base64url');
  const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = secret
    ? crypto.createHmac('sha256', secret).update(`${h}.${p}`).digest('base64url')
    : 'unsigned_placeholder_signature';
  return `${h}.${p}.${sig}`;
}

describe('Security Audit Hardening Regressions (Findings #1–#5)', () => {
  it('1. validateBearerJwt fails closed when secret is missing and rejects unsupported JWT algorithms', () => {
    const nowSec = 1_800_000_000;
    const secret = 'test-super-secret-signing-key-32bytes';
    const validPayload = { sub: 'user-victim-01', exp: nowSec + 3600 };

    // Must fail closed when secret is unset
    const prevEnv = process.env.SUPABASE_JWT_SECRET;
    try {
      delete process.env.SUPABASE_JWT_SECRET;
      const unsignedToken = makeJwt({ alg: 'HS256', typ: 'JWT' }, validPayload);
      const resNoSecret = validateBearerJwt(`Bearer ${unsignedToken}`, { nowSec });
      expect(resNoSecret.valid).toBe(false);
      expect(resNoSecret.reason).toBe('JWT_SECRET_NOT_CONFIGURED');
    } finally {
      if (prevEnv !== undefined) process.env.SUPABASE_JWT_SECRET = prevEnv;
    }

    // Must reject algorithm confusion (RS256 / HS512) even when secret is configured
    const rs256Token = makeJwt({ alg: 'RS256', typ: 'JWT' }, validPayload);
    const resRs256 = validateBearerJwt(`Bearer ${rs256Token}`, { secret, nowSec });
    expect(resRs256.valid).toBe(false);
    expect(resRs256.reason).toBe('UNSUPPORTED_JWT_ALG');

    const hs512Token = makeJwt({ alg: 'HS512', typ: 'JWT' }, validPayload);
    const resHs512 = validateBearerJwt(`Bearer ${hs512Token}`, { secret, nowSec });
    expect(resHs512.valid).toBe(false);
    expect(resHs512.reason).toBe('UNSUPPORTED_JWT_ALG');

    // Must accept strictly signed HS256 JWT with valid secret
    const signedValid = makeJwt({ alg: 'HS256', typ: 'JWT' }, validPayload, secret);
    const resOk = validateBearerJwt(`Bearer ${signedValid}`, { secret, nowSec });
    expect(resOk.valid).toBe(true);
    expect(resOk.userId).toBe('user-victim-01');
  });

  it('2. Supabase migration 004 is self-contained, enforces strict two-party DM membership, qualified thread_id, and real immutable message columns', () => {
    const sql = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/004_refourx_rls_security_fix.sql'),
      'utf8'
    );
    expect(sql).toContain('create table if not exists public.user_blocks');
    expect(sql).toContain('create or replace function public.is_blocked_between(a uuid, b uuid)');
    expect(sql).toContain('dm_members_insert_strict_two_party');
    expect(sql).toContain('create or replace function public.create_direct_thread(peer_id uuid)');
    expect(sql).toContain('where m.thread_id = dm_messages.thread_id');
    expect(sql).toContain('trg_dm_messages_immutable_fields');
    expect(sql).toContain('Only the original sender may edit DM message content');
    expect(sql).toContain('new.e2ee_ciphertext is distinct from old.e2ee_ciphertext');
    expect(sql).toContain('new.attachment is distinct from old.attachment');
    expect(sql).not.toContain('attachment_json');

    const sql003 = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/003_refourx_hardening.sql'),
      'utf8'
    );
    expect(sql003).toContain("and column_name = 'room_code'");
    expect(sql003).not.toContain('create policy "dm_members_insert_self_or_peer"');
    expect(sql003).toContain('create policy "dm_members_insert_strict_two_party"');
  });

  it('3. SettingsModal has zero hardcoded backup passphrase and requires user-chosen passphrase', () => {
    const settingsSrc = fs.readFileSync(path.join(ROOT, 'src/components/SettingsModal.tsx'), 'utf8');
    expect(settingsSrc).not.toContain('takt-local-backup-pass');
    expect(settingsSrc).toContain('cleanPass.length < 10');
    expect(settingsSrc).toContain('rfx-backup-passphrase');
  });

  it('4. /api/resolve-full-stream caches only unsigned metadata and signs proxy URLs fresh per caller', () => {
    const streamSrc = fs.readFileSync(path.join(ROOT, 'server/routes/streamRoutes.ts'), 'utf8');
    expect(streamSrc).toContain('fullstream_v4_unsigned:');
    expect(streamSrc).toContain('setCache(cacheKey, unsignedEntry');
  });

  it('5. Electron desktop CSP has no bare wss: wildcard, gates /api/storage, and TokenVault covers discord', () => {
    const desktopSrc = fs.readFileSync(path.join(ROOT, 'server/desktop.ts'), 'utf8');
    expect(desktopSrc).not.toMatch(/connect-src[^"]+?\bwss:(?!\/\/)/);
    expect(desktopSrc).toContain("app.use('/api/storage', requireDesktopToken)");

    const ipcSrc = fs.readFileSync(path.join(ROOT, 'electron/modules/ipcHandlers.cjs'), 'utf8');
    expect(ipcSrc).toContain("'discord'");

    const vaultSrc = fs.readFileSync(path.join(ROOT, 'src/services/auth/tokenVault.ts'), 'utf8');
    expect(vaultSrc).toMatch(/ALL_PROVIDERS[\s\S]*?'discord'/);
  });
});
