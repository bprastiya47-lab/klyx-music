import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVoiceXController } from '../../features/v10/voiceBot/voiceEngine';
import { speakVoiceFeedback } from '../../features/v10/voiceBot/voiceFeedback';
import { recommendLeoSlmModelTier, runOnDeviceSlm } from '../../features/v10/voiceBot/leoSlmClient';
import { loadLeoMemory } from '../../features/v10/voiceBot/leoMemory';

const ROOT = process.cwd();
const readSrc = (relPath: string) => readFileSync(path.join(ROOT, relPath), 'utf8');

describe('v16.5 Cross-Device & Leo AI Resilience', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('un-ducks audio cleanly when SpeechRecognition is unsupported (iOS Safari / Firefox / Electron)', () => {
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      addEventListener: () => {},
      removeEventListener: () => {},
    });

    const duckEvents: boolean[] = [];
    const statuses: string[] = [];
    const errors: string[] = [];

    const controller = createVoiceXController({
      onStatusChange: (s) => statuses.push(s),
      onTranscript: () => {},
      onIntent: async () => {},
      onDuckAudio: (d) => duckEvents.push(d),
      onError: (e) => errors.push(e),
    });

    controller.triggerActiveListening('id-ID');

    expect(duckEvents[0]).toBe(true);
    expect(duckEvents[duckEvents.length - 1]).toBe(false);
    expect(statuses).toContain('error');
    expect(errors.length).toBeGreaterThan(0);

    controller.dispose();
  });

  it('always un-ducks audio when submitTextCommand intent throws', async () => {
    const duckEvents: boolean[] = [];
    const controller = createVoiceXController({
      onStatusChange: () => {},
      onTranscript: () => {},
      onIntent: async () => {
        throw new Error('simulated_intent_failure');
      },
      onDuckAudio: (d) => duckEvents.push(d),
      onError: () => {},
    });

    await controller.submitTextCommand('putar lagu santai');

    expect(duckEvents[0]).toBe(true);
    expect(duckEvents[duckEvents.length - 1]).toBe(false);

    controller.dispose();
  });

  it('caps echoGuardUntilMs instead of using Number.MAX_SAFE_INTEGER permanent deadlock', () => {
    const src = readSrc('src/features/v10/voiceBot/voiceEngine.ts');
    expect(src).not.toContain('Number.MAX_SAFE_INTEGER');
    expect(src).toMatch(/echoGuardUntilMs\s*=\s*speaking\s*\?\s*Date\.now\(\)\s*\+\s*18_000/);
  });

  it('fires onStart at most once and guarantees onEnd on speechSynthesis playback', async () => {
    let onStartCount = 0;
    let onEndCount = 0;

    class FakeUtterance {
      lang = '';
      rate = 1;
      volume = 1;
      pitch = 1;
      voice: SpeechSynthesisVoice | null = null;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(public text: string) {}
    }

    const fakeSynth = {
      paused: true,
      cancel: vi.fn(),
      resume: vi.fn(),
      getVoices: () => [],
      speak: (u: FakeUtterance) => {
        u.onstart?.();
        u.onend?.();
      },
    };

    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
    vi.stubGlobal('window', {
      speechSynthesis: fakeSynth,
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
    });

    await speakVoiceFeedback('Halo Leo siap membantu', 'id-ID', {
      onStart: () => {
        onStartCount += 1;
      },
      onEnd: () => {
        onEndCount += 1;
      },
    });

    expect(onStartCount).toBe(1);
    expect(onEndCount).toBe(1);
    expect(fakeSynth.resume).toHaveBeenCalledTimes(1);
  });

  it('recommends lightweight SmolLM2 360M on iOS/Safari devices where deviceMemory is absent', () => {
    const rec = recommendLeoSlmModelTier({
      deviceMemoryGb: null,
      hasWebGpu: false,
      isIos: true,
    });
    expect(rec.recommendedTier).toBe('smollm2-360m');
  });

  it('rejects cleanly with LEO_WORKER_UNAVAILABLE when Web Worker is missing', async () => {
    vi.stubGlobal('Worker', undefined);
    await expect(
      runOnDeviceSlm('halo leo', loadLeoMemory(), null, 'id-ID')
    ).rejects.toThrow('LEO_WORKER_UNAVAILABLE');
  });

  it('enforces WebGPU -> WASM fallback and single-thread ONNX WASM guard when not crossOriginIsolated', () => {
    const workerSrc = readSrc('src/workers/leoLocalSlm.worker.ts');
    expect(workerSrc).toContain('configureSafeOnnxRuntime');
    expect(workerSrc).toContain('crossOriginIsolated');
    expect(workerSrc).toContain('wasmCfg.numThreads = 1');
    expect(workerSrc).toContain('webgpuRuntimeFailed = true');
  });

  it('handles worker crash events cleanly in leoSlmClient without hanging forever', () => {
    const clientSrc = readSrc('src/features/v10/voiceBot/leoSlmClient.ts');
    expect(clientSrc).toContain("addEventListener('error', onWorkerError)");
    expect(clientSrc).toContain("addEventListener('messageerror', onWorkerMessageError)");
    expect(clientSrc).toContain('resetCrashedWorker');
  });

  it('uses apiUrl() for cross-device API endpoints (Leo knowledge & SourceStatusView)', () => {
    const knowledgeSrc = readSrc('src/features/v10/voiceBot/leoKnowledgeGrounding.ts');
    expect(knowledgeSrc).toContain('apiUrl(`/api/leo/knowledge?');
    const statusSrc = readSrc('src/components/SourceStatusView.tsx');
    expect(statusSrc).toContain("fetch(apiUrl('/api/health')");
  });

  it('never applies CSS filter directly to :root (preserves position: fixed across devices) and keeps overflow-x fallback', () => {
    const css = readSrc('src/index.css');
    expect(css).not.toMatch(/:root\[data-reduce-glare="true"\]\s*\{[^}]*filter:/);
    expect(css).not.toMatch(/:root\[data-night-comfort="true"\]\s*\{[^}]*filter:/);
    expect(css).toContain('@supports not (overflow-x: clip)');
  });

  it('keeps LeoLogo video media-session-safe with decoder stall fallback', () => {
    const logoSrc = readSrc('src/features/v10/voiceBot/LeoLogo.tsx');
    expect(logoSrc).toContain('disablePictureInPicture');
    expect(logoSrc).toContain('disableRemotePlayback');
    expect(logoSrc).toContain('readyState < 2');
  });

  it('contains zero broken Tailwind arbitrary shadow classes with unescaped spaces', () => {
    for (const rel of [
      'src/features/v10/voiceBot/VoiceOrbOverlay.tsx',
      'src/components/SearchView.tsx',
      'src/components/SocialHubView.tsx',
    ]) {
      const content = readSrc(rel);
      expect(content).not.toMatch(/shadow-\[[^\]]*rgba\([^)]*\s/);
    }
  });
});
