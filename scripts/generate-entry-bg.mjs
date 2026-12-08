import { spawnSync } from 'node:child_process';
import { mkdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const outDir = resolve(process.cwd(), 'public/media');
const outFile = resolve(outDir, 'entry-bg.mp4');

if (!existsSync(outDir)) {
  mkdirSync(outDir, { recursive: true });
}

console.log('Generating studio-grade KLYX entry background video (public/media/entry-bg.mp4)...');

/**
 * Menghasilkan video loop 8 detik 1280x720 60fps tanpa audio:
 * - Latar hitam pekat #060606 dengan gelombang cahaya lembut & aksen chartreuse-lime #B8F21D
 * - Ukuran file sangat ringan (< 700 KB) dengan +faststart agar instan di Web, Android, iOS, & Electron
 */
const filterComplex = [
  "color=c=0x060606:s=1280x720:d=8:r=60[base]",
  "geq=r='clip(6 + 18*sin(X/140 + T*1.2)*cos(Y/110 - T*0.8), 0, 255)':g='clip(6 + 26*sin(X/140 + T*1.2)*cos(Y/110 - T*0.8) + 22*exp(-pow((Y - 360 - 95*sin(X/180 + T*1.5))/55, 2)), 0, 255)':b='clip(6 + 12*sin(X/160 - T*0.9), 0, 255)'[wave]",
  "[base][wave]blend=all_mode=addition:all_opacity=0.85,vignette=PI/4,format=yuv420p[out]"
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
  console.log(`\n[SUKSES] Video berhasil dibuat di: ${outFile}`);
} else {
  process.exit(result.status ?? 1);
}