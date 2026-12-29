import { apiUrl } from '../../../lib/api';
import type { SyncedLyricLine, Track } from '../../../types/music';
import { readSafeStorage, writeSafeStorage } from '../../../utils/safeStorage';
import { detectSevereDistress } from './curhatEngine';
import type { VoiceCommandLanguage } from './intentParser';
import { answerDeepLyricQuestion, answerListeningStats } from './leoCatalogRag';
import { answerMiniKnowledgeQuestion } from './leoMiniKnowledge';

const ONLINE_KNOWLEDGE_STORAGE_KEY = 'refourx_v155_leo_online_knowledge_v1';

export function loadLeoOnlineKnowledgeEnabled(): boolean {
  const raw = readSafeStorage(ONLINE_KNOWLEDGE_STORAGE_KEY);
  if (raw === '0') return false;
  return true; // Default ON (respects offline & extraDataSaver automatically)
}

export function saveLeoOnlineKnowledgeEnabled(enabled: boolean): boolean {
  writeSafeStorage(ONLINE_KNOWLEDGE_STORAGE_KEY, enabled ? '1' : '0');
  return enabled;
}

export type LeoKnowledgeSourceLabel = 'Pintar Lokal' | 'Lirik Aktif' | 'Wikipedia';

export interface LeoKnowledgeAnswer {
  answer: string;
  sourceLabel: LeoKnowledgeSourceLabel;
  sourceUrl?: string;
  title?: string;
  tier: 'calculator_or_unit' | 'local_dictionary' | 'deep_lyric_rag' | 'stats_rag' | 'wikipedia';
}

export interface LeoKnowledgeFetchResponse {
  ok?: boolean;
  found?: boolean;
  title?: string;
  extract?: string;
  sourceLabel?: string;
  sourceUrl?: string;
  lang?: 'id' | 'en';
}

const FACTUAL_QUERY_RE =
  /\b(?:siapa\s+(?:itu|sih)?|apa\s+(?:itu|sih|artinya|makna|definisi|perbedaan)|bedanya\s+.+\s+(?:dan|dengan|sama|vs)|kapan\s+.+\s+(?:berdiri|dibentuk|rilis|dirilis|lahir|ditemukan|terjadi)|jelaskan\s+(?:tentang|apa)|ceritakan\s+sejarah|sejarah\s+(?:dari|tentang)?|kenapa\s+|mengapa\s+|who\s+is\s+|what\s+is\s+|when\s+was\s+|explain\s+|difference\s+between\s+|baris\s+(?:mana|apa|yang)\s+paling\s+(?:emosional|ngena|sedih|menyentuh)|lirik\s+paling\s+(?:emosional|ngena|menyentuh)|arti\s+(?:bait|bagian|lirik)\s+(?:yang\s+)?(?:lagi\s+dinyanyiin|sekarang|ini))\b/i;

export function isFactualKnowledgeQuery(text: string): boolean {
  const clean = (text || '').trim();
  if (clean.length < 4) return false;
  if (detectSevereDistress(clean)) return false;
  return FACTUAL_QUERY_RE.test(clean);
}

function reshapeWikipediaIntoLeoVoice(
  title: string,
  extract: string,
  lang: VoiceCommandLanguage,
  personaStyle: 'akrab' | 'ringkas' | 'hangat' = 'akrab'
): string {
  const sentences = extract.match(/[^.!?]+[.!?]?/g)?.map((s) => s.trim()).filter(Boolean) ?? [extract];
  const concise = sentences.slice(0, personaStyle === 'ringkas' ? 2 : 3).join(' ').trim();
  if (lang === 'en-US') {
    if (personaStyle === 'ringkas') return concise;
    return `Quick look at ${title}: ${concise}`;
  }
  if (personaStyle === 'ringkas') return concise;
  return `Singkatnya tentang ${title}: ${concise}`;
}

export interface ResolveLeoKnowledgeOptions {
  question: string;
  lang?: VoiceCommandLanguage;
  personaStyle?: 'akrab' | 'ringkas' | 'hangat';
  currentTrack?: Track | null;
  lyricLines?: readonly SyncedLyricLine[];
  plainLyrics?: string | null;
  currentTimeSec?: number;
  isOnline?: boolean;
  extraDataSaver?: boolean;
  onlineKnowledgeEnabled?: boolean;
  now?: Date;
  fetchImpl?: (input: string, init?: RequestInit) => Promise<globalThis.Response>;
}

/**
 * 4-Tier Knowledge Grounding Router (100% API-Key Free):
 * 1. Safe Calculator + Unit Conversions + Time/Date (0ms local)
 * 2. Local Audio & ReFourX Dictionary (0ms local)
 * 3. Deep Lyrics & Music RAG (active stanza, emotional line, local stats)
 * 4. Live Free Wikipedia Grounding via `/api/leo/knowledge` (auto-skipped offline / data-saver / toggle OFF / severe_distress)
 */
export async function resolveLeoKnowledgeAnswer(
  opts: ResolveLeoKnowledgeOptions
): Promise<LeoKnowledgeAnswer | null> {
  const q = (opts.question || '').trim();
  if (!q) return null;

  // Hard safety invariant: NEVER route severe distress to knowledge endpoints
  if (detectSevereDistress(q)) return null;

  const lang = opts.lang ?? 'id-ID';
  const personaStyle = opts.personaStyle ?? 'akrab';

  // Priority 1 & 2: Calculator, Unit Conversion, Time/Date, Local Audio & ReFourX Dictionary (0ms)
  const localMini = answerMiniKnowledgeQuestion(q, lang, opts.now);
  if (localMini) {
    return {
      answer: localMini.answer,
      sourceLabel: 'Pintar Lokal',
      tier: localMini.category === 'dictionary' ? 'local_dictionary' : 'calculator_or_unit',
    };
  }

  // Priority 3a: Deep Lyrics RAG (active lyric stanza / most emotional line)
  const deepLyric = answerDeepLyricQuestion({
    question: q,
    track: opts.currentTrack ?? null,
    lyricLines: opts.lyricLines,
    plainLyrics: opts.plainLyrics,
    currentTimeSec: opts.currentTimeSec,
    lang,
  });
  if (deepLyric) {
    return {
      answer: deepLyric.answer,
      sourceLabel: 'Lirik Aktif',
      tier: 'deep_lyric_rag',
    };
  }

  // Priority 3b: Local Listening Stats RAG
  if (/\b(?:artis\s+(?:favorit|paling\s+sering)|top\s+artist|lagu\s+paling\s+sering|statistik\s+dengar)\b/i.test(q)) {
    const scope = /lagu/i.test(q) ? 'top_track' : /artis|artist/i.test(q) ? 'top_artist' : 'summary';
    return {
      answer: answerListeningStats(scope, lang),
      sourceLabel: 'Pintar Lokal',
      tier: 'stats_rag',
    };
  }

  // Priority 4: Live Free Wikipedia Grounding via /api/leo/knowledge
  const onlineAllowed =
    (opts.onlineKnowledgeEnabled ?? loadLeoOnlineKnowledgeEnabled()) &&
    opts.isOnline !== false &&
    opts.extraDataSaver !== true;

  if (!onlineAllowed || !isFactualKnowledgeQuery(q)) {
    return null;
  }

  const fetchImpl = opts.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  if (!fetchImpl) return null;

  try {
    const wikiLang = lang === 'en-US' ? 'en' : 'id';
    const url = apiUrl(`/api/leo/knowledge?q=${encodeURIComponent(q.slice(0, 160))}&lang=${wikiLang}`);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4_000);
    try {
      const resp = await fetchImpl(url, {
        method: 'GET',
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!resp.ok) return null;
      const data = (await resp.json()) as LeoKnowledgeFetchResponse;
      if (!data?.found || !data.extract || !data.title) return null;
      return {
        answer: reshapeWikipediaIntoLeoVoice(data.title, data.extract, lang, personaStyle),
        sourceLabel: 'Wikipedia',
        sourceUrl: data.sourceUrl || undefined,
        title: data.title,
        tier: 'wikipedia',
      };
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}
