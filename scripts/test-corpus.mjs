#!/usr/bin/env node
/**
 * TAKT Playback Corpus Verification Harness (62 diverse queries).
 * Tests real-network catalog search + stream resolution against the configured TAKT API base.
 * Target: >= 95% resolved within <= 12 seconds per track.
 *
 * Usage:
 *   TAKT_API_BASE=http://127.0.0.1:3000 npm run test:corpus
 *   npm run test:corpus   (defaults to https://takt-music.vercel.app)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CORPUS_PATH = path.join(__dirname, 'playback-corpus.json');
const API_BASE = (process.env.TAKT_API_BASE || 'https://takt-music.vercel.app').replace(/\/+$/, '');
const PER_TRACK_TIMEOUT_MS = 12_000;
const CONCURRENCY = Number(process.env.CORPUS_CONCURRENCY || 4);

const corpus = JSON.parse(fs.readFileSync(CORPUS_PATH, 'utf8'));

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
      const remaining = Math.max(2000, PER_TRACK_TIMEOUT_MS - (Date.now() - start));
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
  console.log(`[test:corpus] Testing ${corpus.length} queries against ${API_BASE} (concurrency=${CONCURRENCY})...`);
  const results = new Array(corpus.length);
  let cursor = 0;

  async function worker() {
    while (cursor < corpus.length) {
      const idx = cursor++;
      results[idx] = await testOne(corpus[idx]);
      const r = results[idx];
      const mark = r.ok ? 'PASS' : 'FAIL';
      console.log(`  [${idx + 1}/${corpus.length}] ${mark} (${r.ms}ms, ${r.source}) ${r.query}${r.ok ? '' : ` -> ${r.reason}`}`);
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  const passed = results.filter((r) => r.ok);
  const failed = results.filter((r) => !r.ok);
  const latencies = passed.map((r) => r.ms).sort((a, b) => a - b);
  const median = latencies.length ? latencies[Math.floor(latencies.length * 0.5)] : 0;
  const p95 = latencies.length ? latencies[Math.floor(latencies.length * 0.95)] : 0;
  const pct = ((passed.length / results.length) * 100).toFixed(1);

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
