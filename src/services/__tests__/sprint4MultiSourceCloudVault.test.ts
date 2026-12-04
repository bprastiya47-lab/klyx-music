import { describe, expect, it } from 'vitest';
import { mergeCloudSnapshots } from '../cloudSync';
import { enrichTrackMetadata } from '../metadataEnricher';
import { derivePinHashHex } from '../security/playlistVault';
import {
  isAllowedSoundCloudOrBandcampUrl,
  parsePodcastRssXml,
} from '../sources/providers/radioAndPodcast';

describe('Sprint 4 — Multi-Source Universal, Artist Universe, Cloud Sync & PBKDF2 PIN Vault', () => {
  it('parses podcast RSS XML safely (HTTPS enclosures only) and validates SoundCloud/Bandcamp allowlist', () => {
    const sampleRss = `
      <rss><channel>
        <item>
          <title><![CDATA[Episode 1: Masa Depan Musik]]></title>
          <enclosure url="https://cdn.example.com/ep1.mp3" type="audio/mpeg" />
          <itunes:duration>42:15</itunes:duration>
        </item>
        <item>
          <title>Unsafe HTTP Episode</title>
          <enclosure url="http://insecure.example.com/ep2.mp3" type="audio/mpeg" />
        </item>
      </channel></rss>
    `;
    const episodes = parsePodcastRssXml(sampleRss, {
      id: 'pod-1',
      author: 'TAKT Podcast',
      artworkUrl: null,
    });
    expect(episodes.length).toBe(1);
    expect(episodes[0].title).toBe('Episode 1: Masa Depan Musik');
    expect(episodes[0].durationSec).toBe(42 * 60 + 15);

    expect(isAllowedSoundCloudOrBandcampUrl('https://soundcloud.com/artist/track')).toBe(true);
    expect(isAllowedSoundCloudOrBandcampUrl('https://myband.bandcamp.com/track/demo')).toBe(true);
    expect(isAllowedSoundCloudOrBandcampUrl('http://soundcloud.com/artist/track')).toBe(false);
    expect(isAllowedSoundCloudOrBandcampUrl('https://evil.example/payload.mp3')).toBe(false);
  });

  it('enriches and cleans messy track titles & artist names', () => {
    const cleaned = enrichTrackMetadata({
      id: 't1',
      title: 'Bernadya - Satu Bulan (Official Music Video) [HD]',
      artist: 'Bernadya - Topic',
      genre: 'Pop',
      duration: 210,
      artworkUrl: null,
      streamUrl: null,
      source: 'youtube',
    });
    expect(cleaned.title).toBe('Satu Bulan');
    expect(cleaned.artist).toBe('Bernadya');
  });

  it('merges cross-device cloud snapshots preserving EQ 10-band, theme & union playlists', () => {
    const merged = mergeCloudSnapshots(
      {
        schemaVersion: 1,
        updatedAt: 1000,
        playlists: [{ id: 'p1', name: 'Malam', updatedAt: 1000, trackIds: ['a', 'b'] }],
        likedTrackIds: ['a'],
        eq10Gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        surfaceTheme: 'warm',
      },
      {
        schemaVersion: 1,
        updatedAt: 2000,
        playlists: [{ id: 'p1', name: 'Malam Santai', updatedAt: 2000, trackIds: ['b', 'c'] }],
        likedTrackIds: ['c'],
        eq10Gains: [3, 2, 1, 0, 0, 1, 2, 1, 0, 0],
        surfaceTheme: 'amoled',
      }
    );
    expect(merged.playlists[0].name).toBe('Malam Santai');
    expect(merged.playlists[0].trackIds).toEqual(['a', 'b', 'c']);
    expect(merged.likedTrackIds).toEqual(['a', 'c']);
    expect(merged.surfaceTheme).toBe('amoled');
    expect(merged.eq10Gains?.[0]).toBe(3);
  });

  it('derives deterministic PBKDF2 SHA-256 PIN hashes for Playlist Vault', async () => {
    const salt = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
    const h1 = await derivePinHashHex('2468', salt);
    const h2 = await derivePinHashHex('2468', salt);
    const hWrong = await derivePinHashHex('9999', salt);
    expect(h1).toBe(h2);
    expect(h1.length).toBe(64);
    expect(h1).not.toBe(hWrong);
  });
});
