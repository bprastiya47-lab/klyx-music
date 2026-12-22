import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  isSafeAudioUrl,
  isValidVideoId,
  normalizeStreamQuality,
  type StreamQuality,
} from '../src/lib/proxySecurity.js';
import { buildSignedProxyPath } from './proxyToken.js';

export interface YtdlpResolveResult {
  url: string;
  signedProxyUrl: string | null;
  source: 'yt-dlp';
  quality: StreamQuality;
}

export const YTDLP_TIMEOUT_MS = 10_000;
export const YTDLP_ZOMBIE_KILL_MS = 15_000;
export const YTDLP_MAX_CONCURRENT = 2;
export const YTDLP_MAX_QUEUE = 8;

const CACHE_TTL_MS = 25 * 60 * 1000;
const MAX_STDOUT_BYTES = 512 * 1024;

const cache = new Map<string, { url: string; expiresAt: number }>();
let verifiedBinaryCache: { path: string; mtimeMs: number; size: number; valid: boolean } | null = null;
let activeCount = 0;
const waitQueue: Array<() => void> = [];
const activeChildren = new Set<ChildProcess>();

export function getYtdlpQueueStats(): {
  active: number;
  queued: number;
  maxConcurrent: number;
  zombieKillMs: number;
} {
  return {
    active: activeCount,
    queued: waitQueue.length,
    maxConcurrent: YTDLP_MAX_CONCURRENT,
    zombieKillMs: YTDLP_ZOMBIE_KILL_MS,
  };
}

function acquireSlot(): Promise<void> {
  if (activeCount < YTDLP_MAX_CONCURRENT) {
    activeCount += 1;
    return Promise.resolve();
  }
  if (waitQueue.length >= YTDLP_MAX_QUEUE) {
    return Promise.reject(new Error('YTDLP_QUEUE_FULL'));
  }
  return new Promise<void>((resolve) => {
    waitQueue.push(() => {
      activeCount += 1;
      resolve();
    });
  });
}

function releaseSlot(): void {
  activeCount = Math.max(0, activeCount - 1);
  const next = waitQueue.shift();
  if (next) next();
}

/**
 * Terminates a child process gracefully first, then escalates to SIGKILL to eliminate zombies.
 */
export function terminateChildProcessSafely(child: ChildProcess): void {
  if (child.killed || child.exitCode !== null) return;
  try {
    child.kill('SIGTERM');
  } catch {
    // Ignore if already exited
  }
  setTimeout(() => {
    if (child.exitCode === null) {
      try {
        child.kill('SIGKILL');
      } catch {
        // Ignore if already exited
      }
    }
  }, 1500).unref();
}

/**
 * Locates ONLY the packaged yt-dlp binary inside Electron's resourcesPath.
 * NEVER searches process.cwd() or system PATH (prevents binary planting on Windows).
 */
export function findYtdlpBinary(): string | null {
  const binName = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
  const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath || '';
  if (!resourcesPath) return null;

  const candidates = [
    path.join(resourcesPath, 'app.asar.unpacked', 'resources', 'bin', binName),
    path.join(resourcesPath, 'bin', binName),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function loadPinnedYtdlpSha256(): string | null {
  const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath || '';
  const candidates = [
    resourcesPath ? path.join(resourcesPath, 'app.asar.unpacked', 'build', 'ytdlp.sha256') : '',
    resourcesPath ? path.join(resourcesPath, 'ytdlp.sha256') : '',
    path.resolve(process.cwd(), 'build', 'ytdlp.sha256'),
  ].filter(Boolean);

  for (const file of candidates) {
    if (fs.existsSync(file)) {
      const content = fs.readFileSync(file, 'utf8').trim();
      const match = content.match(/^([a-f0-9]{64})\b/im);
      if (match) return match[1].toLowerCase();
    }
  }
  return null;
}

export function verifyBinarySha256(binPath: string, expectedSha256: string): boolean {
  try {
    const stat = fs.statSync(binPath);
    if (
      verifiedBinaryCache &&
      verifiedBinaryCache.path === binPath &&
      verifiedBinaryCache.mtimeMs === stat.mtimeMs &&
      verifiedBinaryCache.size === stat.size
    ) {
      return verifiedBinaryCache.valid;
    }
    const buf = fs.readFileSync(binPath);
    const actual = crypto.createHash('sha256').update(buf).digest('hex').toLowerCase();
    const valid = actual === expectedSha256.toLowerCase();
    verifiedBinaryCache = { path: binPath, mtimeMs: stat.mtimeMs, size: stat.size, valid };
    return valid;
  } catch {
    return false;
  }
}

function formatSelectorForQuality(quality: StreamQuality): string {
  if (quality === 'low') {
    return 'bestaudio[abr<=64]/worstaudio/bestaudio';
  }
  if (quality === 'high') {
    return 'bestaudio[ext=m4a]/bestaudio/best';
  }
  return 'bestaudio[abr<=160][ext=m4a]/bestaudio[abr<=160]/bestaudio';
}

function minimalSafeEnv(): NodeJS.ProcessEnv {
  if (process.platform === 'win32') {
    return {
      SystemRoot: process.env.SystemRoot || 'C:\\Windows',
      TEMP: process.env.TEMP || process.env.TMP || '',
      TMP: process.env.TMP || process.env.TEMP || '',
      LANG: 'C.UTF-8',
    };
  }
  return {
    TMPDIR: process.env.TMPDIR || '/tmp',
    TEMP: process.env.TEMP || process.env.TMPDIR || '/tmp',
    TMP: process.env.TMP || process.env.TMPDIR || '/tmp',
    HOME: process.env.HOME || '/tmp',
    LANG: 'C.UTF-8',
  };
}

function runSpawnWithZombieGuard(bin: string, args: string[]): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const child = spawn(bin, args, {
      shell: false,
      env: minimalSafeEnv(),
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    activeChildren.add(child);

    let stdout = '';
    let settled = false;

    const cleanup = () => {
      clearTimeout(softTimer);
      clearTimeout(zombieTimer);
      activeChildren.delete(child);
    };

    const fail = (reason: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      terminateChildProcessSafely(child);
      reject(new Error(reason));
    };

    const softTimer = setTimeout(() => {
      fail('EXTRACTOR_BROKEN: yt-dlp timeout');
    }, YTDLP_TIMEOUT_MS);

    // Hard 15-second zombie killer (SIGKILL) guaranteeing zero orphan/hung processes
    const zombieTimer = setTimeout(() => {
      if (child.exitCode === null) {
        try {
          child.kill('SIGKILL');
        } catch {
          // Ignore
        }
      }
      fail('EXTRACTOR_BROKEN: yt-dlp zombie killed after 15s');
    }, YTDLP_ZOMBIE_KILL_MS);
    zombieTimer.unref();

    child.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
      if (Buffer.byteLength(stdout, 'utf8') > MAX_STDOUT_BYTES) {
        fail('EXTRACTOR_BROKEN: yt-dlp output exceeded limit');
      }
    });

    child.on('error', () => {
      fail('EXTRACTOR_BROKEN: yt-dlp spawn failed');
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (code !== 0) {
        reject(new Error('EXTRACTOR_BROKEN: yt-dlp execution failed'));
        return;
      }
      resolve(stdout);
    });
  });
}

export async function resolveWithYtdlp(
  videoId: string,
  rawQuality?: string
): Promise<YtdlpResolveResult> {
  if (!isValidVideoId(videoId)) {
    throw new Error('INVALID_VIDEO_ID');
  }
  const quality = normalizeStreamQuality(rawQuality);
  const key = `${videoId}:${quality}`;
  const hit = cache.get(key);
  if (hit && hit.expiresAt > Date.now()) {
    return {
      url: hit.url,
      signedProxyUrl: buildSignedProxyPath(hit.url, { videoId, kind: 'audio', ttlSec: 3600 }),
      source: 'yt-dlp',
      quality,
    };
  }

  const bin = findYtdlpBinary();
  if (!bin) {
    throw new Error('EXTRACTOR_BROKEN: packaged yt-dlp binary not found');
  }

  const pinnedHash = loadPinnedYtdlpSha256();
  if (!pinnedHash || !verifyBinarySha256(bin, pinnedHash)) {
    throw new Error('EXTRACTOR_BROKEN: yt-dlp checksum verification failed');
  }

  await acquireSlot();
  try {
    const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const args = [
      '--ignore-config',
      '-f',
      formatSelectorForQuality(quality),
      '-g',
      '--no-playlist',
      '--no-warnings',
      watchUrl,
    ];

    const stdout = await runSpawnWithZombieGuard(bin, args);

    const firstUrl = stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => /^https:\/\//i.test(line));

    if (!firstUrl || !isSafeAudioUrl(firstUrl)) {
      throw new Error('EXTRACTOR_BROKEN: yt-dlp returned disallowed or empty URL');
    }

    cache.set(key, { url: firstUrl, expiresAt: Date.now() + CACHE_TTL_MS });
    return {
      url: firstUrl,
      signedProxyUrl: buildSignedProxyPath(firstUrl, { videoId, kind: 'audio', ttlSec: 3600 }),
      source: 'yt-dlp',
      quality,
    };
  } finally {
    releaseSlot();
  }
}
