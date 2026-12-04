import { describe, expect, it } from 'vitest';
import {
  exportCsvPlaylist,
  exportM3uPlaylist,
  parseM3uPlaylistSafe,
  sanitizeMetadataText,
  scanAudioFileMagicBytes,
} from '../security/mediaFileGuard';
import { cleanTrackTitleAndArtist, generateSmartPlaylists } from '../metadataEnricher';
import {
  applyFxPreset,
  AUTO_EQ_HEADPHONE_PRESETS,
  computeReplayGainLinear,
  DEFAULT_DSP_PRO_STATE,
  EQ_10_BAND_FREQUENCIES,
  normalizeABLoop,
} from '../../player/dspPro';

describe('Milestone 2: S16 Anti-Malware Guard, Metadata Enricher & DSP Pro', () => {
  it('S16: rejects PE/EXE, ELF, HTML/SVG/JS polyglots and accepts genuine FLAC/MP3/WAV/OGG/M4A magic bytes', () => {
    const exeHeader = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00, 0x04, 0x00, 0x00, 0x00]);
    expect(scanAudioFileMagicBytes(exeHeader).safe).toBe(false);

    const elfHeader = new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00]);
    expect(scanAudioFileMagicBytes(elfHeader).safe).toBe(false);

    const svgPolyglot = new TextEncoder().encode('ID3\x03\x00\x00\x00\x00\x00\x00<svg onload=alert(1)>');
    expect(scanAudioFileMagicBytes(svgPolyglot).safe).toBe(false);

    const flacHeader = new TextEncoder().encode('fLaC\x00\x00\x00\x22\x10\x00\x10\x00');
    expect(scanAudioFileMagicBytes(flacHeader)).toEqual({ safe: true, format: 'flac' });

    const mp3Header = new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x21, 0x00, 0x00]);
    expect(scanAudioFileMagicBytes(mp3Header)).toEqual({ safe: true, format: 'mp3' });
  });

  it('S16: sanitizes ID3/M3U XSS tags, CSV formula injection, and path traversal', () => {
    const cleaned = sanitizeMetadataText('<script>alert(1)</script>javascript:data:vbscript:Evaluasi ../../etc/passwd');
    expect(cleaned).not.toContain('<');
    expect(cleaned).not.toContain('>');
    expect(cleaned).not.toContain('..');
    expect(cleaned.toLowerCase()).not.toContain('javascript:');
    expect(cleaned.toLowerCase()).not.toContain('data:');
    expect(cleaned.toLowerCase()).not.toContain('vbscript:');

    const m3u = '#EXTM3U\n#EXTINF:215,Hindia - Evaluasi\n/etc/passwd';
    const parsed = parseM3uPlaylistSafe(m3u);
    expect(parsed.length).toBe(1);
    expect(parsed[0].artist).toBe('Hindia');
    expect(parsed[0].title).toBe('Evaluasi');

    const exportedM3u = exportM3uPlaylist([{ id: 't1', artist: 'Tulus', title: 'Monokrom', duration: 214 }]);
    expect(exportedM3u).toContain('#EXTINF:214,Tulus - Monokrom');

    const csv = exportCsvPlaylist([{ artist: '=CMD()', title: 'Song', duration: 180 }]);
    expect(csv).toContain(`"'=CMD()"`);
  });

  it('2.2 cleans messy YouTube titles and builds Smart Playlists', () => {
    const cleaned = cleanTrackTitleAndArtist('Tulus - Hati-Hati di Jalan (Official Music Video) [4K]', 'Tulus - Topic');
    expect(cleaned.cleanArtist).toBe('Tulus');
    expect(cleaned.cleanTitle).toBe('Hati-Hati di Jalan');

    const smart = generateSmartPlaylists(
      [
        { id: '1', trackId: 't1', title: 'A', artist: 'B', genre: 'Pop', mood: 'Tenang', playedMs: 120_000, durationMs: 200_000, timestamp: new Date(2026, 11, 1, 23, 0).getTime() },
        { id: '2', trackId: 't2', title: 'C', artist: 'D', genre: 'Pop', mood: 'Tenang', playedMs: 120_000, durationMs: 200_000, timestamp: new Date(2026, 11, 2, 12, 0).getTime() },
      ],
      []
    );
    expect(smart.some((p) => p.id === 'smart-most-played')).toBe(true);
    expect(smart.some((p) => p.id === 'smart-late-night')).toBe(true);
  });

  it('2.3 DSP Pro supports 10-band EQ, AutoEQ presets, Slowed+Reverb, Nightcore, 8D, Karaoke, A-B Loop & ReplayGain', () => {
    expect(EQ_10_BAND_FREQUENCIES.length).toBe(10);
    expect(AUTO_EQ_HEADPHONE_PRESETS.every((p) => p.gains.length === 10)).toBe(true);

    const slowed = applyFxPreset(DEFAULT_DSP_PRO_STATE, 'slowed-reverb');
    expect(slowed.playbackRate).toBeLessThan(0.9);
    expect(slowed.reverbMix).toBeGreaterThan(40);

    const karaoke = applyFxPreset(DEFAULT_DSP_PRO_STATE, 'karaoke');
    expect(karaoke.vocalDucking).toBeGreaterThanOrEqual(80);

    const loop = normalizeABLoop(45, 20, 200);
    expect(loop.enabled).toBe(true);
    expect(loop.pointASec).toBe(20);
    expect(loop.pointBSec).toBe(45);

    expect(computeReplayGainLinear(-8, -14)).toBeLessThan(0.6);
  });
});
