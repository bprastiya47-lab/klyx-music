import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  hasWakeWord,
  parseVoiceIntent,
} from '../../features/v10/voiceBot/intentParser';
import {
  loadAutoListenFollowUpEnabled,
  VOICE_AUTOLISTEN_STORAGE_KEY,
} from '../../features/v10/voiceBot/voiceEngine';

const ROOT = process.cwd();

function readText(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('v12.2 Voice X strict wake-word, silent VAD, smart music intent, Studio, Theme, Logo & Widgets', () => {
  describe('1. Voice X strict wake-word & auto-listen default', () => {
    it('recognizes explicit wake words including standalone X / Eks and rejects plain hello', () => {
      expect(hasWakeWord('Hello X')).toBe(true);
      expect(hasWakeWord('Halo X')).toBe(true);
      expect(hasWakeWord('Hai X')).toBe(true);
      expect(hasWakeWord('X')).toBe(true);
      expect(hasWakeWord('Eks')).toBe(true);
      expect(hasWakeWord('X putar lagu Indonesia Raya')).toBe(true);

      expect(hasWakeWord('hello')).toBe(false);
      expect(hasWakeWord('halo apa kabar')).toBe(false);
      expect(hasWakeWord('putarkan lagu tulus')).toBe(false);
    });

    it('parses standalone X / Hello X as wake_only', () => {
      const a = parseVoiceIntent('X');
      expect(a.type).toBe('wake_only');
      expect(a.hadWakeWord).toBe(true);

      const b = parseVoiceIntent('Hello X');
      expect(b.type).toBe('wake_only');
      expect(b.hadWakeWord).toBe(true);
    });

    it('defaults auto-listen follow-up to false so X does not loop endlessly without being called', () => {
      try {
        window.localStorage.removeItem(VOICE_AUTOLISTEN_STORAGE_KEY);
      } catch {
        // ignore in non-DOM environments
      }
      expect(loadAutoListenFollowUpEnabled()).toBe(false);
    });
  });

  describe('2. Smart music intent parsing & Android silent VAD standby', () => {
    it('routes natural song requests directly to play_song instead of curhat/casual chat', () => {
      const cases: Array<[string, string]> = [
        ['lagu indonesia raya', 'indonesia raya'],
        ['Hello X putar lagu Indonesia Raya', 'indonesia raya'],
        ['Tolong carikan lagu Indonesia Raya', 'indonesia raya'],
        ['setel hati-hati di jalan', 'hati-hati di jalan'],
        ['dengerin komang raim laode', 'komang raim laode'],
        ['puterin lagu monokrom tulus', 'monokrom tulus'],
        ['song starboy the weeknd', 'starboy the weeknd'],
        ['X setel dewa 19 kangen', 'dewa 19 kangen'],
      ];

      for (const [input, expectedQuery] of cases) {
        const parsed = parseVoiceIntent(input);
        expect(parsed.type).toBe('play_song');
        expect((parsed.query || '').toLowerCase()).toContain(expectedQuery);
      }
    });

    it('does not hijack playback for non-song pronouns like "lagu ini"', () => {
      const parsed = parseVoiceIntent('lagu apa ini');
      expect(parsed.type).toBe('identify_current');
    });

    it('uses silent AudioRecord VAD gate and TTS guard in ReFourXVoiceService.java without 500ms polling', () => {
      const java = readText('native/android/ReFourXVoiceService.java');
      expect(java).toContain('runSilentVadLoop');
      expect(java).toContain('startSilentVadLoop');
      expect(java).toContain('AudioRecord');
      expect(java).toContain('ttsSpeaking');
      expect(java).toContain('STANDBY_POST_CAPTURE_COOLDOWN_MS');
      expect(java).toContain('(?:x|eks)');
      expect(java).not.toContain('QUIET_RESTART_DELAY_MS');
    });
  });

  describe('3. Full-screen Studio layout', () => {
    it('renders KlyxStudioModal across the full 100dvh viewport without clamping canvas height to 620px', () => {
      const studio = readText('src/components/KlyxStudioModal.tsx');
      expect(studio).toContain('h-[100dvh]');
      expect(studio).toContain('min-h-[100dvh]');
      expect(studio).not.toContain('max-h-[620px]');
    });
  });

  describe('4. Theme Atelier & visible live festival backdrop', () => {
    it('renders FestivalLiveBackdrop cleanly behind content at z-[1] with immediate Santa sleigh & 3 reindeer', () => {
      const backdrop = readText('src/components/FestivalLiveBackdrop.tsx');
      expect(backdrop).toContain('z-[1]');
      expect(backdrop).toContain("animationDelay: '-2.2s'");
      expect(backdrop).toContain('pointer-events-none');
    });

    it('uses visual obsidian swatches instead of redundant select dropdown in SettingsModal', () => {
      const settings = readText('src/components/SettingsModal.tsx');
      expect(settings).not.toContain('FESTIVAL_PREVIEW_OPTIONS');
      expect(settings).toContain('Animasi Tema Hidup');
      expect(settings).toContain('Miniature Live Palette + Vector Figure Canvas');
    });
  });

  describe('5. ReFourX Sculptural Folded-Ribbon X logo & upgraded Android Obsidian Glass widgets', () => {
    it('ships the updated Sculptural Folded-Ribbon X vector mark & adaptive launcher foreground', () => {
      const markSvg = readText('public/brand/mark.svg');
      const adaptiveFg = readText('native/android/res/drawable/ic_launcher_foreground.xml');
      expect(markSvg).toContain('sculptural-folded-ribbon-x');
      expect(markSvg).toContain('#C8D0CA');
      expect(markSvg).toContain('#F4F7F4');
      expect(markSvg).toContain('#C4F135');
      expect(adaptiveFg).toContain('#C4F135');
      expect(adaptiveFg).toContain('#F4F7F4');
    });

    it('includes rounded cover art helper and new Obsidian Glass widget drawables registered in patch-android.mjs', () => {
      const helperJava = readText('native/android/widgets/ReFourXWidgetHelper.java');
      const playerXml = readText('native/android/res/layout/widget_refourx_player.xml');
      const lyricsXml = readText('native/android/res/layout/widget_refourx_lyrics.xml');
      const patchAndroid = readText('scripts/patch-android.mjs');

      expect(helperJava).toContain('toRoundedBitmap');
      expect(helperJava).toContain('BitmapShader');
      expect(playerXml).toContain('refourx_widget_play_btn_bg');
      expect(playerXml).toContain('refourx_widget_ctrl_pill_bg');
      expect(lyricsXml).toContain('widget_lyrics_aura_strip');

      for (const file of [
        'refourx_widget_play_btn_bg.xml',
        'refourx_widget_ctrl_pill_bg.xml',
        'ic_widget_play_dark.xml',
        'ic_widget_pause_dark.xml',
      ]) {
        expect(patchAndroid).toContain(`'${file}'`);
        expect(
          fs.existsSync(path.join(ROOT, 'native/android/res/drawable', file))
        ).toBe(true);
      }
    });
  });
});
