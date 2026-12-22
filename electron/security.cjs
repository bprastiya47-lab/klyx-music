'use strict';

const { pathToFileURL } = require('node:url');

const ALLOWED_MEDIA_COMMANDS = new Set(['toggle', 'play', 'pause', 'next', 'prev', 'stop']);
const ALLOWED_WIDGET_ACTIONS = new Set([
  'ACTION_PREV',
  'ACTION_PLAY_PAUSE',
  'ACTION_NEXT',
  'ACTION_LIKE',
  'ACTION_SUMMON_X',
  'ACTION_PLAY_MOOD',
]);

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

function isAllowedWidgetAction(action) {
  return typeof action === 'string' && ALLOWED_WIDGET_ACTIONS.has(action);
}

const ACCEPTED_AUTH_PROTOCOLS = new Set(['takt:', 'klyx:', 'refourx:']);

/**
 * Validates custom protocol callback URLs (only takt://auth..., klyx://auth..., or refourx://auth... up to 4096 chars, no userinfo).
 */
function isValidTaktAuthCallbackUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string' || rawUrl.length > 4096) return false;
  try {
    const parsed = new URL(rawUrl);
    if (!ACCEPTED_AUTH_PROTOCOLS.has(parsed.protocol)) return false;
    if (parsed.hostname.toLowerCase() !== 'auth') return false;
    if (parsed.username || parsed.password) return false;
    return true;
  } catch {
    return false;
  }
}

function extractTaktAuthUrlFromArgv(argv) {
  if (!Array.isArray(argv)) return null;
  for (const arg of argv) {
    if (typeof arg === 'string' && isValidTaktAuthCallbackUrl(arg)) {
      return arg;
    }
  }
  return null;
}

/**
 * Resolves the legacy Electron userData directory so renaming productName (TAKT -> KLYX)
 * keeps existing playlists, preferences, and DPAPI token vault intact (K6).
 */
function resolveLegacyUserDataPath(appDataDir, legacyProductName = 'TAKT') {
  const path = require('node:path');
  const cleanDir = String(appDataDir || '').trim();
  const cleanName = String(legacyProductName || 'TAKT').replace(/[^a-zA-Z0-9._-]/g, '') || 'TAKT';
  if (!cleanDir) return cleanName;
  return path.join(cleanDir, cleanName);
}

const ALLOWED_IPC_INVOKE_CHANNELS = new Set([
  'takt:open-auth-url',
  'takt:get-tray-on-close',
  'takt:set-tray-on-close',
  'takt:set-always-on-top',
  'takt:get-media-shortcuts',
  'takt:set-media-shortcuts',
  'takt:vault-set',
  'takt:vault-get',
  'takt:vault-delete',
  'takt:vault-clear-all',
  'takt:discord-rpc-set',
  'takt:discord-rpc-clear',
  'takt:check-for-updates',
  'takt:download-update',
  'takt:install-update',
  'takt:widget-state-push',
  'takt:mini-widget-set-open',
  'takt:mini-widget-get-open',
  'takt:mini-widget-set-always-on-top',
  'takt:mini-widget-set-opacity',
  'takt:widget-action',
  'takt:focus-main-window',
  'takt:get-desktop-diagnostics',
]);

const ALLOWED_IPC_SEND_CHANNELS = new Set([
  'takt:open-logs',
  'takt:retry-app',
  'takt:enter-offline-mode',
  'takt:widget-state-request',
  'takt:auth-listener-ready',
]);

const ALLOWED_IPC_ON_CHANNELS = new Set([
  'takt:widget-state',
  'takt:widget-action',
  'takt:mini-widget-visibility',
  'takt:updater-event',
  'takt:auth-callback',
  'takt:media-cmd',
]);

function isAllowedIpcChannel(channel, direction = 'invoke') {
  if (typeof channel !== 'string') return false;
  if (direction === 'invoke') return ALLOWED_IPC_INVOKE_CHANNELS.has(channel);
  if (direction === 'send') return ALLOWED_IPC_SEND_CHANNELS.has(channel);
  if (direction === 'on') return ALLOWED_IPC_ON_CHANNELS.has(channel);
  return false;
}

function isSafeShortcutAccelerator(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64) return false;
  return /^[A-Za-z0-9+]+$/.test(trimmed);
}

/**
 * Strict media permission guard for Electron (K30): grants 'media' and 'audioCapture'
 * ONLY for exact own origin.
 */
function isAllowedMediaPermission(permission, requestingUrl, serverOrigin) {
  if (permission !== 'media' && permission !== 'audioCapture') return false;
  return isSameOrigin(requestingUrl, serverOrigin);
}

module.exports = {
  ALLOWED_MEDIA_COMMANDS,
  ALLOWED_WIDGET_ACTIONS,
  ALLOWED_IPC_INVOKE_CHANNELS,
  ALLOWED_IPC_SEND_CHANNELS,
  ALLOWED_IPC_ON_CHANNELS,
  ACCEPTED_AUTH_PROTOCOLS,
  isSameOrigin,
  isExactErrorPageUrl,
  isSafeExternalHttpsUrl,
  isValidIpcSender,
  isAllowedMediaCommand,
  isAllowedWidgetAction,
  isAllowedIpcChannel,
  isSafeShortcutAccelerator,
  isValidTaktAuthCallbackUrl,
  isValidAuthCallbackUrl: isValidTaktAuthCallbackUrl,
  extractTaktAuthUrlFromArgv,
  resolveLegacyUserDataPath,
  isAllowedMediaPermission,
};
