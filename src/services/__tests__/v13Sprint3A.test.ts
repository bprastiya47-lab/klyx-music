import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildLastFmScrobbleParams,
  buildListenBrainzPayload,
  clearOfflineScrobbleQueue,
  flushOfflineScrobbleQueue,
  loadOfflineScrobbleQueue,
  shouldScrobbleTrack,
  submitTrackScrobble,
  type ScrobblerConfig,
} from '../integrations/scrobbler';
import { buildSafeDiscordPresencePayload } from '../integrations/discordRpc';
import {
  computeSha256Hex,
  parseGitHubReleaseToManifest,
  parseSha256SumsText,
  verifySha256Checksum,
} from '../autoUpdater';
import { searchCommandPaletteItems } from '../../components/CommandPalette';
import { parseAppDeepLink } from '../../utils/deepLinkRouter';
import { EQ_PRESETS, type Track } from '../../types/music';
import type { CommandAction } from '../../features/v9/core/commandTypes';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(__dirname, '..', '..', '..');

const mprisLinux = require(path.join(ROOT, 'electron', 'modules', 'mprisLinux.cjs')) as {
  MPRIS_BUS_NAME: string;
  buildMprisNowPlayingPayload: (snapshot?: Record<string, unknown>) => Record<string, unknown>;
  writeMprisStatusFile: (payload: Record<string, unknown>, targetPath: string) => string;
};

const ytdlpManager = require(path.join(ROOT, 'electron', 'modules', 'ytdlpManager.cjs')) as {
  parseYtdlpSha256Manifest: (content: string) => Map<string, string>;
  verifyYtdlpBinaryChecksum: (
    binaryPath: string,
    manifestPath: string,
    options?: { allowPlaceholderForTests?: boolean }
  ) => { verified: boolean; reason: string; actualHash: string | null; expectedHash: string | null };
};

const electronSecurity = require(path.join(ROOT, 'electron', 'security.cjs')) as {
  isAllowedIpcChannel: (channel: string, direction?: string) => boolean;
  isSafeShortcutAccelerator: (raw: string) => boolean;
};

const SAMPLE_SCROBBLER_CONFIG: ScrobblerConfig = {
  enabled: true,
  listenBrainzEnabled: true,
  listenBrainzToken: 'lb-test-token-123',
  lastFmEnabled: true,
  lastFmApiKey: 'lfm-key-abc',
  lastFmSessionKey: 'lfm-session-xyz',
  lastFmSignature: 'lfm-sig-999',
};

describe('ReFourX v13 Sprint 3A — Scrobbler (Last.fm & ListenBrainz + Offline Queue)', () => {
  beforeEach(() => {
    clearOfflineScrobbleQueue();
  });

  it('evaluates scrobble eligibility accurately and formats ListenBrainz & Last.fm payloads', () => {
    expect(shouldScrobbleTrack(10, 200)).toBe(false);
    expect(shouldScrobbleTrack(25, 25)).toBe(false);
    expect(shouldScrobbleTrack(105, 200)).toBe(true);
    expect(shouldScrobbleTrack(240, 900)).toBe(true);

    const entry = {
      id: 'trk-1',
      title: 'Separuh Aku',
      artist: 'NOAH',
      album: 'Seperti Seharusnya',
      durationSec: 268,
      listenedAtSec: 1730000000,
    };

    const lb = buildListenBrainzPayload(entry);
    expect(lb.listen_type).toBe('single');
    expect(lb.payload[0].listened_at).toBe(1730000000);
    expect(lb.payload[0].track_metadata.artist_name).toBe('NOAH');
    expect(lb.payload[0].track_metadata.track_name).toBe('Separuh Aku');
    expect(lb.payload[0].track_metadata.additional_info.media_player).toBe('ReFourX Music');

    const lfm = buildLastFmScrobbleParams(entry, SAMPLE_SCROBBLER_CONFIG);
    expect(lfm.method).toBe('track.scrobble');
    expect(lfm.artist).toBe('NOAH');
    expect(lfm.track).toBe('Separuh Aku');
    expect(lfm.api_key).toBe('lfm-key-abc');
    expect(lfm.sk).toBe('lfm-session-xyz');
  });

  it('queues scrobbles while offline and flushes them cleanly once back online', async () => {
    const offlineResult = await submitTrackScrobble(
      {
        title: 'Hati-Hati di Jalan',
        artist: 'Tulus',
        durationSec: 242,
        listenedAtSec: 1730001000,
      },
      { config: SAMPLE_SCROBBLER_CONFIG, isOnline: false }
    );

    expect(offlineResult.queued).toBe(true);
    expect(offlineResult.submitted).toBe(0);
    expect(loadOfflineScrobbleQueue()).toHaveLength(1);

    const mockFetch = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    const flushed = await flushOfflineScrobbleQueue({
      config: SAMPLE_SCROBBLER_CONFIG,
      fetchFn: mockFetch as unknown as typeof fetch,
      isOnline: true,
    });

    expect(flushed.flushed).toBe(1);
    expect(flushed.remaining).toBe(0);
    expect(loadOfflineScrobbleQueue()).toHaveLength(0);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });
});

describe('ReFourX v13 Sprint 3A — Linux MPRIS2 / Waybar JSON & yt-dlp SHA-256 Verification', () => {
  it('builds valid MPRIS2 & Waybar JSON payload and writes atomically to disk', () => {
    const payload = mprisLinux.buildMprisNowPlayingPayload({
      trackId: 'rfx-track-99',
      title: 'Kangen',
      artist: 'Dewa 19',
      album: 'Format Masa Depan',
      durationSec: 315,
      positionSec: 42,
      isPlaying: true,
    });

    expect(payload.appId).toBe('id.my.ohternyatapedia.takt');
    expect(payload.busName).toBe('org.mpris.MediaPlayer2.refourx');
    expect(payload.playbackStatus).toBe('Playing');
    expect(payload.text).toBe('Dewa 19 — Kangen');
    expect(payload.class).toBe('playing');

    const tmpPath = path.join(os.tmpdir(), `rfx-mpris-test-${Date.now()}.json`);
    try {
      mprisLinux.writeMprisStatusFile(payload, tmpPath);
      const written = JSON.parse(fs.readFileSync(tmpPath, 'utf8'));
      expect(written.title).toBe('Kangen');
      expect(written.mprisMetadata['xesam:artist']).toEqual(['Dewa 19']);
    } finally {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    }
  });

  it('verifies yt-dlp SHA-256 fail-closed (accepts matching hash, rejects tampered binary & placeholders)', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfx-ytdlp-'));
    try {
      const binFile = path.join(tmpDir, 'yt-dlp');
      const manifestFile = path.join(tmpDir, 'ytdlp.sha256');
      const content = Buffer.from('#!/bin/sh\necho ok\n', 'utf8');
      fs.writeFileSync(binFile, content);
      const realHash = crypto.createHash('sha256').update(content).digest('hex');

      // Matching hash passes
      fs.writeFileSync(manifestFile, `${realHash}  yt-dlp\n`, 'utf8');
      const okCheck = ytdlpManager.verifyYtdlpBinaryChecksum(binFile, manifestFile);
      expect(okCheck.verified).toBe(true);
      expect(okCheck.reason).toBe('OK');

      // Tampered binary fails
      fs.writeFileSync(binFile, Buffer.from('#!/bin/sh\necho tampered\n', 'utf8'));
      const badCheck = ytdlpManager.verifyYtdlpBinaryChecksum(binFile, manifestFile);
      expect(badCheck.verified).toBe(false);
      expect(badCheck.reason).toBe('CHECKSUM_MISMATCH');

      // Placeholder all-zeros fails closed
      fs.writeFileSync(manifestFile, `${'0'.repeat(64)}  yt-dlp\n`, 'utf8');
      const placeholderCheck = ytdlpManager.verifyYtdlpBinaryChecksum(binFile, manifestFile);
      expect(placeholderCheck.verified).toBe(false);
      expect(placeholderCheck.reason).toBe('CHECKSUM_PLACEHOLDER_UNCONFIGURED');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('enforces strict Electron IPC allowlists and safe shortcut accelerators', () => {
    expect(electronSecurity.isAllowedIpcChannel('takt:widget-state-push', 'invoke')).toBe(true);
    expect(electronSecurity.isAllowedIpcChannel('takt:get-desktop-diagnostics', 'invoke')).toBe(true);
    expect(electronSecurity.isAllowedIpcChannel('takt:arbitrary-shell-exec', 'invoke')).toBe(false);
    expect(electronSecurity.isAllowedIpcChannel('takt:enter-offline-mode', 'send')).toBe(true);
    expect(electronSecurity.isSafeShortcutAccelerator('CommandOrControl+Shift+X')).toBe(true);
    expect(electronSecurity.isSafeShortcutAccelerator('cmd; rm -rf /')).toBe(false);
  });
});

describe('ReFourX v13 Sprint 3A — CommandPalette Unified Search, AutoUpdater SHA-256 & Deep Links', () => {
  it('searches tracks, playlists, EQ presets, settings, and quick actions in one box', () => {
    const actions: CommandAction[] = [
      {
        id: 'open-settings',
        label: 'Pengaturan Audio & Aplikasi',
        subtitle: 'Buka pengaturan ReFourX',
        category: 'Pengaturan',
        icon: null,
        onSelect: () => {},
      },
    ];
    const tracks: Track[] = [
      {
        id: 't-1',
        title: 'Sialan',
        artist: 'Juicy Luicy',
        genre: 'Pop',
        duration: 215,
        artworkUrl: null,
        streamUrl: null,
        source: 'youtube',
      },
    ];
    const playlists = [{ id: 'pl-1', name: 'Malam Galau Santai', trackCount: 14 }];
    const eqPresets = EQ_PRESETS.map((p) => ({ id: p.id, label: p.name, subtitle: p.description }));

    const eqResults = searchCommandPaletteItems({
      query: 'bass boost',
      actions,
      tracks,
      playlists,
      eqPresets,
    });
    expect(eqResults.some((item) => item.kind === 'eq-preset' && item.preset.id === 'bass-boost')).toBe(
      true
    );

    const playlistResults = searchCommandPaletteItems({
      query: 'galau',
      actions,
      tracks,
      playlists,
      eqPresets,
    });
    expect(playlistResults.some((item) => item.kind === 'playlist' && item.playlist.id === 'pl-1')).toBe(
      true
    );

    const trackResults = searchCommandPaletteItems({
      query: 'juicy',
      actions,
      tracks,
      playlists,
      eqPresets,
    });
    expect(trackResults.some((item) => item.kind === 'track' && item.track.id === 't-1')).toBe(true);
  });

  it('verifies SHA-256 checksums and parses multi-platform GitHub Release manifests', async () => {
    const sampleData = 'ReFourX Release Binary Payload v13';
    const expectedHash = await computeSha256Hex(sampleData);

    const sumsMap = parseSha256SumsText(
      `${expectedHash}  ReFourX-13.0.0-x64.AppImage\n# comment line\n`
    );
    expect(sumsMap.get('ReFourX-13.0.0-x64.AppImage')).toBe(expectedHash);

    const valid = await verifySha256Checksum(sampleData, expectedHash);
    expect(valid.valid).toBe(true);

    const tampered = await verifySha256Checksum(`${sampleData}-tampered`, expectedHash);
    expect(tampered.valid).toBe(false);

    const manifestLinux = parseGitHubReleaseToManifest(
      {
        tag_name: 'v13.0.0',
        published_at: '2026-12-11T00:00:00Z',
        assets: [
          {
            name: 'ReFourX-13.0.0-x64.AppImage',
            browser_download_url:
              'https://github.com/bprastiya47-lab/klyx-music/releases/download/v13.0.0/ReFourX-13.0.0-x64.AppImage',
          },
          {
            name: 'SHA256SUMS-linux.txt',
            browser_download_url:
              'https://github.com/bprastiya47-lab/klyx-music/releases/download/v13.0.0/SHA256SUMS-linux.txt',
          },
        ],
      },
      'linux'
    );
    expect(manifestLinux?.version).toBe('13.0.0');
    expect(manifestLinux?.assetName).toBe('ReFourX-13.0.0-x64.AppImage');
    expect(manifestLinux?.checksumUrl).toContain('SHA256SUMS-linux.txt');
  });

  it('parses /track/:id, /playlist/:id, /artist/:id, Web Share Target, and strips PII from Discord RPC', () => {
    expect(parseAppDeepLink('https://refourx.vercel.app/track/yt-abc123')).toEqual({
      kind: 'track',
      id: 'yt-abc123',
    });
    expect(parseAppDeepLink('/playlist/malam-santai')).toEqual({
      kind: 'playlist',
      id: 'malam-santai',
    });
    expect(parseAppDeepLink('/artist/Tulus')).toEqual({
      kind: 'artist',
      id: 'Tulus',
    });
    expect(parseAppDeepLink('/?title=Laskar%20Pelangi&text=Nidji')).toEqual({
      kind: 'share-target',
      query: 'Laskar Pelangi Nidji',
      url: undefined,
    });

    const discordPayload = buildSafeDiscordPresencePayload(
      {
        title: 'Lagu Rahasia user@example.com token=secret123',
        artist: 'Artis https://private.example.com/abc',
        durationSec: 200,
        currentTimeSec: 50,
        isPlaying: true,
      },
      { enabled: true, showRemainingTime: true }
    );
    expect(discordPayload).not.toBeNull();
    expect(discordPayload?.title).not.toContain('user@example.com');
    expect(discordPayload?.title).not.toContain('secret123');
    expect(discordPayload?.artist).not.toContain('https://');
    expect(discordPayload?.remainingSec).toBe(150);
  });

  it('preserves Linux packaging templates, PWA manifest capabilities, and frozen invariants', () => {
    expect(fs.existsSync(path.join(ROOT, 'packaging', 'linux', 'PKGBUILD'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'packaging', 'linux', 'id.my.ohternyatapedia.takt.yml'))).toBe(
      true
    );
    const desktopEntry = fs.readFileSync(
      path.join(ROOT, 'packaging', 'linux', 'refourx.desktop'),
      'utf8'
    );
    expect(desktopEntry).toContain('Categories=AudioVideo;Audio;Player;');

    const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');
    expect(viteCfg).toContain('share_target');
    expect(viteCfg).toContain('file_handlers');

    const brand = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'src', 'brand', 'brand.json'), 'utf8')
    );
    expect(brand.internal.appId).toBe('id.my.ohternyatapedia.takt');
    expect(brand.internal.productionOrigin).toBe('https://refourx.vercel.app');
  });
});
