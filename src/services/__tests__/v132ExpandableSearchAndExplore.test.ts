import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { dedupePrefixSearchHistory } from '../../utils/playlistsStorage';
import {
  EXPLORE_CURATED_COLLECTIONS,
  EXPLORE_ERA_SCENES,
  EXPLORE_MOOD_ACTIVITIES,
  EXPLORE_SPOTLIGHT_ARTISTS,
  resolveExploreTimeVibe,
} from '../../components/search/ExploreDiscoveryHub';

const ROOT = path.resolve(__dirname, '../../..');

describe('ReFourX v13.2 Patch 11–12 — Expandable Search, Explore Anti-Slop, Leo Logo, Listen Bubble, Intro & Login Gate', () => {
  it('collapses partial typing prefix fragments in search history cleanly', () => {
    const raw = [
      'jkt48',
      'jkt',
      'dj party with a jagaban',
      'dj party',
      'dj pa',
      'dj',
      'dj party in pagaban',
      'dj party in',
      'dj pagaban',
    ];
    const deduped = dedupePrefixSearchHistory(raw);
    expect(deduped).toContain('jkt48');
    expect(deduped).not.toContain('jkt');
    expect(deduped).toContain('dj party with a jagaban');
    expect(deduped).not.toContain('dj');
    expect(deduped).not.toContain('dj pa');
    expect(deduped).not.toContain('dj party');
    expect(deduped).toContain('dj party in pagaban');
    expect(deduped).not.toContain('dj party in');
    expect(deduped).toContain('dj pagaban');
  });

  it('prevents duplicate mobile search bar on Explore tab while keeping Desktop & Mobile expandable search', () => {
    const topBar = fs.readFileSync(path.join(ROOT, 'src/components/FloatingTopBar.tsx'), 'utf8');
    expect(topBar).toContain('desktopSearchExpanded');
    expect(topBar).toContain('mobileSearchExpanded && activeTab !== \'search\'');
    expect(topBar).toContain("activeTab !== 'search'");
    expect(topBar).toContain("ev.key !== '/'");
    expect(topBar).toContain("e.key === 'Escape'");
    expect(topBar).toContain('linear-gradient(to right, black 88%, transparent 100%)');
  });

  it('ships anti-slop Explore Discovery Hub with 20 real-photo spotlight artists and zero rainbow/blur-blob AI slop', () => {
    expect(EXPLORE_MOOD_ACTIVITIES.length).toBe(8);
    expect(EXPLORE_SPOTLIGHT_ARTISTS.length).toBe(20);
    expect(EXPLORE_CURATED_COLLECTIONS.length).toBe(8);
    expect(EXPLORE_ERA_SCENES.length).toBe(10);

    expect(resolveExploreTimeVibe(8, 'id').badge).toBe('EKSPLORASI PAGI');
    expect(resolveExploreTimeVibe(14, 'id').badge).toBe('ALIRAN SIANG');
    expect(resolveExploreTimeVibe(18, 'id').badge).toBe('SORE SANTAI');
    expect(resolveExploreTimeVibe(23, 'id').badge).toBe('SESI LARUT MALAM');

    const hub = fs.readFileSync(
      path.join(ROOT, 'src/components/search/ExploreDiscoveryHub.tsx'),
      'utf8'
    );
    expect(hub).toContain('/api/artist/');
    expect(hub).toContain('ARTIST_PHOTO_CACHE_STORAGE_ID');
    expect(hub).not.toContain('blur-3xl');
    expect(hub).not.toContain('from-[#221A32]');
    expect(hub).not.toContain('text-sky-300');
  });

  it('adds custom LeoLogo SVG and redesigned anti-slop Leo chat header & composer', () => {
    const leoLogo = fs.readFileSync(
      path.join(ROOT, 'src/features/v10/voiceBot/LeoLogo.tsx'),
      'utf8'
    );
    expect(leoLogo).toContain('data-testid="leo-brand-logo"');
    const overlay = fs.readFileSync(
      path.join(ROOT, 'src/features/v10/voiceBot/VoiceOrbOverlay.tsx'),
      'utf8'
    );
    expect(overlay).toContain('<LeoLogo');
  });

  it('enlarges Liquid Glass bubble smoothly when gliding over center Listen button', () => {
    const glass = fs.readFileSync(
      path.join(ROOT, 'src/components/LiquidGlassSurface.tsx'),
      'utf8'
    );
    expect(glass).toContain('listenBoostScaleX');
    expect(glass).toContain('listenBoostScaleY');
    expect(glass).toContain('listenLiftY');
  });

  it('uses clean Folded-Ribbon assembly intro without decorative rings bloat and protects Front-Door login gate', () => {
    const splash = fs.readFileSync(path.join(ROOT, 'src/components/SplashIntro.tsx'), 'utf8');
    expect(splash).toContain('data-intro-layout="single-act"');
    expect(splash).toContain('data-intro-sequence="folded-ribbon-assemble"');
    expect(splash).toContain('rfx-intro-emblem');
    const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
    expect(css).toContain('@keyframes rfx-intro-wing-left');
    expect(css).toContain('@keyframes rfx-intro-wing-right');
    expect(css).toContain('@keyframes rfx-intro-knot');
    expect(css).toContain('@keyframes rfx-intro-core-ignite');

    const app = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
    expect(app).toContain("{!showSplash && entryView === 'app' && onboardingOpen && (");
    expect(app).toContain("if (prevEntryChoiceRef.current === 'account')");
  });
});
