import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  LEO_REVEAL_VIDEO_PATH,
  resolveLeoRevealVideoSrc,
} from '../../features/v10/voiceBot/LeoLogo';

const ROOT = path.resolve(__dirname, '../../..');

describe('ReFourX v15 — Smooth ReFourX + Leo AI Front Intro & Video Leo Siaga', () => {
  it('bundles the dark Leo AI reveal video asset in tracked public/brand (never gitignored assets/aistudio)', () => {
    const rel = LEO_REVEAL_VIDEO_PATH.replace(/^\/+/, '');
    expect(rel.startsWith('brand/')).toBe(true);
    expect(rel).not.toContain('assets/aistudio');
    const full = path.join(ROOT, 'public', rel);
    expect(fs.existsSync(full)).toBe(true);
    expect(fs.statSync(full).size).toBeGreaterThan(100_000);
    expect(resolveLeoRevealVideoSrc()).toBe(LEO_REVEAL_VIDEO_PATH);
  });

  it('replaces Leo Siaga trigger, drawer header, and welcome orb with Leo AI video while keeping SVG mark fallback', () => {
    const leoLogoSrc = fs.readFileSync(
      path.join(ROOT, 'src/features/v10/voiceBot/LeoLogo.tsx'),
      'utf8'
    );
    expect(leoLogoSrc).toContain(LEO_REVEAL_VIDEO_PATH);
    expect(leoLogoSrc).toContain('<video');
    expect(leoLogoSrc).toContain('data-leo-media="video"');
    expect(leoLogoSrc).toContain('data-leo-media="svg-mark"');
    expect(leoLogoSrc).toContain('data-testid="leo-brand-logo"');
    expect(leoLogoSrc).toContain('onError={() => setVideoFailed(true)}');

    const overlaySrc = fs.readFileSync(
      path.join(ROOT, 'src/features/v10/voiceBot/VoiceOrbOverlay.tsx'),
      'utf8'
    );
    expect(overlaySrc).toContain('Leo Siaga');
    expect(overlaySrc).toContain('variant="video"');
    expect(overlaySrc).toContain('variant="mark"');
  });

  it('adds Leo AI act with Supported Leo AI underneath and removes full-screen clip-path jank from ReFourX intro', () => {
    const splashSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/SplashIntro.tsx'),
      'utf8'
    );
    expect(splashSrc).toContain('Supported Leo AI');
    expect(splashSrc).toContain('data-testid="refourx-intro-leo-stage"');
    expect(splashSrc).toContain('data-testid="refourx-intro-leo-video"');
    expect(splashSrc).toContain('data-testid="refourx-intro-supported-leo"');
    expect(splashSrc).toContain('resolveLeoRevealVideoSrc()');
    expect(splashSrc).toContain('startFallbackTimer');
    expect(splashSrc).toContain('beginSmoothExit');

    const cssSrc = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
    expect(cssSrc).toContain('transform-box: view-box;');
    expect(cssSrc).toContain('@keyframes rfx-intro-leo-stage-in');
    expect(cssSrc).toContain('.rfx-intro-shell--exiting');
    expect(cssSrc).not.toContain('will-change: opacity, clip-path');

    // Leo AI act is active in full, short, and reduced modes with instant SVG base under video
    expect(splashSrc).toContain("hasLeoAct = mode !== 'off'");
    expect(splashSrc).toContain('leoVideoReady');
    expect(splashSrc).toContain('onLoadedData={() => setLeoVideoReady(true)}');
    expect(splashSrc).toContain("mixBlendMode: 'screen'");
    expect(splashSrc).toContain('frameless');

    // Floating trigger renders pure circular video orb without visible "Leo Siaga" text label
    const overlaySrc = fs.readFileSync(
      path.join(ROOT, 'src/features/v10/voiceBot/VoiceOrbOverlay.tsx'),
      'utf8'
    );
    expect(overlaySrc).not.toContain("{screenOffStandbyActive ? 'Leo Layar Mati' : 'Leo Siaga'}");
  });

  it('elevates FestivalLiveBackdrop ornaments above Beranda (z-[32]) while keeping z-[1] aura and upgrading all 7 themes', () => {
    const backdropSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/FestivalLiveBackdrop.tsx'),
      'utf8'
    );
    const scenesSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/festival/FestivalThemeScenes.tsx'),
      'utf8'
    );
    const homeSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/HomeView.tsx'),
      'utf8'
    );

    expect(backdropSrc).toContain('z-[1]');
    expect(backdropSrc).toContain('z-[32]');
    expect(backdropSrc).toContain('pointer-events-none');
    expect(backdropSrc).toContain("animationDelay: '-2.2s'");
    expect(backdropSrc).toContain('data-festival-aura={themeId}');
    expect(backdropSrc).toContain('data-festival-live={themeId}');

    // All 7 themes upgraded in FestivalThemeScenes + FestivalLiveBackdrop
    expect(scenesSrc).toContain('FestivalAuraLayer');
    expect(scenesSrc).toContain('NewYearScene');
    expect(scenesSrc).toContain('IslamicScene');
    expect(scenesSrc).toContain('ImlekScene');
    expect(scenesSrc).toContain('IndependenceScene');
    expect(scenesSrc).toContain('NyepiWaisakScene');
    expect(scenesSrc).toContain('BirthdayScene');

    // HomeView no longer paints an opaque background over the festival aura
    expect(homeSrc).not.toContain('bg-[var(--klyx-bg-base,#0B0F0C)]');
  });

  it('keeps Beranda and all primary views full-width edge-to-edge without clipping seams', () => {
    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
    const homeSrc = fs.readFileSync(path.join(ROOT, 'src/components/HomeView.tsx'), 'utf8');
    const followedSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/home/FollowedArtistsSection.tsx'),
      'utf8'
    );
    const searchSrc = fs.readFileSync(path.join(ROOT, 'src/components/SearchView.tsx'), 'utf8');
    const playlistsSrc = fs.readFileSync(path.join(ROOT, 'src/components/PlaylistsView.tsx'), 'utf8');
    const offlineSrc = fs.readFileSync(path.join(ROOT, 'src/components/OfflineDeckView.tsx'), 'utf8');
    const socialSrc = fs.readFileSync(path.join(ROOT, 'src/components/SocialHubView.tsx'), 'utf8');
    const artistSrc = fs.readFileSync(path.join(ROOT, 'src/components/ArtistProfileView.tsx'), 'utf8');

    expect(appSrc).toContain('min-h-[100dvh] w-full max-w-[100vw]');
    expect(appSrc).toContain('overflow-x-clip');
    expect(homeSrc).toContain('-mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8');
    expect(followedSrc).toContain('-mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8');
    expect(searchSrc).toContain('w-full min-w-0');
    expect(playlistsSrc).toContain('w-full min-w-0');
    expect(offlineSrc).toContain('w-full min-w-0');
    expect(socialSrc).toContain('w-full min-w-0');
    expect(artistSrc).toContain('w-full min-w-0');
  });
});

