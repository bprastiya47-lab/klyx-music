#!/usr/bin/env node
/**
 * Architecture Guard (`npm run check:arch`)
 * Monitors source file line counts in `src/` and `native/` and warns when
 * any non-allowlisted file exceeds the 800-line threshold.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const LINE_LIMIT = 800;
const SCAN_DIRS = ['src', 'native'];
const EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.java', '.kt']);

/**
 * Legacy monoliths undergoing staged incremental decomposition (v13 roadmap).
 * New files must stay <= 800 lines; legacy files are reported for tracking.
 */
const LEGACY_TRACKED_FILES = new Set([
  'src/App.tsx',
  'src/hooks/useAudioPlayer.ts',
  'src/components/SettingsModal.tsx',
  'src/components/KlyxStudioModal.tsx',
  'src/components/KlyxCamModal.tsx',
  'src/components/SocialHubView.tsx',
  'src/components/EqualizerModal.tsx',
  'src/components/ProfileModal.tsx',
  'src/components/DynamicIslandPlayer.tsx',
  'src/components/PlaylistsView.tsx',
  'src/components/OfflineDeckView.tsx',
  'src/components/StudioLyricsEditorModal.tsx',
  'src/services/musicEngine.ts',
  'src/utils/musicPsychology.ts',
  'native/android/TaktPlaybackService.java',
  'native/android/TaktPlayerPlugin.java',
  'native/android/ReFourXVoiceService.java',
]);

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'dist') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'test') continue;
      walkFiles(full, out);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name);
      if (EXTENSIONS.has(ext) && !/\.test\./i.test(entry.name)) {
        out.push(full);
      }
    }
  }
  return out;
}

let totalFiles = 0;
const newWarnings = [];
const legacyMonoliths = [];

for (const relRoot of SCAN_DIRS) {
  const files = walkFiles(path.join(ROOT, relRoot));
  for (const filePath of files) {
    totalFiles += 1;
    const rel = path.relative(ROOT, filePath).split(path.sep).join('/');
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/).length;
    if (lines > LINE_LIMIT) {
      if (LEGACY_TRACKED_FILES.has(rel)) {
        legacyMonoliths.push({ rel, lines });
      } else {
        newWarnings.push({ rel, lines });
      }
    }
  }
}

legacyMonoliths.sort((a, b) => b.lines - a.lines);
newWarnings.sort((a, b) => b.lines - a.lines);

console.log(`[check:arch] Scanned ${totalFiles} source files across src/ & native/ (limit: ${LINE_LIMIT} lines).`);
if (legacyMonoliths.length > 0) {
  console.log(`[check:arch] Tracked legacy files (> ${LINE_LIMIT} lines): ${legacyMonoliths.length}`);
  for (const item of legacyMonoliths.slice(0, 8)) {
    console.log(`  - ${item.rel}: ${item.lines} lines`);
  }
}

if (newWarnings.length > 0) {
  console.warn(`[check:arch] WARNING: ${newWarnings.length} file(s) exceed ${LINE_LIMIT} lines:`);
  for (const item of newWarnings) {
    console.warn(`  ! ${item.rel}: ${item.lines} lines (consider decomposing)`);
  }
} else {
  console.log('[check:arch] PASS: Zero untracked files exceed 800 lines.');
}
