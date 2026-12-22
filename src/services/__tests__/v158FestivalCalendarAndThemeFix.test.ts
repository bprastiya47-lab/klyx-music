import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyFullAppFestivalTheme,
  detectFestivalForDate,
  formatFestivalCalendarDate,
  getFestivalSpec,
  getLocalCalendarDayKey,
  getNextUpcomingFestival,
  resolveActiveFestivalTheme,
} from '../../utils/festivalThemes';

const ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('ReFourX v15.8 — Full Festival CSS Palettes & Live Auto-Calendar Engine', () => {
  it('detects Isra Mi\'raj, expanded Gregorian holiday windows, and preserves Nyepi priority', () => {
    const israMiraj = detectFestivalForDate(new Date(2026, 0, 16, 12, 0, 0), 'Dira');
    expect(israMiraj?.id).toBe('islamic');
    expect(israMiraj?.name).toBe("Isra Mi'raj");
    expect(israMiraj?.greeting).toContain("Isra Mi'raj");

    // Expanded Christmas (Dec 15–28), New Year (Dec 29–Jan 5), HUT RI (Aug 10–20)
    expect(detectFestivalForDate(new Date(2026, 11, 15, 12, 0, 0))?.id).toBe('christmas');
    expect(detectFestivalForDate(new Date(2026, 11, 21, 12, 0, 0))?.id).toBe('christmas');
    expect(detectFestivalForDate(new Date(2026, 11, 29, 12, 0, 0))?.id).toBe('new-year');
    expect(detectFestivalForDate(new Date(2026, 0, 5, 12, 0, 0))?.id).toBe('new-year');
    expect(detectFestivalForDate(new Date(2026, 7, 10, 12, 0, 0))?.id).toBe('independence-id');
    expect(detectFestivalForDate(new Date(2026, 7, 20, 12, 0, 0))?.id).toBe('independence-id');

    // Lebaran week extended cleanly while Nyepi still wins on 2026-03-19
    expect(detectFestivalForDate(new Date(2026, 2, 19, 12, 0, 0))?.id).toBe('nyepi-waisak');
    expect(detectFestivalForDate(new Date(2026, 2, 26, 12, 0, 0))?.id).toBe('islamic');

    // Ordinary calendar day remains null
    expect(detectFestivalForDate(new Date(2026, 9, 10, 12, 0, 0))).toBeNull();
  });

  it('supports dynamic algorithmic Hijri/Imlek and Gregorian calendar detection beyond 2030', () => {
    // 2032-12-25 Gregorian Christmas
    expect(detectFestivalForDate(new Date(2032, 11, 25, 12, 0, 0))?.id).toBe('christmas');

    // Probe full year 2031: algorithmic Intl calendar must detect at least one Imlek and one Islamic holiday
    let foundImlek2031 = false;
    let foundIslamic2031 = false;
    for (let dayOfYear = 1; dayOfYear <= 365; dayOfYear += 1) {
      const probe = new Date(2031, 0, dayOfYear, 12, 0, 0);
      const spec = detectFestivalForDate(probe);
      if (spec?.id === 'imlek') foundImlek2031 = true;
      if (spec?.id === 'islamic') foundIslamic2031 = true;
      if (foundImlek2031 && foundIslamic2031) break;
    }
    expect(foundImlek2031).toBe(true);
    expect(foundIslamic2031).toBe(true);
  });

  it('computes local calendar day keys, formatted Indonesian dates, and next upcoming festival countdown', () => {
    const oct10 = new Date(2026, 9, 10, 12, 0, 0);
    expect(getLocalCalendarDayKey(oct10)).toBe('2026-10-10');
    expect(formatFestivalCalendarDate(oct10)).toContain('2026');

    const upcoming = getNextUpcomingFestival(oct10);
    expect(upcoming).not.toBeNull();
    expect(upcoming?.spec.id).toBe('christmas');
    expect(upcoming?.dateIso).toBe('2026-12-15');
    expect(upcoming?.daysUntil).toBeGreaterThan(0);

    // Birthday nearer than Christmas takes priority in upcoming preview
    const upcomingWithBday = getNextUpcomingFestival(oct10, { birthDate: '2000-10-15' });
    expect(upcomingWithBday?.spec.id).toBe('birthday');
    expect(upcomingWithBday?.daysUntil).toBe(5);

    // When today is already Christmas, next upcoming skips Christmas to New Year
    const dec21 = new Date(2026, 11, 21, 12, 0, 0);
    const nextAfterXmas = getNextUpcomingFestival(dec21);
    expect(nextAfterXmas?.spec.id).toBe('new-year');
    expect(nextAfterXmas?.dateIso).toBe('2026-12-29');

    // Manual preview always resolves immediately regardless of autoEnabled
    expect(
      resolveActiveFestivalTheme({
        autoEnabled: false,
        previewMode: 'imlek',
        now: oct10,
      })?.id
    ).toBe('imlek');
  });

  it('defines CSS-native festival palettes for all 7 themes in src/index.css without inline overrides', () => {
    const css = readRepoFile('src/index.css');
    const themeIds = [
      'islamic',
      'imlek',
      'independence-id',
      'christmas',
      'new-year',
      'birthday',
      'nyepi-waisak',
    ] as const;

    for (const id of themeIds) {
      expect(css).toContain(
        `:root[data-festival-theme="${id}"]:not([data-theme="light"]):not([data-theme="light-editorial"])`
      );
    }
    expect(css).toContain(':root[data-festival-theme="nyepi-waisak"] body::before');

    // Confirm applyFullAppFestivalTheme still keeps inline core tokens clean
    const styleStore = new Map<string, string>();
    const attrStore = new Map<string, string>();
    const origDoc = globalThis.document;
    Object.defineProperty(globalThis, 'document', {
      value: {
        documentElement: {
          setAttribute: (k: string, v: string) => attrStore.set(k, v),
          removeAttribute: (k: string) => attrStore.delete(k),
          style: {
            setProperty: (k: string, v: string) => styleStore.set(k, v),
            removeProperty: (k: string) => {
              styleStore.delete(k);
              return '';
            },
          },
        },
        querySelector: () => null,
        createElement: () => ({ name: '', content: '' }),
        head: { appendChild: () => {} },
      },
      configurable: true,
    });

    try {
      applyFullAppFestivalTheme(getFestivalSpec('islamic'), { surfaceTheme: 'warm' });
      expect(attrStore.get('data-festival-theme')).toBe('islamic');
      expect(styleStore.has('--klyx-bg-base')).toBe(false);
      expect(styleStore.has('--takt-bg')).toBe(false);
      expect(styleStore.get('--klyx-pattern-opacity')).toBe('0.07');
    } finally {
      Object.defineProperty(globalThis, 'document', { value: origDoc, configurable: true });
    }
  });

  it('wires reactive calendarDayKey in App.tsx, static aura fallback in FestivalLiveBackdrop, and live calendar status in Settings', () => {
    const appSrc = readRepoFile('src/App.tsx');
    expect(appSrc).toContain('getLocalCalendarDayKey');
    expect(appSrc).toContain('calendarDayKey');
    expect(appSrc).toContain('visibilitychange');

    const backdropSrc = readRepoFile('src/components/FestivalLiveBackdrop.tsx');
    expect(backdropSrc).toContain('if (!themeId || themeId === \'none\' || docHidden) return null;');
    expect(backdropSrc).toContain('data-festival-motion={active ? \'live\' : \'static\'}');

    const settingsModalSrc = readRepoFile('src/components/SettingsModal.tsx');
    expect(settingsModalSrc).toContain('bg-[var(--klyx-bg-base,#0B0F0C)]');

    const tabSrc = readRepoFile('src/components/settings/AppearancePrivacyTab.tsx');
    expect(tabSrc).toContain('data-festival-calendar-status="true"');
    expect(tabSrc).toContain('getNextUpcomingFestival');
    expect(tabSrc).toContain('Ikuti Kalender');
    expect(tabSrc).toContain('Tema ${swatch.name} diaktifkan di seluruh layar.');
  });
});
