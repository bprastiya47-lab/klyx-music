import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ARTIST_CURTAIN_ENTER_MS,
  ARTIST_DEPTH_EXIT_MS,
  captureApertureOrigin,
  ELASTIC_PLAYER_DURATION_S,
  ELASTIC_PLAYER_EASE,
  getElasticArtworkMotionProps,
  getElasticPlayerMotionProps,
  getTabTransitionDirection,
  OPTICAL_APERTURE_DURATION_MS,
  PRISM_DECK_DURATION_MS,
  REDUCED_MOTION_CROSSFADE_MS,
  SONIC_CARD_COLLAPSE_MS,
  SONIC_CURTAIN_SPLIT_MS,
} from '../../components/transitions/RefourxPageTransition';

const ROOT = path.resolve(__dirname, '../../..');

describe('ReFourX v16.2 — Signature Kinetic Transitions (GPU-Only, Mobile Anti-Flicker)', () => {
  it('computes directional Prism Deck tab vectors, aperture origins, and Elastic Spring Morph configs accurately', () => {
    // Auto direction by tab index: home(0) < search(1) < playlists(2) < social(3) < offline(4)
    expect(getTabTransitionDirection('home', 'search')).toBe('forward');
    expect(getTabTransitionDirection('search', 'offline')).toBe('forward');
    expect(getTabTransitionDirection('offline', 'home')).toBe('backward');
    expect(getTabTransitionDirection('playlists', 'search')).toBe('backward');

    // Exact signature timing contracts
    expect(OPTICAL_APERTURE_DURATION_MS).toBe(460);
    expect(SONIC_CARD_COLLAPSE_MS).toBe(220);
    expect(SONIC_CURTAIN_SPLIT_MS).toBe(360);
    expect(PRISM_DECK_DURATION_MS).toBe(280);
    expect(ARTIST_CURTAIN_ENTER_MS).toBe(300);
    expect(ARTIST_DEPTH_EXIT_MS).toBe(220);
    expect(REDUCED_MOTION_CROSSFADE_MS).toBe(120);

    // Elastic Spring Morph curve for Dynamic Island <-> Fullscreen Player / Lyrics
    expect(ELASTIC_PLAYER_EASE).toEqual([0.32, 1.18, 0.52, 1]);
    expect(ELASTIC_PLAYER_DURATION_S).toBe(0.34);

    const normalPlayer = getElasticPlayerMotionProps(false);
    expect(normalPlayer.transition).toEqual({
      duration: 0.34,
      ease: [0.32, 1.18, 0.52, 1],
    });
    const reducedPlayer = getElasticPlayerMotionProps(true);
    expect(reducedPlayer.transition).toEqual({ duration: 0.12 });

    const normalArtwork = getElasticArtworkMotionProps(false);
    expect(normalArtwork.initial).toMatchObject({ scale: 0.84 });
    expect(normalArtwork.animate).toMatchObject({ scale: 1 });

    // Aperture origin falls back cleanly to viewport center when no event supplied
    expect(captureApertureOrigin(null)).toEqual({ xPct: 50, yPct: 50 });
  });

  it('wires Optical Aperture Wipe (Onboarding -> Login) and Shutter Reveal + Sonic Horizon Split (Login -> Beranda with 0 blank frames)', () => {
    const onboardingSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/onboarding/LiquidOnboarding.tsx'),
      'utf8'
    );
    const entrySrc = fs.readFileSync(path.join(ROOT, 'src/components/EntryGateScreen.tsx'), 'utf8');
    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
    const transitionSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/transitions/RefourxPageTransition.tsx'),
      'utf8'
    );

    // 1. Optical Aperture Wipe
    expect(onboardingSrc).toContain('OpticalApertureWipeOverlay');
    expect(onboardingSrc).toContain('captureApertureOrigin');
    expect(transitionSrc).toContain('border-[1.5px] border-[#F5F7FA]/40');
    expect(transitionSrc).toContain('data-testid="rfx-optical-aperture-wipe"');

    // 1B. Login Shutter Reveal
    expect(entrySrc).toContain('LoginShutterBorder');
    expect(entrySrc).toContain('rfx-shutter-card-enter');

    // 2. Sonic Horizon Split (0 blank frame pre-rendered workspace + dual curtains + 1.03->1.0 land)
    expect(entrySrc).toContain('SonicHorizonSplitCurtain');
    expect(entrySrc).toContain('rfx-sonic-card-collapse');
    expect(entrySrc).toContain('onHorizonSplitStart');
    expect(appSrc).toContain('onHorizonSplitStart={() => setHorizonSplitActive(true)}');
    expect(appSrc).toContain('rfx-horizon-workspace-land');
    expect(transitionSrc).toContain('rfx-horizon-frequency-line');
    expect(transitionSrc).toContain('rfx-horizon-curtain-top');
    expect(transitionSrc).toContain('rfx-horizon-curtain-bottom');
  });

  it('wires 3D Perspective Prism Deck Glide, Artist Curtain Elevation + 6-row Parallax Cascade + Depth Pull-Back, and Elastic Player Morph', () => {
    const navSrc = fs.readFileSync(path.join(ROOT, 'src/hooks/useAppNavigation.ts'), 'utf8');
    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
    const artistSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/ArtistProfileView.tsx'),
      'utf8'
    );
    const playlistSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/PlaylistsView.tsx'),
      'utf8'
    );
    const playerSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/DynamicIslandPlayer.tsx'),
      'utf8'
    );
    const lyricsSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/LyricsFullscreenView.tsx'),
      'utf8'
    );

    // 3. Prism Deck Glide + Mobile Freeze-Blur Trick
    expect(navSrc).toContain('getTabTransitionDirection');
    expect(navSrc).toContain('isTabTransitioning');
    expect(navSrc).toContain('exitingTab');
    expect(navSrc).toContain('closeArtistWithTransition');
    expect(appSrc).toContain('<PrismDeckPanel');
    expect(appSrc).toContain('accentRgb={player.ambientColor}');

    // 4. Artist & Playlist Curtain Elevation + 6-row stagger cap + Depth Pull-Back
    expect(appSrc).toContain('<DetailCurtainContainer');
    expect(appSrc).toContain('exiting={artistExiting}');
    expect(artistSrc).toContain('rfx-artist-curtain-hero');
    expect(artistSrc).toContain('idx < 6 ? \'rfx-stagger-item \' : \'\'');
    expect(playlistSrc).toContain('DetailCurtainContainer');
    expect(playlistSrc).toContain('rfx-artist-curtain-hero');

    // 4B. Elastic Spring Morph on DynamicIslandPlayer & LyricsFullscreenView
    expect(playerSrc).toContain('getElasticPlayerMotionProps');
    expect(playerSrc).toContain('getElasticArtworkMotionProps');
    expect(lyricsSrc).toContain('getElasticPlayerMotionProps');
  });

  it('enforces strict GPU-only CSS keyframes (zero filter: blur() in page transitions), mobile 1.2deg prism cap, and 120ms reduced-motion crossfade', () => {
    const cssSrc = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
    const marker = 'ReFourX Signature Kinetic Transitions';
    const startIdx = cssSrc.indexOf(marker);
    expect(startIdx).toBeGreaterThan(-1);
    const commentStart = cssSrc.lastIndexOf('/*', startIdx);
    const transitionBlock = cssSrc.slice(commentStart).replace(/\/\*[\s\S]*?\*\//g, '');

    // Zero blur() animated during page transitions
    expect(transitionBlock).not.toContain('filter: blur(');

    // Optical Aperture Wipe, Sonic Horizon Split, Prism Deck 3D & Mobile 1.2deg cap, Curtain Elevation, Reduced Motion 120ms
    expect(transitionBlock).toContain('clip-path: circle(0%');
    expect(transitionBlock).toContain('clip-path: circle(155%');
    expect(transitionBlock).toContain('cubic-bezier(0.76, 0, 0.24, 1)');
    expect(transitionBlock).toContain('perspective(1200px)');
    expect(transitionBlock).toContain('--rfx-prism-out-deg: 1.2deg');
    expect(transitionBlock).toContain('--rfx-prism-in-deg: 1.2deg');
    expect(transitionBlock).toContain('opacity: 0.14');
    expect(transitionBlock).toContain('clip-path: inset(0 0 100% 0 round 24px)');
    expect(transitionBlock).toContain('scale(0.96)');
    expect(transitionBlock).toContain('rfx-reduced-crossfade-in 120ms');
    expect(transitionBlock).toContain('rfx-reduced-crossfade-out 120ms');
  });
});
