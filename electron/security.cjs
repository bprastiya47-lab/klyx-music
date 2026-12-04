'use strict';

const { pathToFileURL } = require('node:url');

const ALLOWED_MEDIA_COMMANDS = new Set(['toggle', 'play', 'pause', 'next', 'prev', 'stop']);

function isPrivateOrLocalHostname(hostname) {
  const clean = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !clean ||
    clean === 'localhost' ||
    clean === '0.0.0.0' ||
    clean === '::1' ||
    clean === '::' ||
    clean.endsWith('.local') ||
    clean.endsWith('.internal') ||
    /^127\./.test(clean) ||
    /^10\./.test(clean) ||
    /^192\.168\./.test(clean) ||
    /^169\.254\./.test(clean) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(clean) ||
    clean.startsWith('fc') ||
    clean.startsWith('fd') ||
    clean.startsWith('fe80') ||
    clean.startsWith('::ffff:') ||
    /^\d+$/.test(clean)
  ) {
    return true;
  }
  return false;
}

/**
 * Strict origin comparison using URL parser.
 * Rejects http://127.0.0.1:PORT@evil.example/, PORT0 prefix tricks, javascript:, etc.
 */
function isSameOrigin(rawUrl, expectedOrigin) {
  if (!rawUrl || !expectedOrigin || typeof rawUrl !== 'string' || typeof expectedOrigin !== 'string') {
    return false;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.username || parsed.password) return false;
    const expected = new URL(expectedOrigin);
    return parsed.origin === expected.origin;
  } catch {
    return false;
  }
}

/**
 * Exact file:// check for the bundled Electron error.html page.
 */
function isExactErrorPageUrl(rawUrl, errorPagePath) {
  if (!rawUrl || !errorPagePath || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'file:') return false;
    const expected = pathToFileURL(errorPagePath);
    return parsed.pathname.toLowerCase() === expected.pathname.toLowerCase();
  } catch {
    return false;
  }
}

/**
 * Validates external URLs before passing to shell.openExternal.
 * Allows ONLY https: without credentials and never local/private hosts.
 */
function isSafeExternalHttpsUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string' || rawUrl.length > 2048) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (isPrivateOrLocalHostname(parsed.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Validates Electron IPC senderFrame (must be main frame from serverOrigin or optionally errorPagePath).
 */
function isValidIpcSender(event, serverOrigin, errorPagePath, allowErrorPage = false) {
  const frame = event && event.senderFrame;
  if (!frame || typeof frame.url !== 'string') return false;
  if (frame.parent) return false;
  if (isSameOrigin(frame.url, serverOrigin)) return true;
  if (allowErrorPage && isExactErrorPageUrl(frame.url, errorPagePath)) return true;
  return false;
}

function isAllowedMediaCommand(cmd) {
  return typeof cmd === 'string' && ALLOWED_MEDIA_COMMANDS.has(cmd);
}

module.exports = {
  ALLOWED_MEDIA_COMMANDS,
  isSameOrigin,
  isExactErrorPageUrl,
  isSafeExternalHttpsUrl,
  isValidIpcSender,
  isAllowedMediaCommand,
};
