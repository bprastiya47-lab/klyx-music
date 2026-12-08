import { spawnSync } from 'node:child_process';
import { mkdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const outDir = resolve(process.cwd(), 'public/media');
const outFile = resolve(outDir, 'entry-bg.mp4');

if (!existsSync(outDir)) {
  mkdirSync(outDir, { recursive: true });
}

console.log('Generating studio-grade ReFourX entry background video (public/media/entry-bg.mp4)...');

/**
 * Menghasilkan video loop 8 detik 1280x720 60fps tanpa audio untuk ReFourX:
 * - Latar matte obsidian #0B0F0C dengan garis diagonal geometris tegas & aksen electric lime #C4F135
 * - Bebas efek neon blur; ukuran ringan (< 650 KB) dengan +faststart agar instan di Web, Android, iOS, & Electron
 */
const filterComplex = [
  "color=c=0x0B0F0C:s=1280x720:d=8:r=60[base]",
  "geq=r='clip(11 + 14*exp(-pow((Y - 0.56*X + 40 - 38*sin(T*0.785))/24, 2)), 0, 255)':g='clip(15 + 22*exp(-pow((Y - 0.56*X + 40 - 38*sin(T*0.785))/24, 2)) + 6*exp(-pow((Y + 0.56*X - 740 + 28*cos(T*0.785))/28, 2)), 0, 255)':b='clip(12 + 5*exp(-pow((Y + 0.56*X - 740 + 28*cos(T*0.785))/28, 2)), 0, 255)'[beam]",
  "[base][beam]blend=all_mode=addition:all_opacity=0.72,vignette=PI/5,format=yuv420p[out]"
].join(';');

const args = [
  '-y',
  '-f', 'lavfi',
  '-i', 'nullsrc=s=1280x720:d=8:r=60',
  '-filter_complex', filterComplex,
  '-map', '[out]',
  '-an',
  '-c:v', 'libx264',
  '-preset', 'medium',
  '-crf', '26',
  '-movflags', '+faststart',
  outFile
];

const result = spawnSync('ffmpeg', args, { stdio: 'inherit' });

if (result.error) {
  console.error('\n[ERROR] FFmpeg tidak ditemukan di PATH sistem kamu.');
  console.error('Install cepat di Windows PowerShell dengan: winget install Gyan.FFmpeg');
  process.exit(1);
}

if (result.status === 0) {
  console.log(`\n[SUKSES] Video latar ReFourX berhasil dibuat di: ${outFile}`);
} else {
  process.exit(result.status ?? 1);
}