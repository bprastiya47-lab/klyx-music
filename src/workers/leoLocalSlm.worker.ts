/// <reference lib="webworker" />
/**
 * ReFourX v13 — Leo On-Device Generative SLM Worker (100% Opt-in, Zero API Key).
 *
 * Loads `HuggingFaceTB/SmolLM2-360M-Instruct` (quantized q4) via `@huggingface/transformers`
 * using WebGPU with automatic WASM fallback. Runs strictly inside the user's device only when
 * the user explicitly enables "Otak Generatif Lokal (Beta)" in Settings.
 */

export const LEO_LOCAL_SLM_MODEL_ID = 'HuggingFaceTB/SmolLM2-360M-Instruct';

export interface LeoLocalSlmTurn {
  role: 'user' | 'leo';
  text: string;
}

export type LeoLocalSlmRequest =
  | { type: 'load'; requestId: string }
  | {
      type: 'generate';
      requestId: string;
      prompt: string;
      personaStyle: 'akrab' | 'ringkas' | 'hangat';
      nickname?: string | null;
      activeTrackTitle?: string | null;
      activeTrackArtist?: string | null;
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
    }
  | {
      type: 'ready';
      requestId: string;
      device: 'webgpu' | 'wasm';
    }
  | {
      type: 'result';
      requestId: string;
      text: string;
      device: 'webgpu' | 'wasm';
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

type TextGenCallable = (
  input: TextGenMessage[] | string,
  options: Record<string, unknown>
) => Promise<
  Array<{
    generated_text?: string | TextGenMessage[];
  }>
>;

interface DisposablePipeline {
  dispose?: () => Promise<void> | void;
}

let cachedPipeline: (TextGenCallable & DisposablePipeline) | null = null;
let cachedDevice: 'webgpu' | 'wasm' = 'wasm';
let loadPromise: Promise<TextGenCallable & DisposablePipeline> | null = null;
const abortedRequestIds = new Set<string>();

async function hasWebGpuSupport(): Promise<boolean> {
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

function buildSystemPrompt(req: Extract<LeoLocalSlmRequest, { type: 'generate' }>): string {
  const styleRule =
    req.personaStyle === 'ringkas'
      ? 'Jawab sangat singkat maksimal 1-2 kalimat padat, tanpa basa-basi, langsung ke inti.'
      : req.personaStyle === 'hangat'
        ? 'Jawab hangat, empatik, lembut, dan suportif dalam 2-3 kalimat natural.'
        : 'Jawab akrab, santai, cerdas, dan natural seperti teman ngobrol dalam 2-3 kalimat.';
  const langRule =
    req.lang === 'en-US'
      ? 'Reply in crisp natural spoken English without markdown or bullet lists.'
      : 'Jawab dalam Bahasa Indonesia lisan yang natural tanpa markdown, tanpa tanda bintang, dan tanpa daftar poin.';
  const trackInfo = req.activeTrackTitle
    ? `Lagu aktif: "${req.activeTrackTitle}"${req.activeTrackArtist ? ` oleh ${req.activeTrackArtist}` : ''}.`
    : 'Belum ada lagu aktif.';
  const userNick = req.nickname ? `Nama panggilan pengguna: ${req.nickname}.` : '';
  return [
    'Kamu adalah Leo, asisten suara & teman musik AI lokal 100% on-device di ReFourX.',
    styleRule,
    langRule,
    trackInfo,
    userNick,
    'Jangan tulis awalan "Leo:" atau "Assistant:". Jangan mengarang fakta berbahaya.',
  ]
    .filter(Boolean)
    .join(' ');
}

function cleanWorkerReply(raw: string, personaStyle: 'akrab' | 'ringkas' | 'hangat'): string {
  const stripped = raw
    .replace(/^(?:\s*(?:leo|assistant|ai|bot|system|user)\s*:\s*)+/i, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[`*_~#>]+/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const maxSentences = personaStyle === 'ringkas' ? 2 : 3;
  const sentences = stripped.match(/[^.!?]+[.!?]?/g)?.map((s) => s.trim()).filter(Boolean) ?? [stripped];
  return sentences.slice(0, maxSentences).join(' ').trim().slice(0, personaStyle === 'ringkas' ? 200 : 340);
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

async function ensureModelLoaded(requestId: string): Promise<TextGenCallable & DisposablePipeline> {
  if (cachedPipeline) return cachedPipeline;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    const webgpu = await hasWebGpuSupport();
    cachedDevice = webgpu ? 'webgpu' : 'wasm';

    const { env, pipeline } = await import('@huggingface/transformers');
    env.allowLocalModels = false;
    env.useBrowserCache = true;

    const progressMap = new Map<string, number>();

    const pipe = await pipeline('text-generation', LEO_LOCAL_SLM_MODEL_ID, {
      device: cachedDevice,
      dtype: 'q4',
      progress_callback: (info: { status?: string; progress?: number; file?: string }) => {
        const key = info.file || 'model';
        if (typeof info.progress === 'number' && Number.isFinite(info.progress)) {
          progressMap.set(key, Math.max(0, Math.min(100, info.progress)));
        } else if (info.status === 'ready') {
          progressMap.set(key, 100);
        }
        const values = [...progressMap.values()];
        const avg = values.length > 0
          ? Math.round(values.reduce((acc, v) => acc + v, 0) / values.length)
          : 0;
        self.postMessage({
          type: 'progress',
          requestId,
          percent: info.status === 'ready' ? 100 : avg,
          stage:
            info.status === 'ready'
              ? `Otak generatif lokal Leo siap (${cachedDevice.toUpperCase()})`
              : `Mengunduh model on-device (${info.file || 'SmolLM2-360M q4'})`,
        } satisfies LeoLocalSlmResponse);
      },
    });

    cachedPipeline = pipe as unknown as TextGenCallable & DisposablePipeline;
    return cachedPipeline;
  })();

  try {
    return await loadPromise;
  } finally {
    loadPromise = null;
  }
}

self.onmessage = async (event: MessageEvent<LeoLocalSlmRequest>) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'abort') {
    abortedRequestIds.add(msg.requestId);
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
    try {
      await cachedPipeline?.dispose?.();
    } catch {
      // Ignore dispose errors
    }
    cachedPipeline = null;
    loadPromise = null;
    self.postMessage({
      type: 'unloaded',
      requestId: msg.requestId,
    } satisfies LeoLocalSlmResponse);
    return;
  }

  if (msg.type === 'load') {
    try {
      await ensureModelLoaded(msg.requestId);
      self.postMessage({
        type: 'ready',
        requestId: msg.requestId,
        device: cachedDevice,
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
    const timeoutMs = Math.max(3_000, Math.min(20_000, msg.timeoutMs ?? 12_000));
    try {
      const pipe = await ensureModelLoaded(msg.requestId);
      const messages: TextGenMessage[] = [
        { role: 'system', content: buildSystemPrompt(msg) },
        ...(msg.recentTurns || []).slice(-4).map((t) => ({
          role: t.role === 'leo' ? ('assistant' as const) : ('user' as const),
          content: t.text.slice(0, 220),
        })),
        { role: 'user', content: msg.prompt.slice(0, 320) },
      ];

      let timer: ReturnType<typeof setTimeout> | null = null;
      const genPromise = pipe(messages, {
        max_new_tokens: 96,
        temperature: 0.6,
        do_sample: true,
        top_p: 0.9,
        repetition_penalty: 1.12,
      });
      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('LEO_SLM_TIMEOUT')), timeoutMs);
      });

      const rawOutput = await Promise.race([genPromise, timeoutPromise]);
      if (timer) clearTimeout(timer);

      if (abortedRequestIds.has(msg.requestId)) {
        abortedRequestIds.delete(msg.requestId);
        return;
      }

      const reply = cleanWorkerReply(extractGeneratedReply(rawOutput, msg.prompt), msg.personaStyle);
      if (!reply) {
        throw new Error('LEO_SLM_EMPTY');
      }
      self.postMessage({
        type: 'result',
        requestId: msg.requestId,
        text: reply,
        device: cachedDevice,
      } satisfies LeoLocalSlmResponse);
    } catch (err) {
      self.postMessage({
        type: 'error',
        requestId: msg.requestId,
        message: err instanceof Error ? err.message : 'LEO_SLM_FAILED',
      } satisfies LeoLocalSlmResponse);
    }
  }
};
