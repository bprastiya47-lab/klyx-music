import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import nodemailer from 'nodemailer';
import { z } from 'zod';
import { createRateLimitStore, getTrustedClientIp } from '../limits.js';
import type { ServerRouteContext } from './shared.js';

const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const OTP_RESEND_COOLDOWN_MS = 45 * 1000; // 45s per email
const OTP_MAX_VERIFY_ATTEMPTS = 5;
const OTP_MAX_STORE_ENTRIES = 2000;

const requestOtpSchema = z.object({
  email: z
    .string()
    .trim()
    .min(5, 'Masukkan alamat email yang valid.')
    .max(254, 'Alamat email terlalu panjang.')
    .email('Format alamat email tidak valid.'),
});

const verifyOtpSchema = z.object({
  email: z
    .string()
    .trim()
    .min(5, 'Masukkan alamat email yang valid.')
    .max(254, 'Alamat email terlalu panjang.')
    .email('Format alamat email tidak valid.'),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Kode OTP wajib terdiri dari tepat 6 digit angka.'),
});

// Ephemeral fallback signing secret if AUTH_OTP_SECRET is unset (never hardcoded, never logged)
const EPHEMERAL_OTP_SECRET = crypto.randomBytes(32).toString('hex');

function getOtpSigningSecret(): string {
  const configured = process.env.AUTH_OTP_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_OTP_SECRET;
}

export interface StoredOtpChallenge {
  email: string;
  salt: string;
  codeHashHex: string;
  createdAtMs: number;
  expiresAtMs: number;
  attempts: number;
}

export function hashOtpCode(email: string, code: string, salt: string, secret?: string): string {
  const key = secret || getOtpSigningSecret();
  return crypto
    .createHmac('sha256', key)
    .update(`${email.trim().toLowerCase()}:${code.trim()}:${salt}`)
    .digest('hex');
}

export function verifyOtpCodeHash(
  email: string,
  code: string,
  salt: string,
  expectedHashHex: string,
  secret?: string
): boolean {
  const candidateHex = hashOtpCode(email, code, salt, secret);
  try {
    const a = Buffer.from(candidateHex, 'hex');
    const b = Buffer.from(expectedHashHex, 'hex');
    if (a.length !== b.length || a.length === 0) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function isMailDeliveryConfigured(env: NodeJS.ProcessEnv = process.env): {
  configured: boolean;
  provider: 'smtp' | 'resend' | 'none';
} {
  const hasSmtp = Boolean(
    env.SMTP_HOST?.trim() && env.SMTP_USER?.trim() && env.SMTP_PASS?.trim()
  );
  if (hasSmtp) return { configured: true, provider: 'smtp' };
  const hasResend = Boolean(env.RESEND_API_KEY?.trim());
  if (hasResend) return { configured: true, provider: 'resend' };
  return { configured: false, provider: 'none' };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildOtpEmailHtml(code: string): string {
  const safeCode = escapeHtml(code);
  const digits = safeCode
    .split('')
    .map(
      (d) =>
        `<span style="display:inline-block;width:40px;height:48px;line-height:48px;margin:0 4px;border-radius:12px;background:#12161E;border:1px solid rgba(255,255,255,0.12);color:#F5F7FA;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:22px;font-weight:700;text-align:center;">${d}</span>`
    )
    .join('');

  return `<!doctype html>
<html lang="id">
  <body style="margin:0;padding:32px 16px;background:#050608;color:#F5F7FA;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <div style="max-width:460px;margin:0 auto;background:#0C0E12;border:1px solid rgba(255,255,255,0.09);border-radius:24px;padding:32px 28px;">
      <p style="margin:0 0 8px;font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:#8E99A8;">REFOURX SECURITY VAULT</p>
      <h1 style="margin:0 0 12px;font-size:22px;font-weight:700;letter-spacing:-0.02em;color:#F5F7FA;">Kode Verifikasi Masuk</h1>
      <p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#9EA7B4;">
        Masukkan 6 digit kode berikut untuk membuka ruang ReFourX kamu. Kode ini berlaku selama 5 menit dan hanya dapat digunakan satu kali.
      </p>
      <div style="text-align:center;margin:24px 0;">${digits}</div>
      <p style="margin:24px 0 0;font-size:12px;line-height:1.5;color:#6E7785;">
        Jika kamu tidak meminta kode ini, abaikan email ini. Jangan pernah membagikan kode verifikasi kepada siapa pun.
      </p>
    </div>
  </body>
</html>`;
}

async function sendOtpViaConfiguredProvider(
  toEmail: string,
  code: string
): Promise<{ sent: boolean; provider: 'smtp' | 'resend' | 'none'; error?: string }> {
  const status = isMailDeliveryConfigured(process.env);
  if (!status.configured) {
    return {
      sent: false,
      provider: 'none',
      error:
        'Layanan email OTP server belum dikonfigurasi. Atur SMTP_HOST/SMTP_USER/SMTP_PASS (Gmail App Password) atau RESEND_API_KEY di environment server.',
    };
  }

  const fromAddress =
    process.env.SMTP_FROM?.trim() ||
    process.env.SMTP_USER?.trim() ||
    'ReFourX Security <no-reply@refourx.app>';
  const subject = `${code} adalah kode verifikasi ReFourX kamu`;
  const textBody = `Kode verifikasi ReFourX kamu: ${code}\n\nBerlaku selama 5 menit. Jangan bagikan kode ini kepada siapa pun.`;
  const htmlBody = buildOtpEmailHtml(code);

  if (status.provider === 'smtp') {
    const port = Number(process.env.SMTP_PORT || 465);
    const secure = Number.isFinite(port) ? port === 465 : true;
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST!.trim(),
      port: Number.isFinite(port) ? port : 465,
      secure,
      auth: {
        user: process.env.SMTP_USER!.trim(),
        pass: process.env.SMTP_PASS!.trim(),
      },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 12_000,
    });
    await transporter.sendMail({
      from: fromAddress,
      to: toEmail,
      subject,
      text: textBody,
      html: htmlBody,
    });
    return { sent: true, provider: 'smtp' };
  }

  // Fixed Resend HTTPS endpoint (zero dynamic SSRF)
  const resendRes = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      from: fromAddress,
      to: [toEmail],
      subject,
      text: textBody,
      html: htmlBody,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!resendRes.ok) {
    const detail = await resendRes.text().catch(() => '');
    throw new Error(detail.slice(0, 140) || `Resend HTTP ${resendRes.status}`);
  }
  return { sent: true, provider: 'resend' };
}

function createSignedOtpSession(email: string): {
  access_token: string;
  expires_in: number;
  expires_at: number;
  user: {
    id: string;
    email: string;
    app_metadata: { provider: string; providers: string[] };
    user_metadata: { full_name: string; preferred_username: string };
  };
} {
  const nowSec = Math.floor(Date.now() / 1000);
  const expiresIn = 7 * 24 * 3600; // 7 days
  const expiresAt = nowSec + expiresIn;
  const userIdHash = crypto
    .createHmac('sha256', getOtpSigningSecret())
    .update(`refourx-user:${email}`)
    .digest('hex')
    .slice(0, 32);
  const userId = `${userIdHash.slice(0, 8)}-${userIdHash.slice(8, 12)}-4${userIdHash.slice(13, 16)}-a${userIdHash.slice(17, 20)}-${userIdHash.slice(20, 32)}`;
  const headerB64 = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payloadB64 = Buffer.from(
    JSON.stringify({
      sub: userId,
      email,
      iat: nowSec,
      exp: expiresAt,
      iss: 'refourx-otp',
    })
  ).toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', getOtpSigningSecret())
    .update(`${headerB64}.${payloadB64}`)
    .digest('base64url');

  const localPart = email.split('@')[0] || 'pendengar';
  const username = localPart.toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 20) || 'pendengar';
  const displayName = localPart
    .replace(/[._-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .slice(0, 48);

  return {
    access_token: `${headerB64}.${payloadB64}.${sigB64}`,
    expires_in: expiresIn,
    expires_at: expiresAt,
    user: {
      id: userId,
      email,
      app_metadata: {
        provider: 'email',
        providers: ['email'],
      },
      user_metadata: {
        full_name: displayName || 'Pendengar ReFourX',
        preferred_username: username,
      },
    },
  };
}

export function createOtpStore() {
  const map = new Map<string, StoredOtpChallenge>();

  const prune = (nowMs: number) => {
    for (const [k, rec] of map.entries()) {
      if (rec.expiresAtMs <= nowMs) map.delete(k);
    }
    if (map.size > OTP_MAX_STORE_ENTRIES) {
      const oldestKey = map.keys().next().value;
      if (oldestKey) map.delete(oldestKey);
    }
  };

  return {
    issue(email: string, nowMs = Date.now(), secret?: string) {
      const norm = email.trim().toLowerCase();
      prune(nowMs);
      const existing = map.get(norm);
      if (existing && nowMs - existing.createdAtMs < OTP_RESEND_COOLDOWN_MS) {
        const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - (nowMs - existing.createdAtMs)) / 1000);
        return { ok: false as const, retryAfterSec: waitSec };
      }
      const code = String(crypto.randomInt(100_000, 1_000_000));
      const salt = crypto.randomBytes(16).toString('hex');
      const challenge: StoredOtpChallenge = {
        email: norm,
        salt,
        codeHashHex: hashOtpCode(norm, code, salt, secret),
        createdAtMs: nowMs,
        expiresAtMs: nowMs + OTP_TTL_MS,
        attempts: 0,
      };
      map.set(norm, challenge);
      return { ok: true as const, code, expiresInSec: Math.round(OTP_TTL_MS / 1000) };
    },

    verify(email: string, code: string, nowMs = Date.now(), secret?: string) {
      const norm = email.trim().toLowerCase();
      prune(nowMs);
      const challenge = map.get(norm);
      if (!challenge || challenge.expiresAtMs <= nowMs) {
        map.delete(norm);
        return { ok: false as const, reason: 'EXPIRED_OR_MISSING' as const };
      }
      if (challenge.attempts >= OTP_MAX_VERIFY_ATTEMPTS) {
        map.delete(norm);
        return { ok: false as const, reason: 'TOO_MANY_ATTEMPTS' as const };
      }
      challenge.attempts += 1;
      const matches = verifyOtpCodeHash(norm, code, challenge.salt, challenge.codeHashHex, secret);
      if (!matches) {
        if (challenge.attempts >= OTP_MAX_VERIFY_ATTEMPTS) {
          map.delete(norm);
        }
        return {
          ok: false as const,
          reason: 'INVALID_CODE' as const,
          remainingAttempts: Math.max(0, OTP_MAX_VERIFY_ATTEMPTS - challenge.attempts),
        };
      }
      // Single-use: burn immediately on success
      map.delete(norm);
      return { ok: true as const, email: norm };
    },

    delete(email: string) {
      map.delete(email.trim().toLowerCase());
    },
  };
}

export function registerAuthRoutes(app: Express, _ctx: ServerRouteContext): void {
  const otpRl = createRateLimitStore();
  const otpStore = createOtpStore();

  app.post('/api/auth/otp/request', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const ip = getTrustedClientIp(req);

    const ipLimit = await otpRl.consume(`otp_req_ip:${ip}`, 10, 15 * 60_000);
    if (!ipLimit.allowed) {
      res.status(429).json({
        ok: false,
        code: 'OTP_RATE_LIMITED',
        error: 'Terlalu banyak permintaan kode OTP dari jaringan ini. Coba beberapa menit lagi.',
      });
      return;
    }

    const parsed = requestOtpSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_EMAIL',
        error: parsed.error.issues[0]?.message || 'Masukkan alamat email yang valid.',
      });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const mailCfg = isMailDeliveryConfigured(process.env);
    if (!mailCfg.configured) {
      res.status(503).json({
        ok: false,
        code: 'OTP_MAIL_NOT_CONFIGURED',
        error:
          'Layanan pengiriman email OTP belum dikonfigurasi di server. Atur SMTP_HOST, SMTP_USER, SMTP_PASS (Gmail App Password) atau RESEND_API_KEY, atau aktifkan Supabase Auth.',
      });
      return;
    }

    const emailLimit = await otpRl.consume(`otp_req_email:${email}`, 4, 15 * 60_000);
    if (!emailLimit.allowed) {
      res.status(429).json({
        ok: false,
        code: 'OTP_EMAIL_RATE_LIMITED',
        error: 'Batas pengiriman kode untuk email ini tercapai. Tunggu beberapa menit sebelum mencoba lagi.',
      });
      return;
    }

    const issued = otpStore.issue(email);
    if (!issued.ok) {
      res.status(429).json({
        ok: false,
        code: 'OTP_COOLDOWN',
        retryAfterSec: issued.retryAfterSec,
        error: `Tunggu ${issued.retryAfterSec} detik sebelum meminta kode baru.`,
      });
      return;
    }

    try {
      const delivery = await sendOtpViaConfiguredProvider(email, issued.code);
      if (!delivery.sent) {
        otpStore.delete(email);
        res.status(503).json({
          ok: false,
          code: 'OTP_DELIVERY_UNAVAILABLE',
          error: delivery.error || 'Pengiriman kode OTP belum tersedia.',
        });
        return;
      }

      res.status(200).json({
        ok: true,
        expiresInSec: issued.expiresInSec,
        cooldownSec: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
      });
    } catch {
      otpStore.delete(email);
      res.status(502).json({
        ok: false,
        code: 'OTP_DELIVERY_FAILED',
        error: 'Gagal mengirim email verifikasi. Periksa konfigurasi SMTP Gmail / Resend di server.',
      });
    }
  });

  app.post('/api/auth/otp/verify', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const ip = getTrustedClientIp(req);

    const ipLimit = await otpRl.consume(`otp_ver_ip:${ip}`, 15, 15 * 60_000);
    if (!ipLimit.allowed) {
      res.status(429).json({
        ok: false,
        code: 'OTP_VERIFY_RATE_LIMITED',
        error: 'Terlalu banyak percobaan verifikasi. Tunggu beberapa menit lalu coba lagi.',
      });
      return;
    }

    const parsed = verifyOtpSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_OTP_PAYLOAD',
        error: parsed.error.issues[0]?.message || 'Email atau kode 6 digit tidak valid.',
      });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const result = otpStore.verify(email, parsed.data.code);
    if (!result.ok) {
      const message =
        result.reason === 'TOO_MANY_ATTEMPTS'
          ? 'Terlalu banyak percobaan salah. Minta kode 6 digit baru.'
          : result.reason === 'EXPIRED_OR_MISSING'
            ? 'Kode OTP sudah kedaluwarsa atau belum diminta. Kirim ulang kode baru.'
            : 'Kode OTP 6 digit belum cocok. Periksa inbox Gmail atau folder Spam kamu.';
      res.status(401).json({
        ok: false,
        code: result.reason,
        error: message,
      });
      return;
    }

    const session = createSignedOtpSession(result.email);
    res.status(200).json({
      ok: true,
      session,
    });
  });
}
