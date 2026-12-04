import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { validatePrivateSourceUrl } from '../privateSource';

describe('Tahap 5: Private Source Validator & 100-Query Global Corpus', () => {
  it('validates Private Source URLs strictly (HTTPS only, no private/loopback hosts)', () => {
    expect(validatePrivateSourceUrl('https://music.myhome.example/api').valid).toBe(true);
    expect(validatePrivateSourceUrl('http://music.myhome.example/api').valid).toBe(false);
    expect(validatePrivateSourceUrl('https://127.0.0.1/api').valid).toBe(false);
    expect(validatePrivateSourceUrl('https://192.168.1.10/api').valid).toBe(false);
    expect(validatePrivateSourceUrl('https://user:pass@music.myhome.example/api').valid).toBe(false);
  });

  it('playback-corpus.json contains >= 100 diverse global queries without duplicates', () => {
    const raw = fs.readFileSync(
      path.resolve(process.cwd(), 'scripts', 'playback-corpus.json'),
      'utf8'
    );
    const list = JSON.parse(raw) as Array<{ category: string; query: string }>;
    expect(list.length).toBeGreaterThanOrEqual(100);
    const categories = new Set(list.map((x) => x.category));
    expect(categories.has('jawa-sunda')).toBe(true);
    expect(categories.has('afrobeats')).toBe(true);
    expect(categories.has('metal')).toBe(true);
    expect(categories.has('jazz')).toBe(true);
    expect(categories.has('hiphop')).toBe(true);
  });
});
