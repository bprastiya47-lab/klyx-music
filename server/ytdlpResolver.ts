import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { isValidVideoId, normalizeStreamQuality, type StreamQuality } from '../src/lib/proxySecurity';

export interface YtdlpResolveResult {
  url: string;
  source: 'yt-dlp';
  quality: StreamQuality;
}

const YTDLP_TIMEOUT_MS = 8_000;
const cache = new Map<string, { url: string; expiresAt: number }>();
const CACHE_TTL_MS = 25 * 60 * 1000;

export function findYtdlpBinary(): string | null {
  const binName = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
  const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath || '';
  const candidates = [
    resourcesPath ? path.join(resourcesPath, 'app.asar.unpacked', 'resources', 'bin', binName) : '',
    resourcesPath ? path.join(resourcesPath, 'bin', binName) : '',
    path.resolve(process.cwd(), 'resources', 'bin', binName),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return binName; // Fallback to PATH if installed on system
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
    return { url: hit.url, source: 'yt-dlp', quality };
  }

  const bin = findYtdlpBinary();
  if (!bin) {
    throw new Error('EXTRACTOR_BROKEN: yt-dlp binary not found');
  }

  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const args = [
    '-f',
    formatSelectorForQuality(quality),
    '-g',
    '--no-playlist',
    '--no-warnings',
    watchUrl,
  ];

  const stdout = await new Promise<string>((resolve, reject) => {
    execFile(
      bin,
      args,
      {
        timeout: YTDLP_TIMEOUT_MS,
        windowsHide: true,
        maxBuffer: 512 * 1024,
      },
      (error, out, errOut) => {
        if (error) {
          const detail = (errOut || error.message || '').trim();
          reject(new Error(`EXTRACTOR_BROKEN: ${detail}`));
          return;
        }
        resolve(out);
      }
    );
  });

  const firstUrl = stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => /^https?:\/\//i.test(line));

  if (!firstUrl) {
    throw new Error('EXTRACTOR_BROKEN: yt-dlp returned no stream URL');
  }

  cache.set(key, { url: firstUrl, expiresAt: Date.now() + CACHE_TTL_MS });
  return { url: firstUrl, source: 'yt-dlp', quality };
}
