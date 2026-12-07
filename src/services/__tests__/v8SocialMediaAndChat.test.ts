import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyCosineFadeInOut,
  buildId3v2Tag,
  encodePcmToWavWithMetadata,
  shareMediaFileOnly,
  wrapAudioBytesWithId3,
} from '../social/audioShareExporter';
import {
  formatRichPresenceLabel,
  loadChatWallpaper,
  sanitizeChatWallpaper,
  saveChatWallpaper,
} from '../social/dmAndStreak';

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => false,
    isPluginAvailable: () => false,
  },
  registerPlugin: () => ({}),
}));

describe('KLYX Social, Wrapped Media-Only Share, Audio File Exporter & SQL Migration', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, String(v)),
        removeItem: (k: string) => store.delete(k),
        clear: () => store.clear(),
      },
    });
    vi.restoreAllMocks();
  });

  it('1. Builds valid ID3v2.3 tags (TIT2, TPE1, TALB, APIC) and wraps MP3 audio bytes cleanly', () => {
    const fakeArt = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const tag = buildId3v2Tag({
      title: 'Senja di Kota',
      artist: 'KLYX Ensemble',
      album: 'Malam 2026',
      artworkBytes: fakeArt,
      artworkMime: 'image/jpeg',
    });

    const ascii = new TextDecoder().decode(tag);
    expect(ascii.startsWith('ID3')).toBe(true);
    expect(ascii).toContain('TIT2');
    expect(ascii).toContain('Senja di Kota');
    expect(ascii).toContain('TPE1');
    expect(ascii).toContain('KLYX Ensemble');
    expect(ascii).toContain('TALB');
    expect(ascii).toContain('APIC');

    const rawMp3 = new Uint8Array([0xff, 0xfb, 0x90, 0x00, 0x11, 0x22]);
    const wrapped = wrapAudioBytesWithId3(rawMp3, {
      title: 'Senja di Kota',
      artist: 'KLYX Ensemble',
    });
    expect(wrapped.byteLength).toBeGreaterThan(rawMp3.byteLength + 20);
    expect(wrapped[0]).toBe(0x49); // 'I'
    expect(wrapped[1]).toBe(0x44); // 'D'
    expect(wrapped[2]).toBe(0x33); // '3'
  });

  it('2. Applies smooth cosine fade-in/out and encodes WAV with RIFF LIST/INFO metadata', () => {
    const sr = 8000;
    const pcm = new Float32Array(sr * 4).fill(1.0);
    applyCosineFadeInOut(pcm, sr, 1.0);
    expect(pcm[0]).toBeCloseTo(0, 4);
    expect(pcm[pcm.length - 1]).toBeCloseTo(0, 4);
    expect(pcm[Math.floor(pcm.length / 2)]).toBeCloseTo(1.0, 4);

    const wav = encodePcmToWavWithMetadata([pcm], sr, {
      title: 'Lagu Asli',
      artist: 'Artis KLYX',
      album: 'Single',
    });
    const text = new TextDecoder().decode(wav.subarray(0, 16));
    const tail = new TextDecoder().decode(wav.subarray(wav.byteLength - 96));
    expect(text.startsWith('RIFF')).toBe(true);
    expect(text).toContain('WAVE');
    expect(tail).toContain('LIST');
    expect(tail).toContain('INFO');
    expect(tail).toContain('INAM');
    expect(tail).toContain('Lagu Asli');
    expect(tail).toContain('IART');
  });

  it('3. shareMediaFileOnly shares strictly as File via navigator.share({ files }) and NEVER sends URLs', async () => {
    const shareSpy = vi.fn(async () => undefined);
    const canShareSpy = vi.fn(() => true);
    vi.stubGlobal('navigator', {
      share: shareSpy,
      canShare: canShareSpy,
    });

    const file = new File([new Uint8Array([1, 2, 3, 4])], 'klyx-wrapped.png', {
      type: 'image/png',
    });
    const res = await shareMediaFileOnly(file, 'KLYX Wrapped 2026');
    expect(res.ok).toBe(true);
    expect(res.method).toBe('web-share-files');
    expect(shareSpy).toHaveBeenCalledTimes(1);

    const passedArg = (shareSpy.mock.calls as unknown[][])[0][0] as ShareData;
    expect(passedArg.files).toEqual([file]);
    expect(passedArg.url).toBeUndefined();
    expect(passedArg.text).toBeUndefined();
  });

  it('4. WrappedStoryModal & SongClipStoryComposerModal share real media files with zero raw URL text', () => {
    const wrappedSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/WrappedStoryModal.tsx'),
      'utf8'
    );
    expect(wrappedSrc).toContain('shareMediaFileOnly');
    expect(wrappedSrc).not.toContain("ctx.fillText('klyxmusic.vercel.app'");

    const storySrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/SongClipStoryComposerModal.tsx'),
      'utf8'
    );
    expect(storySrc).toContain('shareMediaFileOnly');
    expect(storySrc).toContain('exportAudioTrackFile');
    expect(storySrc).not.toContain('klyxmusic.vercel.app');
  });

  it('5. Custom Chat Wallpaper sanitizes blur/brightness bounds and formatRichPresenceLabel formats Discord presence', () => {
    const saved = saveChatWallpaper({
      imageDataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      blurPx: 40,
      brightnessPct: 10,
    });
    expect(saved.blurPx).toBe(24);
    expect(saved.brightnessPct).toBe(20);
    expect(loadChatWallpaper().imageDataUrl).toBe('data:image/jpeg;base64,/9j/4AAQSkZJRg==');

    const rejected = sanitizeChatWallpaper({
      imageDataUrl: 'javascript:alert(1)',
      blurPx: -5,
      brightnessPct: 200,
    });
    expect(rejected.imageDataUrl).toBeNull();
    expect(rejected.blurPx).toBe(0);
    expect(rejected.brightnessPct).toBe(100);

    expect(formatRichPresenceLabel('Sialan', 84, true)).toBe('Sedang mendengarkan Sialan • 01:24');
    expect(formatRichPresenceLabel('Sialan', 84, false)).toBe('Dijeda Sialan • 01:24');
  });

  it('6. Supabase migration 002_klyx_social_v8.sql enforces composite indexes and strict RLS policies', () => {
    const sql = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/002_klyx_social_v8.sql'),
      'utf8'
    );
    expect(sql).toContain('idx_dm_messages_thread_created');
    expect(sql).toContain('idx_dm_members_user_thread');
    expect(sql).toContain('idx_follows_following_follower');
    expect(sql).toContain('idx_lingkar_rooms_visibility_updated');
    expect(sql).toContain('alter table public.chat_wallpapers enable row level security');
    expect(sql).toContain('alter table public.lingkar_queue_votes enable row level security');
    expect(sql).toContain('auth.uid() = user_id');
    expect(sql).toContain('dm_messages_delete_own');
  });
});
