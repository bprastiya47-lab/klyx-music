import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../..');

function walkTsFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '__tests__' || entry.name === 'node_modules' || entry.name === 'dist') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkTsFiles(full, out);
    } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) {
      out.push(full);
    }
  }
  return out;
}

describe('Vercel Node 22 Native ESM Serverless & Corpus Health Regression', () => {
  it('enforces explicit .js extensions on all relative imports across api/, server.ts, and server/**', () => {
    const files = [
      path.join(ROOT, 'api', 'index.ts'),
      path.join(ROOT, 'server.ts'),
      ...walkTsFiles(path.join(ROOT, 'server')),
    ];

    const relativeImportRe = /(?:from\s+|import\s*\()\s*['"](\.\.?\/[^'"]+)['"]/g;
    const violations: string[] = [];

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      const relFile = path.relative(ROOT, file).split(path.sep).join('/');
      for (const match of content.matchAll(relativeImportRe)) {
        const spec = match[1];
        if (!spec.endsWith('.js') && !spec.endsWith('.mjs') && !spec.endsWith('.cjs') && !spec.endsWith('.json')) {
          violations.push(`${relFile} -> ${spec}`);
        }
      }
    }

    expect(violations, `Extensionless relative imports break Node 22 native ESM on Vercel:\n${violations.join('\n')}`).toEqual([]);
  });

  it('compiles api/index.ts as pure Node 22 native ESM and serves /api/health with HTTP 200', async () => {
    const tmpDir = path.join(ROOT, 'node_modules', '.cache', `vitest-vercel-esm-${process.pid}-${Date.now()}`);
    fs.mkdirSync(tmpDir, { recursive: true });
    const tscScript = path.join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc');

    try {
      execFileSync(
        process.execPath,
        [
          tscScript,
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

      const entryUrl = pathToFileURL(path.join(tmpDir, 'api', 'index.js')).href;
      const mod = (await import(entryUrl)) as { default?: (req: http.IncomingMessage, res: http.ServerResponse) => void };
      expect(typeof mod.default).toBe('function');

      const server = http.createServer((req, res) => mod.default!(req, res));
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => resolve());
      });

      try {
        const addr = server.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        const res = await fetch(`http://127.0.0.1:${port}/api/health`);
        expect(res.status).toBe(200);
        const body = (await res.json()) as { ok?: boolean; status?: string; service?: string };
        expect(body.ok).toBe(true);
        expect(body.status).toBe('healthy');
        expect(body.service).toBe('klyx-api');
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }, 20_000);

  it('keeps corpus health harness aligned with /api/catalog/search tracks contract and local ESM mode', () => {
    const script = fs.readFileSync(path.join(ROOT, 'scripts', 'test-corpus.mjs'), 'utf8');
    expect(script).toContain('searchData?.tracks');
    expect(script).toContain('youtube-iframe');
    expect(script).toContain('/api/health');
    expect(script).toContain('--local');
    expect(script).toContain('--sample=');

    const workflow = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'corpus-health.yml'), 'utf8');
    expect(workflow).toContain('schedule:');
    expect(workflow).toContain('workflow_dispatch:');
    expect(workflow).toContain('npm run test:corpus');
    expect(workflow).toContain('--local');
  });
});
