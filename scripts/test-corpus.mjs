#!/usr/bin/env node
/**
 * KLYX Playback Corpus Verification Harness (350+ diverse queries & edge cases).
 * Tests real-network catalog search + stream resolution against the configured API base.
 * Target: >= 95% resolved within <= 12 seconds per track.
 *
 * Usage:
 *   TAKT_API_BASE=http://127.0.0.1:3000 npm run test:corpus
 *   node scripts/test-corpus.mjs --category=jawa-sunda
 *   node scripts/test-corpus.mjs --category=non-latin-native,messy-metadata
 *   node scripts/test-corpus.mjs --dry-run
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CORPUS_PATH = path.join(__dirname, 'playback-corpus.json');
const API_BASE = (process.env.REFOURX_API_BASE || process.env.TAKT_API_BASE || 'https://refourx.vercel.app').replace(/\/+$/, '');
const PER_TRACK_TIMEOUT_MS = 12_000;
const CONCURRENCY = Number(process.env.CORPUS_CONCURRENCY || 4);

const isDryRun = process.argv.includes('--dry-run');
const categoryArgs = process.argv
  .filter((a) => a.startsWith('--category='))
  .flatMap((a) => a.slice('--category='.length).split(','))
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);

const fullCorpus = JSON.parse(fs.readFileSync(CORPUS_PATH, 'utf8'));
const corpus =
  categoryArgs.length > 0
    ? fullCorpus.filter((entry) => categoryArgs.includes(String(entry.category).toLowerCase()))
    : fullCorpus;

function percentile(sortedNums, p) {
  if (!sortedNums.length) return 0;
  const idx = Math.min(sortedNums.length - 1, Math.floor(sortedNums.length * p));
  return sortedNums[idx];
}

async function fetchJson(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP_${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function testOne(entry) {
  const start = Date.now();
  const isLongMix =
    entry.category === 'long-mix-nonstop' || entry.category === 'podcast-music';
  const trackBudgetMs = isLongMix ? 15_000 : PER_TRACK_TIMEOUT_MS;

  try {
    const searchData = await fetchJson(
      `${API_BASE}/api/catalog/search?q=${encodeURIComponent(entry.query)}&limit=5`,
      6000
    );
    const items = Array.isArray(searchData?.items) ? searchData.items : [];
    if (items.length === 0) {
      return { ...entry, ok: false, ms: Date.now() - start, source: 'none', reason: 'NO_SEARCH_RESULTS' };
    }

    const first = items[0];
    if (first.streamUrl && /^https?:\/\//i.test(first.streamUrl)) {
      return {
        ...entry,
        ok: true,
        ms: Date.now() - start,
        source: first.source || 'direct',
        title: first.title,
      };
    }

    if (first.videoId) {
      const remaining = Math.max(2000, trackBudgetMs - (Date.now() - start));
      const resolved = await fetchJson(
        `${API_BASE}/api/resolve-full-stream?videoId=${encodeURIComponent(first.videoId)}&quality=normal`,
        remaining
      );
      if (resolved?.streamUrl) {
        return {
          ...entry,
          ok: true,
          ms: Date.now() - start,
          source: resolved.provider || 'cloud-resolve',
          title: first.title,
        };
      }
      return {
        ...entry,
        ok: false,
        ms: Date.now() - start,
        source: 'cloud-resolve',
        reason: resolved?.reason || 'NO_STREAM_URL',
      };
    }

    return { ...entry, ok: false, ms: Date.now() - start, source: 'unknown', reason: 'UNPLAYABLE_ITEM' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const reason = msg.includes('Abort') ? 'TIMEOUT' : msg;
    return { ...entry, ok: false, ms: Date.now() - start, source: 'error', reason };
  }
}

async function run() {
  if (corpus.length === 0) {
    console.error(
      `[test:corpus] No corpus entries matched filter: --category=${categoryArgs.join(',')}`
    );
    process.exit(1);
  }

  const byCategoryCount = {};
  for (const entry of corpus) {
    byCategoryCount[entry.category] = (byCategoryCount[entry.category] || 0) + 1;
  }

  if (isDryRun) {
    console.log(
      `[test:corpus] Dry-run OK: ${corpus.length} queries across ${Object.keys(byCategoryCount).length} categories${
        categoryArgs.length ? ` (filter: ${categoryArgs.join(', ')})` : ''
      }`
    );
    console.table(
      Object.entries(byCategoryCount).map(([category, count]) => ({ category, queries: count }))
    );
    return;
  }

  console.log(
    `[test:corpus] Testing ${corpus.length} queries (${Object.keys(byCategoryCount).length} categories) against ${API_BASE} (concurrency=${CONCURRENCY})...`
  );
  const results = new Array(corpus.length);
  let cursor = 0;

  async function worker() {
    while (cursor < corpus.length) {
      const idx = cursor++;
      results[idx] = await testOne(corpus[idx]);
      const r = results[idx];
      const mark = r.ok ? 'PASS' : 'FAIL';
      console.log(
        `  [${idx + 1}/${corpus.length}] ${mark} [${r.category}] (${r.ms}ms, ${r.source}) ${r.query}${
          r.ok ? '' : ` -> ${r.reason}`
        }`
      );
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  const passed = results.filter((r) => r.ok);
  const failed = results.filter((r) => !r.ok);
  const latencies = passed.map((r) => r.ms).sort((a, b) => a - b);
  const median = percentile(latencies, 0.5);
  const p95 = percentile(latencies, 0.95);
  const pct = ((passed.length / results.length) * 100).toFixed(1);

  // Per-category breakdown & latency metrics
  const catMap = new Map();
  for (const r of results) {
    if (!catMap.has(r.category)) {
      catMap.set(r.category, { category: r.category, total: 0, passed: 0, failed: 0, msList: [] });
    }
    const bucket = catMap.get(r.category);
    bucket.total += 1;
    if (r.ok) {
      bucket.passed += 1;
      bucket.msList.push(r.ms);
    } else {
      bucket.failed += 1;
    }
  }

  const breakdownRows = Array.from(catMap.values()).map((b) => {
    const sorted = b.msList.sort((a, c) => a - c);
    return {
      category: b.category,
      passed: `${b.passed}/${b.total}`,
      passRate: `${((b.passed / b.total) * 100).toFixed(1)}%`,
      failed: b.failed,
      medianMs: percentile(sorted, 0.5),
      p95Ms: percentile(sorted, 0.95),
    };
  });

  console.log('\n=== PER-CATEGORY BREAKDOWN ===');
  console.table(breakdownRows);

  console.log('\n=== CORPUS SUMMARY ===');
  console.log(`Passed : ${passed.length}/${results.length} (${pct}%) | Target >= 95.0%`);
  console.log(`Latency: median=${median}ms, p95=${p95}ms`);
  if (failed.length > 0) {
    console.log('Failed queries:');
    for (const f of failed) {
      console.log(`  - [${f.category}] ${f.query}: ${f.reason} (${f.ms}ms)`);
    }
  }
  if (passed.length / results.length < 0.95) {
    process.exitCode = 1;
  }
}

run();
