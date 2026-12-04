import { apiUrl } from '../lib/api';
import type { Track } from '../types/music';

export type ListenLayerId = 'acoustid' | 'speech-lrclib' | 'audd';

export interface ListenDiagnosticEntry {
  layer: ListenLayerId;
  label: string;
  status: 'available' | 'unavailable' | 'matched' | 'no-match' | 'error';
  reason: string;
  elapsedMs: number;
}

export interface LyricCandidate {
  title: string;
  artist: string;
  album?: string;
  snippet?: string;
  score: number;
}

export interface ListenPipelineResult {
  matched: boolean;
  topCandidates: LyricCandidate[];
  tracks: Track[];
  diagnostics: ListenDiagnosticEntry[];
  matchedMethod?: ListenLayerId | 'catalog';
}

export interface SampleValidationResult {
  valid: boolean;
  reason?: string;
}

/**
 * Rejects recordings that are too short (< 1.5s) or effectively silent (< -52 dBFS).
 */
export function validateAudioSample(
  durationSec: number,
  peakDb: number
): SampleValidationResult {
  if (!Number.isFinite(durationSec) || durationSec < 1.5) {
    return {
      valid: false,
      reason: 'Rekaman terlalu singkat (minimal 1,5 detik). Dekatkan mikrofon ke sumber suara.',
    };
  }
  if (!Number.isFinite(peakDb) || peakDb < -52) {
    return {
      valid: false,
      reason: 'Sinyal suara terlalu sunyi (< -52 dB). Pastikan musik terdengar jelas.',
    };
  }
  return { valid: true };
}

/**
 * Jaro-Winkler string similarity (0..1) for ranking lyric/title candidates cleanly on-device.
 */
export function jaroWinklerSimilarity(aRaw: string, bRaw: string): number {
  const a = aRaw.toLowerCase().trim();
  const b = bRaw.toLowerCase().trim();
  if (!a || !b) return 0;
  if (a === b) return 1;

  const matchDist = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const aMatches = new Array<boolean>(a.length).fill(false);
  const bMatches = new Array<boolean>(b.length).fill(false);

  let matches = 0;
  for (let i = 0; i < a.length; i++) {
    const start = Math.max(0, i - matchDist);
    const end = Math.min(i + matchDist + 1, b.length);
    for (let j = start; j < end; j++) {
      if (bMatches[j] || a[i] !== b[j]) continue;
      aMatches[i] = true;
      bMatches[j] = true;
      matches++;
      break;
    }
  }
  if (matches === 0) return 0;

  let t = 0;
  let k = 0;
  for (let i = 0; i < a.length; i++) {
    if (!aMatches[i]) continue;
    while (!bMatches[k]) k++;
    if (a[i] !== b[k]) t++;
    k++;
  }
  const transpositions = t / 2;

  const jaro =
    (matches / a.length + matches / b.length + (matches - transpositions) / matches) / 3;

  let prefix = 0;
  const maxPrefix = Math.min(4, a.length, b.length);
  for (let i = 0; i < maxPrefix; i++) {
    if (a[i] === b[i]) prefix++;
    else break;
  }

  return jaro + prefix * 0.1 * (1 - jaro);
}

export interface RawLrclibItem {
  trackName?: string;
  artistName?: string;
  albumName?: string;
  plainLyrics?: string | null;
}

/**
 * Ranks LRCLIB results against a spoken/typed lyric phrase using Jaro-Winkler + phrase overlap,
 * returning the top 3 distinct candidates.
 */
export function rankLyricCandidates(
  query: string,
  items: RawLrclibItem[],
  topN = 3
): LyricCandidate[] {
  const cleanQ = query.trim().toLowerCase();
  if (cleanQ.length < 3) return [];
  const words = cleanQ
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  const seen = new Set<string>();
  const scored: LyricCandidate[] = [];

  for (const item of items) {
    if (!item.trackName || !item.artistName) continue;
    const key = `${item.trackName.toLowerCase()}::${item.artistName.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const titleArtist = `${item.trackName} ${item.artistName}`;
    const lyrics = (item.plainLyrics || '').toLowerCase();
    const jwTitle = jaroWinklerSimilarity(cleanQ, titleArtist);

    let bestLineScore = 0;
    let snippet: string | undefined;
    if (item.plainLyrics) {
      const lines = item.plainLyrics.split('\n').map((l) => l.trim()).filter(Boolean);
      for (const line of lines) {
        const lineLower = line.toLowerCase();
        const exactBoost = lineLower.includes(cleanQ) ? 0.35 : 0;
        const lineSim = jaroWinklerSimilarity(cleanQ, lineLower) + exactBoost;
        if (lineSim > bestLineScore) {
          bestLineScore = lineSim;
          snippet = line.slice(0, 110);
        }
      }
    }

    const corpus = `${titleArtist.toLowerCase()} ${lyrics}`;
    const wordHits = words.length > 0 ? words.filter((w) => corpus.includes(w)).length / words.length : 0;
    const score = Math.min(1, Math.max(jwTitle, bestLineScore) * 0.65 + wordHits * 0.35);

    scored.push({
      title: item.trackName.trim(),
      artist: item.artistName.trim(),
      album: item.albumName?.trim() || undefined,
      snippet,
      score: Number(score.toFixed(3)),
    });
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, topN);
}

/**
 * Classifies microphone permission errors cleanly without throwing or crashing.
 */
export function formatMicPermissionError(err: unknown): {
  message: string;
  permanentlyDenied: boolean;
} {
  const name = err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message : String(err || '');
  if (name === 'NotAllowedError' || /denied|permission/i.test(msg)) {
    return {
      message:
        'Izin mikrofon ditolak. Aktifkan izin mikrofon di pengaturan browser/perangkat, atau ketik penggalan lirik di bawah.',
      permanentlyDenied: true,
    };
  }
  if (name === 'NotFoundError' || /no.*device/i.test(msg)) {
    return {
      message: 'Mikrofon tidak ditemukan pada perangkat ini. Gunakan pencarian lewat lirik.',
      permanentlyDenied: false,
    };
  }
  return {
    message: 'Gagal membuka mikrofon saat ini. Coba lagi atau ketik penggalan lirik.',
    permanentlyDenied: false,
  };
}

export interface ListenCapabilities {
  acoustIdServerReady: boolean;
  auddServerReady: boolean;
  speechRecognitionAvailable: boolean;
  chromaprintWasmAvailable: boolean;
}

export async function probeListenCapabilities(): Promise<ListenCapabilities> {
  const speechRecognitionAvailable =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
        (window as unknown as Record<string, unknown>).webkitSpeechRecognition
    );

  let acoustIdServerReady = false;
  let auddServerReady = false;

  try {
    const res = await fetch(apiUrl('/api/health/sources'));
    if (res.ok) {
      const data = (await res.json()) as {
        sources?: Array<{ id?: string; status?: string }>;
      };
      for (const s of data.sources || []) {
        if (s.id === 'acoustid' && s.status === 'ok') acoustIdServerReady = true;
        if (s.id === 'audd' && s.status === 'ok') auddServerReady = true;
      }
    }
  } catch {
    // Keep conservative false defaults
  }

  return {
    acoustIdServerReady,
    auddServerReady,
    speechRecognitionAvailable,
    chromaprintWasmAvailable: false, // LGPL Chromaprint-WASM build optional (documented in docs/LICENSES.md)
  };
}

export async function runThreeLayerListen(options: {
  transcript?: string;
  acoustIdFingerprint?: { fingerprint: string; duration: number } | null;
  capabilities: ListenCapabilities;
  fetchLrclib?: (query: string) => Promise<RawLrclibItem[]>;
  runAudD?: () => Promise<{ matched: boolean; title?: string; artist?: string; tracks?: Track[] }>;
}): Promise<ListenPipelineResult> {
  const diagnostics: ListenDiagnosticEntry[] = [];

  // Layer 1: On-device Chromaprint -> AcoustID (free)
  const l1Start = Date.now();
  if (options.acoustIdFingerprint && options.capabilities.acoustIdServerReady) {
    try {
      const res = await fetch(apiUrl('/api/recognize/acoustid'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(options.acoustIdFingerprint),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          matched?: boolean;
          title?: string;
          artist?: string;
          tracks?: Track[];
        };
        if (data.matched && data.title) {
          diagnostics.push({
            layer: 'acoustid',
            label: 'Lapis 1 · AcoustID (Gratis)',
            status: 'matched',
            reason: `Cocok: ${data.title}`,
            elapsedMs: Date.now() - l1Start,
          });
          return {
            matched: true,
            topCandidates: [{ title: data.title, artist: data.artist || 'Unknown', score: 1 }],
            tracks: data.tracks || [],
            diagnostics,
            matchedMethod: 'acoustid',
          };
        }
      }
      diagnostics.push({
        layer: 'acoustid',
        label: 'Lapis 1 · AcoustID (Gratis)',
        status: 'no-match',
        reason: 'Sidik jari belum cocok di basis data AcoustID',
        elapsedMs: Date.now() - l1Start,
      });
    } catch {
      diagnostics.push({
        layer: 'acoustid',
        label: 'Lapis 1 · AcoustID (Gratis)',
        status: 'error',
        reason: 'Gagal menghubungi endpoint AcoustID',
        elapsedMs: Date.now() - l1Start,
      });
    }
  } else {
    diagnostics.push({
      layer: 'acoustid',
      label: 'Lapis 1 · AcoustID (Gratis)',
      status: 'unavailable',
      reason: !options.capabilities.chromaprintWasmAvailable
        ? 'Chromaprint-WASM opsional tidak aktif — lanjut ke Lapis 2'
        : 'ACOUSTID_API_KEY belum disetel di server',
      elapsedMs: Date.now() - l1Start,
    });
  }

  // Layer 2: Speech/Lyric Phrase -> LRCLIB + Jaro-Winkler top 3 candidates (free, works everywhere)
  const l2Start = Date.now();
  const phrase = (options.transcript || '').trim();
  if (phrase.length >= 3) {
    try {
      const fetcher =
        options.fetchLrclib ||
        (async (q: string) => {
          const r = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`);
          if (!r.ok) return [];
          return (await r.json()) as RawLrclibItem[];
        });
      const rawItems = await fetcher(phrase);
      const ranked = rankLyricCandidates(phrase, rawItems, 3);
      if (ranked.length > 0) {
        diagnostics.push({
          layer: 'speech-lrclib',
          label: 'Lapis 2 · Lirik LRCLIB + Jaro-Winkler',
          status: 'matched',
          reason: `${ranked.length} kandidat ditemukan (skor terbaik ${Math.round(ranked[0].score * 100)}%)`,
          elapsedMs: Date.now() - l2Start,
        });
        return {
          matched: true,
          topCandidates: ranked,
          tracks: [],
          diagnostics,
          matchedMethod: 'speech-lrclib',
        };
      }
      diagnostics.push({
        layer: 'speech-lrclib',
        label: 'Lapis 2 · Lirik LRCLIB + Jaro-Winkler',
        status: 'no-match',
        reason: 'Tidak ada potongan lirik yang cocok di LRCLIB',
        elapsedMs: Date.now() - l2Start,
      });
    } catch {
      diagnostics.push({
        layer: 'speech-lrclib',
        label: 'Lapis 2 · Lirik LRCLIB + Jaro-Winkler',
        status: 'error',
        reason: 'Gagal menghubungi LRCLIB',
        elapsedMs: Date.now() - l2Start,
      });
    }
  } else {
    diagnostics.push({
      layer: 'speech-lrclib',
      label: 'Lapis 2 · Lirik LRCLIB + Jaro-Winkler',
      status: options.capabilities.speechRecognitionAvailable ? 'available' : 'unavailable',
      reason: 'Belum ada transkrip suara; ketik potongan lirik secara manual',
      elapsedMs: Date.now() - l2Start,
    });
  }

  // Layer 3: Optional AudD (ONLY invoked if server configured AUDD_API_TOKEN)
  const l3Start = Date.now();
  if (options.capabilities.auddServerReady && options.runAudD) {
    try {
      const audd = await options.runAudD();
      if (audd.matched && audd.title) {
        diagnostics.push({
          layer: 'audd',
          label: 'Lapis 3 · AudD (Opsional)',
          status: 'matched',
          reason: `Cocok: ${audd.title}`,
          elapsedMs: Date.now() - l3Start,
        });
        return {
          matched: true,
          topCandidates: [{ title: audd.title, artist: audd.artist || 'Unknown', score: 1 }],
          tracks: audd.tracks || [],
          diagnostics,
          matchedMethod: 'audd',
        };
      }
      diagnostics.push({
        layer: 'audd',
        label: 'Lapis 3 · AudD (Opsional)',
        status: 'no-match',
        reason: 'Tidak ditemukan kecocokan di AudD',
        elapsedMs: Date.now() - l3Start,
      });
    } catch {
      diagnostics.push({
        layer: 'audd',
        label: 'Lapis 3 · AudD (Opsional)',
        status: 'error',
        reason: 'Gagal menghubungi AudD',
        elapsedMs: Date.now() - l3Start,
      });
    }
  }

  return {
    matched: false,
    topCandidates: [],
    tracks: [],
    diagnostics,
  };
}
