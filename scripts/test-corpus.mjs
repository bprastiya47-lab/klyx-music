#!/usr/bin/env node
/**
 * ReFourX / KLYX Playback Corpus Verification Harness (350+ diverse queries & edge cases).
 * Tests real-network catalog search + stream resolution against either:
 *   - A live/configured API base (`REFOURX_API_BASE` / `TAKT_API_BASE` / default prod), OR
 *   - `--local` (`CORPUS_LOCAL=1`): compiles `api/index.ts` as pure Node 22 native ESM
 *     (matching Vercel serverless runtime) and serves it on an ephemeral 127.0.0.1 port.
 *
 * Target: >= 95% resolved within <= 12 seconds per track.
 *
 * Usage:
 *   npm run test:corpus -- --local --sample=25 --concurrency=2
 *   REFOURX_API_BASE=http://127.0.0.1:3000 npm run test:corpus -- --sample=25
 *   node scripts/test-corpus.mjs --category=jawa-sunda
 *   node scripts/test-corpus.mjs --category=non-latin-native,messy-metadata
 *   node scripts/test-corpus.mjs --dry-run
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const CORPUS_PATH = path.join(__dirname, 'playback-corpus.json');

function getArgValue(prefix) {
  const found = process.argv.find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length).trim() : '';
}

const isDryRun = process.argv.includes('--dry-run');
const isLocalMode = process.argv.includes('--local') || process.env.CORPUS_LOCAL === '1';
const sampleArg = getArgValue('--sample=') || process.env.CORPUS_SAMPLE || '';
const SAMPLE_SIZE = Math.max(0, Number.parseInt(sampleArg, 10) || 0);
const concurrencyArg = getArgValue('--concurrency=') || process.env.CORPUS_CONCURRENCY || '4';
const CONCURRENCY = Math.max(1, Math.min(8, Number.parseInt(concurrencyArg, 10) || 4));
const MIN_PASS_RATE = Number(process.env.CORPUS_MIN_PASS_RATE || 0.95);
const PER_TRACK_TIMEOUT_MS = 12_000;

const categoryArgs = process.argv
  .filter((a) => a.startsWith('--category='))
  .flatMap((a) => a.slice('--category='.length).split(','))
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);

const fullCorpus = JSON.parse(fs.readFileSync(CORPUS_PATH, 'utf8'));
const filteredCorpus =
  categoryArgs.length > 0
    ? fullCorpus.filter((entry) => categoryArgs.includes(String(entry.category).toLowerCase()))
    : fullCorpus;

/**
 * Picks a deterministic stratified sample across all categories (round-robin)
 * so every genre/language/edge-case bucket is represented without exceeding per-IP search rate limits.
 */
function selectStratifiedSample(entries, limit) {
  if (!limit || limit >= entries.length) return entries;
  const buckets = new Map();
  for (const entry of entries) {
    const key = String(entry.category || 'general');
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(entry);
  }
  const queues = Array.from(buckets.values());
  const selected = [];
  let round = 0;
  while (selected.length < limit) {
    let addedInRound = false;
    for (const q of queues) {
      if (round < q.length && selected.length < limit) {
        selected.push(q[round]);
        addedInRound = true;
      }
    }
    if (!addedInRound) break;
    round += 1;
  }
  return selected;
}

const corpus = selectStratifiedSample(filteredCorpus, SAMPLE_SIZE);

function percentile(sortedNums, p) {
  if (!sortedNums.length) return 0;
  const idx = Math.min(sortedNums.length - 1, Math.floor(sortedNums.length * p));
  return sortedNums[idx];
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJson(url, timeoutMs, maxRetries = 2) {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (res.status === 429 && attempt < maxRetries) {
        const retryAfterSec = Math.min(65, Math.max(2, Number(res.headers.get('retry-after')) || 15));
        clearTimeout(timer);
        await sleep(retryAfterSec * 1000);
        continue;
      }
      if (!res.ok) {
        throw new Error(`HTTP_${res.status}`);
      }
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error('HTTP_429');
}

/**
 * Compiles `api/index.ts` as pure Node 22 native ESM (matching Vercel serverless runtime)
 * and boots an ephemeral loopback HTTP server on 127.0.0.1:0.
 */
async function startLocalEsmServer() {
  const tmpDir = path.join(ROOT, 'node_modules', '.cache', `corpus-esm-${process.pid}-${Date.now()}`);
  fs.mkdirSync(tmpDir, { recursive: true });
  const tscBin = path.join(
    ROOT,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'tsc.cmd' : 'tsc'
  );
  execFileSync(
    tscBin,
    [
      '--ignoreConfig',
      '--target',
      'ES2022',
      '--module',
      'ESNext',
      '--moduleResolution',
      'bundler',
      '--esModuleInterop',
      '--skipLibCheck',
      '--outDir',
      tmpDir,
      path.join(ROOT, 'api', 'index.ts'),
    ],
    { cwd: ROOT, stdio: 'pipe' }
  );
  fs.writeFileSync(path.join(tmpDir, 'package.json'), JSON.stringify({ type: 'module' }));

  const entryPath = path.join(tmpDir, 'api', 'index.js');
  const mod = await import(pathToFileURL(entryPath).href);
  const handler = mod.default;
  if (typeof handler !== 'function') {
    throw new Error('Compiled api/index.js did not export a default request handler');
  }

  const server = http.createServer((req, res) => handler(req, res));
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    async close() {
      await new Promise((resolve) => server.close(() => resolve()));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

async function testOne(apiBase, entry) {
  const start = Date.now();
  const isLongMix =
    entry.category === 'long-mix-nonstop' || entry.category === 'podcast-music';
  const trackBudgetMs = isLongMix ? 15_000 : PER_TRACK_TIMEOUT_MS;

  try {
    const searchData = await fetchJson(
      `${apiBase}/api/catalog/search?q=${encodeURIComponent(entry.query)}&limit=5`,
      7500
    );
    const items = Array.isArray(searchData?.tracks)
      ? searchData.tracks
      : Array.isArray(searchData?.items)
        ? searchData.items
        : [];
    if (items.length === 0) {
      return { ...entry, ok: false, ms: Date.now() - start, source: 'none', reason: 'NO_SEARCH_RESULTS' };
    }

    const candidates = items.slice(0, 3);
    for (const candidate of candidates) {
      if (candidate.streamUrl && /^https?:\/\//i.test(candidate.streamUrl)) {
        return {
          ...entry,
          ok: true,
          ms: Date.now() - start,
          source: candidate.source || candidate.providerId || 'direct',
          title: candidate.title,
        };
      }

      if (candidate.videoId) {
        const remaining = Math.max(2500, trackBudgetMs - (Date.now() - start));
        const qs = new URLSearchParams({
          videoId: String(candidate.videoId),
          quality: 'normal',
        });
        if (candidate.title) qs.set('title', String(candidate.title).slice(0, 120));
        if (candidate.artist) qs.set('artist', String(candidate.artist).slice(0, 80));

        const resolved = await fetchJson(
          `${apiBase}/api/resolve-full-stream?${qs.toString()}`,
          remaining
        );
        if (resolved?.streamUrl || resolved?.playableUrl) {
          return {
            ...entry,
            ok: true,
            ms: Date.now() - start,
            source: resolved.providerLabel || resolved.provider || 'direct-audio',
            title: candidate.title,
          };
        }
        if (resolved?.mode === 'youtube-iframe' && resolved?.videoId) {
          return {
            ...entry,
            ok: true,
            ms: Date.now() - start,
            source: resolved.providerLabel || 'youtube-iframe',
            title: candidate.title,
          };
        }
      }
    }

    return { ...entry, ok: false, ms: Date.now() - start, source: 'cloud-resolve', reason: 'NO_STREAM_URL' };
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

  let localServer = null;
  let apiBase = (
    process.env.REFOURX_API_BASE ||
    process.env.TAKT_API_BASE ||
    'https://refourx.vercel.app'
  ).replace(/\/+$/, '');

  try {
    if (isLocalMode) {
      console.log('[test:corpus] Booting local native-ESM serverless API handler (api/index.ts)...');
      localServer = await startLocalEsmServer();
      apiBase = localServer.baseUrl;
    }

    // Preflight health check so a dead/500 backend fails fast with a clear error.
    try {
      const health = await fetchJson(`${apiBase}/api/health`, 8000, 0);
      if (!health?.ok) {
        throw new Error(`UNHEALTHY_PAYLOAD (${JSON.stringify(health)})`);
      }
      console.log(
        `[test:corpus] Preflight OK: ${apiBase}/api/health -> ${health.status || 'healthy'} (${health.service || 'api'})`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[test:corpus] Preflight FAILED at ${apiBase}/api/health -> ${msg}`);
      process.exitCode = 1;
      return;
    }

    console.log(
      `[test:corpus] Testing ${corpus.length} queries (${Object.keys(byCategoryCount).length} categories) against ${apiBase} (concurrency=${CONCURRENCY})...`
    );
    const results = new Array(corpus.length);
    let cursor = 0;

    async function worker() {
      while (cursor < corpus.length) {
        const idx = cursor++;
        results[idx] = await testOne(apiBase, corpus[idx]);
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

    const catMap = new Map();
    const sourceCounts = new Map();
    for (const r of results) {
      if (!catMap.has(r.category)) {
        catMap.set(r.category, { category: r.category, total: 0, passed: 0, failed: 0, msList: [] });
      }
      const bucket = catMap.get(r.category);
      bucket.total += 1;
      if (r.ok) {
        bucket.passed += 1;
        bucket.msList.push(r.ms);
        sourceCounts.set(r.source, (sourceCounts.get(r.source) || 0) + 1);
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
    console.log(
      `Passed : ${passed.length}/${results.length} (${pct}%) | Target >= ${(MIN_PASS_RATE * 100).toFixed(1)}%`
    );
    console.log(`Latency: median=${median}ms, p95=${p95}ms`);
    console.log(
      `Sources: ${Array.from(sourceCounts.entries())
        .map(([src, count]) => `${src}=${count}`)
        .join(', ') || 'none'}`
    );
    if (failed.length > 0) {
      console.log('Failed queries:');
      for (const f of failed) {
        console.log(`  - [${f.category}] ${f.query}: ${f.reason} (${f.ms}ms)`);
      }
    }
    if (passed.length / results.length < MIN_PASS_RATE) {
      process.exitCode = 1;
    }
  } finally {
    if (localServer) {
      await localServer.close();
    }
  }
}

run();
