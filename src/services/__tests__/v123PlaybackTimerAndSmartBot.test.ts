import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildTrackArtworkCandidates } from '../../components/TrackArtwork';
import { cleanLyricQueryTitle } from '../lyrics/match';
import { parseVoiceIntent } from '../../features/v10/voiceBot/intentParser';
import { generateCurhatReply } from '../../features/v10/voiceBot/curhatEngine';
import { buildVoiceConfirmationText } from '../../features/v10/voiceBot/voiceFeedback';

const ROOT = process.cwd();

function readText(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('v12.3 Overall Song Playback/Timer/Art/Lyrics Fix & Responsive Accurate Bot X', () => {
  describe('1. Song playback transition, timer anti-stuck & Firefox iframe safety', () => {
    it('tracks activeChannel as reactive state, resets isPlaying & dedupes ended events in useAudioPlayer', () => {
      const hook = readText('src/hooks/useAudioPlayer.ts');
      expect(hook).toContain("const [activeChannel, setActiveChannel] = useState<'dsp' | 'direct' | 'youtube' | 'native'>('dsp')");
      expect(hook).toContain('endedHandledForReqIdRef');
      expect(hook).toContain('serverDirectStreamCooldownUntilRef');
      expect(hook).toContain('if (activeChannel !== \'youtube\' || (!isPlaying && !isLoading)) return;');
      expect(hook).toContain("ytContainerRef.current.style.opacity = '0';");
      expect(hook).toContain('ytPlayerRef.current.pauseVideo();');
      expect(hook).toContain('clamped >= totalDur - 0.5');
    });
  });

  describe('2. Cover art resilience & truncated YouTube title lyrics cleanup', () => {
    it('extracts YouTube videoId even from embedded thumbnail URLs and includes sddefault/hqdefault fallbacks', () => {
      const candidates = buildTrackArtworkCandidates(
        {
          id: 'custom-123',
          artworkUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg',
          source: 'youtube',
        },
        true
      );
      expect(candidates).toContain('https://i.ytimg.com/vi/dQw4w9WgXcQ/sddefault.jpg');
      expect(candidates).toContain('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
      expect(candidates).toContain('https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg');
    });

    it('detects 120x90 YouTube stub placeholders and synchronously resets candidate index in TrackArtwork', () => {
      const artworkSrc = readText('src/components/TrackArtwork.tsx');
      expect(artworkSrc).toContain('el.naturalWidth <= 120');
      expect(artworkSrc).toContain('trackArtSignature');
    });

    it('strips truncated unclosed "(Official Video Klip..." noise for clean lyrics matching', () => {
      expect(
        cleanLyricQueryTitle('KARTONYONO MEDOT JANJI (Official Video Klip...', 'Denny Caknan')
      ).toBe('KARTONYONO MEDOT JANJI');
      expect(
        cleanLyricQueryTitle('Hati-Hati di Jalan [Official Music Video] | Tulus', 'Tulus')
      ).toBe('Hati-Hati di Jalan');
    });
  });

  describe('3. Responsive, sharp, zero-ngaco Voice Bot X', () => {
    it('understands natural polite Indonesian & English transport commands without falling into casual chat', () => {
      expect(parseVoiceIntent('tolong skip lagu ini dong').type).toBe('next');
      expect(parseVoiceIntent('ganti lagu dong').type).toBe('next');
      expect(parseVoiceIntent('matiin lagunya dulu').type).toBe('pause');
      expect(parseVoiceIntent('pause sebentar ya').type).toBe('pause');
      expect(parseVoiceIntent('lanjutin lagunya dong').type).toBe('play');
      expect(parseVoiceIntent('ulang dari awal dong').type).toBe('repeat_track');
      expect(parseVoiceIntent('suka banget sama lagu ini').type).toBe('like');
      expect(parseVoiceIntent('kencengin suaranya dong').type).toBe('volume_up');
      expect(parseVoiceIntent('pelanin suaranya dikit').type).toBe('volume_down');
    });

    it('parses exact volume, playback speed, shuffle, repeat, whats_next, and tell_time accurately', () => {
      const vol50 = parseVoiceIntent('volume 50 persen');
      expect(vol50.type).toBe('volume_set');
      expect(vol50.volumePercent).toBe(50);

      const volHalf = parseVoiceIntent('volume setengah');
      expect(volHalf.type).toBe('volume_set');
      expect(volHalf.volumePercent).toBe(50);

      const speed125 = parseVoiceIntent('kecepatan 1.25');
      expect(speed125.type).toBe('set_speed');
      expect(speed125.playbackRate).toBe(1.25);

      const speedNormal = parseVoiceIntent('kecepatan normal');
      expect(speedNormal.type).toBe('set_speed');
      expect(speedNormal.playbackRate).toBe(1);

      expect(parseVoiceIntent('acak lagu dong').type).toBe('toggle_shuffle');
      expect(parseVoiceIntent('ulang terus lagu ini').type).toBe('cycle_repeat');
      expect(parseVoiceIntent('lagu selanjutnya apa').type).toBe('whats_next');
      expect(parseVoiceIntent('jam berapa sekarang').type).toBe('tell_time');
      expect(parseVoiceIntent('what time is it').type).toBe('tell_time');
    });

    it('never lies about queuing 5 songs during casual chat and handles mic tests & corrections smartly', () => {
      for (let i = 0; i < 6; i++) {
        const casual = generateCurhatReply('lagi santai aja nih ngopi', 'id-ID', 'casual_chat');
        expect(casual.replyText.toLowerCase()).not.toContain('5 lagu');
      }

      const micTest = generateCurhatReply('tes 1 2 3', 'id-ID');
      expect(micTest.replyText.toLowerCase()).toContain('jelas');

      const correction = generateCurhatReply('kok ngaco sih salah lagu', 'id-ID');
      expect(correction.replyText.toLowerCase()).toContain('maaf');
    });

    it('cleans raw YouTube suffixes when speaking song confirmations', () => {
      const spoken = buildVoiceConfirmationText('play_song', 'id-ID', {
        found: true,
        trackTitle: 'KARTONYONO MEDOT JANJI (Official Video Klip) | DC MUSIK',
        trackArtist: 'Denny Caknan',
      });
      expect(spoken).toBe('Memutar KARTONYONO MEDOT JANJI oleh Denny Caknan.');
    });

    it('uses snappy settle timers in voiceEngine.ts and faster silent VAD onset in ReFourXVoiceService.java', () => {
      const voiceEngine = readText('src/features/v10/voiceBot/voiceEngine.ts');
      const javaVoice = readText('native/android/ReFourXVoiceService.java');
      expect(voiceEngine).toContain('const settleMs = isInstantTransport ? 550 : 1500;');
      expect(voiceEngine).not.toContain(', 1800);');
      expect(javaVoice).toContain('VAD_TRIGGER_CONSECUTIVE_FRAMES = 3;');
      expect(javaVoice).toContain('stripPoliteFillers');
    });
  });
});
