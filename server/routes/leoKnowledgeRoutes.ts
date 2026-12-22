import type { Express, Request, Response } from 'express';
import { z } from 'zod';
import { getTrustedClientIp } from '../limits.js';
import type { ServerRouteContext } from './shared.js';

const ALLOWED_WIKI_HOSTS = new Set(['id.wikipedia.org', 'en.wikipedia.org']);
const WIKI_USER_AGENT = 'ReFourX-LeoAI/15.5 (https://refourx.vercel.app; local-first-music-assistant)';
const KNOWLEDGE_CACHE_TTL_MS = 15 * 60 * 1000;
const KNOWLEDGE_CACHE_MAX_ENTRIES = 200;
const KNOWLEDGE_TIMEOUT_MS = 3_500;
const MAX_UPSTREAM_BYTES = 128 * 1024;

export interface LeoKnowledgePayload {
  found: boolean;
  title: string;
  extract: string;
  sourceLabel: 'Wikipedia';
  sourceUrl: string;
  lang: 'id' | 'en';
}

interface KnowledgeCacheEntry {
  expiresAt: number;
  payload: LeoKnowledgePayload | null;
}

const knowledgeCache = new Map<string, KnowledgeCacheEntry>();

const KnowledgeQuerySchema = z.object({
  q: z
    .string()
    .transform((s) => s.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim())
    .pipe(z.string().min(1).max(160)),
  lang: z.enum(['id', 'en']).optional().default('id'),
});

/**
 * Strict anti-SSRF host allowlist: ONLY `https://id.wikipedia.org` and `https://en.wikipedia.org`.
 */
export function isAllowedWikipediaHost(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (parsed.port && parsed.port !== '443') return null;
    if (!ALLOWED_WIKI_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Strips all HTML tags, script/style blocks, and common HTML entities from upstream Wikipedia extracts.
 */
export function sanitizeWikiExtract(raw: string, maxLen = 520): string {
  const cleaned = (raw || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\[\d+\]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,!?;:])/g, '$1')
    .trim();

  if (cleaned.length <= maxLen) return cleaned;
  const sliced = cleaned.slice(0, maxLen).replace(/\s+\S*$/, '').trim();
  return sliced.endsWith('.') ? sliced : `${sliced}.`;
}

export function clearLeoKnowledgeCache(): void {
  knowledgeCache.clear();
}

function getCachedKnowledge(key: string): { hit: boolean; payload: LeoKnowledgePayload | null } {
  const entry = knowledgeCache.get(key);
  if (!entry) return { hit: false, payload: null };
  if (Date.now() > entry.expiresAt) {
    knowledgeCache.delete(key);
    return { hit: false, payload: null };
  }
  // Refresh LRU order
  knowledgeCache.delete(key);
  knowledgeCache.set(key, entry);
  return { hit: true, payload: entry.payload };
}

function setCachedKnowledge(key: string, payload: LeoKnowledgePayload | null): void {
  if (knowledgeCache.has(key)) {
    knowledgeCache.delete(key);
  }
  knowledgeCache.set(key, {
    expiresAt: Date.now() + KNOWLEDGE_CACHE_TTL_MS,
    payload,
  });
  while (knowledgeCache.size > KNOWLEDGE_CACHE_MAX_ENTRIES) {
    const oldestKey = knowledgeCache.keys().next().value;
    if (!oldestKey) break;
    knowledgeCache.delete(oldestKey);
  }
}

export function normalizeWikiTopicQuery(rawQuery: string): string {
  return rawQuery
    .replace(
      /^(?:siapa\s+(?:itu|sih)?|apa\s+(?:itu|sih|artinya|makna|definisi)?|kapan\s+|jelaskan\s+(?:tentang|apa\s+itu)?|ceritakan\s+(?:tentang|sejarah)?|sejarah\s+(?:dari|tentang)?|kenapa\s+|mengapa\s+|who\s+is\s+|what\s+is\s+|when\s+was\s+|explain\s+|history\s+of\s+)/i,
      ''
    )
    .replace(/\s+(?:berdiri|dibentuk|dirilis|rilis|lahir|ditemukan|terjadi|dibuat|sih|dong|ya|itu)\??$/i, '')
    .replace(/[?!.,;:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

type FetchLike = (input: string, init?: RequestInit) => Promise<globalThis.Response>;

async function safeFetchWikiJson(
  rawUrl: string,
  signal: AbortSignal,
  fetchImpl: FetchLike
): Promise<unknown | null> {
  let currentUrl = isAllowedWikipediaHost(rawUrl);
  if (!currentUrl) return null;

  for (let hop = 0; hop < 3; hop += 1) {
    const resp = await fetchImpl(currentUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': WIKI_USER_AGENT,
      },
    });

    if (resp.status >= 300 && resp.status < 400) {
      const loc = resp.headers.get('location');
      if (!loc) return null;
      const nextUrl = isAllowedWikipediaHost(new URL(loc, currentUrl).toString());
      if (!nextUrl) return null;
      currentUrl = nextUrl;
      continue;
    }

    if (!resp.ok) return null;

    const text = await resp.text();
    if (text.length > MAX_UPSTREAM_BYTES) {
      return null;
    }
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return null;
    }
  }
  return null;
}

async function fetchSummaryForLang(
  topic: string,
  lang: 'id' | 'en',
  signal: AbortSignal,
  fetchImpl: FetchLike
): Promise<LeoKnowledgePayload | null> {
  const host = lang === 'en' ? 'en.wikipedia.org' : 'id.wikipedia.org';
  const encodedTitle = encodeURIComponent(topic.replace(/\s+/g, '_'));
  const directUrl = `https://${host}/api/rest_v1/page/summary/${encodedTitle}`;

  const parseSummary = (data: unknown): LeoKnowledgePayload | null => {
    if (!data || typeof data !== 'object') return null;
    const obj = data as {
      type?: string;
      title?: string;
      extract?: string;
      content_urls?: { desktop?: { page?: string } };
    };
    if (obj.type === 'disambiguation') return null;
    const title = typeof obj.title === 'string' ? sanitizeWikiExtract(obj.title, 120) : '';
    const extract = typeof obj.extract === 'string' ? sanitizeWikiExtract(obj.extract, 520) : '';
    if (!title || extract.length < 24) return null;
    const candidateUrl =
      obj.content_urls?.desktop?.page ||
      `https://${host}/wiki/${encodeURIComponent(title.replace(/\s+/g, '_'))}`;
    const safeSourceUrl = isAllowedWikipediaHost(candidateUrl)?.toString() || `https://${host}/wiki/${encodedTitle}`;
    return {
      found: true,
      title,
      extract,
      sourceLabel: 'Wikipedia',
      sourceUrl: safeSourceUrl,
      lang,
    };
  };

  const directJson = await safeFetchWikiJson(directUrl, signal, fetchImpl);
  const directParsed = parseSummary(directJson);
  if (directParsed) return directParsed;

  // Fallback to Wikipedia OpenSearch on the same strictly allowlisted host
  const searchUrl = `https://${host}/w/api.php?action=opensearch&search=${encodeURIComponent(topic)}&limit=3&namespace=0&format=json`;
  const searchJson = await safeFetchWikiJson(searchUrl, signal, fetchImpl);
  if (Array.isArray(searchJson) && Array.isArray(searchJson[1])) {
    const candidates = (searchJson[1] as unknown[])
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .slice(0, 2);
    for (const candidateTitle of candidates) {
      const candidateUrl = `https://${host}/api/rest_v1/page/summary/${encodeURIComponent(
        candidateTitle.replace(/\s+/g, '_')
      )}`;
      const summaryJson = await safeFetchWikiJson(candidateUrl, signal, fetchImpl);
      const parsed = parseSummary(summaryJson);
      if (parsed) return parsed;
    }
  }

  return null;
}

export async function lookupWikipediaKnowledge(
  rawQuery: string,
  preferredLang: 'id' | 'en' = 'id',
  fetchImpl: FetchLike = fetch
): Promise<LeoKnowledgePayload | null> {
  const topic = normalizeWikiTopicQuery(rawQuery);
  if (!topic || topic.length < 2) return null;

  const cacheKey = `${preferredLang}:${topic.toLowerCase()}`;
  const cached = getCachedKnowledge(cacheKey);
  if (cached.hit) return cached.payload;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), KNOWLEDGE_TIMEOUT_MS);

  try {
    const primary = await fetchSummaryForLang(topic, preferredLang, controller.signal, fetchImpl);
    if (primary) {
      setCachedKnowledge(cacheKey, primary);
      return primary;
    }

    const secondaryLang: 'id' | 'en' = preferredLang === 'id' ? 'en' : 'id';
    const secondary = await fetchSummaryForLang(topic, secondaryLang, controller.signal, fetchImpl);
    setCachedKnowledge(cacheKey, secondary);
    return secondary;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function registerLeoKnowledgeRoutes(app: Express, ctx: ServerRouteContext): void {
  app.get('/api/leo/knowledge', async (req: Request, res: Response) => {
    const ip = getTrustedClientIp(req);
    const limit = await ctx.checkGeneralLimit(ip);
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSec));
      res.status(429).json({
        ok: false,
        error: 'Terlalu banyak permintaan pengetahuan Leo. Coba lagi sebentar lagi.',
        code: 'RATE_LIMITED',
      });
      return;
    }

    const parsed = KnowledgeQuerySchema.safeParse({
      q: typeof req.query.q === 'string' ? req.query.q : '',
      lang: req.query.lang === 'en' ? 'en' : 'id',
    });

    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: 'Parameter pencarian tidak valid.',
        code: 'INVALID_QUERY',
      });
      return;
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=300');

    const result = await lookupWikipediaKnowledge(parsed.data.q, parsed.data.lang);
    if (!result) {
      res.status(200).json({
        ok: true,
        found: false,
        title: '',
        extract: '',
        sourceLabel: 'Wikipedia',
        sourceUrl: '',
        lang: parsed.data.lang,
      });
      return;
    }

    res.status(200).json({
      ok: true,
      ...result,
    });
  });
}
