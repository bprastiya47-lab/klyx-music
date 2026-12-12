'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const SHA256_HEX_RE = /^[a-f0-9]{64}$/i;
const PLACEHOLDER_HASH = '0'.repeat(64);

/**
 * Parses a standard sha256sum manifest (`<hex>  <filename>`) into a filename -> lowercase hex map.
 */
function parseYtdlpSha256Manifest(content) {
  const map = new Map();
  if (!content || typeof content !== 'string') return map;
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
    if (!match) continue;
    const hash = match[1].toLowerCase();
    const file = path.basename(match[2].trim());
    if (file && SHA256_HEX_RE.test(hash)) {
      map.set(file, hash);
    }
  }
  return map;
}

/**
 * Computes the lowercase SHA-256 digest of a file on disk.
 */
function computeFileSha256(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex').toLowerCase();
}

function timingSafeHexEqual(a, b) {
  if (!SHA256_HEX_RE.test(a) || !SHA256_HEX_RE.test(b)) return false;
  const bufA = Buffer.from(a.toLowerCase(), 'hex');
  const bufB = Buffer.from(b.toLowerCase(), 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Resolves the SHA-256 manifest path from Electron resources or project build/ytdlp.sha256.
 */
function locateChecksumManifest(options = {}) {
  const resourcesPath = options.resourcesPath || process.resourcesPath || '';
  const rootDir = options.rootDir || path.resolve(__dirname, '..', '..');
  const candidates = [
    options.checksumPath || '',
    resourcesPath ? path.join(resourcesPath, 'app.asar.unpacked', 'build', 'ytdlp.sha256') : '',
    resourcesPath ? path.join(resourcesPath, 'ytdlp.sha256') : '',
    path.join(rootDir, 'build', 'ytdlp.sha256'),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

/**
 * Locates ONLY packaged yt-dlp binaries inside Electron resources or local resources/bin.
 * Never searches arbitrary system PATH directories.
 */
function locatePackagedYtdlpBinary(options = {}) {
  const platform = options.platform || process.platform;
  const binName = platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
  const resourcesPath = options.resourcesPath || process.resourcesPath || '';
  const rootDir = options.rootDir || path.resolve(__dirname, '..', '..');
  const candidates = [
    options.binaryPath || '',
    resourcesPath ? path.join(resourcesPath, 'app.asar.unpacked', 'resources', 'bin', binName) : '',
    resourcesPath ? path.join(resourcesPath, 'bin', binName) : '',
    path.join(rootDir, 'resources', 'bin', binName),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return { binaryPath: candidate, binName };
    }
  }
  return { binaryPath: null, binName };
}

/**
 * Fail-closed SHA-256 verification before executing a packaged yt-dlp binary.
 */
function verifyYtdlpBinaryChecksum(binaryPath, checksumManifestPath, options = {}) {
  if (!binaryPath || !fs.existsSync(binaryPath)) {
    return { verified: false, reason: 'BINARY_NOT_FOUND', actualHash: null, expectedHash: null };
  }
  if (!checksumManifestPath || !fs.existsSync(checksumManifestPath)) {
    return { verified: false, reason: 'CHECKSUM_MANIFEST_MISSING', actualHash: null, expectedHash: null };
  }

  try {
    const manifestRaw = fs.readFileSync(checksumManifestPath, 'utf8');
    const hashMap = parseYtdlpSha256Manifest(manifestRaw);
    const binName = path.basename(binaryPath);
    const expectedHash = hashMap.get(binName) || null;
    if (!expectedHash) {
      return { verified: false, reason: 'CHECKSUM_ENTRY_MISSING', actualHash: null, expectedHash: null };
    }
    if (expectedHash === PLACEHOLDER_HASH && !options.allowPlaceholderForTests) {
      return { verified: false, reason: 'CHECKSUM_PLACEHOLDER_UNCONFIGURED', actualHash: null, expectedHash };
    }
    const actualHash = computeFileSha256(binaryPath);
    const verified = timingSafeHexEqual(actualHash, expectedHash);
    return {
      verified,
      reason: verified ? 'OK' : 'CHECKSUM_MISMATCH',
      actualHash,
      expectedHash,
    };
  } catch (err) {
    return {
      verified: false,
      reason: `CHECKSUM_READ_ERROR: ${err instanceof Error ? err.message : String(err)}`,
      actualHash: null,
      expectedHash: null,
    };
  }
}

function getVerifiedYtdlpStatus(options = {}) {
  const { binaryPath, binName } = locatePackagedYtdlpBinary(options);
  const checksumPath = locateChecksumManifest(options);
  const check = verifyYtdlpBinaryChecksum(binaryPath, checksumPath, options);
  return {
    binName,
    binaryPath,
    checksumPath,
    ...check,
  };
}

module.exports = {
  parseYtdlpSha256Manifest,
  computeFileSha256,
  locateChecksumManifest,
  locatePackagedYtdlpBinary,
  verifyYtdlpBinaryChecksum,
  getVerifiedYtdlpStatus,
};
