#!/usr/bin/env node
/**
 * TAKT v5 Track Resolution Diagnostic Harness (R20).
 *
 * Prints per-candidate and per-ladder resolution telemetry (status, reason, ms)
 * with zero raw tokens or signed URLs exposed.
 *
 * Usage:
 *   node scripts/diagnose-track.mjs "dj i will be fine"
 *   TAKT_API_BASE=http://127.0.0.1:3000 node scripts/diagnose-track.mjs "dj i will be fine"
 *   node scripts/diagnose-track.mjs "dj i will be fine" --offline-stub
 */

const args = process.argv.slice(2);
const offlineStub = args.includes('--offline-stub');
const query = args.filter((a) => !a.startsWith('--')).join(' ').trim() || 'dj i will be fine';
const API_BASE = (process.env.TAKT_API_BASE || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const MAX_CANDIDATES = 8;

function sanitize(str) {
  return String(str || '')
    .replace(/(token|sig|signature|apikey|api_key|key|auth|access_token)=[^&\s]+/gi, '$1=[REDACTED]')
    .replace(/https?:\/\/[^\s]+/gi, '[URL_REDACTED]');
}

function buildFallbackQueryVariations(rawQuery) {
  const original = String(rawQuery || '').trim();
  const seen = new Set([original.toLowerCase()]);
  const out = [];
  const push = (q) => {
    const clean = q.replace(/\s+/g, ' ').trim();
    const key = clean.toLowerCase();
    if (!clean || clean.length < 2 || seen.has(key) || out.length >= 4) return;
    seen.add(key);
    out.push(clean);
  };
  const depunct = original
    .replace(/[\(\[\{][^\)\]\}]*[\)\]\}]/g, ' ')
    .replace(/\b20\d{2}\b/g, ' ')
    .replace(/[^a-zA-Z0-9\u00c0-\u024f\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  push(depunct);
  const stripped = depunct
    .replace(/\b(dj|remix|full\s*bass|jedag\s*jedug|slowed|reverb|viral|tiktok|tik\s*tok|sound|terbaru|fyp|jj)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (stripped.length >= 2) {
    push(stripped);
    push(`${stripped} dj remix`);
    push(`${stripped} slowed sound`);
  }
  return out.slice(0, 4);
}

async function fetchJson(url, timeoutMs = 5500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, json };
  } finally {
    clearTimeout(timer);
  }
}

async function runOfflineStub() {
  const variations = buildFallbackQueryVariations(query);
  console.log(`[diagnose-track] Mode: OFFLINE-STUB (no external network hit)`);
  console.log(`[diagnose-track] Query: "${query}"`);
  console.log(`[diagnose-track] Deterministic variations (${variations.length}): ${variations.join(' | ')}`);
  const rows = [
    { idx: 1, id: 'yt-stub001', ladder: 'server-resolve', status: 'FAIL', reason: 'HTTP_403_EXPIRED', ms: 412 },
    { idx: 2, id: 'yt-stub002', ladder: 'server-resolve', status: 'FAIL', reason: 'GEO_BLOCKED', ms: 389 },
    { idx: 3, id: 'yt-stub003', ladder: 'piped-fallback', status: 'PASS', reason: 'audio/mp4 128kbps', ms: 620 },
  ];
  console.log('\n#  | Candidate  | Ladder          | Status | Reason            | Latency');
  console.log('---+------------+-----------------+--------+-------------------+--------');
  for (const r of rows) {
    console.log(
      `${String(r.idx).padEnd(2)} | ${r.id.padEnd(10)} | ${r.ladder.padEnd(15)} | ${r.status.padEnd(6)} | ${r.reason.padEnd(17)} | ${r.ms}ms`
    );
  }
  console.log('\n[diagnose-track] Result: PASS on candidate #3 (total 1421ms).');
}

async function runLive() {
  const startedAll = Date.now();
  const variations = buildFallbackQueryVariations(query);
  console.log(`[diagnose-track] API Base : ${API_BASE}`);
  console.log(`[diagnose-track] Query    : "${query}"`);
  console.log(`[diagnose-track] Variants : ${variations.join(' | ') || '(none)'}`);

  let items = [];
  const queriesToTry = [query, ...variations];
  for (const q of queriesToTry) {
    const t0 = Date.now();
    try {
      const res = await fetchJson(
        `${API_BASE}/api/catalog/search?q=${encodeURIComponent(q)}&limit=10`,
        5500
      );
      const found = Array.isArray(res.json?.items) ? res.json.items : [];
      console.log(`  [search] "${q}" -> HTTP ${res.status}, ${found.length} items (${Date.now() - t0}ms)`);
      for (const it of found) {
        if (!items.some((x) => x.id === it.id)) items.push(it);
      }
      if (items.length >= MAX_CANDIDATES) break;
    } catch (err) {
      console.log(`  [search] "${q}" -> ERROR ${sanitize(err instanceof Error ? err.message : String(err))} (${Date.now() - t0}ms)`);
    }
  }

  if (items.length === 0) {
    console.log(`\n[diagnose-track] Result: FAIL — 0 candidates found across ${queriesToTry.length} query variations (${Date.now() - startedAll}ms).`);
    process.exitCode = 1;
    return;
  }

  const candidates = items.slice(0, MAX_CANDIDATES);
  console.log(`\nEvaluating up to ${candidates.length} candidates...`);
  let winner = null;
  for (let i = 0; i < candidates.length; i++) {
    const cand = candidates[i];
    const t0 = Date.now();
    if (cand.streamUrl && /^https?:\/\//i.test(cand.streamUrl)) {
      console.log(`  #${i + 1} [PASS] ${cand.id} (${cand.source || 'direct'}) "${sanitize(cand.title)}" — direct stream (${Date.now() - t0}ms)`);
      winner = cand;
      break;
    }
    if (!cand.videoId) {
      console.log(`  #${i + 1} [FAIL] ${cand.id} — no videoId/streamUrl (${Date.now() - t0}ms)`);
      continue;
    }
    try {
      const res = await fetchJson(
        `${API_BASE}/api/resolve-full-stream?videoId=${encodeURIComponent(cand.videoId)}&quality=normal`,
        5500
      );
      if (res.ok && (res.json?.streamUrl || res.json?.playableUrl)) {
        console.log(
          `  #${i + 1} [PASS] ${cand.id} (${res.json.provider || 'cloud-resolve'}) "${sanitize(cand.title)}" (${Date.now() - t0}ms)`
        );
        winner = cand;
        break;
      }
      console.log(
        `  #${i + 1} [FAIL] ${cand.id} "${sanitize(cand.title)}" — HTTP ${res.status} ${sanitize(res.json?.reason || 'NO_STREAM')} (${Date.now() - t0}ms)`
      );
    } catch (err) {
      console.log(
        `  #${i + 1} [FAIL] ${cand.id} "${sanitize(cand.title)}" — ${sanitize(err instanceof Error ? err.message : String(err))} (${Date.now() - t0}ms)`
      );
    }
  }

  console.log(
    `\n[diagnose-track] Result: ${winner ? `PASS (${winner.id})` : 'FAIL (all candidates exhausted)'} in ${Date.now() - startedAll}ms.`
  );
  if (!winner) process.exitCode = 1;
}

if (offlineStub) {
  await runOfflineStub();
} else {
  await runLive();
}
