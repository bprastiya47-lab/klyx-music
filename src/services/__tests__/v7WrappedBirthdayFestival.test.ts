import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeBirthdayAge,
  detectFestivalForDate,
  isBirthdayToday,
  resolveActiveFestivalTheme,
} from '../../utils/festivalThemes';
import { buildFestivalShelfSpec } from '../../utils/homeCuration';

describe('KLYX Wrapped, Personalized Birthday & Automatic Festival Theme Engine', () => {
  it('detects fixed Gregorian holidays (New Year, Christmas, HUT RI 17 Agustus)', () => {
    expect(detectFestivalForDate(new Date('2026-01-01T10:00:00'))?.id).toBe('new-year');
    expect(detectFestivalForDate(new Date('2026-12-31T23:00:00'))?.id).toBe('new-year');
    expect(detectFestivalForDate(new Date('2026-12-25T10:00:00'))?.id).toBe('christmas');
    expect(detectFestivalForDate(new Date('2026-08-17T08:00:00'))?.id).toBe('independence-id');
  });

  it('detects Lunar, Saka, and Hijri celebrations across 2025-2030', () => {
    expect(detectFestivalForDate(new Date('2026-02-17T10:00:00'))?.id).toBe('imlek');
    expect(detectFestivalForDate(new Date('2026-03-21T10:00:00'))?.id).toBe('islamic');
    expect(detectFestivalForDate(new Date('2026-03-19T10:00:00'))?.id).toBe('nyepi-waisak');
    expect(detectFestivalForDate(new Date('2026-05-31T10:00:00'))?.id).toBe('nyepi-waisak');
    expect(detectFestivalForDate(new Date('2027-02-06T10:00:00'))?.id).toBe('imlek');
    expect(detectFestivalForDate(new Date('2028-02-27T10:00:00'))?.id).toBe('islamic');
  });

  it('detects user birthday accurately and computes milestone age', () => {
    const today = new Date('2026-12-06T09:00:00');
    expect(isBirthdayToday('1998-12-06', today)).toBe(true);
    expect(isBirthdayToday('1998-12-07', today)).toBe(false);
    expect(computeBirthdayAge('1998-12-06', today)).toBe(28);
    expect(computeBirthdayAge('', today)).toBeNull();
  });

  it('respects preview override, birthday priority, and autoEnabled toggle', () => {
    const normalDay = new Date('2026-10-10T10:00:00');
    expect(
      resolveActiveFestivalTheme({
        autoEnabled: true,
        previewMode: 'auto',
        birthDate: '2000-10-10',
        listenerName: 'Bayu',
        now: normalDay,
      })?.id
    ).toBe('birthday');

    expect(
      resolveActiveFestivalTheme({
        autoEnabled: false,
        previewMode: 'imlek',
        listenerName: 'Bayu',
        now: normalDay,
      })?.id
    ).toBe('imlek');

    expect(
      resolveActiveFestivalTheme({
        autoEnabled: false,
        previewMode: 'auto',
        now: new Date('2026-12-25T10:00:00'),
      })
    ).toBeNull();
  });

  it('builds a valid curated seasonal shelf descriptor from festival spec', () => {
    const christmas = detectFestivalForDate(new Date('2026-12-25T10:00:00'));
    expect(christmas).not.toBeNull();
    const spec = buildFestivalShelfSpec(christmas!);
    expect(spec.id).toBe('festival-christmas');
    expect(spec.seeds.length).toBeGreaterThanOrEqual(8);
  });

  it('keeps WrappedStoryModal and BirthdayCelebrationModal free of hooks after early return', () => {
    for (const rel of [
      'src/components/WrappedStoryModal.tsx',
      'src/components/BirthdayCelebrationModal.tsx',
    ]) {
      const src = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
      const idx = src.lastIndexOf('\n  if (!open) return null;');
      expect(idx).toBeGreaterThan(0);
      const afterReturn = src.slice(idx);
      expect(afterReturn).not.toMatch(/\b(useState|useEffect|useMemo|useRef|useCallback)\s*\(/);
    }
  });
});
