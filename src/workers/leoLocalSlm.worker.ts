/// <reference lib="webworker" />
/**
 * ReFourX v15.5 — Leo On-Device Generative SLM Worker (100% Opt-in, Zero API Key).
 *
 * Supports multi-tier ONNX models via `@huggingface/transformers` (WebGPU + WASM fallback):
 * - qwen25-0.5b (Default recommendation): onnx-community/Qwen2.5-0.5B-Instruct (q4)
 * - qwen25-1.5b (Super Cerdas):           onnx-community/Qwen2.5-1.5B-Instruct (q4)
 * - smollm2-360m (Ultra-Ringan):          HuggingFaceTB/SmolLM2-360M-Instruct (q4)
 *
 * Includes real-time token streaming via TextStreamer (with graceful fallback),
 * instant abort/barge-in handling, and rich context injection.
 */

export const LEO_LOCAL_SLM_MODEL_ID = 'HuggingFaceTB/SmolLM2-360M-Instruct';

export type LeoLocalSlmModelTier = 'qwen25-0.5b' | 'qwen25-1.5b' | 'smollm2-360m';

export interface LeoLocalSlmModelSpec {
  tier: LeoLocalSlmModelTier;
  modelId: string;
  label: string;
  badge: string;
  sizeLabel: string;
  minRamGb: number;
  dtype: 'q4';
  description: string;
}

export const DEFAULT_LEO_SLM_MODEL_TIER: LeoLocalSlmModelTier = 'qwen25-0.5b';

export const LEO_LOCAL_SLM_MODELS: Record<LeoLocalSlmModelTier, LeoLocalSlmModelSpec> = {
  'qwen25-0.5b': {
    tier: 'qwen25-0.5b',
    modelId: 'onnx-community/Qwen2.5-0.5B-Instruct',
    label: 'Qwen2.5 0.5B',
    badge: 'Rekomendasi',
    sizeLabel: '~350 MB',
    minRamGb: 4,
    dtype: 'q4',
    description: 'Fasih Bahasa Indonesia, paham konteks percakapan, dan ringan di WebGPU maupun WASM.',
  },
  'qwen25-1.5b': {
    tier: 'qwen25-1.5b',
    modelId: 'onnx-community/Qwen2.5-1.5B-Instruct',
    label: 'Qwen2.5 1.5B',
    badge: 'Super Cerdas',
    sizeLabel: '~950 MB',
    minRamGb: 6,
    dtype: 'q4',
    description: 'Penalaran & gaya bahasa setara asisten pintar untuk Desktop atau perangkat RAM ≥ 6 GB.',
  },
  'smollm2-360m': {
    tier: 'smollm2-360m',
    modelId: LEO_LOCAL_SLM_MODEL_ID,
    label: 'SmolLM2 360M',
    badge: 'Ultra-Ringan',
    sizeLabel: '~220 MB',
    minRamGb: 2,
    dtype: 'q4',
    description: 'Mode hemat memori untuk perangkat spesifikasi rendah & unduhan paling cepat.',
  },
};

export interface LeoLocalSlmTurn {
  role: 'user' | 'leo';
  text: string;
}

export type LeoLocalSlmRequest =
  | { type: 'load'; requestId: string; modelTier?: LeoLocalSlmModelTier }
  | {
      type: 'generate';
      requestId: string;
      modelTier?: LeoLocalSlmModelTier;
      prompt: string;
      personaStyle: 'akrab' | 'ringkas' | 'hangat';
      nickname?: string | null;
      activeTrackTitle?: string | null;
      activeTrackArtist?: string | null;
      activeLyricSnippet?: string | null;
      topArtists?: string[];
      userFacts?: string[];
      daypart?: string | null;
      knowledgeContext?: string | null;
      recentTurns?: LeoLocalSlmTurn[];
      lang?: 'id-ID' | 'en-US';
      timeoutMs?: number;
    }
  | { type: 'abort'; requestId: string }
  | { type: 'unload'; requestId: string };

export type LeoLocalSlmResponse =
  | {
      type: 'progress';
      requestId: string;
      percent: number;
      stage: string;
      modelTier?: LeoLocalSlmModelTier;
    }
  | {
      type: 'ready';
      requestId: string;
      device: 'webgpu' | 'wasm';
      modelTier: LeoLocalSlmModelTier;
    }
  | {
      type: 'token';
      requestId: string;
      chunk: string;
      accumulated: string;
    }
  | {
      type: 'result';
      requestId: string;
      text: string;
      device: 'webgpu' | 'wasm';
      modelTier: LeoLocalSlmModelTier;
    }
  | {
      type: 'aborted';
      requestId: string;
    }
  | {
      type: 'unloaded';
      requestId: string;
    }
  | {
      type: 'error';
      requestId: string;
      message: string;
    };

type TextGenMessage = { role: 'system' | 'user' | 'assistant'; content: string };

type TextGenCallable = ((
  input: TextGenMessage[] | string,
  options: Record<string, unknown>
) => Promise<
  Array<{
    generated_text?: string | TextGenMessage[];
  }>
>) & {
  tokenizer?: unknown;
  dispose?: () => Promise<void> | void;
};

interface ActiveInterruption {
  interrupt?: () => void;
}

let cachedPipeline: TextGenCallable | null = null;
let cachedTier: LeoLocalSlmModelTier | null = null;
let cachedDevice: 'webgpu' | 'wasm' = 'wasm';
let webgpuRuntimeFailed = false;
let loadPromise: Promise<TextGenCallable> | null = null;
const abortedRequestIds = new Set<string>();
const activeInterruptions = new Map<string, ActiveInterruption>();

function resolveModelSpec(tier?: LeoLocalSlmModelTier): LeoLocalSlmModelSpec {
  if (tier && tier in LEO_LOCAL_SLM_MODELS) {
    return LEO_LOCAL_SLM_MODELS[tier];
  }
  return LEO_LOCAL_SLM_MODELS[DEFAULT_LEO_SLM_MODEL_TIER];
}

async function hasWebGpuSupport(): Promise<boolean> {
  if (webgpuRuntimeFailed) return false;
  try {
    const nav = self.navigator as Navigator & {
      gpu?: { requestAdapter: () => Promise<unknown> };
    };
    if (!nav?.gpu) return false;
    const adapter = await nav.gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

function configureSafeOnnxRuntime(env: Record<string, unknown>): void {
  try {
    const backends = env.backends as
      | { onnx?: { wasm?: { numThreads?: number; proxy?: boolean } } }
      | undefined;
    const wasmCfg = backends?.onnx?.wasm;
    if (wasmCfg) {
      // Prevent SharedArrayBuffer crashes on Safari/iOS, Android WebView, and non-COOP/COEP origins
      const isIsolated = typeof self !== 'undefined' && Boolean((self as unknown as { crossOriginIsolated?: boolean }).crossOriginIsolated);
      if (!isIsolated) {
        wasmCfg.numThreads = 1;
        wasmCfg.proxy = false;
      }
    }
  } catch {
    // Ignore backend config differences across transformers.js versions
  }
}

export function buildWorkerSystemPrompt(
  req: Extract<LeoLocalSlmRequest, { type: 'generate' }>
): string {
  const styleRule =
    req.personaStyle === 'ringkas'
      ? 'Jawab sangat singkat maksimal 1-2 kalimat padat, tanpa basa-basi, langsung ke inti.'
      : req.personaStyle === 'hangat'
        ? 'Jawab hangat, empatik, lembut, dan suportif dalam 2-4 kalimat natural yang tuntas.'
        : 'Jawab akrab, santai, cerdas, dan natural seperti teman ngobrol dalam 2-4 kalimat padat yang tuntas.';
  const langRule =
    req.lang === 'en-US'
      ? 'Reply in crisp natural spoken English without markdown or bullet lists.'
      : 'Jawab dalam Bahasa Indonesia lisan yang fasih dan natural tanpa markdown, tanpa tanda bintang, dan tanpa daftar poin.';
  const trackInfo = req.activeTrackTitle
    ? `Lagu aktif: "${req.activeTrackTitle}"${req.activeTrackArtist ? ` oleh ${req.activeTrackArtist}` : ''}.`
    : 'Belum ada lagu aktif.';
  const lyricInfo = req.activeLyricSnippet
    ? `Cuplikan lirik saat ini: "${req.activeLyricSnippet.slice(0, 180)}".`
    : '';
  const favArtists =
    req.topArtists && req.topArtists.length > 0
      ? `Artis favorit pengguna: ${req.topArtists.slice(0, 3).join(', ')}.`
      : '';
  const factsInfo =
    req.userFacts && req.userFacts.length > 0
      ? `Fakta pengguna yang perlu diingat: ${req.userFacts.slice(0, 6).join('; ')}.`
      : '';
  const daypartInfo = req.daypart ? `Suasana waktu sekarang: ${req.daypart}.` : '';
  const knowledgeInfo = req.knowledgeContext
    ? `Referensi fakta terverifikasi: ${req.knowledgeContext.slice(0, 360)}.`
    : '';
  const userNick = req.nickname ? `Nama panggilan pengguna: ${req.nickname}.` : '';
  const actionRule =
    'Jika pengguna jelas meminta aksi musik/kontrol (putar mood, ambience, pomodoro, EQ, volume, sleep timer, atau mode berkendara), kamu boleh menambahkan maksimal satu baris di akhir: [[ACTION: {"type":"play_mood","mood":"fokus"}]].';

  return [
    'Kamu adalah Leo, asisten suara & teman musik AI lokal 100% on-device di ReFourX.',
    styleRule,
    langRule,
    daypartInfo,
    userNick,
    trackInfo,
    lyricInfo,
    favArtists,
    factsInfo,
    knowledgeInfo,
    actionRule,
    'Jangan tulis awalan "Leo:" atau "Assistant:". Jangan mengarang fakta berbahaya.',
  ]
    .filter(Boolean)
    .join(' ');
}

function stripActionTagForStreamingPreview(raw: string): string {
  return raw
    .replace(/\[\[ACTION:[\s\S]*$/i, '')
    .replace(/^(?:\s*(?:leo|assistant|ai|bot|system|user)\s*:\s*)+/i, '')
    .replace(/[`*_~#>]+/g, '')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trimStart();
}

function cleanWorkerReply(raw: string, personaStyle: 'akrab' | 'ringkas' | 'hangat'): string {
  const actionMatch = raw.match(/\[\[ACTION:\s*(\{[\s\S]*?\})\s*\]\]/i);
  const withoutAction = actionMatch ? raw.replace(actionMatch[0], ' ') : raw;

  const stripped = withoutAction
    .replace(/^(?:\s*(?:leo|assistant|ai|bot|system|user)\s*:\s*)+/i, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[`*_~#>]+/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const maxSentences = personaStyle === 'ringkas' ? 2 : 4;
  const maxChars = personaStyle === 'ringkas' ? 200 : 520;
  const sentences = stripped.match(/[^.!?]+[.!?]?/g)?.map((s) => s.trim()).filter(Boolean) ?? [stripped];
  const baseText = sentences.slice(0, maxSentences).join(' ').trim().slice(0, maxChars).trim();

  if (actionMatch && actionMatch[1]) {
    return `${baseText}\n[[ACTION: ${actionMatch[1].trim()}]]`.trim();
  }
  return baseText;
}

function extractGeneratedReply(output: unknown, fallbackPrompt: string): string {
  if (!Array.isArray(output) || output.length === 0) return '';
  const first = output[0] as { generated_text?: unknown };
  const generated = first?.generated_text;
  if (Array.isArray(generated)) {
    const lastAssistant = [...generated]
      .reverse()
      .find(
        (m): m is TextGenMessage =>
          Boolean(m && typeof m === 'object' && (m as TextGenMessage).role === 'assistant')
      );
    if (lastAssistant?.content) return String(lastAssistant.content).trim();
  }
  if (typeof generated === 'string') {
    const cleaned = generated.startsWith(fallbackPrompt)
      ? generated.slice(fallbackPrompt.length)
      : generated;
    return cleaned.trim();
  }
  return '';
}

async function disposeCachedPipeline(): Promise<void> {
  if (cachedPipeline) {
    try {
      await cachedPipeline.dispose?.();
    } catch {
      // Ignore dispose errors
    }
  }
  cachedPipeline = null;
  cachedTier = null;
  loadPromise = null;
}

async function ensureModelLoaded(
  requestId: string,
  requestedTier?: LeoLocalSlmModelTier
): Promise<{ pipe: TextGenCallable; spec: LeoLocalSlmModelSpec }> {
  const spec = resolveModelSpec(requestedTier);

  if (cachedPipeline && cachedTier === spec.tier) {
    return { pipe: cachedPipeline, spec };
  }

  if (cachedPipeline && cachedTier !== spec.tier) {
    await disposeCachedPipeline();
  }

  if (loadPromise && cachedTier === spec.tier) {
    const pipe = await loadPromise;
    return { pipe, spec };
  }

  cachedTier = spec.tier;
  loadPromise = (async () => {
    const webgpu = await hasWebGpuSupport();
    cachedDevice = webgpu ? 'webgpu' : 'wasm';

    const { env, pipeline } = await import('@huggingface/transformers');
    env.allowLocalModels = false;
    env.useBrowserCache = true;
    configureSafeOnnxRuntime(env as unknown as Record<string, unknown>);

    const buildProgressCallback = (deviceLabel: 'webgpu' | 'wasm') => {
      const progressMap = new Map<string, number>();
      return (info: { status?: string; progress?: number; file?: string }) => {
        const key = info.file || 'model';
        if (typeof info.progress === 'number' && Number.isFinite(info.progress)) {
          progressMap.set(key, Math.max(0, Math.min(100, info.progress)));
        } else if (info.status === 'ready') {
          progressMap.set(key, 100);
        }
        const values = [...progressMap.values()];
        const avg =
          values.length > 0
            ? Math.round(values.reduce((acc, v) => acc + v, 0) / values.length)
            : 0;
        self.postMessage({
          type: 'progress',
          requestId,
          modelTier: spec.tier,
          percent: info.status === 'ready' ? 100 : avg,
          stage:
            info.status === 'ready'
              ? `${spec.label} siap (${deviceLabel.toUpperCase()})`
              : `Mengunduh ${spec.label} (${info.file || `${spec.dtype}`})`,
        } satisfies LeoLocalSlmResponse);
      };
    };

    try {
      const pipe = await pipeline('text-generation', spec.modelId, {
        device: cachedDevice,
        dtype: spec.dtype,
        progress_callback: buildProgressCallback(cachedDevice),
      });
      cachedPipeline = pipe as unknown as TextGenCallable;
      return cachedPipeline;
    } catch (firstErr) {
      // Automatic cross-device fallback: if WebGPU fails (missing shader-f16, driver crash, GPU OOM),
      // switch cleanly to single-thread-safe WASM without failing the user.
      if (cachedDevice === 'webgpu') {
        webgpuRuntimeFailed = true;
        cachedDevice = 'wasm';
        self.postMessage({
          type: 'progress',
          requestId,
          modelTier: spec.tier,
          percent: 15,
          stage: `WebGPU tidak stabil di perangkat ini — beralih ke mode WASM (${spec.label})...`,
        } satisfies LeoLocalSlmResponse);
        const wasmPipe = await pipeline('text-generation', spec.modelId, {
          device: 'wasm',
          dtype: spec.dtype,
          progress_callback: buildProgressCallback('wasm'),
        });
        cachedPipeline = wasmPipe as unknown as TextGenCallable;
        return cachedPipeline;
      }
      throw firstErr;
    }
  })();

  try {
    const pipe = await loadPromise;
    return { pipe, spec };
  } catch (err) {
    cachedTier = null;
    throw err;
  } finally {
    loadPromise = null;
  }
}

if (typeof self !== 'undefined') {
  self.onmessage = async (event: MessageEvent<LeoLocalSlmRequest>) => {
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'abort') {
    abortedRequestIds.add(msg.requestId);
    const activeInterrupt = activeInterruptions.get(msg.requestId);
    if (activeInterrupt) {
      try {
        activeInterrupt.interrupt?.();
      } catch {
        // Ignore stopping criteria interrupt error
      }
      activeInterruptions.delete(msg.requestId);
    }
    if (abortedRequestIds.size > 32) {
      const oldest = abortedRequestIds.values().next().value;
      if (oldest) abortedRequestIds.delete(oldest);
    }
    self.postMessage({
      type: 'aborted',
      requestId: msg.requestId,
    } satisfies LeoLocalSlmResponse);
    return;
  }

  if (msg.type === 'unload') {
    await disposeCachedPipeline();
    self.postMessage({
      type: 'unloaded',
      requestId: msg.requestId,
    } satisfies LeoLocalSlmResponse);
    return;
  }

  if (msg.type === 'load') {
    try {
      const { spec } = await ensureModelLoaded(msg.requestId, msg.modelTier);
      self.postMessage({
        type: 'ready',
        requestId: msg.requestId,
        device: cachedDevice,
        modelTier: spec.tier,
      } satisfies LeoLocalSlmResponse);
    } catch (err) {
      self.postMessage({
        type: 'error',
        requestId: msg.requestId,
        message: err instanceof Error ? err.message : 'Gagal memuat otak lokal Leo.',
      } satisfies LeoLocalSlmResponse);
    }
    return;
  }

  if (msg.type === 'generate') {
    const timeoutMs = Math.max(4_000, Math.min(28_000, msg.timeoutMs ?? 18_000));
    try {
      const { pipe, spec } = await ensureModelLoaded(msg.requestId, msg.modelTier);
      if (abortedRequestIds.has(msg.requestId)) {
        abortedRequestIds.delete(msg.requestId);
        return;
      }

      const messages: TextGenMessage[] = [
        { role: 'system', content: buildWorkerSystemPrompt(msg) },
        ...(msg.recentTurns || []).slice(-6).map((t) => ({
          role: t.role === 'leo' ? ('assistant' as const) : ('user' as const),
          content: t.text.slice(0, 260),
        })),
        { role: 'user', content: msg.prompt.slice(0, 420) },
      ];

      let streamedRaw = '';
      const genOptions: Record<string, unknown> = {
        max_new_tokens: msg.personaStyle === 'ringkas' ? 96 : 180,
        temperature: 0.62,
        do_sample: true,
        top_p: 0.9,
        repetition_penalty: 1.12,
      };

      // Attach TextStreamer & InterruptableStoppingCriteria gracefully when supported
      try {
        const transformersMod = (await import('@huggingface/transformers')) as Record<string, unknown>;
        const TextStreamerCtor = transformersMod.TextStreamer as
          | (new (
              tokenizer: unknown,
              options: { skip_prompt?: boolean; skip_special_tokens?: boolean; callback_function?: (chunk: string) => void }
            ) => unknown)
          | undefined;
        const InterruptableCtor = transformersMod.InterruptableStoppingCriteria as
          | (new () => ActiveInterruption)
          | undefined;

        if (typeof InterruptableCtor === 'function') {
          const stopping = new InterruptableCtor();
          activeInterruptions.set(msg.requestId, stopping);
          genOptions.stopping_criteria = [stopping];
        }

        if (typeof TextStreamerCtor === 'function' && pipe.tokenizer) {
          genOptions.streamer = new TextStreamerCtor(pipe.tokenizer, {
            skip_prompt: true,
            skip_special_tokens: true,
            callback_function: (chunk: string) => {
              if (abortedRequestIds.has(msg.requestId)) {
                activeInterruptions.get(msg.requestId)?.interrupt?.();
                return;
              }
              if (!chunk) return;
              streamedRaw += chunk;
              const visibleAccumulated = stripActionTagForStreamingPreview(streamedRaw);
              if (visibleAccumulated) {
                self.postMessage({
                  type: 'token',
                  requestId: msg.requestId,
                  chunk,
                  accumulated: visibleAccumulated,
                } satisfies LeoLocalSlmResponse);
              }
            },
          });
        }
      } catch {
        // Fallback smoothly to non-streaming generation if TextStreamer is unavailable
      }

      let timer: ReturnType<typeof setTimeout> | null = null;
      const runInference = async (activePipe: TextGenCallable) => {
        const genPromise = activePipe(messages, genOptions);
        const timeoutPromise = new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => {
            activeInterruptions.get(msg.requestId)?.interrupt?.();
            reject(new Error('LEO_SLM_TIMEOUT'));
          }, timeoutMs);
        });
        try {
          return await Promise.race([genPromise, timeoutPromise]);
        } finally {
          if (timer) {
            clearTimeout(timer);
            timer = null;
          }
        }
      };

      let rawOutput: unknown;
      try {
        rawOutput = await runInference(pipe);
      } catch (genErr) {
        const errMsg = genErr instanceof Error ? genErr.message : '';
        if (
          cachedDevice === 'webgpu' &&
          errMsg !== 'LEO_SLM_TIMEOUT' &&
          !abortedRequestIds.has(msg.requestId)
        ) {
          // GPU driver crashed mid-inference -> dispose, lock to WASM, and retry once cleanly
          webgpuRuntimeFailed = true;
          await disposeCachedPipeline();
          const { pipe: wasmPipe } = await ensureModelLoaded(msg.requestId, msg.modelTier);
          streamedRaw = '';
          delete genOptions.streamer;
          rawOutput = await runInference(wasmPipe);
        } else {
          throw genErr;
        }
      }
      activeInterruptions.delete(msg.requestId);

      if (abortedRequestIds.has(msg.requestId)) {
        abortedRequestIds.delete(msg.requestId);
        return;
      }

      const rawText = extractGeneratedReply(rawOutput, msg.prompt) || streamedRaw;
      const reply = cleanWorkerReply(rawText, msg.personaStyle);
      if (!reply) {
        throw new Error('LEO_SLM_EMPTY');
      }
      self.postMessage({
        type: 'result',
        requestId: msg.requestId,
        text: reply,
        device: cachedDevice,
        modelTier: spec.tier,
      } satisfies LeoLocalSlmResponse);
    } catch (err) {
      activeInterruptions.delete(msg.requestId);
      if (abortedRequestIds.has(msg.requestId)) {
        abortedRequestIds.delete(msg.requestId);
        return;
      }
      self.postMessage({
        type: 'error',
        requestId: msg.requestId,
        message: err instanceof Error ? err.message : 'LEO_SLM_FAILED',
      } satisfies LeoLocalSlmResponse);
    }
  }
  };
}
